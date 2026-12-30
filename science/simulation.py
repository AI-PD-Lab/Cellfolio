"""Replay a bounded analysis on independent, reproducible synthetic worksheets.

A sample is a pure function of (seed, run index, simulation design). This lets
two analysis choices see the same simulated worksheet, even when a fit fails.
No commands, expressions outside the fixed curve parser or nested studies run.
"""

import math
from itertools import zip_longest
from collections import Counter
import numpy as np
from scipy import stats
from core import METHODS, method, require, finite, integer, missing, series
from regression import equation, EQUATIONS
from curve_library import expression
from survival import SIM

SUPPORTED = """
describe row_summary normality distribution correlation outliers auc one_sample paired student welch sign signed_rank
wilcoxon mann_whitney multi_t equivalence ratio_test trimmed_t variance_ratio summary_t variance repeated
friedman kruskal brown_forsythe welch_anova anova summary_anova planned_trend contrasts contingency mcnemar
goodness binomial proportions two_proportions proportions_trend stratified_counts poisson_rates paired_binary
square_counts logistic polynomial multiple weighted linear deming nonlinear formula_fit constrained poisson
grouped_logit survival rmst bland_altman concordance rater_agreement kendall_w cronbach roc icc
precision_recall threshold calibration confusion prediction
""".split()
HEAVY = {"nonlinear", "formula_fit", "constrained", "logistic", "poisson", "grouped_logit", "rmst", "survival"}
DRAWS = {
    "independent": "Resample each column",
    "rows": "Resample complete rows together",
    "shuffle": "Shuffle the last column",
    "pool": "Permute pooled groups",
    "normal": "Normal columns",
    "lognormal": "Lognormal columns",
    "student": "Student t columns",
    "uniform": "Uniform columns",
    "poisson": "Poisson columns",
    "binomial": "Binomial columns",
    "multinomial": "Multinomial counts by row",
    "xy": "Replicated XY curve",
}
ERRORS = {
    "gaussian": "Fixed standard deviation",
    "proportional": "Fixed coefficient of variation (%)",
    "lognormal": "Lognormal scatter · CV (%)",
    "poisson": "Poisson counts",
    "none": "No scatter",
}
DEFAULTS = {"draw": "independent", "method": "welch"}
STUDY_FIELDS = "draw method settings metrics criteria match filter sizes means sd df correlation trials equation parameters formula scatter noise replicates rho xError".split()
INFO = {
    "study": "Monte Carlo simulation analysis repeat experiments statistic hits interval coverage rejection rate standard error parametric permutation resampling",
    "simulate_design": "Simulate a table of observations, counts, XY response, lognormal CV, correlated groups, t error, Gaussian noise or resampling",
}


def register(c, a, select, number, check, vector):
    require(set(SUPPORTED) <= set(METHODS), "Unknown simulation analysis.")
    for key in SUPPORTED:
        METHODS[key]["studyAllowed"] = True
    a.update(INFO)
    c.update(
        studyConfig=dict(
            type="study",
            label="Simulation design",
            default=DEFAULTS,
            guide={
                "draw": DRAWS,
                "scatter": ERRORS,
                "methods": SUPPORTED,
                "fields": STUDY_FIELDS,
                "notes": [
                    "Rows are sampled with replacement when using rows or independent. Shuffle and pool use permutations without replacement. Missing values are omitted per group for independent draws.",
                    "Optional vectors sizes, means and sd accept one number for all groups or a comma-separated value per group. Normal, Student t, uniform and lognormal settings use arithmetic means and SDs. Binomial means are success probabilities.",
                    "For xy the first column supplies X. Use equation plus parameters in the catalog order, or formula plus parameters in the order of appearance. Replicates share each nominal X. rho is correlation of neighboring additive errors along X within each replicate.",
                    "Set method and settings for the repeated analysis. Omit settings.columns. For simulate_design only draw settings are used.",
                    "Choose metrics by table, row and column (zero-based indices or exact table/header names). Rows are zero-based. Up to eight metrics. Copy expect from the pilot cell to check table, header and row labels. Empty metrics selects a p value when possible, else the first numeric result.",
                    "criteria uses zero-based metric, op (lt, le, gt, ge, equal, between, outside), value and optional high. Combine with match all or any. filter takes all, hits, misses or summary.",
                ],
                "example": {
                    "method": "welch",
                    "draw": "normal",
                    "sizes": [12, 15],
                    "means": [0, 1],
                    "sd": [1, 1],
                    "metrics": [],
                    "criteria": [{"metric": 0, "op": "lt", "value": 0.05}],
                },
            },
        ),
        studyRuns=number("Simulations", 100, 2, 5000, 1),
        studyStart=number("Skip initial runs", 0, 0, 10000000, 1),
        studyPilot=check("Preview first run only"),
    )
    for k in INFO:
        METHODS[k]["category"] = "Simulation studies"


def sample(name, rng):
    if name in INFO:
        return ["Sample A", "Sample B"], np.column_stack(
            [rng.normal(2, 1.0, 28), rng.normal(2.6, 0.9, 28)]
        ).tolist()


def strict(value, fields, label):
    require(isinstance(value, dict) and set(value) <= set(fields), "Check " + label + " fields.")
    return value


def vector(config, key, defaults, lo=-1e10, hi=1e10, whole=False):
    arg = config.get(key)
    if arg in (None, "", []):
        values = defaults
    else:
        entries = arg.split(",") if isinstance(arg, str) else arg if isinstance(arg, list) else [arg]
        if len(entries) == 1:
            entries = entries * len(defaults)
        require(
            len(entries) == len(defaults),
            "Set one value or " + str(len(defaults)) + " entries for " + key + ".",
        )
        values = [d if missing(v) else v for d, v in zip(defaults, entries)]
    return np.array([(integer if whole else finite)(v, key, lo, hi) for v in values])


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def generate_xy(a, s):
    x = np.sort(a.col(0, 2))
    repeats = integer(s.get("replicates", 1), "replicates", 1, 100)
    require(len(x) * repeats <= 20000, "Choose fewer X values or replicates.")
    mode = s.get("equation", "line")
    if s.get("formula"):
        require(isinstance(s["formula"], str) and len(s["formula"]) <= 320, "Check the simulation formula.")
        fn, names = expression(s["formula"])
        defaults = np.ones(len(names))
    else:
        require(isinstance(mode, str) and mode in EQUATIONS, "Choose an equation.")
        fn, names, defaults, _ = equation(mode, x, np.linspace(1.0, 5.0, len(x)))
    args = vector(s, "parameters", defaults)
    with np.errstate(all="ignore"):
        center = np.broadcast_to(np.asarray(fn(x, *args), dtype=float), x.shape)
    require(
        np.isfinite(center).all() and np.max(np.abs(center)) <= 1e12, "Check the generating curve and X values."
    )
    noise = finite(s.get("noise", 1), "noise", 0, 1e9)
    rho = finite(s.get("rho", 0), "neighbor correlation", -0.9999, 0.9999)
    x_error = finite(s.get("xError", 0), "X standard deviation", 0, 1e9)
    scatter = s.get("scatter", "gaussian")
    require(isinstance(scatter, str) and scatter in ERRORS, "Choose a scatter model.")
    require(
        not rho or scatter in ("gaussian", "proportional", "lognormal"),
        "Neighbor correlation requires Gaussian or lognormal scatter.",
    )
    if scatter == "poisson":
        require(np.min(center) >= 0, "Poisson means must be nonnegative.")

    def draw(rng):
        shape = (len(x), repeats)
        if scatter == "poisson":
            v = rng.poisson(center[:, None], size=shape)
        elif scatter == "none":
            v = np.broadcast_to(center[:, None], shape)
        else:
            eps = rng.normal(size=shape)
            if rho:
                from scipy.signal import lfilter

                sd = np.sqrt(1 - rho * rho)
                eps[0] /= sd
                eps = lfilter([sd], [1, -rho], eps, axis=0)
            if scatter == "lognormal":
                sigma = math.sqrt(math.log1p((noise / 100) ** 2))
                v = center[:, None] * np.exp(sigma * eps - 0.5 * sigma**2)
            else:
                scale = noise if scatter == "gaussian" else abs(center[:, None]) * noise / 100
                v = center[:, None] + eps * scale
        xv = np.repeat(x, repeats)
        if x_error:
            xv = xv + rng.normal(scale=x_error, size=len(xv))
        require(np.isfinite(v).all(), "Simulation produced non-finite observations.")
        return np.column_stack([xv, v.ravel()]).tolist()

    a.note(
        "XY simulation · "
        + (s.get("formula") or EQUATIONS[mode])
        + ". "
        + ", ".join(f"{n}={v:g}" for n, v in zip(names, args))
        + ". "
        + ERRORS[scatter]
        + ". Observed X includes any specified measurement error. Replicates are separate rows in order at each nominal X."
    )
    if rho:
        a.note(
            "AR(1) errors follow sorted nominal X within each replicate. Correlation is on the latent normal scale. The repeated analysis need not model that dependence."
        )
    return (
        [a.names[0], "Response" if a.names[0] != "Response" else "Y"],
        len(x) * repeats,
        draw,
        (x, center, repeats),
    )


def sampler(a, s):
    mode = s.get("draw", "independent")
    require(isinstance(mode, str) and mode in DRAWS, "Choose the simulation source.")
    if mode == "xy":
        return generate_xy(a, s)
    if mode in ["rows", "shuffle"]:
        n = integer(s.get("sizes", a.n), "Resampled rows", 1, 20000)
        if mode == "rows":
            complete = [r for r in a.rows if all(not missing(v) for v in r)]
            require(len(complete) > 0, "Choose a source with complete rows.")
            if "sizes" not in s:
                n = len(complete)
            if len(complete) != a.n:
                a.note(
                    f"Resampled {len(complete)} complete rows. {a.n - len(complete)} incomplete rows were excluded."
                )
            return a.names, n, lambda rng: [complete[j] for j in rng.integers(len(complete), size=n)], None
        require(n == a.n and a.k >= 2, "Shuffle at the original size with at least two columns.")
        return (
            a.names,
            n,
            lambda rng: [r[:-1] + [a.rows[j][-1]] for r, j in zip(a.rows, rng.permutation(a.n))],
            None,
        )
    if mode == "multinomial":
        counts = np.array([[integer(v, "count", 0, 10000000) for v in row] for row in a.rows])
        totals = counts.sum(1)
        require(
            np.all(totals > 0) and a.k >= 2, "Each count row needs a positive total and at least two columns."
        )
        sizes = vector(s, "sizes", totals, 1, 10000000, True)
        prob = counts / totals[:, None]
        return a.names, a.n, lambda rng: [rng.multinomial(n, p).tolist() for n, p in zip(sizes, prob)], None
    data = [a.col(i, 1) for i in range(a.k)]
    lengths = list(map(len, data))
    sizes = vector(s, "sizes", lengths, 1, 20000, True)
    require(sum(sizes) <= 100000, "Choose a smaller total number of draws.")

    def tabulate(groups):
        return list(map(list, zip_longest(*groups, fillvalue=None)))

    if mode == "independent":
        return (
            a.names,
            int(max(sizes)),
            lambda rng: tabulate([rng.choice(g, n).tolist() for g, n in zip(data, sizes)]),
            None,
        )
    if mode == "pool":
        require(
            a.k >= 2 and sum(sizes) == sum(lengths), "Pool at least two groups and keep the total sample size."
        )
        full = np.concatenate(data)
        return (
            a.names,
            int(max(sizes)),
            lambda rng: tabulate([g.tolist() for g in np.split(rng.permutation(full), np.cumsum(sizes)[:-1])]),
            None,
        )
    means = vector(s, "means", [np.mean(g) for g in data])
    widths = vector(s, "sd", [np.std(g, ddof=1) if len(g) > 1 else 0 for g in data], 0)
    df = finite(s.get("df", 5), "Student t df", 2.01, 10000)
    trials = integer(s.get("trials", 1), "Trials", 1, 10000000)
    corr = finite(s.get("correlation", 0), "correlation", -1, 1)
    if mode == "normal" and corr:
        require(
            a.k > 1 and len(set(sizes)) == 1 and corr >= -1 / (a.k - 1),
            "Use equal group sizes and a valid common normal correlation (at least −1/(groups − 1)).",
        )
        matrix = np.full((a.k, a.k), corr)
        np.fill_diagonal(matrix, 1)
        values, vectors = np.linalg.eigh(matrix)
        root = vectors @ np.diag(np.sqrt(np.maximum(values, 0)))
        return (
            a.names,
            int(sizes[0]),
            lambda rng: (means + widths * (rng.normal(size=(sizes[0], a.k)) @ root.T)).tolist(),
            None,
        )
    require(not corr, "Only normal groups support cross-column correlation.")
    if mode == "poisson":
        require(np.min(means) >= 0, "Poisson means must be nonnegative.")
    if mode == "lognormal":
        require(np.min(means) > 0, "Lognormal means must be positive.")
    if mode == "binomial":
        require(np.min(means) >= 0 and np.max(means) <= 1, "Enter binomial success probabilities in 0–1.")

    def one(rng, n, mu, sd):
        if mode == "normal":
            return rng.normal(mu, sd, n)
        if mode == "student":
            return mu + sd * rng.standard_t(df, n) * math.sqrt((df - 2) / df)
        if mode == "uniform":
            return rng.uniform(mu - math.sqrt(3) * sd, mu + math.sqrt(3) * sd, n)
        if mode == "lognormal":
            variance = math.log1p((sd / mu) ** 2)
            return rng.lognormal(math.log(mu) - 0.5 * variance, math.sqrt(variance), n)
        if mode == "poisson":
            return rng.poisson(mu, size=n)
        if mode == "binomial":
            return rng.binomial(trials, mu, n)
        raise ValueError("Unsupported distribution.")

    return (
        a.names,
        int(max(sizes)),
        lambda rng: tabulate([one(rng, n, m, w).tolist() for n, m, w in zip(sizes, means, widths)]),
        None,
    )


def generate(a, s, piloting=False):
    mode = s.get("draw", "independent")
    names, n, draw, form = sampler(a, s)
    require(n * len(names) <= 200000, "Choose a smaller simulated worksheet.")
    start = a.int("studyStart", 0, 0, 10000000)

    def run(i):
        return {"headers": names, "rows": draw(np.random.default_rng([a.seed, start + i]))}

    if not piloting:
        sample = run(0)
        a.table("Simulated worksheet", names, sample["rows"])
        if form:
            x, y, r = form
            values = np.array(sample["rows"])
            a.table("Generating curve", ["Nominal X", "Expected Y"], np.column_stack([x, y]))
            if r > 1 and not s.get("xError"):
                a.table(
                    "Responses by replicate",
                    ["X", *[f"Replicate {k + 1}" for k in range(r)]],
                    np.column_stack([x, values[:, 1].reshape(-1, r)]),
                )
            a.plot(
                "Synthetic response",
                names[0],
                names[1],
                [series("Generating curve", "line", x, y), series("Simulated", "points", *values.T)],
            )
        elif mode not in ["rows", "shuffle", "multinomial"] and len(names) <= 24:
            groups = [np.array([v for v in group if v is not None]) for group in zip(*sample["rows"])]
            if min(map(len, groups)) >= 2:
                a.compare(groups)
        if not a.out["plots"]:
            a.plot(
                "Simulated worksheet",
                "Column",
                "Nonempty rows",
                [
                    series(
                        "Responses",
                        "bar",
                        np.arange(len(names)),
                        [sum(not missing(v) for v in g) for g in zip(*sample["rows"])],
                    )
                ],
                categories=names,
                legend=False,
            )
        a.note(
            f"Synthetic data · {DRAWS[mode]}. Seed {a.seed}, run {1 + start}. No observations were overwritten."
        )
    return names, n, run


@method(
    "simulate_design",
    "Generate a simulated worksheet",
    SIM,
    "groups",
    "Draw groups, resample rows, generate counts or simulate replicated XY responses. Keep the table as an input for another analysis.",
    ["studyConfig", "studyStart", "seed"],
    1,
    32,
)
def simulate_design(a):
    s = strict(a.opt("studyConfig", DEFAULTS), STUDY_FIELDS, "simulation")
    generate(a, s)


def select_index(value, labels, title):
    if isinstance(value, str):
        require(labels.count(value) == 1, "Choose a single " + title + " by exact name or zero-based index.")
        return labels.index(value)
    return integer(value, title, 0, len(labels) - 1)


def signature(t, row, column):
    # Include row labels (e.g. coefficient names) in addition to the column header.
    return [t["name"], t["headers"][column], [[i, v] for i, v in enumerate(row[:column]) if isinstance(v, str)]]


def numeric_cells(tables):
    out = []
    for i, t in enumerate(tables):
        for j, r in enumerate(t["rows"][:50]):
            prefix = str(r[0])[:48] if isinstance(r[0], str) else f"Row {j + 1}"
            for k, value in enumerate(r):
                if not number(value):
                    continue
                label = prefix + " · " + t["headers"][k] if len(t["rows"]) > 1 else t["headers"][k]
                out.append(
                    {
                        "table": i,
                        "row": j,
                        "column": k,
                        "label": label[:96],
                        "title": t["name"],
                        "value": value,
                        "expect": signature(t, r, k),
                    }
                )
                if len(out) >= 800:
                    return out
    return out


def resolve_metrics(s, tables):
    raw = s.get("metrics", [])
    require(isinstance(raw, list) and len(raw) <= 8, "Select up to eight output metrics.")
    if not raw:
        cells = numeric_cells(tables)
        require(cells, "The analysis needs a numeric result cell.")
        hit = next(
            (
                v
                for v in cells
                if tables[v["table"]]["headers"][v["column"]].lower() in ["p", "p value", "p (f)", "p-value"]
            ),
            cells[0],
        )
        raw = [{k: hit[k] for k in ["table", "row", "column", "label"]}]
    metrics = []
    for m in raw:
        strict(m, ["table", "row", "column", "label", "expect"], "metric")
        i = select_index(m.get("table", 0), [t["name"] for t in tables], "result table")
        t = tables[i]
        j = integer(m.get("row", 0), "result row", 0, len(t["rows"]) - 1)
        k = select_index(m.get("column", 0), t["headers"], "result column")
        r = t["rows"][j]
        require(number(r[k]) or r[k] is None, "Choose a numeric result column.")
        head = t["headers"][k]
        label = m.get("label", head)
        require(
            isinstance(label, str) and label.strip() and len(label) <= 100,
            "Name each result in 1–100 characters.",
        )
        expected = signature(t, r, k)
        require(
            "expect" not in m or m["expect"] == expected,
            "A tracked result has changed. Preview the design and choose the result again.",
        )
        identity = expected[-1]
        metrics.append((i, j, k, label.strip(), t["name"], head, identity))
    return metrics


def extract(tables, metric):
    i, j, k, _, title, header, identity = metric
    if i >= len(tables):
        return None
    t = tables[i]
    if t["name"] != title or j >= len(t["rows"]) or k >= len(t["headers"]) or t["headers"][k] != header:
        return None
    row = t["rows"][j]
    if any(row[index] != v for index, v in identity):
        return None
    return row[k] if number(row[k]) else None


def hit_rule(s, n):
    criteria = s.get("criteria", [])
    require(isinstance(criteria, list) and len(criteria) <= 12, "Choose up to 12 hit criteria.")
    match = s.get("match", "all")
    require(match in ("all", "any"), "Choose all or any for hit criteria.")
    keep = s.get("filter", "all")
    require(keep in ("all", "hits", "misses", "summary"), "Choose all simulations, hits, misses or summary.")
    require(criteria or keep in ("all", "summary"), "Define hit criteria before filtering.")
    conditions = []
    for c in criteria:
        strict(c, ["metric", "op", "value", "high"], "hit rule")
        op = c.get("op", "lt")
        require(op in ("lt", "le", "gt", "ge", "equal", "between", "outside"), "Choose a comparison.")
        index = integer(c.get("metric", 0), "metric", 0, n - 1)
        x = finite(c.get("value"), "hit threshold")
        y = finite(c.get("high"), "upper threshold", x) if op in ("between", "outside") else x
        conditions.append((index, op, x, y))

    def hit(values):
        if not conditions or any(values[j] is None for j, _, _, _ in conditions):
            return None
        checks = []
        for j, op, x, y in conditions:
            v = values[j]
            checks.append(
                dict(
                    lt=v < x,
                    le=v <= x,
                    gt=v > x,
                    ge=v >= x,
                    equal=v == x,
                    between=x <= v <= y,
                    outside=v < x or v > y,
                )[op]
            )
        return int((all if match == "all" else any)(checks))

    return keep, hit, conditions


@method(
    "study",
    "Monte Carlo study",
    SIM,
    "groups",
    "Generate repeated worksheets, rerun a selected analysis and tabulate result cells. Define a hit by effect size, significance, interval coverage or a combination.",
    ["studyConfig", "studyRuns", "studyStart", "seed", "confidence", "studyPilot"],
    1,
    32,
)
def study(a):
    from catalog import analyze

    s = strict(a.opt("studyConfig", DEFAULTS), STUDY_FIELDS, "study")
    target = s.get("method", "welch")
    require(target in SUPPORTED, "Choose a supported analysis for the repeated study.")
    settings = s.get("settings", {})
    require(
        isinstance(settings, dict) and "columns" not in settings,
        "Select input columns on the outer analysis. Use normal analysis settings here.",
    )
    meta = METHODS[target]
    require(set(settings) <= set(meta["controls"]), "Choose settings from the repeated analysis.")
    settings = dict(settings)
    start = a.int("studyStart", 0, 0, 10000000)
    pilot = a.opt("studyPilot", False)
    reps = 1 if pilot else a.int("studyRuns", 100, 2, 5000)
    names, n, draw = generate(a, s, True)
    require(
        meta["min"] <= len(names) <= meta["max"],
        f"{meta['title']} needs {meta['min']}–{meta['max']} generated columns.",
    )
    nested = sum(
        integer(settings.get(k, 0), k, 0, 50000)
        for k in ("agreementBoot", "rankPermute")
        if k in meta["controls"]
    )
    if settings.get("gofSimulation"):
        nested += integer(settings.get("iterations", 9999), "iterations", 100, 100000)
    if nested:
        require(
            nested * reps <= 100000 and nested * n * len(names) * reps <= 15000000,
            "Choose fewer nested resamples or switch off the repeated analysis’s internal resampling.",
        )
    for key in ("agreementBoot", "rankPermute"):
        if key in meta["controls"] and key not in settings:
            settings[key] = 0
            a.note("Internal resampling is off unless explicitly enabled for the repeated analysis.")
    if settings.get("posthoc") in ("tukey", "games", "dunnett"):
        cap = 12 if settings.get("posthoc") == "dunnett" else 100
        require(
            reps <= cap,
            f"Run up to {cap} simulations with this post hoc test or turn off multiple comparisons.",
        )
    heavy = target in HEAVY
    require(
        reps <= (400 if heavy else 5000),
        "Use up to 400 runs for fits or survival analyses. Change the start index for another independent batch.",
    )
    require(
        n * len(names) * reps <= (350000 if heavy else 3500000) and n <= 5000 and len(names) <= 16,
        "Choose fewer simulations, fewer generated observations or up to 16 columns.",
    )
    if target in (
        "mann_whitney",
        "wilcoxon",
        "signed_rank",
        "kruskal",
        "multi_t",
        "roc",
        "icc",
        "repeated",
        "friedman",
        "normality",
        "anova",
        "precision_recall",
        "threshold",
    ):
        require(
            reps <= 1000 and n <= 1500, "Use up to 1,000 repetitions and 1,500 observations for this analysis."
        )
    metrics = None
    runs = []
    errors = Counter()
    for i in range(reps):
        try:
            simulated = draw(i)
            result = analyze({"method": target, "table": simulated, "options": settings})
        except (ValueError, RuntimeError, ArithmeticError, np.linalg.LinAlgError) as error:
            reason = str(error)[:220]
            errors[reason] += 1
            if pilot or i == 9 and metrics is None:
                raise ValueError(
                    f"{meta['title']} could not run on the generated worksheet. " + reason
                ) from None
            runs.append((start + i + 1, None, None, reason))
            continue
        tables = result["tables"]
        if metrics is None:
            cells = numeric_cells(tables)
            if pilot:
                a.out["studyPreview"] = {"cells": cells, "notes": result["notes"][:6]}
                a.table("Simulated worksheet", names, simulated["rows"])
                for t in tables[:12]:
                    a.table(t["name"], t["headers"], t["rows"][:50])
                a.out["plots"] = result["plots"][:2]
                a.note(
                    "Preview of the first simulated worksheet and its analysis. Skip this preview for a full run. Each displayed analysis table is limited to 50 rows."
                )
                return
            metrics = resolve_metrics(s, tables)
            keep, hit, criteria = hit_rule(s, len(metrics))
        values = [extract(tables, m) for m in metrics]
        runs.append((start + i + 1, values, hit(values), ""))
    require(metrics, "Every analysis failed. Change the study design.")
    labels = [str(i + 1) + ". " + m[3] for i, m in enumerate(metrics)]
    summary = []
    for i, label in enumerate(labels):
        values = np.array([v[i] for _, v, _, _ in runs if v and v[i] is not None])
        if not len(values):
            summary.append([label, 0, reps] + [None] * 6)
            continue
        sd = np.std(values, ddof=1) if len(values) > 1 else None
        summary.append(
            [
                label,
                len(values),
                reps - len(values),
                np.mean(values),
                sd,
                None if sd is None else sd / np.sqrt(len(values)),
                *np.quantile(values, [a.alpha / 2, 0.5, 1 - a.alpha / 2]),
            ]
        )
        # Fit results on an exact line can differ by one unit in the last place.
        # Avoid indistinguishable bin edges and divide-by-zero in NumPy.
        lo, hi = np.min(values), np.max(values)
        span = max(abs(lo), abs(hi), 1e-14)
        if hi - lo < 1e-12 * span:
            half = span / 100
            count, edges = [len(values)], np.array([lo - half, hi + half])
        else:
            count, edges = np.histogram(values, bins=min(42, max(5, int(np.sqrt(len(values))))))
        a.plot(
            "Simulation · " + label,
            label,
            "Count",
            [series("Simulations", "hist", edges[:-1] / 2 + edges[1:] / 2, count, edges[:-1], edges[1:])],
            legend=False,
        )
    valid_runs = len(runs) - sum(errors.values())
    a.highlight(("Runs", reps), ("Completed", valid_runs), ("Seed", a.seed))
    a.table(
        "Monte Carlo estimates",
        [
            "Result",
            "Finite",
            "Unavailable",
            "Mean",
            "SD",
            "MCSE of mean",
            f"Q{50 * a.alpha:.4g}",
            "Median",
            f"Q{100 - 50 * a.alpha:.4g}",
        ],
        summary,
    )
    a.table(
        "Tracked cells",
        ["Metric", "Table", "Row (1-based)", "Column"],
        [[label, m[4], m[1] + 1, m[5]] for label, m in zip(labels, metrics)],
    )
    if criteria:
        valid = [(i, h) for i, _, h, _ in runs if h is not None]
        hits = sum(h for _, h in valid)
        n = len(valid)
        p = hits / n if n else None
        ci = (
            stats.binomtest(hits, n).proportion_ci(confidence_level=a.level, method="wilson")
            if n
            else (None, None)
        )
        a.table(
            "Hits",
            [
                "Runs",
                "Evaluable",
                "Unclassified",
                "Hits",
                "Misses",
                "Fraction",
                "MCSE",
                f"{100 * a.level:g}% Wilson low",
                f"{100 * a.level:g}% Wilson high",
            ],
            [[reps, n, reps - n, hits, n - hits, p, math.sqrt(p * (1 - p) / n) if n else None, *ci]],
        )
        a.table(
            "Hit criteria",
            ["Match", "Metric", "Test", "Threshold", "Upper"],
            [
                [s.get("match", "all"), labels[index], op, x, y if op in ("between", "outside") else ""]
                for index, op, x, y in criteria
            ],
        )
        if n:
            a.highlight(("Hit fraction", p), ("Hits", hits), ("Evaluable", n), ("Runs", reps))
            x, h = zip(*valid)
            a.plot(
                "Cumulative hit fraction",
                "Simulation",
                "Fraction",
                [series("Hits", "line", x, np.cumsum(h) / np.arange(1, n + 1))],
                legend=False,
            )
        a.note(
            "All criteria must be evaluable for a run to be classified. The Wilson interval describes Monte Carlo uncertainty in the hit fraction among evaluable runs."
        )
    if keep != "summary":
        rows = [
            [i, *(v or [None] * len(metrics)), h, e]
            for i, v, h, e in runs
            if keep == "all" or h == int(keep == "hits")
        ]
        if rows:
            a.table("Simulations · " + keep, ["Run", *labels, "Hit", "Failure"], rows)
        else:
            a.note("No simulations passed the selected display filter.")
    if errors:
        a.table("Failed analyses", ["Reason", "Runs"], sorted(errors.items(), key=lambda z: -z[1]))
    a.note(
        f"Synthetic simulation. {meta['title']} · {DRAWS[s.get('draw', 'independent')]}. Seed {a.seed}, runs {start + 1}–{start + reps}. Reuse the seed and design to compare analyses on identical draws."
    )
    a.note(
        "Summary statistics include all finite estimates before filtering. Quantiles describe the simulated distribution. MCSE measures simulation precision under the chosen assumptions. Check failures and unavailable estimates for selection effects."
    )
