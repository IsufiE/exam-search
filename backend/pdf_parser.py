import re
from pathlib import Path

import pymupdf


WORD_PATTERN = re.compile(r"\b[^\W\d_]+\b")


class OcrUnavailableError(RuntimeError):
    """The OCR engine or required language data could not be used."""

    def __init__(self, page_number: int):
        self.page_number = page_number
        super().__init__(f"OCR is unavailable for PDF page {page_number}")


def page_text(page):
    """Retain word positions for highlighting scanned and selectable text."""
    native = page.get_textpage()
    word_count = len(WORD_PATTERN.findall(native.extractText()))
    # Scans can have selectable footers. Outlined glyphs look like drawings.
    if word_count < 12 and (page.get_image_info() or len(page.get_cdrawings()) >= 50):
        try:
            tessdata = pymupdf.get_tessdata()
            if not (Path(tessdata) / "eng.traineddata").is_file():
                raise RuntimeError("English OCR language data is missing")
            recovered = page.get_textpage_ocr(
                language="eng", dpi=300, full=True, tessdata=tessdata
            )
            if len(WORD_PATTERN.findall(recovered.extractText())) > word_count:
                return recovered
        except RuntimeError as error:
            raise OcrUnavailableError(page.number + 1) from error
    return native


def extract_text_from_pdf(pdf_path: Path) -> str:
    with pymupdf.open(pdf_path) as document:
        return "\n".join(
            f"\n--- PAGE {number} ---\n{page_text(page).extractText()}"
            for number, page in enumerate(document, start=1)
        )
