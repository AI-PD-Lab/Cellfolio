"""Formula terms, categorical contrasts and same-row regression comparisons.

Model text describes column roles only. No user expression is evaluated.
Predictor letters follow the selected order, independent of worksheet names.
"""

import math
import re
import warnings
from itertools import combinations, product

import numpy as np
from core import ci_header, finite, method, missing, require, series
from evidence import forest_graph
from scipy import special, stats

SECTION = "Regression & curves"
KEYWORDS = {
    "regression_models": "linear logistic poisson compare multiple regression interaction polynomial dummy coding predictors adjusted means effects confidence interval F test likelihood ratio variables AICc",
    "best_subsets": "best subset regression variable selection predictors model weights AICc BIC Mallows Cp PRESS exhaustive all subsets",
}
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
COMMON = [
    "termCoding",
    "termScale",
    "termContrast",
    "termScore",
    "termDetail",
    "termFocal",
    "termBy",
    "termCovariance",
    "termDiagnostics",
    "confidence",
]


def register(c, a, select, number, check, vector):
    c.update(
        termModels={
            "type": "modelTerms",
            "label": "Models",
            "default": "all",
            "maximum": 1800,
            "syntax": "One model per line, up to 12. A + B, A*B, A:B, A^2, 1 or all. Letters follow the selected predictor order. An intercept is included.",
        },
        termFamily=select("Regression", "normal=Linear|logit=Logistic · 0 or 1|poisson=Poisson · counts"),
        termScale=select("Numeric predictors", "raw=As entered|center=Center|standard=Standardize"),
        termContrast=select("Categorical contrasts", "reference=Reference level|sum=Sum to zero"),
        termCoding={
            "type": "modelCoding",
            "label": "Categorical predictors",
            "default": {},
            "syntax": 'Map predictor letters to reference levels, e.g. {"B":"North","C":null}. Text predictors are categorical automatically. Null uses the first observed level.',
        },
        termScore=select("Rank models by", "aicc=AICc|aic=AIC|bic=BIC"),
        termDetail=number("Detailed results · 0 for top rank", 0, 0, 4096, 1),
        termCovariance=check("Show coefficient covariance and correlations", False),
        termDiagnostics=check("Include observation influence", True),
        termFocal={"type": "modelColumn", "label": "Adjusted response", "default": "auto"},
        termBy={"type": "modelColumn", "label": "Split by", "default": "none"},
        termMandatory=vector("Always keep · predictor letters"),
        termSize=number("Max predictor groups · 0 for all", 0, 0, 10, 1),
        termKeep=number("Models to display", 20, 1, 100, 1),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return
    x = rng.uniform(-2.2, 2.2, 92)
    z = rng.normal(size=len(x))
    settings = rng.choice(["North", "East", "West"], size=len(x))
    baseline = np.select([settings == "East", settings == "West"], [2.3, -1.2], default=0)
    y = (
        4
        + 1.6 * x
        + baseline
        + 0.7 * z
        + 0.46 * np.square(x)
        + 1.2 * x * (settings == "West")
        + rng.normal(0, 0.82, len(x))
    )
    return ["Input", "Site", "Offset", "Response"], [[a, b, c, d] for a, b, c, d in zip(x, settings, z, y)]


def letter(s, k):
    require(
        isinstance(s, str) and len(s) == 1 and s.upper() in LETTERS[:k],
        "Choose a predictor letter from A to " + LETTERS[k - 1] + ".",
    )
    return LETTERS.index(s.upper())


def split_term(text, k):
    text = text.strip().upper()
    if text in ("ALL", "."):
        return [((i, 1),) for i in range(k)]
    if text == "1":
        return []
    parts = text.split(":")
    require(1 <= len(parts) <= 3, "Use up to three predictors per interaction.")
    result = []
    for token in parts:
        match = re.fullmatch(r"([A-Z])(?:\^([1-6]))?", token)
        require(
            match is not None,
            "Use column letters, powers A^2 to A^6, interactions A:B, or A*B for all lower terms.",
        )
        result.append((letter(match[1], k), int(match[2] or 1)))
    require(len({i for i, _ in result}) == len(parts), "Use A^2 for a squared term instead of A:A.")
    return [tuple(sorted(result))]


def parse(spec, k):
    require(isinstance(spec, str) and 0 < len(spec) <= 1800, "Enter one or more models.")
    models = []
    for expr in re.split(r"[\n;|]", spec):
        expr = re.sub(r"\s+", "", expr).replace("×", "*")
        if not expr:
            continue
        terms = []
        for text in expr.split("+"):
            if "*" in text:
                factors = text.split("*")
                require(
                    2 <= len(factors) <= 3 and all(re.fullmatch(r"[a-zA-Z]", t) for t in factors),
                    "Use A*B or A*B*C for a complete interaction model.",
                )
                pieces = [
                    ":".join(group)
                    for size in range(1, len(factors) + 1)
                    for group in combinations(factors, size)
                ]
            else:
                pieces = [text]
            for piece in pieces:
                for t in split_term(piece, k):
                    if t not in terms:
                        terms.append(t)
        require(len(terms) <= 60, "Use at most 60 terms per model.")
        require(not any(set(x) == set(terms) for x in models), "Each comparison model must be different.")
        models.append(tuple(terms))
    require(1 <= len(models) <= 12, "Enter 1–12 models, separated by a new line or semicolon.")
    return models


def describe(terms):
    return (
        " + ".join(":".join(LETTERS[i] + (f"^{p}" if p != 1 else "") for i, p in term) for term in terms) or "1"
    )


def as_level(x):
    if isinstance(x, (int, float)) and not isinstance(x, bool):
        return str(int(x)) if int(x) == x else str(x)
    return str(x).strip()


def numeric(vals):
    try:
        return np.isfinite(np.array(vals, float)).all()
    except (TypeError, ValueError, OverflowError):
        return False


class PredictorMatrix:
    """Common predictor coding for regression and time-to-event models."""

    def __init__(self, a, terms, names, rows):
        self.terms = list(dict.fromkeys(terms))
        self.needed = sorted({i for t in self.terms for i, _ in t})
        self.k = len(names)
        self.n = len(rows)
        self.raw = rows
        self.levels = {}
        self.scale = {}
        self.names = {}
        self.names_raw = {}
        self.sum = a.opt("termContrast", "reference") == "sum"
        self.scale_type = a.opt("termScale", "raw")
        coding = a.opt("termCoding", {})
        require(isinstance(coding, dict), "Map predictor letters to categorical reference levels.")
        refs = {}
        for key, val in coding.items():
            i = letter(key, self.k)
            require(
                i not in refs
                and (val is None or isinstance(val, (str, int, float)) and not isinstance(val, bool)),
                "Use one reference level per factor.",
            )
            refs[i] = val
        record = []
        self.values = {}
        for i in self.needed:
            name = names[i]
            values = [r[i] for r in self.raw]
            self.names_raw[i] = name
            if i in refs or not numeric(values):
                present = [as_level(x) for x in values]
                levels = list(dict.fromkeys(present))
                require(
                    2 <= len(levels) <= 30,
                    f"{name} must have 2–30 observed levels. Check the column type and missing values.",
                )
                ref = as_level(refs[i]) if refs.get(i) is not None else levels[0]
                require(ref in levels, f"Reference level {ref} is not present for {name}.")
                self.levels[i] = [ref] + [v for v in levels if v != ref]
                self.names[i] = [f"{name} [{x}]" for x in self.levels[i][1:]]
                self.values[i] = np.asarray(present, dtype=object)
                record.append(
                    [
                        LETTERS[i],
                        name,
                        "Sum contrast" if self.sum else "Reference coding",
                        ref,
                        " · ".join(self.levels[i]),
                        None,
                        None,
                    ]
                )
            else:
                x = np.array([finite(r, name) for r in values])
                require(
                    np.isfinite(x).all() and np.max(np.abs(x)) <= 1e40, f"Rescale extreme values in {name}."
                )
                u = np.mean(x) if self.scale_type != "raw" else 0
                sd = x.std(ddof=1) if self.scale_type == "standard" else 1
                require(sd > 0, f"Cannot standardize a constant predictor, {name}.")
                self.scale[i] = (u, sd)
                self.names[i] = [name]
                self.values[i] = x
                record.append([LETTERS[i], name, "Numeric", None, None, u, sd])
        self.labels = ["Intercept"]
        self.indices = {}
        for term in self.terms:
            names = []
            for j, p in term:
                require(j not in self.levels or p == 1, "Powers require a numeric predictor.")
                names.append([x + (f"^{p}" if p > 1 else "") for x in self.names[j]])
            size = math.prod(len(l) for l in names)
            first = len(self.labels)
            require(
                first + size <= 128,
                "Use fewer model terms or factor levels. The plans have over 128 distinct coefficients.",
            )
            self.labels.extend(" × ".join(values) for values in product(*names))
            self.indices[term] = list(range(first, first + size))
        require(len(self.labels) * self.n <= 1600000, "Choose a smaller table or fewer regression terms.")
        self.coding = record
        self.X = self.build(self.terms, self.values)

    def report_coding(self, a):
        a.table(
            "Predictor coding",
            ["Letter", "Predictor", "Type", "Reference or omitted level", "Levels", "Subtract", "Divide by"],
            self.coding,
        )
        if self.levels:
            a.note(
                "The omitted level has the negative sum of the other level effects."
                if self.sum
                else "Each categorical coefficient is relative to the reference level shown in Predictor coding."
            )
        if self.scale_type != "raw":
            a.note(
                "Numeric predictors are transformed before powers and interactions using the training rows only."
            )

    def encode(self, i, p, values):
        x = values[i]
        if i in self.levels:
            ref, *levels = self.levels[i]
            result = np.column_stack([x == v for v in levels]).astype(float)
            if self.sum:
                result[x == ref] = -1.0
            return result
        u, s = self.scale[i]
        return (((x - u) / s) ** p)[:, None]

    def build(self, terms, values, n=None):
        blocks = [np.ones((n or self.n, 1))]
        for term in terms:
            z = self.encode(*term[0], values)
            for atom in term[1:]:
                v = self.encode(*atom, values)
                z = (z[:, :, None] * v[:, None, :]).reshape(len(z), -1)
            blocks.append(z)
        X = np.column_stack(blocks)
        require(np.isfinite(X).all(), "Rescale predictors or choose lower powers.")
        return X

    def columns(self, terms):
        return [0] + [col for t in terms for col in self.indices[t]]


class Design(PredictorMatrix):
    def __init__(self, a, terms):
        self.a = a
        self.terms = list(dict.fromkeys(terms))
        self.needed = sorted({i for t in self.terms for i, _ in t})
        self.k = a.k - 1
        self.yname = a.names[-1]
        self.family = a.opt("termFamily", "normal")
        self.raw = []
        self.ids = []
        self.unknown = []
        self.y = []
        for j, r in enumerate(a.rows):
            if any(missing(r[i]) for i in self.needed):
                a._dropped.add((j, None))
                continue
            if missing(r[-1]):
                self.unknown.append((j + 1, r))
                continue
            self.raw.append(r)
            self.ids.append(j + 1)
            self.y.append(finite(r[-1], f"{self.yname} in row {j + 1}"))
        self.y = np.asarray(self.y, float)
        self.n = len(self.y)
        require(self.n >= 4, "Use at least four complete training rows across the candidate terms.")
        require(self.n + len(self.unknown) <= 50000, "Select up to 50,000 rows.")
        require(np.ptp(self.y) > 0, "The observed outcome must vary.")
        if self.family == "logit":
            require(set(self.y) == {0.0, 1.0}, "Choose an outcome containing 0 and 1.")
        if self.family == "poisson":
            require(
                np.all((self.y >= 0) & (self.y == np.floor(self.y))),
                "Poisson outcomes must be nonnegative whole counts.",
            )
        super().__init__(a, self.terms, a.names[:-1], self.raw)
        self.report_coding(a)
        self.novel = []
        self.future = []
        for j, r in self.unknown:
            row = {}
            valid = True
            for i in self.needed:
                val = r[i]
                if i in self.levels:
                    val = as_level(val)
                    if val not in self.levels[i]:
                        valid = False
                        self.novel.append([j, a.names[i], val, "Level absent from training rows"])
                        continue
                else:
                    val = finite(val, a.names[i])
                row[i] = val
            if valid:
                self.future.append((j, row))
        a.table("Unseen levels", ["Row", "Predictor", "Level", "Reason"], self.novel)
        if self.novel:
            a.note("Predictions for unobserved categorical levels are omitted.")
        a.note(
            "Models use the same complete rows for the union of their predictors. Blank outcomes are reserved for prediction."
        )


def valid_rank(X):
    norms = np.linalg.norm(X, axis=0)
    if np.any(norms == 0) or not np.isfinite(norms).all():
        return False
    return np.linalg.matrix_rank(X / norms) == X.shape[1]


def model_fit(d, terms):
    import statsmodels.api as sm
    from statsmodels.tools.sm_exceptions import (
        PerfectSeparationError,
        PerfectSeparationWarning,
    )

    X = d.X[:, d.columns(terms)]
    require(
        X.shape[1] < d.n and valid_rank(X),
        "The model "
        + describe(terms)
        + " is rank deficient or too large. Remove redundant terms or include more observations.",
    )
    require(
        np.linalg.matrix_rank(X) == X.shape[1],
        "Center or standardize the predictors to stabilize the design matrix.",
    )
    if d.family == "normal":
        r = sm.OLS(d.y, X).fit()
        require(
            r.ssr > 1e-22 * np.sum((d.y - d.y.mean()) ** 2),
            "The fit is exact. Residual variance cannot be estimated reliably.",
        )
        return r
    family = sm.families.Binomial() if d.family == "logit" else sm.families.Poisson()
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", PerfectSeparationWarning)
            r = sm.GLM(d.y, X, family=family).fit(maxiter=120)
    except (PerfectSeparationWarning, PerfectSeparationError, ValueError, np.linalg.LinAlgError, OverflowError):
        raise ValueError(
            "Check separation, sparse levels or extreme values in " + describe(terms) + "."
        ) from None
    require(
        r.converged and np.isfinite(r.bse).all() and np.isfinite(r.llf) and np.max(np.abs(X @ r.params)) < 70,
        "Unstable regression. Check for separation or reduce the number of terms in " + describe(terms) + ".",
    )
    return r


def metrics(d, terms, ll, model_id):
    n = d.n
    p = len(d.columns(terms))
    k = p + int(d.family == "normal")
    aic = 2 * k - 2 * ll
    return {
        "model": model_id,
        "terms": terms,
        "p": p,
        "k": k,
        "ll": ll,
        "aic": aic,
        "bic": math.log(n) * k - 2 * ll,
        "aicc": aic + 2 * k * (k + 1) / (n - k - 1) if n > k + 1 else None,
    }


def candidates(d):
    k = d.k
    a = d.a
    raw = a.opt("termMandatory", "")
    values = raw if isinstance(raw, list) else [x for x in re.split(r"[\s,;+]+", raw.strip()) if x]
    keep = {letter(key, k) for key in values}
    require(len(keep) == len(values), "List each required predictor once.")
    size = a.int("termSize", 0, 0, 10) or k
    size = min(k, size)
    require(len(keep) <= size, "Set a maximum size at least as large as the required predictor set.")
    other = [j for j in range(k) if j not in keep]
    require(d.X.shape[1] <= 56, "Limit the predictors to 55 independent contrast columns.")
    r = np.linalg.qr(np.column_stack([d.X, d.y]), mode="r")
    X, y = r[:, :-1], r[:, -1]
    result = []
    fail = 0
    sst = np.sum((d.y - d.y.mean()) ** 2)
    for count in range(size - len(keep) + 1):
        for chosen in combinations(other, count):
            terms = tuple(((j, 1),) for j in sorted(keep.union(chosen)))
            z = X[:, d.columns(terms)]
            if z.shape[1] >= d.n or not valid_rank(z):
                fail += 1
                continue
            beta, _, rank, _ = np.linalg.lstsq(z, y, rcond=None)
            if rank < z.shape[1]:
                fail += 1
                continue
            rss = np.sum((y - z @ beta) ** 2)
            require(
                rss > 1e-22 * sst,
                "At least one candidate fits the outcome exactly. Remove duplicate outcome columns, or limit model size.",
            )
            ll = -d.n * 0.5 * (math.log(2 * math.pi * rss / d.n) + 1)
            rec = metrics(d, terms, ll, len(result) + 1)
            rec["rss"] = rss
            result.append(rec)
    require(result, "No estimable subset. Remove redundant predictors or collect more rows.")
    # Mallows Cp uses one common residual variance estimated from the
    # additive model with every predictor, even if a model size cap is set.
    if d.n > X.shape[1] and valid_rank(X):
        beta = np.linalg.lstsq(X, y, rcond=None)[0]
        rss = np.sum((y - X @ beta) ** 2)
        if rss > 1e-22 * sst:
            mse = rss / (d.n - X.shape[1])
            for m in result:
                m["cp"] = m["rss"] / mse - d.n + 2 * m["p"]
            a.note(
                "Mallows Cp uses the residual mean square of the full additive model. Its parameter count includes the intercept."
            )
    if fail:
        a.note(
            f"{fail} oversized or singular subsets were excluded. Weights describe only the remaining models."
        )
    a.note(
        "Subsets enter categorical predictors as whole groups. This exploratory search does not adjust coefficient intervals or p values for model selection. Validate the selected model with independent data."
    )
    return result


def compare(d, models, fits):
    rows = []
    for one, two in combinations(sorted(models, key=lambda m: m["p"]), 2):
        df = two["p"] - one["p"]
        if not df:
            continue
        small = fits[one["model"]]
        big = fits[two["model"]]
        X = small.model.exog
        Z = big.model.exog
        # A formula can be nested algebraically even when the written terms
        # differ. Check the actual fitted column spaces at this design.
        q = np.linalg.qr(Z, mode="reduced")[0]
        if np.max(np.linalg.norm(X - q @ (q.T @ X), axis=0) / np.linalg.norm(X, axis=0)) > 1e-8:
            continue
        if d.family == "normal":
            stat = max(0, (small.ssr - big.ssr) / df / big.mse_resid)
            rows.append(
                [
                    one["model"],
                    two["model"],
                    "Extra sum of squares F",
                    df,
                    big.df_resid,
                    stat,
                    stats.f.sf(stat, df, big.df_resid),
                ]
            )
        else:
            stat = max(0, 2 * (big.llf - small.llf))
            rows.append(
                [one["model"], two["model"], "Likelihood ratio χ²", df, None, stat, stats.chi2.sf(stat, df)]
            )
    d.a.table("Nested comparisons", ["Reduced", "Full", "Test", "df", "Residual df", "Statistic", "p"], rows)
    if len(models) > 1:
        d.a.note(
            "Pairwise tests use nested design spaces only. P values are unadjusted. Use preplanned comparisons for confirmatory inference."
        )


def rank_models(d, models):
    a = d.a
    score = a.opt("termScore", "aicc")
    if score == "aicc" and any(m[score] is None for m in models):
        if len(models) > 1:
            raise ValueError(
                "AICc requires more observations than the likelihood parameter count plus one in every model. Use AIC, BIC or smaller models."
            )
        score = "aic"
        a.note("AICc is unavailable at this sample size. AIC is shown.")
    models.sort(key=lambda m: (m[score], m["p"], m["model"]))
    weights = special.softmax([-0.5 * m[score] for m in models])
    for m, w in zip(models, weights):
        m.update(weight=w, delta=m[score] - models[0][score])
    label = {"aic": "AIC", "aicc": "AICc", "bic": "BIC"}[score]
    detail = a.int("termDetail", 0, 0, 4096) or 1
    require(detail <= len(models), "Choose an available rank for the detailed results.")
    selected = models[detail - 1]
    limit = a.int("termKeep", 20, 1, 100) if a.key == "best_subsets" else len(models)
    report = models[:limit]
    if selected not in report:
        report = report + [selected]
    rows = []
    subset = a.key == "best_subsets"
    sst = np.sum((d.y - d.y.mean()) ** 2)
    for m in report:
        extra = []
        if subset:
            rsq = 1 - m["rss"] / sst
            extra = [m["rss"], rsq, 1 - (1 - rsq) * (d.n - 1) / (d.n - m["p"]), m.get("cp")]
        rows.append(
            [
                models.index(m) + 1,
                m["model"],
                describe(m["terms"]),
                d.n,
                m["p"],
                m["k"],
                m["ll"],
                m["aic"],
                m["aicc"],
                m["bic"],
                m["delta"],
                m["weight"],
                *extra,
            ]
        )
    a.table(
        "Model ranking",
        [
            "Rank",
            "Model",
            "Terms",
            "N",
            "Coefficients",
            "Likelihood parameters",
            "Log likelihood",
            "AIC",
            "AICc",
            "BIC",
            "Δ " + label,
            label + " weight",
        ]
        + (["Residual SS", "R²", "Adjusted R²", "Mallows Cp"] if subset else []),
        rows,
    )
    if subset:
        a.table(
            "Predictor support",
            ["Predictor", "Observed in models", "Sum of weights"],
            (
                [
                    d.names_raw[j],
                    sum(((j, 1),) in m["terms"] for m in models),
                    sum(m["weight"] for m in models if ((j, 1),) in m["terms"]),
                ]
                for j in range(d.k)
            ),
        )
        a.note(
            f"Compared {len(models)} estimable subsets, including the intercept-only model when no terms are required. The table shows up to {limit} top models and the detailed fit."
        )
    if d.family == "normal":
        a.note("Information criteria count the residual variance as a fitted parameter.")
    if len(models) > 1:
        a.note("Model weights normalize exp(−Δ/2) over the candidate set. They depend on the models included.")
    a.highlight(("Models", len(models)), ("N", d.n), ("Detailed rank", detail), (label, selected[score]))
    return selected


def limits(d, r, X):
    v = np.einsum("ij,jk,ik->i", X, r.cov_params(), X)
    mu = X @ r.params
    q = (
        stats.t.ppf(1 - d.a.alpha / 2, r.df_resid)
        if d.family == "normal"
        else stats.norm.ppf(1 - d.a.alpha / 2)
    )
    u = q * np.sqrt(np.maximum(0, v))
    lo, hi = mu - u, mu + u
    if d.family == "logit":
        return special.expit(mu), special.expit(lo), special.expit(hi)
    if d.family == "poisson":
        return np.exp(mu), np.exp(lo), np.exp(hi)
    return mu, lo, hi


def coefficients(d, m, r):
    a = d.a
    X = r.model.exog
    labels = [d.labels[i] for i in d.columns(m["terms"])]
    lo, hi = np.asarray(r.conf_int(alpha=a.alpha)).T
    ratios = d.family != "normal"
    transformed = (
        ["Odds ratio" if d.family == "logit" else "Rate ratio", "Ratio low", "Ratio high"] if ratios else []
    )
    vif = [None]
    if len(labels) > 1:
        scale = X[:, 1:].std(axis=0)
        z = (X[:, 1:] - X[:, 1:].mean(axis=0)) / scale
        inv = np.linalg.inv(np.linalg.qr(z, mode="r"))
        vif.extend(np.sum(inv**2, axis=1) * len(z))
    estimates = []
    for i, name in enumerate(labels):
        extra = [np.exp(v) for v in [r.params[i], lo[i], hi[i]]] if ratios else []
        estimates.append(
            [name, r.params[i], r.bse[i], r.tvalues[i], r.pvalues[i], lo[i], hi[i], vif[i], *extra]
        )
    a.table(
        "Coefficient estimates",
        [
            "Coefficient",
            "Estimate",
            "SE",
            "z" if ratios else "t",
            "p",
            *ci_header(a.level),
            "VIF",
            *transformed,
        ],
        estimates,
    )
    cov = r.cov_params()
    if a.opt("termCovariance", False):
        a.table("Parameter covariance", ["Parameter", *labels], [[name, *v] for name, v in zip(labels, cov)])
        corr = cov / np.outer(r.bse, r.bse)
        a.table("Parameter correlations", ["Parameter", *labels], [[name, *v] for name, v in zip(labels, corr)])
    tests = []
    start = 1
    for term in m["terms"]:
        count = len(d.indices[term])
        ix = slice(start, start + count)
        beta = r.params[ix]
        stat = max(0, beta @ np.linalg.solve(cov[ix, ix], beta))
        if ratios:
            p = stats.chi2.sf(stat, count)
            tests.append([describe([term]), "Wald χ²", count, None, stat, p])
        else:
            stat /= count
            p = stats.f.sf(stat, count, r.df_resid)
            tests.append([describe([term]), "Partial F", count, r.df_resid, stat, p])
        start += count
    a.table("Joint tests by term", ["Term", "Test", "df", "Residual df", "Statistic", "p"], tests)
    if any(len(t) > 1 for t in m["terms"]):
        a.note(
            "Joint tests set only the coefficients of the named term to zero. With interactions, main effects are conditional on predictor coding."
        )
    if len(labels) > 1:
        if ratios:
            values = np.exp([r.params[1:], lo[1:], hi[1:]])
        else:
            values = np.array([r.params[1:], lo[1:], hi[1:]])
        if np.isfinite(values).all() and (not ratios or np.all(values > 0)):
            forest_graph(
                a,
                "Regression effects",
                transformed[0] if ratios else "Coefficient",
                labels[1:],
                *values,
                np.ones(len(labels) - 1),
                "log" if ratios else "identity",
            )
            for p in a.out["plots"]:
                if p["title"].startswith("Regression effects"):
                    p["y"] = "Coefficient"


def diagnostics(d, m, r):
    a = d.a
    X = r.model.exog
    pred, lo, hi = limits(d, r, X)
    resid = d.y - pred
    rows = []

    def individual(values, low, high):
        if d.family != "normal":
            return []
        q = stats.t.ppf(1 - a.alpha / 2, r.df_resid)
        margin = np.sqrt(((high - low) / 2) ** 2 + q**2 * r.mse_resid)
        return [values - margin, values + margin]

    obs = individual(pred, lo, hi)
    for i, j in enumerate(d.ids):
        rows.append([j, "Observed", d.y[i], pred[i], lo[i], hi[i], resid[i], *[x[i] for x in obs]])
    if d.future:
        new = {key: np.array([row[key] for _, row in d.future]) for key in d.needed}
        values = d.build(m["terms"], new, len(d.future))
        future = limits(d, r, values)
        obs = individual(*future)
        for i, (j, _) in enumerate(d.future):
            rows.append([j, "New", None, *[x[i] for x in future], None, *[x[i] for x in obs]])
    a.table(
        "Predictions",
        ["Row", "Sample", d.yname, "Estimated mean", *ci_header(a.level), "Residual"]
        + (["Prediction low", "Prediction high"] if obs else []),
        sorted(rows),
    )
    a.note(
        "Confidence intervals describe the mean response at each predictor combination."
        + (" Prediction limits describe a single new observation." if obs else "")
    )
    axis = [min(d.y.min(), pred.min()), max(d.y.max(), pred.max())]
    a.plot(
        "Observed and fitted",
        d.yname,
        "Fitted mean",
        [series("Fitted", "points", d.y, pred), series("Identity", "dash", axis, axis)],
    )
    a.plot(
        "Regression residuals",
        "Fitted mean",
        "Observed − fitted",
        [series("Residuals", "points", pred, resid), series("Zero", "dash", [pred.min(), pred.max()], [0, 0])],
    )
    if d.family == "normal":
        a.table(
            "Linear fit",
            ["Model", "N", "R²", "Adjusted R²", "Residual SS", "Residual df", "Residual SD", "F", "p"],
            [
                [
                    m["model"],
                    d.n,
                    r.rsquared,
                    r.rsquared_adj,
                    r.ssr,
                    r.df_resid,
                    math.sqrt(r.mse_resid),
                    r.fvalue,
                    r.f_pvalue,
                ]
            ],
        )
    else:
        a.table(
            "Generalized linear fit",
            ["Model", "Family", "N", "Deviance", "Null deviance", "Residual df", "Pearson χ²", "Dispersion"],
            [
                [
                    m["model"],
                    d.family,
                    d.n,
                    r.deviance,
                    r.null_deviance,
                    r.df_resid,
                    r.pearson_chi2,
                    r.pearson_chi2 / r.df_resid,
                ]
            ],
        )
        if d.family == "poisson":
            a.note(
                "Poisson regression assumes equal exposure and conditional variance equal to the mean. Large Pearson dispersion can indicate extra variation."
            )
    if a.opt("termDiagnostics", True):
        influence = r.get_influence()
        h = influence.hat_matrix_diag
        pearson = r.resid_pearson if d.family != "normal" else resid / math.sqrt(r.mse_resid)
        den = 1 - h
        standardized = np.divide(
            pearson, np.sqrt(np.maximum(0, den)), out=np.full_like(pearson, np.nan), where=den > 1e-10
        )
        cooks = np.divide(
            standardized**2 * h, len(r.params) * den, out=np.full_like(h, np.nan), where=den > 1e-10
        )
        press = (
            np.divide(resid, den, out=np.full_like(resid, np.nan), where=den > 1e-10)
            if d.family == "normal"
            else None
        )
        a.table(
            "Observation diagnostics",
            ["Row", "Leverage", "Standardized residual", "Cook's distance"]
            + (["Deleted residual"] if press is not None else []),
            (
                [j, h[i], standardized[i], cooks[i]] + ([press[i]] if press is not None else [])
                for i, j in enumerate(d.ids)
            ),
        )
        if press is not None and np.isfinite(press).all():
            a.table(
                "Leave-one-out error",
                ["PRESS", "RMSE", "MAE", "Predicted R²"],
                [
                    [
                        press @ press,
                        np.sqrt(np.mean(press**2)),
                        np.abs(press).mean(),
                        1 - (press @ press) / np.sum((d.y - d.y.mean()) ** 2),
                    ]
                ],
            )
        elif d.family != "normal":
            a.note("GLM influence uses a local linear approximation with Pearson residuals.")


def response(d, m, r):
    a = d.a
    available = sorted({i for t in m["terms"] for i, _ in t})
    focus = a.opt("termFocal", "auto")
    group = a.opt("termBy", "none")
    if focus == "none" or not available:
        return
    g = letter(group, d.k) if group != "none" else None
    require(
        g is None or g in d.levels and g in available, "Split by a categorical predictor in the detailed model."
    )
    if focus == "auto":
        choices = [j for j in available if j != g]
        if not choices:
            return
        i = next((j for j in choices if j not in d.levels), choices[0])
    else:
        i = letter(focus, d.k)
    require(
        i in available and i != g,
        "Choose a focal predictor in the detailed model and a different grouping factor.",
    )
    groups = d.levels[g] if g is not None else [None]
    categorical = i in d.levels
    budget = 26000000 // max(1, d.n * len(r.params) * len(groups))
    if not categorical and budget < 5 or categorical and budget < len(d.levels[i]):
        a.note("Adjusted response graph omitted for this large design. Use fewer levels or a smaller table.")
        return
    levels = d.levels[i] if categorical else np.linspace(min(d.values[i]), max(d.values[i]), min(81, budget))
    plot = []
    rows = []
    cov = r.cov_params()
    q = stats.t.ppf(1 - a.alpha / 2, r.df_resid) if d.family == "normal" else stats.norm.ppf(1 - a.alpha / 2)
    for j, key in enumerate(groups):
        label = f"{d.names_raw[g]} · {key}" if g is not None else "Adjusted mean"
        line = []
        values = dict(d.values)
        if g is not None:
            values[g] = np.full(d.n, key, dtype=object)
        for h, x in enumerate(levels):
            values[i] = np.full(d.n, x, dtype=object if categorical else float)
            X = d.build(m["terms"], values)
            if d.family == "normal":
                grad = X.mean(axis=0)
                fitted = grad @ r.params
            else:
                mu = X @ r.params
                pred = special.expit(mu) if d.family == "logit" else np.exp(mu)
                fitted = pred.mean()
                deriv = pred * (1 - pred) if d.family == "logit" else pred
                grad = (X.T @ deriv) / d.n
            se = math.sqrt(max(0.0, grad @ cov @ grad))
            if d.family == "logit" and 0 < fitted < 1:
                margin = q * se / (fitted * (1 - fitted))
                lo, hi = special.expit(special.logit(fitted) + np.array([-margin, margin]))
            elif d.family == "poisson" and fitted > 0:
                lo, hi = fitted * np.exp(np.array([-q, q]) * se / fitted)
            else:
                lo, hi = fitted - q * se, fitted + q * se
            rows.append([x] + ([key] if key else []) + [fitted, se, lo, hi])
            line.append([h if categorical else x, fitted, lo, hi])
        if np.isfinite(line).all():
            plot.append(series(label, "error" if categorical else "band", *np.asarray(line).T, paint=j))
    a.table(
        "Adjusted responses",
        [d.names_raw[i]] + ([d.names_raw[g]] if g is not None else []) + ["Mean", "SE", *ci_header(a.level)],
        rows,
    )
    if plot:
        a.plot(
            "Adjusted response",
            d.names_raw[i],
            d.yname,
            plot,
            **({"categories": list(levels)} if categorical else {}),
        )
    a.note(
        "Adjusted responses average model predictions over the observed predictor distribution after setting the displayed variables. Intervals use the delta method. Review combinations with little data."
    )


@method(
    "regression_models",
    "Build and compare regression models",
    SECTION,
    "regressionModels",
    "Select predictors followed by the outcome. Use letters in predictor order. Add one model per line, such as A + B and A*B + C. Text predictors become factors. Leave outcomes blank to predict new rows.",
    ["termFamily", "termModels", *COMMON],
    2,
    27,
)
@method(
    "best_subsets",
    "Best subsets regression",
    SECTION,
    "regressionModels",
    "Select up to 10 predictors then a continuous outcome. Compare all eligible additive linear models on the same complete rows. Each categorical predictor enters as a block.",
    ["termMandatory", "termSize", "termKeep", *COMMON],
    2,
    11,
)
def fit(a):
    subsets = a.key == "best_subsets"
    specs = parse("all" if subsets else a.opt("termModels", "all"), a.k - 1)
    d = Design(a, [term for terms in specs for term in terms])
    if subsets:
        models = candidates(d)
        selected = rank_models(d, models)
        r = model_fit(d, selected["terms"])
    else:
        fits = {}
        models = []
        require(
            sum(len(d.columns(t)) ** 2 for t in specs) * d.n <= 150000000,
            "Choose fewer model terms or comparison formulas.",
        )
        for model_id, terms in enumerate(specs, 1):
            result = model_fit(d, terms)
            fits[model_id] = result
            models.append(metrics(d, terms, result.llf, model_id))
        selected = rank_models(d, models)
        compare(d, models, fits)
        r = fits[selected["model"]]
        if len(models) > 1:
            a.table(
                "Estimates across models",
                ["Model", "Coefficient", "Estimate", "SE"],
                (
                    [m["model"], d.labels[i], v, se]
                    for m in models
                    for i, v, se in zip(d.columns(m["terms"]), fits[m["model"]].params, fits[m["model"]].bse)
                ),
            )
    a.note(
        f"Detailed estimates, tests and plots describe model {selected['model']} · {describe(selected['terms'])}."
    )
    response(d, selected, r)
    coefficients(d, selected, r)
    diagnostics(d, selected, r)
    # Start on ranking when comparing, coefficients for a single model.
    first = "Model ranking" if len(models) > 1 else "Coefficient estimates"
    a.out["tables"].sort(key=lambda t: 0 if t["name"] == first else 1)
