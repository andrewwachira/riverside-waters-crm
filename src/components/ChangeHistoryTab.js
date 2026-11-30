'use client';
import React, { useState } from 'react';
import { Icon, fadeUp } from '@/components/ui';

const NAMES = { u3: 'Ultra 3', ro: 'Reverse Osmosis', pc: 'Post Carbon', rc: 'Remineralizing Cartilage' };
const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' }) : '-';
const roundName = (f) => f.changeCycle === 'Installation' ? 'Installation' : `Filter change ${f.changeCycleIndex ?? f.changeCycle}`;

// Replacement rounds for a client, newest first, as a timeline with expandable details
function ChangeHistoryTab({ filterInfo }) {
  const [openId, setOpenId] = useState(null);
  // Newest first, in the order the rounds were entered (each round builds on the one before)
  const rounds = [...(filterInfo || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const anim = fadeUp(5);

  return (
    <section style={anim.style} className={`${anim.className} rounded-2xl border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-6`}>
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/20"><Icon name="refresh" /></span>
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-black dark:text-white">
            Replacement history
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{rounds.length}</span>
          </h2>
          <p className="text-sm text-body dark:text-bodydark">Every installation and filter change, newest first</p>
        </div>
      </div>

      {!rounds.length ? (
        <p className="rounded-xl border border-dashed border-stroke px-6 py-8 text-center text-sm dark:border-strokedark">No replacements recorded yet.</p>
      ) : (
        <ol className="relative ml-2 border-l-2 border-stroke dark:border-strokedark">
          {rounds.map((round, i) => {
            const open = openId === round._id;
            return (
              <li key={round._id} className="mb-5 ml-6 last:mb-0">
                <span className={`absolute -left-[9px] mt-1.5 h-4 w-4 rounded-full border-2 border-white dark:border-boxdark ${i === 0 ? 'bg-primary' : 'bg-body/40'}`} aria-hidden="true" />
                <div className="rounded-xl border border-stroke p-4 transition hover:shadow-md dark:border-strokedark">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* The day the filters were changed; older rounds only know when they were entered */}
                    {round.changedOn
                      ? <span className="text-sm font-semibold text-black dark:text-white">{fmt(round.changedOn)}</span>
                      : <span className="text-sm text-body dark:text-bodydark" title="This round was saved before change dates were recorded">Recorded {fmt(round.createdAt)}</span>}
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{roundName(round)}</span>
                    {i === 0 && <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">Current</span>}
                    {round.filterChangeHistory?.length > 0 && (
                      <button type="button" onClick={() => setOpenId(open ? null : round._id)} aria-expanded={open}
                        className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-primary transition hover:bg-primary/10">
                        {open ? 'Hide dates' : 'Show dates'}
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className={`h-4 w-4 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                        </svg>
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(round.filtersChanged || []).map((code) => (
                      <span key={code} className="rounded-md bg-gray-2 px-2 py-0.5 text-xs font-medium text-black dark:bg-meta-4 dark:text-white">{NAMES[code] || code}</span>
                    ))}
                  </div>
                  {round.comments && <p className="mt-2 text-sm text-body dark:text-bodydark">&ldquo;{round.comments}&rdquo;</p>}

                  <div className={`grid transition-all duration-300 ease-in-out ${open ? 'mt-3 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="overflow-hidden">
                      <div className="overflow-x-auto rounded-lg border border-stroke dark:border-strokedark">
                        <table className="w-full min-w-[420px] text-left text-sm">
                          <thead>
                            <tr className="bg-gray-2 text-xs uppercase tracking-wide text-body dark:bg-meta-4 dark:text-bodydark">
                              <th className="px-3 py-2 font-semibold">Filter</th>
                              <th className="px-3 py-2 font-semibold">{round.changedOn ? 'Changed on' : 'Previous date'}</th>
                              <th className="px-3 py-2 font-semibold">Next due</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stroke dark:divide-strokedark">
                            {(round.filterChangeHistory || []).map((item, j) => (
                              <tr key={j}>
                                <td className="px-3 py-2 font-medium text-black dark:text-white">{NAMES[item.filterName] || item.filterName}</td>
                                <td className="px-3 py-2">{fmt(item.prevDate)}</td>
                                <td className="px-3 py-2">{fmt(item.nextDate)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default ChangeHistoryTab;
