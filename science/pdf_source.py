"""Read the optional project in a Cellfolio PDF. Never open external files.

Inspection reports the declared size without decoding the attached contents.
The application only requests UTF-8 project text after a separate choice.
"""

from __future__ import annotations

import io

import pypdf
from pdf_paints import PAINT_ERRORS, deref
from pdf_vectors import check

LIMIT = 24 * 1024**2
NAME = "Cellfolio.cellfolio"


def _read(reader, include_text):
    root = reader.root_object
    # Match the single named associated file produced by Cellfolio. Ignore
    # other file specifications and page-level annotations altogether.
    files = root["/AF"]
    check(isinstance(files, list) and len(files) == 1)
    names = root["/Names"]["/EmbeddedFiles"]["/Names"]
    check(isinstance(names, list) and len(names) == 2 and names[0] == NAME)
    check(isinstance(files[0], pypdf.generic.IndirectObject) and files[0] == names[1])
    spec = deref(files[0])
    check(spec["/Type"] == "/Filespec" and spec["/AFRelationship"] == "/Source")
    check(spec["/F"] == spec["/UF"] == NAME and "/FS" not in spec)
    body = spec["/EF"]["/F"]
    check(isinstance(body, pypdf.generic.StreamObject))
    check(body["/Type"] == "/EmbeddedFile" and body["/Subtype"] == "/application/json")
    check(not any(k in body for k in ("/F", "/FFilter", "/FDecodeParms", "/DecodeParms")))
    check(body.get("/Filter") in (None, "/FlateDecode"))
    size = body["/Params"]["/Size"]
    check(isinstance(size, int) and 0 < size <= LIMIT)
    info = {"name": NAME, "bytes": int(size)}
    if include_text:
        data = body.get_data()
        check(len(data) == size)
        text = data.decode("utf-8")
        check(text.startswith("{") and text.endswith("}"))
        info["json"] = text
    return info


def embedded_project(raw, include_text=False):
    if b"Cellfolio.cellfolio" not in raw or b"/AFRelationship" not in raw:
        return None
    try:
        with pypdf.apply_configuration(
            maximum_declared_stream_length=32 * 1024**2,
            array_based_stream_maximum_output_length=LIMIT,
            stream_parsing_work_maximum_count=500000,
            zlib_maximum_output_length=LIMIT,
            stream_decoding_work_maximum_length=2 * LIMIT,
            page_tree_maximum_entries=5000,
            stream_filters_maximum_length=2,
        ):
            reader = pypdf.PdfReader(
                io.BytesIO(raw),
                strict=True,
                xref_stream_maximum_entries=400000,
                xref_rebuild_maximum_entries=400000,
            )
            try:
                return _read(reader, include_text)
            finally:
                reader.close()
    except PAINT_ERRORS:
        return None
