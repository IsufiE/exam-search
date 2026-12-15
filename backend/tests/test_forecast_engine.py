from forecast_engine import forecast_topics, recurring_styles, topic_signals


def test_regular_cycle_requires_coverage_and_checks_target_year():
    topic = {"years": [2018, 2021, 2024]}
    years = list(range(2018, 2027))
    assert topic_signals(topic, years, 2027)[:2] == (3, True)
    assert topic_signals(topic, [year for year in years if year != 2020], 2027)[:2] == (None, False)
    assert topic_signals(topic, years, 2028)[:2] == (3, False)


def test_style_and_recent_shift_use_distinct_years():
    questions = [
        {"year": 2024, "text": "Calculate focal length"},
        {"year": 2025, "text": "Compute the focal length"},
        {"year": 2025, "text": "Explain the result"},
    ]
    assert recurring_styles(questions) == [
        {"label": "Calculate or derive", "years": [2024, 2025]},
    ]
    assert topic_signals({"years": [2024, 2025]}, [2022, 2023, 2024, 2025], 2026)[2] == 1


def test_alternation_is_descriptive_with_too_few_backtests(monkeypatch):
    monkeypatch.setattr("forecast_engine.analyse_topics", lambda *args, **kwargs: [])
    questions = [{"year": year, "id": str(year), "embedding": [1, 0]} for year in range(2020, 2024)]
    topics = [
        {"id": "a", "topic": "Cameras", "years": [2020, 2022], "question_count": 2, "questions": []},
        {"id": "b", "topic": "Filters", "years": [2021, 2023], "question_count": 2, "questions": []},
    ]
    ranked, backtest = forecast_topics(questions, topics, 2024, 2, 0.62)
    assert backtest["method"] == "frequency"
    assert [topic["alternates_with"] for topic in ranked] == ["Filters", "Cameras"]


def test_recent_appearances_rank_above_equally_frequent_older_ones():
    from forecast_engine import topic_probabilities

    topics = [
        {"topic": "Old", "years": [2017, 2018], "question_count": 2},
        {"topic": "Recent", "years": [2024, 2025], "question_count": 2},
    ]
    old, recent = [
        topic_probabilities(topic, list(range(2017, 2026)), 2026, True)[0]
        for topic in topics
    ]
    assert recent["frequency"] == old["frequency"]
    assert recent["recent"] > old["recent"]
    assert recent["decay"] > old["decay"]


def test_topic_names_use_recognisable_concepts():
    from trend_engine import canonical_topic

    for text, expected in [
        ("Illustrate your answer using WordNet.", "WordNet"),
        ("How do tokenizers differ?", "Tokenisation"),
        ("Describe part-of-speech tagging.", "Part-of-Speech Tagging"),
        ("Explain NER.", "Named Entity Recognition"),
        ("Find the next move with MiniMax.", "Minimax Algorithm"),
    ]:
        assert canonical_topic([{"text": text}]) == expected


def test_one_part_cannot_validate_multiple_similar_topics():
    from forecast_engine import matched_topics

    candidates = [
        {"id": "a", "topic": "First", "questions": [{"id": "old1"}]},
        {"id": "b", "topic": "Second", "questions": [{"id": "old2"}]},
    ]
    held_out = [{"text": "Test", "embedding": [1, 0]}]
    vectors = {"old1": [0.9, 0.1], "old2": [1, 0]}
    assert matched_topics(candidates, held_out, vectors, 0.62) == {"b"}


def sample_part(year, number, concept):
    return {
        "id": f"{year}-{number}-{concept}", "paper_id": str(year),
        "year": year, "exam": "January", "question_number": f"{number}(a)",
        "text": ["Explain tokenisation.", "Discuss WordNet.", "Explain PageRank."][concept],
        "page_number": number, "embedding": [int(i == concept) for i in range(3)],
    }


def test_earlier_predictions_stay_fixed_when_new_exam_is_added():
    from trend_engine import analyse_topics

    def run(parts, target):
        return forecast_topics(parts, analyse_topics(parts), target, 2, 0.62)

    years = [2010, 2011, 2012, 2014, *range(2015, 2026)]
    parts = [sample_part(year, concept + 1, concept) for year in years
             for concept in range(3) if concept == 0 or (year + concept) % 3]
    ranking, before = run(parts, 2026)
    _, after = run(parts + [sample_part(2026, 1, 0)], 2027)
    assert before["years"] == after["years"][:-1]
    assert 2014 not in [row["year"] for row in before["years"]]
    latest = after["years"][-1]
    assert [pick["topic"] for pick in latest["picks"]] == [row["topic"] for row in ranking[:5]]
    assert latest["hits"] == 1
    assert all(0 <= row["brier"] <= 1 for row in after["comparison"])
    assert after["selected_hits"] == sum(row["hits"] for row in after["years"])


def test_paper_outline_keeps_question_histories_separate():
    from forecast_engine import forecast_paper

    parts = [sample_part(year, number, number - 1) for year in range(2022, 2027)
             for number in (1, 2)]
    parts.extend([sample_part(2022, 4, 2), sample_part(2026, 3, 2)])
    outline = forecast_paper(parts, 2027, 2, 0.62)
    assert [row["number"] for row in outline] == ["1", "2", "3"]
    assert outline[0]["topics"][0]["topic"] == "Tokenisation"
    assert outline[1]["topics"][0]["topic"] == "WordNet"
    assert outline[2]["topics"] == []
    assert outline[0]["matched"] == outline[0]["tested"] == 2
    assert outline[2]["tested"] == 0
