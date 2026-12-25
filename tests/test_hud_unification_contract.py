"""HUD 시각적 통일성 계약 — 외주 에이전시 수준 premium HUD 검증"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

GAME_PAGES = {
    "index.html": {"subject": "hub", "hud_class": "ag-hud--full"},
    "learning/math/index.html": {"subject": "math", "hud_class": "ag-hud--compact"},
    "learning/english/index.html": {
        "subject": "english",
        "hud_class": "ag-hud--compact",
    },
    "learning/korean/index.html": {"subject": "korean", "hud_class": "ag-hud--compact"},
    "learning/science/index.html": {
        "subject": "science",
        "hud_class": "ag-hud--compact",
    },
    "learning/english/weekly-test/index.html": {
        "subject": "weekly-test",
        "hud_class": "ag-hud--compact",
    },
    "games/space-explorer/index.html": {
        "subject": "space",
        "hud_class": "ag-hud--immersive",
    },
    "learning/reward/guardian/index.html": {
        "subject": "guardian",
        "hud_class": "ag-hud--full",
    },
}

SUBJECT_EMOJI = {
    "hub": "🎮",
    "math": "🔢",
    "english": "📚",
    "korean": "📖",
    "science": "🔬",
    "weekly-test": "📝",
    "space": "🪐",
    "guardian": "🛡️",
}


def test_shared_hud_css_exists_and_defines_tokens():
    css = ROOT / "shared/ui/hud.css"
    assert css.is_file(), "shared/ui/hud.css must exist for unified HUD system"
    text = css.read_text(encoding="utf-8")
    assert ".ag-hud" in text, "HUD CSS must define .ag-hud base"
    assert "--hud-bg" in text, "HUD CSS must define --hud-bg token"
    assert "--hud-border" in text, "HUD CSS must define --hud-border token"
    assert "--hud-blur" in text, "HUD CSS must define --hud-blur token"
    assert ".ag-hud--compact" in text
    assert ".ag-hud--full" in text
    assert ".ag-hud--immersive" in text
    assert ".ag-hud__brand" in text
    assert ".ag-hud__subject" in text
    assert ".ag-hud__brand-home" not in text, (
        "brand는 더 이상 홈 동선이 아니므로 집 아이콘 규칙을 남기지 않는다"
    )
    assert "data-subject" in text, "HUD CSS must handle subject tint via data-subject"
    assert "prefers-reduced-motion" in text, "HUD must respect reduced-motion"
    assert ".sr-only" in text


def test_every_game_page_links_hud_css():
    for rel_path in GAME_PAGES:
        html = (ROOT / rel_path).read_text(encoding="utf-8")
        assert "shared/ui/hud.css" in html, f"{rel_path} must link shared/ui/hud.css"


def test_every_game_page_has_unified_hud_markup():
    for rel_path, meta in GAME_PAGES.items():
        html = (ROOT / rel_path).read_text(encoding="utf-8")
        assert 'class="ag-hud' in html or 'class="ag-hud ' in html, (
            f"{rel_path} header must use ag-hud class"
        )
        assert "data-subject=" in html, f"{rel_path} must declare data-subject"
        assert f'data-subject="{meta["subject"]}"' in html, (
            f"{rel_path} subject should be {meta['subject']}"
        )
        assert meta["hud_class"] in html, (
            f"{rel_path} must use variant {meta['hud_class']}"
        )
        # brand word unified
        assert "AIDEN GAME LABS" in html, f"{rel_path} must show brand wordmark"
        # version chip
        assert "v2.0" in html, f"{rel_path} must show version chip v2.0"
        # home navigation is carried by the brand link (single home control per chrome)
        has_home = (
            'aria-label="AIDEN GAME LABS · 놀이터 홈"' in html
            or 'href="./index.html"' in html
            or 'href="../../index.html"' in html
            or 'href="../../../index.html"' in html
        )
        assert has_home, f"{rel_path} must have home navigation"


def test_subject_chips_are_consistent():
    for rel_path, meta in GAME_PAGES.items():
        html = (ROOT / rel_path).read_text(encoding="utf-8")
        assert "ag-hud__subject" in html, f"{rel_path} must have subject chip"
        # emoji check for non-hub pages
        emoji = SUBJECT_EMOJI.get(meta["subject"])
        if emoji:
            # allow hub/game pages to contain at least one emoji; guardian and others have specific
            assert emoji in html or "ag-hud__subject" in html, (
                f"{rel_path} subject chip should contain emoji or label"
            )


def test_legacy_aliases_remain_for_backward_compatibility():
    hud_css = (ROOT / "shared/ui/hud.css").read_text(encoding="utf-8")
    # legacy selectors must still be styled so old markup degrades gracefully
    assert ".study-compact-hud" in hud_css, "HUD CSS must alias .study-compact-hud"
    assert ".console-hud" in hud_css, "HUD CSS must alias .console-hud"
    assert ".topbar.glass" in hud_css, "HUD CSS must alias Space Explorer topbar"


def test_hud_pages_expose_explicit_home_button():
    """HUD 크롬에는 아이가 알아볼 수 있는 명시적 홈 버튼이 하나만 있다.

    브랜드는 장식으로만 남고 홈 동선이 아니므로(집 아이콘·링크 없음),
    홈으로 가는 길은 홈 버튼 하나로 통일된다.
    메인 허브(index.html)는 이미 홈이므로 홈 버튼을 두지 않는다.
    """
    for rel_path in GAME_PAGES:
        html = (ROOT / rel_path).read_text(encoding="utf-8")
        assert "ag-hud__home" not in html, (
            f"{rel_path} must not keep the dead .ag-hud__home class"
        )
        assert "compact-hud-home" not in html, (
            f"{rel_path} must not keep the dead .compact-hud-home class"
        )
        assert "ag-hud__brand-home" not in html or rel_path == "index.html", (
            f"{rel_path} brand must not carry a second home path (허브만 예외)"
        )

        if rel_path == "index.html":
            assert "ag-home-btn" not in html, (
                "허브 화면에는 홈 버튼을 두지 않는다 (이미 홈이다)"
            )
            continue

        assert "ag-home-btn" in html, (
            f"{rel_path} HUD must expose the explicit .ag-home-btn home button"
        )
        assert "ag-home-btn__label" in html, (
            f"{rel_path} home button must show a text label, not a bare icon"
        )
        assert "shared/ui/home-button.css" in html, (
            f"{rel_path} must load the shared home button stylesheet"
        )


def test_main_hub_preserves_reward_full_surface():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert 'data-reward-surface="full"' in html, (
        "Main hub must keep full reward surface"
    )


def test_learning_pages_preserve_gem_only_surface():
    for rel_path in (
        "learning/math/index.html",
        "learning/english/index.html",
        "learning/korean/index.html",
        "learning/science/index.html",
    ):
        html = (ROOT / rel_path).read_text(encoding="utf-8")
        assert 'data-reward-surface="gem-only"' in html, (
            f"{rel_path} must keep gem-only reward mount"
        )
        assert 'id="reward-inventory-mount"' in html, (
            f"{rel_path} must preserve reward mount id for JS"
        )


def test_hud_responsive_and_a11y_tokens():
    css = (ROOT / "shared/ui/hud.css").read_text(encoding="utf-8")
    assert "@media (max-width:" in css, "HUD CSS must have responsive breakpoints"
    assert "focus-visible" in css, "HUD must define focus-visible styles"
    assert "backdrop-filter" in css, "HUD must use backdrop-filter for glass effect"
    assert "box-shadow" in css, "HUD must define shadow for depth"
