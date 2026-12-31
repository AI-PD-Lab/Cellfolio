"""Translate recorded prompts to a small list of ordinary input controls.

A prompt never opens a native dialog. Choice values, labels and defaults are
data. They can be changed through the local review or supplied to image_macro.
"""

from __future__ import annotations
from core import integer, finite, require

GETTERS = {
    "Dialog.getNumber": "number",
    "Dialog.getString": "text",
    "Dialog.getCheckbox": "boolean",
    "Dialog.getChoice": "choice",
    "Dialog.getChoiceIndex": "choice",
    "Dialog.getRadioButton": "radio",
}
PROMPTS = {"getNumber": "number", "getString": "text", "getBoolean": "boolean"}


def text(v, limit=120, empty=False):
    require(
        isinstance(v, str) and (empty or v.strip()) and len(v) <= limit and not any(ord(c) < 32 for c in v),
        f"Use one line of text up to {limit} characters.",
    )
    return v


def boolean(v):
    require(isinstance(v, (bool, float, int)) and v in (0, 1), "Use true or false.")
    return bool(v)


class Inputs:
    def __init__(self, values):
        self.values = {} if values is None else values
        require(isinstance(self.values, dict) and len(self.values) <= 32, "Supply up to 32 named inputs.")
        self.fields = []
        self.names = set()
        self.title = None
        self.shown = False
        self.slots = {}
        self.consumed = {}
        self.branches = []

    def add(self, line, kind, label, default, **settings):
        label = text(label).strip()
        require(len(self.fields) < 32, "Use at most 32 inputs.")
        key = label
        while key in self.names or key in ("__proto__", "constructor", "prototype"):
            key += " ·"
        self.names.add(key)
        field = dict(line=line, key=key, label=label, type=kind, default=default, **settings)
        if self.title:
            field["group"] = self.title
        value = self.values.get(key, default)
        if kind == "number":
            field["default"] = finite(default, label, settings.get("min", -1e12), settings.get("max", 1e12))
        elif kind == "boolean":
            field["default"] = boolean(default)
        elif kind in ("choice", "radio"):
            require(default in settings["options"], "Choose a default from the given options.")
        else:
            field["default"] = text(default, 512, True)
        field["value"] = field["default"]
        self.fields.append(field)
        if kind == "number":
            value = finite(value, label, settings.get("min", -1e12), settings.get("max", 1e12))
        elif kind == "boolean":
            value = boolean(value)
        elif kind in ("choice", "radio"):
            require(isinstance(value, str) and value in settings["options"], "Select an available choice.")
        else:
            value = text(value, 512, True)
        field["value"] = value
        if self.title and not self.shown:
            self.slots.setdefault(kind, []).append(field)
        return value

    def add_choice(self, line, label, items, default, radio=False):
        require(isinstance(items, list) and 1 <= len(items) <= 64, "Provide an array of up to 64 choices.")
        values = [text(x, 100) for x in items]
        require(len(set(values)) == len(values), "Use distinct choice labels.")
        self.add(
            line,
            "radio" if radio else "choice",
            label,
            values[0] if default is None else default,
            options=values,
        )

    def statement(self, name, args, line):
        size = len(args)
        if name in ("Dialog.create", "Dialog.createNonBlocking") and size == 1:
            require(self.title is None or self.shown, "Show the first set of inputs before creating another.")
            self.title = text(args[0])
            self.shown = False
            self.slots = {}
            self.consumed = {}
            return
        require(
            self.title is not None and not self.shown, "Start with Dialog.create and finish with Dialog.show."
        )
        if name == "Dialog.show" and size == 0:
            self.shown = True
        elif name == "Dialog.addNumber" and size in (2, 3, 5):
            if size > 2:
                integer(args[2], "decimal places", 0, 12)
            if size > 3:
                integer(args[3], "columns", 1, 500)
            self.add(line, "number", args[0], args[1], unit=text(args[4], 32, True) if size == 5 else "")
        elif name == "Dialog.addSlider" and size == 4:
            lo = finite(args[1], "lower", -1e12, 1e12)
            hi = finite(args[2], "upper", lo, 1e12)
            require(lo < hi, "Use distinct slider limits.")
            self.add(line, "number", args[0], args[3], min=lo, max=hi)
        elif name == "Dialog.addString" and size in (2, 3):
            if size == 3:
                integer(args[2], "columns", 1, 500)
            self.add(line, "text", args[0], args[1])
        elif name == "Dialog.addCheckbox" and size == 2:
            self.add(line, "boolean", args[0], args[1])
        elif name == "Dialog.addCheckboxGroup" and size == 4:
            rows, cols, labels, defaults = args
            count = integer(rows, "rows", 1, 32) * integer(cols, "columns", 1, 32)
            require(
                isinstance(labels, list)
                and isinstance(defaults, list)
                and len(labels) == len(defaults) <= count,
                "Provide matching checkbox labels and defaults.",
            )
            for label, v in zip(labels, defaults):
                self.add(line, "boolean", label, v)
        elif name == "Dialog.addChoice" and size in (2, 3):
            self.add_choice(line, args[0], args[1], args[2] if size == 3 else None)
        elif name == "Dialog.addRadioButtonGroup" and size == 5:
            require(
                isinstance(args[1], list)
                and len(args[1]) <= integer(args[2], "rows", 1, 64) * integer(args[3], "columns", 1, 64),
                "Check the number of choices.",
            )
            self.add_choice(line, args[0], args[1], args[4], True)
        elif (
            name in ("Dialog.addToSameRow", "Dialog.setInsets", "Dialog.setLocation")
            and size == {"Dialog.addToSameRow": 0, "Dialog.setInsets": 3, "Dialog.setLocation": 2}[name]
        ):
            for n in args:
                finite(n, "dialog position")
        elif name == "Dialog.addMessage" and size in (1, 3):
            require(isinstance(args[0], str), "Use a text label.")
        else:
            raise ValueError(f"Check the settings for {name[:70]}. Only simple input controls are supported.")

    def value(self, name, args, line):
        if name in PROMPTS:
            require(not self.title or self.shown, "Read single inputs outside a dialog definition.")
            if name == "getBoolean":
                require(len(args) == 1, "Give a single checkbox label.")
                return self.add(line, "boolean", args[0], False)
            require(len(args) == 2, "Provide a field label and a default value.")
            return self.add(line, PROMPTS[name], args[0], args[1])
        require(self.shown and not args, "Read the input without arguments after Dialog.show().")
        kind = GETTERS[name]
        i = self.consumed.get(kind, 0)
        require(i < len(self.slots.get(kind, [])), f"No more {kind} inputs in this dialog.")
        field = self.slots[kind][i]
        self.consumed[kind] = i + 1
        if name == "Dialog.getChoiceIndex":
            return field["options"].index(field["value"])
        return field["value"]

    def finish(self):
        require(not self.title or self.shown, "Complete the dialog with Dialog.show().")
        require(
            set(self.values).issubset(self.names),
            "An input is missing from this recording. Check its name or reset the inputs.",
        )
