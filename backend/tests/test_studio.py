from ranking import lexical, metrics
from tests.test_notes import lecture, upload


def test_search_metrics_and_phrase():
    scores = list(lexical("ocean currents", ["currents in the ocean", "ocean currents", "weather"], {"ocean", "currents"}))
    assert scores[1] > scores[0] > scores[2] == 0
    assert metrics(["a", "b"], {"b", "c"}) == (.2, .5, .5)
    assert metrics([], {"b"}) == (0, 0, 0)


def test_local_source_fallback(client, monkeypatch):
    import notes
    upload(client, lecture("Glaciers transport rock and sediment."), "GEO")
    upload(client, lecture("Glaciers in another course."), "OTHER")
    def offline(*args):
        raise ConnectionRefusedError()
    monkeypatch.setattr(notes.http.client.HTTPConnection, "request", offline)
    result = client.post("/notes/ask", json={"module":"GEO","queries":[{"topic":"Glaciers"}]}).json()
    assert "unavailable" in result["answer"]
    assert len(result["hits"]) == 1
    assert "sediment" in result["hits"][0]["excerpt"]
