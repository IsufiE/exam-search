import pymupdf
import pytest


def lecture(*pages):
    with pymupdf.open() as pdf:
        for text in pages:
            page = pdf.new_page()
            if text:
                page.insert_textbox((40, 40, 550, 780), text)
        return pdf.tobytes()


def upload(client, pdf, module="TEST100", name="Week 1.pdf"):
    return client.post("/notes", data={"module": module},
                       files={"file": (name, pdf, "application/pdf")})


def lookup(client, *queries, module="TEST100"):
    return client.post("/notes/matches", json={"module": module, "queries": queries})


def test_question_and_topic_retrieval_and_highlights(client, seed_questions, test_environment):
    seed_questions()
    pdf = lecture("Photosynthesis in green plants", "",
                  "Semantic search using vector representations. Cosine similarity measures closeness.",
                  "Database indexing and query optimisation with SQL.")
    before = client.get("/papers").json()
    response = upload(client, pdf, " test100 ", "../Week 1.pdf")
    assert response.status_code == 201
    note = response.json()
    assert note["module"] == "TEST100" and note["filename"] == "Week 1.pdf"
    assert (note["indexed"], note["pages"]) == (3, 4)
    other = upload(client, pdf, "OTHER").json()
    assert upload(client, pdf, name="Renamed.pdf").status_code == 409
    assert len(client.get("/notes").json()) == 2
    assert before == client.get("/papers").json()
    results = lookup(client, {"question_ids": ["sub-new-1"]},
                     {"topic": "Database indexing", "question_ids": ["sub-new-2"]},
                     {"topic": "Volcanic lava eruption"}).json()["results"]
    assert results[0][0]["page"] == 3 and results[1][0]["page"] == 4
    assert results[2] == []
    assert all(r["note_id"] == note["id"] for group in results for r in group)
    assert lookup(client, {"question_ids": ["sub-new-1"]}, module="OTHER").status_code == 404
    hit = results[0][0]
    base = f"/notes/{note['id']}"
    page_url = f"/pages/{hit['id']}"
    assert client.get(f"/notes/{other['id']}" + page_url).status_code == 404
    with pymupdf.open(stream=client.get(base + page_url).content, filetype="pdf") as out:
        assert len(out) == 1
        assert "Semantic search" in out[0].get_text()
        assert out[0].first_annot is not None
    assert client.get(base + "/file").content == pdf
    assert client.delete(base).status_code == 200
    assert client.get(base + "/file").status_code == 404
    assert client.get(base + page_url).status_code == 404
    assert lookup(client, {"topic": "Semantic search"}).json() == {"has_notes": False, "results": [[]]}
    assert len(list((test_environment["storage_dir"] / "notes").glob("*.pdf"))) == 1


@pytest.mark.parametrize("data", [b"", b"invalid", lecture("")])
def test_bad_files_leave_no_entries(client, test_environment, data):
    assert upload(client, data).status_code == 400
    assert client.get("/notes").json() == []
    assert not list((test_environment["storage_dir"] / "notes").glob("*.pdf"))


def test_late_passage_and_alias_match_once_per_page(client):
    pdf = lecture("Operations management. " * 90 + "NER: Classifying proper nouns by category.")
    assert upload(client, pdf).status_code == 201
    hits = lookup(client, {"topic": "Named Entity Recognition"}).json()["results"][0]
    assert len(hits) == 1 and "NER" in hits[0]["excerpt"]


def test_highlight_selects_the_matching_line_on_the_original_page(client):
    pdf = lecture("", "Week 4\nNamed entity recognition\nTutorial timetable")
    note = upload(client, pdf).json()
    hit = lookup(client, {"topic": "NER"}).json()["results"][0][0]
    assert hit["page"] == 2 and hit["lines"] == "1"
    response = client.get(f"/notes/{note['id']}/pages/{hit['id']}", params={"lines": hit["lines"]})
    with pymupdf.open(stream=response.content, filetype="pdf") as out:
        page = out[0]
        area = pymupdf.Rect(page.first_annot.vertices[0], page.first_annot.vertices[-1])
        assert area.contains(page.search_for("Named entity recognition")[0].tl)
        assert not area.intersects(page.search_for("Tutorial timetable")[0])


def test_rejects_empty_query_and_oversized_pdf(client, monkeypatch):
    monkeypatch.setattr("notes.MAX_BYTES", 100)
    assert upload(client, lecture("Lecture slides")).status_code == 413
    assert lookup(client, {"topic": " "}).status_code == 400


def test_study_guide_prefers_matching_expression_and_preserves_line_numbers(client):
    pdf = lecture("PageRank is a graph algorithm.",
                  "PageRank example\nPR(C)\n= 0.15 + 0.85 * PR(A)\n= 0.32")
    assert upload(client, pdf).status_code == 201
    hits = lookup(client, {"topic": "Write an expression to update PageRank PR(C) from PR(A)."}).json()["results"][0]
    assert hits[0]["page"] == 2
    assert "PR(C)" in hits[0]["task"] and "0.85" in hits[0]["focus"]
    assert "PageRank" in hits[0]["keywords"]
    assert "2" in hits[0]["lines"].split(",")
    assert hits[0]["task"] != hits[1]["task"]


def test_footer_cleanup_preserves_marks_and_real_continuations():
    from trend_engine import clean_question_text

    body = "Compare these methods.\n[5 marks]"
    footer = "\n--- PAGE 4 ---\n© Maynooth University\nCS404\nPage 3 of 4\nJanuary 2026\n"
    assert clean_question_text(body + footer + "[25 marks]") == body
    assert clean_question_text(body + footer + "Calculate the total.\n[25 marks]").endswith("[25 marks]")
    assert clean_question_text("Write an essay.\n[25 marks]").endswith("[25 marks]")


def test_repeated_slide_title_alone_cannot_win(client):
    pdf = lecture("PageRank\nCourse timetable", "PageRank\nReading week",
                  "PageRank\nPageRank assigns an importance score to each linked node.")
    assert upload(client, pdf).status_code == 201
    hits = lookup(client, {"topic": "PageRank"}).json()["results"][0]
    assert [hit["page"] for hit in hits] == [3]
    assert hits[0]["lines"] == "1"
