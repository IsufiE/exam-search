"""Build local reading copies without running Office macros or opening embedded links."""
import csv
from html import escape
from io import StringIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile, is_zipfile
import re

import pymupdf
from fastapi import HTTPException
from python_calamine import CalamineWorkbook, CalamineError, SheetTypeEnum, SheetVisibleEnum

SHEETS = {".xlsx", ".xls", ".xlsb", ".xlsm", ".ods", ".csv", ".tsv"}
IMAGES = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff"}
TEXT = {".txt", ".md", ".markdown", ".log", ".json", ".py", ".java", ".sql", ".tex"}
FORMATS = SHEETS | IMAGES | TEXT | {".pdf", ".docx", ".pptx", ".docm", ".pptm", ".odt", ".odp"}
MAX_BYTES = 50 * 1024 * 1024


def read_text(path):
    if path.stat().st_size > 2_000_000:
        raise ValueError("Text too large")
    data = path.read_bytes()
    return data.decode("utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")


def sheets(path, extension):
    if extension in {".csv", ".tsv"}:
        text = read_text(path)
        delimiter = "\t" if extension == ".tsv" else ","
        if extension == ".csv":
            try:
                delimiter = csv.Sniffer().sniff(text[:4096], delimiters=",;\t").delimiter
            except csv.Error:
                pass
        yield "Data", csv.reader(StringIO(text), delimiter=delimiter), 1
        return
    with path.open("rb") as stream:
        workbook = CalamineWorkbook.from_filelike(stream)
        try:
            for info in workbook.sheets_metadata:
                if info.visible != SheetVisibleEnum.Visible or info.typ != SheetTypeEnum.WorkSheet:
                    continue
                sheet = workbook.get_sheet_by_name(info.name)
                if sheet.start is None:
                    continue
                if sheet.height * sheet.width > 100_000:
                    raise ValueError("Sheet too large")
                yield info.name, sheet.to_python(skip_empty_area=True), sheet.start[0] + 1
        finally:
            workbook.close()


def table_sections(path, extension):
    remaining = 100_000
    for name, rows, first in sheets(path, extension):
        lines = []
        for number, row in enumerate(rows, first):
            remaining -= max(len(row), 1)
            if remaining < 0:
                raise ValueError("Workbook too large")
            cells = [str(value) if value is not None else "" for value in row]
            if any(cells):
                lines.append((number, cells))
        if not lines:
            continue
        width = max(len(row) for _, row in lines)
        if width > 120:
            raise ValueError("Too many columns")
        # Narrow column groups keep cell values readable on A4 pages.
        for start in range(0, width, 5):
            heading = escape(name)
            if width > 5:
                heading += f" · Columns {start + 1}–{min(start + 5, width)}"
            for offset in range(0, len(lines), 32):
                html = [f"<h3>{heading}</h3><table>"]
                for number, row in lines[offset:offset+32]:
                    html.append(f'<tr><td class="row">{number}</td>')
                    for cell in row[start:start+5]:
                        if len(cell) > 450:
                            raise ValueError("Long cell")
                        html.append("<td>" + escape(cell).replace("\n", "<br/>") + "</td>")
                    html.append("</tr>")
                yield "".join(html) + "</table>"


def document_sections(path, extension):
    if extension in TEXT:
        return [read_text(path)]
    with ZipFile(path) as archive:
        if extension in {".odt", ".odp"}:
            if archive.getinfo("content.xml").file_size > 10_000_000:
                raise ValueError("Document too large")
            root = ElementTree.fromstring(archive.read("content.xml"))
            parts = root.findall(".//{*}page") if extension == ".odp" else [root]
            return ["\n".join("".join(el.itertext()) for el in part.iter()
                              if el.tag.split("}")[-1] in {"h", "p"}) for part in parts]
        if extension in {".docx", ".docm"}:
            parts = ["word/document.xml"]
        else:
            parts = sorted((name for name in archive.namelist()
                            if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)),
                           key=lambda name: int(re.search(r"(\d+)\.xml", name)[1]))
            # Follow presentation order when slides have been moved.
            if "ppt/presentation.xml" in archive.namelist() and "ppt/_rels/presentation.xml.rels" in archive.namelist():
                def xml(name):
                    if archive.getinfo(name).file_size > 2_000_000:
                        raise ValueError("Invalid presentation")
                    return ElementTree.fromstring(archive.read(name))
                targets = {rel.get("Id"): "ppt/" + rel.get("Target", "")
                           for rel in xml("ppt/_rels/presentation.xml.rels")}
                ordered = [targets.get(value) for slide in xml("ppt/presentation.xml").findall(".//{*}sldId")
                           for name, value in slide.attrib.items() if name.endswith("}id")]
                if ordered and all(part in parts for part in ordered):
                    parts = ordered
        if not parts or sum(archive.getinfo(name).file_size for name in parts) > 20_000_000:
            raise ValueError("No readable sections or document too large")
        sections = []
        for name in parts:
            root = ElementTree.fromstring(archive.read(name))
            sections.append("\n".join(
                "".join(t.text or "" for t in paragraph.iterfind(".//{*}t"))
                for paragraph in root.iterfind(".//{*}p")
            ))
        return sections


def sections(path, extension):
    if extension in SHEETS:
        yield from table_sections(path, extension)
        return
    for index, content in enumerate(document_sections(path, extension), 1):
        if not content.strip():
            continue
        title = f"<h3>Slide {index}</h3>" if extension in {".pptx", ".pptm", ".odp"} else ""
        yield title + "<p>" + "<br/>".join(escape(line) for line in content.splitlines()) + "</p>"


def study_copy(source: Path, destination: Path, extension: str):
    """The source is always kept separate from the generated PDF."""
    try:
        if extension in IMAGES:
            with pymupdf.open(stream=source.read_bytes(), filetype=extension[1:]) as image:
                if image.is_pdf or not image.page_count:
                    raise ValueError("Bad image")
                destination.write_bytes(image.convert_to_pdf())
            return
        if is_zipfile(source):
            with ZipFile(source) as archive:
                if sum(item.file_size for item in archive.infolist()) > 100_000_000:
                    raise ValueError("Archive too large")
        paper = pymupdf.paper_rect("a4")
        area = paper + (36, 36, -36, -36)
        css = """body{font-family:sans-serif;line-height:1.4} h3{color:#145346}
          table{width:100%;border-collapse:collapse;font-size:9pt}
          td{padding:4pt;border:0.5pt solid #abc4bc} .row{background-color:#e4efe9;width:36pt}"""
        with pymupdf.open() as pdf:
            def bounds(number, *_):
                if number + len(pdf) > 500:
                    raise ValueError("Preview too large")
                return paper, area, None
            for html in sections(source, extension):
                story = pymupdf.Story(html=html, user_css=css)
                with story.write_with_links(bounds) as part:
                    pdf.insert_pdf(part)
            if not len(pdf):
                raise ValueError("No readable pages")
            pdf.save(destination, deflate=True)
    except (ValueError, KeyError, RuntimeError, BadZipFile, ElementTree.ParseError,
            CalamineError, csv.Error, OverflowError, OSError) as exc:
        raise HTTPException(400, "Could not make a reading copy. Try exporting this file as PDF.") from exc
