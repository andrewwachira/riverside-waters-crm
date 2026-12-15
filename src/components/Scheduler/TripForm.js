"use client";
// Books the ticked systems as one trip: the day, the first stop's time and how long each stop takes give
// every stop its time. Stops can be put in another order (the route) before booking.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import { bookTrip, getVisitForm } from "@/actions/visits";
import { Icon } from "@/components/ui";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { todayKey } from "@/lib/utils/schedule";
import { LATEST_STOP, STOP_MINUTES, VISIT_PURPOSES, formatTime, isPast, stopTimes } from "@/lib/utils/visits";

const input = "w-full rounded-xl border border-stroke bg-white px-3 py-2.5 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-strokedark dark:bg-form-input dark:text-white";
const label = "mb-2 block text-sm font-medium text-black dark:text-white";
const outlined = "rounded-xl border border-stroke px-4 py-2.5 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark";
const small = "rounded-lg p-1.5 text-body transition hover:bg-gray-2 hover:text-primary disabled:opacity-30 dark:text-bodydark dark:hover:bg-meta-4";

/** The next working day (Monday to Saturday) */
function nextWorkingDay() {
    const d = new Date(`${todayKey()}T12:00:00Z`);
    do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() === 0);
    return d.toISOString().slice(0, 10);
}

/** stops: [{ systemId, clientName, place, phoneNumber, filters }] in trip order */
export default function TripForm({ stops, onClose, onReorder, onBooked }) {
    const [day, setDay] = useState(nextWorkingDay);
    const [start, setStart] = useState("09:00");
    const [minutes, setMinutes] = useState(45);
    const [purpose, setPurpose] = useState("Filter change");
    const [people, setPeople] = useState(null);
    const [team, setTeam] = useState(() => new Set());
    const [notes, setNotes] = useState("");
    const [text, setText] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const panel = useRef(null);

    useEffect(() => {
        getVisitForm().then((res) => { if (res.error) setError(res.error); else setPeople(res.team); })
            .catch(() => setError("Could not load the visit team. Check your connection."));
    }, []);

    // The page behind stays still, and Escape closes the form
    useEffect(() => {
        panel.current?.focus();
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented) onClose(); };
        document.addEventListener("keydown", onKey);
        return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", onKey); };
    }, [onClose]);

    const times = start ? stopTimes(start, minutes, stops.length) : [];
    const tooLate = times.length > 0 && times[times.length - 1] > LATEST_STOP;
    const past = !!(day && start) && isPast(day, start);
    const textable = stops.filter((s) => normalizeKenyanPhone(s.phoneNumber)).length;

    const move = (i, by) => {
        const ids = stops.map((s) => s.systemId);
        [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
        onReorder(ids);
    };
    const remove = (id) => {
        const ids = stops.map((s) => s.systemId).filter((x) => x !== id);
        onReorder(ids);
        if (!ids.length) onClose();
    };
    const toggle = (id) => setTeam((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });

    const book = async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!day || !start) return setError("Choose the day and the time of the first stop.");
        if (tooLate) return setError(`The last stop would be after ${formatTime(LATEST_STOP)}. Start earlier or take fewer stops.`);
        if (past) return setError("That time has already passed. Choose a later day or time.");
        if (!team.size && !window.confirm("Nobody is chosen to go yet. Book the trip anyway?")) return;
        setBusy(true);
        setError("");
        const res = await bookTrip({ day, start, minutes, purpose, team: [...team], notes, text, stops: stops.map((s) => s.systemId) })
            .catch(() => ({ error: "The connection was lost. Check the calendar before trying again: the trip may have been booked." }));
        setBusy(false);
        if (res.error) { setError(res.error); return; }
        const failed = res.booked.filter((b) => b.sms?.status === "Failed");
        const texted = res.booked.filter((b) => b.sms?.status === "Sent").length;
        toast.success(`Trip booked: ${res.booked.length} visit${res.booked.length === 1 ? "" : "s"}${texted ? `, ${texted} client${texted === 1 ? "" : "s"} texted` : ""}`);
        if (failed.length) toast.error(`Not texted: ${failed.map((b) => b.clientName).join(", ")}. Call ${failed.length === 1 ? "them" : "these clients"}.`, { duration: 9000 });
        onBooked(res.day);
    };

    return createPortal(
        <div className="fixed inset-0 z-9999 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
            <form ref={panel} tabIndex={-1} onSubmit={book} role="dialog" aria-modal="true" aria-labelledby="trip-form-title"
                className="flex max-h-[94dvh] w-full max-w-xl flex-col rounded-t-2xl bg-white text-body shadow-xl outline-none motion-safe:animate-fade-up dark:bg-boxdark dark:text-bodydark sm:rounded-2xl">
                <div className="flex items-center justify-between border-b border-stroke px-5 py-4 dark:border-strokedark">
                    <h2 id="trip-form-title" className="text-lg font-semibold text-black dark:text-white">Plan a trip <span className="font-normal text-body dark:text-bodydark">· {stops.length} stop{stops.length === 1 ? "" : "s"}</span></h2>
                    <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-sm font-medium hover:text-primary">Close</button>
                </div>

                <div className="space-y-5 overflow-y-auto px-5 py-5">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <div><label htmlFor="trip-day" className={label}>Day</label><input id="trip-day" type="date" min={todayKey()} value={day} onChange={(e) => setDay(e.target.value)} className={input} /></div>
                        <div><label htmlFor="trip-start" className={label}>First stop</label><input id="trip-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} className={input} /></div>
                        <div className="col-span-2 sm:col-span-1">
                            <label htmlFor="trip-minutes" className={label}>Each stop</label>
                            <select id="trip-minutes" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={input}>
                                {STOP_MINUTES.map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`}</option>)}
                            </select>
                        </div>
                    </div>

                    <div>
                        <span className={label}>Stops, in the order of the route</span>
                        <ol className="divide-y divide-stroke rounded-xl border border-stroke dark:divide-strokedark dark:border-strokedark">
                            {stops.map((s, i) => (
                                <li key={s.systemId} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                                    <span className="w-16 shrink-0 font-semibold tabular-nums text-black dark:text-white">{times[i] ? formatTime(times[i]) : "--"}</span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-medium text-black dark:text-white">{s.clientName}</span>
                                        <span className="block truncate text-xs">{s.place}</span>
                                    </span>
                                    <span className="flex shrink-0 items-center">
                                        <button type="button" aria-label={`Move ${s.clientName} earlier`} disabled={i === 0} onClick={() => move(i, -1)} className={small}><svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden><path fillRule="evenodd" d="M10 5a.75.75 0 0 1 .53.22l4.25 4.25a.75.75 0 1 1-1.06 1.06L10 6.81l-3.72 3.72a.75.75 0 0 1-1.06-1.06l4.25-4.25A.75.75 0 0 1 10 5Z" clipRule="evenodd" /></svg></button>
                                        <button type="button" aria-label={`Move ${s.clientName} later`} disabled={i === stops.length - 1} onClick={() => move(i, 1)} className={small}><svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden><path fillRule="evenodd" d="M10 15a.75.75 0 0 1-.53-.22L5.22 10.53a.75.75 0 1 1 1.06-1.06L10 13.19l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25A.75.75 0 0 1 10 15Z" clipRule="evenodd" /></svg></button>
                                        <button type="button" aria-label={`Take ${s.clientName} off the trip`} onClick={() => remove(s.systemId)} className={small}><svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden><path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" /></svg></button>
                                    </span>
                                </li>
                            ))}
                        </ol>
                        {tooLate && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">The last stop is after {formatTime(LATEST_STOP)}. Start earlier, shorten the stops or take one off.</p>}
                    </div>

                    <div>
                        <label htmlFor="trip-purpose" className={label}>What for</label>
                        <select id="trip-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} className={input}>
                            {VISIT_PURPOSES.map((p) => <option key={p}>{p}</option>)}
                        </select>
                    </div>

                    <fieldset>
                        <legend className={label}>Who&apos;s going</legend>
                        <div className="flex flex-wrap gap-2">
                            {!people && <span className="text-sm">Loading...</span>}
                            {people?.length === 0 && <span className="text-sm">Nobody on the visit team yet: add people in Settings.</span>}
                            {people?.map((p) => (
                                <label key={p._id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${team.has(p._id) ? "border-primary bg-primary/5 font-medium text-black dark:bg-primary/20 dark:text-white" : "border-stroke hover:border-primary/50 dark:border-strokedark"}`}>
                                    <input type="checkbox" checked={team.has(p._id)} onChange={() => toggle(p._id)} className="h-4 w-4 accent-primary" />{p.name}
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <div>
                        <label htmlFor="trip-notes" className={label}>Notes for the team <span className="font-normal text-body dark:text-bodydark">(optional, on every stop)</span></label>
                        <textarea id="trip-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Carry 4 prefilters and 2 RO membranes" className={input} />
                    </div>

                    <label className={`flex items-start gap-3 rounded-xl border border-stroke p-3 text-sm dark:border-strokedark ${textable && !past ? "cursor-pointer" : "opacity-70"}`}>
                        <input type="checkbox" checked={text && textable > 0 && !past} disabled={!textable || past} onChange={(e) => setText(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                        <span className="text-black dark:text-white">
                            Text each client their time
                            <span className="block text-xs font-normal text-body dark:text-bodydark">
                                {textable === stops.length ? `${stops.length} SMS, the usual visit message` : `${textable} of ${stops.length} have a number that can be texted`}
                            </span>
                        </span>
                    </label>
                </div>

                <div className="border-t border-stroke px-5 py-4 dark:border-strokedark">
                    {error && <p role="alert" className="mb-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={onClose} className={outlined}>Cancel</button>
                        <button type="submit" disabled={busy || !people || tooLate} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">
                            <Icon name="calendar" className="h-4 w-4" />{busy ? "Booking..." : `Book ${stops.length} visit${stops.length === 1 ? "" : "s"}`}
                        </button>
                    </div>
                </div>
            </form>
        </div>,
        document.body
    );
}
