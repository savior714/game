"""Tests for Phase 1 — Analyzer (analyzer.py)."""

from __future__ import annotations

import pytest

from scripts.agent.orchestration.spec import WorkSpec, FileGroup
from scripts.agent.orchestration.analyzer import analyze, estimate_parallelism


class TestAnalyze:
    def test_single_file_group(self):
        ws = WorkSpec(
            description="Refactor UI",
            file_groups=[
                FileGroup(
                    domain_path="learning/math/", files=["index.html", "main.js"]
                ),
            ],
            success_criteria=["Layout matches design"],
        )
        tasks = analyze(ws)
        assert len(tasks) == 1
        assert tasks[0].task_id == "T1"
        assert "learning/math/" in tasks[0].description
        assert "index.html" in tasks[0].target_paths

    def test_multiple_file_groups(self):
        ws = WorkSpec(
            description="Refactor UI",
            file_groups=[
                FileGroup(
                    domain_path="learning/math/", files=["learning/math/index.html"]
                ),
                FileGroup(
                    domain_path="learning/english/",
                    files=["learning/english/index.html"],
                ),
                FileGroup(
                    domain_path="learning/korean/", files=["learning/korean/index.html"]
                ),
            ],
        )
        tasks = analyze(ws)
        assert len(tasks) == 3
        assert [t.task_id for t in tasks] == ["T1", "T2", "T3"]

    def test_task_scopes_are_domain_isolated(self):
        ws = WorkSpec(
            description="Refactor",
            file_groups=[
                FileGroup(
                    domain_path="learning/math/", files=["learning/math/index.html"]
                ),
                FileGroup(
                    domain_path="learning/english/",
                    files=["learning/english/index.html"],
                ),
            ],
        )
        tasks = analyze(ws)
        assert "learning/math/" in tasks[0].scope
        assert "learning/english/" in tasks[1].scope
        assert "other domain" in tasks[0].scope.lower()

    def test_empty_file_groups_raises(self):
        with pytest.raises(ValueError, match="file_groups must not be empty"):
            WorkSpec(description="test", file_groups=[])

    def test_tasks_have_no_circular_dependencies(self):
        ws = WorkSpec(
            description="test",
            file_groups=[
                FileGroup(domain_path="learning/math/", files=["a.html"]),
                FileGroup(domain_path="learning/english/", files=["b.html"]),
            ],
        )
        tasks = analyze(ws)
        for t in tasks:
            assert t.dependencies == []

    def test_goal_uses_first_success_criteria(self):
        ws = WorkSpec(
            description="test",
            file_groups=[FileGroup(domain_path="learning/math/", files=["a.html"])],
            success_criteria=["Criterion A", "Criterion B"],
        )
        tasks = analyze(ws)
        assert "Criterion A" in tasks[0].goal


class TestEstimateParallelism:
    def test_empty_tasks_defaults_to_cap(self):
        # Edge case: 0 files → defaults to min cap (min(max(0,2),3) = 2)
        n = estimate_parallelism([])
        assert n == 2

    def test_five_files_or_less(self):
        tasks = analyze(
            WorkSpec(
                description="test",
                file_groups=[
                    FileGroup(domain_path="learning/math/", files=["a", "b"]),
                    FileGroup(domain_path="learning/english/", files=["c", "d"]),
                    FileGroup(domain_path="learning/korean/", files=["e"]),
                ],
            )
        )
        # 5 files total, 3 tasks → min(max(3,2),3) = 3
        n = estimate_parallelism(tasks)
        assert 2 <= n <= 3

    def test_more_than_five_files(self):
        tasks = analyze(
            WorkSpec(
                description="test",
                file_groups=[
                    FileGroup(domain_path="learning/math/", files=["a", "b", "c"]),
                    FileGroup(domain_path="learning/english/", files=["d", "e", "f"]),
                    FileGroup(domain_path="learning/korean/", files=["g", "h"]),
                ],
            )
        )
        # 8 files total, 3 tasks → min(max(3,4),5) = 4
        n = estimate_parallelism(tasks)
        assert 3 <= n <= 5
