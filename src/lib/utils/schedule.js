// Date and grouping helpers for the Scheduler's calendar. No server dependencies.
// Days are written as "YYYY-MM-DD" keys in Kenyan time, so the calendar is the same whatever the
// device's timezone (installation dates are stored at UTC midnight or at Nairobi midnight).
const kenyanDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" });

export const dayKey = (date) => kenyanDay.format(new Date(date));
export const todayKey = () => dayKey(new Date());
export const makeKey = (year, month, day) => `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** "2026-12-09" -> "Wednesday 9 December" (options: Intl date options) */
export const formatKey = (key, options = { weekday: "long", day: "numeric", month: "long" }) =>
    new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

/** A month's day keys for a calendar whose weeks start on Monday; null fills the days outside the month */
export function monthCells(year, month) {
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const before = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
    const cells = [...Array(before).fill(null), ...Array.from({ length: days }, (_, i) => makeKey(year, month, i + 1))];
    while (cells.length % 7) cells.push(null);
    return cells;
}

/**
 * Reminder rows (one per filter, from getScheduleForMonth) as calendar entries: one per purification
 * system and day, with the filters due that day. Replaced filters and inactive clients are left out.
 * Returns Map dayKey -> [{ key, day, clientId, clientName, systemId, place, phoneNumber, recipientName, tone, filters }]
 * tone: "late" (already past) | "today" | "due"
 */
export function entriesByDay(rows, today = todayKey()) {
    const days = new Map();
    for (const row of rows) {
        if (row.status === "Replaced" || !row.clientActive || row.systemActive === false) continue;
        const day = dayKey(row.dueDate);
        if (!days.has(day)) days.set(day, new Map());
        const systems = days.get(day);
        const id = row.systemId || row.clientId;
        if (!systems.has(id)) {
            systems.set(id, {
                key: `${day}:${id}`,
                day,
                clientId: row.clientId,
                clientName: row.clientName,
                systemId: row.systemId,
                place: row.systemLabel || row.location || "",
                phoneNumber: row.phoneNumber,
                recipientName: row.recipientName,
                tone: day < today ? "late" : day === today ? "today" : "due",
                filters: [],
            });
        }
        systems.get(id).filters.push(row);
    }
    return new Map([...days].map(([day, systems]) => [day, [...systems.values()].sort((a, b) => a.clientName.localeCompare(b.clientName))]));
}
