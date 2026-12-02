"use client";
import { useMemo, useState } from "react";
import ReminderTable from "@/components/Reminders/ReminderTable";
import { Panel } from "@/components/ui";

const control = "rounded-lg border border-stroke bg-white px-3 py-2 text-sm text-black outline-none transition focus:border-primary dark:border-strokedark dark:bg-boxdark dark:text-white";

const missed = (r) => r.status !== "Replaced" && (["notSent", "failed"].includes(r.dueSoon.state) || ["notSent", "failed"].includes(r.pastDue.state));
const FILTERS = {
    all: { label: "All filters", test: () => true },
    upcoming: { label: "Upcoming", test: (r) => r.status === "Upcoming" || r.status === "Due today" },
    pastDue: { label: "Past due", test: (r) => r.status === "Past due" },
    notNotified: { label: "Missed a reminder", test: missed },
};

// Every filter due in the month shown on the calendar, with its reminders
function MonthReminders({ title, rows, loading, failed, onRefresh }) {
    const [view, setView] = useState("all");
    const shown = useMemo(() => rows.filter(FILTERS[view].test), [rows, view]);
    const notified = rows.filter((r) => r.dueSoon.state === "sent").length;

    return (
        <Panel icon="filter" title={title} count={loading || failed ? undefined : shown.length} index={2}
            subtitle={loading || failed || !rows.length ? null : `${notified} of ${rows.length} notified beforehand`}
            action={<>
                <select aria-label="Which filters" value={view} onChange={(e) => setView(e.target.value)} className={control}>
                    {Object.entries(FILTERS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
                </select>
                <button type="button" onClick={onRefresh} disabled={loading} className={`${control} hover:border-primary hover:text-primary disabled:opacity-60`}>Refresh</button>
            </>}>
            {loading ? <p className="p-6 text-center text-sm">Loading...</p>
                : failed ? <p className="p-6 text-center text-sm">Not loaded.</p>
                    : <ReminderTable rows={shown} emptyText={rows.length ? "No filters match this view." : "No filters are due this month."} />}
        </Panel>
    );
}

export default MonthReminders;
