"use client";
import { formatKey, monthCells } from "@/lib/utils/schedule";
import { formatTime } from "@/lib/utils/visits";

// past due / due today / coming up: the same colours as the status badges in the table below
export const TONES = {
    late: { label: "Past due", chip: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300", dot: "bg-rose-500" },
    today: { label: "Due today", chip: "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300", dot: "bg-orange-500" },
    due: { label: "Coming up", chip: "bg-primary/10 text-primary dark:bg-primary/25 dark:text-white", dot: "bg-primary" },
};

const VISIT = { label: "Site visit", chip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200", dot: "bg-emerald-500" };

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MAX_CHIPS = 3; // a fuller day says "+2 more"; every entry is in the day list

// The month as a grid: names on larger screens, coloured dots on phones. Choosing a day shows it in the day list.
// entries: filters due, per day; visits: site visits, per day (shown first)
export default function MonthCalendar({ year, month, entries, visits, today, selected, onSelect, loading }) {
    const cells = monthCells(year, month);
    return (
        <div>
            <div className="grid grid-cols-7 text-center text-xs font-medium text-body dark:text-bodydark sm:text-left">
                {WEEKDAYS.map((d) => (
                    <div key={d} className="px-1 pb-2 sm:px-2"><span className="sr-only">{d}</span><span aria-hidden="true">{d.slice(0, 3)}</span></div>
                ))}
            </div>
            <div aria-busy={loading}
                className={`grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-stroke bg-stroke transition-opacity dark:border-strokedark dark:bg-strokedark ${loading ? "opacity-50" : ""}`}>
                {cells.map((day, i) => {
                    if (!day) return <div key={`blank-${i}`} className="bg-gray-2 dark:bg-boxdark-2" />;
                    const due = entries.get(day) || [], going = visits.get(day) || [];
                    const list = [
                        ...going.map((v) => ({ key: v._id, text: `${formatTime(v.time).replace(":00", "")} ${v.clientName}`, tone: VISIT, done: v.status === "Done" })),
                        ...due.map((e) => ({ key: e.key, text: e.clientName, tone: TONES[e.tone] })),
                    ];
                    const spoken = [going.length && `${going.length} site visit${going.length === 1 ? "" : "s"}`, due.length && `${due.length} system${due.length === 1 ? "" : "s"} due`].filter(Boolean).join(", ");
                    const isToday = day === today, isSelected = day === selected;
                    return (
                        <button key={day} type="button" onClick={() => onSelect(day)} aria-pressed={isSelected} aria-current={isToday ? "date" : undefined}
                            aria-label={`${formatKey(day)}${isToday ? ", today" : ""}: ${spoken || "nothing due"}`}
                            className={`flex min-h-[3.5rem] min-w-0 flex-col items-center gap-1 p-1 text-left align-top transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:min-h-[6.5rem] sm:items-stretch sm:p-1.5 ${isSelected
                                ? "bg-primary/5 ring-2 ring-inset ring-primary dark:bg-meta-4"
                                : "bg-white hover:bg-gray-2 dark:bg-boxdark dark:hover:bg-meta-4"}`}>
                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums ${isToday ? "bg-primary text-white" : "text-black dark:text-white"}`}>
                                {Number(day.slice(8))}
                            </span>
                            {list.length > 0 && (
                                <>
                                    <span className="flex items-center gap-0.5 sm:hidden">
                                        {list.slice(0, 3).map((e) => <span key={e.key} className={`h-1.5 w-1.5 rounded-full ${e.tone.dot}`} />)}
                                        {list.length > 3 && <span className="text-[10px] leading-none">+{list.length - 3}</span>}
                                    </span>
                                    <span className="hidden min-w-0 flex-col gap-1 sm:flex">
                                        {list.slice(0, list.length > MAX_CHIPS ? MAX_CHIPS - 1 : MAX_CHIPS).map((e) => (
                                            <span key={e.key} title={e.text} className={`truncate rounded px-1.5 py-0.5 text-xs font-medium ${e.tone.chip} ${e.done ? "opacity-60" : ""}`}>{e.text}</span>
                                        ))}
                                        {list.length > MAX_CHIPS && <span className="px-1.5 text-xs">+{list.length - MAX_CHIPS + 1} more</span>}
                                    </span>
                                </>
                            )}
                        </button>
                    );
                })}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {[...Object.values(TONES), VISIT].map((t) => (
                    <span key={t.label} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${t.dot}`} aria-hidden="true" />{t.label}</span>
                ))}
            </div>
        </div>
    );
}
