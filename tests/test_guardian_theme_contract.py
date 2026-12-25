"""보호자 관리 페이지 테마 계약 — 메인 허브의 밝은 클레이 테마 미러링.

배경
- 보호자 페이지(learning/reward/guardian/)는 허브를 클레이 테마로 바꾼 리디자인
  (커밋 108dac4) 이후 어두운 네온 테마(#07090e 배경, #0e1422 패널, #d7ff00 액센트)에
  그대로 남아 있었다.
- 2026-12 결정: 보호자 페이지는 허브와 완전 동일한 테마를 쓴다. 색 토큰은
  guardian.css의 :root가 허브 styles.css의 :root와 같은 값을 유지하고,
  페이지 파일에는 어두운 팔레트 토큰을 다시 쓰지 않는다.

이 계약은 다음을 막는다: 어두운 토큰 재도입, 테마 시트 연결 해제, 탭/프리셋/잠금
클래스 이름의 임의 변경, 저장 버튼 피드백 클래스 변경.
"""

from __future__ import annotations

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
GUARDIAN_DIR = ROOT / "learning" / "reward" / "guardian"
PAGE_FILES = (
    "index.html",
    "guardian.css",
    "guardian.js",
    "guardian-audit.js",
)

# 어두운 네온 테마의 고유 토큰 — 페이지 파일 어디에도 다시 나타나면 안 된다.
DARK_TOKENS = (
    "#07090e",
    "#0e1422",
    "#d7ff00",
    "c7ee00",
    "console-bg-glow",
    'class="dark"',
    "Outfit",
    "JetBrains",
)

# 어두운 배경 위에서 쓰던 유틸리티 조합 — 밝은 테마에서는 쓰지 않는다.
DARK_UTILITY_TOKENS = (
    "bg-white/5",
    "bg-black/",
    "border-white/",
    "text-slate-",
    "backdrop-blur-xl",
    "shadow-2xl",
    "rgba(215,255,0",
    "rgba(56,189,248",
)


def _read(name: str) -> str:
    return (GUARDIAN_DIR / name).read_text(encoding="utf-8")


@pytest.mark.parametrize("name", PAGE_FILES)
def test_no_dark_palette_tokens(name: str) -> None:
    text = _read(name)
    for token in DARK_TOKENS + DARK_UTILITY_TOKENS:
        assert token not in text, (
            f"{name}에 어두운 테마 토큰 {token!r}이(가) 남아 있습니다"
        )


def test_page_links_theme_stylesheet_and_pretendard() -> None:
    html = _read("index.html")
    assert 'href="guardian.css"' in html, (
        "보호자 페이지가 guardian.css를 연결하지 않습니다"
    )
    assert "pretendard" in html.lower(), (
        "허브와 같은 Pretendard 글꼴을 로드하지 않습니다"
    )
    assert "tailwindcss.com" in html, (
        "레이아웃 유틸리티용 Tailwind CDN이 제거되었습니다"
    )


def test_theme_stylesheet_mirrors_hub_tokens() -> None:
    css = _read("guardian.css")
    # 허브 styles.css :root와 같은 값
    for token in (
        "#fff9ec",
        "#e9e1d3",
        "#34425a",
        "#686779",
        "#ff7f6b",
        "#e86a58",
        "#fff0e8",
    ):
        assert token in css, f"guardian.css에 허브 팔레트 토큰 {token}이(가) 없습니다"
    assert "Pretendard" in css, "guardian.css가 허브와 같은 글꼴 스택을 쓰지 않습니다"


def test_component_classes_exist() -> None:
    css = _read("guardian.css")
    for selector in (
        ".g-panel",
        ".g-tab.active-tab",
        ".g-tab.inactive-tab",
        ".g-preset.is-selected",
        ".g-btn--primary",
        ".g-btn--primary.is-saved",
        ".g-input",
        ".g-row",
        ".g-lock.is-open",
        ".g-modal:not(.hidden)",
        ".g-slider",
    ):
        assert selector in css, f"guardian.css에 {selector} 규칙이 없습니다"


def test_js_toggles_use_theme_classes() -> None:
    js = _read("guardian.js")
    audit = _read("guardian-audit.js")
    # 탭 전환은 .g-tab 셀렉터로 찾아야 한다 (구 .tab-btn 아님)
    assert "querySelectorAll('.g-tab')" in js
    assert "querySelectorAll('.g-tab')" in audit
    assert ".tab-btn" not in js and ".tab-btn" not in audit
    # 프리셋·놀이 상한 선택은 .g-preset의 is-selected로 토글한다
    assert "PRESET_ACTIVE_CLASSES = ['is-selected']" in js
    assert "PLAY_LIMIT_ACTIVE_CLASSES = ['is-selected']" in js
    # 저장 버튼 피드백은 is-saved 클래스
    assert 'classList.add("is-saved")' in js


def test_light_surface_defaults() -> None:
    html = _read("index.html")
    assert 'class="guardian-page pb-16"' in html, "body가 테마 클래스를 쓰지 않습니다"
    assert "g-panel" in html, "정적 패널이 g-panel 클래스를 쓰지 않습니다"
    assert "g-tab active-tab" in html, "수학 탭이 기본 활성 상태가 아닙니다"
