import DefaultLayout from '@/components/Layouts/DefaultLayout'
import Breadcrumb from '@/components/Breadcrumbs/Breadcrumb'
import db from '@/lib/db';
import Client from '@/lib/db/models/Client';
import Filter from '@/lib/db/models/Filter';
import Test from '@/lib/db/models/Test';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import mongoose from 'mongoose';
import { buildReminderRows } from '@/lib/queue/reminders';
import { sortRounds } from '@/lib/utils/filterRounds';
import ReminderTable from '@/components/Reminders/ReminderTable';
import { Icon, Panel, ButtonLink, ActionLink, TONES, fadeUp, initials } from '@/components/ui';
const ChangeHistoryTab = dynamic(() => import('@/components/ChangeHistoryTab'), {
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

function FileLink({ href }) {
  if (!href) return <span className="text-xs text-body dark:text-bodydark">No file</span>;
  return (
    <Link href={href} target="_blank" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
      Open <Icon name="external" className="h-3.5 w-3.5" />
    </Link>
  );
}

async function Clients({params}) {
  // A malformed id would make findById throw (500 page) instead of showing "Client not found"
  const validId = mongoose.Types.ObjectId.isValid(params.id);
  let client = null, filterInfo = [], testInfo = [];
  if (validId) {
    await db.connect();
    [client, filterInfo, testInfo] = await Promise.all([
      Client.findById(params.id),
      // Oldest first: the page treats the last entry as the latest test (rounds are sorted below)
      Filter.find({clientId:params.id}),
      Test.find({clientId:params.id}).sort({createdAt:1}),
    ]);
    // Oldest first by change date: the page treats the last entry as the latest change round
    filterInfo = sortRounds(filterInfo);
  }
  if (!client) {
    return (
      <DefaultLayout>
        <div className="mx-auto mt-10 flex max-w-md flex-col items-center rounded-2xl border border-stroke bg-white p-10 text-center shadow-default dark:border-strokedark dark:bg-boxdark">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-500/15"><Icon name="user" /></span>
          <h1 className="text-lg font-semibold text-black dark:text-white">Client not found</h1>
          <p className="mt-1 text-sm">The link may be wrong, or the client may have been deleted.</p>
          <div className="mt-5"><ButtonLink href="/dashboard/clients" icon="users">Back to clients</ButtonLink></div>
        </div>
      </DefaultLayout>
    )
  }
  // SMS reminders for the filters in the latest replacement round
  const latestRound = filterInfo[filterInfo.length - 1];
  const reminderRows = latestRound
    ? await buildReminderRows([latestRound.toObject()], new Map([[String(client._id), client.toObject()]]))
    : [];

  const fullName = `${(client.firstName || '').trim()} ${(client.lastName || '').trim()}`.trim();
  const id = String(client._id);
  const latestTest = testInfo[testInfo.length - 1];
  const fluoride = latestTest?.testResults?.florideTest;
  const reduction = fluoride?.raw > 0 && typeof fluoride?.treated === 'number'
    ? Math.round(((fluoride.raw - fluoride.treated) / fluoride.raw) * 1000) / 10 : null; // one decimal: 99.7%, not a rounded-up 100%
  const nameParam = encodeURIComponent(fullName);

  // One tile per filter in the latest round: due date, urgency and how much of its life is used
  const filterTiles = latestRound ? FILTERS.map(({ code, name }) => {
    const due = latestRound[`${code}_ChangeDate`];
    const status = latestRound.status?.find((s) => s.filterName === code)?.status || 'Active';
    const daysLeft = daysFromToday(due);
    // When this filter was last changed: the newest round that changed it, else the installation
    const lastChangedIn = [...filterInfo].reverse().find((r) => r.filterChangeHistory?.some((h) => h.filterName === code));
    const prev = lastChangedIn?.filterChangeHistory.find((h) => h.filterName === code)?.prevDate || client.dateOfInstallation;
    const total = (new Date(due) - new Date(prev)) / DAY_MS;
    const used = total > 0 ? Math.min(Math.max(((Date.now() - new Date(prev)) / DAY_MS) / total, 0), 1) : 1;
    return { code, name, due, status, daysLeft, used, u: urgency(daysLeft, status) };
  }) : [];
  const overdueCount = filterTiles.filter((t) => t.status !== 'Replaced' && t.daysLeft < 0).length;

  const hero = fadeUp(0);
  return (
    <DefaultLayout>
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
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${client.isActive !== false ? TONES.good.chip : TONES.warning.chip}`}>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />{client.isActive !== false ? 'Active' : 'Inactive'}
                </span>
                {overdueCount > 0 && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES.danger.chip}`}>{overdueCount} filter{overdueCount === 1 ? '' : 's'} overdue</span>}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-body dark:text-bodydark">
                <a href={`tel:+${client.phoneNumber}`} className="inline-flex items-center gap-1.5 hover:text-primary"><Icon name="phone" className="h-4 w-4" />{client.phoneNumber}</a>
                <span className="inline-flex items-center gap-1.5"><Icon name="map" className="h-4 w-4" />{[client.residence, client.county].filter(Boolean).join(', ')}</span>
                <span className="inline-flex items-center gap-1.5"><Icon name="calendar" className="h-4 w-4" />Installed {fmt(client.dateOfInstallation)}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={`/dashboard/clients/${id}/edit-client-info`} icon="pencil" variant="primary">Edit details</ButtonLink>
              <ButtonLink href="/dashboard/sms/rsw" icon="send">Send SMS</ButtonLink>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          {/* Details */}
          <Panel index={1} icon="user" title="Client details" className="xl:col-span-1">
            <div className="divide-y divide-stroke dark:divide-strokedark">
              <DetailRow icon="phone" label="Phone number">{client.phoneNumber}</DetailRow>
              <DetailRow icon="map" label="Residence">{client.residence}</DetailRow>
              <DetailRow icon="map" label="County">{client.county}</DetailRow>
              <DetailRow icon="users" label="Contact person">
                {client.contactPerson?.name ? <>{client.contactPerson.name}{client.contactPerson.phoneNumber && <span className="block text-xs font-normal text-body dark:text-bodydark">{client.contactPerson.phoneNumber}</span>}</> : null}
              </DetailRow>
              <DetailRow icon="calendar" label="Date of installation">{fmt(client.dateOfInstallation, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</DetailRow>
              <DetailRow icon="clock" label="Client since">{fmt(client.createdAt)}</DetailRow>
            </div>
          </Panel>

          {/* Filters */}
          <Panel index={2} icon="filter" title="Filters" className="xl:col-span-2"
            subtitle={latestRound ? `Current round: ${latestRound.changeCycle === 'Installation' ? 'Installation' : `Filter change ${latestRound.changeCycleIndex}`} - ${latestRound.changedOn ? `changed ${fmt(latestRound.changedOn)}` : `saved ${fmt(latestRound.createdAt)}`}` :'No filter information has been recorded yet'}
            action={latestRound
              ? <ActionLink href={`/dashboard/clients/${id}/edit-filter-info`} icon="pencil">Edit dates</ActionLink>
              : <ActionLink href="/dashboard/forms" icon="plus">Add filter info</ActionLink>}>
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
                <p className="text-sm">Record this client&apos;s filters in the Filter Info Form to start tracking replacements and reminders.</p>
              </div>
            )}
          </Panel>
        </div>

        {/* Reminders */}
        <Panel index={3} icon="chat" title="Filter reminders"
          subtitle="SMS about 30 days before each filter is due, and 3 days after it expires if not replaced. &quot;Sent&quot; means the SMS network accepted it.">
          <ReminderTable rows={reminderRows} showClient={false} emptyText="No filter information yet." />
        </Panel>

        {/* Tests */}
        <Panel index={4} icon="beaker" title="Water tests"
          subtitle={latestTest ? `Latest results, recorded ${fmt(latestTest.createdAt)}` : 'No test results recorded yet'}
          action={<ActionLink href="/dashboard/forms" icon="plus">Add results</ActionLink>}>
          {latestTest ? (
            <div className="space-y-6">
              {fluoride && (
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-xl bg-gray-2 p-4 dark:bg-meta-4">
                    <p className="text-xs uppercase tracking-wide text-body dark:text-bodydark">Fluoride - raw</p>
                    <p className="mt-1 text-2xl font-bold text-black dark:text-white">{fluoride.raw ?? '-'}<span className="ml-1 text-sm font-normal">mg/L</span></p>
                  </div>
                  <div className="rounded-xl bg-gray-2 p-4 dark:bg-meta-4">
                    <p className="text-xs uppercase tracking-wide text-body dark:text-bodydark">Fluoride - treated</p>
                    <p className="mt-1 text-2xl font-bold text-black dark:text-white">{fluoride.treated ?? '-'}<span className="ml-1 text-sm font-normal">mg/L</span></p>
                  </div>
                  <div className={`rounded-xl p-4 ${reduction !== null && reduction >= 0 ? TONES.good.chip : 'bg-gray-2 dark:bg-meta-4'}`}>
                    <p className="text-xs uppercase tracking-wide opacity-80">Reduction</p>
                    <p className="mt-1 text-2xl font-bold">{reduction !== null ? `${reduction}%` : '-'}</p>
                  </div>
                  <div className="rounded-xl bg-gray-2 p-4 dark:bg-meta-4">
                    <p className="text-xs uppercase tracking-wide text-body dark:text-bodydark">Tested on</p>
                    <p className="mt-1 text-sm font-semibold text-black dark:text-white">{fmt(fluoride.date)}</p>
                    <div className="mt-1"><FileLink href={fluoride.file} /></div>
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
        <ChangeHistoryTab filterInfo={JSON.parse(JSON.stringify(filterInfo))} />

        {/* Account */}
        <Panel index={6} icon="alert" tone="danger" title="Account"
          subtitle="Deactivated clients stay on record but get no reminders. Deleting removes the client and all their filter, test and reminder records.">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">Status:</span>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${client.isActive !== false ? TONES.good.chip : TONES.warning.chip}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" />{client.isActive !== false ? 'Active' : 'Inactive'}
            </span>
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
    </DefaultLayout>
  )
}

export default Clients
