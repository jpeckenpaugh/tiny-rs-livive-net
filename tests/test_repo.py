import json
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_required_pages_and_assets_exist():
    for rel in [
        "index.html",
        "dos.html",
        "jsdos.html",
        "ab.html",
        "ab.js",
        "ab.css",
        "tiny.wasm",
        "scenarios.json",
        "vendor/chart.umd.min.js",
    ]:
        assert (ROOT / rel).is_file(), f"Missing required file: {rel}"


def test_tiny_wasm_magic_header():
    wasm_bytes = (ROOT / "tiny.wasm").read_bytes()
    assert wasm_bytes[:4] == b"\x00asm", "tiny.wasm must start with WASM magic header"


def test_scenarios_json_valid():
    data = json.loads((ROOT / "scenarios.json").read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    scenarios = data.get("scenarios")
    assert isinstance(scenarios, list) and len(scenarios) > 0
    for item in scenarios:
        assert isinstance(item, dict)
        assert "id" in item and "question" in item


def test_default_config_valid():
    cfg = tomllib.loads((ROOT / "config/default.toml").read_text(encoding="utf-8"))
    assert cfg["server"]["port"] == 8080
    assert (ROOT / cfg["assets"]["wasm_path"]).is_file()
    assert (ROOT / cfg["assets"]["scenarios_path"]).is_file()
