// Reading site visits from the database, for the server actions and the client page.
import Visit from "@/lib/db/models/Visit";
import "@/lib/db/models/Client";
import "@/lib/db/models/PurificationSystem";
import "@/lib/db/models/SystemType";
import "@/lib/db/models/Technician";
import { reminderRecipient, labelOfSystem } from "@/lib/queue/reminders";
import { todayKey } from "@/lib/utils/schedule";
import { placeOf } from "@/lib/utils/areas";

function serializeVisit(v) {
    const client = v.clientId, system = v.systemId;
    const recipient = client ? reminderRecipient(system, client) : null;
    return {
        _id: String(v._id),
        clientId: client ? String(client._id) : null,
        clientName: client ? `${(client.firstName || "").trim()} ${(client.lastName || "").trim()}`.trim() : "Deleted client",
        systemId: system ? String(system._id) : null,
        place: system ? labelOfSystem(system) : "",
        address: system ? placeOf(system) : "",
        area: system?.area || "",
        // The person the visit is arranged with: the system's onsite contact
        contactName: recipient && recipient.kind !== "primary" ? recipient.name : null,
        phoneNumber: recipient?.phoneNumber || "",
        day: v.day,
        time: v.time,
        purpose: v.purpose,
        team: (v.team || []).map((t) => ({ _id: String(t._id), name: t.name })),
        notes: v.notes || "",
        status: v.status,
        sms: v.sms?.status ? { status: v.sms.status, error: v.sms.error || "", day: v.sms.day, time: v.sms.time } : null,
        bookedBy: v.bookedBy?.name || "",
        done: v.status === "Done" && v.done?.at ? { at: v.done.at.toISOString(), by: v.done.by || "", byTeam: !!v.done.technicianId, technicianId: v.done.technicianId ? String(v.done.technicianId) : null, note: v.done.note || "" } : null,
        trip: v.trip?.id ? { id: String(v.trip.id), stop: v.trip.stop, of: v.trip.of } : null,
    };
}

/** Visits matching a query, earliest first, ready for the browser */
export async function findVisits(query, { newestFirst = false, limit = 0 } = {}) {
    const order = newestFirst ? -1 : 1;
    const visits = await Visit.find(query).sort({ day: order, time: order }).limit(limit)
        .populate("clientId", "firstName lastName phoneNumber contactPerson")
        .populate({ path: "systemId", populate: { path: "systemTypeId", select: "name" } })
        .populate("team", "name")
        .lean();
    return visits.map(serializeVisit);
}

/** The next booked visit per purification system (or per client, for visits without one): { [id]: { day, time } } */
export async function upcomingVisits() {
    const visits = await Visit.find({ status: "Booked", day: { $gte: todayKey() } }).sort({ day: 1, time: 1 }).select("clientId systemId day time").lean();
    const next = {};
    for (const v of visits) next[String(v.systemId || v.clientId)] ??= { day: v.day, time: v.time };
    return next;
}
