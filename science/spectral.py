"""Spectral analysis in cycles per unit of the measured X column."""

import numpy as np
from scipy import signal, fft
from core import method, require, series
from peaks import SIGNAL

SAMPLE = "Increasing, equally spaced X, then one signal. Frequencies are cycles per X unit. "
WINDOW = ["signalWindow", "signalTrend"]
SEGMENT = ["signalSegment", "signalOverlap"]
FREQUENCY = "Frequency (cycles / X unit)"
KEYWORDS = {
    "spectrum": "Fourier frequency spectrum FFT amplitude phase periodogram Welch energy power density",
    "lomb": "Lomb Scargle sinusoid periodogram uneven sampling spectra period frequency floating mean",
    "coherence": "cross spectral density CSD phase coupling magnitude squared coherence signal processing Welch",
    "spectrogram": "time frequency spectrogram STFT Fourier transform heatmap decibels power density",
    "signal_filter": "digital filter bandpass stop notch high pass low pass Butterworth Chebyshev Bessel zero phase",
    "lag_correlation": "cross correlation delay time series shift lag profile signal",
}


def register(c, a, select, number, check, vector):
    c.update(
        signalMode=select("Estimate", "fft=Fourier amplitude|periodogram=Periodogram|welch=Welch average"),
        signalWindow=select(
            "Window",
            "hann=Hann|boxcar=Rectangular|hamming=Hamming|blackman=Blackman|flattop=Flat top|bartlett=Bartlett",
        ),
        signalTrend=select("Detrend", "constant=Remove mean|linear=Remove linear trend|none=No detrending"),
        signalSegment=number("Samples per segment · 0 auto", 0, 0, 8192, 1),
        signalOverlap=number("Overlap (%)", 50, 0, 95),
        signalLog=check("Show decibels"),
        lombMinimum=number("Lowest frequency · 0 auto", 0, 0),
        lombMaximum=number("Highest frequency · 0 auto", 0, 0),
        lombGrid=number("Grid frequencies", 1200, 20, 16000, 1),
        lombMean=check("Fit a floating mean", True),
        lombSD=check("Use measurement SD"),
        filterFamily=select(
            "Family", "butter=Butterworth|cheby1=Chebyshev I|cheby2=Chebyshev II|bessel=Bessel|ellip=Elliptic"
        ),
        filterPass=select(
            "Passband", "lowpass=Low-pass|highpass=High-pass|bandpass=Band-pass|bandstop=Band-stop"
        ),
        filterOrder=number("Prototype order", 4, 1, 16, 1),
        filterFrequency=number("Cutoff", 3, 1e-14),
        filterHigh=number("Upper cutoff", 8, 1e-14),
        filterForward=check("Causal · single pass"),
        filterRipple=number("Passband ripple (dB)", 1, 0.001, 80),
        filterAtten=number("Stopband attenuation (dB)", 50, 0.01, 200),
        lagMaximum=number("Maximum lag · 0 auto", 0, 0, 10000, 1),
        lagScale=select(
            "Normalization", "overlap=Pearson within overlap|global=Full series norm|raw=Sum of products"
        ),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    x = np.arange(1024) / 32
    if name == "lomb":
        x = np.sort(rng.uniform(0, 20, 156))
    base = np.sin(2 * np.pi * 1.5 * x)
    y = base + 0.55 * np.cos(2 * np.pi * 6.5 * x) + rng.normal(0, 0.15, len(x))
    if name == "spectrogram":
        y = signal.chirp(x, 1, 32, 12) + 0.5 * np.sin(2 * np.pi * 5 * x) + rng.normal(0, 0.08, len(x))
    if name in ("coherence", "lag_correlation"):
        first = signal.sosfilt(signal.butter(4, 4, fs=32, output="sos"), rng.normal(size=len(x)))
        y = first + 0.35 * rng.normal(size=len(x))
        other = np.r_[np.zeros(6), first[:-6]] + 0.3 * rng.normal(size=len(x))
        return ["Seconds", "Reference", "Response"], np.column_stack([x, y, other]).tolist()
    return ["Seconds", "Signal"], np.column_stack([x, y]).tolist()


def sampled(a, minimum=8, limit=40000):
    x, *values = a.complete(minimum=minimum)
    require(a.n == len(x) and len(x) <= limit, f"Provide {minimum} to {limit:,} complete rows.")
    dx = np.diff(x)
    spacing = (x[-1] - x[0]) / (len(x) - 1)
    require(
        np.min(dx) > 0 and np.allclose(dx, spacing, rtol=1e-5, atol=0),
        "Use increasing X at equal intervals. For uneven spacing use Lomb–Scargle or resample in Prepare.",
    )
    require(all(np.ptp(v) > 0 for v in values), "Each series needs varying measurements.")
    return x, 1 / spacing, *values


def windowed(a, n, fs):
    detrend = a.opt("signalTrend", "constant")
    return dict(fs=fs, window=a.opt("signalWindow", "hann"), detrend=False if detrend == "none" else detrend)


def segments(a, n, fs, require_two=False):
    size = a.int("signalSegment", 0, 0, 8192)
    if size == 0:
        size = max(8, min(256, n // (12 if a.key == "spectrogram" else 4)))
        if a.key == "spectrogram":
            size = 2 ** int(np.floor(np.log2(size)))
    require(8 <= size <= n, "Choose a segment length of at least eight, within the measured sample count.")
    overlap = int(np.floor(a.number("signalOverlap", 50) * size / 100))
    step = size - overlap
    count = 1 + (n - size) // step
    require(
        not require_two or count >= 2,
        "Use shorter or more overlapping segments for at least two complete windows.",
    )
    require(count * size <= 2000000, "Reduce the overlap or number of samples.")
    a.note(
        f"{count} complete windows of {size} samples with {overlap} samples shared between neighbors. Partial trailing windows are omitted."
    )
    return {**windowed(a, n, fs), "nperseg": size, "noverlap": overlap}, count


def peak(f, z):
    positive = np.flatnonzero((f > 0) & np.isfinite(z))
    require(len(positive) > 0, "No positive frequency bins are available.")
    k = positive[np.argmax(z[positive])]
    require(z[k] > 0, "No oscillation remains after preprocessing.")
    return k


def plotted(a, values, amplitude=False):
    if not a.opt("signalLog", False):
        return values, ""
    maximum = np.max(values)
    require(maximum > 0, "A nonzero spectrum is required for decibels.")
    dec = 20.0 if amplitude else 10.0
    a.note(
        "Decibels are relative to one in the reported units. Display values are clipped to 160 dB below the maximum. Linear values are preserved in the numerical table."
    )
    return dec * np.log10(np.maximum(values, maximum * 10 ** (-160.0 / dec))), " (dB)"


@method(
    "spectrum",
    "Frequency spectrum",
    SIGNAL,
    "xy",
    SAMPLE + "Choose a one-sided amplitude or a spectral density estimate.",
    ["signalMode", *WINDOW, *SEGMENT, "signalLog"],
    2,
    2,
)
def spectrum(a):
    x, fs, y = sampled(a)
    mode = a.opt("signalMode", "fft")
    kw = windowed(a, len(y), fs)
    if mode == "fft":
        data = signal.detrend(y, type=kw["detrend"]) if kw["detrend"] else y
        win = signal.get_window(kw["window"], len(y))
        coeff = fft.rfft(data * win) / np.sum(win)
        if len(y) % 2:
            coeff[1:] *= 2
        else:
            coeff[1:-1] *= 2
        f = fft.rfftfreq(len(y), 1 / fs)
        value = abs(coeff)
        phase = np.where(value > np.max(value) * 1e-12, np.angle(coeff, deg=True), np.nan)
        title = "Fourier amplitude"
        label = "Amplitude"
        a.table(
            "Fourier coefficients",
            ["Frequency", "Amplitude", "Phase (°)", "Real", "Imaginary"],
            np.column_stack([f, value, phase, coeff.real, coeff.imag]),
        )
        a.note(
            "One-sided amplitudes correct the window coherent gain. DC and the even-length Nyquist bin are not doubled. Phase references the first sample and is blank below 10⁻¹² of peak amplitude."
        )
    else:
        if mode == "welch":
            kw, n = segments(a, len(y), fs)
            f, value = signal.welch(y, **kw, scaling="density")
            title = "Welch spectrum"
        else:
            f, value = signal.periodogram(y, **kw, scaling="density")
            title = "Periodogram"
        label = "Power density"
        a.table(
            "Spectral density",
            ["Frequency", "Power density", "Cumulative power"],
            np.column_stack([f, value, np.cumsum(value) * (f[1] - f[0])]),
        )
        a.note(
            "One-sided density is in squared signal units per unit frequency. Cumulative power sums density times bin spacing."
        )
    k = peak(f, value)
    a.highlight(("Peak frequency", f[k]), ("Period", 1 / f[k]), (label, value[k]), ("Bin width", f[1]))
    a.table(
        "Spectrum summary",
        ["Sample rate", "Samples", "Nyquist", "Bin width", "Peak frequency", "Peak period", label],
        [[fs, len(y), fs / 2, f[1], f[k], 1 / f[k], value[k]]],
    )
    z, suffix = plotted(a, value, mode == "fft")
    a.plot(title, FREQUENCY, label + suffix, [series(label, "line", f, z)], legend=False)
    a.note(
        "Peak frequency is the largest positive-frequency bin. Inspect aliasing, leakage and resolution before interpreting a period."
    )


@method(
    "lomb",
    "Lomb–Scargle spectrum",
    SIGNAL,
    "xy",
    "Use increasing X and a signal with regular or irregular spacing. Optional third column gives measurement SD.",
    ["lombSD", "lombMean", "lombMinimum", "lombMaximum", "lombGrid"],
    2,
    3,
)
def lomb(a):
    x, y, *other = a.complete(minimum=6)
    require(bool(other) == a.opt("lombSD", False), "Use measurement SD only when a third column is selected.")
    dx = np.diff(x)
    require(np.min(dx) > 0 and np.ptp(y) > 0, "Use increasing, unique X values and a varying response.")
    w = np.ones(len(x))
    if other:
        require(other[0].min() > 0, "Measurement SDs must be positive.")
        w = (np.min(other[0]) / other[0]) ** 2
    low = a.number("lombMinimum", 0) or 1 / np.ptp(x)
    high = a.number("lombMaximum", 0) or 0.5 / np.median(dx)
    count = a.int("lombGrid", 1200, 20, 16000)
    require(
        0 < low < high and count * len(x) <= 30000000,
        "Choose increasing positive frequency limits and at most 30 million sample–frequency pairs.",
    )
    freq = np.linspace(low, high, count)
    center = x - x[0]
    floating = a.opt("lombMean", True)
    baseline = np.average(y, weights=w)
    dy = y - baseline
    power = np.concatenate(
        [
            signal.lombscargle(center, dy, 2 * np.pi * block, weights=w, floating_mean=floating, normalize=True)
            for block in np.array_split(freq, max(1, int(np.ceil(count * len(x) / 300000))))
        ]
    )
    k = peak(freq, power)
    f = freq[k]
    phase = 2 * np.pi * f * center
    design = np.column_stack([np.cos(phase), np.sin(phase), np.ones(len(y))])[:, : 3 if floating else 2]
    betas, _, rank, _ = np.linalg.lstsq(design * np.sqrt(w[:, None]), dy * np.sqrt(w), rcond=None)
    require(
        rank == design.shape[1], "The strongest grid frequency is degenerate. Narrow the frequency interval."
    )
    a.highlight(
        ("Peak frequency", f), ("Period", 1 / f), ("Power", power[k]), ("Amplitude", np.linalg.norm(betas[:2]))
    )
    a.table(
        "Lomb–Scargle", ["Frequency", "Period", "Normalized power"], np.column_stack([freq, 1 / freq, power])
    )
    a.table(
        "Peak harmonic",
        ["Frequency", "Period", "Cosine", "Sine", "Offset", "Origin"],
        [[f, 1 / f, *betas[:2], baseline + (betas[2] if floating else 0), x[0]]],
    )
    valid = np.isfinite(power)
    a.plot(
        "Lomb–Scargle",
        FREQUENCY,
        "Normalized power",
        [series("Power", "line", freq[valid], power[valid])],
        legend=False,
    )
    folded = np.mod(f * center, 1)
    t = np.linspace(0, 1, 401)
    curve = (
        baseline
        + betas[0] * np.cos(2 * np.pi * t)
        + betas[1] * np.sin(2 * np.pi * t)
        + (betas[2] if floating else 0)
    )
    a.plot(
        "Folded at the strongest frequency",
        "Phase (cycles)",
        a.names[1],
        [
            series("Observed", "points", folded, y, paint=1, pointRadius=2.3),
            series("Harmonic", "line", t, curve, paint=0),
        ],
    )
    a.note(
        "Automatic limits use one cycle over the record and half the reciprocal median spacing. Irregular sampling has no single Nyquist cutoff. This descriptive grid maximum is not a significance test."
    )
    a.note(
        "The overall weighted mean is removed before the scan."
        + (
            " An extra offset is estimated at each frequency."
            if floating
            else " The offset is held fixed at that mean."
        )
    )


@method(
    "coherence",
    "Coherence and phase",
    SIGNAL,
    "xy",
    "Increasing equally spaced X, then two synchronized signals. Estimate the squared coherence, cross spectrum and phase by Welch averaging.",
    [*WINDOW, *SEGMENT],
    3,
    3,
)
def coherence(a):
    x, fs, y, z = sampled(a, 16)
    kw, count = segments(a, len(y), fs, True)
    f, xx = signal.welch(y, **kw)
    _, yy = signal.welch(z, **kw)
    _, xy = signal.csd(y, z, **kw)
    joint = xx * yy
    valid = joint > 0
    coh = np.full_like(f, np.nan)
    coh[valid] = np.clip(abs(xy[valid]) ** 2 / joint[valid], 0, 1)
    angle = np.angle(xy, deg=True)
    phase = valid & (abs(xy) > 0)
    k = peak(f, coh)
    a.highlight(("Peak frequency", f[k]), ("Coherence", coh[k]), ("Segments", count))
    a.table(
        "Cross spectrum",
        ["Frequency", "Coherence", "Phase (°)", "Real", "Imaginary", "Power A", "Power B"],
        np.column_stack([f, coh, np.where(phase, angle, np.nan), xy.real, xy.imag, xx, yy]),
    )
    a.plot(
        "Magnitude-squared coherence",
        FREQUENCY,
        "Coherence",
        [series("Coherence", "line", f[valid], coh[valid])],
        bounds=[0, fs / 2, 0, 1],
        legend=False,
    )
    if phase.any():
        a.plot(
            "Cross-spectral phase",
            FREQUENCY,
            "Phase (°)",
            [series("Phase", "points", f[phase], angle[phase], pointRadius=2.5)],
            bounds=[0, fs / 2, -180, 180],
            legend=False,
        )
    a.note(
        "Cross power multiplies the conjugate transform of the first series by the second. Phase is wrapped to ±180°. Interpret phase only where coherence and both signals are adequate. Very few segments can inflate apparent coherence."
    )


@method(
    "spectrogram",
    "Spectrogram",
    SIGNAL,
    "xy",
    SAMPLE + "Inspect changing frequencies in consecutive windows.",
    [*WINDOW, *SEGMENT, "signalLog"],
    2,
    2,
)
def spectrogram(a):
    x, fs, y = sampled(a, 16)
    kw, count = segments(a, len(x), fs, True)
    n = kw["nperseg"]
    step = n - kw["noverlap"]
    require(
        count * (n // 2 + 1) <= 50000 and n <= 2048 and count <= 1500,
        "Use up to 2,048 samples per segment and 50,000 time–frequency cells. Reduce the overlap or record size.",
    )
    data = np.lib.stride_tricks.sliding_window_view(y, n)[::step]
    if kw["detrend"]:
        data = signal.detrend(data, type=kw["detrend"], axis=1)
    win = signal.get_window(kw["window"], n)
    density = abs(fft.rfft(data * win, axis=1)) ** 2 / (fs * np.sum(win**2))
    density[:, 1 : (-1 if n % 2 == 0 else None)] *= 2
    times = x[0] + (np.arange(count) * step + (n - 1) / 2) / fs
    f = fft.rfftfreq(n, 1 / fs)
    z, suffix = plotted(a, density)
    a.highlight(("Windows", count), ("Duration", n / fs), ("Step", step / fs), ("Bin width", f[1]))
    rr, cc = np.indices(z.T.shape)
    a.table(
        "Power density",
        ["Center", "Frequency", "Density"],
        np.column_stack([np.repeat(times, len(f)), np.tile(f, count), density.ravel()]),
    )
    a.table(
        "Dominant frequencies",
        ["Center", "Frequency", "Density"],
        [[t, f[k], v[k]] for t, v in zip(times, density) for k in [np.argmax(v[1:]) + 1]],
    )
    a.plot(
        "Windowed power density" + suffix,
        a.names[0],
        FREQUENCY,
        [series("Power density" + suffix, "heat", cc.ravel(), rr.ravel(), z.T[::-1].ravel())],
        continuousGrid=True,
        categories=[f"{t:.4g}" for t in times],
        rowLabels=[f"{v:.5g}" for v in f[::-1]],
        legend=False,
        domain=[z.min() if suffix else 0, z.max()] if np.ptp(z) > 0 else None,
    )
    a.note(
        "Each column is a one-sided density estimate from one complete window. The time label marks the midpoint of the sampled X values."
    )


@method(
    "signal_filter",
    "Filter a signal",
    SIGNAL,
    "xy",
    SAMPLE
    + "Select passband, cutoff frequencies and filter order. Inspect the response and save the filtered values.",
    [
        "filterFamily",
        "filterPass",
        "filterFrequency",
        "filterHigh",
        "filterOrder",
        "filterForward",
        "filterRipple",
        "filterAtten",
    ],
    2,
    2,
)
def filter_signal(a):
    x, fs, y = sampled(a, 10, 24000)
    family = a.opt("filterFamily", "butter")
    mode = a.opt("filterPass", "lowpass")
    k = a.int("filterOrder", 4, 1, 16)
    cutoff = [a.number("filterFrequency", 3)]
    if mode in ("bandpass", "bandstop"):
        cutoff.append(a.number("filterHigh", 8))
    require(
        cutoff[0] > 0 and cutoff[-1] < fs / 2 and np.all(np.diff(cutoff) > 0),
        f"Use increasing positive cutoffs less than the Nyquist frequency ({fs / 2:.6g}).",
    )
    kw = {}
    if family in ("cheby1", "ellip"):
        kw["rp"] = a.number("filterRipple", 1)
    if family in ("cheby2", "ellip"):
        kw["rs"] = a.number("filterAtten", 50)
    require(
        kw.get("rs", 1e6) > kw.get("rp", 0),
        "Use a stopband attenuation greater than the allowed passband ripple.",
    )
    sos = signal.iirfilter(
        k, cutoff[0] if len(cutoff) == 1 else cutoff, btype=mode, fs=fs, ftype=family, output="sos", **kw
    )
    require(
        np.max(abs(signal.sos2zpk(sos)[1])) < 1,
        "The requested filter is unstable. Reduce order or move the cutoff away from zero or Nyquist.",
    )
    single = a.opt("filterForward", False)
    if single:
        initial = signal.sosfilt_zi(sos) * y[0]
        filtered = signal.sosfilt(sos, y, zi=initial)[0]
    else:
        try:
            filtered = signal.sosfiltfilt(sos, y)
        except ValueError:
            raise ValueError(
                "This record is too short for edge padding. Reduce the order or choose a single pass."
            ) from None
    require(np.isfinite(filtered).all(), "Filter output is not finite. Reduce the order.")
    f, h = signal.freqz_sos(sos, worN=1024, fs=fs)
    gain = np.abs(h) ** (1 if single else 2)
    a.table(
        "Filtered signal",
        [a.names[0], "Filtered", "Input", "Removed"],
        np.column_stack([x, filtered, y, y - filtered]),
    )
    a.table(
        "Frequency response",
        ["Frequency", "Gain", "Gain (dB)", "Phase (°)"],
        np.column_stack(
            [
                f,
                gain,
                20 * np.log10(np.maximum(gain, 1e-15)),
                np.angle(h, deg=True) if single else np.zeros(len(f)),
            ]
        ),
    )
    a.table("Second-order sections", ["b0", "b1", "b2", "a0", "a1", "a2"], sos)
    a.highlight(
        ("Sample rate", fs), ("Nyquist", fs / 2), ("Sections", len(sos)), ("Passes", 1 if single else 2)
    )
    a.plot(
        "Signal filter",
        *a.names,
        [series("Input", "line", x, y, paint=3), series("Filtered", "line", x, filtered, paint=0)],
    )
    a.plot("Filter response", FREQUENCY, "Gain", [series("Gain", "line", f, gain)], legend=False)
    a.note(
        "Single forward pass with steady-state initialization. Phase delay can shift peaks."
        if single
        else "Forward and reverse filtering cancels phase shift and squares the one-pass amplitude response. Inspect both ends for padding artifacts."
    )
    a.note(
        "Cutoffs are specified for a single pass. Chebyshev II uses the stopband edge. Bessel uses phase normalization. The source measurements remain unchanged."
    )


@method(
    "lag_correlation",
    "Cross-correlation and delay",
    SIGNAL,
    "xy",
    "Increasing equally spaced X, then reference and response. Positive lag means that the response follows the reference.",
    ["lagScale", "lagMaximum", "signalTrend"],
    3,
    3,
)
def lags(a):
    x, fs, ref, other = sampled(a)
    n = len(x)
    m = a.int("lagMaximum", 0, 0, 10000) or min(1000, n // 3)
    require(m <= n - 4, "Leave at least four overlapping samples at the largest lag.")
    mode = a.opt("lagScale", "overlap")
    trend = a.opt("signalTrend", "constant")
    if trend != "none":
        ref = signal.detrend(ref, type=trend)
        other = signal.detrend(other, type=trend)
    steps = np.arange(-m, m + 1)
    sums = signal.correlate(other, ref, mode="full", method="fft")[n - 1 + steps]
    overlap = n - abs(steps)
    title = "Sum of products" if mode == "raw" else "Correlation"
    if mode == "raw":
        scores = sums
    elif mode == "global":
        norm = np.linalg.norm(ref) * np.linalg.norm(other)
        require(norm > 0, "Both signals must vary after detrending.")
        scores = sums / norm
    else:

        def stats(v, start):
            prefix = np.r_[0, np.cumsum(v)]
            squares = np.r_[0, np.cumsum(v * v)]
            end = start + overlap
            totals = prefix[end] - prefix[start]
            var = squares[end] - squares[start] - totals**2 / overlap
            return totals, np.maximum(0, var)

        a1, v1 = stats(ref, np.maximum(-steps, 0))
        a2, v2 = stats(other, np.maximum(steps, 0))
        d = np.sqrt(v1 * v2)
        scores = np.divide(sums - a1 * a2 / overlap, d, out=np.full(len(steps), np.nan), where=d > 0)
        scores = np.clip(scores, -1, 1)
    mask = np.isfinite(scores)
    require(mask.any(), "No valid lags. Inspect the range and the signal variance.")
    k = np.nanargmax(abs(scores))
    a.highlight(("Lag", int(steps[k])), ("Delay", steps[k] / fs), (title, scores[k]), ("Overlap", overlap[k]))
    a.table(
        "Lag profile", ["Lag", "Delay", title, "Overlap"], np.column_stack([steps, steps / fs, scores, overlap])
    )
    a.plot(
        "Cross-correlation",
        "Delay (X units)",
        title,
        [
            series(title, "line", steps[mask] / fs, scores[mask]),
            series("Peak magnitude", "points", [steps[k] / fs], [scores[k]]),
        ],
    )
    a.note(
        "Positive delay means the second signal follows the first. The strongest absolute peak is descriptive. Trends and autocorrelation can produce apparent delays."
    )
