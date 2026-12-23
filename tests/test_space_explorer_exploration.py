"""태양계 3D 탐험대 — 탐사 콘텐츠·진행 기록·크기 계산 계약 (Node 실행)."""

from __future__ import annotations

import json
import re
import subprocess
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPACE_DIR = ROOT / "games" / "space-explorer"
PROGRESS_KEY = "aiden_space_explorer_v1"


def run_node(source: str):
    completed = subprocess.run(
        ["node", "--input-type=module", "--eval", textwrap.dedent(source)],
        check=True,
        capture_output=True,
        text=True,
        cwd=SPACE_DIR,
    )
    return json.loads(completed.stdout.strip())


def read(name: str) -> str:
    return (SPACE_DIR / name).read_text(encoding="utf-8")


def test_every_body_has_complete_exploration_content() -> None:
    payload = run_node(
        """
        import { ALL_BODIES } from "./data.js";
        import { EXPLORATION, MISSIONS, TOUR_STOPS, findPoint } from "./content.js";

        console.log(JSON.stringify({
          bodies: ALL_BODIES.map((b) => ({
            id: b.id,
            ready: Boolean(b.radiusKm && b.gravity && b.focusDistance && b.highlight && b.overview)
              && b.stats.length === 4 && b.facts.length === 3,
          })),
          content: EXPLORATION,
          missions: MISSIONS,
          tour: TOUR_STOPS.map((stop) => stop.body),
          goalsExist: MISSIONS.every(({ goal }) =>
            goal.type === "discover" ? Boolean(findPoint(goal.body, goal.point))
              : goal.body ? goal.body in EXPLORATION : true),
        }));
        """
    )

    ids = [body["id"] for body in payload["bodies"]]
    assert len(ids) == len(set(ids)) == 17
    assert all(body["ready"] for body in payload["bodies"])
    assert set(payload["content"]) == set(ids)
    assert set(payload["tour"]) <= set(ids)
    assert payload["goalsExist"] is True

    for body_id, content in payload["content"].items():
        points = content["points"]
        assert points and content["quiz"], body_id
        assert len({point["id"] for point in points}) == len(points), body_id
        for point in points:
            assert -180 <= point["lon"] <= 180, (body_id, point["id"])
            assert ("ring" in point) != ("lat" in point), (body_id, point["id"])
            assert point["title"] and point["clue"] and point["story"]
        for question in content["quiz"]:
            assert len(question["options"]) == len(set(question["options"])) == 3
            assert question["answer"] in (0, 1, 2)
            assert question["why"]


def test_answers_are_not_always_in_the_same_place() -> None:
    answers = run_node(
        """
        import { EXPLORATION } from "./content.js";
        console.log(JSON.stringify(
          Object.values(EXPLORATION).flatMap((b) => b.quiz.map((q) => q.answer))));
        """
    )

    for slot in (0, 1, 2):
        assert answers.count(slot) >= len(answers) // 5


def test_badge_requires_every_point_and_missions_run_in_order() -> None:
    payload = run_node(
        """
        import { applyEvent, createProgress, currentMission, score } from "./progress.js";
        import { pointsOf } from "./content.js";

        const p = createProgress();
        // 아직 차례가 아닌 미션의 행동은 미션을 끝내지 않는다.
        const early = applyEvent(p, { type: "visit", body: "venus" });
        const locked = applyEvent(p, { type: "badge", body: "earth" });
        const first = applyEvent(p, { type: "visit", body: "earth" });
        const second = applyEvent(p, { type: "discover", body: "earth", point: "seoul" });
        const repeat = applyEvent(p, { type: "discover", body: "earth", point: "seoul" });
        const unknown = applyEvent(p, { type: "discover", body: "earth", point: "nope" });
        const venusAgain = applyEvent(p, { type: "visit", body: "venus" });
        for (const point of pointsOf("earth")) applyEvent(p, { type: "discover", body: "earth", point: point.id });
        const badge = applyEvent(p, { type: "badge", body: "earth" });
        console.log(JSON.stringify({
          early: early.mission, locked: locked.changed, first: first.mission?.id, second: second.mission?.id,
          repeat: repeat.changed, unknown: unknown.changed, venusAgain: venusAgain.mission?.id,
          badge: badge.changed, badges: p.badges, score: score(p), next: currentMission(p).id,
        }));
        """
    )

    assert payload["early"] is None
    assert payload["locked"] is False
    assert payload["first"] == "hello-earth"
    assert payload["second"] == "first-scan"
    assert payload["repeat"] is False
    assert payload["unknown"] is False
    assert payload["venusAgain"] == "hottest"
    assert payload["badge"] is True and payload["badges"] == ["earth"]
    assert payload["score"] == 3 * 10 + 20 + 3 * 20
    assert payload["next"] == "olympus"


def test_the_whole_adventure_can_be_completed() -> None:
    payload = run_node(
        """
        import { applyEvent, createProgress, currentMission, rankOf } from "./progress.js";
        import { EXPLORATION } from "./content.js";

        const p = createProgress();
        for (const [body, { points }] of Object.entries(EXPLORATION)) {
          for (const point of points) applyEvent(p, { type: "discover", body, point: point.id });
          applyEvent(p, { type: "badge", body });
        }
        applyEvent(p, { type: "travel", days: 400 });
        applyEvent(p, { type: "tour" });
        for (let i = 0; i < 40 && currentMission(p); i += 1) {
          const { goal } = currentMission(p);
          applyEvent(p, goal.type === "compare" ? { type: "compare", bodies: goal.bodies }
            : { type: goal.type, body: goal.body, point: goal.point });
        }
        const rank = rankOf(p);
        console.log(JSON.stringify({ left: currentMission(p), top: rank.next, name: rank.name }));
        """
    )

    assert payload["left"] is None
    assert payload["top"] is None
    assert payload["name"] == "태양계 박사"


def test_saved_progress_is_sanitized_and_never_loses_other_records() -> None:
    payload = run_node(
        """
        import { PROGRESS_KEY, applyEvent, createProgress, loadProgress, saveProgress } from "./progress.js";

        const store = new Map();
        const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
        store.set(PROGRESS_KEY, "{broken");
        const broken = loadProgress(storage);
        store.set(PROGRESS_KEY, JSON.stringify({
          visited: ["earth", "earth", "nibiru", 3], badges: "earth", missions: ["nope"],
          found: { mars: ["olympus", "fake"], nibiru: ["x"], __proto__: ["y"] },
          stats: { travelDays: -4, tours: "2" }, compared: ["earth|jupiter", "earth"],
        }));
        const clean = loadProgress(storage);
        // 다른 기기에서 동기화된 기록이 먼저 저장되어 있어도 덮어쓰지 않는다.
        const local = createProgress();
        applyEvent(local, { type: "visit", body: "moon" });
        saveProgress(storage, local);
        const denied = saveProgress({ getItem() { throw new Error(); }, setItem() { throw new Error(); } }, local);
        console.log(JSON.stringify({ key: PROGRESS_KEY, broken, clean, merged: loadProgress(storage), denied }));
        """
    )

    assert payload["key"] == PROGRESS_KEY
    assert payload["broken"]["badges"] == []
    clean = payload["clean"]
    assert clean["visited"] == ["earth"]
    assert clean["badges"] == [] and clean["missions"] == []
    assert clean["found"] == {"mars": ["olympus"]}
    assert clean["stats"] == {"travelDays": 0, "tours": 0}
    assert clean["compared"] == ["earth|jupiter"]
    assert set(payload["merged"]["visited"]) == {"earth", "moon"}
    assert payload["merged"]["found"] == {"mars": ["olympus"]}
    assert payload["denied"] is False


def test_progress_follows_the_account_and_the_guardian_backup() -> None:
    for path in ("sync/sync-engine.js", "reward/guardian/local-backup.js"):
        source = (ROOT / "learning" / path).read_text(encoding="utf-8")
        keys = re.search(r"GAME_PROGRESS_KEYS = [^\]]+\]", source).group(0)
        assert f"'{PROGRESS_KEY}'" in keys, path


def test_size_comparison_uses_real_proportions() -> None:
    payload = run_node(
        """
        import { compareSizes, particle, weightOn } from "./physics.js";
        console.log(JSON.stringify({
          jupiter: compareSizes("earth", "jupiter"),
          same: compareSizes("neptune", "uranus").headline,
          moon: weightOn("moon", 30),
          final: particle("달", "이", "가"), open: particle("지구", "이", "가"),
        }));
        """
    )

    assert payload["jupiter"]["headline"] == "목성의 지름은 지구의 약 11배예요"
    assert "약 1,300개" in payload["jupiter"]["detail"]
    assert payload["same"] == "천왕성과 해왕성은 크기가 거의 같아요"
    assert payload["moon"] == "5"
    assert payload["final"] == "달이" and payload["open"] == "지구가"
    assert "radiusKm" in read("compare-scene.js")
    assert "displayRadius" not in read("compare-scene.js")


def test_orbit_trail_phase_matches_the_planet_position() -> None:
    gaps = run_node(
        """
        import { ORBITING_BODIES } from "./data.js";
        import { orbitPathPoints, orbitPhase, visualOrbitPosition } from "./simulation.js";
        console.log(JSON.stringify(ORBITING_BODIES.map(({ id, orbit }) => {
          const points = orbitPathPoints(orbit, 720);
          const at = points[Math.round(orbitPhase(orbit, 9500) * 720) % 720];
          const p = visualOrbitPosition(orbit, 9500);
          return [id, Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) / Math.hypot(p.x, p.y, p.z)];
        })));
        """
    )

    for body_id, gap in gaps:
        assert gap < 0.02, body_id


def test_page_has_no_font_cdn_and_no_emoji_chrome() -> None:
    html = read("index.html")

    assert "fonts.googleapis.com" not in html
    assert "PretendardVariable.woff2" in html
    for name in ("index.html", "controls.js", "main.js", "data.js", "content.js"):
        assert not re.search("[\U0001f300-\U0001faff]", read(name)), name


def test_every_icon_reference_is_defined() -> None:
    icons = read("icons.js")
    defined = set(re.findall(r"^  (\w+): '<", icons, re.MULTILINE))
    used = set(re.findall(r'data-icon="(\w+)"', read("index.html")))
    used |= set(re.findall(r'\bicon\("(\w+)"\)', read("controls.js")))
    used |= set(re.findall(r'kind: "(mission|badge|calendar)"', read("main.js")))

    assert used <= defined, used - defined


def test_dialog_and_mode_contracts() -> None:
    html = read("index.html")
    main = read("main.js")

    for dialog in ("codex-modal", "date-modal", "settings-modal", "help-modal"):
        assert f'<dialog id="{dialog}"' in html
    assert 'id="start-btn"' in html
    assert 'state.mode = "intro";' in main
    # 이야기를 읽는 동안에는 시간이 흐르지 않는다.
    assert "if (!storyOpen) advanceSimulation(state, dt);" in main
    # 크기 비교 중 캔버스를 눌러도 보이지 않는 탐험 장면이 반응하지 않는다.
    assert 'if (state.mode !== "compare") actions.focusBody(id);' in main
