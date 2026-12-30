[Cellfolio](../README.md) · [Import a session](illustration.md#open-a-saved-molecular-session) · [MCP](mcp.md#open-a-saved-protein-session)

# Saved protein drawings

Use **Open file** or drag the session onto a figure. The picker offers an individual object, a visible group or a named PyMOL selection. When a drawing contains several states, choose one before opening the style editor. Save the original session for later changes to the complete scene.

| File | Supported records | What to check |
| --- | --- | --- |
| PyMOL | PSE, PZE, PSW and PZW. List records and the 176, 177 and 181 little-endian binary layouts, including gzip and selected older compressed files. | Object placement, state and selection. Built-in viewer palettes are replaced by Cellfolio colors. An explicit uniform custom chain color can transfer. |
| ChimeraX | CXS session format 3, plain, gzip or LZ4. Embedded structure records with layouts 6 through 21. | Positions, visible instances, view angle and uniform ribbon colors. A parent with multiple placements uses its first one. Older layouts have less test coverage. |

## What is saved

The editor keeps the selected chain paths, helix and sheet marks, view settings and any transferred color overrides. It normalizes the drawing to the icon frame. An editable 3D layer includes hidden chains that were left in the drawing. Turn **Keep editable 3D view** off to store the projected drawing only. The original viewer files, selections outside the chosen drawing, absolute coordinates, session settings and sequence labels are discarded. The drawing is for illustration.

A saved camera angle preserves orientation. Zoom, clipping, projection, lighting, line weights and rendering settings are local to the icon. Gaps in the trace remain visible. Check assemblies that use symmetry, alternate conformers or merged chains. An object needs a connected pair of Cα positions. Ligands, nucleic acids, density volumes, measurements, surfaces, movies, external references, custom extensions and scripts are outside this reader.

## Local reader and checks

The browser isolates each import in a worker. The desktop MCP uses the same readers in a bounded thread. The limit is 32 MB per session and 96 MB after expansion. A single icon can include 10,000 positions across 256 chains. The [PyMOL reader](../public/session-pickle.js) recognizes a restricted set of data records and two metadata or byte wrappers. It never invokes a Python interpreter, session constructor or stored instruction. The [ChimeraX reader](../public/session-pack.js) reads numeric arrays as data and leaves unknown extension records opaque.

The [tests](../tests/session-files.test.mjs) use artificial polylines, malformed inputs and different compression methods. Additional local checks used PyMOL and ChimeraX 1.11.1 sessions of [1UBQ](https://www.rcsb.org/structure/1UBQ) saved at matching angles. All 76 normalized positions and secondary structure marks agreed in that example. The example is illustrative, and its result does not establish accuracy on every session.

## File format references

- [PyMOL session export](https://github.com/schrodinger/pymol-open-source/blob/master/modules/pymol/exporting.py), [molecule records](https://github.com/schrodinger/pymol-open-source/blob/master/layer2/ObjectMolecule2.cpp), [atom layouts](https://github.com/schrodinger/pymol-open-source/blob/master/layer2/AtomInfoHistory.h) and [coordinate sets](https://github.com/schrodinger/pymol-open-source/blob/master/layer2/CoordSet.cpp).
- [ChimeraX session format](https://github.com/RBVI/ChimeraX/blob/develop/src/bundles/core/src/session.py), [data extensions](https://github.com/RBVI/ChimeraX/blob/develop/src/bundles/core/src/_serial_python.py), [structure records](https://github.com/RBVI/ChimeraX/blob/develop/src/bundles/atomic_lib/atomic_cpp/atomstruct_cpp/Structure.cpp), [residues](https://github.com/RBVI/ChimeraX/blob/develop/src/bundles/atomic_lib/atomic_cpp/atomstruct_cpp/Residue.cpp) and [coordinate sets](https://github.com/RBVI/ChimeraX/blob/develop/src/bundles/atomic_lib/atomic_cpp/atomstruct_cpp/CoordSet.cpp).
- [MessagePack format](https://github.com/msgpack/msgpack/blob/master/spec.md), [LZ4 frames](https://github.com/lz4/lz4/blob/dev/doc/lz4_Frame_format.md), [LZ4 blocks](https://github.com/lz4/lz4/blob/dev/doc/lz4_Block_format.md), [frame checksums](https://github.com/Cyan4973/xxHash/blob/dev/doc/xxhash_spec.md) and [Python storage records](https://docs.python.org/3/library/pickletools.html).
