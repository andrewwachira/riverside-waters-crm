"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { getOverdueSystems, sendPastDueReminders } from "@/actions/reminders";
import { getTemplates } from "@/actions/communications";
import { Icon, Panel } from "@/components/ui";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { ReminderBadge } from "@/components/Reminders/ReminderTable";
import { matchesSearchWord } from "@/lib/utils/phone";
import { shortDay } from "@/lib/utils/visits";
import { areaName } from "@/lib/utils/areas";
import { PAST_DUE_TEMPLATE_KEY, renderTemplate, describeFilters, formatKenyanDate } from "@/lib/utils/messageTemplates";

const BATCH = 5;           // must match the server's limit per call
const PAGE = 50;           // rows shown before "Show more"
const AUTOMATIC_UNTIL = 9; // the daily run texts by itself from day 3 to day 9 after the due date

const PERIODS = {
    any: { label: "Any expiry date", test: () => true },
    month: { label: "In the last 30 days", test: (d) => d <= 30 },
    quarter: { label: "In the last 3 months", test: (d) => d <= 91 },
    year: { label: "In the last year", test: (d) => d <= 365 },
    older: { label: "Over a year ago", test: (d) => d > 365 },
};
const TEXTED = {
    all: { label: "Texted or not", test: () => true },
    no: { label: "Not texted yet", test: (s) => s.waiting.length > 0 },
    yes: { label: "Already texted", test: (s) => !s.waiting.length },
    selected: { label: "Selected only", test: (s, selected) => selected.has(s.filterId) },
};

const control = "rounded-xl border border-stroke bg-white px-3 py-2.5 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-strokedark dark:bg-boxdark dark:text-white";
const outlined = "rounded-xl border border-stroke px-4 py-2 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark";
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const ago = (days) => {
    if (days < 60) return `${plural(days, "day")} ago`;
    if (days < 730) return `${Math.floor(days / 30.44)} months ago`;
    return `${Math.floor(days / 365.25)} years ago`;
};

const canText = (s) => s.phoneValid && s.waiting.length > 0;
const GROUPING_KEY = "overdue-group-by"; // "list" | "area", remembered on this computer
const segment = (on) => `rounded-lg px-3 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? "bg-primary text-white" : "hover:text-primary"}`;

/** The shown systems by area, the largest first; systems without an area last */
function groupByArea(list) {
    const groups = new Map();
    for (const s of list) {
        const key = s.area ? `${s.county}|${s.area}` : "";
        if (!groups.has(key)) groups.set(key, { key, area: s.area ? areaName(s.area) : "No area yet", county: s.area ? s.county : "", systems: [] });
        groups.get(key).systems.push(s);
    }
    return [...groups.values()].sort((a, b) => (!a.key) - (!b.key) || b.systems.length - a.systems.length || a.area.localeCompare(b.area));
}
// One text covers every system of a client with the same onsite contact
const textKey = (s) => `${s.clientId}:${s.phoneNumber}`;

function Row({ s, checked, disabled, onToggle, onBook }) {
    const automatic = canText(s) && s.waiting[0].daysOverdue <= AUTOMATIC_UNTIL;
    return (
        <li className={`flex gap-3 px-3 py-4 text-sm transition-colors sm:px-4 ${checked ? "bg-primary/5 dark:bg-primary/10" : ""}`}>
            <input type="checkbox" aria-label={`Select ${s.clientName}${s.place ? `, ${s.place}` : ""}`} checked={checked} disabled={!canText(s) || disabled} onChange={onToggle}
                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40" />
            <div className="grid min-w-0 flex-1 gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_9.5rem]">
                <div className="min-w-0">
                    <Link href={`/dashboard/clients/${s.clientId}${s.systemId ? `?system=${s.systemId}` : ""}`} className="break-words font-medium text-black hover:text-primary dark:text-white">{s.clientName}</Link>
                    {s.place && <p className="break-words">{s.place}</p>}
                    {s.phoneValid
                        ? <a href={`tel:+${s.phoneNumber}`} className="flex w-fit items-center gap-1.5 py-0.5 hover:text-primary"><Icon name="phone" className="h-4 w-4 shrink-0" />{s.recipientName ? `${s.recipientName}: ` : ""}{s.phoneNumber}</a>
                        : <p className="text-rose-600 dark:text-rose-400">{s.phoneNumber ? `${s.phoneNumber} is not a valid number` : "No phone number"}</p>}
                </div>
                <ul className="space-y-1">
                    {s.filters.map((f) => (
                        <li key={f.filterName}>
                            <span className="text-black dark:text-white">{f.label}</span>
                            <span className="block text-xs">{formatKenyanDate(f.dueDate)}, {ago(f.daysOverdue)}</span>
                        </li>
                    ))}
                </ul>
                <div className="flex flex-wrap items-center gap-3 text-xs md:flex-col md:items-start md:gap-2">
                    {automatic
                        ? <span title="The daily run texts clients from 3 days after the due date">Automatic SMS soon</span>
                        : <span className="inline-flex items-center gap-2 md:flex-col md:items-start md:gap-1"><span>Past-due SMS</span><ReminderBadge reminder={(s.waiting[0] || s.filters[0]).pastDue} /></span>}
                    {s.visit
                        ? <span className="font-medium text-emerald-700 dark:text-emerald-300">Visit booked for {shortDay(s.visit.day)}</span>
                        : <button type="button" onClick={() => onBook({ clientId: s.clientId, clientName: s.clientName, systemId: s.systemId })} className="rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">Book visit</button>}
                </div>
            </div>
        </li>
    );
}

// Every system with a filter past its replacement date, and sending the past-due SMS to the ones chosen.
// Nobody is ticked to begin with: the list can be hundreds of clients, and texts can't be taken back.
// version: changes when a visit was booked or changed, to load the list again
export default function Overdue({ onSent, onBook, version }) {
    const [systems, setSystems] = useState(null); // null until loaded
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [template, setTemplate] = useState("");
    const [search, setSearch] = useState("");
    const [period, setPeriod] = useState("any");
    const [texted, setTexted] = useState("all");
    const [limit, setLimit] = useState(PAGE);
    const [selected, setSelected] = useState(() => new Set());
    const [grouping, setGrouping] = useState("list");
    const [openAreas, setOpenAreas] = useState(() => new Set());
    useEffect(() => { try { if (localStorage.getItem(GROUPING_KEY) === "area") setGrouping("area"); } catch {} }, []);
    const chooseGrouping = (g) => { setGrouping(g); try { localStorage.setItem(GROUPING_KEY, g); } catch {} };
    const [confirming, setConfirming] = useState(false);
    const [progress, setProgress] = useState(null); // { done, total } while sending
    const [summary, setSummary] = useState(null);
    const stop = useRef(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [res, tpl] = await Promise.all([getOverdueSystems(), getTemplates()]);
            if (res.error) setError(res.error);
            else {
                setSystems(res.systems);
                // Someone may have been texted, or had their filters changed, since they were ticked
                const textable = new Set(res.systems.filter(canText).map((s) => s.filterId));
                setSelected((prev) => new Set([...prev].filter((id) => textable.has(id))));
            }
            setTemplate((tpl.templates || []).find((t) => t.key === PAST_DUE_TEMPLATE_KEY)?.body || "");
        } catch (err) {
            setError("Could not load the overdue list. Check your connection and try again.");
        }
        setLoading(false);
    }, []);
    useEffect(() => { load(); }, [load, version]);

    const sending = !!progress;
    useEffect(() => {
        if (!sending) return;
        const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [sending]);

    const shown = useMemo(() => {
        const words = search.trim().split(/\s+/).filter(Boolean);
        return (systems || []).filter((s) => {
            if (!PERIODS[period].test(s.filters[0].daysOverdue) || !TEXTED[texted].test(s, selected)) return false;
            const text = [s.clientName, s.place, s.area, s.county, s.phoneNumber, s.recipientName, ...s.filters.map((f) => f.label)].join(" ");
            return words.every((w) => matchesSearchWord(text, w));
        });
    }, [systems, search, period, texted, selected]);

    const groups = useMemo(() => grouping === "area" ? groupByArea(shown) : [], [grouping, shown]);
    const searching = search.trim() !== "";
    const toggleArea = (key) => setOpenAreas((prev) => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next; });
    const tickArea = (list, on) => setSelected((prev) => { const next = new Set(prev); list.filter(canText).forEach((s) => (on ? next.add(s.filterId) : next.delete(s.filterId))); return next; });

    const chosen = (systems || []).filter((s) => selected.has(s.filterId));
    const texts = new Set(chosen.map(textKey)).size;
    const names = [...new Set(chosen.map((s) => s.clientName))];
    const selectable = shown.filter(canText);
    const allTicked = selectable.length > 0 && selectable.every((s) => selected.has(s.filterId));

    const change = (setter) => (e) => { setter(e.target.value); setLimit(PAGE); };
    const toggle = (id) => setSelected((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
    });
    const toggleAll = () => setSelected((prev) => {
        const next = new Set(prev);
        selectable.forEach((s) => (allTicked ? next.delete(s.filterId) : next.add(s.filterId)));
        return next;
    });

    const previewFor = (s) => {
        if (!s || !template) return "";
        return renderTemplate(template, {
            ...s.smsName,
            // The wording of the real SMS: it names the system when the client has several, and covers all with this contact
            filters: systems.filter((x) => textKey(x) === textKey(s) && x.waiting.length)
                .map((x) => `${describeFilters(x.waiting)}${x.systemLabel ? ` on the ${x.systemLabel}` : ""}`).join("; "),
        });
    };
    const preview = confirming ? previewFor(chosen[0]) : "";
    const closeConfirm = useCallback(() => setConfirming(false), []);

    const send = async () => {
        setConfirming(false);
        setSummary(null);
        stop.current = false;
        const list = chosen;
        const totals = { sent: 0, covered: 0, failed: 0, skipped: 0, left: 0, problems: [] };
        const textedNow = new Set();
        let done = 0;
        setProgress({ done, total: list.length });
        try {
            while (done < list.length && !stop.current) {
                const batch = list.slice(done, done + BATCH);
                const res = await sendPastDueReminders({ filterIds: batch.map((s) => s.filterId) });
                if (res.error) { totals.problems.push(`Sending stopped: ${res.error}`); break; }
                for (const r of res.results) {
                    const s = batch.find((x) => x.filterId === r.filterId);
                    if (r.sent) { totals.sent++; textedNow.add(textKey(s)); }
                    else if (r.failed) { totals.failed++; totals.problems.push(`${s.clientName}: ${r.error}`); }
                    else if (textedNow.has(textKey(s))) totals.covered++;
                    else { totals.skipped++; totals.problems.push(`${s.clientName}: ${r.reason}`); }
                }
                done += batch.length;
                setProgress({ done, total: list.length });
                setSelected((prev) => { const next = new Set(prev); batch.forEach((s) => next.delete(s.filterId)); return next; });
            }
        } catch (err) {
            totals.problems.push("Sending stopped because the connection was lost. Clients who were already texted won't be texted again if you retry.");
        }
        totals.left = list.length - done;
        setSummary(totals);
        setProgress(null);
        if (totals.sent) toast.success(`${plural(totals.sent, "text")} sent`);
        onSent?.();
        load();
    };

    return (
        <Panel icon="alert" tone="danger" title="Overdue systems" count={systems ? systems.length : undefined} index={1}
            subtitle="Filters past their replacement date, most recently expired first"
            action={<button type="button" onClick={load} disabled={loading || sending} className={outlined}>{loading && systems ? "Refreshing..." : "Refresh"}</button>}>

            {error && (
                <div role="alert" className="mb-4 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <Icon name="alert" className="h-5 w-5 shrink-0" /><span className="flex-1">{error}</span>
                    <button type="button" onClick={load} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white transition hover:bg-rose-700">Try again</button>
                </div>
            )}

            {summary && (
                <div role="status" className="mb-4 rounded-xl border border-stroke p-4 text-sm dark:border-strokedark">
                    <div className="flex items-start gap-3">
                        <p className="flex-1 font-medium text-black dark:text-white">
                            {plural(summary.sent, "text")} sent
                            {summary.covered > 0 && `, also covering ${plural(summary.covered, "other system")}`}
                            {summary.failed > 0 && `, ${summary.failed} failed`}
                            {summary.skipped > 0 && `, ${summary.skipped} skipped`}
                            {summary.left > 0 && `, ${summary.left} not reached (still selected)`}
                        </p>
                        <button type="button" onClick={() => setSummary(null)} className="font-medium text-primary hover:underline">Close</button>
                    </div>
                    {summary.problems.length > 0 && <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5">{summary.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
                </div>
            )}

            {!systems ? (!error && <p className="p-6 text-center text-sm">Loading the overdue list...</p>)
                : !systems.length ? <p className="p-6 text-center text-sm">Nothing is overdue.</p> : (
                    <>
                        <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
                            <input type="search" aria-label="Search the overdue list" placeholder="Search name, area or phone" value={search} onChange={change(setSearch)} className={`${control} col-span-2 w-full lg:col-span-1`} />
                            <select aria-label="When the filter expired" value={period} onChange={change(setPeriod)} className={`${control} min-w-0`}>
                                {Object.entries(PERIODS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
                            </select>
                            <select aria-label="Whether the client was texted" value={texted} onChange={change(setTexted)} className={`${control} min-w-0`}>
                                {Object.entries(TEXTED).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
                            </select>
                            <div role="group" aria-label="Show as" className="col-span-2 flex rounded-xl border border-stroke bg-white p-1 dark:border-strokedark dark:bg-boxdark lg:col-span-1">
                                <button type="button" aria-pressed={grouping === "list"} onClick={() => chooseGrouping("list")} className={`${segment(grouping === "list")} flex-1`}>List</button>
                                <button type="button" aria-pressed={grouping === "area"} onClick={() => chooseGrouping("area")} className={`${segment(grouping === "area")} flex-1 whitespace-nowrap`}>By area</button>
                            </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 text-sm sm:px-4">
                            <label className={`flex items-center gap-3 ${selectable.length && !sending ? "cursor-pointer" : "opacity-60"}`}>
                                <input type="checkbox" checked={allTicked} disabled={!selectable.length || sending} onChange={toggleAll} className="h-5 w-5 accent-primary" />
                                Select all {selectable.length} that can be texted
                            </label>
                            <span aria-live="polite">{shown.length === systems.length ? plural(shown.length, "system") : `${shown.length} of ${systems.length} systems`}</span>
                        </div>

                        {shown.length && grouping === "area" ? (
                            <div className="mt-3 space-y-2">
                                {groups.map((g) => {
                                    const open = searching || openAreas.has(g.key);
                                    const textable = g.systems.filter(canText);
                                    const ticked = textable.filter((s) => selected.has(s.filterId)).length;
                                    const booked = g.systems.filter((s) => s.visit).length;
                                    return (
                                        <section key={g.key || "none"} className="overflow-hidden rounded-xl border border-stroke dark:border-strokedark">
                                            <div className={`flex items-center gap-3 px-3 py-3 sm:px-4 ${open ? "border-b border-stroke bg-gray-2/60 dark:border-strokedark dark:bg-meta-4/40" : ""}`}>
                                                <input type="checkbox" aria-label={`Select everyone in ${g.area} who can be texted`} checked={textable.length > 0 && ticked === textable.length}
                                                    ref={(el) => { if (el) el.indeterminate = ticked > 0 && ticked < textable.length; }}
                                                    disabled={!textable.length || sending} onChange={(e) => tickArea(g.systems, e.target.checked)}
                                                    className="h-5 w-5 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40" />
                                                <button type="button" onClick={() => toggleArea(g.key)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block font-medium text-black dark:text-white">{g.area}{g.county && <span className="font-normal text-body dark:text-bodydark">, {g.county}</span>}</span>
                                                        <span className="block text-xs">{plural(g.systems.length, "system")}{textable.length !== g.systems.length ? `, ${textable.length} can be texted` : ""}{booked ? `, ${booked} booked` : ""}{ticked ? `, ${ticked} selected` : ""}</span>
                                                    </span>
                                                    <svg viewBox="0 0 20 20" fill="currentColor" className={`h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden><path fillRule="evenodd" d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" /></svg>
                                                </button>
                                            </div>
                                            {open && (
                                                <>
                                                    <ul className="divide-y divide-stroke dark:divide-strokedark">
                                                        {g.systems.map((s) => <Row key={s.filterId} s={s} checked={selected.has(s.filterId)} disabled={sending} onToggle={() => toggle(s.filterId)} onBook={onBook} />)}
                                                    </ul>
                                                    {g.key && g.systems.length > 1 && (
                                                        <div className="border-t border-stroke px-3 py-2.5 text-sm dark:border-strokedark sm:px-4">
                                                            <button type="button" onClick={() => window.history.replaceState(null, "", "/dashboard/scheduler?tab=trips")} className="font-medium text-primary hover:underline">Plan a trip to {g.area}</button>
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </section>
                                    );
                                })}
                            </div>
                        ) : shown.length ? (
                            <ul className="mt-3 divide-y divide-stroke overflow-hidden rounded-xl border border-stroke dark:divide-strokedark dark:border-strokedark">
                                {shown.slice(0, limit).map((s) => <Row key={s.filterId} s={s} checked={selected.has(s.filterId)} disabled={sending} onToggle={() => toggle(s.filterId)} onBook={onBook} />)}
                            </ul>
                        ) : <p className="mt-3 rounded-xl border border-dashed border-stroke p-6 text-center text-sm dark:border-strokedark">No overdue system matches.</p>}
                        {grouping === "list" && shown.length > limit && (
                            <div className="mt-4 text-center"><button type="button" onClick={() => setLimit(limit + PAGE)} className={outlined}>Show {Math.min(PAGE, shown.length - limit)} more</button></div>
                        )}
                    </>
                )}

            {(chosen.length > 0 || sending) && (
                <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-stroke bg-white p-3 text-sm shadow-lg dark:border-strokedark dark:bg-boxdark-2">
                    <p className="min-w-0 flex-1 basis-32 font-medium text-black dark:text-white" aria-live="polite">
                        {sending ? `Sending: ${progress.done} of ${progress.total} done` : `${plural(chosen.length, "system")} selected`}
                    </p>
                    {sending
                        ? <button type="button" onClick={() => { stop.current = true; }} className={outlined}>Stop</button>
                        : <>
                            <button type="button" onClick={() => setSelected(new Set())} className={outlined}>Clear</button>
                            <button type="button" onClick={() => setConfirming(true)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 font-medium text-white transition hover:bg-opacity-90 sm:w-auto"><Icon name="send" className="h-4 w-4" />Send {plural(texts, "text")}</button>
                        </>}
                </div>
            )}

            <ConfirmDialog open={confirming} tone="primary" title={`Send ${plural(texts, "past-due text")}?`} confirmLabel={`Send ${plural(texts, "text")}`} onConfirm={send} onCancel={closeConfirm}
                message={<>
                    {names.slice(0, 3).join(", ")}{names.length > 3 ? ` and ${names.length - 3} more` : ""}. Texts can&apos;t be taken back.
                    {preview && <>
                        <span className="mt-3 block break-words rounded-xl bg-gray-2 p-3 text-black dark:bg-meta-4 dark:text-white">{preview}</span>
                        <span className="mt-2 block text-xs">{texts > 1 ? `This is ${chosen[0].clientName}'s text. ` : ""}Change the wording in Communications, under Templates.</span>
                    </>}
                </>} />
        </Panel>
    );
}
