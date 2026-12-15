"use client";
import { useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getClients } from "@/actions/server";
import { initials } from "@/components/ui";
import { matchesSearchWord } from "@/lib/utils/phone";

const MAX = 8;
const nameOf = (c) => `${c.firstName ?? ""} ${c.lastName ?? ""}`.replace(/\s+/g, " ").trim();

// The typed words in bold, wherever they appear
function Marked({ text, words }) {
  if (!text || !words.length) return text || null;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  return text.split(pattern).map((part, i) => (i % 2 ? <b key={i} className="font-semibold text-black dark:text-white">{part}</b> : part));
}

/**
 * The clients search box. Suggestions appear as you type (the client list is loaded once, on first use, so
 * they are instant); choosing one opens that client. Enter without a chosen suggestion runs the full search.
 */
export default function ClientSearch({ value, onChange, onSearch, onClear, searching }) {
  const router = useRouter();
  const listId = useId();
  const [all, setAll] = useState(null);      // every client, once loaded
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);  // the highlighted suggestion
  const loading = useRef(false);

  const load = async () => {
    if (all || loading.current) return;
    loading.current = true;
    try {
      const list = await getClients();
      setAll(Array.isArray(list) ? list : []);
    } catch {
      setAll([]); // the full search still works
    } finally {
      loading.current = false;
    }
  };

  const words = useMemo(() => value.trim().toLowerCase().split(/\s+/).filter(Boolean), [value]);
  const suggestions = useMemo(() => {
    if (!all || !words.length || value.trim().length < 2) return [];
    const found = all.filter((c) => words.every((w) => matchesSearchWord(`${nameOf(c)} ${c.phoneNumber ?? ""} ${c.residence ?? ""} ${c.contactName ?? ""}`, w)));
    // Names that start with what was typed come first
    const starts = (c) => nameOf(c).toLowerCase().split(" ").some((part) => part.startsWith(words[0])) ? 0 : 1;
    return found.sort((a, b) => starts(a) - starts(b) || nameOf(a).localeCompare(nameOf(b))).slice(0, MAX + 1);
  }, [all, words, value]);
  const shown = suggestions.slice(0, MAX), more = suggestions.length > MAX;
  const showList = open && value.trim().length >= 2;

  // While a suggestion is highlighted its page starts loading, so choosing it opens at once
  const warm = (c) => { if (c) router.prefetch(`/dashboard/clients/${c._id}`); };
  const choose = (c) => { setOpen(false); router.push(`/dashboard/clients/${c._id}`); };
  const search = () => { setOpen(false); setActive(-1); if (value.trim()) onSearch(value); };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown" && shown.length) { e.preventDefault(); setOpen(true); const n = (active + 1) % shown.length; setActive(n); warm(shown[n]); }
    else if (e.key === "ArrowUp" && shown.length) { e.preventDefault(); const n = active <= 0 ? shown.length - 1 : active - 1; setActive(n); warm(shown[n]); }
    else if (e.key === "Enter") { e.preventDefault(); if (showList && active >= 0 && shown[active]) choose(shown[active]); else search(); }
    else if (e.key === "Escape") { if (showList) { e.preventDefault(); setOpen(false); setActive(-1); } }
  };

  return (
    <form role="search" className="relative flex-1" onSubmit={(e) => { e.preventDefault(); search(); }}>
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-body dark:text-bodydark">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="h-5 w-5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
      </span>
      <input value={value} type="search" aria-label="Search clients" placeholder="Name, phone or residence" autoComplete="off"
        role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        onFocus={() => { load(); setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); load(); }}
        onKeyDown={onKeyDown}
        className={`${searching ? "pr-36" : "pr-24"} w-full rounded-xl border border-stroke bg-gray-2/50 py-2.5 pl-11 text-sm text-black outline-none transition focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20 dark:border-strokedark dark:bg-meta-4 dark:text-white dark:focus:bg-boxdark`} />
      <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-1">
        {searching && <button type="button" onClick={onClear} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-body transition hover:bg-gray-2 dark:hover:bg-meta-4">Clear</button>}
        <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white transition hover:bg-opacity-90">Search</button>
      </div>

      {showList && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-stroke bg-white shadow-lg dark:border-strokedark dark:bg-boxdark">
          {!all ? <p className="px-4 py-3 text-sm">Loading clients...</p>
            : !shown.length ? <p className="px-4 py-3 text-sm">No client matches. Try part of the name or phone number.</p> : (
              <ul id={listId} role="listbox" aria-label="Matching clients" className="max-h-[60vh] overflow-y-auto py-1">
                {shown.map((c, i) => (
                  <li key={c._id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => choose(c)} onMouseEnter={() => { setActive(i); warm(c); }} onTouchStart={() => warm(c)}
                    className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm ${i === active ? "bg-gray-2 dark:bg-meta-4" : ""}`}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(nameOf(c))}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-black dark:text-white"><Marked text={nameOf(c) || "Unnamed client"} words={words} /></span>
                      <span className="block truncate text-xs"><Marked text={[c.phoneNumber, c.residence].filter(Boolean).join(" - ")} words={words} /></span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          {more && <button type="submit" className="block w-full border-t border-stroke px-4 py-2.5 text-left text-sm font-medium text-primary hover:bg-gray-2 dark:border-strokedark dark:hover:bg-meta-4">See all matches for &ldquo;{value.trim()}&rdquo;</button>}
        </div>
      )}
    </form>
  );
}
