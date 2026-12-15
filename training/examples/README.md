# Training examples: recorded outputs

These files are recorded evidence, not model artifacts. No `.pt` or `.BIN` is
committed here; both are reproducible from the commands below. Both runs used a
fresh `git archive 6feb2f9e8ea0fd2ccd4016da2aff2304e7fd429c` checkout on
2026-12-14:

```sh
git archive 6feb2f9e8ea0fd2ccd4016da2aff2304e7fd429c | tar -x -C /tmp/tiny-fresh
cd /tmp/tiny-fresh
uv sync --frozen --extra training     # numpy 2.5.5, torch 2.15.0, Python 3.12.15
cd training
```

## 1. Release model (the shipped `TINY 2.1`, scored 61.5% float / 61.3% 8-bit)

See [`release_eval.txt`](release_eval.txt). Summary:

- `eval tiny2.pt 0`: float **61.5%**, 8-bit **61.3%** on the 780 held-out
  questions (`eval_set()`, seed 123: 120 fact `test_q` + 60 × 11 generator
  kinds). This reproduces the README's "61% on 780 unseen test questions";
  the generator kinds are held-out phrasings/wordings of the same generators,
  not an independent corpus.
- `eval ../dos/TINY.BIN 0`: 8-bit **61.3%**, identical to the 8-bit line for
  `tiny2.pt`. This is the score comparable to `TINY.EXE` and `tiny.wasm`,
  which load the TNY2 weights.
- `export tiny2.pt reexport.BIN`: 381,808 bytes, SHA-256
  `4b603237070ad9084433537bf8d6c7470d0fc583e6a4f1f03c00cd17264e7095`, equal to
  `dos/TINY.BIN`.

## 2. Short seeded CPU demo (NOT the release model)

See [`demo_run.log`](demo_run.log). Command:

```sh
python3 train2.py train 0 demo.pt --samples 2048 --bs 64 --lr 4e-3 --seed 1234
python3 train2.py export demo.pt demo.BIN
python3 train2.py eval demo.BIN 0
```

- Model: fresh `D=96 L=4 H=4 HID=256`, 366,528 parameters, CPU, seed **1234**,
  **32 steps** (2048 samples ÷ batch 64), ~3 s training loop, **41.45 s** wall
  time for the whole `train` command including pre-generation and both evals.
- Held-out results (780 questions): 0.0% float and 0.0% 8-bit. After 32 steps
  from random init the model emits an immediate stop token, so this is an
  underfit pipeline demonstration, not a quality result and not comparable to
  the release model's 61.3%.
- Exported `demo.BIN`: 381,808 bytes, SHA-256
  `197f68b8b246871fe878af0307d222ef0ad55c26f354ca476308acffe465a49b`.
  Running the same command a second time in the same fresh checkout printed the
  same seed and step count and produced a **byte-identical exported BIN**.
  The `.pt` archives differ in file hash because of `torch.save` zip metadata;
  their loaded tensors are equal.
- Seed and step count: `--seed` seeds weight init, batching, pre-generation
  and shuffling; `--samples N --bs B` gives exactly `N // B` steps. The
  time-based `MINUTES` mode and the 15M-sample Colab notebook are not
  step-reproducible on the wall clock and are not exercised by this example.

## What is not recorded here

The original 15M-sample / hours-long GPU training run that produced
`training/tiny2.pt` is described in `training/TRAINING.TXT` but has no saved
log, seed, hardware record or step count in this repository. The Colab notebook
(`training/train_colab.ipynb`) has not been executed in CI; its `eval` cells
now work with the TNY2 loader fix.
