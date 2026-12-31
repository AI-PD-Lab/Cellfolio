"""Named comparisons and model-based simultaneous intervals for the data editor.

Use the actual model covariance for every linear combination, including in
repeated designs. A joint reference distribution requires a common scale.
"""

from __future__ import annotations

import json
import math
import numpy as np
from scipy import stats
from core import require, adjust, finite

PLAN_HELP = (
    "Set the method's contrastSelector to planned (contrastSet on factorial designs, posthoc for wide one-way data, "
    'longFollow for long data, summaryFollow for summaries). For one-way data set factors to ["Group"] '
    "and use the column header or group name as the single text label in each cell. "
    "For other models use factor column names in assigned order and exact text labels, "
    "even for numeric codes. Omit subject, covariate and response columns. Give 1–60 distinct "
    "comparisons. Each has 2–32 different cells and nonzero weights summing to zero. The estimate "
    "is the weighted sum of cell means, or group slopes for longitudinal regression. "
    "Use family=named to adjust each named set separately. The default pools all comparisons. "
    'Example: {"factors":["Group","Visit"],"rows":[{"name":"Change in A","family":"Changes",'
    '"terms":[{"cell":["A","Post"],"weight":1},{"cell":["A","Pre"],"weight":-1}]}]}.'
)
ONE_WAY = {"anova", "welch_anova", "brown_forsythe", "repeated", "anova_long", "summary_anova"}
JOINT = {
    "anova",
    "anova_long",
    "summary_anova",
    "factorial",
    "ancova",
    "mixed",
    "mixed_factorial",
    "longitudinal",
    "nested",
}
RANGE = {"factorial", "nested"}
TITLES = {
    "bonferroni": "Bonferroni",
    "sidak": "Šidák",
    "tukey": "Tukey–Kramer",
    "maxT": "Single-step max |t|",
}


def register(controls, methods, select, number):
    controls.update(
        contrastPlan=dict(label="Planned comparisons", type="contrastPlan", default={}, help=PLAN_HELP),
        contrastInference=select(
            "Contrast intervals",
            "pointwise=Pointwise · adjust p separately|bonferroni=Bonferroni|sidak=Šidák · independent tests|tukey=Tukey–Kramer|maxT=Joint · maximum statistic",
        ),
        contrastDraws=number("Joint simulations", 50000, 10000, 250000, 1),
    )
    controls["contrastInference"]["help"] = (
        "Pointwise uses the adjust setting for p values. The other choices set both intervals "
        "and p values, separately in each family. Tukey–Kramer requires all pairs from one set "
        "of independent means per family with a common error estimate. maxT uses the fitted "
        "covariance, a common residual df or Wald z inference, contrastDraws and seed."
    )
    for name in ("posthoc", "summaryFollow", "longFollow"):
        controls[name]["choices"].append(["planned", "Choose comparisons…"])
    for key, m in methods.items():
        fields = m["controls"]
        if "contrastSet" not in fields and key not in ONE_WAY:
            continue
        selector = "contrastSet"
        if key in ONE_WAY:
            m["comparisonInput"] = {"anova_long": "long", "summary_anova": "summary"}.get(key, "columns")
            selector = {"anova_long": "longFollow", "summary_anova": "summaryFollow"}.get(key, "posthoc")
        m["contrastSelector"] = selector
        i = fields.index(selector)
        fields.insert(i + 1, "contrastPlan")
        if "family" not in fields:
            fields.insert(i + 2, "family")
        choices = m.setdefault("choices", {})
        choices["family"] = (
            ["study", "slice", "factor", "named"] if "contrastFactor" in fields else ["study", "named"]
        )
        choices["contrastInference"] = ["pointwise", "bonferroni", "sidak"]
        i = fields.index("adjust")
        fields.insert(i, "contrastInference")
        if key in RANGE:
            choices["contrastInference"].append("tukey")
        if key in JOINT:
            choices["contrastInference"].append("maxT")
            fields[i + 1 : i + 1] = ["contrastDraws"] + ([] if "seed" in fields else ["seed"])


def read_plan(a, factors, cells):
    plan = a.opt("contrastPlan", {})
    require(
        isinstance(plan, dict)
        and set(plan) == {"factors", "rows"}
        and isinstance(plan["rows"], list)
        and 1 <= len(plan["rows"]) <= 60,
        "Add 1–60 comparisons to the plan.",
    )
    require(plan["factors"] == list(factors), "The assigned factors changed. Review the comparison plan.")
    require(
        len(json.dumps(plan, ensure_ascii=False, separators=(",", ":")).encode("utf-16-le")) <= 60000,
        "The plan is too long. Use fewer comparisons or shorter names.",
    )
    lookup = {group: j for j, group in enumerate(cells)}
    names, vectors, rows, report = set(), set(), [], []
    named = a.opt("family", "study") == "named"
    for i, comp in enumerate(plan["rows"], 1):
        require(
            isinstance(comp, dict) and set(comp) <= {"name", "family", "terms"},
            "Use name, family and terms for each comparison.",
        )
        name = comp.get("name")
        require(
            isinstance(name, str) and 0 < len(name) <= 100 and name.strip() == name and name not in names,
            "Give each comparison a distinct name of 1–100 characters.",
        )
        names.add(name)
        family = comp.get("family", "")
        require(
            isinstance(family, str)
            and len(family) <= 60
            and family.strip() == family
            and (family or not named),
            "Give each set of comparisons a family name of 1–60 characters.",
        )
        terms = comp.get("terms")
        require(isinstance(terms, list) and 2 <= len(terms) <= 32, f"{name} needs 2–32 cells.")
        weights = np.zeros(len(cells))
        for term in terms:
            require(
                isinstance(term, dict) and set(term) == {"cell", "weight"},
                f"Give a cell and weight for each term in {name}.",
            )
            key = term["cell"]
            require(
                isinstance(key, list)
                and len(key) == len(factors)
                and all(isinstance(s, str) for s in key)
                and tuple(key) in lookup,
                f"{name} refers to an unavailable cell. Review the factor levels.",
            )
            j = lookup[tuple(key)]
            require(weights[j] == 0, f"Use each cell only once in {name}.")
            value = finite(term["weight"], "Weight", -1e6, 1e6)
            require(abs(value) >= 1e-8, f"Remove terms with zero or very small weights in {name}.")
            weights[j] = value
        require(abs(math.fsum(weights)) <= 1e-10 * sum(abs(weights)), f"Weights in {name} must sum to zero.")
        signature = tuple(np.round(weights / weights[np.argmax(abs(weights))], 13))
        require(signature not in vectors, f"{name} repeats a comparison already in the plan.")
        vectors.add(signature)
        group = family if named else "All planned"
        rows.append((name, group, weights))
        for j in np.flatnonzero(weights):
            report.append([name, group, *cells[j], weights[j]])
    a.table("Planned coefficients", ["Comparison", "Family", *factors, "Weight"], report)
    return rows


def max_reference(cov, vectors, dof, n, seed):
    """Simulate maxima in batches. The same residual scale applies to every t within a draw."""
    v = np.stack(vectors)
    joint = v @ cov @ v.T
    errors = np.sqrt(np.diag(joint))
    corr = joint / errors[:, None] / errors[None, :]
    values, axes = np.linalg.eigh((corr + corr.T) / 2)
    require(min(values) >= -1e-8, "The covariance of the comparisons is not positive semidefinite.")
    keep = values > 1e-12
    root = axes[:, keep] * np.sqrt(values[keep])
    rng = np.random.default_rng(seed)
    maxima = np.empty(n)
    for i in range(0, n, 2048):
        batch = min(2048, n - i)
        trial = rng.standard_normal((batch, root.shape[1])) @ root.T
        v = np.max(abs(trial), axis=1)
        if dof is not None:
            v *= np.sqrt(dof / rng.chisquare(dof, size=batch))
        maxima[i : i + batch] = v
    return np.sort(maxima)


def adjust_families(a, details, vectors, keys, cov, df, *, independent=False, planned=False):
    """Details retain Level, Reference, estimate, SE, interval, statistic and unadjusted p."""
    method = a.opt("contrastInference", "pointwise")
    correction = a.opt("adjust", "holm") if method == "pointwise" else method
    family = a.opt("family", "study")
    groups = {}
    for i, key in enumerate(keys):
        group = key if family in {"slice", "named"} else key[:1] if family == "factor" else ()
        groups.setdefault(group, []).append(i)
    varying = callable(df)
    if method == "maxT":
        require(
            not varying and a.key in JOINT,
            "For a joint distribution use common residual degrees of freedom or large-sample Wald inference.",
        )
        n = a.int("contrastDraws", 50000, 10000, 250000)
        require(
            n * a.alpha >= 10, "Increase joint simulations or lower the confidence level to resolve this tail."
        )
        require(
            max(map(len, groups.values())) <= 128
            and n * sum(len(g) for g in groups.values() if len(g) > 1) <= 16000000,
            "Use fewer contrasts or simulations. Allow up to 128 tests per family and 16 million simulated statistics.",
        )
    if method == "tukey":
        require(
            independent and a.opt("contrastSet", "all") == "all",
            "Tukey–Kramer needs all pairs of independent means in the full model.",
        )
        require(
            all(len({keys[i] for i in indices}) == 1 for indices in groups.values()),
            "Choose one comparison set per family for Tukey–Kramer.",
        )
        require(len(details) <= 800, "Use up to 800 pairs for Tukey–Kramer.")
    simulation, crit_cache = [], {}
    for ordinal, indices in enumerate(groups.values()):
        m = len(indices)
        raw = np.array([details[i][-1] for i in indices])
        statistic = np.array([abs(details[i][8]) for i in indices])
        q = None
        if method == "maxT" and m > 1:
            maxima = max_reference(cov, [vectors[i] for i in indices], df, n, [a.seed, ordinal])
            ps = (1 + n - np.searchsorted(maxima, statistic, side="left")) / (n + 1)
            q = maxima[math.ceil(a.level * (n + 1)) - 1]
            for i, p in zip(indices, ps):
                r = details[i]
                simulation.append(
                    [
                        r[0] if planned else " · ".join([r[0], r[1], r[2] + " − " + r[3]]),
                        ordinal + 1,
                        n,
                        q,
                        p,
                        math.sqrt(p * (1 - p) / n),
                    ]
                )
            # A simulated family estimate can dip below a highly precise marginal tail.
            # Enforce the single-test bound for reported results and intervals.
            ps = np.maximum(raw, ps)
        elif method == "tukey" and m > 1:
            count = (1 + math.isqrt(1 + 8 * m)) // 2
            require(count * (count - 1) // 2 == m, "Tukey–Kramer needs a complete comparison set.")
            if count not in crit_cache:
                crit_cache[count] = stats.studentized_range.ppf(a.level, count, df) / math.sqrt(2)
            q = crit_cache[count]
            ps = np.maximum(raw, stats.studentized_range.sf(statistic * math.sqrt(2), count, df))
        else:
            ps = adjust(raw, correction) if m > 1 else raw
        alpha = (
            a.alpha / m
            if method == "bonferroni"
            else -math.expm1(math.log1p(-a.alpha) / m)
            if method == "sidak"
            else a.alpha
        )
        for i, p in zip(indices, ps):
            r = details[i]
            require(np.isfinite(p), "The selected adjustment could not be calculated.")
            if method != "pointwise" and m > 1:
                dof = r[9] if varying else df
                base = stats.t.isf(alpha / 2, dof) if dof is not None else stats.norm.isf(alpha / 2)
                multiplier = max(base, q) if q is not None else base
                require(np.isfinite(multiplier), "Use a lower confidence level.")
                r[6:8] = [r[4] - multiplier * r[5], r[4] + multiplier * r[5]]
            r.extend([p, m])
    title = TITLES.get(correction, correction)
    if method == "maxT":
        title = "Single-step max |t|" if df is not None else "Single-step max |z|"
        if simulation:
            a.table(
                "Joint simulations",
                ["Comparison", "Family index", "Draws", "Critical value", "Simulated p", "MC SE"],
                simulation,
            )
            a.note(
                f"{title} uses {n:,} draws per multi-test family and seed {a.seed}. Simulated p values include a plus-one correction. Reported p values and interval widths are at least their marginal values. MC SE describes simulation uncertainty."
            )
            if df is None:
                a.note("Joint Wald z inference uses a normal approximation with the fitted covariance.")
    if method == "sidak" or correction in ("sidak", "holm-sidak"):
        a.note("Šidák control assumes independent tests. Use Bonferroni if that assumption is in doubt.")
    scope = {
        "study": "across all reported comparisons",
        "factor": "within each factor",
        "slice": "within each factor and combination of other levels",
        "named": "within each named family",
    }[family]
    if method == "pointwise":
        a.note(
            f"Contrast intervals are pointwise. Adjustment is {title} {scope}."
            if correction != "none"
            else "Contrast intervals are pointwise. P values are unadjusted."
        )
    else:
        a.note(
            f"{title} adjusts the p values and confidence intervals {scope}. The intervals on individual estimates remain pointwise."
        )
    return title


def group_plan(a, names, means, variances, n, pooled, paired=None):
    """Use one plan for column groups, long observations and supplied summaries."""
    from designs import contrasts

    if paired is not None:
        # Sampling covariance of the vector of means in a matched study.
        covariance = np.cov(np.asarray(paired, dtype=float), ddof=1) / n[0]
        df = n[0] - 1
        a.note("Each planned contrast uses the covariance of the complete matched rows.")
    elif pooled:
        df = sum(n) - len(n)
        mse = np.dot(n - 1, variances) / df
        covariance = np.diag(mse / n)
        a.note("Planned comparisons use the ANOVA residual variance pooled across independent groups.")
    else:
        require(
            a.opt("contrastInference", "pointwise") != "maxT",
            "Joint simulation requires a common within-group variance.",
        )
        covariance = np.diag(variances / n)

        def df(w):
            parts = variances * w * w / n
            return np.sum(parts) ** 2 / np.sum(parts**2 / (n - 1))

        a.note(
            "Independent group variances are estimated separately. Each contrast has Welch–Satterthwaite degrees of freedom."
        )
    contrasts(a, ["Group"], [names], means, covariance, df, plot=False)
