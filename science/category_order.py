"""Presentation and reference order for categorical analysis inputs.
Never reorder source observations, predictors, matched rows or response vectors.
"""

from weakref import proxy
from core import require

GUIDE = (
    "Optional object with zero-based positions in the ordered input list as keys and ordered lists "
    'of category labels as values, e.g. {"0":["Control","A","B"]}. Use strings even for numeric codes. '
    "Unlisted levels follow in order of appearance. The first level can determine the reference and the "
    "sign of differences. Each analysis or graph keeps its own settings. For combined groups, factors "
    "follow input order, then level order. Leave empty to preserve first occurrence."
)


def register(c, methods):
    c["levelOrder"] = {"type": "levelOrder", "label": "Category order", "default": {}, "help": GUIDE}

    def add(names, start=0, count=None, **extra):
        for key in names.split():
            meta = methods[key]
            meta["controls"].append("levelOrder")
            meta["categorySlots"] = dict(start=start, **extra)
            if count is not None:
                meta["categorySlots"]["count"] = count

    add(
        "t_long anova_long long_groups nested_scatter ancova nested manova mancova dispersion_test anosim permanova",
        0,
        1,
    )
    add("hotelling", 0, 1, unless={"hotellingDesign": "one"})
    add("mixed longitudinal replicates_long", 1, 1)
    add("factorial", skipLast=1)
    add("mixed_factorial split_plot crossed_split within", 1, skipLast=1)
    add("survival rmst aft_groups", 2)
    add("competing", 2, shiftWhen="grayStrata")
    add("fit_groups formula_groups", 2, shiftWhen="fitSD")
    add("factor_map", 0, 2)
    add("sparse_map color_strip", 0, 1)
    add("grouped_values", positions=[0, 2])
    add("paired_values", positions=[0, 3])


def slots(a):
    spec = a.meta.get("categorySlots")
    if not spec or any(a.opt(k, None) == v for k, v in spec.get("unless", {}).items()):
        return range(0)
    if "positions" in spec:
        return [i for i in spec["positions"] if i < a.k]
    start = (
        spec["start"] + int(a.opt(spec["shiftWhen"], False) is True) if "shiftWhen" in spec else spec["start"]
    )
    return range(start, min(a.k - spec.get("skipLast", 0), start + spec.get("count", a.k)))


class LevelOrder:
    def __init__(self, a):
        self.custom = {}
        self.used = {}
        self.slots = slots(a)
        self.a = proxy(a)
        spec = a.opt("levelOrder", {})
        require(isinstance(spec, dict), "Provide category order as an object keyed by input position.")
        choices = {str(i) for i in self.slots}
        total = 0
        for key, labels in spec.items():
            require(key in choices, "Choose a categorical input for category order. Positions start at zero.")
            require(
                isinstance(labels, list)
                and 1 <= len(labels) <= 200
                and all(isinstance(v, str) and v == v.strip() and 1 <= len(v) <= 120 for v in labels),
                "Give 1–200 category names as text, each up to 120 characters.",
            )
            require(len(set(labels)) == len(labels), "List each category once.")
            total += sum(map(len, labels))
            require(total <= 16000, "Use shorter category names or specify only the first levels.")
            self.custom[int(key)] = labels
        if self.custom and a.opt("mapOrder", "input") != "input":
            raise ValueError("Choose input order for the map before setting a custom category order.")

    def levels(self, slot, values):
        seen = dict.fromkeys(values)
        if slot not in self.custom:
            return list(seen)
        labels = self.custom[slot]
        absent = [v for v in labels if v not in seen]
        name = self.a.names[slot]
        if absent:
            if self.a.meta["section"] != "Make a graph":
                raise ValueError(
                    f"{name} · {absent[0]} has no usable observations. Review category order before comparing groups."
                )
            self.a.note(f"{name} · omitted {len(absent)} ordered level(s) with no observations in this plot.")
        order = [v for v in labels if v in seen]
        listed = set(labels)
        order.extend(v for v in seen if v not in listed)
        self.used[slot] = order
        return order

    def combinations(self, columns, first, mapping):
        if not any(j in self.custom for j in range(first, first + len(columns))):
            return mapping
        ranks = [{v: i for i, v in enumerate(self.levels(j, col))} for j, col in enumerate(columns, first)]
        return dict(sorted(mapping.items(), key=lambda item: tuple(rank[v] for rank, v in zip(ranks, item[0]))))

    def report(self):
        if self.custom:
            require(set(self.used) == set(self.custom), "Check the selected categorical inputs and ordering.")
            for j, levels in sorted(self.used.items()):
                note = " · ".join(map(str, levels))
                if len(note) > 300:
                    note = note[:297] + "…"
                self.a.note(f"{self.a.names[j]} order · {note}.")
