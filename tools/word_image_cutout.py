#!/usr/bin/env python3
"""흰 배경 이미지에서 배경을 떼어 투명 웹피로 바꾼다.

Nano Banana 클레이 렌더는 순백 배경에서 생성되므로, 가장자리에서 들어간
흰색 영역을 투명 처리하고, 남은 여백을 잘라내어 약간의 여유를 둔 뒤
512px 안에 들어오게 줄여 learning/english/assets/words/ 규격(투명 RGBA
웹피)으로 저장한다.

쓰기: uv run python3 tools/word_image_cutout.py <입력파일 ...> --out <출력디렉터리> [--max 512]
"""

from __future__ import annotations

import argparse
import pathlib
import sys

from PIL import Image, ImageDraw

SENTINEL = (255, 0, 255)
THRESH = 60
MARGIN_RATIO = 0.06


def cutout(src: pathlib.Path, dst: pathlib.Path, max_side: int) -> None:
    im = Image.open(src).convert("RGB")
    w, h = im.size
    seeds = [
        (0, 0),
        (w - 1, 0),
        (0, h - 1),
        (w - 1, h - 1),
        (w // 2, 0),
        (w // 2, h - 1),
        (0, h // 2),
        (w - 1, h // 2),
        (w // 4, 0),
        (3 * w // 4, 0),
        (w // 4, h - 1),
        (3 * w // 4, h - 1),
    ]
    for sx, sy in seeds:
        if im.getpixel((sx, sy)) != SENTINEL:
            ImageDraw.floodfill(im, (sx, sy), SENTINEL, thresh=THRESH)

    rgba = im.convert("RGBA")
    px = rgba.load()
    for y in range(h):
        for x in range(w):
            if px[x, y][:3] == SENTINEL:
                px[x, y] = (0, 0, 0, 0)

    alpha = rgba.getchannel("A")
    bbox = alpha.getbbox()
    if bbox is None:
        print(f"{src.name}: 잘라낸 뒤 남는 영역이 없습니다.", file=sys.stderr)
        raise SystemExit(1)
    subject = rgba.crop(bbox)

    sw, sh = subject.size
    scale = min(1.0, max_side / max(sw, sh))
    if scale < 1.0:
        subject = subject.resize(
            (max(1, round(sw * scale)), max(1, round(sh * scale))), Image.LANCZOS
        )
    sw, sh = subject.size
    pad = max(4, round(max(sw, sh) * MARGIN_RATIO))
    canvas = Image.new("RGBA", (sw + pad * 2, sh + pad * 2), (0, 0, 0, 0))
    canvas.paste(subject, (pad, pad), subject)
    dst.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(dst, "WEBP", quality=95, method=6)
    print(f"{src.name} -> {dst} {canvas.size}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("inputs", nargs="+", type=pathlib.Path)
    ap.add_argument("--out", required=True, type=pathlib.Path)
    ap.add_argument("--max", type=int, default=512)
    args = ap.parse_args()
    for src in args.inputs:
        cutout(src, args.out / (src.stem + ".webp"), args.max)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
