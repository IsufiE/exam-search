"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Bookmark, BookOpenText, Check, ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import { type Note, request } from "./study-notes";

type Progress = { page: number; memo: string; pinned: number; done: number; };
type Change = { pinned?: boolean; done?: boolean; memo?: string };
type Page = { number: number; text: string; progress: Progress | null };
type Guide = { pages: Page[]; note: Pick<Note, "module" | "filename"> };
const muted = "text-sm text-[#576b66]";
const link = "inline-flex items-center gap-1 text-sm font-semibold text-[#08785f] hover:underline";
const issue = (err: unknown) => err instanceof Error ? err.message : "Could not load notes. Please retry.";

function Preview({id, page}: {id: string; page: Page}) {
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  if (failed) return <p role="alert" className="p-5">Preview unavailable. Open the PDF to read this page.</p>;
  return <div className="overflow-auto bg-[#edf4f1] max-h-[72vh]">
    <button className={zoom ? "block w-[200%] cursor-zoom-out" : "block w-full cursor-zoom-in"}
      aria-label={zoom ? "Zoom out" : "Zoom in"} onClick={() => setZoom(!zoom)}>
      {/* Local page images are already rendered at reading resolution. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="block w-full" src={`/api/notes/${id}/preview/${page.number}`}
        alt={`Lecture page ${page.number}`} onError={() => setFailed(true)}/>
    </button>
  </div>;
}

function Memo({ page, save, busy, draft, edit }: {
  draft: string; edit: (value: string) => void; page: Page; save: (value: string) => Promise<boolean>; busy: boolean }) {
  const saved = page.progress?.memo || "";
  return <details className="study-excerpt" open={saved || draft ? true : undefined}>
    <summary>{saved ? "My notes" : "Add a note"}</summary>
    <textarea aria-label={`Personal notes for page ${page.number}`} maxLength={5000} className="w-full"
      placeholder="Explain it in your own words or jot down a question…" value={draft}
      onChange={event => edit(event.target.value)} />
    <button className="secondary-action mt-2 disabled:opacity-50" disabled={draft === saved || busy}
      onClick={() => save(draft)}>{saved && draft === saved ? "Saved" : "Save note"}</button>
  </details>;
}

function exportGuide(guide: Guide, pages: Page[]) {
  const lines = [guide.note.module + " · " + guide.note.filename, ...pages.map(p => [
    "Page " + p.number + (p.progress?.pinned ? " ★" : ""),
    p.text || "Check the original page.",
    p.progress?.memo ? "My notes — " + p.progress.memo : "",
  ].filter(Boolean).join("\n"))];
  const url = URL.createObjectURL(new Blob([lines.join("\n\n")], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = guide.note.filename + "-study.txt"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Reader({ id, back }: { id: string; back: () => void }) {
  const [guide, setGuide] = useState<Guide | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [selected, select] = useState(() => {
    try { return Number(localStorage.getItem("reader.page." + id)) || 1; }
    catch { return 1; }
  });
  function goTo(number: number) {
    select(number);
    try { localStorage.setItem("reader.page." + id, String(number)); }
    catch { /* Reading also works when browser storage is disabled. */ }
  }
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<Guide>("/" + id + "/study", { signal: controller.signal }).then(setGuide)
      .catch(err => { if (!controller.signal.aborted) setError(issue(err)); });
    return () => controller.abort();
  }, [id]);

  async function save(page: Page, change: Change) {
    setBusy(true); setError("");
    try {
      const progress = await request<Progress>(`/${id}/study/${page.number}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change),
      });
      setGuide(old => old && ({ ...old, pages: old.pages.map(p => p.number === page.number ? { ...p, progress } : p) }));
      return true;
    } catch (err) { setError(issue(err)); return false; }
    finally { setBusy(false); }
  }
  const goBack = <button className={link + " mb-4"} onClick={back}><ChevronLeft size={16}/> All lectures</button>;
  if (!guide) return <>{goBack}<p role="status">{error || "Opening lecture…"}</p></>;
  const pages = guide.pages;
  const visible = pages.filter(p => (filter === "all" || (filter === "pinned" ? p.progress?.pinned : !p.progress?.done))
    && (p.text + " " + (p.progress?.memo || "")).toLowerCase().includes(search.trim().toLowerCase()));
  const done = pages.filter(p => p.progress?.done).length;
  const page = visible.find(p => p.number === selected) ?? visible.find(p => p.number >= selected) ?? visible[0];
  const index = visible.indexOf(page);
  return <section className="study-reader">
    <div className="flex items-baseline justify-between gap-3">
      {goBack}
      <span className={muted}>{guide.note.module} · {done} of {pages.length} pages studied</span>
    </div>
    <h1 title={guide.note.filename}>{guide.note.filename.replace(/\.[^.]+$/, "")}</h1>
    <progress className="practice-progress mt-3 mb-4" aria-label="Lecture progress" value={done} max={pages.length}/>
    {error && <p role="alert" className="mb-3 text-red-800">{error}</p>}
    <div className="reader-tools flex flex-wrap items-center gap-3 mb-4">
          <input type="search" aria-label="Search lecture" placeholder="Search pages and notes"
            className="flex-[1_1_230px]" value={search} onChange={e => {setSearch(e.target.value); select(0);}}/>
          <select aria-label="Page filter" value={filter} onChange={e => {setFilter(e.target.value); select(0);}}>
            <option value="all">All pages</option><option value="pinned">Bookmarks</option><option value="unread">Unfinished</option>
          </select>
      <button className={link} disabled={!visible.length} onClick={() => exportGuide(guide, visible)}>
        <Download size={15}/>Export text</button>
    </div>
    {!page ? <p className="panel">No pages match these filters. <button className={link}
      onClick={() => {setSearch(""); setFilter("all");}}>Show all pages</button></p> :
      <article className="rounded-2xl border border-[#d6e5df] bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 border-b border-[#e1ebe7]">
          <div className="flex items-center gap-2">
            <button className="secondary-action" aria-label="Previous page" disabled={index === 0}
              onClick={() => goTo(visible[index-1].number)}><ChevronLeft size={16}/></button>
            <select aria-label="Jump to page" value={page.number} onChange={e => goTo(Number(e.target.value))}>
              {visible.map(p => <option key={p.number} value={p.number}>Page {p.number}</option>)}
            </select>
            <button className="secondary-action" aria-label="Next page" disabled={index === visible.length-1}
              onClick={() => goTo(visible[index+1].number)}><ChevronRight size={16}/></button>
            <span className={muted}>{visible.length === pages.length ? "of " + pages.length : (index+1) + " of " + visible.length + " matches"}</span>
          </div>
          <div className="flex gap-2">
            <button className="secondary-action" aria-label={"Bookmark page " + page.number}
              aria-pressed={!!page.progress?.pinned} disabled={busy} onClick={() => save(page,{pinned:!page.progress?.pinned})}>
              <Bookmark size={16} fill={page.progress?.pinned ? "currentColor" : "none"}/>
            </button>
            <button className="secondary-action" aria-pressed={!!page.progress?.done} disabled={busy}
              onClick={() => save(page,{done:!page.progress?.done})}>
              <Check size={16}/>{page.progress?.done ? "Studied" : "Mark studied"}
            </button>
          </div>
        </div>
        <Preview key={page.number} id={id} page={page}/>
        <div className="border-t border-[#e1ebe7] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <details className="study-excerpt flex-1">
              <summary>Page text</summary>
              <p className="my-3 whitespace-pre-wrap leading-7">{page.text || "No indexed text on this page."}</p>
            </details>
            <a className={link} href={`/api/notes/${id}/file#page=${page.number}`} target="_blank" rel="noreferrer">
              Open PDF<ArrowUpRight size={15}/></a>
          </div>
          <Memo key={page.number} page={page} busy={busy}
            draft={drafts[page.number] ?? page.progress?.memo ?? ""}
            edit={value => setDrafts(old => ({...old, [page.number]: value}))}
            save={memo => save(page, {memo})}/>
        </div>
      </article>}
  </section>;
}

export default function StudyCentre({ selected, open, library }: {
  selected: string; open: (id: string) => void; library: () => void;
}) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [module, setModule] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (selected) return;
    const controller = new AbortController();
    request<Note[]>("", { signal: controller.signal }).then(data => { setError(""); setNotes(data.filter(n => n.pages > 0)); })
      .catch(err => { if (!controller.signal.aborted) setError(issue(err)); });
    return () => controller.abort();
  }, [selected]);
  if (selected) return <Reader key={selected} id={selected} back={() => open("")}/>;
  const visible = notes?.filter(n => (!module || n.module === module) &&
    n.filename.toLowerCase().includes(search.trim().toLowerCase())) || [];
  const total = visible.reduce((n,item) => n + item.pages, 0);
  const completed = visible.reduce((n,item) => n + item.completed, 0);
  return <section>
    <header className="page-heading"><div><h1>Study centre</h1>
      <p>Read lecture pages, bookmark key examples and keep your notes alongside them.</p></div></header>
    {notes && <div className="study-overview">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h2>{completed.toLocaleString()} of {total.toLocaleString()} pages studied</h2>
          <p className="mt-1 text-sm text-[#b8e4d7]">{visible.length} {visible.length === 1 ? "lecture" : "lectures"}</p></div>
        <button className="secondary-action text-[#16473e]" onClick={library}><Plus size={16}/> Add or reorder notes</button>
      </div>
    <progress className="practice-progress mt-5" aria-label="Study progress" value={completed} max={total || 1}/>
    </div>}
    <div className="my-5 flex flex-wrap gap-3">
      <select aria-label="Module" value={module} onChange={e => setModule(e.target.value)}>
        <option value="">All modules</option>
        {[...new Set(notes?.map(n => n.module))].map(code => <option key={code}>{code}</option>)}
      </select>
      <input className="flex-[1_1_200px]" aria-label="Filter lectures" type="search" placeholder="Find a lecture"
        value={search} onChange={e => setSearch(e.target.value)}/>
    </div>
    {error ? <p role="alert">{error}</p> : !notes ? <p>Loading lectures…</p> : !visible.length ?
      <p className="panel">{notes.length ? "No lectures match these filters." : "Add a readable file to start studying. Download-only files are in Module notes."}</p> :
      <div className="grid gap-4 sm:grid-cols-2">{visible.map(n =>
        <button key={n.id} className="panel study-tile" onClick={() => open(n.id)}>
          <span className="flex items-center justify-between gap-2 text-sm font-medium text-[#08785f]">
            <BookOpenText size={19}/>{n.module}<ArrowUpRight className="ml-auto" size={18}/></span>
          <strong className="my-3 block text-base">{n.filename}</strong>
          <span className={muted}>{n.completed} / {n.pages} pages</span>
    <progress className="practice-progress mt-2" value={n.completed} max={n.pages} />
        </button>)}</div>}
  </section>;
}
