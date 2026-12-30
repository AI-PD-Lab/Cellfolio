[Cellfolio](../README.md) · [Getting started](guide.md) · [All tools and editor commands](reference/mcp.md)

# Working with an assistant

Cellfolio offers two ways to work with an assistant. Decide whether the assistant needs the current selection or a directory of saved projects.

| | In-app Assistant | Project MCP server |
| --- | --- | --- |
| Start | Open **Assistant** in the desktop app | Register a local server with an MCP client |
| Context | A bounded description of the current selection or visible page | The connected Projects collection and its reusable artwork |
| Editing | Review a proposed change and apply it in the editor | Run tools, preview changes, create revisions and manage library entries |
| Science | The connected client can look up relevant tools | Analyze worksheets and images if the local science runtime is installed |

## In-app Assistant

Install and sign in to a supported Codex or Claude Code client separately. Open **Assistant** in the desktop app, refresh the provider list and select the client. The in-app connection is set up for the request. You do not need to register the project server.

- **Chat** gives feedback. Select the objects you want the assistant to consider. For example, “Which labels in this panel repeat information already visible in the legend?”
- **Draft figure** builds a short sequence of labeled stages for review.
- **Propose edits** is available with a connected provider. Try “Align the selected labels on the left and space them evenly. Keep their wording.” Compare the proposed changes, then discard or apply. Applying creates one undo step. If the selection or page has changed, request an updated proposal.

The connected session exposes a single read-only tool called `current_figure`. It can provide a text summary and tool lookups. Object references in editing proposals are scoped to that request. The app validates proposals against a restricted set of 25 editing operations. The tool cannot save or enumerate projects. A receipt indicates when the client used it.

**Information sent.** The provider can receive your message, recent conversation and figure metadata. Ordinary chat can include the figure name, dimensions and up to 40 visible object labels and positions. Edit proposals can include up to 80 visible layers, selected attributes and diagram labels within the text budget. Cellfolio omits raw worksheet cells, image pixels and molecular coordinates from this tool. Text on the page may itself contain sensitive information. The selected provider's usage and data policies apply.

Local Apple Intelligence and Ollama options depend on the machine and installed models. Connected edit proposals require a supported Codex or Claude Code installation.

## Connect a project collection

Save a copy to **Projects** first. An active draft and an MCP snapshot have separate histories. If you want an isolated test collection, point both the local server and the client process at the same new absolute `CELLFOLIO_DIR`.

### Desktop on macOS

Use the installed executable as a stdio server with the single argument `--mcp`. For the Codex CLI, run the following command.

```sh
codex mcp add cellfolio-desktop -- /Applications/Cellfolio.app/Contents/MacOS/Cellfolio --mcp
```

For a client supporting a JSON configuration, add this entry to its MCP server settings. Adapt the executable path to your installation.

```json
{
  "mcpServers": {
    "cellfolio-desktop": {
      "command": "/Applications/Cellfolio.app/Contents/MacOS/Cellfolio",
      "args": ["--mcp"]
    }
  }
}
```

### Browser editor on this computer

Use the [local stdio entry point](../scripts/stdio.mjs) from the repository. The web app and MCP client each start their own process. They share the saved collection on disk. Keep `npm start` running to open the links returned by the browser server.

```sh
codex mcp add cellfolio-local -- node "$PWD/scripts/stdio.mjs"
```

Alternatively, configure a local stdio server in Claude or another MCP client with the absolute path to `node` as the executable and the absolute path to `scripts/stdio.mjs` as its argument. If you set `CELLFOLIO_DIR`, `PORT` or `CELLFOLIO_PYTHON`, pass the same values to the editor and server. Restart the client after configuration.

## Verify the connection

Ask the client to list the available tools. Use `editor_guide` to check the available editor commands, exports and local science support. The [full reference](reference/mcp.md) is generated from the desktop registration. The standard disk server provides 62 tools, the local science engine adds 24 and the packaged desktop science server adds `desktop_exchange`.

| Goal | Start with | Continue with |
| --- | --- | --- |
| Learn an operation | `learn_cellfolio` or `workspace_guide` | `editor_guide` with the exact command |
| Find a saved figure | `list_figures`, `list_project_folders` | `inspect_figure`, `figure_history`, `compare_figures` |
| Draw and revise | `browse_icons`, `browse_shapes`, `browse_brushes` | `edit_figure` and the inspection tools |
| Work with data | `analysis_guide`, `science_catalog`, `analysis_example` | `analyze_data` for a result or `analyze_figure` for a project |
| Process images | `science_catalog`, `read_image`, `image_macro` | `process_image`, `edit_image`, `batch_images` or `batch_figure` |
| Finish a figure | `preflight_figure` | `export_figure`, `print_figure` |

## Preview an edit

Pass these arguments to `edit_figure`. The preview uses a new canvas and the server leaves the project collection untouched. Change `dryRun` to `false` to save the resulting figure. When editing an existing project, include its exact `id`.

```json
{
  "name": "Cell diagram",
  "width": 620,
  "height": 420,
  "dryRun": true,
  "commands": [
    {
      "op": "illustration",
      "as": "cell",
      "options": {
        "preset": "bio_lymphocyte",
        "x": 180, "y": 45, "w": 260, "h": 260,
        "palette": "lagoon"
      }
    },
    {
      "op": "text",
      "as": "caption",
      "options": {
        "text": "Lymphocyte",
        "x": 165, "y": 315, "w": 290,
        "fs": 24, "align": "middle"
      }
    },
    { "op": "group", "ids": ["@cell", "@caption"] }
  ]
}
```

## Open a drawing without another editor

The local project server and desktop app can read `.af`, `.afdesign`, `.afphoto` and `.afpub` files. Supply `file` as a name and base64-encoded bytes. The file stays local to the server.

- `inspect_affinity` lists source pages, layer counts, bounds, master pages and reader warnings. Use `preview: true` to include a saved thumbnail when available.
- `import_affinity` creates editable artwork. Try `pages: [2, 1]`, `dryRun: true` and `preview: true` to see the converted result without saving. Check `notes` for omitted layers and font substitutions. Select `mode: "preview"` only for a thumbnail.
- Omit `id` for a new figure. With an existing `id`, use `target: "add"` to append artboards or `target: "group"` for one page. The source project stays intact.
- Use `export_figure` with `format: "af"` for a native Affinity 3 drawing. The local writer returns an MCP resource, `pages`, `totals`, `credits` and `notes`. Choose `boards` in page order, or select a single `board` and optionally a `group` or `selection` of layer IDs. Choose `ratio` from 0.25 to 4 for pixel layers. `outlineType: true` converts advanced labels to curves. `flatten: true` renders one image per page.
- Review `totals.rendered` for layers that required pixel conversion. `includeHidden` is off by default. Only enable it for editable full artboards intended to include that material. Vector clipping can leave the artwork outside the mask recoverable. Source tables and brush parameters stay in Cellfolio.

## Draw a chemical structure

The chemistry tools run on the device. Ask `chemical_guide` for element fields, display styles, limits and file types. Start with `inspect_chemical` to check a SMILES string, a MOL, SDF or CDXML text block, a base64 CDX file, or an existing drawing identified by `id` and `object`. The response includes the editable graph, formula, mass, charge, counts and conversion notes. Atom indices in bonds start at zero. File record and page numbers start at one.

A call to `draw_chemical` with these arguments creates a figure containing a molecular drawing.

```json
{
  "name": "Structure drawing",
  "type": "smiles",
  "text": "CC(=O)O",
  "title": "Acetic acid",
  "style": { "look": "journal" },
  "box": { "id": "acid", "x": 180, "y": 120, "w": 220 }
}
```

Pass the returned project ID and `"object": "acid"` to `draw_chemical` to edit the same layer in a new revision. Optionally supply a changed `chemical` graph or an `action` of `clean`, `expand` or `condense`. Use `dryRun` to preview without saving. The `chemical` command in `edit_figure` accepts graphs and styles for multistep edits. Use `export_chemical` with the project ID, object ID and `format` of `mol`, `mol3`, `sdf`, `smiles`, `cdxml`, `cdx` or `svg` to get a single drawing as a resource. Chemical file export carries structure data. SVG preserves the current drawing style.

## Combine operations

Use `workflow_guide` for executable drawing, analysis and image examples that match the installation. `run_workflow` accepts up to 30 named steps with a total of up to 600 editor commands. Reference earlier results as `{"$ref":"step.path"}`. A successful run saves at most one new revision. A failing step cancels that save. Explicitly allowing errors in a batch can yield partial batch results.

For a science installation, test these arguments with `run_workflow`. The simulated worksheet is created in memory, then linked to a graph. The reference `values.sheet` is the worksheet ID returned by the first step.

```json
{
  "name": "Illustrative signal",
  "dryRun": true,
  "steps": [
    {
      "as": "values",
      "tool": "edit_worksheet",
      "arguments": {
        "action": "create",
        "title": "Simulated data",
        "table": {
          "headers": ["Frame", "Signal"],
          "rows": [[1, 2.3], [2, 4.1], [3, 5.2], [4, 3.9], [5, 2.6]]
        }
      }
    },
    {
      "as": "trace",
      "tool": "analyze_figure",
      "arguments": {
        "sheet": { "$ref": "values.sheet" },
        "method": "xy",
        "outputs": [{ "kind": "plot" }]
      }
    }
  ],
  "proof": { "require": "report" }
}
```

## Sharing and permissions

Only register a server with a trusted client. The project connection can access saved content across the collection. Some exports return original source data when explicitly requested. Library operations can rename, reorganize, trash or restore entries in place. Artwork operations affect the shared artwork collection. A prompt asking an assistant to preview its work is a useful practice. For isolation, use a separate project directory.

The desktop exchange asks before sharing open Lumen image information or transferring a copy. Other project tools can run directly through the connected client. Keep unpublished data out of an untrusted client or model. Review the [storage and sharing notes](guide.md#storage-and-sharing) before transferring files.
