"use client"
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import Image from "next/image";
import Link from "next/link";
import { useSession } from "next-auth/react";
import ReminderTable from "@/components/Reminders/ReminderTable";

// 401 (session expired) sends the admin to sign in and back here afterwards
const fetcher = async (url) => {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 401) {
    window.location.href = `/accounts/signIn?callbackUrl=${encodeURIComponent("/dashboard")}`;
    throw new Error("Your session has expired. Redirecting to sign in...");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Could not load the dashboard.");
  return body.payload;
};

// ---------- small building blocks ----------

// Outline icons (Heroicons paths), sized and coloured by the parent
const ICONS = {
  users: "M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z",
  alert: "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z",
  clock: "M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  calendar: "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5",
  chat: "M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z",
  clipboard: "M11.35 3.836c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m8.9-4.414c.376.023.75.05 1.124.08 1.131.094 1.976 1.057 1.976 2.192V16.5A2.25 2.25 0 0 1 18 18.75h-2.25m-7.5-10.5H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V18.75m-7.5-10.5h6.375c.621 0 1.125.504 1.125 1.125v9.375m-8.25-3 1.5 1.5 3-3.75",
  refresh: "M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99",
  plus: "M12 4.5v15m7.5-7.5h-15",
  send: "M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5",
  arrow: "M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3",
  shield: "M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z",
  check: "M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
};

function Icon({ name, className = "h-5 w-5" }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" aria-hidden="true" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d={ICONS[name]} />
    </svg>
  );
}

const TONES = {
  neutral: { chip: "bg-primary/10 text-primary dark:bg-primary/20", value: "text-black dark:text-white" },
  danger: { chip: "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400", value: "text-rose-600 dark:text-rose-400" },
  warning: { chip: "bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400", value: "text-amber-600 dark:text-amber-400" },
  good: { chip: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400", value: "text-black dark:text-white" },
};

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Counts up to `value` once it arrives (skipped when the user prefers reduced motion)
function useCountUp(value, duration = 700) {
  const [shown, setShown] = useState(value ?? 0);
  const from = useRef(0);
  useEffect(() => {
    if (typeof value !== "number") return;
    if (prefersReducedMotion()) { setShown(value); from.current = value; return; }
    const start = performance.now(), begin = from.current;
    let frame;
    const tick = (t) => {
      const p = Math.min((t - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(begin + (value - begin) * eased));
      if (p < 1) frame = requestAnimationFrame(tick); else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return shown;
}

function Skeleton({ className = "" }) {
  return (
    <div className={`relative overflow-hidden rounded-md bg-gray-2 dark:bg-meta-4 ${className}`}>
      <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/60 to-transparent motion-safe:animate-shimmer dark:via-white/10" />
    </div>
  );
}

const fadeUp = (i) => ({ className: "motion-safe:animate-fade-up", style: { animationDelay: `${i * 60}ms` } });

// One number with an icon; the whole card links to where it can be acted on
function StatCard({ icon, label, value, hint, tone = "neutral", href, loading, index }) {
  const count = useCountUp(value);
  const t = TONES[tone] || TONES.neutral;
  const { className: anim, style } = fadeUp(index);
  return (
    <Link href={href} style={style}
      className={`${anim} group flex h-full flex-col rounded-2xl border border-stroke bg-white p-5 shadow-default transition duration-200 hover:border-primary/40 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-safe:hover:-translate-y-0.5 dark:border-strokedark dark:bg-boxdark`}>
      <div className="flex items-center justify-between">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${t.chip}`}><Icon name={icon} /></span>
        <Icon name="arrow" className="h-4 w-4 text-body opacity-0 transition duration-200 group-hover:opacity-100 motion-safe:group-hover:translate-x-0.5 dark:text-bodydark" />
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-4 h-8 w-16" />
          <Skeleton className="mt-2 h-4 w-24" />
        </>
      ) : (
        <>
          <p className={`mt-4 text-3xl font-bold tabular-nums ${t.value}`}>{count.toLocaleString()}</p>
          <p className="mt-0.5 text-sm font-medium text-black dark:text-white">{label}</p>
          {hint && <p className="mt-0.5 text-xs text-body dark:text-bodydark">{hint}</p>}
        </>
      )}
    </Link>
  );
}

function Panel({ icon, tone = "neutral", title, count, subtitle, action, children, index }) {
  const t = TONES[tone] || TONES.neutral;
  const { className: anim, style } = fadeUp(index);
  return (
    <section style={style} className={`${anim} rounded-2xl border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-6`}>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${t.chip}`}><Icon name={icon} /></span>
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-black dark:text-white">
            {title}
            {typeof count === "number" && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${t.chip}`}>{count}</span>}
          </h2>
          {subtitle && <p className="text-sm text-body dark:text-bodydark">{subtitle}</p>}
        </div>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

function ActionLink({ href, children }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-1.5 rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">
      {children}
      <Icon name="arrow" className="h-4 w-4 transition motion-safe:group-hover:translate-x-0.5" />
    </Link>
  );
}

function QuickAction({ href, icon, children, primary }) {
  return (
    <Link href={href}
      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium shadow-sm transition duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-safe:hover:-translate-y-0.5 ${primary
        ? "bg-primary text-white hover:bg-opacity-90 hover:shadow-md"
        : "border border-stroke bg-white text-black hover:border-primary hover:text-primary dark:border-strokedark dark:bg-boxdark dark:text-white"}`}>
      <Icon name={icon} className="h-4.5 w-4.5" />{children}
    </Link>
  );
}

function TableSkeleton() {
  return <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}</div>;
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Africa/Nairobi" }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

// ---------- page ----------

// Daily overview: what's due, what's overdue, what was sent, and data gaps
const DashboardUI = () => {
  const { data: session } = useSession();
  const { data, error, isLoading: loading, isValidating, mutate } = useSWR("/api/dashboard", fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    refreshInterval: 5 * 60 * 1000, // every 5 minutes; switching back to the tab also refreshes
    errorRetryCount: 2,
  });
  const s = data?.stats;
  const firstName = session?.user?.name?.split(" ")[0];
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <div className="mx-auto max-w-screen-2xl">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-end gap-4 motion-safe:animate-fade-up">
        <div>
          <p className="text-sm text-body dark:text-bodydark">{today}</p>
          <h1 className="text-2xl font-bold text-black dark:text-white sm:text-3xl">{greeting()}{firstName ? `, ${firstName}` : ""}</h1>
        </div>
        <div className="ml-auto flex items-center gap-3 text-xs text-body dark:text-bodydark">
          {data?.generatedAt && <span>Updated {new Date(data.generatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })}</span>}
          <button type="button" onClick={() => mutate()} disabled={isValidating} aria-label="Refresh dashboard"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-stroke bg-white transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark dark:bg-boxdark">
            <Icon name="refresh" className={`h-4.5 w-4.5 ${isValidating ? "motion-safe:animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Quick actions */}
      <div className="mb-6 flex flex-wrap gap-3 motion-safe:animate-fade-up" style={{ animationDelay: "40ms" }}>
        <QuickAction href="/dashboard/forms" icon="plus" primary>Add client</QuickAction>
        <QuickAction href="/dashboard/sms/rsw" icon="send">Send SMS</QuickAction>
        <QuickAction href="/dashboard/scheduler" icon="calendar">Scheduler</QuickAction>
        <QuickAction href="/dashboard/clients" icon="users">Clients</QuickAction>
      </div>

      {error && (
        <div role="alert" className="mb-6 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <Icon name="alert" />
          <span className="flex-1">{error.message}</span>
          <button type="button" onClick={() => mutate()} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white transition hover:bg-rose-700">Try again</button>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard index={0} loading={loading} icon="users" label="Clients" value={s?.totalClients}
          hint={s?.inactiveClients ? `${s.inactiveClients} inactive` : "all active"} href="/dashboard/clients" />
        <StatCard index={1} loading={loading} icon="alert" label="Overdue filters" value={s?.overdueFilters}
          tone={s?.overdueFilters ? "danger" : "good"} hint={s ? plural(s.overdueClients, "client") : null} href="/dashboard/scheduler" />
        <StatCard index={2} loading={loading} icon="clock" label="Due in 30 days" value={s?.dueSoon}
          tone={s?.dueSoon ? "warning" : "good"} hint="upcoming replacements" href="/dashboard/scheduler" />
        <StatCard index={3} loading={loading} icon="calendar" label="Due this month" value={s?.dueThisMonth}
          hint="across all clients" href="/dashboard/scheduler" />
        <StatCard index={4} loading={loading} icon="chat" label="SMS this month" value={s?.smsSentThisMonth}
          tone={s?.smsFailedThisMonth ? "warning" : "neutral"} hint={s?.smsFailedThisMonth ? `${s.smsFailedThisMonth} failed` : "none failed"} href="/dashboard/sms/rsw" />
        <StatCard index={5} loading={loading} icon="clipboard" label="No filter info" value={s?.clientsWithoutFilters}
          tone={s?.clientsWithoutFilters ? "warning" : "good"} hint="clients to complete" href="/dashboard/clients?view=nofilters" />
      </div>

      {/* Lists */}
      <div className="mt-6 grid grid-cols-1 gap-6">
        <Panel index={6} icon="alert" tone={s?.overdueFilters ? "danger" : "good"} title="Overdue" count={s?.overdueFilters}
          subtitle={s ? `Past their replacement date across ${plural(s.overdueClients, "client")} - most recently expired first` : null}
          action={<ActionLink href="/dashboard/scheduler">Past-due catch-up</ActionLink>}>
          {loading ? <TableSkeleton /> : (
            <>
              <ReminderTable rows={data?.overdue || []} emptyText="Nothing is overdue. Nice work!" />
              {s?.overdueFilters > (data?.overdue?.length || 0) && (
                <p className="mt-3 text-sm text-body dark:text-bodydark">Showing {data.overdue.length} of {s.overdueFilters}. The Scheduler&apos;s past-due catch-up lists them all.</p>
              )}
            </>
          )}
        </Panel>

        <Panel index={7} icon="clock" tone={s?.dueSoon ? "warning" : "good"} title="Due in the next 30 days" count={s?.dueSoon}
          subtitle="Soonest first, with whether the client got the reminder SMS"
          action={<ActionLink href="/dashboard/scheduler">Open scheduler</ActionLink>}>
          {loading ? <TableSkeleton /> : (
            <>
              <ReminderTable rows={data?.dueSoon || []} emptyText="No filters are due in the next 30 days." />
              {s?.dueSoon > (data?.dueSoon?.length || 0) && (
                <p className="mt-3 text-sm text-body dark:text-bodydark">Showing {data.dueSoon.length} of {s.dueSoon}. See the Scheduler for each month in full.</p>
              )}
            </>
          )}
        </Panel>

        <Panel index={8} icon="shield" title="Admins" count={data?.admins?.length} action={<ActionLink href="/dashboard/settings">Manage</ActionLink>}>
          {loading ? <div className="flex gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-48" />)}</div> : (
            <div className="flex flex-wrap gap-3">
              {(data?.admins || []).map((admin) => (
                <Link key={admin._id} href={`/dashboard/settings/admin-profile/${admin._id}`}
                  className="group flex items-center gap-3 rounded-xl border border-stroke px-3 py-2 transition hover:border-primary/40 hover:shadow-md motion-safe:hover:-translate-y-0.5 dark:border-strokedark">
                  {admin.image
                    ? <Image width={40} height={40} src={admin.image} alt="" className="h-10 w-10 rounded-full object-cover ring-2 ring-white dark:ring-boxdark" />
                    : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                        {admin.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("")}
                      </span>}
                  <span>
                    <span className="block text-sm font-medium text-black transition group-hover:text-primary dark:text-white">{admin.name}</span>
                    <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${admin.isSuperAdmin ? "bg-primary/10 text-primary" : "bg-gray-2 text-body dark:bg-meta-4 dark:text-bodydark"}`}>
                      {admin.isSuperAdmin ? "Root Admin" : "Sub Admin"}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};

export default DashboardUI;
