import { FindNotes } from "./study-notes";
import { useState } from "react";
export type TrendQuestion = {
  id: string;
  paper_id: string;
  year: number;
  exam: string;
  question_number: string;
  page_number: number | null;
  text: string;
};

export type TrendTopic = {
  id: string;
  topic: string;
  question_count: number;
  appearance_count: number;
  years: number[];
  cohesion: number;
  questions: TrendQuestion[];
};

export type TrendResponse = {
  module: string;
  question_number: string | null;
  papers_analysed: number;
  papers_years: number[];
  years_analysed: number;
  questions_analysed: number;
  topic_count: number;
  similarity_threshold: number;
  minimum_years: number;
  topics: TrendTopic[];
};



export const allYears = { mode: "all", start: "", end: "" };
type YearRange = typeof allYears;

export function yearBounds(range: YearRange, years: number[]) {
  if (range.mode === "custom") {
    return { start: Number(range.start) || undefined, end: Number(range.end) || undefined };
  }
  if (range.mode === "all") return {};
  const indexed = [...new Set(years)].sort((a, b) => b - a);
  return { start: indexed.slice(0, Number(range.mode)).at(-1) };
}

export function addYearBounds(params: URLSearchParams, range: YearRange, years: number[]) {
  const { start, end } = yearBounds(range, years);
  if (start) params.set("start_year", String(start));
  if (end) params.set("end_year", String(end));
}

export const selectStyle = "min-h-11 rounded-md border border-[#cbd7d3] bg-[#ffffff] px-3 text-base disabled:opacity-60";

export function YearFilter({ range, onChange, disabled, maxYear = 2200 }: {
  range: YearRange;
  onChange: (range: YearRange) => void;
  disabled: boolean;
  maxYear?: number;
}) {
  return (
    <>
      <label className="grid gap-1.5 text-sm font-medium">
        Exam history
        <select className={selectStyle} disabled={disabled} value={range.mode}
          onChange={event => onChange({ ...allYears, mode: event.target.value })}>
          <option value="all">All years</option>
          {[3, 5, 10].map(count => <option key={count} value={count}>Last {count} exam years</option>)}
          <option value="custom">Custom range</option>
        </select>
      </label>
      {range.mode === "custom" && (["start", "end"] as const).map(field => (
        <label key={field} className="grid gap-1.5 text-sm font-medium">
          {field === "start" ? "From year" : "To year"}
          <input required type="number" disabled={disabled} className={selectStyle + " w-28"}
            min={field === "end" && range.start ? Number(range.start) : 1900}
            max={maxYear} value={range[field]} placeholder="YYYY"
            onChange={event => onChange({ ...range, [field]: event.target.value })} />
        </label>
      ))}
    </>
  );
}

export function TopicHeatmap({ data, paperUrl }: {
  data: TrendResponse;
  paperUrl: (id: string, page: number | null) => string;
}) {
  const [selected, setSelected] = useState<{ id: string; year: number } | null>(null);
  const topic = data.topics.find(item => item.id === selected?.id);
  if (!data.topics.length) return null;
  return (
    <section>
      <h2 className="text-xl font-semibold">Topic heatmap</h2>
      <p className="mb-3 mt-1 text-sm text-[#576b66]">
        Select a count to see the questions. Darker cells mean more matching question parts.
      </p>
      <div className="max-h-96 overflow-auto rounded-lg border border-[#dce4e1] bg-[#ffffff] p-2">
        <table className="w-full border-separate border-spacing-1 text-sm tabular-nums">
          <thead className="sticky top-0 z-10 bg-[#ffffff]">
            <tr>
              <th className="sticky left-0 bg-[#ffffff] px-2 py-2 text-left">Topic</th>
              {data.papers_years.map(year => <th key={year} scope="col" className="min-w-12">{year}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.topics.map(item => (
              <tr key={item.id}>
                <th scope="row" className="sticky left-0 min-w-36 max-w-56 bg-[#ffffff] px-2 text-left font-medium">{item.topic}</th>
                {data.papers_years.map(year => {
                  const count = item.questions.filter(question => question.year === year).length;
                  const active = selected?.id === item.id && selected.year === year;
                  const shade = count > 2 ? "bg-[#08785f] text-[#fff]" : count === 2 ? "bg-[#89d1b8]" : "bg-[#d7f0e7]";
                  return (
                    <td key={year} className="text-center">
                      {count ? (
                        <button type="button" aria-pressed={active}
                          aria-label={`${item.topic}, ${year}, ${count} question parts`}
                          className={`w-full rounded py-2 hover:underline aria-pressed:ring-2 aria-pressed:ring-[#122f2b] ${shade}`}
                          onClick={() => setSelected(active ? null : { id: item.id, year })}>
                          {count}
                        </button>
                      ) : <span className="text-[#849791]">–</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {topic && selected && (
        <div className="mt-3 rounded-lg border border-[#dce4e1] bg-[#ffffff] p-4" aria-live="polite">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">{topic.topic} · {selected.year}</h3>
            <button type="button" className="text-sm underline" onClick={() => setSelected(null)}>Close</button>
          </div>
          {topic.questions.filter(question => question.year === selected.year).map(question => (
            <article key={question.id} className="mt-3 border-t border-[#dce4e1] pt-3 text-sm">
              <a className="font-semibold text-[#087b62] underline" target="_blank" rel="noreferrer"
                href={paperUrl(question.paper_id, question.page_number)}>
                {question.exam} · Q{question.question_number} · Open PDF
              </a>
              <p className="mt-2 whitespace-pre-line">{question.text}</p>
              <FindNotes module={data.module} questions={[question]} />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
