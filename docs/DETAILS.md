# TINY 2.1 — Detailed Documentation

## Browser pages

- **`/` (`index.html`) — A/B lab:** DOS vs Rust side-by-side, live state-machine/metrics views and charts.
- **`/dos.html` — original v86 demo:** the FreeDOS/`TINY.EXE` experience with keyboard, sound, and the neon UI.
- **`/jsdos.html` — js-dos packaging:** the same DOS program bundled for js-dos.
- **`/ab.html`** redirects to `/` for old links.

## Run on DOS

Copy the files from the `dos` folder to the DOS machine, then:

```text
C:\> CD \TINY
C:\TINY> TINY
```

Keep `TINY.EXE` and `TINY.BIN` in the same folder. `dos/README.TXT` has the keys, options, and details. To rebuild: `TCC -ml TINY.C`.

## Train it yourself

The `training` folder is the complete training kit: the facts, the generator that turns them into question/answer pairs in many wordings (`gen2.py`), and the PyTorch training script (`train2.py`). Needs Python 3, NumPy, and PyTorch; both are pinned in the `training` extra of `uv.lock` and a normal CPU is enough.

```bash
uv sync --frozen --extra training                 # from the repo root; installs numpy + torch
cd training
python3 gen2.py                                   # show sample questions
python3 train2.py eval tiny2.pt                   # release model: float 61.5%, 8-bit 61.3%
python3 train2.py eval ../dos/TINY.BIN            # TNY2 weight file: 8-bit 61.3%
python3 train2.py export tiny2.pt TINY.BIN        # byte-identical to dos/TINY.BIN

# short reproducible CPU demo (fixed samples + seed; not the release model):
python3 train2.py train 0 demo.pt --samples 2048 --bs 64 --lr 4e-3 --seed 0
python3 train2.py export demo.pt TINY_DEMO.BIN
python3 train2.py eval TINY_DEMO.BIN

# continue the release model (wall-clock run; step count varies):
python3 train2.py train 60 more.pt --resume tiny2.pt --seed 0 --lr 5e-4 --decay 0.3 --eval-every 20
python3 train2.py export more.pt TINY.BIN         # TINY.EXE reads the new TNY2 file
```

Add your own facts to `training/facts/` (format in `training/TRAINING.TXT`). Exporting `tiny2.pt` unchanged gives exactly the released `TINY.BIN`. `eval` accepts `.pt` and TNY2/v1 `.BIN` files: a `.pt` reports float and 8-bit scores, a `.BIN` reports the 8-bit score that DOS and Wasm actually run. A recorded demo run and release eval are in `training/examples/`; the 15M-sample Colab notebook is not run in CI.

## A/B lab: DOS vs Rust

The homepage (`index.html` or <https://tiny.livive.net/>) is a side-by-side comparison. The left pane boots `TINY.EXE 0 /P` under FreeDOS in v86; the right pane runs the `#![no_std]` Rust port as a headless `wasm32-unknown-unknown` state machine. An external scenario driver in `ab.js` types the same prompt into both engines and records wall time, time-to-first-token, letters/tokens per second, answer accuracy, per-layer activity, and confidence. The page also renders three live Chart.js views: per-scenario speedup, throughput vs answer length, and a log-scale engine-time dumbbell.

The DOS side uses plain-text mode so its built-in `[N letters in X.Y seconds]` line can be scraped from the VGA text buffer. Both engines run greedy (creativity 0), so they should agree token for token.

### Build inputs

```bash
# Rust state machine: the source (tiny-core, tiny-wasm) is NOT in this repo and
# is not currently linked publicly. tiny.wasm is checked in as a binary; see
# docs/VENDORING.md for its sha256, ABI exports and provenance.
# Regenerate the plain-text FreeDOS boot image from freedos722.img:
python3 tools/make-plain-image.py
# Headless reference vs Wasm token-ID parity (Node 20+ and NumPy only):
uv sync --frozen --extra parity
uv run --frozen --extra parity python tools/parity.py
# Serve the static site:
python3 -m http.server 8080
```

`tiny.wasm` and `v86/freedos722-tiny-p.img` are checked in, so the page runs from a plain static server with no build step. Charts are rendered with Chart.js 4.4.7, vendored as `vendor/chart.umd.min.js` (MIT) so the page has no CDN dependency.

### Provenance and CI

- `docs/VENDORING.md` records upstream URLs, retrieval dates, SHA-256 hashes and local-modification status for v86, the BIOS files, the FreeDOS images, js-dos, Chart.js and the binaries. The four v86 runtime/BIOS files are byte-identical to the copy.sh rolling build fetched 2026-12-14; that upstream is **not pinned to a version**. `tests/test_vendoring.py` enforces the hashes.
- `tiny.wasm` embeds `dos/TINY.BIN` byte for byte. The CI `parity` job checks that embedding, the `tiny_model_bytes()` size, and greedy token-ID parity on all 22 `scenarios.json` prompts against an independent NumPy TNY2 reader (`tools/parity.py`), reporting the first divergence. It runs offline under Node and does not boot v86, so **DOS itself is not exercised in CI**; the browser A/B lab remains the manual check for the DOS path.
- `tests/test_repo.py` remains the fast asset/config check; the parity harness is kept out of it because it needs Node and NumPy.
