// Ordering of a client's replacement rounds.
//
// A round's date is the day its filters were actually changed (changedOn). Rounds saved before
// that field existed only know when they were entered, so they fall back to createdAt.
// Rounds can be entered out of order (older paperwork found later), so "latest" must always
// mean the latest change date, never the most recently saved record.

export const roundDate = (round) => new Date(round?.changedOn || round?.createdAt || 0);

const isInstallation = (round) => round?.changeCycle === "Installation";

// Oldest first; on the same day the installation comes first, then the order they were saved
export function compareRounds(a, b) {
    return (roundDate(a) - roundDate(b))
        || (isInstallation(b) - isInstallation(a))
        || (new Date(a?.createdAt || 0) - new Date(b?.createdAt || 0));
}

export const sortRounds = (rounds) => [...(rounds || [])].sort(compareRounds);

export const latestRoundOf = (rounds) => {
    const sorted = sortRounds(rounds);
    return sorted[sorted.length - 1];
};

// For MongoDB aggregations: the same round date as roundDate()
export const ROUND_DATE_EXPR = { $ifNull: ["$changedOn", "$createdAt"] };
