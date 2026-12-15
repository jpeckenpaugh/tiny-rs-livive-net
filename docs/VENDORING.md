# Vendored and binary assets

Hashes below are SHA-256. "Retrieved" is when the upstream comparison was made
(2026-12-14) or when the file first entered this repository. `tests/test_vendoring.py`
asserts every hash in the table, so edits to these files fail CI until this page is
updated. Licences for third-party components are not assessed here (see `LICENSE`
and `DATA_LICENSES.md`); that review is the owner's decision.

## v86 emulator runtime and BIOS

| File | Upstream URL | Upstream ref | Retrieved | SHA-256 | Local modifications |
| --- | --- | --- | --- | --- | --- |
| `v86/libv86.js` | `https://copy.sh/v86/build/libv86.js` | copy.sh rolling build; **not pinned to a version** | 2026-12-14 | `b80fba71dacb7977e5b46800b3ba194bba7fe13e52fa3d22f80cc060ff015a4e` | None detected: byte-identical to the URL above |
| `v86/v86.wasm` | `https://copy.sh/v86/build/v86.wasm` | copy.sh rolling build; **not pinned to a version** | 2026-12-14 | `abd512988f39f5c81d4930f564bafa1a6e1e0d5210de9b20e2bdec13fbc318d9` | None detected: byte-identical to the URL above |
| `v86/seabios.bin` | `https://copy.sh/v86/bios/seabios.bin` | copy.sh rolling build; **not pinned to a version** | 2026-12-14 | `73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98` | None detected: byte-identical to the URL above |
| `v86/vgabios.bin` | `https://copy.sh/v86/bios/vgabios.bin` | copy.sh rolling build; **not pinned to a version** | 2026-12-14 | `a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880` | None detected: byte-identical to the URL above |

These files are the **unmodified copy.sh rolling build fetched on 2026-12-14**,
so there is no local source diff or patch to show. The build is not a tagged
release: the npm `v86` packages 0.5.474–0.5.494 and the GitHub `copy/v86`
release tagged `latest` (published 2026-11-27) are *different* builds and do
**not** match these hashes. Do not label the vendored files with those version
numbers. To make the dependency reproducible, the owner should pin a
`copy/v86` commit or release and replace these four files together, then update
this table.

## FreeDOS boot images

| File | Origin | Retrieved | SHA-256 | Local modifications |
| --- | --- | --- | --- | --- |
| `v86/freedos722.img` | FreeDOS 7.22 boot floppy image. Source URL/recipe not recorded in this repo; not independently verified | 2026-11-25 | `99279e68db593198b73fc5756cd2fdde93e471a8daaeab0c95c352d841490f1a` | None since commit `3dc7cda` |
| `v86/freedos722-tiny-p.img` | Generated from `v86/freedos722.img` by `python3 tools/make-plain-image.py` (rewrites `AUTOEXEC.BAT` to run `TINY.EXE 0 /P`) | 2026-12-04 | `e89a24d5400cd7a489aef747a5e4ca320dabfd0ed8ce8adb9bc4584b26b70b7f` | Build artifact; regenerated 2026-12-14 byte-identical |
| `v86/tiny21.img` | FAT12 data disk (`B:`) carrying `dos/TINY.EXE` and `dos/TINY.BIN`. Creation script is not in the repo | 2026-11-25 | `5007590f1ec6636ab602cafe330367b9eba61df679d749871d47aac57e53af72` | Contains the exact `dos/TINY.EXE` and `dos/TINY.BIN` bytes; no other changes verified |

## js-dos

| File | Upstream | Upstream ref | Retrieved | SHA-256 | Local modifications |
| --- | --- | --- | --- | --- | --- |
| `js-dos/js-dos.js` | js-dos v8 web player (`https://js-dos.com/`, `https://github.com/caiiiycuk/js-dos`) | js-dos v8 bundle; exact release **not recorded** | 2026-11-25 | `418dd5851377aa336af3abede5d57d68599a820fca34a50d8763fe87b39c9670` | None detected; not compared against a pinned download |
| `js-dos/js-dos.css` | same bundle | exact release **not recorded** | 2026-11-25 | `f993bf4a75912af05cf6d953815e6038adfdc57dd62c3cf9f69f7dd7f43ee2ac` | None detected; not compared against a pinned download |
| `tiny21.jsdos` | js-dos bundle built from `dos/TINY.EXE`, `dos/TINY.BIN` and a `.jsdos/dosbox.conf` | built in-repo artifact | 2026-11-25 | `25ab5da9e99a1ef8433a61a43dde447cf274e6146d596f658118be166e06771e` | Zip members `TINY.EXE` and `TINY.BIN` match `dos/` byte for byte |

## Chart.js

| File | Upstream URL | Upstream ref | Retrieved | SHA-256 | Local modifications |
| --- | --- | --- | --- | --- | --- |
| `vendor/chart.umd.min.js` | `https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js` (Chart.js 4.4.7, MIT) | `chart.js@4.4.7` npm | 2026-12-14 | `206b6e8bb00fc7bba2c7ee80ca41db3e9e05ba7be0aa35abeba9cfd5357f5d0e` | None: byte-identical to the pinned npm file |

## Model weights and binaries

| File | Origin | Retrieved | SHA-256 | Notes |
| --- | --- | --- | --- | --- |
| `dos/TINY.BIN` | Original project file; the released TINY 2.1 v2 (`TNY2`) weight file | 2026-11-17 | `4b603237070ad9084433537bf8d6c7470d0fc583e6a4f1f03c00cd17264e7095` | Byte-identical to `training/tiny2.pt` re-exported with `train2.py export` (torch 2.15.0 / numpy 2.5.5) |
| `dos/TINY.EXE` | Original project file; built with Turbo C 2.0 from `dos/TINY.C` (see `dos/README.TXT`) | 2026-11-17 | `c271eae89de3dedbdef90794a017a1f4d452d52a14d90e3cebebf9ace39022d8` | Not rebuilt during this review |
| `training/tiny2.pt` | Original project file; full-precision PyTorch checkpoint | 2026-11-17 | `16a3b456c5eff78513c586cfd9225755e1af8573afbb411203c9a6dfda36a58d` | `train2.py export` writes exactly `dos/TINY.BIN` |
| `tiny.wasm` | Rust/Wasm port built from the separate `tiny-rs` workspace; **source not in this repo** | 2026-12-04 | `53ac0638bef84072a00d5d9be01a7fc9ced08c8fe0d788e8d40e7fe260b9c700` | Embeds `dos/TINY.BIN` byte for byte at file offset 12528; see below |

### `tiny.wasm` provenance

- The Wasm module was added in commit `29f259a` and has no source, `Cargo.toml`,
  `build-tiny-wasm.sh`, or toolchain versions in this repository. `docs/DETAILS.md`
  says the source "lives in the tiny-rs workspace"; `github.com/jpeckenpaugh/tiny-rs`
  returned HTTP 404 on 2026-12-14, so the Rust source is **not publicly linked**.
- Embedded debug paths identify the crates: `tiny-core/src/format.rs`,
  `tiny-core/src/model.rs`, `tiny-core/src/math.rs`, `tiny-wasm/src/lib.rs`.
  The module targets `wasm32-unknown-unknown` and has no WASI imports; the exact
  `rustc`/LLVM version and build flags are not recorded anywhere in the repo.
- Exports used by `ab.js` and `tools/parity-wasm.mjs`: `memory`, `tiny_boot`,
  `tiny_init`, `tiny_reset`, `tiny_begin`, `tiny_step`, `tiny_confidence`,
  `tiny_state`, `tiny_last_error`, `tiny_model_bytes`, `tiny_layer_act`,
  `tiny_token_count`, `tiny_input_ptr`, `tiny_input_cap`, `tiny_prompt_len`,
  `tiny_reply_ptr`, `tiny_reply_len`. `tiny_step()` returns `0` at the end of
  an answer and otherwise the ASCII code of the next character (the token-ID
  mapping is in `tools/parity-wasm.mjs`).
- `tests/test_repo.py` only checks the WASM magic header. `tools/parity.py`
  (CI job `parity`) verifies that the weights embedded in `tiny.wasm` equal
  `dos/TINY.BIN` and that greedy token IDs agree on the 22 `scenarios.json`
  prompts. Neither checks that the module was built from any particular
  source.
- **Owner action:** publish or link the `tiny-core`/`tiny-wasm` sources and
  `build-tiny-wasm.sh`, or record the toolchain and build inputs here, so
  `tiny.wasm` can be rebuilt and audited. Until then its binary contents are
  hash-pinned but its source is not reproducible from this repository.

## Verification

```sh
uv run pytest -q tests/test_vendoring.py
uv run --frozen --extra parity python tools/parity.py --show 0
```

The v86 comparison command used on 2026-12-14:

```sh
curl -sL https://copy.sh/v86/build/libv86.js | shasum -a 256   # b80fba71…5a4e
curl -sL https://copy.sh/v86/build/v86.wasm  | shasum -a 256   # abd51298…18d9
curl -sL https://copy.sh/v86/bios/seabios.bin | shasum -a 256  # 73e3f359…4d98
curl -sL https://copy.sh/v86/bios/vgabios.bin | shasum -a 256  # a4bc0d80…7880
```
