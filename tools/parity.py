#!/usr/bin/env python3
"""Headless, offline parity check: DOS/TINY.BIN reference vs tiny.wasm.

1. Verifies that the released weight file dos/TINY.BIN is embedded byte for
   byte in tiny.wasm and in the FreeDOS B: image v86/tiny21.img, and that
   tiny.wasm reports the same model size.
2. Runs the 22 scenarios.json prompts greedily through tiny.wasm (Node,
   tools/parity-wasm.mjs) and through an independent NumPy reader for the
   TNY2 weight format (the reference side, no PyTorch needed).
3. Compares generated token IDs and reports the first divergence.

Exit status: 0 match, 1 divergence, 2 setup/usage error.
"""
import argparse
import hashlib
import json
import shutil
import struct
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
VOCAB, CTX = 97, 128


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# ------------------------------------------------------------------ TNY2 reader
def load_tny2(path: Path):
    b = path.read_bytes()
    if b[:4] != b"TNY2":
        raise ValueError(f"{path}: expected TNY2 header, got {b[:4]!r}")
    D, L, H, HID = struct.unpack_from("<4h", b, 4)
    off = [12]

    def table(r, c):
        # Each row is stored as a float32 scale followed by c int8 weights.
        stride = 4 + c
        base = off[0]
        out = np.empty((r, c), dtype=np.float32)
        for i in range(r):
            pos = base + i * stride
            s = np.float32(struct.unpack_from("<f", b, pos)[0])
            row = np.frombuffer(b, np.int8, c, pos + 4).astype(np.float32)
            out[i] = row * s
        off[0] = base + r * stride
        return out

    def gains():
        g = np.frombuffer(b, "<f4", D, off[0]).copy()
        off[0] += 4 * D
        return g

    m = {"D": D, "L": L, "H": H, "HID": HID, "emb": table(VOCAB, D), "pos": table(CTX, D), "blocks": []}
    for _ in range(L):
        blk = {"n1": gains()}
        for n in "qkvo":
            blk[n] = table(D, D)
        blk["n2"] = gains()
        blk["f1"] = table(HID, D)
        blk["f2"] = table(D, HID)
        m["blocks"].append(blk)
    m["nf"] = gains()
    if off[0] != len(b):
        raise ValueError(f"{path}: parsed {off[0]} of {len(b)} bytes")
    return m


def rmsnorm(x, g):
    return x * (1.0 / np.sqrt((x * x).mean(-1, keepdims=True) + 1e-5, dtype=np.float32)) * g


def forward(m, ids):
    """Logits for every position, mirroring training/train2.py Model.forward."""
    x = m["emb"][ids] + m["pos"][: len(ids)]
    D, H = m["D"], m["H"]
    hd = D // H
    T = len(ids)
    causal = np.triu(np.ones((T, T), dtype=bool), k=1)
    for blk in m["blocks"]:
        h = rmsnorm(x, blk["n1"])
        q = (h @ blk["q"].T).reshape(T, H, hd).transpose(1, 0, 2)
        k = (h @ blk["k"].T).reshape(T, H, hd).transpose(1, 0, 2)
        v = (h @ blk["v"].T).reshape(T, H, hd).transpose(1, 0, 2)
        scores = (q @ k.transpose(0, 2, 1)) / np.float32(np.sqrt(hd))
        scores = scores - np.float32(1e9) * causal[None, :, :]
        scores = scores - scores.max(-1, keepdims=True)
        p = np.exp(scores)
        p = p / p.sum(-1, keepdims=True)
        a = (p @ v).transpose(1, 0, 2).reshape(T, D)
        x = x + a @ blk["o"].T
        h2 = rmsnorm(x, blk["n2"])
        x = x + np.maximum(h2 @ blk["f1"].T, 0) @ blk["f2"].T
    return rmsnorm(x, m["nf"]) @ m["emb"].T


def encode(s):
    return [1 if c == "\n" else ord(c) - 30 for c in s]


def decode(ids):
    return "".join("\n" if i == 1 else chr(i + 30) for i in ids if i > 0)


def greedy(m, question):
    ids = encode(question + "\n")
    out = []
    while len(ids) < CTX:
        nxt = int(np.argmax(forward(m, ids)[-1]))
        if nxt <= 1:
            break
        out.append(nxt)
        ids.append(nxt)
    return out


# ------------------------------------------------------------------ main
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--wasm", default=str(ROOT / "tiny.wasm"))
    ap.add_argument("--bin", dest="bin_path", default=str(ROOT / "dos" / "TINY.BIN"))
    ap.add_argument("--image", default=str(ROOT / "v86" / "tiny21.img"))
    ap.add_argument("--jsdos", default=str(ROOT / "tiny21.jsdos"))
    ap.add_argument("--scenarios", default=str(ROOT / "scenarios.json"))
    ap.add_argument("--show", type=int, default=3, help="example answers to print per side")
    args = ap.parse_args(argv)

    bin_path = Path(args.bin_path)
    ref_bytes = bin_path.read_bytes()
    ref_sha = sha256(ref_bytes)
    print(f"reference weights : {bin_path}  {len(ref_bytes)} bytes  sha256 {ref_sha}")

    # --- 1. embedded weights identity
    wasm_bytes = Path(args.wasm).read_bytes()
    off = wasm_bytes.find(ref_bytes)
    if off < 0:
        print(f"FAIL: {args.wasm} does not contain {bin_path} byte for byte", file=sys.stderr)
        return 1
    print(f"tiny.wasm         : embeds reference weights at file offset {off}")

    img_bytes = Path(args.image).read_bytes()
    img_off = img_bytes.find(ref_bytes)
    if img_off < 0:
        print(f"FAIL: {args.image} does not contain {bin_path} byte for byte", file=sys.stderr)
        return 1
    print(f"{Path(args.image).name:<18}: embeds reference weights at file offset {img_off}")

    if Path(args.jsdos).exists():
        with zipfile.ZipFile(args.jsdos) as z:
            members = {n: z.read(n) for n in z.namelist() if n.upper().endswith("TINY.BIN")}
        for name, data in members.items():
            if data != ref_bytes:
                print(f"FAIL: {args.jsdos}:{name} differs from {bin_path}", file=sys.stderr)
                return 1
            print(f"{Path(args.jsdos).name:<18}: member {name} matches reference weights")

    # --- 2. run Wasm side (Node)
    node = shutil.which("node")
    if not node:
        print("ERROR: node not found on PATH; Node 20+ is needed to run tiny.wasm", file=sys.stderr)
        return 2
    runner = ROOT / "tools" / "parity-wasm.mjs"
    proc = subprocess.run([node, str(runner), args.wasm, args.scenarios], capture_output=True, text=True)
    if proc.returncode != 0:
        print("ERROR: wasm runner failed:\n" + (proc.stderr or proc.stdout), file=sys.stderr)
        return 2
    wasm = json.loads(proc.stdout)
    model_bytes = wasm["model_bytes"]
    if model_bytes != len(ref_bytes):
        print(f"FAIL: tiny_model_bytes() = {model_bytes}, expected {len(ref_bytes)}", file=sys.stderr)
        return 1
    print(f"tiny_model_bytes(): {model_bytes} bytes (matches reference)")

    # --- 3. reference side and comparison
    ref = load_tny2(bin_path)
    scenarios = json.loads(Path(args.scenarios).read_text(encoding="utf-8"))["scenarios"]
    by_id = {s["id"]: s for s in wasm["scenarios"]}
    mismatches = 0
    total_tokens = 0
    first = None
    for sc in scenarios:
        sid = sc["id"]
        r_tokens = greedy(ref, sc["question"])
        w_entry = by_id.get(sid)
        if w_entry is None:
            print(f"MISMATCH {sid}: missing from wasm output")
            mismatches += 1
            first = first or (sid, None, None, None)
            continue
        w_tokens = w_entry["tokens"]
        total_tokens += len(r_tokens)
        if first is None and r_tokens != w_tokens:
            n = next((i for i in range(min(len(r_tokens), len(w_tokens))) if r_tokens[i] != w_tokens[i]),
                     min(len(r_tokens), len(w_tokens)))
            first = (sid, n, r_tokens[n] if n < len(r_tokens) else None, w_tokens[n] if n < len(w_tokens) else None)
            mismatches += 1
        elif r_tokens != w_tokens:
            mismatches += 1
        if args.show:
            print(f"  {sid:<16} ref: {decode(r_tokens)!r}")
            print(f"  {'':<16} wasm: {decode(w_tokens)!r}")
    if mismatches:
        sid, n, rt, wt = first
        print(f"FAIL: {mismatches}/{len(scenarios)} scenarios diverge; "
              f"first divergence: scenario={sid} token_index={n} reference={rt} wasm={wt}", file=sys.stderr)
        return 1
    print(f"OK: {len(scenarios)}/{len(scenarios)} scenarios match token-for-token "
          f"({total_tokens} generated tokens, greedy, identical weights)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
