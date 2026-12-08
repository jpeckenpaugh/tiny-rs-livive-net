[![Livive](docs/assets/livive-banner.png)](https://www.livive.net/)

# TINY 2.1 — a transformer for DOS

![TINY 2.1 running under DOS](tiny21.png)

A tiny 367K-parameter question-answering transformer written in Turbo C 2.0 for plain DOS, paired with a `#![no_std]` Rust/WASM A/B lab (`index.html`) comparing FreeDOS (`v86`) against `tiny.wasm` side by side.

## Quick start

```bash
# Serve the static site locally (see config/default.toml)
python3 -m http.server 8080

# Or run via Docker
docker compose -f docker/compose.yaml up --build

# Run repository checks
uv run pytest
```

## Documentation

- [Detailed documentation](docs/DETAILS.md) — browser pages, DOS setup, training kit, and A/B lab architecture.
- [Data licenses](DATA_LICENSES.md) — ODbL and CC BY-SA attributions for derived fact datasets.
- [License](LICENSE) — MIT license for code.

-----

[![Mapped by AI-Atlas](https://getaiatlas.com/api/badge/jpeckenpaugh/tiny-rs-livive-net)](https://getaiatlas.com/projects/jpeckenpaugh/tiny-rs-livive-net)
