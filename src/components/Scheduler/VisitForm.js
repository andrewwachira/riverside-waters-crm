"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import { getClients } from "@/actions/server";
import { getVisitForm, saveTeamMember, saveVisit } from "@/actions/visits";
import ClientSelect from "@/components/FormElements/ClientSelect";
import SystemPicker from "@/components/PurificationSystems/SystemPicker";
import { Icon } from "@/components/ui";
import { renderTemplate } from "@/lib/utils/messageTemplates";
import { todayKey } from "@/lib/utils/schedule";
import { VISIT_PURPOSES, isPast, visitVars } from "@/lib/utils/visits";

const input = "w-full rounded-xl border border-stroke bg-white px-3 py-2.5 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-strokedark dark:bg-form-input dark:text-white";
const label = "mb-2 block text-sm font-medium text-black dark:text-white";
const outlined = "rounded-xl border border-stroke px-4 py-2.5 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark";

/**
 * Books a site visit, or changes a booked one.
 * start: { visit } to change it, or what is already known: { clientId, clientName, systemId, day, purpose }
 */
export default function VisitForm({ start, onClose, onSaved }) {
    const { visit } = start;
    const [client, setClient] = useState(visit || start.clientId
        ? { _id: visit?.clientId || start.clientId, firstName: visit?.clientName || start.clientName || "", lastName: "" } : null);
    const fixedClient = !!(visit || start.clientId); // opened for a client: no need to choose one
    const [clients, setClients] = useState(null);
    const [info, setInfo] = useState(null);          // getVisitForm's answer for the client
    const [loading, setLoading] = useState(true);
    const [systemId, setSystemId] = useState(visit?.systemId || start.systemId || "");
    const [day, setDay] = useState(visit?.day || start.day || "");
    const [time, setTime] = useState(visit?.time || "");
    const [purpose, setPurpose] = useState(visit?.purpose || start.purpose || "Filter change");
    const [team, setTeam] = useState(() => new Set((visit?.team || []).map((t) => t._id)));
    const [newPerson, setNewPerson] = useState(null); // text while adding someone to the team
    const [notes, setNotes] = useState(visit?.notes || "");
    const [textChoice, setTextChoice] = useState(null); // null until the admin ticks or unticks it
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const panel = useRef(null);

    const clientId = client?._id;
    useEffect(() => {
        let current = true;
        setLoading(true);
        getVisitForm({ clientId }).catch(() => ({ error: "Could not load the form. Check your connection and try again." })).then((res) => {
            if (!current) return;
            setLoading(false);
            if (res.error) { setError(res.error); return; }
            setInfo(res);
            const active = res.systems.filter((s) => s.isActive);
            setSystemId((id) => res.systems.some((s) => s._id === id) ? id : res.systems.length === 1 ? res.systems[0]._id : active.length === 1 ? active[0]._id : "");
        });
        return () => { current = false; };
    }, [clientId]);

    useEffect(() => {
        if (fixedClient) return;
        getClients().then((list) => {
            if (Array.isArray(list)) setClients(list);
            else { setClients([]); setError(list?.message || list?.error || "Could not load the clients."); }
        }).catch(() => { setClients([]); setError("Could not load the clients. Check your connection and try again."); });
    }, [fixedClient]);

    // The page behind stays still, and Escape closes the form (not while a list inside it is open)
    useEffect(() => {
        panel.current?.focus();
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented) onClose(); };
        document.addEventListener("keydown", onKey);
        return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", onKey); };
    }, [onClose]);

    const system = info?.systems.find((s) => s._id === systemId);
    const contact = system?.contact || info?.contact;
    const past = !!(day && time) && isPast(day, time);
    const canText = !!contact?.phoneValid && !past;
    // A new visit is texted unless the admin says no; a changed one only if the client was told another time
    const suggestText = !visit || visit.sms?.status === "Failed" || (!!visit.sms && (visit.sms.day !== day || visit.sms.time !== time));
    const text = canText && (textChoice ?? suggestText);
    const preview = text && day && time && info?.template ? renderTemplate(info.template, { ...contact, ...visitVars({ day, time }) }) : "";

    const toggle = (id) => setTeam((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });

    // Someone archived since the visit was booked is still shown on it
    const people = [...(info?.team || [])];
    (visit?.team || []).forEach((t) => { if (info && !people.some((p) => p._id === t._id)) people.push(t); });

    const addPerson = async () => {
        if (!newPerson?.trim()) { setNewPerson(null); return; }
        setBusy(true);
        const res = await saveTeamMember({ name: newPerson }).catch(() => ({ error: "Could not add this person. Try again." }));
        setBusy(false);
        if (res.error) { toast.error(res.error); return; }
        setInfo((i) => ({ ...i, team: [...i.team, { _id: res.id, name: res.name }].sort((a, b) => a.name.localeCompare(b.name)) }));
        setTeam((prev) => new Set(prev).add(res.id));
        setNewPerson(null);
    };

    const save = async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!clientId) return setError("Choose the client.");
        if (info?.systems.length && !systemId) return setError("Choose the purification system.");
        if (!day || !time) return setError("Choose the date and the time.");
        setBusy(true);
        setError("");
        const res = await saveVisit({ id: visit?._id, clientId, systemId: systemId || undefined, day, time, purpose, team: [...team], notes, text })
            .catch(() => ({ error: "The connection was lost. Check the calendar before trying again: the visit may have been saved." }));
        setBusy(false);
        if (res.error) { setError(res.error); return; }
        const saved = visit ? "Visit changed" : "Visit booked";
        if (res.sms?.status === "Failed") toast.error(`${saved}, but the client wasn't texted: ${res.sms.error}`, { duration: 8000 });
        else toast.success(res.sms ? `${saved} and the client texted` : saved);
        onSaved({ day });
    };

    return createPortal(
        <div className="fixed inset-0 z-9999 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
            <form ref={panel} tabIndex={-1} onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="visit-form-title"
                className="flex max-h-[94dvh] w-full max-w-lg flex-col rounded-t-2xl bg-white text-body shadow-xl outline-none motion-safe:animate-fade-up dark:bg-boxdark dark:text-bodydark sm:rounded-2xl">
                <div className="flex items-center justify-between border-b border-stroke px-5 py-4 dark:border-strokedark">
                    <h2 id="visit-form-title" className="text-lg font-semibold text-black dark:text-white">{visit ? "Change visit" : "Book a visit"}</h2>
                    <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-sm font-medium hover:text-primary">Close</button>
                </div>

                <div className="space-y-5 overflow-y-auto px-5 py-5">
                    <div>
                        <span className={label}>Client</span>
                        {fixedClient
                            ? <p className="text-sm font-medium text-black dark:text-white">{info?.clientName || client.firstName || "Loading..."}</p>
                            : <ClientSelect clients={clients || []} loading={!clients} value={client} onChange={(c) => { setError(""); setClient(c); }} />}
                        {clientId && (loading || info?.systems.length > 0) && <SystemPicker systems={info?.systems || []} loading={loading} value={systemId} onChange={setSystemId} clientId={clientId} />}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div><label htmlFor="visit-day" className={label}>Date</label><input id="visit-day" type="date" min={visit ? undefined : todayKey()} max={`${Number(todayKey().slice(0, 4)) + 2}-12-31`} value={day} onChange={(e) => setDay(e.target.value)} className={input} /></div>
                        <div><label htmlFor="visit-time" className={label}>Time</label><input id="visit-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={input} /></div>
                    </div>

                    <div>
                        <label htmlFor="visit-purpose" className={label}>What for</label>
                        <select id="visit-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} className={input}>
                            {VISIT_PURPOSES.map((p) => <option key={p}>{p}</option>)}
                        </select>
                    </div>

                    <fieldset>
                        <legend className={label}>Who&apos;s going</legend>
                        <div className="flex flex-wrap gap-2">
                            {people.map((p) => (
                                <label key={p._id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${team.has(p._id) ? "border-primary bg-primary/5 font-medium text-black dark:bg-primary/20 dark:text-white" : "border-stroke hover:border-primary/50 dark:border-strokedark"}`}>
                                    <input type="checkbox" checked={team.has(p._id)} onChange={() => toggle(p._id)} className="h-4 w-4 accent-primary" />{p.name}
                                </label>
                            ))}
                            {newPerson === null
                                ? <button type="button" disabled={!info} onClick={() => setNewPerson("")} className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-stroke px-3 py-2 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark"><Icon name="plus" className="h-4 w-4" />Add person</button>
                                : (
                                    <span className="flex w-full gap-2">
                                        <input autoFocus aria-label="New person's name" placeholder="Name" maxLength={60} value={newPerson} onChange={(e) => setNewPerson(e.target.value)} className={`${input} min-w-0`}
                                            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPerson(); } if (e.key === "Escape") { e.preventDefault(); setNewPerson(null); } }} />
                                        <button type="button" onClick={addPerson} disabled={busy} className={outlined}>Add</button>
                                    </span>
                                )}
                        </div>
                    </fieldset>

                    <div>
                        <label htmlFor="visit-notes" className={label}>Notes for the team <span className="font-normal text-body dark:text-bodydark">(optional, the technicians see them)</span></label>
                        <textarea id="visit-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
                    </div>

                    {clientId && info && !loading && (
                        <div className="rounded-xl border border-stroke p-3 text-sm dark:border-strokedark">
                            <label className={`flex items-start gap-3 ${canText ? "cursor-pointer" : "opacity-70"}`}>
                                <input type="checkbox" checked={text} disabled={!canText} onChange={(e) => setTextChoice(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                                <span className="text-black dark:text-white">
                                    {past ? "This time has passed, so nobody is texted"
                                        : !contact?.phoneValid ? "No valid phone number to text"
                                            : `Text ${contact.fullName} (${contact.phoneNumber}) about this visit`}
                                </span>
                            </label>
                            {preview && <p className="mt-3 break-words rounded-lg bg-gray-2 p-3 dark:bg-meta-4">{preview}</p>}
                        </div>
                    )}
                </div>

                <div className="border-t border-stroke px-5 py-4 dark:border-strokedark">
                    {error && <p role="alert" className="mb-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={onClose} className={outlined}>Cancel</button>
                        <button type="submit" disabled={busy || loading} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">
                            {busy ? "Saving..." : `${visit ? "Save" : "Book visit"}${text ? " and text client" : ""}`}
                        </button>
                    </div>
                </div>
            </form>
        </div>,
        document.body
    );
}
