"""Scene-referred light in memory, separate from display and overlays."""

import base64

import numpy as np
from core import require
from camera_raw import rgb_image, set_display

FORMATS = ("exr", "hdr", "rgbe")
SCENE = "lin_rec709_scene"
COEFFICIENTS = np.array([0.2126, 0.7152, 0.0722], dtype="f")


def to_linear(v):
    v = np.asarray(v, dtype="f")
    return np.where(v <= 0.04045, v / 12.92, ((np.maximum(v, 0) + 0.055) / 1.055) ** 2.4)


def srgb(v):
    v = np.maximum(v, 0)
    return np.where(v <= 0.0031308, 12.92 * v, 1.055 * v ** (1 / 2.4) - 0.055)


def linear_view(img, rows=slice(None), transfer="Auto", repeat=False):
    """Use stored component values in RGB order. Never sample the rendered preview."""
    require(img.nc in (1, 3), "Select a single grayscale plane or three RGB channels first.")
    d = img.display
    data = np.moveaxis(img.data[d.t, d.z, :, rows, :], 0, -1).astype("f", copy=False)
    require(img.dtype.kind in "uf", "Convert signed samples to float before interpreting linear light.")
    if img.dtype.kind == "u":
        data = data / float(np.iinfo(img.dtype).max)
    if transfer == "sRGB" or (transfer == "Auto" and img.nc == 3 and img.dtype.kind == "u"):
        data = to_linear(data)
    if img.nc == 1 and repeat:
        data = np.repeat(data, 3, axis=-1)
    return data


def scene(array, name, color=SCENE):
    from lumen.core.image import LumenImage

    a = np.asarray(array, dtype="f")
    if a.ndim == 2 or a.shape[-1] == 1:
        img = LumenImage(a.reshape(a.shape[:2]).copy(), name, axes="YX", channel_names=["Y"])
        ch = img.display.channels[0]
        ch.min = 0.0
        ch.max = 1.0
        ch.gamma = 2.2
    else:
        img = rgb_image(np.ascontiguousarray(a), name)
        set_display(img, True)
    # Choose the preview's white point from a bounded sample. No rescaling of data.
    step = max(1, int(np.sqrt(a.size / 120000)))
    sample = a[::step, ::step]
    finite = sample[np.isfinite(sample)]
    white = max(1.0, float(np.percentile(finite, 99.5))) if len(finite) else 1.0
    for ch in img.display.channels:
        ch.max = white
    img._cf_scene_color = color
    return img


def target(ev=None, width=640, height=400):
    """Numerical HDR test target with step wedge, ramps, hues and fine structure."""
    y, x = np.mgrid[:height, :width].astype("f")
    x /= width
    y /= height
    light = np.exp2(12 * x - 8)
    cos = np.cos(2 * np.pi * (x[..., None] - np.asarray([0, 1 / 3, 2 / 3], "f"))) * 0.45 + 0.53
    texture = 0.68 + 0.28 * np.cos(2 * np.pi * x * 42) * np.cos(2 * np.pi * y * 26)
    bars = np.exp2(np.floor(x * 12) - 8)
    image = np.where(
        (y < 0.39)[..., None],
        light[..., None] * cos,
        np.where((y < 0.69)[..., None], (light * texture)[..., None], bars[..., None]),
    )
    image = np.where((y >= 0.86)[..., None], light[..., None], image)
    if ev is None:
        return scene(image, "Linear light · 12 stops")
    title = f"Exposure {ev:+g} EV"
    return rgb_image(np.rint(srgb(np.clip(image * 2.0**ev, 0, 1)) * 65535).astype("u2"), title)


def decode(raw, name, extension, index, level, notes):
    import imagecodecs as ic
    from image_files import check_size

    require(level == 0, "Choose the full-resolution HDR image.")
    exr = extension == "exr"
    kind = "OpenEXR" if exr else "Radiance HDR"
    try:
        # Validate image extent, sample count and channel layout before allocation.
        if exr:
            info = ic.exr_info(raw, planar=False, index=index)
        else:
            require(index == 0, "Radiance files have one image.")
            info = ic.rgbe_info(raw)
        shape = info["shape"]
        require(len(shape) in (2, 3), "Choose a two-dimensional HDR image.")
        h, w = shape[:2]
        c = shape[2] if len(shape) == 3 else 1
        check_size(w, h, c)
        channel_names = tuple(info.get("channels", ("B", "G", "R")))
        require(
            channel_names in [("A", "B", "G", "R"), ("B", "G", "R"), ("Y",), ("A", "Y")],
            "Select a grayscale or RGB layer in the OpenEXR file first.",
        )
        require(info["dtype"].kind == "f", "Use floating-point EXR channels to preserve precision.")
        if exr:
            data = ic.exr_decode(raw, planar=False, index=index).astype("f", copy=False)
        else:
            data = ic.rgbe_decode(raw)
            orientation = int(info["orientation"])
            if orientation & 4:
                data = data.transpose(1, 0, 2)
            if orientation & 1:
                data = data[:, ::-1]
            if orientation & 2:
                data = data[::-1]
            data = np.ascontiguousarray(data)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            f"Cannot open this {kind} layer. Check the image or export a single RGB layer."
        ) from exc
    color = str(info.get("colorinteropid") or SCENE)[:160]
    if color != SCENE:
        notes.append(
            f"Source color space {color}. Values are retained. The preview assumes linear Rec. 709 primaries without a profile conversion."
        )
    alpha = None
    if "A" in channel_names:
        alpha = data[:, :, -1].copy()
        data = data[:, :, :-1].copy()
        good = np.isfinite(alpha) & (alpha > 0)
        np.divide(data, alpha[:, :, None], out=data, where=good[:, :, None])
        notes.append(
            "EXR colors are treated as associated with alpha. Measurements use straight color. EXR output multiplies color by alpha again."
        )
    if not np.all(np.isfinite(data)):
        notes.append("Some values are NaN or infinite. Inspect or replace them before tone mapping.")
    img = scene(data, name, color)
    if alpha is not None:
        img._cf_alpha = np.rint(np.clip(np.nan_to_num(alpha), 0, 1) * 255).astype("u1")
        img._cf_linear_alpha = alpha
    notes.append("32-bit linear values are retained. Adjust the display to view highlights and shadows.")
    result = {
        "format": kind,
        "series": int(info.get("frames", 1)),
        "hdr": {"color": color, "precision": str(info["dtype"]), "alpha": alpha is not None},
    }
    return img, result


def encode(img, kind, notes):
    from image_files import MAX_BATCH_BYTES
    import imagecodecs as ic

    data = linear_view(img, repeat=kind == "hdr")
    notes.append(
        "HDR output uses active Z and T, before display, layers and overlays. Floats are linear. Integer RGB is normalized and decoded as sRGB. Integer gray is normalized as linear."
    )
    if img.nc == 3 and not (img.rgb or getattr(img, "_cf_color_data", False)):
        notes.append("Channels 1 to 3 are interpreted as red, green and blue in that order.")
    data = np.ascontiguousarray(data)
    alpha = getattr(img, "_cf_linear_alpha", None)
    if alpha is None and getattr(img, "_cf_alpha", None) is not None:
        alpha = img._cf_alpha.astype("f") / 255
    if alpha is not None and alpha.shape != data.shape[:2]:
        alpha = None
    if kind == "exr":
        if alpha is not None:
            data = np.concatenate((data, alpha[:, :, None]), axis=2)
            good = np.isfinite(alpha) & (alpha > 0)
            np.multiply(data[:, :, :-1], alpha[:, :, None], out=data[:, :, :-1], where=good[:, :, None])
        raw = ic.exr_encode(data, planar=False, colorinteropid=getattr(img, "_cf_scene_color", SCENE))
    else:
        require(
            np.all(np.isfinite(data)) and data.max(initial=0) < 2.0**127 and data.min(initial=0) >= 0,
            "Radiance needs nonnegative finite samples below 2^127. Use OpenEXR to retain other values.",
        )
        raw = ic.rgbe_encode(data)
        notes.append(
            "Radiance RGBE omits transparency. A shared exponent reduces color precision, especially in much darker channels."
        )
    require(len(raw) <= MAX_BATCH_BYTES, "Use a smaller HDR image for a file up to 64 MiB.")
    return {
        "type": "image/x-exr" if kind == "exr" else "image/vnd.radiance",
        "basename": "linear",
        "ext": kind,
        "bytes": base64.b64encode(raw).decode(),
    }
