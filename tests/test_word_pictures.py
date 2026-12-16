"""단어 그림 연결 검사: 모든 아이콘이 서로 다르고, 파일 그림은 실제로 존재한다."""

from __future__ import annotations

import collections
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORDS_JS = ROOT / "learning" / "english" / "words.js"
ENGLISH_DIR = ROOT / "learning" / "english"

TUPLE_RE = re.compile(
    r"\[\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d)\s*\]"
)


def _words() -> list[tuple[str, str, str, int]]:
    text = WORDS_JS.read_text(encoding="utf-8")
    return [
        (
            en.replace("\\'", "'"),
            ko.replace("\\'", "'"),
            ic.replace("\\'", "'"),
            int(lv),
        )
        for en, ko, ic, lv in TUPLE_RE.findall(text)
    ]


def test_every_word_icon_is_unique() -> None:
    words = _words()
    icons = [w[2] for w in words]
    dupes = [icon for icon, n in collections.Counter(icons).items() if n > 1]
    assert dupes == [], f"duplicate icons: {dupes}"


def test_every_word_has_an_intentional_scene() -> None:
    import sys

    sys.path.insert(0, str(ROOT))
    import tools.word_pictures as wp

    missing = [
        w[0] for w in _words() if w[0] not in wp.SCENES and not w[2].endswith(".webp")
    ]
    assert missing == [], f"words without an intentional scene: {missing[:20]}"


def test_every_word_has_a_picture_file() -> None:
    words = _words()
    emoji_words = [w[0] for w in words if not w[2].startswith("./assets/")]
    assert emoji_words == [], f"words still on emoji icons: {emoji_words[:20]}"


def test_every_asset_picture_exists_and_parses() -> None:
    words = _words()
    asset_words = [w for w in words if w[2].startswith("./assets/")]
    assert len(asset_words) >= 600, f"asset words: {len(asset_words)}"
    for en, _ko, icon, _lv in asset_words:
        path = ENGLISH_DIR / icon.removeprefix("./")
        assert path.is_file(), f"{en}: missing {icon}"
        limit = 20_000 if icon.endswith(".svg") else 80_000
        assert path.stat().st_size < limit, (
            f"{en}: picture too large {path.stat().st_size}"
        )
        if icon.endswith(".svg"):
            ET.parse(path)


def test_restored_words_are_back_with_pictures() -> None:
    by_en = {w[0]: w for w in _words()}
    for en in [
        "throat",
        "forehead",
        "wrist",
        "liver",
        "hip",
        "neck",
        "skin",
        "waist",
        "die",
        "ugly",
        "cream",
        "desk",
        "table",
        "room",
        "refrigerator",
        "belt",
        "boot",
        "glove",
        "shoe",
        "sock",
        "airplane",
        "bicycle",
        "space",
        "mercury",
    ]:
        assert en in by_en, en
        assert by_en[en][2] in (
            f"./assets/words/{en}.svg",
            f"./assets/words/{en}.webp",
        ), en
