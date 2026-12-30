[Illustration guide](illustration.md#turn-a-structure-into-a-protein-icon) · [Entry manifest](../desktop/structure-sources.tsv)

# Structure illustrations

The 169 protein entries in Bio icons also have a small, editable drawing bundled with the app. These drawings cover 106,037 Cα positions across the first models in the [entry list](../desktop/accessions.txt). They can be used without a network connection. Downloading a fresh entry is optional.

## Where the drawings come from

Cellfolio generates the artwork from Protein Data Bank archive records. The public coordinate files are available under the CC0 dedication. The archive asks users to cite the original structures and data source. Use the PDB entry link in the figure credits to find the primary publication for a particular structure. [RCSB PDB policies](https://www.rcsb.org/pages/policies) · [File download service](https://www.rcsb.org/docs/programmatic-access/file-download-services)

The drawing records preserve chain identifiers, path breaks, a normalized three-dimensional polyline and marks for helix and sheet positions. Cellfolio reads the [PDB secondary structure records](https://www.wwpdb.org/documentation/file-format-content/format33/sect5.html) or the mmCIF [struct_conf](https://mmcif.wwpdb.org/dictionaries/mmcif_pdbx_v50.dic/Categories/struct_conf.html) and [struct_sheet_range](https://mmcif.wwpdb.org/dictionaries/mmcif_pdbx_v50.dic/Categories/struct_sheet_range.html) categories. Unannotated positions remain unmarked.

This is an illustration. It omits side chains, most atoms, residue names, solvent, the original scale and coordinate origin. Color and width are drawing choices. A chain may have gaps in its trace. Keep the original file if you need the exact structure.

## Checking a library update

The tab-separated manifest records the model, number of chains, total positions, positions covered by each annotation and SHA-256 digest of each original decompressed mmCIF file. With the corresponding uppercase `CODE.cif.gz` files in a folder, use `node scripts/structure-illustrations.mjs /path/to/records --check` to check reproducibility. The same command without `--check` regenerates the drawings and manifest. Review any changes to the archive and confirm the artwork credits before committing.
