"use client";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Icon, Panel } from "@/components/ui";

const button = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:opacity-60";
const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" });
const ask = async (method) => {
    const res = await fetch("/api/calendar", { method });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || "The server did not answer. Try again.");
    return body;
};

// Settings section: the Google calendar that shows the Scheduler's visits and due dates
export default function GoogleCalendar({ index = 0 }) {
    const [status, setStatus] = useState(null); // null while loading
    const [left, setLeft] = useState(null);     // events still to send while updating ("" before the first answer)

    const load = useCallback(() => ask("GET").then(setStatus).catch((error) => setStatus({ configured: true, problem: error.message })), []);
    useEffect(() => { load(); }, [load]);

    const update = async () => {
        setLeft("");
        try {
            // A first fill takes several runs: Google only accepts so many events at a time. Two runs in a row
            // that got nothing through mean it wants a longer rest, which the hourly run gives it.
            let run, stuck = 0;
            do {
                run = await ask("POST");
                setLeft(run.left);
                stuck = run.changed ? 0 : stuck + 1;
            } while (!run.error && run.left > 0 && stuck < 2);
            if (run.error) toast.error(run.error);
            else if (run.left) toast.success(`${run.left} events are still to come. Google asked for a pause, so they follow with the hourly updates.`, { duration: 10000 });
            else toast.success("Google Calendar is up to date");
        } catch (error) {
            toast.error(error.message);
        }
        await load();
        setLeft(null);
    };

    const problem = status?.problem || status?.last?.error;
    return (
        <Panel index={index} icon="calendar" title="Google Calendar" subtitle="Site visits and filter due dates, copied from the Scheduler. Changes made in Google are not copied back.">
            {!status ? <p className="text-sm">Loading...</p> : !status.configured ? (
                <p className="rounded-xl border border-dashed border-stroke px-4 py-3 text-sm dark:border-strokedark">Not set up yet. The developer adds the calendar&apos;s ID and key on Vercel; the steps are in the project&apos;s README.</p>
            ) : (
                <>
                    <div className="rounded-xl border border-stroke px-4 py-3 text-sm dark:border-strokedark">
                        <p className="font-medium text-black dark:text-white">{status.name || "Calendar not connected"}</p>
                        <p>{!status.last ? "Not updated yet"
                            : `Last updated ${when(status.last.at)}${status.last.error ? "" : `, ${status.last.total} events${status.last.left ? `, ${status.last.left} still to send` : ""}`}`}</p>
                    </div>
                    {problem && <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-rose-600 dark:text-rose-400"><Icon name="alert" className="h-5 w-5 shrink-0" /><span className="min-w-0 break-words">{problem}</span></p>}
                    <p className="mt-3 text-sm">Visits are sent as soon as they are booked or changed. Due dates are checked every hour.</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                        <button type="button" onClick={update} disabled={left !== null || !!status.problem} className={`${button} bg-primary text-white hover:bg-opacity-90`}>
                            <Icon name="refresh" className="h-4 w-4" />{left === null ? "Update now" : left ? `Updating, ${left} left...` : "Updating..."}
                        </button>
                        {status.calendarId && (
                            <a href={`https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(status.calendarId)}`} target="_blank" rel="noreferrer"
                                className={`${button} border border-stroke hover:border-primary hover:text-primary dark:border-strokedark`}>Open Google Calendar<Icon name="external" className="h-4 w-4" /></a>
                        )}
                    </div>
                </>
            )}
        </Panel>
    );
}
