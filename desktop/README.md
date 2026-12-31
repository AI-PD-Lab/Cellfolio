[Cellfolio](../README.md) · [Getting started](../docs/guide.md) · [MCP](../docs/mcp.md) · [Components and notices](../docs/credits.md)

# Building Cellfolio

To use Cellfolio, [download an installer](../docs/install.md). This page describes development and release builds.

Start in the repository root with Node.js 22.13 or later and npm. The drawing editor and local project server start with `npm start`. Install the development dependencies for testing, raster rendering and packaging.

```sh
npm ci
npm run check
```

During development you can run a smaller editor or include the local science engine. The published desktop installers include science and the on-device assistant.

| Edition | Includes | How to run |
| --- | --- | --- |
| Illustration | Drawing, typesetting, templates, quick charts, reusable artwork, projects and vector export | `npm start` or package with `CELLFOLIO_WITH_SCIENCE=0` |
| Science | The editor plus analysis, Image Lab, PDF and slide import, print processing and local science MCP tools | Configure the engine below, then start the server or package for this machine |

The desktop editions also support in-app assistant connections and compatible local application bridges. The local browser editor does not launch desktop applications. The static hosted build has no local science engine.

## Local science engine

Use a fresh Python 3.14 environment on the target architecture. The worker runs locally over standard input and output. For a release, `python desktop/build_science.py` creates an isolated environment, installs the pinned dependencies, checks the camera decoder and freezes the worker. On Intel Macs, the build prepares the decoder from pinned sources first. The full Mac packages target macOS 14. The installer check reads each native file to verify its architecture and minimum OS, including the camera decoder. An optional system model helper runs only on compatible Apple silicon systems from macOS 26 onward.

The image processing library is included in [science/lumen/](../science/lumen/UPSTREAM.md). No separate Lumen installation or checkout is needed.

```sh
python3.14 -m venv science/.venv
science/.venv/bin/python -m pip install -r science/requirements.txt
npm start
```

On Windows, the default virtual environment executable is `science\.venv\Scripts\python.exe`. Set environment variables using the current shell. Use **Guide → Installed tools** in the editor to verify that the engine, method list and image catalog load. If a custom worker path is set, the path must be absolute.

| Setting | Meaning |
| --- | --- |
| `CELLFOLIO_PYTHON` | Override the default Python executable in development. |
| `CELLFOLIO_SCIENCE` | Use an existing frozen worker executable in development. Takes precedence over Python. |
| `CELLFOLIO_DIR`, `PORT` | Local Project directory and loopback port. Defaults are `.figures/` and `4173`. |
| `CELLFOLIO_WITH_SCIENCE` | Desktop packaging. Set to `1` to require a frozen runtime on the matching host or `0` to omit it. |

The packaged desktop process discovers the bundled worker under its own Resources directory. It does not need the development virtual environment. A science build includes Lumen's core under its [noncommercial license and notice](../docs/credits.md#science-components).

## Built-in image processing

The Image Lab worker includes the image algorithms and the recording translator. All 30 legacy image commands now use [in-process implementations](../science/ij_runtime.py). Recipes run in the bundled engine. The [compatibility checks](../tests/fixtures/README.md) run offline. Results can differ from other software, especially on nearly equal gradients.

## Test and rebuild references

After editing an example in `examples/`, run `node scripts/example-catalog.mjs` to refresh the [gallery](../docs/gallery.md), preview files and downloadable project packages. The gallery test opens each package and compares the embedded project with its editable source.

The main test suite includes drawing, project storage, file import and export, editor operations, connected tool schemas, guide links and workflow examples. Tests requiring local dependencies can be skipped when those dependencies are absent. Run the science suite in the configured environment. The full scientific checks can take several minutes.

```sh
node --test --test-concurrency=1 tests/*.test.mjs
science/.venv/bin/python -I -B -m unittest discover -s tests -p '*_test.py'
node scripts/reference.mjs --check
npm run build
```

Two optional external file interoperability checks use `IJ_JAR` pointing to a local 1.x reference archive. Omit it for an entirely self-contained test of the image engine. To regenerate the [catalogs](../docs/reference/mcp.md) after changing the registries or version, run `node scripts/reference.mjs` with the science environment configured.

The browser checks use a compatible browser, `playwright-core` and a working local engine. The harness launches a loopback server and a disposable project directory for each scenario.

```sh
npm install --no-save --package-lock=false playwright-core
npm run test:browser
```

To test the frozen worker, set `CELLFOLIO_SCIENCE` to the path of its executable before the Node tests. Some integration tests need their own running applications. See the opt-in checks below.

## Package a desktop build

The [packager](package.mjs) stages only the editor, runtime and desktop files. Build a single target with `node desktop/package.mjs darwin-arm64`. Other targets are `darwin-x64`, `linux-x64`, `linux-arm64` and `win32-x64`. `npm run desktop:build` requests all five. Matching native dependencies and the science engine are copied only for the host platform and architecture. Build each science target on the corresponding machine. Apple silicon packaging uses the Swift compiler and macOS 26 SDK for the optional Foundation Models helper.

For a science build on Apple silicon, after configuring Python, run the following.

```sh
science/.venv/bin/python -I -B science/freeze.py
CELLFOLIO_WITH_SCIENCE=1 node desktop/package.mjs darwin-arm64
```

The frozen directory is `.science-build/dist/CellfolioScience/`. Rebuild it after changing worker code, dependencies or the application version. Build notices live under `Notices/` in that directory. The packager obtains Electron 45.8.1. `ELECTRON_ZIP_DIR` can point to a local directory of verified official Electron archives.

### Build the on-device assistant

The full desktop package includes its own language model and native inference library. The source checkout omits the large generated files. Use CMake 3.22 or later, a C++17 compiler and Node headers. Set `NODE_HEADERS` to the directory containing `node_api.h` if it is outside the active Node installation. On Windows the script fetches the matching headers and import library by default. You can override them with `NODE_HEADERS` and `NODE_LIBRARY`. Run these commands on the packaging host after freezing the science engine.

```sh
npm run assistant:build -- --download
node --test tests/local-assistant.test.mjs
CELLFOLIO_WITH_SCIENCE=1 CELLFOLIO_WITH_ASSISTANT=1 node desktop/package.mjs darwin-arm64
```

The first command downloads and verifies the pinned archives and weights. Later builds can run `npm run assistant:build` offline using the verified `.assistant-build/` cache. The packager copies the matching native library, unmodified [Qwen3 0.6B Q8_0 weights](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/tree/23749fefcc72300e3a2ad315e1317431b06b590a) under Apache 2.0, [llama.cpp](https://github.com/ggml-org/llama.cpp/tree/7b923e60af99239b876f33c192b736623ab573cf) under MIT and their notices into the app. No server, separate assistant app, runtime download or API key is needed. The model runs in a worker on request. Apple silicon uses Metal when available. Builds with `CELLFOLIO_WITH_ASSISTANT=0` omit the native model and keep the deterministic figure tools.

### Local Mac test

Use the following commands on a new local development build. Ad hoc signing is for local testing. It does not confer Apple notarization.

```sh
APP="release/Cellfolio-darwin-arm64/Cellfolio.app"
codesign --force --sign - --timestamp=none "$APP/Contents/Resources/CellfolioAssistant"
if [ -f "$APP/Contents/Resources/assistant/cellfolio_language.node" ]; then
  codesign --force --sign - --timestamp=none "$APP/Contents/Resources/assistant/cellfolio_language.node"
fi
codesign --force --deep --sign - --timestamp=none "$APP"
codesign --verify --deep --strict "$APP"
CELLFOLIO_WITH_SCIENCE=1 "$APP/Contents/MacOS/Cellfolio" --smoke-test
node desktop/mcp-smoke.mjs "$APP/Contents/MacOS/Cellfolio"
```

The two smoke tests use disposable profiles. By default the desktop check blocks optional connection requests and verifies the local editors. Add `CELLFOLIO_WITH_ASSISTANT=1` to require the embedded language model during this check. For the illustration edition, omit the science flag and skip the full science MCP smoke test. Use `--mcp` alone for the ordinary desktop collection. A distributable Mac build needs appropriate signing, entitlements and notarization. Preserve symbolic links when creating ZIPs.

For a complete check of an installed desktop build, append `--all` to the `node desktop/mcp-smoke.mjs` command. This exercises each advertised tool in a disposable project collection, replays the [editing examples](../tests/fixtures/mcp-edit-cases.json) and checks each result against the expected object count. It queries optional transfer availability without starting another application. The last line reports `toolsChecked` and `operationsChecked`.

### Desktop installers

The [desktop workflow](../.github/workflows/desktop.yml) is started by hand. A normal run builds the selected target on its native CPU and checks installation without changing a release. The release build uses `CELLFOLIO_WITH_ASSISTANT=1` and `CELLFOLIO_WITH_SCIENCE=1` so a missing component stops the build.

| Platform | Packaging | What the check exercises |
| --- | --- | --- |
| macOS | [Disk image](disk_image.py) with a drag-to-Applications window | Validate the signature and compressed image, mount it read-only, copy to a fresh directory, eject and start the copy. |
| Windows | [Per-user setup](setup.iss) with the native [MCP launcher](mcp_windows.cc) | On a disposable hosted account, install in a path containing spaces and Unicode, check the Start shortcut and file handlers, run the app and MCP, uninstall and verify removal. |
| Linux | [Debian and RPM packages](installers.py) with a desktop entry, file types and application icon | Install and remove the RPM on Fedora, load both science catalogs, install the Debian package, check the desktop entry and helper permissions, start the app under a virtual display and compare the extracted RPM payload. |

All five targets run [the installed application check](verify-package.mjs) with an isolated profile. It verifies the model digest, matching engine version, offline editor startup and the project MCP server. The output files appear under `release/downloads`. Mac builds use ad hoc signing. These checks do not confer publisher certificates or notarization.

After publication, choose **Test public downloads** in the same manual workflow. Keep staging off. Each host follows the latest download links, verifies the version, file sizes and SHA-256 digests, then tests the downloaded installers. The [download check](check-downloads.mjs) compares the public checksum list against release metadata. This run neither rebuilds the app nor uploads any files.

For release staging, create a draft for the package version with the complete commit ID as its target. Run **Desktop packages** from the same commit on `main` or `build/desktop-VERSION` with all targets and the draft option selected. Staging checks the hashes and uploads to that draft only. Review all seven installers and `SHA256SUMS.txt` before publishing. See [installation and first launch](../docs/install.md).

## Hosted editor

`npm run build` writes the client and Worker to `dist/`. A private deployment needs an R2-compatible project store bound as `BUCKET`, bundled client assets and an authenticated gateway. The gateway must strip incoming identity headers and set the trusted user identifier itself. Protect the MCP endpoint as well as the editor. Do not expose the development loopback server as a public service. Keep project storage and credentials out of version control.

## Rebuilding the artwork

The self-contained equation worker is checked in as `public/equation-lib.js`. Rebuild it with `node scripts/vendor-equations.mjs` after installing the pinned development packages. The worker uses local MathJax modules, New Computer Modern SVG glyphs, the mhchem font extension and mhchemParser. A document carries its own contours, so loading a figure never invokes the parser.

The icon packs are checked in. Rebuilding them is optional. For the structural illustrations, obtain PDB-format gzip files corresponding to accessions.txt from the RCSB PDB data archive. Use uppercase IDs and the suffix .pdb.gz. Run `python3 desktop/proteins.py <records> <svg-directory>` with NumPy installed. Use `node desktop/collections.mjs <trusted-Bioicons-static-icons-folder> <svg-directory>` to regenerate the extra packs. Check artwork, attribution and stable icon keys before distributing an updated catalog. Source licenses are included in each catalog entry. The cell drawings are generated directly in public/art.js.


## On-device chat and additional artwork

Build the Apple silicon version on a Mac with Xcode 26 or later for the Foundation Models helper. The packager compiles desktop/Assistant.swift and includes it in Contents/Resources. Sign the helper and the app after packaging. Other hosts omit this optional connection. The packaged smoke test runs the included model when available. Set `CELLFOLIO_LOCAL_MODEL_TEST=1` for the optional system model check.

The checked-in library is sufficient to build. To append missing icons, run node scripts/expand-art.mjs with the extracted healthicons 3.1.0 public/icons directory and Bioicons static/icons directory. The importer keeps existing keys, filters sources, checks rendered artwork, then writes new packs. Review new authors and license fields before distribution. Run `node scripts/check-frames.mjs` to audit SVG bounds, then add `--write` to store corrected frames in the catalog. The original source packs stay intact.

## Protein import and connected chat

The standard desktop smoke test uses a temporary profile. Set `CELLFOLIO_CONNECTED_TEST=1` for the optional online check. It fetches the public PDB entry 1UBQ and, if a compatible client is detected, submits a synthetic figure title to verify that the read-only MCP tool works. This check can use the signed-in account's quota. The regular test does not send an online assistant request.

The in-app assistant starts on this device. Optional connections are discovered only on explicit request. A connected client uses its own account. The figure tool is launched for that request only. Its temporary folder contains a text summary and is removed when the client finishes.

## Reactome artwork

The 2,569 Reactome icons are already included. To check a new upstream snapshot, run `node scripts/import-reactome.mjs /path/to/reactome_illustrations/icons` from the repository root with Python 3 and the development dependencies installed. The importer pairs SVG files with their XML metadata and skips previously imported IDs. Review the [original files](https://github.com/reactome/reactome_illustrations/tree/main/icons), credits, render tests and catalog changes before committing any new packs.

## Local app imports

The [chemical editor](../docs/illustration.md#draw-a-chemical-structure) reads chemical files directly. The protein editor reads local coordinates and [saved molecular sessions](../docs/session-files.md) directly. Both are built into Cellfolio. To copy an existing view from a running session, expand **Icons → My icons → Import an open session**. Only this optional transfer uses the corresponding local server.

For a chemical snapshot, enable desktop automation only for the chosen connection. Molecular snapshots and coordinate selections use a live session bridge. The [connector code](live.cjs) lists discovery paths and optional executable overrides. Set any overrides before starting the app.

Choose **Refresh** to list newly opened drawings or sessions. **Current view** requests a transparent ray-traced PNG with a 1,600-pixel long edge. **Protein icon** uses the current state of a named object or selection. PNG capture preserves the rendered appearance. Use the original application to edit bonds or change a camera angle and import the updated view. Cellfolio removes its temporary transfer files after each request.

The ordinary smoke test skips both connectors. To exercise both against local apps, open a test drawing and a molecular scene, then set `CELLFOLIO_IMPORT_TEST=1` and `CELLFOLIO_TEST_CHEM_ID` to the drawing's window ID when running the desktop smoke test. This renders the test drawing and the default connected scene.

## Layered file exchange

Open a layered `.af` drawing from the gallery. The built-in reader handles local documents offline. See [page selection and import limits](../docs/illustration.md#layered-drawings) and the [component notices](../docs/credits.md).

The desktop MCP server offers `inspect_af` and `import_af`. Both accept the filename and local file bytes. Inspect pages before import and request a dry run to review the result. No linked file paths are resolved.
