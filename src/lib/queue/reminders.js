// Filter replacement reminders: which filters need one, sending them, and tracking
// what was sent. Used by the daily cron, the Scheduler's Overdue tab, the client
// profile and the Scheduler table.
//
// Two reminders per filter (u3/ro/pc/rc) and per due date:
//   dueSoon - about 30 days before the replacement date
//   pastDue - 3 days after the replacement date (catch-up mode: any time after it)
// Filter rounds belong to a client's purification system. A filter is reminded at most once
// per kind for the same system and due date. Reminders go to each system's onsite contact (the
// primary contact unless another person was chosen; the primary contact also when the onsite
// contact has no usable phone). When a client has several systems, one SMS covers every system
// with the same onsite contact that has something due, and names each system's location.
// Inactive systems and inactive clients get no reminders.
import Filter from '@/lib/db/models/Filter';
// Registered here because rounds are loaded with .populate('clientId'): on a fresh serverless
// instance (the cron) nothing else may have loaded the Client model, and populate then fails
import '@/lib/db/models/Client';
import PurificationSystem from '@/lib/db/models/PurificationSystem';
import '@/lib/db/models/SystemType';
import { latestRoundOf, ROUND_DATE_EXPR } from '@/lib/utils/filterRounds';
import { systemLabel, resolveOnsiteContact } from '@/lib/utils/purificationSystems';
import { normalizeKenyanPhone } from '@/lib/utils/phone';
import Notification from '@/lib/db/models/Notification';
import { OFFICE_EMAIL, sendEmail } from '@/lib/utils/notificationService';
import { sendAndLog, getSystemTemplateBody, renderTemplate, clientVars, filterLabel, describeFilters } from '@/lib/utils/messaging';
import { REMINDER_TEMPLATE_KEY, PAST_DUE_TEMPLATE_KEY } from '@/lib/utils/messageTemplates';

export const FILTER_TYPES = ['u3', 'ro', 'pc', 'rc'];
const DAY_MS = 24 * 60 * 60 * 1000;
const ADMIN_DIGEST_TIMEOUT_MS = 5000;

// Due-soon reminders go out when the due date is within ±2 days of one month ahead
export const DUE_SOON_WINDOW_DAYS = 2;
// Past-due reminders go out from 3 days after the due date; the window runs to day 9
// so a missed cron day or two doesn't skip it
export const PAST_DUE_AFTER_DAYS = 3;
export const PAST_DUE_LAST_DAY = 9;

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
const idOf = (v) => (v?._id ?? v) == null ? null : String(v?._id ?? v);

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

// ---------- purification systems ----------

/** Each client's purification systems (type name populated), oldest first: Map clientId -> [system] */
export async function systemsByClient(clientIds) {
    const ids = [...new Set(clientIds.map(String))];
    if (!ids.length) return new Map();
    const systems = await PurificationSystem.find({ clientId: { $in: ids } })
        .populate('systemTypeId', 'name').sort({ createdAt: 1 }).lean();
    const map = new Map(ids.map((id) => [id, []]));
    for (const s of systems) map.get(String(s.clientId))?.push(s);
    return map;
}

/** The system a filter round belongs to. Rounds saved before systems existed belong to the client's first system. */
export function systemOfRecord(rec, systems = []) {
    const sid = idOf(rec.systemId);
    return (sid && systems.find((s) => String(s._id) === sid)) || (!sid ? systems[0] : null) || null;
}

/** Key for "this filter of this system": `${systemId}:${filterName}` (client id for records without a system) */
const recordKey = (rec, systems, name) => `${idOf(systemOfRecord(rec, systems)?._id) ?? `client-${idOf(rec.clientId)}`}:${name}`;

export const labelOfSystem = (s) => systemLabel({ typeName: s?.systemTypeId?.name, residence: s?.residence, county: s?.county });

/**
 * Who a system's reminders go to: its onsite contact, or the client's primary contact when the
 * onsite contact has no usable phone number. { name, firstName, lastName, phoneNumber, kind }
 */
export function reminderRecipient(system, client) {
    let contact = resolveOnsiteContact(system?.onsiteContact, client);
    if (!normalizeKenyanPhone(contact.phoneNumber)) contact = resolveOnsiteContact({ kind: 'primary' }, client);
    const isPrimary = contact.kind === 'primary';
    const parts = String(contact.name || '').trim().split(/\s+/).filter(Boolean);
    return {
        kind: contact.kind,
        name: contact.name,
        // The primary contact keeps the client's own first / last name; others split their name
        firstName: isPrimary ? client.firstName : parts[0] || client.firstName,
        lastName: isPrimary ? client.lastName : parts.slice(1).join(' '),
        phoneNumber: normalizeKenyanPhone(contact.phoneNumber) || contact.phoneNumber,
    };
}

// ---------- sending ----------

/**
 * Reminder items already sent (this kind, same system, same due date) for a client.
 * items: [{ systemId, filterName, dueDate }] -> Set of `${systemId}:${filterName}`
 * Reminders sent before systems existed carry no systemId: they count for every system of the client.
 */
async function alreadyReminded(clientId, kind, items) {
    const { notificationType } = REMINDER_KINDS[kind];
    const previous = await Notification.find({
        clientId,
        notificationType,
        'filtersIncluded.filterName': { $in: [...new Set(items.map((i) => i.filterName))] },
    }).select('systemId filtersIncluded').lean();
    const done = new Set();
    for (const n of previous) {
        for (const f of n.filtersIncluded || []) {
            const sentFor = idOf(f.systemId) ?? idOf(n.systemId);
            for (const item of items) {
                if (item.filterName !== f.filterName || !sameDay(item.dueDate, f.dueDate)) continue;
                if (!sentFor || sentFor === String(item.systemId)) done.add(`${item.systemId}:${item.filterName}`);
            }
        }
    }
    return done;
}

/** The latest round of one system (latest by change date, not by when it was saved). */
async function latestRoundOfSystem(system, systems) {
    const isFirst = String(systems[0]?._id) === String(system._id);
    const query = isFirst
        ? { clientId: system.clientId, $or: [{ systemId: system._id }, { systemId: { $exists: false } }, { systemId: null }] }
        : { systemId: system._id };
    return latestRoundOf(await Filter.find(query).lean());
}

/**
 * Sends the reminder of `kind` for one filter record (its clientId populated), if one is due.
 * Only the latest round of an active system counts. The text goes to the system's onsite contact
 * and also covers the client's other active systems with the same onsite contact that need the same
 * reminder today, so that person gets one text, not one per system.
 * Never sends twice for the same system, filter and due date. The office's copy is not emailed here:
 * the caller collects each adminNote and sends them together with sendAdminDigest. Returns
 *   { sent: true, notificationId, adminNote } | { skipped: true, reason } | { failed: true, error, notificationId, adminNote }
 */
export async function sendFilterReminder({ filter, kind, catchUp = false, sentBy }) {
    const K = REMINDER_KINDS[kind];
    const client = filter.clientId;
    if (!client?._id) return { skipped: true, reason: 'Client not found' };
    if (client.isActive === false) return { skipped: true, reason: 'Client account is inactive' };

    const systems = (await systemsByClient([client._id])).get(String(client._id)) || [];
    const system = systemOfRecord(filter, systems);
    if (!system) return { skipped: true, reason: 'Purification system not found' };
    if (system.isActive === false) return { skipped: true, reason: 'Purification system is inactive' };
    const latest = await latestRoundOfSystem(system, systems);
    if (String(latest?._id) !== String(filter._id)) return { skipped: true, reason: 'Superseded by a newer replacement round' };

    const recipient = reminderRecipient(system, client);
    if (!recipient.phoneNumber) return { skipped: true, reason: 'No phone number for the onsite contact or the client' };

    // This system's filters, then the same reminder for the client's other active systems
    // that have the same onsite contact
    const tagged = (sys, rec) => eligibleTypes(rec, kind, { catchUp }).map((i) => ({ ...i, systemId: sys._id }));
    let candidates = tagged(system, filter);
    if (!candidates.length) return { skipped: true, reason: `No filters need a ${K.label.toLowerCase()} today` };
    const others = systems.filter((s) => s.isActive !== false && String(s._id) !== String(system._id)
        && reminderRecipient(s, client).phoneNumber === recipient.phoneNumber);
    for (const other of others) {
        const round = await latestRoundOfSystem(other, systems);
        if (round) candidates = candidates.concat(tagged(other, round));
    }
    const done = await alreadyReminded(client._id, kind, candidates);
    const items = candidates.filter((c) => !done.has(`${c.systemId}:${c.filterName}`));
    if (!items.some((i) => String(i.systemId) === String(system._id))) return { skipped: true, reason: `${K.label} already sent` };

    // Clients with more than one active system are told which system (location) each filter is in
    const activeSystems = systems.filter((s) => s.isActive !== false);
    const filtersText = activeSystems.length > 1
        ? activeSystems
            .map((s) => ({ s, list: items.filter((i) => String(i.systemId) === String(s._id)) }))
            .filter((g) => g.list.length)
            .map((g) => `${describeFilters(g.list)} on the ${labelOfSystem(g.s)}`)
            .join("; ")
        : describeFilters(items);
    // {firstName} etc. are the recipient's: the onsite contact may not be the client
    const vars = { ...clientVars(recipient), filters: filtersText };
    const message = renderTemplate(await getSystemTemplateBody(K.templateKey), vars);

    // Recorded first, so a crash after sending can never lead to a second text
    const notification = await new Notification({
        clientId: client._id,
        filterId: filter._id,
        systemId: system._id,
        type: 'SMS',
        channel: recipient.phoneNumber,
        message,
        status: 'Pending',
        notificationType: K.notificationType,
        filtersIncluded: items.map(({ systemId, filterName, dueDate, friendlyName }) => ({ systemId, filterName, dueDate, friendlyName })),
    }).save();

    const outcome = await sendAndLog({
        recipients: [{ clientId: client._id, firstName: recipient.firstName, lastName: recipient.lastName, phoneNumber: recipient.phoneNumber }],
        message,
        type: K.logType,
        sentBy,
        notificationId: notification._id,
    });
    const logged = outcome.results[0] || {};
    const adminNote = {
        kind,
        clientName: clientVars(client).fullName,
        sentTo: recipient.kind === 'primary' ? 'the client' : `${recipient.name} (onsite contact)`,
        phoneNumber: recipient.phoneNumber,
        filters: filtersText,
    };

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
        return { failed: true, error: logged.error, notificationId: notification._id, adminNote: { ...adminNote, error: logged.error } };
    }

    return { sent: true, notificationId: notification._id, adminNote };
}

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * One email to the office listing the reminders a run sent, and the ones that could not be sent so
 * someone can call. Called after the texts, and capped at ADMIN_DIGEST_TIMEOUT_MS: an email per text
 * used to wait out the mail server's 10s timeout each time, which left most texts unsent. Best-effort:
 * never throws; the email log shows what happened. Returns true if it was sent.
 */
export async function sendAdminDigest(notes) {
    if (!notes.length) return false;
    const failed = notes.filter((n) => n.error), sent = notes.filter((n) => !n.error);
    const section = (list, title, ending) => list.length
        ? `<h3>${title} (${list.length})</h3><p>${list.map((n) => `<b>${escapeHtml(n.clientName)}</b>: ${escapeHtml(n.filters)}. ${escapeHtml(ending(n))}`).join('<br>')}</p>`
        : '';
    const texted = (n) => `SMS sent to ${n.sentTo}.`;
    const subject = [sent.length && `Filter reminders sent: ${sent.length}`, failed.length && `${sent.length ? 'not sent' : 'Filter reminders not sent'}: ${failed.length}`].filter(Boolean).join(', ');
    try {
        await sendEmail(OFFICE_EMAIL, subject,
            `<p>Dear Admin, here are today's filter reminders:</p>${section(failed, 'Not texted, please call', (n) => `${n.phoneNumber}: ${n.error}.`)}${section(sent.filter((n) => n.kind === 'pastDue'), 'Past their replacement date', texted)}${section(sent.filter((n) => n.kind === 'dueSoon'), 'Due in about a month', texted)}`,
            { type: 'Reminders', timeoutMs: ADMIN_DIGEST_TIMEOUT_MS });
        return true;
    } catch (error) {
        return false; // already reported and logged by sendEmail
    }
}

// ---------- reminder history (tables) ----------

/**
 * Reminder history for filter records, keyed `${systemId}:${filterName}:${kind}`, holding the
 * newest reminder for the record's *current* due date: { status, sentAt, createdAt, error }.
 * systemsMap: Map clientId -> [system] (loaded when not given)
 */
export async function reminderStatusFor(filters, systemsMap) {
    const clientIds = [...new Set(filters.map((f) => idOf(f.clientId)))];
    if (!clientIds.length) return new Map();
    const systems = systemsMap || await systemsByClient(clientIds);
    const notes = await Notification.find({
        clientId: { $in: clientIds },
        notificationType: { $in: Object.values(REMINDER_KINDS).map((k) => k.notificationType) },
    }).sort({ createdAt: 1 }).select('clientId systemId notificationType filtersIncluded status sentAt createdAt responseData').lean();

    const kindOf = Object.fromEntries(Object.entries(REMINDER_KINDS).map(([k, v]) => [v.notificationType, k]));
    // `${systemKey}:${filterName}` -> { due, clientId }
    const current = new Map();
    for (const f of filters) {
        const list = systems.get(idOf(f.clientId)) || [];
        for (const name of FILTER_TYPES) current.set(recordKey(f, list, name), { due: f[`${name}_ChangeDate`], clientId: idOf(f.clientId) });
    }
    const result = new Map();
    for (const n of notes) {
        for (const item of n.filtersIncluded || []) {
            const sentFor = idOf(item.systemId) ?? idOf(n.systemId);
            // A reminder sent before systems existed applies to whichever of the client's systems has that due date
            const keys = sentFor
                ? [`${sentFor}:${item.filterName}`]
                : [...current.entries()].filter(([k, v]) => v.clientId === String(n.clientId) && k.endsWith(`:${item.filterName}`)).map(([k]) => k);
            for (const base of keys) {
                const due = current.get(base)?.due;
                if (!due || !sameDay(due, item.dueDate)) continue; // a reminder for an older due date
                result.set(`${base}:${kindOf[n.notificationType]}`, {
                    status: n.status,
                    sentAt: n.sentAt ? new Date(n.sentAt).toISOString() : null,
                    createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : null,
                    error: n.status === 'Failed' ? (n.responseData?.error || null) : null,
                });
            }
        }
    }
    return result;
}

const reminderState = (entry) =>
    entry ? { state: { Sent: 'sent', Failed: 'failed', Pending: 'pending' }[entry.status] || 'pending', at: entry.sentAt || entry.createdAt, error: entry.error } : null;

/**
 * One row per filter (u3/ro/pc/rc) of each record, with its reminder history, for the
 * Scheduler table and the client profile. `include(row)` can drop rows (e.g. other months).
 * Rows of clients with several systems carry the system's label (type and location).
 *
 * Reminder states: sent | failed | pending | notSent (its moment has passed, nothing went out)
 *                  | notYet (too early) | na (not applicable)
 */
export async function buildReminderRows(records, clientsById, { include = () => true, now = new Date(), systemsMap } = {}) {
    const systems = systemsMap || await systemsByClient(records.map((r) => idOf(r.clientId)));
    const statusMap = await reminderStatusFor(records, systems);
    const today = startOfDay(now);
    const rows = [];
    for (const rec of records) {
        const clientId = idOf(rec.clientId);
        const client = clientsById.get(clientId);
        const list = systems.get(clientId) || [];
        const system = systemOfRecord(rec, list);
        const recipient = client && system ? reminderRecipient(system, client) : null;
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
                // Where the reminder goes: the system's onsite contact
                phoneNumber: recipient?.phoneNumber || client?.phoneNumber || '',
                recipientName: recipient && recipient.kind !== 'primary' ? recipient.name : null,
                recipientFirstName: recipient?.firstName || '',
                recipientLastName: recipient?.lastName || '',
                clientActive: client?.isActive !== false,
                systemId: system ? String(system._id) : null,
                systemLabel: list.length > 1 && system ? labelOfSystem(system) : null,
                location: system?.residence || '',
                systemActive: system?.isActive !== false,
                filterName: name,
                label: filterLabel(name),
                dueDate: new Date(raw).toISOString(),
                daysUntil,
                status: replaced ? 'Replaced' : daysUntil < 0 ? 'Past due' : daysUntil === 0 ? 'Due today' : 'Upcoming',
            };
            if (!include(row)) continue;

            const key = recordKey(rec, list, name);
            const dueSoon = statusMap.get(`${key}:dueSoon`);
            const pastDue = statusMap.get(`${key}:pastDue`);
            row.dueSoon = reminderState(dueSoon)
                || { state: daysUntil > 30 + DUE_SOON_WINDOW_DAYS ? 'notYet' : 'notSent' };
            row.pastDue = reminderState(pastDue)
                || { state: replaced ? 'na' : daysUntil > -PAST_DUE_AFTER_DAYS ? 'notYet' : 'notSent' };
            rows.push(row);
        }
    }
    return rows.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate) || a.clientName.localeCompare(b.clientName));
}

/**
 * Each purification system's newest filter record (one replacement round per system).
 * Records saved before systems existed have no systemId and are grouped per client.
 */
export async function latestFilterRecords(match = {}) {
    return Filter.aggregate([
        // Missing-information rounds never count as a system's latest round
        { $match: { $and: [match, { missing: { $ne: true } }] } },
        // Latest by change date (older rounds can be entered later); see filterRounds.js
        { $addFields: { _roundDate: ROUND_DATE_EXPR } },
        { $sort: { _roundDate: -1, createdAt: -1 } },
        { $group: { _id: { $ifNull: ['$systemId', '$clientId'] }, doc: { $first: '$$ROOT' } } },
        { $replaceRoot: { newRoot: '$doc' } },
        { $unset: '_roundDate' },
    ]);
}

/** Drops records of inactive purification systems (their reminders stop). */
export async function withoutInactiveSystems(records, systemsMap) {
    const systems = systemsMap || await systemsByClient(records.map((r) => idOf(r.clientId)));
    return records.filter((r) => systemOfRecord(r, systems.get(idOf(r.clientId)) || [])?.isActive !== false);
}
