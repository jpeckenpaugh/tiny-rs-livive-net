import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENDORING_DOC = ROOT / "docs" / "VENDORING.md"

# Keep in sync with docs/VENDORING.md (the second test enforces this).
HASHES = {
    "v86/libv86.js": "b80fba71dacb7977e5b46800b3ba194bba7fe13e52fa3d22f80cc060ff015a4e",
    "v86/v86.wasm": "abd512988f39f5c81d4930f564bafa1a6e1e0d5210de9b20e2bdec13fbc318d9",
    "v86/seabios.bin": "73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98",
    "v86/vgabios.bin": "a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880",
    "v86/freedos722.img": "99279e68db593198b73fc5756cd2fdde93e471a8daaeab0c95c352d841490f1a",
    "v86/freedos722-tiny-p.img": "e89a24d5400cd7a489aef747a5e4ca320dabfd0ed8ce8adb9bc4584b26b70b7f",
    "v86/tiny21.img": "5007590f1ec6636ab602cafe330367b9eba61df679d749871d47aac57e53af72",
    "js-dos/js-dos.js": "418dd5851377aa336af3abede5d57d68599a820fca34a50d8763fe87b39c9670",
    "js-dos/js-dos.css": "f993bf4a75912af05cf6d953815e6038adfdc57dd62c3cf9f69f7dd7f43ee2ac",
    "tiny21.jsdos": "25ab5da9e99a1ef8433a61a43dde447cf274e6146d596f658118be166e06771e",
    "vendor/chart.umd.min.js": "206b6e8bb00fc7bba2c7ee80ca41db3e9e05ba7be0aa35abeba9cfd5357f5d0e",
    "dos/TINY.BIN": "4b603237070ad9084433537bf8d6c7470d0fc583e6a4f1f03c00cd17264e7095",
    "dos/TINY.EXE": "c271eae89de3dedbdef90794a017a1f4d452d52a14d90e3cebebf9ace39022d8",
    "training/tiny2.pt": "16a3b456c5eff78513c586cfd9225755e1af8573afbb411203c9a6dfda36a58d",
    "tiny.wasm": "53ac0638bef84072a00d5d9be01a7fc9ced08c8fe0d788e8d40e7fe260b9c700",
}


def test_vendored_hashes_match_documented_values():
    for rel, want in HASHES.items():
        got = hashlib.sha256((ROOT / rel).read_bytes()).hexdigest()
        assert got == want, f"{rel} changed: sha256 {got}, docs/VENDORING.md expects {want}"


def test_vendoring_doc_lists_every_hash():
    doc = VENDORING_DOC.read_text(encoding="utf-8")
    missing = [rel for rel, digest in HASHES.items() if digest not in doc]
    assert not missing, f"hashes not recorded in docs/VENDORING.md: {missing}"


def test_tiny_wasm_exports_expected_abi():
    wasm = (ROOT / "tiny.wasm").read_bytes()
    assert wasm[:4] == b"\x00asm"
    for name in [
        "tiny_boot", "tiny_init", "tiny_reset", "tiny_begin", "tiny_step",
        "tiny_model_bytes", "tiny_input_ptr", "tiny_input_cap", "tiny_last_error",
    ]:
        assert name.encode() in wasm, f"tiny.wasm is missing export {name}"
