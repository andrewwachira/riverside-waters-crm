"use client";
import React from 'react'
import ClientTable from '@/components/Clients/ClientTable';

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Month (0-11) of a date in Kenyan time
const kenyanMonth = (d) => Number(new Intl.DateTimeFormat("en-GB", { month: "numeric", timeZone: "Africa/Nairobi" }).format(new Date(d))) - 1;

// Clients installed in one year: a month-by-month chart, then a section per month
function FilterByYear({clients,year}) {
    const byMonth = Array.from({ length: 12 }, () => []);
    clients.forEach(client => {
        if (client.dateOfInstallation) byMonth[kenyanMonth(client.dateOfInstallation)].push(client);
    });
    const max = Math.max(1, ...byMonth.map((m) => m.length));
    const jump = (i) => document.getElementById(`month-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

    if (!clients.length) {
        return (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-stroke px-6 py-12 text-center dark:border-strokedark">
                <p className="font-medium text-black dark:text-white">No installations recorded in {year}</p>
                <p className="mt-1 text-sm text-body dark:text-bodydark">Use the arrows to look at another year.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Installations per month; click a bar to jump to that month */}
            <div className="rounded-xl border border-stroke p-4 dark:border-strokedark">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-body dark:text-bodydark">Installations per month</p>
                <div className="flex h-36 items-end gap-1.5 sm:gap-3">
                    {byMonth.map((list, i) => (
                        <button key={i} type="button" onClick={() => list.length && jump(i)} disabled={!list.length}
                            title={`${MONTHS_LONG[i]}: ${list.length} client${list.length === 1 ? "" : "s"}`}
                            className="group flex h-full flex-1 flex-col items-center justify-end gap-1 disabled:cursor-default">
                            <span className="text-[11px] font-semibold text-black tabular-nums dark:text-white">{list.length || ""}</span>
                            <span className="w-full rounded-t-md bg-primary/80 transition-all duration-500 group-enabled:group-hover:bg-primary"
                                style={{ height: `${list.length ? Math.max((list.length / max) * 100, 6) : 2}%`, opacity: list.length ? 1 : 0.25 }} />
                            <span className="text-[11px] text-body dark:text-bodydark">{MONTHS[i]}</span>
                        </button>
                    ))}
                </div>
            </div>

            {byMonth.map((list, i) => list.length > 0 && (
                <section key={i} id={`month-${i}`} className="scroll-mt-24">
                    <div className="mb-3 flex items-center gap-2">
                        <h3 className="text-base font-semibold text-black dark:text-white">{MONTHS_LONG[i]} {year}</h3>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{list.length}</span>
                    </div>
                    <ClientTable clients={list} />
                </section>
            ))}
        </div>
    )
}

export default FilterByYear
