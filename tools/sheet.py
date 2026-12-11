# 여러 화면 사진을 한 장으로 나란히 붙인다.
#   쓰는 법: python3 tools/sheet.py out.png [--scale 0.75] a.png b.png ...
import sys
from PIL import Image

args = sys.argv[1:]
scale = 1.0
if '--scale' in args:
    i = args.index('--scale'); scale = float(args[i + 1]); del args[i:i + 2]
out, files = args[0], args[1:]
ims = [Image.open(f).convert('RGB') for f in files]
if scale != 1.0:
    ims = [i.resize((round(i.size[0] * scale), round(i.size[1] * scale)), Image.LANCZOS) for i in ims]
h = max(i.size[1] for i in ims); gap = 12
w = sum(i.size[0] for i in ims) + gap * (len(ims) - 1)
sheet = Image.new('RGB', (w, h), (90, 90, 90))
x = 0
for i in ims:
    sheet.paste(i, (x, 0)); x += i.size[0] + gap
sheet.save(out, optimize=True, quality=88)   # quality 는 JPG 로 저장할 때만 쓰인다
print(out, sheet.size)
