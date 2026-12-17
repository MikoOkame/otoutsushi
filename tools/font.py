#!/usr/bin/env python3
"""音写しの明朝体（しっぽり明朝 B1）を、画面で使う字だけに絞って assets/fonts/ に書き出す。

  python3 otoutsushi/tools/font.py [元の TTF があるフォルダ]

- 元の TTF（1 本 15MB）は google/fonts の ofl/shipporiminchob1/ から取る。フォルダに無ければ、そこから落とす。
- 使う字：src/index.html と src/js/*.js の注釈を除いた中身の字＋ASCII＋ひらがな・カタカナ全部＋よく使う記号。
  字の取り出し方は build.mjs の usedChars() と同じにしておく（build が、足りない字があれば止まる）。
- 書き出すもの：shippori-b1-400.woff2（細〜中）・shippori-b1-700.woff2（太）・chars.txt（入れた字）・OFL.txt（使用許諾）。
- フォントの使用許諾は SIL Open Font License 1.1（予約名なし）。build で HTML に入れるときも、CSS の注釈に出典と許諾を書く。
要るもの：pip install fonttools brotli
"""
import glob, os, re, sys, tempfile, urllib.request
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'src')
OUT = os.path.join(ROOT, 'assets', 'fonts')
BASE = 'https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/'
FILES = {'400': 'ShipporiMinchoB1-Regular.ttf', '700': 'ShipporiMinchoB1-Bold.ttf'}

def used_chars():
    txt = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()
    for f in sorted(glob.glob(os.path.join(SRC, 'js', '*.js'))):
        txt += open(f, encoding='utf-8').read()
    txt = re.sub(r'/\*[\s\S]*?\*/', '', txt)
    txt = re.sub(r'<!--[\s\S]*?-->', '', txt)
    txt = re.sub(r'(^|[^:\'"\\])//[^\n]*', r'\1', txt, flags=re.M)
    return {c for c in txt if ord(c) > 0x7e}

def extra_chars():
    s = {chr(c) for c in range(0x20, 0x7f)}
    s |= {chr(c) for c in range(0x3041, 0x3097)} | {chr(c) for c in range(0x30a1, 0x30fb)}
    s |= set('ー・、。「」『』（）〜…！？：／＋－×＝％＆＃＊０１２３４５６７８９　♪♩★☆◆◇←→↑↓')
    return s

def main():
    src_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tempfile.gettempdir(), 'shippori-b1')
    os.makedirs(src_dir, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    for name in list(FILES.values()) + ['OFL.txt']:
        p = os.path.join(src_dir, name)
        if not os.path.exists(p):
            print('落とす：', name); urllib.request.urlretrieve(BASE + name, p)
    chars = used_chars() | extra_chars()
    for w, name in FILES.items():
        font = TTFont(os.path.join(src_dir, name))
        cmap = font.getBestCmap()
        have = ''.join(sorted(c for c in chars if ord(c) in cmap))
        opt = subset.Options(); opt.flavor = 'woff2'; opt.layout_features = ['*']; opt.name_IDs = ['*']; opt.notdef_outline = True
        sub = subset.Subsetter(opt); sub.populate(text=have); sub.subset(font)
        out = os.path.join(OUT, 'shippori-b1-%s.woff2' % w); font.flavor = 'woff2'; font.save(out)
        print(out, os.path.getsize(out) // 1024, 'KB', len(have), '字')
    open(os.path.join(OUT, 'chars.txt'), 'w', encoding='utf-8').write(''.join(sorted(chars)))
    open(os.path.join(OUT, 'OFL.txt'), 'w', encoding='utf-8').write(open(os.path.join(src_dir, 'OFL.txt'), encoding='utf-8').read())

if __name__ == '__main__':
    main()
