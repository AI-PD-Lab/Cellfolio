"""Repeat a complete candidate comparison on matched bootstrap samples.

This is a sensitivity analysis. Win shares summarize this empirical experiment.
They do not estimate the probability of the data-generating model.
"""

from collections import Counter
from copy import copy
from dataclasses import replace
import numpy as np
from scipy.special import softmax
from core import require, series
from fit import Problem
from curve_bootstrap import ERRORS, NAMES, SCHEMES, envelope, sampler, valid_count

IC = {"aic": 0, "aicc": 1, "bic": 2}


def evaluator(a, row, configuration):
    """No full-sample parameter estimates enter a training fit."""
    _, key, formula, params = configuration
    sub = copy(a)
    sub.options = {**a.options, **params}
    base = row.fit
    exact = base.linear_design() if not np.any(np.isfinite(base.low) | np.isfinite(base.high)) else None
    if exact is not None:
        # Only the design and any fixed offsets are reusable. Every random
        # draw carries its own joint distribution of X, Y and scale factors.
        t = base.data[0]
        offset = base.fn(t.x, *base.unpack(np.zeros(base.p))[0])

    def evaluate(sample, idx, criterion, test):
        if exact is None:
            run = Problem(sub, [sample], key, formula=formula).solve(max_evaluations=180)
            if run.at_limit:
                return "At bound", None
            if not run.regular:
                return "Unidentified", None
        else:
            run = copy(base)
            run.data = [sample]
            design = exact if idx is None else exact[idx]
            target = (sample.y - (offset if idx is None else offset[idx])) / sample.scale
            b, _, rank, s = np.linalg.lstsq(design, target, rcond=None)
            if rank != base.p or s[-1] <= s[0] * 1e-10:
                return "Unidentified", None
            run.params = run.unpack(b)
            residual = target - design @ b
            run.rss = float(residual @ residual)
        if (
            not run.known
            and run.rss
            <= np.finfo(float).eps ** 2
            * max(np.sum((sample.y / sample.scale) ** 2), np.finfo(float).tiny)
            * 100
        ):
            return "No score", None
        score = run.information()[IC[criterion]]
        if score is None or not np.isfinite(score):
            return "No score", None
        prediction = run.fn(test, *run.params[0])
        if np.shape(prediction) != test.shape or not np.isfinite(prediction).all():
            return "Undefined prediction", None
        return "OK", (score, prediction)

    return evaluate, exact is not None


class OutOfBag:
    """Average loss within each left-out row, then equally across rows."""

    def __init__(self, t, names):
        self.data = t
        self.names = names
        self.n = np.zeros(len(t.x), int)
        self.beyond = np.zeros_like(self.n)
        self.sums = np.zeros((len(names), len(t.x)))
        self.squares = np.zeros_like(self.sums)
        self.abs = np.zeros_like(self.sums)
        self.signed = np.zeros_like(self.sums)

    def update(self, idx, training, pred):
        t = self.data
        err = pred - t.y[idx]
        self.n[idx] += 1
        self.beyond[idx] += (t.x[idx] < training.x.min()) | (t.x[idx] > training.x.max())
        self.sums[:, idx] += pred
        self.squares[:, idx] += err**2
        self.abs[:, idx] += np.abs(err)
        self.signed[:, idx] += err

    def report(self, a, detail):
        if np.any(self.n == 0) or not all(
            np.isfinite(v).all() for v in [self.sums, self.squares, self.abs, self.signed]
        ):
            a.note(
                "Out-of-bag errors withheld. Every observation must be omitted in a usable draw and have finite losses."
            )
            return
        t = self.data
        rmse = np.sqrt(np.mean(self.squares / self.n, axis=1))
        mae = np.mean(self.abs / self.n, axis=1)
        bias = np.mean(self.signed / self.n, axis=1)
        a.table(
            "Out-of-bag errors",
            [
                "Prediction",
                "RMSE",
                "MAE",
                "Mean error",
                "Rows",
                "Min draws per row",
                "Max draws per row",
                "Beyond X (%)",
            ],
            [
                [name, r, m, b, len(t.x), self.n.min(), self.n.max(), 100 * np.mean(self.beyond / self.n)]
                for name, r, m, b in zip(self.names, rmse, mae, bias)
            ],
        )
        a.plot(
            "Out-of-bag error",
            "Prediction",
            "RMSE",
            [series("RMSE", "bar", np.arange(len(self.names)), rmse)],
            categories=self.names,
            legend=False,
        )
        if detail:
            a.table(
                "Out-of-bag predictions",
                [
                    "Row",
                    "X",
                    "Observed",
                    "Unused draws",
                    "Beyond X",
                    *[f"{i + 1} · {name}" for i, name in enumerate(self.names)],
                ],
                [
                    [r, x, y, n, b, *p]
                    for r, x, y, n, b, p in zip(t.rows, t.x, t.y, self.n, self.beyond, (self.sums / self.n).T)
                ],
            )
        a.note(
            "Out-of-bag error uses rows absent from each complete resample. Average the squared, absolute and signed errors (prediction minus observation) within each row first, then weight all rows equally. RMSE takes the final square root. Predictions in the row table are means. Beyond X counts omitted observations outside the training X range."
        )
        a.note(
            "This diagnostic uses fewer distinct observations per fit than a full training set. It assumes independent rows, may be pessimistic and does not evaluate unseen X groups. Choosing models or starting values after inspecting the data can bias it."
        )


def report_bands(a, t, rows, x, paths, n, total, mode):
    if mode == "none":
        return False
    means = np.asarray([r.weight for r in rows]) @ np.vstack([r.path for r in rows])
    limits = envelope(a, means[None, :], np.asarray(paths)[:, None, :], mode)
    if limits is None:
        return False
    sd, lo, hi, name = limits
    a.table(
        "Reweighted estimates",
        ["X", "Weighted mean", "Refit SD", f"{100 * a.level:g}% low", f"{100 * a.level:g}% high"],
        np.column_stack([x, means, sd[0], lo[0], hi[0]]),
    )
    marks = (
        [series("Observed", "points", t.x, t.y, paint=1, continueSeries=True)]
        if a.opt("showData", True)
        else []
    )
    marks.append(series("Reweighted mean", "band", x, means, lo[0], hi[0], paint=0))
    a.plot(
        "Reweighted curve",
        *a.names[:2],
        marks,
        legend=False,
        subtitle=f"{100 * a.level:g}% · {name} · {n} of {total} draws",
    )
    a.note(
        "The central curve uses the original information weights. Each sample has newly fitted coefficients and newly normalized weights. Limits summarize empirical variation in the weighted mean on the original 241 X positions. They exclude measurement noise and have no guaranteed coverage after model selection."
    )
    return True


def report_support(a, rows, delta, weights, shares, tied, n):
    names = [r.name for r in rows]
    original = [r.weight for r in rows]
    win = shares.mean(axis=0) * 100
    indices = np.arange(len(rows))
    a.table(
        "Model stability",
        ["Model", "First (%)", "Weight", "Mean weight", "Median Δ"],
        [
            [r.name, win[i], r.weight, np.mean(weights[:, i]), np.median(delta[:, i])]
            for i, r in enumerate(rows)
        ],
    )
    a.table(
        "Weight variation",
        ["Model", "Sole first", "Tied first", "Weight SD", "P10", "P25", "Median", "P75", "P90", "Δ ≤ 2 (%)"],
        [
            [
                r.name,
                np.sum((shares[:, i] > 0) & ~tied),
                np.sum((shares[:, i] > 0) & tied),
                np.std(weights[:, i], ddof=1),
                *np.quantile(weights[:, i], [0.1, 0.25, 0.5, 0.75, 0.9]),
                np.mean(delta[:, i] <= 2) * 100,
            ]
            for i, r in enumerate(rows)
        ],
    )
    a.plot(
        "First-place frequency",
        "Model",
        "First (%)",
        [series("First", "bar", indices, win)],
        categories=names,
        legend=False,
        subtitle=str(n) + " complete comparisons · ties share first place",
    )
    a.plot(
        "Model weights",
        "Model",
        "Support",
        [
            series("Original", "bar", indices, original),
            series("Mean refit", "bar", indices, weights.mean(axis=0)),
        ],
        categories=names,
        legend=True,
    )
    a.note(
        "First-place percentages split tied draws equally. Weights express relative support within this candidate set. Neither the support weights nor the first-place shares give the probability that a model is true or will win a new study."
    )


def stability(a, rows, ordered, settings, criterion, metric, x):
    scheme = a.opt("curveBootstrap", "none")
    if scheme == "none" or a.opt("curveRefitScope", "model") != "stability":
        return
    require(criterion in IC, "For candidate stability, rank by AICc, AIC or BIC. Validation can remain on.")
    require(
        len(ordered) == len(rows),
        "All candidates need a finite score and an identified fit away from bounds. Check Model ranking or use fewer candidates.",
    )
    mode = a.opt("curveEnvelope", "pointwise")
    total = a.int("curveDraws", 1000, 200, 5000)
    detail = a.opt("curveSamples", False)
    require(
        mode == "none" or total * a.alpha / 2 >= 1,
        "Increase the number of refits or lower the confidence level. Each tail needs at least one observation.",
    )
    random = scheme in ("pairs", "replicates")
    index = a.int("reviewCurve", 0, 0, 10)
    require(index <= len(rows), "Choose an existing model number for diagnostics.")
    require(
        random or index or ordered[0].rank != ordered[1].rank,
        "Choose the model to simulate from. The leading score is tied.",
    )
    ref = rows[index - 1] if index else ordered[0]
    p = ref.fit
    t = p.data[0]
    require(not p.known or scheme == "normal", "Choose Gaussian simulation to use known measurement SD.")
    jobs = [evaluator(a, r, c) for r, c in zip(rows, settings)]
    fast = sum(r.fit.p**2 for r, (_, linear) in zip(rows, jobs) if linear)
    slow = sum(r.fit.p + 1 for r, (_, linear) in zip(rows, jobs) if not linear)
    require(
        fast * total * p.n <= 300_000_000 and slow * total * p.n <= 25_000_000 and slow * total <= 55_000,
        "Use fewer refits, rows or candidate parameters for this comparison.",
    )
    draw = sampler(p, scheme, False, np.random.default_rng(a.seed))
    counts = [Counter() for r in rows]
    unused = OutOfBag(t, [*(r.name for r in rows), "First per draw", "Weighted mean"]) if random else None
    samples = []
    scores = []
    paths = []
    outside = 0
    with np.errstate(all="ignore"):
        for j in range(total):
            ix, noise = draw()
            idx = ix[0] if random else None
            if random:
                train = replace(t, x=t.x[idx], y=t.y[idx], scale=t.scale[idx], rows=None)
                missing = np.flatnonzero(np.bincount(idx, minlength=p.n) == 0)
                test = np.concatenate([x, t.x[missing]])
            else:
                train = replace(t, y=ref.fitted + noise * t.scale, rows=None)
                test = x
            result = []
            detail_row = []
            for (fit, _), count in zip(jobs, counts):
                try:
                    state, answer = fit(train, idx, criterion, test)
                except ERRORS:
                    state, answer = "Fit failed", None
                count[state] += 1
                detail_row.append((state, answer[0] if answer is not None else None))
                if answer is not None:
                    result.append(answer)
            complete = len(result) == len(rows)
            if complete:
                score = np.array([v[0] for v in result])
                predicted = np.stack([v[1] for v in result])
                weight = softmax(-0.5 * (score - score.min()))
                weighted = weight @ predicted
                require(np.isfinite(weighted).all(), "Reweighted curve is not finite. Rescale the response.")
                scores.append(score)
                if mode != "none":
                    paths.append(weighted[: len(x)])
                best = np.isclose(score, score.min(), rtol=1e-12, atol=1e-14)
                if random:
                    outside += int(train.x.min() > x[0] or train.x.max() < x[-1])
                    if len(missing):
                        held = predicted[:, len(x) :]
                        unused.update(
                            missing, train, np.vstack([held, held[best].mean(axis=0), weighted[len(x) :]])
                        )
            if detail:
                for i, (state, value) in enumerate(detail_row):
                    samples.append(
                        [
                            j + 1,
                            rows[i].name,
                            state,
                            value,
                            weight[i] if complete else None,
                            float(best[i]) / best.sum() if complete else None,
                        ]
                    )
    n = len(scores)
    valid = n >= 0.90 * total
    band = False
    ties = 0
    if n:
        scores = np.stack(scores)
        delta = scores - scores.min(axis=1, keepdims=True)
        weights = softmax(-0.5 * delta, axis=1)
        leading = np.isclose(scores, scores.min(axis=1, keepdims=True), rtol=1e-12, atol=1e-14)
        tied = leading.sum(axis=1) > 1
        ties = tied.sum()
        shares = leading / leading.sum(axis=1, keepdims=True)
    if valid:
        if valid_count(a, n, total):
            band = report_bands(a, t, rows, x, paths, n, total, mode)
        elif mode != "none":
            a.note("Band withheld. Too few complete draws in a tail.")
        report_support(a, rows, delta, weights, shares, tied, n)
        if unused is not None:
            unused.report(a, detail)
    else:
        a.note(
            "Stability results withheld because fewer than 90% of draws produced a complete comparison. Inspect Candidate refit status and review the model set."
        )
    a.table(
        "Candidate resampling",
        ["Scheme", "Source", "Score", "Seed", "Requested", "Complete", "Tied", "Outside X", "Band"],
        [
            [
                SCHEMES[scheme],
                "Observations" if random else ref.name,
                metric,
                a.seed,
                total,
                n,
                ties,
                outside,
                "Off" if mode == "none" else "Reported" if band else "Withheld",
            ]
        ],
    )
    reasons = ["OK", "At bound", "Unidentified", "No score", "Undefined prediction", "Fit failed"]
    a.table(
        "Candidate refit status",
        ["Model", *reasons],
        [[r.name, *[count[k] for k in reasons]] for r, count in zip(rows, counts)],
    )
    a.table("Individual comparisons", ["Draw", "Model", "Status", metric, "Weight", "First share"], samples)
    a.note("Candidate resampling · " + NAMES[scheme])
    if not random:
        a.note(
            "New responses use "
            + ref.name
            + " as the generating model. Model rankings and weighted predictions depend on this choice."
        )
    if slow:
        a.note(
            "Nonlinear fits use the specified starts or starts derived from the training sample. Local optima and nonconvergence can affect the comparison."
        )
    if a.opt("curveWeights", "equal") != "equal":
        a.note(
            "Each row retains its original scale factor. The calculation conditions on the original response-dependent weights."
        )
    if n < total:
        a.note(
            f"Excluded {total - n} entire draws because at least one model failed, hit a bound or could not be scored. The remaining draws may favor easier fits."
        )
    if outside:
        a.note(
            f"In {outside} complete draws the X range was narrower than the original. Check extrapolation near the ends of the grid."
        )
    if mode != "none" and total * a.alpha / 2 < 10:
        a.note("Fewer than ten draws expected in each tail. Increase refits for more stable limits.")
