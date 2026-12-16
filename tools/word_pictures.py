"""단어 그림 제작 도구 (구 그림 생성기).

주의: 지금 단어 그림은 실제 사진(Wikimedia Commons)과 OpenMoji 그림을
직접 구해온 것이라 이 도구로 다시 만들면 좋은 그림이 덮입니다.
`--force-all`은 정말 필요할 때만 씁니다. 사진 교체는 tools/fetch_word_images.py를 씁니다.

중복되거나 뜻과 어긋나는 이모지를 단어별 SVG 그림으로 바꿉니다.
배경과 주제를 조합해 장면을 그리고, 단어마다 다른 그림이 나오도록 합니다.

사용법:
    python3 tools/word_pictures.py --dry-run   # 목록만 확인
    python3 tools/word_pictures.py             # SVG 생성 + words.js 연결
"""

from __future__ import annotations

import argparse
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORDS_JS = ROOT / "learning" / "english" / "words.js"
OUT_DIR = ROOT / "learning" / "english" / "assets" / "words"
W, H = 240, 180


def esc(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# ── 배경 ──────────────────────────────────────────────


def _clouds(seed: int) -> str:
    parts = []
    spots = [(36, 30, 1.0), (150, 22, 0.8), (205, 42, 0.65), (90, 18, 0.6)]
    for i, (x, y, s) in enumerate(spots):
        if (i + seed) % 3 == 2:
            continue
        parts.append(
            f'<g fill="#ffffff" opacity="0.92"><ellipse cx="{x}" cy="{y}" rx="{26 * s}" ry="{10 * s}"/>'
            f'<ellipse cx="{x + 14 * s}" cy="{y + 3}" rx="{18 * s}" ry="{8 * s}"/></g>'
        )
    return "".join(parts)


def bg(kind: str, seed: int = 0) -> str:
    if kind == "night":
        stars = "".join(
            f'<circle cx="{(i * 37 + seed * 13) % 230 + 5}" cy="{(i * 23 + seed * 7) % 90 + 8}" r="1.8" fill="#ffffff" opacity="0.85"/>'
            for i in range(18)
        )
        return (
            '<rect width="240" height="180" fill="#14213d"/>'
            + stars
            + '<circle cx="205" cy="30" r="14" fill="#f4f1de"/><circle cx="199" cy="26" r="11" fill="#14213d"/>'
            + '<ellipse cx="120" cy="196" rx="180" ry="34" fill="#1f3355"/>'
        )
    if kind == "indoor":
        wall = ["#f7e8d5", "#dfeef7", "#e8f3df", "#fbe4e4"][(seed) % 4]
        return (
            f'<rect width="240" height="180" fill="{wall}"/>'
            '<rect x="0" y="132" width="240" height="48" fill="#c99b6d"/>'
            '<rect x="0" y="126" width="240" height="8" fill="#a97c50"/>'
            '<rect x="168" y="18" width="52" height="64" rx="4" fill="#bfe3f2" stroke="#ffffff" stroke-width="5"/>'
            '<path d="M194 18 V82 M168 50 H220" stroke="#ffffff" stroke-width="5"/>'
            '<circle cx="30" cy="34" r="13" fill="#ffd93d"/>'
        )
    if kind == "water":
        return (
            '<rect width="240" height="180" fill="#aee2ff"/>'
            '<circle cx="208" cy="28" r="16" fill="#ffd93d"/>'
            + _clouds(seed)
            + '<path d="M0 118 Q30 106 60 118 T120 118 T180 118 T240 118 L240 180 L0 180 Z" fill="#3aa7d6"/>'
            + '<path d="M0 140 Q30 130 60 140 T120 140 T180 140 T240 140 L240 180 L0 180 Z" fill="#2b8bc2"/>'
            + '<path d="M10 128 q10 -8 20 0 M90 152 q10 -8 20 0 M170 132 q10 -8 20 0" stroke="#ffffff" stroke-width="3" fill="none" stroke-linecap="round"/>'
        )
    if kind == "stage":
        c1 = ["#fdeeda", "#e6f0fd", "#e9f7ee", "#fdeef4"][(seed) % 4]
        return (
            f'<rect width="240" height="180" fill="{c1}"/>'
            '<ellipse cx="120" cy="166" rx="104" ry="18" fill="#000000" opacity="0.08"/>'
            '<ellipse cx="120" cy="92" rx="86" ry="72" fill="#ffffff" opacity="0.55"/>'
            + "".join(
                f'<path d="M{(i * 53 + seed * 17) % 220 + 10} {(i * 29 + seed * 11) % 120 + 12} l3 7 7 1 -5 5 1 7 -6 -3 -6 3 1 -7 -5 -5 7 -1 Z" fill="#ffd93d"/>'
                for i in range(4)
            )
        )
    # sky 기본
    return (
        '<rect width="240" height="180" fill="#aee2ff"/>'
        '<circle cx="206" cy="30" r="17" fill="#ffd93d"/><circle cx="206" cy="30" r="25" fill="#ffd93d" opacity="0.35"/>'
        + _clouds(seed)
        + '<path d="M0 140 Q60 118 120 138 T240 132 L240 180 L0 180 Z" fill="#7ec850"/>'
        + '<path d="M0 156 Q70 142 140 156 T240 152 L240 180 L0 180 Z" fill="#5cb53e"/>'
        + "".join(
            f'<circle cx="{(i * 41 + seed * 19) % 230 + 5}" cy="{150 + (i * 13) % 22}" r="2.4" fill="#ff8fab"/>'
            for i in range(6)
        )
    )


def tree(x: int, y: int, s: float = 1.0, fruit: bool = False) -> str:
    apples = ""
    if fruit:
        apples = "".join(
            f'<circle cx="{x + dx * s}" cy="{y + dy * s}" r="{3 * s}" fill="#e63946"/>'
            for dx, dy in [(-12, -8), (8, -14), (14, 2), (-4, 4)]
        )
    return (
        f'<rect x="{x - 3 * s}" y="{y}" width="{6 * s}" height="{22 * s}" fill="#8a5a33"/>'
        f'<circle cx="{x}" cy="{y - 12 * s}" r="{16 * s}" fill="#3e9b4f"/>'
        f'<circle cx="{x - 12 * s}" cy="{y - 2 * s}" r="{11 * s}" fill="#4cb85e"/>'
        f'<circle cx="{x + 12 * s}" cy="{y - 2 * s}" r="{11 * s}" fill="#357f43"/>'
        + apples
    )


def bush(x: int, y: int, flower: str = "#ff8fab") -> str:
    return (
        f'<ellipse cx="{x}" cy="{y}" rx="20" ry="11" fill="#4cb85e"/>'
        f'<circle cx="{x - 10}" cy="{y - 5}" r="3" fill="{flower}"/><circle cx="{x + 4}" cy="{y - 7}" r="3" fill="{flower}"/>'
        f'<circle cx="{x + 13}" cy="{y - 3}" r="3" fill="{flower}"/>'
    )


# ── 사람 ──────────────────────────────────────────────


def person(
    skin: str = "#ffcf9f",
    hair: str = "#5a3a22",
    hair_style: str = "short",
    shirt: str = "#4a90d9",
    pants: str = "#33415c",
    arms: str = "down",
    hat: str = "",
    glasses: bool = False,
    bow: bool = False,
) -> str:
    # 팔 자세: down / wave / both_up / point / hold
    if arms == "wave":
        arm_l = '<path d="M98 112 L76 128" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
        arm_r = '<path d="M142 112 L166 84" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/><circle cx="169" cy="80" r="7" fill="#ffcf9f"/>'
    elif arms == "both_up":
        arm_l = '<path d="M98 112 L74 88" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
        arm_r = '<path d="M142 112 L166 88" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
    elif arms == "point":
        arm_l = '<path d="M98 112 L76 128" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
        arm_r = '<path d="M142 112 L172 104" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
    elif arms == "hold":
        arm_l = '<path d="M98 114 L108 130" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
        arm_r = '<path d="M142 114 L132 130" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
    else:
        arm_l = '<path d="M98 112 L82 136" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
        arm_r = '<path d="M142 112 L158 136" stroke="#e8a87c" stroke-width="10" stroke-linecap="round"/>'
    if hair_style == "bun":
        hair_svg = f'<circle cx="120" cy="38" r="9" fill="{hair}"/><path d="M96 66 Q96 38 120 38 Q144 38 144 66 L144 58 Q120 46 96 58 Z" fill="{hair}"/>'
    elif hair_style == "long":
        hair_svg = f'<rect x="94" y="44" width="52" height="44" rx="16" fill="{hair}"/><circle cx="120" cy="64" r="24" fill="{skin}"/><path d="M96 62 Q98 40 120 40 Q142 40 144 62 Q132 50 120 52 Q108 50 96 62 Z" fill="{hair}"/>'
    elif hair_style == "cap":
        hair_svg = f'<path d="M95 58 Q120 34 145 58 L158 62 L145 68 L95 68 Z" fill="{hat or "#e63946"}"/>'
    elif hair_style == "grey":
        hair_svg = '<path d="M97 62 Q100 40 120 40 Q140 40 143 62 Q130 52 120 54 Q110 52 97 62 Z" fill="#cfd4d9"/>'
    else:
        hair_svg = f'<path d="M96 64 Q96 38 120 38 Q144 38 144 64 Q132 50 120 52 Q108 50 96 64 Z" fill="{hair}"/>'
    if hat == "cap_red":
        hair_svg = (
            '<path d="M94 58 Q120 32 146 58 L162 64 L146 70 L94 70 Z" fill="#e63946"/>'
        )
    elif hat == "hat_yellow":
        hair_svg = '<ellipse cx="120" cy="52" rx="34" ry="8" fill="#ffd93d"/><rect x="104" y="30" width="32" height="24" rx="6" fill="#ffd93d"/>'
    elif hat == "crown":
        hair_svg = '<path d="M100 50 L104 30 L114 44 L120 28 L126 44 L136 30 L140 50 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="2"/>'
    elif hat == "chef":
        hair_svg = '<circle cx="104" cy="38" r="12" fill="#ffffff"/><circle cx="120" cy="30" r="15" fill="#ffffff"/><circle cx="136" cy="38" r="12" fill="#ffffff"/><rect x="100" y="42" width="40" height="14" fill="#ffffff"/>'
    elif hat == "wizardhat":
        hair_svg = '<polygon points="120,16 144,58 96,58" fill="#5b3a8e"/><ellipse cx="120" cy="60" rx="34" ry="8" fill="#4a2d6b"/><circle cx="114" cy="40" r="3" fill="#ffd93d"/><circle cx="128" cy="48" r="2.4" fill="#ffd93d"/>'
    elif hat == "witchhat":
        hair_svg = '<polygon points="120,14 146,58 94,58" fill="#191410"/><ellipse cx="120" cy="60" rx="36" ry="9" fill="#191410"/><path d="M120 14 Q132 26 128 40" stroke="#191410" stroke-width="7" fill="none"/>'
    elif hat == "firehelmet":
        hair_svg = '<path d="M92 66 Q96 34 120 32 Q144 34 148 66 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/><path d="M120 32 L120 66" stroke="#d9a400" stroke-width="4"/>'
    elif hat == "helmet":
        hair_svg = '<path d="M94 66 Q94 34 120 34 Q146 34 146 66 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="102" y="52" width="36" height="20" rx="8" fill="#aee2ff" stroke="#4a90d9" stroke-width="3"/>'
    gl = ""
    if glasses:
        gl = '<circle cx="110" cy="68" r="8" fill="none" stroke="#333" stroke-width="2.5"/><circle cx="130" cy="68" r="8" fill="none" stroke="#333" stroke-width="2.5"/><path d="M118 68 H122" stroke="#333" stroke-width="2.5"/>'
    bow_svg = ""
    if bow:
        bow_svg = '<path d="M120 96 L106 88 L106 104 Z M120 96 L134 88 L134 104 Z" fill="#ef476f"/><circle cx="120" cy="96" r="4" fill="#c9184a"/>'
    return (
        "<g>"
        f'<path d="M106 140 L102 168 L114 168 L119 146 L124 168 L136 168 L132 140 Z" fill="{pants}"/>'
        f'<rect x="100" y="104" width="40" height="40" rx="10" fill="{shirt}"/>'
        + arm_l
        + arm_r
        + f'<circle cx="120" cy="66" r="24" fill="{skin}"/>'
        + hair_svg
        + gl
        + '<circle cx="111" cy="68" r="2.6" fill="#333"/><circle cx="129" cy="68" r="2.6" fill="#333"/>'
        + '<path d="M112 78 Q120 84 128 78" stroke="#b55242" stroke-width="2.5" fill="none" stroke-linecap="round"/>'
        + bow_svg
        + "</g>"
    )


def child_person(**kw) -> str:
    kw.setdefault("shirt", "#ff8fab")
    return person(**kw)


# ── 동물 ──────────────────────────────────────────────
# 특징 표: 몸색, 배색, 귀, 코/부리 종류, 줄무늬, 반점, 꼬리, 다리 수 등

ANIMALS = {
    "ant": ("#8a3324", "round", "none", "legs", ""),
    "bear": ("#8a5a33", "round", "snout", "legs", "short"),
    "bee": ("#ffd93d", "none", "sting", "wings", "stripes"),
    "camel": ("#d9a05b", "small", "snout", "legs", "humps"),
    "chicken": ("#ffffff", "comb", "beak", "legs", "tailfeathers"),
    "crab": ("#e63946", "none", "claws", "legs", ""),
    "crow": ("#2b2b2b", "none", "beak", "legs", "tailfeathers"),
    "donkey": ("#9aa0a6", "long", "snout", "legs", "tufttail"),
    "duck": ("#ffffff", "none", "flatbeak", "legs", "tailfeathers"),
    "frog": ("#58b368", "none", "wide", "legs", ""),
    "goat": ("#e8e3d9", "horns", "snout", "legs", "beard"),
    "goose": ("#f2f2f2", "none", "beak", "legs", "longneck"),
    "gorilla": ("#4a4038", "round", "snout", "legs", "darkface"),
    "hamster": ("#f4a259", "round", "snout", "legs", "cheeks"),
    "hedgehog": ("#8a6d4b", "pointy", "snout", "legs", "spines"),
    "hen": ("#f7e8c9", "comb", "beak", "legs", "tailfeathers"),
    "kangaroo": ("#c68b59", "pointy", "snout", "legs", "pouch"),
    "lizard": ("#6abe30", "none", "tongue", "legs", "longtail"),
    "ox": ("#7a4a2b", "horns", "snout", "legs", "ring"),
    "parrot": ("#3ec1d3", "none", "bigbeak", "legs", "tailfeathers"),
    "raccoon": ("#8d99ae", "pointy", "mask", "legs", "ringtail"),
    "seal": ("#9db4c0", "none", "snout", "flippers", ""),
    "shrimp": ("#ff8c69", "none", "antennae", "curved", ""),
    "snail": ("#f2c094", "none", "antennae", "shell", ""),
    "spider": ("#3a2e39", "none", "fangs", "legs8", ""),
    "squirrel": ("#b5651d", "pointy", "snout", "legs", "bushtail"),
    "swan": ("#ffffff", "none", "beak", "legs", "longneck"),
    "turtle": ("#5da85f", "none", "snout", "legs", "shell"),
    "worm": ("#e07a5f", "none", "none", "curved", ""),
    "dinosaur": ("#58b368", "none", "snout", "legs", "spikes"),
    "dragon": ("#3e9b4f", "horns", "snout", "legs", "wings"),
    # 중복 단어 중 동물
    "cat": ("#f4a259", "pointy", "snout", "legs", "stripes"),
    "dog": ("#c68b59", "floppy", "snout", "legs", "wagtail"),
    "cow": ("#f2f2f2", "horns", "snout", "legs", "spots"),
    "pig": ("#ffb6c1", "pointy", "snout", "legs", "curlytail"),
    "horse": ("#8a5a33", "pointy", "snout", "legs", "mane"),
    "sheep": ("#f7f3e8", "round", "snout", "legs", "wool"),
    "mouse": ("#b8b8b8", "round", "snout", "legs", "longtail"),
    "rabbit": ("#f2f2f2", "long", "snout", "legs", "tail"),
    "monkey": ("#a9714b", "round", "snout", "legs", "longtail"),
    "fox": ("#e07b39", "pointy", "snout", "legs", "bushtail"),
    "wolf": ("#6b7c8d", "pointy", "snout", "legs", "bushtail"),
    "deer": ("#c68b59", "antlers", "snout", "legs", "spots"),
    "elephant": ("#9db4c0", "bigears", "trunk", "legs", ""),
    "lion": ("#d9a05b", "round", "mane", "legs", "tufttail"),
    "tiger": ("#f28c28", "round", "snout", "legs", "stripes"),
    "zebra": ("#f2f2f2", "pointy", "snout", "legs", "stripes"),
    "giraffe": ("#f2c14e", "ossicones", "spots", "legs", "longneck"),
    "penguin": ("#2b2d42", "none", "beak", "flippers", "bellypatch"),
    "whale": ("#5b8e7d", "none", "spout", "fluke", ""),
    "dolphin": ("#7fb3d5", "none", "beak", "fin", "curved"),
    "shark": ("#7d8597", "none", "fin", "tailfin", "teeth"),
    "eagle": ("#8a5a33", "none", "beak", "legs", "whitehead"),
    "owl": ("#8a6d4b", "tufts", "beak", "legs", "bigeyes"),
    "butterfly": ("#b388ff", "antennae", "none", "wings", "spots"),
    "snake": ("#58b368", "none", "tongue", "curved", ""),
    "panda": ("#ffffff", "round", "patches", "legs", ""),
    "koala": ("#a8b2b8", "bigears", "nose", "legs", ""),
    "leopard": ("#e8b04b", "round", "spots", "legs", "longtail"),
    "cheetah": ("#f2c14e", "round", "spots", "legs", "longtail"),
    "peacock": ("#2273a8", "crest", "beak", "legs", "fan"),
    "fish": ("#4a90d9", "none", "fin", "tailfin", ""),
    "bird": ("#4fb3bf", "none", "beak", "legs", "wings"),
}


def animal(kind: str) -> str:
    if kind == "penguin":
        return (
            '<ellipse cx="120" cy="104" rx="34" ry="44" fill="#2b2d42"/>'
            '<ellipse cx="120" cy="116" rx="22" ry="32" fill="#ffffff"/>'
            '<path d="M88 96 Q70 116 80 134 Q94 126 96 108 Z" fill="#2b2d42"/>'
            '<path d="M152 96 Q170 116 160 134 Q146 126 144 108 Z" fill="#2b2d42"/>'
            '<circle cx="110" cy="82" r="4" fill="#222"/><circle cx="130" cy="82" r="4" fill="#222"/>'
            '<polygon points="114,90 126,90 120,100" fill="#ff9f45"/>'
            '<path d="M104 148 L96 156 M136 148 L144 156" stroke="#ff9f45" stroke-width="6" stroke-linecap="round"/>'
        )
    if kind == "seal":
        return (
            '<path d="M52 118 Q60 84 108 80 L150 86 Q176 92 178 112 Q176 134 140 140 L84 140 Q56 136 52 118 Z" fill="#9db4c0"/>'
            '<circle cx="74" cy="104" r="22" fill="#aebfd2"/>'
            '<circle cx="66" cy="102" r="3.4" fill="#222"/><circle cx="82" cy="102" r="3.4" fill="#222"/>'
            '<ellipse cx="74" cy="112" rx="7" ry="5" fill="#5d6b7a"/>'
            '<path d="M88 132 Q104 148 124 140 L116 128 Z" fill="#8fa3b8"/>'
            '<path d="M176 110 L198 96 L192 122 L200 130 L178 128 Z" fill="#8fa3b8"/>'
        )
    if kind == "snail":
        return (
            '<ellipse cx="150" cy="128" rx="52" ry="16" fill="#f2c094"/>'
            '<circle cx="106" cy="98" r="34" fill="#e8a33d"/>'
            '<path d="M106 98 m-20 0 a20 20 0 1 1 20 20 a12 12 0 1 0 -12 -12" fill="none" stroke="#b97718" stroke-width="5"/>'
            '<path d="M138 104 Q132 76 118 66 M152 106 Q152 76 164 64" stroke="#8a5a33" stroke-width="5" fill="none"/>'
            '<circle cx="116" cy="62" r="6" fill="#8a5a33"/><circle cx="166" cy="60" r="6" fill="#8a5a33"/>'
        )
    if kind == "spider":
        return (
            '<path d="M108 108 L72 84 M104 120 L64 116 M108 132 L76 152 M128 132 L160 152 M132 120 L176 116 M132 108 L168 84" stroke="#3a2e39" stroke-width="7" stroke-linecap="round"/>'
            '<ellipse cx="120" cy="110" rx="30" ry="34" fill="#4a3a4a"/>'
            '<circle cx="120" cy="84" r="18" fill="#5d4a63"/>'
            '<circle cx="112" cy="82" r="3.4" fill="#ffffff"/><circle cx="128" cy="82" r="3.4" fill="#ffffff"/>'
            '<path d="M112 92 Q120 98 128 92" stroke="#ffffff" stroke-width="3" fill="none"/>'
        )
    if kind == "eagle":
        return (
            '<path d="M104 96 Q52 52 28 76 Q62 118 104 116 Z" fill="#8a5a33"/>'
            '<path d="M136 96 Q188 52 212 76 Q178 118 136 116 Z" fill="#8a5a33"/>'
            '<ellipse cx="120" cy="112" rx="26" ry="32" fill="#a9714b"/>'
            '<circle cx="120" cy="78" r="22" fill="#ffffff"/>'
            '<circle cx="112" cy="76" r="3.4" fill="#222"/><circle cx="128" cy="76" r="3.4" fill="#222"/>'
            '<path d="M112 84 Q120 96 128 84 L120 94 Z" fill="#ffb703"/>'
            '<path d="M104 142 L98 156 M136 142 L142 156" stroke="#ffb703" stroke-width="6" stroke-linecap="round"/>'
        )
    if kind == "panda":
        return (
            '<ellipse cx="120" cy="118" rx="38" ry="32" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
            '<circle cx="92" cy="86" r="14" fill="#222"/><circle cx="148" cy="86" r="14" fill="#222"/>'
            '<circle cx="120" cy="96" r="28" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
            '<ellipse cx="108" cy="92" rx="9" ry="12" fill="#222" transform="rotate(-18 108 92)"/>'
            '<ellipse cx="132" cy="92" rx="9" ry="12" fill="#222" transform="rotate(18 132 92)"/>'
            '<circle cx="110" cy="90" r="3" fill="#ffffff"/><circle cx="130" cy="90" r="3" fill="#ffffff"/>'
            '<ellipse cx="120" cy="104" rx="7" ry="5" fill="#222"/>'
            '<ellipse cx="86" cy="122" rx="14" ry="10" fill="#222" transform="rotate(24 86 122)"/><ellipse cx="154" cy="122" rx="14" ry="10" fill="#222" transform="rotate(-24 154 122)"/>'
        )
    if kind == "koala":
        return (
            '<ellipse cx="120" cy="118" rx="36" ry="30" fill="#a8b2b8"/>'
            '<circle cx="86" cy="88" r="20" fill="#a8b2b8"/><circle cx="154" cy="88" r="20" fill="#a8b2b8"/>'
            '<circle cx="86" cy="88" r="12" fill="#ffffff"/><circle cx="154" cy="88" r="12" fill="#ffffff"/>'
            '<circle cx="120" cy="94" r="26" fill="#c2ccd1"/>'
            '<ellipse cx="120" cy="98" rx="9" ry="13" fill="#5d6b7a"/>'
            '<circle cx="108" cy="88" r="3" fill="#222"/><circle cx="132" cy="88" r="3" fill="#222"/>'
        )
    if kind == "whale":
        return (
            '<path d="M52 104 Q62 66 118 62 Q168 60 186 92 Q176 124 116 132 Q64 136 52 104 Z" fill="#5b8e7d"/>'
            '<path d="M186 92 L214 66 L208 100 L218 112 L188 114 Z" fill="#4a7a68"/>'
            '<path d="M72 116 Q116 128 164 112" stroke="#dff3ff" stroke-width="6" fill="none"/>'
            '<circle cx="82" cy="94" r="4" fill="#222"/>'
            '<path d="M76 76 Q72 60 82 54 M92 74 Q92 56 104 52 M108 78 Q112 62 124 60" stroke="#aee2ff" stroke-width="5" fill="none" stroke-linecap="round"/>'
            '<path d="M104 128 Q112 142 128 140 L120 128 Z" fill="#4a7a68"/>'
        )
    if kind == "elephant":
        return (
            '<ellipse cx="124" cy="106" rx="44" ry="32" fill="#9db4c0"/>'
            '<circle cx="88" cy="96" r="27" fill="#aebfd2"/>'
            '<ellipse cx="74" cy="100" rx="13" ry="20" fill="#8fa3b8"/>'
            '<path d="M92 108 Q84 134 100 142 Q112 146 114 136" stroke="#8fa3b8" stroke-width="12" fill="none" stroke-linecap="round"/>'
            '<path d="M102 118 L96 132 L106 124 Z" fill="#ffffff"/>'
            '<circle cx="84" cy="92" r="3.4" fill="#222"/>'
            '<rect x="96" y="132" width="11" height="24" fill="#8fa3b8"/><rect x="116" y="134" width="11" height="22" fill="#8fa3b8"/><rect x="140" y="132" width="11" height="24" fill="#8fa3b8"/>'
            '<path d="M166 100 Q178 116 172 132" stroke="#8fa3b8" stroke-width="6" fill="none"/>'
        )
    if kind == "wolf":
        return (
            '<ellipse cx="122" cy="112" rx="42" ry="27" fill="#6b7c8d"/>'
            '<polygon points="76,84 66,56 92,68" fill="#6b7c8d"/><polygon points="108,78 104,52 126,66" fill="#6b7c8d"/>'
            '<circle cx="80" cy="92" r="23" fill="#7d8a99"/>'
            '<path d="M62 98 Q76 108 90 102 L84 116 Q70 112 62 98 Z" fill="#aebfd2"/>'
            '<circle cx="76" cy="88" r="3.4" fill="#222"/>'
            '<path d="M162 104 Q186 100 190 82" stroke="#5d6b7a" stroke-width="12" fill="none" stroke-linecap="round"/>'
            '<rect x="94" y="132" width="10" height="24" fill="#5d6b7a"/><rect x="112" y="134" width="10" height="22" fill="#5d6b7a"/><rect x="136" y="132" width="10" height="24" fill="#5d6b7a"/>'
        )
    if kind == "goose":
        return (
            '<ellipse cx="124" cy="116" rx="40" ry="26" fill="#f7f3e8"/>'
            '<path d="M96 108 Q84 76 98 58" stroke="#f7f3e8" stroke-width="17" fill="none" stroke-linecap="round"/>'
            '<circle cx="102" cy="56" r="15" fill="#f7f3e8"/>'
            '<polygon points="88,54 104,50 96,64" fill="#ff9f45"/>'
            '<circle cx="100" cy="54" r="3" fill="#222"/>'
            '<path d="M112 110 Q140 96 158 112 Q138 128 112 118 Z" fill="#e8e3d9"/>'
            '<path d="M104 140 L100 154 M128 140 L130 154" stroke="#ff9f45" stroke-width="5"/>'
        )
    if kind == "swan":
        return (
            '<ellipse cx="124" cy="118" rx="42" ry="26" fill="#ffffff"/>'
            '<path d="M92 112 Q76 84 94 62 Q104 50 116 58" stroke="#ffffff" stroke-width="15" fill="none" stroke-linecap="round"/>'
            '<circle cx="112" cy="58" r="13" fill="#ffffff"/>'
            '<polygon points="100,56 116,54 106,66" fill="#ff9f45"/><circle cx="112" cy="56" r="2.6" fill="#222"/><circle cx="104" cy="50" r="4" fill="#222"/>'
            '<path d="M118 108 Q148 90 168 108 Q146 126 118 118 Z" fill="#eef3f8"/>'
            '<path d="M104 142 L100 154 M140 142 L144 154" stroke="#ff9f45" stroke-width="5"/>'
        )
    if kind == "hen":
        return (
            '<ellipse cx="120" cy="112" rx="36" ry="30" fill="#f7e8c9"/>'
            '<circle cx="120" cy="80" r="20" fill="#f7e8c9"/>'
            '<circle cx="106" cy="54" r="8" fill="#e63946"/><circle cx="120" cy="48" r="9" fill="#e63946"/><circle cx="134" cy="54" r="8" fill="#e63946"/>'
            '<polygon points="112,82 128,82 120,94" fill="#ff9f45"/>'
            '<path d="M150 96 Q176 84 172 64 Q156 70 148 84 Z" fill="#e8d5a8"/>'
            '<ellipse cx="120" cy="148" rx="42" ry="13" fill="#d9a05b"/>'
            '<ellipse cx="106" cy="142" rx="10" ry="8" fill="#ffffff"/><ellipse cx="126" cy="144" rx="10" ry="8" fill="#ffffff"/>'
        )
    if kind == "kangaroo":
        return (
            '<path d="M128 128 Q162 140 184 124" stroke="#c68b59" stroke-width="13" fill="none" stroke-linecap="round"/>'
            '<ellipse cx="112" cy="110" rx="30" ry="36" fill="#c68b59"/>'
            '<ellipse cx="108" cy="118" rx="16" ry="20" fill="#f2e3c9"/>'
            '<ellipse cx="108" cy="112" rx="8" ry="10" fill="#e8c07d"/>'
            '<circle cx="108" cy="100" r="8" fill="#d9a05b"/><circle cx="105" cy="99" r="1.8" fill="#333"/>'
            '<circle cx="104" cy="68" r="17" fill="#c68b59"/>'
            '<polygon points="92,58 88,36 102,48" fill="#c68b59"/><polygon points="118,54 124,32 132,50" fill="#c68b59"/>'
            '<ellipse cx="96" cy="72" rx="8" ry="6" fill="#a9714b"/>'
            '<circle cx="100" cy="66" r="2.6" fill="#333"/>'
            '<path d="M96 92 Q88 104 96 112 M118 92 Q126 104 118 112" stroke="#a9714b" stroke-width="7" fill="none"/>'
            '<path d="M92 144 L82 156 L104 156 L108 146 M126 144 L134 156 L114 156 L112 146" fill="#a9714b"/>'
        )
    if kind == "parrot":
        return (
            '<path d="M126 116 Q138 150 154 162 L142 166 Q122 146 118 122 Z" fill="#2273a8"/>'
            '<ellipse cx="114" cy="104" rx="24" ry="32" fill="#e63946"/>'
            '<circle cx="112" cy="72" r="20" fill="#e63946"/>'
            '<path d="M96 60 Q88 44 98 36 Q108 48 106 62 Z" fill="#ffd93d"/>'
            '<path d="M96 74 Q84 84 94 96 Q104 90 102 78 Z" fill="#f7f3e8"/>'
            '<circle cx="108" cy="70" r="3.2" fill="#222"/>'
            '<path d="M102 110 Q114 122 126 110" stroke="#ffd93d" stroke-width="5" fill="none"/>'
        )
    if kind == "frog":
        return (
            '<ellipse cx="120" cy="116" rx="38" ry="28" fill="#58b368"/>'
            '<ellipse cx="120" cy="124" rx="22" ry="16" fill="#d9f2c2"/>'
            '<circle cx="96" cy="86" r="13" fill="#58b368"/><circle cx="144" cy="86" r="13" fill="#58b368"/>'
            '<circle cx="96" cy="84" r="7" fill="#ffffff"/><circle cx="144" cy="84" r="7" fill="#ffffff"/>'
            '<circle cx="96" cy="84" r="3.4" fill="#222"/><circle cx="144" cy="84" r="3.4" fill="#222"/>'
            '<path d="M96 112 Q120 126 144 112" stroke="#2f7a3e" stroke-width="4" fill="none"/>'
            '<path d="M78 132 Q66 144 78 152 M162 132 Q174 144 162 152" stroke="#3e9b4f" stroke-width="8" fill="none"/>'
        )
    if kind == "fish":
        return (
            '<ellipse cx="108" cy="104" rx="44" ry="27" fill="#4a90d9"/>'
            '<path d="M148 104 L182 78 L176 104 L182 130 Z" fill="#357abd"/>'
            '<path d="M104 84 Q118 64 136 80 Q124 92 104 84 Z" fill="#357abd"/>'
            '<path d="M96 86 Q88 104 96 122" stroke="#357abd" stroke-width="4" fill="none"/>'
            '<circle cx="82" cy="100" r="4" fill="#222"/>'
            '<path d="M66 112 Q76 118 84 112" stroke="#174f9e" stroke-width="3" fill="none"/>'
            '<circle cx="60" cy="84" r="5" fill="none" stroke="#aee2ff" stroke-width="3"/><circle cx="44" cy="74" r="4" fill="none" stroke="#aee2ff" stroke-width="3"/>'
        )
    if kind == "whale":
        return (
            '<path d="M52 104 Q62 66 118 62 Q168 60 186 92 Q176 124 116 132 Q64 136 52 104 Z" fill="#5b8e7d"/>'
            '<path d="M186 92 L214 66 L208 100 L218 112 L188 114 Z" fill="#4a7a68"/>'
            '<path d="M72 116 Q116 128 164 112" stroke="#dff3ff" stroke-width="6" fill="none"/>'
            '<circle cx="82" cy="94" r="4" fill="#222"/>'
            '<path d="M76 76 Q72 60 82 54 M92 74 Q92 56 104 52 M108 78 Q112 62 124 60" stroke="#aee2ff" stroke-width="5" fill="none" stroke-linecap="round"/>'
            '<path d="M104 128 Q112 142 128 140 L120 128 Z" fill="#4a7a68"/>'
        )
    if kind == "elephant":
        return (
            '<ellipse cx="124" cy="106" rx="44" ry="32" fill="#9db4c0"/>'
            '<circle cx="88" cy="96" r="27" fill="#aebfd2"/>'
            '<ellipse cx="74" cy="100" rx="13" ry="20" fill="#8fa3b8"/>'
            '<path d="M92 108 Q84 134 100 142 Q112 146 114 136" stroke="#8fa3b8" stroke-width="12" fill="none" stroke-linecap="round"/>'
            '<path d="M102 118 L96 132 L106 124 Z" fill="#ffffff"/>'
            '<circle cx="84" cy="92" r="3.4" fill="#222"/>'
            '<rect x="96" y="132" width="11" height="24" fill="#8fa3b8"/><rect x="116" y="134" width="11" height="22" fill="#8fa3b8"/><rect x="140" y="132" width="11" height="24" fill="#8fa3b8"/>'
            '<path d="M166 100 Q178 116 172 132" stroke="#8fa3b8" stroke-width="6" fill="none"/>'
        )
    if kind == "wolf":
        return (
            '<ellipse cx="122" cy="112" rx="42" ry="27" fill="#6b7c8d"/>'
            '<polygon points="76,84 66,56 92,68" fill="#6b7c8d"/><polygon points="108,78 104,52 126,66" fill="#6b7c8d"/>'
            '<circle cx="80" cy="92" r="23" fill="#7d8a99"/>'
            '<path d="M62 98 Q76 108 90 102 L84 116 Q70 112 62 98 Z" fill="#aebfd2"/>'
            '<circle cx="76" cy="88" r="3.4" fill="#222"/>'
            '<path d="M162 104 Q186 100 190 82" stroke="#5d6b7a" stroke-width="12" fill="none" stroke-linecap="round"/>'
            '<rect x="94" y="132" width="10" height="24" fill="#5d6b7a"/><rect x="112" y="134" width="10" height="22" fill="#5d6b7a"/><rect x="136" y="132" width="10" height="24" fill="#5d6b7a"/>'
        )
    if kind == "goose":
        return (
            '<ellipse cx="124" cy="116" rx="40" ry="26" fill="#f7f3e8"/>'
            '<path d="M96 108 Q84 76 98 58" stroke="#f7f3e8" stroke-width="17" fill="none" stroke-linecap="round"/>'
            '<circle cx="102" cy="56" r="15" fill="#f7f3e8"/>'
            '<polygon points="88,54 104,50 96,64" fill="#ff9f45"/>'
            '<circle cx="100" cy="54" r="3" fill="#222"/>'
            '<path d="M112 110 Q140 96 158 112 Q138 128 112 118 Z" fill="#e8e3d9"/>'
            '<path d="M104 140 L100 154 M128 140 L130 154" stroke="#ff9f45" stroke-width="5"/>'
        )
    if kind == "swan":
        return (
            '<ellipse cx="124" cy="118" rx="42" ry="26" fill="#ffffff"/>'
            '<path d="M92 112 Q76 84 94 62 Q104 50 116 58" stroke="#ffffff" stroke-width="15" fill="none" stroke-linecap="round"/>'
            '<circle cx="112" cy="58" r="13" fill="#ffffff"/>'
            '<polygon points="100,56 116,54 106,66" fill="#ff9f45"/><circle cx="112" cy="56" r="2.6" fill="#222"/><circle cx="104" cy="50" r="4" fill="#222"/>'
            '<path d="M118 108 Q148 90 168 108 Q146 126 118 118 Z" fill="#eef3f8"/>'
            '<path d="M104 142 L100 154 M140 142 L144 154" stroke="#ff9f45" stroke-width="5"/>'
        )
    if kind == "hen":
        return (
            '<ellipse cx="120" cy="112" rx="36" ry="30" fill="#f7e8c9"/>'
            '<circle cx="120" cy="80" r="20" fill="#f7e8c9"/>'
            '<circle cx="106" cy="54" r="8" fill="#e63946"/><circle cx="120" cy="48" r="9" fill="#e63946"/><circle cx="134" cy="54" r="8" fill="#e63946"/>'
            '<polygon points="112,82 128,82 120,94" fill="#ff9f45"/>'
            '<path d="M150 96 Q176 84 172 64 Q156 70 148 84 Z" fill="#e8d5a8"/>'
            '<ellipse cx="120" cy="148" rx="42" ry="13" fill="#d9a05b"/>'
            '<ellipse cx="106" cy="142" rx="10" ry="8" fill="#ffffff"/><ellipse cx="126" cy="144" rx="10" ry="8" fill="#ffffff"/>'
        )
    if kind == "kangaroo":
        return (
            '<path d="M128 128 Q162 140 184 124" stroke="#c68b59" stroke-width="13" fill="none" stroke-linecap="round"/>'
            '<ellipse cx="112" cy="110" rx="30" ry="36" fill="#c68b59"/>'
            '<ellipse cx="108" cy="118" rx="16" ry="20" fill="#f2e3c9"/>'
            '<ellipse cx="108" cy="112" rx="8" ry="10" fill="#e8c07d"/>'
            '<circle cx="108" cy="100" r="8" fill="#d9a05b"/><circle cx="105" cy="99" r="1.8" fill="#333"/>'
            '<circle cx="104" cy="68" r="17" fill="#c68b59"/>'
            '<polygon points="92,58 88,36 102,48" fill="#c68b59"/><polygon points="118,54 124,32 132,50" fill="#c68b59"/>'
            '<ellipse cx="96" cy="72" rx="8" ry="6" fill="#a9714b"/>'
            '<circle cx="100" cy="66" r="2.6" fill="#333"/>'
            '<path d="M96 92 Q88 104 96 112 M118 92 Q126 104 118 112" stroke="#a9714b" stroke-width="7" fill="none"/>'
            '<path d="M92 144 L82 156 L104 156 L108 146 M126 144 L134 156 L114 156 L112 146" fill="#a9714b"/>'
        )
    if kind == "parrot":
        return (
            '<path d="M126 116 Q138 150 154 162 L142 166 Q122 146 118 122 Z" fill="#2273a8"/>'
            '<ellipse cx="114" cy="104" rx="24" ry="32" fill="#e63946"/>'
            '<circle cx="112" cy="72" r="20" fill="#e63946"/>'
            '<path d="M96 60 Q88 44 98 36 Q108 48 106 62 Z" fill="#ffd93d"/>'
            '<path d="M96 74 Q84 84 94 96 Q104 90 102 78 Z" fill="#f7f3e8"/>'
            '<circle cx="108" cy="70" r="3.2" fill="#222"/>'
            '<path d="M102 110 Q114 122 126 110" stroke="#ffd93d" stroke-width="5" fill="none"/>'
        )
    if kind == "frog":
        return (
            '<ellipse cx="120" cy="116" rx="38" ry="28" fill="#58b368"/>'
            '<ellipse cx="120" cy="124" rx="22" ry="16" fill="#d9f2c2"/>'
            '<circle cx="96" cy="86" r="13" fill="#58b368"/><circle cx="144" cy="86" r="13" fill="#58b368"/>'
            '<circle cx="96" cy="84" r="7" fill="#ffffff"/><circle cx="144" cy="84" r="7" fill="#ffffff"/>'
            '<circle cx="96" cy="84" r="3.4" fill="#222"/><circle cx="144" cy="84" r="3.4" fill="#222"/>'
            '<path d="M96 112 Q120 126 144 112" stroke="#2f7a3e" stroke-width="4" fill="none"/>'
            '<path d="M78 132 Q66 144 78 152 M162 132 Q174 144 162 152" stroke="#3e9b4f" stroke-width="8" fill="none"/>'
        )
    if kind == "fish":
        return (
            '<ellipse cx="108" cy="104" rx="44" ry="27" fill="#4a90d9"/>'
            '<path d="M148 104 L182 78 L176 104 L182 130 Z" fill="#357abd"/>'
            '<path d="M104 84 Q118 64 136 80 Q124 92 104 84 Z" fill="#357abd"/>'
            '<path d="M96 86 Q88 104 96 122" stroke="#357abd" stroke-width="4" fill="none"/>'
            '<circle cx="82" cy="100" r="4" fill="#222"/>'
            '<path d="M66 112 Q76 118 84 112" stroke="#174f9e" stroke-width="3" fill="none"/>'
            '<circle cx="60" cy="84" r="5" fill="none" stroke="#aee2ff" stroke-width="3"/><circle cx="44" cy="74" r="4" fill="none" stroke="#aee2ff" stroke-width="3"/>'
        )
    if kind == "ant":
        return (
            '<ellipse cx="88" cy="112" rx="24" ry="18" fill="#8a3324"/>'
            '<ellipse cx="120" cy="110" rx="17" ry="14" fill="#a0402a"/>'
            '<circle cx="148" cy="104" r="16" fill="#8a3324"/>'
            '<path d="M142 92 Q136 72 122 64 M154 92 Q160 72 174 64" stroke="#5a2418" stroke-width="4" fill="none"/>'
            '<circle cx="120" cy="62" r="4" fill="#5a2418"/><circle cx="176" cy="62" r="4" fill="#5a2418"/>'
            '<path d="M88 126 L76 144 M104 130 L100 150 M120 128 L122 148 M140 126 L152 144" stroke="#5a2418" stroke-width="5" stroke-linecap="round"/>'
            '<circle cx="152" cy="102" r="3" fill="#222"/>'
        )
    if kind == "camel":
        return (
            '<path d="M84 108 Q92 76 112 78 Q124 62 140 76 Q156 62 166 84 L168 112 L84 112 Z" fill="#d9a05b"/>'
            '<ellipse cx="126" cy="118" rx="46" ry="26" fill="#d9a05b"/>'
            '<path d="M84 108 Q70 84 76 66" stroke="#d9a05b" stroke-width="17" fill="none" stroke-linecap="round"/>'
            '<ellipse cx="78" cy="62" rx="17" ry="12" fill="#d9a05b"/>'
            '<circle cx="72" cy="60" r="3" fill="#333"/>'
            '<path d="M64 66 Q60 74 68 76" stroke="#8a5a33" stroke-width="3" fill="none"/>'
            '<rect x="96" y="138" width="11" height="22" fill="#b98a44"/><rect x="116" y="140" width="11" height="20" fill="#b98a44"/><rect x="144" y="138" width="11" height="22" fill="#b98a44"/>'
            '<path d="M170 108 Q182 122 178 138" stroke="#b98a44" stroke-width="7" fill="none"/>'
        )
    if kind == "crow":
        return (
            '<ellipse cx="120" cy="108" rx="38" ry="28" fill="#222228"/>'
            '<circle cx="88" cy="90" r="20" fill="#2b2b33"/>'
            '<path d="M70 88 L44 98 L72 106 Z" fill="#111114"/>'
            '<path d="M112 100 Q140 88 158 104 Q136 120 112 112 Z" fill="#333340"/>'
            '<path d="M156 104 L190 92 L186 118 L194 128 L160 124 Z" fill="#222228"/>'
            '<circle cx="84" cy="88" r="3.4" fill="#ffffff"/>'
            '<path d="M104 134 L100 150 M132 134 L136 150" stroke="#ffb703" stroke-width="5"/>'
        )
    if kind == "gorilla":
        return (
            '<ellipse cx="120" cy="114" rx="40" ry="32" fill="#4a4038"/>'
            '<ellipse cx="120" cy="118" rx="24" ry="20" fill="#6b5d4f"/>'
            '<circle cx="120" cy="84" r="24" fill="#5d5347"/>'
            '<path d="M100 78 Q120 68 140 78 L140 88 Q120 80 100 88 Z" fill="#3a342c"/>'
            '<circle cx="111" cy="88" r="3.4" fill="#222"/><circle cx="129" cy="88" r="3.4" fill="#222"/>'
            '<ellipse cx="120" cy="102" rx="11" ry="8" fill="#8a7a68"/>'
            '<path d="M96 138 Q84 152 96 160 L112 160 L114 142 Z M144 138 Q156 152 144 160 L128 160 L126 142 Z" fill="#3a342c"/>'
        )
    if kind == "hamster":
        return (
            '<ellipse cx="120" cy="114" rx="36" ry="30" fill="#f4a259"/>'
            '<circle cx="94" cy="88" r="11" fill="#f4a259"/><circle cx="146" cy="88" r="11" fill="#f4a259"/>'
            '<circle cx="94" cy="88" r="6" fill="#ffb3c1"/><circle cx="146" cy="88" r="6" fill="#ffb3c1"/>'
            '<circle cx="120" cy="100" r="27" fill="#f7c189"/>'
            '<ellipse cx="104" cy="108" rx="11" ry="9" fill="#ffe3c2"/><ellipse cx="136" cy="108" rx="11" ry="9" fill="#ffe3c2"/>'
            '<circle cx="110" cy="94" r="3.2" fill="#333"/><circle cx="130" cy="94" r="3.2" fill="#333"/>'
            '<ellipse cx="120" cy="104" rx="5" ry="3.6" fill="#e07a9a"/>'
            '<rect x="116" y="110" width="8" height="7" fill="#ffffff"/>'
        )
    if kind == "ox":
        return (
            '<ellipse cx="122" cy="112" rx="42" ry="28" fill="#7a4a2b"/>'
            '<circle cx="86" cy="94" r="25" fill="#8a5a33"/>'
            '<path d="M68 80 Q52 66 60 50 M104 80 Q120 66 112 50" stroke="#e8dcc3" stroke-width="7" fill="none" stroke-linecap="round"/>'
            '<ellipse cx="74" cy="108" rx="15" ry="12" fill="#c9a189"/>'
            '<circle cx="68" cy="106" r="3" fill="#333"/><circle cx="80" cy="106" r="3" fill="#333"/>'
            '<circle cx="74" cy="116" r="9" fill="none" stroke="#d9a400" stroke-width="3.4"/>'
            '<circle cx="80" cy="90" r="3.2" fill="#333"/>'
            '<path d="M162 104 Q178 116 172 134" stroke="#6e4525" stroke-width="7" fill="none"/>'
            '<rect x="98" y="134" width="11" height="22" fill="#6e4525"/><rect x="118" y="136" width="11" height="20" fill="#6e4525"/><rect x="142" y="134" width="11" height="22" fill="#6e4525"/>'
        )
    if kind == "turtle":
        return (
            '<ellipse cx="118" cy="110" rx="46" ry="34" fill="#5da85f"/>'
            '<ellipse cx="118" cy="104" rx="34" ry="25" fill="#7ec850"/>'
            '<path d="M118 82 L118 128 M92 92 L144 92 M88 112 L148 112 M104 84 L98 126 M132 84 L138 126" stroke="#3e7a3e" stroke-width="4"/>'
            '<circle cx="164" cy="102" r="15" fill="#8fd14f"/>'
            '<circle cx="168" cy="100" r="3" fill="#333"/>'
            '<path d="M176 108 Q186 112 180 118" stroke="#3e7a3e" stroke-width="3" fill="none"/>'
            '<path d="M86 134 Q80 148 92 150 L104 142 Z M148 134 Q156 146 146 150 L136 142 Z" fill="#8fd14f"/>'
        )
    if kind == "leopard":
        return (
            '<path d="M164 104 Q194 108 202 130 Q204 142 196 148" stroke="#d9a441" stroke-width="13" fill="none" stroke-linecap="round"/>'
            '<path d="M184 112 l9 5 M194 126 l7 7" stroke="#5d3a1a" stroke-width="4.5"/>'
            '<ellipse cx="150" cy="118" rx="18" ry="26" fill="#d9a441" transform="rotate(12 150 118)"/>'
            '<path d="M92 80 Q128 68 158 88 Q172 102 164 122 Q154 142 124 145 L98 145 Q78 140 76 118 Q76 94 92 80 Z" fill="#e8b04b"/>'
            '<path d="M88 126 Q122 138 154 124 Q148 142 118 145 Q94 143 88 126 Z" fill="#f7e3b0"/>'
            '<path d="M90 124 L88 150 L104 150 L106 126 Z" fill="#e8b04b"/><ellipse cx="96" cy="152" rx="11" ry="5.5" fill="#d9a441"/>'
            '<path d="M108 126 L110 150 L124 150 L122 128 Z" fill="#d9a441"/><ellipse cx="117" cy="152" rx="11" ry="5.5" fill="#c98f3a"/>'
            '<path d="M140 128 L142 150 L156 150 L154 124 Z" fill="#d9a441"/><ellipse cx="149" cy="152" rx="11" ry="5.5" fill="#c98f3a"/>'
            '<path d="M98 62 Q78 52 64 66 Q50 80 56 96 Q62 110 78 110 L94 104 Q102 92 98 78 Q104 68 98 62 Z" fill="#e8b04b"/>'
            '<circle cx="88" cy="64" r="8" fill="#e8b04b"/><circle cx="88" cy="64" r="4" fill="#f2a65a"/>'
            '<ellipse cx="62" cy="96" rx="13" ry="9" fill="#f7e3b0" transform="rotate(-8 62 96)"/>'
            '<path d="M50 94 Q56 88 64 92 L62 100 Q56 103 50 100 Z" fill="#c45a41"/>'
            '<path d="M54 104 Q62 110 72 106" stroke="#8a5a33" stroke-width="2.8" fill="none"/>'
            '<ellipse cx="70" cy="84" rx="5" ry="6" fill="#d9822b"/><circle cx="70" cy="84" r="2.6" fill="#222"/>'
            '<path d="M62 76 Q70 71 79 76" stroke="#8a5a33" stroke-width="2.6" fill="none"/>'
            '<path d="M54 100 L40 96 M56 106 L44 107" stroke="#c9b489" stroke-width="2"/>'
            '<circle cx="60" cy="98" r="1.4" fill="#8a5a33"/><circle cx="66" cy="102" r="1.4" fill="#8a5a33"/>'
            '<ellipse cx="100" cy="100" rx="7" ry="6" fill="none" stroke="#5d3a1a" stroke-width="3" stroke-dasharray="6 4" transform="rotate(-14 100 100)"/>'
            '<ellipse cx="122" cy="93" rx="7.5" ry="6.4" fill="none" stroke="#5d3a1a" stroke-width="3" stroke-dasharray="7 4" transform="rotate(10 122 93)"/>'
            '<ellipse cx="142" cy="105" rx="7" ry="6" fill="none" stroke="#5d3a1a" stroke-width="3" stroke-dasharray="6 4" transform="rotate(-8 142 105)"/>'
            '<ellipse cx="110" cy="119" rx="6.4" ry="5.4" fill="none" stroke="#5d3a1a" stroke-width="2.8" stroke-dasharray="6 4"/>'
            '<ellipse cx="133" cy="126" rx="6.4" ry="5.4" fill="none" stroke="#5d3a1a" stroke-width="2.8" stroke-dasharray="6 4" transform="rotate(14 133 126)"/>'
            '<ellipse cx="153" cy="116" rx="6" ry="5.2" fill="none" stroke="#5d3a1a" stroke-width="2.8" stroke-dasharray="6 4"/>'
        )
    if kind == "cheetah":
        return (
            '<path d="M162 104 Q194 110 204 134 Q208 144 202 152" stroke="#f2c14e" stroke-width="8" fill="none" stroke-linecap="round"/>'
            '<path d="M190 122 l9 5 M198 136 l6 7" stroke="#222" stroke-width="4.4"/>'
            '<circle cx="203" cy="154" r="8" fill="#fdf6e0"/>'
            '<path d="M150 118 L178 140 L168 150 L136 128 Z" fill="#e8b04b"/>'
            '<path d="M142 124 L176 144 L168 152 L132 132 Z" fill="#d9a441"/>'
            '<path d="M80 94 Q118 76 154 92 Q166 104 156 120 Q122 132 90 124 Q74 116 80 94 Z" fill="#f2c14e"/>'
            '<path d="M94 120 Q122 132 150 118 Q142 136 112 136 Q94 132 94 120 Z" fill="#fdf6e0"/>'
            '<path d="M96 122 L76 142 L88 150 L104 130 Z" fill="#e8b04b"/>'
            '<path d="M110 124 L98 150 L112 154 L122 130 Z" fill="#d9a441"/>'
            '<ellipse cx="84" cy="152" rx="10" ry="5" fill="#e8b04b" transform="rotate(-18 84 152)"/>'
            '<ellipse cx="114" cy="156" rx="10" ry="5" fill="#d9a441" transform="rotate(-12 114 156)"/>'
            '<path d="M70 78 Q64 66 76 60 Q90 56 96 70 Q98 84 90 94 L76 102 Q62 100 60 88 Q62 80 70 78 Z" fill="#f2c14e"/>'
            '<circle cx="88" cy="64" r="5.5" fill="#d9a441"/><circle cx="68" cy="68" r="6" fill="#f2c14e"/><circle cx="68" cy="68" r="3" fill="#8a5a33"/>'
            '<ellipse cx="62" cy="94" rx="10" ry="7" fill="#fdf6e0" transform="rotate(-10 62 94)"/>'
            '<ellipse cx="54" cy="92" rx="4" ry="3.2" fill="#8a5a33"/>'
            '<path d="M56 100 Q64 106 74 102" stroke="#8a5a33" stroke-width="2.6" fill="none"/>'
            '<ellipse cx="72" cy="84" rx="4.4" ry="5.4" fill="#d9822b"/><circle cx="72" cy="84" r="2.4" fill="#222"/>'
            '<path d="M70 88 Q66 98 70 104" stroke="#222" stroke-width="3.6" fill="none" stroke-linecap="round"/>'
            '<path d="M84 86 Q86 96 80 104" stroke="#222" stroke-width="2.8" fill="none" stroke-linecap="round"/>'
            '<circle cx="94" cy="100" r="3.2" fill="#5d3a1a"/><circle cx="110" cy="94" r="3.6" fill="#5d3a1a"/><circle cx="126" cy="102" r="3.2" fill="#5d3a1a"/>'
            '<circle cx="102" cy="114" r="3.2" fill="#5d3a1a"/><circle cx="120" cy="116" r="3.6" fill="#5d3a1a"/><circle cx="140" cy="108" r="3.2" fill="#5d3a1a"/>'
            '<circle cx="86" cy="110" r="2.8" fill="#5d3a1a"/><circle cx="150" cy="118" r="3" fill="#5d3a1a"/>'
        )
    if kind == "lion":
        return (
            '<circle cx="120" cy="100" r="46" fill="#b3541e"/>'
            '<circle cx="120" cy="100" r="34" fill="#d9822b"/>'
            '<circle cx="120" cy="100" r="26" fill="#f2c14e"/>'
            '<circle cx="109" cy="96" r="3.4" fill="#333"/><circle cx="131" cy="96" r="3.4" fill="#333"/>'
            '<ellipse cx="120" cy="108" rx="8" ry="6" fill="#8a4b1d"/>'
            '<path d="M120 112 L120 120 M112 120 Q120 126 128 120" stroke="#8a4b1d" stroke-width="3" fill="none"/>'
            '<path d="M92 138 Q120 152 148 138 L144 152 Q120 162 96 152 Z" fill="#d9822b"/>'
        )
    if kind == "peacock":
        return (
            '<ellipse cx="120" cy="104" rx="52" ry="46" fill="#2273a8" opacity="0.9"/>'
            '<ellipse cx="120" cy="104" rx="40" ry="35" fill="#4fb3bf"/>'
            '<circle cx="88" cy="84" r="9" fill="#2273a8"/><circle cx="120" cy="72" r="9" fill="#2273a8"/><circle cx="152" cy="84" r="9" fill="#2273a8"/>'
            '<circle cx="88" cy="84" r="4.5" fill="#58b368"/><circle cx="120" cy="72" r="4.5" fill="#58b368"/><circle cx="152" cy="84" r="4.5" fill="#58b368"/>'
            '<ellipse cx="120" cy="118" rx="17" ry="24" fill="#174f9e"/>'
            '<circle cx="120" cy="96" r="14" fill="#2273a8"/>'
            '<path d="M112 84 Q108 70 102 66 M128 84 Q132 70 138 66" stroke="#2273a8" stroke-width="4" fill="none"/>'
            '<circle cx="101" cy="64" r="4" fill="#ffd93d"/><circle cx="139" cy="64" r="4" fill="#ffd93d"/>'
            '<circle cx="115" cy="94" r="2.6" fill="#222"/><circle cx="125" cy="94" r="2.6" fill="#222"/>'
            '<polygon points="116,100 124,100 120,108" fill="#ffb703"/>'
        )
    if kind == "dolphin":
        return (
            '<path d="M70 124 Q76 84 122 70 Q166 58 186 84 Q170 118 118 130 Q84 138 70 124 Z" fill="#7fb3d5"/>'
            '<path d="M122 70 Q132 48 152 58 Q146 76 130 80 Z" fill="#5b9bc4"/>'
            '<path d="M186 84 L208 68 L202 94 L212 104 L188 106 Z" fill="#5b9bc4"/>'
            '<path d="M104 126 Q112 142 130 140 L122 128 Z" fill="#5b9bc4"/>'
            '<circle cx="166" cy="88" r="4" fill="#222"/>'
            '<path d="M176 92 Q186 98 180 106" stroke="#357abd" stroke-width="3" fill="none"/>'
            '<path d="M56 140 Q72 130 88 140 M150 144 Q166 134 182 144" stroke="#4a90d9" stroke-width="5" fill="none"/>'
        )
    if kind == "shark":
        return (
            '<path d="M52 108 Q90 72 142 84 Q182 94 196 108 Q182 128 140 136 Q88 144 52 108 Z" fill="#7d8597"/>'
            '<path d="M124 84 Q132 58 154 62 Q150 82 136 90 Z" fill="#5d6b7a"/>'
            '<path d="M196 108 L220 84 L216 116 L224 128 L198 124 Z" fill="#5d6b7a"/>'
            '<path d="M84 132 Q96 148 116 144 L108 130 Z" fill="#5d6b7a"/>'
            '<path d="M64 112 Q120 98 184 108 Q120 124 64 112 Z" fill="#eef3f8"/>'
            '<circle cx="84" cy="102" r="4" fill="#222"/>'
            '<path d="M70 114 L86 114 L78 122 Z" fill="#ffffff"/>'
        )
    body, ears, face, extra, mark = ANIMALS.get(
        kind, ("#c68b59", "round", "snout", "legs", "")
    )
    parts = []
    if mark == "longtail" or extra == "longtail":
        parts.append(
            '<path d="M88 112 Q118 104 126 82" stroke="#00000022" stroke-width="0" fill="none"/>'
        )
    # 꼬리
    if extra in (
        "longtail",
        "bushtail",
        "curlytail",
        "tufttail",
        "wagtail",
        "ringtail",
    ):
        parts.append(
            f'<path d="M86 108 Q112 100 118 76" stroke="{body}" stroke-width="9" fill="none" stroke-linecap="round"/>'
        )
    if extra == "shell":
        parts.append(
            '<ellipse cx="106" cy="104" rx="24" ry="20" fill="#8a5a33"/><path d="M92 96 Q106 86 120 96 M92 112 Q106 102 120 112" stroke="#6e4525" stroke-width="3" fill="none"/>'
        )
    if extra == "curved":
        parts.append(
            f'<path d="M70 128 Q92 104 118 118 Q140 130 158 116" stroke="{body}" stroke-width="16" fill="none" stroke-linecap="round"/>'
        )
        parts.append(
            '<circle cx="158" cy="112" r="11" fill="#e07a5f"/><circle cx="162" cy="110" r="2" fill="#333"/>'
        )
    elif extra == "flippers" or extra == "fin" or extra == "fluke":
        parts.append(
            f'<path d="M60 118 Q120 136 176 116 L168 132 Q120 146 70 130 Z" fill="{body}"/>'
        )
        if extra == "fluke":
            parts.append(
                f'<path d="M176 116 L196 98 L190 124 Z M176 116 L198 122 L184 132 Z" fill="{body}"/>'
            )
            parts.append(
                '<path d="M104 92 Q120 74 136 92" stroke="#dff3ff" stroke-width="3" fill="none"/>'
            )
        if extra == "fin":
            parts.append(
                f'<path d="M112 102 Q122 78 142 94 Q126 108 112 102 Z" fill="{body}"/>'
            )
    else:
        # 몸통
        parts.append(f'<ellipse cx="118" cy="112" rx="44" ry="30" fill="{body}"/>')
        if mark == "spots" or extra in ("spots", "bellypatch"):
            parts.append(
                '<circle cx="104" cy="104" r="7" fill="#00000033"/><circle cx="128" cy="118" r="6" fill="#00000033"/><circle cx="140" cy="102" r="5" fill="#00000033"/>'
            )
        if mark == "bellypatch":
            parts.append('<ellipse cx="110" cy="118" rx="20" ry="16" fill="#ffffff"/>')
        if mark == "spikes":
            parts.append(
                '<polygon points="92,88 100,68 108,88" fill="#2f7a3d"/><polygon points="112,82 120,62 128,82" fill="#2f7a3d"/><polygon points="132,88 140,68 148,88" fill="#2f7a3d"/>'
            )
        if mark == "stripes":
            parts.append(
                '<path d="M96 88 L100 118 M112 84 L116 116 M128 86 L130 114" stroke="#333" stroke-width="6" stroke-linecap="round"/>'
            )
        if mark == "wool":
            parts.append(
                '<circle cx="96" cy="96" r="12" fill="#ffffff"/><circle cx="118" cy="88" r="13" fill="#ffffff"/><circle cx="140" cy="96" r="12" fill="#ffffff"/>'
            )
        if mark == "spines":
            parts.append(
                '<path d="M84 96 L76 82 M100 86 L96 70 M118 84 L118 68 M136 88 L142 74" stroke="#5d4630" stroke-width="5" stroke-linecap="round"/>'
            )
        # 다리
        if extra == "legs8":
            parts.append(
                '<path d="M92 122 L74 140 M104 128 L94 148 M124 128 L132 148 M136 122 L154 140" stroke="#3a2e39" stroke-width="6" stroke-linecap="round"/>'
            )
        elif extra == "legs":
            parts.append(
                '<rect x="88" y="132" width="10" height="22" rx="4" fill="#00000033"/><rect x="106" y="134" width="10" height="20" rx="4" fill="#00000033"/><rect x="126" y="134" width="10" height="20" rx="4" fill="#00000033"/><rect x="142" y="132" width="10" height="22" rx="4" fill="#00000033"/>'
            )
        # 머리
        hx, hy, hr = 82, 92, 26
        if extra == "longneck" or mark == "longneck":
            parts.append(
                f'<rect x="72" y="66" width="18" height="52" rx="8" fill="{body}" transform="rotate(-18 81 92)"/>'
            )
            hx, hy, hr = 74, 62, 20
        if extra == "humps":
            parts.append(
                f'<path d="M96 88 Q108 68 122 88 Q136 68 148 88 L148 100 L96 100 Z" fill="{body}"/>'
            )
        if extra == "mane":
            parts.append(
                '<circle cx="82" cy="92" r="34" fill="#8a4b1d"/><circle cx="82" cy="92" r="25" fill="#f2c14e"/>'
            )
        parts.append(f'<circle cx="{hx}" cy="{hy}" r="{hr}" fill="{body}"/>')
        # 귀
        if ears == "round":
            parts.append(
                f'<circle cx="{hx - 16}" cy="{hy - 20}" r="9" fill="{body}"/><circle cx="{hx + 16}" cy="{hy - 20}" r="9" fill="{body}"/>'
            )
        elif ears == "pointy":
            parts.append(
                f'<polygon points="{hx - 18},{hy - 16} {hx - 8},{hy - 32} {hx - 2},{hy - 18}" fill="{body}"/><polygon points="{hx + 18},{hy - 16} {hx + 8},{hy - 32} {hx + 2},{hy - 18}" fill="{body}"/>'
            )
        elif ears == "long":
            parts.append(
                f'<ellipse cx="{hx - 14}" cy="{hy - 24}" rx="7" ry="18" fill="{body}" transform="rotate(-18 {hx - 14} {hy - 24})"/><ellipse cx="{hx + 14}" cy="{hy - 24}" rx="7" ry="18" fill="{body}" transform="rotate(18 {hx + 14} {hy - 24})"/>'
            )
        elif ears == "floppy":
            parts.append(
                f'<ellipse cx="{hx - 20}" cy="{hy - 4}" rx="8" ry="16" fill="#6e4525"/><ellipse cx="{hx + 20}" cy="{hy - 4}" rx="8" ry="16" fill="#6e4525"/>'
            )
        elif ears == "bigears":
            parts.append(
                f'<ellipse cx="{hx - 24}" cy="{hy - 2}" rx="13" ry="18" fill="{body}"/><ellipse cx="{hx + 24}" cy="{hy - 2}" rx="13" ry="18" fill="{body}"/>'
            )
        elif ears == "horns":
            parts.append(
                f'<path d="M{hx - 14} {hy - 18} Q{hx - 24} {hy - 34} {hx - 12} {hy - 38} M{hx + 14} {hy - 18} Q{hx + 24} {hy - 34} {hx + 12} {hy - 38}" stroke="#e8dcc3" stroke-width="5" fill="none" stroke-linecap="round"/>'
            )
        elif ears == "antlers":
            parts.append(
                f'<path d="M{hx - 10} {hy - 20} L{hx - 22} {hy - 38} M{hx - 16} {hy - 30} L{hx - 28} {hy - 32} M{hx + 10} {hy - 20} L{hx + 22} {hy - 38} M{hx + 16} {hy - 30} L{hx + 28} {hy - 32}" stroke="#8a5a33" stroke-width="5" stroke-linecap="round"/>'
            )
        elif ears == "ossicones":
            parts.append(
                f'<rect x="{hx - 8}" y="{hy - 36}" width="6" height="18" rx="3" fill="#c68b59"/><rect x="{hx + 3}" y="{hy - 36}" width="6" height="18" rx="3" fill="#c68b59"/>'
            )
        elif ears == "tufts":
            parts.append(
                f'<polygon points="{hx - 14},{hy - 18} {hx - 10},{hy - 36} {hx - 2},{hy - 20}" fill="{body}"/><polygon points="{hx + 14},{hy - 18} {hx + 10},{hy - 36} {hx + 2},{hy - 20}" fill="{body}"/>'
            )
        elif ears == "comb":
            parts.append(
                f'<circle cx="{hx - 8}" cy="{hy - 24}" r="7" fill="#e63946"/><circle cx="{hx}" cy="{hy - 28}" r="8" fill="#e63946"/><circle cx="{hx + 8}" cy="{hy - 24}" r="7" fill="#e63946"/>'
            )
        elif ears == "crest":
            parts.append(
                f'<path d="M{hx - 4} {hy - 22} L{hx - 6} {hy - 36} M{hx + 4} {hy - 22} L{hx + 6} {hy - 36}" stroke="#4fb3bf" stroke-width="4" stroke-linecap="round"/><circle cx="{hx - 6}" cy="{hy - 38}" r="4" fill="#2273a8"/><circle cx="{hx + 6}" cy="{hy - 38}" r="4" fill="#2273a8"/>'
            )
        elif ears == "antennae":
            parts.append(
                f'<path d="M{hx - 6} {hy - 20} Q{hx - 16} {hy - 36} {hx - 24} {hy - 38} M{hx + 6} {hy - 20} Q{hx + 16} {hy - 36} {hx + 24} {hy - 38}" stroke="#333" stroke-width="3" fill="none"/><circle cx="{hx - 24}" cy="{hy - 38}" r="4" fill="#333"/><circle cx="{hx + 24}" cy="{hy - 38}" r="4" fill="#333"/>'
            )
        # 얼굴
        if face == "snout":
            parts.append(
                f'<ellipse cx="{hx}" cy="{hy + 10}" rx="12" ry="9" fill="#ffffff" opacity="0.75"/><circle cx="{hx - 4}" cy="{hy + 9}" r="2.2" fill="#333"/><circle cx="{hx + 4}" cy="{hy + 9}" r="2.2" fill="#333"/>'
            )
        elif face == "beak":
            parts.append(
                f'<polygon points="{hx - 7},{hy + 4} {hx + 7},{hy + 4} {hx},{hy + 14}" fill="#ff9f45"/>'
            )
        elif face == "flatbeak":
            parts.append(
                f'<ellipse cx="{hx}" cy="{hy + 10}" rx="13" ry="7" fill="#ff9f45"/>'
            )
        elif face == "bigbeak":
            parts.append(
                f'<path d="M{hx - 6} {hy + 2} Q{hx + 14} {hy + 6} {hx + 4} {hy + 18} Q{hx - 8} {hy + 12} {hx - 6} {hy + 2} Z" fill="#f4d35e" stroke="#d9a400" stroke-width="2"/>'
            )
        elif face == "trunk":
            parts.append(
                f'<path d="M{hx} {hy + 8} Q{hx - 4} {hy + 34} {hx + 10} {hy + 40}" stroke="{body}" stroke-width="11" fill="none" stroke-linecap="round"/>'
            )
        elif face == "tongue":
            parts.append(
                f'<path d="M{hx + 6} {hy + 12} Q{hx + 20} {hy + 20} {hx + 30} {hy + 14}" stroke="#e63946" stroke-width="4" fill="none" stroke-linecap="round"/>'
            )
        elif face in ("patches", "mask", "darkface"):
            parts.append(
                f'<ellipse cx="{hx - 10}" cy="{hy + 2}" rx="9" ry="11" fill="#2b2b2b"/><ellipse cx="{hx + 10}" cy="{hy + 2}" rx="9" ry="11" fill="#2b2b2b"/>'
            )
        parts.append(
            f'<circle cx="{hx - 9}" cy="{hy - 2}" r="3" fill="#222"/><circle cx="{hx + 9}" cy="{hy - 2}" r="3" fill="#222"/>'
        )
        if face == "beak":
            pass
        if extra == "wings" or mark == "wings":
            parts.append(
                '<path d="M108 100 Q132 84 148 102 Q126 118 108 100 Z" fill="#00000026"/>'
            )
        if extra == "fan":
            for dx in (-28, -14, 0, 14, 28):
                parts.append(
                    f'<ellipse cx="{118 + dx}" cy="82" rx="12" ry="26" fill="#2273a8" opacity="0.85"/>'
                )
            for dx in (-20, 0, 20):
                parts.append(f'<circle cx="{118 + dx}" cy="78" r="5" fill="#4fb3bf"/>')
    if mark == "stripes" and kind in ("bee",):
        parts.append(
            '<path d="M104 88 L108 128 M122 86 L124 126" stroke="#333" stroke-width="8"/>'
        )
    if kind == "bee":
        parts.append(
            '<ellipse cx="128" cy="104" rx="16" ry="10" fill="#ffffff" opacity="0.65" transform="rotate(-24 128 104)"/>'
        )
        parts.append(
            '<ellipse cx="152" cy="96" rx="14" ry="9" fill="#ffffff" opacity="0.65" transform="rotate(24 152 96)"/>'
        )
    return "".join(parts)


# ── 과일 ──────────────────────────────────────────────


def fruit(word: str) -> str:
    leaf = '<path d="M122 74 Q136 60 148 66 Q140 82 124 82 Z" fill="#58b368"/><path d="M120 76 Q118 62 112 56" stroke="#6e4525" stroke-width="4" fill="none"/>'

    def round_fruit(color, rx=30, ry=32, dots="", crease=False):
        s = f'<ellipse cx="120" cy="112" rx="{rx}" ry="{ry}" fill="{color}"/>'
        if crease:
            s += f'<path d="M120 {112 - ry} Q108 112 120 {112 + ry}" stroke="#00000026" stroke-width="4" fill="none"/>'
        if dots:
            for dx, dy in [(-12, -8), (10, -2), (-4, 12), (14, 14)]:
                s += f'<circle cx="{120 + dx}" cy="{112 + dy}" r="3" fill="{dots}"/>'
        s += '<ellipse cx="106" cy="98" rx="10" ry="6" fill="#ffffff" opacity="0.5" transform="rotate(-24 106 98)"/>'
        return leaf + s

    if word == "apple":
        return round_fruit("#e63946")
    if word == "orange":
        return round_fruit("#ff8c42", dots="#e0701f")
    if word == "lemon":
        return (
            leaf
            + '<ellipse cx="120" cy="112" rx="36" ry="24" fill="#ffd93d" transform="rotate(-24 120 112)"/><ellipse cx="104" cy="104" rx="12" ry="6" fill="#ffffff" opacity="0.55" transform="rotate(-24 104 104)"/>'
        )
    if word == "pear":
        return (
            leaf
            + '<path d="M120 78 Q104 92 100 108 Q94 136 120 140 Q146 136 140 108 Q136 92 120 78 Z" fill="#b8d94e"/><circle cx="112" cy="118" r="3" fill="#8aa832"/>'
        )
    if word == "peach":
        return round_fruit("#ffb3a0", crease=True)
    if word == "plum":
        return round_fruit("#7b2d8b", 24, 26)
    if word == "mango":
        return round_fruit("#ffb703", 32, 26)
    if word == "melon":
        return '<ellipse cx="120" cy="112" rx="40" ry="30" fill="#8fd14f"/><path d="M96 90 Q104 112 96 134 M120 84 L120 140 M144 90 Q136 112 144 134" stroke="#5da85f" stroke-width="4" fill="none"/>'
    if word == "banana":
        return '<path d="M84 84 Q104 132 142 128 Q128 112 118 112 Q96 106 84 84 Z" fill="#ffd93d"/><path d="M84 84 Q110 118 142 128" stroke="#d9a400" stroke-width="4" fill="none"/><rect x="80" y="76" width="10" height="12" rx="3" fill="#6e4525"/>'
    if word in ("grape", "blueberry", "raspberry", "cranberry", "cherry"):
        colors = {
            "grape": "#7b2d8b",
            "blueberry": "#4a5fa5",
            "raspberry": "#d6336c",
            "cranberry": "#c92a2a",
            "cherry": "#e63946",
        }
        color = colors[word]
        if word == "cherry":
            return (
                '<path d="M104 96 Q120 64 142 62 M124 102 Q132 74 142 62" stroke="#3e7a3e" stroke-width="4" fill="none"/>'
                '<circle cx="100" cy="112" r="17" fill="#e63946"/><circle cx="128" cy="118" r="17" fill="#c92a2a"/>'
                '<circle cx="94" cy="106" r="5" fill="#ffffff" opacity="0.65"/><circle cx="122" cy="112" r="5" fill="#ffffff" opacity="0.65"/>'
            )
        r = 13 if word != "grape" else 15
        pts = [
            (120, 92),
            (104, 102),
            (136, 102),
            (112, 116),
            (130, 116),
            (120, 130),
            (104, 130),
            (136, 130),
            (120, 144),
        ]
        s = leaf
        for x, y in pts:
            s += f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/><circle cx="{x - 4}" cy="{y - 4}" r="3.5" fill="#ffffff" opacity="0.55"/>'
        return s
    if word == "kiwi":
        return (
            '<ellipse cx="120" cy="112" rx="34" ry="27" fill="#8a6d4b"/>'
            '<ellipse cx="120" cy="112" rx="26" ry="20" fill="#cdeac0"/>'
            '<ellipse cx="120" cy="112" rx="13" ry="9" fill="#f4f1de"/>'
            + "".join(
                f'<circle cx="{108 + i * 6}" cy="{104 + (i % 3) * 8}" r="1.6" fill="#333"/>'
                for i in range(6)
            )
        )
    if word == "pineapple":
        s = '<path d="M104 62 L112 40 L120 58 L128 38 L134 60 L146 50 L138 70 L102 70 L94 52 Z" fill="#3e9b4f"/>'
        s += '<ellipse cx="120" cy="112" rx="30" ry="38" fill="#f2b705"/>'
        s += '<path d="M98 92 L142 112 M98 112 L142 92 M104 80 L136 124 M136 80 L104 124" stroke="#c98f04" stroke-width="3"/>'
        return s
    if word == "papaya":
        return (
            '<ellipse cx="120" cy="112" rx="38" ry="28" fill="#ffb703" transform="rotate(-18 120 112)"/>'
            '<ellipse cx="120" cy="112" rx="27" ry="19" fill="#ffd9a0" transform="rotate(-18 120 112)"/>'
            + "".join(
                f'<circle cx="{112 + i * 5}" cy="{108 + (i % 3) * 7}" r="2.4" fill="#333"/>'
                for i in range(5)
            )
        )
    if word == "persimmon":
        return (
            '<ellipse cx="120" cy="114" rx="32" ry="28" fill="#ff8c42"/>'
            '<path d="M102 90 Q120 78 138 90 Q128 100 112 98 Z" fill="#58b368"/><rect x="116" y="80" width="8" height="10" rx="2" fill="#6e4525"/>'
        )
    return round_fruit("#e63946")


# ── 음식 ──────────────────────────────────────────────


def plate(x=120, y=140):
    return f'<ellipse cx="{x}" cy="{y}" rx="52" ry="13" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><ellipse cx="{x}" cy="{y - 3}" rx="38" ry="9" fill="#eef3f8"/>'


def food(word: str) -> str:
    if word == "cookie":
        return (
            plate()
            + '<circle cx="120" cy="112" r="30" fill="#d9a05b"/><circle cx="106" cy="102" r="5" fill="#5a3423"/><circle cx="128" cy="108" r="5" fill="#5a3423"/><circle cx="116" cy="122" r="5" fill="#5a3423"/><circle cx="134" cy="124" r="4" fill="#5a3423"/>'
        )
    if word == "biscuit":
        return (
            plate()
            + '<ellipse cx="120" cy="112" rx="34" ry="22" fill="#e8c07d"/><circle cx="108" cy="108" r="3" fill="#b98a44"/><circle cx="120" cy="114" r="3" fill="#b98a44"/><circle cx="132" cy="106" r="3" fill="#b98a44"/>'
        )
    if word == "snack":
        return '<path d="M92 74 L148 74 L142 140 L98 140 Z" fill="#ef476f"/><rect x="92" y="74" width="56" height="12" fill="#c9184a"/><circle cx="120" cy="106" r="14" fill="#ffffff"/><circle cx="120" cy="106" r="9" fill="#ffd93d"/>'
    if word == "cake":
        return (
            plate()
            + '<path d="M88 124 L152 124 L146 92 L94 92 Z" fill="#ffb3c1"/><rect x="88" y="84" width="64" height="14" rx="6" fill="#ffffff"/><circle cx="120" cy="74" r="7" fill="#e63946"/><path d="M120 67 Q124 58 132 60" stroke="#58b368" stroke-width="3" fill="none"/>'
        )
    if word == "bread":
        return '<path d="M84 108 Q84 82 120 82 Q156 82 156 108 Q156 124 140 124 L100 124 Q84 124 84 108 Z" fill="#e8b06d"/><path d="M102 96 L112 106 M120 94 L130 104 M138 96 L146 104" stroke="#b98a44" stroke-width="4" stroke-linecap="round"/>'
    if word == "cheese":
        return '<path d="M76 128 L164 128 L164 92 L124 112 Z" fill="#ffd93d"/><path d="M76 128 L124 112 L164 92 L164 128 Z" fill="#f2c14e"/><circle cx="116" cy="120" r="6" fill="#f2c14e"/><circle cx="140" cy="116" r="5" fill="#f2c14e"/>'
    if word == "egg":
        return (
            plate()
            + '<circle cx="120" cy="112" r="26" fill="#ffffff"/><circle cx="120" cy="112" r="12" fill="#ffb703"/>'
        )
    if word == "sandwich":
        return '<path d="M84 124 L120 92 L156 124 Z" fill="#f7e3b0"/><path d="M84 124 L120 104 L156 124 Z" fill="#8fd14f"/><path d="M92 126 L148 126 L144 116 L96 116 Z" fill="#e63946"/>'
    if word == "pizza":
        return '<path d="M84 84 L156 84 L128 138 Q120 146 112 138 Z" fill="#f7d08a"/><path d="M84 84 Q120 98 156 84 Q156 70 120 70 Q84 70 84 84 Z" fill="#e63946"/><circle cx="108" cy="102" r="8" fill="#c92a2a"/><circle cx="132" cy="112" r="8" fill="#c92a2a"/><circle cx="120" cy="88" r="6" fill="#58b368"/>'
    if word == "hamburger":
        return '<path d="M86 104 Q120 80 154 104 Z" fill="#f2b705"/><circle cx="104" cy="94" r="2.5" fill="#ffffff"/><circle cx="122" cy="90" r="2.5" fill="#ffffff"/><circle cx="138" cy="96" r="2.5" fill="#ffffff"/><rect x="86" y="106" width="68" height="10" rx="5" fill="#58b368"/><rect x="88" y="116" width="64" height="12" rx="6" fill="#8a5a33"/><path d="M86 130 Q120 144 154 130 L154 138 Q120 150 86 138 Z" fill="#f2b705"/>'
    if word in ("soup", "noodle", "curry"):
        broth = {"soup": "#f4a259", "noodle": "#f7d08a", "curry": "#d9822b"}[word]
        s = '<path d="M76 104 L164 104 Q160 140 120 140 Q80 140 76 104 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
        s += f'<ellipse cx="120" cy="104" rx="44" ry="10" fill="{broth}"/>'
        if word == "soup":
            s += '<circle cx="104" cy="102" r="5" fill="#e63946"/><circle cx="126" cy="100" r="5" fill="#58b368"/><circle cx="140" cy="104" r="4" fill="#ffb703"/>'
            s += '<path d="M104 88 Q100 76 108 68 M124 88 Q120 74 128 66" stroke="#9db4c0" stroke-width="3" fill="none" stroke-linecap="round"/>'
        if word == "noodle":
            s += '<path d="M96 100 Q104 88 112 100 Q120 88 128 100 Q136 88 144 100" stroke="#fff3d6" stroke-width="4" fill="none"/><path d="M140 96 L164 66 M150 102 L170 76" stroke="#8a5a33" stroke-width="4" stroke-linecap="round"/>'
        if word == "curry":
            s += '<circle cx="104" cy="102" r="6" fill="#8fd14f"/><circle cx="128" cy="100" r="6" fill="#e63946"/><circle cx="144" cy="104" r="5" fill="#ffb703"/>'
        return s
    if word == "salad":
        return '<path d="M78 108 L162 108 Q158 142 120 142 Q82 142 78 108 Z" fill="#d7dee8"/><path d="M84 106 Q96 80 120 84 Q144 80 156 106 Q138 96 120 100 Q102 96 84 106 Z" fill="#58b368"/><circle cx="104" cy="98" r="7" fill="#e63946"/><circle cx="132" cy="94" r="7" fill="#ffb703"/><circle cx="120" cy="106" r="5" fill="#c92a2a"/>'
    if word == "pasta" or word == "spaghetti":
        s = plate()
        s += '<ellipse cx="120" cy="118" rx="38" ry="14" fill="#f7d08a"/><path d="M92 112 Q104 100 116 112 Q128 100 140 112 Q148 104 152 112" stroke="#e8b06d" stroke-width="5" fill="none"/>'
        if word == "spaghetti":
            s += '<path d="M132 112 L162 72 M140 112 L168 84" stroke="#e8b06d" stroke-width="4" stroke-linecap="round"/><circle cx="112" cy="106" r="6" fill="#e63946"/>'
        else:
            s += '<circle cx="104" cy="110" r="5" fill="#e63946"/><circle cx="134" cy="108" r="5" fill="#58b368"/>'
        return s
    if word == "sausage":
        return (
            plate()
            + '<rect x="82" y="104" width="76" height="20" rx="10" fill="#c96f4a"/><path d="M104 104 L104 124 M120 104 L120 124 M136 104 L136 124" stroke="#a5522f" stroke-width="4"/>'
        )
    if word == "pie":
        return (
            plate()
            + '<circle cx="120" cy="112" r="30" fill="#e8b06d"/><circle cx="120" cy="112" r="23" fill="#c92a2a"/><path d="M102 98 L138 126 M120 88 L120 136 M102 126 L138 98" stroke="#f7d08a" stroke-width="6"/><circle cx="120" cy="112" r="7" fill="#e63946"/>'
        )
    if word == "popcorn":
        return '<path d="M92 96 L148 96 L140 146 L100 146 Z" fill="#e63946"/><path d="M104 96 L136 96 L132 146 L108 146 Z" fill="#ffffff"/><circle cx="104" cy="88" r="10" fill="#fff3d6"/><circle cx="122" cy="82" r="11" fill="#fff3d6"/><circle cx="138" cy="88" r="10" fill="#fff3d6"/>'
    if word == "corn":
        return '<rect x="106" y="76" width="28" height="52" rx="14" fill="#ffd93d"/><path d="M106 92 H134 M106 106 H134 M106 120 H134" stroke="#d9a400" stroke-width="3"/><path d="M108 128 Q92 140 84 128 Q100 122 108 128 M132 128 Q148 140 156 128 Q140 122 132 128" fill="#58b368"/>'
    if word in ("carrot",):
        return '<path d="M104 84 L136 84 L122 142 Q120 148 117 142 Z" fill="#ff8c42"/><path d="M104 84 Q96 66 84 62 M120 82 Q120 60 132 52 M136 84 Q146 68 156 66" stroke="#58b368" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M112 102 H126 M116 118 H128" stroke="#d96c1f" stroke-width="4"/>'
    if word == "tomato":
        return round_fruit_tomato()
    if word == "potato":
        return '<ellipse cx="120" cy="112" rx="32" ry="24" fill="#d9b380" transform="rotate(-16 120 112)"/><circle cx="108" cy="104" r="3" fill="#b98a44"/><circle cx="130" cy="118" r="3" fill="#b98a44"/><circle cx="120" cy="126" r="2.6" fill="#b98a44"/>'
    if word == "onion":
        return '<circle cx="120" cy="114" r="28" fill="#f2d7e5"/><path d="M104 94 Q120 84 136 94 M100 112 Q120 102 140 112 M106 128 Q120 120 134 128" stroke="#d6336c" stroke-width="3" fill="none"/><path d="M120 86 Q124 72 136 68" stroke="#8a5a33" stroke-width="4" fill="none"/>'
    if word == "cucumber":
        return '<rect x="78" y="100" width="84" height="24" rx="12" fill="#3e9b4f" transform="rotate(-14 120 112)"/><circle cx="92" cy="106" r="2.4" fill="#bfe3c0"/><circle cx="116" cy="112" r="2.4" fill="#bfe3c0"/><circle cx="140" cy="118" r="2.4" fill="#bfe3c0"/>'
    if word == "pepper":
        return '<path d="M104 80 Q140 84 138 112 Q136 134 116 136 Q96 134 98 110 Q100 92 104 80 Z" fill="#e63946"/><path d="M112 82 Q116 66 130 62" stroke="#3e7a3e" stroke-width="5" fill="none"/>'
    if word == "beef":
        return (
            plate()
            + '<ellipse cx="120" cy="112" rx="34" ry="24" fill="#a93226"/><path d="M100 104 L140 120 M100 120 L140 104" stroke="#7a2418" stroke-width="4"/><ellipse cx="120" cy="112" rx="14" ry="9" fill="#f2d7d5"/>'
        )
    if word == "pork":
        return (
            plate()
            + '<ellipse cx="116" cy="112" rx="30" ry="22" fill="#e79a9a"/><ellipse cx="116" cy="112" rx="18" ry="12" fill="#f2c4c4"/><path d="M142 104 Q164 100 168 112 Q164 124 144 122" fill="#f7f3e8"/>'
        )
    if word == "meat":
        return (
            plate()
            + '<ellipse cx="120" cy="112" rx="32" ry="24" fill="#b85450"/><path d="M92 104 Q120 92 148 104" stroke="#8a3a36" stroke-width="4" fill="none"/><path d="M104 122 Q120 130 136 122" stroke="#8a3a36" stroke-width="3" fill="none"/>'
        )
    if word == "bacon":
        return (
            plate()
            + '<path d="M88 104 Q120 92 152 104 L152 116 Q120 104 88 116 Z" fill="#c96f4a"/><path d="M88 122 Q120 110 152 122 L152 132 Q120 120 88 132 Z" fill="#e07a5f"/>'
        )
    if word == "butter":
        return (
            plate()
            + '<rect x="96" y="100" width="48" height="26" rx="6" fill="#ffe066"/><rect x="96" y="100" width="48" height="8" rx="4" fill="#ffd93d"/>'
        )
    if word == "jam":
        return '<rect x="100" y="92" width="40" height="44" rx="8" fill="#c92a2a"/><rect x="104" y="84" width="32" height="12" rx="4" fill="#ffd93d"/><rect x="108" y="104" width="24" height="20" rx="4" fill="#ffffff" opacity="0.85"/>'
    if word == "honey":
        return '<path d="M104 96 L136 96 L132 138 L108 138 Z" fill="#ffb703"/><rect x="102" y="86" width="36" height="12" rx="4" fill="#6e4525"/><path d="M120 86 Q128 70 142 74" stroke="#6e4525" stroke-width="5" fill="none"/><circle cx="143" cy="75" r="7" fill="#ffb703"/>'
    if word == "cream":
        return '<path d="M88 108 L152 108 Q148 140 120 140 Q92 140 88 108 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M96 106 Q104 84 120 84 Q136 84 144 106 Q132 96 120 98 Q108 96 96 106 Z" fill="#fff8ec"/><circle cx="120" cy="80" r="5" fill="#e63946"/>'
    if word == "flour":
        return '<path d="M96 92 L144 92 L138 140 L102 140 Z" fill="#e8dcc3"/><path d="M96 104 L142 104" stroke="#b98a44" stroke-width="3"/><rect x="98" y="108" width="20" height="28" rx="4" fill="#c68b59" transform="rotate(-18 108 122)"/><circle cx="120" cy="118" r="7" fill="#ffffff"/>'
    if word == "dessert":
        return (
            plate()
            + '<rect x="104" y="104" width="32" height="28" rx="4" fill="#f7d08a"/><path d="M104 104 Q120 88 136 104" fill="#ffffff"/><circle cx="120" cy="94" r="6" fill="#e63946"/>'
        )
    if word == "pancake":
        return (
            plate()
            + '<ellipse cx="120" cy="126" rx="36" ry="10" fill="#e8b06d"/><ellipse cx="120" cy="114" rx="32" ry="9" fill="#f2c14e"/><ellipse cx="120" cy="103" rx="28" ry="8" fill="#e8b06d"/><rect x="110" y="88" width="20" height="10" rx="3" fill="#ffe066"/>'
        )
    if word == "pumpkin":
        s = '<ellipse cx="120" cy="114" rx="38" ry="30" fill="#ff8c42"/>'
        for dx in (-24, -12, 0, 12, 24):
            s += f'<path d="M{120 + dx} 88 Q{120 + dx * 1.4} 114 {120 + dx} 140" stroke="#d96c1f" stroke-width="3" fill="none"/>'
        s += '<path d="M120 86 Q124 72 136 70" stroke="#3e7a3e" stroke-width="5" fill="none"/>'
        return s
    if word == "vegetable":
        return '<path d="M88 116 L152 116 L140 144 L100 144 Z" fill="#8a5a33"/><path d="M96 116 Q92 92 108 88 Q116 104 112 116 M120 116 Q120 88 134 84 Q140 102 132 116 M108 116 Q104 96 92 92" stroke="#58b368" stroke-width="7" fill="none"/><circle cx="104" cy="108" r="8" fill="#ffb703"/><circle cx="132" cy="106" r="8" fill="#e63946"/>'
    if word == "bean":
        return '<path d="M100 92 Q140 92 140 116 Q140 140 104 138 Q86 136 92 118 Q96 104 100 92 Z" fill="#58b368"/><ellipse cx="126" cy="114" rx="12" ry="18" fill="#8fd14f" transform="rotate(18 126 114)"/><ellipse cx="126" cy="114" rx="6" ry="10" fill="#d9f2c2" transform="rotate(18 126 114)"/>'
    if word == "lettuce":
        return '<circle cx="120" cy="112" r="30" fill="#8fd14f"/><path d="M96 102 Q120 88 144 102 M94 122 Q120 108 146 122" stroke="#5cb53e" stroke-width="5" fill="none"/>'
    if word == "vinegar":
        return '<path d="M110 76 L130 76 L134 92 L134 136 L106 136 L106 92 Z" fill="#d9e8c9"/><rect x="106" y="96" width="28" height="24" fill="#ffffff"/>'
    if word == "oil":
        return '<path d="M112 72 L128 72 L132 88 L132 138 L108 138 L108 88 Z" fill="#a8c686"/><rect x="108" y="102" width="24" height="22" fill="#ffffff"/><ellipse cx="120" cy="113" rx="6" ry="8" fill="#58b368"/>'
    if word == "peanut":
        return '<path d="M104 92 Q92 110 104 124 Q112 138 124 128 Q136 138 140 120 Q148 104 134 94 Q120 84 104 92 Z" fill="#e8c07d"/><circle cx="112" cy="104" r="3" fill="#b98a44"/><circle cx="128" cy="112" r="3" fill="#b98a44"/><circle cx="118" cy="124" r="3" fill="#b98a44"/>'
    if word == "juice":
        return '<path d="M104 84 L136 84 L132 140 L108 140 Z" fill="#ffb703"/><path d="M126 84 L140 64" stroke="#e63946" stroke-width="6" stroke-linecap="round"/><circle cx="120" cy="112" r="10" fill="#ff8c42"/>'
    if word == "tea":
        return '<path d="M92 108 L148 108 L142 138 L98 138 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M148 114 Q162 120 148 130" stroke="#d7dee8" stroke-width="5" fill="none"/><path d="M108 96 Q104 84 112 76 M124 96 Q120 82 128 74" stroke="#9db4c0" stroke-width="3" fill="none"/><ellipse cx="120" cy="108" rx="28" ry="6" fill="#b98a44"/>'
    if word == "soda":
        return '<path d="M104 82 L136 82 L133 140 L107 140 Z" fill="#dff3ff" stroke="#9db4c0" stroke-width="3"/><path d="M106 100 H134 M106 116 H135 M107 130 H133" stroke="#4a90d9" stroke-width="4"/><circle cx="114" cy="94" r="3" fill="#ffffff"/><circle cx="128" cy="108" r="3" fill="#ffffff"/><path d="M124 82 L136 60" stroke="#e63946" stroke-width="6" stroke-linecap="round"/>'
    if word == "chocolate":
        return '<rect x="92" y="88" width="56" height="44" rx="6" fill="#5a3423"/><path d="M92 110 H148 M120 88 V132 M106 88 V110 M134 88 V110 M106 110 V132 M134 110 V132" stroke="#3d2317" stroke-width="4"/><path d="M100 96 L114 110 L102 124 M140 96 L126 110 L138 124" stroke="#7a4a38" stroke-width="3" fill="none"/>'
    if word == "water":
        return '<path d="M100 80 L140 80 L136 140 L104 140 Z" fill="#dff3ff" stroke="#9db4c0" stroke-width="3"/><path d="M104 104 Q120 96 136 104 L134 136 Q120 142 106 136 Z" fill="#4a90d9"/>'
    if word == "milk":
        return '<path d="M104 72 L136 72 L140 140 L100 140 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="104" y="64" width="32" height="12" rx="4" fill="#ff8fab"/><path d="M108 108 Q120 100 132 108 L130 132 Q120 138 110 132 Z" fill="#f7e3b0"/>'
    if word == "rice":
        return '<path d="M80 106 L160 106 Q156 140 120 140 Q84 140 80 106 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M94 104 Q104 82 120 84 Q136 82 146 104 Q132 96 120 98 Q108 96 94 104 Z" fill="#ffffff" stroke="#e8eef4" stroke-width="2"/>'
    if word == "salt":
        return '<rect x="108" y="80" width="24" height="44" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><circle cx="112" cy="88" r="2.4" fill="#9db4c0"/><circle cx="120" cy="84" r="2.4" fill="#9db4c0"/><circle cx="128" cy="88" r="2.4" fill="#9db4c0"/><path d="M96 138 Q120 146 144 138" stroke="#9db4c0" stroke-width="3" fill="none"/>'
    if word == "sugar":
        return (
            plate()
            + '<rect x="100" y="108" width="18" height="18" fill="#ffffff" stroke="#d7dee8" stroke-width="2.5"/><rect x="118" y="102" width="18" height="18" fill="#ffffff" stroke="#d7dee8" stroke-width="2.5"/><rect x="110" y="92" width="18" height="18" fill="#ffffff" stroke="#d7dee8" stroke-width="2.5"/>'
        )
    if word == "candy":
        return '<path d="M104 108 L84 96 L88 120 Z M136 108 L156 96 L152 120 Z" fill="#ff8fab"/><circle cx="120" cy="108" r="20" fill="#ef476f"/><path d="M108 100 Q120 92 132 100" stroke="#ffffff" stroke-width="5" fill="none"/>'
    if word == "pork":
        return (
            plate()
            + '<ellipse cx="116" cy="112" rx="30" ry="22" fill="#e79a9a"/><ellipse cx="116" cy="112" rx="18" ry="12" fill="#f2c4c4"/><path d="M142 104 Q164 100 168 112 Q164 124 144 122" fill="#f7f3e8"/>'
        )
    if word == "beef":
        return (
            plate()
            + '<ellipse cx="120" cy="112" rx="34" ry="24" fill="#a93226"/><path d="M100 104 L140 120 M100 120 L140 104" stroke="#7a2418" stroke-width="4"/><ellipse cx="120" cy="112" rx="14" ry="9" fill="#f2d7d5"/>'
        )
    if word == "meat":
        return (
            plate()
            + '<ellipse cx="120" cy="112" rx="32" ry="24" fill="#b85450"/><path d="M92 104 Q120 92 148 104" stroke="#8a3a36" stroke-width="4" fill="none"/><path d="M104 122 Q120 130 136 122" stroke="#8a3a36" stroke-width="3" fill="none"/>'
        )
    if word == "pie":
        return (
            plate()
            + '<circle cx="120" cy="112" r="28" fill="#e8b06d"/><path d="M100 98 L140 126 M120 90 L120 134 M100 126 L140 98" stroke="#b98a44" stroke-width="5"/><circle cx="120" cy="112" r="7" fill="#c92a2a"/>'
        )
    return plate() + '<circle cx="120" cy="112" r="24" fill="#f2c14e"/>'


def round_fruit_tomato():
    return (
        '<circle cx="120" cy="114" r="30" fill="#e63946"/>'
        '<path d="M104 92 Q120 80 136 92 Q128 86 120 90 Q112 86 104 92 Z" fill="#3e9b4f"/>'
        '<ellipse cx="108" cy="104" rx="9" ry="6" fill="#ffffff" opacity="0.55" transform="rotate(-24 108 104)"/>'
    )


# ── 사물 ──────────────────────────────────────────────


def obj(kind: str, color: str = "#4a90d9", color2: str = "#33415c") -> str:
    if kind == "book":
        return '<path d="M96 84 L120 92 L144 84 L144 136 L120 144 L96 136 Z" fill="#ffffff" stroke="#b3543f" stroke-width="3"/><path d="M120 92 L120 144" stroke="#b3543f" stroke-width="3"/><path d="M102 102 L114 106 M102 114 L114 118 M126 106 L138 102 M126 118 L138 114" stroke="#9db4c0" stroke-width="3"/>'
    if kind == "thickbook":
        return '<rect x="94" y="76" width="52" height="68" rx="6" fill="#7b2d8b"/><rect x="100" y="82" width="40" height="56" rx="4" fill="#f4f1de"/><path d="M106 96 H134 M106 108 H134 M106 120 H128" stroke="#9db4c0" stroke-width="3"/>'
    if kind == "pencil":
        return '<rect x="68" y="96" width="104" height="26" rx="6" fill="#ffb703" transform="rotate(-14 120 109)"/><polygon points="172,92 196,109 172,126" fill="#f2d7a0" transform="rotate(-14 120 109)"/><polygon points="188,102 196,109 188,116" fill="#333333" transform="rotate(-14 120 109)"/><rect x="60" y="100" width="14" height="18" rx="5" fill="#ff8fab" transform="rotate(-14 120 109)"/><path d="M84 102 L164 86" stroke="#d96c1f" stroke-width="4" transform="rotate(-14 120 109)"/>'
    if kind == "desk":
        return (
            '<rect x="72" y="98" width="96" height="10" rx="3" fill="#8a5a33"/>'
            '<rect x="80" y="108" width="8" height="34" fill="#6e4525"/><rect x="152" y="108" width="8" height="34" fill="#6e4525"/>'
            '<rect x="98" y="84" width="26" height="14" rx="2" fill="#e63946"/><rect x="126" y="88" width="22" height="10" rx="2" fill="#4a90d9"/>'
            '<path d="M146 98 L146 82" stroke="#333" stroke-width="4"/><path d="M146 82 L158 88 L146 94" fill="#ffd93d"/>'
        )
    if kind == "table":
        return (
            '<ellipse cx="120" cy="102" rx="46" ry="12" fill="#a9714b"/>'
            '<rect x="116" y="108" width="8" height="36" fill="#8a5a33"/>'
            '<ellipse cx="120" cy="144" rx="28" ry="6" fill="#8a5a33"/>'
            '<circle cx="104" cy="96" r="9" fill="#ffffff" stroke="#d7dee8" stroke-width="2"/><circle cx="136" cy="96" r="9" fill="#ffffff" stroke="#d7dee8" stroke-width="2"/>'
            '<path d="M120 102 L120 88" stroke="#6e4525" stroke-width="3"/><circle cx="120" cy="84" r="6" fill="#e63946"/>'
        )
    if kind == "chair":
        return '<rect x="88" y="62" width="12" height="84" rx="4" fill="#8a5a33"/><rect x="88" y="84" width="52" height="10" fill="#a9714b"/><rect x="88" y="118" width="64" height="12" rx="4" fill="#a9714b"/><rect x="92" y="130" width="11" height="28" fill="#8a5a33"/><rect x="140" y="130" width="11" height="28" fill="#8a5a33"/>'
    if kind == "lamp":
        return '<path d="M120 62 L104 96 L136 96 Z" fill="#ffd93d"/><rect x="118" y="96" width="4" height="30" fill="#6e4525"/><ellipse cx="120" cy="130" rx="20" ry="6" fill="#6e4525"/><path d="M92 76 L84 64 M148 76 L156 64 M120 54 L120 42" stroke="#ffb703" stroke-width="4" stroke-linecap="round"/>'
    if kind == "clock":
        return '<circle cx="120" cy="108" r="34" fill="#ffffff" stroke="#33415c" stroke-width="7"/><path d="M120 108 L120 88 M120 108 L134 116" stroke="#33415c" stroke-width="5" stroke-linecap="round"/><circle cx="120" cy="108" r="4" fill="#e63946"/>'
    if kind == "phone":
        return '<rect x="102" y="68" width="36" height="72" rx="8" fill="#33415c"/><rect x="108" y="78" width="24" height="44" rx="3" fill="#aee2ff"/><circle cx="120" cy="132" r="4" fill="#ffffff"/>'
    if kind == "calculator":
        return (
            '<rect x="98" y="72" width="44" height="68" rx="8" fill="#33415c"/><rect x="106" y="80" width="28" height="16" rx="3" fill="#bfe3c0"/>'
            + "".join(
                f'<circle cx="{108 + (i % 3) * 12}" cy="{108 + (i // 3) * 12}" r="4" fill="#ffffff"/>'
                for i in range(9)
            )
        )
    if kind == "calendar":
        return (
            '<rect x="88" y="78" width="64" height="58" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="88" y="78" width="64" height="16" rx="6" fill="#e63946"/><circle cx="120" cy="114" r="6" fill="#e63946"/>'
            + "".join(
                f'<circle cx="{100 + (i % 4) * 14}" cy="{104 + (i // 4) * 14}" r="3" fill="#9db4c0"/>'
                for i in range(8)
            )
        )
    if kind == "camera":
        return '<rect x="88" y="88" width="64" height="44" rx="8" fill="#33415c"/><circle cx="120" cy="110" r="16" fill="#aee2ff" stroke="#ffffff" stroke-width="4"/><rect x="104" y="78" width="20" height="12" rx="3" fill="#33415c"/><circle cx="142" cy="96" r="4" fill="#e63946"/>'
    if kind == "glasses":
        return '<circle cx="104" cy="108" r="17" fill="#dff3ff" opacity="0.7" stroke="#333" stroke-width="4"/><circle cx="136" cy="108" r="17" fill="#dff3ff" opacity="0.7" stroke="#333" stroke-width="4"/><path d="M121 106 Q120 100 119 106 M87 104 L76 96 M153 104 L164 96" stroke="#333" stroke-width="4" fill="none"/>'
    if kind == "umbrella":
        return '<path d="M72 108 Q120 56 168 108 Q156 98 144 108 Q132 98 120 108 Q108 98 96 108 Q84 98 72 108 Z" fill="#e63946"/><path d="M120 60 L120 126 Q120 140 134 134" stroke="#6e4525" stroke-width="5" fill="none" stroke-linecap="round"/>'
    if kind == "bag":
        return '<path d="M96 104 L144 104 L138 148 L102 148 Z" fill="#c68b59"/><path d="M108 104 Q120 84 132 104" stroke="#8a5a33" stroke-width="5" fill="none"/><circle cx="120" cy="124" r="8" fill="#ffd93d"/>'
    if kind == "tool":
        return '<path d="M104 132 L132 96" stroke="#8a5a33" stroke-width="10" stroke-linecap="round"/><path d="M128 84 L152 108 L138 122 L114 98 Z" fill="#9db4c0"/>'
    if kind == "gift":
        return '<rect x="92" y="98" width="56" height="44" rx="4" fill="#e63946"/><rect x="92" y="96" width="56" height="12" fill="#c92a2a"/><path d="M120 96 L120 142" stroke="#ffd93d" stroke-width="6"/><path d="M120 96 Q104 76 92 86 Q102 102 120 96 Q138 102 148 86 Q136 76 120 96 Z" fill="#ffd93d"/>'
    if kind == "ball":
        return '<circle cx="120" cy="110" r="32" fill="#ffffff" stroke="#33415c" stroke-width="3"/><path d="M96 92 Q120 110 144 92 M92 120 Q120 104 148 120 M120 78 L120 142" stroke="#33415c" stroke-width="3" fill="none"/>'
    if kind == "keys":
        return '<circle cx="104" cy="100" r="14" fill="none" stroke="#d9a400" stroke-width="6"/><circle cx="136" cy="112" r="11" fill="none" stroke="#d9a400" stroke-width="6"/><path d="M112 110 L140 130 M136 112 L156 128 M148 122 L158 130" stroke="#d9a400" stroke-width="6" stroke-linecap="round"/>'
    if kind == "door":
        return '<rect x="98" y="64" width="44" height="80" rx="4" fill="#8a5a33"/><rect x="106" y="76" width="28" height="28" rx="3" fill="#a9714b"/><circle cx="134" cy="108" r="4" fill="#ffd93d"/>'
    if kind == "fridge":
        return '<rect x="96" y="62" width="48" height="84" rx="8" fill="#dff3ff" stroke="#9db4c0" stroke-width="3"/><path d="M96 98 H144" stroke="#9db4c0" stroke-width="3"/><rect x="102" y="78" width="6" height="14" rx="3" fill="#5b8e9e"/><rect x="102" y="110" width="6" height="18" rx="3" fill="#5b8e9e"/>'
    if kind == "refrigerator":
        return '<rect x="92" y="58" width="56" height="92" rx="8" fill="#f2f6f9" stroke="#9db4c0" stroke-width="3"/><path d="M120 58 V150" stroke="#9db4c0" stroke-width="3"/><path d="M92 96 H148" stroke="#9db4c0" stroke-width="3"/><rect x="98" y="68" width="6" height="16" rx="3" fill="#5b8e9e"/><rect x="136" y="68" width="6" height="16" rx="3" fill="#5b8e9e"/><circle cx="110" cy="112" r="5" fill="#ffd93d"/><path d="M126 118 h12" stroke="#e63946" stroke-width="4"/>'
    if kind == "sofa":
        return '<rect x="82" y="106" width="76" height="28" rx="10" fill="#7b6fd6"/><rect x="76" y="92" width="18" height="36" rx="8" fill="#6a5acd"/><rect x="146" y="92" width="18" height="36" rx="8" fill="#6a5acd"/><rect x="98" y="112" width="20" height="16" rx="4" fill="#9d94e8"/><rect x="122" y="112" width="20" height="16" rx="4" fill="#9d94e8"/>'
    if kind == "bed":
        return '<rect x="76" y="116" width="88" height="18" rx="6" fill="#a9714b"/><rect x="76" y="100" width="88" height="20" rx="8" fill="#ffffff"/><rect x="82" y="92" width="30" height="18" rx="8" fill="#dff3ff"/><path d="M112 104 L164 104 L164 118 L112 118 Z" fill="#7fb3d5"/>'
    if kind == "toilet":
        return '<rect x="104" y="72" width="32" height="36" rx="12" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><ellipse cx="120" cy="122" rx="28" ry="16" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><ellipse cx="120" cy="120" rx="18" ry="9" fill="#aee2ff"/>'
    if kind == "sink":
        return '<rect x="108" y="68" width="10" height="22" fill="#9db4c0"/><path d="M108 70 Q108 58 122 58 L132 58" stroke="#9db4c0" stroke-width="6" fill="none"/><path d="M88 96 L152 96 L146 122 L94 122 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M120 122 L120 142" stroke="#9db4c0" stroke-width="6"/>'
    if kind == "stairs":
        return '<path d="M72 140 L104 140 L104 118 L132 118 L132 96 L160 96 L160 74" stroke="#8a5a33" stroke-width="10" fill="none"/><circle cx="150" cy="66" r="8" fill="#ffcf9f"/><path d="M146 74 L140 88 M154 74 L162 88" stroke="#33415c" stroke-width="3"/>'
    if kind == "mirror":
        return '<ellipse cx="120" cy="104" rx="26" ry="40" fill="#dff3ff" stroke="#b3543f" stroke-width="6"/><path d="M106 84 L132 124 M114 78 L140 118" stroke="#ffffff" stroke-width="5" opacity="0.7"/>'
    if kind == "closet":
        return '<rect x="92" y="64" width="56" height="84" rx="6" fill="#8a5a33"/><path d="M120 64 V148" stroke="#6e4525" stroke-width="4"/><circle cx="114" cy="108" r="4" fill="#ffd93d"/><circle cx="126" cy="108" r="4" fill="#ffd93d"/><path d="M104 84 L112 104 L120 84 L128 104 L136 84" stroke="#ffffff" stroke-width="3" fill="none"/>'
    if kind == "drawer":
        return '<rect x="88" y="80" width="64" height="60" rx="6" fill="#a9714b"/><path d="M88 100 H152 M88 120 H152" stroke="#8a5a33" stroke-width="4"/><rect x="112" y="88" width="16" height="6" rx="3" fill="#ffd93d"/><rect x="112" y="108" width="16" height="6" rx="3" fill="#ffd93d"/><rect x="112" y="128" width="16" height="6" rx="3" fill="#ffd93d"/>'
    if kind == "curtain":
        return '<rect x="88" y="64" width="64" height="84" rx="4" fill="#dff3ff"/><path d="M96 64 Q104 106 98 148 M120 64 Q128 106 122 148 M144 64 Q152 106 146 148" stroke="#7fb3d5" stroke-width="7" fill="none"/><path d="M80 62 H160" stroke="#8a5a33" stroke-width="5" stroke-linecap="round"/>'
    if kind == "blanket":
        return '<path d="M84 96 Q120 84 156 96 L156 132 Q120 144 84 132 Z" fill="#7fb3d5"/><path d="M84 108 Q120 96 156 108 M84 122 Q120 110 156 122" stroke="#4a90d9" stroke-width="4" fill="none"/>'
    if kind == "pillow":
        return '<rect x="86" y="92" width="68" height="40" rx="16" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M96 100 Q120 112 144 100 M96 124 Q120 112 144 124" stroke="#d7dee8" stroke-width="3" fill="none"/>'
    if kind == "towel":
        return '<path d="M100 66 H140 V136 Q120 128 100 136 Z" fill="#aee2ff"/><path d="M100 84 H140 M100 102 H140" stroke="#4a90d9" stroke-width="4"/>'
    if kind == "oven":
        return '<rect x="90" y="76" width="60" height="64" rx="8" fill="#5b6470"/><rect x="98" y="92" width="44" height="34" rx="4" fill="#2b2b2b"/><path d="M104 118 Q120 104 136 118" stroke="#ff8c42" stroke-width="5" fill="none"/><circle cx="106" cy="84" r="4" fill="#e63946"/><circle cx="120" cy="84" r="4" fill="#ffd93d"/><circle cx="134" cy="84" r="4" fill="#58b368"/>'
    if kind == "shower":
        return (
            '<path d="M120 60 L120 84 M120 60 Q104 60 104 76" stroke="#9db4c0" stroke-width="6" fill="none"/><path d="M88 86 L152 86" stroke="#9db4c0" stroke-width="6" stroke-linecap="round"/>'
            + "".join(
                f'<path d="M{94 + i * 13} 94 L{90 + i * 13} 108" stroke="#4a90d9" stroke-width="3"/>'
                for i in range(5)
            )
        )
    if kind == "belt":
        return '<path d="M84 104 Q120 92 156 104 L156 122 Q120 110 84 122 Z" fill="#6e4525"/><rect x="110" y="100" width="20" height="18" rx="3" fill="none" stroke="#ffd93d" stroke-width="4"/>'
    if kind == "glasses_cloth":
        return obj("glasses")
    return f'<rect x="92" y="84" width="56" height="44" rx="8" fill="{color}"/>'


def vehicle(kind: str) -> str:
    if kind == "car":
        return '<path d="M76 118 L88 96 L152 96 L164 118 L158 118 A14 14 0 0 0 130 118 L110 118 A14 14 0 0 0 82 118 Z" fill="#e63946"/><rect x="96" y="84" width="48" height="16" rx="6" fill="#aee2ff"/><circle cx="96" cy="120" r="10" fill="#33415c"/><circle cx="144" cy="120" r="10" fill="#33415c"/>'
    if kind == "bus":
        return '<rect x="80" y="76" width="80" height="48" rx="10" fill="#ffb703"/><rect x="88" y="84" width="64" height="18" rx="4" fill="#aee2ff"/><path d="M88 110 H152" stroke="#d96c1f" stroke-width="4"/><circle cx="100" cy="128" r="10" fill="#33415c"/><circle cx="140" cy="128" r="10" fill="#33415c"/>'
    if kind == "truck":
        return '<rect x="78" y="88" width="52" height="36" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M130 96 L150 96 L160 110 L160 124 L130 124 Z" fill="#4a90d9"/><circle cx="98" cy="128" r="10" fill="#33415c"/><circle cx="142" cy="128" r="10" fill="#33415c"/>'
    if kind == "train":
        return '<rect x="88" y="74" width="64" height="44" rx="10" fill="#58b368"/><rect x="96" y="82" width="48" height="18" rx="4" fill="#dff3ff"/><path d="M88 118 L152 118" stroke="#33415c" stroke-width="5"/><circle cx="104" cy="126" r="8" fill="#33415c"/><circle cx="136" cy="126" r="8" fill="#33415c"/><path d="M76 138 H164" stroke="#8a5a33" stroke-width="4"/><path d="M92 138 L84 128 M108 138 L102 128 M132 138 L138 128 M148 138 L156 128" stroke="#8a5a33" stroke-width="3"/>'
    if kind == "plane":
        return '<path d="M70 112 Q120 84 176 92 Q168 108 140 112 Q168 118 172 132 Q120 132 70 112 Z" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><path d="M120 96 L104 76 L122 76 L134 94 Z" fill="#4a90d9"/><circle cx="150" cy="102" r="4" fill="#aee2ff"/><circle cx="136" cy="106" r="4" fill="#aee2ff"/>'
    if kind == "boat":
        return '<path d="M76 118 L164 118 L152 138 L88 138 Z" fill="#c0392b"/><path d="M120 118 L120 80 L148 80 L140 118 Z" fill="#ffffff"/><path d="M120 84 L136 84 L128 104 L120 104 Z" fill="#e63946"/><path d="M84 146 Q100 138 116 146 T148 146" stroke="#4a90d9" stroke-width="4" fill="none"/>'
    if kind == "bike":
        return '<circle cx="92" cy="124" r="18" fill="none" stroke="#33415c" stroke-width="5"/><circle cx="150" cy="124" r="18" fill="none" stroke="#33415c" stroke-width="5"/><path d="M92 124 L116 96 L150 124 M116 96 L146 96 M146 96 L150 124 M116 96 L110 124" stroke="#e63946" stroke-width="5" fill="none"/>'
    if kind == "motorcycle":
        return '<circle cx="88" cy="128" r="16" fill="none" stroke="#33415c" stroke-width="6"/><circle cx="152" cy="128" r="16" fill="none" stroke="#33415c" stroke-width="6"/><path d="M88 128 L112 104 L136 104 L152 128 M112 104 L104 88 L122 88" stroke="#e63946" stroke-width="6" fill="none"/>'
    if kind == "helicopter":
        return '<ellipse cx="118" cy="104" rx="34" ry="20" fill="#4a90d9"/><rect x="148" y="100" width="34" height="8" rx="4" fill="#33415c"/><rect x="88" y="66" width="64" height="7" rx="3" fill="#33415c"/><path d="M120 73 L120 84" stroke="#33415c" stroke-width="5"/><path d="M96 124 L92 136 M140 124 L144 136" stroke="#33415c" stroke-width="4"/>'
    if kind == "canoe":
        return '<path d="M68 112 Q120 132 172 112 L162 128 Q120 140 78 128 Z" fill="#a9714b"/><path d="M104 112 L96 88 M136 112 L146 88" stroke="#8a5a33" stroke-width="5" stroke-linecap="round"/>'
    if kind == "jeep":
        return '<path d="M80 118 L88 98 L156 98 L162 118 Z" fill="#58b368"/><rect x="96" y="84" width="44" height="16" rx="4" fill="#33415c"/><circle cx="98" cy="122" r="11" fill="#222"/><circle cx="146" cy="122" r="11" fill="#222"/>'
    if kind == "van":
        return '<rect x="82" y="88" width="68" height="38" rx="10" fill="#e8eef4" stroke="#9db4c0" stroke-width="3"/><rect x="90" y="96" width="52" height="16" rx="4" fill="#aee2ff"/><circle cx="102" cy="130" r="10" fill="#33415c"/><circle cx="138" cy="130" r="10" fill="#33415c"/>'
    if kind == "tram":
        return '<rect x="86" y="78" width="68" height="44" rx="12" fill="#ffb703"/><rect x="94" y="86" width="52" height="18" rx="4" fill="#dff3ff"/><path d="M120 78 L120 64 M104 64 H136" stroke="#33415c" stroke-width="4"/><circle cx="104" cy="126" r="8" fill="#33415c"/><circle cx="136" cy="126" r="8" fill="#33415c"/>'
    if kind == "tire":
        return '<circle cx="120" cy="110" r="34" fill="none" stroke="#222" stroke-width="17"/><path d="M92 84 L100 76 M120 76 V66 M148 84 L156 76 M92 136 L100 144 M120 144 V154 M148 136 L156 144" stroke="#222" stroke-width="6"/><circle cx="120" cy="110" r="11" fill="#9db4c0"/><path d="M120 84 V136 M94 110 H146" stroke="#5b6470" stroke-width="6"/>'
    if kind == "wheel":
        return '<circle cx="120" cy="110" r="36" fill="none" stroke="#8a5a33" stroke-width="10"/><circle cx="120" cy="110" r="9" fill="#6e4525"/><path d="M120 74 V146 M84 110 H156 M95 85 L145 135 M145 85 L95 135" stroke="#a9714b" stroke-width="7"/>'
    if kind == "ship":
        return '<path d="M72 116 L168 116 L156 138 L84 138 Z" fill="#33415c"/><rect x="96" y="92" width="48" height="24" rx="4" fill="#ffffff"/><rect x="104" y="98" width="10" height="8" fill="#aee2ff"/><rect x="120" y="98" width="10" height="8" fill="#aee2ff"/><rect x="112" y="76" width="16" height="16" fill="#e63946"/>'
    if kind == "crane":
        return '<path d="M84 140 L84 72 L164 72" stroke="#d9a400" stroke-width="8" fill="none"/><path d="M84 72 L84 140 M164 72 L132 140 M96 140 L164 84" stroke="#d9a400" stroke-width="4"/><path d="M150 72 L150 96" stroke="#333" stroke-width="3"/><rect x="138" y="96" width="24" height="18" fill="#8a5a33"/>'
    if kind == "taxi":
        return '<path d="M76 118 L88 96 L152 96 L164 118 L158 118 A14 14 0 0 0 130 118 L110 118 A14 14 0 0 0 82 118 Z" fill="#ffb703"/><rect x="96" y="84" width="48" height="16" rx="6" fill="#33415c"/><rect x="110" y="74" width="20" height="12" rx="3" fill="#ffffff"/><path d="M112 80 H128" stroke="#333" stroke-width="3"/><circle cx="96" cy="120" r="10" fill="#33415c"/><circle cx="144" cy="120" r="10" fill="#33415c"/>'
    if kind == "subway":
        return '<path d="M52 148 Q52 52 120 52 Q188 52 188 148 Z" fill="none" stroke="#5b6470" stroke-width="8"/><rect x="84" y="78" width="72" height="44" rx="10" fill="#4a90d9"/><rect x="92" y="86" width="56" height="18" rx="4" fill="#dff3ff"/><circle cx="104" cy="126" r="8" fill="#33415c"/><circle cx="136" cy="126" r="8" fill="#33415c"/><path d="M64 148 H176" stroke="#333" stroke-width="5"/>'
    if kind == "rocket":
        return '<path d="M120 36 Q146 72 142 122 L98 122 Q94 72 120 36 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><circle cx="120" cy="86" r="13" fill="#aee2ff" stroke="#4a90d9" stroke-width="4"/><path d="M98 112 Q74 124 72 144 L98 136 M142 112 Q166 124 168 144 L142 136" fill="#e63946"/><path d="M108 128 Q120 156 132 128 Q120 138 108 128 Z" fill="#ffb703"/>'
    if kind == "yacht":
        return '<path d="M72 122 L168 122 L156 142 L84 142 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M120 122 L120 64 L152 122 Z" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><path d="M116 122 L116 78 L94 122 Z" fill="#ef476f"/><path d="M72 152 Q96 142 120 152 T168 152" stroke="#4a90d9" stroke-width="4" fill="none"/>'
    if kind == "ferry":
        return '<path d="M64 120 L176 120 L164 142 L76 142 Z" fill="#4a90d9"/><rect x="84" y="96" width="72" height="24" rx="4" fill="#ffffff"/><rect x="92" y="102" width="12" height="9" fill="#aee2ff"/><rect x="110" y="102" width="12" height="9" fill="#aee2ff"/><rect x="128" y="102" width="12" height="9" fill="#aee2ff"/><rect x="112" y="80" width="16" height="16" fill="#33415c"/>'
    if kind == "ambulance":
        return '<rect x="76" y="84" width="64" height="42" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M140 94 L160 94 L168 108 L168 126 L140 126 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M96 96 V116 M86 106 H106" stroke="#e63946" stroke-width="7"/><circle cx="98" cy="130" r="10" fill="#33415c"/><circle cx="148" cy="130" r="10" fill="#33415c"/>'
    return vehicle("car")


def building(x, y, w, h, color, sign=""):
    windows = "".join(
        f'<rect x="{x + 6 + (i % 3) * (w // 3 - 4)}" y="{y + 8 + (i // 3) * 14}" width="9" height="9" fill="#dff3ff"/>'
        for i in range(6)
    )
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{color}"/><rect x="{x}" y="{y}" width="{w}" height="10" fill="#00000022"/>{windows}{sign}'


def place(word: str) -> str:
    if word == "lake":
        return (
            '<ellipse cx="120" cy="128" rx="72" ry="24" fill="#4a90d9"/>'
            '<path d="M56 122 Q80 112 104 122 M136 134 Q160 124 184 134" stroke="#ffffff" stroke-width="4" fill="none"/>'
            + tree(48, 108)
            + tree(196, 106, 0.9)
            + '<path d="M150 116 Q158 106 166 116 Q158 122 150 116 Z" fill="#ffffff"/>'
        )
    if word == "river":
        return (
            '<path d="M60 0 Q90 60 66 108 Q48 144 84 180 L150 180 Q110 140 128 104 Q148 62 116 0 Z" fill="#4a90d9"/>'
            '<path d="M76 20 Q96 60 84 96" stroke="#ffffff" stroke-width="5" fill="none" opacity="0.7"/>'
            + tree(36, 96, 0.9)
            + tree(200, 88, 1.0)
            + bush(52, 150)
            + bush(196, 158)
        )
    if word == "valley":
        return (
            '<path d="M0 150 L76 44 L112 116 L140 60 L240 150 L240 180 L0 180 Z" fill="#7ec850"/>'
            '<path d="M76 44 L92 66 L62 68 Z" fill="#ffffff"/><path d="M140 60 L154 78 L128 80 Z" fill="#ffffff"/>'
            '<path d="M104 140 Q120 150 136 140" stroke="#4a90d9" stroke-width="7" fill="none"/>'
            + tree(40, 138, 0.8)
            + tree(200, 142, 0.8)
        )
    if word == "waterfall":
        return (
            '<rect x="30" y="36" width="180" height="104" rx="8" fill="#8a7a5f"/>'
            '<path d="M104 40 L136 40 L134 128 L106 128 Z" fill="#dff3ff"/>'
            '<path d="M112 44 L110 122 M122 44 L122 126 M132 44 L134 122" stroke="#4a90d9" stroke-width="4"/>'
            '<ellipse cx="120" cy="142" rx="58" ry="14" fill="#4a90d9"/>'
            '<path d="M84 138 Q96 130 108 138 M132 138 Q144 130 156 138" stroke="#ffffff" stroke-width="4" fill="none"/>'
            + tree(36, 96, 0.8)
            + tree(206, 100, 0.8)
        )
    if word == "beach":
        return (
            '<path d="M0 132 Q80 116 240 128 L240 180 L0 180 Z" fill="#f7e3b0"/>'
            '<path d="M0 116 Q90 104 170 114 L240 110 L240 132 Q120 122 0 132 Z" fill="#4a90d9"/>'
            '<path d="M150 84 L196 126 L104 126 Z" fill="#ef476f"/><path d="M150 84 L150 126" stroke="#8a5a33" stroke-width="5"/>'
            '<circle cx="60" cy="152" r="7" fill="#ff8fab"/><path d="M178 150 q6 -8 12 0 q-6 6 -12 0" fill="#ff8fab"/>'
        )
    if word == "island":
        return (
            '<ellipse cx="120" cy="142" rx="86" ry="22" fill="#f7e3b0"/>'
            '<path d="M120 138 Q112 104 96 88 M120 138 Q132 102 152 94" stroke="#4a90d9" stroke-width="8" fill="none"/>'
            '<path d="M112 96 Q96 84 84 92 M112 96 Q120 76 136 78 M112 96 Q130 84 144 94" stroke="#3e9b4f" stroke-width="7" fill="none" stroke-linecap="round"/>'
            '<rect x="116" y="96" width="7" height="42" fill="#8a5a33"/>'
        )
    if word == "desert":
        return (
            '<path d="M0 130 Q60 106 120 126 T240 122 L240 180 L0 180 Z" fill="#f2c14e"/>'
            '<path d="M0 152 Q90 136 240 150 L240 180 L0 180 Z" fill="#e8b04b"/>'
            '<rect x="176" y="100" width="12" height="38" rx="6" fill="#3e9b4f"/><rect x="160" y="110" width="10" height="22" rx="5" fill="#3e9b4f"/><rect x="190" y="108" width="10" height="24" rx="5" fill="#3e9b4f"/>'
            '<circle cx="212" cy="30" r="17" fill="#ffb703"/>'
        )
    if word == "volcano":
        return (
            '<path d="M40 162 L92 66 L148 66 L200 162 Z" fill="#8a6d4b"/>'
            '<ellipse cx="120" cy="68" rx="30" ry="9" fill="#e63946"/>'
            '<path d="M110 72 Q104 110 96 132 M132 72 Q138 108 146 130" stroke="#ff8c42" stroke-width="8" fill="none"/>'
            '<circle cx="92" cy="86" r="5" fill="#ff8c42"/><circle cx="150" cy="80" r="5" fill="#ffb703"/><circle cx="120" cy="56" r="6" fill="#9db4c0" opacity="0.8"/>'
        )
    if word == "glacier":
        return (
            '<path d="M32 96 L84 52 L140 82 L208 56 L208 150 L32 150 Z" fill="#dff3ff" stroke="#a8d8f0" stroke-width="3"/>'
            '<path d="M84 52 L104 84 L64 84 Z" fill="#ffffff"/><path d="M140 82 L158 104 L122 104 Z" fill="#ffffff"/>'
            '<path d="M60 150 L76 108 L92 150 M150 150 L166 112 L182 150" stroke="#a8d8f0" stroke-width="5" fill="none"/>'
        )
    if word == "coast":
        return (
            '<path d="M0 90 L110 70 L130 150 L0 180 Z" fill="#8a7a5f"/>'
            '<path d="M100 96 Q170 84 240 100 L240 180 L120 180 Q104 140 100 96 Z" fill="#3aa7d6"/>'
            '<path d="M120 112 Q150 102 180 112 M150 140 Q180 130 210 140" stroke="#ffffff" stroke-width="4" fill="none"/>'
            '<ellipse cx="52" cy="76" rx="22" ry="12" fill="#58b368"/>'
        )
    if word == "shore":
        return (
            '<path d="M0 120 Q120 104 240 118 L240 180 L0 180 Z" fill="#f7e3b0"/>'
            '<path d="M0 104 Q120 92 240 104 L240 124 Q120 114 0 126 Z" fill="#4a90d9"/>'
            '<circle cx="52" cy="148" r="10" fill="#9db4c0"/><circle cx="92" cy="158" r="7" fill="#8a7a5f"/><circle cx="176" cy="154" r="9" fill="#9db4c0"/>'
            '<path d="M140 142 q8 -10 16 0 q-8 8 -16 0" fill="#ff8fab"/>'
        )
    if word == "stream":
        return (
            '<path d="M0 128 Q90 112 240 130 L240 156 Q120 142 0 152 Z" fill="#4a90d9"/>'
            '<path d="M20 138 Q60 130 100 138 M140 146 Q180 138 220 146" stroke="#ffffff" stroke-width="4" fill="none"/>'
            '<circle cx="64" cy="118" r="10" fill="#9db4c0"/><circle cx="172" cy="122" r="12" fill="#8a7a5f"/>'
            + tree(40, 100, 0.8)
            + tree(206, 102, 0.8)
            + bush(120, 122)
        )
    if word == "peak":
        return (
            '<path d="M20 170 L96 44 L150 110 L176 72 L220 170 Z" fill="#7d8a99"/>'
            '<path d="M96 44 L114 70 L78 72 Z" fill="#ffffff"/><path d="M176 72 L188 90 L164 92 Z" fill="#ffffff"/>'
            '<path d="M150 110 L150 84" stroke="#333" stroke-width="4"/><polygon points="150,84 168,90 150,96" fill="#e63946"/>'
        )
    if word == "mountain":
        return (
            '<path d="M16 170 L84 58 L124 108 L148 74 L224 170 Z" fill="#6b7c8d"/>'
            '<path d="M84 58 L100 82 L68 84 Z" fill="#ffffff"/><path d="M148 74 L160 92 L136 94 Z" fill="#ffffff"/>'
            + tree(36, 150, 0.7)
            + tree(206, 150, 0.7)
        )
    if word == "forest":
        return (
            tree(44, 118, 1.2)
            + tree(100, 104, 1.4)
            + tree(156, 112, 1.2)
            + tree(208, 100, 1.0)
            + bush(76, 158)
            + bush(176, 160)
        )
    if word == "field":
        return (
            '<path d="M0 128 Q120 112 240 126 L240 180 L0 180 Z" fill="#f2c14e"/>'
            + "".join(
                f'<path d="M{20 + i * 22} 132 L{14 + i * 22} 104 M{20 + i * 22} 132 L{26 + i * 22} 104" stroke="#d9a400" stroke-width="3"/>'
                for i in range(10)
            )
            + '<ellipse cx="120" cy="108" rx="34" ry="14" fill="#e63946"/>'
        )
    if word == "downtown":
        return (
            building(28, 52, 44, 104, "#5b8e9e")
            + building(82, 34, 52, 122, "#7fb3d5")
            + building(146, 62, 42, 94, "#4a90d9")
            + building(194, 44, 36, 112, "#6a5acd")
            + '<path d="M0 160 H240" stroke="#33415c" stroke-width="8"/>'
        )
    if word in ("town", "village"):
        base = building(36, 84, 52, 44, "#f2d7a0") + building(
            150, 80, 56, 48, "#bfe3f2"
        )
        roofs = '<polygon points="30,86 62,64 94,86" fill="#c0392b"/><polygon points="144,82 178,60 212,82" fill="#8a5a33"/>'
        road = '<path d="M104 128 L136 128 L150 180 L90 180 Z" fill="#9db4c0"/>'
        return base + roofs + road + tree(112, 112, 0.7)
    if word == "factory":
        return (
            building(52, 84, 120, 64, "#9db4c0")
            + '<rect x="150" y="44" width="18" height="60" fill="#8a3324"/><circle cx="159" cy="36" r="10" fill="#ffffff" opacity="0.8"/><circle cx="170" cy="26" r="13" fill="#ffffff" opacity="0.65"/>'
        )
    if word == "harbor":
        return (
            '<rect x="20" y="140" width="200" height="10" fill="#8a5a33"/>'
            '<path d="M60 138 L84 138 L78 122 L66 122 Z" fill="#e63946"/><path d="M72 122 L72 100 L86 100 L82 122 Z" fill="#ffffff"/>'
            '<path d="M140 138 L168 138 L160 120 L148 120 Z" fill="#4a90d9"/><path d="M154 120 L154 96 L166 96 L162 120 Z" fill="#ffffff"/>'
            '<path d="M20 160 Q60 150 100 160 T180 160 T240 160" stroke="#4a90d9" stroke-width="5" fill="none"/>'
        )
    if word == "station":
        return (
            '<rect x="52" y="62" width="136" height="66" rx="8" fill="#5b5b8a"/><rect x="64" y="74" width="112" height="22" rx="4" fill="#dff3ff"/>'
            '<path d="M40 140 H200" stroke="#333" stroke-width="7"/><path d="M60 152 H180" stroke="#8a5a33" stroke-width="4"/>'
            '<circle cx="92" cy="112" r="7" fill="#ffd93d"/><circle cx="148" cy="112" r="7" fill="#ffd93d"/>'
        )
    if word == "airport":
        return (
            building(52, 76, 110, 56, "#bfe3f2")
            + '<path d="M162 118 L206 88 L210 104 L176 126 Z" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><path d="M28 156 H212" stroke="#33415c" stroke-width="8"/>'
        )
    if word == "stadium":
        return '<ellipse cx="120" cy="118" rx="86" ry="36" fill="#58b368"/><ellipse cx="120" cy="112" rx="60" ry="22" fill="#3e9b4f"/><path d="M52 96 Q120 58 188 96" stroke="#ffffff" stroke-width="9" fill="none"/><circle cx="120" cy="112" r="7" fill="#ffffff"/>'
    if word == "castle":
        return (
            '<rect x="84" y="70" width="72" height="72" fill="#b8c4ce"/>'
            '<rect x="72" y="88" width="22" height="54" fill="#a8b6c2"/><rect x="146" y="88" width="22" height="54" fill="#a8b6c2"/>'
            '<path d="M84 70 L96 52 L108 70 L120 48 L132 70 L144 52 L156 70 Z" fill="#8a5a33"/>'
            '<rect x="112" y="116" width="16" height="26" rx="7" fill="#5a3a22"/><polygon points="116,70 116,54 130,60 116,66" fill="#e63946"/>'
        )
    if word == "church":
        return (
            '<rect x="92" y="88" width="56" height="56" fill="#f7f3e8"/>'
            '<polygon points="86,90 120,62 154,90" fill="#8a3324"/>'
            '<rect x="114" y="44" width="12" height="26" fill="#f7f3e8"/><polygon points="110,46 120,32 130,46" fill="#8a3324"/>'
            '<path d="M120 32 V20 M114 26 H126" stroke="#d9a400" stroke-width="4"/>'
            '<rect x="112" y="116" width="16" height="28" rx="7" fill="#5a3a22"/>'
        )
    if word == "temple":
        return (
            '<polygon points="64,84 120,48 176,84" fill="#8a3324"/><polygon points="76,96 120,68 164,96" fill="#a5522f"/>'
            '<rect x="88" y="96" width="64" height="44" fill="#f7e3b0"/>'
            '<path d="M104 96 V140 M120 92 V140 M136 96 V140" stroke="#8a3324" stroke-width="6"/>'
            '<rect x="80" y="140" width="80" height="8" fill="#8a3324"/>'
        )
    if word == "mall":
        return (
            building(56, 56, 128, 92, "#dfeef7")
            + '<rect x="56" y="56" width="128" height="18" fill="#ef476f"/><rect x="104" y="116" width="32" height="32" fill="#33415c"/>'
        )
    if word == "bakery":
        return (
            building(64, 76, 112, 68, "#f7e3b0")
            + '<ellipse cx="120" cy="88" rx="34" ry="14" fill="#ffffff"/><path d="M96 128 Q120 108 144 128 L144 144 L96 144 Z" fill="#e8b06d"/>'
        )
    if word == "bank":
        return (
            '<polygon points="64,78 120,52 176,78" fill="#33415c"/>'
            + building(76, 78, 88, 62, "#eef3f8")
            + '<path d="M88 88 V132 M104 88 V132 M120 88 V132 M136 88 V132 M152 88 V132" stroke="#9db4c0" stroke-width="6"/>'
        )
    if word == "clinic":
        return (
            building(76, 66, 88, 78, "#ffffff")
            + '<path d="M120 92 V124 M104 108 H136" stroke="#e63946" stroke-width="9"/>'
        )
    if word == "company":
        return (
            building(66, 48, 108, 100, "#5b8e9e")
            + '<rect x="92" y="36" width="56" height="16" fill="#33415c"/>'
        )
    if word == "court":
        return (
            '<polygon points="60,80 120,50 180,80" fill="#33415c"/>'
            + building(78, 80, 84, 60, "#eef3f8")
            + '<path d="M94 92 V130 M110 92 V130 M126 92 V130 M142 92 V130" stroke="#8a5a33" stroke-width="6"/>'
        )
    if word == "district":
        return (
            '<rect x="56" y="52" width="128" height="92" rx="8" fill="#e9f7ee" stroke="#58b368" stroke-width="4"/>'
            '<path d="M62 92 Q100 80 120 98 T178 90 M88 58 Q96 100 86 138 M140 54 Q132 100 148 140" stroke="#9db4c0" stroke-width="5" fill="none"/>'
            '<circle cx="120" cy="98" r="10" fill="#e63946"/><circle cx="88" cy="76" r="7" fill="#4a90d9"/><circle cx="156" cy="120" r="7" fill="#ffb703"/>'
        )
    if word == "gate":
        return (
            '<rect x="72" y="70" width="16" height="74" fill="#8a5a33"/><rect x="152" y="70" width="16" height="74" fill="#8a5a33"/>'
            '<path d="M64 74 Q120 48 176 74" stroke="#8a5a33" stroke-width="9" fill="none"/>'
            '<path d="M88 144 L88 96 M152 144 L152 96" stroke="#6e4525" stroke-width="5"/>'
            '<circle cx="120" cy="76" r="7" fill="#ffd93d"/>'
        )
    if word == "market":
        return (
            '<path d="M56 92 L184 92 L176 144 L64 144 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
            '<path d="M48 92 Q120 58 192 92" fill="#ef476f"/><path d="M88 92 L88 144 M120 92 L120 144 M152 92 L152 144" stroke="#d7dee8" stroke-width="3"/>'
            '<circle cx="104" cy="118" r="10" fill="#ffb703"/><circle cx="128" cy="112" r="10" fill="#58b368"/><circle cx="144" cy="124" r="9" fill="#e63946"/>'
        )
    if word == "tower":
        return '<path d="M104 156 L114 64 L126 64 L136 156 Z" fill="#c0c8d0"/><rect x="100" y="44" width="40" height="24" rx="4" fill="#e63946"/><path d="M120 44 L120 26" stroke="#333" stroke-width="4"/><circle cx="120" cy="24" r="5" fill="#ffd93d"/>'
    if word == "zoo":
        return (
            '<rect x="76" y="92" width="88" height="52" fill="none" stroke="#8a5a33" stroke-width="5"/>'
            + animal("giraffe")
            + '<path d="M76 92 L164 92" stroke="#8a5a33" stroke-width="7"/>'
        )
    if word == "park":
        return (
            tree(52, 110, 1.1)
            + tree(120, 96, 1.3, True)
            + tree(190, 108, 1.0)
            + bush(84, 152)
            + bush(164, 152)
            + '<path d="M52 160 Q120 148 188 160" stroke="#c99b6d" stroke-width="9" fill="none"/>'
        )
    if word == "city":
        return (
            building(24, 70, 40, 86, "#5b8e9e")
            + building(72, 44, 46, 112, "#7fb3d5")
            + building(126, 62, 42, 94, "#4a90d9")
            + building(176, 52, 40, 104, "#6a5acd")
            + '<path d="M0 162 H240" stroke="#33415c" stroke-width="8"/>'
        )
    if word == "store":
        return (
            building(64, 76, 112, 70, "#f7e3b0")
            + '<path d="M56 80 Q120 52 184 80 L184 92 L56 92 Z" fill="#ef476f"/><rect x="104" y="114" width="32" height="32" fill="#5a3a22"/><circle cx="84" cy="104" r="7" fill="#ffb703"/><circle cx="156" cy="104" r="7" fill="#58b368"/>'
        )
    if word == "school":
        return (
            building(56, 72, 128, 74, "#f2c14e")
            + '<polygon points="48,76 120,40 192,76" fill="#c0392b"/><rect x="112" y="112" width="16" height="34" fill="#5a3a22"/><path d="M120 40 L120 26" stroke="#333" stroke-width="3"/><polygon points="120,26 134,30 120,36" fill="#e63946"/>'
        )
    if word == "hotel":
        return (
            building(68, 48, 104, 100, "#dfeef7")
            + '<circle cx="120" cy="70" r="11" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/><text x="120" y="76" font-size="15" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">H</text>'
        )
    if word == "bridge":
        return (
            '<path d="M40 110 Q120 62 200 110" stroke="#8a5a33" stroke-width="12" fill="none"/>'
            '<path d="M40 110 Q120 62 200 110 L200 124 Q120 80 40 124 Z" fill="#a9714b"/>'
            '<path d="M70 96 V142 M120 84 V142 M170 96 V142" stroke="#8a5a33" stroke-width="7"/>'
            '<path d="M0 140 Q60 128 120 140 T240 140 L240 180 L0 180 Z" fill="#4a90d9"/>'
            '<path d="M30 156 Q50 148 70 156 M150 160 Q170 152 190 160" stroke="#ffffff" stroke-width="4" fill="none"/>'
        )
    # 기본 장소: 건물+문
    return (
        building(76, 64, 88, 82, "#dfeef7")
        + '<rect x="110" y="116" width="20" height="30" fill="#5a3a22"/>'
    )


def body_part(word: str) -> str:
    # 사람 실루엣 + 강조 부위
    base = (
        '<circle cx="120" cy="52" r="30" fill="#ffcf9f"/>'
        '<path d="M96 54 Q100 30 120 30 Q140 30 144 54 Q132 44 120 46 Q108 44 96 54 Z" fill="#5a3a22"/>'
        '<circle cx="109" cy="54" r="3.4" fill="#333"/><circle cx="131" cy="54" r="3.4" fill="#333"/>'
        '<path d="M111 66 Q120 72 129 66" stroke="#b55242" stroke-width="3" fill="none"/>'
        '<rect x="96" y="82" width="48" height="62" rx="14" fill="#4a90d9"/>'
        '<path d="M96 92 L66 118 M144 92 L174 118" stroke="#e8a87c" stroke-width="13" stroke-linecap="round"/>'
        '<path d="M104 144 L100 168 M136 144 L140 168" stroke="#33415c" stroke-width="13" stroke-linecap="round"/>'
    )

    def ring(x, y, rx=16, ry=12):
        return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="none" stroke="#e63946" stroke-width="4"/><ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#e63946" opacity="0.22"/>'

    if word == "throat":
        return (
            base
            + '<rect x="110" y="72" width="20" height="22" rx="8" fill="#e07a5f"/>'
            + ring(120, 84, 17, 13)
        )
    if word == "forehead":
        return (
            base
            + '<path d="M98 44 Q120 32 142 44 L142 52 Q120 42 98 52 Z" fill="#ffb703" opacity="0.65"/>'
            + ring(120, 44, 24, 8)
        )
    if word == "liver":
        return (
            base
            + '<path d="M104 104 Q120 94 138 102 Q150 108 144 118 Q130 126 108 120 Q96 114 104 104 Z" fill="#a0402a"/>'
            + ring(124, 110, 26, 15)
        )
    if word == "hip":
        return base + ring(120, 142, 30, 12)
    if word == "neck":
        return (
            base
            + '<rect x="108" y="76" width="24" height="14" fill="#ffcf9f"/>'
            + ring(120, 83, 20, 8)
        )
    if word == "wrist":
        return base + ring(70, 122, 13, 10)
    if word == "waist":
        return (
            base
            + '<rect x="96" y="118" width="48" height="12" fill="#33415c"/>'
            + ring(120, 124, 28, 9)
        )
    if word == "skin":
        return (
            '<rect x="88" y="56" width="64" height="84" rx="10" fill="#f7e3b0"/>'
            '<rect x="88" y="56" width="64" height="20" rx="10" fill="#ffcf9f"/>'
            '<rect x="88" y="76" width="64" height="18" fill="#fff3d6"/>'
            '<rect x="88" y="94" width="64" height="18" fill="#f2a65a"/>'
            '<rect x="88" y="112" width="64" height="28" rx="10" fill="#e07a5f"/>'
            '<path d="M88 76 H152 M88 94 H152 M88 112 H152" stroke="#c98f04" stroke-width="3" stroke-dasharray="5 3"/>'
        )
    if word == "cheek":
        return base + ring(136, 62, 11, 9)
    if word == "chest":
        return base + ring(120, 102, 22, 18)
    if word == "elbow":
        return base + ring(66, 118, 12, 12)
    if word == "knee":
        return base + ring(102, 156, 11, 9)
    if word == "eyebrow":
        return (
            base
            + '<path d="M100 48 Q110 43 118 48 M122 48 Q132 43 140 48" stroke="#5a3a22" stroke-width="4" fill="none" stroke-linecap="round"/>'
        )
    if word == "eye":
        return (
            '<ellipse cx="120" cy="100" rx="52" ry="30" fill="#ffffff" stroke="#d7a08a" stroke-width="4"/>'
            '<circle cx="120" cy="100" r="22" fill="#5b3a29"/><circle cx="120" cy="100" r="10" fill="#191410"/>'
            '<circle cx="126" cy="94" r="4" fill="#ffffff"/>'
            '<path d="M76 84 Q120 62 164 84" stroke="#5a3a22" stroke-width="7" fill="none" stroke-linecap="round"/>'
        )
    if word == "mouth":
        return (
            '<ellipse cx="120" cy="104" rx="44" ry="28" fill="#b55242"/>'
            '<ellipse cx="120" cy="110" rx="34" ry="18" fill="#7a2e1d"/>'
            '<ellipse cx="120" cy="118" rx="18" ry="8" fill="#e07a9a"/>'
            '<path d="M80 96 Q120 84 160 96 L160 88 Q120 76 80 88 Z" fill="#ffffff"/>'
        )
    if word == "ear":
        return (
            '<path d="M104 64 Q142 56 144 98 Q146 130 116 140 Q100 144 96 128 Q92 112 104 104 Q96 92 104 64 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/>'
            '<path d="M110 84 Q126 88 124 106 Q122 120 110 120" stroke="#d9a06b" stroke-width="4" fill="none"/>'
        )
    if word == "hand":
        return '<path d="M96 148 L96 104 Q96 88 104 88 Q110 88 110 104 L110 76 Q110 64 118 64 Q126 64 126 76 L126 72 Q126 60 134 60 Q142 60 142 72 L142 80 Q142 66 150 66 Q158 66 158 82 L158 112 Q158 148 132 150 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/>'
    if word == "foot":
        return (
            '<path d="M92 122 Q92 84 104 72 L112 72 Q114 100 124 112 L160 124 Q172 128 170 138 Q168 148 152 148 L104 148 Q92 146 92 122 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/>'
            '<path d="M156 122 Q162 118 166 122 M148 126 Q154 122 158 126" stroke="#d9a06b" stroke-width="3" fill="none"/>'
        )
    if word == "leg":
        return (
            '<path d="M100 56 L116 56 L112 148 L96 148 Z" fill="#4a90d9"/>'
            '<path d="M128 56 L144 56 L150 148 L134 148 Z" fill="#357abd"/>'
            '<path d="M92 150 L116 150 L116 160 L92 160 Z" fill="#33415c"/><path d="M130 150 L154 150 L154 160 L130 160 Z" fill="#33415c"/>'
        )
    if word == "face":
        return face_expr("happy")
    if word == "ankle":
        return (
            '<rect x="104" y="52" width="18" height="52" fill="#ffcf9f"/>'
            '<path d="M104 104 Q104 132 126 136 L158 142 Q168 144 166 154 L104 154 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/>'
            + ring(114, 108, 15, 11)
        )
    if word == "brain":
        return (
            '<path d="M84 108 Q72 78 98 66 Q106 50 126 60 Q148 48 158 70 Q176 82 164 106 Q168 130 140 134 Q132 148 112 140 Q88 138 84 108 Z" fill="#ff8fab" stroke="#d6336c" stroke-width="3"/>'
            '<path d="M98 84 Q112 76 124 86 M104 108 Q120 98 134 108 M116 70 Q120 88 112 100" stroke="#d6336c" stroke-width="3.5" fill="none"/>'
        )
    if word == "bone":
        return '<path d="M92 84 Q80 76 76 88 Q72 100 84 104 L84 128 Q72 134 78 146 Q84 158 96 150 L144 108 Q156 104 152 92 Q148 80 136 86 Z" fill="#f7f3e8" stroke="#c9b489" stroke-width="3" transform="rotate(2 120 110)"/>'
    if word == "heart":
        return (
            '<path d="M120 142 C84 110 76 88 94 72 C108 58 120 72 120 84 C120 72 132 58 146 72 C164 88 156 110 120 142 Z" fill="#e63946"/>'
            '<path d="M104 72 Q98 56 110 48 M136 72 Q142 56 130 48" stroke="#a0402a" stroke-width="6" fill="none"/>'
            '<path d="M112 48 L112 36 M128 48 L128 36" stroke="#4a90d9" stroke-width="6"/>'
        )
    if word == "lip":
        return (
            '<path d="M72 104 Q96 78 120 92 Q144 78 168 104 Q144 132 120 124 Q96 132 72 104 Z" fill="#e07a9a"/>'
            '<path d="M76 102 Q120 92 164 102" stroke="#c9184a" stroke-width="4" fill="none"/>'
        )
    if word == "muscle":
        return (
            '<path d="M64 128 Q64 104 96 100 L132 100 Q146 100 144 116 Q142 130 126 130 L96 132 Q72 134 64 128 Z" fill="#ffcf9f"/>'
            '<ellipse cx="112" cy="92" rx="26" ry="18" fill="#ffcf9f"/>'
            '<path d="M100 82 Q112 72 128 80 Q138 88 134 100 Q120 106 106 100 Q96 94 100 82 Z" fill="#ffdbac"/>'
            '<path d="M132 100 L150 72 Q156 62 166 68 L172 84 Q176 98 164 104 L146 112 Z" fill="#ffcf9f"/>'
            '<circle cx="168" cy="76" r="13" fill="#ffcf9f"/>'
        )
    if word == "thumb":
        return '<path d="M104 148 L104 108 Q104 92 118 92 L148 92 Q156 92 154 104 L152 126 Q168 104 176 98 Q184 92 188 102 Q190 114 176 132 L164 148 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/>'
    if word == "toe":
        return (
            '<path d="M84 124 Q84 96 100 88 L108 88 Q112 112 124 120 L158 130 Q172 134 170 144 Q168 154 152 154 L96 154 Q84 152 84 124 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/>'
            '<path d="M150 122 Q156 116 162 122 M140 128 Q146 122 152 128" stroke="#d9a06b" stroke-width="3" fill="none"/>'
            + ring(128, 126, 26, 14)
        )
    if word == "skeleton":
        return (
            '<path d="M120 118 L120 150" stroke="#e8e3d9" stroke-width="9"/>'
            '<circle cx="120" cy="46" r="24" fill="#f7f3e8" stroke="#c9b489" stroke-width="3"/>'
            '<circle cx="110" cy="46" r="6" fill="#2b2b2b"/><circle cx="130" cy="46" r="6" fill="#2b2b2b"/>'
            '<path d="M112 62 Q120 68 128 62" stroke="#8a7a5f" stroke-width="3" fill="none"/>'
            '<path d="M98 92 Q120 84 142 92 M100 106 Q120 98 140 106 M104 120 Q120 114 136 120" stroke="#e8e3d9" stroke-width="9" fill="none"/>'
            '<path d="M98 92 L78 116 M142 92 L162 116 M104 136 L96 160 M136 136 L144 160" stroke="#e8e3d9" stroke-width="8" stroke-linecap="round"/>'
        )
    if word == "nose":
        return base + ring(120, 62, 9, 12)
    if word == "head":
        return base + ring(120, 54, 28, 26)
    if word == "finger":
        return base + ring(74, 134, 10, 14)
    if word == "shoulder":
        return base + ring(98, 94, 13, 11)
    if word == "blood":
        return (
            base
            + '<path d="M100 96 Q120 118 140 96" stroke="#c92a2a" stroke-width="7" fill="none"/>'
            + '<path d="M120 76 Q132 92 120 102 Q108 92 120 76 Z" fill="#e63946"/>'
            + ring(120, 104, 26, 16)
        )
    if word == "hair":
        return (
            base
            + '<path d="M96 56 Q104 34 124 36 Q142 38 144 58 Q130 46 118 50 Q104 52 96 56 Z" fill="#e63946" opacity="0.45"/>'
        )
    if word == "tongue":
        return (
            base
            + '<ellipse cx="120" cy="74" rx="11" ry="9" fill="#7a2e1d"/>'
            + '<ellipse cx="120" cy="80" rx="8" ry="10" fill="#ff8fab"/>'
            + '<path d="M120 72 L120 86" stroke="#e07a9a" stroke-width="2.5"/>'
        )
    return base + ring(120, 100)


def face_expr(mood: str) -> str:
    mouths = {
        "happy": '<path d="M98 96 Q120 116 142 96" stroke="#b55242" stroke-width="5" fill="none" stroke-linecap="round"/>',
        "sad": '<path d="M102 108 Q120 94 138 108" stroke="#b55242" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M92 92 Q88 106 94 112 Q100 106 96 92" fill="#7fb3d5"/>',
        "angry": '<path d="M102 108 L138 108" stroke="#b55242" stroke-width="5" stroke-linecap="round"/><path d="M96 56 L112 64 M144 56 L128 64" stroke="#333" stroke-width="5" stroke-linecap="round"/>',
        "surprised": '<ellipse cx="120" cy="104" rx="10" ry="13" fill="#7a2e1d"/>',
        "serious": '<path d="M104 108 L136 108" stroke="#b55242" stroke-width="5" stroke-linecap="round"/><path d="M94 64 L114 70 M146 64 L126 70" stroke="#333" stroke-width="5" stroke-linecap="round"/>',
        "strange": '<path d="M100 112 Q112 100 124 112 Q136 124 146 108" stroke="#b55242" stroke-width="5" fill="none" stroke-linecap="round"/>',
        "sleepy": '<path d="M100 72 Q110 78 120 72 M124 72 Q134 78 144 72" stroke="#333" stroke-width="4" fill="none"/>',
        "scared": '<ellipse cx="120" cy="104" rx="13" ry="10" fill="#7a2e1d"/><path d="M98 52 Q104 48 112 52 M128 52 Q136 48 142 52" stroke="#333" stroke-width="4" fill="none"/>',
    }
    return (
        '<circle cx="120" cy="92" r="52" fill="#ffcf9f"/>'
        '<circle cx="101" cy="82" r="6" fill="#333"/><circle cx="139" cy="82" r="6" fill="#333"/>'
        '<circle cx="88" cy="100" r="8" fill="#ffb3c1" opacity="0.75"/><circle cx="152" cy="100" r="8" fill="#ffb3c1" opacity="0.75"/>'
        + mouths.get(mood, mouths["happy"])
    )


def prop(kind: str, color: str = "#ffd93d") -> str:
    if kind == "trophy":
        return f'<path d="M100 62 H140 L136 96 Q120 108 104 96 Z" fill="{color}"/><path d="M100 68 Q74 68 80 88 Q86 102 104 100 M140 68 Q166 68 160 88 Q154 102 136 100" fill="none" stroke="{color}" stroke-width="8"/><rect x="114" y="104" width="12" height="14" fill="{color}"/><rect x="100" y="118" width="40" height="10" rx="3" fill="#8a5a33"/>'
    if kind == "medal":
        return '<path d="M104 56 L120 88 L136 56 L148 62 L128 96 L112 96 L92 62 Z" fill="#e63946"/><circle cx="120" cy="116" r="24" fill="#ffd93d" stroke="#d9a400" stroke-width="4"/><path d="M120 104 l4 9 10 1 -7 7 2 10 -9 -5 -9 5 2 -10 -7 -7 10 -1 Z" fill="#fff3d6"/>'
    if kind == "target":
        return '<circle cx="120" cy="104" r="38" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><circle cx="120" cy="104" r="27" fill="#e63946"/><circle cx="120" cy="104" r="16" fill="#ffffff"/><circle cx="120" cy="104" r="7" fill="#e63946"/><path d="M120 104 L168 60" stroke="#8a5a33" stroke-width="5"/><path d="M168 60 L154 62 M168 60 L164 74" stroke="#e63946" stroke-width="5"/>'
    if kind == "scales":
        return '<path d="M120 64 V132" stroke="#8a5a33" stroke-width="7"/><path d="M84 76 H156" stroke="#8a5a33" stroke-width="6"/><circle cx="120" cy="60" r="7" fill="#ffd93d"/><path d="M84 76 L68 108 L100 108 Z M156 76 L140 108 L172 108 Z" fill="none" stroke="#8a5a33" stroke-width="4"/><path d="M68 108 Q84 118 100 108 M140 108 Q156 118 172 108" stroke="#d9a400" stroke-width="6" fill="none"/><rect x="100" y="132" width="40" height="8" rx="3" fill="#8a5a33"/>'
    if kind == "bulb":
        return '<circle cx="120" cy="100" r="30" fill="#ffe066"/><rect x="108" y="126" width="24" height="16" rx="4" fill="#9db4c0"/><path d="M120 88 Q112 100 120 112 Q128 100 120 88 M120 112 L120 122" stroke="#d9a400" stroke-width="4" fill="none"/><path d="M84 64 L78 54 M156 64 L162 54 M120 52 L120 40" stroke="#ffb703" stroke-width="5" stroke-linecap="round"/>'
    if kind == "heart":
        return '<path d="M120 138 C84 108 76 88 92 72 C106 58 120 70 120 82 C120 70 134 58 148 72 C164 88 156 108 120 138 Z" fill="#e63946"/>'
    if kind == "brokenheart":
        return '<path d="M120 138 C84 108 76 88 96 74 L114 92 L106 106 L118 118 L108 128 C104 132 112 136 120 138 Z M120 138 C156 108 164 88 144 74 L126 92 L134 106 L122 118 L132 128 C136 132 128 136 120 138 Z" fill="#c9184a"/><path d="M114 92 L106 106 L118 118 L108 128 M126 92 L134 106 L122 118 L132 128" stroke="#ffffff" stroke-width="3" fill="none"/>'
    if kind == "gear":
        return '<g fill="#9db4c0"><rect x="108" y="58" width="24" height="92" rx="6"/><rect x="74" y="92" width="92" height="24" rx="6"/><rect x="86" y="70" width="24" height="24" transform="rotate(45 98 82)"/><rect x="130" y="70" width="24" height="24" transform="rotate(45 142 82)"/><rect x="86" y="114" width="24" height="24" transform="rotate(45 98 126)"/><rect x="130" y="114" width="24" height="24" transform="rotate(45 142 126)"/></g><circle cx="120" cy="104" r="20" fill="#eef3f8"/>'
    if kind == "key":
        return '<circle cx="104" cy="96" r="20" fill="none" stroke="#d9a400" stroke-width="9"/><path d="M118 108 L158 130 M146 122 L158 110 M156 130 L168 120" stroke="#d9a400" stroke-width="9" stroke-linecap="round"/>'
    if kind == "shield":
        return '<path d="M120 52 L162 66 V104 Q162 134 120 150 Q78 134 78 104 V66 Z" fill="#4a90d9"/><path d="M120 52 L162 66 V104 Q162 134 120 150 Z" fill="#357abd"/><path d="M104 100 L116 114 L138 86" stroke="#ffffff" stroke-width="8" fill="none" stroke-linecap="round"/>'
    if kind == "crown":
        return '<path d="M76 124 L84 76 L104 102 L120 68 L136 102 L156 76 L164 124 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/><circle cx="120" cy="116" r="7" fill="#e63946"/><circle cx="98" cy="118" r="5" fill="#2273a8"/><circle cx="142" cy="118" r="5" fill="#2273a8"/>'
    if kind == "gem":
        return '<polygon points="92,76 148,76 162,100 120,140 78,100" fill="#7fd4ff" stroke="#2b8bc2" stroke-width="3"/><path d="M78 100 H162 M92 76 L104 100 L96 140 M148 76 L136 100 L144 140 M104 100 H136" stroke="#2b8bc2" stroke-width="3" fill="none"/>'
    if kind == "gift":
        return obj("gift")
    if kind == "bell":
        return '<path d="M96 118 Q96 76 120 70 Q144 76 144 118 L152 130 L88 130 Z" fill="#ffd93d"/><circle cx="120" cy="140" r="8" fill="#d9a400"/><circle cx="120" cy="62" r="8" fill="#d9a400"/>'
    if kind == "compass":
        return '<circle cx="120" cy="106" r="36" fill="#ffffff" stroke="#33415c" stroke-width="5"/><polygon points="120,78 128,106 120,134 112,106" fill="#e63946"/><polygon points="92,106 120,100 148,106 120,112" fill="#33415c"/><circle cx="120" cy="106" r="5" fill="#ffd93d"/>'
    if kind == "magnet":
        return '<path d="M96 72 V112 Q96 140 120 140 Q144 140 144 112 V72 L128 72 V112 Q128 124 120 124 Q112 124 112 112 V72 Z" fill="#e63946"/><rect x="96" y="72" width="16" height="14" fill="#d7dee8"/><rect x="128" y="72" width="16" height="14" fill="#d7dee8"/>'
    if kind == "chart":
        return '<path d="M84 140 V96 M108 140 V82 M132 140 V104 M156 140 V70" stroke="#58b368" stroke-width="14" stroke-linecap="round"/><path d="M80 140 H164" stroke="#33415c" stroke-width="5"/><path d="M84 88 L108 74 L132 96 L156 62" stroke="#e63946" stroke-width="5" fill="none"/><polygon points="156,62 142,64 154,74" fill="#e63946"/>'
    if kind == "thermometer":
        return '<rect x="112" y="56" width="16" height="62" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="117" y="84" width="6" height="34" fill="#e63946"/><circle cx="120" cy="130" r="13" fill="#e63946"/><path d="M104 76 H136 M104 92 H132 M104 108 H130" stroke="#9db4c0" stroke-width="3"/>'
    if kind == "clock":
        return obj("clock")
    if kind == "calendar":
        return obj("calendar")
    if kind == "bookprop":
        return obj("book")
    if kind == "question":
        return '<circle cx="120" cy="106" r="40" fill="#ffffff" stroke="#4a90d9" stroke-width="5"/><text x="120" y="124" font-size="52" font-weight="bold" fill="#4a90d9" text-anchor="middle" font-family="Arial, sans-serif">?</text>'
    if kind == "exclaim":
        return '<circle cx="120" cy="106" r="40" fill="#ffffff" stroke="#e63946" stroke-width="5"/><text x="120" y="124" font-size="52" font-weight="bold" fill="#e63946" text-anchor="middle" font-family="Arial, sans-serif">!</text>'
    if kind == "star":
        return '<path d="M120 52 L134 92 L176 94 L142 120 L154 160 L120 136 L86 160 L98 120 L64 94 L106 92 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/>'
    if kind == "flag":
        return '<path d="M96 52 V150" stroke="#8a5a33" stroke-width="7"/><path d="M96 56 L156 70 L96 92 Z" fill="#e63946"/><circle cx="112" cy="72" r="6" fill="#ffffff"/>'
    if kind == "map":
        return '<rect x="76" y="68" width="88" height="68" rx="6" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/><path d="M92 120 Q110 92 120 104 Q132 118 148 92" stroke="#e63946" stroke-width="4" fill="none" stroke-dasharray="7 5"/><circle cx="148" cy="92" r="7" fill="#e63946"/><circle cx="92" cy="120" r="7" fill="#4a90d9"/>'
    if kind == "bridge":
        return '<path d="M64 120 Q120 84 176 120" stroke="#8a5a33" stroke-width="9" fill="none"/><path d="M64 120 V140 M92 108 V140 M120 100 V140 M148 108 V140 M176 120 V140" stroke="#8a5a33" stroke-width="6"/><path d="M56 140 H184" stroke="#33415c" stroke-width="6"/>'
    if kind == "doorprop":
        return obj("door")
    if kind == "seeds":
        return '<path d="M104 128 Q120 92 136 128" fill="#8a5a33"/><path d="M112 104 Q120 88 128 104" stroke="#58b368" stroke-width="5" fill="none"/>'
    if kind == "brush":
        return '<path d="M104 128 L132 88" stroke="#8a5a33" stroke-width="9" stroke-linecap="round"/><path d="M132 88 L148 66 L158 76 L144 100 Z" fill="#c0c8d0"/><path d="M148 66 L158 76 L152 86 L140 80 Z" fill="#e63946"/>'
    if kind == "flask":
        return '<path d="M112 66 H128 M116 66 V92 L98 128 Q96 138 108 138 L132 138 Q144 138 142 128 L124 92 V66" fill="none" stroke="#4a90d9" stroke-width="5"/><path d="M106 122 Q120 112 134 122 L138 132 Q120 140 102 132 Z" fill="#58b368"/><circle cx="114" cy="112" r="4" fill="#ffffff"/><circle cx="128" cy="118" r="3" fill="#ffffff"/>'
    if kind == "controller":
        return '<rect x="84" y="88" width="72" height="36" rx="18" fill="#33415c"/><circle cx="102" cy="106" r="7" fill="#e63946"/><circle cx="120" cy="100" r="4" fill="#ffffff"/><circle cx="138" cy="106" r="4" fill="#ffd93d"/><circle cx="146" cy="114" r="4" fill="#58b368"/>'
    if kind == "wallet":
        return '<rect x="88" y="84" width="64" height="44" rx="10" fill="#8a5a33"/><rect x="88" y="84" width="64" height="16" rx="8" fill="#6e4525"/><circle cx="140" cy="108" r="6" fill="#ffd93d"/>'
    if kind == "envelope":
        return '<rect x="80" y="84" width="80" height="48" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M80 88 L120 112 L160 88" fill="none" stroke="#d7dee8" stroke-width="4"/>'
    if kind == "clipboard":
        return '<rect x="96" y="66" width="48" height="68" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="110" y="58" width="20" height="14" rx="4" fill="#8a5a33"/><path d="M106 90 H134 M106 104 H134 M106 118 H126" stroke="#9db4c0" stroke-width="4"/>'
    if kind == "coin":
        return '<ellipse cx="120" cy="132" rx="30" ry="9" fill="#d9a400"/><ellipse cx="120" cy="122" rx="30" ry="9" fill="#ffd93d"/><ellipse cx="120" cy="112" rx="30" ry="9" fill="#ffe066"/>'
    if kind == "ladder":
        return '<path d="M104 60 L104 140 M136 60 L136 140 M104 76 H136 M104 94 H136 M104 112 H136 M104 130 H136" stroke="#8a5a33" stroke-width="7"/>'
    if kind == "database":
        return '<ellipse cx="120" cy="72" rx="34" ry="12" fill="#4a90d9"/><path d="M86 72 V132 a34 12 0 0 0 68 0 V72" fill="#357abd"/><path d="M86 96 a34 12 0 0 0 68 0 M86 118 a34 12 0 0 0 68 0" fill="none" stroke="#aee2ff" stroke-width="4"/>'
    if kind == "puzzle":
        return '<path d="M96 96 h16 v-12 a10 10 0 1 1 20 0 v12 h16 v20 h-16 v12 a10 10 0 1 1 -20 0 v-12 h-16 Z" fill="#ef476f" transform="translate(-8,-8)"/>'
    if kind == "lantern":
        return '<ellipse cx="120" cy="104" rx="26" ry="34" fill="#ffb703"/><path d="M104 84 Q120 76 136 84 M104 124 Q120 132 136 124" stroke="#d96c1f" stroke-width="4" fill="none"/><path d="M120 70 V56 M112 56 H128" stroke="#33415c" stroke-width="4"/>'
    if kind == "podium":
        return '<rect x="104" y="96" width="32" height="44" fill="#8a5a33"/><path d="M92 96 L148 96 L142 82 L98 82 Z" fill="#a9714b"/><path d="M120 82 L120 64" stroke="#33415c" stroke-width="4"/><circle cx="120" cy="60" r="5" fill="#33415c"/>'
    if kind == "mic":
        return '<rect x="112" y="58" width="16" height="34" rx="8" fill="#33415c"/><path d="M100 84 Q100 108 120 108 Q140 108 140 84" fill="none" stroke="#33415c" stroke-width="6"/><path d="M120 108 L120 134" stroke="#33415c" stroke-width="6"/>'
    if kind == "clover":
        return '<circle cx="104" cy="92" r="18" fill="#58b368"/><circle cx="136" cy="92" r="18" fill="#3e9b4f"/><circle cx="120" cy="76" r="18" fill="#7ec850"/><path d="M120 110 Q116 132 104 142" stroke="#3e9b4f" stroke-width="6" fill="none"/>'
    if kind == "cap":
        return '<path d="M88 108 L120 58 L152 108 Z" fill="#33415c"/><rect x="104" y="108" width="32" height="36" fill="#ffd93d"/><path d="M120 76 L120 108" stroke="#d9a400" stroke-width="4"/>'
    if kind == "briefcase":
        return '<rect x="84" y="86" width="72" height="48" rx="8" fill="#8a5a33"/><path d="M84 104 H156" stroke="#6e4525" stroke-width="4"/><path d="M106 86 Q120 68 134 86" fill="none" stroke="#5a3a22" stroke-width="6"/><rect x="112" y="100" width="16" height="10" fill="#ffd93d"/>'
    if kind == "steering":
        return '<circle cx="120" cy="106" r="36" fill="none" stroke="#33415c" stroke-width="9"/><circle cx="120" cy="106" r="10" fill="#9db4c0"/><path d="M120 96 V78 M92 118 L112 112 M148 118 L128 112" stroke="#33415c" stroke-width="7"/>'
    if kind == "cross":
        return '<rect x="108" y="64" width="24" height="72" fill="#e63946"/><rect x="88" y="84" width="64" height="24" fill="#e63946"/>'
    if kind == "gavel":
        return '<rect x="104" y="64" width="44" height="18" rx="6" fill="#8a5a33" transform="rotate(-24 126 73)"/><path d="M120 82 L104 122" stroke="#6e4525" stroke-width="9" stroke-linecap="round"/><path d="M84 136 H156" stroke="#33415c" stroke-width="7"/>'
    if kind == "tooth":
        return '<path d="M96 72 Q120 60 144 72 Q156 84 148 104 L142 132 Q140 142 130 140 L124 128 Q120 120 116 128 L110 140 Q100 142 98 132 L92 104 Q84 84 96 72 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
    if kind == "violin":
        return '<ellipse cx="120" cy="116" rx="26" ry="20" fill="#c0392b"/><circle cx="120" cy="100" r="16" fill="#a93226"/><circle cx="120" cy="100" r="5" fill="#5a2418"/><path d="M122 92 L146 60" stroke="#5a3a22" stroke-width="5"/><path d="M146 60 L162 84" stroke="#5a3a22" stroke-width="4"/>'
    if kind == "pan":
        return '<circle cx="108" cy="108" r="28" fill="#5b6470"/><circle cx="108" cy="108" r="20" fill="#8a939e"/><path d="M132 100 L164 84" stroke="#5b6470" stroke-width="10" stroke-linecap="round"/><circle cx="120" cy="100" r="7" fill="#ffb703"/><circle cx="126" cy="114" r="6" fill="#58b368"/>'
    return f'<circle cx="120" cy="106" r="34" fill="{color}"/>'


# ── 장면 조립 ─────────────────────────────────────────

PALETTES = [
    ("#ffcf9f", "#4a90d9", "#33415c", "#5a3a22"),
    ("#f1c27d", "#ef476f", "#5b3a29", "#2b2118"),
    ("#8d5524", "#58b368", "#33415c", "#191410"),
    ("#ffdbac", "#ffd93d", "#7b2d8b", "#8a5a33"),
    ("#e0ac69", "#ff8c42", "#2b2d42", "#3a2a1a"),
]


def seeded(word: str) -> int:
    return int(hashlib.md5(word.encode("utf-8")).hexdigest()[:6], 16)


def person_scene(spec: dict, seed: int) -> str:
    skin, shirt, pants, hairc = PALETTES[seed % len(PALETTES)]
    shirt = spec.get("shirt", shirt)
    pants = spec.get("pants", pants)
    hair_style = spec.get("hair", "short" if seed % 3 else "bun")
    if spec.get("grey"):
        hair_style = "grey"
    if spec.get("long_hair"):
        hair_style = "long"
    s = person(
        skin=skin,
        hair=hairc,
        hair_style=hair_style,
        shirt=shirt,
        pants=pants,
        arms=spec.get("arms", "down"),
        hat=spec.get("hat", ""),
        glasses=spec.get("glasses", False),
        bow=spec.get("bow", False),
    )
    ps = 1.18 * float(spec.get("scale", 1))
    s = f'<g transform="translate({120 - 120 * ps:.1f},{105 - 105 * ps:.1f}) scale({ps})">{s}</g>'
    pn = spec.get("prop", "")
    if pn:
        frag = (
            food("bread")
            if pn == "breadprop"
            else prop(pn, spec.get("prop_color", "#ffd93d"))
        )
        s += f'<g transform="translate(104,44) scale(0.55)">{frag}</g>'
    return s


def count_scene(word: str, n: int, label: str) -> str:
    cols = 10 if n > 20 else (5 if n > 10 else (4 if n > 6 else n))
    rows = (n + cols - 1) // cols
    shape = seeded(word) % 3 if n <= 12 else 0
    dots = []
    for i in range(n):
        x = 120 - (cols - 1) * 17 + (i % cols) * 34
        y = 66 + (i // cols) * (22 if rows > 4 else 30)
        if shape == 1:
            dots.append(
                f'<rect x="{x - 9}" y="{y - 9}" width="18" height="18" rx="4" fill="#4a90d9" stroke="#357abd" stroke-width="2.5"/>'
            )
        elif shape == 2:
            dots.append(
                f'<circle cx="{x}" cy="{y}" r="9" fill="#e63946" stroke="#c9184a" stroke-width="2.5"/>'
                f'<path d="M{x} {y - 11} Q{x + 4} {y - 14} {x + 8} {y - 12}" stroke="#58b368" stroke-width="2.5" fill="none"/>'
            )
        else:
            dots.append(
                f'<circle cx="{x}" cy="{y}" r="9" fill="#ffd93d" stroke="#d9a400" stroke-width="2.5"/>'
            )
    return (
        "".join(dots)
        + f'<text x="120" y="172" font-size="17" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">{label}</text>'
    )


def clock_scene(hour: int, minute: int, night: bool = False) -> str:
    import math as _m

    ha = ((hour % 12) + minute / 60) * 30 - 90
    ma = minute * 6 - 90

    def hand(ang, length, width, color):
        rad = _m.radians(ang)
        return f'<path d="M120 104 L{120 + length * _m.cos(rad):.1f} {104 + length * _m.sin(rad):.1f}" stroke="{color}" stroke-width="{width}" stroke-linecap="round"/>'

    sky = (
        '<circle cx="196" cy="34" r="13" fill="#f4f1de"/><circle cx="190" cy="30" r="10" fill="#14213d"/>'
        if night
        else '<circle cx="200" cy="32" r="16" fill="#ffd93d"/>'
    )
    ticks = "".join(
        f'<path d="M{120 + 30 * _m.cos(_m.radians(i * 30)):.1f} {104 + 30 * _m.sin(_m.radians(i * 30)):.1f} L{120 + 36 * _m.cos(_m.radians(i * 30)):.1f} {104 + 36 * _m.sin(_m.radians(i * 30)):.1f}" stroke="#33415c" stroke-width="3"/>'
        for i in range(12)
    )
    return (
        sky
        + f'<circle cx="120" cy="104" r="44" fill="#ffffff" stroke="#33415c" stroke-width="6"/>{ticks}'
        + hand(ha, 22, 7, "#33415c")
        + hand(ma, 32, 5, "#e63946")
        + '<circle cx="120" cy="104" r="5" fill="#e63946"/>'
    )


COLOR_HEX = {
    "red": "#e63946",
    "blue": "#2273d8",
    "green": "#3e9b4f",
    "yellow": "#ffd93d",
    "white": "#ffffff",
    "black": "#222222",
    "pink": "#ff8fab",
    "brown": "#8a5a33",
    "gray": "#9aa0a6",
    "purple": "#7b2d8b",
    "silver": "#c0c8d0",
    "gold": "#ffd93d",
}


def color_scene(word: str) -> str:
    c = COLOR_HEX.get(word, "#e63946")
    dark = "#333333" if word in ("white", "yellow", "pink", "silver") else "#ffffff"
    return (
        f'<path d="M60 132 Q70 76 118 66 Q168 58 176 96 Q182 126 150 134 Q110 144 60 132 Z" fill="{c}"/>'
        f'<path d="M84 108 Q120 84 158 104" stroke="{dark}" stroke-width="10" fill="none" opacity="0.35"/>'
        '<path d="M168 84 L196 62" stroke="#8a5a33" stroke-width="9" stroke-linecap="round"/>'
        f'<path d="M190 56 Q200 72 196 88 L182 92 Q178 70 190 56 Z" fill="{c}"/>'
        '<ellipse cx="120" cy="152" rx="64" ry="10" fill="#000000" opacity="0.10"/>'
    )


def fraction_scene(word: str) -> str:
    if word == "half":
        return '<rect x="72" y="72" width="96" height="56" rx="6" fill="#ffffff" stroke="#33415c" stroke-width="4"/><rect x="72" y="72" width="48" height="56" fill="#e63946"/><path d="M120 64 V136" stroke="#33415c" stroke-width="5"/>'
    return (
        '<circle cx="120" cy="104" r="40" fill="#ffffff" stroke="#33415c" stroke-width="4"/>'
        '<path d="M120 104 L120 64 A40 40 0 0 1 160 104 Z" fill="#e63946"/>'
        '<path d="M120 64 V144 M80 104 H160" stroke="#33415c" stroke-width="4"/>'
    )


# 단어별 장면 지정: (배경, 종류, 값...)
# 종류: animal/fruit/food/object/vehicle/place/body/face/person/prop/count/clock/color/fraction
SCENES: dict[str, tuple] = {}


def S(word, bgkind, kind, *args):
    SCENES[word] = (bgkind, kind, *args)


# 동물 전부
for _w in list(ANIMALS):
    S(_w, "sky", "animal", _w)
for _w in [
    "apple",
    "grape",
    "lemon",
    "pear",
    "mango",
    "melon",
    "peach",
    "kiwi",
    "cherry",
    "orange",
    "banana",
    "plum",
    "papaya",
    "pineapple",
    "blueberry",
    "raspberry",
    "cranberry",
    "persimmon",
]:
    S(_w, "stage", "fruit", _w)
for _w in ["stomach", "intestine", "submarine"]:
    pass  # 기존 파일 유지 (중복 없음)
S("worm", "stage", "animal", "worm")
# 음식
for _w in [
    "cookie",
    "biscuit",
    "snack",
    "cake",
    "bread",
    "cheese",
    "egg",
    "sandwich",
    "pizza",
    "hamburger",
    "soup",
    "salad",
    "noodle",
    "curry",
    "pasta",
    "spaghetti",
    "sausage",
    "pie",
    "popcorn",
    "corn",
    "carrot",
    "tomato",
    "potato",
    "onion",
    "cucumber",
    "pepper",
    "beef",
    "meat",
    "pork",
    "bacon",
    "butter",
    "jam",
    "honey",
    "cream",
    "flour",
    "dessert",
    "pancake",
    "pumpkin",
    "vegetable",
    "bean",
    "lettuce",
    "vinegar",
    "oil",
    "peanut",
]:
    S(_w, "stage", "food", _w)
# 장소와 자연
for _w in [
    "lake",
    "river",
    "valley",
    "waterfall",
    "beach",
    "island",
    "desert",
    "volcano",
    "glacier",
    "coast",
    "shore",
    "stream",
    "peak",
    "mountain",
    "forest",
    "field",
    "downtown",
    "town",
    "village",
    "factory",
    "harbor",
    "station",
    "airport",
    "stadium",
    "castle",
    "church",
    "temple",
    "mall",
    "bakery",
    "bank",
    "clinic",
    "company",
    "court",
    "district",
    "gate",
    "market",
    "tower",
    "zoo",
    "park",
    "city",
]:
    S(_w, "sky", "place", _w)
# 몸
for _w in [
    "throat",
    "forehead",
    "liver",
    "hip",
    "neck",
    "wrist",
    "waist",
    "skin",
    "cheek",
    "chest",
    "elbow",
    "knee",
    "eyebrow",
]:
    S(_w, "stage", "body", _w)
S("die", "stage", "special", "die")
S("ugly", "stage", "special", "ugly")
# 탈것
for _w, _k in [
    ("car", "car"),
    ("bus", "bus"),
    ("truck", "truck"),
    ("train", "train"),
    ("plane", "plane"),
    ("boat", "boat"),
    ("bike", "bike"),
    ("motorcycle", "motorcycle"),
    ("helicopter", "helicopter"),
    ("canoe", "canoe"),
    ("jeep", "jeep"),
    ("van", "van"),
    ("tram", "tram"),
    ("tire", "tire"),
    ("wheel", "wheel"),
    ("ship", "ship"),
    ("crane", "crane"),
    ("airplane", "plane"),
    ("bicycle", "bike"),
]:
    S(_w, "sky", "vehicle", _k)
# 색깔
for _w in COLOR_HEX:
    S(_w, "stage", "color", _w)
# 숫자 세기 장면
for _w, _n in [
    ("eleven", 11),
    ("twelve", 12),
    ("twenty", 20),
    ("fifty", 50),
    ("thirty", 30),
    ("forty", 40),
    ("hundred", 100),
    ("dozen", 12),
]:
    S(_w, "stage", "count", _n, _w)
for _w, _n in [
    ("first", 1),
    ("third", 3),
    ("fourth", 4),
    ("fifth", 5),
    ("sixth", 6),
    ("seventh", 7),
    ("eighth", 8),
    ("ninth", 9),
    ("tenth", 10),
    ("once", 1),
    ("twice", 2),
]:
    S(_w, "stage", "count", _n, _w)
S("skeleton", "stage", "body", "skeleton")
S("two", "stage", "count", 2, "two")
S("second", "stage", "count", 2, "second")
S("twice", "stage", "special", "twice")
S("half", "stage", "fraction", "half")
S("quarter", "stage", "fraction", "quarter")
S("billion", "stage", "special", "billion")
S("percent", "stage", "special", "percent")
# 시간 개념
for _w, _h, _m, _night in [
    ("morning", 7, 0, False),
    ("afternoon", 3, 0, False),
    ("evening", 7, 0, True),
    ("night", 11, 0, True),
    ("hour", 12, 0, False),
    ("minute", 12, 30, False),
    ("second", 12, 5, False),
    ("now", 10, 10, False),
    ("tonight", 9, 0, True),
]:
    S(_w, "stage", "clock", _h, _m, _night)
S("today", "stage", "special", "today")
S("tomorrow", "stage", "special", "tomorrow")
S("yesterday", "stage", "special", "yesterday")
S("week", "stage", "special", "week")
S("month", "stage", "special", "month")
S("soon", "stage", "special", "soon")
S("always", "stage", "special", "always")
S("sometimes", "stage", "special", "sometimes")
S("never", "stage", "special", "never")
S("yet", "stage", "special", "yet")
S("still", "stage", "special", "still")
S("space", "stage", "special", "space")
S("mercury", "night", "special", "mercury")
S("jupiter", "night", "special", "jupiter")


def PP(word, propkind, arms="hold", bgk="stage"):
    SCENES[word] = (bgk, "person_prop", propkind, arms)


def PR(word, propkind, bgk="stage", color="#ffd93d"):
    SCENES[word] = (bgk, "prop", propkind, color)


def PS(word, spec, bgk="stage"):
    SCENES[word] = (bgk, "person", spec)


# 가족·사람
PS("mother", {"hair": "bun", "shirt": "#ef476f", "arms": "wave"})
PS("father", {"shirt": "#4a90d9", "glasses": True})
PS("sister", {"hair": "long", "shirt": "#ff8fab", "scale": 0.85})
PS("brother", {"shirt": "#58b368", "scale": 0.85, "hat": "cap_red"})
PS("son", {"shirt": "#ffd93d", "scale": 0.72, "hair": "short"})
PS("daughter", {"hair": "long", "shirt": "#b388ff", "scale": 0.72, "bow": True})
PS("uncle", {"shirt": "#7b6fd6", "hat": "hat_yellow"})
PS("aunt", {"hair": "bun", "shirt": "#ffb703"})
PS("boy", {"shirt": "#3ec1d3", "scale": 0.78, "hat": "cap_red"})
PS("girl", {"hair": "long", "shirt": "#ff8fab", "scale": 0.78, "bow": True})
PS("man", {"shirt": "#33415c"})
PS("woman", {"hair": "long", "shirt": "#c9184a"})
PS("baby", {"scale": 0.55, "shirt": "#ffffff", "hair": "short"})
PS("friend", {"arms": "wave", "shirt": "#58b368"})
PS(
    "teacher",
    {"shirt": "#ffffff", "pants": "#33415c", "prop": "bookprop", "arms": "point"},
)
PS("cousin", {"scale": 0.85, "shirt": "#ff8c42", "hair": "bun"})
PS("prince", {"shirt": "#7b2d8b", "hat": "crown", "pants": "#4a2d6b"})
PS("princess", {"hair": "long", "shirt": "#ff8fab", "hat": "crown", "bow": True})
PS("king", {"grey": True, "shirt": "#7b2d8b", "hat": "crown"})
PS("queen", {"hair": "bun", "shirt": "#c9184a", "hat": "crown"})
PS("wizard", {"shirt": "#5b3a8e", "hat": "hat_yellow"})
PS("witch", {"hair": "long", "shirt": "#191410"})
PS(
    "student",
    {"shirt": "#ffffff", "pants": "#33415c", "prop": "bookprop", "scale": 0.85},
)
PS("person", {"shirt": "#9aa0a6"})
PS("beginner", {"scale": 0.8, "shirt": "#a8dadc", "arms": "wave"})
PS("youth", {"scale": 0.85, "shirt": "#ffd93d", "hat": "cap_red"})
PS("volunteer", {"shirt": "#58b368", "arms": "wave"})
# 직업
PS("actor", {"shirt": "#191410", "prop": "star"})
PS("artist", {"shirt": "#f2f2f2", "prop": "bulb", "arms": "point"})
PS("athlete", {"shirt": "#e63946", "pants": "#ffffff", "arms": "both_up"})
PS("baker", {"shirt": "#ffffff", "prop": "breadprop"})
PS("businessman", {"shirt": "#ffffff", "pants": "#33415c", "prop": "gift"})
PS("captain", {"shirt": "#ffffff", "pants": "#33415c", "hat": "cap_red"})
PS("chemist", {"shirt": "#ffffff", "prop": "bulb"})
PS("dancer", {"shirt": "#ff8fab", "arms": "both_up"})
PS("dentist", {"shirt": "#ffffff", "prop": "gear"})
PS("designer", {"shirt": "#191410", "prop": "bulb", "arms": "point"})
PS("doctor", {"shirt": "#ffffff", "pants": "#5b8e9e", "prop": "heart"})
PS("driver", {"shirt": "#ffb703", "hat": "cap_red"})
PS("engineer", {"shirt": "#ff8c42", "hat": "hat_yellow"})
PS("farmer", {"shirt": "#58b368", "hat": "hat_yellow"})
PS("firefighter", {"shirt": "#e63946", "hat": "cap_red"})
PS("guard", {"shirt": "#33415c", "prop": "shield"})
PS("judge", {"shirt": "#191410", "prop": "scales"})
PS("lawyer", {"shirt": "#33415c", "prop": "scales"})
PS("manager", {"shirt": "#5b8e9e", "prop": "chart"})
PS("nurse", {"shirt": "#ffffff", "pants": "#aee2ff", "hair": "bun", "prop": "heart"})
PS("officer", {"shirt": "#2b4c7e", "hat": "cap_red"})
PS("painter", {"shirt": "#f2f2f2", "prop": "bulb"})
PS("pilot", {"shirt": "#ffffff", "pants": "#33415c", "hat": "cap_red"})
PS("professor", {"grey": True, "glasses": True, "shirt": "#5b3a29", "prop": "bookprop"})
PS("reporter", {"shirt": "#ef476f", "prop": "bell"})
PS("singer", {"shirt": "#b388ff", "prop": "bell"})
PS("soldier", {"shirt": "#5d6b4f", "hat": "cap_red"})
PS("writer", {"shirt": "#f4f1de", "prop": "bookprop", "arms": "hold"})

# 동작: 사람+소품
PP("admire", "trophy", "point")
PP("achieve", "medal", "both_up")
PP("add", "bulb")
PP("advise", "question")
PP("agree", "shield", "wave")
PP("allow", "doorprop", "wave")
PP("appear", "star", "wave")
PP("apply", "bookprop")
PP("arrive", "flag", "wave")
PP("believe", "heart")
PP("belong", "doorprop")
PP("borrow", "bookprop")
PP("build", "gear")
PP("call", "bell")
PP("carry", "gift")
PP("change", "chart")
PP("check", "question")
PP("choose", "target", "point")
PP("collect", "gift")
PP("compare", "scales")
PP("complete", "flag")
PP("continue", "chart", "point")
PP("count", "chart")
PP("cover", "shield")
PP("create", "bulb", "point")
PP("decide", "question")
PP("deliver", "gift")
PP("depend", "shield")
PP("describe", "bookprop", "point")
PP("destroy", "gear")
PP("develop", "chart", "point")
PP("discover", "bulb", "point")
PP("discuss", "question", "wave")
PP("dream", "star")
PP("drop", "gear")
PP("enjoy", "gift", "wave")
PP("enter", "doorprop")
PP("expect", "bulb", "point")
PP("explain", "bookprop", "point")
PP("express", "heart", "wave")
PP("follow", "flag")
PP("forgive", "heart", "wave")
PP("guess", "question", "point")
PP("happen", "exclaim", "wave")
PP("hope", "star", "both_up")
PP("hurry", "flag")
PP("include", "gear")
PP("invite", "gift", "wave")
PP("join", "shield", "wave")
PP("keep", "medal")
PP("laugh", "star", "wave")
PP("lend", "gift")
PP("matter", "exclaim")
PP("mean", "question")
PP("notice", "bulb", "point")
PP("obey", "shield")
PP("offer", "gift", "wave")
PP("pass", "flag")
PP("pay", "medal")
PP("plan", "map")
PP("pour", "gear")
PP("practice", "medal")
PP("prefer", "heart", "point")
PP("prepare", "gift")
PP("prevent", "shield")
PP("promise", "heart")
PP("protect", "shield")
PP("provide", "gift")
PP("reach", "target", "point")
PP("realize", "bulb", "point")
PP("receive", "gift")
PP("recognize", "bulb", "point")
PP("refuse", "shield")
PP("relax", "heart")
PP("remind", "bell")
PP("repair", "gear")
PP("reply", "question")
PP("report", "chart")
PP("return", "flag")
PP("save", "medal")
PP("search", "bulb", "point")
PP("send", "gift")
PP("serve", "gear")
PP("suggest", "bulb", "wave")
PP("surprise", "exclaim", "wave")
PP("try", "trophy", "both_up")
PP("visit", "gift", "wave")
PP("waste", "gear")
PP("wish", "star", "both_up")
PP("worry", "question")

# 감정·상태 얼굴과 상징
S("happy", "stage", "face", "happy")
S("sad", "stage", "face", "sad")
S("angry", "stage", "face", "angry")
S("excited", "stage", "face", "happy")
S("afraid", "stage", "face", "scared")
S("anxious", "stage", "face", "scared")
S("nervous", "stage", "face", "scared")
S("shy", "stage", "face", "happy")
S("tired", "stage", "face", "sleepy")
S("awake", "stage", "face", "happy")
S("alive", "stage", "special", "alive")
S("dead", "stage", "special", "dead")
PR("brave", "shield")
PR("clever", "bulb")
PR("wise", "bulb")
PR("confident", "trophy")
PR("proud", "medal")
PR("famous", "star")
PR("popular", "star")
PR("important", "exclaim")
PR("dangerous", "exclaim", "#e63946")
PR("careful", "shield")
PR("certain", "target")
PR("exact", "target")
PR("correct", "target")
PR("true", "target")
PR("sure", "target")
# 나머지 단어 장면 (중복이 아니어서 처음에 제외됐던 단어들)
for _w in ["nose", "head", "finger", "shoulder", "blood", "hair", "tongue"]:
    S(_w, "stage", "body", _w)
for _w, _k in [
    ("taxi", "taxi"),
    ("subway", "subway"),
    ("rocket", "rocket"),
    ("yacht", "yacht"),
    ("ferry", "ferry"),
    ("ambulance", "ambulance"),
]:
    S(_w, "sky", "vehicle", _k)
for _w in ["store", "school", "hotel", "bridge"]:
    S(_w, "sky", "place", _w)
for _w in [
    "rain",
    "cloud",
    "storm",
    "thunder",
    "rainbow",
    "hurricane",
    "leaf",
    "satellite",
    "telescope",
    "feather",
    "kitchen",
    "bathroom",
    "bad",
    "cold",
    "long",
    "old",
    "tasty",
    "fuzzy",
    "poor",
    "full",
    "empty",
    "light",
    "dark",
    "loud",
    "sweet",
    "fantastic",
    "lonely",
    "swim",
    "music",
    "sport",
    "eraser",
    "history",
    "zero",
    "thousand",
    "million",
]:
    S(_w, "stage", "special", _w)
S("cloud", "sky", "special", "cloud")
S("rain", "sky", "special", "rain")
S("storm", "sky", "special", "storm")
S("thunder", "sky", "special", "thunder")
S("rainbow", "sky", "special", "rainbow")
S("hurricane", "sky", "special", "hurricane")
S("leaf", "sky", "special", "leaf")
S("satellite", "night", "special", "satellite")
S("telescope", "night", "special", "telescope")
S("feather", "stage", "special", "feather")
S("kitchen", "indoor", "special", "kitchen")
S("bathroom", "indoor", "special", "bathroom")
S("swim", "water", "special", "swim")
PP("sleep", "star", "down", "night")
PP("play", "controller", "wave")
PP("hunt", "target", "point")
PP("paint", "brush", "point")
PP("stop", "exclaim")
PP("hate", "exclaim", "point")
PP("fill", "gift")
PP("miss", "heart")
PP("pull", "gear")
PP("shake", "gear")
PP("sound", "bell", "wave")
PP("spend", "medal")
PP("erase", "gear")
S("hate", "stage", "face", "angry")
S("bad", "stage", "special", "bad")
PS("junior", {"scale": 0.8, "shirt": "#58b368", "hat": "cap_red"})
PS("cook", {"shirt": "#ffffff", "pants": "#33415c", "hat": "chef", "prop": "pan"})
PS("scientist", {"shirt": "#ffffff", "glasses": True, "prop": "flask"})
PS(
    "astronaut",
    {"shirt": "#ffffff", "pants": "#9db4c0", "hat": "helmet", "prop": "star"},
)
S("dragon", "sky", "animal", "dragon")
S("dinosaur", "sky", "animal", "dinosaur")
S("eraser", "stage", "special", "eraser")
S("socks", "stage", "special", "socks")
S("sweater", "stage", "special", "sweater")
S("gloves", "stage", "special", "gloves")
S("boots", "stage", "special", "boots")
S("hat", "stage", "special", "hat")
S("glasses", "stage", "object", "glasses")
S("umbrella", "stage", "object", "umbrella")
S("ring", "stage", "special", "ring")
S("chair", "indoor", "object", "chair")
S("mirror", "indoor", "object", "mirror")
S("calculator", "stage", "object", "calculator")
S("juice", "stage", "food", "juice")
S("tea", "stage", "food", "tea")
S("soda", "stage", "food", "soda")
S("chocolate", "stage", "food", "chocolate")
PR("basic", "bookprop")
PR("different", "scales")
S("private", "stage", "special", "private")
S("serious", "stage", "face", "serious")
S("sharp", "stage", "special", "sharp")
S("strange", "stage", "face", "strange")
S("rarely", "stage", "special", "rarely")
PR("honest", "shield")
PR("polite", "heart")
PR("friendly", "heart")
PR("gentle", "heart")
PR("grateful", "heart")
PR("dear", "heart")
PR("glad", "heart")
PR("pleasant", "heart")
PR("perfect", "gem")
PR("valuable", "gem")
PR("pure", "gem")
PR("powerful", "gear")
PR("strong", "gear")
PR("weak", "gear")
PR("useful", "gear")
PR("active", "flag")
PR("ready", "flag")
PR("final", "flag")
PR("successful", "trophy")
PR("lucky", "medal")
# 학교·추상 명사 상징
PR("ability", "gear")
PR("accident", "exclaim", "#e63946")
PR("advice", "question")
PR("amount", "scales")
PR("argument", "question")
PR("article", "bookprop")
PR("assignment", "bookprop")
PR("attention", "exclaim", "#ffb703")
PR("audience", "star")
PR("author", "bookprop")
PR("average", "chart")
PR("background", "map")
PR("belief", "heart")
PR("benefit", "gift")
PR("career", "medal")
PR("challenge", "trophy")
PR("chance", "bulb")
PR("chapter", "bookprop")
PR("competition", "trophy")
PR("condition", "thermometer")
PR("confidence", "trophy")
PR("culture", "flag", "#ff8fab")
PR("custom", "flag", "#58b368")
PR("danger", "exclaim", "#e63946")
PR("data", "chart")
PR("decision", "scales")
PR("definition", "bookprop")
PR("degree", "medal")
PR("detail", "bulb")
PR("dictionary", "bookprop")
PR("difference", "scales")
PR("difficulty", "gear")
PR("direction", "compass")
PR("difficulty2", "gear")
PR("discussion", "question")
PR("education", "bookprop")
PR("effort", "gear")
PR("entrance", "doorprop")
PR("environment", "map")
PR("equipment", "gear")
PR("essay", "bookprop")
PR("event", "flag")
PR("experience", "map")
PR("experiment", "gear")
PR("fact", "target")
PR("feeling", "heart")
PR("festival", "flag", "#ffb703")
PR("freedom", "flag", "#4a90d9")
PR("future", "bulb")
PR("grade", "medal")
PR("grammar", "bookprop")
PR("habit", "gear")
PR("homework", "bookprop")
PR("idea", "bulb")
PR("importance", "exclaim", "#ffb703")
PR("information", "chart")
PR("instrument", "bell")
PR("interview", "question")
PR("journey", "map")
PR("knowledge", "bookprop")
PR("language", "question")
PR("level", "chart")
PR("list", "bookprop")
PR("literature", "bookprop")
PR("magazine", "bookprop")
PR("manner", "heart")
PR("meaning", "question")
PR("medicine", "heart")
PR("message", "bell")
PR("method", "compass")
PR("mistake", "exclaim", "#e63946")
PR("model", "gear")
PR("moment", "clock")
PR("mood", "heart")
PR("nation", "flag")
PR("news", "bell")
PR("opinion", "question")
PR("organization", "gear")
PR("page", "bookprop")
PR("passage", "bookprop")
PR("pattern", "gear")
PR("payment", "medal")
PR("permission", "shield")
PR("photograph", "star")
PR("pollution", "gear")
PR("population", "chart")
PR("position", "map")
PR("pressure", "gear")
PR("problem", "question")
PR("process", "gear")
PR("product", "gift")
PR("program", "gear")
PR("progress", "chart")
PR("project", "map")
PR("question", "question")
PR("reason", "bulb")
PR("record", "medal")
PR("region", "map")
PR("relation", "bridge")
PR("report", "chart")
PR("research", "bulb")
PR("result", "target")
PR("review", "bookprop")
PR("role", "star")
PR("rule", "shield")
PR("sample", "gear")
PR("scene", "star")
PR("schedule", "calendar")
PR("score", "medal")
PR("season", "gear")
PR("seat", "target")
PR("secret", "key")
PR("shape", "gear")
PR("situation", "map")
PR("skill", "gear")
PR("society", "flag")
PR("solution", "bulb")
PR("speech", "bell")
PR("success", "trophy")
PR("support", "shield")
PR("survey", "chart")
PR("system", "gear")
PR("task", "target")
PR("technology", "gear")
PR("temperature", "thermometer")
PR("text", "bookprop")
PR("theory", "bulb")
PR("thought", "bulb")
PR("tool", "gear")
PR("topic", "question")
PR("tour", "map")
PR("tradition", "flag")
PR("training", "medal")
PR("trouble", "exclaim", "#e63946")
PR("truth", "target")
PR("type", "gear")
PR("unit", "gear")
PR("university", "bookprop")
PR("vacation", "flag", "#4a90d9")
PR("version", "gear")
PR("view", "bulb")
PR("voice", "bell")
PR("writing", "bookprop")

# 집·옷·사물 (중복 단어)
S("bedroom", "indoor", "object", "bed")
S("blanket", "indoor", "object", "blanket")
S("curtain", "indoor", "object", "curtain")
S("drawer", "indoor", "object", "drawer")
S("pillow", "indoor", "object", "pillow")
S("plate", "indoor", "object", "sink")
S("pot", "indoor", "food", "soup")
S("refrigerator", "indoor", "object", "refrigerator")
S("roof", "sky", "special", "roof")
S("rug", "indoor", "special", "rug")
S("shower", "indoor", "object", "shower")
S("spoon", "stage", "special", "spoon")
S("stairs", "stage", "object", "stairs")
S("toilet", "indoor", "object", "toilet")
S("towel", "indoor", "object", "towel")
S("blouse", "stage", "special", "blouse")
S("boot", "stage", "special", "boot")
S("glove", "stage", "special", "glove")
S("jeans", "stage", "special", "jeans")
S("ribbon", "stage", "special", "ribbon")
S("shoe", "stage", "special", "shoe")
S("sock", "stage", "special", "sock")
S("suit", "stage", "special", "suit")
S("uniform", "stage", "special", "uniform")
S("vest", "stage", "special", "vest")
S("oven", "indoor", "object", "oven")
S("fan", "indoor", "special", "fan")
S("desk", "indoor", "object", "desk")
S("table", "indoor", "object", "table")
S("room", "indoor", "special", "room")
S("belt", "stage", "object", "belt")


# 장면 지정이 없던 단어들 (임의 소품 대신 단어별 장면)
for _w, _n in [
    ("one", 1),
    ("three", 3),
    ("four", 4),
    ("five", 5),
    ("six", 6),
    ("seven", 7),
    ("eight", 8),
    ("nine", 9),
    ("ten", 10),
]:
    S(_w, "stage", "count", _n, _w)
for _w in [
    "eye",
    "mouth",
    "ear",
    "hand",
    "foot",
    "leg",
    "face",
    "ankle",
    "brain",
    "bone",
    "heart",
    "lip",
    "muscle",
    "thumb",
    "toe",
]:
    S(_w, "stage", "body", _w)
PP("eat", "pan")
PP("run", "flag")
PP("walk", "map")
PP("read", "bookprop")
PP("write", "brush")
PP("jump", "star", "both_up")
PP("see", "bulb", "point")
PP("hear", "bell", "wave")
PP("speak", "question", "wave")
PP("sing", "bell", "wave")
PP("dance", "star", "both_up")
PP("climb", "flag", "point")
PP("fly", "star", "wave")
PP("glide", "star", "wave")
PP("huddle", "heart")
PP("waddle", "star")
S("study", "stage", "person_prop", "bookprop", "hold")
S("work", "stage", "person_prop", "gear", "hold")
PP("drive", "compass")
S("ride", "sky", "vehicle", "bike")
PP("draw", "brush", "point")
PP("buy", "gift")
PP("survive", "heart")
PP("surround", "shield")
PP("explore", "map", "point")
PP("imagine", "bulb")
PP("give", "gift", "wave")
PP("take", "gift")
PP("help", "heart", "wave")
PP("find", "bulb", "point")
PP("lose", "question")
PP("win", "trophy", "both_up")
PP("start", "flag")
PP("think", "bulb")
PP("know", "bookprop")
PP("remember", "clock")
PP("forget", "question")
PP("love", "heart")
PP("want", "star", "point")
PP("accept", "shield", "wave")
PP("dry", "thermometer")
PP("fall", "gear")
PP("leave", "doorprop", "wave")
PP("melt", "thermometer")
PP("pick", "seeds", "point")
PP("plant", "seeds")
PP("push", "gear", "point")
PP("remain", "flag")
PP("rest", "heart")
PP("rise", "chart", "point")
PP("set", "target", "point")
PP("share", "gift", "wave")
PP("shine", "bulb", "wave")
PP("show", "star", "point")
PP("smile", "star", "wave")
PP("solve", "gear")
PP("stay", "doorprop")
PP("suffer", "question")
PP("tell", "question", "wave")
PP("throw", "target", "point")
PP("travel", "map", "wave")
PP("turn", "compass")
PP("wait", "clock")
PP("wake", "bulb", "wave")
PP("wave", "star", "wave")
PS("wear", {"shirt": "#e63946", "arms": "down"})
PP("wonder", "question", "point")
S("good", "stage", "special", "good")
S("big", "stage", "special", "big")
S("small", "stage", "special", "small")
S("hot", "stage", "special", "hot")
S("tall", "stage", "special", "tall")
S("short", "stage", "special", "short")
PR("new", "gift")
S("fast", "stage", "special", "fast")
S("slow", "stage", "special", "slow")
S("easy", "sky", "special", "easy")
S("easily", "sky", "special", "easy")
S("sleek", "stage", "special", "sleek")
S("relaxing", "indoor", "special", "relaxing")
S("peaceful", "sky", "special", "peaceful")
S("clear", "stage", "special", "clear")
S("calm", "water", "special", "calm")
S("hard", "stage", "special", "hard")
S("clean", "stage", "special", "clean")
S("dirty", "stage", "special", "dirty")
S("beautiful", "sky", "special", "beautiful")
S("rich", "stage", "special", "rich")
S("heavy", "stage", "special", "heavy")
S("bright", "stage", "special", "bright")
S("quiet", "stage", "special", "quiet")
S("sour", "stage", "special", "sour")
S("bitter", "stage", "special", "bitter")
S("salty", "stage", "special", "salty")
S("spicy", "stage", "special", "spicy")
S("thick", "stage", "special", "thick")
S("thin", "stage", "special", "thin")
S("magic", "stage", "special", "magic")
S("adventure", "sky", "special", "adventure")
S("map", "stage", "prop", "map", "#ffd93d")
S("able", "stage", "special", "able")
S("alone", "stage", "special", "alone")
S("amazing", "stage", "special", "amazing")
S("ancient", "sky", "special", "ancient")
S("awful", "stage", "face", "angry")
S("brief", "stage", "special", "brief")
S("common", "stage", "special", "common")
S("convenient", "indoor", "special", "convenient")
S("curious", "stage", "special", "curious")
S("deep", "water", "special", "deep")
S("early", "stage", "clock", 6, 0, False)
S("educational", "stage", "prop", "bookprop", "#ffd93d")
S("enough", "stage", "special", "enough")
S("foreign", "sky", "special", "foreign")
S("formal", "stage", "special", "formal")
S("frequent", "stage", "special", "frequent")
S("healthy", "stage", "special", "healthy")
S("local", "stage", "prop", "map", "#58b368")
S("modern", "sky", "special", "modern")
S("natural", "sky", "special", "natural")
S("necessary", "stage", "special", "necessary")
S("normal", "stage", "special", "normal")
S("ordinary", "stage", "special", "ordinary")
S("patient", "stage", "special", "patient")
S("positive", "stage", "special", "positive")
S("pretty", "sky", "special", "pretty")
S("public", "sky", "special", "public")
S("rapid", "stage", "special", "fast")
S("real", "stage", "special", "real")
S("regular", "stage", "special", "regular")
S("silent", "stage", "special", "quiet")
S("simple", "stage", "special", "simple")
S("single", "stage", "special", "single")
S("smooth", "stage", "special", "smooth")
S("special", "stage", "special", "special")
S("tiny", "stage", "special", "tiny")
S("usual", "stage", "special", "usual")
S("various", "stage", "special", "various")
S("wide", "sky", "special", "wide")
S("wild", "sky", "special", "wild")
S("wonderful", "stage", "special", "fantastic")
S("worried", "stage", "face", "scared")
S("wrong", "stage", "special", "wrong")
S("almost", "stage", "clock", 11, 55, False)
S("already", "stage", "prop", "target", "#58b368")
S("finally", "stage", "prop", "flag", "#e63946")
S("however", "stage", "prop", "scales", "#ffd93d")
S("instead", "stage", "prop", "compass", "#ffd93d")
S("often", "stage", "special", "often")
S("quietly", "stage", "special", "quiet")
S("really", "stage", "special", "really")
S("suddenly", "stage", "special", "fantastic")
S("together", "stage", "special", "together")
S("usually", "stage", "prop", "calendar", "#ffd93d")
S("very", "stage", "special", "very")
for _w in ["water", "milk", "coffee", "rice", "salt", "sugar", "candy"]:
    S(_w, "stage", "food", _w)
S("book", "stage", "object", "book")
S("pencil", "stage", "object", "pencil")
S("class", "stage", "special", "class")
S("lesson", "stage", "person_prop", "bookprop", "point")
S("paper", "stage", "special", "paper")
S("ruler", "stage", "special", "ruler")
S("bag", "stage", "object", "bag")
S("subject", "stage", "special", "subject")
S("math", "stage", "special", "math")
S("science", "stage", "prop", "flask", "#ffd93d")
S("art", "stage", "prop", "brush", "#ffd93d")
S("test", "stage", "special", "test")
S("behavior", "stage", "special", "behavior")
S("calendar", "stage", "object", "calendar")
S("character", "stage", "person_prop", "star", "wave")
S("date", "stage", "object", "calendar")
S("eruption", "sky", "place", "volcano")
S("home", "sky", "special", "home")
S("door", "indoor", "object", "door")
S("bed", "indoor", "object", "bed")
S("window", "indoor", "special", "window")
S("wall", "indoor", "special", "wall")
S("floor", "indoor", "special", "floor")
S("closet", "indoor", "object", "closet")
S("clock", "stage", "object", "clock")
S("lamp", "indoor", "object", "lamp")
S("sofa", "indoor", "object", "sofa")
S("tv", "indoor", "special", "tv")
S("fridge", "indoor", "object", "fridge")
S("apartment", "sky", "place", "building")
S("shirt", "stage", "special", "shirt")
S("pants", "stage", "special", "pants")
S("shoes", "stage", "special", "shoes")
S("skirt", "stage", "special", "skirt")
S("dress", "stage", "special", "dress")
S("coat", "stage", "special", "coat")
S("jacket", "stage", "special", "jacket")
S("scarf", "stage", "special", "scarf")
S("sneakers", "stage", "special", "sneakers")
S("tie", "stage", "special", "tie")
S("tree", "sky", "special", "tree")
S("flower", "sky", "special", "flower")
S("wind", "sky", "special", "wind")
S("sea", "water", "special", "sea")
S("grass", "sky", "special", "grass")
S("stone", "stage", "special", "stone")
S("lightning", "night", "special", "lightning")
S("nut", "stage", "special", "nut")
S("rock", "stage", "special", "rock")
S("sand", "stage", "special", "sand")
PS("police", {"shirt": "#2b4c7e", "hat": "cap_red", "prop": "shield"})
S("hospital", "sky", "place", "clinic")
S("museum", "sky", "special", "museum")
S("library", "sky", "special", "library")
S("theater", "stage", "special", "theater")
S("building", "sky", "special", "building")
S("cinema", "stage", "special", "cinema")
S("corner", "sky", "special", "corner")
S("material", "stage", "special", "material")
S("example", "stage", "special", "example")
S("forms", "stage", "special", "forms")
S("across", "sky", "special", "across")
S("mystery", "stage", "special", "mystery")
for _w in [
    "sun",
    "moon",
    "star",
    "earth",
    "mars",
    "venus",
    "comet",
    "planet",
    "saturn",
    "neptune",
    "asteroid",
    "galaxy",
    "universe",
    "meteor",
    "orbit",
]:
    S(_w, "night", "special", _w)


# 반복 소품을 단어별 장면으로 덮어씁니다.
S("strong", "stage", "special", "strong")
S("weak", "stage", "special", "weak")
S("run", "sky", "special", "run")
S("jump", "stage", "special", "jump")
S("fly", "sky", "special", "fly")
S("glide", "sky", "special", "glide")
S("drive", "sky", "special", "drive")
S("survive", "stage", "special", "survive")
S("surround", "stage", "special", "surround")
S("rest", "indoor", "special", "rest")
S("wake", "stage", "special", "wake")
S("suffer", "stage", "special", "suffer")
S("fill", "stage", "special", "fill")
S("push", "stage", "special", "push")
S("pull", "stage", "special", "pull")
S("easily", "sky", "special", "easily")
S("awful", "stage", "special", "awful")
S("real", "stage", "special", "realnew")
S("silent", "stage", "special", "silent")
S("quietly", "stage", "special", "quietly")
S("anxious", "stage", "special", "anxious")
S("nervous", "stage", "special", "nervous")
S("worried", "stage", "special", "worried")
S("suddenly", "stage", "special", "suddenly")
S("already", "stage", "special", "alreadycheck")
S("fish", "water", "animal", "fish")
S("doctor", "stage", "person_prop", "cross", "hold")
S("sleep", "night", "special", "sleep")
S("singer", "stage", "person_prop", "mic", "wave")
S("reporter", "stage", "person_prop", "mic", "point")
S("artist", "stage", "person_prop", "brush", "point")
S("painter", "stage", "person_prop", "brush", "hold")
S("chemist", "stage", "person_prop", "flask", "hold")
S("designer", "stage", "person_prop", "compass", "point")
S("driver", "stage", "person_prop", "steering", "hold")
S("businessman", "stage", "person_prop", "briefcase", "hold")
S("judge", "stage", "person_prop", "gavel", "hold")
S("dentist", "stage", "person_prop", "tooth", "hold")
PS("firefighter", {"shirt": "#e63946", "hat": "firehelmet"})
S("ability", "stage", "prop", "key", "#ffd93d")
S("difficulty", "sky", "special", "difficulty")
S("effort", "stage", "special", "effort")
S("equipment", "stage", "special", "equipment")
S("habit", "stage", "clock", 9, 0, False)
S("model", "stage", "special", "model")
S("organization", "stage", "prop", "chart", "#ffd93d")
S("pattern", "stage", "special", "pattern")
S("pollution", "sky", "special", "pollution")
S("pressure", "stage", "special", "pressure")
S("process", "stage", "special", "process")
S("program", "indoor", "object", "phone")
S("sample", "stage", "prop", "flask", "#58b368")
S("shape", "stage", "special", "shape")
S("skill", "stage", "person_prop", "medal", "both_up")
S("technology", "stage", "special", "technology")
S("tool", "indoor", "object", "tool")
S("unit", "stage", "special", "unit2")
S("version", "stage", "special", "version2")
S("article", "stage", "special", "article")
S("assignment", "stage", "prop", "clipboard", "#ffd93d")
S("author", "stage", "person_prop", "brush", "hold")
S("chapter", "stage", "special", "chapter")
S("definition", "stage", "person_prop", "bulb", "hold")
S("education", "stage", "special", "education")
S("essay", "stage", "special", "essay")
S("grammar", "stage", "special", "grammar")
S("homework", "indoor", "special", "homework")
S("knowledge", "stage", "special", "knowledge")
S("literature", "stage", "special", "literature")
S("magazine", "stage", "special", "magazine")
S("page", "stage", "special", "page1")
S("passage", "stage", "special", "passage")
S("review", "stage", "special", "review")
S("text", "stage", "special", "textpage")
S("university", "sky", "special", "university")
S("belief", "stage", "special", "belief")
S("dear", "stage", "prop", "envelope", "#ffd93d")
S("feeling", "stage", "special", "feeling")
S("friendly", "stage", "special", "friendly")
S("gentle", "sky", "special", "gentle")
S("glad", "stage", "special", "glad")
S("grateful", "stage", "person_prop", "gift", "wave")
S("manner", "stage", "special", "manner")
S("medicine", "stage", "special", "medicine")
S("mood", "stage", "special", "mood")
S("pleasant", "stage", "special", "pleasant")
S("polite", "stage", "special", "polite")
S("certain", "stage", "special", "certain")
S("correct", "stage", "special", "correct")
S("fact", "stage", "special", "fact")
S("result", "stage", "special", "result")
S("seat", "indoor", "special", "seat")
S("task", "stage", "special", "task")
S("truth", "stage", "special", "truth")
S("degree", "stage", "special", "degree")
S("grade", "stage", "special", "grade")
S("lucky", "stage", "prop", "clover", "#ffd93d")
S("payment", "stage", "prop", "wallet", "#ffd93d")
S("score", "stage", "special", "score")
S("training", "sky", "special", "training")
S("audience", "stage", "special", "audience")
S("photograph", "indoor", "object", "camera")
S("scene", "stage", "special", "scene")
S("instrument", "stage", "prop", "violin", "#ffd93d")
S("message", "stage", "prop", "envelope", "#aee2ff")
S("news", "stage", "special", "news")
S("speech", "stage", "prop", "podium", "#ffd93d")
S("voice", "stage", "special", "voice")
S("culture", "stage", "prop", "lantern", "#ffd93d")
S("custom", "sky", "special", "custom")
S("festival", "stage", "special", "festival")
S("freedom", "sky", "special", "freedom")
S("society", "sky", "special", "society")
S("tradition", "sky", "special", "custom")
S("data", "stage", "prop", "database", "#ffd93d")
S("information", "stage", "special", "information")
S("level", "stage", "prop", "ladder", "#ffd93d")
S("population", "stage", "special", "population")
S("progress", "stage", "special", "progress")
S("report", "stage", "special", "report")
S("survey", "stage", "prop", "clipboard", "#58b368")
S("argument", "stage", "special", "argument")
S("discussion", "stage", "special", "discussion")
S("interview", "stage", "person_prop", "mic", "wave")
S("language", "stage", "special", "language")
S("meaning", "stage", "special", "meaning")
S("opinion", "stage", "special", "opinion")
S("problem", "stage", "prop", "puzzle", "#ffd93d")
S("topic", "stage", "special", "topic")
S("plate", "stage", "special", "plate")


S("mother", "stage", "special", "mother")
S("father", "stage", "special", "father")
S("sister", "stage", "special", "sister")
S("brother", "stage", "special", "brother")
S("son", "stage", "special", "son")
S("daughter", "stage", "special", "daughter")
S("uncle", "stage", "special", "uncle")
S("aunt", "stage", "special", "aunt")
S("cousin", "stage", "special", "cousin")
S("friend", "stage", "special", "friend")
S("wizard", "stage", "special", "wizard")
S("witch", "stage", "special", "witch")


def thermometer_hot() -> str:
    return (
        '<rect x="112" y="52" width="16" height="66" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
        '<rect x="117" y="70" width="6" height="48" fill="#e63946"/>'
        '<circle cx="120" cy="132" r="14" fill="#e63946"/>'
        '<path d="M104 76 H136 M104 92 H136 M104 108 H136" stroke="#9db4c0" stroke-width="3"/>'
        '<circle cx="152" cy="76" r="5" fill="#ffb703"/><circle cx="88" cy="72" r="5" fill="#ffb703"/>'
    )


def special(word: str) -> str:
    if word == "die":
        return (
            '<circle cx="196" cy="36" r="18" fill="#ffb703"/>'
            '<path d="M0 150 Q120 132 240 148 L240 180 L0 180 Z" fill="#8a5a33"/>'
            '<path d="M120 150 Q118 120 108 104" stroke="#6e4525" stroke-width="6" fill="none"/>'
            '<ellipse cx="104" cy="98" rx="16" ry="9" fill="#d9822b" transform="rotate(-28 104 98)"/>'
            '<ellipse cx="84" cy="76" rx="13" ry="8" fill="#e8a33d" transform="rotate(-40 84 76)"/>'
            '<path d="M120 150 Q126 128 142 118" stroke="#6e4525" stroke-width="5" fill="none"/>'
        )
    if word == "ugly":
        return (
            '<path d="M104 78 L136 78 L142 132 Q120 144 98 132 Z" fill="#b3543f"/>'
            '<path d="M104 78 L136 78 L138 96 L102 96 Z" fill="#8a3324"/>'
            '<path d="M112 100 L128 116 L116 128" stroke="#5a2418" stroke-width="4" fill="none"/>'
            '<path d="M120 78 Q116 58 104 50 M120 78 Q126 56 140 52" stroke="#3e7a3e" stroke-width="5" fill="none"/>'
            '<circle cx="102" cy="48" r="9" fill="#e07a5f"/><circle cx="142" cy="50" r="8" fill="#e07a5f"/>'
        )
    if word == "alive":
        return (
            '<path d="M92 128 Q120 116 148 128 L142 148 L98 148 Z" fill="#8a5a33"/>'
            '<path d="M120 128 Q120 104 120 92" stroke="#3e9b4f" stroke-width="6" fill="none"/>'
            '<path d="M120 96 Q102 84 88 94 Q102 108 120 104 M120 92 Q138 78 152 90 Q138 106 120 100" fill="#58b368"/>'
            '<circle cx="120" cy="76" r="13" fill="#ffd93d"/><circle cx="120" cy="76" r="20" fill="#ffd93d" opacity="0.35"/>'
        )
    if word == "dead":
        return (
            '<path d="M106 92 L134 92 L140 140 L100 140 Z" fill="#9db4c0"/>'
            '<path d="M120 92 Q118 70 106 60" stroke="#6e7a5f" stroke-width="5" fill="none"/>'
            '<path d="M106 60 Q94 52 86 60 Q94 70 106 68 M112 56 Q106 44 96 42" fill="#b3543f"/>'
            '<ellipse cx="120" cy="152" rx="42" ry="9" fill="#5d6b4f"/>'
        )
    if word in ("today", "tomorrow", "yesterday", "week", "month"):
        arr = {
            "today": "",
            "tomorrow": '<path d="M150 84 L178 84 M168 74 L180 84 L168 94" stroke="#e63946" stroke-width="6" fill="none"/>',
            "yesterday": '<path d="M90 84 L62 84 M72 74 L60 84 L72 94" stroke="#4a90d9" stroke-width="6" fill="none"/>',
            "week": "",
            "month": "",
        }[word]
        if word == "week":
            dots = "".join(
                f'<circle cx="{76 + i * 18}" cy="124" r="8" fill="{"#e63946" if i == 0 else "#ffffff"}" stroke="#9db4c0" stroke-width="2"/>'
                for i in range(7)
            )
            return f'<rect x="68" y="66" width="104" height="76" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="68" y="66" width="104" height="22" rx="8" fill="#4a90d9"/>{dots}{arr}'
        if word == "month":
            dots = "".join(
                f'<circle cx="{84 + (i % 7) * 13}" cy="{104 + (i // 7) * 11}" r="3.4" fill="{"#e63946" if i == 14 else "#9db4c0"}"/>'
                for i in range(30)
            )
            return f'<rect x="64" y="52" width="112" height="104" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="64" y="52" width="112" height="24" rx="8" fill="#58b368"/>{dots}'
        circ = '<circle cx="120" cy="112" r="12" fill="none" stroke="#e63946" stroke-width="5"/>'
        return f'<rect x="72" y="56" width="96" height="84" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="72" y="56" width="96" height="22" rx="8" fill="#e63946"/>{circ}{arr}'
    if word == "twice":
        return (
            '<path d="M84 84 Q120 58 156 84" stroke="#4a90d9" stroke-width="9" fill="none"/>'
            '<path d="M156 84 L142 72 M156 84 L142 96" stroke="#4a90d9" stroke-width="9" fill="none"/>'
            '<path d="M156 124 Q120 150 84 124" stroke="#e63946" stroke-width="9" fill="none"/>'
            '<path d="M84 124 L98 112 M84 124 L98 136" stroke="#e63946" stroke-width="9" fill="none"/>'
        )
    if word == "zero":
        return '<rect x="84" y="72" width="72" height="56" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="4"/><text x="120" y="116" font-size="44" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">0</text>'
    if word == "thousand":
        return '<ellipse cx="104" cy="132" rx="34" ry="9" fill="#d9a400"/><ellipse cx="104" cy="122" rx="34" ry="9" fill="#ffd93d"/><ellipse cx="140" cy="126" rx="34" ry="9" fill="#d9a400"/><ellipse cx="140" cy="116" rx="34" ry="9" fill="#ffe066"/><text x="120" y="94" font-size="30" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">1,000</text>'
    if word == "million":
        return '<ellipse cx="104" cy="136" rx="38" ry="10" fill="#d9a400"/><ellipse cx="104" cy="124" rx="38" ry="10" fill="#ffd93d"/><ellipse cx="140" cy="128" rx="38" ry="10" fill="#d9a400"/><ellipse cx="140" cy="116" rx="38" ry="10" fill="#ffe066"/><text x="120" y="96" font-size="25" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">1,000,000</text>'
    if word == "rain":
        return (
            '<ellipse cx="120" cy="66" rx="56" ry="26" fill="#8fa3b8"/><ellipse cx="96" cy="56" rx="30" ry="18" fill="#aebfd2"/>'
            + "".join(
                f'<path d="M{m} 96 L{m - 8} 122" stroke="#4a90d9" stroke-width="5" stroke-linecap="round"/>'
                for m in (84, 104, 124, 144, 164)
            )
            + '<path d="M60 150 Q120 136 180 150" stroke="#4a90d9" stroke-width="5" fill="none"/>'
        )
    if word == "cloud":
        return '<ellipse cx="120" cy="96" rx="62" ry="30" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><ellipse cx="94" cy="82" rx="30" ry="20" fill="#ffffff"/><ellipse cx="148" cy="84" rx="28" ry="17" fill="#f4f8fc"/><path d="M76 128 Q120 140 164 128" stroke="#d7dee8" stroke-width="5" fill="none"/>'
    if word == "storm":
        return '<ellipse cx="120" cy="62" rx="58" ry="26" fill="#5d6b7a"/><ellipse cx="96" cy="52" rx="30" ry="18" fill="#748394"/><path d="M92 92 Q76 108 96 118 M148 92 Q164 108 144 118" stroke="#ffffff" stroke-width="4" fill="none"/><path d="M124 88 L108 118 L122 118 L106 146 L138 112 L122 112 L134 88 Z" fill="#ffd93d"/>'
    if word == "thunder":
        return '<ellipse cx="120" cy="60" rx="54" ry="24" fill="#6b7c8d"/><path d="M126 82 L104 118 L120 118 L98 152 L142 110 L124 110 L140 82 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="2"/>'
    if word == "rainbow":
        return '<path d="M48 138 A72 72 0 0 1 192 138" stroke="#e63946" stroke-width="11" fill="none"/><path d="M60 138 A60 60 0 0 1 180 138" stroke="#ff8c42" stroke-width="11" fill="none"/><path d="M72 138 A48 48 0 0 1 168 138" stroke="#ffd93d" stroke-width="11" fill="none"/><path d="M84 138 A36 36 0 0 1 156 138" stroke="#58b368" stroke-width="11" fill="none"/><path d="M96 138 A24 24 0 0 1 144 138" stroke="#4a90d9" stroke-width="11" fill="none"/><ellipse cx="58" cy="136" rx="20" ry="12" fill="#ffffff"/><ellipse cx="182" cy="136" rx="20" ry="12" fill="#ffffff"/>'
    if word == "hurricane":
        return '<path d="M120 52 A52 52 0 1 1 68 104 A38 38 0 1 0 120 66 A24 24 0 1 1 104 104" stroke="#4a90d9" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M120 52 A52 52 0 1 1 68 104" stroke="#aee2ff" stroke-width="4" fill="none"/><circle cx="120" cy="104" r="12" fill="#dff3ff"/>'
    if word == "leaf":
        return '<path d="M84 132 Q76 76 128 56 Q168 44 176 52 Q170 116 112 136 Q92 142 84 132 Z" fill="#58b368"/><path d="M88 130 Q124 96 164 62" stroke="#2f7a3e" stroke-width="5" fill="none"/><path d="M108 112 L132 110 M122 96 L146 92 M100 122 L124 118" stroke="#2f7a3e" stroke-width="3"/>'
    if word == "satellite":
        return '<rect x="52" y="84" width="52" height="34" rx="6" fill="#4a90d9"/><path d="M52 94 H104 M52 108 H104" stroke="#357abd" stroke-width="4"/><rect x="136" y="84" width="52" height="34" rx="6" fill="#4a90d9"/><path d="M136 94 H188 M136 108 H188" stroke="#357abd" stroke-width="4"/><rect x="104" y="92" width="32" height="20" rx="5" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><path d="M120 92 L120 70" stroke="#9db4c0" stroke-width="5"/><circle cx="120" cy="64" r="9" fill="#ffd93d"/><path d="M104 126 Q120 138 136 126" stroke="#ffffff" stroke-width="4" fill="none"/>'
    if word == "telescope":
        return '<path d="M78 128 L108 84 L124 92 L98 134 Z" fill="#4a90d9"/><path d="M78 128 L70 146 M98 134 L92 150 M120 128 L132 146" stroke="#33415c" stroke-width="6"/><circle cx="172" cy="54" r="4" fill="#ffffff"/><circle cx="188" cy="70" r="3" fill="#ffffff"/><circle cx="160" cy="76" r="3" fill="#ffffff"/><path d="M112 90 L160 62" stroke="#ffffff" stroke-width="3" stroke-dasharray="5 4"/>'
    if word == "feather":
        return '<path d="M84 138 Q92 82 148 52 Q164 78 132 112 Q108 136 84 138 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/><path d="M88 134 Q116 96 150 58" stroke="#c9b489" stroke-width="4" fill="none"/><path d="M104 118 L124 116 M112 102 L134 98 M122 86 L142 80" stroke="#c9b489" stroke-width="3"/>'
    if word == "kitchen":
        return '<rect x="64" y="70" width="112" height="14" fill="#8a5a33"/><rect x="76" y="84" width="88" height="52" fill="#eef3f8" stroke="#d7dee8" stroke-width="3"/><path d="M76 104 H164 M120 84 V136" stroke="#d7dee8" stroke-width="4"/><circle cx="92" cy="96" r="6" fill="#9db4c0"/><circle cx="148" cy="96" r="6" fill="#9db4c0"/><path d="M100 64 Q120 52 140 64" stroke="#5b6470" stroke-width="6" fill="none"/>'
    if word == "bathroom":
        return '<path d="M72 104 L168 104 L160 136 Q120 150 80 136 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><ellipse cx="120" cy="106" rx="48" ry="10" fill="#aee2ff"/><circle cx="104" cy="98" r="7" fill="#ffffff"/><circle cx="126" cy="94" r="9" fill="#ffffff"/><circle cx="144" cy="100" r="6" fill="#ffffff"/><rect x="84" y="68" width="26" height="36" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
    if word == "bad":
        return '<path d="M140 70 L140 128 L104 128 L104 110 Q92 116 88 104 Q84 92 96 88 L106 84 Q104 62 116 58 Q130 56 128 76 L140 70 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/><path d="M116 104 L116 112" stroke="#d9a06b" stroke-width="3"/><circle cx="168" cy="72" r="20" fill="#e63946"/><path d="M158 62 L178 82 M178 62 L158 82" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>'
    if word == "cold":
        return (
            person(shirt="#4a90d9", pants="#33415c", arms="hold")
            + '<path d="M88 70 L84 82 M104 64 L100 76 M136 64 L140 76 M152 70 L156 82" stroke="#4a90d9" stroke-width="4"/><circle cx="84" cy="88" r="3" fill="#aee2ff"/><circle cx="156" cy="88" r="3" fill="#aee2ff"/>'
        )
    if word == "long":
        return '<path d="M56 126 Q120 84 184 126" stroke="#c0392b" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M56 126 L48 112 M56 126 L68 118 M184 126 L192 112 M184 126 L172 118" stroke="#c0392b" stroke-width="6"/>'
    if word == "old":
        return '<rect x="92" y="84" width="56" height="48" rx="4" fill="#c9b489"/><path d="M92 100 L120 92 L148 100 L148 84 L92 84 Z" fill="#a97c50"/><circle cx="120" cy="112" r="11" fill="#f4f1de"/><path d="M120 112 L120 104 M120 112 L126 116" stroke="#8a5a33" stroke-width="3"/>'
    if word == "tasty":
        return (
            food("hamburger")
            + '<circle cx="176" cy="66" r="5" fill="#e63946"/><circle cx="66" cy="72" r="5" fill="#58b368"/>'
        )
    if word == "fuzzy":
        return '<ellipse cx="120" cy="110" rx="36" ry="30" fill="#d9a05b"/><circle cx="96" cy="84" r="9" fill="#d9a05b"/><circle cx="144" cy="84" r="9" fill="#d9a05b"/><circle cx="120" cy="92" r="24" fill="#e8b878"/><circle cx="112" cy="90" r="3" fill="#333"/><circle cx="128" cy="90" r="3" fill="#333"/><ellipse cx="120" cy="100" rx="6" ry="4" fill="#8a5a33"/><path d="M84 104 Q74 96 78 86 M156 104 Q166 96 162 86" stroke="#d9a05b" stroke-width="6" fill="none" stroke-linecap="round"/>'
    if word == "poor":
        return '<path d="M92 92 L120 70 L148 92 L142 132 L98 132 Z" fill="#b8a99a"/><path d="M92 92 L120 70 L148 92" stroke="#8a3324" stroke-width="7" fill="none"/><rect x="112" y="106" width="16" height="26" fill="#5a3a22"/><path d="M84 132 L156 132" stroke="#8a7a5f" stroke-width="5"/>'
    if word == "full":
        return '<circle cx="120" cy="102" r="40" fill="#ffd93d"/><path d="M96 88 Q120 74 144 88" stroke="#d9a400" stroke-width="5" fill="none"/><ellipse cx="104" cy="92" rx="12" ry="7" fill="#ffffff" opacity="0.6" transform="rotate(-24 104 92)"/>'
    if word == "empty":
        return '<path d="M88 84 L152 84 L144 136 L96 136 Z" fill="none" stroke="#9db4c0" stroke-width="6"/><path d="M88 84 Q120 70 152 84" fill="none" stroke="#9db4c0" stroke-width="6"/>'
    if word == "light":
        return '<ellipse cx="108" cy="84" rx="22" ry="28" fill="#ff8fab"/><path d="M108 62 Q112 48 124 44" stroke="#58b368" stroke-width="4" fill="none"/><path d="M116 56 L124 44 L132 56 L126 60 L124 52 L118 60 Z" fill="#58b368"/><rect x="96" y="128" width="24" height="16" rx="3" fill="#8a5a33"/>'
    if word == "dark":
        return '<circle cx="120" cy="96" r="34" fill="#2b2d42"/><circle cx="132" cy="86" r="28" fill="#14213d"/><path d="M88 66 l4 8 8 1 -6 6 1 8 -7 -4 -7 4 1 -8 -6 -6 8 -1 Z" fill="#ffffff"/><circle cx="162" cy="60" r="3" fill="#ffffff"/><circle cx="76" cy="120" r="3" fill="#ffffff"/>'
    if word == "loud":
        return '<path d="M88 96 L112 80 L112 124 L88 112 Z" fill="#33415c"/><path d="M112 76 Q132 92 112 128" stroke="#e63946" stroke-width="6" fill="none"/><path d="M128 68 Q156 96 128 136" stroke="#e63946" stroke-width="6" fill="none"/><path d="M142 60 Q178 96 142 144" stroke="#e63946" stroke-width="5" fill="none" opacity="0.55"/>'
    if word == "sweet":
        return '<circle cx="120" cy="108" r="26" fill="#ff8fab"/><path d="M100 96 Q120 82 140 96" stroke="#ffffff" stroke-width="5" fill="none"/><path d="M104 124 Q120 134 136 124" stroke="#c9184a" stroke-width="4" fill="none"/><circle cx="112" cy="104" r="3" fill="#ffffff"/><circle cx="128" cy="104" r="3" fill="#ffffff"/>'
    if word == "fantastic":
        return (
            "".join(
                f'<path d="M{120 + dx} {96 + dy} L{120 + dx * 1.7} {96 + dy * 1.7}" stroke="{c}" stroke-width="5" stroke-linecap="round"/>'
                for dx, dy, c in [
                    (-40, -24, "#e63946"),
                    (0, -34, "#ffd93d"),
                    (40, -24, "#4a90d9"),
                    (-44, 10, "#58b368"),
                    (44, 10, "#b388ff"),
                    (-24, 34, "#ff8c42"),
                    (24, 34, "#ef476f"),
                ]
            )
            + '<circle cx="120" cy="96" r="10" fill="#ffffff"/>'
        )
    if word == "lonely":
        return (
            person(arms="down")
            + '<ellipse cx="120" cy="64" rx="34" ry="14" fill="#8fa3b8"/><path d="M96 76 L90 92 M120 78 L116 94 M144 76 L150 92" stroke="#4a90d9" stroke-width="4"/>'
        )
    if word == "swim":
        return (
            '<path d="M0 118 Q60 104 120 118 T240 118 L240 180 L0 180 Z" fill="#3aa7d6"/>'
            '<circle cx="96" cy="88" r="15" fill="#ffcf9f"/><path d="M98 88 Q86 76 78 84 M96 96 Q84 116 96 128 L128 128 Q118 106 108 98" stroke="#ffcf9f" stroke-width="11" fill="none" stroke-linecap="round"/>'
            '<path d="M84 100 Q76 112 84 122 M136 100 Q146 112 138 122" stroke="#ffffff" stroke-width="4" fill="none"/>'
        )
    if word == "music":
        return (
            person(arms="hold", shirt="#7b6fd6")
            + '<path d="M150 84 Q176 76 172 102 Q168 124 148 120 Q132 116 138 100 Q142 88 150 84 Z" fill="#8a5a33"/><path d="M158 84 L158 60" stroke="#8a5a33" stroke-width="4"/><ellipse cx="158" cy="58" rx="14" ry="9" fill="#8a5a33" transform="rotate(-18 158 58)"/><path d="M84 62 q-6 -12 6 -16 M96 56 q-4 -12 8 -14" stroke="#33415c" stroke-width="3" fill="none"/>'
        )
    if word == "sport":
        return (
            person(arms="both_up", shirt="#58b368")
            + '<circle cx="176" cy="70" r="16" fill="#ffffff" stroke="#333" stroke-width="3"/><path d="M176 54 L176 86 M160 70 H192 M166 60 L186 80 M186 60 L166 80" stroke="#333" stroke-width="3"/>'
        )
    if word == "eraser":
        return '<rect x="92" y="96" width="56" height="30" rx="8" fill="#ff8fab" transform="rotate(-14 120 111)"/><rect x="92" y="96" width="56" height="12" rx="6" fill="#ffffff" opacity="0.85" transform="rotate(-14 120 111)"/><circle cx="104" cy="132" r="3" fill="#ff8fab"/><circle cx="122" cy="138" r="3" fill="#ff8fab"/><circle cx="140" cy="132" r="3" fill="#ff8fab"/>'
    if word == "history":
        return '<path d="M92 72 L148 72 L142 136 L98 136 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/><path d="M92 72 Q120 60 148 72" fill="none" stroke="#c9b489" stroke-width="3"/><path d="M104 92 H136 M104 106 H136 M104 120 H128" stroke="#9db4c0" stroke-width="4"/>'
    if word == "socks":
        return '<path d="M102 62 H124 L124 104 L142 116 Q152 124 142 134 L108 140 Q100 141 100 130 Z" fill="#ff8fab"/><path d="M102 62 H124 L124 104 L142 116 Q152 124 142 134 L108 140 Q100 141 100 130 Z" fill="none" stroke="#e07a9a" stroke-width="3" transform="translate(18,-14)"/><path d="M102 76 H124 M102 88 H124" stroke="#ffffff" stroke-width="5"/>'
    if word == "sweater":
        return '<path d="M104 64 L136 64 L152 84 L138 96 L138 140 L102 140 L102 96 L88 84 Z" fill="#3ec1d3"/><path d="M104 64 Q120 74 136 64 L132 82 Q120 88 108 82 Z" fill="#2b8bc2"/><path d="M102 128 H138" stroke="#2b8bc2" stroke-width="5"/>'
    if word == "gloves":
        return '<path d="M96 132 L96 92 Q96 72 106 72 Q114 72 114 92 L114 132 Z" fill="#e63946"/><path d="M126 132 L126 92 Q126 72 136 72 Q144 72 144 92 L144 132 Z" fill="#c0392b"/><rect x="92" y="128" width="26" height="12" rx="4" fill="#ffffff"/><rect x="122" y="128" width="26" height="12" rx="4" fill="#ffffff"/>'
    if word == "boots":
        return '<path d="M92 66 L112 66 L112 106 L138 116 Q146 120 144 130 L92 130 Z" fill="#8a5a33"/><path d="M92 130 L144 130 L144 140 L92 140 Z" fill="#5a3a22"/><path d="M124 66 L124 106 L148 116 Q156 122 152 130 L124 130 Z" fill="#a9714b"/><path d="M124 130 L152 130 L152 140 L124 140 Z" fill="#6e4525"/>'
    if word == "hat":
        return '<path d="M88 108 Q92 72 120 70 Q148 72 152 108 Z" fill="#2273d8"/><ellipse cx="120" cy="110" rx="44" ry="9" fill="#174f9e"/><path d="M88 100 H152" stroke="#174f9e" stroke-width="5"/>'
    if word == "ring":
        return '<circle cx="120" cy="112" r="30" fill="none" stroke="#d9a400" stroke-width="9"/><polygon points="120,52 134,72 120,88 106,72" fill="#7fd4ff" stroke="#2b8bc2" stroke-width="3"/><path d="M106 72 H134 M120 52 L120 88" stroke="#2b8bc2" stroke-width="2.5"/>'
    if word == "private":
        return '<rect x="88" y="88" width="64" height="52" rx="8" fill="#8a5a33"/><rect x="104" y="76" width="32" height="28" rx="12" fill="none" stroke="#5b6470" stroke-width="8"/><circle cx="120" cy="112" r="7" fill="#ffd93d"/><path d="M120 112 L120 126" stroke="#ffd93d" stroke-width="5"/>'
    if word == "sharp":
        return '<path d="M76 132 L150 76 L162 88 L96 142 Z" fill="#c0c8d0" stroke="#8a939e" stroke-width="3"/><path d="M76 132 L64 144 L58 158 L72 152 Z" fill="#6e4525"/><path d="M150 76 L162 88 L154 96 L142 84 Z" fill="#e8eef4"/>'
    if word == "rarely":
        return (
            '<circle cx="88" cy="122" r="16" fill="#9db4c0"/><circle cx="124" cy="130" r="18" fill="#8a939e"/>'
            '<circle cx="158" cy="120" r="15" fill="#9db4c0"/>'
            '<polygon points="120,62 138,84 120,112 102,84" fill="#7fd4ff" stroke="#2b8bc2" stroke-width="3"/>'
            '<path d="M102 84 H138 M120 62 L120 112" stroke="#2b8bc2" stroke-width="2.5"/>'
            '<path d="M96 52 L92 40 M144 52 L148 40 M120 46 L120 34" stroke="#ffd93d" stroke-width="4" stroke-linecap="round"/>'
        )
    if word == "good":
        return '<path d="M108 142 L108 104 Q108 88 124 86 L158 78 Q172 76 170 92 L164 108 Q172 114 166 128 L152 142 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/><path d="M120 96 L120 142" stroke="#d9a06b" stroke-width="3"/><circle cx="150" cy="66" r="10" fill="#58b368"/><path d="M144 66 L149 72 L158 60" stroke="#ffffff" stroke-width="4" fill="none"/>'
    if word == "big":
        return '<circle cx="92" cy="104" r="40" fill="#4a90d9"/><circle cx="92" cy="104" r="52" fill="none" stroke="#4a90d9" stroke-width="4" stroke-dasharray="8 7"/><path d="M168 128 L196 128 M188 118 L198 128 L188 138" stroke="#e63946" stroke-width="6" fill="none"/>'
    if word == "small":
        return '<circle cx="120" cy="108" r="9" fill="#e63946"/><circle cx="120" cy="108" r="20" fill="none" stroke="#e63946" stroke-width="3" stroke-dasharray="6 5"/><path d="M52 76 L76 108 L52 108 Z" fill="none" stroke="#9db4c0" stroke-width="3"/>'
    if word == "hot":
        return thermometer_hot()
    if word == "tall":
        return '<rect x="70" y="52" width="26" height="96" fill="#8a5a33"/><rect x="66" y="148" width="34" height="8" fill="#6e4525"/><path d="M70 52 L83 30 L96 52" fill="#58b368"/><path d="M150 148 L150 96" stroke="#333" stroke-width="5"/><circle cx="150" cy="84" r="11" fill="#ffcf9f"/><path d="M184 60 L184 148 M176 68 L184 56 L192 68" stroke="#e63946" stroke-width="4" fill="none"/>'
    if word == "short":
        return '<path d="M100 148 L100 118" stroke="#333" stroke-width="7"/><circle cx="100" cy="104" r="13" fill="#ffcf9f"/><path d="M132 60 L132 148 M124 68 L132 56 L140 68" stroke="#e63946" stroke-width="4" fill="none"/><rect x="88" y="148" width="26" height="6" fill="#8a5a33"/>'
    if word == "fast":
        return '<path d="M60 92 H150 M52 112 H142 M66 132 H156" stroke="#4a90d9" stroke-width="7" stroke-linecap="round"/><path d="M154 78 L196 104 L154 130 Q166 104 154 78 Z" fill="#e63946"/>'
    if word == "slow":
        return animal("snail")
    if word == "easy":
        return '<path d="M76 64 Q120 150 164 80" stroke="#58b368" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M76 64 L96 60 L92 80 Z" fill="#e63946"/><circle cx="150" cy="92" r="14" fill="#ffd93d"/><path d="M144 88 Q150 84 156 88" stroke="#333" stroke-width="3" fill="none"/>'
    if word == "sleek":
        return '<path d="M64 116 Q120 84 176 116 Q120 132 64 116 Z" fill="#c0c8d0"/><path d="M76 104 Q120 88 164 104" stroke="#ffffff" stroke-width="5" fill="none"/><path d="M84 128 Q120 138 156 128" stroke="#9db4c0" stroke-width="3" fill="none"/>'
    if word == "relaxing":
        return '<path d="M72 112 Q72 88 96 88 L144 88 Q168 88 168 112 L168 132 L72 132 Z" fill="#7b6fd6"/><rect x="84" y="76" width="30" height="18" rx="8" fill="#9d94e8"/><path d="M120 92 Q132 82 144 92" stroke="#ffffff" stroke-width="4" fill="none"/>'
    if word == "peaceful":
        return '<path d="M84 116 Q120 84 156 116" stroke="#58b368" stroke-width="8" fill="none"/><circle cx="120" cy="92" r="16" fill="#ffffff"/><path d="M120 92 L136 84 L128 98 L140 100 L124 106 L126 116 L114 108 L104 114 L108 102 L96 98 L110 94 Z" fill="#ffffff"/>'
    if word == "clear":
        return '<path d="M96 64 L144 64 L138 140 L102 140 Z" fill="#dff3ff" stroke="#9db4c0" stroke-width="3"/><path d="M102 96 Q120 106 138 96 L136 128 Q120 136 104 128 Z" fill="#aee2ff" opacity="0.8"/><circle cx="114" cy="106" r="4" fill="#ffffff"/><circle cx="128" cy="118" r="3" fill="#ffffff"/>'
    if word == "calm":
        return '<ellipse cx="120" cy="126" rx="62" ry="16" fill="#4a90d9"/><path d="M76 122 Q120 110 164 122" stroke="#ffffff" stroke-width="4" fill="none"/><path d="M104 118 Q120 104 136 118" stroke="#ffffff" stroke-width="3" fill="none"/>'
    if word == "hard":
        return '<path d="M88 128 L112 84 L132 100 L156 72 L168 128 Z" fill="#9db4c0" stroke="#7d8a99" stroke-width="3"/><path d="M104 112 L120 98 M128 120 L144 104" stroke="#7d8a99" stroke-width="3"/>'
    if word == "clean":
        return '<circle cx="96" cy="104" r="18" fill="none" stroke="#4a90d9" stroke-width="4"/><circle cx="140" cy="88" r="13" fill="none" stroke="#4a90d9" stroke-width="4"/><circle cx="132" cy="122" r="9" fill="none" stroke="#4a90d9" stroke-width="3"/><path d="M90 92 l3 7 7 1 -5 5 1 7 -6 -3 -6 3 1 -7 -5 -5 7 -1 Z" fill="#ffd93d"/>'
    if word == "dirty":
        return '<path d="M88 132 L104 96 L126 110 L142 88 L156 132 Z" fill="#8a7a5f"/><circle cx="104" cy="94" r="5" fill="#6e4525"/><circle cx="140" cy="100" r="4" fill="#6e4525"/><path d="M92 96 Q108 86 122 94 M126 116 Q140 108 152 116" stroke="#6e4525" stroke-width="3" fill="none"/>'
    if word == "beautiful":
        return (
            '<circle cx="120" cy="82" r="14" fill="#ffd93d"/>'
            + "".join(
                f'<ellipse cx="{120 + 34 * __import__("math").cos(i * 1.256):.0f}" cy="{82 + 34 * __import__("math").sin(i * 1.256):.0f}" rx="18" ry="12" fill="#ff8fab" transform="rotate({i * 72} {120 + 34 * __import__("math").cos(i * 1.256):.0f} {82 + 34 * __import__("math").sin(i * 1.256):.0f})"/>'
                for i in range(5)
            )
            + '<path d="M120 128 L120 148" stroke="#3e9b4f" stroke-width="6"/>'
        )
    if word == "rich":
        return '<ellipse cx="104" cy="132" rx="34" ry="9" fill="#d9a400"/><ellipse cx="104" cy="122" rx="34" ry="9" fill="#ffd93d"/><ellipse cx="138" cy="124" rx="34" ry="9" fill="#d9a400"/><ellipse cx="138" cy="114" rx="34" ry="9" fill="#ffe066"/><circle cx="120" cy="92" r="13" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/><path d="M120 84 L120 100" stroke="#d9a400" stroke-width="4"/>'
    if word == "heavy":
        return '<circle cx="120" cy="96" r="34" fill="#5b6470"/><rect x="108" y="52" width="24" height="18" rx="6" fill="#5b6470"/><text x="120" y="108" font-size="22" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">kg</text><path d="M84 140 Q120 152 156 140" stroke="#5b6470" stroke-width="6" fill="none"/>'
    if word == "bright":
        return '<circle cx="120" cy="104" r="28" fill="#ffd93d"/><path d="M120 56 V40 M84 68 L72 56 M156 68 L168 56 M72 104 H52 M188 104 H168 M84 140 L72 152 M156 140 L168 152" stroke="#ffb703" stroke-width="6" stroke-linecap="round"/>'
    if word == "quiet":
        return '<rect x="104" y="76" width="32" height="52" rx="6" fill="#33415c"/><circle cx="120" cy="140" r="4" fill="#33415c"/><path d="M96 64 L144 128" stroke="#e63946" stroke-width="8"/>'
    if word == "sour":
        return '<ellipse cx="120" cy="112" rx="36" ry="26" fill="#ffd93d" transform="rotate(-20 120 112)"/><path d="M104 96 Q120 88 136 96" stroke="#d9a400" stroke-width="4" fill="none"/><path d="M112 124 Q120 130 128 124" stroke="#d9a400" stroke-width="3" fill="none"/>'
    if word == "bitter":
        return '<rect x="96" y="84" width="48" height="48" rx="6" fill="#3d2317"/><path d="M96 108 H144 M120 84 V132" stroke="#241207" stroke-width="4"/><path d="M104 96 Q110 90 116 96 M124 96 Q130 90 136 96 M104 120 Q110 114 116 120 M124 120 Q130 114 136 120" stroke="#7a4a38" stroke-width="3" fill="none"/>'
    if word == "salty":
        return '<path d="M104 76 L136 76 L132 96 L108 96 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><circle cx="112" cy="84" r="3" fill="#9db4c0"/><circle cx="124" cy="88" r="3" fill="#9db4c0"/><circle cx="118" cy="78" r="2.4" fill="#9db4c0"/><path d="M96 116 Q120 128 144 116 L140 136 Q120 144 100 136 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
    if word == "spicy":
        return '<path d="M104 80 Q140 84 138 112 Q136 134 116 136 Q96 134 98 110 Q100 92 104 80 Z" fill="#e63946"/><path d="M112 82 Q116 66 130 62" stroke="#3e7a3e" stroke-width="5" fill="none"/><path d="M108 96 Q100 84 108 74 M124 94 Q118 82 126 72" stroke="#ff8c42" stroke-width="3" fill="none"/>'
    if word == "thick":
        return '<rect x="92" y="72" width="56" height="68" rx="6" fill="#7b2d8b"/><rect x="98" y="78" width="44" height="56" fill="#f4f1de"/><path d="M106 94 H134 M106 106 H134 M106 118 H128" stroke="#9db4c0" stroke-width="3"/>'
    if word == "thin":
        return '<rect x="112" y="64" width="16" height="80" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M116 80 H124 M116 96 H124 M116 112 H124" stroke="#9db4c0" stroke-width="3"/>'
    if word == "magic":
        return '<path d="M86 132 L140 76" stroke="#8a5a33" stroke-width="7" stroke-linecap="round"/><path d="M140 76 L158 58 L164 76 L146 90 Z" fill="#ffd93d"/><path d="M158 58 l3 8 8 1 -6 6 1 8 -7 -4 -6 4 1 -8 -6 -6 8 -1 Z" fill="#b388ff"/><circle cx="96" cy="84" r="4" fill="#b388ff"/><circle cx="176" cy="104" r="4" fill="#ffd93d"/>'
    if word == "adventure":
        return '<rect x="84" y="104" width="72" height="36" rx="8" fill="#a9714b"/><path d="M84 122 H156" stroke="#8a5a33" stroke-width="4"/><circle cx="120" cy="88" r="18" fill="#4a90d9"/><path d="M120 74 L124 88 L120 102 L116 88 Z" fill="#e63946"/>'
    if word == "able":
        return (
            person(arms="both_up", shirt="#58b368")
            + '<path d="M176 70 L182 84 L196 84 L186 94 L190 108 L176 100 L162 108 L166 94 L156 84 L170 84 Z" fill="#ffd93d"/>'
        )
    if word == "alone":
        return (
            person(arms="down", shirt="#9aa0a6")
            + '<ellipse cx="120" cy="160" rx="52" ry="9" fill="#000000" opacity="0.12"/>'
        )
    if word == "amazing":
        return (
            "".join(
                f'<path d="M{120 + dx} {96 + dy} L{120 + dx * 1.6} {96 + dy * 1.6}" stroke="{c}" stroke-width="6" stroke-linecap="round"/>'
                for dx, dy, c in [
                    (-36, -22, "#e63946"),
                    (0, -34, "#ffd93d"),
                    (36, -22, "#4a90d9"),
                    (-40, 14, "#58b368"),
                    (40, 14, "#b388ff"),
                    (0, 36, "#ff8c42"),
                ]
            )
            + '<circle cx="120" cy="96" r="13" fill="#ffffff"/>'
        )
    if word == "ancient":
        return '<path d="M72 140 L80 88 M104 140 L110 80 M136 140 L142 84 M164 140 L168 92" stroke="#b8a99a" stroke-width="12"/><path d="M64 84 H176" stroke="#8a7a5f" stroke-width="10"/><polygon points="56,74 120,44 184,74" fill="#a5522f"/>'
    if word == "brief":
        return clock_scene(12, 5)
    if word == "common":
        return '<circle cx="96" cy="104" r="18" fill="#4a90d9"/><circle cx="128" cy="96" r="18" fill="#58b368"/><circle cx="112" cy="124" r="18" fill="#ffb703"/>'
    if word == "convenient":
        return '<rect x="76" y="104" width="88" height="36" rx="12" fill="#7b6fd6"/><rect x="84" y="84" width="30" height="24" rx="8" fill="#9d94e8"/><rect x="120" y="84" width="30" height="24" rx="8" fill="#9d94e8"/><path d="M88 140 L84 152 M152 140 L156 152" stroke="#5b4bc4" stroke-width="6"/>'
    if word == "curious":
        return (
            person(arms="point", shirt="#ffb703")
            + '<circle cx="176" cy="84" r="16" fill="none" stroke="#33415c" stroke-width="5"/><path d="M188 96 L204 114" stroke="#33415c" stroke-width="7" stroke-linecap="round"/>'
        )
    if word == "deep":
        return '<path d="M40 64 Q120 48 200 64 L200 140 Q120 156 40 140 Z" fill="#2b6cb0"/><path d="M40 90 Q120 76 200 90" stroke="#7fb3d5" stroke-width="5" fill="none"/><path d="M96 110 L120 142 L144 110" stroke="#ffffff" stroke-width="5" fill="none"/><path d="M120 142 L120 128" stroke="#ffffff" stroke-width="5"/>'
    if word == "enough":
        return '<path d="M88 104 L152 104 L142 140 L98 140 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><circle cx="106" cy="96" r="9" fill="#e63946"/><circle cx="124" cy="90" r="9" fill="#ffb703"/><circle cx="140" cy="98" r="9" fill="#58b368"/>'
    if word == "foreign":
        return '<circle cx="120" cy="104" r="36" fill="#4a90d9"/><path d="M96 84 Q116 74 132 88 Q118 96 104 92 Q92 96 96 84 Z" fill="#58b368"/><path d="M132 118 Q146 108 156 116 Q146 128 132 126 Z" fill="#58b368"/><path d="M168 64 L186 82 L168 100 Z" fill="#ffffff" stroke="#9db4c0" stroke-width="2"/>'
    if word == "formal":
        return '<path d="M104 62 L88 140 L152 140 L136 62 L120 84 Z" fill="#33415c"/><path d="M104 62 L120 100 L110 140 L92 80 Z" fill="#47597a"/><polygon points="120,84 115,98 120,124 125,98" fill="#191410"/>'
    if word == "frequent":
        return (
            '<rect x="84" y="68" width="72" height="64" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="84" y="68" width="72" height="18" rx="8" fill="#4a90d9"/>'
            + "".join(
                f'<path d="M{96 + i * 16} 104 l4 6 10 -12" stroke="#58b368" stroke-width="3.5" fill="none"/>'
                for i in range(3)
            )
        )
    if word == "healthy":
        return '<circle cx="104" cy="104" r="26" fill="#e63946"/><path d="M104 92 Q96 78 84 84 Q76 96 88 108 L104 122 L120 108 Q132 96 124 84 Q112 78 104 92 Z" fill="#e63946"/><path d="M120 56 L120 92" stroke="#58b368" stroke-width="5"/>'
    if word == "modern":
        return (
            building(64, 48, 44, 104, "#5b8e9e")
            + building(116, 64, 40, 88, "#7fb3d5")
            + '<rect x="164" y="80" width="28" height="72" fill="#4a90d9"/>'
        )
    if word == "natural":
        return (
            tree(96, 104, 1.2)
            + '<path d="M150 140 Q170 118 190 140 Q170 152 150 140 Z" fill="#58b368"/>'
        )
    if word == "necessary":
        return '<rect x="92" y="72" width="56" height="68" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M92 92 H148 M92 112 H148" stroke="#d7dee8" stroke-width="4"/><path d="M104 84 l6 8 12 -14" stroke="#58b368" stroke-width="5" fill="none"/><path d="M104 104 l6 8 12 -14" stroke="#58b368" stroke-width="5" fill="none"/>'
    if word == "normal":
        return '<path d="M64 104 H176" stroke="#33415c" stroke-width="7"/><circle cx="120" cy="104" r="14" fill="#e63946"/><path d="M64 84 H176" stroke="#9db4c0" stroke-width="3" stroke-dasharray="8 6"/>'
    if word == "ordinary":
        return '<circle cx="104" cy="104" r="24" fill="#9aa0a6"/><rect x="132" y="88" width="32" height="32" fill="#9aa0a6"/>'
    if word == "patient":
        return (
            clock_scene(3, 0)
            + '<circle cx="176" cy="124" r="13" fill="#ffcf9f"/><path d="M176 124 L176 112" stroke="#333" stroke-width="3"/>'
        )
    if word == "positive":
        return '<circle cx="120" cy="104" r="34" fill="#ffd93d"/><path d="M120 80 V128 M96 104 H144" stroke="#e63946" stroke-width="11" stroke-linecap="round"/>'
    if word == "pretty":
        return '<circle cx="120" cy="96" r="15" fill="#ffd93d"/>' + "".join(
            f'<ellipse cx="{120 + 36 * __import__("math").cos(i * 1.256):.0f}" cy="{96 + 36 * __import__("math").sin(i * 1.256):.0f}" rx="19" ry="13" fill="#ff8fab" transform="rotate({i * 72} {120 + 36 * __import__("math").cos(i * 1.256):.0f} {96 + 36 * __import__("math").sin(i * 1.256):.0f})"/>'
            for i in range(5)
        )
    if word == "public":
        return (
            building(68, 76, 104, 68, "#eef3f8")
            + '<path d="M84 76 L120 52 L156 76" fill="none" stroke="#33415c" stroke-width="7"/><path d="M96 88 V132 M120 88 V132 M144 88 V132" stroke="#9db4c0" stroke-width="6"/>'
        )
    if word == "real":
        return '<circle cx="120" cy="104" r="34" fill="#e63946"/><path d="M104 104 Q110 94 120 100 Q130 106 136 98" stroke="#ffffff" stroke-width="4" fill="none"/>'
    if word == "regular":
        return (
            '<rect x="80" y="72" width="80" height="64" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
            + "".join(
                f'<circle cx="{96 + i * 16}" cy="104" r="5" fill="{"#58b368" if i % 2 == 0 else "#9db4c0"}"/>'
                for i in range(4)
            )
        )
    if word == "simple":
        return '<circle cx="120" cy="104" r="36" fill="none" stroke="#4a90d9" stroke-width="9"/>'
    if word == "single":
        return '<circle cx="120" cy="104" r="30" fill="#e63946"/><text x="120" y="116" font-size="30" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">1</text>'
    if word == "smooth":
        return '<path d="M56 116 Q120 76 184 116" stroke="#c0c8d0" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M72 104 Q120 76 168 104" stroke="#eef3f8" stroke-width="5" fill="none"/>'
    if word == "special":
        return '<path d="M120 56 L132 92 L170 94 L140 118 L150 154 L120 132 L90 154 L100 118 L70 94 L108 92 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/>'
    if word == "tiny":
        return '<circle cx="120" cy="112" r="7" fill="#e63946"/><circle cx="120" cy="112" r="16" fill="none" stroke="#33415c" stroke-width="4"/><circle cx="138" cy="94" r="10" fill="none" stroke="#33415c" stroke-width="4"/><path d="M146 102 L162 118" stroke="#33415c" stroke-width="5"/>'
    if word == "usual":
        return (
            clock_scene(7, 30)
            + '<circle cx="180" cy="128" r="14" fill="#ffd93d"/><path d="M180 118 L180 128 L188 132" stroke="#333" stroke-width="3"/>'
        )
    if word == "various":
        return '<circle cx="92" cy="96" r="20" fill="#e63946"/><rect x="122" y="76" width="36" height="36" fill="#4a90d9"/><polygon points="120,124 142,124 131,146" fill="#58b368"/><path d="M84 140 H160" stroke="#33415c" stroke-width="5"/>'
    if word == "wide":
        return '<path d="M60 104 H180 M76 88 V120 M164 88 V120" stroke="#33415c" stroke-width="6"/><path d="M60 104 L76 92 M60 104 L76 116 M180 104 L164 92 M180 104 L164 116" stroke="#e63946" stroke-width="6" fill="none"/>'
    if word == "wild":
        return (
            animal("lion")
            + '<path d="M52 140 Q64 122 76 140 M164 140 Q176 122 188 140" stroke="#3e9b4f" stroke-width="6" fill="none"/>'
        )
    if word == "wrong":
        return '<circle cx="120" cy="104" r="38" fill="none" stroke="#e63946" stroke-width="8"/><path d="M104 88 L136 120 M136 88 L104 120" stroke="#e63946" stroke-width="9" stroke-linecap="round"/>'
    if word == "often":
        return (
            '<rect x="88" y="70" width="64" height="60" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
            + "".join(
                f'<path d="M{100 + i * 14} 96 l4 6 9 -11" stroke="#58b368" stroke-width="3.5" fill="none"/>'
                for i in range(3)
            )
            + "".join(
                f'<path d="M{100 + i * 14} 116 l4 6 9 -11" stroke="#58b368" stroke-width="3.5" fill="none"/>'
                for i in range(3)
            )
        )
    if word == "really":
        return '<path d="M104 140 L104 96 Q104 78 122 78 L142 78 Q158 78 158 94 L158 116 Q158 128 146 128 L126 128 L112 144 Z" fill="#4a90d9"/><path d="M118 104 l6 8 12 -14" stroke="#ffffff" stroke-width="5" fill="none"/>'
    if word == "together":
        return (
            person(arms="hold", shirt="#e63946")
            + '<g transform="translate(72,18) scale(0.82)">'
            + person(arms="hold", shirt="#4a90d9")
            + "</g>"
        )
    if word == "very":
        return '<text x="120" y="122" font-size="58" font-weight="bold" fill="#e63946" text-anchor="middle" font-family="Arial, sans-serif">!</text><circle cx="120" cy="104" r="44" fill="none" stroke="#e63946" stroke-width="6"/>'
    if word == "class":
        return (
            '<rect x="72" y="60" width="96" height="52" fill="#dff3ff" stroke="#9db4c0" stroke-width="3"/>'
            '<path d="M84 84 H156 M84 98 H156" stroke="#4a90d9" stroke-width="4"/>'
            + '<g transform="translate(-52,44) scale(0.62)">'
            + person(shirt="#ef476f")
            + "</g>"
            + '<g transform="translate(52,44) scale(0.62)">'
            + person(shirt="#58b368")
            + "</g>"
        )
    if word == "paper":
        return '<rect x="92" y="56" width="56" height="76" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 80 H136 M104 96 H136 M104 112 H128" stroke="#9db4c0" stroke-width="4"/><path d="M136 56 L148 68 L136 68 Z" fill="#dff3ff"/>'
    if word == "ruler":
        return '<rect x="64" y="96" width="112" height="22" rx="4" fill="#f2c14e" stroke="#d9a400" stroke-width="3"/><path d="M80 96 V108 M96 96 V104 M112 96 V108 M128 96 V104 M144 96 V108 M160 96 V104" stroke="#8a5a33" stroke-width="3"/>'
    if word == "subject":
        return (
            obj("thickbook")
            + '<circle cx="168" cy="76" r="16" fill="#4a90d9"/><path d="M168 64 V76 L176 82" stroke="#ffffff" stroke-width="3" fill="none"/>'
        )
    if word == "math":
        return '<text x="120" y="92" font-size="40" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">+ x</text><text x="120" y="134" font-size="40" font-weight="bold" fill="#e63946" text-anchor="middle" font-family="Arial, sans-serif">= ?</text>'
    if word == "test":
        return '<rect x="92" y="60" width="56" height="76" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 84 H136 M104 100 H136 M104 116 H124" stroke="#9db4c0" stroke-width="4"/><circle cx="136" cy="124" r="9" fill="#58b368"/><path d="M131 124 l4 4 7 -8" stroke="#ffffff" stroke-width="3" fill="none"/>'
    if word == "behavior":
        return (
            person(arms="down", shirt="#ffb703")
            + '<path d="M64 96 Q92 76 120 96 M176 96 Q148 76 120 96" stroke="#e63946" stroke-width="5" fill="none" stroke-dasharray="8 6"/>'
        )
    if word == "home":
        return '<polygon points="64,104 120,56 176,104" fill="#c0392b"/><rect x="80" y="104" width="80" height="44" fill="#f7e3b0"/><rect x="112" y="120" width="16" height="28" fill="#5a3a22"/><rect x="144" y="96" width="14" height="22" fill="#8a5a33"/><circle cx="150" cy="88" r="6" fill="#ffffff" opacity="0.8"/>'
    if word == "window":
        return '<rect x="84" y="56" width="72" height="84" rx="6" fill="#dff3ff" stroke="#ffffff" stroke-width="6"/><path d="M120 56 V140 M84 98 H156" stroke="#ffffff" stroke-width="6"/><circle cx="140" cy="78" r="10" fill="#ffd93d"/>'
    if word == "wall":
        return (
            '<rect x="64" y="64" width="112" height="72" fill="#e8dcc3"/>'
            + "".join(
                f'<path d="M64 {76 + i * 16} H176" stroke="#b8a99a" stroke-width="3"/>'
                for i in range(4)
            )
            + "".join(
                f'<path d="M{88 + (i % 2) * 32} {64 + (i // 2) * 16} V{80 + (i // 2) * 16}" stroke="#b8a99a" stroke-width="3"/>'
                for i in range(6)
            )
        )
    if word == "floor":
        return '<path d="M48 148 L96 84 L144 84 L192 148 Z" fill="#c99b6d"/><path d="M72 126 H168 M84 108 H156 M96 84 L84 148 M144 84 L156 148" stroke="#a97c50" stroke-width="4"/>'
    if word == "tv":
        return '<rect x="76" y="72" width="88" height="56" rx="8" fill="#33415c"/><rect x="84" y="80" width="72" height="40" rx="4" fill="#aee2ff"/><path d="M112 92 Q120 84 128 92 Q136 100 128 108 Q120 116 112 108 Q104 100 112 92 Z" fill="#ffffff"/><path d="M104 128 L136 128" stroke="#33415c" stroke-width="6"/>'
    if word == "shirt":
        return '<path d="M104 62 L88 96 L102 106 L102 144 L138 144 L138 106 L152 96 L136 62 Q120 74 104 62 Z" fill="#4a90d9"/><path d="M104 62 Q120 74 136 62 L132 84 Q120 90 108 84 Z" fill="#357abd"/>'
    if word == "pants":
        return '<path d="M96 62 H144 L150 144 L126 144 L120 104 L114 144 L90 144 Z" fill="#33415c"/><path d="M96 78 H144" stroke="#5b6470" stroke-width="4"/><path d="M104 62 V76 M136 62 V76" stroke="#ffd93d" stroke-width="3"/>'
    if word == "shoes":
        return '<path d="M76 116 Q92 94 116 90 L124 104 L162 114 Q172 118 170 128 L76 128 Z" fill="#e63946"/><path d="M76 128 L170 128 L170 138 L76 138 Z" fill="#ffffff"/><path d="M102 96 L122 104 M110 100 L130 108" stroke="#ffffff" stroke-width="4"/><path d="M84 112 Q100 104 116 112" stroke="#c9184a" stroke-width="3" fill="none"/>'
    if word == "skirt":
        return '<path d="M104 62 H136 L152 128 L88 128 Z" fill="#ef476f"/><path d="M104 62 H136 L138 78 L102 78 Z" fill="#c9184a"/><path d="M100 104 H140" stroke="#ffffff" stroke-width="4"/>'
    if word == "dress":
        return '<path d="M110 58 L104 92 L84 140 L156 140 L136 92 L130 58 Q120 68 110 58 Z" fill="#ff8fab"/><path d="M104 92 H136" stroke="#ffffff" stroke-width="5"/><circle cx="120" cy="80" r="4" fill="#ffffff"/>'
    if word == "coat":
        return '<path d="M102 60 L86 144 L154 144 L138 60 L120 78 Z" fill="#8a5a33"/><path d="M120 78 L120 144" stroke="#6e4525" stroke-width="4"/><circle cx="120" cy="96" r="3.4" fill="#ffd93d"/><circle cx="120" cy="114" r="3.4" fill="#ffd93d"/><circle cx="120" cy="132" r="3.4" fill="#ffd93d"/>'
    if word == "jacket":
        return '<path d="M104 60 L88 144 L152 144 L136 60 L120 76 Z" fill="#2273d8"/><path d="M120 76 L120 144" stroke="#174f9e" stroke-width="5"/><path d="M104 60 L120 76 L112 96 L100 80 Z" fill="#174f9e"/>'
    if word == "scarf":
        return '<ellipse cx="112" cy="78" rx="42" ry="22" fill="none" stroke="#e63946" stroke-width="17"/><path d="M84 74 Q112 88 140 74" stroke="#ffffff" stroke-width="5" fill="none"/><path d="M138 90 L150 142 L128 146 L120 98 Z" fill="#e63946"/><path d="M132 140 L130 152 M144 138 L144 152 M152 132 L154 146" stroke="#c9184a" stroke-width="4"/>'
    if word == "sneakers":
        return '<path d="M72 118 Q88 92 114 88 L122 102 L162 112 Q174 116 172 128 L72 128 Z" fill="#4a90d9"/><path d="M72 128 L172 128 L172 140 L72 140 Z" fill="#ffffff"/><path d="M100 94 L140 108 M108 100 L148 114" stroke="#ffffff" stroke-width="4"/>'
    if word == "tie":
        return '<polygon points="120,58 112,74 118,104 122,104 128,74" fill="#c0392b"/><polygon points="112,74 128,74 124,88 116,88" fill="#e63946"/>'
    if word == "tree":
        return tree(120, 108, 1.9, True)
    if word == "flower":
        return (
            '<circle cx="120" cy="84" r="15" fill="#ffd93d"/>'
            + "".join(
                f'<ellipse cx="{120 + 30 * __import__("math").cos(i * 1.256):.0f}" cy="{84 + 30 * __import__("math").sin(i * 1.256):.0f}" rx="19" ry="13" fill="#ff8fab" transform="rotate({i * 72} {120 + 30 * __import__("math").cos(i * 1.256):.0f} {84 + 30 * __import__("math").sin(i * 1.256):.0f})"/>'
                for i in range(5)
            )
            + '<path d="M120 116 L120 148" stroke="#3e9b4f" stroke-width="6"/><path d="M120 132 Q104 124 96 134 Q108 144 120 138" fill="#58b368"/>'
        )
    if word == "wind":
        return '<path d="M64 88 Q110 72 150 88 Q176 96 164 112 Q152 124 130 116" stroke="#4a90d9" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M84 124 Q120 110 156 124" stroke="#4a90d9" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M176 84 Q188 98 178 112" stroke="#4a90d9" stroke-width="6" fill="none"/>'
    if word == "sea":
        return '<path d="M0 96 Q60 82 120 96 T240 96 L240 180 L0 180 Z" fill="#2b8bc2"/><path d="M0 124 Q60 112 120 124 T240 124 L240 180 L0 180 Z" fill="#3aa7d6"/><path d="M40 112 Q70 102 100 112 M140 140 Q170 130 200 140" stroke="#ffffff" stroke-width="5" fill="none"/>'
    if word == "grass":
        return "".join(
            f'<path d="M{72 + i * 16} 150 Q{68 + i * 16} 104 {60 + i * 16} 84 M{72 + i * 16} 150 Q{76 + i * 16} 100 {84 + i * 16} 88" stroke="#3e9b4f" stroke-width="5" fill="none" stroke-linecap="round"/>'
            for i in range(6)
        )
    if word == "stone":
        return '<path d="M76 132 Q84 96 120 90 Q156 84 164 112 Q170 138 140 144 Q100 150 76 132 Z" fill="#9db4c0" stroke="#7d8a99" stroke-width="3"/><path d="M92 112 Q112 100 132 108" stroke="#7d8a99" stroke-width="4" fill="none"/>'
    if word == "lightning":
        return '<path d="M130 48 L92 106 L116 106 L96 152 L156 88 L126 88 L148 48 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/>'
    if word == "nut":
        return '<ellipse cx="120" cy="110" rx="26" ry="32" fill="#d9a05b"/><ellipse cx="120" cy="104" rx="18" ry="24" fill="#c68b59"/><path d="M120 78 Q128 62 142 60" stroke="#8a5a33" stroke-width="5" fill="none"/><circle cx="112" cy="100" r="3" fill="#8a5a33"/><circle cx="128" cy="116" r="3" fill="#8a5a33"/>'
    if word == "rock":
        return '<path d="M64 140 L80 84 L128 64 L176 104 L172 140 Z" fill="#8a939e" stroke="#6b7c8d" stroke-width="3"/><path d="M80 84 L128 64 L120 108 L92 116 Z" fill="#9db4c0"/><path d="M128 64 L176 104 L144 112 L120 108 Z" fill="#7d8a99"/>'
    if word == "sand":
        return '<path d="M72 128 Q120 96 168 128 L168 142 Q120 156 72 142 Z" fill="#f2d492"/><path d="M84 122 Q120 104 156 122" stroke="#d9a400" stroke-width="4" fill="none"/><path d="M140 92 L164 92 L160 118 L144 118 Z" fill="#e63946"/><path d="M140 92 Q152 80 164 92" fill="#c9184a"/>'
    if word == "museum":
        return (
            building(68, 72, 104, 72, "#eef3f8")
            + '<polygon points="60,74 120,44 180,74" fill="#33415c"/><path d="M88 88 V132 M104 88 V132 M120 88 V132 M136 88 V132 M152 88 V132" stroke="#9db4c0" stroke-width="6"/>'
        )
    if word == "library":
        return (
            building(68, 64, 104, 80, "#f7e3b0")
            + '<rect x="92" y="100" width="56" height="44" fill="#8a5a33"/><path d="M100 108 V136 M112 108 V136 M124 108 V136 M136 108 V136" stroke="#ffd93d" stroke-width="5"/>'
        )
    if word == "theater":
        return '<rect x="72" y="64" width="96" height="76" rx="6" fill="#5b3a8e"/><path d="M72 64 L168 64 L160 88 L80 88 Z" fill="#ffd93d"/><circle cx="120" cy="112" r="13" fill="#ffffff"/><path d="M108 120 Q120 130 132 120" stroke="#ffffff" stroke-width="4" fill="none"/>'
    if word == "building":
        return (
            building(80, 44, 80, 104, "#7fb3d5")
            + '<rect x="108" y="118" width="24" height="30" fill="#33415c"/>'
        )
    if word == "cinema":
        return '<rect x="68" y="66" width="104" height="64" rx="6" fill="#ffffff" stroke="#33415c" stroke-width="4"/><path d="M84 84 L156 84 L156 112 L84 112 Z" fill="#dff3ff"/><path d="M112 88 L132 98 L112 108 Z" fill="#e63946"/><path d="M92 140 Q120 130 148 140" stroke="#33415c" stroke-width="5" fill="none"/>'
    if word == "corner":
        return '<path d="M60 150 L120 150 L120 60 L180 60" stroke="#33415c" stroke-width="12" fill="none"/><path d="M120 60 L120 150" stroke="#e63946" stroke-width="7"/><circle cx="120" cy="60" r="10" fill="#ffd93d"/>'
    if word == "material":
        return '<rect x="76" y="104" width="88" height="28" fill="#a9714b"/><rect x="84" y="78" width="72" height="26" fill="#c68b59"/><rect x="92" y="54" width="56" height="24" fill="#8a5a33"/><path d="M76 118 H164 M84 91 H156" stroke="#6e4525" stroke-width="3"/>'
    if word == "example":
        return '<path d="M88 84 L152 84 L152 132 L88 132 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M100 100 H140 M100 114 H128" stroke="#9db4c0" stroke-width="4"/><circle cx="120" cy="72" r="12" fill="#ffd93d"/><text x="120" y="79" font-size="17" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">!</text>'
    if word == "forms":
        return '<circle cx="92" cy="92" r="24" fill="#e63946"/><rect x="128" y="70" width="44" height="44" fill="#4a90d9"/><polygon points="120,128 142,128 131,104" fill="#58b368"/>'
    if word == "across":
        return '<path d="M0 130 Q120 108 240 130 L240 180 L0 180 Z" fill="#4a90d9"/><path d="M56 138 L184 96" stroke="#8a5a33" stroke-width="9"/><path d="M56 138 L184 96" stroke="#a9714b" stroke-width="4"/><path d="M84 150 Q120 140 156 150" stroke="#ffffff" stroke-width="4" fill="none"/>'
    if word == "mystery":
        return '<path d="M92 76 Q92 58 112 58 Q132 58 132 76 Q132 90 120 96 L120 108" stroke="#4a90d9" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="120" cy="124" r="6" fill="#4a90d9"/><path d="M84 132 Q120 120 156 132" stroke="#d7dee8" stroke-width="5" fill="none"/>'
    if word == "sun":
        return '<circle cx="120" cy="102" r="34" fill="#ffd93d"/><circle cx="120" cy="102" r="46" fill="none" stroke="#ffb703" stroke-width="6" stroke-dasharray="10 8"/><circle cx="108" cy="96" r="4" fill="#333"/><circle cx="132" cy="96" r="4" fill="#333"/><path d="M106 112 Q120 122 134 112" stroke="#b55242" stroke-width="4" fill="none"/>'
    if word == "moon":
        return '<circle cx="120" cy="102" r="40" fill="#f4f1de"/><circle cx="106" cy="88" r="9" fill="#ddd6b8"/><circle cx="134" cy="112" r="7" fill="#ddd6b8"/><circle cx="112" cy="120" r="5" fill="#ddd6b8"/><path d="M176 56 l3 8 8 1 -6 6 1 8 -7 -4 -6 4 1 -8 -6 -6 8 -1 Z" fill="#ffd93d"/>'
    if word == "star":
        return '<path d="M120 48 L134 88 L176 90 L142 118 L154 158 L120 134 L86 158 L98 118 L64 90 L106 88 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/><circle cx="112" cy="100" r="4" fill="#333"/><path d="M112 112 Q120 118 128 112" stroke="#333" stroke-width="3" fill="none"/>'
    if word == "earth":
        return '<circle cx="120" cy="104" r="42" fill="#4a90d9"/><path d="M92 84 Q110 70 128 82 Q138 92 124 102 Q104 106 94 96 Z" fill="#58b368"/><path d="M128 118 Q146 108 158 120 Q148 136 128 132 Z" fill="#58b368"/><path d="M92 124 Q100 114 112 120 Q104 132 92 124 Z" fill="#58b368"/>'
    if word == "mars":
        return '<circle cx="120" cy="104" r="36" fill="#e07a5f"/><circle cx="104" cy="92" r="8" fill="#c45a41"/><circle cx="136" cy="116" r="10" fill="#c45a41"/><circle cx="120" cy="128" r="6" fill="#c45a41"/><path d="M88 76 Q120 62 152 76" stroke="#ffb09a" stroke-width="6" fill="none"/>'
    if word == "venus":
        return '<circle cx="120" cy="104" r="36" fill="#f2d492"/><path d="M92 92 Q120 80 148 92 M90 112 Q120 100 150 112 M100 130 Q120 122 140 130" stroke="#d9a05b" stroke-width="6" fill="none"/>'
    if word == "comet":
        return '<circle cx="88" cy="118" r="20" fill="#dff3ff" stroke="#4a90d9" stroke-width="3"/><path d="M104 104 L176 52 M100 118 L184 78 M108 130 L182 102" stroke="#aee2ff" stroke-width="9" stroke-linecap="round"/><circle cx="82" cy="112" r="6" fill="#ffffff"/>'
    if word == "planet":
        return '<circle cx="120" cy="104" r="32" fill="#b388ff"/><path d="M96 92 Q120 84 144 92 M94 112 Q120 104 146 112" stroke="#8e6bc8" stroke-width="7" fill="none"/><path d="M62 118 Q120 142 178 104" stroke="#ffd93d" stroke-width="8" fill="none"/><path d="M62 118 Q120 142 178 104" stroke="#d9a400" stroke-width="3" fill="none"/>'
    if word == "saturn":
        return '<circle cx="120" cy="104" r="30" fill="#f2c14e"/><path d="M98 92 Q120 84 142 92 M96 110 Q120 102 144 110" stroke="#d9a400" stroke-width="7" fill="none"/><ellipse cx="120" cy="104" rx="62" ry="17" fill="none" stroke="#ffe066" stroke-width="9"/><ellipse cx="120" cy="104" rx="62" ry="17" fill="none" stroke="#d9a400" stroke-width="3"/>'
    if word == "neptune":
        return '<circle cx="120" cy="104" r="36" fill="#2273d8"/><path d="M92 92 Q120 82 148 92 M90 116 Q120 106 150 116" stroke="#7fb3ff" stroke-width="7" fill="none"/><ellipse cx="134" cy="98" rx="12" ry="7" fill="#174f9e"/>'
    if word == "asteroid":
        return '<path d="M84 84 L108 64 L138 78 L132 112 L96 124 L76 104 Z" fill="#9a8a7a" stroke="#7d8a99" stroke-width="3"/><circle cx="104" cy="94" r="8" fill="#7d8a99"/><circle cx="126" cy="108" r="6" fill="#7d8a99"/><circle cx="162" cy="128" r="13" fill="#8a939e"/><circle cx="72" cy="132" r="10" fill="#8a939e"/>'
    if word == "galaxy":
        return '<path d="M120 104 m-56 0 a56 56 0 1 1 56 56 a34 34 0 1 0 -34 -34 a18 18 0 1 1 18 18" stroke="#b388ff" stroke-width="11" fill="none" stroke-linecap="round"/><circle cx="120" cy="104" r="13" fill="#ffd93d"/><circle cx="84" cy="66" r="3" fill="#ffffff"/><circle cx="162" cy="70" r="3" fill="#ffffff"/><circle cx="170" cy="132" r="3" fill="#ffffff"/>'
    if word == "universe":
        return '<circle cx="88" cy="96" r="22" fill="#4a90d9"/><circle cx="152" cy="76" r="14" fill="#e07a5f"/><circle cx="166" cy="128" r="10" fill="#ffd93d"/><path d="M60 60 Q120 140 180 66" stroke="#ffffff" stroke-width="3" stroke-dasharray="7 6" fill="none"/><circle cx="120" cy="104" r="6" fill="#ffffff"/>'
    if word == "meteor":
        return '<circle cx="84" cy="76" r="13" fill="#ffd93d"/><path d="M92 86 L176 128 M88 96 L168 148" stroke="#ffb703" stroke-width="8" stroke-linecap="round"/><path d="M92 86 L176 128" stroke="#ffe066" stroke-width="3"/>'
    if word == "orbit":
        return '<circle cx="120" cy="104" r="20" fill="#4a90d9"/><path d="M120 84 Q110 72 112 62 Q124 66 124 80 Z" fill="#58b368"/><ellipse cx="120" cy="104" rx="66" ry="26" fill="none" stroke="#ffffff" stroke-width="4"/><circle cx="176" cy="92" r="9" fill="#ffd93d"/>'
    if word == "strong":
        return (
            person(arms="both_up", shirt="#e63946")
            + '<path d="M84 76 Q80 60 92 56 Q100 66 96 78 Z" fill="#ffcf9f"/><path d="M156 76 Q160 60 148 56 Q140 66 144 78 Z" fill="#ffcf9f"/>'
        )
    if word == "weak":
        return '<path d="M84 152 L156 152" stroke="#8a5a33" stroke-width="9"/><path d="M120 152 Q118 112 102 92" stroke="#3e9b4f" stroke-width="9" fill="none"/><path d="M102 92 Q72 84 62 58 Q88 54 104 76 Q112 62 134 66 Q128 92 102 92 Z" fill="#9db4c0"/><path d="M80 74 Q96 68 108 82 M116 70 Q130 64 140 76" stroke="#6b7c8d" stroke-width="4" fill="none"/>'
    if word == "run":
        return (
            '<path d="M48 96 H88 M40 116 H84 M52 136 H92" stroke="#4a90d9" stroke-width="7" stroke-linecap="round"/>'
            '<g transform="rotate(-13 120 110)">'
            + person(arms="point", shirt="#e63946", pants="#33415c")
            + "</g>"
        )
    if word == "jump":
        return (
            '<ellipse cx="120" cy="156" rx="34" ry="8" fill="#000000" opacity="0.18"/>'
            '<path d="M120 104 L120 84" stroke="#e63946" stroke-width="7"/>'
            '<path d="M120 84 L106 62 M120 84 L134 62" stroke="#e63946" stroke-width="7"/>'
            + person(arms="both_up", shirt="#58b368")
        )
    if word == "fly":
        return (
            person(arms="both_up", shirt="#4a90d9")
            + '<path d="M52 132 Q80 120 108 132 M132 132 Q160 120 188 132" stroke="#aee2ff" stroke-width="6" fill="none"/><ellipse cx="72" cy="82" rx="26" ry="11" fill="#ffffff"/><ellipse cx="172" cy="72" rx="22" ry="10" fill="#ffffff"/>'
        )
    if word == "glide":
        return '<path d="M52 108 L188 84 L176 108 Z" fill="#e63946"/><circle cx="124" cy="96" r="13" fill="#ffcf9f"/><path d="M112 86 Q112 74 124 74 Q136 74 136 86" fill="#5a3a22"/><path d="M72 132 Q120 120 168 132" stroke="#aee2ff" stroke-width="5" fill="none"/>'
    if word == "drive":
        return (
            vehicle("car")
            + '<circle cx="122" cy="92" r="13" fill="#ffcf9f"/><path d="M110 84 Q114 72 124 74 Q134 76 132 88" fill="#5a3a22"/>'
        )
    if word == "survive":
        return (
            '<ellipse cx="120" cy="146" rx="78" ry="20" fill="#f2d492"/>'
            '<ellipse cx="120" cy="140" rx="58" ry="14" fill="#ffe3a3"/>'
            '<path d="M84 140 L84 102" stroke="#8a5a33" stroke-width="7"/>'
            '<polygon points="84,102 110,114 84,128" fill="#e63946"/>'
            + '<g transform="translate(28,6) scale(0.92)">'
            + person(shirt="#58b368", arms="wave")
            + "</g>"
        )
    if word == "surround":
        return person(shirt="#e63946", arms="down") + "".join(
            f'<circle cx="{120 + 52 * __import__("math").cos(i * 1.047):.0f}" cy="{104 + 40 * __import__("math").sin(i * 1.047):.0f}" r="13" fill="#ffcf9f"/><path d="M{108 + 52 * __import__("math").cos(i * 1.047):.0f} {92 + 40 * __import__("math").sin(i * 1.047):.0f} Q{120 + 52 * __import__("math").cos(i * 1.047):.0f} {80 + 40 * __import__("math").sin(i * 1.047):.0f} {132 + 52 * __import__("math").cos(i * 1.047):.0f} {92 + 40 * __import__("math").sin(i * 1.047):.0f}" fill="#5a3a22"/>'
            for i in range(6)
        )
    if word == "rest":
        return (
            '<rect x="64" y="120" width="112" height="12" rx="5" fill="#8a5a33"/>'
            '<path d="M76 132 L76 154 M164 132 L164 154" stroke="#6e4525" stroke-width="8"/>'
            '<circle cx="104" cy="84" r="16" fill="#ffcf9f"/><path d="M90 80 Q92 64 106 64 Q118 66 118 82 Q106 74 94 78 Z" fill="#5a3a22"/>'
            '<path d="M104 100 L100 122" stroke="#7fb3d5" stroke-width="17" stroke-linecap="round"/>'
            '<path d="M100 122 L140 122 L140 130 L102 130 Z" fill="#33415c"/>'
            '<path d="M140 122 L142 150 M128 128 L128 150" stroke="#33415c" stroke-width="9" stroke-linecap="round"/>'
            '<path d="M104 106 L124 116" stroke="#ffcf9f" stroke-width="9" stroke-linecap="round"/>'
            '<path d="M128 110 Q140 104 144 114 Q140 126 128 122 Z" fill="#ffffff"/>'
        )
    if word == "wake":
        return (
            '<circle cx="64" cy="66" r="20" fill="#ffb703"/><path d="M64 34 V24 M40 44 L32 34 M88 44 L96 34" stroke="#ffb703" stroke-width="5" stroke-linecap="round"/>'
            + person(arms="both_up", shirt="#ffd93d")
        )
    if word == "suffer":
        return (
            face_expr("scared")
            + '<path d="M76 52 Q70 62 76 70 Q82 62 76 52 Z" fill="#4a90d9"/><path d="M164 52 Q158 62 164 70 Q170 62 164 52 Z" fill="#4a90d9"/>'
        )
    if word == "fill":
        return '<path d="M104 58 L104 84 M104 64 Q120 54 136 64 L136 84" stroke="#5b6470" stroke-width="7" fill="none"/><path d="M118 84 L118 106" stroke="#4a90d9" stroke-width="6"/><path d="M92 106 L148 106 L140 144 L100 144 Z" fill="#9db4c0"/><path d="M96 118 Q120 110 144 118 L140 136 Q120 142 100 136 Z" fill="#4a90d9"/>'
    if word == "push":
        return (
            '<rect x="146" y="96" width="44" height="36" rx="5" fill="#a9714b"/><path d="M146 114 H190" stroke="#8a5a33" stroke-width="4"/><circle cx="158" cy="138" r="8" fill="#33415c"/><circle cx="180" cy="138" r="8" fill="#33415c"/>'
            + person(arms="point", shirt="#e63946")
        )
    if word == "pull":
        return (
            '<rect x="52" y="100" width="40" height="34" rx="5" fill="#a9714b"/><path d="M92 116 L132 108" stroke="#8a5a33" stroke-width="7"/><circle cx="62" cy="140" r="8" fill="#33415c"/><circle cx="84" cy="140" r="8" fill="#33415c"/>'
            + person(arms="point", shirt="#58b368")
        )
    if word == "difficulty":
        return '<path d="M56 152 L104 60 L150 112 L186 72 L186 152 Z" fill="#8a939e"/><path d="M104 60 L118 84 L90 86 Z" fill="#ffffff"/><circle cx="128" cy="104" r="11" fill="#ffcf9f"/><path d="M128 104 L140 124 L132 140 M128 104 L114 118 L100 112" stroke="#33415c" stroke-width="6" fill="none"/>'
    if word == "effort":
        return '<circle cx="150" cy="106" r="32" fill="#9db4c0"/><path d="M126 92 Q150 80 172 96" stroke="#7d8a99" stroke-width="5" fill="none"/><path d="M76 150 L120 108" stroke="#33415c" stroke-width="10"/><circle cx="88" cy="84" r="14" fill="#ffcf9f"/><path d="M88 84 L118 104" stroke="#e63946" stroke-width="9" stroke-linecap="round"/>'
    if word == "easily":
        return '<path d="M72 64 Q120 150 168 72" stroke="#58b368" stroke-width="14" fill="none" stroke-linecap="round"/><circle cx="158" cy="86" r="15" fill="#ffd93d"/><path d="M152 82 Q158 78 164 82" stroke="#333" stroke-width="3" fill="none"/><path d="M64 140 Q120 152 176 140" stroke="#9db4c0" stroke-width="4" fill="none"/>'
    if word == "awful":
        return '<path d="M88 132 L120 84 L152 132 Z" fill="#8a5a33"/><path d="M104 108 L120 92 L136 108" stroke="#5a3a22" stroke-width="4" fill="none"/><ellipse cx="120" cy="70" rx="34" ry="16" fill="#5d6b7a"/><path d="M104 76 L98 92 M136 76 L142 92" stroke="#5d6b7a" stroke-width="5"/>'
    if word == "realnew":
        return '<circle cx="104" cy="104" r="30" fill="#e63946"/><path d="M104 82 Q116 68 130 74 Q124 88 112 90" fill="#58b368"/><ellipse cx="92" cy="94" rx="10" ry="6" fill="#ffffff" opacity="0.6" transform="rotate(-24 92 94)"/>'
    if word == "silent":
        return (
            face_expr("happy")
            + '<path d="M96 128 Q120 118 144 128" stroke="#ffffff" stroke-width="0" fill="none"/><path d="M104 116 L136 116" stroke="#b55242" stroke-width="5" stroke-linecap="round"/><path d="M70 60 L64 72 M170 60 L176 72" stroke="#33415c" stroke-width="4"/>'
        )
    if word == "quietly":
        return (
            person(arms="hold", shirt="#7fb3d5")
            + '<path d="M120 78 L120 88" stroke="#b55242" stroke-width="4"/><circle cx="120" cy="92" r="4" fill="#b55242"/>'
        )
    if word == "anxious":
        return (
            person(arms="hold", shirt="#ffb703")
            + '<path d="M104 64 Q120 56 136 64" stroke="#33415c" stroke-width="4" fill="none"/><circle cx="152" cy="70" r="5" fill="#4a90d9"/><path d="M168 84 Q160 94 168 102 Q176 94 168 84 Z" fill="#4a90d9"/>'
        )
    if word == "nervous":
        return (
            person(arms="down", shirt="#58b368")
            + '<path d="M84 70 Q80 82 88 88 M156 70 Q160 82 152 88" stroke="#33415c" stroke-width="5" fill="none"/><circle cx="172" cy="96" r="5" fill="#4a90d9"/><circle cx="68" cy="96" r="5" fill="#4a90d9"/>'
        )
    if word == "worried":
        return (
            person(arms="hold", shirt="#b388ff")
            + '<circle cx="168" cy="64" r="20" fill="#ffffff" stroke="#4a90d9" stroke-width="4"/><text x="168" y="72" font-size="24" font-weight="bold" fill="#4a90d9" text-anchor="middle" font-family="Arial, sans-serif">?</text><path d="M156 80 L146 92" stroke="#4a90d9" stroke-width="4"/>'
        )
    if word == "suddenly":
        return (
            face_expr("surprised")
            + '<path d="M120 20 L108 48 L122 48 L104 78 L142 44 L126 44 L138 20 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="2"/>'
        )
    if word == "alreadycheck":
        return '<rect x="88" y="68" width="64" height="68" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 112 L118 124 L140 96" stroke="#58b368" stroke-width="8" fill="none" stroke-linecap="round"/>'
    if word == "difficulty":
        return '<path d="M56 152 L104 60 L150 112 L186 72 L186 152 Z" fill="#8a939e"/><path d="M104 60 L118 84 L90 86 Z" fill="#ffffff"/><circle cx="128" cy="104" r="11" fill="#ffcf9f"/><path d="M128 104 L140 124 L132 140 M128 104 L114 118 L100 112" stroke="#33415c" stroke-width="6" fill="none"/>'
    if word == "effort":
        return '<circle cx="150" cy="106" r="32" fill="#9db4c0"/><path d="M126 92 Q150 80 172 96" stroke="#7d8a99" stroke-width="5" fill="none"/><path d="M76 150 L120 108" stroke="#33415c" stroke-width="10"/><circle cx="88" cy="84" r="14" fill="#ffcf9f"/><path d="M88 84 L118 104" stroke="#e63946" stroke-width="9" stroke-linecap="round"/>'
    if word == "equipment":
        return '<rect x="80" y="96" width="80" height="44" rx="8" fill="#c0392b"/><path d="M104 96 Q120 74 136 96" fill="none" stroke="#6e4525" stroke-width="7"/><rect x="112" y="110" width="16" height="12" fill="#ffd93d"/><path d="M96 84 L104 96 M144 84 L136 96" stroke="#6e4525" stroke-width="4"/>'
    if word == "model":
        return '<rect x="88" y="112" width="28" height="28" fill="#e63946"/><rect x="116" y="112" width="28" height="28" fill="#4a90d9"/><rect x="102" y="84" width="28" height="28" fill="#58b368"/><polygon points="120,60 134,84 106,84" fill="#ffd93d"/>'
    if word == "pattern":
        return (
            "".join(
                f'<polygon points="{64 + i * 22},92 {76 + i * 22},76 {88 + i * 22},92 {76 + i * 22},108" fill="{["#e63946", "#4a90d9", "#58b368"][i % 3]}"/>'
                for i in range(5)
            )
            + '<path d="M56 128 H184" stroke="#33415c" stroke-width="4"/>'
        )
    if word == "pollution":
        return (
            place("factory")
            + '<ellipse cx="96" cy="56" rx="34" ry="16" fill="#5d6b7a" opacity="0.85"/><ellipse cx="150" cy="46" rx="28" ry="13" fill="#748394" opacity="0.8"/>'
        )
    if word == "pressure":
        return '<rect x="84" y="52" width="72" height="30" rx="8" fill="#5b6470"/><text x="120" y="74" font-size="19" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">kg</text><path d="M92 82 L148 82 L100 96 L140 96 L100 110 L140 110 L104 124" stroke="#33415c" stroke-width="7" fill="none"/><path d="M76 66 L64 54 M164 66 L176 54 M120 40 L120 52" stroke="#e63946" stroke-width="6" stroke-linecap="round"/><path d="M84 140 H156" stroke="#33415c" stroke-width="7"/>'
    if word == "process":
        return '<path d="M84 84 Q120 62 156 84" stroke="#4a90d9" stroke-width="9" fill="none"/><path d="M156 84 L142 72 M156 84 L142 96" stroke="#4a90d9" stroke-width="9" fill="none"/><path d="M156 124 Q120 146 84 124" stroke="#e63946" stroke-width="9" fill="none"/><path d="M84 124 L98 112 M84 124 L98 136" stroke="#e63946" stroke-width="9" fill="none"/>'
    if word == "shape":
        return '<circle cx="120" cy="104" r="36" fill="none" stroke="#e63946" stroke-width="10"/>'
    if word == "technology":
        return '<rect x="98" y="64" width="44" height="40" rx="10" fill="#9db4c0"/><path d="M120 64 L120 48" stroke="#5b6470" stroke-width="5"/><circle cx="120" cy="44" r="6" fill="#e63946"/><circle cx="110" cy="84" r="4" fill="#33415c"/><circle cx="130" cy="84" r="4" fill="#33415c"/><path d="M108 96 Q120 104 132 96" stroke="#33415c" stroke-width="3" fill="none"/><rect x="106" y="104" width="28" height="30" fill="#7d8a99"/>'
    if word == "unit2":
        return '<rect x="64" y="96" width="112" height="24" rx="8" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/><path d="M84 96 V112 M104 96 V108 M124 96 V112 M144 96 V108 M164 96 V112" stroke="#8a5a33" stroke-width="3"/>'
    if word == "version2":
        return '<path d="M92 96 L148 96 L142 140 L98 140 Z" fill="#a9714b"/><rect x="92" y="88" width="56" height="14" fill="#8a5a33"/><circle cx="150" cy="84" r="16" fill="#e63946"/><text x="150" y="90" font-size="13" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">v2</text>'
    if word == "article":
        return '<path d="M88 64 L152 64 L146 140 L94 140 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="98" y="74" width="44" height="26" fill="#aee2ff"/><path d="M98 112 H142 M98 124 H142 M98 136 H128" stroke="#9db4c0" stroke-width="4"/>'
    if word == "chapter":
        return (
            obj("thickbook")
            + '<path d="M132 78 L142 78 L142 112 L132 104 Z" fill="#e63946"/>'
        )
    if word == "education":
        return (
            obj("thickbook")
            + '<path d="M96 70 L120 52 L144 70 L120 84 Z" fill="#33415c"/><path d="M120 84 L120 96" stroke="#ffd93d" stroke-width="4"/><circle cx="120" cy="100" r="5" fill="#ffd93d"/>'
        )
    if word == "essay":
        return (
            '<rect x="88" y="64" width="56" height="76" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M100 84 H132 M100 98 H132 M100 112 H124" stroke="#9db4c0" stroke-width="4"/>'
            + obj("pencil")
        )
    if word == "grammar":
        return (
            obj("thickbook")
            + '<circle cx="156" cy="84" r="15" fill="#58b368"/><path d="M148 84 l6 6 11 -13" stroke="#ffffff" stroke-width="4" fill="none"/>'
        )
    if word == "homework":
        return obj("thickbook") + clock_scene(7, 0)
    if word == "knowledge":
        return '<path d="M84 108 Q72 78 98 66 Q106 50 126 60 Q148 48 158 70 Q176 82 164 106 Q168 130 140 134 Q132 148 112 140 Q88 138 84 108 Z" fill="#ff8fab" stroke="#d6336c" stroke-width="3"/><path d="M98 84 Q112 76 124 86 M104 108 Q120 98 134 108" stroke="#d6336c" stroke-width="3.5" fill="none"/><circle cx="168" cy="64" r="14" fill="#ffd93d"/><path d="M168 52 V64 M168 76 V80" stroke="#d9a400" stroke-width="4"/>'
    if word == "literature":
        return (
            obj("thickbook")
            + '<path d="M84 138 Q92 82 148 52 Q164 78 132 112 Q108 136 84 138 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/>'
        )
    if word == "magazine":
        return '<rect x="88" y="72" width="44" height="60" rx="4" fill="#ef476f" transform="rotate(-8 110 102)"/><rect x="106" y="66" width="44" height="60" rx="4" fill="#4a90d9" transform="rotate(6 128 96)"/><circle cx="122" cy="92" r="10" fill="#ffd93d"/>'
    if word == "page1":
        return '<rect x="88" y="56" width="64" height="88" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><text x="120" y="118" font-size="52" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">1</text>'
    if word == "passage":
        return '<rect x="76" y="76" width="88" height="52" rx="24" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/><path d="M92 96 H148 M92 112 H140" stroke="#b8a99a" stroke-width="4"/>'
    if word == "review":
        return (
            obj("book")
            + '<circle cx="162" cy="76" r="16" fill="none" stroke="#33415c" stroke-width="5"/><path d="M174 88 L192 108" stroke="#33415c" stroke-width="7" stroke-linecap="round"/>'
        )
    if word == "textpage":
        return '<rect x="88" y="60" width="64" height="80" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="88" y="60" width="64" height="16" fill="#33415c"/><path d="M98 88 H142 M98 102 H142 M98 116 H132" stroke="#9db4c0" stroke-width="4"/>'
    if word == "university":
        return '<path d="M96 76 L120 58 L144 76 L120 90 Z" fill="#33415c"/><path d="M120 90 L120 102" stroke="#ffd93d" stroke-width="4"/><circle cx="120" cy="106" r="5" fill="#ffd93d"/><path d="M96 116 Q120 106 144 116 L140 132 Q120 140 100 132 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/>'
    if word == "belief":
        return '<path d="M104 132 Q96 104 108 92 L120 84 L132 92 Q144 104 136 132 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/><path d="M120 84 L120 62" stroke="#d9a06b" stroke-width="4"/><path d="M120 62 l3 8 8 1 -6 6 1 8 -7 -4 -6 4 1 -8 -6 -6 8 -1 Z" fill="#ffd93d"/>'
    if word == "feeling":
        return (
            face_expr("happy")
            + '<path d="M170 58 l2.5 6 6 .7 -4.5 4 1.2 6 -5.2 -3 -5.2 3 1.2 -6 -4.5 -4 6 -.7 Z" fill="#e63946"/>'
        )
    if word == "friendly":
        return (
            '<g transform="translate(-38,16) scale(0.85)">'
            + person(arms="point", shirt="#e63946")
            + '</g><g transform="translate(38,16) scale(0.85)">'
            + person(arms="point", shirt="#4a90d9")
            + '</g><circle cx="120" cy="92" r="6" fill="#ffd93d"/>'
        )
    if word == "gentle":
        return (
            '<g transform="translate(-52,14) scale(0.9)">'
            + animal("sheep")
            + '</g><path d="M138 104 Q158 96 168 108" stroke="#ffcf9f" stroke-width="11" fill="none" stroke-linecap="round"/>'
            + '<g transform="translate(38,4) scale(0.92)">'
            + person(arms="hold", shirt="#ff8fab")
            + "</g>"
        )
    if word == "glad":
        return (
            person(arms="both_up", shirt="#58b368")
            + '<path d="M60 60 l3 8 8 1 -6 6 1 8 -6 -3 -6 3 1 -8 -6 -6 8 -1 Z" fill="#ffd93d"/>'
        )
    if word == "manner":
        return (
            '<g transform="rotate(10 120 105)">'
            + person(arms="down", shirt="#7b6fd6")
            + '</g><ellipse cx="172" cy="118" rx="26" ry="9" fill="#ffd93d"/><rect x="156" y="96" width="32" height="24" rx="7" fill="#ffd93d"/><path d="M148 112 Q160 104 172 112" stroke="#d9a400" stroke-width="4" fill="none"/>'
        )
    if word == "medicine":
        return '<rect x="104" y="72" width="32" height="64" rx="10" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="104" y="64" width="32" height="14" rx="5" fill="#e63946"/><path d="M120 92 V116 M108 104 H132" stroke="#e63946" stroke-width="7"/><circle cx="96" cy="128" r="8" fill="#4a90d9"/><circle cx="144" cy="132" r="8" fill="#ffb703"/>'
    if word == "mood":
        return "".join(
            f'<g transform="translate({dx},0)">{face_expr(m)}</g>'
            for dx, m in [(-56, "happy"), (0, "sad"), (56, "surprised")]
        )
    if word == "pleasant":
        return '<circle cx="120" cy="100" r="34" fill="#ffd93d"/><circle cx="108" cy="94" r="4" fill="#333"/><circle cx="132" cy="94" r="4" fill="#333"/><path d="M106 112 Q120 124 134 112" stroke="#b55242" stroke-width="4" fill="none"/><path d="M92 84 L148 84 L144 96 L96 96 Z" fill="#33415c"/>'
    if word == "polite":
        return (
            '<g transform="rotate(16 120 105)">'
            + person(arms="down", shirt="#ffffff", pants="#33415c")
            + "</g>"
        )
    if word == "certain":
        return (
            person(arms="both_up", shirt="#58b368")
            + '<circle cx="176" cy="70" r="16" fill="#58b368"/><path d="M168 70 l6 6 11 -13" stroke="#ffffff" stroke-width="4" fill="none"/>'
        )
    if word == "correct":
        return '<circle cx="120" cy="104" r="42" fill="#58b368"/><path d="M98 104 l16 18 30 -36" stroke="#ffffff" stroke-width="11" fill="none" stroke-linecap="round"/>'
    if word == "fact":
        return '<path d="M92 84 L148 84 L142 134 L98 134 Z" fill="#f7e3b0" stroke="#c9b489" stroke-width="3"/><rect x="104" y="76" width="32" height="14" fill="#8a5a33"/><path d="M110 108 l7 7 13 -15" stroke="#58b368" stroke-width="5" fill="none"/>'
    if word == "result":
        return '<path d="M120 56 L120 140" stroke="#333" stroke-width="6"/>' + "".join(
            f'<rect x="{120 + (i % 2) * 16}" y="{60 + (i // 2) * 16}" width="16" height="16" fill="{"#222" if (i % 2 == 0) == ((i // 2) % 2 == 0) else "#ffffff"}"/>'
            for i in range(8)
        )
    if word == "seat":
        return "".join(
            f'<g transform="translate({dx},0)"><rect x="92" y="84" width="26" height="34" rx="8" fill="#c0392b"/><rect x="88" y="114" width="34" height="18" rx="6" fill="#a93226"/></g>'
            for dx in (-44, 0, 44)
        )
    if word == "task":
        return '<rect x="92" y="66" width="56" height="72" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="108" y="58" width="24" height="16" rx="5" fill="#8a5a33"/><path d="M104 92 H136 M104 108 H136 M104 124 H128" stroke="#9db4c0" stroke-width="4"/><path d="M132 118 L152 138" stroke="#ffb703" stroke-width="7" stroke-linecap="round"/>'
    if word == "truth":
        return prop("scales", "#ffd93d")
    if word == "degree":
        return '<path d="M96 78 L120 60 L144 78 L120 92 Z" fill="#33415c"/><path d="M120 92 L120 104" stroke="#ffd93d" stroke-width="4"/><circle cx="120" cy="108" r="5" fill="#ffd93d"/><path d="M104 116 Q120 108 136 116 L132 132 Q120 138 108 132 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/>'
    if word == "grade":
        return '<rect x="92" y="64" width="56" height="72" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><text x="120" y="112" font-size="34" font-weight="bold" fill="#e63946" text-anchor="middle" font-family="Arial, sans-serif">A+</text><path d="M104 84 H136" stroke="#9db4c0" stroke-width="4"/>'
    if word == "score":
        return '<rect x="72" y="68" width="96" height="52" rx="8" fill="#33415c"/><text x="120" y="104" font-size="30" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">100</text><circle cx="84" cy="80" r="4" fill="#e63946"/><circle cx="156" cy="80" r="4" fill="#58b368"/>'
    if word == "training":
        return (
            '<path d="M36 142 H204" stroke="#c0392b" stroke-width="10"/>'
            '<path d="M36 154 H204" stroke="#c0392b" stroke-width="10"/>'
            + '<g transform="rotate(-13 120 110)">'
            + person(arms="point", shirt="#e63946", pants="#ffffff")
            + "</g>"
            + '<polygon points="176,126 186,146 166,146" fill="#ff8c42"/><polygon points="196,126 206,146 186,146" fill="#ff8c42"/>'
        )
    if word == "audience":
        return (
            '<g transform="translate(-54,16) scale(0.82)">'
            + person(arms="wave", shirt="#e63946")
            + '</g><g transform="translate(0,8) scale(0.88)">'
            + person(arms="wave", shirt="#4a90d9")
            + '</g><g transform="translate(54,16) scale(0.82)">'
            + person(arms="wave", shirt="#58b368")
            + "</g>"
        )
    if word == "scene":
        return '<rect x="72" y="56" width="96" height="76" rx="6" fill="#2b2118"/><ellipse cx="120" cy="100" rx="34" ry="22" fill="#aee2ff"/><path d="M72 56 L92 132 M168 56 L148 132" stroke="#c9184a" stroke-width="14"/>'
    if word == "news":
        return (
            obj("tv")
            + '<rect x="76" y="68" width="34" height="44" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M76 80 H110" stroke="#e63946" stroke-width="4"/>'
        )
    if word == "voice":
        return '<circle cx="96" cy="104" r="26" fill="#ffcf9f"/><path d="M84 92 Q88 74 104 74 Q118 76 116 92 Q104 84 94 88 Z" fill="#5a3a22"/><circle cx="92" cy="100" r="3" fill="#333"/><path d="M136 84 Q152 104 136 124 M156 72 Q182 104 156 136" stroke="#4a90d9" stroke-width="6" fill="none"/>'
    if word == "custom":
        return '<path d="M72 116 L120 76 L168 116" stroke="#8a3324" stroke-width="10" fill="none"/><path d="M84 122 Q120 104 156 122" stroke="#a5522f" stroke-width="8" fill="none"/><path d="M92 122 V140 M120 114 V140 M148 122 V140" stroke="#8a5a33" stroke-width="6"/><rect x="64" y="140" width="112" height="8" fill="#8a5a33"/>'
    if word == "festival":
        return (
            '<circle cx="120" cy="96" r="42" fill="none" stroke="#33415c" stroke-width="6"/>'
            + "".join(
                f'<path d="M120 96 L{120 + 42 * __import__("math").cos(i * 1.047):.0f} {96 + 42 * __import__("math").sin(i * 1.047):.0f}" stroke="#33415c" stroke-width="4"/><circle cx="{120 + 42 * __import__("math").cos(i * 1.047):.0f}" cy="{96 + 42 * __import__("math").sin(i * 1.047):.0f}" r="9" fill="{["#e63946", "#ffb703", "#58b368", "#4a90d9", "#b388ff", "#ff8fab"][i]}"/>'
                for i in range(6)
            )
            + '<path d="M120 138 L112 162 M120 138 L128 162" stroke="#33415c" stroke-width="6"/>'
        )
    if word == "freedom":
        return (
            animal("bird")
            + '<path d="M120 150 L96 150 L106 132 L132 132 L142 150" fill="none" stroke="#8a5a33" stroke-width="5"/>'
        )
    if word == "society":
        return (
            building(52, 84, 44, 64, "#7fb3d5")
            + building(148, 84, 44, 64, "#ffb703")
            + person(arms="wave", shirt="#e63946")
            + person(arms="wave", shirt="#58b368")
        )
    if word == "information":
        return '<circle cx="120" cy="104" r="38" fill="#4a90d9"/><text x="120" y="120" font-size="44" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">i</text><path d="M120 142 L120 156 M104 158 H136" stroke="#33415c" stroke-width="6"/>'
    if word == "population":
        return "".join(
            f'<circle cx="{72 + i * 24}" cy="{88 + (i // 4) * 34}" r="9" fill="#ffcf9f"/><path d="M{64 + i * 24} {106 + (i // 4) * 34} Q{72 + i * 24} {94 + (i // 4) * 34} {80 + i * 24} {106 + (i // 4) * 34}" fill="#4a90d9"/>'
            for i in range(12)
        )
    if word == "progress":
        return '<path d="M72 140 L100 140 L100 116 L128 116 L128 92 L156 92 L156 68 L176 68" fill="none" stroke="#58b368" stroke-width="12"/><path d="M176 68 L160 60 M176 68 L168 82" stroke="#58b368" stroke-width="6"/>'
    if word == "report":
        return '<rect x="88" y="64" width="64" height="76" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 88 H136 M104 102 H136" stroke="#9db4c0" stroke-width="4"/><path d="M104 126 L116 112 L128 120 L140 104" stroke="#e63946" stroke-width="4" fill="none"/>'
    if word == "argument":
        return (
            '<g transform="translate(-40,14)">'
            + person(arms="point", shirt="#e63946")
            + '</g><g transform="translate(40,14) scale(-1,1) translate(-240,0)">'
            + person(arms="point", shirt="#4a90d9")
            + '</g><circle cx="120" cy="56" r="13" fill="#ffd93d"/><path d="M114 52 L126 60" stroke="#333" stroke-width="3"/>'
        )
    if word == "discussion":
        return (
            '<ellipse cx="120" cy="126" rx="46" ry="16" fill="#8a5a33"/><g transform="translate(-52,8) scale(0.8)">'
            + person(arms="hold", shirt="#58b368")
            + '</g><g transform="translate(52,8) scale(0.8)">'
            + person(arms="hold", shirt="#ffb703")
            + "</g>"
        )
    if word == "language":
        return '<path d="M76 72 H164 V116 H116 L92 138 L92 116 H76 Z" fill="#ffffff" stroke="#4a90d9" stroke-width="4"/><text x="120" y="104" font-size="24" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">ABC</text>'
    if word == "opinion":
        return (
            person(arms="point", shirt="#b388ff")
            + '<ellipse cx="172" cy="64" rx="26" ry="18" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><path d="M162 78 L156 92 L170 82" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><circle cx="164" cy="62" r="3" fill="#333"/><circle cx="176" cy="62" r="3" fill="#333"/><path d="M162 70 Q168 74 174 70" stroke="#333" stroke-width="3" fill="none"/>'
        )
    if word == "topic":
        return '<path d="M120 56 V148" stroke="#8a5a33" stroke-width="8"/><path d="M120 64 L168 76 L120 92 Z" fill="#e63946"/><path d="M120 96 L164 108 L120 124 Z" fill="#4a90d9"/>'
    if word == "meaning":
        return (
            obj("book")
            + '<circle cx="172" cy="64" r="17" fill="#ffd93d"/><path d="M172 52 V64 M162 58 L168 66 M182 58 L176 66" stroke="#d9a400" stroke-width="4"/>'
        )
    if word == "sleep":
        return (
            '<g transform="translate(-36,-24) scale(1.35)">'
            '<rect x="56" y="112" width="128" height="18" rx="8" fill="#8a5a33"/>'
            '<rect x="88" y="98" width="72" height="20" rx="9" fill="#ffffff"/>'
            '<path d="M88 108 Q120 96 160 108 L160 118 Q120 128 88 118 Z" fill="#7fb3d5"/>'
            '<circle cx="102" cy="102" r="13" fill="#ffcf9f"/>'
            '<path d="M94 98 Q102 88 112 94" stroke="#5a3a22" stroke-width="4" fill="none"/>'
            '<text x="158" y="84" font-size="24" font-weight="bold" fill="#4a90d9" font-family="Arial, sans-serif">Z</text>'
            '<text x="176" y="64" font-size="30" font-weight="bold" fill="#4a90d9" font-family="Arial, sans-serif">z</text>'
            '<circle cx="196" cy="36" r="13" fill="#f4f1de"/><circle cx="190" cy="32" r="10" fill="#14213d"/>'
            "</g>"
        )
    if word == "plate":
        return (
            '<circle cx="120" cy="104" r="46" fill="#ffffff" stroke="#d7dee8" stroke-width="4"/>'
            '<circle cx="120" cy="104" r="33" fill="#eef3f8"/>'
            '<path d="M60 72 L56 124 M68 72 L66 124 M76 72 L76 124" stroke="#9db4c0" stroke-width="5" stroke-linecap="round"/>'
            '<path d="M164 72 Q178 104 168 128" stroke="#9db4c0" stroke-width="7" fill="none"/>'
        )
    if word == "eat":
        return person(arms="hold", shirt="#ffb703") + food("hamburger")
    if word == "walk":
        return (
            '<path d="M56 148 H184" stroke="#9db4c0" stroke-width="6"/><path d="M70 136 L92 136 M120 136 L142 136" stroke="#7d8a99" stroke-width="4"/>'
            + person(arms="down", shirt="#58b368")
        )
    if word == "see":
        return '<ellipse cx="104" cy="96" rx="34" ry="22" fill="#ffffff" stroke="#d7a08a" stroke-width="4"/><circle cx="104" cy="96" r="13" fill="#5b3a29"/><circle cx="104" cy="96" r="6" fill="#191410"/><circle cx="108" cy="92" r="2.4" fill="#ffffff"/><path d="M140 118 L164 140" stroke="#ffcf9f" stroke-width="10" stroke-linecap="round"/>'
    if word == "huddle":
        return (
            '<g transform="translate(-46,20) scale(0.8)">'
            + person(arms="hold", shirt="#e63946")
            + "</g>"
            '<g transform="translate(0,10) scale(0.85)">'
            + person(arms="hold", shirt="#4a90d9")
            + "</g>"
            '<g transform="translate(46,20) scale(0.8)">'
            + person(arms="hold", shirt="#58b368")
            + "</g>"
        )
    if word == "waddle":
        return (
            '<g transform="translate(-24,6)">'
            + animal("penguin")
            + '</g><path d="M150 138 Q172 146 196 138 M158 152 Q180 160 202 152" stroke="#33415c" stroke-width="5" fill="none"/>'
        )
    if word == "sleep":
        return (
            '<rect x="44" y="114" width="152" height="18" rx="8" fill="#8a5a33"/>'
            '<rect x="54" y="98" width="76" height="20" rx="9" fill="#ffffff"/>'
            '<path d="M54 110 Q92 96 130 110 L130 118 Q92 128 54 118 Z" fill="#7fb3d5"/>'
            '<circle cx="146" cy="102" r="15" fill="#ffcf9f"/><circle cx="146" cy="102" r="15" fill="none" stroke="#d9a06b" stroke-width="3"/>'
            '<text x="172" y="92" font-size="24" font-weight="bold" fill="#4a90d9" font-family="Arial, sans-serif">Z</text>'
            '<text x="192" y="68" font-size="30" font-weight="bold" fill="#4a90d9" font-family="Arial, sans-serif">z</text>'
        )
    if word == "easily":
        return '<path d="M64 60 Q120 150 176 72" stroke="#58b368" stroke-width="14" fill="none" stroke-linecap="round"/><circle cx="168" cy="88" r="15" fill="#ffd93d"/><path d="M162 84 Q168 80 174 84" stroke="#333" stroke-width="3" fill="none"/><path d="M56 142 Q120 154 184 142" stroke="#9db4c0" stroke-width="4" fill="none"/>'
    if word == "awful":
        return '<ellipse cx="120" cy="64" rx="40" ry="18" fill="#5d6b7a"/><path d="M92 76 L84 94 M120 80 L116 98 M148 76 L156 94" stroke="#5d6b7a" stroke-width="5"/><path d="M104 108 L136 108 L132 140 L108 140 Z" fill="#b3543f"/><path d="M108 122 L132 122" stroke="#5a2418" stroke-width="4"/>'
    if word == "realnew":
        return '<circle cx="112" cy="106" r="32" fill="#e63946"/><path d="M112 78 Q124 62 142 66 Q134 84 120 88" fill="#58b368"/><ellipse cx="100" cy="96" rx="12" ry="7" fill="#ffffff" opacity="0.6" transform="rotate(-24 100 96)"/><circle cx="168" cy="72" r="17" fill="#58b368"/><path d="M160 72 l6 6 11 -13" stroke="#ffffff" stroke-width="4" fill="none"/>'
    if word == "silent":
        return (
            face_expr("happy")
            + '<path d="M104 116 L136 116" stroke="#b55242" stroke-width="6" stroke-linecap="round"/><path d="M84 62 Q80 74 88 82 M156 62 Q160 74 152 82" stroke="#33415c" stroke-width="4" fill="none"/>'
        )
    if word == "quietly":
        return (
            person(arms="hold", shirt="#7fb3d5")
            + '<path d="M110 84 L130 84" stroke="#b55242" stroke-width="5" stroke-linecap="round"/>'
        )
    if word == "anxious":
        return (
            person(arms="hold", shirt="#ffb703")
            + '<path d="M108 84 Q120 76 132 84" stroke="#33415c" stroke-width="4" fill="none"/><circle cx="104" cy="64" r="4" fill="#4a90d9"/><circle cx="136" cy="64" r="4" fill="#4a90d9"/>'
        )
    if word == "nervous":
        return (
            person(arms="down", shirt="#58b368")
            + '<path d="M84 70 Q80 82 88 88 M156 70 Q160 82 152 88" stroke="#33415c" stroke-width="5" fill="none"/><circle cx="172" cy="96" r="5" fill="#4a90d9"/><circle cx="68" cy="96" r="5" fill="#4a90d9"/>'
        )
    if word == "worried":
        return (
            person(arms="hold", shirt="#b388ff")
            + '<circle cx="168" cy="64" r="20" fill="#ffffff" stroke="#4a90d9" stroke-width="4"/><text x="168" y="72" font-size="24" font-weight="bold" fill="#4a90d9" text-anchor="middle" font-family="Arial, sans-serif">?</text><path d="M156 80 L146 92" stroke="#4a90d9" stroke-width="4"/>'
        )
    if word == "suddenly":
        return (
            face_expr("surprised")
            + '<path d="M120 16 L106 44 L122 44 L102 74 L144 40 L126 40 L140 16 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="2"/>'
        )
    if word == "alreadycheck":
        return '<rect x="84" y="64" width="72" height="76" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 112 L118 124 L140 96" stroke="#58b368" stroke-width="9" fill="none" stroke-linecap="round"/>'
    if word == "difficulty":
        return '<path d="M56 152 L104 60 L150 112 L186 72 L186 152 Z" fill="#8a939e"/><path d="M104 60 L118 84 L90 86 Z" fill="#ffffff"/><circle cx="128" cy="104" r="11" fill="#ffcf9f"/><path d="M128 104 L140 124 L132 140 M128 104 L114 118 L100 112" stroke="#33415c" stroke-width="6" fill="none"/>'
    if word == "effort":
        return '<circle cx="150" cy="106" r="32" fill="#9db4c0"/><path d="M126 92 Q150 80 172 96" stroke="#7d8a99" stroke-width="5" fill="none"/><path d="M76 150 L120 108" stroke="#33415c" stroke-width="10"/><circle cx="88" cy="84" r="14" fill="#ffcf9f"/><path d="M88 84 L118 104" stroke="#e63946" stroke-width="9" stroke-linecap="round"/>'
    if word == "equipment":
        return '<rect x="76" y="96" width="88" height="44" rx="8" fill="#c0392b"/><path d="M104 96 Q120 74 136 96" fill="none" stroke="#6e4525" stroke-width="7"/><rect x="112" y="110" width="16" height="12" fill="#ffd93d"/><path d="M92 84 L104 96 M148 84 L136 96" stroke="#5b6470" stroke-width="5"/>'
    if word == "model":
        return '<rect x="88" y="112" width="28" height="28" fill="#e63946"/><rect x="116" y="112" width="28" height="28" fill="#4a90d9"/><rect x="102" y="84" width="28" height="28" fill="#58b368"/><polygon points="120,60 134,84 106,84" fill="#ffd93d"/>'
    if word == "pattern":
        return (
            "".join(
                f'<polygon points="{64 + i * 22},92 {76 + i * 22},76 {88 + i * 22},92 {76 + i * 22},108" fill="{["#e63946", "#4a90d9", "#58b368"][i % 3]}"/>'
                for i in range(5)
            )
            + '<path d="M56 128 H184" stroke="#33415c" stroke-width="4"/>'
        )
    if word == "pollution":
        return (
            place("factory")
            + '<ellipse cx="96" cy="56" rx="34" ry="16" fill="#5d6b7a" opacity="0.85"/><ellipse cx="150" cy="46" rx="28" ry="13" fill="#748394" opacity="0.8"/>'
        )
    if word == "organization":
        return '<rect x="96" y="52" width="48" height="24" rx="5" fill="#4a90d9"/><rect x="68" y="100" width="36" height="22" rx="5" fill="#58b368"/><rect x="104" y="100" width="36" height="22" rx="5" fill="#ffb703"/><rect x="140" y="100" width="36" height="22" rx="5" fill="#ef476f"/><path d="M120 76 V88 M86 88 H158 M86 88 V100 M122 88 V100 M158 88 V100" stroke="#33415c" stroke-width="4"/>'
    if word == "list":
        return (
            '<rect x="92" y="60" width="56" height="80" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
            + "".join(
                f'<path d="M104 {84 + i * 16} l5 5 9 -11" stroke="#58b368" stroke-width="3.5" fill="none"/><path d="M124 {82 + i * 16} H140" stroke="#9db4c0" stroke-width="4"/>'
                for i in range(3)
            )
        )
    if word == "date":
        return '<rect x="84" y="60" width="72" height="80" rx="8" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="84" y="60" width="72" height="20" rx="8" fill="#e63946"/><circle cx="128" cy="116" r="15" fill="none" stroke="#e63946" stroke-width="4"/><text x="128" y="122" font-size="18" font-weight="bold" fill="#e63946" text-anchor="middle" font-family="Arial, sans-serif">9</text>'
    if word == "position":
        return '<path d="M76 72 L164 72 L164 128 L76 128 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/><path d="M104 72 V128 M136 72 V128 M76 100 H164" stroke="#d7dee8" stroke-width="4"/><path d="M136 84 Q148 72 148 88 Q148 102 136 114 Q124 102 124 88 Q124 72 136 84 Z" fill="#e63946"/><circle cx="136" cy="90" r="5" fill="#ffffff"/>'
    if word == "region":
        return '<path d="M76 72 L164 72 L164 128 L76 128 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 84 L136 84 L144 104 L128 124 L100 118 L92 98 Z" fill="#ffb703" opacity="0.75"/>'
    if word == "project":
        return '<path d="M88 64 L152 64 L146 136 L94 136 Z" fill="#dff3ff" stroke="#9db4c0" stroke-width="3"/><path d="M102 88 H138 M102 104 H138 M102 120 H126" stroke="#4a90d9" stroke-width="4"/><path d="M142 118 L162 138" stroke="#ffb703" stroke-width="7" stroke-linecap="round"/>'
    if word == "survey":
        return '<rect x="92" y="64" width="56" height="72" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 86 H136 M104 102 H136 M104 118 H128" stroke="#9db4c0" stroke-width="4"/><circle cx="156" cy="84" r="13" fill="none" stroke="#33415c" stroke-width="5"/><path d="M166 94 L182 114" stroke="#33415c" stroke-width="7" stroke-linecap="round"/>'
    if word == "support":
        return '<path d="M84 132 Q120 108 156 132" stroke="#ffcf9f" stroke-width="13" fill="none" stroke-linecap="round"/><path d="M120 118 C96 98 92 84 104 74 C114 66 120 76 120 82 C120 76 126 66 136 74 C148 84 144 98 120 118 Z" fill="#e63946"/>'
    if word == "trouble":
        return (
            person(arms="down", shirt="#5d6b7a")
            + '<ellipse cx="120" cy="52" rx="44" ry="18" fill="#5d6b7a"/><path d="M96 68 L90 84 M120 70 L116 88 M144 68 L150 84" stroke="#4a90d9" stroke-width="4"/>'
        )
    if word == "vacation":
        return '<path d="M92 92 L148 92 L140 128 L100 128 Z" fill="#ef476f"/><path d="M120 92 L120 128" stroke="#c9184a" stroke-width="4"/><ellipse cx="120" cy="148" rx="52" ry="12" fill="#f7e3b0"/><circle cx="76" cy="128" r="13" fill="#ffb703"/><path d="M104 128 Q120 118 136 128" stroke="#d9a400" stroke-width="4" fill="none"/>'
    if word == "tour":
        return '<rect x="88" y="88" width="64" height="48" rx="10" fill="#a9714b"/><path d="M104 88 Q120 68 136 88" fill="none" stroke="#6e4525" stroke-width="6"/><circle cx="104" cy="104" r="7" fill="#e63946"/><rect x="122" y="104" width="18" height="14" fill="#4a90d9"/>'
    if word == "training":
        return (
            '<path d="M36 142 H204" stroke="#c0392b" stroke-width="10"/><path d="M36 154 H204" stroke="#c0392b" stroke-width="10"/>'
            + '<g transform="rotate(-13 120 110)">'
            + person(arms="point", shirt="#e63946", pants="#ffffff")
            + "</g>"
            + '<polygon points="176,126 186,146 166,146" fill="#ff8c42"/><polygon points="196,126 206,146 186,146" fill="#ff8c42"/>'
        )
    if word == "finally":
        return (
            '<path d="M120 52 L120 140" stroke="#333" stroke-width="6"/>'
            + "".join(
                f'<rect x="{120 + (i % 2) * 16}" y="{60 + (i // 2) * 16}" width="16" height="16" fill="{"#222" if (i % 2 == 0) == ((i // 2) % 2 == 0) else "#ffffff"}"/>'
                for i in range(8)
            )
            + '<circle cx="168" cy="88" r="14" fill="#ffcf9f"/><path d="M160 80 Q168 72 176 80" stroke="#5a3a22" stroke-width="4" fill="none"/>'
        )
    if word == "active":
        return (
            person(arms="both_up", shirt="#58b368")
            + '<circle cx="176" cy="120" r="16" fill="#ffffff" stroke="#333" stroke-width="3"/><path d="M176 104 L176 136 M160 120 H192" stroke="#333" stroke-width="3"/>'
        )
    if word == "audience":
        return (
            '<g transform="translate(-54,16) scale(0.82)">'
            + person(arms="wave", shirt="#e63946")
            + '</g><g transform="translate(0,8) scale(0.88)">'
            + person(arms="wave", shirt="#4a90d9")
            + '</g><g transform="translate(54,16) scale(0.82)">'
            + person(arms="wave", shirt="#58b368")
            + "</g>"
        )
    if word == "popular":
        return (
            '<path d="M120 52 L132 88 L170 90 L140 116 L150 152 L120 130 L90 152 L100 116 L70 90 L108 88 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/>'
            + "".join(
                f'<circle cx="{72 + i * 24}" cy="158" r="9" fill="#ffcf9f"/>'
                for i in range(6)
            )
        )
    if word == "nation":
        return (
            building(76, 68, 88, 72, "#eef3f8")
            + '<path d="M120 68 L120 44" stroke="#333" stroke-width="4"/><polygon points="120,44 142,52 120,62" fill="#e63946"/>'
        )
    if word == "environment":
        return '<circle cx="120" cy="102" r="38" fill="#4a90d9"/><path d="M94 86 Q112 74 128 86 Q118 98 102 96 Q90 98 94 86 Z" fill="#58b368"/><path d="M128 116 Q144 106 156 118 Q146 132 128 128 Z" fill="#58b368"/><path d="M150 76 Q166 64 176 76 Q164 88 150 84 Z" fill="#7ec850"/>'
    if word == "experiment":
        return '<path d="M108 60 H132 M114 60 V92 L92 130 Q90 140 102 140 L138 140 Q150 140 148 130 L126 92 V60" fill="none" stroke="#4a90d9" stroke-width="5"/><path d="M102 122 Q120 112 138 122 L142 134 Q120 142 98 134 Z" fill="#58b368"/><circle cx="114" cy="108" r="4" fill="#ffffff"/><circle cx="128" cy="114" r="3" fill="#ffffff"/>'
    if word == "ability":
        return (
            '<circle cx="120" cy="96" r="34" fill="#ffcf9f"/><path d="M94 86 Q100 62 120 62 Q140 62 146 86 Q132 74 120 76 Q108 74 94 86 Z" fill="#5a3a22"/><circle cx="109" cy="94" r="3.4" fill="#333"/><circle cx="131" cy="94" r="3.4" fill="#333"/><path d="M112 112 Q120 118 128 112" stroke="#b55242" stroke-width="3" fill="none"/><g transform="translate(38,-6) scale(0.5)">'
            + prop("gear", "#9db4c0")
            + "</g>"
        )
    if word == "article":
        return '<path d="M88 64 L152 64 L146 140 L94 140 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="98" y="74" width="44" height="26" fill="#aee2ff"/><path d="M98 112 H142 M98 124 H142 M98 136 H128" stroke="#9db4c0" stroke-width="4"/>'
    if word == "chapter":
        return (
            obj("thickbook")
            + '<path d="M132 78 L142 78 L142 112 L132 104 Z" fill="#e63946"/>'
        )
    if word == "education":
        return (
            obj("thickbook")
            + '<path d="M96 70 L120 52 L144 70 L120 84 Z" fill="#33415c"/><path d="M120 84 L120 96" stroke="#ffd93d" stroke-width="4"/><circle cx="120" cy="100" r="5" fill="#ffd93d"/>'
        )
    if word == "essay":
        return (
            '<rect x="84" y="64" width="56" height="76" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M96 84 H128 M96 100 H128 M96 116 H120" stroke="#9db4c0" stroke-width="4"/>'
            + obj("pencil")
        )
    if word == "grammar":
        return (
            obj("thickbook")
            + '<circle cx="156" cy="84" r="15" fill="#58b368"/><path d="M148 84 l6 6 11 -13" stroke="#ffffff" stroke-width="4" fill="none"/>'
        )
    if word == "homework":
        return (
            obj("thickbook")
            + '<g transform="translate(52,-18) scale(0.62)">'
            + obj("clock")
            + "</g>"
        )
    if word == "knowledge":
        return (
            '<path d="M84 108 Q72 78 98 66 Q106 50 126 60 Q148 48 158 70 Q176 82 164 106 Q168 130 140 134 Q132 148 112 140 Q88 138 84 108 Z" fill="#ff8fab" stroke="#d6336c" stroke-width="3"/><path d="M98 84 Q112 76 124 86 M104 108 Q120 98 134 108" stroke="#d6336c" stroke-width="3.5" fill="none"/><g transform="translate(24,10) scale(0.55)">'
            + obj("book")
            + "</g>"
        )
    if word == "literature":
        return (
            '<g transform="translate(-30,8)">'
            + obj("thickbook")
            + '</g><path d="M120 138 Q128 82 184 52 Q200 78 168 112 Q144 136 120 138 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/>'
        )
    if word == "magazine":
        return '<rect x="88" y="72" width="44" height="60" rx="4" fill="#ef476f" transform="rotate(-8 110 102)"/><rect x="106" y="66" width="44" height="60" rx="4" fill="#4a90d9" transform="rotate(6 128 96)"/><circle cx="122" cy="92" r="10" fill="#ffd93d"/>'
    if word == "page1":
        return '<rect x="88" y="56" width="64" height="88" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><text x="120" y="118" font-size="52" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">1</text>'
    if word == "passage":
        return '<rect x="68" y="76" width="104" height="52" rx="24" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/><path d="M84 96 H156 M84 112 H148" stroke="#b8a99a" stroke-width="4"/>'
    if word == "review":
        return (
            obj("book")
            + '<circle cx="162" cy="76" r="16" fill="none" stroke="#33415c" stroke-width="5"/><path d="M174 88 L192 108" stroke="#33415c" stroke-width="7" stroke-linecap="round"/>'
        )
    if word == "textpage":
        return '<rect x="88" y="60" width="64" height="80" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="88" y="60" width="64" height="16" fill="#33415c"/><path d="M98 88 H142 M98 102 H142 M98 116 H132" stroke="#9db4c0" stroke-width="4"/>'
    if word == "university":
        return '<path d="M96 76 L120 58 L144 76 L120 90 Z" fill="#33415c"/><path d="M120 90 L120 102" stroke="#ffd93d" stroke-width="4"/><circle cx="120" cy="106" r="5" fill="#ffd93d"/><path d="M96 116 Q120 106 144 116 L140 132 Q120 140 100 132 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/>'
    if word == "belief":
        return '<path d="M104 132 Q96 104 108 92 L120 84 L132 92 Q144 104 136 132 Z" fill="#ffcf9f" stroke="#d9a06b" stroke-width="3"/><path d="M120 84 L120 62" stroke="#d9a06b" stroke-width="4"/><path d="M120 62 l3 8 8 1 -6 6 1 8 -7 -4 -6 4 1 -8 -6 -6 8 -1 Z" fill="#ffd93d"/>'
    if word == "feeling":
        return (
            face_expr("happy")
            + '<path d="M170 58 l2.5 6 6 .7 -4.5 4 1.2 6 -5.2 -3 -5.2 3 1.2 -6 -4.5 -4 6 -.7 Z" fill="#e63946"/>'
        )
    if word == "friendly":
        return (
            '<g transform="translate(-38,16) scale(0.85)">'
            + person(arms="point", shirt="#e63946")
            + '</g><g transform="translate(38,16) scale(0.85)">'
            + person(arms="point", shirt="#4a90d9")
            + '</g><circle cx="120" cy="92" r="6" fill="#ffd93d"/>'
        )
    if word == "gentle":
        return (
            '<g transform="translate(-52,14) scale(0.9)">'
            + animal("sheep")
            + '</g><path d="M138 104 Q158 96 168 108" stroke="#ffcf9f" stroke-width="11" fill="none" stroke-linecap="round"/><g transform="translate(38,4) scale(0.92)">'
            + person(arms="hold", shirt="#ff8fab")
            + "</g>"
        )
    if word == "glad":
        return (
            person(arms="both_up", shirt="#58b368")
            + '<path d="M60 60 l3 8 8 1 -6 6 1 8 -6 -3 -6 3 1 -8 -6 -6 8 -1 Z" fill="#ffd93d"/>'
        )
    if word == "manner":
        return (
            '<g transform="rotate(10 120 105)">'
            + person(arms="down", shirt="#7b6fd6")
            + '</g><ellipse cx="172" cy="118" rx="26" ry="9" fill="#ffd93d"/><rect x="156" y="96" width="32" height="24" rx="7" fill="#ffd93d"/><path d="M148 112 Q160 104 172 112" stroke="#d9a400" stroke-width="4" fill="none"/>'
        )
    if word == "medicine":
        return '<rect x="104" y="72" width="32" height="64" rx="10" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="104" y="64" width="32" height="14" rx="5" fill="#e63946"/><path d="M120 92 V116 M108 104 H132" stroke="#e63946" stroke-width="7"/><circle cx="96" cy="128" r="8" fill="#4a90d9"/><circle cx="144" cy="132" r="8" fill="#ffb703"/>'
    if word == "mood":
        return "".join(
            f'<g transform="translate({dx},0)">{face_expr(m)}</g>'
            for dx, m in [(-56, "happy"), (0, "sad"), (56, "surprised")]
        )
    if word == "pleasant":
        return '<circle cx="120" cy="100" r="34" fill="#ffd93d"/><circle cx="108" cy="94" r="4" fill="#333"/><circle cx="132" cy="94" r="4" fill="#333"/><path d="M106 112 Q120 124 134 112" stroke="#b55242" stroke-width="4" fill="none"/><path d="M92 84 L148 84 L144 96 L96 96 Z" fill="#33415c"/>'
    if word == "polite":
        return (
            '<g transform="rotate(16 120 105)">'
            + person(arms="down", shirt="#ffffff", pants="#33415c")
            + "</g>"
        )
    if word == "certain":
        return (
            person(arms="both_up", shirt="#58b368")
            + '<circle cx="176" cy="70" r="16" fill="#58b368"/><path d="M168 70 l6 6 11 -13" stroke="#ffffff" stroke-width="4" fill="none"/>'
        )
    if word == "correct":
        return '<circle cx="120" cy="104" r="42" fill="#58b368"/><path d="M98 104 l16 18 30 -36" stroke="#ffffff" stroke-width="11" fill="none" stroke-linecap="round"/>'
    if word == "fact":
        return '<path d="M92 84 L148 84 L142 134 L98 134 Z" fill="#f7e3b0" stroke="#c9b489" stroke-width="3"/><rect x="104" y="76" width="32" height="14" fill="#8a5a33"/><path d="M110 108 l7 7 13 -15" stroke="#58b368" stroke-width="5" fill="none"/>'
    if word == "result":
        return '<path d="M120 56 L120 140" stroke="#333" stroke-width="6"/>' + "".join(
            f'<rect x="{120 + (i % 2) * 16}" y="{60 + (i // 2) * 16}" width="16" height="16" fill="{"#222" if (i % 2 == 0) == ((i // 2) % 2 == 0) else "#ffffff"}"/>'
            for i in range(8)
        )
    if word == "seat":
        return "".join(
            f'<g transform="translate({dx},0)"><rect x="92" y="84" width="26" height="34" rx="8" fill="#c0392b"/><rect x="88" y="114" width="34" height="18" rx="6" fill="#a93226"/></g>'
            for dx in (-44, 0, 44)
        )
    if word == "task":
        return '<rect x="92" y="66" width="56" height="72" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><rect x="108" y="58" width="24" height="16" rx="5" fill="#8a5a33"/><path d="M104 92 H136 M104 108 H136 M104 124 H128" stroke="#9db4c0" stroke-width="4"/><path d="M132 118 L152 138" stroke="#ffb703" stroke-width="7" stroke-linecap="round"/>'
    if word == "truth":
        return prop("scales", "#ffd93d")
    if word == "degree":
        return '<path d="M96 76 L120 58 L144 76 L120 90 Z" fill="#33415c"/><path d="M120 90 L120 102" stroke="#ffd93d" stroke-width="4"/><circle cx="120" cy="106" r="5" fill="#ffd93d"/><path d="M96 116 Q120 106 144 116 L140 132 Q120 140 100 132 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/>'
    if word == "grade":
        return '<rect x="92" y="64" width="56" height="72" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><text x="120" y="112" font-size="34" font-weight="bold" fill="#e63946" text-anchor="middle" font-family="Arial, sans-serif">A+</text><path d="M104 84 H136" stroke="#9db4c0" stroke-width="4"/>'
    if word == "score":
        return '<rect x="72" y="68" width="96" height="52" rx="8" fill="#33415c"/><text x="120" y="104" font-size="30" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">100</text><circle cx="84" cy="80" r="4" fill="#e63946"/><circle cx="156" cy="80" r="4" fill="#58b368"/>'
    if word == "training":
        return (
            '<path d="M36 142 H204" stroke="#c0392b" stroke-width="10"/><path d="M36 154 H204" stroke="#c0392b" stroke-width="10"/>'
            + '<g transform="rotate(-13 120 110)">'
            + person(arms="point", shirt="#e63946", pants="#ffffff")
            + "</g>"
            + '<polygon points="176,126 186,146 166,146" fill="#ff8c42"/><polygon points="196,126 206,146 186,146" fill="#ff8c42"/>'
        )
    if word == "audience":
        return (
            '<g transform="translate(-54,16) scale(0.82)">'
            + person(arms="wave", shirt="#e63946")
            + '</g><g transform="translate(0,8) scale(0.88)">'
            + person(arms="wave", shirt="#4a90d9")
            + '</g><g transform="translate(54,16) scale(0.82)">'
            + person(arms="wave", shirt="#58b368")
            + "</g>"
        )
    if word == "scene":
        return '<rect x="72" y="56" width="96" height="76" rx="6" fill="#2b2118"/><ellipse cx="120" cy="100" rx="34" ry="22" fill="#aee2ff"/><path d="M72 56 L92 132 M168 56 L148 132" stroke="#c9184a" stroke-width="14"/>'
    if word == "news":
        return (
            obj("tv")
            + '<rect x="76" y="68" width="34" height="44" rx="4" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M76 80 H110" stroke="#e63946" stroke-width="4"/>'
        )
    if word == "voice":
        return '<circle cx="96" cy="104" r="26" fill="#ffcf9f"/><path d="M84 92 Q88 74 104 74 Q118 76 116 92 Q104 84 94 88 Z" fill="#5a3a22"/><circle cx="92" cy="100" r="3" fill="#333"/><path d="M136 84 Q152 104 136 124 M156 72 Q182 104 156 136" stroke="#4a90d9" stroke-width="6" fill="none"/>'
    if word == "custom":
        return '<path d="M72 116 L120 76 L168 116" stroke="#8a3324" stroke-width="10" fill="none"/><path d="M84 122 Q120 104 156 122" stroke="#a5522f" stroke-width="8" fill="none"/><path d="M92 122 V140 M120 114 V140 M148 122 V140" stroke="#8a5a33" stroke-width="6"/><rect x="64" y="140" width="112" height="8" fill="#8a5a33"/>'
    if word == "festival":
        return (
            '<circle cx="120" cy="96" r="42" fill="none" stroke="#33415c" stroke-width="6"/>'
            + "".join(
                f'<path d="M120 96 L{120 + 42 * __import__("math").cos(i * 1.047):.0f} {96 + 42 * __import__("math").sin(i * 1.047):.0f}" stroke="#33415c" stroke-width="4"/><circle cx="{120 + 42 * __import__("math").cos(i * 1.047):.0f}" cy="{96 + 42 * __import__("math").sin(i * 1.047):.0f}" r="9" fill="{["#e63946", "#ffb703", "#58b368", "#4a90d9", "#b388ff", "#ff8fab"][i]}"/>'
                for i in range(6)
            )
            + '<path d="M120 138 L112 162 M120 138 L128 162" stroke="#33415c" stroke-width="6"/>'
        )
    if word == "freedom":
        return (
            animal("bird")
            + '<path d="M120 150 L96 150 L106 132 L132 132 L142 150" fill="none" stroke="#8a5a33" stroke-width="5"/>'
        )
    if word == "society":
        return (
            building(52, 84, 44, 64, "#7fb3d5")
            + building(148, 84, 44, 64, "#ffb703")
            + person(arms="wave", shirt="#e63946")
            + person(arms="wave", shirt="#58b368")
        )
    if word == "information":
        return '<circle cx="120" cy="104" r="38" fill="#4a90d9"/><text x="120" y="120" font-size="44" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="Arial, sans-serif">i</text><path d="M120 142 L120 156 M104 158 H136" stroke="#33415c" stroke-width="6"/>'
    if word == "population":
        return "".join(
            f'<circle cx="{72 + i * 24}" cy="{88 + (i // 4) * 34}" r="9" fill="#ffcf9f"/><path d="M{64 + i * 24} {106 + (i // 4) * 34} Q{72 + i * 24} {94 + (i // 4) * 34} {80 + i * 24} {106 + (i // 4) * 34}" fill="#4a90d9"/>'
            for i in range(12)
        )
    if word == "progress":
        return '<path d="M72 140 L100 140 L100 116 L128 116 L128 92 L156 92 L156 68 L176 68" fill="none" stroke="#58b368" stroke-width="12"/><path d="M176 68 L160 60 M176 68 L168 82" stroke="#58b368" stroke-width="6"/>'
    if word == "report":
        return '<rect x="88" y="64" width="64" height="76" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 88 H136 M104 102 H136" stroke="#9db4c0" stroke-width="4"/><path d="M104 126 L116 112 L128 120 L140 104" stroke="#e63946" stroke-width="4" fill="none"/>'
    if word == "argument":
        return (
            '<g transform="translate(-40,14)">'
            + person(arms="point", shirt="#e63946")
            + '</g><g transform="translate(40,14) scale(-1,1) translate(-240,0)">'
            + person(arms="point", shirt="#4a90d9")
            + '</g><circle cx="120" cy="56" r="13" fill="#ffd93d"/><path d="M114 52 L126 60" stroke="#333" stroke-width="3"/>'
        )
    if word == "discussion":
        return (
            '<ellipse cx="120" cy="126" rx="46" ry="16" fill="#8a5a33"/><g transform="translate(-52,8) scale(0.8)">'
            + person(arms="hold", shirt="#58b368")
            + '</g><g transform="translate(52,8) scale(0.8)">'
            + person(arms="hold", shirt="#ffb703")
            + "</g>"
        )
    if word == "language":
        return '<path d="M76 72 H164 V116 H116 L92 138 L92 116 H76 Z" fill="#ffffff" stroke="#4a90d9" stroke-width="4"/><text x="120" y="104" font-size="24" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">ABC</text>'
    if word == "opinion":
        return (
            person(arms="point", shirt="#b388ff")
            + '<ellipse cx="172" cy="64" rx="26" ry="18" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><path d="M162 78 L156 92 L170 82" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><circle cx="164" cy="62" r="3" fill="#333"/><circle cx="176" cy="62" r="3" fill="#333"/><path d="M162 70 Q168 74 174 70" stroke="#333" stroke-width="3" fill="none"/>'
        )
    if word == "topic":
        return '<path d="M120 56 V148" stroke="#8a5a33" stroke-width="8"/><path d="M120 64 L168 76 L120 92 Z" fill="#e63946"/><path d="M120 96 L164 108 L120 124 Z" fill="#4a90d9"/>'
    if word == "mother":
        return (
            '<g transform="translate(-44,10) scale(0.88)">'
            + person(hair_style="bun", shirt="#ef476f", arms="hold")
            + '</g><g transform="translate(36,34) scale(0.62)">'
            + person(shirt="#ffd93d", bow=True)
            + "</g>"
        )
    if word == "father":
        return (
            '<g transform="translate(-44,10) scale(0.88)">'
            + person(glasses=True, shirt="#4a90d9", arms="hold")
            + '</g><g transform="translate(36,34) scale(0.62)">'
            + person(shirt="#58b368", hat="cap_red")
            + "</g>"
        )
    if word == "sister":
        return (
            '<g transform="translate(-40,14) scale(0.8)">'
            + person(hair_style="long", shirt="#ff8fab")
            + '</g><g transform="translate(40,14) scale(0.8)">'
            + person(hair_style="long", shirt="#b388ff", bow=True)
            + "</g>"
        )
    if word == "brother":
        return (
            '<g transform="translate(-40,14) scale(0.8)">'
            + person(shirt="#58b368", hat="cap_red")
            + '</g><g transform="translate(40,22) scale(0.7)">'
            + person(shirt="#ffb703")
            + "</g>"
        )
    if word == "son":
        return (
            '<g transform="translate(-44,10) scale(0.88)">'
            + person(glasses=True, shirt="#33415c", arms="hold")
            + '</g><g transform="translate(38,36) scale(0.6)">'
            + person(shirt="#ffd93d")
            + "</g>"
        )
    if word == "daughter":
        return (
            '<g transform="translate(-44,10) scale(0.88)">'
            + person(hair_style="bun", shirt="#c9184a", arms="hold")
            + '</g><g transform="translate(38,36) scale(0.6)">'
            + person(hair_style="long", shirt="#ff8fab", bow=True)
            + "</g>"
        )
    if word == "uncle":
        return (
            person(hat="hat_yellow", shirt="#7b6fd6", arms="wave")
            + '<g transform="translate(58,18) scale(0.5)">'
            + obj("gift")
            + "</g>"
        )
    if word == "aunt":
        return (
            person(hair_style="bun", shirt="#ffb703", arms="hold")
            + '<g transform="translate(58,14) scale(0.55)">'
            + obj("bag")
            + "</g>"
        )
    if word == "cousin":
        return (
            '<g transform="translate(-44,18) scale(0.75)">'
            + person(shirt="#58b368")
            + '</g><g transform="translate(44,18) scale(0.75)">'
            + person(hair_style="long", shirt="#ff8fab")
            + '</g><circle cx="120" cy="132" r="13" fill="#e63946"/><path d="M120 119 v26 M107 132 h26" stroke="#ffffff" stroke-width="3"/>'
        )
    if word == "friend":
        return (
            '<g transform="translate(-42,12) scale(0.85)">'
            + person(arms="wave", shirt="#e63946")
            + '</g><g transform="translate(42,12) scale(0.85)">'
            + person(arms="wave", shirt="#4a90d9")
            + "</g>"
        )
    if word == "wizard":
        return (
            person(hat="wizardhat", shirt="#5b3a8e", arms="point")
            + '<path d="M172 96 L196 70" stroke="#8a5a33" stroke-width="6" stroke-linecap="round"/><path d="M196 70 l3 8 8 1 -6 6 1 8 -6 -3 -6 3 1 -8 -6 -6 8 -1 Z" fill="#ffd93d"/>'
        )
    if word == "witch":
        return (
            person(hat="witchhat", shirt="#191410", hair_style="long")
            + '<path d="M168 130 L198 84" stroke="#8a5a33" stroke-width="7" stroke-linecap="round"/><path d="M198 84 L212 92 L200 104 L190 96 Z" fill="#d9a05b"/>'
        )
    if word == "soon":
        return (
            clock_scene(10, 10)
            + '<path d="M176 70 Q196 92 188 118" stroke="#e63946" stroke-width="6" fill="none"/><path d="M188 118 L176 104 M188 118 L202 108" stroke="#e63946" stroke-width="6" fill="none"/>'
        )
    if word == "always":
        return '<path d="M72 104 Q72 74 102 74 Q132 74 132 96 Q132 122 104 122 Q76 122 80 100 Q84 82 106 84 Q128 86 126 104 Q124 118 108 116" stroke="#e63946" stroke-width="9" fill="none" stroke-linecap="round"/>'
    if word == "sometimes":
        return (
            clock_scene(4, 20)
            + '<circle cx="176" cy="66" r="5" fill="#4a90d9"/><circle cx="192" cy="84" r="5" fill="#4a90d9"/><circle cx="184" cy="104" r="5" fill="#4a90d9"/>'
        )
    if word == "never":
        return '<path d="M120 52 L132 88 L168 90 L138 114 L148 150 L120 130 L92 150 L102 114 L72 90 L108 88 Z" fill="#ffd93d" stroke="#d9a400" stroke-width="3"/><circle cx="120" cy="104" r="46" fill="none" stroke="#e63946" stroke-width="9"/><path d="M88 72 L152 136" stroke="#e63946" stroke-width="9" stroke-linecap="round"/>'
    if word == "yet":
        return (
            '<path d="M104 58 H136 M104 142 H136 M110 58 L130 100 L110 142 M130 58 L110 100 L130 142" stroke="#8a5a33" stroke-width="6" fill="none"/>'
            '<polygon points="110,74 130,74 120,96" fill="#f2c14e"/><polygon points="112,126 128,126 120,106" fill="#f2c14e"/>'
        )
    if word == "still":
        return (
            '<path d="M0 128 Q120 112 240 126 L240 180 L0 180 Z" fill="#4a90d9"/>'
            '<ellipse cx="120" cy="136" rx="52" ry="9" fill="#aee2ff"/>'
            '<path d="M96 132 Q116 112 138 130" stroke="#ffffff" stroke-width="4" fill="none"/>'
            '<circle cx="186" cy="96" r="13" fill="#9db4c0"/><path d="M174 96 H198" stroke="#7d8a99" stroke-width="3"/>'
        )
    if word == "space":
        return (
            '<path d="M84 52 L156 74 V140 L84 118 Z" fill="#ffffff" stroke="#33415c" stroke-width="4"/>'
            '<path d="M84 52 L60 36 V104 L84 118 M84 52 L120 30 L156 74 M60 36 L120 30 L156 74" fill="none" stroke="#33415c" stroke-width="4"/>'
            '<path d="M60 104 L120 122 L156 140" stroke="#33415c" stroke-width="4" fill="none"/>'
        )
    if word == "mercury":
        return (
            '<circle cx="52" cy="52" r="20" fill="#ffd93d"/><circle cx="52" cy="52" r="30" fill="#ffd93d" opacity="0.35"/>'
            '<circle cx="158" cy="102" r="17" fill="#b8a99a"/><circle cx="152" cy="96" r="4" fill="#9a8a7a"/><circle cx="164" cy="110" r="3" fill="#9a8a7a"/>'
            '<path d="M84 84 Q116 96 142 100" stroke="#ffffff" stroke-width="3" stroke-dasharray="6 5" fill="none"/>'
        )
    if word == "jupiter":
        return (
            '<ellipse cx="120" cy="104" rx="52" ry="40" fill="#e8b04b"/>'
            '<path d="M76 88 Q120 76 164 88 M72 108 Q120 96 168 108 M80 126 Q120 116 160 126" stroke="#c47b2a" stroke-width="9" fill="none"/>'
            '<ellipse cx="138" cy="118" rx="14" ry="8" fill="#d95f43"/>'
        )
    if word == "billion":
        return (
            '<ellipse cx="120" cy="140" rx="52" ry="12" fill="#d9a400"/>'
            '<ellipse cx="120" cy="128" rx="52" ry="12" fill="#ffd93d"/><ellipse cx="120" cy="116" rx="52" ry="12" fill="#ffe066"/>'
            '<text x="120" y="88" font-size="21" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">1,000,000,000</text>'
        )
    if word == "percent":
        dots = "".join(
            f'<circle cx="{88 + (i % 10) * 7}" cy="{128 + (i // 10) * 7}" r="2.6" fill="#e63946"/>'
            for i in range(100)
        )
        return f'<text x="120" y="96" font-size="64" font-weight="bold" fill="#33415c" text-anchor="middle" font-family="Arial, sans-serif">%</text>{dots}'
    if word == "roof":
        return (
            '<polygon points="56,118 120,64 184,118" fill="#c0392b"/><rect x="146" y="76" width="14" height="26" fill="#8a5a33"/>'
            '<rect x="72" y="118" width="96" height="34" fill="#f7e3b0"/><rect x="112" y="128" width="16" height="24" fill="#5a3a22"/>'
        )
    if word == "rug":
        return (
            '<ellipse cx="120" cy="128" rx="72" ry="28" fill="#7b2d8b"/><ellipse cx="120" cy="128" rx="54" ry="20" fill="#c9184a"/>'
            '<ellipse cx="120" cy="128" rx="34" ry="12" fill="#ffd93d"/><ellipse cx="120" cy="128" rx="16" ry="6" fill="#ffffff"/>'
        )
    if word == "spoon":
        return (
            plate()
            + '<ellipse cx="108" cy="112" rx="14" ry="18" fill="#c0c8d0" transform="rotate(-24 108 112)"/><path d="M118 124 L142 138" stroke="#9db4c0" stroke-width="7" stroke-linecap="round"/><ellipse cx="138" cy="108" rx="10" ry="14" fill="#c0c8d0" transform="rotate(24 138 108)"/><path d="M132 120 L150 134" stroke="#9db4c0" stroke-width="6" stroke-linecap="round"/>'
        )
    if word == "blouse":
        return '<path d="M104 66 L92 96 L104 104 L100 140 L140 140 L136 104 L148 96 L136 66 Q120 76 104 66 Z" fill="#ff8fab"/><circle cx="120" cy="96" r="4" fill="#ffffff"/><circle cx="120" cy="112" r="4" fill="#ffffff"/><circle cx="120" cy="128" r="4" fill="#ffffff"/>'
    if word == "boot":
        return '<path d="M104 62 L128 62 L128 104 L158 116 Q166 120 164 132 L104 132 Z" fill="#8a5a33"/><path d="M104 132 L164 132 L164 142 L104 142 Z" fill="#5a3a22"/><path d="M128 62 L128 104" stroke="#6e4525" stroke-width="3"/>'
    if word == "glove":
        return '<path d="M108 132 L108 92 Q108 72 120 72 Q132 72 132 92 L132 132 Z" fill="#4a90d9"/><path d="M112 82 L112 118 M120 80 L120 120 M128 82 L128 118" stroke="#357abd" stroke-width="3"/><rect x="104" y="128" width="32" height="12" rx="4" fill="#ffffff"/>'
    if word == "jeans":
        return '<path d="M96 66 H144 L150 140 L124 140 L120 104 L116 140 L90 140 Z" fill="#2273d8"/><path d="M96 80 H144" stroke="#174f9e" stroke-width="5"/><path d="M104 74 L112 90 L102 98 M136 74 L128 90 L138 98" stroke="#ffd93d" stroke-width="3" fill="none"/>'
    if word == "ribbon":
        return '<path d="M120 100 L84 76 L88 116 Z M120 100 L156 76 L152 116 Z" fill="#ef476f"/><circle cx="120" cy="100" r="10" fill="#c9184a"/><path d="M112 112 L104 140 L118 134 L126 144 L128 112" fill="#ef476f"/>'
    if word == "shoe":
        return '<path d="M76 118 Q92 96 116 92 L124 106 L162 116 Q172 120 170 130 L76 130 Z" fill="#e63946"/><path d="M76 130 L170 130 L170 140 L76 140 Z" fill="#ffffff"/><path d="M104 98 L124 106 M112 94 L132 102" stroke="#ffffff" stroke-width="4"/>'
    if word == "sock":
        return '<path d="M104 58 H132 L132 104 L152 118 Q160 126 148 134 L112 142 Q100 144 100 132 Z" fill="#ff8fab"/><path d="M104 72 H132 M104 84 H132" stroke="#ffffff" stroke-width="6"/>'
    if word == "suit":
        return '<path d="M100 62 L84 140 L156 140 L140 62 L120 84 Z" fill="#33415c"/><path d="M100 62 L120 100 L110 140 L92 80 Z" fill="#47597a"/><polygon points="120,84 114,98 120,124 126,98" fill="#e63946"/>'
    if word == "uniform":
        return '<path d="M104 62 L88 140 L152 140 L136 62 L120 76 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><path d="M104 62 L120 76 L136 62 L132 96 L108 96 Z" fill="#e63946"/><path d="M120 76 L120 140" stroke="#d7dee8" stroke-width="3"/>'
    if word == "vest":
        return '<path d="M104 62 L92 140 L148 140 L136 62 L120 80 Z" fill="#ff8c42"/><path d="M120 80 L120 140" stroke="#5a3a22" stroke-width="4"/><rect x="104" y="104" width="12" height="8" fill="#ffd93d"/><rect x="124" y="104" width="12" height="8" fill="#ffd93d"/>'
    if word == "fan":
        return '<circle cx="120" cy="92" r="38" fill="#ffffff" stroke="#9db4c0" stroke-width="5"/><path d="M120 92 Q104 70 96 78 Q104 94 120 92 M120 92 Q140 76 146 90 Q132 102 120 92 M120 92 Q124 116 112 122 Q106 104 120 92" fill="#aee2ff"/><circle cx="120" cy="92" r="7" fill="#33415c"/><path d="M120 130 L120 146 M100 148 H140" stroke="#33415c" stroke-width="6"/>'
    if word == "room":
        return (
            '<rect x="52" y="60" width="136" height="86" rx="6" fill="#ffffff" opacity="0.85"/>'
            '<rect x="66" y="74" width="40" height="44" fill="#dff3ff"/>'
            '<rect x="128" y="116" width="52" height="22" rx="8" fill="#7b6fd6"/>'
            '<rect x="122" y="104" width="16" height="20" rx="6" fill="#9d94e8"/>'
            '<ellipse cx="92" cy="140" rx="34" ry="8" fill="#c9184a"/>'
            + tree(172, 122, 0.7)
        )
    return ""


def render(word: str, cat: str, salt: int = 0) -> str:
    spec = SCENES.get(word)
    seed = seeded(word) + salt * 7919
    if spec is None:
        # 표에 없는 단어는 범주 기본 장면 + 단어별 색상/소품 차이로 구분합니다.
        props = [
            "trophy",
            "medal",
            "target",
            "bulb",
            "gear",
            "chart",
            "shield",
            "heart",
            "bookprop",
            "compass",
            "gem",
            "bell",
            "key",
            "star",
            "flag",
            "map",
            "crown",
        ]
        if cat == "actions":
            spec = ("stage", "person_prop", props[seed % len(props)], "hold")
        elif cat in ("descriptions", "school"):
            spec = ("stage", "prop", props[seed % len(props)], "#ffd93d")
        elif cat == "nature":
            spec = ("sky", "animal", "bird")
        else:
            spec = ("stage", "prop", props[seed % len(props)], "#ffd93d")
    bgkind, kind, *args = spec
    inner = bg(bgkind, seed)
    shadow = (
        '<ellipse cx="120" cy="162" rx="56" ry="10" fill="#000000" opacity="0.10"/>'
    )
    if kind == "animal":
        inner += (
            shadow
            + f'<g transform="translate(-42,-38) scale(1.35)">{animal(args[0])}</g>'
        )
    elif kind == "fruit":
        inner += (
            shadow
            + f'<g transform="translate(-36,-33) scale(1.3)">{fruit(args[0])}</g>'
        )
    elif kind == "food":
        inner += f'<g transform="translate(-36,-34) scale(1.3)">{food(args[0])}</g>'
    elif kind == "object":
        inner += (
            shadow + f'<g transform="translate(-36,-33) scale(1.3)">{obj(args[0])}</g>'
        )
    elif kind == "vehicle":
        inner += (
            shadow
            + f'<g transform="translate(-54,-49) scale(1.45)">{vehicle(args[0])}</g>'
        )
    elif kind == "place":
        inner += place(args[0])
    elif kind == "body":
        if args[0] == "skeleton":
            inner += (
                f'<g transform="translate(-36,-30) scale(1.3)">{body_part(args[0])}</g>'
            )
        elif args[0] == "skin":
            inner += body_part(args[0])
        else:
            inner += f'<g transform="translate(-66,-55) scale(1.55)">{body_part(args[0])}</g>'
    elif kind == "face":
        inner += face_expr(args[0])
    elif kind == "person":
        inner += shadow + person_scene(args[0], seed)
    elif kind == "person_prop":
        pn, arms = args[0], args[1]
        inner += shadow + person_scene({"arms": arms, "prop": pn}, seed)
    elif kind == "prop":
        pn = args[0]
        color = args[1] if len(args) > 1 else "#ffd93d"
        frag = food("bread") if pn == "breadprop" else prop(pn, color)
        inner += shadow + f'<g transform="translate(-20,-19) scale(1.18)">{frag}</g>'
    elif kind == "count":
        inner += count_scene(word, args[0], word)
    elif kind == "clock":
        inner += clock_scene(args[0], args[1], args[2] if len(args) > 2 else False)
    elif kind == "color":
        inner += color_scene(args[0])
    elif kind == "fraction":
        inner += fraction_scene(args[0])
    elif kind == "special":
        inner += special(args[0])
    else:
        inner += shadow + prop("star")
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180" width="240" height="180">'
        + inner
        + "</svg>\n"
    )


RESTORED = {
    "throat": ("body", "목구멍", 3),
    "forehead": ("body", "이마", 5),
    "wrist": ("body", "손목", 4),
    "liver": ("body", "간", 5),
    "hip": ("body", "엉덩이", 7),
    "neck": ("body", "목", 7),
    "skin": ("body", "피부", 7),
    "waist": ("body", "허리", 7),
    "die": ("actions", "죽다", 7),
    "ugly": ("descriptions", "못생긴", 3),
    "cream": ("food_drink", "크림", 7),
    "desk": ("school", "책상", 1),
    "table": ("house", "테이블", 1),
    "room": ("house", "방", 2),
    "refrigerator": ("house", "냉장고", 7),
    "belt": ("clothing", "벨트", 4),
    "boot": ("clothing", "부츠", 7),
    "glove": ("clothing", "장갑", 7),
    "shoe": ("clothing", "신발", 7),
    "sock": ("clothing", "양말", 7),
    "airplane": ("transport", "비행기", 7),
    "bicycle": ("transport", "자전거", 7),
    "space": ("concepts", "공간", 2),
    "mercury": ("space", "수성", 4),
}


def parse_words(text: str):
    cat_re = re.compile(
        r"^\s*([a-z_]+): \{ label:'([^']*)', icon:'([^']*)', words:\[", re.M
    )
    tuple_re = re.compile(
        r"\[\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d)\s*\]"
    )

    def unq(s):
        return s.replace("\\'", "'")

    cats = [
        (m.group(1), m.group(2), m.group(3), m.start(), m.end())
        for m in cat_re.finditer(text)
    ]
    meta, order, bycat = {}, [], {}
    for i, (cat, label, icon, s, e) in enumerate(cats):
        meta[cat] = (label, icon)
        order.append(cat)
        end = cats[i + 1][3] if i + 1 < len(cats) else len(text)
        bycat[cat] = [
            [unq(en), unq(ko), unq(ic), int(lv)]
            for en, ko, ic, lv in tuple_re.findall(text[e:end])
        ]
    return order, meta, bycat


def q(s: str) -> str:
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def main() -> int:
    parser = argparse.ArgumentParser(description="단어 그림 제작")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--force-all",
        action="store_true",
        help="파일 그림이 이미 있어도 전부 다시 그립니다",
    )
    args = parser.parse_args()

    text = WORDS_JS.read_text(encoding="utf-8")
    header = text.split("const WORDS = {")[0]
    order, meta, bycat = parse_words(text)
    all_words = [(c, w) for c in order for w in bycat[c]]
    cur_en = {w[0].lower() for _c, w in all_words}
    # 파일 그림이 아직 없는 단어(이모지/글자 아이콘)를 전부 그립니다.
    emoji_en = {w[0].lower() for _c, w in all_words if not w[2].startswith("./assets/")}
    if args.force_all:
        emoji_en = {
            w[0].lower()
            for _c, w in all_words
            if not (
                w[2].startswith("./assets/") and not w[2].startswith("./assets/words/")
            )
        }
    redraw = set(emoji_en) | {e for e in RESTORED if e not in cur_en}
    print(
        f"draw targets: {len(redraw)} (emoji {len(emoji_en)} + restored {len(RESTORED)})"
    )
    if args.dry_run:
        return 0

    for en, (cat, ko, grade) in RESTORED.items():
        if en not in cur_en:
            bycat[cat].append([en, ko, f"./assets/words/{en}.svg", grade])
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for existing in OUT_DIR.glob("*.svg"):
        if existing.stem.lower() not in redraw:
            hashes[hashlib.md5(existing.read_bytes()).hexdigest()] = existing.stem
    for cat in order:
        for w in bycat[cat]:
            if w[0].lower() in redraw:
                chosen = None
                for salt in range(24):
                    svg = render(w[0], cat, salt=salt)
                    digest = hashlib.md5(svg.encode("utf-8")).hexdigest()
                    if digest not in hashes:
                        chosen = svg
                        hashes[digest] = w[0]
                        break
                if chosen is None:
                    raise SystemExit(f"duplicate picture: {w[0]}")
                (OUT_DIR / f"{w[0]}.svg").write_text(chosen, encoding="utf-8")
                w[2] = f"./assets/words/{w[0]}.svg"
    if "assets/words/" not in header:
        header = header.replace(
            "단어 뜻 단계 기록은 이 목록과 별도로 stage-store.js가 맡습니다.",
            "단어 뜻 단계 기록은 이 목록과 별도로 stage-store.js가 맡습니다.\n   그림: ./assets/words/<단어>.svg 파일 (tools/word_pictures.py로 제작)",
        )
    out = [header.rstrip("\n"), "const WORDS = {"]
    for cat in order:
        label, icon = meta[cat]
        out.append(f"  {cat}: {{ label:{q(label)}, icon:{q(icon)}, words:[")
        line = "    "
        for en, ko, ic, lv in bycat[cat]:
            t = f"[{q(en)},{q(ko)},{q(ic)},{lv}], "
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
    total = sum(len(v) for v in bycat.values())
    print(f"generated {len(hashes)} pictures, total words {total}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
