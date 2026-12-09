<p align="center">
  <a href="https://www.livive.net/">
    <img src="docs/assets/livive-banner.png" alt="Livive — interactive portfolio of games, AI/ML, vision, language, and dev tools" width="100%">
  </a>
</p>

# tiny-rs-livive-net

**TINY 2.1** — a 367K-parameter question-answering transformer written in Turbo C
2.0 for plain DOS, paired with a `#![no_std]` Rust/Wasm port and a browser A/B lab
that runs both engines side by side on the same prompts.

[![CI](https://github.com/jpeckenpaugh/tiny-rs-livive-net/actions/workflows/ci.yml/badge.svg)](https://github.com/jpeckenpaugh/tiny-rs-livive-net/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-tiny.livive.net-blue.svg)](https://tiny.livive.net/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](#license)

**▶ [Try the live A/B lab](https://tiny.livive.net/)** — boot FreeDOS and the
Rust/Wasm port in one page, run each prompt through both, and compare accuracy,
latency, and throughput.

<p align="center">
  <a href="https://tiny.livive.net/">
    <img src="tiny21.png" alt="TINY 2.1 running under DOS with the live neural monitor" width="100%">
  </a>
</p>
<p align="center"><sub>TINY 2.1 under FreeDOS · <a href="https://tiny.livive.net/">Open the A/B lab</a> · <a href="https://www.livive.net/p/tiny-rs-livive-net/">Livive project page</a></sub></p>

## What it is

- **DOS-native transformer.** Four layers, 367K parameters, written in Turbo C
  2.0; `TINY.EXE` plus a ~380 KB `TINY.BIN` run in 540 KB of conventional memory
  on a 386 or Pentium.
- **`#![no_std]` Rust port.** The same weights compiled to
  `wasm32-unknown-unknown` as a headless state machine driven from JavaScript.
- **Side-by-side A/B lab.** `index.html` boots FreeDOS/`TINY.EXE` in v86 next to
  `tiny.wasm`, sends both 22 frozen prompts greedily, and records wall time,
  time-to-first-token, letters/tokens per second, accuracy, per-layer activity,
  and confidence.
- **Live charts and CSV export.** Chart.js views for per-scenario speedup,
  throughput vs. answer length, and engine time; results export as CSV.
- **Full training kit.** Facts, a phrasing generator, and PyTorch train/eval/export
  scripts; the checked-in `training/tiny2.pt` re-exports the released `TINY.BIN`.
  The model scored 61% on 780 unseen test questions.

## Quick start

```sh
# Repository checks: pages, wasm header, scenarios, config
uv run pytest

# Serve the A/B lab at http://localhost:8080
python3 -m http.server 8080

# Or run the same static site in Docker
docker compose -f docker/compose.yaml up --build
```

Run the DOS program by copying `dos/TINY.EXE` and `dos/TINY.BIN` into one folder
on a DOS machine, then:

```text
C:\TINY> TINY
```

Continue training and export a new network:

```sh
cd training
python3 gen2.py                 # show sample generated questions
python3 train2.py eval tiny2.pt
python3 train2.py export tiny2.pt TINY.BIN
```

## Documentation

| Doc | Contents |
| --- | --- |
| [Details](docs/DETAILS.md) | browser pages, DOS setup, A/B lab architecture, build inputs |
| [DOS program](dos/README.TXT) | keys, options, memory, sound, and Turbo C rebuild |
| [Training kit](training/TRAINING.TXT) | fact formats, generator, training/eval/export workflow |
| [Data licences](DATA_LICENSES.md) | ODbL and CC BY-SA attribution for derived datasets |
| [License](LICENSE) | MIT terms for the code |

## Project layout

```
index.html      A/B lab homepage: DOS vs Rust, metrics, and charts
ab.js, ab.css   scenario driver, engine harness, and UI
dos.html        original v86 FreeDOS demo
jsdos.html      js-dos packaging of the same DOS program
tiny.wasm       no_std Rust port, checked in
scenarios.json  22-prompt benchmark with acceptable answers
config/         server and asset paths
dos/            TINY.C, TINY.EXE, TINY.BIN, Turbo C build files
training/       facts, generator, PyTorch kit, tiny2.pt
v86/            FreeDOS boot images and v86 runtime
vendor/         Chart.js 4.4.7 (MIT)
docs/           detailed documentation and Livive banner
docker/         static-site container
tests/          pytest checks for pages, assets, and config
tools/          plain-text FreeDOS image builder
```

## License

The code is licensed under the [MIT License](LICENSE). Three derived data files
carry ODbL 1.0 or CC BY-SA 3.0 terms; see [Data licences](DATA_LICENSES.md) for
the full attribution.

-----

[![Mapped by AI-Atlas](https://getaiatlas.com/api/badge/jpeckenpaugh/tiny-rs-livive-net)](https://getaiatlas.com/projects/jpeckenpaugh/tiny-rs-livive-net)
