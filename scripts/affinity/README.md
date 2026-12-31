# Layered document support

The app and local server read the checked-in `reader.wasm` through a short-lived worker. The reader works offline in the packaged app. Only a fixed module compiled as part of Cellfolio is instantiated. It has no imports. The worker accepts file bytes and returns plain drawing data. It does not open linked paths.

The parser is [craft-affinity at a9f0f45](https://github.com/storytold/craft-libs/tree/a9f0f456cd478e366efe76f9fd9a57e9f5e23efc/crates/affinity), used under its MIT license. The [notices](NOTICES.txt) accompany the component. See the [synthetic test inputs](../../tests/fixtures/affinity/README.md). Cellfolio applies [a source patch](cellfolio.patch) to retain multiple fills and strokes, separate hidden paints, pattern images, gradient transparency, editable shape settings, additional layer effects, column counts, shaped frames and curved baselines. The reader keeps the final filename component for named pictures and placement data for missing files. It never resolves a path. The writer can embed complete source pictures only on request. The reader also retains spread names and bounded Cellfolio artwork credits.

## Writing

`write.mjs` rebuilds a version 3 `.af` drawing directly from validated artwork. `vector.mjs` converts regenerated drawing geometry using the existing Paper.js engine and the bundled XML parser. It evaluates no active markup and resolves only local fragment IDs. `drawing.mjs` encodes a new RGB8 document with spread, layer, text, mask and pixel records. `encode.mjs` writes the version 12 container and a color thumbnail using built-in compression and checksums. The writer uses the MIT-licensed reader and CC0 examples as format references. Cellfolio writes the document directly.

`tests/affinity-export.test.mjs` checks seven scientific figures, layer fidelity, metadata, pixels, MCP and the desktop endpoint. A separate interoperability check used files from version 3.2.2 on macOS. A standard two-page drawing opened with separate text, vector, group and image layers. The cell-pair figure returned with 235 drawing elements after shifting its title by one pixel and saving. The regenerated geometry is an interchange representation. The source project and its editable data remain separate.

## Rebuild only

Run in `scripts/affinity/` with Rust 1.95.0 and the `wasm32-unknown-unknown` target already installed. An installed Cellfolio user can skip this section.

```sh
git clone --filter=blob:none --sparse https://github.com/storytold/craft-libs.git upstream
git -C upstream checkout --detach a9f0f456cd478e366efe76f9fd9a57e9f5e23efc
git -C upstream sparse-checkout set crates/affinity crates/media crates/png
git -C upstream apply ../cellfolio.patch
RUSTFLAGS="-C link-arg=--max-memory=536870912 --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$PWD=/reader" cargo build --locked --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/cellfolio_affinity.wasm reader.wasm
python3 notices.py
cd ../..
node --test tests/affinity-reader.test.mjs
```

The artifact uses 32-bit WebAssembly memory, a 512 MiB ceiling and additional limits on decompression, curve vertices, pixel buffers and tables. The importer sets its own lower limits on the resulting editable project.
