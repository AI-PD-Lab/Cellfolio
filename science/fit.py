"""Constrained, shared and user-defined curves for the desktop and MCP.

A parameter map binds each curve's local coefficients to one common vector.
Uncertainty is only reported when the chosen estimator supports it.
"""

from __future__ import annotations

from dataclasses import dataclass
import numpy as np
from scipy import stats, optimize
from core import method, require, missing, finite, ci_header, series
from regression import REG, EQUATIONS, equation, vector
from curve_library import expression
from model_checks import curve_checks
from curve_readings import readings
from curve_bootstrap import bootstrap


@dataclass
class Trace:
    name: str
    x: np.ndarray
    y: np.ndarray
    scale: np.ndarray
    rows: np.ndarray | None = None


def scales(kind, y, sd):
    if sd is not None:
        require(kind == "equal", "Choose equal weights when providing SD. The fit then uses the SD column.")
        require(np.all(sd > 0), "Standard deviations must be positive.")
        return sd
    if kind == "relative":
        require(np.all(y != 0), "Relative weights require nonzero observations.")
        return abs(y)
    if kind == "poisson":
        require(np.all(y > 0), "Observed-count weighting requires positive observations.")
        return np.sqrt(y)
    return np.ones(len(y))


def traces(a, multi=False, calibration=False):
    require(a.n <= 25000, "Use at most 25,000 input rows.")

    def column(j):
        data = []
        ordinals = []
        for i, row in enumerate(a.rows):
            if (
                missing(row[0])
                or missing(row[j])
                or not multi
                and not calibration
                and a.k > 2
                and missing(row[2])
            ):
                if not calibration:
                    a._dropped.add((i, j))
                continue
            ordinals.append(i + 1)
            data.append(
                [
                    finite(row[k], a.names[k] + " in row " + str(i + 1))
                    for k in ([0, j] if multi or calibration or a.k == 2 else [0, 1, 2])
                ]
            )
        require(len(data) >= 3, "Provide at least three observations for " + a.names[j] + ".")
        x, y, *sd = np.asarray(data).T
        require(np.ptp(x) > 0 and np.ptp(y) > 0, "Use varying X and Y values in " + a.names[j] + ".")
        return Trace(
            a.names[j],
            x,
            y,
            scales(a.opt("curveWeights", "equal"), y, sd[0] if sd else None),
            np.asarray(ordinals),
        )

    result = [column(j) for j in (range(1, a.k) if multi else [1])]
    require(sum(len(t.x) for t in result) <= 25000, "Use up to 25,000 complete pairs.")
    return result


def layout(trace, model, formula):
    if formula is not None:
        fn, names = expression(formula)
        require(names, "To fit an equation include a parameter, such as a in a*x.")
        return fn, names, np.ones(len(names)), []
    return equation(model, trace.x, trace.y)


class Problem:
    def __init__(self, a, data, model, *, formula=None, advanced=True, share=None):
        # Reconstruct the model from retained observations, including any
        # explicit candidate-specific starts, constraints and fixed values.
        self.source = a
        self.data = data
        self.mode = model
        self.formula = formula
        self.fn, self.names, _, positive = layout(data[0], model, formula)
        p = len(self.names)
        self.n = sum(len(t.x) for t in data)
        self.known = bool(a.opt("absolute", False)) and a.k == 3 and len(data) == 1 and a.key != "fit_standard"
        self.loss = a.opt("curveLoss", "linear") if advanced else "linear"
        self.scale = a.number("lossScale", 1, 1e-12, 1e12)
        require(self.loss == "linear" or not self.known, "Use ordinary least squares for known measurement SD.")
        self.shared = set()
        if share is not None:
            if isinstance(share, str):
                share = self.names if share == "all" else [s.strip() for s in share.split(",") if s.strip()]
            require(
                isinstance(share, list) and all(k in self.names for k in share),
                "Choose which parameters are shared by name.",
            )
            self.shared = set(share)
        lo = vector(a, "lower", p, [-np.inf] * p) if advanced else np.full(p, -np.inf)
        hi = vector(a, "upper", p, [np.inf] * p) if advanced else np.full(p, np.inf)
        for j in positive:
            lo[j] = max(lo[j], 1e-15)
        self.fixed = vector(a, "fixed", p, [np.nan] * p) if advanced else np.full(p, np.nan)
        self.indices = np.full((len(data), p), -1, dtype=int)
        self.free = []
        self.labels = []
        self.starts = []
        self.low = []
        self.high = []
        self.local = np.empty((len(data), p))
        suggestions = np.array([layout(t, model, formula)[2] for t in data], float)
        for j, key in enumerate(self.names):
            if key in self.shared:
                suggestions[:, j] = np.median(suggestions[:, j])
        for i, row in enumerate(suggestions):
            start = vector(a, "initial", p, row) if advanced else row
            for j, key in enumerate(self.names):
                label = key if len(data) == 1 or key in self.shared else data[i].name + " · " + key
                if np.isfinite(self.fixed[j]):
                    require(lo[j] <= self.fixed[j] <= hi[j], f"{key} is fixed outside its bounds.")
                    self.local[i, j] = self.fixed[j]
                    continue
                require(
                    lo[j] < hi[j] and lo[j] <= start[j] <= hi[j],
                    f"Check starting value and bounds for {label}.",
                )
                self.local[i, j] = start[j]
                if key in self.shared and i > 0:
                    self.indices[i, j] = self.indices[0, j]
                    continue
                self.indices[i, j] = len(self.free)
                self.free.append((i, j))
                self.labels.append(label)
                self.starts.append(start[j])
                self.low.append(lo[j])
                self.high.append(hi[j])
        self.starts = np.array(self.starts, float)
        self.low = np.array(self.low, float)
        self.high = np.array(self.high, float)
        self.p = len(self.starts)
        self.df = self.n - self.p
        require(0 < self.p <= 40, "Fit between one and 40 free parameters.")
        require(
            self.df > 0 and sum(len(np.unique(t.x)) for t in data) >= self.p,
            "The model needs more observations and distinct X values than free parameters.",
        )
        require(self.p * self.n <= 360000, "Reduce observations or share more parameters.")
        for i, t in enumerate(data):
            require(
                len(np.unique(t.x))
                >= sum(1 for j, k in enumerate(self.names) if k not in self.shared and self.indices[i, j] >= 0),
                "More distinct X values are needed for " + t.name + ".",
            )
        self.active = self.indices >= 0

    def unpack(self, beta):
        local = self.local.copy()
        local[self.active] = beta[self.indices[self.active]]
        return local

    def linear_design(self):
        """Exact weighted design for linear-in-coefficient models."""
        powers = {"line": [0, 1], "proportional": [1], "quadratic": [0, 1, 2]}
        if self.formula is not None or self.mode not in powers:
            return None
        design = np.zeros((self.n, self.p))
        pos = 0
        for i, t in enumerate(self.data):
            end = pos + len(t.x)
            for j, k in enumerate(self.indices[i]):
                if k >= 0:
                    design[pos:end, k] = t.x ** powers[self.mode][j] / t.scale
            pos = end
        return design

    def residual(self, beta):
        with np.errstate(all="ignore"):
            return np.concatenate(
                [(t.y - self.fn(t.x, *b)) / t.scale for t, b in zip(self.data, self.unpack(beta))]
            )

    def solve(self, start=None, *, max_evaluations=1400):
        beta = self.starts if start is None else start
        require(
            np.isfinite(self.residual(beta)).all(),
            "Check model domain and initial values. Parameter order is " + ", ".join(self.names) + ".",
        )
        try:
            design = self.linear_design()
            fit = optimize.least_squares(
                self.residual,
                beta,
                bounds=(self.low, self.high),
                loss=self.loss,
                f_scale=self.scale,
                x_scale="jac",
                jac="3-point" if design is None else lambda beta: -design,
                # A relative perturbation keeps small rate coefficients accurate.
                diff_step=1e-5,
                ftol=1e-11,
                xtol=1e-11,
                gtol=1e-11,
                max_nfev=max_evaluations,
            )
        except (ValueError, RuntimeError, ZeroDivisionError, OverflowError, np.linalg.LinAlgError):
            raise ValueError(
                "Fit failed. Check units, bounds and initial values for " + ", ".join(self.names) + "."
            ) from None
        require(
            fit.success and np.isfinite(fit.fun).all() and np.isfinite(fit.x).all(),
            "Fit did not converge. Change initial values or simplify the model.",
        )
        self.beta = fit.x
        self.params = self.unpack(fit.x)
        self.errors = fit.fun
        self.rss = float(fit.fun @ fit.fun)
        require(np.isfinite(self.rss), "The sum of squares is not finite. Rescale your data.")
        self.evals = fit.nfev
        self.at_limit = (
            np.any(fit.active_mask != 0)
            or np.any(np.isclose(fit.x, self.low, rtol=1e-8, atol=1e-13))
            or np.any(np.isclose(fit.x, self.high, rtol=1e-8, atol=1e-13))
        )
        self.cov = None
        self.rank = 0
        self.condition = np.inf
        self.regular = False
        if np.all(np.isfinite(fit.jac)):
            u, s, vt = np.linalg.svd(fit.jac, full_matrices=False)
            self.leverage = np.sum(u**2, axis=1)
            self.rank = int(np.sum(s > np.finfo(float).eps * max(fit.jac.shape) * s[0]))
            if s[-1] > 0:
                self.condition = s[0] / s[-1]
            self.regular = (
                self.loss == "linear" and not self.at_limit and self.rank == self.p and self.condition < 1e10
            )
            if self.regular:
                cov = (vt.T / s**2) @ vt * (1 if self.known else self.rss / self.df)
                if np.isfinite(cov).all():
                    self.cov = cov
        return self

    def information(self):
        # The likelihood uses a common fitted error multiplier unless SD is known.
        if self.loss != "linear" or (self.rss <= 0 and not self.known):
            return None, None, None
        k = self.p + int(not self.known)
        logscale = 2 * sum(np.log(t.scale).sum() for t in self.data)
        dev = (
            self.n * np.log(2 * np.pi)
            + logscale
            + (self.rss if self.known else self.n * (1 + np.log(self.rss / self.n)))
        )
        aic = dev + 2 * k
        return (
            aic,
            (aic + 2 * k * (k + 1) / (self.n - k - 1) if self.n > k + 1 else None),
            dev + k * np.log(self.n),
        )

    def gradient(self, i, x):
        derivatives = np.zeros((len(x), self.p))
        for j, idx in enumerate(self.indices[i]):
            if idx < 0:
                continue
            plus = self.params[i].copy()
            minus = self.params[i].copy()
            h = np.cbrt(np.finfo(float).eps) * max(abs(plus[j]), 1e-6)
            plus[j] = min(plus[j] + h, self.high[idx])
            minus[j] = max(minus[j] - h, self.low[idx])
            derivatives[:, idx] = (self.fn(x, *plus) - self.fn(x, *minus)) / (plus[j] - minus[j])
        return derivatives

    def uncertainty(self, i, x):
        if self.cov is None:
            return None
        g = self.gradient(i, x)
        v = np.einsum("ij,jk,ik->i", g, self.cov, g)
        return np.sqrt(np.maximum(0, v)) if np.isfinite(v).all() else None

    def profile_bound(self, j, level, side):
        # Profile the weighted residual sum over nuisance coefficients. Estimate
        # scale with a reference F statistic or use chi-square for known SD.
        mask = np.arange(self.p) != j
        limit = self.high[j] if side > 0 else self.low[j]
        change = stats.chi2.ppf(level, 1) if self.known else stats.f.ppf(level, 1, self.df) * self.rss / self.df
        if not change > 0:
            return None, "No residual variation"

        def score(v):
            beta = self.beta.copy()
            beta[j] = v

            def objective(rest):
                beta[mask] = rest
                return self.residual(beta)

            if self.p > 1:
                f = optimize.least_squares(
                    objective,
                    beta[mask],
                    bounds=(self.low[mask], self.high[mask]),
                    max_nfev=220,
                    x_scale="jac",
                    ftol=1e-10,
                )
                if not f.success:
                    raise ValueError()
                r = f.fun
            else:
                r = self.residual(beta)
            return r @ r - self.rss - change

        width = np.sqrt(self.cov[j, j]) if self.cov is not None else abs(self.beta[j]) * 0.04
        width = max(width, abs(self.beta[j]) * 1e-8, 1e-12)
        start = self.beta[j]
        try:
            for _ in range(19):
                test = np.clip(start + side * width, self.low[j], self.high[j])
                delta = score(test)
                if delta >= 0:
                    return optimize.brentq(
                        score, min(start, test), max(start, test), xtol=1e-12, rtol=1e-9, maxiter=90
                    ), "OK"
                if test == limit:
                    return None, "Reached bound"
                width *= 1.8
            return None, "Open"
        except (ValueError, RuntimeError, OverflowError, np.linalg.LinAlgError):
            return None, "Not resolved"


def criteria(a, models):
    details = []
    for name, p in models:
        aic, aicc, bic = p.information()
        details.append(
            [name, p.n, p.p, p.df, p.rss, np.sqrt(p.rss / p.df), aic, aicc, bic, p.rank, p.condition, p.evals]
        )
    a.table(
        "Model fit",
        [
            "Model",
            "N",
            "Free",
            "Residual df",
            "Weighted RSS",
            "Residual scale",
            "AIC",
            "AICc",
            "BIC",
            "Rank",
            "Condition",
            "Evaluations",
        ],
        details,
    )
    if len(models) > 1:
        if all(r[7] is not None and np.isfinite(r[7]) for r in details):
            scores = np.array([r[7] for r in details])
            delta = scores - scores.min()
            w = np.exp(-0.5 * delta)
            a.table(
                "Model comparison",
                ["Model", "AICc", "ΔAICc", "Akaike weight"],
                [[r[0], r[7], d, u] for r, d, u in zip(details, delta, w / w.sum())],
            )
            a.note(
                "AICc weights compare the candidate models on the same observations and weights, under a Gaussian error model."
            )
        else:
            a.note(
                "AICc comparison needs sufficient observations, finite error estimates and positive residual sums of squares."
            )
        if any(not p.regular for _, p in models):
            a.note(
                "At least one fit has a boundary or identifiability problem. Interpret information criteria with caution."
            )


def nested(a, reduced, full):
    change = reduced.rss - full.rss
    diff = full.p - reduced.p
    if (
        not full.regular
        or not reduced.regular
        or change < -1e-7 * max(full.rss, 1e-20)
        or not full.rss > 0
        or diff <= 0
    ):
        a.note(
            "A nested-model test is unavailable. Check convergence, bounds, residuals and whether any parameters were actually constrained."
        )
        return
    change = max(change, 0)
    if full.known:
        a.table("Nested models", ["Δχ²", "df", "p"], [[change, diff, stats.chi2.sf(change, diff)]])
    else:
        f = change / diff * full.df / full.rss
        a.table(
            "Extra sum of squares",
            ["ΔSS", "Numerator df", "Residual df", "F", "p"],
            [[change, diff, full.df, f, stats.f.sf(f, diff, full.df)]],
        )
    a.note(
        "Tests the constraints against a less restricted fit. Assumes independent observations with a common error scale after weighting. The reference distribution is approximate for nonlinear models."
    )


def comment(a, p):
    if p.loss != "linear":
        a.note(
            "Robust loss limits the effect of large residuals. Gaussian standard errors, intervals, likelihood criteria and tests are omitted."
        )
    elif p.cov is None:
        a.note(
            "Parameters are at a bound or the Jacobian is ill-conditioned. Standard errors and linearized intervals are omitted."
        )
    if a.opt("curveWeights", "equal") != "equal":
        a.note("Weights depend on observed responses. Inferential results are conditional on these weights.")
    if p.known:
        a.note("The provided SDs are treated as absolute, known uncertainties.")
    if p.formula is None and p.mode in {"two_rise", "double_saturation", "double_peak", "biphasic"}:
        a.note("The two components can exchange labels. Inspect starting values, separation and uncertainty.")
    a.note(
        "Check the fitted curves, units, parameter identifiability and residuals. A local optimum need not be the global optimum."
    )


def report(a, p):
    q = stats.norm.ppf(1 - a.alpha / 2) if p.known else stats.t.ppf(1 - a.alpha / 2, p.df)
    comment(a, p)
    a.note("Model · " + (p.formula if p.formula is not None else EQUATIONS[p.mode]))
    params = []
    for i, t in enumerate(p.data):
        for j, key in enumerate(p.names):
            idx = p.indices[i, j]
            v = p.params[i, j]
            se = np.sqrt(max(0, p.cov[idx, idx])) if p.cov is not None and idx >= 0 else np.nan
            how = "Fixed" if idx < 0 else "Shared" if key in p.shared else "Free"
            params.append([t.name, key, how, v, se, v - q * se, v + q * se, p.local[i, j]])
    a.table(
        "Parameter estimates",
        ["Curve", "Parameter", "Type", "Estimate", "SE", *ci_header(a.level), "Start"],
        params,
    )
    criteria(a, [("Joint fit" if len(p.data) > 1 else "Fit", p)])
    if a.opt("profile", False):
        require(
            p.loss == "linear" and p.p <= 8 and p.n <= 3000,
            "Profile intervals support least squares, up to 8 free coefficients and 3,000 observations.",
        )
        profiles = []
        for j, label in enumerate(p.labels):
            low, s1 = p.profile_bound(j, a.level, -1)
            high, s2 = p.profile_bound(j, a.level, 1)
            profiles.append([label, p.beta[j], low, high, s1, s2])
        a.table(
            "Profile intervals",
            ["Parameter", "Estimate", *ci_header(a.level), "Lower status", "Upper status"],
            profiles,
        )
        a.note(
            "Profile intervals refit the other parameters at each candidate value. The threshold uses "
            + ("χ² for known SD." if p.known else "an extra sum-of-squares F statistic.")
            + " Open or constrained ends are left blank."
        )
    if p.cov is not None:
        sd = np.sqrt(np.maximum(0, np.diag(p.cov)))
        if np.all(sd > 0):
            corr = p.cov / np.outer(sd, sd)
            a.table(
                "Parameter correlations",
                ["Parameter", *p.labels],
                [[key, *row] for key, row in zip(p.labels, corr)],
            )
            if np.max(np.abs(corr - np.eye(p.p))) > 0.98:
                a.note("Some parameter correlations exceed 0.98 in magnitude. Test a simpler model.")
        a.note(
            "SEs and curve bands use local linearization. Limits on the parameter estimates table are symmetric. Bands apply point by point."
        )
    curves = []
    resids = []
    fit_lines = []
    output = []
    diagnostics = []
    for i, t in enumerate(p.data):
        x, y = t.x, t.y
        xx = np.linspace(x.min(), x.max(), 241)
        b = p.params[i]
        yy = p.fn(xx, *b)
        require(np.isfinite(yy).all(), "The fitted function is undefined between observations.")
        pred = p.fn(x, *b)
        res = y - pred
        prefix = (t.name + " · ") if len(p.data) > 1 else ""
        fit_title = t.name if len(p.data) > 2 else prefix + "Fit"
        if a.opt("showData", True):
            curves.append(series(prefix + "Data", "points", x, y, paint=i, continueSeries=len(p.data) > 2))
        style = a.opt("band", "confidence")
        se = p.uncertainty(i, xx) if style != "none" else None
        if se is not None and style == "prediction":
            if np.unique(t.scale).size != 1 or a.opt("curveWeights", "equal") != "equal":
                raise ValueError(
                    "Prediction bands require a common observation SD. Use a confidence band instead."
                )
            se = np.sqrt(se**2 + t.scale[0] ** 2 * (1 if p.known else p.rss / p.df))
            a.note("Prediction bands include independent measurement error for a new observation.")
        if se is None:
            curves.append(series(fit_title, "line", xx, yy, paint=i))
            fit_lines.extend([[t.name, z, v, None, None] for z, v in zip(xx, yy)])
        else:
            low = yy - q * se
            high = yy + q * se
            curves.append(series(fit_title, "band", xx, yy, low, high, paint=i))
            fit_lines.extend([[t.name, z, v, l, h] for z, v, l, h in zip(xx, yy, low, high)])
        resids.append(series(t.name, "points", x, res, paint=i))
        output.extend([[t.name, z, v, f, r, r / s] for z, v, f, r, s in zip(x, y, pred, res, t.scale)])
        diagnostics.append(
            [
                t.name,
                len(x),
                sum(res**2),
                np.sqrt(np.mean(res**2)),
                np.mean(np.abs(res)),
                1 - (res @ res) / np.sum((y - y.mean()) ** 2),
            ]
        )
    a.table("By curve", ["Curve", "N", "RSS", "RMSE", "MAE", "R²"], diagnostics)
    a.table("Fitted curves", ["Curve", "X", "Fit", "Lower band", "Upper band"], fit_lines)
    a.table("Residuals", ["Curve", "X", "Observed", "Fit", "Residual", "Scaled residual"], output)
    a.plot(
        "Fitted curves",
        a.names[0],
        a.names[1] if len(p.data) == 1 else "Response",
        curves,
        legend=len(p.data) <= 9,
    )
    a.plot(
        "Residuals",
        a.names[0],
        "Observed − fitted",
        resids
        + [series("Zero", "dash", [min(t.x.min() for t in p.data), max(t.x.max() for t in p.data)], [0, 0])],
        legend=1 < len(p.data) <= 9,
    )

    curve_checks(a, p)


PARAMS = ["initial", "lower", "upper", "fixed"]
SETTINGS = ["curveWeights", "curveLoss", "lossScale", "confidence", "band", "profile", "showData", "fitChecks"]
DATA = "X then Y. Optional third column gives measurement SD for inverse-variance fitting. Leave blank entries in the fixed values to fit those parameters."


@method(
    "constrained",
    "Curve fit with constraints",
    REG,
    "curve",
    DATA,
    ["equation", *PARAMS, "absolute", *SETTINGS],
    2,
    3,
)
@method(
    "formula_fit",
    "Fit a custom equation",
    REG,
    "curve",
    DATA,
    ["formula", *PARAMS, "absolute", *SETTINGS],
    2,
    3,
)
def advanced(a):
    p = Problem(
        a,
        traces(a),
        a.opt("equation", "exp_decay"),
        formula=a.opt("formula", "c + A*exp(-k*x)") if a.key == "formula_fit" else None,
    ).solve()
    report(a, p)
    readings(a, p)
    bootstrap(a, p)


@method(
    "global_fit",
    "Global fit across curves",
    REG,
    "global_fit",
    "Common X, then one Y column per independent group. Shared parameters have one estimate across curves. Compare with separate fits.",
    ["equation", "shared", *PARAMS, *SETTINGS, "curveCompare"],
    3,
    9,
)
def global_fit(a):
    a.note("Within each group, missing observations are omitted independently.")
    fit_collection(a, traces(a, True), a.opt("shared", "all"))


GROUPED = "X, Y, optionally measurement SD, then one or more grouping factors. Each observed combination has a curve. Fit separate parameters or select which ones to share."


@method(
    "fit_groups",
    "Fit curves by group",
    REG,
    "fit_groups",
    GROUPED,
    ["equation", "fitSD", "fitShare", "shared", *PARAMS, *SETTINGS, "curveCompare"],
    3,
    9,
)
@method(
    "formula_groups",
    "Custom equation by group",
    REG,
    "fit_groups",
    GROUPED,
    ["formula", "fitSD", "fitShare", "shared", *PARAMS, *SETTINGS, "curveCompare"],
    3,
    9,
)
def grouped(a):
    known = a.opt("fitSD", False)
    first = 3 if known else 2
    require(
        a.k > first and a.n <= 25000, "Use at least one grouping variable and no more than 25,000 observations."
    )
    x, y, *rest = a.complete(text=range(first, a.k), minimum=3)
    sd = rest.pop(0) if known else None
    scale = scales(a.opt("curveWeights", "equal"), y, sd)
    labels, groups = a.group_labels(rest, first, len(x))
    require(len(groups) <= 12, "Choose up to 12 distinct factor combinations.")
    data = []
    ordinals = np.asarray([i + 1 for i in range(a.n) if (i, None) not in a._dropped])
    for group in groups:
        take = labels == group
        require(
            sum(take) >= 3 and np.ptp(x[take]) > 0 and np.ptp(y[take]) > 0,
            f"Provide at least three observations with varying X and Y in {group}.",
        )
        data.append(Trace(group, x[take], y[take], scale[take], ordinals[take]))
    formula = a.opt("formula", "c + A*exp(-k*x)") if a.key == "formula_groups" else None
    fit_collection(a, data, a.opt("shared", "all") if a.opt("fitShare", False) else None, formula)
    a.note(
        "All complete observations contribute individually. The residual variance is pooled across curves. Each SD supplies a relative inverse-variance weight when enabled."
    )


def fit_collection(a, data, share, formula=None):
    model = a.opt("equation", "exp_decay")
    p = Problem(a, data, model, share=share, formula=formula).solve()
    report(a, p)
    if p.shared:
        a.note("Curves share selected parameters and a common residual scale.")
    if p.shared and p.loss == "linear" and a.opt("curveCompare", True):
        if not any(p.names[j] in p.shared for _, j in p.free):
            a.note("No free coefficients are shared, so the two models are equivalent.")
            readings(a, p)
            bootstrap(a, p)
            return
        try:
            full = Problem(a, data, model, formula=formula)
            start = np.array([p.params[i, j] for i, j in full.free])
            full.solve(start)
            criteria(a, [("Shared", p), ("Separate", full)])
            nested(a, p, full)
            a.table(
                "Separate estimates",
                ["Curve", "Parameter", "Estimate"],
                [
                    [t.name, key, full.params[i, j]]
                    for i, t in enumerate(data)
                    for j, key in enumerate(full.names)
                ],
            )
            a.note(
                "On the comparison graph, solid lines show the shared fit and dashed lines show the separate fits."
            )
            a.plot(
                "Shared and separate fits",
                a.names[0],
                "Response",
                [
                    series(
                        label + " · " + t.name if len(data) <= 2 else t.name,
                        shape,
                        xs,
                        fit.fn(xs, *fit.params[i]),
                        paint=i,
                        continueSeries=len(data) > 2 and label == "Separate",
                    )
                    for i, t in enumerate(data)
                    for xs in [np.linspace(t.x.min(), t.x.max(), 241)]
                    for label, shape, fit in [("Shared", "line", p), ("Separate", "dash", full)]
                ],
                legend=len(data) <= 9,
            )
        except ValueError as exc:
            a.note("Separate fit unavailable. " + str(exc))
    readings(a, p)
    bootstrap(a, p)


@method(
    "curve_compare",
    "Compare two curve models",
    REG,
    "curve",
    "Fit two models to the same X, Y and optional SD. Compare AICc and inspect the residuals.",
    ["equation", "secondModel", "curveWeights", "absolute", "showData"],
    2,
    3,
)
def compare_models(a):
    data = traces(a)
    k = a.opt("equation", "exp_decay")
    j = a.opt("secondModel", "line")
    require(k != j, "Choose two different models.")
    models = [(name, Problem(a, data, name, advanced=False).solve()) for name in (k, j)]
    criteria(a, models)
    if {j, k} in (
        {"line", "quadratic"},
        {"line", "proportional"},
        {"quadratic", "proportional"},
        {"saturation", "saturation_offset"},
        {"hill3", "hill4"},
        {"hill3", "saturation"},
        {"logdose", "logdose_fixed"},
        {"logistic4", "logistic5"},
    ):
        nested(a, *sorted([m for _, m in models], key=lambda m: m.p))
    t = data[0]
    x = np.linspace(t.x.min(), t.x.max(), 241)
    plots = [series("Observed", "points", t.x, t.y, paint=2)] if a.opt("showData", True) else []
    resids = []
    estimates = []
    for i, (name, p) in enumerate(models):
        comment(a, p)
        a.note(name + " · " + EQUATIONS[name])
        plots.append(series(name, "line", x, p.fn(x, *p.params[0]), paint=i))
        resids.append(series(name, "points", t.x, p.errors * t.scale, paint=i))
        estimates.extend([[name, key, p.params[0, j]] for j, key in enumerate(p.names)])
    a.table("Estimates", ["Model", "Parameter", "Estimate"], estimates)
    a.plot("Model comparison", *a.names[:2], plots)
    a.plot("Residuals", a.names[0], "Observed − fitted", resids)


@method(
    "fit_standard",
    "Nonlinear standard curve",
    REG,
    "fit_standard",
    "Known X and standard Y, then unknown readings. To pool by sample ID put the name in column 3 and readings in the remaining columns. Estimates stay within the observed X range.",
    [
        "equation",
        "calibrationMode",
        "inverseBand",
        "unknownScale",
        *PARAMS,
        "curveWeights",
        "confidence",
        "showData",
        "fitChecks",
    ],
    3,
    60,
)
def standard(a):
    data = traces(a, calibration=True)
    t = data[0]
    p = Problem(a, data, a.opt("equation", "exp_decay")).solve()
    report(a, p)
    low, high = t.x.min(), t.x.max()
    xs = np.linspace(low, high, 4097)
    values = p.fn(xs, *p.params[0])
    diff = np.diff(values)
    require(
        np.isfinite(values).all() and (np.all(diff > 0) or np.all(diff < 0)),
        "Use a strictly monotone fitted curve across the observed range.",
    )
    from calibration import invert

    invert(a, p, xs, values)
    readings(a, p)
    bootstrap(a, p)


@method(
    "function",
    "Plot a function",
    "Make a graph",
    "function",
    "Write an expression in x, using * for multiplication. Parameter values follow the names in first-use order. The worksheet supplies no inputs.",
    ["plotFormula", "parameters", "xLow", "xHigh", "steps", "xLog"],
    1,
)
def function(a):
    expr = a.opt("plotFormula", "A * sin(x) * exp(-k*x)")
    fn, names = expression(expr)
    params = vector(a, "parameters", len(names), np.ones(len(names)))
    lo = a.number("xLow", 0)
    hi = a.number("xHigh", 10)
    require(lo < hi, "Choose increasing X bounds.")
    n = a.int("steps", 300, 2, 10000)
    if a.opt("xLog", False):
        require(lo > 0, "Geometric spacing requires positive X values.")
        x = np.geomspace(lo, hi, n)
    else:
        x = np.linspace(lo, hi, n)
    y = fn(x, *params)
    valid = np.isfinite(y) & (np.abs(y) <= 1e100)
    require(valid.any(), "The expression is undefined over this range.")
    if not valid.all():
        a.note("The function is undefined at some sample locations. The line breaks there.")
    segments = np.split(np.flatnonzero(valid), np.where(np.diff(np.flatnonzero(valid)) > 1)[0] + 1)
    require(len(segments) <= 80, "Choose a continuous interval for this function.")
    a.plot(
        "Function",
        "x",
        "y",
        [series("Function", "line" if len(idx) > 1 else "points", x[idx], y[idx], paint=0) for idx in segments],
        legend=False,
    )
    a.table("Function", ["x", "y"], zip(x, y))
    if names:
        a.table("Parameters", ["Name", "Value"], zip(names, params))
    a.note(
        expr + " · plotted at " + str(n) + " points. Inspect possible discontinuities between sample locations."
    )
