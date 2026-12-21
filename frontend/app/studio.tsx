"use client";
import {useEffect, useState} from "react";
import {Moon, Sun} from "lucide-react";
import {readProgress, type PracticeQuestion} from "./practice";
import {request, type Note, type NoteHit, FindNotes} from "./study-notes";
import type {Backtest} from "./forecast-review";

type Paper = {id:string; module:string; year:number; exam:string};
type Group = {question_number:string; sub_questions:{id:string;label:string;text:string;page_number:number|null}[]};
type Topic = {topic:string; estimate:number; questions:{id:string}[]};
type Report = {topics:Topic[]; backtest:Backtest};
const field = "grid gap-1.5 min-w-0";
const button = "secondary-action";
function read(key:string) {
  try {return localStorage.getItem(key) || ""} catch {return ""}
}
function progress(){
  try{return readProgress()}catch{return {}}
}
export function Theme(){
  const [dark,setDark]=useState(false);
  useEffect(()=>{
    function init(){
      const value=read("theme") || (matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");
      document.documentElement.dataset.theme=value;
      setDark(value==="dark");
    }
    init();
  },[]);
  return <button className="theme-toggle" aria-label="Dark mode" title="Toggle dark mode" aria-pressed={dark}
    onClick={()=>{
      const theme=dark?"light":"dark";
      document.documentElement.dataset.theme=theme;
      setDark(!dark);
      try{localStorage.setItem("theme",theme)}catch{}
    }}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>
}

async function get<T,>(url:string):Promise<T>{
  const response=await fetch("/api/"+url,{signal:AbortSignal.timeout(60000)});
  if(!response.ok) throw Error((await response.json()).detail || "Unable to load data");
  return response.json();
}

function Timer(){
  const [minutes,setMinutes]=useState(60);
  const [end,setEnd]=useState(0);
  const [left,time]=useState(0);
  useEffect(()=>{
    if(!end)return;
    const t=setInterval(()=>{const n=Math.max(0,Math.ceil((end-Date.now())/1000));time(n);if(!n)clearInterval(t)},500);
    return ()=>clearInterval(t)
  },[end]);
  return <div className="flex flex-wrap gap-3 items-center">
    {end?<strong role="timer">{left?Math.floor(left/60)+":"+String(left%60).padStart(2,"0"):"Time is up"}</strong>:
      <label>Minutes <input className="w-24" type="number" min={1} max={600} value={minutes} onChange={e=>setMinutes(+e.target.value)}/></label>}
    <button className={button} disabled={!Number.isInteger(minutes)||minutes<1||minutes>600} onClick={()=>{time(minutes*60);setEnd(end?0:Date.now()+minutes*60000)}}>{end?"Reset":"Start timer"}</button>
    <button className={button} onClick={()=>window.print()}>Print / Save PDF</button>
  </div>
}

function Tools({code,papers,notes,open}:{code:string;papers:Paper[];notes:Note[];open:(id:string)=>void}){
  const [session,choose]=useState(papers[0]?.exam || "");
  const exams=papers.filter(p=>p.exam===session).sort((a,b)=>b.year-a.year);
  const [report,setReport]=useState<Report>();
  const [year,setYear]=useState(0);
  const [mock,setMock]=useState<PracticeQuestion[][]>([]);
  const [query,ask]=useState("");
  const [reply,answer]=useState<{hits:NoteHit[];answer:string}>();
  const [error,warn]=useState("");
  const [busy,work]=useState("");
  const key="exam-date."+code;
  const [date,setDate]=useState(()=>read(key));
  const [ratings]=useState(progress);
  const ids=new Set(papers.map(p=>p.id));
  const rated=Object.values(ratings).filter(r=>ids.has(r.question.paper_id));
  const weak=rated.filter(r=>r.rating!=="Got it");
  const done=notes.reduce((s,n)=>s+n.completed,0);
  const count=notes.reduce((s,n)=>s+n.pages,0);
  const days=date?Math.round((Date.parse(date)-new Date().setHours(0,0,0,0))/86400000):null;
  const replay=report?.backtest.years.find(r=>r.year===year);
  async function run(label:string,fn:()=>Promise<void>){
    work(label);warn("");
    try{await fn()}catch(e){warn(e instanceof Error?e.message:"Try again.")}finally{work("")}
  }
  async function forecast(){
    if(report)return report;
    const params=new URLSearchParams({exam:session,before_year:String(exams[0].year+1),forecast:"true"});
    const data=await get<Report>("trends/"+encodeURIComponent(code)+"?"+params);
    setReport(data);setYear(data.backtest.years.at(-1)?.year||0);
    return data;
  }
  async function generate(){
    setMock([]);
    const scores=new Map<string,number>();
    if(exams.length>=3){
      const data=await forecast();
      for(const t of data.topics)for(const q of t.questions)scores.set(q.id,t.estimate);
    }
    const pool=new Map<string,PracticeQuestion[][]>();
    // Keep dependent parts together and follow the newest paper's numbering.
    for(const paper of exams){
      const groups=await get<Group[]>("papers/"+paper.id+"/questions");
      for(const group of groups){
        const number=group.question_number;
        if(paper===exams[0])pool.set(number,[]);
        if(group.sub_questions.length)pool.get(number)?.push(group.sub_questions.map(q=>({
          ...q,question_number:number+(q.label||""),paper_id:paper.id,module:code,exam:session,year:paper.year,topic:"Mock"
        })));
      }
    }
    const rank=(parts:PracticeQuestion[])=>parts.reduce((s,q)=>s+(ratings[q.id]?
      ratings[q.id].rating==="Got it"?0:2:1)+(scores.get(q.id)||0),0)/parts.length;
    const chosen=Array.from(pool.values()).filter(g=>g.length).map(g=>g.map(parts=>({parts,score:rank(parts)+Math.random()*.35}))
      .sort((a,b)=>b.score-a.score)[0].parts);
    if(!chosen.length)throw Error("No indexed question parts in this session.");
    setMock(chosen);
  }
  return <>
    <div className="studio-stats">
      <div><small>Lecture pages studied</small><strong>{done} / {count}</strong></div>
      <div><small>Rated “Got it”</small><strong>{rated.length-weak.length} / {rated.length}</strong></div>
      <div><small>Questions to revisit</small><strong>{weak.length}</strong></div>
    </div>
    <section className="panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2>Revision priorities</h2>
      <label>Exam date <input type="date" value={date} onChange={e=>{setDate(e.target.value);try{localStorage.setItem(key,e.target.value)}catch{warn("Could not save date")}}}/></label></div>
      {days!==null&&<p>{days<0?"Exam date passed":days===0?"Exam today":days+" days to go · Aim for "+Math.ceil(Math.max(0,count-done)/days)+" pages per day"}</p>}
      {!weak.length&&<p>{rated.length?"No flagged questions. Try an unseen paper.":"Rate questions in Practice to personalise this list."}</p>}
      {weak.slice(0,5).map(({question:q,rating})=><details key={q.id}><summary>{rating} · {q.year} {q.exam} · Q{q.question_number}</summary><p>{q.text}</p><FindNotes module={code} questions={[q]}/></details>)}
      {notes.filter(n=>n.completed<n.pages).slice(0,3).map(n=><button key={n.id} className="block text-left underline break-all" onClick={()=>open(n.id)}>Continue · {n.filename}</button>)}
    </section>
    {!!papers.length&&<section className="panel space-y-4">
      <h2>Forecast simulator & mock exams</h2>
      <div className="flex flex-wrap gap-3 items-end">
        <label className={field}>Exam session<select disabled={!!busy} value={session} onChange={e=>{choose(e.target.value);setReport(undefined);setMock([]);warn("")}}>
          {[...new Set(papers.map(p=>p.exam))].map(s=><option key={s}>{s}</option>)}</select></label>
        <button disabled={!!busy} className={button} onClick={()=>run("Testing earlier forecasts",async()=>{await forecast()})}>Review past forecasts</button>
        <button disabled={!!busy} className="text-white" onClick={()=>run("Building mock exam",generate)}>Generate mock</button>
      </div>
      <p className="text-sm">Uses the latest paper’s positions and real past questions from this session. Prioritises weaker and unrated questions, then estimated topic frequency when available. Marks may vary.</p>
      {report&&<>
        {report.topics.length>0&&<details><summary>Topic readiness · based on your practice ratings</summary>
          {report.topics.map(t=>{
            const seen=t.questions.filter(q=>ratings[q.id]);
            const confident=seen.filter(q=>ratings[q.id].rating==="Got it").length;
            return <p className="py-2 border-b" key={t.topic+t.questions[0]?.id}>{t.topic} · {Math.round(100*t.estimate)}% forecast · {seen.length?confident+" of "+seen.length+" rated Got it":"Unrated"}</p>
          })}</details>}
        {replay?<div className="space-y-3">
          <label>Replay year <select value={year} onChange={e=>setYear(+e.target.value)}>{report.backtest.years.map(r=><option key={r.year}>{r.year}</option>)}</select></label>
          <p>Trained on earlier papers only · {replay.hits} of {replay.total} picks matched by topic name or similarity.</p>
          {replay.picks.map((p,i)=><p key={i}>{p.matched?"✓ Matched":"– Missed"} · {p.topic}</p>)}
          {exams.filter(p=>p.year===year).map(p=><a key={p.id} className="underline" target="_blank" rel="noreferrer" href={"/api/papers/"+p.id+"/file"}>Compare with {year} paper ↗</a>)}
        </div>:<p>Replay needs three earlier years with recurring topics and a following year to check.</p>}
      </>}
      {!!mock.length&&<><Timer/><article className="mock-sheet">
        <h2>{code} · {session} practice exam</h2>
        {mock.map(parts=><section key={parts[0].id} className="mt-5">
          {parts.map(q=><div key={q.id} className="my-4"><strong>Q{q.question_number}</strong><p className="whitespace-pre-line">{q.text}</p></div>)}
          <a className="underline text-sm" href={"/api/papers/"+parts[0].paper_id+"/file"} target="_blank" rel="noreferrer">Source and diagrams · {parts[0].year} ↗</a>
        </section>)}
      </article></>}
    </section>}
    <form className="panel space-y-4" onSubmit={e=>{e.preventDefault();answer(undefined);void run("Finding sources",async()=>{
      answer(await request("/ask",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({module:code,queries:[{topic:query.trim()}]})}))
    })}}>
      <h2>Ask my notes</h2><p className="text-sm">Search this module locally. With Ollama running, a local model can explain the passages. Check its answer against the sources.</p>
      <input className="w-full" disabled={!!busy} aria-label="Question about notes" placeholder="What would you like explained?" maxLength={500} value={query} onChange={e=>{ask(e.target.value);answer(undefined)}}/>
      <button className="text-white" disabled={!!busy||!query.trim()}>Ask about {code}</button>
      {reply&&<><p className="whitespace-pre-wrap">{reply.answer}</p>{reply.hits.map((h,i)=><div key={h.id}><a className="underline" target="_blank" rel="noreferrer" href={"/api/notes/"+h.note_id+"/pages/"+h.id}>[{i+1}] {h.filename} · Page {h.page}</a><p className="text-sm">{h.excerpt}</p></div>)}</>}
    </form>
    {(busy||error)&&<p className="panel sticky bottom-3" role="status">{busy?busy+"…":error}</p>}
  </>
}

export default function Studio({papers,open}:{papers:Paper[];open:(id:string)=>void}){
  const [notes,setNotes]=useState<Note[]>([]);
  const [module,select]=useState(()=>read("dashboard.module"));
  const [failed,setFailed]=useState(false);
  useEffect(()=>{request<Note[]>("").then(setNotes).catch(()=>setFailed(true))},[]);
  const codes=[...new Set([...papers,...notes].map(n=>n.module))].sort();
  const code=codes.includes(module)?module:codes[0];
  return <section className="space-y-5">
    <header className="page-heading"><h1>Dashboard</h1><select aria-label="Dashboard module" value={code||""} onChange={e=>{select(e.target.value);try{localStorage.setItem("dashboard.module",e.target.value)}catch{}}}>{codes.map(c=><option key={c}>{c}</option>)}</select></header>
    {failed&&<p role="alert">Could not load notes. Check your local server.</p>}
    {code?<Tools key={code+":"+papers.length} code={code} papers={papers.filter(p=>p.module===code)} notes={notes.filter(n=>n.module===code&&n.pages)} open={open}/>:<p>Add a paper or module notes to begin.</p>}
  </section>
}
