"""Reference checks for spectra, frequency responses and cross-correlation."""

import sys, unittest
from pathlib import Path
import numpy as np
from scipy import signal

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample


def table(d, k):
    return np.array(next(t["rows"] for t in d["tables"] if t["name"] == k), float)


class Spectra(unittest.TestCase):
    def test_fft_and_energy(self):
        for n in (127, 128):
            t = np.arange(n) / n
            data = 2 + 5 * np.cos(2 * np.pi * 7 * t + 0.4) + 0.5 * np.cos(2 * np.pi * 12 * t)
            if n == 128:
                data += 0.1 * (-1.0) ** np.arange(n)
            a = np.c_[t, data].tolist()
            out = run("spectrum", a, signalWindow="boxcar", signalTrend="none")
            coeff = table(out, "Fourier coefficients")
            close(coeff[[0, 7, 12], 1], [2, 5, 0.5])
            close(coeff[7, 2], np.degrees(0.4))
            if n == 128:
                close(coeff[-1, 1], 0.1)
            p = table(run("spectrum", a, signalMode="periodogram", signalWindow="boxcar"), "Spectral density")
            close(p[-1, 2], np.var(data))

    def test_lomb(self):
        rng = np.random.default_rng(746)
        x = np.sort(rng.uniform(0, 20, 130))
        y = 3 - 2 * np.cos(2 * np.pi * 1.25 * x + 0.3)
        a = np.c_[x, y, rng.uniform(0.25, 1.5, len(x))].tolist()
        s = run("lomb", a, lombGrid=101, lombMinimum=0.75, lombMaximum=1.75, lombSD=True)
        peak = table(s, "Peak harmonic")[0]
        close(peak[[0, 1, 4, 5]], [1.25, 0.8, 3, x[0]])
        close(np.linalg.norm(peak[2:4]), 2)
        close(np.max(table(s, "Lomb–Scargle")[:, -1]), 1.0)
        with self.assertRaisesRegex(ValueError, "uneven"):
            run("spectrum", np.c_[x, y].tolist())

    def test_spectrogram_and_welch(self):
        for win in (63, 64):
            sample_data = sample("spectrogram")["rows"]
            out = run("spectrogram", sample_data, signalSegment=win, signalLog=True)
            data = table(out, "Power density")
            p = data[:, 2].reshape(-1, win // 2 + 1)
            w = table(run("spectrum", sample_data, signalSegment=win, signalMode="welch"), "Spectral density")
            close(p.mean(axis=0), w[:, 1], atol=1.0e-13)
            graph = out["plots"][0]
            self.assertTrue(graph["continuousGrid"])
            xyv = np.asarray(graph["series"][0]["points"])
            close(xyv[:, 2].reshape(p.T.shape), 10 * np.log10(p.T[::-1]), atol=1.0e-9)

    def test_lags_and_coherence(self):
        rows = sample("coherence")["rows"]
        t, y, z = np.asarray(rows).T
        a = run("lag_correlation", rows)
        self.assertEqual(a["highlights"][0]["value"], 6)
        profile = table(a, "Lag profile")
        for lag in [-25, 0, 6, 13]:
            score = profile[profile[:, 0] == lag, 2][0]
            ref = y if lag == 0 else y[-lag:] if lag < 0 else y[:-lag]
            res = z if lag == 0 else z[:lag] if lag < 0 else z[lag:]
            close(score, np.corrcoef(ref, res)[0, 1])
        c = table(run("coherence", rows), "Cross spectrum")
        f, h = signal.coherence(y, z, fs=32, nperseg=256, window="hann")
        close(c[:, :2], np.c_[f, h], atol=1e-10)

    def test_transformations(self):
        t = np.arange(1024) / 32
        slow = np.sin(2 * np.pi * t)
        mixed = slow + np.cos(2 * np.pi * 8 * t)
        data = np.c_[t, mixed].tolist()
        f = table(run("signal_filter", data), "Filtered signal")
        self.assertLess(np.std(f[50:-50, 1] - slow[50:-50]), 0.002)
        close(f[:, 2], mixed)
        close(f[:, 1] + f[:, 3], mixed, atol=1e-12)
        for family in ("butter", "bessel", "cheby1", "cheby2", "ellip"):
            for mode in ("lowpass", "highpass", "bandpass", "bandstop"):
                r = run("signal_filter", data, filterFamily=family, filterPass=mode, filterForward=True)
                self.assertTrue(np.all(np.isfinite(table(r, "Filtered signal"))))
                self.assertLess(max(table(r, "Frequency response")[:, 1]), 1.00001)

    def test_input_ranges(self):
        for k, options in [
            ("signal_filter", {"filterFrequency": 17}),
            ("coherence", {"signalSegment": 1024}),
            ("spectrum", {"signalMode": "welch", "signalSegment": 2}),
            ("lomb", {"lombMinimum": 6, "lombMaximum": 5}),
            ("lag_correlation", {"lagMaximum": 1023}),
        ]:
            with self.assertRaises(ValueError):
                run(k, **options)


if __name__ == "__main__":
    unittest.main()
