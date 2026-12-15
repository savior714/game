"""Focused tests for seaweed-loop-02 rebuilt proof approval receipt (B26)."""

from __future__ import annotations

import json
import pathlib

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
APPROVAL_JSON = REPO_ROOT / "games/ocean-rescue/source/assets/source/art-approval.json"
CONTACT_SHEET = (
    REPO_ROOT / "games/ocean-rescue/source/assets/review/proof-art-contact-sheet.html"
)


def test_seaweed_loop_02_rebuilt_proof_approval_receipt():
    assert APPROVAL_JSON.exists()
    approval = json.loads(APPROVAL_JSON.read_text(encoding="utf-8"))
    assert approval["approvedAssetCount"] == 55
    assert approval["decision"] == "approved"
    assert approval["evidence"]["visualReviewVerdict"] == "PASS"
    assert "scene.seaweed-loop.02" in approval["approvedAliases"]


def test_seaweed_loop_02_contact_sheet_exists():
    assert CONTACT_SHEET.exists()
    content = CONTACT_SHEET.read_text(encoding="utf-8")
    assert "scene.seaweed-loop.02" in content
