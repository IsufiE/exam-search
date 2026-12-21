"""Compare the two rankings on manually labelled local queries."""
import json
import sys
from statistics import mean
from pathlib import Path
from main import SearchRequest, search_questions, get_database
from ranking import metrics

if __name__ == "__main__":
    cases = json.loads(Path(sys.argv[1]).read_text())
    if not cases:
        raise ValueError("Supply at least one labelled query")
    for mode in ("original", "hybrid"):
        scores = []
        for case in cases:
            relevant = set(case["relevant"])
            request = SearchRequest(query=case["query"], module=case["module"], ranking=mode)
            with get_database() as db:
                valid = {row[0] for row in db.execute("""SELECT s.id FROM sub_questions s
                    JOIN main_questions m ON s.main_question_id=m.id
                    JOIN papers p ON m.paper_id=p.id WHERE p.module=?""", (request.module.upper(),))}
            if not relevant or not relevant <= valid or not request.query.strip():
                raise ValueError("Check module, query and relevant subquestion IDs")
            scores.append(metrics([q["id"] for q in search_questions(request)], relevant))
        print(mode, len(scores), "queries: P@5, R@10, MRR@10", [round(mean(v), 4) for v in zip(*scores)])
