"""Local still camera development. The original source in the recipe stays intact.

Read only the caller's byte stream. Sensor data, linear working values and
display-referred output are distinct modes, recorded in source metadata.
"""

import io
import math
import functools
import numpy as np
from core import require

FORMATS = (
    "dng",
    "nef",
    "nrw",
    "arw",
    "srf",
    "sr2",
    "crw",
    "cr2",
    "cr3",
    "orf",
    "rw2",
    "raf",
    "pef",
    "3fr",
    "fff",
    "iiq",
    "rwl",
    "dcr",
    "kdc",
    "mef",
    "mrw",
    "erf",
    "mos",
    "srw",
    "x3f",
)
ENUM = {
    "output": {
        "srgb16": "sRGB · 16-bit",
        "srgb8": "sRGB · 8-bit RGB",
        "linear": "Linear sRGB · float 32",
        "sensor": "Sensor values · 16-bit",
    },
    "scale": {"auto": "Full if possible", "half": "Half resolution", "full": "Full resolution"},
    "balance": {
        "camera": "As shot",
        "auto": "Automatic",
        "daylight": "Daylight",
        "custom": "Red and blue gains",
    },
    "demosaic": {
        "auto": "Camera default",
        "AHD": "Adaptive homogeneity",
        "DCB": "Directional cubic",
        "LINEAR": "Bilinear",
        "VNG": "Variable gradients",
        "PPG": "Patterned grouping",
        "DHT": "Directional interpolation",
    },
    "highlights": {
        "Clip": "Clip",
        "Blend": "Blend",
        "ReconstructDefault": "Reconstruct",
        "Ignore": "Unclipped",
    },
    "noise": {"Off": "Off", "Light": "Light", "Full": "Full"},
}
RANGES = {
    "exposure": (-2, 3, 0),
    "preserve": (0, 1, 0.5),
    "denoise": (0, 1000, 0),
    "red": (0.1, 8, 1.9),
    "blue": (0.1, 8, 1.45),
    "median": (0, 4, 0),
    "temperature": (-100, 100, 0),
    "tint": (-100, 100, 0),
    "contrast": (-100, 100, 0),
    "shadows": (-100, 100, 0),
    "lights": (-100, 100, 0),
    "saturation": (-100, 100, 0),
}
FLAGS = {"bright": False, "rotate": True, "enhance": False}


def parameters(options):
    require(
        isinstance(options, dict) and set(options) <= set(ENUM) | set(RANGES) | set(FLAGS),
        "Choose listed camera development settings.",
    )
    p = {}
    for k, values in ENUM.items():
        p[k] = options.get(k, next(iter(values)))
        require(isinstance(p[k], str) and p[k] in values, "Check " + k + " for camera development.")
    for k, (lo, hi, value) in RANGES.items():
        x = options.get(k, value)
        require(
            type(x) in (float, int) and math.isfinite(x) and lo <= x <= hi,
            f"Camera {k} must be a number from {lo} to {hi}.",
        )
        p[k] = x
    require(int(p["median"]) == p["median"], "Use a whole number of median passes.")
    p["median"] = int(p["median"])
    for k, d in FLAGS.items():
        require(type(options.get(k, d)) is bool, "Choose whether to enable camera " + k + ".")
        p[k] = options.get(k, d)
    return p


def catalog():
    try:
        import rawpy

        version = {"rawpy": rawpy.__version__, "libraw": ".".join(map(str, rawpy.libraw_version))}
    except (ImportError, OSError):
        version = None
    return dict(
        version=version,
        formats=FORMATS,
        choices=ENUM,
        ranges=RANGES,
        defaults=parameters({}),
        help="Use sources[].develop for camera files or sample camera. Processing precedes every step, so measurements use developed pixels. Sensor returns the visible mosaic without interpolation, rotation or adjustment. Linear returns normalized linear RGB after LibRaw processing. sRGB modes add a transfer curve and optional tone and color adjustments. Half resolution uses 2 × 2 sensor blocks. The source remains in the editable project and may contain private metadata.",
    )


def signal(image, settings):
    # Work in strips: four floating-point copies of a DSLR frame can exceed
    # the worker's memory budget. Quantize only after the final transfer.
    p = settings
    mode = p["output"]
    linear = mode == "linear"
    maximum = 255 if mode == "srgb8" else 65535
    result = np.empty(image.shape, np.float32 if linear else np.uint8 if maximum == 255 else np.uint16)
    temp, tint = p["temperature"] / 100, p["tint"] / 100
    gains = np.array(
        [2 ** (0.8 * temp + 0.25 * tint), 2 ** (-0.45 * tint), 2 ** (-0.8 * temp + 0.25 * tint)], np.float32
    )
    weights = np.array([0.2126, 0.7152, 0.0722], np.float32)
    for j in range(0, image.shape[0], 128):
        rows = slice(j, j + 128)
        v = np.asarray(image[rows], np.float32) / 65535
        if linear:
            result[rows] = v
            continue
        v *= gains
        if p["lights"] or p["shadows"] or p["saturation"]:
            y = np.sum(v * weights, axis=2, keepdims=True)
            if p["saturation"]:
                v = y + (v - y) * (1 + p["saturation"] / 100)
            if p["lights"] or p["shadows"]:
                v *= np.exp2(
                    p["lights"] / 100 * np.minimum(1, y) ** 1.5
                    + 1.6 * p["shadows"] / 100 * np.maximum(0, 1 - y) ** 3
                )
        v = np.clip(v, 0, 1)
        v = np.where(v <= 0.0031308, 12.92 * v, 1.055 * v ** (1 / 2.4) - 0.055)
        if p["contrast"]:
            q = v * (1 - v) * (2 * v - 1)
            v = np.clip(v + q * (p["contrast"] / 100), 0, 1)
        result[rows] = np.rint(v * maximum)
    return result


def rgb_image(array, name):
    from lumen.core.image import LumenImage

    # Lumen reserves rgb=True for interleaved uint8 images. High-depth
    # data use three synchronized channels with their true ranges.
    img = LumenImage(
        array, name, axes="YXS", rgb=array.dtype == np.uint8, channel_names=["Red", "Green", "Blue"]
    )
    set_display(img)
    return img


def set_display(img, linear=False):
    img.display.mode = "composite"
    img._cf_color_data = True
    for ch, label in zip(img.display.channels, ("Red", "Green", "Blue")):
        ch.lut = ch.name = label
        ch.min = 0.0
        ch.max = 1.0 if img.dtype.kind == "f" else float(np.iinfo(img.dtype).max)
        ch.gamma = 2.2 if linear else 1.0


def exposure_info(cam):
    out = {}
    try:
        other = cam.other
        for key in ("iso_speed", "shutter_speed", "aperture", "focal_length"):
            value = float(getattr(other, key, 0))
            if math.isfinite(value) and value > 0:
                out[key] = value
    except (AttributeError, RuntimeError, ValueError, OverflowError, OSError):
        pass
    return out


def histogram(img):
    bins = []
    for c in range(img.nc):
        plane = img.data[0, 0, c]
        # Clipping counts and histograms use the full developed frame.
        limit = 1.0 if plane.dtype.kind == "f" else int(np.iinfo(plane.dtype).max)
        bins.append(
            dict(
                values=np.histogram(plane, bins=128, range=(0, limit))[0].tolist(),
                black=int(np.count_nonzero(plane <= 0)),
                white=int(np.count_nonzero(plane >= limit)),
            )
        )
    return bins


def develop(raw, name, settings, notes):
    from image_files import check_size, MAX_SAMPLES
    from lumen.core.image import LumenImage

    try:
        import rawpy
    except (ImportError, OSError):
        raise ValueError("Install the local camera RAW component for this image.") from None
    p = parameters(settings)
    sensor = p["output"] == "sensor"
    try:
        with rawpy.RawPy() as cam:
            cam.open_buffer(io.BytesIO(raw))
            dims = cam.sizes
            require(
                0 < dims.raw_width <= 30000
                and 0 < dims.raw_height <= 30000
                and dims.raw_width * dims.raw_height <= 112_000_000,
                "Choose a camera file under 112 megapixels.",
            )
            w, h = dims.width, dims.height
            reduce = not sensor and (p["scale"] == "half" or p["scale"] == "auto" and w * h * 3 > MAX_SAMPLES)
            check_size((w + 1) // 2 if reduce else w, (h + 1) // 2 if reduce else h, 1 if sensor else 3)
            if reduce and p["scale"] == "auto":
                notes.append("Large camera frame opened at half resolution. The original file is preserved.")
            pattern = cam.raw_pattern
            colors = cam.color_desc.decode("ascii", "ignore").strip("\x00")
            tile = (
                ["".join(colors[k] if k < len(colors) else "?" for k in row) for row in pattern]
                if pattern is not None and pattern.size <= 64
                else []
            )
            black = list(cam.black_level_per_channel)
            white = cam.white_level
            if not sensor:
                require(cam.num_colors in (1, 3, 4), "Select a supported grayscale or RGB camera source.")
                if pattern is not None and pattern.shape != (2, 2):
                    require(
                        p["demosaic"] == "auto", "Use the camera default demosaicing for this sensor pattern."
                    )
                wb = p["balance"]
                args = dict(
                    half_size=reduce,
                    use_camera_wb=wb == "camera",
                    use_auto_wb=wb == "auto",
                    user_wb=[p["red"], 1, p["blue"], 1] if wb == "custom" else None,
                    output_bps=16,
                    gamma=(1, 1),
                    output_color=rawpy.ColorSpace.sRGB,
                    no_auto_bright=not p["bright"],
                    highlight_mode=rawpy.HighlightMode[p["highlights"]],
                    exp_shift=2.0 ** p["exposure"] if p["exposure"] else None,
                    exp_preserve_highlights=p["preserve"],
                    demosaic_algorithm=None
                    if p["demosaic"] == "auto"
                    else rawpy.DemosaicAlgorithm[p["demosaic"]],
                    dcb_iterations=2 if p["demosaic"] == "DCB" else 0,
                    dcb_enhance=p["enhance"] and p["demosaic"] == "DCB",
                    noise_thr=p["denoise"] or None,
                    median_filter_passes=p["median"],
                    fbdd_noise_reduction=rawpy.FBDDNoiseReductionMode[p["noise"]],
                    user_flip=None if p["rotate"] else 0,
                )
                data = cam.postprocess(**args)
                require(
                    data.ndim == 3 and data.shape[2] == 3,
                    "This camera does not return three color channels. Try the sensor view.",
                )
                check_size(data.shape[1], data.shape[0], 3)
                img = rgb_image(signal(data, p), name)
                del data
                if p["output"] == "linear":
                    set_display(img, True)
                    notes.append(
                        "Linear RGB is stored as normalized floats after development. The preview uses display gamma 2.2. Color and tone adjustments after development are bypassed."
                    )
                if reduce and p["demosaic"] != "auto":
                    notes.append(
                        "Half resolution combines sensor blocks instead of running the selected interpolation algorithm."
                    )
            else:
                plane = cam.raw_image_visible
                require(
                    plane.ndim == 2 and plane.dtype == np.uint16,
                    "Sensor mode needs a single two-dimensional mosaic of 16-bit samples.",
                )
                check_size(plane.shape[1], plane.shape[0])
                img = LumenImage(plane.copy(), name, axes="YX", channel_names=["Sensor"])
                notes.append(
                    "Visible sensor samples preserve the color-filter mosaic, black level and sensor orientation. All adjustment settings are bypassed."
                )
            info = dict(
                size=[w, h],
                sensorSize=[dims.raw_width, dims.raw_height],
                flip=dims.flip,
                scale="half" if reduce else "full",
                settings=p,
                pattern=tile,
                black=black,
                white=white,
                exposure=exposure_info(cam),
                histograms=histogram(img),
                libraw=".".join(map(str, rawpy.libraw_version)),
            )
    except rawpy.LibRawError:
        raise ValueError(
            "LibRaw could not develop this camera file. Check the original file and camera support, or use DNG or 16-bit TIFF."
        ) from None
    if not sensor:
        notes.append("Measurements use developed pixels. Choose Sensor values to inspect an unadjusted mosaic.")
    return img, {"camera": info}


# Local generated Bayer target for the built-in example and integration tests.
@functools.lru_cache(maxsize=1)
def dng(width=512, height=336, rotate=1):
    import tifffile

    y, x = np.mgrid[:height, :width]
    a = x / (width - 1)
    b = y / (height - 1)
    field = np.stack([a, 1 - b, b * (1 - a)], 2) * 0.82
    inside = ((a - 0.42) ** 2 + (b - 0.46) ** 2) < 0.035
    field[inside, :] = [0.18, 0.18, 0.18]
    patches = np.array(
        [
            [0.97, 0.41, 0.13],
            [0.15, 0.85, 0.39],
            [0.75, 0.15, 0.25],
            [0.03, 0.12, 0.25],
            [0.05, 0.17, 0.7],
            [0.9, 0.9, 0.9],
        ]
    )
    for i, patch in enumerate(patches):
        field[(b > 0.80) & (b < 0.94) & (a > (i + 0.15) / 6) & (a < (i + 0.91) / 6)] = patch
    sensor = np.take_along_axis(field, (x % 2 + y % 2)[..., None], axis=2)[..., 0]
    values = np.uint16(np.round(128 + sensor * 3970))
    buffer = io.BytesIO()
    tifffile.imwrite(
        buffer,
        values,
        photometric=32803,
        metadata=None,
        extratags=[
            (271, "s", 0, "Cellfolio", False),
            (272, "s", 0, "Camera QA", False),
            (274, "H", 1, rotate, False),
            (33421, "H", 2, (2, 2), False),
            (33422, "B", 4, (0, 1, 1, 2), False),
            (50706, "B", 4, (1, 4, 0, 0), False),
            (50707, "B", 4, (1, 1, 0, 0), False),
            (50708, "s", 0, "Cellfolio Camera QA", False),
            (50714, "H", 1, 128, False),
            (50717, "I", 1, 4095, False),
            (
                50721,
                "2i",
                9,
                (
                    32405,
                    10000,
                    -15371,
                    10000,
                    -4985,
                    10000,
                    -9693,
                    10000,
                    18760,
                    10000,
                    415,
                    10000,
                    556,
                    10000,
                    -2040,
                    10000,
                    10572,
                    10000,
                ),
                False,
            ),
            (50728, "2I", 3, (1, 1, 1, 1, 1, 1), False),
            (50778, "H", 1, 21, False),
        ],
    )
    return buffer.getvalue()
