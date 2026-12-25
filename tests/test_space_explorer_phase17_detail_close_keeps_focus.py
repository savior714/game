"""Phase 17 회귀 계약: 정보 카드를 X로 닫아도 행성 포커스를 유지한다.

이전 동작은 X 버튼과 Escape가 둘 다 `actions.overview()`를 불러 포커스를
해제하고 태양 중심 화면으로 되돌아가는 것이었다. 이제 카드를 닫아도
추적·카메라·개요 버튼·리본 선택이 유지되고, 전체 보기 복귀는 개요 버튼과
카드가 닫힌 뒤의 Escape가 맡는다.
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENTS = ROOT / "games" / "space-explorer"
MAIN = EXPERIMENTS / "main.js"
CONTROLS = EXPERIMENTS / "controls.js"


def test_detail_close_button_calls_close_detail_not_overview() -> None:
    source = CONTROLS.read_text(encoding="utf-8")

    assert (
        'elements.detailClose.addEventListener("click", () => actions.closeDetail());'
        in source
    )
    assert (
        'elements.detailClose.addEventListener("click", () => actions.overview());'
        not in source
    )


def test_overview_button_still_calls_overview() -> None:
    source = CONTROLS.read_text(encoding="utf-8")

    assert (
        'elements.overviewBtn.addEventListener("click", () => actions.overview());'
        in source
    )


def test_hide_detail_card_only_fades_the_card() -> None:
    source = CONTROLS.read_text(encoding="utf-8")

    assert "function hideDetailCard() {" in source
    body = source.split("function hideDetailCard() {", 1)[1].split("\n  }", 1)[0]
    # 카드 페이드만 수행하고 개요 버튼·리본 선택·추적 해제 손대지 않는다.
    assert "overviewBtn" not in body
    assert "planet-ribbon" not in body
    assert "selectedBodyId" not in body
    assert 'hideWithFade(elements.detailCard, "detail--closing");' in body


def test_close_detail_action_keeps_focus() -> None:
    source = MAIN.read_text(encoding="utf-8")

    assert "closeDetail() {" in source
    body = source.split("closeDetail() {", 1)[1].split("\n  },", 1)[0]
    # 포커스 유지: 추적 해제·카메라 트윈·전체 보기 위치를 쓰지 않는다.
    assert "clearFollow" not in body
    assert "cameraTween" not in body
    assert "overviewPosition" not in body
    assert "ui.hideDetailCard();" in body


def test_escape_closes_open_card_before_overview() -> None:
    source = MAIN.read_text(encoding="utf-8")

    escape = source.split('if (event.key === "Escape") {', 1)[1].split("return;", 1)[0]
    assert "ui?.isDetailOpen()" in escape
    assert "actions.closeDetail();" in escape
    # 카드가 열린 상태의 Escape는 전체 보기가 아니라 카드 닫기다.
    assert escape.index("isDetailOpen") < escape.index("state.followId")


def test_ui_exports_detail_open_state_and_card_hider() -> None:
    source = CONTROLS.read_text(encoding="utf-8")

    assert "hideDetailCard," in source
    assert (
        'isDetailOpen: () => !elements.detailCard.classList.contains("hidden"),'
        in source
    )


def test_view_shift_follows_card_not_bare_focus() -> None:
    source = MAIN.read_text(encoding="utf-8")

    shift = source.split("function syncViewShift() {", 1)[1].split("\n}", 1)[0]
    # 시프트는 포커스만으로 유지하지 않고 카드가 열려 있을 때만 둔다.
    assert "ui.isDetailOpen()" in shift
    assert "!focused || !cardOpen" in shift


def test_close_detail_resyncs_view_shift() -> None:
    source = MAIN.read_text(encoding="utf-8")

    body = source.split("closeDetail() {", 1)[1].split("\n  },", 1)[0]
    assert "syncViewShift();" in body


def test_ribbon_click_routes_to_focus_body() -> None:
    source = CONTROLS.read_text(encoding="utf-8")

    ribbon = source.split("elements.planetRibbon.addEventListener", 1)[1].split(
        "});", 1
    )[0]
    # 카드가 열린 채 다른 행성을 눌러도 같은 포커스 경로로 간다.
    assert "actions.focusBody(button.dataset.body);" in ribbon


def test_switching_planet_while_card_open_swaps_instead_of_reopening() -> None:
    source = CONTROLS.read_text(encoding="utf-8")

    show = source.split("function showDetail(body)", 1)[1].split("\n  }", 1)[0]
    # 이미 열린 카드에서는 다시 열기 애니메이션이 아니라 교체 애니메이션을 쓴다.
    assert 'replayAnimation(elements.detailCard, "detail--swap");' in show
    assert 'replayAnimation(elements.detailCard, "detail--opening");' in show


def test_default_speed_is_three_hours_per_second() -> None:
    data = (EXPERIMENTS / "data.js").read_text(encoding="utf-8")

    assert 'export const DEFAULT_SPEED_ID = "hour3";' in data
    assert '{ id: "hour3", label: "3시간/초", daysPerSecond: 0.125 },' in data


def test_uranus_rings_use_many_narrow_bands() -> None:
    renderer = (EXPERIMENTS / "renderer.js").read_text(encoding="utf-8")

    block = renderer.split("if (planet.faintRings) {", 1)[1].split(
        "tilt.add(faintRings);", 1
    )[0]
    bands = [line for line in block.splitlines() if line.strip().startswith("[")]
    # 실제 천왕성 고리처럼 좁은 띠가 여러 개인 표를 유지한다.
    assert len(bands) >= 8
    # ε 고리가 가장 밝고, 바깥에 먼지 고리 시트가 있다.
    assert "[2.0, 0.03, 0.45, BRIGHT]," in block
    assert "[2.1, 0.1, 0.05, DUST]," in block


def test_camera_transitions_are_slower_than_one_second() -> None:
    source = MAIN.read_text(encoding="utf-8")

    assert "duration: reducedMotion ? 0.02 : 1.9," in source
    assert "duration: reducedMotion ? 0.02 : 2.1," in source
    assert "0.02 : 1.05" not in source
    assert "0.02 : 1.15" not in source


def test_every_moon_has_a_full_description() -> None:
    data = (EXPERIMENTS / "data.js").read_text(encoding="utf-8")

    moons = data.split("export const MOONS = [", 1)[1].split("\n];", 1)[0]
    # 달 포함 위성 7개 모두 설명 네 필드를 갖춘다.
    assert moons.count("highlight:") == 7
    assert moons.count("overview:") == 7
    assert moons.count("stats:") == 7
    assert moons.count("facts:") == 7
