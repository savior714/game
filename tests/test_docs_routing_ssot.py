from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SPACE_ROOT = ROOT / "games" / "space-explorer"
CANONICAL_SPACE_FILES = (
    SPACE_ROOT / "index.html",
    SPACE_ROOT / "main.js",
    SPACE_ROOT / "renderer.js",
    SPACE_ROOT / "controls.js",
    SPACE_ROOT / "interactions.js",
)


def test_space_explorer_plan_tracks_current_module_paths() -> None:
    plan = (ROOT / "docs" / "SPACE_EXPLORER_PLAN.md").read_text(encoding="utf-8")

    expected_paths = (
        "`games/space-explorer/index.html`",
        "`games/space-explorer/main.js`",
        "`games/space-explorer/renderer.js`",
        "`games/space-explorer/controls.js`",
        "`games/space-explorer/interactions.js`",
        "`vercel.json`",
    )
    for path in expected_paths:
        assert path in plan

    assert "`/space-explorer.html`" in plan
    assert "`games/space-explorer.html`" in plan
    assert "`space-explorer.js`" not in plan

    for path in CANONICAL_SPACE_FILES:
        assert path.is_file(), f"missing canonical Space Explorer file: {path}"
