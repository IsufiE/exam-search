"use client";

import { Download, ArrowUpToLine, ArrowUp, ArrowDown, GripVertical, ArrowUpRight, BookOpenText, FileText, FileUp, LoaderCircle, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type Note = {
  has_source: boolean; completed: number;
  id: string; module: string; filename: string; pages: number; indexed: number;
};
export type NoteHit = {
  id: number; note_id: string; filename: string; page: number; excerpt: string; lines: string;
  keywords: string[]; task: string; reason: string; focus: string;
};
export type NoteQuery = { topic?: string; question_ids?: string[] };
type Matches = { has_notes: boolean; results: NoteHit[][] };
const api = "/api/notes";
const action = "inline-flex items-center gap-2 text-sm font-semibold text-[#08785f] hover:underline underline-offset-4";

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(api + path, { cache: "no-store", ...init });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail :
      "Could not reach your notes. Check that Exam Search is running and try again.");
  }
  return res.json();
}

export function lookupNotes(module: string, queries: NoteQuery[]) {
  return request<Matches>("/matches", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ module, queries }),
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function NotesUpload({ module, onUploaded, onBusy }: {
  module: string; onUploaded: () => void; onBusy?: (busy: boolean) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  async function upload() {
    if (!module || !files.length || status) return;
    onBusy?.(true);
    setMessages([]);
    let added = 0;
    for (const [index, file] of files.entries()) {
      setStatus(`Indexing ${index + 1} of ${files.length} · ${file.name}`);
      try {
        if (file.size > 50 * 1024 * 1024) throw Error("Each file must be 50 MB or smaller.");
        const data = new FormData();
        data.append("module", module);
        data.append("file", file);
        const note = await request<Note & { ocr_unavailable: boolean }>("", { method: "POST", body: data });
        added++;
        setMessages(current => [...current, !note.pages ? file.name + " · Saved for download only." :
          `${note.module} · ${note.filename} · Indexed ${note.indexed} of ${note.pages} pages.${note.ocr_unavailable ? " OCR unavailable. Scanned text may be missing." : ""}`]);
      } catch (error) {
        setMessages(current => [...current, file.name + " · " + errorMessage(error)]);
      }
    }
    setStatus("");
    setFiles([]);
    if (input.current) input.current.value = "";
    onBusy?.(false);
    if (added) onUploaded();
  }

  return <div className="mt-4">
    <label className="relative flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed border-[#9fbbb1] bg-[#f7fbf9] px-4 py-5 text-center hover:bg-[#eff8f4]">
      <FileUp size={23} className="text-[#08785f]" />
      <span className="max-w-full text-sm font-semibold [overflow-wrap:anywhere]">{files.length ? files.map(f => f.name).join(", ") : "Choose files or drop them here"}</span>
      <span className="text-xs font-normal text-[#576b66]">Any file type · 50 MB per file</span>
      <input type="file" multiple ref={input} aria-label="Select notes files"
        disabled={!!status} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        onChange={event => { setFiles(Array.from(event.target.files || [])); setMessages([]); }} />
    </label>
    <p className="mt-2 text-xs text-[#576b66]">Preview PDFs, Excel, Word, PowerPoint, CSV, images and text. Other files are saved for download.</p>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <span role="status" className="min-w-0 flex-1 text-sm text-[#576b66] [overflow-wrap:anywhere]">
        {status || (module ? `Adding to ${module}` : "Choose a module to continue.")}
      </span>
      <button type="button" className="text-white" disabled={!module || !files.length || !!status} onClick={upload}>
        {status ? <LoaderCircle size={16} className="animate-spin" /> : <FileUp size={16} />}
        {status ? "Indexing…" : "Upload notes"}
      </button>
    </div>
    <div aria-live="polite">{messages.map((message, index) =>
      <p className="mt-2 text-sm" key={index}>{message}</p>)}</div>
  </div>;
}

export function NotesLibrary({ modules, study }: { modules: string[]; study: (id: string) => void }) {
  const [drag, setDrag] = useState<Note | null>(null);
  const [over, setOver] = useState("");
  const [notice, setNotice] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [selected, setSelected] = useState("");
  const [newCode, setNewCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const codes = [...new Set([...modules, ...notes.map(n => n.module)])].sort();
  const moduleCode = selected === "+" ? newCode.trim().toUpperCase() : selected;
  const visible = notes.filter(n => !moduleCode || n.module === moduleCode);
  useEffect(() => {
    const controller = new AbortController();
    request<Note[]>("", { signal: controller.signal }).then(data => {
      setNotes(data); setError("");
    }).catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)); });
    return () => controller.abort();
  }, [version]);

  async function move(note: Note, destination: number) {
    const group = notes.filter(item => item.module === note.module);
    const start = group.indexOf(note);
    if (busy || start < 0 || start === destination || destination < 0 || destination >= group.length) return;
    group.splice(start, 1);
    group.splice(destination, 0, note);
    setBusy(true);
    setNotice("");
    try {
      await request("/order?module=" + encodeURIComponent(note.module), {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(group.map(n => n.id)),
      });
      const offset = notes.findIndex(n => n.module === note.module);
      setNotes(notes.map((n, i) => n.module === note.module ? group[i - offset] : n));
      setNotice(`Saved · ${note.module} · ${note.filename} moved to position ${destination + 1}`);
    } catch (err) {
      setNotice(errorMessage(err));
      setVersion(v => v + 1);
    } finally { setBusy(false); }
  }

  async function remove(note: Note) {
    if (!window.confirm(`Remove ${note.filename} and its indexed pages from ${note.module}? Your original file on disk will be unchanged.`)) return;
    setBusy(true);
    try {
      await request("/" + note.id, { method: "DELETE" });
      if (!modules.includes(selected) && visible.length === 1) setSelected("");
      setVersion(v => v + 1);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <section>
    <header className="page-heading"><div>
      <h1>Module notes</h1>
      <p>Organise lectures by module, track your progress and find pages for past questions.</p>
    </div></header>
    <div className="panel">
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5">Module
          <select value={selected} disabled={busy} onChange={event => { setSelected(event.target.value); setNewCode(""); }}>
            <option value="">All modules</option>
            {codes.map(code => <option key={code}>{code}</option>)}
            <option value="+">Add a module…</option>
          </select>
        </label>
        {selected === "+" && <label className="grid gap-1.5">Module code
          <input value={newCode} maxLength={100} disabled={busy} placeholder="e.g. CS404"
            onChange={event => setNewCode(event.target.value.toUpperCase())} />
        </label>}
      </div>
      <NotesUpload module={moduleCode} onBusy={setBusy} onUploaded={() => {
        setVersion(v => v + 1);
      }} />
    </div>
    <h2 className="mt-8 mb-3">{moduleCode || "All modules"} · {visible.length} {visible.length === 1 ? "document" : "documents"}</h2>
    {error ? <p role="alert">{error} <button type="button" className={action} onClick={() => setVersion(v => v + 1)}>Retry</button></p> :
      <div className="panel divide-y divide-[#dce4e1]">
        {!visible.length && <div className="flex items-start gap-3 text-sm text-[#576b66]">
          <BookOpenText size={22} />
          <p>No notes here yet. Once indexed, your notes are searchable only within their module.
            Look for <strong>Find in my notes</strong> in Search, Trends, Practice and the Exam predictor.</p>
        </div>}
        {visible.length > 0 && <div className="pb-3 text-sm text-[#576b66]">
          Drag the handle or use the arrows to change the order within each module.
          <p role="status" className="mt-1 text-xs">{notice}</p>
        </div>}
        {visible.map(note => {
          const group = notes.filter(n => n.module === note.module);
          const index = group.indexOf(note);
          return <div key={note.id} className={"flex flex-wrap items-center gap-3 py-4 last:pb-0 " +
              (over === note.id ? "bg-[#ecf9ef] outline-2 outline-[#08785f]" : "")}
            onDragOver={event => {
              if (drag?.module === note.module && !busy) {
                event.preventDefault(); setOver(note.id);
              }
            }}
            onDrop={event => {
              event.preventDefault();
              if (drag?.module === note.module) void move(drag, index);
              setOver(""); setDrag(null);
            }}>
            <span draggable={!busy && group.length > 1} className="flex cursor-grab items-center gap-1 text-sm text-[#587069]"
              title="Drag to reorder" onDragStart={event => {
                event.dataTransfer.setData("text/plain", note.id);
                event.dataTransfer.effectAllowed = "move"; setDrag(note);
              }} onDragEnd={() => {setDrag(null); setOver("");}}>
              <GripVertical size={18}/>{index + 1}
            </span>
            <div className="min-w-0 flex-[1_1_220px]">
              <a className={action + " max-w-full"} href={api + "/" + note.id + (note.pages ? "/file" : "/download")} target="_blank" rel="noreferrer">
                <span className="min-w-0 [overflow-wrap:anywhere]">{note.filename}</span><ArrowUpRight size={15} />
              </a>
              <p className="mt-1 text-sm text-[#576b66]">{note.module} · {note.pages ? `${note.indexed} of ${note.pages} pages indexed` : "Download only"}</p>
            </div>
            <div className="ml-auto flex items-center gap-1">
              {note.has_source && <a className="secondary-action" title="Download original" aria-label={"Download " + note.filename} href={api + "/" + note.id + "/download"}><Download size={16}/>{!note.pages && "Download"}</a>}
              {!!note.pages && <button type="button" className="secondary-action" onClick={() => study(note.id)}>
                <BookOpenText size={16}/> Study
              </button>}
              {group.length > 2 && <button type="button" disabled={busy || index === 0}
                className="rounded-lg p-2 text-[#36554c] hover:bg-[#e4f6ed] disabled:opacity-30"
                title="Move to top" aria-label={`Move ${note.filename} to top`}
                onClick={() => move(note, 0)}><ArrowUpToLine size={17}/></button>}
              {[-1, 1].map(delta => <button key={delta} type="button"
                disabled={busy || !group[index + delta]}
                className="rounded-lg p-2 text-[#36554c] hover:bg-[#e4f6ed] disabled:opacity-30"
                aria-label={`Move ${note.filename} ${delta < 0 ? "up" : "down"}`}
                onClick={() => move(note, index + delta)}>
                {delta < 0 ? <ArrowUp size={17}/> : <ArrowDown size={17}/>}
              </button>)}
              <button type="button" disabled={busy} aria-label={"Remove " + note.filename} title="Remove notes"
                className="rounded-lg p-2 text-[#576b66] hover:bg-red-50 hover:text-red-800" onClick={() => remove(note)}>
                <Trash2 size={17} />
              </button>
            </div>
          </div>;
        })}
      </div>}
  </section>;
}

function Highlight({ text, keywords }: { text: string; keywords: string[] }) {
  const words = new Set(keywords.map(word => word.toLowerCase()));
  return <>{text.split(/([\p{L}\p{N}]+)/u).map((part, i) =>
    words.has(part.toLowerCase()) ? <mark key={i}>{part}</mark> : part
  )}</>;
}

function StudyPages({ hits, scope, compact }: { hits: NoteHit[]; scope: string; compact: boolean }) {
  const [checked, setChecked] = useState<string[]>(() => {
    if (compact) return [];
    try {
      const saved = JSON.parse(localStorage.getItem(scope) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const [warning, setWarning] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? hits : hits.slice(0, 1);
  const groups = new Map<string, NoteHit[]>();
  const pageKey = (hit: NoteHit) => hit.note_id + "/" + hit.page;
  for (const hit of visible) {
    const group = groups.get(hit.note_id) ?? [];
    group.push(hit);
    groups.set(hit.note_id, group);
  }
  const done = visible.filter(hit => checked.includes(pageKey(hit))).length;
  function toggle(key: string) {
    const next = checked.includes(key) ? checked.filter(item => item !== key) : [...checked, key];
    setChecked(next);
    try { localStorage.setItem(scope, JSON.stringify(next)); }
    catch { setWarning(true); }
  }
  return <div className="study-pages">
    {!compact && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#49645b]">
      <span>Open the highlighted page, then tick it when you’ve revised it.</span>
      <strong aria-live="polite">{expanded ? `${done} of ${visible.length} studied` : done ? "Studied" : ""}</strong>
    </div>}
    {warning && <p role="status">Progress could not be saved in this browser.</p>}
    {Array.from(groups, ([id, pages]) => <section key={id} className="mt-3 overflow-hidden rounded-xl border border-[#d6e7df] bg-white">
      <header className="flex items-center justify-between gap-2 bg-[#eef6f2] px-3 py-2">
        <h4 className="flex min-w-0 items-center gap-2 text-sm font-semibold [overflow-wrap:anywhere]">
          <FileText size={16} />{pages[0].filename}
        </h4>
        <a className="shrink-0 text-xs underline" href={api + "/" + id + "/file"} target="_blank" rel="noreferrer">Full PDF</a>
      </header>
      <ul className="divide-y divide-[#e0ebe6]">
        {pages.map(hit => {
          const key = pageKey(hit);
          const done = checked.includes(key);
          return <li key={key} className="flex items-start gap-3 px-3 py-3 text-sm">
            {!compact && <input type="checkbox" className="mt-1 size-4 shrink-0 cursor-pointer accent-[#08785f]"
              checked={done} aria-label={`Studied ${hit.filename} page ${hit.page}`} onChange={() => toggle(key)} />}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <a className={action + " rounded-md bg-[#daf2e7] px-2 py-1 text-xs"}
                  href={`${api}/${id}/pages/${hit.id}?lines=${hit.lines}`} target="_blank" rel="noreferrer">
                  Page {hit.page}<ArrowUpRight size={13} />
                </a>
                <strong className={done ? "text-[#587069] line-through" : ""}>{hit.task}</strong>
                {!compact && expanded && hit === hits[0] && <span className="text-xs font-medium text-[#08785f]">Start here</span>}
              </div>
              {!compact && <p className="mt-1 text-[13px] leading-5 text-[#49645b]">{hit.reason}</p>}
              <details className="study-excerpt">
                <summary>View excerpt</summary>
                <p className="whitespace-pre-line rounded-md bg-[#f5f8f7] p-3 leading-6">
                  <Highlight text={hit.excerpt} keywords={hit.keywords} />
                </p>
              </details>
              {!compact && <blockquote className="mt-1 border-l-2 border-[#b4dacc] pl-2 text-[13px] leading-5 text-[#435a54] [overflow-wrap:anywhere]">
                <Highlight text={hit.focus} keywords={hit.keywords} />
              </blockquote>}
            </div>
          </li>;
        })}
      </ul>
    </section>)}
    {hits.length > 1 && <button type="button" className={action + " mt-2 py-1 text-xs"}
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Show best match only" : "Show other matches"}
    </button>}
  </div>;
}

export function PageMatches({ hits, compact = false, scope = "" }: {
  hits: NoteHit[]; compact?: boolean; scope?: string;
}) {
  if (!hits.length) return <p className="py-2 text-sm text-[#576b66]">
    {compact ? "No close page match" : "No close matches in the indexed pages. Try adding another lecture."}
  </p>;
  return <StudyPages key={scope} hits={hits} compact={compact} scope={scope} />;
}

export function FindNotes({ module, topic, questions }: {
  module: string; topic?: string; questions: { id: string; text?: string }[];
}) {
  const comparison = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<Matches | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function find() {
    setLoading(true); setError("");
    try {
      setResult(await lookupNotes(module, [{ topic, question_ids: questions.slice(0, 6).map(q => q.id) }]));
    } catch (err) { setError(errorMessage(err)); }
    finally { setLoading(false); }
  }
  return <div className="my-2 text-sm">
    <button className={action} type="button" disabled={loading} aria-expanded={!!result}
      onClick={() => result ? setResult(null) : find()}>
      <BookOpenText size={17} />{loading ? "Finding pages…" : result ? "Hide study pages" : "Find in my notes"}
    </button>
    {error && <p role="alert">{error}</p>}
    {result && <section className="mt-2 rounded-xl border border-[#d6e7df] bg-[#f7fbf9] px-4 py-3">
      <h3 className="font-semibold">{module} · {topic || "Recommended study page"}</h3>
      {result.results[0]?.length > 0 && <>
        <button className="secondary-action my-2" onClick={()=>comparison.current?.showModal()}>Study side by side</button>
        <dialog ref={comparison} className="compare" aria-label="Compare questions and notes">
          <div className="flex items-center justify-between p-3"><strong>{module} · {topic || "Question review"}</strong>
            <button type="button" className="secondary-action" onClick={()=>comparison.current?.close()}>Close</button></div>
          <div className="compare-columns">
            <section>{questions.map(q=><p key={q.id} className="mb-5 whitespace-pre-line">{q.text}</p>)}</section>
            <section>{result.results[0].map(hit=><div key={hit.id} className="mb-4">
              <a className="underline" target="_blank" rel="noreferrer" href={api+"/"+hit.note_id+"/pages/"+hit.id+"?lines="+hit.lines}>{hit.filename} · Page {hit.page} ↗</a>
              <p className="my-2">{hit.excerpt}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" alt={"Lecture page "+hit.page} src={api+"/"+hit.note_id+"/preview/"+hit.page}/>
            </div>)}</section>
          </div>
        </dialog>
      </>}
      {result.has_notes ? (
        <PageMatches hits={result.results[0]} scope={"exam-search.pages.v1." +
          JSON.stringify([module, topic, questions.map(q => q.id).sort()])} />
      ) : <>
        <p className="mt-1">Upload searchable notes for {module} to find matching pages here.</p>
        <NotesUpload module={module} onUploaded={find} />
      </>}
    </section>}
  </div>;
}
