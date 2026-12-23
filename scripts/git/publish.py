"""이 저장소 전용 게시 도구.

검증이 끝난 현재 커밋(HEAD)을 원격 main에 빨리 감기로만 올립니다.
강제 푸시, 되감기, 다른 가지로의 게시는 하지 않습니다.

- 작업 트리가 더러우면 막습니다.
- 원격 main이 HEAD의 조상이 아니면 막습니다(원격이 먼저 움직인 경우).
- 올릴 것이 있으면 fast-forward 전에 `just lint`를 돌려 실패하면 막습니다.
- 이미 원격 main과 같은 커밋이면 올릴 것이 없다고 보고합니다.
- 올린 뒤 원격 main 끝값을 다시 읽어 HEAD와 같은지 확인합니다.

사용법:
    python3 scripts/git/publish.py --repo <저장소 절대 경로>            # 게시
    python3 scripts/git/publish.py --repo <저장소 절대 경로> --dry-run  # 올리지 않고 판정만 확인
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path


def run_git(args: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        timeout=120,
    )


def git_ok(args: list[str], cwd: Path) -> bool:
    return run_git(args, cwd).returncode == 0


def git_out(args: list[str], cwd: Path) -> str:
    proc = run_git(args, cwd)
    if proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} 실패: {proc.stderr.strip()}")
    return proc.stdout.strip()


def repo_root(start: Path) -> Path:
    return Path(git_out(["rev-parse", "--show-toplevel"], start))


def head_sha(root: Path) -> str:
    return git_out(["rev-parse", "HEAD"], root)


def remote_main_sha(root: Path, remote: str) -> str | None:
    proc = run_git(["ls-remote", remote, "refs/heads/main"], root)
    if proc.returncode != 0:
        raise RuntimeError(f"원격 main 조회 실패: {proc.stderr.strip()}")
    line = proc.stdout.strip()
    if not line:
        return None
    return line.split()[0]


def working_tree_clean(root: Path) -> bool:
    return git_out(["status", "--porcelain"], root) == ""


def run_just_lint(root: Path) -> None:
    """게시 후보 커밋에서 `just lint`를 돌리고, 실패하면 막습니다."""
    try:
        proc = subprocess.run(
            ["just", "lint"],
            cwd=str(root),
            capture_output=True,
            text=True,
            timeout=900,
        )
    except FileNotFoundError as exc:
        raise RuntimeError(
            "just를 찾을 수 없습니다. just를 설치한 뒤 다시 게시하세요."
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("just lint가 시간 안에 끝나지 않았습니다.") from exc
    if proc.returncode != 0:
        detail = (proc.stdout + proc.stderr).strip()
        raise RuntimeError(f"just lint가 실패했습니다:\n{detail}")


def is_ancestor(root: Path, ancestor: str, descendant: str) -> bool:
    return git_ok(["merge-base", "--is-ancestor", ancestor, descendant], root)


def remote_url(root: Path, remote: str) -> str:
    return git_out(["remote", "get-url", remote], root)


def publish(
    start: Path,
    remote: str = "origin",
    dry_run: bool = False,
    allow_local_remote: bool = False,
) -> dict[str, str]:
    """현재 커밋을 원격 main에 빨리 감기로 게시합니다."""
    root = repo_root(start)
    url = remote_url(root, remote)
    is_local = url.startswith(("/", "file:", ".", "~"))
    if is_local and not allow_local_remote:
        raise RuntimeError(
            "로컬 원격으로는 게시하지 않습니다. 테스트에서만 --allow-local-remote를 씁니다."
        )
    if not is_local and not url.rstrip("/").removesuffix(".git").endswith("game"):
        raise RuntimeError(f"이 저장소가 아닌 원격입니다: {url}")

    if not working_tree_clean(root):
        raise RuntimeError(
            "작업 트리가 더럽습니다. 먼저 커밋하거나 되돌린 뒤 게시하세요."
        )

    run_git(["fetch", remote, "main"], root)
    candidate = head_sha(root)
    remote_tip = remote_main_sha(root, remote)

    if remote_tip == candidate:
        return {"status": "ALREADY_PRESENT", "sha": candidate, "remote": remote}
    if remote_tip is not None and not is_ancestor(root, remote_tip, candidate):
        raise RuntimeError(
            "원격 main이 먼저 움직였습니다. 강제 푸시는 하지 않으니 "
            "최신 main 위로 다시 얹은 뒤 검증하고 게시하세요."
        )
    run_just_lint(root)

    if dry_run:
        return {"status": "WOULD_PUBLISH", "sha": candidate, "remote": remote}

    proc = run_git(["push", remote, f"{candidate}:refs/heads/main"], root)
    if proc.returncode != 0:
        raise RuntimeError(f"게시 실패: {proc.stderr.strip()}")
    after = remote_main_sha(root, remote)
    if after != candidate:
        raise RuntimeError("게시 후 원격 끝값이 커밋과 다릅니다.")
    return {"status": "PUBLISHED", "sha": candidate, "remote": remote}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="게임 저장소 게시 도구 (빨리 감기만 허용)"
    )
    parser.add_argument("--repo", default=".", help="저장소 경로 (기본값: 현재 폴더)")
    parser.add_argument(
        "--dry-run", action="store_true", help="올리지 않고 판정만 확인"
    )
    parser.add_argument("--remote", default="origin", help="원격 이름 (기본값: origin)")
    parser.add_argument(
        "--allow-local-remote",
        action="store_true",
        help="로컬 경로 원격을 허용 (시험용)",
    )
    args = parser.parse_args(argv)
    try:
        result = publish(
            Path(args.repo),
            remote=args.remote,
            dry_run=args.dry_run,
            allow_local_remote=args.allow_local_remote,
        )
    except RuntimeError as exc:
        print(f"BLOCKED: {exc}")
        return 1
    print(f"{result['status']}: {result['sha']} -> {result['remote']}/main")
    return 0


if __name__ == "__main__":
    sys.exit(main())
