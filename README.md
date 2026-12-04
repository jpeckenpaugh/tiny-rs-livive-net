# TINY 2.1 — a transformer for DOS

![TINY 2.1 running under DOS](tiny21.png)

A tiny question-answering transformer written in Turbo C 2.0. It runs on a
Pentium or 486DX under plain DOS and fits on a floppy disk.

- 367,000 parameters: 4 layers, 96 wide, reads and writes letter by letter
- 8-bit weights (one scale per row), 380 KB in all
- Needs about 540 KB of free conventional memory
- Trained on about 3,500 facts, each asked in many wordings
  Outside those it makes things up confidently
- Neon full-screen interface with a live neural monitor and a PC-speaker
  robot voice

Written by Fable 5.2 and trained by Opus 5.5.

## Browser pages

- **`/` (index.html) — A/B lab** — the new homepage: DOS vs Rust side-by-side,
  live state-machine/metrics views and charts. See below.
- **`/dos.html` — original v86 demo** — the FreeDOS/TINY.EXE experience with
  keyboard, sound and the neon UI.
- **`/jsdos.html` — js-dos packaging** — the same DOS program bundled for js-dos.
- **`/ab.html`** redirects to `/` for old links.

## Run

Copy the files from the `dos` folder to the DOS machine, then:

```
C:\> CD \TINY
C:\TINY> TINY
```

Keep `TINY.EXE` and `TINY.BIN` in the same folder. `dos/README.TXT` has the
keys, options and details. To rebuild: `TCC -ml TINY.C`

## Train it yourself

The `training` folder is the complete training kit: the facts, the
generator that turns them into question/answer pairs in many wordings
(`gen2.py`), and the PyTorch training script (`train2.py`). Needs Python 3,
NumPy and PyTorch; a normal CPU is enough.

```
cd training
python3 gen2.py                                   # show sample questions
python3 train2.py train 60 more.pt --resume tiny2.pt --lr 5e-4 --decay 0.3 --eval-every 20
python3 train2.py eval more.pt
python3 train2.py export more.pt TINY.BIN         # TINY.EXE reads the new file
```

Add your own facts to `training/facts/` (format in `training/TRAINING.TXT`).
Exporting `tiny2.pt` unchanged gives exactly the released `TINY.BIN`.

## A/B lab: DOS vs Rust

The homepage, [index.html](index.html) (or <https://tiny.livive.net/>), is a
side-by-side comparison. The left pane boots `TINY.EXE 0 /P` under FreeDOS in
v86; the right pane runs the `#![no_std]` Rust port as a headless
`wasm32-unknown-unknown` state machine. An external scenario driver in `ab.js`
types the same prompt into both engines and records wall time,
time-to-first-token, letters/tokens per second, answer accuracy, per-layer
activity and confidence. The page also renders three live Chart.js views:
per-scenario speedup, throughput vs answer length, and a log-scale engine-time
dumbbell.

The DOS side uses plain-text mode so its built-in
`[N letters in X.Y seconds]` line can be scraped from the VGA text buffer. Both
engines run greedy (creativity 0), so they should agree token for token.

Build inputs:

```bash
# Rust state machine (source lives in the tiny-rs workspace):
#   tiny-rs/build-tiny-wasm.sh -> tiny.wasm
# Regenerate the plain-text FreeDOS boot image from freedos722.img:
python3 tools/make-plain-image.py
# Serve the static site:
python3 -m http.server 8080
```

`tiny.wasm` and `v86/freedos722-tiny-p.img` are checked in, so the page runs from
a plain static server with no build step. Charts are rendered with Chart.js
4.4.7, vendored as `vendor/chart.umd.min.js` (MIT) so the page has no CDN
dependency.

## Licence

Code: MIT (`LICENSE`). Three data files derived from public datasets keep
their own licences (ODbL and CC BY-SA); see `DATA_LICENSES.md`.
