"""태양계 3D 탐험대 — 개발 중 표시와 부드러운 화면 전환 계약.

정보 카드·가이드 모달·이름표·시야 이동은 숨김/표시를 즉시 끊지 않고
짧은 페이드로 이어야 한다. 전환 상태 클래스가 사라지면 다시 툭 튀기 때문이다.
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPACE_DIR = ROOT / "games" / "space-explorer"


def read(name: str) -> str:
    return (SPACE_DIR / name).read_text(encoding="utf-8")


def test_space_explorer_page_is_marked_as_in_development() -> None:
    html = read("index.html")
    css = read("space-explorer.css")

    assert 'class="dev-badge"' in html
    assert "개발 중" in html
    assert ".dev-badge {" in css
    assert ".dev-badge__dot {" in css


def test_detail_card_and_modal_animate_both_ways() -> None:
    css = read("space-explorer.css")
    controls = read("controls.js")

    # 열기: 카드 진입 애니메이션 / 내용 교체: 짧은 스왑 애니메이션 / 닫기: 페이드 아웃
    assert ".detail--opening { animation: card-in" in css
    assert ".detail--closing {" in css
    assert ".detail--swap > *:not(.close-btn)" in css
    assert ".modal--out {" in css
    assert ".modal--out .modal-card {" in css
    assert ".overview-btn--out {" in css

    assert "function replayAnimation(element, className)" in controls
    assert "function showWithFade(element, outClass)" in controls
    assert "function hideWithFade(element, outClass, afterHide)" in controls
    assert 'replayAnimation(elements.detailCard, "detail--swap")' in controls
    assert 'hideWithFade(elements.detailCard, "detail--closing")' in controls
    assert 'hideWithFade(elements.helpModal, "modal--out")' in controls


def test_labels_layer_fades_instead_of_display_none() -> None:
    css = read("space-explorer.css")
    controls = read("controls.js")

    assert "#labels-layer.labels-layer--off { opacity: 0; }" in css
    assert 'elements.labelsLayer.classList.add("labels-layer--off")' in controls
    assert 'elements.labelsLayer.classList.remove("labels-layer--off")' in controls
    assert 'elements.labelsLayer.classList.add("hidden")' not in controls


def test_view_shift_eases_toward_its_target() -> None:
    renderer = read("renderer.js")
    main = read("main.js")

    assert "function setViewShift({ y = 0, x = 0 } = {}) {" in renderer
    assert "let viewShiftTargetY = 0;" in renderer
    assert "let viewShiftTargetX = 0;" in renderer
    assert "function updateViewShift(dt)" in renderer
    assert (
        "camera.setViewOffset(width, height, offsetX, offsetY, width, height);"
        in renderer
    )
    assert "scene.updateViewShift(dt);" in main


def test_hud_reflows_and_scene_controls_clear_it() -> None:
    css = read("space-explorer.css")
    main = read("main.js")

    # hud.css의 flex 규칙을 이 페이지 전용 grid로 덮고, 좁은 화면은 두 줄로 접는다.
    assert "#space-app .topbar {" in css
    assert '"left actions"' in css
    assert '"status status"' in css
    assert '"left status actions"' in css
    # 상단 바의 실제 아래 끝을 재서 전체보기 버튼·정보 카드가 겹치지 않게 한다.
    assert "function syncHudBottom()" in main
    assert 'document.documentElement.style.setProperty("--hud-bottom"' in main
    assert "top: calc(var(--hud-bottom, 92px) + 10px);" in css
