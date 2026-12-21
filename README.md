# Exam Search

Exam Search is a local study workspace for past papers and lecture notes. Find related questions across years, see which topics recur in each question position, and build a timed mock exam from your own library.

[Run locally](#running-locally) · [Dashboard](#dashboard-and-dark-mode) · [Exam predictor](#exam-predictor) · [Search evaluation](#search-evaluation)

![Light dashboard for CS404 with page progress, revision priorities, mock exam controls and Ask my notes](docs/images/dashboard.jpg)

## Start here

After setting up the app, open [Exam Search](http://localhost:3000). On macOS, double-click **Start Exam Search.command** to run both services.

| Goal | Where to go |
| --- | --- |
| Find every Q3 from a module | **Question search** → choose the module and Q3 → leave the text blank |
| Compare topics year by year | **Exam trends** → pick a session and question → **Analyse trends** |
| Plan revision for a future paper | **Exam predictor** → choose a target year → **Predict topics** |
| Upload files and arrange lectures | **Module notes** → choose or add a module |
| Resume reading and save bookmarks | **Study centre** → open a lecture |

The screenshots show a local library with CS404 examples. The dashboard displays lecture filenames. Papers, notes, personal annotations and the database are excluded from Git. A new installation starts with an empty library.

## Dashboard and dark mode

Open [Dashboard](http://localhost:3000/#dashboard) from the sidebar. Modules come from your own notes and papers. Use the moon or sun beside **Exam Search** to switch between dark and light mode. The app starts with your system theme and remembers your choice, exam dates, selected module and practice ratings in this browser.

![Dark dashboard replaying the January 2026 CS404 forecast against the actual paper](docs/images/dashboard-dark.jpg)

The replay above checks one exam against five topic picks made from earlier papers. See [how forecasts are tested](#how-the-predictor-is-tested) for the limits of this comparison.

- Rate questions in Practice. The dashboard shows unfinished pages, questions to revisit and a daily reading target. After reviewing forecasts, expand **Topic readiness** to compare your ratings to forecast topics. Ratings measure self-assessment.
- Select a session and **Review past forecasts**. Choose a replay year to see the top picks made using earlier exams and open the actual paper. Replay requires recurring topics, three earlier exam years and a consecutive test year.
- **Generate mock** keeps subparts together and selects real past questions using the latest paper’s numbering. It favours unrated and weak questions, incorporating forecast estimates where available. Print to PDF using the browser. Check original diagrams, marks and instructions before timing yourself.
- Under a question, use **Find in my notes → Study side by side**. On phones the two panes stack.
- **Ask my notes** searches only the selected module. Optional local explanations use Ollama on port 11434 with an installed local model named `qwen3:8b`. Set `OLLAMA_MODEL` before launch to change it. With Ollama stopped the same feature shows matching excerpts. Verify citations against the linked pages. No paid API or account is required.

## Features

Use **Quick jump** (⌘ K or Ctrl K) to find a view or module. Use the arrow keys to browse results and Enter to open one. Browser Back and Forward move between sections and lectures. Each lecture remembers the last page you chose in this browser.

### Module notes and revision plans

1. Open **Module notes**, choose a module such as **CS404**, select files of any type and click **Upload notes**. Each file can be up to 50 MB. Drag the numbered handle, use the arrows or choose **Move to top**. The app saves the order per module and adds new lectures at the end.
2. Select **Find in my notes** under a question in Search, Trends or Practice, or expand a predicted topic and use the same button. The app searches only that module and shows the strongest page match first. Tick it when you finish, or choose **Show other matches** to compare more pages grouped by lecture. **View excerpt** reveals the source text with matching keywords highlighted. Click a page for a highlighted copy or **Full PDF** for the stored PDF.
3. In **Exam predictor**, choose the module, session, year and optionally a question number. Click **Predict topics**, then **Find study pages & build a revision plan**. Choose your study days and tick off topics as you go.

The whole-paper plan starts with the top three topics for each question. You can switch to the full topic ranking. The plan recommends one page per topic by default and gives extra priority to questions rated **Needs work** or **Retry later** in Practice. This changes study order without changing prediction percentages. Checklist progress and practice ratings are stored in the current browser.

Page numbers count from the first PDF page, including cover sheets and blank pages. Matches use semantic similarity and shared terms, so check the excerpts for relevance. Scans may require English OCR. Notes are stored under `storage/notes/` with their index in `papers.db`. Removing a note deletes the app's copy and its index. The file you selected stays on your computer.

### Study centre

Open **Study** beside a lecture or browse **Study centre** in the same saved order. Read one page at a time, click the page to zoom or open the PDF. Search the lecture and your personal notes, then use the arrows to move between matching pages. Bookmark pages, save personal notes, mark pages studied or export the filtered text. Progress is stored in the local database.

PDF uploads preserve the source layout. New uploads keep the original file. Word (.docx), PowerPoint (.pptx), Excel (.xlsx, .xls, .xlsb, .xlsm), OpenDocument, CSV, TSV, text and common images can produce reading copies. Spreadsheets show saved values from visible sheets. Other files and failed conversions are download-only in Module notes. Upload a PDF for diagrams, equations or exact pagination. Always check the source when text extraction misses details.

### Exam paper upload

Upload exam papers with:

- Module
- Year
- Exam session
- PDF or convertible document with numbered questions

Exam Search automatically extracts and parses main questions and subquestions from the uploaded paper.

The parser supports multiple exam-paper formats rather than relying on one fixed question structure.

### Semantic Exam Search

Search past exam questions using natural language.

![Question search workspace with module, year, exam and question number filters above the module library](docs/images/current-search.jpg)

Search combines:

- Sentence-transformer embeddings
- Cosine similarity
- Keyword overlap
- Module, year, and exam filters

This allows a query to find relevant questions even when the wording differs from the original exam question.

To focus on a position in the paper, select a module and a question number such as **CS404 → Q3**. Search within that position by entering a concept, or leave the query blank to browse every indexed Q3 subpart by exam year.

### Recurring Topic Analysis

Exam Search groups semantically related questions from different exam years to identify topics that appear repeatedly.

Select a question number to see what that position covered in each year and exam session, including topics that appeared once. Each topic links to a matching question in the original PDF. Open a topic in the trends list to see which positions it occupied across past papers.

For each recurring topic, the application displays:

- Topic name
- Number of matching questions
- Number of years in which the topic appeared
- Years of appearance
- Topic cohesion
- Questions associated with the topic

### Topic Frequency Dashboard

The heatmap shows how many question parts covered each topic in each year. Select a count to inspect those questions. In this example, Named Entity Recognition appeared in CS404 Q3 in all five January papers from 2022 to 2026.

![CS404 Q3 heatmap comparing topic counts across the January exams from 2022 to 2026](docs/images/cs404-q3-trends.jpg)

### Similar Past Questions

Exam Search compares questions across different exam years to identify strongly similar questions.

This can highlight questions that may have been repeated or substantially reworded.

The feature uses semantic similarity rather than exact text matching, allowing it to detect questions that test the same concept using different wording.

### Source Paper Navigation

Search results, trend results, and similar-question matches link to the original PDF or a generated PDF for converted papers. Download the original non-PDF file from **Past papers**.

Where page information is available, the application opens the source paper at the relevant page.

### Practice and Timed Mocks

Practise questions from a selected paper, rate how well you answered, and revisit questions in the revision queue. Start a timed mock using the same past paper selection.

### Exam Predictor

![CS404 January 2027 forecast showing three topic estimates for each of Q1 to Q4 and historical match counts](docs/images/cs404-january-2027.jpg)

*The [Exam Predictor](#exam-predictor) uses 18 earlier January papers to suggest topics for each question in CS404's January 2027 exam. The layout follows the 2026 paper and may change.*

Choose a module, exam session, and target year to see topic estimates based on earlier papers from that session. Each estimate shows the years in which the topic appeared. The predictor needs at least three earlier years of papers from the selected session to show estimates.

Select **All questions** to see a possible paper layout based on the latest indexed exam, with up to three topics per question, followed by a whole-paper ranking. Open a question card or select a question number before choosing **Predict topics**. For example, CS404 January Q3 uses only Q3 subparts from earlier January papers.

![CS404 January 2027 Q3 forecast with historical performance and top estimates for Named Entity Recognition, WordNet and Tokenisation](docs/images/cs404-q3-predictions.jpg)

Both Trends and Predictor support the last 3, 5 or 10 available exam years and inclusive custom ranges. The predictor always excludes the target year and later exams.

#### How the predictor is tested

The predictor compares 14 approaches covering historical and recent frequencies, three- and five-exam windows, cycles, recent shifts, exponential decay and smoothing, Markov transitions, two-year rotations, gaps between appearances, regularised logistic regression and two blends. It starts with smoothed frequency, giving the last five years extra weight for question-specific predictions. After three historical tests it uses a blend weighted by past probability errors. After five tests an individual method can take over if it beats the blend on both matches and probability error.

Open **Compare methods and review past predictions** to see the results. Each [rolling forecast](https://otexts.com/fpp3/tscv.html) rebuilds the topics and chooses a method using only earlier exams. Testing starts after three indexed years and skips years without a paper in the immediately preceding year. Each held-out question part can match at most one earlier topic by name or semantic similarity.

- **Hits** count how many of the top five picks appeared each year, or fewer if there were fewer candidates. Question cards report the same measure for their top three picks.
- **[Brier score](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.brier_score_loss.html)** measures average squared probability error across all candidate topics. Lower scores are better.

Topic matches are automatic and can be wrong. The estimates help prioritise revision. They cannot anticipate new syllabus material, guarantee the paper layout or predict exact wording.

### Multi-Module Support

The application is not hardcoded for a particular university module.

Modules, years, and exam sessions are derived dynamically from uploaded papers, allowing the same system to analyse different subjects.

## Tech Stack

### Backend

- Python
- FastAPI
- SQLite
- Sentence Transformers
- NumPy
- PDF text extraction

### Frontend

- Next.js
- React
- TypeScript
- Tailwind CSS

## Architecture

![Exam Search architecture](docs/images/architecture.png)

Exam Search separates the user interface, API layer, document-processing pipeline, semantic search, analysis engine, and persistent storage.

The Next.js frontend communicates with the FastAPI backend through REST API requests. The backend handles PDF ingestion, question parsing, embedding generation, semantic search, recurring-topic analysis, and similar-question detection.

SQLite provides persistent storage for extracted questions, exam metadata, page locations, and vector embeddings.

## How It Works

When a paper is uploaded:

1. The app stores the original locally and creates a PDF reading copy when needed.
2. Text is extracted from the document.
3. Main questions and subquestions are detected.
4. Each subquestion is converted into a semantic embedding.
5. Questions, metadata, page numbers, and embeddings are stored in SQLite.

Stored embeddings are reused for search and analysis rather than being regenerated for every request.

### Search Flow

When a user searches for a question:

1. The search query is converted into an embedding.
2. Questions are restricted to the selected module and optional year/exam filters.
3. Cosine similarity is calculated between the query and stored question embeddings.
4. Keyword overlap is calculated between the query and each candidate question.
5. BM25 and exact phrase matches contribute to the hybrid relevance score.
6. Results are ranked and returned to the frontend.
7. Users can navigate from a result back to its original exam paper.

### Analysis Flow

For historical analysis:

1. Stored question embeddings are loaded for the selected module.
2. Semantically related questions are grouped into recurring topics.
3. Topics appearing across multiple years are identified.
4. Topic frequency is calculated across exam years.
5. Question pairs from different years are compared to identify strongly similar or potentially reworded questions.
6. Results are presented through the Trends dashboard.

## Search Ranking

For text queries, the default ranking combines three signals within the filtered module, year, session and question position.

| Signal | Weight |
| --- | ---: |
| Semantic similarity between embeddings | 60% |
| Query keyword overlap | 15% |
| Normalised BM25 score with an exact phrase bonus | 25% |

The original ranking uses 80% semantic similarity and 20% keyword overlap. Browsing a question number without entering text returns questions by year.

## Search evaluation

The default ranking combines semantic similarity, overlap, BM25 and phrase matching. Send `"ranking": "original"` to the search endpoint for the previous scoring method. To evaluate locally, create a private JSON array of records containing `module`, `query` and `relevant` (an array of manually judged subquestion IDs from that module). From backend run `.venv/bin/python evaluate.py /path/to/labels.json` for mean precision at 5, recall at 10 and reciprocal rank at 10. Use complete relevance labels and independent queries before drawing conclusions.

## Topic Detection

Recurring topics are detected by clustering questions using their stored semantic embeddings.

Questions are compared against topic centroids using cosine similarity.

A topic must contain questions from multiple exam years before it is considered a recurring historical topic.

Topic labels are generated automatically from recurring phrases and technical terms found within the clustered questions.

## Similar Question Detection

Similar Past Questions uses a stricter semantic comparison than topic clustering.

Every unique pair of questions from different years is compared using cosine similarity.

This distinguishes between:

```text
Recurring topic:
"These questions discuss the same general concept."

Similar past question:
"These questions are strongly similar and may be reworded versions of one another."
```

This feature identifies possible repeated questions without assuming that semantic similarity proves an exam question was intentionally reused.

## Project Structure

```text
exam-search/
├── backend/
│   ├── main.py
│   ├── documents.py
│   ├── study.py
│   ├── notes.py
│   ├── forecast_engine.py
│   ├── pdf_parser.py
│   ├── question_parser.py
│   ├── ranking.py
│   ├── evaluate.py
│   ├── search_engine.py
│   ├── trend_engine.py
│   └── requirements.txt
│
├── frontend/
│   └── app/
│       ├── studio.tsx
│       ├── workspace-tools.tsx
│       ├── study-centre.tsx
│       ├── study-notes.tsx
│       ├── revision-plan.tsx
│       └── page.tsx
│
├── docs/
│   └── images/
│       ├── architecture.png
│       ├── cs404-january-2027.jpg
│       ├── cs404-q3-predictions.jpg
│       ├── cs404-q3-trends.jpg
│       ├── current-search.jpg
│       ├── dashboard.jpg
│       └── dashboard-dark.jpg
│
├── compose.yaml
├── verify.sh
├── storage/
├── papers.db
└── README.md
```

## Running Locally

### Backend

From the project root:

```bash
cd backend
```

Create a virtual environment if one does not already exist:

```bash
python3 -m venv .venv
```

Activate it:

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

For scanned or outlined exam pages, enable English OCR. On macOS with Homebrew, run:

```bash
brew install tesseract
export TESSDATA_PREFIX="$(brew --prefix tesseract)/share/tessdata"
```

On other hosts, set `TESSDATA_PREFIX` to the directory containing `eng.traineddata`. Text-based papers can be uploaded without OCR.

Start the FastAPI server:

```bash
python -m uvicorn main:app --reload
```

The backend runs at:

```text
http://127.0.0.1:8000
```

FastAPI API documentation is available at:

```text
http://127.0.0.1:8000/docs
```

### Frontend

Open another terminal:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Start the Next.js development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

To use Exam Search from another device on your local network, open the
frontend using the host computer's LAN address and port 3000. The frontend
forwards requests to the backend at `http://127.0.0.1:8000` by default.
Set `API_URL` in `frontend/.env.local` and restart the frontend if the backend
uses a different address.

### Start both services on macOS

After installing both sets of dependencies using the steps above, stop any
manually started servers. Double-click `Start Exam Search.command` in Finder
or run this from the project directory:

```bash
./"Start Exam Search.command"
```

Open http://localhost:3000 once the servers are ready. Keep the Terminal window
open while using Exam Search and press Ctrl+C to stop both services.

## Alternative local setup

With Docker running, stop the Mac launcher and run `docker compose up --build` at the repository root. Open http://localhost:3000. Use `docker compose down` to stop. Docker uses separate named volumes for the library and model cache. Keep using the Mac launcher for your existing library. Container access to host Ollama depends on Docker networking. The initial dependency and embedding model downloads require internet access.

Run `./verify.sh` with Python, Node and Docker Compose installed to run tests, lint, production build and Compose validation. The optional GitHub Actions workflow runs only on manual dispatch with a self-hosted runner. Use only a trusted checkout on an isolated runner. No hosted deployment is configured.

## Run the checks

From the repository root with both sets of dependencies installed, run the following commands. The backend tests use temporary storage.

```bash
(cd backend && .venv/bin/python -m pip install pytest httpx && .venv/bin/python -m pytest -q)
(cd frontend && npm run lint && npm run build -- --webpack)
```

## Disclaimer

Exam Search analyses historical exam papers and semantic similarity between questions.

Recurring topics and similar-question matches are intended as study and analysis tools. They should not be interpreted as predictions of future exam questions.
