import Breadcrumb from '@/components/Breadcrumbs/Breadcrumb'
import db from '@/lib/db';
import Client from '@/lib/db/models/Client';
import Filter from '@/lib/db/models/Filter';
import Test from '@/lib/db/models/Test';
import PurificationSystem from '@/lib/db/models/PurificationSystem';
import '@/lib/db/models/SystemType';
import Link from 'next/link';
import lazy from 'next/dynamic';
import mongoose from 'mongoose';
import { buildReminderRows } from '@/lib/queue/reminders';
import { sortRounds, latestRoundOf } from '@/lib/utils/filterRounds';
import { resolveOnsiteContact, systemLabel } from '@/lib/utils/purificationSystems';
import ReminderTable from '@/components/Reminders/ReminderTable';
import { findVisits } from '@/lib/visits/server';
import { fileUrl } from '@/lib/utils/fileUrl';
import { placeOf } from '@/lib/utils/areas';
import { formatTime } from '@/lib/utils/visits';
import { formatKey } from '@/lib/utils/schedule';
import { VisitStatus } from '@/components/Scheduler/VisitCard';
import SystemStatusButton from '@/components/PurificationSystems/SystemStatusButton';
import { Icon, Panel, ButtonLink, ActionLink, TONES, fadeUp, initials } from '@/components/ui';
export const dynamic = "force-dynamic"; // reads the database on every visit

const ChangeHistoryTab = lazy(() => import('@/components/ChangeHistoryTab'), {
  ssr: false // Prevent server-side rendering for client components
})

const DAY_MS = 24 * 60 * 60 * 1000;
const FILTERS = [
  { code: 'u3', name: 'Ultra 3' },
  { code: 'ro', name: 'Reverse Osmosis' },
  { code: 'pc', name: 'Post Carbon' },
  { code: 'rc', name: 'Remineralizing Cartilage' },
];

// Dates are shown in Kenyan time, whatever the server's timezone
const fmt = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  d ? new Date(d).toLocaleDateString('en-GB', { ...opts, timeZone: 'Africa/Nairobi' }) : '-';
const daysFromToday = (d) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  return Math.round((day - today) / DAY_MS);
};

// Urgency colouring for a filter's due date (matches the dashboard)
function urgency(daysLeft, status) {
  if (status === 'Replaced') return { tone: 'neutral', label: 'Replaced', bar: 'bg-body/40' };
  if (daysLeft < 0) return { tone: 'danger', label: `${-daysLeft} day${daysLeft === -1 ? '' : 's'} overdue`, bar: 'bg-rose-500' };
  if (daysLeft === 0) return { tone: 'danger', label: 'Due today', bar: 'bg-rose-500' };
  if (daysLeft <= 7) return { tone: 'danger', label: `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`, bar: 'bg-rose-500' };
  if (daysLeft <= 21) return { tone: 'warning', label: `${daysLeft} days left`, bar: 'bg-amber-500' };
  return { tone: 'good', label: `${daysLeft} days left`, bar: 'bg-emerald-500' };
}

// One tile per filter in a system's latest round: due date, urgency and how much of its life is used
function filterTilesFor(rounds, installedOn) {
  const latest = latestRoundOf(rounds); // missing-information rounds never count as the latest
  if (!latest) return [];
  return FILTERS.map(({ code, name }) => {
    const due = latest[`${code}_ChangeDate`];
    const status = latest.status?.find((s) => s.filterName === code)?.status || 'Active';
    const daysLeft = daysFromToday(due);
    // When this filter was last changed: the newest round that changed it, else the installation
    const lastChangedIn = [...rounds].reverse().find((r) => r.filterChangeHistory?.some((h) => h.filterName === code));
    const prev = lastChangedIn?.filterChangeHistory.find((h) => h.filterName === code)?.prevDate || installedOn;
    const total = (new Date(due) - new Date(prev)) / DAY_MS;
    const used = total > 0 ? Math.min(Math.max(((Date.now() - new Date(prev)) / DAY_MS) / total, 0), 1) : 1;
    return { code, name, due, status, daysLeft, used, u: urgency(daysLeft, status) };
  });
}
const overdueIn = (tiles) => tiles.filter((t) => t.status !== 'Replaced' && t.daysLeft < 0).length;

function DetailRow({ icon, label, children }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-2 text-body dark:bg-meta-4 dark:text-bodydark"><Icon name={icon} className="h-4 w-4" /></span>
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-body dark:text-bodydark">{label}</p>
        <div className="mt-0.5 break-words text-sm font-medium text-black dark:text-white">{children || <span className="font-normal text-body dark:text-bodydark">Not recorded</span>}</div>
      </div>
    </div>
  );
}

// Lab documents are linked through the app's own UploadThing address (see lib/utils/fileUrl)
function FileLink({ href: stored }) {
  const href = fileUrl(stored, process.env.UPLOADTHING_APP_ID);
  if (!href) return <span className="text-xs text-body dark:text-bodydark">No file</span>;
  return (
    <Link href={href} target="_blank" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
      Open <Icon name="external" className="h-3.5 w-3.5" />
    </Link>
  );
}

function StatusChip({ active, children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${active ? TONES.good.chip : TONES.warning.chip}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />{children ?? (active ? 'Active' : 'Inactive')}
    </span>
  );
}

async function ClientPage({ params, searchParams }) {
  // A malformed id would make findById throw (500 page) instead of showing "Client not found"
  const validId = mongoose.Types.ObjectId.isValid(params.id);
  let client = null, systems = [], allRounds = [], allTests = [], visits = [];
  if (validId) {
    await db.connect();
    [client, systems, allRounds, allTests, visits] = await Promise.all([
      Client.findById(params.id),
      PurificationSystem.find({ clientId: params.id }).populate('systemTypeId', 'name').lean(),
      Filter.find({ clientId: params.id }),
      Test.find({ clientId: params.id }).sort({ createdAt: 1 }),
      findVisits({ clientId: params.id }, { newestFirst: true, limit: 10 }),
    ]);
  }
  if (!client) {
    return (
      <>
        <div className="mx-auto mt-10 flex max-w-md flex-col items-center rounded-2xl border border-stroke bg-white p-10 text-center shadow-default dark:border-strokedark dark:bg-boxdark">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-500/15"><Icon name="user" /></span>
          <h1 className="text-lg font-semibold text-black dark:text-white">Client not found</h1>
          <p className="mt-1 text-sm">The link may be wrong, or the client may have been deleted.</p>
          <div className="mt-5"><ButtonLink href="/dashboard/clients" icon="users">Back to clients</ButtonLink></div>
        </div>
      </>
    )
  }

  const id = String(client._id);
  const fullName = `${(client.firstName || '').trim()} ${(client.lastName || '').trim()}`.trim();
  const nameParam = encodeURIComponent(fullName);

  // Active systems first, then by installation date. Records saved before systems existed have no
  // systemId: they belong to the client's first system.
  systems.sort((a, b) => ((b.isActive !== false) - (a.isActive !== false)) || (new Date(a.dateOfInstallation) - new Date(b.dateOfInstallation)));
  const firstSystemId = String([...systems].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0]?._id ?? '');
  const ownerOf = (doc) => String(doc.systemId ?? firstSystemId);

  const view = systems.map((s) => {
    const sid = String(s._id);
    const rounds = sortRounds(allRounds.filter((r) => ownerOf(r) === sid));
    const tiles = filterTilesFor(rounds, s.dateOfInstallation);
    return {
      ...s, sid, rounds, tiles,
      overdue: s.isActive === false ? 0 : overdueIn(tiles),
      typeName: s.systemTypeId?.name || null,
      label: systemLabel({ typeName: s.systemTypeId?.name, residence: s.residence, county: s.county }),
      // Address, area and county, without repeating an area the address already names
      place: placeOf(s),
    };
  });
  const selected = view.find((s) => s.sid === searchParams?.system) || view.find((s) => s.isActive !== false) || view[0];
  const many = view.length > 1;

  const rounds = selected?.rounds || [];
  const latestRound = latestRoundOf(rounds);
  const filterTiles = selected?.tiles || [];
  const testInfo = selected ? allTests.filter((t) => ownerOf(t) === selected.sid) : [];
  const latestTest = testInfo[testInfo.length - 1];
  const fluoride = latestTest?.testResults?.florideTest;
  const reduction = fluoride?.raw > 0 && typeof fluoride?.treated === 'number'
    ? Math.round(((fluoride.raw - fluoride.treated) / fluoride.raw) * 1000) / 10 : null; // one decimal: 99.7%, not a rounded-up 100%
  // SMS reminders for the filters in the selected system's latest round
  const reminderRows = latestRound
    ? await buildReminderRows([latestRound.toObject()], new Map([[id, client.toObject()]]))
    : [];
  const totalOverdue = view.reduce((n, s) => n + s.overdue, 0);
  const onsite = selected && resolveOnsiteContact(selected.onsiteContact, client);
  // Opens Form 2 or 3 with this client and the system shown here already chosen (see hooks/useFormLink)
  const formFor = (form) => `/dashboard/forms?form=${form}&client=${id}${selected ? `&system=${selected.sid}` : ''}`;
  const forSystem = many && selected ? ` · ${selected.label}` : '';

  const hero = fadeUp(0);
  return (
    <>
      <Breadcrumb pageName="clients" additonalRoute={client.firstName}/>
      <div className="mx-auto max-w-screen-2xl space-y-6">

        {/* Header */}
        <section style={hero.style} className={`${hero.className} relative overflow-hidden rounded-2xl border border-stroke bg-white p-6 shadow-default dark:border-strokedark dark:bg-boxdark`}>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-r from-primary/10 via-meta-5/10 to-transparent" aria-hidden="true" />
          <div className="relative flex flex-wrap items-center gap-5">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary text-xl font-bold text-white shadow-md">{initials(fullName)}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-black dark:text-white sm:text-3xl">{fullName}</h1>
                <StatusChip active={client.isActive !== false} />
                {totalOverdue > 0 && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES.danger.chip}`}>{totalOverdue} filter{totalOverdue === 1 ? '' : 's'} overdue</span>}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-body dark:text-bodydark">
                <a href={`tel:+${client.phoneNumber}`} className="inline-flex items-center gap-1.5 hover:text-primary"><Icon name="phone" className="h-4 w-4" />{client.phoneNumber}</a>
                {many ? (
                  <span className="inline-flex items-center gap-1.5"><Icon name="cube" className="h-4 w-4" />{view.length} purification systems</span>
                ) : selected && (
                  <>
                    <span className="inline-flex items-center gap-1.5"><Icon name="map" className="h-4 w-4" />{selected.place}</span>
                    <span className="inline-flex items-center gap-1.5"><Icon name="calendar" className="h-4 w-4" />Installed {fmt(selected.dateOfInstallation)}</span>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={`/dashboard/clients/${id}/edit-client-info`} icon="pencil" variant="primary">Edit details</ButtonLink>
              <ButtonLink href={`/dashboard/scheduler?client=${id}${selected ? `&system=${selected.sid}` : ''}`} icon="calendar">Book visit</ButtonLink>
              <ButtonLink href="/dashboard/sms/rsw" icon="send">Send SMS</ButtonLink>
            </div>
          </div>
        </section>

        {/* Purification systems */}
        <Panel index={1} icon="cube" title="Purification systems" count={view.length}
          subtitle={many ? 'Choose a system to see its filters, reminders, tests and history.' : 'Installed at the client’s location.'}
          action={<ActionLink href={`/dashboard/clients/${id}/systems/new`} icon="plus">Add system</ActionLink>}>
          {view.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {view.map((s) => {
                const isSelected = s.sid === selected?.sid;
                const inactive = s.isActive === false;
                return (
                  <Link key={s.sid} href={`/dashboard/clients/${id}?system=${s.sid}`} scroll={false} aria-current={isSelected ? 'true' : undefined}
                    className={`group rounded-xl border p-4 transition hover:shadow-md ${isSelected ? 'border-primary ring-2 ring-primary/15' : 'border-stroke hover:border-primary/50 dark:border-strokedark'} ${inactive ? 'opacity-70' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-black dark:text-white">{s.typeName || 'Type not set'}</p>
                        <p className="truncate text-sm text-body dark:text-bodydark">{s.place}</p>
                      </div>
                      {inactive ? <StatusChip active={false} />
                        : s.overdue > 0 ? <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES.danger.chip}`}>{s.overdue} overdue</span>
                        : s.rounds.length ? <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES.good.chip}`}>Up to date</span>
                        : <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES.warning.chip}`}>No filter info</span>}
                    </div>
                    <p className="mt-2 text-xs text-body dark:text-bodydark">Installed {fmt(s.dateOfInstallation)}{inactive && s.deactivatedAt ? ` · deactivated ${fmt(s.deactivatedAt)}` : ''}</p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-stroke px-6 py-8 text-center dark:border-strokedark">
              <p className="text-sm">No purification system recorded for this client yet.</p>
            </div>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-1">
            {/* Client */}
            <Panel index={2} icon="user" title="Client details">
              <div className="divide-y divide-stroke dark:divide-strokedark">
                <DetailRow icon="phone" label="Primary contact">{client.phoneNumber}</DetailRow>
                <DetailRow icon="users" label="Secondary contact">
                  {client.contactPerson?.name ? <>{client.contactPerson.name}{client.contactPerson.phoneNumber && <span className="block text-xs font-normal text-body dark:text-bodydark">{client.contactPerson.phoneNumber}</span>}</> : null}
                </DetailRow>
                <DetailRow icon="clock" label="Client since">{fmt(client.createdAt)}</DetailRow>
              </div>
            </Panel>

            {/* Selected system */}
            {selected && (
              <Panel index={3} icon="cube" title={many ? selected.label : 'Purification system'}
                action={<ActionLink href={`/dashboard/clients/${id}/systems/${selected.sid}/edit`} icon="pencil">Edit</ActionLink>}>
                <div className="divide-y divide-stroke dark:divide-strokedark">
                  <DetailRow icon="cube" label="Type">{selected.typeName}</DetailRow>
                  <DetailRow icon="map" label="Location">{selected.place}</DetailRow>
                  <DetailRow icon="calendar" label="Date of installation">{fmt(selected.dateOfInstallation, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</DetailRow>
                  <DetailRow icon="user" label={onsite.kind === 'other' ? 'Onsite contact' : `Onsite contact · ${onsite.label.toLowerCase()}`}>
                    {onsite.name ? <>{onsite.name}{onsite.phoneNumber && <span className="block text-xs font-normal text-body dark:text-bodydark">{onsite.phoneNumber}</span>}</> : null}
                  </DetailRow>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-stroke pt-4 dark:border-strokedark">
                  <StatusChip active={selected.isActive !== false} />
                  {selected.isActive === false && <span className="text-xs text-body dark:text-bodydark">No reminders are sent for this system.</span>}
                  <div className="ml-auto">
                    <SystemStatusButton systemId={selected.sid} label={selected.label} active={selected.isActive !== false} />
                  </div>
                </div>
              </Panel>
            )}
          </div>

          {/* Filters */}
          <Panel index={4} icon="filter" title="Filters" className="xl:col-span-2"
            subtitle={latestRound ? `Current round: ${latestRound.changeCycle === 'Installation' ? 'Installation' : `Filter change ${latestRound.changeCycleIndex}`} - ${latestRound.changedOn ? `changed ${fmt(latestRound.changedOn)}` : `saved ${fmt(latestRound.createdAt)}`}${forSystem}` : `No filter information has been recorded yet${forSystem}`}
            action={latestRound
              ? <ActionLink href={`/dashboard/clients/${id}/edit-filter-info?system=${selected?.sid ?? ''}`} icon="pencil">Edit dates</ActionLink>
              : <ActionLink href={formFor('filters')} icon="plus">Add filter info</ActionLink>}>
            {latestRound ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {filterTiles.map((t, i) => {
                    const tone = TONES[t.u.tone];
                    return (
                      <div key={t.code} style={{ animationDelay: `${(i + 3) * 60}ms` }}
                        className={`motion-safe:animate-fade-up rounded-xl border p-4 transition hover:shadow-md ${tone.ring}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-black dark:text-white">{t.name}</p>
                            <p className="mt-0.5 text-xs text-body dark:text-bodydark">Due {fmt(t.due, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
                          </div>
                          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone.chip}`}>{t.u.label}</span>
                        </div>
                        <div className="mt-4 h-2 overflow-hidden rounded-full bg-gray-2 dark:bg-meta-4" title={`${Math.round(t.used * 100)}% of the filter's life used`}>
                          <div className={`h-full rounded-full ${t.u.bar} transition-all duration-700`} style={{ width: `${Math.max(t.used * 100, 3)}%` }} />
                        </div>
                        <p className="mt-1.5 text-xs text-body dark:text-bodydark">{Math.round(t.used * 100)}% of its life used</p>
                      </div>
                    );
                  })}
                </div>
                {latestRound.comments && (
                  <div className="mt-4 rounded-xl bg-gray-2 p-4 text-sm dark:bg-meta-4">
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-body dark:text-bodydark">Admin comments</p>
                    <p className="text-black dark:text-white">{latestRound.comments}</p>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center rounded-xl border border-dashed border-stroke px-6 py-10 text-center dark:border-strokedark">
                <span className={`mb-3 flex h-11 w-11 items-center justify-center rounded-full ${TONES.warning.chip}`}><Icon name="clipboard" /></span>
                <p className="text-sm">Record this system&apos;s filters in the Filter Info Form to start tracking replacements and reminders.</p>
              </div>
            )}
          </Panel>
        </div>

        {/* Reminders */}
        <Panel index={5} icon="chat" title="Filter reminders"
          subtitle={`Sent to ${onsite?.name ? `${onsite.name} (${onsite.kind === 'other' ? 'onsite contact' : onsite.label.toLowerCase()})` : "the onsite contact"}: about 30 days before each filter is due, and 3 days after it expires if not replaced. "Sent" means the SMS network accepted it.${forSystem}`}>
          <ReminderTable rows={reminderRows} showClient={false} emptyText="No filter information yet." />
        </Panel>

        {/* Site visits */}
        {visits.length > 0 && (
          <Panel index={6} icon="calendar" title="Site visits" subtitle="The latest 10, newest first">
            <ul className="divide-y divide-stroke rounded-xl border border-stroke text-sm dark:divide-strokedark dark:border-strokedark">
              {visits.map((v) => (
                <li key={v._id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-black dark:text-white">{formatKey(v.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} at {formatTime(v.time)}</p>
                    <p className="break-words">{[v.purpose, many && v.place, v.team.map((t) => t.name).join(', ')].filter(Boolean).join(' · ')}</p>
                    {v.notes && <p className="mt-1 break-words">{v.notes}</p>}
                  </div>
                  <VisitStatus visit={v} />
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {/* Tests */}
        <Panel index={6} icon="beaker" title="Water tests"
          subtitle={latestTest ? `Latest results, recorded ${fmt(latestTest.createdAt)}${forSystem}` : `No test results recorded yet${forSystem}`}
          action={<ActionLink href={formFor('tests')} icon="plus">Add results</ActionLink>}>
          {latestTest ? (
            <div className="space-y-6">
              {fluoride && (
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-xl bg-gray-2 p-4 dark:bg-meta-4">
                    <p className="text-xs uppercase tracking-wide text-body dark:text-bodydark">Fluoride - raw</p>
                    <p className="mt-1 text-2xl font-bold text-black dark:text-white">{fluoride.raw ?? '-'}<span className="ml-1 text-sm font-normal">mg/L</span></p>
                    {!fluoride.file && <div className="mt-1"><FileLink href={fluoride.rawFile} /></div>}
                  </div>
                  <div className="rounded-xl bg-gray-2 p-4 dark:bg-meta-4">
                    <p className="text-xs uppercase tracking-wide text-body dark:text-bodydark">Fluoride - treated</p>
                    <p className="mt-1 text-2xl font-bold text-black dark:text-white">{fluoride.treatedNotDetected ? <span className="text-lg">Not detected</span> : <>{fluoride.treated ?? '-'}<span className="ml-1 text-sm font-normal">mg/L</span></>}</p>
                    {!fluoride.file && <div className="mt-1"><FileLink href={fluoride.treatedFile} /></div>}
                  </div>
                  <div className={`rounded-xl p-4 ${reduction !== null && reduction >= 0 ? TONES.good.chip : 'bg-gray-2 dark:bg-meta-4'}`}>
                    <p className="text-xs uppercase tracking-wide opacity-80">Reduction</p>
                    <p className="mt-1 text-2xl font-bold">{reduction !== null ? `${fluoride.treatedNotDetected ? 'About ' : ''}${reduction}%` : '-'}</p>
                  </div>
                  <div className="rounded-xl bg-gray-2 p-4 dark:bg-meta-4">
                    <p className="text-xs uppercase tracking-wide text-body dark:text-bodydark">Tested on</p>
                    <p className="mt-1 text-sm font-semibold text-black dark:text-white">{fluoride.date ? fmt(fluoride.date) : 'After installation, date not recorded'}</p>
                    {fluoride.file && <div className="mt-1"><FileLink href={fluoride.file} /></div>}
                  </div>
                </div>
              )}
              {latestTest.testResults?.otherTest?.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-stroke dark:border-strokedark">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead>
                      <tr className="bg-gray-2 text-xs uppercase tracking-wide text-body dark:bg-meta-4 dark:text-bodydark">
                        <th className="px-4 py-3 font-semibold">Other test</th>
                        <th className="px-4 py-3 font-semibold">Result</th>
                        <th className="px-4 py-3 font-semibold">Date</th>
                        <th className="px-4 py-3 font-semibold">File</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stroke dark:divide-strokedark">
                      {latestTest.testResults.otherTest.map((test) => (
                        <tr key={String(test._id)} className="transition-colors hover:bg-gray-2/60 dark:hover:bg-meta-4/40">
                          <td className="px-4 py-3 font-medium text-black dark:text-white">{test.testName || '-'}</td>
                          <td className="px-4 py-3">{test.testResult ?? '-'}</td>
                          <td className="px-4 py-3">{fmt(test.testDate)}</td>
                          <td className="px-4 py-3"><FileLink href={test.testFileUrl} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-stroke px-6 py-10 text-center dark:border-strokedark">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-gray-2 text-body dark:bg-meta-4"><Icon name="beaker" /></span>
              <p className="text-sm">No water tests yet. Add them from the Test Results Form.</p>
            </div>
          )}
        </Panel>

        {/* Replacement history */}
        <ChangeHistoryTab key={selected?.sid} filterInfo={JSON.parse(JSON.stringify(rounds))} />

        {/* Account */}
        <Panel index={8} icon="alert" tone="danger" title="Account"
          subtitle="Deactivated clients stay on record but get no reminders for any of their systems. Deleting removes the client and all their systems, filter, test and reminder records.">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">Status:</span>
            <StatusChip active={client.isActive !== false} />
            <div className="ml-auto flex flex-wrap gap-2">
              <ButtonLink href={`/dashboard/clients/${id}/account-management/status?set=${client.isActive === false}&client=${nameParam}`} icon="power">
                {client.isActive !== false ? 'Deactivate' : 'Reactivate'}
              </ButtonLink>
              <ButtonLink href={`/dashboard/clients/${id}/account-management/delete?client=${nameParam}`} icon="trash" variant="danger">Delete client</ButtonLink>
            </div>
          </div>
        </Panel>
      </div>
      <div className="h-[10vh]"></div>
    </>
  )
}

export default ClientPage
