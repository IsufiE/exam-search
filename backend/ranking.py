"""BM25 on the filtered module corpus, with bounded lexical scores."""
from collections import Counter
from math import log1p
import re


def lexical(query, documents, terms):
    tokens = [Counter(re.findall(r"[^\W_]+", text.casefold())) for text in documents]
    keys = set(re.findall(r"[^\W_]+", " ".join(terms).casefold()))
    n = len(tokens)
    average = sum(sum(t.values()) for t in tokens) / max(n, 1) or 1
    df = Counter(word for t in tokens for word in keys.intersection(t))
    weights = {k: log1p((n - df[k] + .5)/(df[k] + .5)) for k in keys}
    total = sum(weights.values()) or 1
    phrase = " ".join(query.casefold().split())
    for text, counts in zip(documents, tokens):
        norm = 1.2 * (.25 + .75 * sum(counts.values()) / average)
        score = sum(w * counts[k] * 2.2 / (counts[k] + norm) for k, w in weights.items())
        exact = len(phrase) >= 3 and phrase in " ".join(text.casefold().split())
        yield min(1., score / total * .8 + .2 * exact)


def metrics(ids, relevant):
    positions = [i for i, key in enumerate(ids[:10], 1) if key in relevant]
    return (sum(i <= 5 for i in positions)/5, len(positions)/len(relevant),
            1/positions[0] if positions else 0.)
