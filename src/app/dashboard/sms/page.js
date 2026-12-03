import Image from "next/image";
import Link from "next/link";
import db from "@/lib/db";
import EmailLog from "@/lib/db/models/EmailLog";
import MessageLog from "@/lib/db/models/MessageLog";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import { ActionLink, Icon, Panel, fadeUp } from "@/components/ui";
import { todayKey } from "@/lib/utils/schedule";

export const dynamic = "force-dynamic"; // the counts and latest messages are read on every visit

const ORGANISATIONS = [
  {
    key: "rsw", name: "Riverside Water", href: "/dashboard/sms/rsw", logo: "/images/riverside-water-logo.png", width: 176, height: 120,
    text: "Text clients, and see the reminders and visit texts sent for them.",
    links: [["Message log", "/dashboard/sms/rsw?tab=logs"], ["Email log", "/dashboard/sms/rsw?tab=emails"], ["Templates", "/dashboard/sms/rsw?tab=templates"]],
  },
  {
    key: "rsd", name: "Riverside Dental", href: "/dashboard/sms/rsd", logo: "/images/rsd.jpg", width: 390, height: 180,
    text: "Text a dental patient by phone number.",
    links: [["Message log", "/dashboard/sms/rsd#log"]],
  },
];
const nameOf = Object.fromEntries(ORGANISATIONS.map((o) => [o.key, o.name]));
const when = (date) => new Date(date).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" });

async function load() {
  try {
    await db.connect();
    const monthStart = new Date(`${todayKey().slice(0, 7)}-01T00:00:00+03:00`);
    const [counts, latest, failedEmails] = await Promise.all([
      MessageLog.aggregate([
        { $match: { createdAt: { $gte: monthStart } } },
        { $group: { _id: { organisation: "$organisation", status: "$status" }, n: { $sum: 1 } } },
      ]),
      MessageLog.find({}).sort({ createdAt: -1, _id: -1 }).limit(6).select("organisation clientId clientName phoneNumber message status createdAt").lean(),
      EmailLog.countDocuments({ status: "Failed", createdAt: { $gte: monthStart } }),
    ]);
    const count = (organisation, status) => counts.find((c) => c._id.organisation === organisation && c._id.status === status)?.n || 0;
    return { count, latest, failedEmails };
  } catch (error) {
    console.error("Communications page:", error.message);
    return null; // the two organisations can still be opened
  }
}

export default async function Communications() {
  const data = await load();
  return (
    <>
      <Breadcrumb pageName="Communications" href="/dashboard/sms" />
      <div className="mx-auto max-w-screen-2xl space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {ORGANISATIONS.map((o, i) => {
            const { className, style } = fadeUp(i);
            const failed = data?.count(o.key, "Failed"), failedEmails = o.key === "rsw" ? data?.failedEmails : 0;
            return (
              <section key={o.key} style={style} className={`${className} flex flex-col rounded-2xl border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-6`}>
                <div className="flex items-center gap-4">
                  <span className="flex h-20 w-28 shrink-0 items-center justify-center rounded-xl border border-stroke bg-white p-2 dark:border-strokedark">
                    <Image src={o.logo} alt="" width={o.width} height={o.height} className="max-h-full w-auto object-contain" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold text-black dark:text-white">{o.name}</h2>
                    <p className="mt-0.5 text-sm">{o.text}</p>
                  </div>
                </div>
                {data && (
                  <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span><span className="font-semibold text-black dark:text-white">{data.count(o.key, "Sent")}</span> sent this month</span>
                    {failed > 0 && <Link href={o.key === "rsw" ? `${o.href}?tab=logs&status=Failed` : `${o.href}?status=Failed#log`} className="font-medium text-rose-600 hover:underline dark:text-rose-400">{failed} failed</Link>}
                    {failedEmails > 0 && <Link href={`${o.href}?tab=emails`} className="font-medium text-rose-600 hover:underline dark:text-rose-400">{failedEmails} email{failedEmails === 1 ? "" : "s"} failed</Link>}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                  <Link href={o.href} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                    <Icon name="send" className="h-4 w-4" />Send a message
                  </Link>
                  {o.links.map(([label, href]) => <Link key={label} href={href} className="rounded-xl px-2 py-2.5 text-sm font-medium transition hover:text-primary">{label}</Link>)}
                </div>
              </section>
            );
          })}
        </div>

        <Panel index={2} icon="chat" title="Latest messages" subtitle="The last texts sent by either organisation" action={<ActionLink href="/dashboard/sms/rsw?tab=logs">Message log</ActionLink>}>
          {!data ? <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">The latest messages could not be loaded. Refresh the page to try again.</p>
            : !data.latest.length ? <p className="rounded-xl border border-dashed border-stroke p-6 text-center text-sm dark:border-strokedark">No messages have been sent yet.</p> : (
              <ul className="divide-y divide-stroke rounded-xl border border-stroke text-sm dark:divide-strokedark dark:border-strokedark">
                {data.latest.map((m) => (
                  <li key={String(m._id)} className="flex items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-black dark:text-white">
                        {m.clientId ? <Link href={`/dashboard/clients/${m.clientId}`} className="hover:text-primary">{m.clientName || m.phoneNumber}</Link> : m.clientName || m.phoneNumber}
                      </p>
                      <p className="truncate">{m.message}</p>
                      <p className="text-xs">{nameOf[m.organisation]}, {when(m.createdAt)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${m.status === "Sent" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"}`}>{m.status}</span>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>
    </>
  );
}
