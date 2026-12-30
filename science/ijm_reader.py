"""Read the declarative subset of the ImageJ recorder format.

The output of this reader is a bounded list of (line, name, literal arguments)
records. Files, functions, plugin dispatch, code evaluation and application state
are outside this grammar. Even a for block must have literal integer bounds.
"""

from __future__ import annotations

import json
import math
import re
from core import require, integer

MAX_TEXT = 65536
TOKEN = re.compile(
    r"""(?P<space>\s+|//[^\n]*|/\*[\s\S]*?\*/)|(?P<num>(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)|"""
    r"""(?P<string>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(?P<name>[A-Za-z_][A-Za-z0-9_]*)|"""
    r"""(?P<op><=|>=|\+\+|--|[-+*/%<>=(),;{}.])"""
)


def tokens(text):
    require(isinstance(text, str) and 0 < len(text) <= MAX_TEXT, "Use an ImageJ recording up to 64 KiB.")
    source = text.removeprefix("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    items, line, index = [], 1, 0
    while index < len(source):
        m = TOKEN.match(source, index)
        require(
            m and not (m.lastgroup == "op" and source.startswith("/*", index)),
            f"Line {line}. Unrecognized character or incomplete string or comment.",
        )
        index = m.end()
        if m.lastgroup != "space":
            items.append((m.lastgroup, m.group(), line))
            require(len(items) <= 16000, "Use a shorter recording.")
        line += m.group().count("\n")
    return items + [("end", "", line)]


def literal(s):
    if s[0] == "'":
        s = '"' + s[1:-1].replace("\\'", "'").replace('"', '\\"') + '"'
    try:
        value = json.loads(s)
        require("\x00" not in value and len(value.encode()) <= 16384, "Use a shorter text value.")
        return value
    except (UnicodeError, json.JSONDecodeError):
        raise ValueError("Check escapes in the quoted text.") from None


def number(v):
    require(
        isinstance(v, (float, int)) and not isinstance(v, bool) and math.isfinite(v) and abs(v) <= 1e12,
        "Use a finite number up to 10¹².",
    )
    return v


def stringify(value):
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return str(value).lower()
    value = number(value)
    return str(int(value) if int(value) == value else value)


class Reader:
    def __init__(self, source):
        self.items = tokens(source)
        self.at = 0
        self.vars = {}
        self.calls = []
        self.names = set()
        self.cost = 0
        self.length = 0
        self.title = ""

    @property
    def next(self):
        return self.items[self.at][1]

    @property
    def line(self):
        return self.items[self.at][2]

    def take(self, expected=None, kind=None):
        token, text, _ = self.items[self.at]
        require(not expected or text == expected, f"Expected “{expected}”.")
        require(token != "end" and (not kind or kind == token), f"Expected {kind or 'a value'}.")
        self.cost += 1
        require(self.cost <= 75000, "Reduce the number of repeated statements.")
        self.at += 1
        return text

    def args(self, depth=0):
        self.take("(")
        values = []
        if self.next != ")":
            while True:
                values.append(self.value(depth + 1))
                if len(values) > 4:
                    require(isinstance(values[-1], (int, float)), "Use numbers for polygon coordinates.")
                if self.next != ",":
                    break
                self.take(",")
        self.take(")")
        return values

    def value(self, depth=0, level=0):
        require(depth <= 24, "Use a simpler expression.")
        if self.next == "(":
            self.take("(")
            v = self.value(depth + 1)
            self.take(")")
        elif self.next in ("+", "-"):
            sign = -1 if self.take() == "-" else 1
            v = sign * number(self.value(depth + 1, 3))
        else:
            token = self.items[self.at][0]
            key = self.take()
            if token == "string":
                v = literal(key)
            elif token == "num":
                v = number(float(key))
            elif key in ("true", "false"):
                v = key == "true"
            elif key == "newArray":
                v = self.args(depth + 1)
                require(
                    2 <= len(v) <= 5000 and all(isinstance(number(x), (int, float)) for x in v),
                    "Supply explicit numeric point coordinates.",
                )
            else:
                require(
                    key in self.vars,
                    f"Define “{key[:50]}” as a constant first. Runtime values and function calls are unavailable.",
                )
                v = self.vars[key]
        levels = {"+": 1, "-": 1, "*": 2, "/": 2, "%": 2}
        while levels.get(self.next, 0) > level:
            op = self.take()
            other = self.value(depth + 1, levels[op])
            if op == "+" and (isinstance(v, str) or isinstance(other, str)):
                v = stringify(v) + stringify(other)
                require(len(v) <= 16384, "Use shorter command options.")
            else:
                a, b = number(v), number(other)
                require(b != 0 or op not in ("/", "%"), "Cannot divide by zero.")
                v = number(
                    {
                        "+": lambda: a + b,
                        "-": lambda: a - b,
                        "*": lambda: a * b,
                        "/": lambda: a / b,
                        "%": lambda: math.fmod(a, b),
                    }[op]()
                )
        return v

    def repeat(self, depth):
        self.take("(")
        index = self.take(kind="name")
        require(index not in self.names, "Use another counter for a nested loop.")
        self.take("=")
        start = integer(self.value(), "start", -100000, 100000)
        self.take(";")
        self.take(index)
        op = self.take()
        require(op in ("<", "<=", ">", ">="), "Use a constant upper or lower bound.")
        end = integer(self.value(), "end", -100000, 100000)
        self.take(";")
        self.take(index)
        by = 1 if op.startswith("<") else -1
        self.take("++" if by > 0 else "--")
        self.take(")")
        self.take("{")
        position = self.at
        it = range(start, end + (by if "=" in op else 0), by)
        require(1 <= len(it) <= 80, "Use a fixed block repeated 1 to 80 times.")
        self.names.add(index)
        for i in it:
            self.vars[index] = i
            self.at = position
            self.statements(depth + 1)
            self.take("}")
        self.names.remove(index)
        self.vars[index] = i + by

    def replace_var(self, m):
        key = m[1]
        require(key in self.vars, f"Define &{key[:50]} before using it.")
        return stringify(self.vars[key])

    def statements(self, depth):
        require(depth <= 3, "Use at most three nested repetitions.")
        while self.next and self.next != "}":
            if self.next == ";":
                self.take(";")
                continue
            line = self.line
            name = self.take(kind="name")
            if name == "for":
                self.repeat(depth)
                continue
            if name == "var":
                name = self.take(kind="name")
                require(self.next == "=", "Initialize each macro variable.")
            if self.next == "=":
                require(
                    name not in self.names and name not in ("true", "false", "newArray"),
                    "Choose another variable.",
                )
                self.take("=")
                self.vars[name] = self.value()
                require(len(self.vars) <= 128, "Use fewer than 128 variables.")
            else:
                if self.next == ".":
                    self.take(".")
                    name += "." + self.take(kind="name")
                args = self.args()
                if name == "run" and len(args) == 2 and isinstance(args[1], str):
                    # Only substitute scalar values in option-value positions.
                    sub = re.compile(r"(?<==)&([A-Za-z_][A-Za-z0-9_]*)\b")
                    require(len(sub.findall(args[1])) <= 32, "Use fewer option references.")
                    args[1] = sub.sub(self.replace_var, args[1])
                self.length += len(json.dumps(args, ensure_ascii=False))
                require(len(self.calls) < 240 and self.length < 500000, "Reduce the expanded recording.")
                self.calls.append((line, name, args))
            if self.next and self.next != "}":
                self.take(";")

    def read(self):
        try:
            if self.next == "macro":
                self.take("macro")
                self.title = literal(self.take(kind="string"))[:150]
                self.take("{")
                self.statements(0)
                self.take("}")
                if self.next == ";":
                    self.take(";")
            else:
                self.statements(0)
            require(self.next == "", "Import one recording at a time.")
            require(self.calls, "Paste one or more ImageJ commands.")
        except ValueError as exc:
            raise ValueError(f"Line {self.line}. {exc}") from None
        return self.calls


def options(s):
    """ImageJ flag and key=value notation. Refuse duplicates or broken brackets."""
    require(isinstance(s, str) and len(s) <= 16384, "Supply a short option string.")
    index = 0
    out = {}
    while index < len(s):
        if s[index].isspace():
            index += 1
            continue
        key = re.match(r"[-a-zA-Z0-9_']+", s[index:])
        require(key, "Check the option name.")
        name = key.group().lower()
        require(name not in out, f"Option “{name[:40]}” occurs more than once.")
        index += len(name)
        value = True
        if s.startswith("=", index):
            index += 1
            require(index < len(s), "Fill in the option value.")
            if s[index] in "[\"'":
                begin = s[index]
                end = "]" if begin == "[" else begin
                count = 1
                index += 1
                start = index
                while index < len(s) and count:
                    ch = s[index]
                    if ch == end:
                        count -= 1
                    elif begin == "[" and ch == begin:
                        count += 1
                    index += 1
                require(not count, "Close the bracket or quote in the options.")
                value = s[start : index - 1]
            else:
                start = index
                while index < len(s) and not s[index].isspace():
                    index += 1
                value = s[start:index]
                require(
                    value and not any(c in value for c in "[]="),
                    "Quote option values that contain brackets or equals signs.",
                )
            require(not value.startswith("&"), "Unresolved variable in options.")
        out[name] = value
        require(index == len(s) or s[index].isspace(), "Separate options with spaces.")
        require(len(out) <= 64, "Use at most 64 options.")
    return out
