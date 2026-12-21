from io import BytesIO
from zipfile import ZipFile

import pytest

from study import restore_pages
from tests.test_notes import lecture, upload


def test_independent_lecture_order_and_new_uploads(client):
    a, b, c, other = [upload(client, lecture(title), module, title + ".pdf").json()["id"]
                      for title, module in [("Zoology", "BIO"), ("Anatomy", "BIO"),
                                            ("Ecology", "BIO"), ("History", "HIS")]]
    def order():
        return [r["id"] for r in client.get("/notes").json()]
    assert order() == [a, b, c, other]
    for invalid in [[other, a, b], [a, a, c], [c, a], [c, b, a, a]]:
        assert client.put("/notes/order?module=BIO", json=invalid).status_code == 409
        assert order() == [a, b, c, other]
    assert client.put("/notes/order?module=BIO", json=[c, b, a]).is_success
    assert order() == [c, b, a, other]
    new = upload(client, lecture("Animals"), "BIO", "Animals.pdf").json()["id"]
    assert order() == [c, b, a, new, other]


def test_reader_preserves_layout_and_page_progress(client):
    data = lecture("Economics\nInflation means a sustained rise in the price level.", "",
                   "Legal history\nEvidence must be assessed in context.\nImportant exception")
    note = upload(client, data, "ECON").json()
    base = "/notes/" + note["id"] + "/study"
    first, blank, third = client.get(base).json()["pages"]
    assert "Inflation" in first["text"] and "card" not in first and "quick" not in first
    assert blank == {"number": 2, "text": "", "progress": None}
    assert "Evidence" in third["text"]
    preview = "/notes/" + note["id"] + "/preview/"
    image = client.get(preview + "1")
    assert image.headers["content-type"] == "image/png"
    assert image.content.startswith(b"\x89PNG") and image.content != client.get(preview + "2").content
    assert client.get(preview + "0").status_code == client.get(preview + "4").status_code == 404
    assert client.patch(base + "/4", json={"done": True}).status_code == 404
    assert client.patch(base + "/1", json={"done": True, "pinned": True, "memo": "Revisit"}).is_success
    assert client.get("/notes").json()[0]["completed"] == 1
    guide = client.get(base).json()
    saved = guide["pages"][0]["progress"]
    assert saved["memo"] == "Revisit" and saved["done"] and saved["pinned"]
    assert client.delete("/notes/" + note["id"]).is_success
    assert client.get(base).status_code == 404


@pytest.mark.parametrize("ext", ["txt", "md", "pptx", "docx"])
def test_study_copy(client, ext):
    text = "Geography\nGlaciers transport rock and sediment."
    data = text.encode()
    if ext in ("pptx", "docx"):
        buf = BytesIO()
        with ZipFile(buf, "w") as archive:
            part = "ppt/slides/slide1.xml" if ext == "pptx" else "word/document.xml"
            archive.writestr(part, f'<root xmlns="urn:demo"><p><t>{text}</t></p></root>')
        data = buf.getvalue()
    res = upload(client, data, "GEO", "Lecture." + ext)
    assert res.status_code == 201
    url = "/notes/" + res.json()["id"]
    assert "Glaciers" in client.get(url + "/study").json()["pages"][0]["text"]
    assert client.get(url + "/file").content.startswith(b"%PDF")


def test_overlapping_passages_are_not_repeated():
    words = [str(i) for i in range(110)]
    pages = restore_pages([{"text": " ".join(chunk), "page": 2} for chunk in (words[:80], words[60:])])
    assert pages[2].split() == words


@pytest.mark.parametrize("filename,data", [
    ("data.csv", b"Topic,Score\nRegression,42"),
    ("data.tsv", b"Topic\tScore\nRegression\t42"),
    ("project.zip", b"binary\x00archive"),
    ("legacy.ppt", b"slides"),
])
def test_original_download(client, test_environment, filename, data):
    note = upload(client, data, name=filename).json()
    url = "/notes/" + note["id"]
    res = client.get(url + "/download")
    assert res.content == data and "attachment" in res.headers["content-disposition"]
    if filename.startswith("data"):
        assert "Regression" in client.get(url + "/study").json()["pages"][0]["text"]
    else:
        assert note["pages"] == 0 and client.get(url + "/file").status_code == 404
    assert client.delete(url).is_success
    assert not list((test_environment["storage_dir"] / "notes").iterdir())


def test_image_preview_without_ocr(client, monkeypatch):
    import pymupdf
    import notes
    monkeypatch.setattr(notes, "page_text", lambda page: page.get_textpage())
    with pymupdf.open() as doc:
        data = doc.new_page(width=100, height=100).get_pixmap().tobytes("png")
    note = upload(client, data, name="diagram.png").json()
    assert note["pages"] == 1 and note["indexed"] == 0
    assert client.get("/notes/" + note["id"] + "/download").content == data


def test_excel(client):
    buf = BytesIO()
    with ZipFile(buf, "w") as archive:
        archive.writestr("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        archive.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>')
        archive.writestr("xl/workbook.xml", '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="First" sheetId="1" r:id="rId1"/><sheet name="Second" sheetId="2" r:id="rId2"/></sheets></workbook>')
        archive.writestr("xl/_rels/workbook.xml.rels", '<Relationships>' + ''.join(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in [1,2]) + '</Relationships>')
        for i in [1,2]:
            archive.writestr(f"xl/worksheets/sheet{i}.xml", f'<worksheet><sheetData><row r="1"><c r="A1"><v>{100+i}</v></c></row></sheetData></worksheet>')
    note = upload(client, buf.getvalue(), name="Marks.xlsx").json()
    pages = client.get("/notes/" + note["id"] + "/study").json()["pages"]
    assert len(pages) == 2
    assert "First" in pages[0]["text"] and "102" in pages[1]["text"]
