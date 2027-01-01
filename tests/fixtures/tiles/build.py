"""Regenerate the small multipage TIFF used in stack import tests."""

from pathlib import Path
import numpy as np
from tifffile import TiffWriter

y, x = np.indices((57, 66))
layout = dict(tile=(32, 32), metadata=None, software=False, photometric="rgb")
with TiffWriter(Path(__file__).with_name("field.tif"), bigtiff=True) as f:
    for z, (a, b) in enumerate((("jpeg", "webp"), ("jpeg2000", "zstd"), ("zstd", "lzma"))):
        rgb = np.stack((x * 3 + z, y * 4 + z, x + y * 2 + z), axis=-1).astype("uint8")
        f.write(rgb, compression=a, predictor=z == 2, subifds=1, **layout)
        f.write(rgb[::2, ::2], compression=b, predictor=z > 0, subfiletype=1, **layout)
