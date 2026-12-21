"""Lecture page search and reading progress."""
from collections import defaultdict
import re

from fastapi import HTTPException
from pydantic import BaseModel, Field


def create_study_tables(db):
    db.execute("""CREATE TABLE IF NOT EXISTS study_progress (
        note_id TEXT NOT NULL, page INTEGER NOT NULL, memo TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(note_id,page)
    )""")


class Update(BaseModel, extra="forbid"):
    memo: str | None = Field(default=None, max_length=5000)
    pinned: bool | None = None
    done: bool | None = None


def update_progress(db, note_id, page, change):
    if not db.execute("SELECT 1 FROM notes WHERE id=? AND ? BETWEEN 1 AND pages",
                      (note_id, page)).fetchone():
        raise HTTPException(404, "Study page not found.")
    db.execute("INSERT OR IGNORE INTO study_progress(note_id,page) VALUES (?,?)", (note_id, page))
    key = (note_id, page)
    for field in ("memo", "pinned", "done"):
        value = getattr(change, field)
        if value is not None:
            db.execute(f"UPDATE study_progress SET {field}=? WHERE note_id=? AND page=?", (value, *key))
    query = "SELECT page,memo,pinned,done FROM study_progress WHERE note_id=? AND page=?"
    return dict(db.execute(query, key).fetchone())


def restore_pages(rows):
    # The existing index overlaps adjacent passages by 20 words. Compare
    # actual suffixes too, because pages can contain unreadable chunks.
    pages = defaultdict(str)
    for row in rows:
        number, text = row["page"], row["text"]
        before = pages[number]
        if before:
            words = list(re.finditer(r"\S+", text))
            if len(words) >= 20 and before.split()[-20:] == [w.group() for w in words[:20]]:
                text = text[words[19].end():]
            else:
                text = "\n" + text
        pages[number] += text
    return pages


def study_guide(db, note_id):
    note = db.execute("SELECT id,module,filename,pages FROM notes WHERE id=?", (note_id,)).fetchone()
    if not note:
        raise HTTPException(404, "Notes not found.")
    pages = restore_pages(db.execute(
        "SELECT page,text FROM note_passages WHERE note_id=? ORDER BY page,id", (note_id,)))
    progress = {r["page"]: dict(r) for r in db.execute(
        "SELECT page,memo,pinned,done FROM study_progress WHERE note_id=?", (note_id,))}
    return {"note": dict(note), "pages": [
        {"number": n, "text": pages.get(n, ""), "progress": progress.get(n)}
        for n in range(1, note["pages"] + 1)
    ]}
