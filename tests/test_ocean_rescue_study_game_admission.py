"""Contract and Node-VM runtime tests for Ocean Rescue short-play study admission."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NODE_BIN = shutil.which("node") or ""
if not NODE_BIN:
    raise RuntimeError("Node executable not found on PATH")

ADMISSION_JS = ROOT / "shared/ui/study-game-admission.js"
HUB_HTML = ROOT / "index.html"
OCEAN_HTML = ROOT / "games/ocean-rescue/index.html"
OCEAN_TEMPLATE = ROOT / "games/ocean-rescue/source/src/index.template.html"
OCEAN_STYLE = ROOT / "games/ocean-rescue/source/src/style.css"
OCEAN_APP_JS = ROOT / "games/ocean-rescue/source/src/app.js"


def _run_node(script: str) -> dict:
    completed = subprocess.run(
        [NODE_BIN, "-e", script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert completed.returncode == 0, (
        f"Node harness failed (code={completed.returncode}):\n"
        f"STDOUT:\n{completed.stdout}\nSTDERR:\n{completed.stderr}"
    )
    lines = [line for line in completed.stdout.splitlines() if line.strip()]
    assert lines, f"Expected JSON output from Node harness, stderr={completed.stderr}"
    return json.loads(lines[-1])


def test_shared_admission_registers_ocean_rescue_five_answers_five_minutes() -> None:
    content = ADMISSION_JS.read_text(encoding="utf-8")

    assert "const REQUIRED = 5;" in content
    assert "const DURATION = 5 * 60 * 1000;" in content
    assert (
        "'ocean-rescue': ['games/ocean-rescue/index.html', '🌊 바다 구조대']" in content
    )


def test_hub_ocean_rescue_card_uses_short_play_admission_without_daily_math_lock() -> (
    None
):
    html = HUB_HTML.read_text(encoding="utf-8")

    assert html.count("./games/ocean-rescue/index.html") == 1
    assert 'id="ocean-rescue-card"' in html
    assert 'id="ocean-rescue-card-title"' in html
    assert 'aria-labelledby="ocean-rescue-card-title"' in html
    assert "Ocean Rescue" in html
    assert "잠수정을 타고 바다 생물을 구조해요" in html
    assert "정답 5개" in html
    assert "5분" in html

    for removed_legacy_token in (
        "hasCompletedTodayMathGoal",
        "updateOceanRescueCardState",
        "aiden_math_daily_goal_v1",
        "ocean-rescue-lock-badge",
        "오늘의 수학 목표(20문제)",
    ):
        assert removed_legacy_token not in html, (
            f"index.html still contains legacy daily-math lock token: {removed_legacy_token}"
        )


def test_ocean_rescue_template_and_artifact_remove_legacy_twenty_problem_gate() -> None:
    template = OCEAN_TEMPLATE.read_text(encoding="utf-8")
    artifact = OCEAN_HTML.read_text(encoding="utf-8")
    style = OCEAN_STYLE.read_text(encoding="utf-8")

    for text in (template, artifact):
        assert "ocean-rescue-admission-gate" not in text
        assert "수학 문제 20개" not in text
        assert 'id="ocean-rescue-pause-home"' in text
        assert 'id="ocean-rescue-mission-complete-home"' in text

    assert ".study-game-choice" in style
    assert ".study-game-clock" in style
    assert "html[data-study-game-locked]" in style


def test_shared_admission_hub_to_subject_to_ocean_rescue_flow_in_node_vm() -> None:
    script = textwrap.dedent(
        """\
        const fs = require("fs");
        const vm = require("vm");
        const assert = require("assert");

        const CODE = fs.readFileSync("shared/ui/study-game-admission.js", "utf8");
        const KEY = "aiden_study_game_admission_v1";

        function createHarness(pathname, sessionSeed, nowRef) {
          const store = Object.assign({}, sessionSeed || {});
          const navigations = [];
          const alerts = [];
          const docListeners = {};
          const winListeners = {};

          function makeEl(tag) {
            const el = {
              tagName: tag.toUpperCase(),
              className: "",
              id: "",
              textContent: "",
              open: false,
              attributes: {},
              dataset: {},
              children: [],
              listeners: {},
              append(...nodes) {
                for (const node of nodes) {
                  if (typeof node === "string") {
                    const textNode = makeEl("#text");
                    textNode.textContent = node;
                    this.children.push(textNode);
                  } else if (node) {
                    node.parentElement = this;
                    this.children.push(node);
                  }
                }
              },
              prepend(...nodes) {
                const items = nodes.map((node) => {
                  if (typeof node === "string") {
                    const textNode = makeEl("#text");
                    textNode.textContent = node;
                    return textNode;
                  }
                  node.parentElement = this;
                  return node;
                });
                this.children.unshift(...items);
              },
              replaceChildren(...nodes) {
                this.children = [];
                this.append(...nodes);
              },
              remove() {
                if (this.parentElement) {
                  this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
                }
              },
              setAttribute(k, v) {
                this.attributes[k] = String(v);
              },
              getAttribute(k) {
                return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
              },
              addEventListener(type, fn) {
                (this.listeners[type] = this.listeners[type] || []).push(fn);
              },
              click() {
                for (const fn of this.listeners.click || []) {
                  fn({ preventDefault() {} });
                }
              },
              showModal() {
                this.open = true;
              },
              close() {
                this.open = false;
              },
              closest(selector) {
                if (selector === "a[href]" && this.tagName === "A" && this.href) {
                  return this;
                }
                return null;
              },
            };
            return el;
          }

          const head = makeEl("head");
          const body = makeEl("body");
          const documentElement = makeEl("html");
          const currentScript = { src: "http://127.0.0.1:8000/shared/ui/study-game-admission.js" };
          const location = {
            href: "http://127.0.0.1:8000" + pathname,
            origin: "http://127.0.0.1:8000",
            pathname,
            assign(url) { navigations.push({ type: "assign", url: String(url) }); },
            replace(url) { navigations.push({ type: "replace", url: String(url) }); },
          };
          const sessionStorage = {
            getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
            setItem(k, v) { store[k] = String(v); },
            removeItem(k) { delete store[k]; },
          };
          const document = {
            readyState: "complete",
            currentScript,
            head,
            body,
            documentElement,
            createElement: makeEl,
            addEventListener(type, fn) {
              (docListeners[type] = docListeners[type] || []).push(fn);
            },
          };
          const RealDate = Date;
          function FakeDate(...args) {
            if (args.length === 0) return new RealDate(nowRef.now);
            return new RealDate(...args);
          }
          FakeDate.now = () => nowRef.now;

          const windowObj = {
            location,
            sessionStorage,
            document,
            URL,
            Date: FakeDate,
            Math,
            Number,
            Object,
            String,
            JSON,
            alert(msg) { alerts.push(String(msg)); },
            setInterval() { return 1; },
            clearInterval() {},
            addEventListener(type, fn) {
              (winListeners[type] = winListeners[type] || []).push(fn);
            },
          };
          windowObj.window = windowObj;
          const sandbox = {
            window: windowObj,
            document,
            location,
            sessionStorage,
            URL,
            Date: FakeDate,
            alert: windowObj.alert,
            setInterval: windowObj.setInterval,
            clearInterval: windowObj.clearInterval,
          };
          vm.createContext(sandbox);
          vm.runInContext(CODE, sandbox, { filename: "study-game-admission.js" });
          return { window: windowObj, document, body, docListeners, store, navigations, alerts, makeEl };
        }

        const nowRef = { now: 1700000000000 };
        const hub = createHarness("/index.html", {}, nowRef);
        const oceanLink = hub.makeEl("a");
        oceanLink.href = "http://127.0.0.1:8000/games/ocean-rescue/index.html";
        let defaultPrevented = false;
        for (const fn of hub.docListeners.click || []) {
          fn({
            target: oceanLink,
            preventDefault() { defaultPrevented = true; },
          });
        }
        assert.strictEqual(defaultPrevented, true);
        const dialog = hub.body.children.find((el) => el.className === "study-game-choice");
        assert.ok(dialog && dialog.open, "clicking ocean-rescue link on hub must open subject dialog");
        const intro = dialog.children.find((el) => el.tagName === "P");
        assert.ok(intro.textContent.includes("🌊 바다 구조대"));
        const subjectWrap = dialog.children.find((el) => el.className === "study-game-subjects");
        assert.strictEqual(subjectWrap.children.length, 4);

        // Pick science (4th button)
        subjectWrap.children[3].click();
        const learningState = JSON.parse(hub.store[KEY]);
        assert.deepStrictEqual(learningState, {
          version: 1,
          phase: "learning",
          game: "ocean-rescue",
          subject: "science",
          correct: 0,
        });
        assert.strictEqual(hub.navigations[0].url, "http://127.0.0.1:8000/learning/science/index.html");

        // On science study page: wrong answers & other subjects do not count; 5 correct unlocks 5-minute play
        const study = createHarness("/learning/science/index.html", hub.store, nowRef);
        study.window.StudyGameAdmission.recordAnswer("math", true);
        study.window.StudyGameAdmission.recordAnswer("science", false);
        // 재출제(재시도) 정답은 입장 확인에 세지 않는다 (결정 13-B).
        study.window.StudyGameAdmission.recordAnswer("science", true, { firstAttempt: false });
        assert.strictEqual(JSON.parse(study.store[KEY]).correct, 0);

        for (let i = 0; i < 6; i += 1) {
          study.window.StudyGameAdmission.recordAnswer("science", true);
        }
        assert.strictEqual(JSON.parse(study.store[KEY]).correct, 5);
        const banner = study.body.children.find((el) => el.className === "study-game-progress");
        const enterBtn = banner.children.find((el) => el.tagName === "BUTTON" && el.textContent.includes("게임 입장하기"));
        assert.ok(enterBtn, "5 correct answers must render game entry button");

        enterBtn.click();
        const playingState = JSON.parse(study.store[KEY]);
        assert.strictEqual(playingState.phase, "playing");
        assert.strictEqual(playingState.game, "ocean-rescue");
        assert.strictEqual(playingState.correct, 5);
        assert.strictEqual(playingState.startedAt, nowRef.now);
        assert.strictEqual(playingState.deadline, nowRef.now + 300000);
        assert.strictEqual(study.navigations[0].url, "http://127.0.0.1:8000/games/ocean-rescue/index.html");

        // Returning to hub consumes the playing session immediately
        const hubReturn = createHarness("/index.html", study.store, nowRef);
        assert.strictEqual(hubReturn.store[KEY], undefined);

        console.log(JSON.stringify({ ok: true }));
        """
    )
    result = _run_node(script)
    assert result["ok"] is True


def test_ocean_bundle_owns_daily_play_allowance_wiring() -> None:
    esm_app = (ROOT / "games/ocean-rescue/source/src/esm/app.js").read_text(
        encoding="utf-8"
    )
    app = OCEAN_APP_JS.read_text(encoding="utf-8")
    admission = (OCEAN_APP_JS.parent / "admission.js").read_text(encoding="utf-8")

    assert 'import "../play-allowance.js";' in esm_app
    assert esm_app.index('"../play-allowance.js"') < esm_app.index('"../app.js"'), (
        "play-allowance must register before app.js reads it"
    )
    assert "window.OceanRescue.PlayAllowance" in app
    for token in (
        "function remainingPlayMs()",
        "function remainingPlayText()",
        "function flushPlayUsage(",
        "function trackPlayUsage()",
        "function openNoPlayTimeDialog()",
    ):
        assert token in admission, (
            f"admission.js missing play-allowance wiring: {token}"
        )


def test_ocean_play_allowance_matches_shared_implementation() -> None:
    script = textwrap.dedent(
        """\
        const assert = require("assert");
        const fs = require("fs");
        const vm = require("vm");
        const shared = require("./shared/domain/play-allowance.js");
        const sandbox = { window: {} };
        sandbox.window.window = sandbox.window;
        vm.createContext(sandbox);
        vm.runInContext(
          fs.readFileSync("games/ocean-rescue/source/src/play-allowance.js", "utf8"),
          sandbox,
          { filename: "play-allowance.js" }
        );
        const ocean = sandbox.window.OceanRescue.PlayAllowance;

        for (const key of [
          "LIMIT_KEY", "USAGE_KEY", "ALLOWED_LIMITS", "DEFAULT_LIMIT_MINUTES", "MS_PER_MINUTE",
          "dateKey", "getLimitMinutes", "saveLimitMinutes", "loadUsage", "saveUsage",
          "remainingMs", "addUsage", "addUsageMs",
        ]) {
          assert.ok(key in ocean, "Ocean copy missing export: " + key);
        }
        function plain(value) {
          return JSON.parse(JSON.stringify(value));
        }

        assert.deepStrictEqual(plain(ocean.ALLOWED_LIMITS), plain(shared.ALLOWED_LIMITS));
        assert.strictEqual(ocean.LIMIT_KEY, shared.LIMIT_KEY);
        assert.strictEqual(ocean.USAGE_KEY, shared.USAGE_KEY);
        assert.strictEqual(ocean.DEFAULT_LIMIT_MINUTES, shared.DEFAULT_LIMIT_MINUTES);
        assert.strictEqual(ocean.MS_PER_MINUTE, shared.MS_PER_MINUTE);

        function memoryStorage() {
          const data = {};
          return {
            getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem(k, v) { data[k] = String(v); },
            removeItem(k) { delete data[k]; },
          };
        }

        const now = 1700000000000;
        assert.strictEqual(ocean.dateKey(now), shared.dateKey(now));

        const s1 = memoryStorage();
        const s2 = memoryStorage();
        for (const seeded of [null, JSON.stringify({ schemaVersion: 1, minutes: 15 }), "{broken"]) {
          if (seeded === null) { s1.removeItem(shared.LIMIT_KEY); s2.removeItem(shared.LIMIT_KEY); }
          else { s1.setItem(shared.LIMIT_KEY, seeded); s2.setItem(shared.LIMIT_KEY, seeded); }
          assert.strictEqual(ocean.getLimitMinutes(s1), shared.getLimitMinutes(s2));
        }

        for (const used of [0, 1000, 30 * 60000, 45 * 60000]) {
          const usage = { date: shared.dateKey(now), usedMs: used };
          for (const limit of [15, 30, 60]) {
            assert.strictEqual(
              ocean.remainingMs(usage, limit),
              shared.remainingMs(usage, limit),
              "remainingMs mismatch for used=" + used + " limit=" + limit
            );
          }
        }

        ocean.addUsageMs(2500, now, s1);
        shared.addUsageMs(2500, now, s2);
        ocean.addUsageMs(1500, now + 1000, s1);
        shared.addUsageMs(1500, now + 1000, s2);
        assert.deepStrictEqual(plain(ocean.loadUsage(s1, now)), plain(shared.loadUsage(s2, now)));

        // 다음 날에는 0부터 다시 센다.
        const tomorrow = now + 24 * 60 * 60 * 1000;
        assert.deepStrictEqual(
          plain(ocean.loadUsage(s1, tomorrow)),
          plain(shared.loadUsage(s2, tomorrow))
        );
        assert.deepStrictEqual(
          plain(ocean.addUsage({ date: shared.dateKey(now), usedMs: 1000 }, 500, tomorrow)),
          plain(shared.addUsage({ date: shared.dateKey(now), usedMs: 1000 }, 500, tomorrow))
        );

        console.log(JSON.stringify({ ok: true }));
        """
    )
    result = _run_node(script)
    assert result["ok"] is True


def test_standalone_ocean_rescue_enforces_study_admission_and_five_minute_deadline() -> (
    None
):
    html = OCEAN_HTML.read_text(encoding="utf-8")
    scripts = re.findall(r"<script>([\s\S]*?)</script>", html)
    assert len(scripts) == 2, (
        "Production games/ocean-rescue/index.html must keep 2 inline scripts"
    )

    node_script = textwrap.dedent(
        """\
        const fs = require("fs");
        const vm = require("vm");
        const assert = require("assert");

        const html = fs.readFileSync("games/ocean-rescue/index.html", "utf8");
        const matches = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)];
        assert.strictEqual(matches.length, 2);
        const appBundle = matches[1][1];
        const KEY = "aiden_study_game_admission_v1";
        const SharedAllowance = require("./shared/domain/play-allowance.js");

        function runOceanBundle(options) {
          const opts = options || {};
          const store = Object.assign({}, opts.sessionSeed || {});
          const localStore = Object.assign({}, opts.localSeed || {});
          const navigations = [];
          const alerts = [];
          const intervals = [];
          const docListeners = {};
          const winListeners = {};
          let now = opts.now || 1700000000000;
          let renderBootCalls = 0;

          function makeEl(tag) {
            const el = {
              tagName: String(tag).toUpperCase(),
              className: "",
              id: "",
              type: "",
              hidden: false,
              disabled: false,
              open: false,
              textContent: "",
              style: {},
              dataset: {},
              attributes: {},
              children: [],
              listeners: {},
              append(...nodes) {
                for (const node of nodes) {
                  if (typeof node === "string") {
                    const t = makeEl("#text");
                    t.textContent = node;
                    this.children.push(t);
                  } else if (node) {
                    node.parentElement = this;
                    this.children.push(node);
                  }
                }
              },
              appendChild(child) {
                if (child) {
                  child.parentElement = this;
                  this.children.push(child);
                }
                return child;
              },
              replaceChildren(...nodes) {
                this.children = [];
                this.append(...nodes);
              },
              remove() {
                if (this.parentElement) {
                  this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
                }
              },
              setAttribute(name, value) {
                const str = String(value);
                this.attributes[name] = str;
                if (name === "data-study-game-locked") {
                  this.dataset.studyGameLocked = str;
                }
              },
              getAttribute(name) {
                if (name === "data-study-game-locked" && Object.prototype.hasOwnProperty.call(this.dataset, "studyGameLocked")) {
                  return this.dataset.studyGameLocked;
                }
                return Object.prototype.hasOwnProperty.call(this.attributes, name)
                  ? this.attributes[name]
                  : null;
              },
              removeAttribute(name) {
                delete this.attributes[name];
                if (name === "data-study-game-locked") {
                  delete this.dataset.studyGameLocked;
                }
              },
              addEventListener(type, fn) {
                (this.listeners[type] = this.listeners[type] || []).push(fn);
              },
              dispatchEvent(event) {
                for (const fn of this.listeners[event.type] || []) {
                  fn(event);
                }
              },
              click() {
                for (const fn of this.listeners.click || []) {
                  fn({ preventDefault() {} });
                }
              },
              showModal() {
                this.open = true;
              },
              close() {
                this.open = false;
              },
              querySelectorAll(sel) {
                if (sel === "button") {
                  return this.children.filter((c) => c.tagName === "BUTTON");
                }
                return [];
              },
            };
            Object.defineProperty(el, "innerHTML", {
              enumerable: false,
              get() { return this._innerHTML || ""; },
              set(v) { this._innerHTML = String(v); this.children = []; },
            });
            return el;
          }

          const documentElement = makeEl("html");
          const head = makeEl("head");
          const body = makeEl("body");
          const rootEl = makeEl("main");
          rootEl.setAttribute("data-ocean-rescue-ready", "false");
          const statusEl = makeEl("p");
          const profileSection = makeEl("section");
          const profileName = makeEl("p");
          const profileList = makeEl("div");
          const profileContinue = makeEl("button");
          const missionSection = makeEl("section");
          const missionList = makeEl("div");
          const gupSection = makeEl("section");
          gupSection.hidden = true;
          const gupMission = makeEl("p");
          const gupList = makeEl("div");
          const gupActions = makeEl("div");
          const gupBack = makeEl("button");
          const gupLaunch = makeEl("button");

          const elements = {
            "ocean-rescue-root": rootEl,
            "ocean-rescue-status": statusEl,
            "ocean-rescue-profile-choice": profileSection,
            "ocean-rescue-profile-player-name": profileName,
            "ocean-rescue-profile-animal-list": profileList,
            "ocean-rescue-profile-continue": profileContinue,
            "ocean-rescue-mission-select": missionSection,
            "ocean-rescue-mission-list": missionList,
            "ocean-rescue-gup-select": gupSection,
            "ocean-rescue-gup-mission": gupMission,
            "ocean-rescue-gup-list": gupList,
            "ocean-rescue-gup-actions": gupActions,
            "ocean-rescue-gup-back": gupBack,
            "ocean-rescue-gup-launch": gupLaunch,
          };

          const document = {
            readyState: "loading",
            documentElement,
            head,
            body,
            createElement: makeEl,
            getElementById(id) {
              return Object.prototype.hasOwnProperty.call(elements, id) ? elements[id] : null;
            },
            addEventListener(type, fn) {
              (docListeners[type] = docListeners[type] || []).push(fn);
            },
          };

          const location = {
            href: "http://127.0.0.1:8000/games/ocean-rescue/index.html",
            origin: "http://127.0.0.1:8000",
            pathname: "/games/ocean-rescue/index.html",
            assign(url) { navigations.push({ type: "assign", url: String(url) }); },
            replace(url) { navigations.push({ type: "replace", url: String(url) }); },
          };

          const sessionStorage = {
            getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
            setItem(k, v) {
              if (opts.failStorageWrite) throw new Error("quota");
              store[k] = String(v);
            },
            removeItem(k) { delete store[k]; },
          };
          const localStorage = {
            getItem(k) { return Object.prototype.hasOwnProperty.call(localStore, k) ? localStore[k] : null; },
            setItem(k, v) { localStore[k] = String(v); },
            removeItem(k) { delete localStore[k]; },
          };

          const RealDate = Date;
          function FakeDate(...args) {
            if (args.length === 0) return new RealDate(now);
            return new RealDate(...args);
          }
          FakeDate.now = () => now;

              const windowObj = {
                PIXI: {},
                location,
                sessionStorage,
                localStorage,
                document,
                URL,
                Date: FakeDate,
                alert(msg) { alerts.push(String(msg)); },
                setTimeout(fn, ms) {
                  const id = intervals.length + 1;
                  intervals.push({ id, fn, ms, cleared: false });
                  return id;
                },
                clearTimeout(id) {
                  const found = intervals.find((item) => item.id === id);
                  if (found) found.cleared = true;
                },
                addEventListener(type, fn) {
                  (winListeners[type] = winListeners[type] || []).push(fn);
                },
              };
              windowObj.window = windowObj;

              const sandbox = {
                window: windowObj,
                document,
                location,
                sessionStorage,
                localStorage,
                URL,
                Date: FakeDate,
                Math,
                Number,
                String,
                Boolean,
                Array,
                Object,
                JSON,
                Error,
                TypeError,
                Promise,
                Set,
                Map,
                WeakMap,
                Symbol,
                Uint8Array,
                Float32Array,
                Int32Array,
                parseInt,
                parseFloat,
                isNaN,
                isFinite,
                setTimeout: windowObj.setTimeout,
                clearTimeout: windowObj.clearTimeout,
                alert: windowObj.alert,
                console,
              };
          sandbox.globalThis = windowObj;
          vm.createContext(sandbox);
          vm.runInContext(appBundle, sandbox, { filename: "ocean-rescue-app.js" });

          if (windowObj.OceanRescue && windowObj.OceanRescue.RenderRuntime) {
            windowObj.OceanRescue.RenderRuntime.boot = function () {
              renderBootCalls += 1;
              return Promise.resolve();
            };
          }

          return {
            window: windowObj,
            document,
            documentElement,
            body,
            rootEl,
            store,
            navigations,
            alerts,
            intervals,
            fireDomReady() {
              document.readyState = "complete";
              for (const fn of docListeners.DOMContentLoaded || []) fn();
            },
            setNow(nextNow) { now = nextNow; },
            getRenderBootCalls() { return renderBootCalls; },
          };
        }

        (async () => {
          // 1. Direct navigation without session (even with old math daily goal completed) locks Ocean Rescue
          const unentitled = runOceanBundle({
            localSeed: {
              aiden_math_daily_goal_v1: JSON.stringify({
                date: "2026-10-23",
                completed: true,
                solvedCount: 20,
              }),
            },
            sessionSeed: { [KEY]: "{" },
          });
          assert.strictEqual(unentitled.documentElement.dataset.studyGameLocked, "true");
          unentitled.fireDomReady();
          await Promise.resolve();
          assert.strictEqual(unentitled.getRenderBootCalls(), 0, "unentitled visit must not boot Pixi runtime");
          assert.strictEqual(unentitled.rootEl.getAttribute("data-ocean-rescue-ready"), "false");
          assert.strictEqual(unentitled.window.StudyGameAdmission.isPlaying("ocean-rescue"), false);
          assert.strictEqual(unentitled.window.OceanRescue.App.boot(), false, "manual App.boot() must also reject when unentitled");

          const dialog = unentitled.body.children.find((c) => c.className === "study-game-choice");
          assert.ok(dialog && dialog.open, "direct unentitled visit must open subject picker dialog");
          const subjectGrid = dialog.children.find((c) => c.className === "study-game-subjects");
          assert.strictEqual(subjectGrid.children.length, 4);

          // Selecting Korean starts learning session for ocean-rescue and redirects to ../learning/korean/index.html
          subjectGrid.children[2].click();
          assert.deepStrictEqual(JSON.parse(unentitled.store[KEY]), {
            version: 1,
            phase: "learning",
            game: "ocean-rescue",
            subject: "korean",
            correct: 0,
          });
          assert.strictEqual(unentitled.navigations[0].url, "http://127.0.0.1:8000/learning/korean/index.html");

          // 2. Escape on direct gate redirects home instead of unlocking Ocean Rescue
          const escCase = runOceanBundle({});
          escCase.fireDomReady();
          const escDialog = escCase.body.children.find((c) => c.className === "study-game-choice");
          let cancelPrevented = false;
          escDialog.dispatchEvent({
            type: "cancel",
            preventDefault() { cancelPrevented = true; },
          });
          assert.strictEqual(cancelPrevented, true);
          assert.strictEqual(escCase.navigations[0].type, "replace");
          assert.strictEqual(escCase.navigations[0].url, "http://127.0.0.1:8000/index.html");

          // 3. Storage write failure alerts and stays locked without navigating
          const storageFail = runOceanBundle({ failStorageWrite: true });
          storageFail.fireDomReady();
          const failDialog = storageFail.body.children.find((c) => c.className === "study-game-choice");
          failDialog.children.find((c) => c.className === "study-game-subjects").children[0].click();
          assert.strictEqual(storageFail.alerts.length, 1);
          assert.strictEqual(storageFail.navigations.length, 0);
          assert.strictEqual(storageFail.documentElement.dataset.studyGameLocked, "true");

          // 4. Valid 5-minute playing session unlocks Ocean Rescue, shows countdown clock, and expires to home
          const startNow = 1700000000000;
          const entitled = runOceanBundle({
            now: startNow,
            sessionSeed: {
              [KEY]: JSON.stringify({
                version: 1,
                phase: "playing",
                game: "ocean-rescue",
                subject: "math",
                correct: 5,
                startedAt: startNow,
                deadline: startNow + 300000,
              }),
            },
          });
          entitled.fireDomReady();
          await Promise.resolve();
          assert.strictEqual(entitled.documentElement.dataset.studyGameLocked, undefined);
          assert.strictEqual(entitled.window.StudyGameAdmission.isPlaying("ocean-rescue"), true);
          assert.strictEqual(entitled.rootEl.getAttribute("data-ocean-rescue-ready"), "true");
          const clock = entitled.body.children.find((c) => c.className === "study-game-clock");
          assert.ok(clock && clock.textContent.includes("5:00 남음"));

          // Advance past 5 minutes and fire interval tick -> clears session and redirects home
          entitled.setNow(startNow + 300001);
          assert.ok(entitled.intervals.length >= 1);
          entitled.intervals[0].fn();
          assert.strictEqual(entitled.store[KEY], undefined);
          assert.strictEqual(entitled.navigations[0].type, "replace");
          assert.strictEqual(entitled.navigations[0].url, "http://127.0.0.1:8000/index.html");

          function nextTick(harness) {
            const pending = harness.intervals.filter((item) => !item.cleared);
            assert.ok(pending.length > 0, "expected a scheduled admission tick");
            pending[pending.length - 1].fn();
          }

          function playingSeed(now) {
            return {
              [KEY]: JSON.stringify({
                version: 1,
                phase: "playing",
                game: "ocean-rescue",
                subject: "math",
                correct: 5,
                startedAt: now,
                deadline: now + 300000,
              }),
            };
          }

          // 5. Play time is charged to the daily allowance and the clock shows it
          const tracked = runOceanBundle({ now: startNow, sessionSeed: playingSeed(startNow) });
          tracked.fireDomReady();
          await Promise.resolve();
          const trackedClock = tracked.body.children.find((c) => c.className === "study-game-clock");
          assert.ok(trackedClock && trackedClock.textContent.includes("오늘 놀이 시간 30분 남음"));
          let trackedNow = startNow;
          for (let i = 0; i < 13; i += 1) {
            trackedNow += 5000;
            tracked.setNow(trackedNow);
            nextTick(tracked);
          }
          const trackedUsage = JSON.parse(
            tracked.window.localStorage.getItem(SharedAllowance.USAGE_KEY)
          );
          assert.strictEqual(trackedUsage.usedMs, 65000);
          assert.strictEqual(
            trackedUsage.date,
            SharedAllowance.dateKey(trackedNow)
          );
          assert.ok(
            trackedClock.textContent.includes("오늘 놀이 시간 29분 남음"),
            trackedClock.textContent
          );

          // 6. An exhausted allowance replaces the subject picker with the shared message
          const exhaustedNow = startNow + 6 * 60 * 60 * 1000;
          const blocked = runOceanBundle({
            now: exhaustedNow,
            localSeed: {
              [SharedAllowance.USAGE_KEY]: JSON.stringify({
                schemaVersion: 1,
                date: SharedAllowance.dateKey(exhaustedNow),
                usedMs: SharedAllowance.DEFAULT_LIMIT_MINUTES * SharedAllowance.MS_PER_MINUTE,
              }),
            },
          });
          blocked.fireDomReady();
          await Promise.resolve();
          const blockedDialog = blocked.body.children.find((c) => c.className === "study-game-choice");
          assert.ok(blockedDialog && blockedDialog.open, "exhausted visit must open a dialog");
          const blockedHeading = blockedDialog.children.find((c) => c.tagName === "H2");
          assert.strictEqual(blockedHeading.textContent, "오늘은 다 놀았어요!");
          assert.strictEqual(
            blockedDialog.children.some((c) => c.className === "study-game-subjects"),
            false,
            "exhausted allowance must not offer subject choices"
          );
          assert.strictEqual(blocked.getRenderBootCalls(), 0);

          // 7. Running out mid-play flushes usage and returns home
          const nearNow = startNow + 60 * 1000;
          const near = runOceanBundle({
            now: nearNow,
            sessionSeed: playingSeed(nearNow),
            localSeed: {
              [SharedAllowance.USAGE_KEY]: JSON.stringify({
                schemaVersion: 1,
                date: SharedAllowance.dateKey(nearNow),
                usedMs:
                  SharedAllowance.DEFAULT_LIMIT_MINUTES * SharedAllowance.MS_PER_MINUTE - 1000,
              }),
            },
          });
          near.fireDomReady();
          await Promise.resolve();
          assert.strictEqual(near.rootEl.getAttribute("data-ocean-rescue-ready"), "true");
          near.setNow(nearNow + 3000);
          nextTick(near);
          assert.strictEqual(near.store[KEY], undefined);
          assert.strictEqual(near.navigations[0].type, "replace");
          assert.strictEqual(near.navigations[0].url, "http://127.0.0.1:8000/index.html");

          console.log(JSON.stringify({ ok: true }));
        })().catch((err) => {
          console.error(err);
          process.exit(1);
        });
        """
    )
    result = _run_node(node_script)
    assert result["ok"] is True
