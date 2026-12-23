"""Guard stable target-device release and performance policy."""

from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parent.parent
REFERENCE = (
    REPO_ROOT / "docs" / "plans" / "PLAN_ocean_rescue_vite_esm_typescript_migration.md"
)


def _target_device_section(reference: str) -> str:
    section = reference.split("## 6. Target-device policy", maxsplit=1)[1]
    return section.split("## 7.", maxsplit=1)[0]


def test_release_smoke_and_performance_harness_have_distinct_roles() -> None:
    section = _target_device_section(REFERENCE.read_text(encoding="utf-8"))

    # release acceptance와 성능 측정은 다른 역할이다.
    assert "release acceptance로 확인한다" in section
    assert "canonical numeric FPS SLA는 현재 고정하지 않는다" in section
    assert (
        "reproducible performance harness는 실제 필요/측정 가설이 생길 때 별도 작업으로 수행한다"
        in section
    )


def test_target_device_policy_is_product_contract_not_schedule_state() -> None:
    section = _target_device_section(REFERENCE.read_text(encoding="utf-8"))

    assert "release acceptance" in section
    assert "Next executable work package" not in section
    assert "Current scheduling authority" not in section
    assert "WP COMPLETE" not in section
