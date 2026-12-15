"use client";
// Trips tab: systems with filters overdue or due soon, grouped by area. The office ticks up to
// MAX_TRIP_STOPS neighbours (from one area or several close ones) and books them as one day's trip.
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { getTripPlanner } from "@/actions/trips";
import { Icon } from "@/components/ui";
import { MAX_TRIP_STOPS, shortDay } from "@/lib/utils/visits";
import TripForm from "./TripForm";

const WEEKS = [1, 2, 4];
const NO_AREA = "No area yet";

/** "12 days late", "today", "in 4 days" */
function dueText(days) {
    if (days < 0) return `${-days} day${days === -1 ? "" : "s"} late`;
    if (days === 0) return "due today";
    return `due in ${days} day${days === 1 ? "" : "s"}`;
}
const dueTone = (days) => days < 0 ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
    : days <= 3 ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
        : "bg-gray-2 text-body dark:bg-meta-4 dark:text-bodydark";

export default function TripPlanner({ version, onBooked }) {
    const [weeks, setWeeks] = useState(2);
    const [longOverdue, setLongOverdue] = useState(false);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [picked, setPicked] = useState([]); // systemIds, in the order they were ticked
    const [planning, setPlanning] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        const res = await getTripPlanner({ weeks, longOverdue }).catch(() => ({ error: "Could not load the systems. Check your connection and try again." }));
        setLoading(false);
        if (res.error) { setError(res.error); return; }
        setData(res);
    }, [weeks, longOverdue]);
    useEffect(() => { load(); }, [load, version]);

    const systems = useMemo(() => new Map((data?.groups || []).flatMap((g) => g.systems.map((s) => [s.systemId, { ...s, area: g.area, county: g.county }]))), [data]);
    // Drop picks that are no longer on the list (booked meanwhile, or outside the weeks chosen)
    useEffect(() => { setPicked((p) => p.filter((id) => systems.has(id) && !systems.get(id).booked)); }, [systems]);

    const room = MAX_TRIP_STOPS - picked.length;
    const toggle = (id) => setPicked((p) => {
        if (p.includes(id)) return p.filter((x) => x !== id);
        if (p.length >= MAX_TRIP_STOPS) { toast.error(`A trip has at most ${MAX_TRIP_STOPS} stops.`, { id: "trip-full" }); return p; }
        return [...p, id];
    });
    const pickGroup = (g) => {
        const free = g.systems.filter((s) => !s.booked && !picked.includes(s.systemId)).map((s) => s.systemId);
        if (!free.length) return;
        if (!room) { toast.error(`A trip has at most ${MAX_TRIP_STOPS} stops.`, { id: "trip-full" }); return; }
        if (free.length > room) toast(`Added the ${room} most urgent. A trip has at most ${MAX_TRIP_STOPS} stops.`, { id: "trip-full" });
        setPicked((p) => [...p, ...free.slice(0, MAX_TRIP_STOPS - p.length)]);
    };

    const total = systems.size;
    const open = [...systems.values()].filter((s) => !s.booked).length;
    const groups = data?.groups || [];

    return (
        <div className="space-y-5 pb-4">
            <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 basis-64 text-sm text-body dark:text-bodydark">
                    Systems with filters overdue or due soon, grouped by area. Tick neighbours (up to {MAX_TRIP_STOPS}) to visit them on one day.
                </p>
                <div role="tablist" aria-label="Due within" className="flex items-center gap-1 rounded-xl border border-stroke bg-white p-1 text-sm dark:border-strokedark dark:bg-boxdark">
                    <span className="px-2 text-body dark:text-bodydark">Due within</span>
                    {WEEKS.map((w) => (
                        <button key={w} type="button" role="tab" aria-selected={weeks === w} onClick={() => setWeeks(w)}
                            className={`rounded-lg px-3 py-1.5 font-medium transition ${weeks === w ? "bg-primary text-white" : "hover:text-primary"}`}>
                            {w} week{w === 1 ? "" : "s"}
                        </button>
                    ))}
                </div>
            </div>

            {error && (
                <div role="alert" className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <Icon name="alert" className="h-5 w-5 shrink-0" /><span className="flex-1">{error}</span>
                    <button type="button" onClick={load} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white transition hover:bg-rose-700">Try again</button>
                </div>
            )}

            {loading && !data && (
                <div className="grid gap-4 lg:grid-cols-2" role="status" aria-label="Loading">
                    {[0, 1, 2, 3].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white dark:bg-boxdark" />)}
                </div>
            )}

            {data && !groups.length && (
                <div className="flex flex-col items-center rounded-2xl border border-stroke bg-white px-6 py-14 text-center dark:border-strokedark dark:bg-boxdark">
                    <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-meta-3/10 text-meta-3"><Icon name="check" /></span>
                    <p className="font-semibold text-black dark:text-white">Nothing is due in the next {weeks === 1 ? "week" : `${weeks} weeks`}</p>
                    <p className="text-sm text-body dark:text-bodydark">Look further ahead to plan early trips.</p>
                </div>
            )}

            {data && groups.length > 0 && (
                <>
                    <p className={`text-sm text-body transition-opacity dark:text-bodydark ${loading ? "opacity-50" : ""}`}>
                        <span className="font-semibold text-black dark:text-white">{total}</span> system{total === 1 ? "" : "s"} in {groups.length} area{groups.length === 1 ? "" : "s"}
                        {total > open && `, ${total - open} already booked`}
                        {data.hiddenLongOverdue > 0 && !longOverdue && (
                            <> · {data.hiddenLongOverdue} more are over {Math.round(data.longOverdueDays / 30)} months late <button type="button" onClick={() => setLongOverdue(true)} className="font-medium text-primary hover:underline">Show them</button></>
                        )}
                        {longOverdue && <> · <button type="button" onClick={() => setLongOverdue(false)} className="font-medium text-primary hover:underline">Hide those over {Math.round(data.longOverdueDays / 30)} months late</button></>}
                    </p>
                    <div className={`grid items-start gap-4 lg:grid-cols-2 ${loading ? "opacity-50" : ""}`}>
                        {groups.map((g) => {
                            const free = g.systems.filter((s) => !s.booked);
                            const allPicked = free.length > 0 && free.every((s) => picked.includes(s.systemId));
                            return (
                                <section key={g.key} className="overflow-hidden rounded-2xl border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark">
                                    <header className="flex items-center gap-3 border-b border-stroke px-4 py-3 dark:border-strokedark">
                                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${g.key === NO_AREA ? "bg-gray-2 text-body dark:bg-meta-4" : "bg-primary/10 text-primary"}`}><Icon name="map" className="h-4 w-4" /></span>
                                        <div className="min-w-0 flex-1">
                                            <h3 className="truncate font-semibold text-black dark:text-white">{g.area}{g.county && <span className="font-normal text-body dark:text-bodydark"> · {g.county}</span>}</h3>
                                            <p className="text-xs text-body dark:text-bodydark">{g.systems.length} system{g.systems.length === 1 ? "" : "s"}{free.length < g.systems.length ? `, ${g.systems.length - free.length} booked` : ""}</p>
                                        </div>
                                        {free.length > 0 && !allPicked && (
                                            <button type="button" onClick={() => pickGroup(g)} className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-primary transition hover:bg-primary/10">
                                                {(() => { const n = free.filter((s) => !picked.includes(s.systemId)).length; return n <= room ? "Tick all" : room ? `Tick ${room} most urgent` : "Trip is full"; })()}
                                            </button>
                                        )}
                                    </header>
                                    {g.key === NO_AREA && <p className="border-b border-stroke bg-gray-2/50 px-4 py-2 text-xs text-body dark:border-strokedark dark:bg-meta-4/40 dark:text-bodydark">Give these an area in Clients → Check areas, so they join their neighbours.</p>}
                                    <ul className="max-h-[26rem] divide-y divide-stroke overflow-y-auto dark:divide-strokedark">
                                        {g.systems.map((s) => {
                                            const on = picked.includes(s.systemId);
                                            return (
                                                <li key={s.systemId}>
                                                    <label className={`flex items-start gap-3 px-4 py-3 text-sm ${s.booked ? "opacity-60" : "cursor-pointer hover:bg-gray-2/60 dark:hover:bg-meta-4/40"} ${on ? "bg-primary/5 dark:bg-primary/10" : ""}`}>
                                                        <input type="checkbox" checked={on} disabled={!!s.booked} onChange={() => toggle(s.systemId)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
                                                        <span className="min-w-0 flex-1">
                                                            <span className="block truncate font-medium text-black dark:text-white">{s.clientName}</span>
                                                            <span className="block truncate text-body dark:text-bodydark">{s.place}{s.typeName ? ` · ${s.typeName}` : ""}</span>
                                                            <span className="mt-1 block text-xs text-body dark:text-bodydark">{s.filters.map((f) => f.label.replace(/ filter$/, "")).join(", ")}</span>
                                                        </span>
                                                        <span className="flex shrink-0 flex-col items-end gap-1">
                                                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${dueTone(s.due)}`}>{dueText(s.due)}</span>
                                                            {s.booked && <span className="text-xs text-primary">Booked {shortDay(s.booked.day)}</span>}
                                                            {on && <span className="text-xs font-semibold text-primary">Stop {picked.indexOf(s.systemId) + 1}</span>}
                                                        </span>
                                                    </label>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            );
                        })}
                    </div>
                </>
            )}

            {picked.length > 0 && (
                <div className="sticky bottom-3 z-30 flex items-center justify-between gap-3 rounded-2xl border border-stroke bg-white/95 px-4 py-3 shadow-default backdrop-blur dark:border-strokedark dark:bg-boxdark/95">
                    <p className="min-w-0 text-sm text-body dark:text-bodydark">
                        <span className="font-semibold text-black dark:text-white">{picked.length} of {MAX_TRIP_STOPS}</span> stops
                        <span className="hidden sm:inline">: {picked.map((id) => systems.get(id)?.clientName).join(", ")}</span>
                    </p>
                    <div className="flex shrink-0 gap-2">
                        <button type="button" onClick={() => setPicked([])} className="rounded-xl px-3 py-2 text-sm font-medium transition hover:text-primary">Clear</button>
                        <button type="button" onClick={() => setPlanning(true)} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-opacity-90">Plan trip</button>
                    </div>
                </div>
            )}

            {planning && (
                <TripForm stops={picked.map((id) => systems.get(id)).filter(Boolean)} onClose={() => setPlanning(false)}
                    onReorder={setPicked} onBooked={(day) => { setPlanning(false); setPicked([]); onBooked(day); }} />
            )}
        </div>
    );
}
