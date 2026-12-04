#!/usr/bin/env python3
"""Build a FreeDOS v86 boot image that starts TINY 2.1 in plain-text mode.

The stock `freedos722.img` ends its AUTOEXEC.BAT with `B:` then `TINY.EXE`,
which launches the full-screen neon UI.  The A/B page needs the line-oriented
`TINY.EXE 0 /P` mode so the host can scrape text and use the built-in
"[N letters in X.Y seconds]" timing line.

This script copies the boot image and rewrites AUTOEXEC.BAT in place.  It does
not touch `tiny21.img`, which still supplies TINY.EXE and TINY.BIN on B:.
"""
import struct
import sys
from pathlib import Path

OLD = b"TINY.EXE\r\n"
NEW = b"TINY.EXE 0 /P\r\n"


def fat12_next(fat: bytes, cluster: int) -> int:
    off = cluster + cluster // 2
    value = struct.unpack_from("<H", fat, off)[0]
    return value >> 4 if cluster & 1 else value & 0xFFF


def main() -> int:
    here = Path(__file__).resolve().parent.parent
    src = here / "v86" / "freedos722.img"
    dst = here / "v86" / "freedos722-tiny-p.img"
    if not src.exists():
        print(f"missing {src}", file=sys.stderr)
        return 1

    raw = bytearray(src.read_bytes())
    bps = struct.unpack_from("<H", raw, 11)[0]
    spc = raw[13]
    reserved = struct.unpack_from("<H", raw, 14)[0]
    fats = raw[16]
    root_entries = struct.unpack_from("<H", raw, 17)[0]
    spf = struct.unpack_from("<H", raw, 22)[0]

    fat_off = reserved * bps
    fat = raw[fat_off : fat_off + spf * bps]
    root_off = (reserved + fats * spf) * bps
    data_off = root_off + root_entries * 32

    entry_off = None
    start_cluster = 0
    size = 0
    for i in range(root_entries):
        ent = root_off + i * 32
        if raw[ent] == 0:
            break
        if raw[ent : ent + 11] == b"AUTOEXECBAT":
            entry_off = ent
            start_cluster = struct.unpack_from("<H", raw, ent + 26)[0]
            size = struct.unpack_from("<I", raw, ent + 28)[0]
            break
    if entry_off is None:
        print("AUTOEXEC.BAT not found", file=sys.stderr)
        return 1

    buf = bytearray()
    cluster = start_cluster
    seen = set()
    while 2 <= cluster < 0xFF8 and cluster not in seen:
        seen.add(cluster)
        base = data_off + (cluster - 2) * bps * spc
        buf += raw[base : base + bps * spc]
        cluster = fat12_next(fat, cluster)
    body = bytes(buf[:size])
    if OLD not in body:
        print("TINY.EXE line not found in AUTOEXEC.BAT", file=sys.stderr)
        return 1

    patched = body.replace(OLD, NEW, 1)
    if len(patched) > len(buf):
        print("AUTOEXEC.BAT does not fit in its cluster", file=sys.stderr)
        return 1

    # Rewrite the first cluster and update the directory size.  The stock
    # file is a single 1 KiB cluster, so this is all that is needed.
    base = data_off + (start_cluster - 2) * bps * spc
    raw[base : base + len(patched)] = patched
    raw[base + len(patched) : base + len(buf)] = b"\0" * (len(buf) - len(patched))
    struct.pack_into("<I", raw, entry_off + 28, len(patched))

    dst.write_bytes(raw)
    print(f"wrote {dst} ({len(raw)} bytes, AUTOEXEC {size} -> {len(patched)} bytes)")
    print("AUTOEXEC tail:", patched[-32:])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
