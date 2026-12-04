/* Tiny 2.1 A/B Lab — external scenario driver.
 *
 * Left:  TINY.EXE 0 /P under FreeDOS/v86 (plain text, built-in timing).
 * Right: tiny-wasm state machine (headless Rust port).
 *
 * The harness owns the clock.  It types the same prompt into both engines,
 * polls the v86 text screen for the DOS answer and `[N letters in X.Y s]`
 * line, pulls Rust tokens one at a time, then scores both answers against
 * scenarios.json.
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

  const els = {
    scenario: $("scenario"),
    prompt: $("prompt"),
    run: $("run"),
    runAll: $("run-all"),
    reset: $("reset"),
    export: $("export"),
    status: $("status"),
    progress: $("progress"),
    dosState: $("dos-state"),
    rustState: $("rust-state"),
    dosWall: $("dos-wall"),
    dosLetters: $("dos-letters"),
    dosLps: $("dos-lps"),
    dosHlps: $("dos-hlps"),
    dosTtft: $("dos-ttft"),
    dosAnswer: $("dos-answer"),
    rustPromptMs: $("rust-prompt-ms"),
    rustDecodeMs: $("rust-decode-ms"),
    rustTokens: $("rust-tokens"),
    rustTps: $("rust-tps"),
    rustTtft: $("rust-ttft"),
    rustAnswer: $("rust-answer"),
    rustConf: $("rust-conf"),
    rustInput: $("rust-input"),
    rustTerm: $("rust-term"),
    verdictBody: $("verdict-body"),
    verdictStats: $("verdict-stats"),
    resultsBody: $("results-table").querySelector("tbody"),
    resultsSummary: $("results-summary"),
    chartsSection: $("charts"),
    chartsStat: $("charts-stat"),
    speedupNote: $("chart-speedup-note"),
    rateNote: $("chart-rate-note"),
    log: $("log"),
    screen: $("screen_container"),
  };

  const state = {
    scenarios: [],
    selected: null,
    dos: null,
    rust: null,
    running: false,
    batch: false,
    stop: false,
    results: [],
    seq: 0,
  };

  const charts = { speedup: null, rate: null, time: null };
  let chartDefaultsReady = false;
  let chartWarned = false;

  /* ------------------------------------------------------------------ */
  /* UI helpers                                                          */
  /* ------------------------------------------------------------------ */

  function log(msg) {
    const ts = new Date().toLocaleTimeString([], { hour12: false });
    const line = `[${ts}] ${msg}`;
    els.log.textContent += line + "\n";
    els.log.scrollTop = els.log.scrollHeight;
    if (els.log.textContent.length > 200000) {
      els.log.textContent = els.log.textContent.slice(-120000);
    }
  }

  function setStatus(text, kind = "") {
    els.status.className = "status " + kind;
    els.status.textContent = text;
  }

  function setState(node, label, kind) {
    node.textContent = label;
    node.className = "state " + (kind || "");
  }

  function fmtMs(ms) {
    if (!Number.isFinite(ms)) return "—";
    if (ms >= 10000) return (ms / 1000).toFixed(1) + "s";
    return ms.toFixed(1) + "ms";
  }

  function fmtNum(v, digits = 1) {
    if (!Number.isFinite(v)) return "—";
    return v.toFixed(digits);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]);
  }

  function setMetric(node, text, cls) {
    node.textContent = text;
    if (cls !== undefined) node.className = cls;
  }

  function busy(on) {
    state.running = on;
    els.runAll.disabled = on;
    els.scenario.disabled = on;
    els.prompt.disabled = on;
    els.reset.disabled = on;
    if (on && state.batch) {
      els.run.classList.add("danger");
      els.run.textContent = "■ Stop";
      els.run.disabled = false;
      els.run.onclick = () => { state.stop = true; log("stop requested"); };
    } else {
      els.run.classList.remove("danger");
      els.run.textContent = "▶ Run A/B";
      els.run.disabled = on;
      els.run.onclick = runSelected;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Scoring                                                             */
  /* ------------------------------------------------------------------ */

  function normalize(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function isCorrect(answer, expected) {
    const a = normalize(answer);
    if (!a) return false;
    for (const e of expected || []) {
      const n = normalize(e);
      if (!n) continue;
      if (a === n) return true;
      // Tolerate harmless prefixes/suffixes produced by the model, but only
      // when the shorter string is a meaningful chunk of the longer one.
      if (a.length > 2 && (a.startsWith(n) || n.startsWith(a))) return true;
    }
    return false;
  }

  function levenshtein(a, b) {
    a = normalize(a);
    b = normalize(b);
    if (!a || !b) return Math.max(a.length, b.length);
    const prev = new Array(b.length + 1);
    const cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(
          prev[j] + 1,
          cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
      }
      for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
    }
    return prev[b.length];
  }

  function similarity(a, b) {
    const na = normalize(a);
    const nb = normalize(b);
    const max = Math.max(na.length, nb.length);
    if (!max) return 0;
    return Math.max(0, 1 - levenshtein(na, nb) / max);
  }

  function verdictFor(dosOk, rustOk) {
    if (dosOk && rustOk) return { key: "both", label: "both correct" };
    if (dosOk) return { key: "dos", label: "DOS only" };
    if (rustOk) return { key: "rust", label: "Rust only" };
    return { key: "none", label: "neither" };
  }

  /* ------------------------------------------------------------------ */
  /* DOS engine (v86 + FreeDOS + TINY 0 /P)                              */
  /* ------------------------------------------------------------------ */

  class DosEngine {
    constructor() {
      this.emulator = null;
      this.ready = false;
      this.bootError = null;
    }

    lines() {
      try {
        const raw = this.emulator && this.emulator.screen_adapter &&
          this.emulator.screen_adapter.get_text_screen();
        if (!raw) return [];
        return raw.map((l) => String(l).replace(/\u0000/g, "").replace(/\s+$/g, ""));
      } catch (_) {
        return [];
      }
    }

    text() {
      return this.lines().join("\n");
    }

    hasPrompt() {
      return this.lines().some((l) => /^\s*>/.test(l) || /^\s*> $/.test(l));
    }

    async waitFor(fn, timeoutMs, what) {
      const start = performance.now();
      let last = "";
      while (performance.now() - start < timeoutMs) {
        try {
          const v = fn();
          if (v) return v;
          last = this.text().slice(-400);
        } catch (e) {
          last = String(e);
        }
        await sleep(80);
      }
      throw new Error(`timed out waiting for ${what}${last ? ` (screen tail: ${JSON.stringify(last)})` : ""}`);
    }

    async boot() {
      setState(els.dosState, "boot", "boot");
      log("v86: creating FreeDOS VM with TINY.EXE 0 /P autoexec");
      this.emulator = new V86({
        wasm_path: "v86/v86.wasm",
        memory_size: 16 * 1024 * 1024,
        vga_memory_size: 2 * 1024 * 1024,
        screen_container: els.screen,
        bios: { url: "v86/seabios.bin" },
        vga_bios: { url: "v86/vgabios.bin" },
        fda: { url: "v86/freedos722-tiny-p.img" },
        fdb: { url: "v86/tiny21.img" },
        autostart: true,
      });

      setState(els.dosState, "booting", "boot");
      await this.waitFor(
        () => /Type QUIT to stop\./.test(this.text()) && this.hasPrompt(),
        120000,
        "TINY plain-text prompt"
      );
      this.ready = true;
      setState(els.dosState, "ready", "ready");
      log("v86: TINY is at the plain-text prompt");
    }

    async restart() {
      if (!this.emulator) return this.boot();
      this.ready = false;
      setState(els.dosState, "boot", "boot");
      log("v86: restarting VM");
      const before = this.text();
      this.emulator.restart();
      await this.waitFor(() => this.text() !== before, 15000, "VM reset");
      await this.waitFor(
        () => /Type QUIT to stop\./.test(this.text()) && this.hasPrompt(),
        120000,
        "TINY plain-text prompt after restart"
      );
      this.ready = true;
      setState(els.dosState, "ready", "ready");
      log("v86: VM restarted and TINY is ready");
    }

    async run(prompt) {
      if (!this.ready) throw new Error("DOS engine is not ready");
      setState(els.dosState, "typing", "run");

      // Type the question with a small inter-key delay so the 8042/BIOS
      // keyboard buffer is not overrun.  TINY starts its own clock after
      // the Enter key, so typing time does not pollute the measurement.
      await this.emulator.keyboard_send_text(prompt, 8);
      await sleep(40);

      setState(els.dosState, "thinking", "run");
      const t0 = performance.now();
      await this.emulator.keyboard_send_text("\n");

      let firstAt = 0;
      let answer = "";
      let parsed = null;
      const deadline = performance.now() + 60000;
      const needle = prompt.slice(0, Math.min(24, prompt.length));
      const findRunPrompt = (lines) => {
        for (let i = lines.length - 1; i >= 0; i--) {
          if (/^\s*>/.test(lines[i]) && lines[i].includes(needle)) return i;
        }
        return -1;
      };
      const bracketRe = /\[\s*\d+\s+letters in\s+\d+\.\d+\s+seconds\]/;

      while (performance.now() < deadline) {
        const lines = this.lines();
        const piNow = findRunPrompt(lines);
        if (piNow >= 0) {
          if (!firstAt) {
            for (let j = piNow + 1; j < lines.length; j++) {
              const t = lines[j].trim();
              if (t && !t.startsWith("[") && !t.startsWith(">")) {
                firstAt = performance.now();
                break;
              }
            }
          }
        }

        let bi = -1;
        if (piNow >= 0) {
          for (let j = piNow + 1; j < lines.length; j++) {
            if (bracketRe.test(lines[j])) { bi = j; break; }
          }
        }
        if (bi >= 0) {
          const m = lines[bi].match(/\[\s*(\d+)\s+letters in\s+(\d+)\.(\d+)\s+seconds\]/);
          if (m) {
            parsed = {
              letters: Number(m[1]),
              seconds: Number(m[2]) + Number(m[3]) / 10,
            };
            const chunk = lines.slice(piNow + 1, bi).join("");
            answer = chunk.replace(/^\s+/, "").trim();
            break;
          }
        }
        await sleep(30);
      }

      const t1 = performance.now();
      if (!parsed) {
        setState(els.dosState, "timeout", "err");
        throw new Error("TINY did not finish within 60s");
      }

      // Wait for the next `> ` prompt so the next run cannot type into the
      // tail of this answer.
      setState(els.dosState, "settling", "run");
      try {
        await this.waitFor(() => {
          const lines = this.lines();
          const pi = findRunPrompt(lines);
          if (pi < 0) return false;
          for (let j = pi + 1; j < lines.length; j++) {
            if (/\[\s*\d+\s+letters in/.test(lines[j])) {
              return lines.slice(j + 1).some((l) => /^\s*>/.test(l));
            }
          }
          return false;
        }, 8000, "next DOS prompt");
      } catch (_) {
        // Not fatal; the next run waits for its own answer.
      }

      setState(els.dosState, "ready", "ready");

      const wallMs = t1 - t0;
      const lettersPerSec = parsed.seconds > 0 ? parsed.letters / parsed.seconds : NaN;
      const harnessLps = wallMs > 0 ? parsed.letters / (wallMs / 1000) : NaN;
      const ttftMs = firstAt ? firstAt - t0 : NaN;

      els.dosWall.textContent = fmtMs(wallMs);
      els.dosLetters.textContent = String(parsed.letters);
      els.dosLps.textContent = fmtNum(lettersPerSec, 1);
      els.dosHlps.textContent = fmtNum(harnessLps, 1);
      els.dosTtft.textContent = fmtMs(ttftMs);
      els.dosAnswer.innerHTML =
        `<span class="label">DOS answer · ${parsed.letters} letters in ${parsed.seconds.toFixed(1)}s (TINY clock)</span>${esc(answer)}`;

      return {
        answer,
        letters: parsed.letters,
        dosSeconds: parsed.seconds,
        lettersPerSec,
        harnessLps,
        wallMs,
        ttftMs,
      };
    }
  }

  /* ------------------------------------------------------------------ */
  /* Rust engine (tiny-wasm)                                             */
  /* ------------------------------------------------------------------ */

  const RUST_STATES = {
    0: ["boot", "boot"],
    1: ["loading", "boot"],
    2: ["ready", "ready"],
    3: ["thinking", "run"],
    4: ["streaming", "run"],
    5: ["done", "ready"],
    6: ["error", "err"],
  };

  class RustEngine {
    constructor() {
      this.exports = null;
      this.memory = null;
      this.ready = false;
      this.tokens = [];
      this.layers = [0, 0, 0, 0];
    }

    setState(code) {
      const [label, kind] = RUST_STATES[code] || ["unknown", "err"];
      setState(els.rustState, label, kind);
      document.querySelectorAll(".sm-strip span[data-sm]").forEach((el) => {
        const v = Number(el.dataset.sm);
        el.classList.toggle("active", v === code);
        el.classList.toggle("done", code !== 6 && v < code);
      });
    }

    async boot() {
      this.setState(0);
      log("rust: fetching tiny.wasm");
      setState(els.rustState, "loading", "boot");
      const res = await fetch("tiny.wasm", { cache: "no-cache" });
      if (!res.ok) throw new Error(`tiny.wasm HTTP ${res.status}`);
      let instance;
      try {
        ({ instance } = await WebAssembly.instantiateStreaming(res, {}));
      } catch (_) {
        const bytes = await (await fetch("tiny.wasm", { cache: "no-cache" })).arrayBuffer();
        ({ instance } = await WebAssembly.instantiate(bytes, {}));
      }
      this.exports = instance.exports;
      this.memory = this.exports.memory;
      log(`rust: wasm loaded, model ${this.exports.tiny_model_bytes()} bytes`);
      this.exports.tiny_boot();
      await sleep(160); // let the boot state be visible
      const st = this.exports.tiny_init();
      if (st !== 2) throw new Error(`tiny_init returned state ${st} (error ${this.exports.tiny_last_error()})`);
      this.ready = true;
      this.setState(st);
      log("rust: state machine ready at text input");
    }

    inputView() {
      return new Uint8Array(
        this.memory.buffer,
        this.exports.tiny_input_ptr(),
        this.exports.tiny_input_cap()
      );
    }

    clearTerm() {
      els.rustTerm.innerHTML = "";
    }

    termLine(cls, who, text) {
      const div = document.createElement("div");
      div.className = "term-line " + cls;
      if (who) {
        const w = document.createElement("span");
        w.className = "who";
        w.textContent = who;
        div.appendChild(w);
      }
      const t = document.createElement("span");
      t.textContent = text;
      div.appendChild(t);
      els.rustTerm.appendChild(div);
      els.rustTerm.scrollTop = els.rustTerm.scrollHeight;
      return div;
    }

    async run(prompt) {
      if (!this.ready) throw new Error("Rust engine is not ready");
      const ex = this.exports;

      // Reset the inference scratchpad but keep the loaded model.
      ex.tiny_reset();
      const bytes = new TextEncoder().encode(prompt);
      const max = ex.tiny_input_cap();
      const n = Math.min(bytes.length, max);
      this.inputView().set(bytes.subarray(0, n));

      els.rustInput.textContent = prompt.length > 78 ? prompt.slice(0, 78) + "…" : prompt;
      els.rustInput.parentElement.classList.add("active");

      this.termLine("q", "Q:", prompt);

      this.setState(3);
      const t0 = performance.now();
      const st = ex.tiny_begin(n);
      if (st !== 4) {
        this.setState(6);
        throw new Error(`tiny_begin state ${st} (error ${ex.tiny_last_error()})`);
      }
      const tPrompt = performance.now();

      const answerLine = this.termLine("a streaming", "A:", "");
      const span = answerLine.lastChild;

      const stepTimes = [];
      let firstAt = 0;
      let answer = "";
      let confSum = 0;
      let confCount = 0;

      for (;;) {
        const a = performance.now();
        const c = ex.tiny_step();
        const b = performance.now();
        if (c < 0) {
          this.setState(6);
          throw new Error(`tiny_step error ${ex.tiny_last_error()}`);
        }
        if (c === 0) break;
        stepTimes.push(b - a);
        if (!firstAt) firstAt = b;
        answer += String.fromCharCode(c);
        span.textContent = answer;
        confSum += ex.tiny_confidence();
        confCount++;
        if (stepTimes.length % 8 === 0) {
          els.rustTerm.scrollTop = els.rustTerm.scrollHeight;
          await frame();
        }
      }

      const t1 = performance.now();
      answerLine.classList.remove("streaming");
      this.setState(5);

      const decodeMs = stepTimes.reduce((s, v) => s + v, 0);
      const promptMs = tPrompt - t0;
      const wallMs = t1 - t0;
      const tokens = answer.length;
      const tokPerSec = decodeMs > 0 ? tokens / (decodeMs / 1000) : NaN;
      const totalMs = promptMs + decodeMs;
      const totalTokPerSec = totalMs > 0 ? tokens / (totalMs / 1000) : NaN;
      const endToEnd = wallMs > 0 ? tokens / (wallMs / 1000) : NaN;
      const ttftMs = firstAt ? firstAt - t0 : NaN;
      const confidence = confCount ? confSum / confCount : NaN;

      this.layers = [0, 1, 2, 3].map((i) => ex.tiny_layer_act(i));
      this.updateLayers(this.layers);
      els.rustConf.textContent = Number.isFinite(confidence) ? (confidence * 100).toFixed(1) + "%" : "—";

      els.rustPromptMs.textContent = fmtMs(promptMs);
      els.rustDecodeMs.textContent = fmtMs(decodeMs);
      els.rustTokens.textContent = String(tokens);
      els.rustTps.textContent = fmtNum(totalTokPerSec, 1);
      els.rustTtft.textContent = fmtMs(ttftMs);
      els.rustAnswer.innerHTML =
        `<span class="label">Rust answer · ${tokens} tokens · ${fmtNum(totalTokPerSec, 1)} tok/s total · ${fmtNum(tokPerSec, 1)} tok/s decode · ${fmtNum(endToEnd, 1)} tok/s wall</span>${esc(answer)}`;

      this.termLine(
        "meta",
        "",
        `decode ${fmtMs(decodeMs)} · prompt ${fmtMs(promptMs)} · ${fmtNum(totalTokPerSec, 1)} tok/s total · first ${fmtMs(ttftMs)}`
      );
      els.rustInput.parentElement.classList.remove("active");

      return {
        answer,
        tokens,
        promptMs,
        decodeMs,
        wallMs,
        ttftMs,
        tokPerSec,
        totalTokPerSec,
        endToEnd,
        confidence,
        layers: this.layers.slice(),
      };
    }

    updateLayers(layers) {
      for (let i = 0; i < 4; i++) {
        const bar = $("layer-" + i);
        const act = Math.max(0, Math.min(2, layers[i] || 0));
        bar.style.width = (act / 2) * 100 + "%";
      }
    }

    reset() {
      if (this.exports) {
        this.exports.tiny_reset();
        this.setState(2);
      }
      this.clearTerm();
      this.termLine("muted", "", "tiny-wasm state machine: boot → loading → ready");
      els.rustInput.textContent = "scenario prompt appears here";
      els.rustInput.parentElement.classList.remove("active");
      ["rustPromptMs", "rustDecodeMs", "rustTokens", "rustTps", "rustTtft"].forEach((k) => {
        els[k].textContent = "—";
      });
      els.rustConf.textContent = "—";
      this.updateLayers([0, 0, 0, 0]);
      els.rustAnswer.innerHTML = '<span class="empty">waiting for wasm…</span>';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Scenario driver                                                     */
  /* ------------------------------------------------------------------ */

  function updateVerdict(run) {
    const { dos, rust, scenario } = run;
    const dosOk = dos && isCorrect(dos.answer, scenario.expected);
    const rustOk = rust && isCorrect(rust.answer, scenario.expected);
    const v = verdictFor(dosOk, rustOk);
    const expectedText = scenario.expected[0];

    let body = "";
    if (!dos) {
      body = `<span class="bad">DOS run failed.</span> ${esc(run.dosError || "")}`;
    } else if (!rust) {
      body = `<span class="bad">Rust run failed.</span> ${esc(run.rustError || "")}`;
    } else if (v.key === "both") {
      body = `Both engines produced the expected answer <span class="good">✓</span> &nbsp;<span class="mono">“${esc(expectedText)}”</span>`;
    } else if (v.key === "dos") {
      body = `DOS matched, Rust missed. Expected <span class="mono">“${esc(expectedText)}”</span>; Rust said <span class="mono">“${esc(rust.answer)}”</span> (${(similarity(rust.answer, expectedText) * 100).toFixed(0)}% similar).`;
    } else if (v.key === "rust") {
      body = `Rust matched, DOS missed. Expected <span class="mono">“${esc(expectedText)}”</span>; DOS said <span class="mono">“${esc(dos.answer)}”</span>.`;
    } else {
      const d = similarity(dos.answer, expectedText);
      const r = similarity(rust.answer, expectedText);
      body = `Neither answer matched <span class="mono">“${esc(expectedText)}”</span>. Similarity: DOS ${(d * 100).toFixed(0)}%, Rust ${(r * 100).toFixed(0)}%.`;
    }
    els.verdictBody.innerHTML = body;

    const dosLps = dos && Number.isFinite(dos.lettersPerSec) ? dos.lettersPerSec : NaN;
    const rustTps = rust && Number.isFinite(rust.totalTokPerSec) ? rust.totalTokPerSec : NaN;
    const speedup = dosLps > 0 && rustTps > 0 ? rustTps / dosLps : NaN;
    els.verdictStats.innerHTML = `
      <div><span>DOS l/s</span><b>${fmtNum(dosLps, 1)}</b></div>
      <div><span>Rust tok/s</span><b>${fmtNum(rustTps, 1)}</b></div>
      <div><span>speedup</span><b>${Number.isFinite(speedup) ? speedup.toFixed(1) + "×" : "—"}</b></div>
      <div><span>match</span><b>${v.key === "both" ? "✓✓" : v.key === "none" ? "✗✗" : "1/2"}</b></div>`;
  }

  function addResultRow(run) {
    const { scenario, dos, rust } = run;
    const dosOk = dos && isCorrect(dos.answer, scenario.expected);
    const rustOk = rust && isCorrect(rust.answer, scenario.expected);
    const v = verdictFor(dosOk, rustOk);
    const tr = document.createElement("tr");
    tr.className = "new";
    const idx = state.results.length;
    tr.innerHTML = `
      <td class="num">${idx}</td>
      <td>${esc(scenario.question)}<div class="muted">${esc(scenario.category || "")}</div></td>
      <td class="answer-cell">${dos ? esc(dos.answer) : '<span class="bad">error</span>'}</td>
      <td class="answer-cell">${rust ? esc(rust.answer) : '<span class="bad">error</span>'}</td>
      <td class="expected">${esc(scenario.expected[0])}</td>
      <td class="num">${dos && Number.isFinite(dos.lettersPerSec) ? fmtNum(dos.lettersPerSec, 1) : "—"}</td>
      <td class="num">${rust && Number.isFinite(rust.totalTokPerSec) ? fmtNum(rust.totalTokPerSec, 1) : "—"}</td>
      <td><span class="verdict-pill ${v.key}">${v.label}</span></td>`;
    els.resultsBody.appendChild(tr);
    // Remove the flash class once the animation has played.
    setTimeout(() => tr.classList.remove("new"), 900);
    updateSummary();
    updateCharts();
  }

  function updateSummary() {
    const n = state.results.length;
    if (!n) {
      els.resultsSummary.textContent = "no runs yet";
      els.export.disabled = true;
      return;
    }
    const both = state.results.filter((r) => r.dosOk && r.rustOk).length;
    const dosOnly = state.results.filter((r) => r.dosOk && !r.rustOk).length;
    const rustOnly = state.results.filter((r) => !r.dosOk && r.rustOk).length;
    const dosLps = avg(state.results.map((r) => r.dos && r.dos.lettersPerSec));
    const rustTps = avg(state.results.map((r) => r.rust && r.rust.totalTokPerSec));
    els.resultsSummary.textContent =
      `${n} runs · both correct ${both} · DOS only ${dosOnly} · Rust only ${rustOnly} · ` +
      `avg DOS ${fmtNum(dosLps, 1)} l/s · avg Rust ${fmtNum(rustTps, 1)} tok/s` +
      (dosLps > 0 && rustTps > 0 ? ` · ${(rustTps / dosLps).toFixed(1)}×` : "");
    els.export.disabled = false;
  }

  function avg(values) {
    const nums = values.filter(Number.isFinite);
    if (!nums.length) return NaN;
    return nums.reduce((s, v) => s + v, 0) / nums.length;
  }

  /* ------------------------------------------------------------------ */
  /* Charts                                                              */
  /* ------------------------------------------------------------------ */

  const meanLinePlugin = {
    id: "meanLine",
    afterDraw(chart, _args, opts) {
      const value = Number(opts.value);
      if (!Number.isFinite(value)) return;
      const scale = chart.scales.x;
      const area = chart.chartArea;
      if (!scale || !area) return;
      const x = scale.getPixelForValue(value);
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(219,97,162,0.9)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, area.top);
      ctx.lineTo(x, area.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#db61a2";
      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "right";
      ctx.fillText(`mean ${value.toFixed(0)}×`, x - 4, area.top + 9);
      ctx.restore();
    },
  };

  const dumbbellPlugin = {
    id: "dumbbell",
    beforeDatasetsDraw(chart) {
      const dos = chart.data.datasets[0]?.data || [];
      const rust = chart.data.datasets[1]?.data || [];
      const x = chart.scales.x;
      const y = chart.scales.y;
      if (!x || !y) return;
      const ctx = chart.ctx;
      ctx.save();
      for (let i = 0; i < dos.length; i++) {
        const a = dos[i];
        const b = rust[i];
        if (!a || !b || !Number.isFinite(a.x) || !Number.isFinite(b.x)) continue;
        const x1 = x.getPixelForValue(Math.max(1, a.x));
        const x2 = x.getPixelForValue(Math.max(1, b.x));
        const yy = y.getPixelForValue(a.y);
        const grad = ctx.createLinearGradient(x2, yy, x1, yy);
        grad.addColorStop(0, "rgba(86,212,221,0.42)");
        grad.addColorStop(1, "rgba(210,153,34,0.42)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x2, yy);
        ctx.lineTo(x1, yy);
        ctx.stroke();
      }
      ctx.restore();
    },
  };

  function setupChartDefaults() {
    if (chartDefaultsReady || !window.Chart) return;
    const Chart = window.Chart;
    Chart.defaults.color = "#8b949e";
    Chart.defaults.font.family =
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    Chart.defaults.font.size = 10;
    Chart.defaults.borderColor = "rgba(255,255,255,0.06)";
    Chart.defaults.plugins.tooltip.backgroundColor = "#0b0f14";
    Chart.defaults.plugins.tooltip.borderColor = "#2a323d";
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    Chart.defaults.plugins.tooltip.titleColor = "#e6edf3";
    Chart.defaults.plugins.tooltip.bodyColor = "#c8d3dc";
    Chart.defaults.plugins.tooltip.padding = 10;
    chartDefaultsReady = true;
  }

  function destroyCharts() {
    for (const key of Object.keys(charts)) {
      if (charts[key]) {
        charts[key].destroy();
        charts[key] = null;
      }
    }
  }

  function shortScenario(sc) {
    const q = sc.question.replace(/\s+/g, " ").trim();
    return q.length > 38 ? q.slice(0, 37) + "…" : q;
  }

  function linreg(points) {
    const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (pts.length < 2) return null;
    const n = pts.length;
    const sx = pts.reduce((s, p) => s + p.x, 0);
    const sy = pts.reduce((s, p) => s + p.y, 0);
    const sxx = pts.reduce((s, p) => s + p.x * p.x, 0);
    const sxy = pts.reduce((s, p) => s + p.x * p.y, 0);
    const den = n * sxx - sx * sx;
    if (!den) return null;
    const slope = (n * sxy - sx * sy) / den;
    const intercept = (sy - slope * sx) / n;
    const xs = pts.map((p) => p.x);
    return {
      slope,
      intercept,
      xmin: Math.min(...xs),
      xmax: Math.max(...xs),
      at: (x) => slope * x + intercept,
    };
  }

  function pearson(xs, ys) {
    const pairs = xs
      .map((x, i) => [x, ys[i]])
      .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    if (pairs.length < 2) return NaN;
    const n = pairs.length;
    const mx = pairs.reduce((s, p) => s + p[0], 0) / n;
    const my = pairs.reduce((s, p) => s + p[1], 0) / n;
    let num = 0, dx = 0, dy = 0;
    for (const [x, y] of pairs) {
      num += (x - mx) * (y - my);
      dx += (x - mx) ** 2;
      dy += (y - my) ** 2;
    }
    return dx && dy ? num / Math.sqrt(dx * dy) : NaN;
  }

  function fmtEngineTime(ms) {
    if (!Number.isFinite(ms)) return "—";
    if (ms >= 1000) return (ms / 1000).toFixed(2) + " s";
    if (ms >= 10) return ms.toFixed(0) + " ms";
    return ms.toFixed(1) + " ms";
  }

  function updateCharts() {
    if (!window.Chart) {
      if (!chartWarned) {
        chartWarned = true;
        log("Chart.js did not load; charts disabled");
      }
      els.chartsSection.hidden = true;
      return;
    }
    setupChartDefaults();

    const runs = state.results.filter((r) => r.dos && r.rust);
    if (!runs.length) {
      destroyCharts();
      els.chartsSection.hidden = true;
      return;
    }
    els.chartsSection.hidden = false;
    destroyCharts();

    const labels = runs.map((r) => shortScenario(r.scenario));
    const speedups = runs.map((r) => r.rust.totalTokPerSec / r.dos.lettersPerSec);
    const mean = avg(speedups);
    const finite = speedups.filter(Number.isFinite);
    const min = finite.length ? Math.min(...finite) : NaN;
    const max = finite.length ? Math.max(...finite) : NaN;

    const tokens = runs.map((r) => r.rust.tokens);
    const rustRates = runs.map((r) => r.rust.totalTokPerSec);
    const dosRates = runs.map((r) => r.dos.lettersPerSec);
    const corrRust = pearson(tokens, rustRates);
    const corrDos = pearson(tokens, dosRates);

    const totalTokens = runs.reduce((s, r) => s + (r.rust.tokens || 0), 0);
    const totalDosSeconds = runs.reduce((s, r) => s + (r.dos.dosSeconds || 0), 0);
    const totalRustMs = runs.reduce(
      (s, r) => s + (r.rust.promptMs || 0) + (r.rust.decodeMs || 0),
      0
    );

    els.speedupNote.textContent = `mean ${mean.toFixed(0)}× · ${min.toFixed(0)}–${max.toFixed(0)}×`;
    els.rateNote.textContent = `r = ${corrRust.toFixed(2)} Rust · ${corrDos.toFixed(2)} DOS`;
    els.chartsStat.innerHTML =
      `<b>${mean.toFixed(0)}× mean</b>${runs.length} scenarios · ${totalTokens} tokens<br>` +
      `${totalDosSeconds.toFixed(1)} s DOS · ${(totalRustMs / 1000).toFixed(3)} s Rust`;

    // 1. Speedup by scenario -------------------------------------------------
    const speedupCtx = $("chart-speedup").getContext("2d");
    charts.speedup = new window.Chart(speedupCtx, {
      type: "bar",
      data: {
        labels,
        datasets: [{
          label: "speedup",
          data: speedups,
          backgroundColor: "rgba(86,212,221,0.55)",
          borderColor: "#56d4dd",
          borderWidth: 1,
          borderRadius: 3,
          barPercentage: 0.8,
        }],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        layout: { padding: { right: 20, top: 4, bottom: 4 } },
        scales: {
          x: {
            beginAtZero: true,
            suggestedMax: Number.isFinite(max) ? max * 1.1 : undefined,
            grid: { color: "rgba(255,255,255,0.055)" },
            ticks: { color: "#8b949e", callback: (v) => v + "×" },
            title: {
              display: true,
              text: "Rust total tok/s ÷ DOS letters/s",
              color: "#58616d",
              font: { size: 9 },
            },
          },
          y: {
            grid: { display: false },
            ticks: { color: "#c8d3dc", autoSkip: false, font: { size: 9 } },
          },
        },
        plugins: {
          legend: { display: false },
          meanLine: { value: mean },
          tooltip: {
            callbacks: {
              title: (items) => runs[items[0].dataIndex].scenario.question,
              label: (item) => {
                const r = runs[item.dataIndex];
                const sp = speedups[item.dataIndex];
                return [
                  ` ${sp.toFixed(1)}× speedup`,
                  ` Rust ${r.rust.totalTokPerSec.toFixed(1)} tok/s · DOS ${r.dos.lettersPerSec.toFixed(1)} l/s`,
                  ` ${r.rust.tokens} tokens · ${r.dos.dosSeconds.toFixed(1)} s DOS vs ${fmtEngineTime((r.rust.promptMs || 0) + (r.rust.decodeMs || 0))} Rust`,
                ];
              },
            },
          },
        },
      },
      plugins: [meanLinePlugin],
    });

    // 2. Throughput vs answer length ----------------------------------------
    const rustPoints = runs.map((r) => ({
      x: r.rust.tokens,
      y: r.rust.totalTokPerSec,
      scenario: r.scenario,
    }));
    const dosPoints = runs.map((r) => ({
      x: r.dos.letters,
      y: r.dos.lettersPerSec,
      scenario: r.scenario,
    }));
    const trendR = linreg(rustPoints);
    const trendD = linreg(dosPoints);
    const datasets = [
      {
        type: "scatter",
        label: "Rust total tok/s",
        data: rustPoints,
        yAxisID: "y",
        backgroundColor: "#56d4dd",
        borderColor: "#56d4dd",
        pointRadius: 4,
        pointHoverRadius: 6,
      },
      {
        type: "scatter",
        label: "DOS letters/s",
        data: dosPoints,
        yAxisID: "y1",
        backgroundColor: "#d29922",
        borderColor: "#d29922",
        pointRadius: 4,
        pointHoverRadius: 6,
      },
    ];
    if (trendR) {
      datasets.push({
        type: "line",
        label: "Rust trend",
        data: [
          { x: trendR.xmin, y: trendR.at(trendR.xmin) },
          { x: trendR.xmax, y: trendR.at(trendR.xmax) },
        ],
        yAxisID: "y",
        borderColor: "rgba(86,212,221,0.5)",
        borderDash: [5, 4],
        borderWidth: 1,
        pointRadius: 0,
        fill: false,
      });
    }
    if (trendD) {
      datasets.push({
        type: "line",
        label: "DOS trend",
        data: [
          { x: trendD.xmin, y: trendD.at(trendD.xmin) },
          { x: trendD.xmax, y: trendD.at(trendD.xmax) },
        ],
        yAxisID: "y1",
        borderColor: "rgba(210,153,34,0.5)",
        borderDash: [5, 4],
        borderWidth: 1,
        pointRadius: 0,
        fill: false,
      });
    }

    const rateCtx = $("chart-rate").getContext("2d");
    charts.rate = new window.Chart(rateCtx, {
      type: "scatter",
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        scales: {
          x: {
            type: "linear",
            beginAtZero: true,
            title: {
              display: true,
              text: "answer length (tokens / letters)",
              color: "#58616d",
              font: { size: 9 },
            },
            grid: { color: "rgba(255,255,255,0.055)" },
            ticks: { precision: 0, color: "#8b949e" },
          },
          y: {
            position: "left",
            beginAtZero: true,
            title: {
              display: true,
              text: "Rust total tok/s",
              color: "rgba(86,212,221,0.8)",
              font: { size: 9 },
            },
            grid: { color: "rgba(255,255,255,0.055)" },
            ticks: { color: "#56d4dd" },
          },
          y1: {
            position: "right",
            beginAtZero: true,
            title: {
              display: true,
              text: "DOS letters/s",
              color: "rgba(210,153,34,0.8)",
              font: { size: 9 },
            },
            grid: { drawOnChartArea: false },
            ticks: { color: "#d29922" },
          },
        },
        plugins: {
          legend: {
            labels: { color: "#8b949e", boxWidth: 8, font: { size: 9 } },
          },
          tooltip: {
            filter: (item) => item.dataset.type !== "line",
            callbacks: {
              title: (items) =>
                items[0].raw && items[0].raw.scenario
                  ? items[0].raw.scenario.question
                  : "",
              label: (item) => {
                const v = item.raw;
                const unit = item.dataset.yAxisID === "y1" ? " l/s" : " tok/s";
                return ` ${item.dataset.label}: ${v.y.toFixed(1)}${unit} · ${v.x} letters`;
              },
            },
          },
        },
      },
    });

    // 3. Engine time per answer (log-scale dumbbell) ------------------------
    const timeDosPoints = runs.map((r, i) => ({
      x: Math.max(1, r.dos.dosSeconds * 1000),
      y: i,
      scenario: r.scenario,
    }));
    const timeRustPoints = runs.map((r, i) => ({
      x: Math.max(1, (r.rust.promptMs || 0) + (r.rust.decodeMs || 0)),
      y: i,
      scenario: r.scenario,
    }));
    const maxTime = Math.max(
      10,
      ...timeDosPoints.map((p) => p.x),
      ...timeRustPoints.map((p) => p.x)
    );

    const timeCtx = $("chart-time").getContext("2d");
    charts.time = new window.Chart(timeCtx, {
      type: "scatter",
      data: {
        datasets: [
          {
            type: "scatter",
            label: "DOS engine time",
            data: timeDosPoints,
            backgroundColor: "#d29922",
            borderColor: "#d29922",
            pointRadius: 5,
            pointHoverRadius: 7,
          },
          {
            type: "scatter",
            label: "Rust engine time",
            data: timeRustPoints,
            backgroundColor: "#56d4dd",
            borderColor: "#56d4dd",
            pointRadius: 5,
            pointHoverRadius: 7,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        scales: {
          x: {
            type: "logarithmic",
            min: 1,
            max: maxTime * 1.35,
            title: {
              display: true,
              text: "engine time (log scale)",
              color: "#58616d",
              font: { size: 9 },
            },
            grid: { color: "rgba(255,255,255,0.055)" },
            ticks: {
              color: "#8b949e",
              maxTicksLimit: 8,
              callback: (v) => (v >= 1000 ? v / 1000 + "s" : v + "ms"),
            },
          },
          y: {
            type: "linear",
            min: -0.6,
            max: runs.length - 0.4,
            reverse: true,
            grid: { display: false },
            ticks: {
              stepSize: 1,
              autoSkip: false,
              color: "#c8d3dc",
              font: { size: 9 },
              callback: (v) => {
                const i = Math.round(v);
                return Number.isInteger(v) && labels[i] ? labels[i] : "";
              },
            },
          },
        },
        plugins: {
          legend: {
            labels: { color: "#8b949e", boxWidth: 8, font: { size: 9 } },
          },
          tooltip: {
            filter: (item) => item.dataset.type === "scatter",
            callbacks: {
              title: (items) => items[0].raw.scenario.question,
              label: (item) => {
                const r = runs[item.raw.y];
                return ` ${item.dataset.label}: ${fmtEngineTime(item.raw.x)} · ${r.rust.tokens} tokens`;
              },
              afterBody: (items) => {
                const i = items[0].raw.y;
                return [` speedup: ${speedups[i].toFixed(1)}×`];
              },
            },
          },
        },
      },
      plugins: [dumbbellPlugin],
    });
  }

  async function runBoth(scenario, opts = {}) {
    const batch = !!opts.batch;
    const prompt = scenario.question;
    if (!batch) busy(true);
    setStatus(`running: ${scenario.question}`, "warn");
    els.progress.textContent = "";

    // Clear per-run readouts.
    els.dosAnswer.innerHTML = '<span class="empty">DOS is thinking…</span>';
    els.rustAnswer.innerHTML = '<span class="empty">Rust is thinking…</span>';
    ["dosWall", "dosLetters", "dosLps", "dosHlps", "dosTtft"].forEach((k) => (els[k].textContent = "—"));
    ["rustPromptMs", "rustDecodeMs", "rustTokens", "rustTps", "rustTtft"].forEach((k) => (els[k].textContent = "—"));

    const startedAt = performance.now();
    const [dosRes, rustRes] = await Promise.allSettled([
      state.dos.run(prompt),
      state.rust.run(prompt),
    ]);

    const dos = dosRes.status === "fulfilled" ? dosRes.value : null;
    const rust = rustRes.status === "fulfilled" ? rustRes.value : null;
    const dosError = dosRes.status === "rejected" ? String(dosRes.reason) : "";
    const rustError = rustRes.status === "rejected" ? String(rustRes.reason) : "";
    if (!dos) {
      log(`dos error: ${dosError}`);
      els.dosAnswer.innerHTML = `<span class="label">DOS error</span>${esc(dosError)}`;
      setState(els.dosState, "error", "err");
    }
    if (!rust) {
      log(`rust error: ${rustError}`);
      els.rustAnswer.innerHTML = `<span class="label">Rust error</span>${esc(rustError)}`;
      setState(els.rustState, "error", "err");
    }

    const run = {
      seq: ++state.seq,
      scenario,
      dos,
      rust,
      dosError,
      rustError,
      dosOk: dos ? isCorrect(dos.answer, scenario.expected) : false,
      rustOk: rust ? isCorrect(rust.answer, scenario.expected) : false,
      wallMs: performance.now() - startedAt,
    };
    state.results.push(run);
    addResultRow(run);
    updateVerdict(run);

    log(
      `run #${run.seq} ${scenario.id}: dos=${dos ? JSON.stringify(dos.answer) : "ERR"} ` +
      `rust=${rust ? JSON.stringify(rust.answer) : "ERR"} ` +
      `(${fmtMs(run.wallMs)} total)`
    );

    if (!batch) busy(false);
    setStatus(
      `done: ${scenario.id} · DOS ${run.dosOk ? "✓" : "✗"} · Rust ${run.rustOk ? "✓" : "✗"}`,
      run.dosOk && run.rustOk ? "ok" : ""
    );
    return run;
  }

  async function runSelected() {
    if (state.running) return;
    state.stop = false;
    state.batch = false;
    const sc = state.selected;
    if (!sc) return;
    const question = els.prompt.value.trim() || sc.question;
    const runScenario = { ...sc, question };
    try {
      await runBoth(runScenario);
    } catch (e) {
      log(`fatal: ${e}`);
      setStatus(String(e), "err");
      busy(false);
    }
  }

  async function runAll() {
    if (state.running) return;
    state.stop = false;
    state.batch = true;
    busy(true);
    els.export.disabled = true;
    let i = 0;
    for (const sc of state.scenarios) {
      if (state.stop) break;
      i++;
      els.progress.textContent = `${i}/${state.scenarios.length}`;
      selectScenario(sc);
      try {
        await runBoth(sc, { batch: true });
      } catch (e) {
        log(`run-all stopped at ${sc.id}: ${e}`);
        break;
      }
      await sleep(150);
    }
    els.progress.textContent = state.stop ? "stopped" : "complete";
    setStatus(
      state.stop ? "run-all stopped" : `run-all complete · ${state.results.length} runs`,
      state.stop ? "warn" : "ok"
    );
    state.batch = false;
    busy(false);
    els.export.disabled = state.results.length === 0;
  }

  function selectScenario(sc) {
    state.selected = sc;
    els.scenario.value = sc.id;
    els.prompt.value = sc.question;
    els.rustAnswer.innerHTML = `<span class="empty">ready to run “${esc(sc.question)}”</span>`;
    els.dosAnswer.innerHTML = '<span class="empty">ready — press Run A/B</span>';
    els.verdictBody.textContent = "Run a scenario to compare the two runtimes.";
    els.verdictStats.innerHTML = "";
  }

  function exportCsv() {
    const header = [
      "seq", "id", "category", "question", "expected",
      "dos_answer", "dos_letters", "dos_seconds", "dos_letters_per_sec", "dos_harness_lps", "dos_wall_ms", "dos_ttft_ms", "dos_ok",
      "rust_answer", "rust_tokens", "rust_prompt_ms", "rust_decode_ms", "rust_tok_per_sec", "rust_total_tok_per_sec", "rust_wall_ms", "rust_ttft_ms", "rust_ok",
      "total_wall_ms",
    ];
    const rows = state.results.map((r) => [
      r.seq, r.scenario.id, r.scenario.category, r.scenario.question, r.scenario.expected[0],
      r.dos ? r.dos.answer : "", r.dos ? r.dos.letters : "", r.dos ? r.dos.dosSeconds : "",
      r.dos ? r.dos.lettersPerSec : "", r.dos ? r.dos.harnessLps : "", r.dos ? r.dos.wallMs : "", r.dos ? r.dos.ttftMs : "", r.dosOk,
      r.rust ? r.rust.answer : "", r.rust ? r.rust.tokens : "", r.rust ? r.rust.promptMs : "",
      r.rust ? r.rust.decodeMs : "", r.rust ? r.rust.tokPerSec : "", r.rust ? r.rust.totalTokPerSec : "", r.rust ? r.rust.wallMs : "",
      r.rust ? r.rust.ttftMs : "", r.rustOk, r.wallMs,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tiny-ab-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function resetAll() {
    if (state.running) {
      state.stop = true;
      return;
    }
    state.results = [];
    state.seq = 0;
    els.resultsBody.innerHTML = "";
    updateSummary();
    destroyCharts();
    els.chartsSection.hidden = true;
    els.verdictBody.textContent = "Run a scenario to compare the two runtimes.";
    els.verdictStats.innerHTML = "";
    state.rust.reset();
    ["dosWall", "dosLetters", "dosLps", "dosHlps", "dosTtft"].forEach((k) => (els[k].textContent = "—"));
    els.dosAnswer.innerHTML = '<span class="empty">ready — press Run A/B</span>';
    setStatus("results cleared · engines ready", "ok");
    log("reset: cleared results");
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */

  async function main() {
    els.log.textContent = "";
    setStatus("loading scenarios…");
    log("harness boot");

    try {
      const res = await fetch("scenarios.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`scenarios.json HTTP ${res.status}`);
      const data = await res.json();
      state.scenarios = data.scenarios || [];
      for (const sc of state.scenarios) {
        const opt = document.createElement("option");
        opt.value = sc.id;
        opt.textContent = `${sc.category} · ${sc.question}`;
        els.scenario.appendChild(opt);
      }
      log(`loaded ${state.scenarios.length} scenarios`);
      selectScenario(state.scenarios[0]);
    } catch (e) {
      setStatus("failed to load scenarios", "err");
      log(`scenario load error: ${e}`);
      return;
    }

    els.scenario.addEventListener("change", () => {
      const sc = state.scenarios.find((s) => s.id === els.scenario.value);
      if (sc) selectScenario(sc);
    });
    els.prompt.addEventListener("input", () => {
      if (state.selected && els.prompt.value !== state.selected.question) {
        els.rustAnswer.innerHTML = '<span class="empty">edited prompt — Run A/B sends it to both engines</span>';
      }
    });
    els.run.onclick = runSelected;
    els.runAll.onclick = runAll;
    els.reset.onclick = resetAll;
    els.export.onclick = exportCsv;
    $("dos-restart").onclick = async () => {
      if (state.running) return;
      els.run.disabled = true;
      try {
        await state.dos.restart();
        setStatus("DOS VM restarted · ready", "ok");
      } catch (e) {
        log(`DOS restart error: ${e}`);
        setStatus("DOS restart failed (see log)", "err");
      } finally {
        els.run.disabled = false;
      }
    };

    state.dos = new DosEngine();
    state.rust = new RustEngine();

    new MutationObserver(() => {
      const el = $("dos-strip-state");
      if (!el) return;
      el.textContent = els.dosState.textContent.toUpperCase();
      el.className = els.dosState.classList.contains("ready") ? "done" : "active";
    }).observe(els.dosState, { childList: true, characterData: true, subtree: true });

    const bootDos = state.dos.boot().catch((e) => {
      log(`DOS boot error: ${e}`);
      setState(els.dosState, "error", "err");
      setStatus("DOS failed to boot (see log)", "err");
      throw e;
    });
    const bootRust = state.rust.boot().catch((e) => {
      log(`Rust boot error: ${e}`);
      setState(els.rustState, "error", "err");
      setStatus("Rust wasm failed to load (see log)", "err");
      throw e;
    });

    const results = await Promise.allSettled([bootDos, bootRust]);
    if (results.every((r) => r.status === "fulfilled")) {
      setStatus("ready · both engines at text input · pick a scenario", "ok");
      log("both engines ready");
    } else {
      setStatus("one engine failed to boot — see log", "err");
    }
  }

  main();
})();
