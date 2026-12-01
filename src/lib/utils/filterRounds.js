// Ordering of a purification system's replacement rounds.
//
// A round's date is the day its filters were actually changed (changedOn). Rounds saved before
// that field existed only know when they were entered, so they fall back to createdAt.
// Rounds can be entered out of order (older paperwork found later), so "latest" must always
// mean the latest change date, never the most recently saved record.
//
// "Missing filter information" rounds stand for replacements the records show happened (a dash in
// the sheet) without their date or filters. They take their place in the sequence right after
// the known change they follow (missingAfter), are numbered like any change, but never count as
// the latest round: due dates and reminders keep following the known changes.

const HOUR_MS = 60 * 60 * 1000;
export const isMissingRound = (round) => round?.missing === true;

// A missing round sits just after the known change it follows (same day, an hour later)
export const roundDate = (round) => isMissingRound(round)
    ? new Date(new Date(round.missingAfter || round.createdAt || 0).getTime() + HOUR_MS)
    : new Date(round?.changedOn || round?.createdAt || 0);

const isInstallation = (round) => round?.changeCycle === "Installation";

// Oldest first; on the same day the installation comes first, then the order they were saved
export function compareRounds(a, b) {
    return (roundDate(a) - roundDate(b))
        || (isInstallation(b) - isInstallation(a))
        || (new Date(a?.createdAt || 0) - new Date(b?.createdAt || 0));
}

export const sortRounds = (rounds) => [...(rounds || [])].sort(compareRounds);

/** The latest round with known filters (missing-information rounds never count as the latest) */
export const latestRoundOf = (rounds) => {
    const known = sortRounds(rounds).filter((r) => !isMissingRound(r));
    return known[known.length - 1];
};

// For MongoDB aggregations: the same round date as roundDate()
export const ROUND_DATE_EXPR = {
    $cond: [
        { $eq: ["$missing", true] },
        { $add: [{ $ifNull: ["$missingAfter", "$createdAt"] }, HOUR_MS] },
        { $ifNull: ["$changedOn", "$createdAt"] },
    ],
};

// ---------- estimate for a missing-information round ----------

// date + whole months in UTC, clamped to the month's end (31 Jan + 1 month = 28/29 Feb)
function addMonthsUTC(date, months) {
    const d = new Date(date);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + months;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes()));
}

const PREFILTER_MONTHS = 3;
const POSTFILTER_MONTHS = 24;
const POST_FILTERS = ["ro", "pc", "rc"];

/**
 * How many replacements were due by schedule during a missing-information gap: from the known
 * change before it to the known change after it. Each filter's due date (from the round before)
 * and every 3 months (prefilters) / 24 months (post filters) after it that falls before the next
 * known change counts as one replacement that was needed.
 * Returns { from, to, prefilters: [dates], postfilters: [dates] }, or { from, to: null } when no
 * later change is recorded yet (nothing can be counted).
 * rounds: all of the system's rounds (any order); missingRound: one of them
 */
export function missingRoundEstimate(rounds, missingRound) {
    const sorted = sortRounds(rounds);
    const at = sorted.findIndex((r) => String(r._id) === String(missingRound._id));
    const before = [...sorted.slice(0, at)].reverse().find((r) => !isMissingRound(r));
    const after = sorted.slice(at + 1).find((r) => !isMissingRound(r));
    const from = before ? roundDate(before) : null;
    if (!before || !after) return { from, to: null, prefilters: [], postfilters: [] };
    const to = roundDate(after);

    const dueDatesBefore = (start, months, limit) => {
        const dates = [];
        for (let d = new Date(start); d < to && dates.length < limit; d = addMonthsUTC(d, months)) dates.push(d);
        return dates;
    };
    const prefilters = before.u3_ChangeDate ? dueDatesBefore(before.u3_ChangeDate, PREFILTER_MONTHS, 200) : [];
    // Post filters that share a due date are one replacement visit
    const post = new Map();
    for (const code of POST_FILTERS) {
        if (!before[`${code}_ChangeDate`]) continue;
        for (const d of dueDatesBefore(before[`${code}_ChangeDate`], POSTFILTER_MONTHS, 50)) post.set(d.toISOString().slice(0, 10), d);
    }
    const postfilters = [...post.values()].sort((a, b) => a - b);
    return { from, to, prefilters, postfilters };
}
