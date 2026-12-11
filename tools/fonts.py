# 글꼴 줄이기: 한글 글꼴 두 개에서 달숨이 쓸 글자만 남겨 web/fonts/ 에 담는다.
#   쓰는 법: python3 tools/fonts.py        (fonttools 와 brotli 가 필요하다: pip install fonttools brotli)
#
#   본문  Pretendard    → web/fonts/DalsumGothic.woff2
#   제목  Gowun Batang  → web/fonts/GowunBatang-Regular.woff2
#
# 남기는 글자
#   - 로마자·숫자·문장부호·기호, 한글 낱자(ㄱ, ㅏ …)
#   - 자주 쓰는 한글 음절: KS X 1001 의 2,350자 + 받침이 없거나 흔한 받침(ㄱ ㄴ ㄹ ㅁ ㅂ ㅅ ㅇ ㅆ)인 모든 음절.
#     '됬'처럼 표준 글자표에는 없지만 일기에 흔히 치는 글자까지 담으려는 것이다
#   - 앱의 글과 코드에 실제로 나오는 모든 글자
# 빠진 글자(드문 받침이 붙은 한글 음절 약 7,300자, 그리스·키릴 문자 등)는 기기의 기본 글꼴로 보인다.
#
# Pretendard 의 허락 글(SIL OFL)은 고친 글꼴이 'Pretendard' 라는 이름을 쓰지 못하게 하므로 이름을 'Dalsum Gothic' 으로 바꾼다.
# Gowun Batang 은 이름을 묶어 두지 않아서 그대로 둔다.
# 결과 파일은 소스에 함께 넣어 두므로, 앱을 다시 만들 때 이 도구를 돌릴 필요는 없다(글이 크게 바뀌었을 때만 돌린다).
import glob, os
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
HANGUL = lambda c: 0xAC00 <= c <= 0xD7A3
LATIN_AND_SYMBOLS = [(0x20, 0x7E), (0xA0, 0x17F), (0x2000, 0x2BFF), (0x3000, 0x303F), (0x3130, 0x318F), (0x3200, 0x33FF), (0xFF00, 0xFFEF)]

ks = set()                                   # KS X 1001 의 한글 2,350자: EUC-KR 표의 0xB0A1 ~ 0xC8FE
for hi in range(0xB0, 0xC9):
    for lo in range(0xA1, 0xFF):
        try: ks.add(ord(bytes([hi, lo]).decode('euc_kr')))
        except UnicodeDecodeError: pass
assert len(ks) == 2350, len(ks)
FINALS = {0, 1, 4, 8, 16, 17, 19, 20, 21}   # 받침 번호: 없음 ㄱ ㄴ ㄹ ㅁ ㅂ ㅅ ㅆ ㅇ (음절 번호를 28로 나눈 나머지)
common = {0xAC00 + i for i in range(11172) if i % 28 in FINALS}
used = set()
for pat in ['web/src/**/*.js', 'web/src/**/*.jsx', 'web/css/*.css', 'web/*.html', 'web/*.webmanifest']:
    for p in glob.glob(os.path.join(ROOT, pat), recursive=True):
        used.update(ord(ch) for ch in open(p, encoding='utf-8').read())


def make(src, out, rename=None, ranges=None):
    src, out = os.path.join(ROOT, src), os.path.join(ROOT, out)
    font = TTFont(src); had = set(font.getBestCmap()); glyphs0 = len(font.getGlyphOrder())
    other = {c for a, b in ranges for c in range(a, b + 1)} if ranges else {c for c in had if not HANGUL(c)}
    keep = (other | ks | common | used) & had

    opt = subset.Options()
    opt.layout_features = ['*']; opt.name_IDs = ['*']; opt.name_languages = ['*']
    opt.notdef_outline = True; opt.glyph_names = False
    sub = subset.Subsetter(opt); sub.populate(unicodes=sorted(keep)); sub.subset(font)

    if rename:                                # 고친 글꼴은 원래 이름을 쓸 수 없다
        old, name, psname = rename
        for rec in font['name'].names:
            s = rec.toUnicode()
            if old in s and rec.nameID not in (0, 7, 8, 9, 11, 12, 13, 14):
                rec.string = s.replace(old + ' Variable', name).replace(old + 'Variable', psname).replace(old, psname if rec.nameID in (6, 25) else name)
        font['name'].setName('A subset of %s made for the Dalsum app, renamed as the SIL Open Font License requires for modified versions.' % old, 10, 3, 1, 0x409)
    font.flavor = 'woff2'; font.save(out)

    got = TTFont(out); now = set(got.getBestCmap())
    lost = sorted(c for c in used if c in had and c not in now)
    assert not lost, '앱에 쓰인 글자가 빠졌다: ' + ''.join(map(chr, lost))
    assert ('fvar' in got) == ('fvar' in TTFont(src)), '굵기 축이 사라졌다'
    print('%s → %s' % (os.path.basename(src), os.path.relpath(out, ROOT)))
    print('   %d KB → %d KB · 그림글자 %d → %d개 · 한글 음절 %d → %d자 · 이름 %s' % (
        os.path.getsize(src) / 1024, os.path.getsize(out) / 1024, glyphs0, len(got.getGlyphOrder()),
        sum(map(HANGUL, had)), sum(map(HANGUL, now)), got['name'].getDebugName(4)))
    never = sorted(c for c in used if c not in had and c > 0x7F)
    if never: print('   원본에도 없는 글자(기기 글꼴로 보인다): ' + ' '.join(chr(c) for c in never)[:120])


make('node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2', 'web/fonts/DalsumGothic.woff2',
     rename=('Pretendard', 'Dalsum Gothic', 'DalsumGothic'), ranges=LATIN_AND_SYMBOLS)
make('node_modules/@fontsource/gowun-batang/files/gowun-batang-korean-400-normal.woff2', 'web/fonts/GowunBatang-Regular.woff2')
