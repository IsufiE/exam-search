import { ArrowUpRight, Check, Minus } from "lucide-react";

type PickResult = { topic: string; matched: boolean };
type ForecastYear = {
  year: number;
  hits: number;
  total: number;
  picks: PickResult[];
};

export type Backtest = {
  method: string;
  method_name: string;
  exams_tested: number;
  topics_tested: number;
  previous_hits: number;
  selected_hits: number;
  comparison: { name: string; hits: number; brier: number | null }[];
  years: ForecastYear[];
};

export type PaperSection = {
  number: string;
  years: number;
  tested: number;
  matched: number;
  topics: { topic: string; estimate: number; question_ids: string[] }[];
};

export function PaperOutline({ sections, year, onSelect }: {
  sections: PaperSection[];
  year: number;
  onSelect: (number: string) => void;
}) {
  return (
    <section className="my-6" aria-label="Possible paper layout">
      <h2>Possible paper layout</h2>
      <p className="mt-1 mb-4 text-sm text-[#576b66]">
        Based on the {year} layout. Each percentage estimates how likely a topic is to appear in that question.
        Select a question to see its history and all predictions.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {sections.map(section => (
          <button key={section.number} type="button" onClick={() => onSelect(section.number)}
            className="rounded-xl border border-[#dce4e1] bg-white p-4 text-left hover:border-[#83ae9f]">
            <span className="mb-3 flex items-center gap-2">
              <strong>Q{section.number}</strong>
              <span className="text-xs text-[#576b66]">{section.years} indexed years</span>
              <ArrowUpRight size={17} className="ml-auto text-[#08785f]" />
            </span>
            {section.topics.map((item, index) => (
              <span key={index} className="mt-1.5 flex justify-between gap-3 text-sm">
                <span className="break-words">{item.topic}</span>
                <strong className="font-semibold tabular-nums text-[#096249]">
                  {Math.round(item.estimate * 100)}%
                </strong>
              </span>
            ))}
            {section.topics.length > 0 ? (
              <span className="mt-3 block border-t border-[#e5eeea] pt-2 text-xs text-[#576b66]">
                {section.tested
                  ? `Top 3 in past tests · ${section.matched} of ${section.tested} picks matched`
                  : "Too little history to test the top three picks."}
              </span>
            ) : (
              <span className="text-sm text-[#576b66]">
                {section.years < 3 ? "Fewer than three years available." : "No recurring topics detected."}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

export function ForecastReview({ test }: { test: Backtest }) {
  const hasTests = test.exams_tested > 0;
  return (
    <section className="my-4 rounded-xl border border-[#dce4e1] bg-white px-5 py-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Historical performance</h3>
        <span className="text-[#576b66]">Current method · {test.method_name}</span>
      </div>
      {hasTests ? (
        <p className="mt-2 leading-6">
          <strong>{test.selected_hits} of {test.topics_tested}</strong> top picks matched
          across {test.exams_tested} earlier {test.exams_tested === 1 ? "exam" : "exams"}.
          The previous ranking matched {test.previous_hits} of {test.topics_tested}.
        </p>
      ) : (
        <p className="mt-2">Too little consecutive history to test earlier predictions.</p>
      )}
      <p className="mt-1 text-[#576b66]">
        {test.exams_tested < 3
          ? "Limited history. Estimates use smoothed frequency until three exams can be tested."
          : "Percentages are rough estimates. Several topics can appear together."}
      </p>
      <details className="method-note">
        <summary>{hasTests ? "Compare methods and review past predictions" : "How estimates work"}</summary>
        <p className="my-2 leading-6 text-[#576b66]">
          Each test uses only papers available before that exam. We skip gaps in consecutive years and check
          up to five recurring topics per exam. The layout cards count only the top three.
          A question part can match one topic by name or meaning.
          This measures the top picks, so it leaves out new topics and exact wording.
        </p>
        {hasTests && (
          <>
            <p className="mb-3 leading-6 text-[#576b66]">
              The blend gives more weight to methods with smaller past probability errors.
              After five tests, a single method can take over if it has more hits and a lower Brier score.
              Brier scores measure the average squared error across all candidate topics. Lower is better.
              Logistic regression uses the frequency estimate until it has at least 20 examples with both hits and misses.
            </p>
            <table className="w-full text-left tabular-nums">
              <thead>
                <tr><th className="py-2">Method</th><th className="text-right">Hits</th><th className="text-right">Brier</th></tr>
              </thead>
              <tbody>
                {test.comparison.map(row => (
                  <tr key={row.name} className="border-t border-[#e5eeea] first:font-semibold first:text-[#08785f]">
                    <td className="py-2 pr-2">{row.name}</td>
                    <td className="text-right">{row.hits}/{test.topics_tested}</td>
                    <td className="pl-2 text-right">{row.brier?.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h4 className="mt-5 mb-2 font-semibold">Predictions by year</h4>
            {[...test.years].reverse().map(year => (
              <details key={year.year} className="border-t border-[#e5eeea]">
                <summary>{year.year} · {year.hits} of {year.total} matched</summary>
                <ul className="mb-3 space-y-1">
                  {year.picks.map((pick, index) => (
                    <li key={index} className="flex items-center gap-2">
                      {pick.matched ? <Check size={16} className="text-[#08785f]" /> : <Minus size={16} />}
                      <span className="sr-only">{pick.matched ? "Matched" : "Missed"}</span>
                      {pick.topic}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </>
        )}
      </details>
    </section>
  );
}
