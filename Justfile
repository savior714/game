# Justfile - Single Entry Pipeline (AidenGame + bootstrap kernel)

default:
    @just --list

# --- Bootstrap kernel ---

verify *args="":
    @bash verify.sh {{args}}

verify-all:
    @VERIFY_ALL_TESTS=1 bash verify.sh

lint-turn-end:
    @echo "Turn-end gate (AidenGame)"
    @just verify

# --- Development ---

# Sync dependencies and environment
sync:
    uv sync

# Run all checks without repeating verify.sh coverage
ci:
    @echo "Running AidenGame CI..."
    @just typecheck
    @just verify

# --- Steps ---

# Python: ruff over tests/scripts/tools. JS: Biome over the app code.
# A game source build with its own biome.json (games/astro-voxel-math/source) is a
# separate project root, so it is left out of the path list to avoid a root conflict.
lint:
    uv run ruff check tests scripts tools
    uv run ruff format --check tests scripts tools
    @targets="learning shared"; \
    for dir in games/*/; do \
        [ -f "${dir}source/biome.json" ] || targets="$targets $dir"; \
    done; \
    for file in ./*.js; do \
        [ -e "$file" ] && targets="$targets $file"; \
    done; \
    npx --yes @biomejs/biome@2.6.12 lint $targets

typecheck:
    @targets="scripts/verify_korean_text.py scripts/verify_korean_js.py scripts/verify/lint_dotenv.py scripts/verify/staged_secret_gate.py tools/mcp_call_wrapper.py"; \
    if command -v ty >/dev/null 2>&1; then \
        ty check $targets; \
    elif command -v pyright >/dev/null 2>&1; then \
        pyright $targets; \
    else \
        echo "❌ required type checker unavailable: install ty or pyright"; \
        exit 1; \
    fi

# Fast unit & contract tests (excludes browser and live, timeout=30s)
test:
    uv run pytest tests

# Browser automation E2E tests (Playwright) with 60s timeout
test-browser:
    uv run pytest -m browser -o "addopts=-q --timeout=60" tests

# Live external and real DB tests with 60s timeout
test-live:
    uv run pytest -m live -o "addopts=-q --timeout=60" tests

# Full test suite across all tiers with 60s timeout safety
test-all:
    uv run pytest -m "" -o "addopts=-q --timeout=60" tests

# Disposable PostgreSQL test environment setup for weekly ingestion
test-pg-setup:
    @bash scripts/setup_test_db.sh

# Run real database acceptance tests (fails closed if container is not available)
test-real-db:
    WEEKLY_INGESTION_REAL_DB_REQUIRED=1 uv run pytest tests/test_weekly_english_ingestion_real_db.py -v

# Survey the current weekly English vocabulary set (token: WEEKLY_AGENT_TOKEN or ~/.config/aiden/weekly-agent-token)
audit-weekly-words:
    node scripts/register-weekly-english-set.mjs --audit

# Survey a saved weekly payload or guardian backup file without a token
audit-weekly-words-file file:
    node scripts/register-weekly-english-set.mjs --audit-file {{file}}

# Load the bundled English dictionary into the server spelling table (reads DATABASE_URL)
seed-english-dictionary:
    bash scripts/seed_english_dictionary.sh

# Rebuild the canonical Ocean Rescue standalone artifact (Vite production bundle)
build-ocean-rescue:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    uv run python scripts/ocean_rescue/validate_pixi_vendor.py
    uv run python scripts/ocean_rescue/validate_atlases.py \
        --packet games/ocean-rescue/source/assets/source/art-packet.json \
        --approval games/ocean-rescue/source/assets/source/art-approval.json \
        --generated-dir games/ocean-rescue/source/assets/generated
    uv run python scripts/ocean_rescue/build_render_assets_registry.py \
        --atlas-dir games/ocean-rescue/source/assets/generated \
        --output games/ocean-rescue/source/src/render-assets.generated.js
    @cd games/ocean-rescue/source && corepack pnpm exec vite build --config vite.production.config.ts
    uv run python scripts/ocean_rescue/build_single_html.py \
        --mode production \
        --manifest games/ocean-rescue/source/src/build-manifest.json \
        --output games/ocean-rescue/index.html \
        --bundle games/ocean-rescue/source/dist/ocean-rescue-app.js \
        --metadata games/ocean-rescue/source/dist/production-bundle-metadata.json

# Proof-only: rebuild the pre-WP-21 legacy ordered-script artifact to dist/ (no canonical rewrite)
build-ocean-rescue-legacy-proof:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    uv run python scripts/ocean_rescue/validate_pixi_vendor.py
    uv run python scripts/ocean_rescue/validate_atlases.py \
        --packet games/ocean-rescue/source/assets/source/art-packet.json \
        --approval games/ocean-rescue/source/assets/source/art-approval.json \
        --generated-dir games/ocean-rescue/source/assets/generated
    uv run python scripts/ocean_rescue/build_render_assets_registry.py \
        --atlas-dir games/ocean-rescue/source/assets/generated \
        --output games/ocean-rescue/source/src/render-assets.generated.js
    uv run python scripts/ocean_rescue/build_single_html.py \
        --mode legacy \
        --manifest games/ocean-rescue/source/src/build-manifest.legacy.json \
        --output games/ocean-rescue/source/dist/legacy-rollback.html

# Verify the proof-only legacy artifact matches the pre-WP-21 artifact shape
check-ocean-rescue-legacy-proof:
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py::test_legacy_rollback_produces_ordered_scripts -q

# Verify that the tracked Ocean Rescue artifact matches a clean production rebuild
check-ocean-rescue-drift:
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q

# OPERATIONAL ROLLBACK: rebuild canonical games/ocean-rescue/index.html with the legacy ordered-script pipeline (rewrites tracked artifact)
rollback-ocean-rescue-to-legacy:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    uv run python scripts/ocean_rescue/validate_pixi_vendor.py
    uv run python scripts/ocean_rescue/validate_atlases.py \
        --packet games/ocean-rescue/source/assets/source/art-packet.json \
        --approval games/ocean-rescue/source/assets/source/art-approval.json \
        --generated-dir games/ocean-rescue/source/assets/generated
    uv run python scripts/ocean_rescue/build_render_assets_registry.py \
        --atlas-dir games/ocean-rescue/source/assets/generated \
        --output games/ocean-rescue/source/src/render-assets.generated.js
    uv run python scripts/ocean_rescue/build_single_html.py \
        --mode legacy \
        --manifest games/ocean-rescue/source/src/build-manifest.legacy.json \
        --output games/ocean-rescue/index.html

# Verify the operational rollback/restore state transition (canonical artifact switches both directions)
check-ocean-rescue-rollback:
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py::test_operational_rollback_restores_legacy_and_bundle -q

# Build Ocean Rescue deterministic 2× atlas pipeline
build-ocean-rescue-atlases:
    DYLD_LIBRARY_PATH=/opt/homebrew/opt/cairo/lib uv run python scripts/ocean_rescue/build_atlases.py \
        --packet games/ocean-rescue/source/assets/source/art-packet.json \
        --approval games/ocean-rescue/source/assets/source/art-approval.json \
        --output-dir games/ocean-rescue/source/assets/generated

# Verify Ocean Rescue atlas pipeline
check-ocean-rescue-atlases:
    uv run pytest -q tests/test_ocean_rescue_atlas_pipeline.py

# Build render package (vendor + Vite bundle + atlas registry + single HTML)
build-ocean-rescue-render-package:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    uv run python scripts/ocean_rescue/validate_pixi_vendor.py
    uv run python scripts/ocean_rescue/validate_atlases.py \
        --packet games/ocean-rescue/source/assets/source/art-packet.json \
        --approval games/ocean-rescue/source/assets/source/art-approval.json \
        --generated-dir games/ocean-rescue/source/assets/generated
    uv run python scripts/ocean_rescue/build_render_assets_registry.py \
        --atlas-dir games/ocean-rescue/source/assets/generated \
        --output games/ocean-rescue/source/src/render-assets.generated.js
    @cd games/ocean-rescue/source && corepack pnpm exec vite build --config vite.production.config.ts
    uv run python scripts/ocean_rescue/build_single_html.py \
        --mode production \
        --manifest games/ocean-rescue/source/src/build-manifest.json \
        --output games/ocean-rescue/index.html \
        --bundle games/ocean-rescue/source/dist/ocean-rescue-app.js \
        --metadata games/ocean-rescue/source/dist/production-bundle-metadata.json

# Check render package integrity
check-ocean-rescue-render-package:
    uv run pytest -q \
        tests/test_ocean_rescue_render_packaging.py \
        tests/test_ocean_rescue_artifact_drift.py

# --- Ocean Rescue Node & build-tooling boundary (WP-10) ---

# Verify the active Node is exactly games/ocean-rescue/source/.node-version
check-ocean-rescue-node-version:
    @expected="$(cat games/ocean-rescue/source/.node-version)"; \
    actual="$(node -p 'process.versions.node')"; \
    if [ "$expected" != "$actual" ]; then \
        echo "❌ Node version mismatch: expected=$expected actual=$actual"; \
        exit 1; \
    fi; \
    echo "✅ Node $actual matches .node-version"

# Verify project pnpm (corepack) is exactly the packageManager pin
check-ocean-rescue-pnpm-version:
    @expected="$(python3 -c 'import json; print(json.load(open("games/ocean-rescue/source/package.json"))["packageManager"].split("+")[0].split("@")[1])')"; \
    actual="$(cd games/ocean-rescue/source && corepack pnpm --version)"; \
    if [ "$expected" != "$actual" ]; then \
        echo "❌ pnpm version mismatch: expected=$expected actual=$actual"; \
        exit 1; \
    fi; \
    echo "✅ project pnpm $actual matches packageManager"

# Sync Ocean Rescue Node dependencies from the frozen lockfile
sync-ocean-rescue-node:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    @cd games/ocean-rescue/source && corepack pnpm install --frozen-lockfile

# Run the Ocean Rescue TypeScript baseline (no source emit)
typecheck-ocean-rescue:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    @cd games/ocean-rescue/source && corepack pnpm exec tsc --project tsconfig.json --noEmit

# Run the focused WP-31A typed profile verification bundle
check-ocean-rescue-typed-profile:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp31a_typed_profile.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_profile_choice.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_wp11_dev_server.py -q
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Run the focused WP-31B typed static catalog group verification bundle
check-ocean-rescue-typed-static-catalogs:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp31b_typed_static_catalogs.py -q
    uv run pytest tests/test_ocean_rescue_mission_progression.py -q
    uv run pytest tests/test_ocean_rescue_gup_selection.py -q
    uv run pytest tests/test_ocean_rescue_launch_presentation.py -q
    uv run pytest tests/test_ocean_rescue_wp31a_typed_profile.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q
    uv run pytest tests/test_ocean_rescue_wp11_dev_server.py -q
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Run the focused WP-31C typed core state/travel verification bundle
check-ocean-rescue-typed-core-state-travel:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp31c_typed_core_state_travel.py -q
    uv run pytest tests/test_ocean_rescue_state_machine.py -q
    uv run pytest tests/test_ocean_rescue_travel_movement.py -q
    uv run pytest tests/test_ocean_rescue_launch_presentation.py -q
    uv run pytest tests/test_ocean_rescue_wp31b_typed_static_catalogs.py -q
    uv run pytest tests/test_ocean_rescue_wp31a_typed_profile.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q
    uv run pytest tests/test_ocean_rescue_wp11_dev_server.py -q
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Run the focused WP-32A shared typed runtime ABI verification bundle
check-ocean-rescue-shared-runtime-abi-types:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp32a_shared_runtime_abi_types.py -q
    uv run pytest tests/test_ocean_rescue_wp31c_typed_core_state_travel.py -q
    uv run pytest tests/test_ocean_rescue_wp31b_typed_static_catalogs.py -q
    uv run pytest tests/test_ocean_rescue_wp31a_typed_profile.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    uv run pytest tests/test_ocean_rescue_wp20_shadow_bundle.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Run the focused WP-32B pointer coordinate / renderer adapter verification bundle
check-ocean-rescue-pointer-renderer-boundary:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp32b_pointer_renderer_boundary.py -q
    uv run pytest tests/test_ocean_rescue_travel_movement.py -q
    uv run pytest tests/test_ocean_rescue_render_runtime.py -q
    uv run pytest tests/test_ocean_rescue_sea_turtle_interaction.py -q
    uv run pytest tests/test_ocean_rescue_crab_interaction.py -q
    uv run pytest tests/test_ocean_rescue_pause_lifecycle.py -q
    uv run pytest tests/test_ocean_rescue_wp32a_shared_runtime_abi_types.py -q
    uv run pytest tests/test_ocean_rescue_wp31c_typed_core_state_travel.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    uv run pytest tests/test_ocean_rescue_wp20_shadow_bundle.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Run the focused WP-33A typed profile/mission controller verification bundle
check-ocean-rescue-profile-mission-controller:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp33a_profile_mission_controller.py -q
    uv run pytest tests/test_ocean_rescue_profile_choice.py -q
    uv run pytest tests/test_ocean_rescue_mission_progression.py -q
    uv run pytest tests/test_ocean_rescue_gup_selection.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Run the focused WP-33B typed launch/travel controller verification bundle
check-ocean-rescue-launch-travel-controller:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp33b_launch_travel_controller.py -q
    uv run pytest tests/test_ocean_rescue_wp33a_profile_mission_controller.py -q
    uv run pytest tests/test_ocean_rescue_launch_presentation.py -q
    uv run pytest tests/test_ocean_rescue_travel_movement.py -q
    uv run pytest tests/test_ocean_rescue_pause_lifecycle.py -q
    uv run pytest tests/test_ocean_rescue_wp32b_pointer_renderer_boundary.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Run the focused WP-33C typed rescue-site/tutorial controller verification bundle
check-ocean-rescue-rescue-site-tutorial-controller:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp33c_rescue_site_tutorial_controller.py -q
    uv run pytest tests/test_ocean_rescue_rescue_site_tutorial.py -q
    uv run pytest tests/test_ocean_rescue_pause_lifecycle.py -q
    uv run pytest tests/test_ocean_rescue_authored_sea_turtle_scene.py -q
    uv run pytest tests/test_ocean_rescue_crab_authored_scene.py -q
    uv run pytest tests/test_ocean_rescue_wp33b_launch_travel_controller.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp21_production_bundle_cutover.py -q
    uv run pytest tests/test_ocean_rescue_artifact_drift.py -q
    just check-ocean-rescue-rollback
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Verify the Ocean Rescue build-tooling boundary end to end
check-ocean-rescue-toolchain:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    @cd games/ocean-rescue/source && corepack pnpm install --frozen-lockfile
    @vite_actual="$(cd games/ocean-rescue/source && corepack pnpm exec vite --version)"; \
    tsc_actual="$(cd games/ocean-rescue/source && corepack pnpm exec tsc --version)"; \
    case "$vite_actual" in \
        vite/8.1.5*) echo "✅ Vite $vite_actual" ;; \
        *) echo "❌ Vite version mismatch: expected=vite/8.1.5 actual=$vite_actual"; exit 1 ;; \
    esac; \
    if [ "$tsc_actual" != "Version 7.0.2" ]; then \
        echo "❌ TypeScript version mismatch: expected=Version 7.0.2 actual=$tsc_actual"; \
        exit 1; \
    fi; \
    echo "✅ TypeScript $tsc_actual"
    @just typecheck-ocean-rescue

# Verify the sea-turtle controller boundary scaffold (WP-33E-A)
check-ocean-rescue-sea-turtle-controller-boundary:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp33e_sea_turtle_controller_boundary.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q

# Verify the sea-turtle feedback lifecycle controller (WP-33E-C)
check-ocean-rescue-sea-turtle-lifecycle-controller:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_wp33e_sea_turtle_lifecycle_controller.py -q
    uv run pytest tests/test_ocean_rescue_wp33e2_sea_turtle_session_lifecycle.py -q
    uv run pytest tests/test_ocean_rescue_wp33e2_sea_turtle_session_browser.py -q
    uv run pytest tests/test_ocean_rescue_wp33e3_sea_turtle_pointer_lifecycle.py -q
    uv run pytest tests/test_ocean_rescue_sea_turtle_interaction.py -q
    uv run pytest tests/test_ocean_rescue_authored_sea_turtle_scene.py -q
    uv run pytest tests/test_ocean_rescue_rope_geometry_runtime.py -q
    uv run pytest tests/test_ocean_rescue_wp33d_pause_timer_resume_controller.py -q
    uv run pytest tests/test_ocean_rescue_wp33c_rescue_site_tutorial_controller.py -q
    uv run pytest tests/test_ocean_rescue_wp32b_pointer_renderer_boundary.py -q
    uv run pytest tests/test_ocean_rescue_wp30_esm_entry_module_graph.py -q
    uv run pytest tests/test_ocean_rescue_wp03_scope_decision.py -q

# Prove the full Young Whale three-debris rescue session in a real browser against the production artifact
check-ocean-rescue-young-whale-browser-session:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_young_whale_browser_session.py -q
    uv run pytest tests/test_ocean_rescue_young_whale_interaction.py -q

# Prove native pointer capture lifecycle for Young Whale connection + towing in real Chromium
check-ocean-rescue-young-whale-native-pointer-capture:
    @just check-ocean-rescue-toolchain
    uv run pytest tests/test_ocean_rescue_young_whale_native_pointer_capture.py -q
    uv run pytest tests/test_ocean_rescue_young_whale_interaction.py -q

# Run the Ocean Rescue Vite development server (development-only; production pipeline untouched)
dev-ocean-rescue host="127.0.0.1" port="5173":
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    @echo "🧪 Starting Ocean Rescue Vite dev server on http://{{host}}:{{port}}/index.dev.html"
    @cd games/ocean-rescue/source && corepack pnpm exec vite --config vite.config.ts --host "{{host}}" --port "{{port}}" --strictPort

# Run the focused WP-11 dev-server static and browser contract (self-managed ephemeral port)
check-ocean-rescue-dev-server:
    uv run pytest tests/test_ocean_rescue_wp11_dev_server.py -q

# Build the deterministic Ocean Rescue shadow application bundle (shadow-only; production untouched)
build-ocean-rescue-shadow-bundle:
    @just check-ocean-rescue-node-version
    @just check-ocean-rescue-pnpm-version
    @cd games/ocean-rescue/source && corepack pnpm exec vite build --config vite.shadow.config.ts

# Verify the Ocean Rescue shadow bundle (focused WP-20 static/build/browser contracts)
check-ocean-rescue-shadow-bundle:
    uv run pytest tests/test_ocean_rescue_wp20_shadow_bundle.py -q

# --- Commit Gate ---

# hard gate: security checks only; --no-verify is prohibited
commit-gate-hard:
    @echo "🔒 Hard commit gate (security)..."
    @dotenv_files=""; \
    if [ -f .env.example ]; then dotenv_files="$dotenv_files .env.example"; fi; \
    if [ -f .env ]; then dotenv_files="$dotenv_files .env"; fi; \
    if [ -n "$dotenv_files" ]; then \
        uv run python scripts/verify/lint_dotenv.py $dotenv_files || { echo "❌ dotenv lint 실패"; exit 1; }; \
    else \
        echo "[skip] .env.example/.env 없음 — dotenv lint 건너뜀."; \
    fi
    @git diff --cached --quiet || uv run python scripts/verify/staged_secret_gate.py || { echo "❌ 민감 파일 스테이징 감지"; exit 1; }
    @echo "✅ Hard gate 통과."

# soft gate: reuse canonical non-mutating lint and typecheck recipes
commit-gate-soft:
    @echo "🔍 Soft commit gate (lint/typecheck)..."
    @just lint
    @just typecheck
    @echo "✅ Soft gate 통과."

# --- Utility ---

# Clean temporary files
clean:
    find . -type d -name "__pycache__" -exec rm -rf {} +
    rm -rf .pytest_cache .ruff_cache .coverage

# Save non-destructive working-tree snapshot for commit safety.
wip name:
    mkdir -p .git-snapshots
    ts=$(date +%Y%m%d_%H%M%S); \
    file=".git-snapshots/${ts}_{{name}}.patch"; \
    { \
      echo "# WIP snapshot: {{name}}"; \
      echo "# Generated at: ${ts}"; \
      echo; \
      git status --short; \
      echo; \
      git diff --binary; \
      echo; \
      git diff --binary --cached; \
    } > "$file"; \
    echo "Saved snapshot: $file"

# --- Blueprint / Plan ---

# 🧭 Blueprint: scan paths/stack → insert «Context Pre-read Gate» (run before plan-lint). Ex: `just plan-preread docs/plans/PLAN_x.md --write`
plan-preread plan="" *args="":
	@if [ -z "{{plan}}" ]; then echo "Usage: just plan-preread docs/plans/<file>.md --write"; exit 1; fi
	@uv run python scripts/plan_loop/plan_preread_manifest.py "{{plan}}" {{args}}

# 📝 Verify plan blueprint files
plan-lint plan="" *args="":
	@echo "🔍 Verifying plan blueprint files..."
	@if [ -z "{{plan}}" ]; then \
		echo "🔍 Checking all blueprints in docs/plans/..." ; \
		ls docs/plans/*.md | grep -v -E "README.md|ROADMAP.md|pre-read-verification-result.md|PLAN_discover" | xargs -n 1 uv run python scripts/plan_loop/plan_lint.py {{args}} ; \
	else \
		uv run python scripts/plan_loop/plan_lint.py "{{plan}}" {{args}} ; \
	fi

# `plan-lint` 과 동일하나 Linear ensure 훅 생략(CI·오프라인)
plan-lint-ci:
	@echo "🔍 Verifying all blueprints (no Linear ensure)..."
	@ls docs/plans/*.md | grep -v -E "README.md|ROADMAP.md|pre-read-verification-result.md|PLAN_discover" | xargs -n 1 uv run python scripts/plan_loop/plan_lint.py --skip-linear-ensure

# Git-touched active PLAN_* blueprints only (archive excluded)
plan-lint-touched:
	@uv run python scripts/plan_loop/plan_lint_touched.py

# ✅ Task 1개 완료 처리용 CLI (마크다운 인플레이스 갱신 안전장치)
plan-task-close plan="" task="" conclusion="":
	@if [ -z "{{plan}}" ] || [ -z "{{task}}" ] || [ -z "{{conclusion}}" ]; then \
		echo "❌ plan, task, conclusion 인자가 모두 필요합니다."; \
		echo "예: just plan-task-close plan=docs/plans/<file>.md task=XXX-001 conclusion=\"[PASS] ...\""; \
		exit 1; \
	fi
	@uv run python scripts/plan_loop/plan_task_close.py --plan "{{plan}}" --task "{{task}}" --conclusion "{{conclusion}}"

# ↩️ Blueprint Task 역방향 리셋 게이트 (승인·SHA·Verify 필수)
plan-reset-gate plan="" task="" sha="" approval="" apply="":
	@if [ -z "{{plan}}" ] || [ -z "{{task}}" ] || [ -z "{{sha}}" ] || [ -z "{{approval}}" ]; then \
		echo "❌ plan, task, sha, approval 인자가 모두 필요합니다."; \
		echo "예: just plan-reset-gate plan=docs/plans/<file>.md task=XXX-001 sha=$(git rev-parse HEAD) approval=\"승인 사유\""; \
		exit 1; \
	fi
	@uv run python scripts/plan_loop/plan_reset_gate.py --plan "{{plan}}" --task "{{task}}" --sha "{{sha}}" --approval "{{approval}}"
	@if [ "{{apply}}" = "true" ] || [ "{{apply}}" = "--apply" ]; then \
		uv run python scripts/plan_loop/plan_reset_apply.py --plan "{{plan}}" --task "{{task}}" --sha "{{sha}}" --approval "{{approval}}"; \
	fi

# Plan close gate (DoD verify + placeholder check)
plan-close plan="" verify="":
	@set -e; \
	if [ -z "{{plan}}" ]; then \
		echo "❌ plan 인자가 필요합니다. 예: just plan-close plan=docs/plans/<file>.md"; \
		exit 1; \
	fi; \
	uv run python scripts/verify/plan_close_gate.py --plan "{{plan}}" --verify "{{verify}}"

# --- Archive ---

# 아카이브된 플랜 인덱스 갱신 + check + guard-deleted
plans-index:
	@echo "📦 Updating plans index..."
	@uv run python scripts/archive_plans.py check || true
	@uv run python scripts/archive_plans.py guard-deleted || true

# 플랜 아카이브 (plans -> plans/archive/<분류>/)
archive-plan plan="":
	@if [ -z "{{plan}}" ]; then echo "❌ plan 인자가 필요합니다."; exit 1; fi
	@uv run python scripts/archive_plans.py archive -- "{{plan}}"

# 아카이브 dry-run
archive-plan-dry plan="":
	@if [ -z "{{plan}}" ]; then echo "❌ plan 인자가 필요합니다."; exit 1; fi
	@uv run python scripts/archive_plans.py archive --dry-run -- "{{plan}}"