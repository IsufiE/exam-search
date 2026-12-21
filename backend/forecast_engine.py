import re
from collections import Counter

import numpy as np

from trend_engine import analyse_topics, canonical_topic


QUESTION_STYLES = {
    "Calculate or derive": r"calculate|compute|estimate|derive|solve",
    "Explain or describe": r"explain|describe|outline|discuss",
    "Compare methods": r"compare|contrast|distinguish",
    "Define or identify": r"define|identify|name|list|state",
    "Interpret results": r"interpret|analyse|analyze",
    "Draw or design": r"draw|sketch|design|illustrate",
}
STYLE_PATTERN = re.compile(
    r"\b(" + "|".join(QUESTION_STYLES.values()) + r")\b", re.IGNORECASE
)


def recurring_styles(questions):
    years_by_style = {style: set() for style in QUESTION_STYLES}
    for question in questions:
        match = STYLE_PATTERN.search(question["text"])
        if match:
            for style, verbs in QUESTION_STYLES.items():
                if match.group().lower() in verbs.split("|"):
                    years_by_style[style].add(question["year"])
                    break
    return [
        {"label": style, "years": sorted(years)}
        for style, years in years_by_style.items()
        if len(years) >= 2
    ]


def topic_signals(topic, years, target_year):
    seen = sorted(set(topic["years"]))
    history = set(years)
    gaps = [later - earlier for earlier, later in zip(seen, seen[1:])]
    # A missing paper inside the pattern cannot establish an absence.
    cycle = (
        gaps[0]
        if len(gaps) >= 2
        and len(set(gaps)) == 1
        and gaps[0] > 1
        and all(year in history for year in range(seen[0], seen[-1] + 1))
        else None
    )
    cycle_due = (
        cycle is not None
        and target_year - seen[-1] == cycle
        and all(year in history for year in range(seen[-1] + 1, target_year))
    )

    recent, earlier = years[-2:], years[:-2]
    shift = 0
    if len(earlier) >= 2:
        recent_count = len(set(recent).intersection(seen))
        earlier_rate = len(set(earlier).intersection(seen)) / len(earlier)
        if recent_count == 2 and earlier_rate <= 0.5:
            shift = 1
        elif recent_count == 0 and earlier_rate >= 0.5:
            shift = -1
    return cycle, cycle_due, shift


# The order also determines the order in the comparison table.
METHODS = {
    "frequency": "Historical frequency",
    "recent": "Double weight on last five",
    "cycle": "Regular cycle",
    "shift": "Recent shift",
    "short": "Three-exam window",
    "medium": "Five-exam window",
    "decay": "Exponential decay",
    "smoothing": "Exponential smoothing",
    "transition": "Markov transition",
    "alternate": "Two-year rotation",
    "gap": "Time since last appearance",
    "logistic": "Regularised logistic regression",
    "average": "Equal blend",
}
MIN_FOLDS = 3
TOP_K = 5
OUTLINE_SIZE = 3


def topic_probabilities(topic, years, target_year, weight_recent):
    """Estimate a binary event per indexed exam year, regardless of subpart count."""
    seen = set(topic["years"])
    history = [int(year in seen) for year in years]
    frequency = (sum(history) + 1) / (len(years) + 2)
    recent = history[-5:]
    weighted = (sum(history) + sum(recent) + 1) / (len(history) + len(recent) + 2)
    base = weighted if weight_recent else frequency
    cycle, due, shift = topic_signals(topic, years, target_year)

    # Shrink conditional estimates towards the full history when evidence is sparse.
    def conditional(observations):
        return (sum(observations) + 2 * frequency) / (len(observations) + 2)

    outcomes = dict(zip(years, history))
    previous = outcomes.get(target_year - 1)
    transitions = [
        outcomes[year] for year in years
        if previous is not None and outcomes.get(year - 1) == previous
    ]
    parity = [outcomes[year] for year in years if (target_year - year) % 2 == 0]

    gaps = {}
    last = None
    for year in years:
        if year - 1 not in outcomes:
            last = None
        if last is not None:
            gaps.setdefault(year - last, []).append(outcomes[year])
        if outcomes[year]:
            last = year
    same_gap = gaps.get(target_year - last, []) if last and previous is not None else []

    # Weight by calendar age for decay and by observation order for smoothing.
    weights = [0.5 ** ((target_year - year - 1) / 2) for year in years]
    decay = (sum(w * y for w, y in zip(weights, history)) + 1) / (sum(weights) + 2)
    smoothed = 0.5
    for outcome in history:
        smoothed = 0.65 * smoothed + 0.35 * outcome

    scores = {
        "frequency": frequency,
        "recent": weighted,
        "cycle": min(0.99, base + 0.15 * due),
        "shift": max(0.01, min(0.99, base + 0.15 * shift)),
        "short": conditional(history[-3:]),
        "medium": conditional(recent),
        "decay": decay,
        "smoothing": smoothed,
        "transition": conditional(transitions),
        "alternate": conditional(parity),
        "gap": conditional(same_gap),
    }
    features = [
        frequency, decay, smoothed, scores["short"], scores["transition"],
        scores["gap"], scores["alternate"], int(due), shift,
        min(1, (target_year - max(seen)) / 5),
    ]
    return scores, features, (cycle, due, shift)


def fit_logistic(features, labels):
    """Fit one small ridge model across topics from completed forecast years."""
    if len(labels) < 20 or len(set(labels)) < 2:
        return None
    x = np.asarray(features)
    design = np.column_stack((np.ones(len(x)), x))
    coefficients = np.zeros(design.shape[1])
    penalty = np.eye(design.shape[1])
    penalty[0, 0] = 0
    for _ in range(12):
        prob = sigmoid(design @ coefficients)
        gradient = design.T @ (prob - labels) + penalty @ coefficients
        curvature = design.T @ (design * (prob * (1 - prob))[:, None]) + penalty
        step = np.linalg.solve(curvature, gradient)
        coefficients -= step
        if np.linalg.norm(step) < 1e-6:
            break
    return coefficients


def sigmoid(value):
    return 1 / (1 + np.exp(-np.clip(value, -25, 25)))


def predict_rows(topics, years, target, weight_recent, training, labels, losses, folds):
    model = fit_logistic(training, labels)
    baseline = "recent" if weight_recent else "frequency"
    # Exponential weights use only completed years. Cap the influence of a
    # large paper so a single unusual exam cannot dominate the model mix.
    best_loss = min(losses[key] for key in METHODS)
    weights = {key: np.exp(best_loss - losses[key]) for key in METHODS}
    rows = []
    for topic in topics:
        scores, features, signals = topic_probabilities(topic, years, target, weight_recent)
        scores["logistic"] = scores[baseline]
        if model is not None:
            scores["logistic"] = float(sigmoid(model[0] + model[1:] @ features))
        scores["average"] = sum(scores.values()) / len(scores)
        scores["blend"] = (
            float(sum(weights[key] * scores[key] for key in METHODS) / sum(weights.values()))
            if folds >= MIN_FOLDS else scores[baseline]
        )
        rows.append((topic, scores, features, signals))
    return rows


def matched_topics(topics, held_out, embeddings, threshold):
    """Assign each unseen question part to at most one earlier topic."""
    examples = [
        (topic["id"], embeddings[example["id"]])
        for topic in topics for example in topic["questions"]
    ]
    if not examples:
        return set()
    known_names = {topic["topic"]: topic["id"] for topic in topics}
    vectors = np.asarray([vector for _, vector in examples], dtype=float)
    queries = np.asarray([question["embedding"] for question in held_out])
    similarities = queries @ vectors.T
    norms = np.outer(np.linalg.norm(queries, axis=1), np.linalg.norm(vectors, axis=1))
    similarities /= np.maximum(norms, 1e-12)
    appeared = set()
    for question, scores in zip(held_out, similarities):
        name = canonical_topic([question])
        if name in known_names:
            appeared.add(known_names[name])
            continue
        best = int(scores.argmax())
        if scores[best] >= threshold:
            appeared.add(examples[best][0])
    return appeared


def top_ids(rows, method):
    ordered = sorted(rows, key=lambda row: (-round(row[1][method], 4), -row[0]["question_count"]))
    return [row[0]["id"] for row in ordered[:TOP_K]]


def choose_method(results, hits, errors, baseline):
    """Use a single alternative only when it beats the blend on both measures."""
    if len(results) < MIN_FOLDS:
        return baseline
    if len(results) < 5:
        return "blend"
    better = [
        key for key in METHODS
        if hits[key] > hits["blend"] and errors[key] < errors["blend"]
    ]
    return min(better, key=lambda key: (-hits[key], errors[key]), default="blend")


def forecast_topics(questions, topics, target_year, minimum_years, similarity_threshold, weight_recent=False):
    years = sorted({question["year"] for question in questions})
    by_year = {year: [] for year in years}
    for question in questions:
        by_year[question["year"]].append(question)
    embeddings = {question["id"]: question["embedding"] for question in questions}
    methods = [*METHODS, "blend", "previous", "automatic"]
    losses = Counter()
    hits = Counter()
    squared_errors = Counter()
    training, labels, results = [], [], []
    baseline = "recent" if weight_recent else "frequency"
    slots = 0

    for index, held_out in enumerate(years[3:], start=3):
        earlier = years[:index]
        # Score one-year-ahead forecasts only. A missing paper isn't a miss.
        if held_out != earlier[-1] + 1:
            continue
        # Preserve the order used by a live request, including ties when
        # the clustering algorithm sorts questions by text length.
        candidates = analyse_topics(
            [question for question in questions if question["year"] < held_out],
            minimum_years=minimum_years, similarity_threshold=similarity_threshold,
            include_single_questions=weight_recent,
        )
        if not candidates:
            continue
        rows = predict_rows(candidates, earlier, held_out, weight_recent,
                            training, labels, losses, len(results))
        # Replay the old selection rule without letting it see this exam.
        previous = max((baseline, "cycle", "shift"), key=hits.__getitem__) if len(results) >= MIN_FOLDS else baseline
        automatic = choose_method(results, hits, squared_errors, baseline)
        appeared = matched_topics(candidates, by_year[held_out], embeddings, similarity_threshold)
        year_hits = {}
        for method in methods:
            key = {"previous": previous, "automatic": automatic}.get(method, method)
            year_hits[method] = len(appeared.intersection(top_ids(rows, key)))
            hits[method] += year_hits[method]
            error = sum((scores[key] - int(topic["id"] in appeared)) ** 2
                        for topic, scores, _, _ in rows)
            squared_errors[method] += error
            losses[method] += error * min(1, 10 / len(rows))
        for topic, _, features, _ in rows:
            training.append(features)
            labels.append(int(topic["id"] in appeared))
        size = min(TOP_K, len(rows))
        slots += size
        names = {topic["id"]: topic["topic"] for topic in candidates}
        results.append({
            "year": held_out,
            "hits": year_hits["automatic"],
            "total": size,
            "previous_hits": year_hits["previous"],
            "picks": [
                {"topic": names[key], "matched": key in appeared}
                for key in top_ids(rows, automatic)
            ],
        })

    rows = predict_rows(topics, years, target_year, weight_recent, training, labels, losses, len(results))
    chosen = choose_method(results, hits, squared_errors, baseline)
    ranked = []
    for topic, scores, _, (cycle, due, shift) in rows:
        ranked.append({
            **topic, "estimate": round(scores[chosen], 4),
            "cycle_years": cycle, "cycle_due": due, "recent_shift": shift,
        })
    ranked.sort(key=lambda topic: (-topic["estimate"], -topic["question_count"]))
    recent_years = years[-4:]
    consecutive = len(recent_years) == 4 and recent_years[-1] - recent_years[0] == 3
    for topic in ranked:
        topic["styles"] = recurring_styles(topic["questions"])
        topic["alternates_with"] = None
        if consecutive:
            present = set(recent_years).intersection(topic["years"])
            odd_positions = set(recent_years[::2])
            even_positions = set(recent_years[1::2])
            if present in (odd_positions, even_positions):
                opposite = set(recent_years) - present
                topic["alternates_with"] = next(
                    (other["topic"] for other in ranked
                     if other["id"] != topic["id"]
                     and set(recent_years).intersection(other["years"]) == opposite),
                    None,
                )

    names = {"automatic": "Automatic selection", "blend": "Adaptive blend", "previous": "Previous ranking", **METHODS}
    comparison = [
        {
            "name": label, "hits": hits[key],
            "brier": round(squared_errors[key] / len(labels), 4) if labels else None,
        }
        for key, label in names.items()
    ]
    return ranked, {
        "method": chosen,
        "method_name": names[chosen],
        "exams_tested": len(results),
        "topics_tested": slots,
        "baseline_hits": hits[baseline],
        "selected_hits": hits["automatic"],
        "previous_hits": hits["previous"],
        "comparison": comparison,
        "years": results,
    }


def forecast_paper(questions, target_year, minimum_years, similarity_threshold):
    """Use the latest indexed layout and learn every position independently."""
    latest = max(question["year"] for question in questions)
    positions = {}
    for question in questions:
        number = question["question_number"].partition("(")[0].strip()
        positions.setdefault(number, []).append(question)

    outline = []
    for number, parts in positions.items():
        years = {part["year"] for part in parts}
        if latest not in years:
            continue
        ranked, tested_picks = [], []
        if len(years) >= 3:
            candidates = analyse_topics(
                parts, minimum_years=minimum_years, similarity_threshold=similarity_threshold,
                include_single_questions=True,
            )
            if candidates:
                ranked, review = forecast_topics(
                    parts, candidates, target_year, minimum_years, similarity_threshold,
                    weight_recent=True,
                )
                tested_picks = [
                    pick for result in review["years"]
                    for pick in result["picks"][:OUTLINE_SIZE]
                ]
        outline.append({
            "number": number,
            "years": len(years),
            "tested": len(tested_picks),
            "matched": sum(pick["matched"] for pick in tested_picks),
            "topics": [
                {
                    "topic": topic["topic"], "estimate": topic["estimate"],
                    "question_ids": [question["id"] for question in topic["questions"]],
                }
                for topic in ranked[:OUTLINE_SIZE]
            ],
        })
    return outline
