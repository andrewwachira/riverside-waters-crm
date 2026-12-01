'use client';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Icon, fadeUp } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { sortRounds, isMissingRound, missingRoundEstimate } from '@/lib/utils/filterRounds';
import { removeMissingRound } from '@/actions/server';

const NAMES = { u3: 'Ultra 3', ro: 'Reverse Osmosis', pc: 'Post Carbon', rc: 'Remineralizing Cartilage' };
const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' }) : '-';
const roundName = (f) => f.changeCycle === 'Installation' ? 'Installation' : `Filter change ${f.changeCycleIndex ?? f.changeCycle}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (dates) => {
  const parts = dates.map((d) => fmt(d));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
};

// "Missing filter information": a replacement the records show without its date or filters,
// with how many replacements were due by schedule during that gap
function MissingRound({ round, rounds, onRemove }) {
  const est = missingRoundEstimate(rounds, round);
  return (
    <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4 dark:border-amber-500/40 dark:bg-amber-500/5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-black dark:text-white">Missing filter information</span>
        <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{roundName(round)}</span>
        <button type="button" onClick={() => onRemove(round)}
          className="ml-auto rounded-lg px-2 py-1 text-xs font-medium text-body transition hover:bg-rose-50 hover:text-rose-600 dark:text-bodydark dark:hover:bg-rose-500/10">
          Remove
        </button>
      </div>
      <p className="mt-1 text-sm text-body dark:text-bodydark">
        A replacement was done {est.from ? `after ${fmt(est.from)}` : ''}{est.to ? ` and before ${fmt(est.to)}` : ''}, but its date and filters aren&apos;t recorded.
      </p>
      {est.to ? (
        <p className="mt-2 text-sm text-black dark:text-white">
          <span className="font-medium">Expected by schedule:</span>{' '}
          {plural(est.prefilters.length, 'prefilter change')}{est.prefilters.length ? ` (due ${list(est.prefilters)})` : ''},{' '}
          {plural(est.postfilters.length, 'post-filter change')}{est.postfilters.length ? ` (due ${list(est.postfilters)})` : ''}.
        </p>
      ) : (
        <p className="mt-2 text-xs text-body dark:text-bodydark">No later change is recorded yet, so the replacements due in this gap can&apos;t be counted.</p>
      )}
      {round.comments && <p className="mt-2 text-sm text-body dark:text-bodydark">&ldquo;{round.comments}&rdquo;</p>}
    </div>
  );
}

// Replacement rounds for a purification system, newest first, as a timeline with expandable details
function ChangeHistoryTab({ filterInfo }) {
  const router = useRouter();
  const [openId, setOpenId] = useState(null);
  const [removing, setRemoving] = useState(null);   // the missing entry awaiting confirmation
  const [busy, setBusy] = useState(false);
  // Newest first by change date (older rounds may have been entered later)
  const rounds = sortRounds(filterInfo).reverse();
  const currentId = rounds.find((r) => !isMissingRound(r))?._id;
  const anim = fadeUp(5);

  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    const res = await removeMissingRound({ filterId: removing._id });
    setBusy(false);
    if (res.status === 200) {
      toast.success('Missing filter information entry removed');
      setRemoving(null);
      router.refresh();
    } else {
      toast.error(res.message || res.error || 'Could not remove the entry');
    }
  };

  return (
    <section style={anim.style} className={`${anim.className} rounded-2xl border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-6`}>
      <ConfirmDialog
        open={!!removing}
        title="Remove this missing-information entry?"
        message="Do this once the real change has been found and entered. The filter changes after it are renumbered; no due dates change."
        confirmLabel="Remove entry"
        busy={busy}
        onConfirm={confirmRemove}
        onCancel={() => !busy && setRemoving(null)}
      />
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
          {rounds.map((round) => {
            const open = openId === round._id;
            const missing = isMissingRound(round);
            const current = round._id === currentId;
            return (
              <li key={round._id} className="mb-5 ml-6 last:mb-0">
                <span className={`absolute -left-[9px] mt-1.5 h-4 w-4 rounded-full border-2 border-white dark:border-boxdark ${current ? 'bg-primary' : missing ? 'bg-amber-400' : 'bg-body/40'}`} aria-hidden="true" />
                {missing ? (
                  <MissingRound round={round} rounds={filterInfo} onRemove={setRemoving} />
                ) : (
                <div className="rounded-xl border border-stroke p-4 transition hover:shadow-md dark:border-strokedark">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* The day the filters were changed; older rounds only know when they were entered */}
                    {round.changedOn
                      ? <span className="text-sm font-semibold text-black dark:text-white">{fmt(round.changedOn)}</span>
                      : <span className="text-sm text-body dark:text-bodydark" title="This round was saved before change dates were recorded">Recorded {fmt(round.createdAt)}</span>}
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{roundName(round)}</span>
                    {current && <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">Current</span>}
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
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default ChangeHistoryTab;
