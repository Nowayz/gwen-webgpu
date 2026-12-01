"""Builds assets/DefaultSkin@2x.png, a 2× version of the GWEN sheet used to test high-density sheets.

A real 2× sheet would be redrawn at the higher resolution; this one is resampled, which is enough
to exercise the code path (layout scaling, colour swatches, sprite clamping)."""
import os
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, "..", "assets", "DefaultSkin.png")
dst = os.path.join(here, "..", "assets", "DefaultSkin@2x.png")
im = Image.open(src).convert("RGBA")
im.resize((im.width * 2, im.height * 2), Image.LANCZOS).save(dst, optimize=True)
print("wrote", dst)
