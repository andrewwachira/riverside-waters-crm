"use client";
import Link from "next/link";
import { Icon } from "@/components/ui";
import { ReminderBadge } from "@/components/Reminders/ReminderTable";
import { formatKey } from "@/lib/utils/schedule";
import { shortDay as visitDay } from "@/lib/utils/visits";
import { TONES } from "./MonthCalendar";
import VisitCard from "./VisitCard";

const shortDay = { weekday: "short", day: "numeric", month: "short" };

const heading = "mt-5 text-xs font-semibold uppercase tracking-wide";

// The day chosen in the calendar: its site visits, then what is due, one block per purification system.
// booked: the next booked visit per system; onBook(start) opens the booking form
export default function DayList({ day, entries, visits, booked, nextDay, canBook, onSelect, onBook, onChanged, loading }) {
    return (
        <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-black dark:text-white">
                {formatKey(day)}
                {canBook && <button type="button" onClick={() => onBook({ day })} className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white transition hover:bg-opacity-90"><Icon name="plus" className="h-4 w-4" />Book visit</button>}
            </h3>

            {visits.length > 0 && (
                <>
                    <h4 className={heading}>Site visits ({visits.length})</h4>
                    <ul className="divide-y divide-stroke dark:divide-strokedark">
                        {visits.map((v) => <VisitCard key={v._id} visit={v} onEdit={(visit) => onBook({ visit })} onChanged={onChanged} />)}
                    </ul>
                </>
            )}
            {entries.length > 0 && <h4 className={heading}>Filters due ({entries.length})</h4>}

            {!entries.length && !visits.length ? (
                <div className="mt-3 text-sm">
                    <p>{loading ? "Loading..." : "No visits and nothing due on this day."}</p>
                    {!loading && nextDay && (
                        <button type="button" onClick={() => onSelect(nextDay)} className="mt-2 inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                            Next: {formatKey(nextDay, shortDay)}<Icon name="arrow" className="h-4 w-4" />
                        </button>
                    )}
                </div>
            ) : entries.length > 0 && (
                <ul className="divide-y divide-stroke dark:divide-strokedark">
                    {entries.map((e) => {
                        const late = e.tone === "late";
                        const visit = booked[e.systemId] || booked[e.clientId];
                        return (
                            <li key={e.key} className="py-4 text-sm">
                                <div className="flex items-start gap-3">
                                    <div className="min-w-0 flex-1">
                                        <Link href={`/dashboard/clients/${e.clientId}${e.systemId ? `?system=${e.systemId}` : ""}`} className="font-medium text-black hover:text-primary dark:text-white">{e.clientName}</Link>
                                        {e.place && <p className="break-words">{e.place}</p>}
                                    </div>
                                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[e.tone].chip}`}>{TONES[e.tone].label}</span>
                                </div>
                                <p className="mt-2 text-black dark:text-white">{e.filters.map((f) => f.label).join(", ")}</p>
                                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                    <span>{late ? "Past-due SMS" : "Reminder SMS"}</span>
                                    <ReminderBadge reminder={late ? e.filters[0].pastDue : e.filters[0].dueSoon} />
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    {e.phoneNumber && (
                                        <a href={`tel:+${e.phoneNumber}`} className="inline-flex items-center gap-1.5 rounded-lg border border-stroke px-3 py-1.5 font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">
                                            <Icon name="phone" className="h-4 w-4" />{e.recipientName ? `${e.recipientName}: ` : ""}{e.phoneNumber}
                                        </a>
                                    )}
                                    {visit
                                        ? <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Visit booked for {visitDay(visit.day)}</span>
                                        : <button type="button" onClick={() => onBook({ clientId: e.clientId, clientName: e.clientName, systemId: e.systemId, day: canBook ? day : "" })} className="rounded-lg border border-stroke px-3 py-1.5 font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">Book visit</button>}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
