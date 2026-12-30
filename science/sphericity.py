"""Univariate corrections and multivariate tests of repeated contrasts.

Each effect is projected to a full-rank orthonormal contrast space first.
Participants contribute one independent score vector. Pooled error degrees
of freedom subtract all between-subject cells. See stats::mauchly.test and
stats::anova.mlm in R for residual-df and epsilon conventions.
"""

import numpy as np
from scipy import linalg, stats


class Sphericity:
    def __init__(self):
        self.checks = []
        self.corrected = []
        self.multivariate = []

    def contrast_space(self, term, s, nu):
        """One diagnostic for the effect, shared by its group interactions."""
        r = len(s)
        if r == 1:
            self.checks.append([term, r, nu, 1, 1, 1, None, None, None, None, "One contrast"])
            return 1, 1, False
        eigen = np.linalg.eigvalsh(s)
        trace = float(np.sum(eigen))
        gg = np.clip(trace**2 / (r * (eigen @ eigen)), 1 / r, 1) if trace > 0 else 1
        den = r * (nu - r * gg)
        # Residual-df form, identical to the one-sample expression when nu = N-1.
        hf = np.clip(((nu + 1) * r * gg - 2) / den, 1 / r, 1) if den > r * nu * 1e-12 else None
        full = nu >= r and eigen[0] > eigen[-1] * r * np.finfo(float).eps * 32
        if full:
            # First-order corrected chi-square approximation to Mauchly's W.
            logw = min(0.0, float(np.log(eigen / (trace / r)).sum()))
            df = r * (r + 1) // 2 - 1
            chi = -(nu - (2 * r * r + r + 2) / (6 * r)) * logw
            test = [np.exp(logw), chi, df, stats.chi2.sf(chi, df), "Approximate"]
        else:
            text = "Too few subjects" if nu < r else "Singular covariance"
            test = [None, None, None, None, text]
        self.checks.append([term, r, nu, 1 / r, gg, hf, *test])
        return gg, hf, full

    def test(self, term, f, df1, df2, h, error, nu, hf, full):
        r = len(error)
        if r == 1:
            return
        corrected = [hf * df1, hf * df2, stats.f.sf(f, hf * df1, hf * df2)] if hf is not None else [None] * 3
        self.corrected.append([term, f, hf, *corrected, df1 / r, df2 / r, stats.f.sf(f, df1 / r, df2 / r)])
        if not full:
            return
        q = df1 // r
        # Eigenvalues of H relative to H+E, computed symmetrically without
        # an explicit matrix inverse. The residual covariance must be nonsingular.
        try:
            trace = float(linalg.eigvalsh(h, h + error, check_finite=True).clip(0, 1).sum())
        except (ValueError, linalg.LinAlgError):
            return
        k = min(q, r)
        df_a = q * r
        df_b = k * (nu - r + k)
        if trace >= k or df_b <= 0:
            return
        value = (df_b / df_a) * trace / (k - trace)
        self.multivariate.append([term, trace, df_a, df_b, value, stats.f.sf(value, df_a, df_b)])

    def tables(self, a):
        a.table(
            "Sphericity",
            [
                "Within effect",
                "Contrasts",
                "Residual df",
                "Lower ε",
                "GG ε",
                "HF ε",
                "Mauchly W",
                "χ²",
                "df",
                "p",
                "Test",
            ],
            self.checks,
        )
        a.table(
            "Huynh–Feldt and lower bound",
            ["Term", "F", "HF ε", "HF df 1", "HF df 2", "HF p", "Lower df 1", "Lower df 2", "Lower p"],
            self.corrected,
        )
        a.table(
            "Multivariate repeated measures",
            ["Term", "Pillai trace", "df 1", "df 2", "Approximate F", "p"],
            self.multivariate,
        )
        if self.corrected:
            a.note(
                "Sphericity is assessed for each within-subject contrast space. Mauchly’s W uses a first-order corrected χ² approximation. A large p value does not establish sphericity."
            )
            a.note(
                "GG is Greenhouse–Geisser. HF uses the residual-df Huynh–Feldt correction capped at 1. The lower bound is 1 divided by the number of contrasts. One contrast needs no correction. Blank tests have insufficient residual information."
            )
        if self.multivariate:
            a.note(
                "Pillai’s trace tests the same contrasts without assuming sphericity. It needs full-rank residual covariance, independent subjects and a common within-group covariance. Prespecify your test before interpreting the p values."
            )


def one_way(values, f):
    report = Sphericity()
    n, k = values.shape
    basis = linalg.helmert(k)
    centered = values - values.mean(1, keepdims=True)
    scores = centered @ basis.T
    mean = scores.mean(0)
    error = (scores - mean).T @ (scores - mean)
    eps, hf, full = report.contrast_space("Condition", error / (n - 1), n - 1)
    report.test("Condition", f, k - 1, (k - 1) * (n - 1), n * np.outer(mean, mean), error, n - 1, hf, full)
    return eps, report
