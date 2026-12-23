"""게임 저장소 게시 도구 시험 (로컬 원격으로만 확인)."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

from scripts.git.publish import is_ancestor, publish, working_tree_clean

pytestmark = pytest.mark.skipif(
    shutil.which("just") is None,
    reason="게시 검사는 just lint를 쓰므로 just가 설치된 환경에서만 시험합니다",
)

GIT_ENV = {
    "GIT_AUTHOR_NAME": "Test",
    "GIT_AUTHOR_EMAIL": "test@example.test",
    "GIT_COMMITTER_NAME": "Test",
    "GIT_COMMITTER_EMAIL": "test@example.test",
}


def git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        env={**GIT_ENV},
        timeout=30,
    )
    assert proc.returncode == 0, proc.stderr
    return proc.stdout.strip()


@pytest.fixture
def repo(tmp_path: Path) -> tuple[Path, Path]:
    work = tmp_path / "game"
    remote = tmp_path / "remote.git"
    work.mkdir()
    git(work, "init", "-b", "main")
    (work / "a.txt").write_text("one\n", encoding="utf-8")
    (work / "Justfile").write_text("lint:\n    @true\n", encoding="utf-8")
    git(work, "add", ".")
    git(work, "commit", "-m", "one")
    git(work, "init", "--bare", str(remote))
    git(work, "remote", "add", "origin", str(remote))
    git(work, "push", "origin", "HEAD:refs/heads/main")
    return work, remote


def commit_file(work: Path, name: str, text: str, message: str) -> str:
    (work / name).write_text(text, encoding="utf-8")
    git(work, "add", ".")
    git(work, "commit", "-m", message)
    return git(work, "rev-parse", "HEAD")


def test_publish_fast_forwards_local_remote(repo: tuple[Path, Path]) -> None:
    work, remote = repo
    sha = commit_file(work, "b.txt", "two\n", "two")
    result = publish(work, dry_run=True, allow_local_remote=True)
    assert result["status"] == "WOULD_PUBLISH"
    assert result["sha"] == sha

    result = publish(work, allow_local_remote=True)
    assert result["status"] == "PUBLISHED"
    assert git(remote, "rev-parse", "refs/heads/main") == sha

    again = publish(work, allow_local_remote=True)
    assert again["status"] == "ALREADY_PRESENT"


def test_publish_blocks_dirty_tree(repo: tuple[Path, Path]) -> None:
    work, _remote = repo
    (work / "a.txt").write_text("dirty\n", encoding="utf-8")
    assert working_tree_clean(work) is False
    with pytest.raises(RuntimeError, match="더럽습니다"):
        publish(work, allow_local_remote=True)


def test_publish_blocks_when_remote_moved(repo: tuple[Path, Path]) -> None:
    work, remote = repo
    other = remote.parent / "other"
    git(remote.parent, "clone", str(remote), "other")
    commit_file(other, "c.txt", "remote\n", "remote move")
    git(other, "push", "origin", "HEAD:refs/heads/main")

    local_sha = commit_file(work, "b.txt", "local\n", "local move")
    remote_tip = git(remote, "rev-parse", "refs/heads/main")
    assert is_ancestor(work, remote_tip, local_sha) is False
    with pytest.raises(RuntimeError, match="먼저 움직였습니다"):
        publish(work, allow_local_remote=True)


def test_publish_blocks_when_just_lint_fails(repo: tuple[Path, Path]) -> None:
    work, remote = repo
    (work / "Justfile").write_text("lint:\n    @exit 1\n", encoding="utf-8")
    git(work, "add", "Justfile")
    git(work, "commit", "-m", "failing lint")
    remote_tip = git(remote, "rev-parse", "refs/heads/main")

    with pytest.raises(RuntimeError, match="just lint"):
        publish(work, allow_local_remote=True)

    assert git(remote, "rev-parse", "refs/heads/main") == remote_tip


def test_publish_dry_run_also_checks_lint(repo: tuple[Path, Path]) -> None:
    work, _remote = repo
    (work / "Justfile").write_text("lint:\n    @exit 1\n", encoding="utf-8")
    git(work, "add", "Justfile")
    git(work, "commit", "-m", "failing lint")

    with pytest.raises(RuntimeError, match="just lint"):
        publish(work, dry_run=True, allow_local_remote=True)
