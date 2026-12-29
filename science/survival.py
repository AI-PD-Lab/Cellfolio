"""Survival outcomes, study planning and reproducible simulation."""

import numpy as np
from scipy import stats
from core import method, require, series, ci_header
from regression import equation, vector, EQUATIONS
from time_events import hazard_regression

SURV = "Survival"
SIM = "Simulate & plan"


@method(
    "cox",
    "Cox proportional hazards",
    SURV,
    "cox",
    "Time, event (0 or 1), optional entry time and/or stratum as selected, then numeric covariates.",
    ["coxData", "ties", "confidence", "schoenfeld"],
    3,
    18,
)
def cox(a):
    hazard_regression(a)


@method(
    "power",
    "Power and sample size",
    SIM,
    "single",
    "The calculation uses the settings below, independent of worksheet values.",
    ["powerTest", "effect", "power", "confidence", "groups"],
)
def power(a):
    from statsmodels.stats.power import TTestPower, TTestIndPower, FTestAnovaPower

    design = a.choice("powerTest", "independent", ["independent", "paired", "anova"])
    effect = a.number("effect", 0.5, 0.005, 25)
    power = a.number("power", 0.8, 0.1, 0.9999)
    require(power > a.alpha, "Target power must exceed the type I error rate.")
    k = a.int("groups", 3, 2, 100) if design == "anova" else 2 if design == "independent" else 1
    test = {"independent": TTestIndPower, "paired": TTestPower, "anova": FTestAnovaPower}[design]()
    args = dict(effect_size=effect, alpha=a.alpha)
    if design == "anova":
        args["k_groups"] = k
    count = test.solve_power(**args, power=power)
    require(np.isfinite(count) and count > 0, "No stable solution. Check power and effect size.")
    n = max(2, int(np.ceil(count / k if design == "anova" else count)))

    def achieved(ns):
        if design == "anova":
            return test.power(**args, nobs=ns * k)
        if design == "paired":
            return test.power(**args, nobs=ns)
        return test.power(**args, nobs1=ns)

    require(achieved(n) + 1e-8 >= power, "Solver did not reach requested power.")
    a.table(
        "Balanced design",
        [
            "Units per group" if k > 1 else "Pairs",
            "Groups" if k > 1 else "Sets of pairs",
            "Independent units",
            "Power",
            "Alpha",
            "Effect",
        ],
        [[n, k, n * k, achieved(n), a.alpha, effect]],
    )
    grid = np.unique(np.linspace(2, max(12, n * 1.6), 120).astype(int))
    a.plot(
        "Power",
        "Units per group" if k > 1 else "Pairs",
        "Power",
        [
            series("Power", "line", grid, achieved(grid)),
            series("Target", "dash", [grid.min(), grid.max()], [power, power]),
        ],
        bounds=[None, None, 0, 1],
        legend=False,
    )
    a.note(
        "Two-sided t tests use standardized differences (paired differences for matched observations). ANOVA uses Cohen’s f. Group sizes are equal and rounded up."
    )


@method(
    "simulate",
    "Simulate numeric data",
    SIM,
    "single",
    "Draw synthetic observations from a named distribution.",
    ["distribution", "center", "spread", "sampleSize", "groups", "seed"],
)
def simulate(a):
    distribution = a.choice(
        "distribution", "normal", ["normal", "lognormal", "poisson", "exponential", "uniform", "binomial"]
    )
    n = a.int("sampleSize", 30, 2, 10000)
    k = a.int("groups", 3, 1, 20)
    center = a.number("center", 0)
    spread = a.number("spread", 1, 1e-12, 1e12)
    if distribution in ("poisson", "exponential"):
        require(center > 0, "Set a positive mean for this distribution.")
    if distribution == "binomial":
        require(
            0 <= center <= 1 and spread.is_integer() and spread <= 100000,
            "Set mean to probability and spread to a positive integer number of trials.",
        )
    samples = []
    for i in range(k):
        v = {
            "normal": lambda: a.rng.normal(center, spread, n),
            "lognormal": lambda: a.rng.lognormal(center, spread, n),
            "poisson": lambda: a.rng.poisson(center, n),
            "exponential": lambda: a.rng.exponential(center, n),
            "uniform": lambda: a.rng.uniform(center - spread, center + spread, n),
            "binomial": lambda: a.rng.binomial(int(spread), center, n),
        }[distribution]()
        require(np.isfinite(v).all(), "Use a smaller mean or spread.")
        samples.append(v)
    a.names = ["Group " + str(i + 1) for i in range(k)]
    a.table("Simulated " + distribution, a.names, np.column_stack(samples))
    a.compare(samples)
    a.note(
        f"Synthetic data. Seed {a.seed}. Normal and lognormal settings use mean and SD on the generating normal scale. Uniform spread is half the range. Poisson and exponential use only the mean."
    )


@method(
    "simulate_xy",
    "Plot a function or simulate XY",
    SIM,
    "xy",
    "Use observed X in the first column and choose equation parameters. Set noise to zero for a deterministic function.",
    ["equation", "parameters", "noise", "seed"],
    1,
    1,
)
def simulate_xy(a):
    x = np.sort(a.col(0, 2))
    mode = a.opt("equation", "exp_decay")
    fn, names, start, _ = equation(mode, x, np.linspace(1.0, 5.0, len(x)))
    params = vector(a, "parameters", len(start), start)
    response = fn(x, *params)
    require(np.isfinite(response).all(), "The function is undefined for the supplied parameters.")
    obs = response + a.rng.normal(0, a.number("noise", 0, 0, 1e12), len(x))
    a.table("Synthetic XY", ["X", "Y", "Function"], np.column_stack([x, obs, response]))
    a.table("Parameters", ["Name", "Value"], list(zip(names, params)))
    a.plot(
        "Synthetic XY",
        a.names[0],
        "Y",
        [series("Function", "line", x, response), series("Simulated", "points", x, obs)],
    )
    a.note(EQUATIONS[mode] + f". Independent normal noise. Seed {a.seed}.")


@method(
    "simulate_counts",
    "Simulate a 2 × 2 table",
    SIM,
    "binary",
    "Supply sample size per group and event probabilities.",
    ["sampleSize", "probability", "probabilityB", "seed"],
)
def simulate_counts(a):
    n = a.int("sampleSize", 30, 1, 100000)
    x = a.rng.binomial(n, [a.number("probability", 0.5, 0, 1), a.number("probabilityB", 0.65, 0, 1)])
    a.table("Simulated counts", ["Event", "No event"], [[v, n - v] for v in x])
    a.note(f"Synthetic independent binomial observations. Seed {a.seed}.")


@method(
    "monte_carlo",
    "Monte Carlo comparison",
    SIM,
    "groups",
    "Two observed columns supply empirical distributions. Resample independently with replacement.",
    ["sampleSize", "iterations", "seed", "confidence"],
    2,
    2,
)
def monte_carlo(a):
    x, y = a.groups(2)
    n = a.int("sampleSize", 30, 2, 5000)
    reps = a.int("iterations", 9999, 100, 100000)
    require(n * reps <= 10000000, "Use fewer draws or a smaller group size.")
    deltas = []
    p = []
    for i in range(0, reps, 128):
        m = min(128, reps - i)
        v, w = [a.rng.choice(g, (m, n), replace=True) for g in (x, y)]
        deltas.extend(v.mean(1) - w.mean(1))
        p.extend(stats.ttest_ind(v, w, axis=1, equal_var=False).pvalue)
    p = np.asarray(p)
    valid = np.isfinite(p)
    require(valid.any(), "All simulated t tests were undefined.")
    a.table(
        "Empirical simulation",
        [
            "Runs",
            "Valid tests",
            "N per group",
            "Mean difference",
            "SD of difference",
            "Fraction p below alpha",
            "Seed",
        ],
        [[reps, sum(valid), n, np.mean(deltas), np.std(deltas, ddof=1), np.mean(p[valid] < a.alpha), a.seed]],
    )
    count, edges = np.histogram(deltas, bins=32)
    a.plot(
        "Simulated differences",
        "Mean difference",
        "Count",
        [series("Simulated", "hist", (edges[:-1] + edges[1:]) / 2, count, edges[:-1], edges[1:])],
        legend=False,
    )
    a.note(
        "Synthetic draws from the observed samples, with two-sided Welch tests. The simulated rejection fraction depends on these empirical distributions."
    )
