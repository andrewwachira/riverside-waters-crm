import Link from "next/link";

// Filter reminder history table, shared by the dashboard, the client profile and the Scheduler.
// Presentational only (no hooks), so it works in server and client components.

const formatDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" }) : "";

const STATE = {
    sent: { label: "Sent", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-400", icon: "check" },
    failed: { label: "Failed", cls: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-400", icon: "x" },
    pending: { label: "Sending", cls: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-400", icon: "dot" },
    notSent: { label: "Not sent", cls: "bg-white text-rose-600 ring-rose-300 dark:bg-transparent dark:text-rose-400 dark:ring-rose-500/40", icon: "x" },
    notYet: { label: "Not yet due", cls: "bg-gray-2 text-body ring-stroke dark:bg-meta-4 dark:text-bodydark dark:ring-strokedark", icon: "clock" },
    na: { label: "-", cls: "text-body ring-transparent dark:text-bodydark", icon: null },
};

const BADGE_ICONS = {
    check: "m4.5 12.75 6 6 9-13.5",
    x: "M6 18 18 6M6 6l12 12",
    clock: "M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
};

function BadgeIcon({ name }) {
    if (!name) return null;
    if (name === "dot") return <span className="h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse" aria-hidden="true" />;
    return (
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" className="h-3 w-3" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d={BADGE_ICONS[name]} />
        </svg>
    );
}

export function ReminderBadge({ reminder }) {
    const s = STATE[reminder?.state] || STATE.na;
    // "Sent" means the SMS network accepted it (the gateway doesn't report handset delivery)
    const title = reminder?.state === "sent" ? "Accepted by the SMS network" : reminder?.error || "";
    if (s === STATE.na) return <span className={s.cls}>-</span>;
    return (
        <span title={title} className="inline-flex flex-col items-start gap-0.5">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${s.cls}`}>
                <BadgeIcon name={s.icon} />{s.label}
            </span>
            {reminder?.at && ["sent", "failed", "pending"].includes(reminder.state) && <span className="text-[11px] text-body dark:text-bodydark">{formatDate(reminder.at)}</span>}
        </span>
    );
}

const STATUS = {
    "Past due": "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400",
    "Due today": "bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400",
    Upcoming: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
    Replaced: "bg-gray-2 text-body dark:bg-meta-4 dark:text-bodydark",
};

function whenText(row) {
    if (row.status === "Replaced") return "replaced";
    if (row.daysUntil === 0) return "today";
    return row.daysUntil > 0 ? `in ${row.daysUntil} day${row.daysUntil === 1 ? "" : "s"}` : `${-row.daysUntil} day${row.daysUntil === -1 ? "" : "s"} ago`;
}

const initials = (name) => String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

export default function ReminderTable({ rows, showClient = true, emptyText = "No filters." }) {
    if (!rows.length) {
        return (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stroke px-6 py-10 text-center dark:border-strokedark">
                <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="h-5 w-5" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                    </svg>
                </span>
                <p className="text-sm text-body dark:text-bodydark">{emptyText}</p>
            </div>
        );
    }
    return (
        <div className="overflow-x-auto rounded-xl border border-stroke dark:border-strokedark">
            <table className="w-full min-w-[720px] table-auto text-left text-sm">
                <thead>
                    <tr className="bg-gray-2 text-xs uppercase tracking-wide text-body dark:bg-meta-4 dark:text-bodydark">
                        {showClient && <th className="px-4 py-3 font-semibold">Client</th>}
                        <th className="px-4 py-3 font-semibold">Filter</th>
                        <th className="px-4 py-3 font-semibold">Due date</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold" title="SMS about 30 days before the due date">Notified before</th>
                        <th className="px-4 py-3 font-semibold" title="SMS 3 days after the due date, if not replaced">Past-due SMS</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-stroke dark:divide-strokedark">
                    {rows.map((row) => (
                        <tr key={row.key} className="align-middle transition-colors duration-150 hover:bg-gray-2/60 dark:hover:bg-meta-4/40">
                            {showClient && (
                                <td className="px-4 py-3">
                                    <Link href={`/dashboard/clients/${row.clientId}`} className="group flex items-center gap-3">
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(row.clientName)}</span>
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium text-black transition group-hover:text-primary dark:text-white">
                                                {row.clientName}
                                                {!row.clientActive && <span className="ml-2 text-xs font-normal text-orange-600">(inactive)</span>}
                                            </span>
                                            {row.systemLabel && <span className="block truncate text-xs text-body dark:text-bodydark">{row.systemLabel}</span>}
                                            <span className="block text-xs text-body dark:text-bodydark">
                                                {row.recipientName ? `SMS to ${row.recipientName} · ` : ""}{row.phoneNumber}
                                            </span>
                                        </span>
                                    </Link>
                                </td>
                            )}
                            <td className="px-4 py-3 text-black dark:text-white">{row.label}</td>
                            <td className="whitespace-nowrap px-4 py-3">
                                <span className="block text-black dark:text-white">{formatDate(row.dueDate)}</span>
                                <span className="block text-xs text-body dark:text-bodydark">{whenText(row)}</span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS[row.status] || ""}`}>{row.status}</span>
                            </td>
                            <td className="px-4 py-3"><ReminderBadge reminder={row.dueSoon} /></td>
                            <td className="px-4 py-3"><ReminderBadge reminder={row.pastDue} /></td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
