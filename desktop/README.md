# Building desktop releases

Use Node 22.13 or later with npm. From the repository root, run `npm ci`, `npm run check` and `npm run desktop:build`. The app is packaged from a clean staging directory, independent of user projects and website credentials. Electron Packager obtains Electron 45.8.1. You can point ELECTRON_ZIP_DIR at a directory containing verified official Electron ZIP files. Build one target with `node desktop/package.mjs linux-x64` or any of darwin-arm64, darwin-x64 and win32-x64.

- **Universal Mac** — run `python3 desktop/universal.py release/Cellfolio.app` on a fresh output path. The Python tool will check both slice headers, align Mach-O offsets and combine V8 snapshots. Apply an appropriate Mac signature after assembly. For local ad hoc development builds use `rcodesign sign release/Cellfolio.app`, then `python3 desktop/verify_macos.py release/Cellfolio.app`. Preserve symbolic links when creating ZIPs. Distribution with Apple notarization requires an Apple Developer ID, a signed build with appropriate Electron entitlements, and Apple notarization. The Python check verifies code pages only.
- **Windows x64** — from release/, run `python3 ../desktop/windows.py` and `wixl -a x64 -o Cellfolio-Windows-x64.msi Cellfolio.wxs`. This produces a per-user package. Increment the version in windows.py for a new build.
- **Debian or Ubuntu x64** — from the project root run `python3 desktop/installers.py`. This requires dpkg-deb. For a clean release use a fresh output directory.
- **Checks** — launch the executable with `--smoke-test` to test the packaged editor in a temporary profile. On a headless Linux machine use `--ozone-platform=headless --disable-gpu --smoke-test`. Use `--mcp` to run a stdio session against the regular desktop project store.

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
