"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { setVisitStatus } from "@/actions/visits";
import { Icon } from "@/components/ui";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { formatTime, isPast, recordLink, shortDay } from "@/lib/utils/visits";

const small = "rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark";

/** "Booked" (or "Not marked done" once its time has passed) / "Done" / "Cancelled" */
export function VisitStatus({ visit }) {
    const late = visit.status === "Booked" && isPast(visit.day, visit.time);
    const tone = late ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
        : visit.status === "Done" || visit.status === "Cancelled" ? "bg-gray-2 text-body dark:bg-meta-4 dark:text-bodydark"
            : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300";
    return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{late ? "Not marked done" : visit.status}</span>;
}

// A visit in the chosen day's list, with what can be done about it
export default function VisitCard({ visit, onEdit, onChanged }) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const closeDialog = useCallback(() => setCancelling(false), []);
    const record = visit.clientId && recordLink(visit);

    const change = async (status) => {
        setBusy(true);
        const res = await setVisitStatus(visit._id, status).catch(() => ({ error: "Could not save. Check your connection and try again." }));
        setBusy(false);
        setCancelling(false);
        if (res.error) { toast.error(res.error); return; }
        toast.success(status === "Done" ? "Visit marked as done" : status === "Cancelled" ? "Visit cancelled" : "Visit put back to booked");
        // What was done on the visit is recorded straight away, while it's known
        if (status === "Done" && record) router.push(record.href);
        else onChanged();
    };

    const { sms } = visit;
    const otherTime = sms && (sms.day !== visit.day || sms.time !== visit.time);
    return (
        <li className="py-4 text-sm">
            <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                    <p className="font-semibold text-black dark:text-white">{formatTime(visit.time)}, {visit.purpose.toLowerCase()}
                        {visit.trip && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 align-middle text-xs font-medium text-primary">Trip stop {visit.trip.stop} of {visit.trip.of}</span>}</p>
                    {visit.clientId
                        ? <Link href={`/dashboard/clients/${visit.clientId}${visit.systemId ? `?system=${visit.systemId}` : ""}`} className="font-medium text-black hover:text-primary dark:text-white">{visit.clientName}</Link>
                        : <p>{visit.clientName}</p>}
                    {visit.place && <p className="break-words">{visit.place}</p>}
                </div>
                <VisitStatus visit={visit} />
            </div>
            <p className="mt-2 flex items-start gap-1.5"><Icon name="users" className="mt-0.5 h-4 w-4 shrink-0" />{visit.team.length ? visit.team.map((t) => t.name).join(", ") : "Nobody chosen yet"}</p>
            {visit.notes && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-gray-2 p-2.5 dark:bg-meta-4">{visit.notes}</p>}
            {visit.done && (
                <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <p className="flex items-center gap-1.5 font-medium"><Icon name="check" className="h-4 w-4 shrink-0" />Marked done by {visit.done.by || "the office"}, {new Date(visit.done.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" })}{visit.done.byTeam ? " (on their phone)" : ""}</p>
                    {visit.done.note && <p className="mt-1 whitespace-pre-wrap break-words">{visit.done.note}</p>}
                </div>
            )}
            <p className={`mt-2 text-xs ${sms?.status === "Failed" ? "text-rose-600 dark:text-rose-400" : ""}`}>
                {!sms ? "Client not texted" : sms.status === "Failed" ? `SMS not sent: ${sms.error}`
                    : otherTime ? `Client was texted the old time: ${shortDay(sms.day)} at ${formatTime(sms.time)}` : "Client texted"}
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
                {visit.phoneNumber && (
                    <a href={`tel:+${visit.phoneNumber}`} className={`inline-flex items-center gap-1.5 ${small}`}><Icon name="phone" className="h-4 w-4" />{visit.contactName ? `${visit.contactName}: ` : ""}{visit.phoneNumber}</a>
                )}
                {visit.status === "Booked" ? (
                    <>
                        <button type="button" disabled={busy} onClick={() => change("Done")} className={small}>Mark done</button>
                        {visit.clientId && <button type="button" disabled={busy} onClick={() => onEdit(visit)} className={small}>Change</button>}
                        <button type="button" disabled={busy} onClick={() => setCancelling(true)} className={`${small} hover:!border-rose-400 hover:!text-rose-600`}>Cancel visit</button>
                    </>
                ) : (
                    <>
                        {record && <Link href={record.href} className={small}>{record.label}</Link>}
                        <button type="button" disabled={busy} onClick={() => change("Booked")} className={small}>Undo done</button>
                    </>
                )}
            </div>
            <ConfirmDialog open={cancelling} title="Cancel this visit?" confirmLabel="Cancel visit" cancelLabel="Keep it" busy={busy} onConfirm={() => change("Cancelled")} onCancel={closeDialog}
                message={`${visit.clientName}, ${shortDay(visit.day)} at ${formatTime(visit.time)}. ${sms?.status === "Sent" ? "The client was texted about it and won't be told automatically, so call them." : "It is taken off the calendar."}`} />
        </li>
    );
}
