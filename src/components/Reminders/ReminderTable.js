import Link from "next/link";

// Filter reminder history table, shared by the client profile and the Scheduler.
// Presentational only (no hooks), so it works in server and client components.

const formatDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" }) : "";

const STATE = {
    sent: { label: "Sent", cls: "bg-green-100 text-green-700" },
    failed: { label: "Failed", cls: "bg-rose-100 text-rose-700" },
    pending: { label: "Sending", cls: "bg-amber-100 text-amber-700" },
    notSent: { label: "Not sent", cls: "bg-rose-50 text-rose-600 border border-rose-200" },
    notYet: { label: "Not yet due", cls: "bg-gray-2 text-body dark:bg-meta-4 dark:text-bodydark" },
    na: { label: "-", cls: "text-body dark:text-bodydark" },
};

export function ReminderBadge({ reminder }) {
    const s = STATE[reminder?.state] || STATE.na;
    // "Sent" means the SMS network accepted it (the gateway doesn't report handset delivery)
    const title = reminder?.state === "sent" ? "Accepted by the SMS network" : reminder?.error || "";
    return (
        <span title={title} className="inline-flex flex-col">
            <span className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>
            {reminder?.at && ["sent", "failed", "pending"].includes(reminder.state) && <span className="mt-0.5 text-xs">{formatDate(reminder.at)}</span>}
        </span>
    );
}

const STATUS_CLS = {
    "Past due": "text-rose-600",
    "Due today": "text-orange-500",
    Upcoming: "text-meta-3",
    Replaced: "text-body",
};

function whenText(row) {
    if (row.status === "Replaced") return "replaced";
    if (row.daysUntil === 0) return "today";
    return row.daysUntil > 0 ? `in ${row.daysUntil} day${row.daysUntil === 1 ? "" : "s"}` : `${-row.daysUntil} day${row.daysUntil === -1 ? "" : "s"} ago`;
}

export default function ReminderTable({ rows, showClient = true, emptyText = "No filters." }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] table-auto text-left text-sm">
                <thead>
                    <tr className="bg-gray-2 dark:bg-meta-4">
                        {showClient && <th className="p-2.5 font-medium">Client</th>}
                        <th className="p-2.5 font-medium">Filter</th>
                        <th className="p-2.5 font-medium">Due date</th>
                        <th className="p-2.5 font-medium">Status</th>
                        <th className="p-2.5 font-medium" title="SMS about 30 days before the due date">Notified before</th>
                        <th className="p-2.5 font-medium" title="SMS 3 days after the due date, if not replaced">Past-due reminder</th>
                    </tr>
                </thead>
                <tbody>
                    {!rows.length ? (
                        <tr><td colSpan={showClient ? 6 : 5} className="p-6 text-center">{emptyText}</td></tr>
                    ) : rows.map((row) => (
                        <tr key={row.key} className="border-b border-stroke align-top dark:border-strokedark">
                            {showClient && (
                                <td className="p-2.5">
                                    <Link href={`/dashboard/clients/${row.clientId}`} className="text-black underline dark:text-white">{row.clientName}</Link>
                                    {!row.clientActive && <span className="ml-2 text-xs text-orange-600">(inactive)</span>}
                                    <div className="text-xs">{row.phoneNumber}</div>
                                </td>
                            )}
                            <td className="p-2.5 text-black dark:text-white">{row.label}</td>
                            <td className="whitespace-nowrap p-2.5">{formatDate(row.dueDate)}<div className="text-xs">{whenText(row)}</div></td>
                            <td className={`whitespace-nowrap p-2.5 font-medium ${STATUS_CLS[row.status] || ""}`}>{row.status}</td>
                            <td className="p-2.5"><ReminderBadge reminder={row.dueSoon} /></td>
                            <td className="p-2.5"><ReminderBadge reminder={row.pastDue} /></td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
