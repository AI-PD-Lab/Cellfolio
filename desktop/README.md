[Cellfolio](../README.md) · [Getting started](../docs/guide.md) · [MCP](../docs/mcp.md) · [Components and notices](../docs/credits.md)

# Building Cellfolio

Start in the repository root with Node.js 22.13 or later and npm. The drawing editor and local project server start with `npm start`. Install the development dependencies for testing, raster rendering and packaging.

```sh
npm ci
npm run check
```

There are two build configurations.

| Edition | Includes | How to run |
| --- | --- | --- |
| Illustration | Drawing, typesetting, templates, quick charts, reusable artwork, projects and vector export | `npm start` or package with `CELLFOLIO_WITH_SCIENCE=0` |
| Science | The editor plus analysis, Image Lab, PDF and slide import, print processing and local science MCP tools | Configure the engine below, then start the server or package for this machine |

The desktop editions also support in-app assistant connections and compatible local application bridges. The local browser editor does not launch desktop applications. The static hosted build has no local science engine.

## Local science engine

Use a fresh virtual environment. The pinned dependencies and frozen worker were exercised with Python 3.14 on an Apple silicon Mac. Package availability can differ on other platforms. Use the architecture you intend to run. The process runs locally over standard input and output.

If your Mac has `Lumen.app` in Applications, its Resources directory is the default core location. Alternatively, supply a [Lumen](https://github.com/Jetzu/Lumen) 0.1.1 source directory containing both `lumen/core/` and `LICENSE.md`. Point `CELLFOLIO_LUMEN` to the directory above the `lumen` package.

```sh
python3.14 -m venv science/.venv
science/.venv/bin/python -m pip install -r science/requirements.txt
# For a Lumen source checkout instead of an installed Mac application
# export CELLFOLIO_LUMEN="/absolute/path/to/Lumen"
npm start
```

On Windows, the default virtual environment executable is `science\.venv\Scripts\python.exe`. Set environment variables using the current shell. Use **Guide → Installed tools** in the editor to verify that the engine, method list and image catalog load. If a custom worker path is set, the path must be absolute.

| Setting | Meaning |
| --- | --- |
| `CELLFOLIO_PYTHON` | Override the default Python executable in development. |
| `CELLFOLIO_SCIENCE` | Use an existing frozen worker executable in development. Takes precedence over Python. |
| `CELLFOLIO_LUMEN` | Lumen source or application Resources directory used by development and freezing. |
| `CELLFOLIO_FIJI_HOME` | Optional root of an existing local Fiji installation. |
| `CELLFOLIO_DIR`, `PORT` | Local Project directory and loopback port. Defaults are `.figures/` and `4173`. |
| `CELLFOLIO_WITH_SCIENCE` | Desktop packaging. Set to `1` to require a frozen runtime on the matching host or `0` to omit it. |

The packaged desktop process discovers the bundled worker under its own Resources directory. It does not need the development virtual environment. A science build includes Lumen's core under its [noncommercial license and notice](../docs/credits.md#optional-science-components).

## Local Fiji

Install Fiji separately to enable the supported headless ImageJ adapters. The usual Mac location is `/Applications/Fiji`. A custom installation can be selected with `CELLFOLIO_FIJI_HOME`. Choose the root containing the jars and Java runtime. Restart the editor and MCP client after changing the location.

Cellfolio checks which components are present. Missing components leave their commands unavailable. The [runtime adapter](../science/ij_runtime.py) checks for Fiji's Java tools and precompiled Cellfolio adapters. An installation with a JDK can compile missing adapters locally. The desktop build precompiles the available adapters when the necessary components and compiler are present. It does not copy Fiji itself.

## Test and rebuild references

The main test suite includes drawing, project storage, file import and export, editor operations, connected tool schemas, guide links and workflow examples. Tests requiring local dependencies can be skipped when those dependencies are absent. Run the science suite in the configured environment. The full scientific checks can take several minutes.

```sh
node --test --test-concurrency=1 tests/*.test.mjs
science/.venv/bin/python -I -B -m unittest discover -s tests -p '*_test.py'
node scripts/reference.mjs --check
npm run build
```

Set `CELLFOLIO_FIJI_ALL=1` for the extended Fiji adapter checks. Some comparison tests use `IJ_JAR` pointing to a local ImageJ 1.x jar. To regenerate the [catalogs](../docs/reference/mcp.md) after changing the registries or version, run `node scripts/reference.mjs` with the science environment configured.

The browser checks use Chrome, `playwright-core` and a working local engine. The harness launches a loopback server and a disposable project directory for each scenario.

```sh
npm install --no-save --package-lock=false playwright-core
npm run test:browser
```

To test the frozen worker, set `CELLFOLIO_SCIENCE` to the path of its executable before the Node tests. Some integration tests need their own running applications. See the opt-in checks below.

## Package a desktop build

The [packager](package.mjs) stages only the editor, runtime and desktop files. Build a single target with `node desktop/package.mjs darwin-arm64`. Other targets are `darwin-x64`, `linux-x64` and `win32-x64`. `npm run desktop:build` requests all four. Matching native dependencies and the science engine are copied only for the host platform and architecture. Build each science target on the corresponding machine. Apple silicon packaging uses the Swift compiler and macOS 26 SDK for the optional Foundation Models helper.

For a science build on Apple silicon, after configuring Python and Lumen, run the following.

```sh
science/.venv/bin/python -I -B science/freeze.py
CELLFOLIO_WITH_SCIENCE=1 node desktop/package.mjs darwin-arm64
```

The frozen directory is `.science-build/dist/CellfolioScience/`. Rebuild it after changing worker code, dependencies or the application version. Build notices live under `Notices/` in that directory. The packager obtains Electron 45.8.1. `ELECTRON_ZIP_DIR` can point to a local directory of verified official Electron archives.

### Local Mac test

Use the following commands on a new local development build. Ad hoc signing is for local testing. It does not confer Apple notarization.

```sh
APP="release/Cellfolio-darwin-arm64/Cellfolio.app"
codesign --force --sign - --timestamp=none "$APP/Contents/Resources/CellfolioAssistant"
codesign --force --deep --sign - --timestamp=none "$APP"
codesign --verify --deep --strict "$APP"
CELLFOLIO_WITH_SCIENCE=1 "$APP/Contents/MacOS/Cellfolio" --smoke-test
node desktop/mcp-smoke.mjs "$APP/Contents/MacOS/Cellfolio"
```

The two smoke tests use disposable profiles. For the illustration edition, omit the science flag and skip the full science MCP smoke test. Use `--mcp` alone for the ordinary desktop collection. A distributable Mac build needs appropriate signing, entitlements and notarization. Preserve symbolic links when creating ZIPs.

### Other package formats

- **Universal Mac illustration build.** Build both slices without the science runtime. Run `python3 desktop/universal.py release/Cellfolio.app` on a fresh output path. The Python check in `desktop/verify_macos.py` verifies code pages. Verify the final signed app separately.
- **Windows x64.** From `release/`, run `python3 ../desktop/windows.py` and `wixl -a x64 -o Cellfolio-Windows-x64.msi Cellfolio.wxs` for a per-user installer.
- **Debian or Ubuntu x64.** From the root, run `python3 desktop/installers.py` with `dpkg-deb` installed. Use a fresh output directory. A headless test can pass `--ozone-platform=headless --disable-gpu --smoke-test` to the packaged executable.

## Hosted editor

`npm run build` writes the client and Worker to `dist/`. A private deployment needs an R2-compatible project store bound as `BUCKET`, bundled client assets and an authenticated gateway. The gateway must strip incoming identity headers and set the trusted user identifier itself. Protect the MCP endpoint as well as the editor. Do not expose the development loopback server as a public service. Keep project storage and credentials out of version control.

## Rebuilding the artwork


The icon packs are checked in. Rebuilding them is optional. For the structural illustrations, obtain PDB-format gzip files corresponding to accessions.txt from the RCSB PDB data archive. Use uppercase IDs and the suffix .pdb.gz. Run `python3 desktop/proteins.py <records> <svg-directory>` with NumPy installed. Use `node desktop/collections.mjs <trusted-Bioicons-static-icons-folder> <svg-directory>` to regenerate the extra packs. Check artwork, attribution and stable icon keys before distributing an updated catalog. Source licenses are included in each catalog entry. The cell drawings are generated directly in public/art.js.


## On-device chat and additional artwork

Build the Apple silicon version on a Mac with Xcode 26 or later for the Foundation Models helper. The packager compiles desktop/Assistant.swift and includes it in Contents/Resources. Sign the helper and the app after packaging. Builds from other hosts omit this helper and can use local Ollama. The packaged smoke test uses a sample request when Apple Intelligence is available.

The checked-in library is sufficient to build. To append missing icons, run node scripts/expand-art.mjs with the extracted healthicons 3.1.0 public/icons directory and Bioicons static/icons directory. The importer keeps existing keys, filters sources, checks rendered artwork, then writes new packs. Review new authors and license fields before distribution. Run `node scripts/check-frames.mjs` to audit SVG bounds, then add `--write` to store corrected frames in the catalog. The original source packs stay intact.

## Protein import and connected chat

The standard desktop smoke test uses a temporary profile. Set `CELLFOLIO_CONNECTED_TEST=1` for the optional online check. It fetches the public PDB entry 1UBQ and, if a Codex installation is detected, submits a synthetic figure title to verify that the read-only MCP tool works. This check can use the signed-in account's quota. The regular test does not send an online assistant request.

The in-app assistant discovers the Codex or Claude Code executable at startup or when providers are refreshed. Install and sign in to the desired client separately. The figure tool is launched for that request only. Its temporary folder contains a text summary and is removed when the client finishes.

## Reactome artwork

The 2,569 Reactome icons are already included. To check a new upstream snapshot, run `node scripts/import-reactome.mjs /path/to/reactome_illustrations/icons` from the repository root with Python 3 and the development dependencies installed. The importer pairs SVG files with their XML metadata and skips previously imported IDs. Review the [original files](https://github.com/reactome/reactome_illustrations/tree/main/icons), credits, render tests and catalog changes before committing any new packs.

## Local app imports

The desktop editor calls two optional local MCP servers over standard input and output. Install the matching server and app on the same machine. The browser editor does not start local programs.

| Import | Requirements | Optional executable override |
| --- | --- | --- |
| **Icons → My icons → ChemDraw** | ChemDraw and `chemdraw-mcp` with desktop automation. Allow automation if macOS asks. | `CELLFOLIO_CHEMDRAW_MCP` |
| **Icons → My icons → PyMOL** | `pymol-mcp` and a PyMOL session with its mol-mcp bridge running | `CELLFOLIO_PYMOL_MCP` |

Set an override to the absolute path of the executable before starting Cellfolio. Otherwise the app searches its PATH, the user's `.local/bin`, Homebrew, `/usr/local/bin` and the local virtual environments under `~/Coding/mol-mcp` and `~/Coding/chemdraw-mcp`. Restart after changing connector paths.

Choose **Refresh** to list newly opened drawings or sessions. **Current view** requests a transparent ray-traced PNG with a 1,600-pixel long edge. **Protein icon** uses the current state of a named object or selection. PNG capture preserves the rendered appearance. Use the original application to edit bonds or change a camera angle and import the updated view. Cellfolio removes its temporary transfer files after each request.

The ordinary smoke test skips both connectors. To exercise both against local apps, open a test drawing and a PyMOL scene, then set `CELLFOLIO_IMPORT_TEST=1` and `CELLFOLIO_TEST_CHEM_ID` to the drawing's window ID when running the desktop smoke test. This renders the test drawing and the default connected scene.

## Affinity exchange

For a transfer without scripting, choose **Layout → Affinity projects**. On macOS, **Open in Affinity** places a layered SVG in the **Cellfolio Exchange** folder in your home directory and opens it in Affinity. Use **File → Save As** to save an Affinity project. On other platforms use **Save layered SVG**, then open the file in Affinity. To return to Cellfolio, [export SVG from Affinity](https://www.affinity.studio/help/sharing-export/) with text kept as text, use inline styling and embed any images. Choose **Open editable SVG** in Cellfolio.

### Optional native transfer

The desktop script requires [Affinity with scripting support](https://www.affinity.studio/help/scripting-in-affinity/). Affinity reads and writes native projects. Cellfolio exchanges the artwork as SVG.

1. Open **Layout → Affinity projects → Show exchange folder** to create the local folder. Expand **Set up Cellfolio Exchange in Affinity**.
2. In [Affinity scripting settings](https://www.affinity.studio/help/desktop-settings-scripting/), enable scripting and allow access to the displayed exchange folder only. No network access is needed.
3. Choose **Copy script** in Cellfolio. In Affinity, open **Window → General → Scripts**. In the [Script Editor](https://www.affinity.studio/help/running-scripts/), create a CommonJS script with file access, paste the code, review it and save it as **Cellfolio Exchange**.
4. In Cellfolio, choose **Export .af** or **Import Affinity file**. Leave that window open. Run **Cellfolio Exchange** once in Affinity. Return to Cellfolio and choose **Collect result**. For an import, check the preview before inserting the drawing.

Cellfolio stages a copy. Collection or cancellation removes the temporary input and result. If interrupted, move any leftover `CF-*.source.*` and `CF-*.result.*` files out of the exchange folder before trying again. Directly opened SVGs remain in the folder. Native imports accept `.af`, `.afdesign`, `.afphoto` and `.afpub` files that the installed Affinity version can open. Use trusted, self-contained files. External links can break when copying a document. The file limits are 128 MB for native input and 24 MB for SVG. A Cellfolio figure can contain up to 1,500 objects.

Keep both original projects. Use a single page or artboard and check typefaces, spacing, clipping and colors. Masks, gradients and complex text may return as image layers. Layer effects, page structures, live charts, brush parameters and smart connectors do not reliably survive SVG exchange. Some styles and external references are rejected during import. Retain the artwork credits separately when using another editor.
