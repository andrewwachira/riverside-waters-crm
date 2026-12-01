import { NextResponse as res } from 'next/server'
import Client from "@/lib/db/models/Client";
import User from "@/lib/db/models/User";
import Filter from '@/lib/db/models/Filter';
import MessageLog from '@/lib/db/models/MessageLog';
import db from "@/lib/db";
import { auth } from "@/auth";
import { latestFilterRecords, buildReminderRows } from '@/lib/queue/reminders';

// Without this, Next.js runs this GET once at build time and serves that frozen
// JSON until the next deploy - which is why the dashboard always showed stale data.
export const dynamic = "force-dynamic";
export const revalidate = 0;

const LIST_LIMIT = 15;   // rows per dashboard list; the Scheduler has the full picture
const DUE_SOON_DAYS = 30;

// Start of the current month in Kenyan time, as a UTC Date
function startOfKenyanMonth(now = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit" })
        .formatToParts(now).map((p) => [p.type, p.value]));
    return new Date(`${parts.year}-${parts.month}-01T00:00:00+03:00`);
}
const kenyanMonthKey = (date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit" }).format(date);

/**
 * Dashboard summary. Counts are per *filter* (u3/ro/pc/rc) or per *client*, using each
 * client's latest replacement round only - the same rules as the Scheduler and reminders.
 */
export async function GET(){
    try {
        const session = await auth();
        if(!session?.user){
            return res.json({ error: "Admin Login required" }, { status: 401 });
        }
        await db.connect();

        const now = new Date();
        const monthStart = startOfKenyanMonth(now);
        const [totalClients, inactiveClients, clientIdsWithFilters, admins, records, smsThisMonth] = await Promise.all([
            Client.countDocuments(),
            Client.countDocuments({ isActive: false }),
            Filter.distinct("clientId"),
            User.find({}).select("name image isSuperAdmin").sort({ isSuperAdmin: -1, name: 1 }).lean(),
            latestFilterRecords(),
            MessageLog.aggregate([
                { $match: { organisation: "rsw", createdAt: { $gte: monthStart } } },
                { $group: { _id: "$status", n: { $sum: 1 } } },
            ]),
        ]);
        const clientsWithoutFilters = await Client.countDocuments({ _id: { $nin: clientIdsWithFilters } });

        const clients = await Client.find({ _id: { $in: records.map((r) => r.clientId) } })
            .select("firstName lastName phoneNumber contactPerson isActive").lean();
        const clientsById = new Map(clients.map((c) => [String(c._id), c]));
        // Inactive clients and inactive purification systems aren't followed up, so they're left out of the to-do lists
        const rows = (await buildReminderRows(records, clientsById, { now }))
            .filter((r) => r.clientActive && r.systemActive && r.status !== "Replaced");

        const overdue = rows.filter((r) => r.status === "Past due")
            .sort((a, b) => b.daysUntil - a.daysUntil); // most recently expired first: the most actionable
        const dueSoon = rows.filter((r) => r.daysUntil >= 0 && r.daysUntil <= DUE_SOON_DAYS); // already soonest first
        const thisMonth = kenyanMonthKey(now);
        const dueThisMonth = rows.filter((r) => kenyanMonthKey(new Date(r.dueDate)) === thisMonth);
        const sms = Object.fromEntries(smsThisMonth.map((s) => [s._id, s.n]));

        const data = {
            stats: {
                totalClients,
                inactiveClients,
                clientsWithoutFilters,
                overdueFilters: overdue.length,
                overdueClients: new Set(overdue.map((r) => r.clientId)).size,
                dueThisMonth: dueThisMonth.length,
                dueSoon: dueSoon.length,
                smsSentThisMonth: sms.Sent || 0,
                smsFailedThisMonth: sms.Failed || 0,
            },
            dueSoon: dueSoon.slice(0, LIST_LIMIT),
            overdue: overdue.slice(0, LIST_LIMIT),
            admins: admins.map((a) => ({ _id: String(a._id), name: a.name, image: a.image || null, isSuperAdmin: !!a.isSuperAdmin })),
            generatedAt: now.toISOString(),
        };
        // no-store: neither the browser nor Vercel's CDN may keep a copy
        return res.json({message:"Success",payload:data},{headers:{"Cache-Control":"no-store, max-age=0"}});
    } catch (error) {
        console.error("Dashboard data failed:", error);
        return res.json({ status: 500, error: "Could not load the dashboard. Please refresh." }, { status: 500 });
    }
}
