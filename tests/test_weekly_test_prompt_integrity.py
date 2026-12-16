"""주간 시험 본문 무결성 - 정답 단어가 본문에 그대로 나오지 않는지 검증.

`weekly-test-engine.js`의 `buildTestSet`을 실제로 실행합니다.
- 학원 설명이 정답 단어와 같으면 본문으로 쓰지 않습니다.
- 그때는 한국어 뜻을 대신 씁니다.
- 둘 다 없으면 빈 본문을 두고 화면에서 숨깁니다.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
STORE_JS = ROOT / "learning/english/weekly-vocabulary-store.js"
WEEKLY_TEST_ENGINE_JS = ROOT / "learning/english/weekly-test/weekly-test-engine.js"
WEEKLY_TEST_UI_JS = ROOT / "learning/english/weekly-test/weekly-test-ui.js"

HARNESS = """
const window = globalThis;
const storageMap = {};
window.localStorage = {
  getItem(k) { return Object.prototype.hasOwnProperty.call(storageMap, k) ? storageMap[k] : null; },
  setItem(k, v) { storageMap[k] = String(v); },
  removeItem(k) { delete storageMap[k]; }
};
__STORE__
__ENGINE__
const Store = window.WeeklyVocabularyStore;
const setId = '2026-12-16';
Store.saveLocalMutation({
  schemaVersion: 1,
  setId,
  testDate: setId,
  title: 't',
  items: [
    Store.createItem(setId, { word: 'washbasin', academyDescription: 'washbasin', ko: '', icon: '' }),
    Store.createItem(setId, { word: 'mouth', academyDescription: 'mouth', ko: '입', icon: '' }),
    Store.createItem(setId, { word: 'planet', academyDescription: 'a round object in space', ko: '행성', icon: '' }),
  ]
});
const items = window.WeeklyTestEngine.buildTestSet().items;
console.log(JSON.stringify(items.map(it => ({ answer: it.answer, prompt: it.prompt }))));
"""


def _node() -> str:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행 파일을 찾을 수 없습니다.")
    return node


@pytest.fixture(scope="module")
def prompts() -> dict[str, str]:
    harness = HARNESS.replace(
        "__STORE__", STORE_JS.read_text(encoding="utf-8")
    ).replace("__ENGINE__", WEEKLY_TEST_ENGINE_JS.read_text(encoding="utf-8"))
    result = subprocess.run(
        [_node(), "-e", harness],
        check=True,
        capture_output=True,
        text=True,
        timeout=30,
    )
    return {item["answer"]: item["prompt"] for item in json.loads(result.stdout)}


def test_word_is_not_used_as_its_own_prompt(prompts: dict[str, str]) -> None:
    assert prompts["washbasin"] == "", "단어 자신이 본문으로 나오면 안 된다"


def test_korean_meaning_replaces_the_word(prompts: dict[str, str]) -> None:
    assert prompts["mouth"] == "입", "단어가 본문이면 한국어 뜻을 대신 써야 한다"


def test_real_definition_is_kept(prompts: dict[str, str]) -> None:
    assert prompts["planet"] == "a round object in space", (
        "정상 설명은 그대로 써야 한다"
    )


def test_ui_hides_empty_prompt() -> None:
    content = WEEKLY_TEST_UI_JS.read_text(encoding="utf-8")
    assert "currentItem.prompt ? '' : 'none'" in content
