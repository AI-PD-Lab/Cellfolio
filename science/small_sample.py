"""REML inference for models with one random intercept.

Kenward & Roger (1997), doi:10.2307/2533558. Linear covariance version,
Halekoh & Højsgaard (2014), doi:10.18637/jss.v059.i09, appendix A.
Satterthwaite moments use the observed REML Hessian, see Kuznetsova et al.
(2017), doi:10.18637/jss.v082.i13. No observation-by-observation matrices.
"""

import numpy as np
from scipy import optimize, stats
from core import require

BOUNDARY = (
    "The random intercept or residual variance is effectively zero. "
    "A small-sample correction needs two estimable variance components. "
    "Check the grouping and replication or compare independent unit means."
)
UNSTABLE = "The variance components or degrees of freedom are unstable. Check replication and group IDs."


def symmetric(x):
    return (x + x.T) / 2


def inverse(x):
    x = symmetric(x)
    w = np.linalg.eigvalsh(x)
    require(np.isfinite(w).all() and w[0] > max(0, 1e-12 * w[-1]), UNSTABLE)
    return symmetric(np.linalg.inv(x))


class Moments:
    def degrees(self, vec):
        """One-dimensional t test, including means and pairwise contrasts."""
        grad = np.einsum("i,kij,j->k", vec, self.derivatives, vec)
        denom = grad @ self.W @ grad
        require(denom > 0, UNSTABLE)
        return 2 * (vec @ self.phi @ vec) ** 2 / denom

    def moments(self, contrast):
        q = len(contrast)
        if q == 1:
            return self.degrees(contrast[0]), 1.0
        base = contrast @ self.phi @ contrast.T
        if not self.kr:
            _, rot = np.linalg.eigh(symmetric(base))
            dfs = np.array([self.degrees(v) for v in rot.T @ contrast])
            if np.ptp(dfs) < 1e-7:
                return dfs.mean(), 1.0
            require(
                np.all(dfs > 2), "The multivariate Satterthwaite approximation requires more independent units."
            )
            expectation = np.sum(dfs / (dfs - 2))
            return 2 * expectation / (expectation - q), 1.0
        solved = inverse(base) @ (contrast @ self.derivatives @ contrast.T)
        traces = np.trace(solved, axis1=1, axis2=2)
        a1 = traces @ self.W @ traces
        a2 = np.einsum("ij,ikl,jlk", self.W, solved, solved)
        require(a2 > 0, UNSTABLE)
        # For a common variance multiplier (e.g. a balanced block design),
        # use the exact limit, including the removable df=2 singularity.
        if abs(a1 - q * a2) < 1e-10 * q * a2:
            return 2 * q / a2, 1.0
        g = ((q + 1) * a1 - (q + 4) * a2) / ((q + 2) * a2)
        h = (a1 + 6 * a2) / (2 * q * (3 * q + 2 * (1 - g)))
        v0, v1, v2 = 1 + g * h, 1 - (q - g) * h, 1 - (q + 2 - g) * h
        d = 1 - a2 / q
        div = d * d * v0 - v1 * v1 * v2
        require(abs(div) > 1e-13, UNSTABLE)
        df = 4 + (q + 2) * v1 * v1 * v2 / div
        require(abs(df - 2) > 1e-10, UNSTABLE)
        return df, df * d / (df - 2)

    def test(self, contrast):
        df, scale = self.moments(contrast)
        require(np.isfinite([df, scale]).all() and df > 0 and scale > 0, UNSTABLE)
        dif = contrast @ self.means
        q = len(dif)
        f = scale * (dif @ inverse(contrast @ self.cov @ contrast.T) @ dif) / q
        return f, q, df, scale, stats.f.sf(f, q, df)


class RandomIntercept(Moments):
    """Profile both variances on orthogonal within- and between-unit subspaces."""

    def __init__(self, x, y, ids, method):
        self.kr = method == "kr"
        require(method in ("kr", "sat"), "Select Kenward–Roger or Satterthwaite inference.")
        n, p = x.shape
        coding = {}
        z = np.asarray([coding.setdefault(k, len(coding)) for k in ids])
        counts = np.bincount(z).astype(float)
        g = len(counts)
        df = n - p
        require(3 <= g < n and df >= 3, "Use three or more independent units and enough repeated measurements.")
        # Remove the grand mean in the cell-means model to avoid cancellation.
        center = y.mean()
        data = np.column_stack((x, y - center))
        avg = np.zeros((g, p + 1))
        np.add.at(avg, z, data)
        avg /= counts[:, None]
        perpendicular = data - avg[z]
        between = np.sqrt(counts)[:, None] * avg
        # The within matrix below uses all n within deviations, but its rank
        # contribution to traces of identity is n-g. The other eigenvalues
        # of ZZ' are the g observed block sizes, one per independent unit.
        inner = perpendicular.T @ perpendicular
        block_sizes, block, freq = np.unique(counts, return_inverse=True, return_counts=True)
        cross = np.array([between[block == i].T @ between[block == i] for i in range(len(freq))])

        def profile(t, details=False):
            ratio = np.expm1(t)
            v = 1 + ratio * block_sizes
            product = inner + np.einsum("i,ijk->jk", 1 / v, cross)
            h = product[:-1, :-1]
            sign, logdet = np.linalg.slogdet(h)
            if sign <= 0:
                return np.inf
            beta = np.linalg.solve(h, product[:-1, -1])
            err = np.r_[beta, -1.0]
            sse = err @ product @ err
            if details or sse <= 1e-7 * product[-1, -1]:
                a, b = perpendicular @ err, between @ err
                sse = a @ a + (b * b) @ (1 / v[block])
            var = sse / df
            if details:
                return beta + center, var, var * ratio
            if var <= 0:
                return np.inf
            return freq @ np.log(v) + logdet + df * np.log(var)

        # Profile on log(1 + unit / residual). Search multiple intervals as
        # the likelihood need not be unimodal with uneven replication.
        grid = np.r_[0, 0.001, 0.01, 0.05, 0.1, np.linspace(0.25, 22, 88)]
        vals = [profile(t) for t in grid]
        candidates = [(vals[0], 0), (vals[-1], grid[-1])]
        for j in range(1, len(grid) - 1):
            if vals[j] <= min(vals[j - 1], vals[j + 1]) and vals[j] < max(vals[j - 1], vals[j + 1]):
                fit = optimize.minimize_scalar(
                    profile, bounds=(grid[j - 1], grid[j + 1]), method="bounded", options={"xatol": 1e-11}
                )
                if fit.success:
                    candidates.append((fit.fun, fit.x))
        if vals[0] <= vals[1]:
            fit = optimize.minimize_scalar(profile, bounds=(0, grid[1]), method="bounded")
            if fit.success:
                candidates.append((fit.fun, fit.x))
        best, t = min(candidates)
        require(np.isfinite(best) and 1e-7 < t < 21 and best < vals[0] - 1e-10, BOUNDARY)
        self.means, self.residual, self.unit = profile(t, True)
        a, b = self.residual, self.unit
        require(a > 0 and b > 0, BOUNDARY)
        # Work in locally scaled variance coordinates to keep the two
        # information matrices well conditioned across measurement units.
        d = 1 / (a + b * counts)
        first = np.column_stack((a * d, b * counts * d))
        w = perpendicular[:, :-1] / np.sqrt(a)
        u = between[:, :-1] * np.sqrt(d[:, None])
        hw = w.T @ w
        phi = self.phi = inverse(hw + u.T @ u)
        B = [hw + u.T @ (first[:, 0, None] * u), u.T @ (first[:, 1, None] * u)]
        self.derivatives = np.array([symmetric(phi @ mat @ phi) for mat in B])
        moment = np.zeros((2, 2))
        lift = np.zeros((2, 2, p, p))
        for i, j in np.ndindex(2, 2):
            prod = first[:, i] * first[:, j]
            q = u.T @ (prod[:, None] * u)
            tr = prod.sum()
            if i == j == 0:
                q += hw
                tr += n - g
            pq = B[i] @ phi @ B[j]
            lift[i, j] = q - pq
            moment[i, j] = (tr - np.trace(phi @ (2 * q - pq))) / 2
        if self.kr:
            self.W = inverse(moment)
            bias = np.einsum("ij,ijkl->kl", self.W, lift)
            self.cov = symmetric(phi + 2 * phi @ bias @ phi)
        else:
            e = np.r_[self.means - center, -1.0]
            dw = perpendicular @ e / np.sqrt(a)
            db = between @ e * np.sqrt(d)
            part = db[:, None] * first
            score = u.T @ part
            score[:, 0] += w.T @ dw
            gram = part.T @ part
            gram[0, 0] += dw @ dw
            self.W = inverse(gram - score.T @ phi @ score - moment)
            self.cov = phi
        require(np.linalg.eigvalsh(self.cov).min() > 0, UNSTABLE)


class CorrelatedEffects(Moments):
    """Small-sample inference from a fitted intercept / slope REML model.

    Compress each subject into the span of its random-effects design and
    the orthogonal residual space. All dense covariance blocks are d by d,
    where d is the number of subject-specific coefficients (one or two).
    """

    def __init__(self, x, y, ids, random, fit, method):
        self.kr = method == "kr"
        require(method in ("kr", "sat"), "Select Kenward–Roger or Satterthwaite inference.")
        a = float(fit.scale)
        gmat = np.asarray(fit.cov_re)
        eig = np.linalg.eigvalsh(gmat)
        require(a > 0 and eig[0] > 1e-7 * max(a, eig[-1]), BOUNDARY)
        n, p = x.shape
        self.means = np.asarray(fit.fe_params)
        groups = {}
        for i, k in enumerate(ids):
            groups.setdefault(k, []).append(i)
        g = len(groups)
        d = random.shape[1]
        z = np.zeros((g, d, d))
        m = np.zeros((g, d, p + 1))
        obs = np.column_stack((x, y - x @ self.means))
        perp = np.zeros_like(obs)
        for k, ix in enumerate(groups.values()):
            q, r = np.linalg.qr(random[ix])
            z[k, : len(r)] = r
            m[k, : len(r)] = q.T @ obs[ix]
            perp[ix] = obs[ix] - q @ m[k, : len(r)]
        # For a singleton the padded zero row is removed again from traces.
        tr_within = n - d * g
        within = perp.T @ perp / a
        eye = np.eye(d)
        chol = np.linalg.cholesky(a * eye + z @ gmat @ z.swapaxes(-1, -2))
        u = np.linalg.solve(chol, m)
        zr = np.linalg.solve(chol, z)
        ci = np.linalg.inv(chol)
        derivs = [a * (ci @ ci.swapaxes(-1, -2))]
        for i, j in zip(*np.triu_indices(d)):
            e = np.zeros_like(eye)
            e[i, j] = e[j, i] = np.sqrt(gmat[i, i] * gmat[j, j])
            derivs.append(zr @ e @ zr.swapaxes(-1, -2))
        count = len(derivs)
        flat = u.reshape(-1, p + 1)
        self.phi = phi = inverse((within + flat.T @ flat)[:p, :p])
        obs_products = (np.array(derivs) @ u).reshape(count, -1, p + 1)
        b = flat.T @ obs_products
        b[0] += within
        fixed = b[:, :p, :p]
        self.derivatives = np.array([symmetric(phi @ mat @ phi) for mat in fixed])
        moment = np.zeros((count, count))
        observed = np.zeros_like(moment)
        lift = np.zeros((count, count, p, p))
        for i, j in np.ndindex(count, count):
            q = obs_products[i].T @ obs_products[j]
            trace = np.sum(derivs[i] * derivs[j])
            if i == j == 0:
                q += within
                trace += tr_within
            diff = q - b[i, :, :p] @ phi @ b[j, :p, :]
            lift[i, j] = diff[:p, :p]
            moment[i, j] = (trace - np.trace(phi @ (q[:p, :p] + diff[:p, :p]))) / 2
            observed[i, j] = diff[p, p] - moment[i, j]
        self.W = inverse(moment if self.kr else observed)
        self.cov = phi
        if self.kr:
            bias = np.einsum("ij,ijkl->kl", self.W, lift)
            self.cov = symmetric(phi + 2 * phi @ bias @ phi)
        require(np.linalg.eigvalsh(self.cov).min() > 0, UNSTABLE)
