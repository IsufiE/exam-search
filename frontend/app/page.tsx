"use client";

import {
  addYearBounds, allYears, selectStyle, TopicHeatmap, YearFilter,
  type TrendQuestion, type TrendResponse, type TrendTopic,
} from "./analysis-controls";
import {
  LayoutDashboard, ArrowRight, ArrowUpRight, BookOpen, ChartNoAxesCombined, ChevronRight,
  FileStack, FileUp, Folder, GraduationCap, Library, Menu, Plus, Search,
  Sparkles, X, RotateCcw, NotebookText, BookOpenCheck,
} from "lucide-react";
import { ForecastReview, PaperOutline, type Backtest, type PaperSection } from "./forecast-review";
import { FindNotes, NotesLibrary } from "./study-notes";
import { QuickJump, ModuleFolder } from "./workspace-tools";
import Studio, {Theme} from "./studio";
import StudyCentre from "./study-centre";
import RevisionPlan from "./revision-plan";
import Practice, { type PracticeQuestion } from "./practice";

import { useCallback, useEffect, useMemo, useState } from "react";

type Paper = {
  id: string;
  module: string;
  year: number;
  exam: string;
  original_filename: string;
  question_numbers?: string[];
};

type SearchResult = {
  id: string;
  paper_id: string;
  module: string;
  year: number;
  exam: string;
  question_number: string;
  page_number: number | null;
  text: string;
  score: number;
};

type SimilarQuestion = {
  id: string;
  paper_id: string;
  module: string;
  year: number;
  exam: string;
  question_number: string;
  page_number: number | null;
  text: string;
};

type SimilarQuestionMatch = {
  id: string;
  similarity: number;
  question: SimilarQuestion;
  similar_question: SimilarQuestion;
};

type SimilarQuestionsResponse = {
  module: string;
  years: number[];
  questions_analysed: number;
  comparisons: number;
  similarity_threshold: number;
  different_years_only: boolean;
  match_count: number;
  matches: SimilarQuestionMatch[];
};

type MainView = "dashboard" | "study" | "notes" | "practice" | "search" | "trends" | "predictor" | "library" | "upload";

type PredictionResult = Omit<TrendResponse, "topics"> & {
  topics: (TrendTopic & {
    estimate: number;
    cycle_years: number | null;
    cycle_due: boolean;
    alternates_with: string | null;
    recent_shift: number;
    styles: { label: string; years: number[] }[];
  })[];
  backtest: Backtest;
  outline?: PaperSection[];
};

const views = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["search", "Question search", Search],
  ["trends", "Exam trends", ChartNoAxesCombined],
  ["predictor", "Exam predictor", Sparkles],
  ["study", "Study centre", BookOpenCheck],
  ["practice", "Practice", GraduationCap],
  ["library", "Past papers", Library],
  ["notes", "Module notes", NotebookText],
  ["upload", "Add a paper", FileUp],
] as const;

const API = "/api";
const batchSize = 15;

const uploadYears = Array.from(
  { length: new Date().getFullYear() - 1998 },
  (_, index) => new Date().getFullYear() + 1 - index
);

const uploadExams = [
  "January",
  "May",
  "Repeat",
];

function mainQuestionNumber(number: string) {
  return number.split("(", 1)[0].trim();
}

function questionNumbers(papers: Paper[], module: string) {
  return [...new Set(papers.filter((paper) => paper.module === module)
    .flatMap((paper) => paper.question_numbers ?? []))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function QuestionNumberSelect({ numbers, value, onChange, disabled }: {
  numbers: string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      Question number
      <select value={value} onChange={(event) => onChange(event.target.value)}
        disabled={disabled || numbers.length === 0}
        className="min-h-11 rounded-md border border-[#cbd7d3] bg-[#ffffff] px-3 text-base disabled:opacity-60">
        <option value="">All questions</option>
        {numbers.map((number) => <option key={number} value={number}>Q{number}</option>)}
      </select>
    </label>
  );
}

function TopicQuestionPositions({ questions }: { questions: TrendQuestion[] }) {
  const papers = new Map<string, {
    year: number;
    exam: string;
    positions: Set<string>;
  }>();

  for (const question of questions) {
    let paper = papers.get(question.paper_id);
    if (!paper) {
      paper = { year: question.year, exam: question.exam, positions: new Set() };
      papers.set(question.paper_id, paper);
    }

    // The API formats subparts as 2(a), 2(b), and so on.
    paper.positions.add(mainQuestionNumber(question.question_number));
  }

  const appearances = [...papers].sort(([, a], [, b]) =>
    b.year - a.year || a.exam.localeCompare(b.exam),
  );

  return (
    <div className="mb-3">
      <p className="text-sm font-semibold">Question positions in past papers</p>
      <ul className="mt-2 flex flex-wrap gap-2 text-sm text-[#334a44]">
        {appearances.map(([paperId, paper]) => (
          <li key={paperId} className="rounded-md border border-[#dce4e1] px-2.5 py-1">
            {paper.year} {paper.exam} · {[...paper.positions]
              .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
              .map((position) => `Q${position}`).join(", ")}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Home() {
  // =========================================================
  // Upload state
  // =========================================================

  const [module, setModule] = useState("");
  const [year, setYear] = useState("");
  const [exam, setExam] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [addingNewModule, setAddingNewModule] =
    useState(false);

  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");

  // =========================================================
  // Library state
  // =========================================================

  const [papers, setPapers] = useState<Paper[]>([]);
  const [loadingPapers, setLoadingPapers] = useState(true);
  const [papersError, setPapersError] = useState("");
  const [libraryModule, setLibraryModule] = useState("");
  const [libraryYear, setLibraryYear] = useState("");
  const [libraryExam, setLibraryExam] = useState("");

  function clearLibraryFilters() {
    setLibraryModule("");
    setLibraryYear("");
    setLibraryExam("");
  }

  const [deletingPaperId, setDeletingPaperId] =
    useState<string | null>(null);

  const [openModules, setOpenModules] = useState<string[]>([]);

  // =========================================================
  // Main view
  // =========================================================

  const [mainView, setMainView] =
    useState<MainView>("search");

  // =========================================================
  // Search state
  // =========================================================

  const [selectedModule, setSelectedModule] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [selectedExam, setSelectedExam] = useState("");
  const [searchPosition, setSearchPosition] = useState("");
  const [resultLimit, setResultLimit] = useState(batchSize);
  function searchNumbers(year: string, exam: string) {
    return questionNumbers(papers.filter(p =>
      (!year || p.year === Number(year)) && (!exam || p.exam === exam)), selectedModule);
  }
  const [browsingQuestions, setBrowsingQuestions] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);

  const [searchResults, setSearchResults] =
    useState<SearchResult[]>([]);

  const [searchMessage, setSearchMessage] = useState("");

  // =========================================================
  // Trends state
  // =========================================================

  const [predictionModule, setPredictionModule] = useState("");
  const [predictionExam, setPredictionExam] = useState("");
  const [predictionPosition, setPredictionPosition] = useState("");
  const [predictionYear, setPredictionYear] = useState(() => String(new Date().getFullYear() + 1));
  const [prediction, setPrediction] = useState<PredictionResult | null>(null);
  const [predictionError, setPredictionError] = useState("");
  const [predicting, setPredicting] = useState(false);

  const predictionExams = [...new Set(
    papers.filter((paper) => paper.module === predictionModule).map((paper) => paper.exam),
  )].sort();

  function clearPrediction() {
    setPrediction(null);
    setPredictionError("");
  }

  const [trendModule, setTrendModule] = useState("");
  const [trendPosition, setTrendPosition] = useState("");
  const predictionPapers = papers.filter((paper) =>
    paper.module === predictionModule && paper.exam === predictionExam &&
    paper.year < Number(predictionYear),
  );
  const [trendExam, setTrendExam] = useState("");
  const [trendRange, setTrendRange] = useState(allYears);
  const [predictionRange, setPredictionRange] = useState(allYears);
  const modulePapers = papers.filter(paper => paper.module === trendModule);
  const trendPapers = modulePapers.filter(paper => !trendExam || paper.exam === trendExam);

  function clearTrends() {
    setTrendData(null);
    setTrendMessage("");
    setSimilarQuestionsData(null);
    setSimilarQuestionsMessage("");
  }

  const [trendData, setTrendData] =
    useState<TrendResponse | null>(null);

  const [loadingTrends, setLoadingTrends] = useState(false);
  const [trendMessage, setTrendMessage] = useState("");

  // =========================================================
  // Similar-question state
  // =========================================================

  const [
    similarQuestionsData,
    setSimilarQuestionsData,
  ] = useState<SimilarQuestionsResponse | null>(null);

  const [
    similarQuestionsMessage,
    setSimilarQuestionsMessage,
  ] = useState("");

  // =========================================================
  // Filter options
  // =========================================================

  const availableModules = useMemo(() => {
    return Array.from(
      new Set(
        papers.map((paper) => paper.module)
      )
    ).sort();
  }, [papers]);

  const availableYears = useMemo(() => {
    return Array.from(
      new Set(
        papers
          .filter(
            (paper) =>
              !selectedModule ||
              paper.module === selectedModule
          )
          .map((paper) => paper.year)
      )
    ).sort((a, b) => b - a);
  }, [papers, selectedModule]);

  const availableExams = useMemo(() => {
    return Array.from(
      new Set(
        papers
          .filter(
            (paper) =>
              (!selectedModule ||
                paper.module === selectedModule) &&
              (!selectedYear ||
                paper.year === Number(selectedYear))
          )
          .map((paper) => paper.exam)
      )
    ).sort();
  }, [papers, selectedModule, selectedYear]);

  // =========================================================
  // Portfolio stats
  // =========================================================

  const indexedYears = useMemo(() => {
    return Array.from(
      new Set(
        papers.map((paper) => paper.year)
      )
    ).sort((a, b) => b - a);
  }, [papers]);

  // =========================================================
  // Grouped library
  // =========================================================

  const libraryExams = useMemo(
    () => [...new Set(papers.map((paper) => paper.exam))].sort(),
    [papers],
  );
  const hasLibraryFilters = Boolean(libraryModule || libraryYear || libraryExam);
  const filteredPapers = useMemo(
    () =>
      papers.filter(
        (paper) =>
          (!libraryModule || paper.module === libraryModule) &&
          (!libraryYear || paper.year === Number(libraryYear)) &&
          (!libraryExam || paper.exam === libraryExam),
      ),
    [papers, libraryModule, libraryYear, libraryExam],
  );

  const groupedPapers = useMemo(() => {
    const groups: Record<string, Paper[]> = {};

    for (const paper of filteredPapers) {
      if (!groups[paper.module]) {
        groups[paper.module] = [];
      }

      groups[paper.module].push(paper);
    }

    for (const moduleName of Object.keys(groups)) {
      groups[moduleName].sort((a, b) => {
        if (a.year !== b.year) {
          return b.year - a.year;
        }

        return a.exam.localeCompare(b.exam);
      });
    }

    return groups;
  }, [filteredPapers]);

  // =========================================================
  // Load papers
  // =========================================================

  const loadPapers = useCallback(function fetchPapers(cancel?: AbortSignal, retries = 0): Promise<void> {
    const timeout = AbortSignal.timeout(10_000);
    const signal = cancel ? AbortSignal.any([cancel, timeout]) : timeout;
    return fetch(`${API}/papers`, { signal })
      .then(response => {
        if (!response.ok) throw new Error("Could not load papers");
        return response.json();
      })
      .then(data => {
        if (!cancel?.aborted) { setPapers(data); setPapersError(""); }
      })
      .catch(() => {
        if (cancel?.aborted) return;
        // The local API may take longer than the frontend to start.
        if (retries > 0) {
          return new Promise<void>(resolve => setTimeout(resolve, 1500))
            .then(() => cancel?.aborted ? undefined : fetchPapers(cancel, retries - 1));
        }
        setPapersError(timeout.aborted
          ? "Loading took too long. Check your connection to the backend."
          : "Could not load papers. Check that the backend is running.");
      })
      .finally(() => {
        if (!cancel?.aborted) setLoadingPapers(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadPapers(controller.signal, 4);
    return () => controller.abort();
  }, [loadPapers]);

  function retryPapers() {
    setLoadingPapers(true);
    setPapersError("");
    void loadPapers();
  }

  // =========================================================
  // Module accordion
  // =========================================================

  function toggleModule(moduleName: string) {
    setOpenModules((current) => {
      if (current.includes(moduleName)) {
        return current.filter(
          (item) => item !== moduleName
        );
      }

      return [...current, moduleName];
    });
  }

  // =========================================================
  // Upload
  // =========================================================

  async function handleUpload() {
    const cleanedModule = module.trim().toUpperCase();

    if (
      !file ||
      !cleanedModule ||
      !year ||
      !exam
    ) {
      setMessage("Please complete all fields.");
      return;
    }

    if (
      addingNewModule &&
      availableModules.some(
        (existingModule) =>
          existingModule.toUpperCase() === cleanedModule
      )
    ) {
      setMessage(
        "This module already exists. Please select it from the dropdown."
      );
      return;
    }

    if (file.size > 50 * 1024 * 1024) { setMessage("Choose a file up to 50 MB."); return; }
    const formData = new FormData();

    formData.append("module", cleanedModule);
    formData.append("year", year);
    formData.append("exam", exam);
    formData.append("file", file);

    try {
      setUploading(true);
      setMessage("");

      const response = await fetch(
        `${API}/papers`,
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Upload failed"
        );
      }

      setMessage(
        `Uploaded successfully. Found ${data.main_questions_found} main questions and ${data.sub_questions_found} sub-questions.`
      );

      setFile(null);
      setModule("");
      setYear("");
      setExam("");
      setAddingNewModule(false);

      setTrendData(null);

      setSimilarQuestionsData(null);
      setSimilarQuestionsMessage("");

      clearPrediction();
      await loadPapers();
    } catch (error) {
      if (error instanceof Error) {
        setMessage(error.message);
      } else {
        setMessage("Something went wrong.");
      }
    } finally {
      setUploading(false);
    }
  }

  // =========================================================
  // Delete
  // =========================================================

  async function handleDeletePaper(paperId: string) {
    const confirmed = window.confirm(
      "Delete this paper and all of its parsed questions?"
    );

    if (!confirmed) {
      return;
    }

    try {
      setDeletingPaperId(paperId);

      const response = await fetch(
        `${API}/papers/${paperId}`,
        {
          method: "DELETE",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Delete failed"
        );
      }

      const remaining = papers.filter(paper => paper.id !== paperId);
      setPapers(current => current.filter(paper => paper.id !== paperId));
      if (!remaining.some(paper => paper.module === selectedModule)) {
        resetSearch();
      } else {
        setSearchResults([]);
        setSearchMessage("");
      }
      if (!remaining.some(paper => paper.module === trendModule)) {
        setTrendModule("");
        setTrendPosition("");
        setTrendExam("");
      }
      if (!remaining.some(paper => paper.module === predictionModule)) {
        setPredictionModule("");
        setPredictionPosition("");
        setPredictionExam("");
      }
      clearTrends();
      clearPrediction();
    } catch (error) {
      if (error instanceof Error) {
        alert(error.message);
      } else {
        alert("Something went wrong.");
      }
    } finally {
      setDeletingPaperId(null);
    }
  }

  // =========================================================
  // Search
  // =========================================================

  async function handleSearch() {
    if (!selectedModule) {
      setSearchMessage("Select a module first.");
      return;
    }

    if (!searchQuery.trim() && !searchPosition) {
      setSearchMessage("Paste a question first.");
      return;
    }

    try {
      const browse = !searchQuery.trim();
      setSearching(true);
      setBrowsingQuestions(browse);
      setResultLimit(batchSize);
      setSearchMessage("");
      setSearchResults([]);

      const response = await fetch(
        `${API}/search`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query: searchQuery,
            module: selectedModule,
            year: selectedYear
              ? Number(selectedYear)
              : null,
            exam: selectedExam || null,
            question_number: searchPosition || null,
            limit: browse ? null : 10,
            min_score: 0.35,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Search failed"
        );
      }

      setSearchResults(data);

      if (data.length === 0) {
        setSearchMessage(
          browse ? "No questions found for these filters." : "No sufficiently relevant questions found for these filters."
        );
      }
    } catch (error) {
      if (error instanceof Error) {
        setSearchMessage(error.message);
      } else {
        setSearchMessage("Something went wrong.");
      }
    } finally {
      setSearching(false);
    }
  }

  // =========================================================
  // Trends
  // =========================================================

  async function loadPrediction(position = predictionPosition) {
    clearPrediction();
    setPredicting(true);

    try {
      const params = new URLSearchParams({
        exam: predictionExam,
        before_year: predictionYear,
        forecast: "true",
      });
      if (position) params.set("question_number", position);
      // Keep the outline and its drill-down on the same exam years, even
      // when a question number was missing in some of those papers.
      addYearBounds(params, predictionRange, predictionPapers.map(paper => paper.year));
      const response = await fetch(
        `${API}/trends/${encodeURIComponent(predictionModule)}?${params}`,
        { signal: AbortSignal.timeout(30_000) },
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "The forecast could not be calculated.");
      }

      const data: PredictionResult = await response.json();
      if (position && data.question_number !== position) {
        throw new Error("Restart Exam Search to load question-specific predictions.");
      }
      if (!data.backtest?.comparison) {
        throw new Error("Restart the backend to enable pattern analysis.");
      }
      setPrediction(data);
    } catch (error) {
      setPredictionError(
        error instanceof Error && error.name === "TimeoutError"
          ? "Analysis took too long. Try again."
          : error instanceof Error ? error.message : "The forecast could not be calculated.",
      );
    } finally {
      setPredicting(false);
    }
  }

  async function handleLoadTrends() {
    if (!trendModule) {
      setTrendMessage("Select a module first.");
      return;
    }

    try {
      setLoadingTrends(true);

      setTrendMessage("");
      setTrendData(null);

      setSimilarQuestionsData(null);
      setSimilarQuestionsMessage("");

      const params = new URLSearchParams();
      if (trendExam) params.set("exam", trendExam);
      addYearBounds(params, trendRange, trendPapers
        .filter(paper => !trendPosition || paper.question_numbers?.includes(trendPosition))
        .map(paper => paper.year));
      if (trendPosition) {
        params.set("question_number", trendPosition);
        params.set("minimum_years", "1");
      }

      const [
        trendsResponse,
        similarResponse,
      ] = await Promise.all([
        fetch(
          `${API}/trends/${encodeURIComponent(
            trendModule
          )}?${params}`
        ),
        fetch(
          `${API}/repeated-questions/${encodeURIComponent(
            trendModule
          )}?${params}`
        ),
      ]);

      const trendsData =
        await trendsResponse.json();

      if (!trendsResponse.ok) {
        throw new Error(
          trendsData.detail ||
          "Could not analyse trends"
        );
      }

      setTrendData(trendsData);

      if (
        !trendsData.topics ||
        trendsData.topics.length === 0
      ) {
        setTrendMessage(
          "No recurring topics were found across multiple years for this module."
        );
      }

      const similarData =
        await similarResponse.json();

      if (similarResponse.ok) {
        setSimilarQuestionsData(similarData);

        if (
          !similarData.matches ||
          similarData.matches.length === 0
        ) {
          setSimilarQuestionsMessage(
            "No strongly similar questions were found across different exam years."
          );
        }
      } else {
        setSimilarQuestionsMessage(
          similarData.detail ||
          "Could not analyse similar past questions."
        );
      }
    } catch (error) {
      if (error instanceof Error) {
        setTrendMessage(error.message);
      } else {
        setTrendMessage("Something went wrong.");
      }
    } finally {
      setLoadingTrends(false);
    }
  }

  // =========================================================
  // PDF helper
  // =========================================================

  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);

  function practiceButton(questions: TrendQuestion[], module: string, topic: string, label: string) {
    return <button className="my-2 rounded-md border border-[#cbd7d3] px-3 py-2 text-sm font-medium" onClick={() => {
      setPracticeQuestions(questions.map(question => ({ ...question, module, topic })));
      navigate("practice");
    }}>{label}</button>;
  }

  function getPaperUrl(
    paperId: string,
    pageNumber?: number | null
  ) {
    const baseUrl =
      `${API}/papers/${paperId}/file`;

    if (!pageNumber) {
      return baseUrl;
    }

    return `${baseUrl}#page=${pageNumber}`;
  }

  // =========================================================
  // Navigation
  const [menuOpen, setMenuOpen] = useState(false);
  const [studyId, setStudyId] = useState("");
  useEffect(() => {
    function restoreView() {
      const [route, lecture] = location.hash.slice(1).split("/");
      const view = views.find(([id]) => id === route)?.[0] ?? "search";
      setMainView(view);
      setStudyId(view === "study" && /^[a-f0-9]{32}$/i.test(lecture) ? lecture : "");
      setMenuOpen(false);
    }
    restoreView();
    window.addEventListener("hashchange", restoreView);
    return () => window.removeEventListener("hashchange", restoreView);
  }, []);

  useEffect(() => {
    document.title = views.find(([id]) => id === mainView)?.[1] + " · Exam Search";
  }, [mainView]);

  function navigate(view: MainView, lecture = "") {
    const hash = "#" + view + (lecture ? "/" + lecture : "");
    if (location.hash !== hash) window.history.pushState(null, "", hash);
    setStudyId(lecture);
    setMainView(view);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => document.getElementById("content")?.focus({preventScroll:true}));
  }

  function openModule(code: string) {
    clearLibraryFilters();
    setLibraryModule(code);
    setOpenModules([code]);
    navigate("library");
  }

  function moduleBrowser(target: "library" | "trends" | "predictor" | ((code: string) => void)) {
    if (!availableModules.length) return null;
    return <section className="module-section">
      <div className="flex items-center justify-between gap-3">
        <h2>{target === "library" ? "Browse by module" : "Choose a module"}</h2>
        <button className="view-all" onClick={() => { clearLibraryFilters(); navigate("library"); }}>
          All papers <ArrowRight size={16}/>
        </button>
      </div>
      <div className="module-grid">
        {availableModules.map(code => {
          const items = papers.filter(paper => paper.module === code);
          const years = items.map(paper => paper.year);
          const first = Math.min(...years), last = Math.max(...years);
          return <button key={code} className="module-link" onClick={() => {
            if (typeof target === "function") return target(code);
            if (target === "library") return openModule(code);
            if (target === "trends") {
              setTrendModule(code); setTrendPosition(""); setTrendExam(""); clearTrends();
            } else {
              setPredictionModule(code); setPredictionExam(""); setPredictionPosition(""); clearPrediction();
            }
            document.querySelector<HTMLSelectElement>(".analysis-form label:nth-child(2) select")?.focus();
          }}>
            <span className="folder-icon"><ModuleFolder/></span>
            <span className="min-w-0">
              <strong>{code}</strong>
              <small>{items.length} {items.length === 1 ? "paper" : "papers"} · {first === last ? first : first + "–" + last}</small>
            </span>
            <ChevronRight className="ml-auto shrink-0" size={16}/>
          </button>;
        })}
      </div>
    </section>;
  }

  function resetSearch() {
    setSelectedModule("");
    setSelectedYear("");
    setSelectedExam("");
    setSearchPosition("");
    setSearchQuery("");
    setSearchResults([]);
    setSearchMessage("");
  }

  return (
    <div className="workspace" onKeyDown={e => {
      if (e.key === "Escape" && menuOpen) {
        setMenuOpen(false);
        document.querySelector<HTMLButtonElement>(".menu-toggle")?.focus();
      }
    }}>
      <a className="skip-link" href="#content" onClick={e => {e.preventDefault(); document.getElementById("content")?.focus();}}>Skip to content</a>
      <aside className="sidebar">
        <div className="brand-row">
          <button type="button" className="brand" onClick={() => navigate("search")}>
            <span><BookOpen size={23} strokeWidth={2.2} /></span>Exam Search
          </button>
          <Theme/>
          <QuickJump views={views} modules={availableModules} navigate={navigate} openModule={openModule}/>
          <button className="menu-toggle" aria-label="Toggle navigation" aria-expanded={menuOpen}
            aria-controls="app-navigation" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
        <nav id="app-navigation" aria-label="Exam Search views" className={menuOpen ? "expanded" : ""}>
          {views.map(([view, label, Icon]) => (
            <div key={view}>
              {view === "dashboard" && <p>Workspace</p>}
              {view === "library" && <p>Library</p>}
              <button type="button" aria-current={mainView === view ? "page" : undefined}
                onClick={() => navigate(view)}>
                <Icon size={19} />{label}
                {view === "library" && !loadingPapers && !papersError && <span aria-hidden="true">{papers.length}</span>}
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <FileStack size={20} />
          <div><strong>Local library</strong>
            <p>{loadingPapers ? "Loading…" : papersError ? "Connection unavailable" :
              `${availableModules.length} modules · ${papers.length} papers`}</p>
          </div>
        </div>
      </aside>

      {menuOpen && <button className="nav-shade" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
      <main className="workspace-main" id="content" tabIndex={-1}>
        {papersError && mainView !== "library" && (
          <div role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
            {papersError} <button className="underline" onClick={retryPapers}>Retry</button>
          </div>
        )}
        {mainView === "dashboard" && <Studio papers={papers} open={id=>navigate("study",id)}/>}
        {mainView === "search" && (

          <section aria-labelledby="search-title">

            <header className="page-heading">
              <div>
                <h1 id="search-title">Question search</h1>
                <p>Search by topic, paste a question or browse a question number across years.</p>
              </div>
              <button className="secondary-action" aria-label="Add a paper" title="Add a paper" onClick={() => navigate("upload")}>
                <Plus size={17} /> Add a paper
              </button>
            </header>

            <form className="panel search-panel" onSubmit={event => {
              event.preventDefault();
              if (!searching) void handleSearch();
            }}>
              <fieldset disabled={searching} className="search-filters">
              {/* Module */}

              <div>

                <label htmlFor="search-module" className="mb-2 block text-sm font-medium text-[#334a44]">
                  Module
                </label>

                <select
                  id="search-module"
                  value={selectedModule}
                  onChange={(event) => {
                    setSelectedModule(event.target.value);
                    setSelectedYear("");
                    setSelectedExam("");
                    setSearchPosition("");
                    setSearchResults([]);
                    setSearchMessage("");
                  }}
                  className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-4 py-3.5 text-[#142722] outline-none transition focus:border-[#139073] focus:ring-1 focus:ring-[#139073]"
                >
                  <option value="">Select module</option>

                  {availableModules.map((moduleName) => (
                    <option
                      key={moduleName}
                      value={moduleName}
                    >
                      {moduleName}
                    </option>
                  ))}
                </select>

              </div>

              {/* Year and exam */}



                <div>

                  <label htmlFor="search-year" className="mb-2 block text-sm font-medium text-[#334a44]">
                    Year
                  </label>

                  <select
                    id="search-year"
                    value={selectedYear}
                    onChange={(event) => {
                      setSelectedYear(event.target.value);
                      if (!searchNumbers(event.target.value, "").includes(searchPosition)) setSearchPosition("");
                      setSelectedExam("");
                      setSearchResults([]);
                      setSearchMessage("");
                    }}
                    disabled={!selectedModule}
                    className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-4 py-3.5 text-[#142722] outline-none transition focus:border-[#139073] focus:ring-1 focus:ring-[#139073] disabled:cursor-not-allowed disabled:border-[#dce4e1] disabled:bg-[#f1f7f5] disabled:text-[#576b66]"
                  >
                    <option value="">All years</option>

                    {availableYears.map((yearValue) => (
                      <option
                        key={yearValue}
                        value={yearValue}
                      >
                        {yearValue}
                      </option>
                    ))}
                  </select>

                </div>

                <div>

                  <label htmlFor="search-exam" className="mb-2 block text-sm font-medium text-[#334a44]">
                    Exam
                  </label>

                  <select
                    id="search-exam"
                    value={selectedExam}
                    onChange={(event) => {
                      setSelectedExam(event.target.value);
                      if (!searchNumbers(selectedYear, event.target.value).includes(searchPosition)) setSearchPosition("");
                      setSearchResults([]);
                      setSearchMessage("");
                    }}
                    disabled={!selectedModule}
                    className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-4 py-3.5 text-[#142722] outline-none transition focus:border-[#139073] focus:ring-1 focus:ring-[#139073] disabled:cursor-not-allowed disabled:border-[#dce4e1] disabled:bg-[#f1f7f5] disabled:text-[#576b66]"
                  >
                    <option value="">All exams</option>

                    {availableExams.map((examName) => (
                      <option
                        key={examName}
                        value={examName}
                      >
                        {examName}
                      </option>
                    ))}
                  </select>

                </div>

                <QuestionNumberSelect numbers={searchNumbers(selectedYear, selectedExam)}
                  value={searchPosition} disabled={searching} onChange={(value) => {
                    setSearchPosition(value);
                    setSearchResults([]);
                    setSearchMessage("");
                  }} />

              </fieldset>

              {/* Search query */}

              <div className="mt-6">

                <div className="mb-2 flex items-center justify-between gap-4">

                  <label htmlFor="search-query" className="text-sm font-medium text-[#334a44]">
                    Question or topic{searchPosition && " (optional)"}
                  </label>

                </div>

                <textarea
                  id="search-query"
                  value={searchQuery}
                  disabled={searching}
                  onKeyDown={event => {
                    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  onChange={event => { setSearchQuery(event.target.value); setSearchResults([]); setSearchMessage(""); }}
                  placeholder={searchPosition ? "Leave blank to see all matching questions" : "Try a topic or paste the full exam question here…"}
                  className="min-h-24 w-full resize-y rounded-xl border border-[#cbd7d3] bg-[#ffffff] p-4 leading-7 text-[#142722] outline-none transition placeholder:text-[#576b66] focus:border-[#139073] focus:ring-1 focus:ring-[#139073]"
                />

              </div>

              <div className="search-actions">
                <button type="button" className="reset-action" onClick={resetSearch}
                  disabled={searching || (!selectedModule && !searchQuery)}>
                  <RotateCcw size={15} /> Reset
                </button>
                <span className="search-hint">{!selectedModule ? "Select a module to start" : !searchQuery.trim() && !searchPosition ? "Enter a topic or choose a question number" : "⌘ / Ctrl + Enter"}</span>
                <button type="submit"
                  disabled={
                    searching ||
                    (!searchQuery.trim() && !searchPosition) ||
                    !selectedModule
                  }
                  className="inline-flex items-center justify-center rounded-xl bg-[#087b62] px-5 py-3 font-semibold text-white transition hover:bg-[#05614e] disabled:cursor-not-allowed disabled:bg-[#e3ebe8] disabled:text-[#576b66]"
                >
                  <Search size={17} />
                  {searching
                    ? "Searching..."
                    : searchPosition && !searchQuery.trim()
                      ? `Show Q${searchPosition} questions`
                      : "Find similar questions"}
                </button>

              </div>

              {searchMessage && (
                <div role="status" className="mt-5 rounded-xl border border-[#dce4e1] bg-[#f3f7f6] px-4 py-3">
                  <p className="text-sm text-[#576b66]">
                    {searchMessage}
                  </p>
                </div>
              )}

            </form>

            {!loadingPapers && !papersError && !searchResults.length && !searching && !searchMessage && (
              availableModules.length ? moduleBrowser("library") :
                <button className="secondary-action mt-5" onClick={() => navigate("upload")}>Add your first paper <ArrowRight size={16}/></button>
            )}

              {/* Search results */}

              {searchResults.length > 0 && (

                <div className="mt-7">

                  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#576b66]">
                        Results
                      </p>

                      <h3 className="mt-2 text-xl font-semibold">
                        {browsingQuestions ? "Questions by exam year" : "Most relevant questions"}
                      </h3>
                    </div>

                    <span role="status" className="rounded-full border border-[#dce4e1] bg-[#f3f7f6] px-3 py-1.5 text-xs text-[#576b66]">
                      {searchResults.length}{" "}
                      {searchResults.length === 1
                        ? "match"
                        : "matches"}
                    </span>

                  </div>

                  <div className="space-y-4">

                    {searchResults.slice(0, resultLimit).map((result, index) => {
                      const relevance = Math.max(
                        0,
                        Math.min(
                          100,
                          Math.round(result.score * 100)
                        )
                      );

                      return (

                        <article
                          key={result.id}
                          className="panel result-card" tabIndex={-1} id={`match-${index}`}
                        >


                          <div className="flex flex-wrap items-center gap-2">

                            <span className="rounded-full border border-[#dce4e1] bg-[#ffffff] px-3 py-1 text-xs font-medium text-[#576b66]">
                              #{index + 1}
                            </span>

                            {!browsingQuestions && <span className="rounded-full border border-[#dce4e1] bg-[#ffffff] px-3 py-1 text-xs font-medium text-[#334a44]">
                              {relevance}% relevance
                            </span>}

                            {result.page_number && (
                              <span className="rounded-full border border-[#dce4e1] bg-[#ffffff] px-3 py-1 text-xs text-[#576b66]">
                                Page {result.page_number}
                              </span>
                            )}

                          </div>

                          <h3 className="mt-5 text-lg font-semibold tracking-tight">
                            {result.module} ·{" "}
                            {result.year} ·{" "}
                            {result.exam}
                          </h3>

                          <p className="mt-1 text-sm text-[#576b66]">
                            Question {result.question_number}
                          </p>

                          <p className="mt-5 whitespace-pre-line leading-7 text-[#334a44]">
                            {result.text}
                          </p>
                          <FindNotes module={result.module} questions={[result]} />

                          <div className="mt-4 flex flex-wrap items-center gap-3">
                          {practiceButton([result], result.module, "Search results", "Practise question")}
                          <a
                            href={getPaperUrl(
                              result.paper_id,
                              result.page_number
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-[#cbd7d3] bg-[#ffffff] px-4 py-2 text-sm font-medium text-[#203d36] transition hover:border-[#83ae9f] hover:bg-[#f1f7f5]"
                          >
                            Open source paper
                            <ArrowUpRight size={16} />
                          </a>
                          </div>

                        </article>

                      );
                    })}

                  </div>
                  {searchResults.length > batchSize && <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <span role="status" className="text-sm text-[#52665f]">
                      Showing {Math.min(resultLimit, searchResults.length)} of {searchResults.length} questions
                    </span>
                    {resultLimit < searchResults.length && <button className="secondary-action" onClick={() => {
                      setResultLimit(resultLimit + batchSize);
                      requestAnimationFrame(() => document.getElementById("match-" + resultLimit)?.focus());
                    }}>Show {Math.min(batchSize, searchResults.length - resultLimit)} more</button>}
                    <button className="view-all" onClick={() => document.getElementById("search-module")?.focus()}>Back to filters</button>
                  </div>}

                </div>

              )}

          </section>

        )}

        {/* =====================================================
            TRENDS
        ===================================================== */}

        {mainView === "trends" && (
          <section aria-labelledby="trends-title">
            <header className="mb-6">
              <h1 id="trends-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Exam trends
              </h1>
              <p className="mt-2 text-sm leading-6 text-[#576b66]">
                See which topics appeared across exam years and compare the original questions.
              </p>
            </header>

            <form
              className="panel analysis-form"
              onSubmit={(event) => {
                event.preventDefault();
                void handleLoadTrends();
              }}
            >
              <label className="grid gap-1.5 text-sm font-medium">
                Module
                <select
                  value={trendModule}
                  disabled={loadingTrends}
                  onChange={(event) => {
                    setTrendModule(event.target.value);
                    setTrendPosition("");
                    setTrendExam("");
                    clearTrends();
                  }}
                  className="min-h-11 rounded-md border border-[#cbd7d3] bg-[#ffffff] px-3 text-base"
                >
                  <option value="">Select module</option>
                  {availableModules.map((moduleName) => (
                    <option key={moduleName} value={moduleName}>{moduleName}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Exam session
                <select className={selectStyle} value={trendExam} disabled={loadingTrends || !trendModule}
                  onChange={event => {
                    setTrendExam(event.target.value);
                    const next = modulePapers.filter(p => !event.target.value || p.exam === event.target.value);
                    if (!questionNumbers(next, trendModule).includes(trendPosition)) setTrendPosition("");
                    clearTrends();
                  }}>
                  <option value="">All sessions</option>
                  {[...new Set(modulePapers.map(paper => paper.exam))].sort().map(exam =>
                    <option key={exam}>{exam}</option>)}
                </select>
              </label>
              <QuestionNumberSelect numbers={questionNumbers(trendPapers, trendModule)}
                value={trendPosition} disabled={loadingTrends} onChange={(value) => {
                  setTrendPosition(value);
                  clearTrends();
                }} />
              <YearFilter range={trendRange} disabled={loadingTrends}
                onChange={range => { setTrendRange(range); clearTrends(); }} />
              <button
                type="submit"
                disabled={loadingTrends || !trendModule}
                className="min-h-11 rounded-md bg-[#087b62] px-4 text-sm font-semibold text-white hover:bg-[#05614e] disabled:bg-[#e3ebe8] disabled:text-[#576b66]"
              >
                <ChartNoAxesCombined size={17} /> {loadingTrends ? "Analysing…" : "Analyse trends"}
              </button>
            </form>

            {!trendModule && moduleBrowser("trends")}
            {(loadingTrends || trendMessage) && (
              <p role="status" className="mt-4 text-sm text-[#576b66]">
                {loadingTrends ? `Analysing ${trendModule} past papers…` : trendMessage}
              </p>
            )}

            {trendData && (
              <div className="mt-7 space-y-9">
                <p className="text-sm leading-6 text-[#576b66]">
                  <strong className="font-semibold text-[#142722]">{trendData.module}{trendPosition && ` · Q${trendPosition}`}</strong>
                  {" · "}{trendData.questions_analysed} questions from {trendData.years_analysed}{" "}
                  {trendData.years_analysed === 1 ? "exam year" : "exam years"}
                  {trendData.papers_years.length > 1 && (
                    <> · {Math.min(...trendData.papers_years)}–{Math.max(...trendData.papers_years)}</>
                  )}
                </p>

                <TopicHeatmap data={trendData} paperUrl={getPaperUrl} />

                {trendPosition && (
                  <section aria-labelledby="topics-by-paper-title">
                    <h2 id="topics-by-paper-title" className="text-xl font-semibold">Q{trendPosition} topics by paper</h2>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {trendPapers.filter(paper => trendData.papers_years.includes(paper.year) &&
                        paper.question_numbers?.includes(trendPosition)).map((paper) => (
                        <article key={paper.id} className="rounded-lg border border-[#dce4e1] bg-[#ffffff] p-4">
                          <h3 className="font-semibold">{paper.year} {paper.exam}</h3>
                          <ul className="mt-2 space-y-1 text-sm">
                            {trendData.topics.map((topic) => {
                              const question = topic.questions.find((item) => item.paper_id === paper.id);
                              return question && (
                                <li key={topic.id}>
                                  <a href={getPaperUrl(paper.id, question.page_number)} target="_blank" rel="noreferrer"
                                    className="text-[#087b62] underline underline-offset-4">
                                    {topic.topic}
                                  </a>
                                </li>
                              );
                            })}
                          </ul>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {trendData.topics.length > 0 && (
                  <section aria-labelledby="recurring-topics-title">
                    <h2 id="recurring-topics-title" className="text-xl font-semibold">
                      {trendPosition ? `Topics across Q${trendPosition} papers` : "Topics that come up most"}
                    </h2>
                    <p className="mb-4 mt-1 text-sm leading-6 text-[#576b66]">
                      Each bar shows how many of the exam years included the topic. Open a topic to see its question positions and subparts by year.
                    </p>
                    <div className="divide-y divide-[#dce4e1] overflow-hidden rounded-lg border border-[#dce4e1] bg-[#ffffff]">
                      {[...trendData.topics]
                        .sort((a, b) => b.years.length - a.years.length || b.question_count - a.question_count)
                        .map((topic) => (
                          <details key={topic.id} className="group">
                            <summary className="grid cursor-pointer list-none gap-2 px-4 py-3.5 hover:bg-[#f1f7f5] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#087b62] sm:grid-cols-[minmax(0,1fr)_minmax(8rem,1fr)_auto] sm:items-center [&::-webkit-details-marker]:hidden">
                              <span className="flex min-w-0 items-start gap-2 font-medium">
                                <ChevronRight className="mt-1 text-[#587069] transition-transform group-open:rotate-90" size={16} />
                                {topic.topic}
                              </span>
                              <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#e3ebe8]">
                                <span
                                  className="block h-full rounded-full bg-[#139073]"
                                  style={{ width: `${(topic.years.length / Math.max(1, trendData.years_analysed)) * 100}%` }}
                                />
                              </span>
                              <span className="text-sm tabular-nums text-[#576b66]">
                                {topic.years.length} of {trendData.years_analysed} years
                              </span>
                            </summary>
                            <div className="border-t border-[#dce4e1] px-4 pb-4 pt-3 sm:px-6">
                              <TopicQuestionPositions questions={topic.questions} />
                              <FindNotes module={trendData.module} topic={topic.topic} questions={topic.questions} />
                              {practiceButton(topic.questions, trendData.module, topic.topic, "Practise this topic")}
                              {[...topic.years].sort((a, b) => b - a).map((year) => (
                                <div key={year} className="mt-3 first:mt-0">
                                  <h3 className="text-base font-semibold">{year}</h3>
                                  <ul className="mt-1 divide-y divide-[#dce4e1]">
                                    {topic.questions.filter((question) => question.year === year).map((question) => (
                                      <li key={question.id} className="py-3">
                                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                          <span className="text-sm font-medium">{question.exam} · Q{question.question_number}</span>
                                          <a href={getPaperUrl(question.paper_id, question.page_number)} target="_blank" rel="noreferrer" className="text-sm font-medium text-[#087b62] underline underline-offset-4">
                                            Open PDF
                                          </a>
                                        </div>
                                        <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-[#334a44]">{question.text}</p>
                                        <FindNotes module={trendData.module} questions={[question]} />
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          </details>
                        ))}
                    </div>
                  </section>
                )}

                <section aria-labelledby="similar-questions-title">
                  <h2 id="similar-questions-title" className="text-xl font-semibold">Similar questions across years</h2>
                  <p className="mb-4 mt-1 text-sm leading-6 text-[#576b66]">
                    Open a pair to compare the wording and check the source papers.
                  </p>
                  {similarQuestionsMessage && (
                    <p role="status" className="text-sm text-[#576b66]">{similarQuestionsMessage}</p>
                  )}
                  {similarQuestionsData && similarQuestionsData.matches.length > 0 && (
                    <div className="divide-y divide-[#dce4e1] overflow-hidden rounded-lg border border-[#dce4e1] bg-[#ffffff]">
                      {similarQuestionsData.matches.map((match) => (
                        <details key={match.id} className="group">
                          <summary className="flex cursor-pointer list-none items-baseline gap-2 px-4 py-3 text-sm font-medium hover:bg-[#f1f7f5] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#087b62] [&::-webkit-details-marker]:hidden">
                            <ChevronRight className="mt-1 text-[#587069] transition-transform group-open:rotate-90" size={16} />
                            <span>
                              {match.question.year} {match.question.exam} · Q{match.question.question_number}
                              {" / "}
                              {match.similar_question.year} {match.similar_question.exam} · Q{match.similar_question.question_number}
                            </span>
                          </summary>
                          <div className="grid min-w-0 gap-5 border-t border-[#dce4e1] px-4 py-4 lg:grid-cols-2">
                            {[match.question, match.similar_question].map((question) => (
                              <div key={question.id} className="min-w-0">
                                <h3 className="text-sm font-semibold">{question.year} {question.exam} · Q{question.question_number}</h3>
                                <p className="my-2 whitespace-pre-line break-words text-sm leading-6 text-[#334a44]">{question.text}</p>
                                <FindNotes module={question.module} questions={[question]} />
                                <a href={getPaperUrl(question.paper_id, question.page_number)} target="_blank" rel="noreferrer" className="text-sm font-medium text-[#087b62] underline underline-offset-4">
                                  Open PDF
                                </a>
                              </div>
                            ))}
                          </div>
                        </details>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </section>
        )}

        {mainView === "predictor" && (
          <section aria-labelledby="predictor-title">
            <h1 id="predictor-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Exam predictor
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#576b66]">
              Estimate likely topics for a whole paper or a single question using earlier exams.
            </p>

            <form
              className="panel analysis-form"
              onSubmit={(event) => {
                event.preventDefault();
                void loadPrediction();
              }}
            >
              <label className="grid gap-1.5 text-sm font-medium">
                Module
                <select required value={predictionModule} disabled={predicting}
                  onChange={(event) => {
                    setPredictionModule(event.target.value);
                    setPredictionExam("");
                    setPredictionPosition("");
                    clearPrediction();
                  }}
                  className="min-h-11 rounded-md border border-[#cbd7d3] bg-[#ffffff] px-3 text-base">
                  <option value="">Select module</option>
                  {availableModules.map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Exam session
                <select required value={predictionExam} disabled={predicting || !predictionModule}
                  onChange={(event) => {
                    setPredictionExam(event.target.value);
                    const next = papers.filter(p => p.exam === event.target.value && p.year < Number(predictionYear));
                    if (!questionNumbers(next, predictionModule).includes(predictionPosition)) setPredictionPosition("");
                    clearPrediction();
                  }}
                  className="min-h-11 rounded-md border border-[#cbd7d3] bg-[#ffffff] px-3 text-base">
                  <option value="">Select session</option>
                  {predictionExams.map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Exam year
                <input required type="number" min="1900" max="2200" step="1" value={predictionYear}
                  disabled={predicting}
                  onChange={(event) => {
                    setPredictionYear(event.target.value);
                    const next = papers.filter(p => p.exam === predictionExam && p.year < Number(event.target.value));
                    if (!questionNumbers(next, predictionModule).includes(predictionPosition)) setPredictionPosition("");
                    clearPrediction();
                  }}
                  className="min-h-11 w-full rounded-md border border-[#cbd7d3] bg-[#ffffff] px-3 text-base" />
              </label>
              <QuestionNumberSelect numbers={questionNumbers(predictionPapers, predictionModule)}
                value={predictionPosition} disabled={predicting}
                onChange={value => { setPredictionPosition(value); clearPrediction(); }} />
              <YearFilter range={predictionRange} disabled={predicting} maxYear={Number(predictionYear) - 1}
                onChange={range => { setPredictionRange(range); clearPrediction(); }} />
              <button type="submit" disabled={predicting || !predictionModule || !predictionExam || !predictionYear}
                className="min-h-11 rounded-md bg-[#087b62] px-4 text-sm font-semibold text-white hover:bg-[#05614e] disabled:bg-[#e3ebe8] disabled:text-[#576b66]">
                <Sparkles size={17} /> {predicting ? "Analysing…" : "Predict topics"}
              </button>
            </form>

            {!predictionModule && moduleBrowser("predictor")}
            {(predicting || predictionError) && (
              <p role="status" className="mt-4 text-sm text-[#576b66]">
                {predicting ? "Looking for recurring topics in earlier papers…" : predictionError}
              </p>
            )}

            {prediction && (
              <div className="mt-6">
                <h2 className="text-xl font-semibold">{prediction.module} · {predictionExam} {predictionYear}{predictionPosition && ` · Q${predictionPosition}`}</h2>
                <p className="mt-1 text-sm text-[#576b66]">
                  Based on {prediction.papers_analysed} earlier papers across {prediction.years_analysed} indexed {prediction.years_analysed === 1 ? "year" : "years"}.
                </p>
                {prediction.years_analysed >= 3 && (
                  <>
                    {Math.max(...prediction.papers_years) < Number(predictionYear) - 1 && (
                      <p className="mt-3 text-sm text-amber-900">
                        The previous year is missing from this selection. Historical scores cover one-year forecasts only.
                      </p>
                    )}
                    {!!(prediction.topics.length || prediction.outline?.some(section => section.topics.length)) && (
                      <RevisionPlan module={prediction.module} session={predictionExam} year={predictionYear}
                        position={predictionPosition} topics={prediction.topics} outline={prediction.outline} />
                    )}
                    {prediction.outline && prediction.outline.length > 0 && (
                      <PaperOutline sections={prediction.outline} year={Math.max(...prediction.papers_years)}
                        onSelect={number => {
                          setPredictionPosition(number);
                          void loadPrediction(number);
                        }} />
                    )}
                    <h2 className="mt-6">{predictionPosition ? `Q${predictionPosition}` : "Whole paper"} · Topic ranking</h2>
                    <p className="mt-1 text-sm text-[#576b66]">Open a topic to find study pages in your module notes and practise past questions.</p>
                    <ForecastReview test={prediction.backtest} />
                  </>
                )}
                {prediction.years_analysed < 3 ? (
                  <p className="mt-4 text-sm text-[#576b66]">At least three earlier years from this exam session are needed to estimate chances.</p>
                ) : prediction.topics.length === 0 ? (
                  <p className="mt-4 text-sm text-[#576b66]">No topic was detected in at least two of the earlier exam years.</p>
                ) : (
                  <>
                    <div className="forecast-list divide-y divide-[#dce4e1] overflow-hidden rounded-lg border border-[#dce4e1] bg-[#ffffff] empty:hidden">
                      {prediction.topics.map((topic) => (
                        <details key={topic.id} className="group">
                          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-[#f1f7f5] focus-visible:outline-2 focus-visible:outline-[#087b62] [&::-webkit-details-marker]:hidden">
                            <span className="flex items-baseline gap-2 font-medium">
                              <ChevronRight className="self-center text-[#587069] transition-transform group-open:rotate-90" size={16} />
                              {topic.topic}
                            </span>
                            <span className="estimate">
                              <span className="estimate-history">
                                {predictionPosition
                                  ? `Q${predictionPosition} in ${new Set(topic.questions.map(question => question.paper_id)).size} of ${prediction.papers_analysed} papers`
                                  : `${topic.years.length} of ${prediction.years_analysed} years`}
                              </span>
                              <span className="estimate-track" aria-hidden="true">
                                <span style={{ width: `${topic.estimate * 100}%` }} />
                              </span>
                              <strong>{Math.round(topic.estimate * 100)}%<span className="sr-only"> estimate</span></strong>
                            </span>
                          </summary>
                          <div className="border-t border-[#dce4e1] px-4 pb-4 pt-3">
                            <TopicQuestionPositions questions={topic.questions} />
                            {(topic.cycle_years || topic.recent_shift !== 0) && (
                              <p className="mt-2 text-sm text-[#576b66]">
                                {topic.cycle_years && `Possible ${topic.cycle_years}-year cycle${topic.cycle_due ? " aligned with the target year" : ""}. `}
                                {topic.recent_shift === 1 && "Appeared in both of the two most recent exams."}
                                {topic.recent_shift === -1 && "Absent from both of the two most recent exams."}
                              </p>
                            )}
                            {topic.alternates_with && (
                              <p className="mt-2 text-sm text-[#576b66]">
                                Alternated with {topic.alternates_with} across the four latest consecutive exam years.
                              </p>
                            )}
                            <FindNotes module={prediction.module} topic={topic.topic} questions={topic.questions} />
                            {practiceButton(topic.questions, prediction.module, topic.topic, "Practise this topic")}
                            {topic.styles.length > 0 && (
                              <p className="mt-2 text-sm text-[#576b66]">
                                Recurring tasks: {topic.styles.map((style) => `${style.label} (${style.years.join(", ")})`).join(" · ")}
                              </p>
                            )}
                            <ul className="mt-2 divide-y divide-[#dce4e1]">
                              {topic.questions.map((question) => (
                                <li key={question.id} className="py-3">
                                  <a href={getPaperUrl(question.paper_id, question.page_number)} target="_blank" rel="noreferrer"
                                    className="text-sm font-medium text-[#087b62] underline underline-offset-4">
                                    {question.year} {question.exam} · Q{question.question_number} PDF
                                  </a>
                                  <p className="mt-1 whitespace-pre-line break-words text-sm leading-6">{question.text}</p>
                                  <FindNotes module={prediction.module} questions={[question]} />
                                </li>
                              ))}
                            </ul>
                          </div>
                        </details>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {/* =====================================================
            LIBRARY
        ===================================================== */}

        {mainView === "study" && <StudyCentre selected={studyId} open={id => navigate("study", id)} library={() => navigate("notes")} />}
        {mainView === "notes" && <NotesLibrary modules={availableModules}
          study={id => navigate("study", id)} />}

        {mainView === "practice" && <Practice browse={moduleBrowser} api={API} questions={practiceQuestions} papers={papers} url={getPaperUrl} />}

        {mainView === "library" && (
        <section aria-labelledby="library-title">

          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">

            <div>

              <h1 id="library-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Past papers
              </h1>

            </div>

            {!loadingPapers && !papersError && (
              <span
                role="status"
                className="text-sm tabular-nums text-[#576b66]"
              >
                {hasLibraryFilters
                  ? `${filteredPapers.length} of ${papers.length} papers`
                  : `${papers.length} ${papers.length === 1 ? "paper" : "papers"}`}
              </span>
            )}
          </div>

          {!loadingPapers && !papersError && papers.length > 0 && (
            <fieldset className="mb-5 rounded-2xl border border-[#dce4e1] bg-[#ffffff] p-4">
              <legend className="sr-only">
                Filter past papers
              </legend>
              <div className="grid items-end gap-3 sm:grid-cols-3">
                {[
                  { label: "Module", value: libraryModule, options: availableModules, setValue: setLibraryModule },
                  { label: "Year", value: libraryYear, options: indexedYears, setValue: setLibraryYear },
                  { label: "Exam", value: libraryExam, options: libraryExams, setValue: setLibraryExam },
                ].map(({ label, value, options, setValue }) => (
                  <label key={label} className="grid min-w-0 gap-1.5 text-sm text-[#334a44]">
                    {label}
                    <select
                      value={value}
                      onChange={(event) => {
                        setValue(event.target.value);
                        if (label === "Module" && event.target.value) setOpenModules([event.target.value]);
                      }}
                      className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-3 py-2.5 text-[#142722] focus-visible:outline-2 focus-visible:outline-[#087b62]"
                    >
                      <option value="">All {label.toLowerCase()}s</option>
                      {value && !options.some((option) => String(option) === value) && (
                        <option value={value}>{value}</option>
                      )}
                      {options.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {hasLibraryFilters && (
                  <button
                    type="button"
                    onClick={clearLibraryFilters}
                    className="justify-self-start rounded-xl px-3 py-2.5 text-sm text-[#334a44] underline underline-offset-4 hover:text-[#142722]"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </fieldset>
          )}

          {loadingPapers ? (

            <div className="rounded-2xl border border-[#dce4e1] bg-[#ffffff] p-8">

              <div className="flex items-center gap-3">

                <div className="h-2 w-2 animate-pulse rounded-full bg-[#3d684e]" />

                <p role="status" className="text-sm text-[#576b66]">
                  Loading indexed papers...
                </p>

              </div>

            </div>

          ) : papersError ? (

            <div className="rounded-2xl border border-red-400 bg-red-100 p-8">

              <p role="alert" className="text-sm text-red-800">
                {papersError}
              </p>

              <button
                onClick={retryPapers}
                className="mt-4 rounded-lg border border-[#cbd7d3] bg-[#ffffff] px-4 py-2 text-sm text-[#142722] transition hover:bg-[#f1f7f5]"
              >
                Retry
              </button>

            </div>

          ) : papers.length === 0 ? (

            <div className="rounded-2xl border border-dashed border-[#dce4e1] bg-[#ffffff] p-12 text-center">

              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#dce4e1] bg-[#f3f7f6] text-[#576b66]">
                <Folder size={22} />
              </div>

              <p className="mt-4 font-medium text-[#334a44]">
                No papers uploaded yet.
              </p>

              <p className="mt-2 text-sm text-[#576b66]">
                <button type="button" onClick={() => navigate("upload")} className="font-medium text-[#087b62] underline underline-offset-4">Add a paper</button> to start your library.
              </p>

            </div>

          ) : filteredPapers.length === 0 ? (
            <p className="rounded-2xl border border-[#dce4e1] bg-[#ffffff] p-8 text-center text-sm text-[#334a44]">
              No papers match these filters.
            </p>
          ) : (

            <div className="divide-y divide-[#dce4e1] overflow-hidden rounded-lg border border-[#dce4e1]">

              {Object.keys(groupedPapers)
                .sort()
                .map((moduleName) => {
                  const modulePapers =
                    groupedPapers[moduleName];

                  const isOpen =
                    openModules.includes(moduleName);

                  const moduleYears = Array.from(
                    new Set(
                      modulePapers.map(
                        (paper) => paper.year
                      )
                    )
                  ).sort((a, b) => b - a);

                  return (

                    <div
                      key={moduleName}
                      className="bg-[#ffffff]"
                    >

                      <button
                        aria-expanded={isOpen}
                        onClick={() =>
                          toggleModule(moduleName)
                        }
                        className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left sm:px-5 transition hover:bg-[#f1f7f5]"
                      >

                        <div className="min-w-0">

                          <div className="flex flex-wrap items-center gap-3">

                            <Folder size={18} className="text-[#08785f]" />
                            <h3 className="text-base font-semibold">
                              {moduleName}
                            </h3>

                            <span className="rounded-full border border-[#dce4e1] bg-[#f3f7f6] px-2.5 py-1 text-xs text-[#576b66]">
                              {modulePapers.length}{" "}
                              {modulePapers.length === 1
                                ? "paper"
                                : "papers"}
                            </span>

                          </div>

                          <p className="mt-2 text-sm text-[#576b66]">
                            {moduleYears.length > 0
                              ? `${moduleYears[moduleYears.length - 1]}–${moduleYears[0]}`
                              : "No years available"}
                          </p>

                        </div>

                        <span className="text-[#576b66]">
                          <ChevronRight size={19} className={isOpen ? "rotate-90" : ""} />
                        </span>

                      </button>

                      {isOpen && (

                        <div className="border-t border-[#dce4e1]">

                          {modulePapers.map((paper) => (

                            <div
                              key={paper.id}
                              className="flex flex-col justify-between gap-4 border-b border-[#dce4e1] px-6 py-5 last:border-b-0 md:flex-row md:items-center"
                            >

                              <div>

                                <p className="font-medium text-[#203d36]">
                                  {paper.year} · {paper.exam}
                                </p>

                                <p className="mt-2 break-all text-xs text-[#576b66]">
                                  {paper.original_filename}
                                </p>
                                {!paper.original_filename.toLowerCase().endsWith(".pdf") &&
                                  <a className="text-sm underline" href={API + "/papers/" + paper.id + "/download"}>Download original</a>}

                              </div>

                              <div className="flex shrink-0 items-center gap-3">

                                <a
                                  href={getPaperUrl(paper.id)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 rounded-lg border border-[#cbd7d3] bg-[#f3f7f6] px-4 py-2 text-sm text-[#334a44] transition hover:border-[#83ae9f] hover:bg-[#f1f7f5]"
                                >
                                  Open PDF
                                  <span aria-hidden="true">↗</span>
                                </a>

                                <button
                                  onClick={() =>
                                    handleDeletePaper(paper.id)
                                  }
                                  disabled={
                                    deletingPaperId === paper.id
                                  }
                                  className="rounded-lg border border-red-400 bg-red-100 px-4 py-2 text-sm font-medium text-red-800 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {deletingPaperId === paper.id
                                    ? "Deleting..."
                                    : "Delete"}
                                </button>

                              </div>

                            </div>

                          ))}

                        </div>

                      )}

                    </div>

                  );
                })}

            </div>

          )}

        </section>

        )}

        {/* =====================================================
            UPLOAD
        ===================================================== */}


        {mainView === "upload" && (
        <section aria-labelledby="upload-title" className="max-w-3xl">

          <div className="mb-6">

            <h1 id="upload-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Add a paper
              </h1>

            <p className="mt-2 text-sm text-[#576b66]">
              Upload a paper with numbered questions. Use Module notes to store other files.
            </p>

          </div>

          <div className="rounded-lg border border-[#dce4e1] bg-[#ffffff] p-4 sm:p-6">

            {/* =================================================
                MODULE DROPDOWN
            ================================================= */}

            <div>

              <label htmlFor="upload-module" className="mb-2 block text-sm font-medium text-[#334a44]">
                Module
              </label>

              <select
                id="upload-module"
                value={addingNewModule ? "__new__" : module}
                onChange={(event) => {
                  const value = event.target.value;

                  setMessage("");

                  if (value === "__new__") {
                    setAddingNewModule(true);
                    setModule("");
                  } else {
                    setAddingNewModule(false);
                    setModule(value);
                  }
                }}
                className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-4 py-3.5 text-[#142722] outline-none transition focus:border-[#139073] focus:ring-1 focus:ring-[#139073]"
              >

                <option value="">
                  Select a module
                </option>

                {availableModules.map((moduleName) => (
                  <option
                    key={moduleName}
                    value={moduleName}
                  >
                    {moduleName}
                  </option>
                ))}

                <option value="__new__">
                  + Add new module
                </option>

              </select>

              {addingNewModule && (

                <div className="mt-4">

                  <label htmlFor="new-module" className="mb-2 block text-sm font-medium text-[#334a44]">
                    New module code
                  </label>

                  <input
                    id="new-module"
                    type="text"
                    value={module}
                    onChange={(event) =>
                      setModule(
                        event.target.value.toUpperCase()
                      )
                    }
                    placeholder="e.g. CS404"
                    className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-4 py-3.5 text-[#142722] outline-none transition placeholder:text-[#576b66] focus:border-[#139073] focus:ring-1 focus:ring-[#139073]"
                  />

                  <p className="mt-2 text-xs text-[#576b66]">
                    New modules will appear in the dropdown after
                    their first paper is uploaded.
                  </p>

                </div>

              )}

            </div>

            {/* =================================================
                YEAR AND EXAM DROPDOWNS
            ================================================= */}

            <div className="mt-5 grid gap-5 md:grid-cols-2">

              {/* Year */}

              <div>

                <label htmlFor="upload-year" className="mb-2 block text-sm font-medium text-[#334a44]">
                  Year
                </label>

                <select
                  id="upload-year"
                  value={year}
                  onChange={(event) => {
                    setYear(event.target.value);
                    setMessage("");
                  }}
                  className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-4 py-3.5 text-[#142722] outline-none transition focus:border-[#139073] focus:ring-1 focus:ring-[#139073]"
                >

                  <option value="">
                    Select a year
                  </option>

                  {uploadYears.map((yearValue) => (
                    <option
                      key={yearValue}
                      value={yearValue}
                    >
                      {yearValue}
                    </option>
                  ))}

                </select>

              </div>

              {/* Exam */}

              <div>

                <label htmlFor="upload-exam" className="mb-2 block text-sm font-medium text-[#334a44]">
                  Exam
                </label>

                <select
                  id="upload-exam"
                  value={exam}
                  onChange={(event) => {
                    setExam(event.target.value);
                    setMessage("");
                  }}
                  className="w-full rounded-xl border border-[#cbd7d3] bg-[#ffffff] px-4 py-3.5 text-[#142722] outline-none transition focus:border-[#139073] focus:ring-1 focus:ring-[#139073]"
                >

                  <option value="">
                    Select an exam
                  </option>

                  {uploadExams.map((examName) => (
                    <option
                      key={examName}
                      value={examName}
                    >
                      {examName}
                    </option>
                  ))}

                </select>

              </div>

            </div>

            {/* =================================================
                PDF SELECTOR
            ================================================= */}

            <label className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#cbd7d3] bg-[#f3f7f6] px-6 py-14 text-center transition hover:border-[#139073] hover:bg-[#f3f7f6]">

              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-[#dce4e1] bg-[#ffffff] text-[#576b66]">
                <FileUp size={22} />
              </div>

              <span className="text-base font-medium">
                {file
                  ? file.name
                  : "Choose a file"}
              </span>

              <span className="mt-2 text-sm text-[#576b66]">
                {file
                  ? "File selected and ready to upload"
                  : "PDF, Word, PowerPoint, Excel, CSV, text or images · 50 MB maximum"}
              </span>

              <input
                type="file"
                key={file ? "selected" : "empty"}
                className="sr-only"
                onChange={(event) => {
                  const selectedFile =
                    event.target.files?.[0];

                  if (selectedFile) {
                    setFile(selectedFile);
                    setMessage("");
                  }
                }}
              />

            </label>

            {/* Upload button */}

            <button
              onClick={handleUpload}
              disabled={
                uploading ||
                !file ||
                !module.trim() ||
                !year ||
                !exam
              }
              className="mt-6 w-full rounded-xl bg-[#087b62] px-5 py-3 font-semibold text-white transition hover:bg-[#05614e] disabled:cursor-not-allowed disabled:bg-[#e3ebe8] disabled:text-[#576b66]"
            >
              {uploading
                ? "Uploading..."
                : "Upload and index paper"}
            </button>

            {message && (
              <div role="status" className="mt-5 rounded-xl border border-[#dce4e1] bg-[#f3f7f6] px-4 py-3">
                <p className="text-sm text-[#576b66]">
                  {message}
                </p>
              </div>
            )}

          </div>

        </section>

        )}
        </main>
    </div>
  );
}
