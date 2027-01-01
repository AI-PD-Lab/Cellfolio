"""Read the declarative subset of the ImageJ recorder format.

The output of this reader is a bounded list of (line, name, literal arguments)
records. Numeric expressions and image metadata are resolved at translation time.
There is no file access, code evaluation or dispatch to third-party plugins.
"""

from __future__ import annotations

import json
import math
import re
from core import require, integer
from ijm_frame import QUERIES, SCALARS
import ijm_pixels
import ijm_tables
import ijm_overlay
from ijm_selection import READS as SELECTION_READS
from ijm_inputs import Inputs, PROMPTS, GETTERS

MAX_TEXT = 65536
TOKEN = re.compile(
    r"""(?P<space>\s+|//[^\n]*|/\*[\s\S]*?\*/)|(?P<num>(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)|"""
    r"""(?P<string>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(?P<name>[A-Za-z_][A-Za-z0-9_]*)|"""
    r"""(?P<op><=|>=|==|!=|!|&&|\|\||\+\+|--|\+=|-=|[-+*/%<>=(),;{}.\[\]])"""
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


MATH = {
    "abs": abs,
    "floor": math.floor,
    "Math.ceil": math.ceil,
    "sqrt": math.sqrt,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "asin": math.asin,
    "acos": math.acos,
    "atan": math.atan,
    "atan2": math.atan2,
    "maxOf": max,
    "Math.max": max,
    "Math.min": min,
    "minOf": min,
    "pow": math.pow,
    "exp": math.exp,
    "log": math.log,
    "round": lambda n: math.floor(n + 0.5),
}


def constant(key, args):
    if key == "lengthOf":
        require(len(args) == 1 and isinstance(args[0], (list, str)), "Supply an array or string.")
        return len(args[0])
    if key == "d2s":
        require(len(args) == 2, "Supply a number and decimal places.")
        places = integer(args[1], "digits", -9, 9)
        return format(number(args[0]), f".{abs(places)}" + ("E" if places < 0 else "f"))
    require(
        len(args) == (2 if key in ("minOf", "maxOf", "Math.min", "Math.max", "atan2", "pow") else 1),
        f"Check the number of inputs for {key}.",
    )
    try:
        return number(MATH[key](*(number(v) for v in args)))
    except (ValueError, OverflowError, TypeError):
        raise ValueError(f"Check the numeric inputs for {key}.") from None


def flag(v):
    require(isinstance(v, (bool, float, int)), "Compare values or use a checkbox for the condition.")
    return bool(v)


def compare(a, b, op):
    if op in ("&&", "||"):
        left, right = flag(a), flag(b)
        return left and right if op == "&&" else left or right
    require(
        isinstance(a, str)
        and isinstance(b, str)
        or isinstance(a, (bool, int, float))
        and isinstance(b, (bool, int, float)),
        "Compare two numbers or two strings.",
    )
    return {"==": a == b, "!=": a != b, ">": a > b, "<": a < b, ">=": a >= b, "<=": a <= b}[op]


class Reader:
    def __init__(self, source, frame=None, form=None, entry=0):
        self.entries = []
        self.entry = integer(entry, "recording", 0, 63)
        self.form = form or Inputs(None)
        self.frame = frame
        self.items = tokens(source)
        self.at = 0
        self.vars = {}
        self.calls = []
        self.names = set()
        self.cost = 0
        self.length = 0
        self.title = ""
        self.overlays = ijm_overlay.Overlays(frame, self.emit)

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

    def output(self, name):
        require(self.frame is not None, "Provide image metadata.")
        if name in ijm_pixels.OUTPUTS:
            return self.pixel_output(name)
        line = self.line
        self.take("(")
        if name == "Overlay.getBounds":
            which = self.value()
            self.take(",")
            values = self.overlays.value(name, line, [which])
        else:
            values = self.frame.query(name)
        outputs = []
        for i, v in enumerate(values):
            if isinstance(v, list):
                self.cost += len(v)
                require(self.cost <= 75000, "Reduce the size of the selection arrays.")
            if i:
                self.take(",")
            key = self.take(kind="name")
            self.variable(key)
            require(key not in outputs, "Supply distinct output variable names.")
            outputs.append(key)
            self.vars[key] = v
        self.take(")")

    def pixel_output(self, name):
        line = self.line
        outputs = []
        args = []
        self.take("(")
        for i in range(6 if name in ijm_pixels.STATS else 2):
            if i:
                self.take(",")
            if name == "getHistogram" and not i and self.next == "0":
                self.take("0")
                outputs.append(None)
            else:
                key = self.take(kind="name")
                self.variable(key)
                require(key not in outputs, "Supply distinct output variable names.")
                outputs.append(key)
            if name in ijm_pixels.STATS and self.next == ")":
                break
        if name == "getHistogram":
            for _ in range(3):
                if self.next != ",":
                    break
                self.take(",")
                args.append(self.value())
        self.take(")")
        values = self.frame.readings.output(name, line, len(outputs), args)
        for key, value in zip(outputs, values):
            if key is not None:
                if isinstance(value, list):
                    self.charge(value)
                self.variable(key)
                self.vars[key] = value

    def charge(self, values):
        self.cost += len(values)
        require(self.cost <= 75000, "Reduce the size of the arrays. Use 0 for unused histogram levels.")

    def variable(self, name):
        require(
            name not in self.names
            and name not in ("true", "false", "newArray", "PI", "Overlay")
            and name not in SCALARS
            and name not in ijm_pixels.READS
            and name not in ijm_tables.READS
            and name not in SELECTION_READS,
            "Choose another variable.",
        )
        require(
            len(name) <= 80 and (len(self.vars) < 128 or name in self.vars),
            "Use up to 128 short variable names.",
        )

    def array(self, key, depth):
        args = self.args(depth + 1, array=True)
        if key == "Array.getSequence" or len(args) == 1 and not isinstance(args[0], str):
            require(len(args) == 1, "Give a fixed array length.")
            count = integer(args[0], "length", 0, 5000)
            a = list(range(count)) if key == "Array.getSequence" else [0] * count
        else:
            require(
                len(args) <= 5000 and all(isinstance(x, (str, float, int)) for x in args),
                "Use up to 5,000 simple array entries.",
            )
            a = args
        self.cost += len(a)
        require(self.cost <= 75000, "Reduce the size of the arrays.")
        return a

    def subscript(self, arr, depth=0):
        self.take("[")
        require(isinstance(arr, list) and arr, "Choose an existing entry in a non-empty array.")
        i = integer(self.value(depth + 1), "array index", 0, len(arr) - 1)
        self.take("]")
        return i

    def args(self, depth=0, array=False):
        self.take("(")
        values = []
        if self.next != ")":
            while True:
                values.append(self.value(depth + 1))
                if len(values) > 4 and not array:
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
        elif self.next == "!":
            self.take("!")
            v = not flag(self.value(depth + 1, 7))
        elif self.next in ("+", "-"):
            sign = -1 if self.take() == "-" else 1
            v = sign * number(self.value(depth + 1, 7))
        else:
            token = self.items[self.at][0]
            line = self.line
            key = self.take()
            if (
                key in ("Math", "Stack", "Array", "Dialog", "Roi", "RoiManager", "Table", "Overlay")
                and self.next == "."
            ):
                self.take(".")
                key += "." + self.take(kind="name")
            if token == "string":
                v = literal(key)
            elif token == "num":
                v = number(float(key))
            elif key in ("true", "false"):
                v = key == "true"
            elif key in PROMPTS or key in GETTERS:
                v = self.form.value(key, self.args(depth + 1), line)
            elif key in ("newArray", "Array.getSequence"):
                v = self.array(key, depth)
            elif key == "PI":
                v = math.pi
            elif key in MATH or key in ("d2s", "lengthOf"):
                v = constant(key, self.args(depth + 1))
            elif key in ijm_overlay.READS:
                require(self.frame is not None, "Provide image sources.")
                args = [] if key in ijm_overlay.PROPERTIES and self.next != "(" else self.args(depth + 1)
                v = self.overlays.value(key, line, args)
            elif key in ijm_tables.READS:
                require(self.frame is not None, "Provide table inputs.")
                args = [] if key in ijm_tables.PROPERTIES and self.next != "(" else self.args(depth + 1)
                v = ijm_tables.value(self.frame.readings, key, line, args)
                if isinstance(v, list):
                    self.charge(v)
            elif key in ijm_pixels.READS:
                require(self.frame is not None, "Provide image sources.")
                args = [] if key in ("nResults", "bitDepth") and self.next != "(" else self.args(depth + 1)
                v = self.frame.readings.value(key, line, args)
                if isinstance(v, list):
                    self.charge(v)
            elif key in SELECTION_READS:
                require(self.frame is not None, "Provide an image selection.")
                args = self.args(depth + 1) if self.next == "(" else []
                v = self.frame.selection.value(key, args)
            elif key in SCALARS:
                if key != "nSlices" or self.next == "(":
                    self.take("(")
                    self.take(")")
                require(self.frame is not None, "Provide image metadata.")
                v = number(self.frame.scalar(key))
            else:
                require(
                    key in self.vars,
                    f"Define “{key[:50]}” as a constant first. Runtime values and function calls are unavailable.",
                )
                v = self.vars[key]
        if self.next == "[":
            v = v[self.subscript(v, depth)]
        elif self.next == ".":
            self.take(".")
            self.take("length")
            require(isinstance(v, list), "Use .length on an array.")
            v = len(v)
        levels = {
            "||": 1,
            "&&": 2,
            "==": 3,
            "!=": 3,
            "<": 4,
            "<=": 4,
            ">": 4,
            ">=": 4,
            "+": 5,
            "-": 5,
            "*": 6,
            "/": 6,
            "%": 6,
        }
        while levels.get(self.next, 0) > level:
            op = self.take()
            other = self.value(depth + 1, levels[op])
            if levels[op] <= 4:
                v = compare(v, other, op)
            elif op == "+" and (isinstance(v, str) or isinstance(other, str)):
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

    def block(self):
        self.take("{")
        level = 1
        while level:
            token = self.take()
            if token == "{":
                level += 1
            if token == "}":
                level -= 1

    def choose(self):
        # A macro file can hold separate named recordings. Index only braces
        # and names until the chosen recording is known.
        if self.next != "macro":
            require(self.entry == 0, "Choose an existing recording.")
            return
        ranges = []
        while self.next:
            line = self.line
            self.take("macro")
            name = literal(self.take(kind="string"))
            require(name.strip() and len(name) <= 150, "Use a short recording name.")
            start = self.at + 1
            self.block()
            ranges.append((start, self.at - 1))
            self.entries.append({"name": name, "line": line})
            require(len(ranges) <= 64, "Use at most 64 named recordings in a file.")
            if self.next == ";":
                self.take(";")
        require(self.entry < len(ranges), "Choose an existing recording.")
        start, end = ranges[self.entry]
        self.title = self.entries[self.entry]["name"]
        self.items = self.items[start:end] + [("end", "", self.items[end][2])]
        self.at = 0

    def condition(self, line, depth):
        self.take("(")
        branch = flag(self.value())
        self.take(")")
        require(len(self.form.branches) < 240, "Use fewer choices in repeated blocks.")
        self.form.branches.append({"line": line, "then": branch})
        if branch:
            self.take("{")
            self.statements(depth + 1)
            self.take("}")
        else:
            self.block()
        if self.next == "else":
            self.take("else")
            if branch:
                self.block()
            else:
                self.take("{")
                self.statements(depth + 1)
                self.take("}")

    def repeat(self, depth):
        self.take("(")
        index = self.take(kind="name")
        self.variable(index)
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
        if self.next in ("+=", "-="):
            self.take("+=" if by > 0 else "-=")
            by *= integer(self.value(), "loop step", 1, 100000)
        else:
            self.take("++" if by > 0 else "--")
        self.take(")")
        self.take("{")
        position = self.at
        it = range(start, end + ((1 if by > 0 else -1) if "=" in op else 0), by)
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

    def emit(self, line, name, args):
        require(sum(len(x) if isinstance(x, list) else 1 for x in args) <= 12000, "Use fewer arguments.")
        for arg in args:
            if isinstance(arg, list):
                require(
                    sum(len(x) if isinstance(x, str) else 1 for x in arg) < 500000,
                    "Shorten the array text.",
                )
        self.length += len(json.dumps(args, ensure_ascii=False))
        require(len(self.calls) < 240 and self.length < 500000, "Reduce the expanded recording.")
        self.calls.append((line, name, [x[:] if isinstance(x, list) else x for x in args]))

    def statements(self, depth):
        require(
            depth <= 6 and len(self.names) <= 3,
            "Use at most three nested repetitions and six levels of blocks.",
        )
        while self.next and self.next != "}":
            if self.next == ";":
                self.take(";")
                continue
            line = self.line
            name = self.take(kind="name")
            if name == "if":
                self.condition(line, depth)
                continue
            if name == "for":
                self.repeat(depth)
                continue
            if name == "var":
                name = self.take(kind="name")
                require(self.next == "=", "Initialize each macro variable.")
            if self.next in ("=", "[", "+=", "-=", "++", "--"):
                self.variable(name)
                arr = self.vars.get(name)
                index = self.subscript(arr) if self.next == "[" else None
                op = self.take()
                require(op in ("=", "+=", "-=", "++", "--"), "Assign an array entry or variable.")
                v = 1 if op in ("++", "--") else self.value()
                if op != "=":
                    previous = arr if index is None else arr[index]
                    v = number(number(previous) + (1 if op.startswith("+") else -1) * number(v))
                if index is None:
                    self.vars[name] = v
                else:
                    require(isinstance(v, (float, int, str)), "Use a number or string for an array entry.")
                    arr[index] = v
            elif name in QUERIES:
                self.output(name)
            else:
                if self.next == ".":
                    self.take(".")
                    name += "." + self.take(kind="name")
                if name.startswith("Dialog."):
                    self.form.statement(name, self.args(array=True), line)
                    if self.next and self.next != "}":
                        self.take(";")
                    continue
                if name in QUERIES or name == "Overlay.getBounds":
                    self.output(name)
                    if self.next and self.next != "}":
                        self.take(";")
                    continue
                args = (
                    []
                    if (name == "resetMinAndMax" or name in ijm_tables.UPDATES or name in ijm_overlay.BARE)
                    and self.next != "("
                    else self.args()
                )
                if name == "run" and len(args) == 2 and isinstance(args[1], str):
                    # Only substitute scalar values in option-value positions.
                    sub = re.compile(r"(?<==)&([A-Za-z_][A-Za-z0-9_]*)\b")
                    require(len(sub.findall(args[1])) <= 32, "Use fewer option references.")
                    args[1] = sub.sub(self.replace_var, args[1])
                if self.frame is None or not self.overlays.statement(line, name, args):
                    if self.frame is not None:
                        name, args = self.frame.observe(name, args)
                    self.emit(line, name, args)
            if self.next and self.next != "}":
                self.take(";")

    def read(self):
        try:
            self.choose()
            self.statements(0)
            require(self.next == "", "Check the closing braces.")
            if self.frame is not None:
                self.overlays.finish()
            self.form.finish()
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
