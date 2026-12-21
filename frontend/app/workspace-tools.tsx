"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Folder, Search, X, type LucideIcon } from "lucide-react";

export function QuickJump<T extends string>({views, modules, navigate, openModule}: {
  views: readonly (readonly [T, string, LucideIcon])[];
  modules: string[];
  navigate: (view: T) => void;
  openModule: (code: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const matches = [
    ...views.map(([view, label, Icon]) => ({label, Icon, run: () => navigate(view)})),
    ...modules.map(code => ({label: code + " · Past papers", Icon: Folder, run: () => openModule(code)})),
  ].filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()));

  function show() {
    setIndex(0);
    setQuery("");
    dialog.current?.showModal();
    dialog.current?.querySelector(".jump-list")?.scrollTo(0, 0);
    dialog.current?.querySelector("input")?.focus();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else show();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  function choose(i: number) {
    dialog.current?.close();
    matches[i].run();
  }
  return <>
    <button className="jump-trigger" onClick={show} aria-label="Quick navigation" aria-haspopup="dialog">
      <Search size={16}/><span>Quick jump</span><kbd>⌘ K</kbd>
    </button>
    <dialog ref={dialog} className="jump-dialog" aria-label="Quick navigation"
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div>
        <div className="flex items-center gap-3 border-b border-[#e1e7e4] p-4">
          <Search size={19}/>
          <input className="min-w-0 flex-1 outline-none" placeholder="Find a page or module…" aria-label="Find a page or module"
            role="combobox" aria-expanded="true" aria-controls="jump-list" aria-autocomplete="list"
            aria-activedescendant={matches[index] ? "jump-" + index : undefined}
            value={query} onChange={e => { setQuery(e.target.value); setIndex(0); }}
            onKeyDown={e => {
              if (!matches.length) return;
              if (e.key === "Enter" && matches[index] && !e.nativeEvent.isComposing) {
                e.preventDefault();
                choose(index);
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next = (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
                setIndex(next);
                document.getElementById("jump-" + next)?.scrollIntoView({block:"nearest"});
              }
            }}/>
          <button aria-label="Close quick navigation" onClick={() => dialog.current?.close()}><X size={20}/></button>
        </div>
        <div className="jump-list" role="listbox" id="jump-list" aria-label="Destinations">
          {matches.map(({label, Icon}, i) => <button key={label} tabIndex={-1} role="option"
            id={"jump-" + i} aria-selected={index === i} onClick={() => choose(i)}>
            <Icon size={18}/>{label}<ArrowUpRight size={15} className="ml-auto"/>
          </button>)}
        </div>
        {!matches.length && <p className="p-5 text-sm" role="status">No matching pages or modules.</p>}
      </div>
    </dialog>
  </>;
}

export function ModuleFolder() {
  return <svg width="48" height="44" viewBox="0 0 48 44" fill="none" aria-hidden="true">
    <path d="M3 9Q3 5 7 5H17L22 10H40Q44 10 44 14V35Q44 39 40 39H7Q3 39 3 35Z" fill="currentColor"/>
    <rect x="7" y="12" width="32" height="23" rx="2" fill="#ffffff" transform="rotate(-7 7 12)"/>
    <rect x="9" y="13" width="32" height="22" rx="2" fill="#fafbf9" stroke="#203625" strokeOpacity=".13"/>
    <path d="M6 20Q6 17 10 17H43Q47 17 46 21L44 36Q43.5 39 40 39H7Q4 39 4 36Z" fill="currentColor"/>
    <path d="M6 20Q6 17 10 17H43Q47 17 46 21L44 36Q43.5 39 40 39H7Q4 39 4 36Z" fill="white" opacity=".31"/>
    <path d="M11 23h10" stroke="white" strokeWidth="2" strokeLinecap="round" opacity=".85"/>
  </svg>;
}
