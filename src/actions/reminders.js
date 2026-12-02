'use server'
// Server actions for filter reminders: the Scheduler's month table and the one-off
// past-due catch-up. Each action checks the session itself (server actions can be
// called from any page URL).
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import Client from "@/lib/db/models/Client";
import Filter from "@/lib/db/models/Filter";
import AdminActivity from "@/lib/db/models/AdminActivity";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { latestFilterRecords, buildReminderRows, eligibleTypes, sendFilterReminder, sendAdminDigest, startOfDay, FILTER_TYPES, systemsByClient, withoutInactiveSystems } from "@/lib/queue/reminders";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const DAY_MS = 24 * 60 * 60 * 1000;
// Kept small so each call finishes well within a serverless time limit; the page sends in batches
const CATCH_UP_BATCH = 5;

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
        const rows = await buildReminderRows(records, clientsById, { include: inMonth, systemsMap });
        return { status: 200, rows };
    } catch (error) {
        return { status: 500, error: error.message, rows: [] };
    }
};

/**
 * Filters that are past due right now and haven't had a past-due reminder yet,
 * grouped per client record. Inactive clients are left out.
 */
export const getPastDueCandidates = async () => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, candidates: [] };
        await db.connect();
        const today = startOfDay();
        const latest = await latestFilterRecords({
            $or: FILTER_TYPES.map((name) => ({
                [`${name}_ChangeDate`]: { $lt: today },
                status: { $elemMatch: { filterName: name, status: { $in: ["Active", "Past Due"] } } },
            })),
        });
        // Inactive purification systems get no reminders
        const systemsMap = await systemsByClient(latest.map((r) => String(r.clientId)));
        const records = await withoutInactiveSystems(latest, systemsMap);
        const clientsById = await clientsFor(records);
        // One row per filter with its reminder history, recipient and system (see reminders.js)
        const rows = await buildReminderRows(records, clientsById, { systemsMap });
        const rowsByRecord = new Map();
        for (const row of rows) {
            if (!rowsByRecord.has(row.filterId)) rowsByRecord.set(row.filterId, []);
            rowsByRecord.get(row.filterId).push(row);
        }

        const candidates = [];
        for (const rec of records) {
            const clientId = String(rec.clientId);
            const client = clientsById.get(clientId);
            if (!client || client.isActive === false) continue;
            const recRows = rowsByRecord.get(String(rec._id)) || [];
            const alreadySent = new Set(recRows.filter((r) => ["sent", "failed", "pending"].includes(r.pastDue?.state)).map((r) => r.filterName));
            const filters = eligibleTypes(rec, "pastDue", { catchUp: true })
                .filter((f) => !alreadySent.has(f.filterName))
                .map((f) => ({
                    filterName: f.filterName,
                    label: f.friendlyName,
                    dueDate: new Date(f.dueDate).toISOString(),
                    daysOverdue: Math.round((today - startOfDay(f.dueDate)) / DAY_MS),
                }));
            if (!filters.length) continue;
            const first = recRows[0] || {};
            const phone = first.phoneNumber || client.phoneNumber;
            candidates.push({
                filterId: String(rec._id),
                clientId,
                clientName: `${(client.firstName || "").trim()} ${(client.lastName || "").trim()}`.trim(),
                systemLabel: first.systemLabel || null,
                recipientName: first.recipientName || null,
                phoneNumber: phone,
                phoneValid: !!normalizeKenyanPhone(phone),
                filters,
                mostDaysOverdue: Math.max(...filters.map((f) => f.daysOverdue)),
            });
        }
        candidates.sort((a, b) => a.mostDaysOverdue - b.mostDaysOverdue || a.clientName.localeCompare(b.clientName));
        return { status: 200, candidates };
    } catch (error) {
        return { status: 500, error: error.message, candidates: [] };
    }
};

/**
 * Sends the past-due reminder for up to 5 filter records (the page calls this repeatedly
 * for larger selections). Clients already reminded are skipped, never texted twice.
 */
export const sendPastDueCatchUp = async ({ filterIds }) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const ids = [...new Set((Array.isArray(filterIds) ? filterIds : []).map(String))]
            .filter((id) => mongoose.Types.ObjectId.isValid(id));
        if (!ids.length) return { status: 422, error: "Nothing selected." };
        if (ids.length > CATCH_UP_BATCH) return { status: 422, error: `Send at most ${CATCH_UP_BATCH} at a time.` };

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
                activity: { admin: admin.name, adminId: admin._id, action: `Sent ${sent} past-due reminder(s) from the Scheduler catch-up` },
                date: Date.now(),
            }).save();
        }
        return { status: 200, results };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};
