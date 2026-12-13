import sys
from PIL import Image, ImageDraw, ImageFilter
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
W = im.size[0]
# 'any' icon: make the white outer corners transparent with a rounded-rect mask
mask = Image.new("L", (W, W), 0)
ImageDraw.Draw(mask).rounded_rectangle([6, 6, W-7, W-7], radius=int(W*0.205), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(2))
anyi = im.copy().convert("RGBA"); anyi.putalpha(mask)
for s in (192, 512):
    anyi.resize((s, s), Image.LANCZOS).save(f"{out}/icon-{s}.png")
anyi.resize((32, 32), Image.LANCZOS).save(f"{out}/favicon-32.png")
# maskable / apple: zoom past the outer frame so launchers can crop freely
z = 1.16; c = W/2; half = W/(2*z)
crop = im.crop((int(c-half), int(c-half), int(c+half), int(c+half))).resize((W, W), Image.LANCZOS)
for s, name in ((512, "maskable-512"), (192, "maskable-192"), (180, "apple-touch-icon")):
    crop.resize((s, s), Image.LANCZOS).save(f"{out}/{name}.png")
