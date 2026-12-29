"""Standardized effects and uncertainty for the matching analysis models."""

import math
import numpy as np
from scipy import stats, optimize, special
from core import ci_header


def noncentral_limits(stat, level, cdf, nonnegative=True):
    """Equal-tailed inversion of a CDF decreasing in noncentrality."""
    if not np.isfinite(stat) or abs(stat) > 1e8:
        return [None, None]
    alpha = (1 - level) / 2
    limits = []
    for p in (1 - alpha, alpha):

        def difference(v):
            return cdf(v) - p

        try:
            if nonnegative and difference(0) <= 0:
                limits.append(0.0)
                continue
            bound = max(12, 2 * abs(stat) + 8)
            lo = 0 if nonnegative else -6.0
            for _ in range(24):
                if difference(lo) >= 0 and difference(bound) <= 0:
                    break
                if lo:
                    lo *= 2
                bound *= 2
            else:
                return [None, None]
            limits.append(optimize.brentq(difference, lo, bound, xtol=1e-10))
        except (FloatingPointError, ValueError, RuntimeError, OverflowError):
            return [None, None]
    return limits


def hedges_factor(df):
    return (
        math.exp(special.gammaln(df * 0.5) - math.log(df * 0.5) * 0.5 - special.gammaln((df - 1) * 0.5))
        if df > 1
        else None
    )


def effect_rows(level, delta, s1, n1, s2=None, n2=None, *, welch=False, paired=False):
    """n1 and s1 refer to the difference distribution for matched pairs."""
    z = stats.norm.ppf((1 + level) / 2)
    if n2 is None:
        df = n1 - 1
        sd = s1
        scale = 1 / math.sqrt(n1)
    else:
        df = n1 + n2 - 2
        sd = math.sqrt(((n1 - 1) * s1**2 + (n2 - 1) * s2**2) / df)
        scale = math.sqrt(1 / n1 + 1 / n2)
    if not sd > 0:
        return []
    d = delta / sd
    j = hedges_factor(df)
    if welch and n2 is not None:
        se2 = s1**2 / n1 + s2**2 / n2
        variance = 2 * ((n1 - 1) * s1**4 + (n2 - 1) * s2**4) / df**2
        width = z * math.sqrt(se2 / sd**2 + (d**2) * variance / (4 * sd**4))
        limits = [d - width, d + width]
        label = "Delta method"
    else:
        t = d / scale
        # Evaluate on the positive half-axis. Very small opposite tails in
        # the direct noncentral-t implementation can underflow to NaN.
        nc = noncentral_limits(abs(t), level, lambda nc: stats.nct.cdf(abs(t), df, nc), False)
        if t < 0:
            nc = [-v if v is not None else None for v in reversed(nc)]
        limits = [v * scale if v is not None else None for v in nc]
        label = "Noncentral t"
    rows = [["Cohen dz" if paired else "Cohen d", d, *limits, label]]
    if j is not None:
        rows.append(["Hedges gz" if paired else "Hedges g", j * d, *limits, label])
    if n2 is not None:
        for i, s, n in [("A", s1, n1), ("B", s2, n2)]:
            if s <= 0:
                continue
            val = delta / s
            width = z * math.sqrt((s1**2 / n1 + s2**2 / n2) / (s * s) + val * val / (2 * (n - 1)))
            rows.append(["Glass Δ · SD of " + i, val, val - width, val + width, "Delta method"])
    return rows


def standardized(a, x, y=None, *, paired=False, welch=False, reference=0):
    v = x - y if paired else x - reference if y is None else x
    single = paired or y is None
    diff = np.mean(v) if single else np.mean(x) - np.mean(y)
    rows = effect_rows(
        a.level,
        diff,
        np.std(v, ddof=1),
        len(v),
        None if single else np.std(y, ddof=1),
        None if single else len(y),
        welch=welch,
        paired=paired,
    )
    effect_table(a, rows, welch and not single)


def effect_table(a, rows, welch=False):
    a.table("Standardized differences", ["Measure", "Estimate", *ci_header(a.level), "Interval"], rows)
    if not rows:
        return
    a.note(
        "Hedges’ correction uses the exact gamma ratio when the SD has more than one residual degree of freedom. Cohen and Hedges estimates target the same population effect and share its interval."
    )
    if any("Glass" in r[0] for r in rows):
        a.note(
            "A is the first sample, B the second. Glass Δ uses the indicated sample SD. Its two-sided delta-method limits are approximate."
        )
    if welch:
        a.note(
            "The pooled SD is descriptive when variances differ. Under unequal variances the small-sample correction and normal delta-method limits are approximate."
        )
    if any(r[2] is None for r in rows):
        a.note("Some standardized intervals exceed the stable range for noncentral inversion.")


def fixed_effects(a, terms, total_ss, err, df, n, *, extend=False):
    """Effect-specific numerator SS, numerator df and F for a fixed-effects model."""
    rows = []
    for name, ss, d1, f in terms:
        if not np.isfinite(f) or err <= 0 or ss < 0:
            continue
        pe = ss / (ss + err)
        mse = err / df
        omega = (ss - d1 * mse) / (total_ss + mse)
        nc = noncentral_limits(f, a.level, lambda v: stats.ncf.cdf(f, d1, df, v))
        fc = [math.sqrt(v / n) if v is not None else None for v in nc]
        limits = [v / (v + n) if v is not None else None for v in nc]
        rows.append([name, ss / total_ss, omega, pe, *limits, math.sqrt(ss / err), *fc])
    label = f"{a.level * 100:g}%"
    headers = [
        "Term",
        "Eta²",
        "Omega²",
        "Partial eta²",
        label + " partial η² low",
        label + " partial η² high",
        "Cohen f",
        label + " f low",
        label + " f high",
    ]
    if extend and rows:
        a.out["tables"][-1]["headers"].extend(headers[3:])
        a.out["tables"][-1]["rows"][0].extend(rows[0][3:])
    else:
        a.table("Fixed-effect estimates", headers, rows)
    if rows:
        a.note(
            "Partial eta² uses the effect and residual sums of squares. Intervals invert a noncentral F with fixed design weights, f² = λ/N and partial η² = λ/(λ + N). Negative omega² estimates are retained."
        )
        if len(terms) > 1:
            a.note(
                "Eta² and omega² use the corrected total sum of squares. With nonorthogonal predictors, effect-specific sums of squares may overlap."
            )


def within_effects(a, terms):
    rows = []
    for name, ss, err, df1, df2 in terms:
        if err > 0:
            pe = ss / (ss + err)
            mse = err / df2
            rows.append([name, pe, math.sqrt(ss / err), (ss - df1 * mse) / (ss + err + mse)])
    a.table("Within-design effects", ["Term", "Partial eta²", "Cohen f", "Partial omega²"], rows)
    if rows:
        a.note(
            "Effect sizes use the uncorrected degrees of freedom and the error stratum for the tested term. Partial omega² uses (effect SS − effect df × error MS) / (effect SS + error SS + error MS)."
        )


def count_effects(a, table, chi, df):
    dim = min(table.shape) - 1
    n = int(table.sum())
    if not n or dim <= 0:
        return
    limits = noncentral_limits(chi, a.level, lambda nc: stats.ncx2.cdf(chi, df, nc))
    ci = [min(1, math.sqrt(v / (n * dim))) if v is not None else None for v in limits]
    v = math.sqrt(max(0.0, chi / (n * dim)))
    rows = [["Cramér V", v, *ci]]
    if table.shape == (2, 2):
        numerator = table[0, 0] * table[1, 1] - table[0, 1] * table[1, 0]
        rows.append(["Signed phi", np.sign(numerator) * v, None, None])
        a.note(
            "For a 2 × 2 table the Cramér V interval describes the absolute magnitude of phi. Its sign depends on the category order."
        )
    if n > 1 and dim + 1 < n:
        v2 = max(0.0, chi / n - df / (n - 1))
        k = min(r - 1 - (r - 1) ** 2 / (n - 1) for r in table.shape)
        if k > 0:
            rows.append(["Bias-corrected V", math.sqrt(v2 / k), None, None])
    a.table("Association strengths", ["Effect", "Estimate", *ci_header(a.level)], rows)
    a.note(
        "The two-sided asymptotic interval for V inverts the noncentral χ² distribution without Yates correction. Sparse tables can give unreliable limits."
    )
