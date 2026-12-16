#!/usr/bin/env python3
"""영어 단어 그림 교체 진행 장부를 만든다.

`learning/english/words.js`를 읽어 단어마다 {단어, 뜻, 카테고리, 학년, 현재 그림 경로}를
적은 JSON 장부를 만든다. 이미 만들어진 장부가 있으면 단어 목록만 갱신하고
상태(교체 완료 여부)는 그대로 둔다. Nano Banana 이미지 교체 배치(스킬
`nano-banana-ego-images`)에서 다음에 할 단어를 찾는 기준으로 쓴다.

쓰기: uv run python3 tools/word_image_manifest.py
읽기: learning/english/assets/words/AI_WORD_IMAGES.json
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
WORDS_JS = REPO / "learning/english/words.js"
LEDGER = REPO / "learning/english/assets/words/AI_WORD_IMAGES.json"

STYLE_CONTRACT = (
    "soft 3D clay render illustration for a kids educational tablet app, matte "
    "modeling clay texture, gentle rounded forms, soft studio lighting, "
    "desaturated pastel colors, isolated on a plain solid pure white "
    "background, full subject visible with empty margin around it, no other "
    "objects. Absolutely no letters, numbers or text anywhere, no pencil, no "
    "speech bubble, no rainbow, no scenery."
)

ENTRY_RE = re.compile(
    r"\['([a-z0-9][a-z0-9-]*)','([^']+)','\./assets/words/([a-z0-9-]+)\.(svg|webp)',(\d+)\]"
)
CATEGORY_RE = re.compile(r"^\s*([a-z_]+):\s*\{\s*label:'([^']*)'")


def parse_words_js() -> list[dict]:
    entries: list[dict] = []
    seen: dict[str, dict] = {}
    category, category_label = "", ""
    text = WORDS_JS.read_text(encoding="utf-8")
    for line in text.splitlines():
        cat = CATEGORY_RE.match(line)
        if cat:
            category, category_label = cat.group(1), cat.group(2)
        for m in ENTRY_RE.finditer(line):
            word, ko, asset, ext, grade = m.groups()
            if word in seen:
                seen[word]["refs"].append(f"assets/words/{asset}.{ext}")
                continue
            item = {
                "word": word,
                "ko": ko,
                "category": category,
                "category_label": category_label,
                "grade": int(grade),
                "current": f"assets/words/{asset}.{ext}",
                "refs": [f"assets/words/{asset}.{ext}"],
            }
            seen[word] = item
            entries.append(item)
    return entries


def main() -> int:
    entries = parse_words_js()
    if not entries:
        print("words.js에서 단어를 하나도 읽지 못했습니다.", file=sys.stderr)
        return 1

    ledger = None
    if LEDGER.exists():
        ledger = json.loads(LEDGER.read_text(encoding="utf-8"))

    words = []
    old = {w["word"]: w for w in (ledger or {}).get("words", [])}
    for e in entries:
        prev = old.get(e["word"])
        state = prev["state"] if prev else "pending"
        note = prev.get("note", "") if prev else ""
        words.append({**e, "state": state, "note": note})

    doc = {
        "purpose": "영어 게임 단어 그림을 Nano Banana 클레이 렌더로 순차 교체하는 장부",
        "style_contract": STYLE_CONTRACT,
        "capture": "ego-browser + Gemini Neon(높음) → screenshot → skills/nano-banana-ego-images/scripts/cutout.py → transparent webp",
        "register": "승인된 파일만 learning/english/assets/words/<단어>.webp로 등록. svg를 가리키던 줄은 words.js에서 .webp로 바꾼다. 교체된 단어는 ATTRIBUTION.md 사진 출처가 더 이상 쓰이지 않으므로 상태를 replaced로 적는다.",
        "order": "words.js 카테고리 순서 그대로",
        "words": words,
    }
    LEDGER.write_text(
        json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )

    states: dict[str, int] = {}
    for w in words:
        states[w["state"]] = states.get(w["state"], 0) + 1
    dup = [w["word"] for w in words if len(w["refs"]) > 1]
    print(f"총 {len(words)}개 단어 → {LEDGER}")
    print("상태:", states)
    if dup:
        print("중복 단어(여러 곳에서 참조):", ", ".join(dup))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
