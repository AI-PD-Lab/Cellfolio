[Cellfolio](../README.md) · [Import a session](illustration.md#open-a-saved-molecular-session) · [MCP](mcp.md#open-a-saved-protein-session)

# Saved protein drawings

Use **Open file** or drag the session onto a figure. The picker offers an individual object, a visible group or a named selection. When a drawing contains several states, choose a foreground state and enable **Keep several states** to [compare them](illustration.md#compare-several-models-in-one-icon). Save the original session for later changes to the complete scene.

| File | Supported records | What to check |
| --- | --- | --- |
| PSE, PZE, PSW and PZW | List records and the 176, 177 and 181 little-endian binary layouts, including gzip and selected older compressed files. | Object placement, state and selection. Built-in viewer palettes are replaced by Cellfolio colors. An explicit uniform custom chain color can transfer. |
| CXS | Session format 3, plain, gzip or LZ4. Embedded structure records with layouts 6 through 21. | Positions, visible instances, view angle and uniform ribbon colors. A parent with multiple placements uses its first one. Older layouts have less test coverage. |

## What is saved

The editor keeps the selected chain paths, helix and sheet marks, view settings and any transferred color overrides. Use [Labels](illustration.md#attach-a-label-to-a-structure) to attach your own text to a drawn position or group. The **Ligands** tab can also keep selected extra groups with short codes, chain labels, element symbols, normalized marker positions and links. It normalizes the drawing to the icon frame. An editable 3D layer includes hidden chains that were left in the drawing. Turn **Keep editable 3D view** off to store the projected drawing only. The original viewer files, selections outside the chosen drawing, absolute coordinates, session settings and sequence labels are discarded. The drawing is for illustration.

A saved camera angle preserves orientation. Zoom, clipping, projection, lighting, line weights and rendering settings are local to the icon. Gaps in the trace remain visible. Check assemblies that use symmetry, alternate conformers or merged chains. An object needs a connected pair of Cα positions. Nucleic acid traces, density volumes, measurements, surfaces, movies, external references, custom extensions and scripts are outside this reader.

## Extra components

[Choose the components to keep](illustration.md#choose-components-in-a-structure). They start excluded. PSE drawings use the saved heteroatom flag. For CXS, the reader offers small groups without a Cα position, skipping common polymer codes. A missing backbone record or an unusual polymer may affect this list. In a combined drawing, visible component objects can be included alongside the protein. A named selection keeps only its own markers.

Links stay within one group. The reader uses saved connection pairs, PDB connectivity records or mmCIF component links when available. It draws a single line for each pair and omits hydrogen. It does not reconstruct missing links, depict bond order or interpret interactions. Check the original file for chemical detail.

## Local reader and checks

The browser isolates each import in a worker. The desktop MCP uses the same readers in a bounded thread. The limit is 32 MB per session and 96 MB after expansion. Each model can include 10,000 positions across 256 chains. A set of up to 24 models can contain 48,000 illustration points in total, including any component markers. The [PSE reader](../public/session-pickle.js) recognizes a restricted set of data records and two metadata or byte wrappers. It never invokes a Python interpreter, session constructor or stored instruction. The [CXS reader](../public/session-pack.js) reads numeric arrays as data and leaves unknown extension records opaque.

The [tests](../tests/session-files.test.mjs) use artificial polylines, malformed inputs and different compression methods. Additional local checks used PSE and CXS sessions of [1UBQ](https://www.rcsb.org/structure/1UBQ) saved at matching angles. All 76 normalized backbone positions and secondary structure marks agreed in that example. The 58 water markers also agreed across nine session files after normalization with matching views. The example is illustrative, and its result does not establish accuracy on every session.

## File format references

- The PSE reader handles scene records, object selections, atom layouts and coordinate sets. The CXS reader decodes the archive, model hierarchy and atomic structure records. See the two linked reader modules for the supported fields and version checks.
- [MessagePack format](https://github.com/msgpack/msgpack/blob/master/spec.md), [LZ4 frames](https://github.com/lz4/lz4/blob/dev/doc/lz4_Frame_format.md), [LZ4 blocks](https://github.com/lz4/lz4/blob/dev/doc/lz4_Block_format.md), [frame checksums](https://github.com/Cyan4973/xxHash/blob/dev/doc/xxhash_spec.md) and [Python storage records](https://docs.python.org/3/library/pickletools.html).
