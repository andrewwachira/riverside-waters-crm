'use server'
// Server actions for filter reminders: the Scheduler's month table and its
// Overdue tab. Each action checks the session itself (server actions can be
// called from any page URL).
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import Client from "@/lib/db/models/Client";
import Filter from "@/lib/db/models/Filter";
import AdminActivity from "@/lib/db/models/AdminActivity";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { findVisits, upcomingVisits } from "@/lib/visits/server";
import { clientVars } from "@/lib/utils/messaging";
import { dayKey, todayKey } from "@/lib/utils/schedule";
import { latestFilterRecords, buildReminderRows, eligibleTypes, sendFilterReminder, sendAdminDigest, FILTER_TYPES, systemsByClient, withoutInactiveSystems } from "@/lib/queue/reminders";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const DAY_MS = 24 * 60 * 60 * 1000;
// Kept small so each call finishes well within a serverless time limit; the page sends in batches
const SEND_BATCH = 5;

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

async function clientsFor(records) {
    const ids = [...new Set(records.map((r) => String(r.clientId)))];
    // contactPerson: a system's onsite contact can be the client's secondary contact
    const clients = await Client.find({ _id: { $in: ids } }).select("firstName lastName phoneNumber contactPerson isActive").lean();
    return new Map(clients.map((c) => [String(c._id), c]));
}

/**
 * Every filter due in the given month (latest replacement round per client), with whether
 * the client got the due-soon reminder and, once expired, the past-due reminder.
 * Also the month's site visits, and the next booked visit of each system (`booked`).
 * month: 0-11
 */
export const getScheduleForMonth = async ({ year, month }) => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, rows: [] };
        const y = parseInt(year, 10), m = parseInt(month, 10);
        if (!(y > 2000) || !(m >= 0 && m <= 11)) return { status: 422, error: "Invalid month.", rows: [] };
        // A little margin either side of the month so timezone differences can't drop a day
        const from = new Date(Date.UTC(y, m, 1) - DAY_MS);
        const to = new Date(Date.UTC(y, m + 1, 1) + DAY_MS);

        await db.connect();
        const latest = await latestFilterRecords({
            $or: FILTER_TYPES.map((name) => ({ [`${name}_ChangeDate`]: { $gte: from, $lt: to } })),
        });
        // Inactive purification systems get no reminders, so they are left out
        const systemsMap = await systemsByClient(latest.map((r) => String(r.clientId)));
        const records = await withoutInactiveSystems(latest, systemsMap);
        const clientsById = await clientsFor(records);
        const inMonth = (row) => {
            const d = new Date(new Date(row.dueDate).toLocaleString("en-US", { timeZone: "Africa/Nairobi" }));
            return d.getFullYear() === y && d.getMonth() === m;
        };
        const monthText = String(m + 1).padStart(2, "0");
        const [rows, visits, booked] = await Promise.all([
            buildReminderRows(records, clientsById, { include: inMonth, systemsMap }),
            findVisits({ day: { $gte: `${y}-${monthText}-01`, $lte: `${y}-${monthText}-31` }, status: { $ne: "Cancelled" } }),
            upcomingVisits(),
        ]);
        return { status: 200, rows, visits, booked };
    } catch (error) {
        return { status: 500, error: error.message, rows: [] };
    }
};

/**
 * Every active system whose latest replacement round has a filter past its date and not replaced,
 * most recently expired first. `filters` are the expired ones (newest first) with their past-due SMS;
 * `waiting` are those of them that haven't had one. Inactive clients and systems are left out.
 */
export const getOverdueSystems = async () => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, systems: [] };
        await db.connect();
        // The latest round is found first and checked afterwards, so an older round can never stand in for it
        const expired = (await latestFilterRecords()).filter((r) => eligibleTypes(r, "pastDue", { catchUp: true }).length);
        const systemsMap = await systemsByClient(expired.map((r) => String(r.clientId)));
        const records = await withoutInactiveSystems(expired, systemsMap);
        const clientsById = await clientsFor(records);
        // Days are counted in Kenyan time, like the calendar
        const today = Date.parse(todayKey());
        const daysOverdue = (date) => Math.round((today - Date.parse(dayKey(date))) / DAY_MS);
        const booked = await upcomingVisits();
        const rows = await buildReminderRows(records, clientsById, {
            systemsMap,
            include: (row) => clientsById.has(row.clientId) && row.clientActive && row.status !== "Replaced" && daysOverdue(row.dueDate) >= 1,
        });

        const systemById = new Map([...systemsMap.values()].flat().map((s) => [String(s._id), s]));
        const byRecord = new Map();
        for (const row of rows) {
            if (!byRecord.has(row.filterId)) {
                const sys = systemById.get(String(row.systemId));
                byRecord.set(row.filterId, {
                    filterId: row.filterId,
                    clientId: row.clientId,
                    clientName: row.clientName,
                    systemId: row.systemId,
                    systemLabel: row.systemLabel,
                    place: row.systemLabel || row.location,
                    county: sys?.area ? sys.county || "" : "", // for grouping by area ("" = no area yet)
                    area: sys?.area || "",
                    recipientName: row.recipientName,
                    smsName: clientVars({ firstName: row.recipientFirstName, lastName: row.recipientLastName }), // {firstName} etc. in the SMS
                    phoneNumber: row.phoneNumber,
                    phoneValid: !!normalizeKenyanPhone(row.phoneNumber),
                    visit: booked[row.systemId] || booked[row.clientId] || null, // the next booked visit
                    filters: [],
                });
            }
            byRecord.get(row.filterId).filters.push({
                filterName: row.filterName, label: row.label, dueDate: row.dueDate, daysOverdue: daysOverdue(row.dueDate), pastDue: row.pastDue,
            });
        }
        const systems = [...byRecord.values()];
        for (const s of systems) {
            s.filters.sort((x, y) => x.daysOverdue - y.daysOverdue);
            s.waiting = s.filters.filter((f) => !["sent", "failed", "pending"].includes(f.pastDue.state));
        }
        systems.sort((x, y) => x.filters[0].daysOverdue - y.filters[0].daysOverdue || x.clientName.localeCompare(y.clientName));
        return { status: 200, systems };
    } catch (error) {
        return { status: 500, error: error.message, systems: [] };
    }
};

/**
 * Sends the past-due reminder for up to 5 filter records (the page calls this repeatedly
 * for larger selections). Clients already reminded are skipped, never texted twice.
 */
export const sendPastDueReminders = async ({ filterIds }) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const ids = [...new Set((Array.isArray(filterIds) ? filterIds : []).map(String))]
            .filter((id) => mongoose.Types.ObjectId.isValid(id));
        if (!ids.length) return { status: 422, error: "Nothing selected." };
        if (ids.length > SEND_BATCH) return { status: 422, error: `Send at most ${SEND_BATCH} at a time.` };

        await db.connect();
        const results = [];
        const adminNotes = [];
        for (const id of ids) {
            const filter = await Filter.findById(id).populate("clientId");
            if (!filter) { results.push({ filterId: id, skipped: true, reason: "Filter record not found" }); continue; }
            const { adminNote, ...r } = await sendFilterReminder({ filter, kind: "pastDue", catchUp: true, sentBy: { adminId: admin._id, name: admin.name } });
            if (adminNote) adminNotes.push(adminNote);
            results.push({ filterId: id, ...r, notificationId: r.notificationId ? String(r.notificationId) : undefined });
        }
        await sendAdminDigest(adminNotes);
        const sent = results.filter((r) => r.sent).length;
        if (sent) {
            await new AdminActivity({
                name: "PAST-DUE REMINDERS",
                activity: { admin: admin.name, adminId: admin._id, action: `Sent ${sent} past-due reminder(s) from the Scheduler` },
                date: Date.now(),
            }).save();
        }
        return { status: 200, results };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};
