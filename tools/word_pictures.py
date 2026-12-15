"""단어 그림 제작 도구.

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
            + '<circle cx="120" cy="112" r="28" fill="#e8b06d"/><circle cx="120" cy="112" r="20" fill="#c92a2a"/><path d="M104 100 L136 124 M120 96 L120 128 M104 124 L136 100" stroke="#e8b06d" stroke-width="4"/>'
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
    if word in ("beef", "meat", "pork"):
        color = {"beef": "#c0392b", "meat": "#b85450", "pork": "#e79a9a"}[word]
        return (
            plate()
            + f'<ellipse cx="120" cy="112" rx="34" ry="24" fill="{color}"/><ellipse cx="120" cy="112" rx="16" ry="10" fill="#f2d7d5"/>'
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
        return '<path d="M96 134 L104 92 L128 68 L140 80 L116 104 L104 128 Z" fill="#ffb703"/><polygon points="128,68 140,56 150,66 140,80" fill="#333"/><path d="M104 92 L116 104" stroke="#d96c1f" stroke-width="3"/>'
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
        return '<rect x="98" y="76" width="10" height="52" fill="#8a5a33"/><rect x="98" y="106" width="44" height="8" fill="#a9714b"/><rect x="132" y="106" width="8" height="36" fill="#8a5a33"/><rect x="100" y="114" width="8" height="28" fill="#8a5a33"/>'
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
    if kind == "tire" or kind == "wheel":
        return '<circle cx="120" cy="110" r="34" fill="none" stroke="#33415c" stroke-width="14"/><circle cx="120" cy="110" r="10" fill="#9db4c0"/><path d="M120 78 V142 M88 110 H152 M98 88 L142 132 M142 88 L98 132" stroke="#9db4c0" stroke-width="5"/>'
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
    pn = spec.get("prop", "")
    if pn:
        s += f'<g transform="translate(58,-26) scale(0.58)">{prop(pn, spec.get("prop_color", "#ffd93d"))}</g>'
    if spec.get("scale"):
        s = f'<g transform="translate(24,26) scale({spec["scale"]})">{s}</g>'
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
        return '<circle cx="84" cy="118" r="26" fill="#4a90d9"/><path d="M60 104 Q84 92 108 104 M60 132 Q84 144 108 132" stroke="#357abd" stroke-width="4" fill="none"/><rect x="128" y="82" width="40" height="24" rx="5" fill="#ffffff" stroke="#9db4c0" stroke-width="3"/><rect x="136" y="88" width="10" height="12" fill="#aee2ff"/><rect x="150" y="88" width="10" height="12" fill="#aee2ff"/><path d="M128 94 L108 106 M168 94 L148 106" stroke="#9db4c0" stroke-width="4"/>'
    if word == "telescope":
        return '<path d="M78 128 L108 84 L124 92 L98 134 Z" fill="#4a90d9"/><path d="M78 128 L70 146 M98 134 L92 150 M120 128 L132 146" stroke="#33415c" stroke-width="6"/><circle cx="172" cy="54" r="4" fill="#ffffff"/><circle cx="188" cy="70" r="3" fill="#ffffff"/><circle cx="160" cy="76" r="3" fill="#ffffff"/><path d="M112 90 L160 62" stroke="#ffffff" stroke-width="3" stroke-dasharray="5 4"/>'
    if word == "feather":
        return '<path d="M84 138 Q92 82 148 52 Q164 78 132 112 Q108 136 84 138 Z" fill="#f4f1de" stroke="#c9b489" stroke-width="3"/><path d="M88 134 Q116 96 150 58" stroke="#c9b489" stroke-width="4" fill="none"/><path d="M104 118 L124 116 M112 102 L134 98 M122 86 L142 80" stroke="#c9b489" stroke-width="3"/>'
    if word == "kitchen":
        return '<rect x="64" y="70" width="112" height="14" fill="#8a5a33"/><rect x="76" y="84" width="88" height="52" fill="#eef3f8" stroke="#d7dee8" stroke-width="3"/><path d="M76 104 H164 M120 84 V136" stroke="#d7dee8" stroke-width="4"/><circle cx="92" cy="96" r="6" fill="#9db4c0"/><circle cx="148" cy="96" r="6" fill="#9db4c0"/><path d="M100 64 Q120 52 140 64" stroke="#5b6470" stroke-width="6" fill="none"/>'
    if word == "bathroom":
        return '<path d="M72 104 L168 104 L160 136 Q120 150 80 136 Z" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/><ellipse cx="120" cy="106" rx="48" ry="10" fill="#aee2ff"/><circle cx="104" cy="98" r="7" fill="#ffffff"/><circle cx="126" cy="94" r="9" fill="#ffffff"/><circle cx="144" cy="100" r="6" fill="#ffffff"/><rect x="84" y="68" width="26" height="36" rx="6" fill="#ffffff" stroke="#d7dee8" stroke-width="3"/>'
    if word == "bad":
        return '<path d="M104 84 L104 136" stroke="#ffcf9f" stroke-width="16" stroke-linecap="round"/><path d="M104 88 Q92 70 84 76 Q92 96 104 100" fill="#ffcf9f"/><path d="M104 136 L118 132 L116 104" fill="#ffcf9f"/><circle cx="90" cy="70" r="9" fill="#e63946"/><path d="M86 66 L94 74 M94 66 L86 74" stroke="#ffffff" stroke-width="3"/>'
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
        return '<path d="M96 70 L144 124" stroke="#e63946" stroke-width="14"/>'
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
        inner += shadow + animal(args[0])
    elif kind == "fruit":
        inner += shadow + fruit(args[0])
    elif kind == "food":
        inner += food(args[0])
    elif kind == "object":
        inner += shadow + obj(args[0])
    elif kind == "vehicle":
        inner += shadow + vehicle(args[0])
    elif kind == "place":
        inner += place(args[0])
    elif kind == "body":
        inner += body_part(args[0])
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
        inner += shadow + f'<g transform="translate(24,-8) scale(0.92)">{frag}</g>'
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
    args = parser.parse_args()

    text = WORDS_JS.read_text(encoding="utf-8")
    header = text.split("const WORDS = {")[0]
    order, meta, bycat = parse_words(text)
    all_words = [(c, w) for c in order for w in bycat[c]]
    cur_en = {w[0].lower() for _c, w in all_words}
    # 파일 그림이 아직 없는 단어(이모지/글자 아이콘)를 전부 그립니다.
    emoji_en = {w[0].lower() for _c, w in all_words if not w[2].startswith("./assets/")}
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
