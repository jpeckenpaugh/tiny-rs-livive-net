#!/usr/bin/env node
// Run the 22 scenarios.json prompts through tiny.wasm (greedy, same protocol
// as ab.js's RustEngine) and print the generated token IDs as JSON.
//
// Usage: node tools/parity-wasm.mjs [tiny.wasm] [scenarios.json]
//
// tiny_step() returns 0 at the end of an answer and otherwise the ASCII code
// of the next letter. train2.py's vocab is 1 = '\n', ord(c) - 30 for printable
// ASCII, so the char codes are mapped back to token IDs here.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wasmPath = path.resolve(process.argv[2] || path.join(root, "tiny.wasm"));
const scenariosPath = path.resolve(process.argv[3] || path.join(root, "scenarios.json"));

const { instance } = await WebAssembly.instantiate(fs.readFileSync(wasmPath), {});
const ex = instance.exports;
ex.tiny_boot();
const initState = ex.tiny_init();
if (initState !== 2) {
  throw new Error(`tiny_init returned ${initState} (error ${ex.tiny_last_error()})`);
}

const encoder = new TextEncoder();
const scenarios = JSON.parse(fs.readFileSync(scenariosPath, "utf8")).scenarios;
const out = { model_bytes: Number(ex.tiny_model_bytes()), scenarios: [] };

for (const sc of scenarios) {
  ex.tiny_reset();
  const bytes = encoder.encode(sc.question);
  const cap = ex.tiny_input_cap();
  if (bytes.length > cap) throw new Error(`${sc.id}: prompt is ${bytes.length} bytes, cap ${cap}`);
  new Uint8Array(ex.memory.buffer, ex.tiny_input_ptr(), cap).set(bytes);
  const beginState = ex.tiny_begin(bytes.length);
  if (beginState !== 4) {
    throw new Error(`${sc.id}: tiny_begin returned ${beginState} (error ${ex.tiny_last_error()})`);
  }
  const tokens = [];
  for (;;) {
    const c = ex.tiny_step();
    if (c < 0) throw new Error(`${sc.id}: tiny_step error ${ex.tiny_last_error()}`);
    if (c === 0) break;
    tokens.push(c === 10 ? 1 : c - 30);
    if (tokens.length > 256) throw new Error(`${sc.id}: token limit exceeded`);
  }
  out.scenarios.push({ id: sc.id, question: sc.question, tokens });
}

process.stdout.write(JSON.stringify(out));
