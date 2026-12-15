'use server'
// The Scheduler's Trips tab: purification systems with filters overdue or due soon, grouped by area,
// so the office can visit neighbours on one trip (booked with bookTrip in actions/visits.js).
import db from "@/lib/db";
import { auth } from "@/auth";
import Client from "@/lib/db/models/Client";
import { upcomingVisits } from "@/lib/visits/server";
import { latestFilterRecords, buildReminderRows, systemsByClient, withoutInactiveSystems } from "@/lib/queue/reminders";
import { areaName, placeOf } from "@/lib/utils/areas";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const NO_AREA = "No area yet"; // the group of systems without an area (its key too)
// Systems more than this many days late are usually clients who stopped, or rounds never recorded:
// they are left out unless asked for, so this week's work isn't buried under them
const LONG_OVERDUE_DAYS = 90;

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

/**
 * weeks: how far ahead to look (1-8). Overdue filters are included, those over LONG_OVERDUE_DAYS late only with longOverdue.
 * Returns { status, groups: [{ key, area, county, systems: [{ systemId, clientId, clientName, typeName, place,
 *   phoneNumber, due (days until the first filter, negative = overdue), filters: [{ label, daysUntil }], booked }] }] }
 * Areas with the most systems come first; systems without an area are last. hiddenLongOverdue: how many were left out.
 */
export async function getTripPlanner({ weeks = 2, longOverdue = false } = {}) {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, groups: [] };
        const horizon = Math.min(Math.max(parseInt(weeks, 10) || 2, 1), 8) * 7;
        await db.connect();

        const latest = await latestFilterRecords();
        const systemsMap = await systemsByClient(latest.map((r) => String(r.clientId)));
        const records = await withoutInactiveSystems(latest, systemsMap);
        const ids = [...new Set(records.map((r) => String(r.clientId)))];
        const clientsById = new Map((await Client.find({ _id: { $in: ids } }).select("firstName lastName phoneNumber contactPerson isActive").lean()).map((c) => [String(c._id), c]));
        const [rows, booked] = await Promise.all([
            buildReminderRows(records, clientsById, {
                systemsMap,
                include: (row) => clientsById.has(row.clientId) && row.clientActive && !!row.systemId && row.status !== "Replaced" && row.daysUntil <= horizon,
            }),
            upcomingVisits(),
        ]);

        const systemById = new Map([...systemsMap.values()].flat().map((s) => [String(s._id), s]));
        const bySystem = new Map();
        for (const row of rows) {
            const s = systemById.get(row.systemId);
            if (!s) continue;
            if (!bySystem.has(row.systemId)) {
                bySystem.set(row.systemId, {
                    systemId: row.systemId,
                    clientId: row.clientId,
                    clientName: row.clientName,
                    typeName: s.systemTypeId?.name || null,
                    place: placeOf(s),
                    area: s.area || "",
                    county: s.county || "",
                    phoneNumber: row.phoneNumber,
                    filters: [],
                    booked: booked[row.systemId] || null,
                });
            }
            bySystem.get(row.systemId).filters.push({ label: row.label, daysUntil: row.daysUntil });
        }

        const groups = new Map();
        let hiddenLongOverdue = 0;
        for (const sys of bySystem.values()) {
            sys.filters.sort((a, b) => a.daysUntil - b.daysUntil);
            sys.due = sys.filters[0].daysUntil;
            // A booked one stays, so the office can see it is taken care of
            if (!longOverdue && !sys.booked && sys.due < -LONG_OVERDUE_DAYS) { hiddenLongOverdue++; continue; }
            const key = sys.area ? `${sys.county}|${sys.area}` : NO_AREA;
            if (!groups.has(key)) groups.set(key, { key, area: sys.area ? areaName(sys.area) : NO_AREA, county: sys.area ? sys.county : "", systems: [] });
            groups.get(key).systems.push(sys);
            delete sys.area;
        }
        const list = [...groups.values()];
        for (const g of list) g.systems.sort((a, b) => a.due - b.due || a.clientName.localeCompare(b.clientName));
        const open = (g) => g.systems.filter((s) => !s.booked).length;
        list.sort((a, b) => (a.key === NO_AREA) - (b.key === NO_AREA) || open(b) - open(a) || a.area.localeCompare(b.area));
        return { status: 200, groups: list, weeks: horizon / 7, hiddenLongOverdue, longOverdueDays: LONG_OVERDUE_DAYS };
    } catch (error) {
        return { status: 500, error: error.message, groups: [] };
    }
}
