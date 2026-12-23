"""단어 그림을 외부에서 구해옵니다.

- 구체적인 단어: Wikimedia Commons 사진 (480px WebP로 변환, 출처 기록)
- 추상적인 단어: OpenMoji 그림 (전문 이모지 세트 SVG)
- 실패한 단어는 기존 생성 SVG를 유지하고 실패 목록에 보고합니다.
"""

import argparse
import io
import json
import pathlib
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, "/Users/seungjulee/Desktop/Dev/game")
import tools.word_pictures as wp
from PIL import Image

ROOT = pathlib.Path("/Users/seungjulee/Desktop/Dev/game")
WORDS_JS = ROOT / "learning/english/words.js"
OUT_DIR = ROOT / "learning/english/assets/words"
UA = {"User-Agent": "AidenGameWordPictures/1.0 (educational project; contact school)"}

PHOTO_CATS = {
    "animals",
    "fruits",
    "food_drink",
    "clothing",
    "house",
    "nature",
    "transport",
    "places",
    "body",
    "jobs",
    "space",
}
PHOTO_EXTRA = {
    "book",
    "pencil",
    "desk",
    "table",
    "room",
    "chair",
    "eraser",
    "ruler",
    "bag",
    "calculator",
    "glasses",
}
# 사진 후보가 뜻에 맞지 않아 OpenMoji 그림을 그대로 쓰는 단어입니다.
EMOJI_ONLY = {
    "bean": "🫘",
    "bed": "🛏️",
    "blouse": "👚",
    "captain": "⚓",
    "chocolate": "🍫",
    "district": "🗺️",
    "hat": "🧢",
    "head": "👤",
    "hen": "🐔",
    "judge": "⚖️",
    "leg": "🦵",
    "lip": "👄",
    "meteor": "☄️",
    "muscle": "💪",
    "planet": "🪐",
    "reporter": "🎤",
    "satellite": "🛰️",
    "shower": "🚿",
    "tea": "🍵",
    "thunder": "🌩️",
    "worm": "🪱",
}
QUERY_OVERRIDES = {
    "seal": "seal animal pinniped",
    "crane": "crane machine construction",
    "mouse": "mouse rodent animal",
    "ring": "ring jewelry",
    "suit": "suit clothing man",
    "glasses": "eyeglasses",
    "bat": "bat animal",
    "date": "date fruit palm",
    "pupil": "eye pupil",
    "match": "matchstick",
    "spring": "spring season nature",
    "nail": "fingernail",
    "cap": "baseball cap",
    "orange": "orange fruit",
    "apple": "apple fruit",
    "pear": "pear fruit",
    "chicken": "chicken hen",
    "turkey": "turkey bird",
    "duck": "duck bird",
    "seal2": "seal animal",
    "persimmon": "persimmon fruit kaki",
    "flour": "flour sack baking",
    "pancake": "pancakes breakfast",
    "peanut": "peanuts in shell",
    "popcorn": "popcorn bowl",
    "pumpkin": "pumpkin orange",
    "sausage": "sausages food",
    "gloves": "winter gloves pair",
    "blouse": "woman blouse shirt",
    "jeans": "blue jeans trousers",
    "ribbon": "ribbon bow",
    "uniform": "school uniform student",
    "boot": "boot shoe leather",
    "glove": "single glove hand",
    "home": "house exterior home",
    "door": "wooden door",
    "bathroom": "bathroom interior bathtub",
    "lamp": "table lamp light",
    "chair": "wooden chair",
    "apartment": "apartment building",
    "pillow": "bed pillow",
    "plate": "dinner plate food",
    "rug": "carpet rug floor",
    "shower": "shower bathroom",
    "forest": "forest trees woods",
    "glacier": "glacier ice mountain",
    "lake": "mountain lake",
    "peak": "mountain summit peak",
    "stream": "forest stream creek",
    "valley": "mountain valley",
    "helicopter": "helicopter flying",
    "jeep": "jeep off-road vehicle",
    "tire": "car tire wheel",
    "museum": "museum building exterior",
    "library": "library bookshelves interior",
    "clinic": "medical clinic building",
    "company": "office building company",
    "downtown": "downtown city skyline",
    "factory": "factory industrial building",
    "gate": "garden gate",
    "knee": "Human knees",
    "ankle": "human ankle foot",
    "thumb": "human thumb hand",
    "toe": "human foot toes",
    "actor": "theater actor stage",
    "nurse": "nurse hospital healthcare",
    "dancer": "ballet dancer",
    "chemist": "chemist laboratory scientist",
    "designer": "fashion designer working",
    "reporter": "news reporter journalist microphone",
    "venus": "planet venus",
    "neptune": "planet neptune",
    "galaxy": "spiral galaxy",
    "universe": "universe stars space",
    "monkey": "monkey animal primate",
    "bear": "brown bear animal",
    "kangaroo": "kangaroo animal australia",
    "shrimp": "shrimp seafood",
    "soup": "soup bowl hot",
    "doctor": "doctor physician hospital",
    "captain": "ship captain uniform",
    "throat": "woman touching neck",
    "hip": "woman hips jeans",
    "liver": "Raw liver",
    "sofa": "sofa couch living room",
    "storm": "thunderstorm sky clouds",
    "coast": "rocky coast ocean cliffs",
    "van": "minivan vehicle",
    "corner": "street corner city",
    "bone": "skeleton bone anatomy",
    "lip": "human lips closeup",
    "driver": "taxi driver",
    "car": "red car side",
    "eyebrow": "eyebrow close-up",
    "artist": "artist painting easel",
}


def http_get(url: str, timeout: int = 25) -> bytes:
    wait = 5
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 503) and attempt < 5:
                time.sleep(wait)
                wait *= 2
                continue
            raise
    raise RuntimeError("http_get exhausted retries")


def commons_search(word: str, query: str | None = None):
    query = query or QUERY_OVERRIDES.get(word, word)
    params = {
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrsearch": f"{query} filetype:bitmap",
        "gsrnamespace": "6",
        "gsrlimit": "10",
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "800",
    }
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    data = json.loads(http_get(url).decode("utf-8"))
    pages = (data.get("query") or {}).get("pages") or {}
    results = []
    for page in pages.values():
        title = page.get("title", "")
        if "disambiguation" in title.lower():
            continue
        for info in page.get("imageinfo") or []:
            mime = info.get("mime", "")
            if mime not in ("image/jpeg", "image/png"):
                continue
            thumb = info.get("thumburl")
            if not thumb:
                continue
            meta = info.get("extmetadata") or {}

            def clean(key, meta=meta):
                v = (meta.get(key) or {}).get("value") or ""
                return re.sub(r"<[^>]+>", "", str(v)).strip()

            results.append(
                {
                    "title": title,
                    "thumb": thumb,
                    "width": info.get("width", 0),
                    "index": page.get("index", 999),
                    "artist": clean("Artist") or clean("Credit"),
                    "license": clean("LicenseShortName"),
                    "page": info.get("descriptionurl", ""),
                }
            )
    results.sort(key=lambda r: r["index"])
    return results


def _title_score(title: str, query: str, word: str) -> int:
    t = title.lower()
    score = 0
    for term in re.findall(r"[a-z]+", query.lower()):
        if len(term) > 2 and term in t:
            score += 3 if term == word else 1
    if word in t:
        score += 5
    for bad in (
        "diagram",
        "map",
        "poster",
        "illustration",
        "drawing",
        "logo",
        "schematic",
        "disambiguation",
    ):
        if bad in t:
            score -= 4
    return score


def fetch_photo(word: str):
    query = QUERY_OVERRIDES.get(word, word)
    results = commons_search(word, query)
    if len(results) < 3:
        seen = {r["title"] for r in results}
        results.extend(r for r in commons_search(word, word) if r["title"] not in seen)
    ranked = sorted(
        results,
        key=lambda r: (_title_score(r["title"], query, word), -r["index"]),
        reverse=True,
    )
    for pick in ranked:
        if _title_score(pick["title"], query, word) < 3 or pick["width"] < 600:
            continue
        raw = http_get(pick["thumb"])
        img = Image.open(io.BytesIO(raw))
        if img.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", img.size, (255, 255, 255))
            bg.paste(img.convert("RGBA"), mask=img.convert("RGBA").split()[-1])
            img = bg
        else:
            img = img.convert("RGB")
        side = min(img.size)
        if side < 400:
            continue
        x0 = (img.width - side) // 2
        y0 = (img.height - side) // 2
        img = img.crop((x0, y0, x0 + side, y0 + side))
        img.thumbnail((480, 480), Image.LANCZOS)
        out = OUT_DIR / f"{word}.webp"
        # 사진 파일은 80,000바이트 미만으로 맞춥니다. 시험이 이 크기를 넘으면 실패합니다.
        buf = io.BytesIO()
        for quality in (80, 70, 60, 50):
            buf = io.BytesIO()
            img.save(buf, "WEBP", quality=quality, method=6)
            if len(buf.getvalue()) < 75_000 or quality == 50:
                break
        if len(buf.getvalue()) >= 75_000:
            smaller = img.copy()
            smaller.thumbnail((400, 400), Image.LANCZOS)
            buf = io.BytesIO()
            smaller.save(buf, "WEBP", quality=55, method=6)
        out.write_bytes(buf.getvalue())
        return pick
    return None


def emoji_to_openmoji_file(emoji: str) -> str | None:
    codes = [format(ord(c), "X") for c in emoji if c != "\ufe0f"]
    if not codes:
        return None
    return "-".join(codes) + ".svg"


def fetch_openmoji(word: str, emoji: str):
    fname = emoji_to_openmoji_file(emoji)
    if not fname:
        return None
    url = f"https://raw.githubusercontent.com/hfg-gmuend/openmoji/master/color/svg/{fname}"
    try:
        raw = http_get(url, timeout=20)
    except Exception:
        return None
    if not raw.lstrip().startswith(b"<svg") or len(raw) > 60_000:
        return None
    (OUT_DIR / f"{word}.svg").write_bytes(raw)
    return fname


def old_emoji_map() -> dict[str, str]:
    old = subprocess.run(
        ["git", "-C", str(ROOT), "show", "c65d8a8:learning/english/words.js"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    _o, _m, bycat = wp.parse_words(old)
    return {w[0]: w[2] for cat in bycat for w in bycat[cat]}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--words", default="", help="쉼표 구분 단어만 처리")
    ap.add_argument("--cats", default="", help="쉼표 구분 범주만 처리")
    ap.add_argument("--limit-photos", type=int, default=0)
    args = ap.parse_args()

    text = WORDS_JS.read_text(encoding="utf-8")
    header = text.split("const WORDS = {")[0]
    order, meta, bycat = wp.parse_words(text)
    emoji_map = old_emoji_map()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    only = {s.strip() for s in args.words.split(",") if s.strip()}
    only_cats = {s.strip() for s in args.cats.split(",") if s.strip()}
    photo_done = 0
    emoji_done = 0
    failures = []
    attributions = []

    for cat in order:
        if only_cats and cat not in only_cats:
            continue
        for w in bycat[cat]:
            en, ko = w[0], w[1]
            if only and en not in only:
                continue
            if w[2].endswith(".webp") and en not in EMOJI_ONLY:
                continue  # 사진 이미 확보됨 (기존 실제 그림 포함)
            is_photo = (cat in PHOTO_CATS or en in PHOTO_EXTRA) and en not in EMOJI_ONLY
            if is_photo and args.limit_photos and photo_done >= args.limit_photos:
                is_photo = False
            if not is_photo and w[2].startswith("./assets/words/"):
                continue  # 이모지 세트 그림 이미 확보됨
            if is_photo:
                try:
                    pick = fetch_photo(en)
                except Exception as exc:
                    pick = None
                    failures.append((en, f"photo error {exc}"))
                time.sleep(1.2)
                if pick:
                    old_svg = OUT_DIR / f"{en}.svg"
                    if old_svg.exists():
                        old_svg.unlink()
                    w[2] = f"./assets/words/{en}.webp"
                    photo_done += 1
                    attributions.append((en, pick))
                    continue
                # 사진 실패 시 이모지 세트로 대체
            emoji = (
                EMOJI_ONLY.get(en) or emoji_map.get(en) or emoji_map.get(en + "s", "")
            )
            got = None
            if emoji and not emoji.startswith("./"):
                try:
                    got = fetch_openmoji(en, emoji)
                except Exception:
                    got = None
                time.sleep(0.1)
            if got:
                old_webp = OUT_DIR / f"{en}.webp"
                if old_webp.exists():
                    old_webp.unlink()
                w[2] = f"./assets/words/{en}.svg"
                emoji_done += 1
            else:
                failures.append((en, "fallback kept"))

    out = [header.rstrip("\n"), "const WORDS = {"]
    for cat in order:
        label, icon = meta[cat]
        out.append(f"  {cat}: {{ label:{wp.q(label)}, icon:{wp.q(icon)}, words:[")
        line = "    "
        for en, ko, ic, lv in bycat[cat]:
            t = f"[{wp.q(en)},{wp.q(ko)},{wp.q(ic)},{lv}], "
            if len(line) + len(t) > 110:
                out.append(line.rstrip())
                line = "    " + t
            else:
                line += t
        if line.strip():
            out.append(line.rstrip())
        out.append("  ]},")
    out.append("};")
    WORDS_JS.write_text("\n".join(out) + "\n", encoding="utf-8")

    attr_path = OUT_DIR / "ATTRIBUTION.md"
    existing = {}
    if attr_path.exists():
        for line in attr_path.read_text(encoding="utf-8").splitlines():
            m = re.match(r"- ([^:]+): ", line)
            if m:
                existing[m.group(1)] = line
    for en, pick in attributions:
        existing[en] = (
            f"- {en}: {pick['title']} by {pick['artist'] or 'unknown'} ({pick['license'] or 'unknown license'}) — {pick['page']}"
        )
    lines = [
        "# 단어 그림 출처",
        "",
        "사진은 Wikimedia Commons에서 가져왔습니다. 각 사진의 제목, 저작자, 라이선스, 페이지 주소는 아래에 적어 둡니다.",
        "이모지 그림은 OpenMoji (CC BY-SA 4.0, https://openmoji.org) SVG입니다.",
        "",
    ]
    lines.extend(existing[k] for k in sorted(existing))
    attr_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"photos {photo_done}, openmoji {emoji_done}, failures {len(failures)}")
    for en, why in failures[:40]:
        print("FAIL", en, why)
    return 0


if __name__ == "__main__":
    sys.exit(main())
