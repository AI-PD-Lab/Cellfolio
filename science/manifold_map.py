"""Exact-neighbor fuzzy graph embedding.

This is Cellfolio's implementation of the UMAP objective, with a vectorized
stochastic optimizer. See McInnes, Healy & Melville, arXiv:1802.03426.
The coordinates are not expected to match another implementation pointwise.
"""

import numpy as np
from scipy import optimize, sparse
from scipy.sparse import csgraph
from core import require


def neighborhood(distances, k):
    """Directed local memberships calibrated to log2(k), then their fuzzy union."""
    n = len(distances)
    require(3 <= k < n, "Use at least three neighbors and fewer neighbors than observations.")
    d = distances.copy()
    np.fill_diagonal(d, np.inf)
    near = np.argsort(d, axis=1, kind="stable")[:, :k]
    values = np.take_along_axis(d, near, axis=1)
    rho = np.min(np.where(values > 0, values, np.inf), axis=1)
    rho = np.where(np.isfinite(rho), rho, 0)
    offset = np.maximum(0, values - rho[:, None])
    target = np.log2(k)
    hi = np.maximum(values.max(axis=1), np.finfo(float).tiny) * 10
    lo = np.zeros(n)
    for _ in range(50):
        sigma = (lo + hi) * 0.5
        total = np.exp(-offset / sigma[:, None]).sum(axis=1)
        lo = np.where(total < target, sigma, lo)
        hi = np.where(total >= target, sigma, hi)
    sigma = np.maximum(sigma, 1e-4 * np.maximum(values.mean(axis=1), values.mean() * 1e-4))
    graph = np.zeros_like(d)
    np.put_along_axis(graph, near, np.exp(-offset / sigma[:, None]), axis=1)
    return graph + graph.T - graph * graph.T, rho, sigma


def curve(minimum, spread):
    require(0 <= minimum <= spread, "Set minimum distance between zero and spread.")
    # Fit the low-dimensional membership function at a unit spread; replace
    # distance by distance/spread to avoid ill-conditioned nonlinear fits.
    grid = np.linspace(0, 3, 300)
    y = np.exp(np.minimum(0, minimum / spread - grid))
    pars, _ = optimize.curve_fit(
        lambda r, a, b: 1 / (1 + a * r ** (2 * b)), grid, y, p0=(1.0, 1.0), bounds=(1e-8, 20.0)
    )
    return pars[0] / spread ** (2 * pars[1]), pars[1]


def initial(graph, x, dims, rng):
    # For disconnected graphs, preserve coarse relative positions with PCA.
    connected = csgraph.connected_components(sparse.csr_matrix(graph), directed=False, return_labels=False)
    if connected == 1 and len(graph) > dims + 1:
        laplacian = csgraph.laplacian(sparse.csr_matrix(graph), normed=True)
        try:
            values, vectors = sparse.linalg.eigsh(
                laplacian, k=dims + 1, which="SM", tol=1e-6, maxiter=3000, v0=rng.standard_normal(len(graph))
            )
            positions = vectors[:, values.argsort()[1:]]
        except sparse.linalg.ArpackNoConvergence:
            positions = None
    else:
        positions = None
    if positions is None:
        z = x - x.mean(axis=0)
        u, s, _ = np.linalg.svd(z, full_matrices=False)
        positions = (u * s)[:, :dims]
        if positions.shape[1] < dims:
            positions = np.pad(positions, ((0, 0), (0, dims - positions.shape[1])))
    scale = np.max(np.abs(positions))
    return (positions * (9 / max(scale, 1e-15))) + rng.normal(0, 1e-3, (len(graph), dims)), connected


def fuzzy_layout(x, d, k, dims, minimum, spread, epochs, negative, rng):
    graph, rho, sigma = neighborhood(d, k)
    target, aexp = curve(minimum, spread)
    coords, components = initial(graph, x, dims, rng)
    coords *= spread
    i, j = np.nonzero(np.triu(graph, k=1) >= 1 / epochs)
    weights = graph[i, j]
    require(len(weights) > 0, "The neighborhood graph is empty.")
    require(weights.sum() * epochs * negative <= 50_000_000, "Reduce neighbors, negative samples or epochs.")
    # Edge clocks give each edge a number of updates proportional to its
    # membership strength. Include both directions when sampling non-neighbors.
    clock = rng.random(len(weights))
    for step in range(epochs):
        clock += weights
        active = clock >= 1
        clock[active] -= 1
        left = i[active]
        right = j[active]
        rate = (1 - step / epochs) * 0.8
        delta = coords[left] - coords[right]
        r = np.maximum(np.einsum("ij,ij->i", delta, delta), 1e-12)
        membership = 1 / (1 + target * r**aexp)
        attraction = (-2 * aexp * (1 - membership) / r)[:, None] * delta
        grad = np.zeros_like(coords)
        np.add.at(grad, left, attraction)
        np.add.at(grad, right, -attraction)
        src = np.repeat(np.r_[left, right], negative)
        dst = rng.integers(0, len(coords), len(src))
        diff = coords[src] - coords[dst]
        r = np.einsum("ij,ij->i", diff, diff)
        repulsion = 2 * aexp / ((0.001 * spread * spread + r) * (1 + target * r**aexp))
        np.add.at(grad, src, np.clip(diff * repulsion[:, None], -4 / spread, 4 / spread))
        degree = np.bincount(np.r_[left, right], minlength=len(coords))
        coords += spread * rate * np.clip(spread * grad / np.sqrt(np.maximum(1, degree[:, None])), -2.5, 2.5)
        coords -= coords.mean(axis=0)
    return coords, dict(
        local=rho, scale=sigma, strength=graph.sum(axis=1), components=components, a=target, b=aexp
    )
