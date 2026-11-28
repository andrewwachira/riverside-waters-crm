"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getScheduleForMonth } from "@/actions/reminders";
import ReminderTable from "@/components/Reminders/ReminderTable";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const select = "rounded border border-stroke bg-transparent px-3 py-2 text-sm text-black outline-none focus:border-primary dark:border-form-strokedark dark:bg-form-input dark:text-white";

const FILTERS = {
    all: { label: "All filters", test: () => true },
    upcoming: { label: "Upcoming", test: (r) => r.status === "Upcoming" || r.status === "Due today" },
    pastDue: { label: "Past due", test: (r) => r.status === "Past due" },
    notNotified: { label: "Missed a reminder", test: (r) => ["notSent", "failed"].includes(r.dueSoon.state) || ["notSent", "failed"].includes(r.pastDue.state) },
};

// Filters due in the month shown on the calendar, with their reminder status
function MonthReminders({ month, year, refreshKey }) {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [view, setView] = useState("all");

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await getScheduleForMonth({ year, month });
            if (res.error) setError(res.error);
            setRows(res.rows || []);
        } catch (err) {
            setError("Could not load this month's filters.");
        } finally {
            setLoading(false);
        }
    }, [month, year]);

    useEffect(() => { load(); }, [load, refreshKey]);

    const shown = useMemo(() => rows.filter(FILTERS[view].test), [rows, view]);
    const counts = useMemo(() => ({
        total: rows.length,
        pastDue: rows.filter((r) => r.status === "Past due").length,
        notified: rows.filter((r) => r.dueSoon.state === "sent").length,
        pastDueReminded: rows.filter((r) => r.pastDue.state === "sent").length,
    }), [rows]);

    return (
        <div className="mt-8 rounded-md border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark">
            <div className="mb-4 flex flex-wrap items-center gap-3">
                <h3 className="text-lg font-semibold text-black dark:text-white">Filters due in {MONTHS[month]} {year}</h3>
                <select value={view} onChange={(e) => setView(e.target.value)} className={`${select} ml-auto`}>
                    {Object.entries(FILTERS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
                </select>
                <button type="button" onClick={load} className="rounded border border-stroke px-3 py-2 text-sm hover:bg-gray-2 dark:border-strokedark dark:hover:bg-meta-4">Refresh</button>
            </div>
            {!loading && !error && rows.length > 0 && (
                <p className="mb-4 text-sm">
                    {counts.total} filter{counts.total === 1 ? "" : "s"} due - {counts.notified} notified beforehand
                    {counts.pastDue > 0 && <> - <span className="text-rose-600">{counts.pastDue} past due</span>, {counts.pastDueReminded} sent a past-due reminder</>}
                </p>
            )}
            {error && <div className="mb-4 rounded border border-rose-600 bg-rose-200 p-3 text-sm text-rose-800">{error}</div>}
            {loading ? <p className="p-6 text-center text-sm">Loading...</p>
                : <ReminderTable rows={shown} emptyText={rows.length ? "No filters match this view." : `No filters are due in ${MONTHS[month]} ${year}.`} />}
        </div>
    );
}

export default MonthReminders;
