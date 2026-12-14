// Keeps the Google calendar like the Scheduler: site visits and filter due dates, from the app to Google only.
// Every event's id comes from its visit or system and day, so nothing about Google is stored with them and
// a run can always be repeated. A changed visit is sent straight away (syncVisit); everything else, and
// anything that failed, is put right by syncCalendar, which runs every hour from /api/queue-processor.
import crypto from "crypto";
import Client from "@/lib/db/models/Client";
import System from "@/lib/db/models/System";
import { findVisits } from "@/lib/visits/server";
import { buildReminderRows, latestFilterRecords, systemsByClient, withoutInactiveSystems } from "@/lib/queue/reminders";
import { dayKey, entriesByDay, todayKey } from "@/lib/utils/schedule";
import { siteUrl } from "@/lib/utils/siteUrl";
import { calendarConfigured, deleteEvent, listEvents, putEvent } from "./google";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_BACK = 31, DAYS_AHEAD = 366; // older events stay in Google as they are
const VISIT_MINUTES = 60;               // visits have no end time in the app
const WORKERS = 2, MAX_ERRORS = 5;     // more at once only makes Google ask for a pause sooner
const FIRST_PAUSE_MS = 1000, LONGEST_PAUSE_MS = 8000;
const GREEN = "10", BLUE = "9";         // Google's event colours
const OWN = { app: "riverside-cms" };   // marks the events this app made

const addDays = (key, days) => new Date(Date.parse(key) + days * DAY_MS).toISOString().slice(0, 10);
const lines = (...list) => list.filter(Boolean).join("\n");
const clientLink = (clientId, systemId) => {
    const site = siteUrl();
    return site && clientId ? `${site}/dashboard/clients/${clientId}${systemId ? `?system=${systemId}` : ""}` : "";
};

// Adds the app's mark and a fingerprint of the contents, to tell later whether the event is still right
const sealed = (event) => ({
    ...event,
    extendedProperties: { private: { ...OWN, hash: crypto.createHash("sha1").update(JSON.stringify(event)).digest("hex") } },
});

// Google only takes the letters a-v and digits in ids; database ids are hexadecimal
const visitEventId = (id) => `visit${id}`;

function visitEvent(v) {
    const start = new Date(`${v.day}T${v.time}:00+03:00`);
    const at = (date) => ({ dateTime: date.toISOString(), timeZone: "Africa/Nairobi" });
    return sealed({
        id: visitEventId(v._id),
        summary: `${v.status === "Done" ? "Done: " : ""}${v.purpose}, ${v.clientName}`,
        location: v.address,
        description: lines(
            v.place,
            `Going: ${v.team.map((t) => t.name).join(", ") || "nobody chosen yet"}`,
            v.phoneNumber && `Contact: ${v.contactName || v.clientName}, +${v.phoneNumber}`,
            v.notes && `Notes: ${v.notes}`,
            clientLink(v.clientId, v.systemId),
        ),
        start: at(start),
        end: at(new Date(start.getTime() + VISIT_MINUTES * 60000)),
        colorId: GREEN,
    });
}

function dueEvent(e) {
    return sealed({
        id: `due${e.systemId || e.clientId}${e.day.replaceAll("-", "")}`,
        summary: `Filter due, ${e.clientName}`,
        location: e.filters[0].location || "",
        description: lines(
            e.filters.map((f) => f.label).join(", "),
            e.place,
            e.phoneNumber && `Contact: ${e.recipientName || e.clientName}, +${e.phoneNumber}`,
            clientLink(e.clientId, e.systemId),
        ),
        start: { date: e.day },
        end: { date: addDays(e.day, 1) },
        transparency: "transparent", // a reminder, not a busy time
        colorId: BLUE,
    });
}

async function dueEvents(from, to) {
    const latest = await latestFilterRecords();
    const systemsMap = await systemsByClient(latest.map((r) => String(r.clientId)));
    const records = await withoutInactiveSystems(latest, systemsMap);
    const clients = await Client.find({ _id: { $in: records.map((r) => r.clientId) } }).select("firstName lastName phoneNumber contactPerson isActive").lean();
    const clientsById = new Map(clients.map((c) => [String(c._id), c]));
    const rows = await buildReminderRows(records, clientsById, {
        systemsMap,
        include: (row) => { const day = dayKey(row.dueDate); return clientsById.has(row.clientId) && day >= from && day <= to; },
    });
    return [...entriesByDay(rows).values()].flat().sort((a, b) => a.day.localeCompare(b.day)).map(dueEvent);
}

const startOf = (event) => event.start?.date || Date.parse(event.start?.dateTime);
const upToDate = (there, wanted) => there.extendedProperties?.private?.hash === wanted.extendedProperties.private.hash
    && there.summary === wanted.summary && startOf(there) === startOf(wanted); // also puts back events moved in Google

/**
 * Makes the calendar match the app, for as long as budgetMs allows; what is left follows on the next run.
 * Returns { total, changed, left, error } and records it for Settings. Never throws.
 */
export async function syncCalendar({ budgetMs }) {
    if (!calendarConfigured()) return { off: true };
    const deadline = Date.now() + budgetMs;
    const result = { total: 0, changed: 0, left: 0, error: null };
    try {
        const from = addDays(todayKey(), -DAYS_BACK), to = addDays(todayKey(), DAYS_AHEAD);
        const [visits, due, there] = await Promise.all([
            findVisits({ day: { $gte: from, $lte: to }, status: { $ne: "Cancelled" } }),
            dueEvents(from, to),
            listEvents({ timeMin: `${from}T00:00:00+03:00`, timeMax: `${addDays(to, 1)}T00:00:00+03:00`, property: `app=${OWN.app}` }),
        ]);
        const wanted = new Map([...visits.map(visitEvent), ...due].map((e) => [e.id, e]));
        const existing = new Map(there.map((e) => [e.id, e]));
        result.total = wanted.size;

        const startDay = (e) => e.start?.date || dayKey(e.start?.dateTime);
        const jobs = [
            ...there.filter((e) => !wanted.has(e.id) && startDay(e) >= from).map((e) => () => deleteEvent(e.id)),
            ...[...wanted.values()].filter((e) => !existing.has(e.id) || !upToDate(existing.get(e.id), e)).map((e) => () => putEvent(e, existing.has(e.id))),
        ];
        // When Google asks for a pause everyone waits, twice as long each time in a row, and the event is sent again
        const count = jobs.length;
        let errors = 0, paused = false, pauseMs = FIRST_PAUSE_MS, resumeAt = 0;
        const worker = async () => {
            while (jobs.length && !paused && errors < MAX_ERRORS && Date.now() < deadline) {
                if (Date.now() < resumeAt) {
                    if (resumeAt >= deadline) { paused = true; return; }
                    await new Promise((resolve) => setTimeout(resolve, resumeAt - Date.now()));
                    continue;
                }
                const job = jobs.shift(), startedAt = Date.now();
                try {
                    await job();
                    result.changed++;
                    if (startedAt >= resumeAt) pauseMs = FIRST_PAUSE_MS;
                } catch (error) {
                    if (!error.rateLimited) { result.error = error.message; errors++; continue; }
                    jobs.unshift(job);
                    // Both workers can be refused by the same limit: that counts as one pause
                    if (startedAt >= resumeAt) {
                        resumeAt = Date.now() + pauseMs;
                        pauseMs = Math.min(pauseMs * 2, LONGEST_PAUSE_MS);
                    }
                }
            }
        };
        await Promise.all(Array.from({ length: WORKERS }, worker));
        result.left = count - result.changed;
        result.paused = paused;
    } catch (error) {
        console.error("Google Calendar sync failed:", error);
        result.error = error.message;
    }
    try {
        await System.updateOne({}, { $set: { calendarSync: { at: new Date(), total: result.total, left: result.left, error: result.error } } });
    } catch (error) {
        console.error("Could not record the Google Calendar sync:", error.message);
    }
    return result;
}

/** Sends one visit to Google after it was booked, changed, finished or cancelled. Never throws: the hourly run repeats it. */
export async function syncVisit(id) {
    if (!calendarConfigured()) return;
    try {
        const [visit] = await findVisits({ _id: id });
        if (!visit || visit.status === "Cancelled") await deleteEvent(visitEventId(id));
        else await putEvent(visitEvent(visit));
    } catch (error) {
        console.error(`Visit ${id} was not sent to Google Calendar (the hourly run will repeat it):`, error.message);
    }
}
