# 찍어 둔 장면(tools/film.mjs 가 만든 build/film/<장면>/f*.jpg)을 차례로 이어 미리보기 영상 하나로 만든다.
# 장면 사이는 짧게 겹쳐 넘기고, 끝에서는 마지막 화면에 잠깐 머문다.
#   쓰는 법: python3 tools/reel.py build/film docs/preview.mp4 [장면,…]
#   필요한 것: Pillow, ffmpeg (libx264)
import os, subprocess, sys, tempfile
from PIL import Image

ORDER = ['onb', 'home', 'moon', 'play', 'done', 'scenery', 'breath', 'sounds', 'tabs']
MIX, HOLD, FPS = 8, 20, 30   # 겹쳐 넘기는 프레임 수, 끝에 머무는 프레임 수, 1초당 프레임 수

def main():
    src, out = sys.argv[1], sys.argv[2]
    scenes = sys.argv[3].split(',') if len(sys.argv) > 3 else [s for s in ORDER if os.path.isdir(os.path.join(src, s))]
    tmp = tempfile.mkdtemp(prefix='dalsum-reel-')
    made = []

    def slot():
        made.append(os.path.join(tmp, '%05d.jpg' % (len(made) + 1)))
        return made[-1]

    prev = None
    for s in scenes:
        paths = sorted(os.path.join(src, s, f) for f in os.listdir(os.path.join(src, s)) if f.endswith('.jpg'))
        if not paths:
            continue
        if prev:
            a, b = Image.open(prev).convert('RGB'), Image.open(paths[0]).convert('RGB')
            for i in range(1, MIX + 1):
                Image.blend(a, b, i / (MIX + 1)).save(slot(), quality=93)
        for p in paths:
            os.symlink(os.path.abspath(p), slot())
        prev = paths[-1]
    for _ in range(HOLD if prev else 0):
        os.symlink(os.path.abspath(prev), slot())
    if not made:
        sys.exit('장면이 없습니다: ' + src)

    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', os.path.join(tmp, '%05d.jpg'),
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], check=True)
    for p in made:
        os.unlink(p)
    os.rmdir(tmp)
    print('%s · 장면 %s · %d프레임 · %.1f초 · %d KB' % (out, ','.join(scenes), len(made), len(made) / FPS, os.path.getsize(out) // 1024))

main()
