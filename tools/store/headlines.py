#!/usr/bin/env python3
"""Briefs of the headline sheets (tools/store/poster.py): up to three headlines on one sheet per language, for Codex Luna low (docs/13 section 2.1).

    python3 tools/store/headlines.py <folder> [lang...]             writes <folder>/<lang>_a.txt, _b.txt ... (a = positions 1-3, b = 4-6)
    python3 tools/store/headlines.py take <drawing.png> <lang>_<a>  the finished drawing -> store/headlines/ (256 colours: 1.5 MB become 0.1)

The words are those of store/captions.csv; "|" stands there where the second line begins ("Match Three, |Clear the Board!").
References for the drawing: 1. store/refs/letters.png, a sample of the game's lettering (none yet: the first English sheet becomes it);
2. for every language but English the approved English sheet on plain blue. The drawing comes back on a transparent ground.
Read every letter: a wrong one = draw the sheet again. Codex Luna does not look at what it has drawn."""
import csv
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
HEADLINES = REPO / 'store/headlines'
LETTERS = REPO / 'store/refs/letters.png'
SHEET = 3
WHERE = {1: ['the middle'], 2: ['the upper half', 'the lower half'], 3: ['the upper third', 'the middle third', 'the lower third']}
COUNT = {1: 'ONE headline', 2: 'TWO separate headlines', 3: 'THREE separate headlines'}
NOTE = {
    'en': 'English', 'zh_CN': 'Simplified Chinese characters', 'zh_TW': 'Traditional Chinese characters', 'ja': 'Japanese (kanji and kana)',
    'ko': 'Korean Hangul', 'ru': 'Russian Cyrillic', 'bn': 'Bengali script with correct conjuncts, vowel signs and the headline bar',
    'hi': 'Devanagari with correct conjuncts, matras and the headline bar', 'th': 'Thai script with every vowel and tone mark in its place',
    'ar': 'Arabic script, right to left, letters correctly joined, every dot in its place', 'vi': 'Vietnamese with every tone mark',
    'tr': 'Turkish (ı, ş, ğ, ü, ö, ç as written)',
}


def rows() -> list:
    with open(REPO / 'store/captions.csv', encoding='utf-8') as f:
        out = list(csv.DictReader(f))
    for r in out:
        if None in r or None in r.values():
            raise SystemExit(f'store/captions.csv, position {r["pos"]}: wrong number of columns (quote a headline with a comma)')
    return out


def sheets(items: list) -> list:
    """The positions in sheets of three: [('a', [...]), ('b', [...])]"""
    return [(chr(97 + i // SHEET), items[i:i + SHEET]) for i in range(0, len(items), SHEET)]


def ready(lang: str) -> bool:
    """All headline sheets of this language are there"""
    parts = sheets(rows())
    return bool(parts) and all((HEADLINES / f'{lang}_{part}.png').exists() for part, _ in parts)


def brief(lang: str, lines: list) -> str:
    n = len(lines)
    words = '\n'.join(f'Headline {i + 1} ({where}):\n  first line, WHITE: {a}\n  second line, YELLOW: {b}' for i, ((a, b), where) in enumerate(zip(lines, WHERE[n])))
    refs = []
    if LETTERS.exists():
        refs.append('is a sample of our lettering: copy its letter shapes, colours, outline and depth exactly, but NOT its words.')
    if lang != 'en':
        refs.append('is the approved English sheet: keep its lettering, layout and letter size, only the words change.')
    ref = ''.join(f'The {which}attached picture {r}\n' for which, r in zip(['first ', 'second '] if len(refs) > 1 else [''], refs))
    return f'''IMAGE FORMAT: portrait, 1024 x 1536, on a fully TRANSPARENT background.
Use your image generation tool to letter ONE sheet with {COUNT[n]} for our game's store pictures{", one under the other, each in its own part of the picture, wide free space between them" if n > 1 else ""}. Nothing else in the picture: no scene, no characters, no frame, no plate, no ribbon, no lines, no shadow on a ground.
{ref}{words}
Write it in {NOTE.get(lang, "the Latin alphabet with every accent")}. Every headline stands on exactly two lines, broken as given, both lines centred over each other, tight line spacing. Spelled exactly as given: every character, accent, mark and punctuation; nothing added, nothing left out; capital and small letters as given, never all in capitals.
LETTERING: very big, very heavy, chunky rounded cartoon display letters; the first line pure white, the second line full sunny yellow (#FFC91F); round every letter one thick dark navy outline (#16296A), the outlines of neighbouring letters flow together into one navy shape; below it a slightly deeper navy edge for depth. Flat matte faces: NO gradient, NO gloss, NO white highlight, NO shine, NO texture, NO glow. Straight horizontal baselines: never arched, curved, slanted or wavy. The same letter size in all lines; the longest line is about 88% of the picture width, nothing touches the picture's edge.
No watermark. Reply with only the saved file path.
'''


def take(src: str, name: str) -> None:
    from PIL import Image
    im = Image.open(src).convert('RGBA')
    solid = im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    if not solid or solid == (0, 0, *im.size):
        raise SystemExit(f'{src}: no transparent ground, draw it again')
    if solid[0] == 0 or solid[1] == 0 or solid[2] == im.width or solid[3] == im.height:
        raise SystemExit(f'{src}: a headline touches the edge of the sheet and may be cut, draw it again')
    HEADLINES.mkdir(parents=True, exist_ok=True)
    im.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(HEADLINES / f'{name}.png', optimize=True)
    print(f'store/headlines/{name}.png: now read every letter')


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    if sys.argv[1] == 'take':
        return take(*sys.argv[2:4])
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    all_ = rows()
    if not all_:
        raise SystemExit('store/captions.csv has no headline yet')
    n = 0
    for lang in sys.argv[2:] or [c for c in all_[0] if c not in ('pos', 'scene')]:
        for part, some in sheets(all_):
            lines = [tuple(x.strip() for x in r[lang].split('|')) for r in some]
            odd = [r[lang] for r, l in zip(some, lines) if len(l) != 2 or not all(l)]
            if odd:
                raise SystemExit(f'store/captions.csv, {lang}: a "|" where the second line begins, once in each: {odd}')
            (out / f'{lang}_{part}.txt').write_text(brief(lang, lines), encoding='utf-8')
            n += 1
    print(f'{n} briefs in {out}')


if __name__ == '__main__':
    main()
