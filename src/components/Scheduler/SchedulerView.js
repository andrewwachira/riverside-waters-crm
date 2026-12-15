"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getScheduleForMonth } from "@/actions/reminders";
import { Icon, fadeUp } from "@/components/ui";
import { entriesByDay, makeKey, todayKey } from "@/lib/utils/schedule";
import MonthCalendar from "./MonthCalendar";
import DayList from "./DayList";
import MonthReminders from "./MonthReminders";
import Overdue from "./Overdue";
import TripPlanner from "./TripPlanner";
import VisitForm from "./VisitForm";

const EMPTY = { rows: [], visits: [], booked: {} };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FIRST_YEAR = 2021; // the first installations

const select = "cursor-pointer rounded-xl border border-stroke bg-white px-3 py-2 text-sm font-semibold text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-strokedark dark:bg-boxdark dark:text-white";
const arrow = "rounded-xl border border-stroke bg-white p-2.5 text-black transition hover:border-primary hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 dark:border-strokedark dark:bg-boxdark dark:text-white";
const Chevron = ({ d }) => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-4 w-4" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>;

const TABS = [
    { id: "calendar", label: "Calendar", href: "/dashboard/scheduler" },
    { id: "trips", label: "Trips", href: "/dashboard/scheduler?tab=trips" },
    { id: "overdue", label: "Overdue", href: "/dashboard/scheduler?tab=overdue" },
];
const tabClass = (on) => `rounded-lg px-4 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? "bg-primary text-white" : "hover:text-primary"}`;

// Scheduler page. Calendar tab: the month's calendar with the chosen day's list, and the month's reminder
// table; one load per month feeds both, so they always agree. Overdue tab: see Overdue.js.
function SchedulerView() {
    // The tab is in the address, so the browser's Back button returns to it
    const params = useSearchParams();
    const tab = ["overdue", "trips"].includes(params.get("tab")) ? params.get("tab") : "calendar";
    const [overdueOpened, setOverdueOpened] = useState(false);
    const [tripsOpened, setTripsOpened] = useState(false);
    useEffect(() => { if (tab === "overdue") setOverdueOpened(true); if (tab === "trips") setTripsOpened(true); }, [tab]);

    const today = todayKey();
    const thisYear = Number(today.slice(0, 4)), thisMonth = Number(today.slice(5, 7)) - 1;
    const [shown, setShown] = useState({ year: thisYear, month: thisMonth });
    const [picked, setPicked] = useState(today);
    const [{ rows, visits, booked }, setMonth] = useState(EMPTY);
    const [booking, setBooking] = useState(null);   // what the booking form starts with, while it's open
    const [visitsVersion, setVisitsVersion] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const cache = useRef(new Map()); // "2026-11" -> the month, so going back to a month is instant
    const latest = useRef(null);     // the month asked for last; slower answers for other months are only cached
    const dayList = useRef(null);

    const load = useCallback(async ({ year, month }, fresh = false) => {
        const key = `${year}-${month}`;
        latest.current = key;
        setError(null);
        if (!fresh && cache.current.has(key)) {
            setMonth(cache.current.get(key));
            setLoading(false);
            return;
        }
        setLoading(true);
        let res;
        try {
            res = await getScheduleForMonth({ year, month });
        } catch (err) {
            res = { error: "Could not load this month. Check your connection and try again." };
        }
        if (!res.error) cache.current.set(key, res);
        if (latest.current !== key) return;
        setError(res.error || null);
        setMonth(res.error ? EMPTY : res);
        setLoading(false);
    }, []);

    useEffect(() => { load(shown); }, [load, shown]);

    // Opened from a client's page: /dashboard/scheduler?client=<id>&system=<id>
    const forClient = params.get("client"), forSystem = params.get("system");
    useEffect(() => {
        if (!forClient) return;
        setBooking({ clientId: forClient, systemId: forSystem });
        window.history.replaceState(null, "", "/dashboard/scheduler");
    }, [forClient, forSystem]);

    const reload = () => {
        cache.current.clear();
        setVisitsVersion((v) => v + 1);
        load(shown, true);
    };
    const closeBooking = useCallback(() => setBooking(null), []);
    // After booking, the calendar shows the visit's day
    const visitSaved = ({ day }) => {
        setBooking(null);
        const year = Number(day.slice(0, 4)), month = Number(day.slice(5, 7)) - 1;
        if (year === shown.year && month === shown.month) reload();
        else {
            cache.current.clear();
            setVisitsVersion((v) => v + 1);
            goTo(year, month);
        }
        setPicked(day);
    };

    const goTo = (year, month) => {
        const d = new Date(Date.UTC(year, month, 1)); // month 12 is January of the next year
        const next = { year: d.getUTCFullYear(), month: d.getUTCMonth() };
        if (next.year === shown.year && next.month === shown.month) return;
        setMonth(EMPTY);
        setLoading(true);
        setShown(next);
        setPicked(next.year === thisYear && next.month === thisMonth ? today : null);
    };

    const entries = useMemo(() => entriesByDay(rows, today), [rows, today]);
    const visitsByDay = useMemo(() => {
        const days = new Map();
        for (const v of visits) days.set(v.day, [...(days.get(v.day) || []), v]);
        return days;
    }, [visits]);
    const busyDays = useMemo(() => [...new Set([...entries.keys(), ...visitsByDay.keys()])].sort(), [entries, visitsByDay]);
    // Another month opens on its first day with something on it
    const selected = picked || busyDays[0] || makeKey(shown.year, shown.month, 1);
    const nextDay = busyDays.find((d) => d > selected);

    const counts = useMemo(() => {
        const all = [...entries.values()].flat();
        // A system can have two due dates in one month, so systems are counted once
        const systems = (list) => new Set(list.map((e) => e.systemId || e.clientId)).size;
        return { systems: systems(all), filters: all.reduce((n, e) => n + e.filters.length, 0), late: systems(all.filter((e) => e.tone === "late")) };
    }, [entries]);

    const pickDay = (day) => {
        setPicked(day);
        // On phones the list is under the calendar: bring it into view
        if (window.matchMedia("(max-width: 1023px)").matches) {
            requestAnimationFrame(() => dayList.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
        }
    };

    const years = Array.from({ length: thisYear + 3 - FIRST_YEAR }, (_, i) => FIRST_YEAR + i);
    const header = fadeUp(0), calendar = fadeUp(1);
    const isThisMonth = shown.year === thisYear && shown.month === thisMonth;

    return (
        <div className="mx-auto max-w-screen-2xl space-y-5">
            <div style={header.style} className={`${header.className} flex flex-wrap items-end gap-3`}>
                <div className="min-w-0 flex-1 basis-60">
                    <h1 className="text-2xl font-bold text-black dark:text-white sm:text-3xl">Scheduler</h1>
                    <p className="text-sm text-body dark:text-bodydark" aria-live="polite">
                        {tab === "overdue" ? "Clients to call or text about expired filters" : tab === "trips" ? "Visit neighbours on one day, to save time and transport" : loading ? "Loading the month..." : error ? "The month could not be loaded"
                            : !counts.systems ? `Nothing is due in ${MONTHS[shown.month]} ${shown.year}`
                                : <>{counts.filters} filter{counts.filters === 1 ? "" : "s"} due in {counts.systems} system{counts.systems === 1 ? "" : "s"}{counts.late > 0 && <span className="text-rose-600 dark:text-rose-400">, {counts.late} past due</span>}</>}
                        {tab === "calendar" && !loading && visits.length > 0 && `, ${visits.length} site visit${visits.length === 1 ? "" : "s"}`}
                    </p>
                </div>
                <div role="tablist" aria-label="Scheduler view" className="flex rounded-xl border border-stroke bg-white p-1 dark:border-strokedark dark:bg-boxdark">
                    {TABS.map((t) => (
                        <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`}
                            onClick={() => window.history.replaceState(null, "", t.href)} className={tabClass(tab === t.id)}>{t.label}</button>
                    ))}
                </div>
            </div>

            <div role="tabpanel" id="panel-calendar" aria-labelledby="tab-calendar" className={tab === "calendar" ? "space-y-5" : "hidden"}>
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => goTo(shown.year, shown.month - 1)} disabled={shown.year === years[0] && shown.month === 0} aria-label="Previous month" className={arrow}><Chevron d="M15.75 19.5 8.25 12l7.5-7.5" /></button>
                    <select aria-label="Month" value={shown.month} onChange={(e) => goTo(shown.year, Number(e.target.value))} className={select}>
                        {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                    </select>
                    <select aria-label="Year" value={shown.year} onChange={(e) => goTo(Number(e.target.value), shown.month)} className={select}>
                        {years.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                    <button type="button" onClick={() => goTo(shown.year, shown.month + 1)} disabled={shown.year === years[years.length - 1] && shown.month === 11} aria-label="Next month" className={arrow}><Chevron d="m8.25 4.5 7.5 7.5-7.5 7.5" /></button>
                    {!isThisMonth && <button type="button" onClick={() => goTo(thisYear, thisMonth)} className="rounded-xl px-3 py-2 text-sm font-medium text-primary transition hover:bg-primary/10">Today</button>}
                </div>

                {error && (
                    <div role="alert" className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                        <Icon name="alert" className="h-5 w-5 shrink-0" /><span className="flex-1">{error}</span>
                        <button type="button" onClick={() => load(shown, true)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white transition hover:bg-rose-700">Try again</button>
                    </div>
                )}

                <section style={calendar.style} className={`${calendar.className} grid gap-6 rounded-2xl border border-stroke bg-white p-3 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-6 lg:grid-cols-[minmax(0,1fr)_20rem]`}>
                    <MonthCalendar year={shown.year} month={shown.month} entries={entries} visits={visitsByDay} today={today} selected={selected} onSelect={pickDay} loading={loading} />
                    <div ref={dayList} className="scroll-mt-28 scroll-mb-6 border-t border-stroke px-1 pt-5 dark:border-strokedark lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                        <DayList day={selected} entries={entries.get(selected) || []} visits={visitsByDay.get(selected) || []} booked={booked} nextDay={nextDay}
                            canBook={selected >= today} onSelect={pickDay} onBook={setBooking} onChanged={reload} loading={loading} />
                    </div>
                </section>

                <MonthReminders title={`Filters due in ${MONTHS[shown.month]} ${shown.year}`} rows={rows} loading={loading} failed={!!error} onRefresh={() => load(shown, true)} />
            </div>

            {/* Loaded when first opened, then kept: changing tab never loses the selection or stops a send */}
            <div role="tabpanel" id="panel-overdue" aria-labelledby="tab-overdue" className={tab === "overdue" ? "" : "hidden"}>
                {overdueOpened && <Overdue version={visitsVersion} onBook={setBooking} onSent={() => { cache.current.clear(); load(shown, true); }} />}
            </div>

            <div role="tabpanel" id="panel-trips" aria-labelledby="tab-trips" className={tab === "trips" ? "" : "hidden"}>
                {tripsOpened && <TripPlanner version={visitsVersion} onBooked={(day) => { visitSaved({ day }); window.history.replaceState(null, "", "/dashboard/scheduler"); }} />}
            </div>

            {booking && <VisitForm start={booking} onClose={closeBooking} onSaved={visitSaved} />}
        </div>
    );
}

export default SchedulerView;
