"""Additional named curves and a small mathematical notation for user models.

The parser accepts a numeric expression, never a program. Only the arithmetic
and elementwise functions mapped below receive numeric inputs.
"""

from __future__ import annotations
import ast
import re
import numpy as np
from scipy import special
from core import require

MODELS = {}


def model(key, title, order, formula, positive="", domain=None):
    def register(factory):
        MODELS[key] = dict(
            title=title,
            names=order.split(),
            formula=formula,
            positive=positive.split(),
            domain=domain,
            factory=factory,
        )
        return factory

    return register


def extra_equation(key, x, y):
    info = MODELS[key]
    if info["domain"] == "nonnegative":
        require(np.min(x) >= 0, "Use nonnegative X values.")
    if info["domain"] == "positive":
        require(np.min(x) > 0, "Use positive X values.")
    start = float(y[np.argmin(x)])
    end = float(y[np.argmax(x)])
    width = float(np.ptp(x))
    half = float(np.median(x[x > 0])) if np.max(x) > 0 else width / 2
    fn, initial = info["factory"](start, end, width, half, x, y)
    names = info["names"]
    return fn, names, initial, [names.index(k) for k in info["positive"]]


def exponent(v):
    return np.exp(np.clip(v, -500, 500))


def fraction(x, k, h):
    return special.expit(h * (np.log(np.maximum(x, 1e-300)) - np.log(k))) * (x > 0)


@model("line", "Linear", "Intercept Slope", "Intercept + Slope x")
def line(a, b, w, m, x, y):
    return lambda x, c, s: c + s * x, [a - (b - a) * np.min(x) / w, (b - a) / w]


@model("proportional", "Line through zero", "Slope", "Slope x")
def zero(a, b, w, m, x, y):
    return lambda x, s: s * x, [np.dot(x, y) / np.dot(x, x)]


@model("quadratic", "Quadratic", "A B C", "A + B x + C x²")
def quadratic(a, b, w, m, x, y):
    return lambda x, c, s, q: c + x * (s + x * q), [np.mean(y), (b - a) / w, 0.0]


@model(
    "exp_half",
    "Decay by half-life",
    "Start Plateau HalfLife",
    "Plateau + (Start − Plateau) 2^(−x/HalfLife)",
    "HalfLife",
)
def half_life(a, b, w, m, x, y):
    return lambda x, a, b, t: b + (a - b) * exponent(-np.log(2) * x / t), [a, b, w * 0.25]


@model("exp_base", "Exponential with offset", "Offset A k", "Offset + A exp(k x)")
def offset(a, b, w, m, x, y):
    return lambda x, c, A, k: c + A * exponent(k * x), [b, a - b, -2 / w]


@model(
    "exp_lag",
    "Delayed rise",
    "Start Plateau Lag k",
    "Start + (Plateau − Start) (1 − exp(−k max(0, x − Lag)))",
    "k",
)
def lag(a, b, w, m, x, y):
    return lambda x, a, b, d, k: a + (b - a) * (-np.expm1(-k * np.maximum(x - d, 0))), [
        a,
        b,
        np.min(x) + w * 0.1,
        3 / w,
    ]


@model(
    "two_rise",
    "Two-phase association",
    "Start A k1 B k2",
    "Start + A (1 − exp(−k1 x)) + B (1 − exp(−k2 x))",
    "k1 k2",
    "nonnegative",
)
def two_rise(a, b, w, m, x, y):
    return lambda x, t, A, k, B, j: t - A * np.expm1(-k * x) - B * np.expm1(-j * x), [
        a,
        (b - a) * 0.45,
        1 / w,
        (b - a) * 0.55,
        9 / w,
    ]


@model(
    "exp_quench",
    "Rise followed by decay",
    "Offset A k1 k2",
    "Offset + A (1 − exp(−k1 x)) exp(−k2 x)",
    "k1 k2",
    "nonnegative",
)
def rise_fall(a, b, w, m, x, y):
    return lambda x, t, A, k, j: t - A * np.expm1(-k * x) * exponent(-j * x), [a, 2 * np.ptp(y), 6 / w, 1 / w]


@model(
    "double_saturation",
    "Two-component saturation",
    "Top1 K1 Top2 K2",
    "Top1 x / (K1 + x) + Top2 x / (K2 + x)",
    "K1 K2",
    "nonnegative",
)
def double_sat(a, b, w, m, x, y):
    return lambda x, t, k, t2, k2: t * x / (k + x) + t2 * x / (k2 + x), [b / 2, m / 10, b / 2, m]


@model(
    "sat_linear", "Saturation with linear trend", "Top K Slope", "Top x / (K + x) + Slope x", "K", "nonnegative"
)
def mixed_sat(a, b, w, m, x, y):
    return lambda x, t, k, s: t * x / (k + x) + s * x, [b * 0.8, m / 4, 0.2 * (b - a) / w]


@model("hill_drop", "Inhibitory Hill with zero floor", "Top K h", "Top / (1 + (x / K)^h)", "K h", "nonnegative")
def drop(a, b, w, m, x, y):
    return lambda x, t, k, h: t * (1 - fraction(x, k, h)), [a, m, 1]


@model("hill_unit", "Normalized Hill", "K h", "100 x^h / (K^h + x^h)", "K h", "nonnegative")
def unit(a, b, w, m, x, y):
    return lambda x, k, h: 100 * fraction(x, k, h), [m, 1]


@model(
    "logdose",
    "Sigmoid on log₁₀ X",
    "Bottom Top LogMid Hill",
    "Bottom + (Top − Bottom) / (1 + 10^((LogMid − x) Hill))",
    "Hill",
)
def logdose(a, b, w, m, x, y):
    return lambda x, l, h, c, s: l + (h - l) * special.expit(np.log(10) * s * (x - c)), [
        a,
        b,
        np.median(x),
        2 / w,
    ]


@model(
    "logdose_fixed",
    "Sigmoid on log₁₀ X · slope 1",
    "Bottom Top LogMid",
    "Bottom + (Top − Bottom) / (1 + 10^(LogMid − x))",
)
def logdose_fixed(a, b, w, m, x, y):
    return lambda x, l, h, c: l + (h - l) * special.expit(np.log(10) * (x - c)), [a, b, np.median(x)]


@model(
    "logistic5",
    "Asymmetric logistic · 5 parameters",
    "Left Right Midpoint Slope Shape",
    "Left + (Right − Left) [1 + (2^(1/Shape) − 1) exp(−Slope (x − Midpoint))]^(−Shape)",
    "Slope Shape",
)
def asym(a, b, w, m, x, y):
    def fn(x, l, h, c, s, q):
        r = np.log(2) / q
        logfactor = r + np.log(-np.expm1(-r))
        return l + (h - l) * np.exp(-q * np.logaddexp(0, logfactor - s * (x - c)))

    return fn, [a, b, np.median(x), 4 / w, 1]


@model(
    "logistic_growth",
    "Logistic growth",
    "Start Capacity k",
    "Capacity / (1 + (Capacity / Start − 1) exp(−k x))",
    "Start Capacity k",
)
def growth(a, b, w, m, x, y):
    return lambda x, t, h, k: h / (1 + (h / t - 1) * exponent(-k * x)), [
        max(a, 1e-3),
        max(b, np.max(y), 1e-3),
        5 / w,
    ]


@model(
    "stretched",
    "Stretched exponential decay",
    "Start Plateau Scale Shape",
    "Plateau + (Start − Plateau) exp(−(x / Scale)^Shape)",
    "Scale Shape",
    "nonnegative",
)
def stretch(a, b, w, m, x, y):
    return lambda x, a, b, k, h: b + (a - b) * np.exp(-((x / k) ** h)), [a, b, m / 2, 1.0]


@model(
    "normal_cdf",
    "Cumulative Gaussian",
    "Left Right Center SD",
    "Left + (Right − Left) Φ((x − Center)/SD)",
    "SD",
)
def cdf(a, b, w, m, x, y):
    return lambda x, a, b, c, s: a + (b - a) * special.ndtr((x - c) / s), [a, b, np.median(x), w / 5]


@model(
    "lorentzian",
    "Lorentzian peak",
    "Offset Height Center HWHM",
    "Offset + Height / (1 + ((x − Center)/HWHM)²)",
    "HWHM",
)
def peak(a, b, w, m, x, y):
    return lambda x, d, A, c, g: d + A / (1 + ((x - c) / g) ** 2), [
        np.min(y),
        np.ptp(y),
        x[np.argmax(y)],
        w / 6,
    ]


@model(
    "double_peak",
    "Two Gaussian peaks",
    "Offset Height1 Center1 SD1 Height2 Center2 SD2",
    "Offset + Σ Heightᵢ exp(−0.5 ((x − Centerᵢ) / SDᵢ)²)",
    "SD1 SD2",
)
def two_peaks(a, b, w, m, x, y):
    def fn(x, d, A, c, s, B, u, t):
        return d + A * np.exp(-0.5 * ((x - c) / s) ** 2) + B * np.exp(-0.5 * ((x - u) / t) ** 2)

    return fn, [np.min(y), np.ptp(y), np.quantile(x, 0.33), w / 9, np.ptp(y), np.quantile(x, 0.67), w / 9]


@model(
    "log_peak",
    "Gaussian peak on log X",
    "Offset Height Median Sigma",
    "Offset + Height exp(−0.5 (ln(x / Median) / Sigma)²)",
    "Median Sigma",
    "positive",
)
def log_peak(a, b, w, m, x, y):
    return lambda x, d, A, c, s: d + A * exponent(-0.5 * (np.log(x / c) / s) ** 2), [
        np.min(y),
        np.ptp(y),
        x[np.argmax(y)],
        np.std(np.log(x)),
    ]


@model(
    "damped",
    "Damped oscillation",
    "Offset Amplitude Frequency Phase k",
    "Offset + Amplitude exp(−k x) sin(2π Frequency x + Phase)",
    "Frequency k",
)
def damped(a, b, w, m, x, y):
    return lambda x, d, A, f, p, k: d + A * exponent(-k * x) * np.sin(2 * np.pi * f * x + p), [
        np.mean(y),
        np.ptp(y) / 2,
        1 / w,
        0,
        1 / w,
    ]


@model(
    "piecewise",
    "Continuous two-segment line",
    "Junction Value LeftSlope RightSlope",
    "Value + (x − Junction) × slope on each side",
)
def piecewise(a, b, w, m, x, y):
    return lambda x, c, t, l, r: t + (x - c) * np.where(x < c, l, r), [
        np.median(x),
        np.median(y),
        (b - a) / w,
        0,
    ]


@model("plateau_line", "Line to plateau", "Junction Plateau Slope", "Plateau + Slope min(0, x − Junction)")
def plateau(a, b, w, m, x, y):
    return lambda x, c, h, k: h + k * np.minimum(0, x - c), [np.median(x), b, 2 * (b - a) / w]


FUNCTIONS = {
    "sin": np.sin,
    "cos": np.cos,
    "tan": np.tan,
    "asin": np.arcsin,
    "acos": np.arccos,
    "atan": np.arctan,
    "exp": np.exp,
    "expm1": np.expm1,
    "log": np.log,
    "ln": np.log,
    "log10": np.log10,
    "log2": np.log2,
    "log1p": np.log1p,
    "sqrt": np.sqrt,
    "abs": np.abs,
    "tanh": np.tanh,
    "erf": special.erf,
    "sigmoid": special.expit,
    "min": np.minimum,
    "max": np.maximum,
}
BINARY = {ast.Add: np.add, ast.Sub: np.subtract, ast.Mult: np.multiply, ast.Div: np.divide, ast.Pow: np.power}
CONSTANTS = {"pi": np.pi, "e": np.e}


def expression(formula, params=None):
    require(
        isinstance(formula, str) and 1 <= len(formula.strip()) <= 320,
        "Enter a function of x in up to 320 characters.",
    )
    src = formula.strip().replace("^", "**").replace("−", "-").replace("×", "*")
    require(
        re.fullmatch(r"[a-zA-Z0-9 .()+*/,_-]+", src),
        "Use arithmetic, parameter names and the listed functions.",
    )
    try:
        root = ast.parse(src, mode="eval")
    except (ValueError, SyntaxError, RecursionError):
        raise ValueError("Check parentheses and use * for multiplication.") from None
    require(len(list(ast.walk(root))) <= 144, "Use a smaller expression.")
    names = []

    def visit(node):
        if isinstance(node, ast.Constant) and type(node.value) in (float, int) and abs(node.value) <= 1e100:
            number = float(node.value)
            return lambda env: number
        if isinstance(node, ast.Name):
            key = node.id
            if key in CONSTANTS:
                return lambda env: CONSTANTS[key]
            if key != "x":
                require(
                    re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]{0,20}", key) and key not in FUNCTIONS,
                    "Choose a parameter name starting with a letter.",
                )
                if key not in names:
                    names.append(key)
            return lambda env: env[key]
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            fn = visit(node.operand)
            return (lambda env: -fn(env)) if isinstance(node.op, ast.USub) else fn
        if isinstance(node, ast.BinOp) and type(node.op) in BINARY:
            fn = BINARY[type(node.op)]
            left, right = visit(node.left), visit(node.right)
            return lambda env: fn(left(env), right(env))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in FUNCTIONS:
            require(
                not node.keywords and len(node.args) == (2 if node.func.id in ("max", "min") else 1),
                "Check the number of inputs for " + node.func.id + ".",
            )
            fn = FUNCTIONS[node.func.id]
            args = [visit(part) for part in node.args]
            return lambda env: fn(*(part(env) for part in args))
        raise ValueError("Use only numbers, x, parameter names, arithmetic and supported math functions.")

    run = visit(root.body)
    require(len(names) <= 10, "Use at most 10 named parameters.")
    if params is not None:
        require(set(names) <= set(params), "Use the listed column variables.")

    def calculate(x, *vals):
        env = {"x": np.asarray(x, float), **dict(zip(names, vals))}
        with np.errstate(all="ignore"):
            y = np.asarray(run(env), float)
        return np.broadcast_to(y, env["x"].shape)

    return calculate, names
