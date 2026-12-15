"use client";
// A visit team member's own visits (today, 3 days, the week or the month), day by day, in the dashboard's look:
// the same header, page title, tabs and panels. Each visit has what's needed on site: the time, the client,
// where, who to call, directions and the office's notes, and marking it done (with a note for the office).
// Earlier visits still not marked done stay at the top for a few days.
import { useMemo, useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { markVisitDone, signOutTechnician, undoVisitDone } from "@/actions/team";
import ClickOutside from "@/components/ClickOutside";
import { Icon, Panel } from "@/components/ui";
import { dayKey, formatKey } from "@/lib/utils/schedule";
import { formatTime } from "@/lib/utils/visits";

// Each tab runs from today to its last day, so a longer tab includes the shorter ones
const RANGES = [
    { id: "today", label: "Today", short: "Today", days: 1 },
    { id: "3days", label: "Next 3 days", short: "3 days", days: 3 },
    { id: "week", label: "Next 7 days", short: "7 days", days: 7 },
    { id: "month", label: "Next 30 days", short: "30 days", days: 30 },
];

const tabClass = (on) => `rounded-lg px-2 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-4 ${on ? "bg-primary text-white" : "hover:text-primary"}`;
const outlined = "flex items-center whitespace-nowrap justify-center gap-2 rounded-xl border border-stroke px-3 py-2.5 text-sm font-medium text-black transition hover:border-primary hover:text-primary";

const addDays = (day, n) => {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
};
const dayTitle = (day, today) => day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : day === addDays(today, -1) ? "Yesterday" : formatKey(day, { weekday: "long" });
const mapsUrl = (address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, Kenya`)}`;
const phoneText = (p) => `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}`;
const dayOf = (iso) => dayKey(iso);
const timeOf = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" }).toUpperCase();
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

function DoneBox({ v, onUndo, busy }) {
    return (
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-meta-3/30 bg-meta-3/10 p-3 text-sm text-black">
            <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-meta-3" />
            <div className="min-w-0 flex-1">
                <p><span className="font-medium">Done</span>{v.done ? ` at ${timeOf(v.done.at)}${v.done.mine ? "" : ` (${v.done.by})`}` : ""}</p>
                {v.done?.note && <p className="mt-0.5 whitespace-pre-wrap break-words">{v.done.note}</p>}
            </div>
            {onUndo && <button type="button" disabled={busy} onClick={onUndo} className="shrink-0 font-medium text-primary hover:underline disabled:opacity-60">Undo</button>}
        </div>
    );
}

function Visit({ v, today }) {
    const router = useRouter();
    const [marking, setMarking] = useState(false);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const done = v.status === "Done";
    const late = !done && v.day < today;
    const canMark = !done && v.day <= today;
    const canUndo = done && v.done?.mine && dayOf(v.done.at) === today;

    const save = async (action) => {
        setBusy(true);
        setError("");
        const res = await action().catch(() => ({ error: "No connection. Check your data or Wi-Fi and try again." }));
        if (res.error) { setBusy(false); setError(res.error); return; }
        setMarking(false);
        setNote("");
        router.refresh();
        setBusy(false);
    };

    return (
        <li className="flex flex-col gap-1 px-4 py-4 sm:flex-row sm:gap-4">
            <div className="flex shrink-0 items-baseline gap-2 sm:block sm:w-20">
                <p className="whitespace-nowrap font-semibold text-black">{formatTime(v.time)}</p>
                {v.trip && <p className="whitespace-nowrap text-xs">Stop {v.trip.stop} of {v.trip.of}</p>}
            </div>
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-black">{v.clientName}</p>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{v.purpose}</span>
                    {late && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Not marked done</span>}
                </div>
                {v.address && <p className="mt-0.5 text-sm">{v.address}</p>}
                {v.contactName && <p className="text-sm">Ask for <span className="font-medium text-black">{v.contactName}</span></p>}
                {v.team.length > 0 && <p className="text-sm">With {v.team.join(", ")}</p>}

                {v.notes && !done && (
                    <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-black">
                        <Icon name="clipboard" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                        <p className="min-w-0 whitespace-pre-wrap break-words"><span className="font-medium">Office notes: </span>{v.notes}</p>
                    </div>
                )}

                {done && <DoneBox v={v} busy={busy} onUndo={canUndo ? () => save(() => undoVisitDone(v._id)) : null} />}

                {!done && (
                    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex">
                        {v.phoneNumber
                            ? <a href={`tel:+${v.phoneNumber}`} className="flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-3 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90">
                                <Icon name="phone" className="h-4 w-4 shrink-0" />Call {phoneText(v.phoneNumber)}
                            </a>
                            : <span className="flex items-center justify-center rounded-xl border border-dashed border-stroke px-3 py-2.5 text-sm">No phone number</span>}
                        {v.address && (
                            <a href={mapsUrl(v.address)} target="_blank" rel="noopener noreferrer" className={outlined}>
                                <Icon name="map" className="h-4 w-4 shrink-0" />Directions
                            </a>
                        )}
                    </div>
                )}

                {canMark && !marking && (
                    <button type="button" onClick={() => setMarking(true)} className={`${outlined} mt-2 w-full sm:w-auto`}>
                        <Icon name="check" className="h-4 w-4 shrink-0" />Mark done
                    </button>
                )}
                {canMark && marking && (
                    <form onSubmit={(e) => { e.preventDefault(); save(() => markVisitDone({ id: v._id, note })); }} className="mt-3 space-y-2 rounded-xl border border-stroke p-3">
                        <label htmlFor={`note-${v._id}`} className="block text-sm font-medium text-black">Anything the office should know? <span className="font-normal text-body">(optional)</span></label>
                        <textarea id={`note-${v._id}`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Only the prefilters were changed"
                            className="w-full rounded-xl border border-stroke px-3 py-2 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" />
                        <div className="flex gap-2">
                            <button type="button" disabled={busy} onClick={() => { setMarking(false); setError(""); }} className={`${outlined} flex-1`}>Cancel</button>
                            <button type="submit" disabled={busy} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-meta-3 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">
                                <Icon name="check" className="h-4 w-4 shrink-0" />{busy ? "Saving..." : "Mark done"}
                            </button>
                        </div>
                    </form>
                )}
                {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
            </div>
        </li>
    );
}

function Header({ name }) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [refreshing, startRefresh] = useTransition();
    const signOut = async () => {
        await signOutTechnician().catch(() => {});
        window.location.assign("/team/sign-in");
    };
    return (
        <header className="sticky top-0 z-99 flex bg-white drop-shadow-md">
            <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-3 md:px-6">
                <Image src="/images/riverside-water-logo.png" alt="Riverside Water" width={120} height={100} className="h-auto w-24 sm:w-28" priority />
                <ClickOutside onClick={() => setOpen(false)} className="relative">
                    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-3 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <span className="hidden text-right sm:block">
                            <span className="block text-sm font-medium text-black">{name}</span>
                            <span className="block text-xs">Visit team</span>
                        </span>
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">{initials(name) || "?"}</span>
                        <svg className="fill-current" width="12" height="8" viewBox="0 0 12 8" aria-hidden><path fillRule="evenodd" clipRule="evenodd" d="M.41.91a.83.83 0 0 1 1.18 0L6 5.32 10.41.91a.83.83 0 1 1 1.18 1.18l-5 5a.83.83 0 0 1-1.18 0l-5-5A.83.83 0 0 1 .41.91Z" /></svg>
                    </button>
                    {open && (
                        <div role="menu" className="absolute right-0 mt-3 w-56 overflow-hidden rounded-xl border border-stroke bg-white shadow-default">
                            <p className="border-b border-stroke px-4 py-3 text-sm sm:hidden"><span className="block font-medium text-black">{name}</span>Visit team</p>
                            <button type="button" role="menuitem" disabled={refreshing} onClick={() => { setOpen(false); startRefresh(() => router.refresh()); }}
                                className="flex w-full items-center gap-3 px-4 py-3 text-sm font-medium transition hover:text-primary"><Icon name="refresh" className="h-5 w-5" />Refresh visits</button>
                            <button type="button" role="menuitem" onClick={signOut}
                                className="flex w-full items-center gap-3 border-t border-stroke px-4 py-3 text-sm font-medium transition hover:text-primary"><Icon name="power" className="h-5 w-5" />Sign out</button>
                        </div>
                    )}
                </ClickOutside>
            </div>
        </header>
    );
}

export default function TeamSchedule({ data }) {
    const [range, setRange] = useState("3days");
    const { today = "", visits = [], name = "" } = data;
    const shown = RANGES.find((r) => r.id === range);

    const counts = useMemo(() => Object.fromEntries(RANGES.map((r) => [r.id, visits.filter((v) => v.day < addDays(today, r.days)).length])), [visits, today]);
    const days = useMemo(() => {
        const last = addDays(today, shown.days);
        const map = new Map();
        for (const v of visits.filter((x) => x.day < last)) map.set(v.day, [...(map.get(v.day) || []), v]);
        return [...map.entries()];
    }, [visits, today, shown]);
    const lastDay = addDays(today, shown.days - 1);
    const upTo = shown.days === 1 ? "today" : `up to ${formatKey(lastDay, { weekday: "long", day: "numeric", month: "short" })}`;
    const later = visits.filter((v) => v.day > lastDay);
    const wider = RANGES.find((r) => r.days > shown.days && later.some((v) => v.day < addDays(today, r.days)));

    return (
        <>
            <Header name={name} />
            <main className="mx-auto max-w-4xl p-4 md:p-6">
                <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                    <h1 className="text-title-md2 font-semibold text-black">My visits</h1>
                    {today && <p className="font-medium">{formatKey(today, { weekday: "long", day: "numeric", month: "long" })}</p>}
                </div>

                <div role="tablist" aria-label="Show visits for" className="mb-5 grid grid-cols-4 rounded-xl border border-stroke bg-white p-1 sm:inline-grid">
                    {RANGES.map((r) => (
                        <button key={r.id} type="button" role="tab" aria-selected={range === r.id} onClick={() => setRange(r.id)} className={tabClass(range === r.id)}>
                            <span className="sm:hidden">{r.short}</span><span className="hidden sm:inline">{r.label}</span>{counts[r.id] > 0 && <span className={`ml-1.5 text-xs ${range === r.id ? "text-white/80" : ""}`}>{counts[r.id]}</span>}
                        </button>
                    ))}
                </div>

                {data.error && (
                    <div role="alert" className="mb-5 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                        <Icon name="alert" className="h-5 w-5 shrink-0" />{data.error}
                    </div>
                )}

                {!data.error && days.length === 0 && (
                    <Panel icon="calendar" title={`No visits ${upTo}`} subtitle="The office adds your visits here when they book them." />
                )}

                <div className="space-y-5">
                    {days.map(([day, list], i) => {
                        const trips = new Set(list.filter((v) => v.trip).map((v) => v.trip.id)).size;
                        const areas = [...new Set(list.map((v) => v.area).filter(Boolean))].map((a) => a.replace(/ Town\b/, ""));
                        return (
                            <Panel key={day} index={i} icon="calendar" title={dayTitle(day, today)} count={list.length}
                                subtitle={[formatKey(day, { day: "numeric", month: "long" }), trips ? (trips === 1 ? "one trip" : `${trips} trips`) : "", areas.join(", ")].filter(Boolean).join(" · ")}>
                                <ul className="divide-y divide-stroke overflow-hidden rounded-xl border border-stroke">{list.map((v) => <Visit key={v._id} v={v} today={today} />)}</ul>
                            </Panel>
                        );
                    })}
                </div>

                {!data.error && (
                    <p className="mt-5 text-center text-sm">
                        {days.length > 0 && <>Nothing else booked {upTo}. </>}
                        {later.length > 0 && (wider
                            ? <button type="button" onClick={() => setRange(wider.id)} className="font-medium text-primary hover:underline">{later.length} more after that: see {wider.label.toLowerCase()}</button>
                            : <>{later.length} more booked after that.</>)}
                    </p>
                )}
            </main>
        </>
    );
}
