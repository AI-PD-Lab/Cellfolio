"""Calibrated 3D surfaces from finite, thresholded voxels, with in-memory interchange.

A binary 0.5 isosurface and a one-cell exterior close objects at the image edge.
Center coordinates start half a voxel from the X/Y/Z origin. Volume in the
measurement table counts voxels. Mesh volume is reported separately.
"""

from __future__ import annotations

import io
import numpy as np
from scipy import ndimage as ndi

from core import finite, require
from image_files import MAX_BATCH_BYTES
from lumen.core.registry import op, OpResult
from pixel_ops import choice, count, number, check, labels

FORMATS = ("obj", "ply", "stl")
MAX_FACES = 900_000


def spacing(img):
    c = img.calibration
    return np.array(
        [finite(s, "voxel size", 1e-15, 1e12) for s in (c.pixel_width, c.pixel_height, c.pixel_depth)]
    )


def mask_for(img, c, t, threshold, minimum=1, largest=False, edges=False, connect=6):
    require(img.nz > 1, "Select a stack with two or more Z planes.")
    samples = img.data[t, :, c]
    foreground = (samples >= threshold) & np.isfinite(samples)
    if not (minimum > 1 or edges or largest) or not foreground.any():
        return foreground
    require(samples.size <= 36_000_000, "Use a smaller volume for connected components.")
    structure = ndi.generate_binary_structure(3, {6: 1, 18: 2, 26: 3}[connect])
    regions, n = ndi.label(foreground, structure=structure)
    require(n <= 500_000, "Increase the threshold or denoise the stack first.")
    sizes = np.bincount(regions.ravel(), minlength=n + 1)
    sizes[0] = 0
    if edges:
        for i in range(3):
            for plane in [0, -1]:
                sizes[np.unique(regions.take(plane, axis=i))] = 0
    if largest:
        keep = np.argmax(sizes)
        if keep and sizes[keep] >= minimum:
            return regions == keep
        return np.zeros_like(foreground)
    return (sizes >= minimum)[regions]


def mesh(mask, scale):
    from skimage.measure import marching_cubes

    require(mask.any(), "No foreground voxels. Lower the surface threshold or relax the size filters.")
    limits = []
    for axis in range(3):
        occupied = np.flatnonzero(mask.any(axis=tuple(a for a in range(3) if a != axis)))
        limits.append(slice(int(occupied[0]), int(occupied[-1]) + 1))
    part = mask[tuple(limits)]
    require(part.size <= 36_000_000, "Crop to a smaller region before building this surface.")
    padded = np.pad(part, 1, constant_values=False)
    # Every intersection of a lattice edge with the binary isosurface gives
    # a vertex. Avoid building large pathological surfaces from unfiltered noise.
    crossings = sum(np.count_nonzero(np.diff(padded, axis=axis)) for axis in range(3))
    require(
        crossings <= 520_000, "This surface is too detailed. Crop, filter or increase the minimum object size."
    )
    vertices, faces, _, _ = marching_cubes(
        padded, level=0.5, gradient_direction="descent", allow_degenerate=False
    )
    require(len(faces) <= MAX_FACES, "Use fewer than 900,000 triangles for a surface.")
    origin = np.array([s.start for s in limits])[::-1] - 0.5
    vertices = (vertices[:, ::-1] + origin) * scale
    # Use a right-handed XYZ basis and an outward triangle winding. Take
    # moments near the object center to avoid cancellation at large offsets.
    moments = vertices - vertices.mean(0)
    volume, area = 0.0, 0.0
    for i in range(0, len(faces), 32768):
        a, b, c = moments[faces[i : i + 32768]].transpose(1, 0, 2)
        normals = np.cross(b - a, c - a)
        area += np.linalg.norm(normals, axis=1).sum() / 2
        volume += np.einsum("ij,ij->", a, normals) / 6
    if volume < 0:
        faces = faces[:, ::-1]
    return np.ascontiguousarray(vertices), np.ascontiguousarray(faces), float(area), float(abs(volume))


def encode(vertices, faces, unit, kind):
    file = io.BytesIO()
    unit = (
        unit.replace("µ", "u")
        .replace("μ", "u")
        .encode("ascii", "replace")
        .decode()
        .replace("\n", " ")
        .replace("\r", " ")[:32]
    )
    if kind == "stl":
        file.write(f"Cellfolio | {unit} per unit | calibrated XYZ".encode("ascii").ljust(80, b" "))
        file.write(len(faces).to_bytes(4, "little"))
        for i in range(0, len(faces), 32768):
            tris = vertices[faces[i : i + 32768]]
            edges = tris[:, 1:] - tris[:, :1]
            normals = np.cross(edges[:, 0], edges[:, 1])
            length = np.linalg.norm(normals, axis=1, keepdims=True)
            data = np.zeros(
                len(tris), dtype=[("normal", "<f4", 3), ("coords", "<f4", (3, 3)), ("extra", "<u2")]
            )
            data["normal"] = np.divide(normals, length, out=np.zeros_like(normals), where=length > 0)
            data["coords"] = tris
            file.write(data.tobytes())
    elif kind == "ply":
        header = f"""ply
format binary_little_endian 1.0
comment Cellfolio, coordinates in {unit}
element vertex {len(vertices)}
property float x
property float y
property float z
element face {len(faces)}
property list uchar int vertex_indices
end_header
"""
        file.write(header.encode("ascii"))
        file.write(vertices.astype("<f4").tobytes())
        data = np.empty(len(faces), dtype=[("n", "u1"), ("face", "<i4", 3)])
        data["n"] = 3
        data["face"] = faces
        file.write(data.tobytes())
    else:
        require(kind == "obj", "Choose a valid surface file format.")
        file.write(f"# Cellfolio | {unit} per unit\no Surface\n".encode("ascii"))
        np.savetxt(file, vertices, fmt="v %.10g %.10g %.10g")
        np.savetxt(file, faces + 1, fmt="f %d %d %d")
    require(file.tell() <= MAX_BATCH_BYTES, "Use a smaller surface or binary PLY for this mesh.")
    return file.getvalue()


def extract(img, c, t, threshold, minimum, largest, edges, connect):
    scale = spacing(img)
    mask = mask_for(img, c, t, threshold, minimum, largest, edges, connect)
    v, f, area, solid = mesh(mask, scale)
    count = int(mask.sum())
    ctr = scale * (np.array(ndi.center_of_mass(mask))[::-1] + 0.5)
    unit = str(img.calibration.unit or "pixel")
    return (
        dict(
            channel=c,
            time=t,
            threshold=threshold,
            unit=unit,
            voxels=count,
            voxelVolume=float(np.prod(scale) * count),
            meshVolume=solid,
            area=area,
            centroid=ctr.tolist(),
            bounds=[v.min(0).tolist(), v.max(0).tolist()],
            vertices=len(v),
            triangles=len(f),
            spacing=scale.tolist(),
        ),
        v,
        f,
    )


def export(img, options, kind, output):
    from sequence import file

    from volume_view import config, surface_args

    cfg = config(img, {**options, "mode": "surface"})
    metrics, v, f = extract(img, *surface_args(img, cfg))
    encoded = encode(v, f, metrics["unit"], kind)
    output["surface"] = metrics
    output["file"] = dict(
        **file(
            encoded, {"stl": "model/stl", "obj": "model/obj", "ply": "application/octet-stream"}[kind], kind
        ),
        basename="Surface",
    )
    output["notes"].append(
        "Closed 0.5 isosurface of thresholded voxels. Coordinates use calibrated XYZ units with image Y down and increasing slice depth. Camera and display scaling are excluded."
    )


@op(
    "volume.measure",
    "Measure thresholded 3D surface",
    "Analyze/3D",
    kind="analysis",
    scope_param=False,
    keywords=[
        "3D",
        "triangles",
        "surface area",
        "mesh",
        "voxels",
        "isosurface",
        "volume",
        "centroid",
        "marching cubes",
    ],
    params=[
        choice("level", "Threshold", ["Display fraction", "Raw value", "Active lower limit"]),
        number("fraction", "Fraction of display range", 0.35, 0, 1),
        number("threshold", "Raw lower bound", 1, -1e12, 1e12),
        count("min_size", "Minimum voxels", 1, 1, 80_000_000),
        check("largest", "Largest object only"),
        check("edges", "Exclude objects touching an edge"),
        choice("connectivity", "Connected neighbors", ["6", "18", "26"], advanced=True),
        check("all_frames", "All time points", advanced=True),
    ],
)
def measure(ctx, level, fraction, threshold, min_size, largest, edges, connectivity, all_frames):
    """Measure the solid foreground of the current channel across Z. Surface uses a closed marching-cubes mesh. Voxel volume counts finite samples at or above the threshold. Includes all XY positions regardless of selections."""
    img = ctx.img
    current = img.display
    scale = spacing(img)
    ch = current.channels[current.c]
    if level == "Display fraction":
        threshold = ch.min + fraction * (ch.max - ch.min)
    elif level == "Active lower limit":
        active = ctx.session.thresholds.get(img.id)
        require(active, "Set an intensity threshold first.")
        threshold = active["lower"]
    unit = img.calibration.unit or "pixel"
    rows = []
    times = range(img.nt) if all_frames else [current.t]
    require(len(times) <= 128, "Use up to 128 time points per calculation.")
    for t in times:
        mask = mask_for(img, current.c, t, threshold, min_size, largest, edges, int(connectivity))
        row = [t + 1, current.c + 1, threshold]
        if mask.any():
            vertices, triangles, area, volume = mesh(mask, scale)
            center = scale * (np.array(ndi.center_of_mass(mask))[::-1] + 0.5)
            n = int(mask.sum())
            row.extend([n, n * np.prod(scale), volume, area, *center, len(vertices), len(triangles)])
        else:
            row.extend([0, 0.0, 0.0, 0.0, None, None, None, 0, 0])
        rows.append(row)
    return OpResult(
        table=labels(
            "Thresholded 3D surfaces",
            [
                "Frame",
                "C",
                "Lower bound",
                "Voxels",
                f"Voxel volume ({unit}³)",
                f"Mesh volume ({unit}³)",
                f"Mesh area ({unit}²)",
                f"X ({unit})",
                f"Y ({unit})",
                f"Z ({unit})",
                "Vertices",
                "Triangles",
            ],
            rows,
        )
    )
