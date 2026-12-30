# Embedded Affinity reader

The app and local server read the checked-in `reader.wasm` through a short-lived worker. No Rust toolchain, Affinity application, local socket or network access is needed for document import. Only a fixed module compiled as part of Cellfolio is instantiated. It has no imports. The worker accepts file bytes and returns plain drawing data. It does not open linked paths.

The parser is [craft-affinity at a9f0f45](https://github.com/storytold/craft-libs/tree/a9f0f456cd478e366efe76f9fd9a57e9f5e23efc/crates/affinity), used under its MIT license. The [notices](NOTICES.txt) accompany the component. See the [synthetic test inputs](../../tests/fixtures/affinity/README.md). Cellfolio applies [a small source patch](cellfolio.patch) to retain multiple fills and strokes, separate hidden paints, pattern images, gradient transparency, editable shape settings, additional layer effects, column counts, shaped frames and curved baselines. This component is a reader.

## Rebuild only

Run in `scripts/affinity/` with Rust 1.95.0 and the `wasm32-unknown-unknown` target already installed. An installed Cellfolio user can skip this section.

```sh
git clone --filter=blob:none --sparse https://github.com/storytold/craft-libs.git upstream
git -C upstream checkout --detach a9f0f456cd478e366efe76f9fd9a57e9f5e23efc
git -C upstream sparse-checkout set crates/affinity crates/media crates/png
git -C upstream apply ../cellfolio.patch
RUSTFLAGS="-C link-arg=--max-memory=536870912" cargo build --locked --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/cellfolio_affinity.wasm reader.wasm
python3 notices.py
cd ../..
node --test tests/affinity-reader.test.mjs
```

The artifact uses 32-bit WebAssembly memory, a 512 MiB ceiling and additional limits on decompression, curve vertices, pixel buffers and tables. The importer sets its own lower limits on the resulting editable project.
