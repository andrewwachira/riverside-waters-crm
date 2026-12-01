// Filter replacement reminders: which filters need one, sending them, and tracking
// what was sent. Used by the daily cron, the Scheduler's past-due catch-up, the client
// profile and the Scheduler table.
//
// Two reminders per filter (u3/ro/pc/rc) and per due date:
//   dueSoon - about 30 days before the replacement date
//   pastDue - 3 days after the replacement date (catch-up mode: any time after it)
// A client is reminded at most once per kind for the same filter and due date.
import Filter from '@/lib/db/models/Filter';
// Registered here because rounds are loaded with .populate('clientId'): on a fresh serverless
// instance (the cron) nothing else may have loaded the Client model, and populate then fails
import '@/lib/db/models/Client';
import { latestRoundOf, ROUND_DATE_EXPR } from '@/lib/utils/filterRounds';
import Notification from '@/lib/db/models/Notification';
import { sendEmail } from '@/lib/utils/notificationService';
import { sendAndLog, getSystemTemplateBody, renderTemplate, clientVars, filterLabel, describeFilters } from '@/lib/utils/messaging';
import { REMINDER_TEMPLATE_KEY, PAST_DUE_TEMPLATE_KEY } from '@/lib/utils/messageTemplates';

export const FILTER_TYPES = ['u3', 'ro', 'pc', 'rc'];
const DAY_MS = 24 * 60 * 60 * 1000;

// Due-soon reminders go out when the due date is within ±2 days of one month ahead
export const DUE_SOON_WINDOW_DAYS = 2;
// Past-due reminders go out from 3 days after the due date; the window runs to day 9
// so a missed cron day or two doesn't skip it
export const PAST_DUE_AFTER_DAYS = 3;
export const PAST_DUE_LAST_DAY = 9;

const ADMIN_EMAIL = "riversidewaterlimited@gmail.com";

export const REMINDER_KINDS = {
    dueSoon: { notificationType: 'FilterDueReminder', templateKey: REMINDER_TEMPLATE_KEY, logType: 'Reminder', label: 'Due-soon reminder' },
    pastDue: { notificationType: 'FilterPastDue', templateKey: PAST_DUE_TEMPLATE_KEY, logType: 'PastDue', label: 'Past-due reminder' },
};

export function startOfDay(date = new Date()) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
}

const statusOf = (filter, name) => (filter.status || []).find((s) => s.filterName === name)?.status;
const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime();

/**
 * Filter types on this record that qualify for a reminder of `kind` today.
 * catchUp (pastDue only): any filter whose date has passed, however long ago.
 */
export function eligibleTypes(filter, kind, { catchUp = false, now = new Date() } = {}) {
    const today = startOfDay(now);
    const monthAhead = startOfDay(now);
    monthAhead.setMonth(monthAhead.getMonth() + 1);

    return FILTER_TYPES.filter((name) => {
        const raw = filter[`${name}_ChangeDate`];
        if (!raw) return false;
        const due = startOfDay(raw);
        const status = statusOf(filter, name);
        if (kind === 'dueSoon') {
            return status === 'Active' && Math.abs(due - monthAhead) <= DUE_SOON_WINDOW_DAYS * DAY_MS;
        }
        // pastDue: not replaced yet, and the date has passed
        if (status !== 'Active' && status !== 'Past Due') return false;
        const daysLate = Math.round((today - due) / DAY_MS);
        return catchUp ? daysLate >= 1 : daysLate >= PAST_DUE_AFTER_DAYS && daysLate <= PAST_DUE_LAST_DAY;
    }).map((name) => ({ filterName: name, friendlyName: filterLabel(name), dueDate: filter[`${name}_ChangeDate`] }));
}

/** Filter names this client was already reminded about (this kind, same due date). */
async function alreadyReminded(clientId, kind, items) {
    const { notificationType } = REMINDER_KINDS[kind];
    const previous = await Notification.find({
        clientId,
        notificationType,
        'filtersIncluded.filterName': { $in: items.map((i) => i.filterName) },
    }).select('filtersIncluded').lean();
    const done = new Set();
    for (const n of previous) {
        for (const f of n.filtersIncluded || []) {
            const item = items.find((i) => i.filterName === f.filterName);
            if (item && sameDay(item.dueDate, f.dueDate)) done.add(f.filterName);
        }
    }
    return done;
}

/**
 * Only each client's latest replacement round counts (latest by change date, not by when it was
 * saved: older paperwork can be entered after newer rounds).
 */
async function isLatestRound(filter) {
    const clientId = filter.clientId?._id ?? filter.clientId;
    const rounds = await Filter.find({ clientId }).select('_id changedOn createdAt changeCycle').lean();
    return String(latestRoundOf(rounds)?._id) === String(filter._id);
}

/**
 * Sends the reminder of `kind` for one filter record (its clientId populated), if one is due.
 * Never sends twice for the same filter and due date. Returns
 *   { sent: true, notificationId } | { skipped: true, reason } | { failed: true, error, notificationId }
 */
export async function sendFilterReminder({ filter, kind, catchUp = false, sentBy }) {
    const K = REMINDER_KINDS[kind];
    const client = filter.clientId;
    if (!client?._id) return { skipped: true, reason: 'Client not found' };
    if (client.isActive === false) return { skipped: true, reason: 'Client account is inactive' };
    if (!client.phoneNumber) return { skipped: true, reason: 'No client phone number' };
    if (!(await isLatestRound(filter))) return { skipped: true, reason: 'Superseded by a newer replacement round' };

    const candidates = eligibleTypes(filter, kind, { catchUp });
    if (!candidates.length) return { skipped: true, reason: `No filters need a ${K.label.toLowerCase()} today` };
    const done = await alreadyReminded(client._id, kind, candidates);
    const items = candidates.filter((c) => !done.has(c.filterName));
    if (!items.length) return { skipped: true, reason: `${K.label} already sent` };

    const filtersText = describeFilters(items);
    const vars = { ...clientVars(client), filters: filtersText };
    const message = renderTemplate(await getSystemTemplateBody(K.templateKey), vars);

    // Recorded first, so a crash after sending can never lead to a second text
    const notification = await new Notification({
        clientId: client._id,
        filterId: filter._id,
        type: 'SMS',
        channel: client.phoneNumber,
        message,
        status: 'Pending',
        notificationType: K.notificationType,
        filtersIncluded: items,
    }).save();

    const outcome = await sendAndLog({
        recipients: [{ clientId: client._id, firstName: client.firstName, lastName: client.lastName, phoneNumber: client.phoneNumber }],
        message,
        type: K.logType,
        sentBy,
        notificationId: notification._id,
    });
    const logged = outcome.results[0] || {};

    if (outcome.sent > 0) {
        notification.status = 'Sent';
        notification.responseData = logged.gatewayResponse ?? null;
        notification.sentAt = new Date();
        await notification.save();
    } else {
        notification.status = 'Failed';
        notification.responseData = { error: logged.error, gateway: logged.gatewayResponse ?? null };
        notification.retryCount += 1;
        notification.nextRetryAt = new Date(Date.now() + 4 * 60 * 60 * 1000); // retried by a later cron run
        await notification.save();
        return { failed: true, error: logged.error, notificationId: notification._id };
    }

    // Admin copy by email: best-effort, never retried (retrying would re-text the client)
    try {
        const verb = kind === 'pastDue' ? 'have passed their replacement date' : 'will need replacement in about one month';
        await sendEmail(ADMIN_EMAIL, `${K.label}: ${vars.fullName}`,
            `Dear Admin, the following filters belonging to ${vars.fullName} ${verb}: ${filtersText}. The client has been sent an SMS.`);
    } catch (error) {
        console.error(`Failed to send admin email for filter ${filter._id}:`, error.message);
    }
    return { sent: true, notificationId: notification._id };
}

/**
 * Reminder history for filter records, keyed `${clientId}:${filterName}:${kind}`, holding the
 * newest reminder for the record's *current* due date: { status, sentAt, createdAt, error }.
 */
export async function reminderStatusFor(filters) {
    const clientIds = [...new Set(filters.map((f) => String(f.clientId?._id ?? f.clientId)))];
    if (!clientIds.length) return new Map();
    const notes = await Notification.find({
        clientId: { $in: clientIds },
        notificationType: { $in: Object.values(REMINDER_KINDS).map((k) => k.notificationType) },
    }).sort({ createdAt: 1 }).select('clientId notificationType filtersIncluded status sentAt createdAt responseData').lean();

    const kindOf = Object.fromEntries(Object.entries(REMINDER_KINDS).map(([k, v]) => [v.notificationType, k]));
    const dueDates = new Map(); // `${clientId}:${filterName}` -> current due date
    for (const f of filters) {
        for (const name of FILTER_TYPES) dueDates.set(`${f.clientId?._id ?? f.clientId}:${name}`, f[`${name}_ChangeDate`]);
    }
    const result = new Map();
    for (const n of notes) {
        for (const item of n.filtersIncluded || []) {
            const base = `${n.clientId}:${item.filterName}`;
            const due = dueDates.get(base);
            if (!due || !sameDay(due, item.dueDate)) continue; // a reminder for an older due date
            result.set(`${base}:${kindOf[n.notificationType]}`, {
                status: n.status,
                sentAt: n.sentAt ? new Date(n.sentAt).toISOString() : null,
                createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : null,
                error: n.status === 'Failed' ? (n.responseData?.error || null) : null,
            });
        }
    }
    return result;
}

const reminderState = (entry) =>
    entry ? { state: { Sent: 'sent', Failed: 'failed', Pending: 'pending' }[entry.status] || 'pending', at: entry.sentAt || entry.createdAt, error: entry.error } : null;

/**
 * One row per filter (u3/ro/pc/rc) of each record, with its reminder history, for the
 * Scheduler table and the client profile. `include(row)` can drop rows (e.g. other months).
 *
 * Reminder states: sent | failed | pending | notSent (its moment has passed, nothing went out)
 *                  | notYet (too early) | na (not applicable)
 */
export async function buildReminderRows(records, clientsById, { include = () => true, now = new Date() } = {}) {
    const statusMap = await reminderStatusFor(records);
    const today = startOfDay(now);
    const rows = [];
    for (const rec of records) {
        const clientId = String(rec.clientId?._id ?? rec.clientId);
        const client = clientsById.get(clientId);
        for (const name of FILTER_TYPES) {
            const raw = rec[`${name}_ChangeDate`];
            if (!raw) continue;
            const due = startOfDay(raw);
            const daysUntil = Math.round((due - today) / DAY_MS);
            const filterStatus = statusOf(rec, name) || 'Active';
            const replaced = filterStatus === 'Replaced';
            const row = {
                key: `${rec._id}:${name}`,
                filterId: String(rec._id),
                clientId,
                clientName: client ? `${(client.firstName || '').trim()} ${(client.lastName || '').trim()}`.trim() : 'Unknown client',
                phoneNumber: client?.phoneNumber || '',
                clientActive: client?.isActive !== false,
                filterName: name,
                label: filterLabel(name),
                dueDate: new Date(raw).toISOString(),
                daysUntil,
                status: replaced ? 'Replaced' : daysUntil < 0 ? 'Past due' : daysUntil === 0 ? 'Due today' : 'Upcoming',
            };
            if (!include(row)) continue;

            const dueSoon = statusMap.get(`${clientId}:${name}:dueSoon`);
            const pastDue = statusMap.get(`${clientId}:${name}:pastDue`);
            row.dueSoon = reminderState(dueSoon)
                || { state: daysUntil > 30 + DUE_SOON_WINDOW_DAYS ? 'notYet' : 'notSent' };
            row.pastDue = reminderState(pastDue)
                || { state: replaced ? 'na' : daysUntil > -PAST_DUE_AFTER_DAYS ? 'notYet' : 'notSent' };
            rows.push(row);
        }
    }
    return rows.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate) || a.clientName.localeCompare(b.clientName));
}

/** Each client's newest filter record (one replacement round per client). */
export async function latestFilterRecords(match = {}) {
    return Filter.aggregate([
        { $match: match },
        // Latest by change date (older rounds can be entered later); see filterRounds.js
        { $addFields: { _roundDate: ROUND_DATE_EXPR } },
        { $sort: { _roundDate: -1, createdAt: -1 } },
        { $group: { _id: '$clientId', doc: { $first: '$$ROOT' } } },
        { $replaceRoot: { newRoot: '$doc' } },
        { $unset: '_roundDate' },
    ]);
}
