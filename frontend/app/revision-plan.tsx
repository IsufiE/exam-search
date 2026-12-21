"use client";

import { CalendarCheck, ChevronDown } from "lucide-react";
import { useState } from "react";
import type { PaperSection } from "./forecast-review";
import { readProgress } from "./practice";
import { lookupNotes, NotesUpload, PageMatches, type NoteHit } from "./study-notes";

type PlanTopic = {
  topic: string; estimate: number; position: string; question_ids: string[];
};
type Task = PlanTopic & { key: string; status: string; priority: number; hits: NoteHit[] };

function prioritise(items: PlanTopic[], progress: ReturnType<typeof readProgress>) {
  return items.map(item => {
    const ratings = item.question_ids.map(id => progress[id]?.rating).filter(Boolean);
    const review = ratings.some(r => r === "Needs work" || r === "Retry later");
    const status = review ? "Needs review" : ratings.length ? "Got it" : "Unrated";
    const priority = item.estimate + (review ? .25 : ratings.length ? -.25 : 0);
    const key = JSON.stringify([item.position, item.topic, [...item.question_ids].sort()]);
    return { ...item, priority, status, key };
  }).sort((a, b) => b.priority - a.priority);
}

export default function RevisionPlan({ module, session, year, position, topics, outline }: {
  module: string; session: string; year: string; position: string;
  topics: { topic: string; estimate: number; questions: { id: string }[] }[];
  outline?: PaperSection[];
}) {
  const sections = (outline || []).flatMap(section =>
    section.topics.map(item => ({ ...item, position: section.number })));
  const [byQuestion, setByQuestion] = useState(!!sections.length);
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(3);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const storageKey = "exam-search.plan.v1." + JSON.stringify([module, session, year, position]);
  const totalDays = Math.min(days, tasks.length);
  const completed = tasks.filter(task => done.includes(task.key)).length;

  async function generate(useSections: boolean) {
    setBusy(true); setError(""); setNotice(""); setTasks([]); setMissing(false);
    let progress = {};
    try {
      progress = readProgress();
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      if (Array.isArray(saved)) setDone(saved);
    } catch { setNotice("Browser storage unavailable. Practice ratings and saved progress may be missing."); }
    const items = useSections ? sections : topics.map(item => ({
      topic: item.topic, position, estimate: item.estimate, question_ids: item.questions.map(q => q.id),
    }));
    const sorted = prioritise(items, progress);
    try {
      const results: Task[] = [];
      for (let start = 0; start < sorted.length; start += 40) {
        const batch = sorted.slice(start, start + 40);
        const data = await lookupNotes(module, batch.map(t => ({
          topic: t.topic, question_ids: t.question_ids.slice(0, 6),
        })));
        setMissing(!data.has_notes);
        results.push(...batch.map((t, i) => ({ ...t, hits: data.results[i] })));
      }
      setTasks(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pages. Please try again.");
    } finally { setBusy(false); }
  }

  function toggle(key: string) {
    const next = done.includes(key) ? done.filter(item => item !== key) : [...done, key];
    setDone(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setNotice("Progress is only available until you leave this page."); }
  }

  return <section className="mt-5 rounded-xl border border-[#c7e4d8] bg-[#edf8f3] p-4">
    <button className="flex w-full items-center gap-3 text-left" type="button" aria-expanded={open}
      onClick={() => {
        setOpen(!open);
        if (!open && !tasks.length && !busy) void generate(byQuestion);
      }}>
      <CalendarCheck size={21} className="text-[#08785f]" />
      <span className="flex-1">
        <strong className="block text-sm">{open ? "Your revision plan" : "Find study pages & build a revision plan"}</strong>
        <span className="text-sm text-[#49645b]">Uses {module} notes, predictions and your practice ratings.</span>
      </span>
      <ChevronDown size={18} className={open ? "rotate-180" : ""} />
    </button>
    {open && <div className="mt-4">
      <div className="flex flex-wrap items-end gap-3">
        {!!sections.length && !!topics.length && <label className="grid gap-1">
          Topics
          <select disabled={busy} value={byQuestion ? "sections" : "all"} onChange={event => {
            const next = event.target.value === "sections";
            setByQuestion(next); void generate(next);
          }}>
            <option value="sections">Top 3 per question</option>
            <option value="all">Whole paper ranking</option>
          </select>
        </label>}
        <label className="grid gap-1">Study days
          <select value={days} onChange={event => setDays(Number(event.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 10, 14].map(day => <option key={day}>{day}</option>)}
          </select>
        </label>
        <button type="button" className="secondary-action" disabled={busy} onClick={() => generate(byQuestion)}>Refresh plan</button>
      </div>
      {busy && <p role="status" className="mt-3 text-sm">Looking for study pages…</p>}
      {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
      {notice && <p className="mt-3 text-sm">{notice}</p>}
      {missing && <div className="mt-4 rounded-lg bg-white p-4 text-sm">
        <p>Upload {module} notes to add page links to this plan.</p>
        <NotesUpload module={module} onUploaded={() => generate(byQuestion)} />
      </div>}
      {!!tasks.length && <>
        <p className="mt-4 text-sm">Higher estimates and questions marked for review come first.
          Tick each topic as you finish. Progress is saved in this browser.</p>
        <p className="mt-3 text-sm font-semibold" aria-live="polite">{completed} of {tasks.length} complete · {totalDays} study {totalDays === 1 ? "day" : "days"}</p>
        <progress value={completed} max={tasks.length} aria-label="Revision plan progress" className="practice-progress mt-2" />
        {Array.from({ length: totalDays }, (_, i) =>
          <section key={i} className="mt-5">
            <h3 className="mb-2 text-sm font-semibold">Day {i + 1}</h3>
            <div className="divide-y divide-[#dce4e1] rounded-xl border border-[#dce4e1] bg-white px-4">
              {tasks.slice(Math.ceil(i * tasks.length / totalDays), Math.ceil((i + 1) * tasks.length / totalDays))
                .map(task => <article key={task.key} className="py-3">
                  <label className="flex cursor-pointer flex-wrap items-center gap-2">
                    <input type="checkbox" checked={done.includes(task.key)} onChange={() => toggle(task.key)}
                      className="size-4 shrink-0 accent-[#08785f]" />
                    <span className={`min-w-0 flex-1 text-sm [overflow-wrap:anywhere] ${done.includes(task.key) ? "line-through" : ""}`}>
                      {task.position && "Q" + task.position + " · "}{task.topic}
                    </span>
                    <span className="text-xs font-normal text-[#576b66]">{task.status}</span>
                    <span className="text-sm text-[#08785f]">{Math.round(task.estimate * 100)}%</span>
                  </label>
                  {!missing && <PageMatches hits={task.hits} compact />}
                </article>)}
            </div>
          </section>)}
      </>}
    </div>}
  </section>;
}
