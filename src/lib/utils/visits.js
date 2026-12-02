// Site visit helpers with no server dependencies (pages, server actions, SMS).
import { formatKey } from "./schedule";

export const VISIT_PURPOSES = ["Filter change", "Water test", "Repair", "Installation", "Other"];

/** "14:30" -> "2:30 PM" */
export function formatTime(time) {
    const [h, m] = String(time).split(":").map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "2026-12-10" -> "Thu 10 Dec" */
export const shortDay = (day) => formatKey(day, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");

/** Has this Kenyan day and time passed? */
export const isPast = (day, time) => Date.parse(`${day}T${time}:00+03:00`) < Date.now();

export const isTime = (time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time));
export const isDay = (day) => /^20\d\d-\d\d-\d\d$/.test(String(day)) && new Date(`${day}T00:00:00Z`).toJSON()?.slice(0, 10) === day;

/** The values for {visitDate} and {visitTime} in the booking SMS */
export const visitVars = ({ day, time }) => ({ visitDate: shortDay(day), visitTime: formatTime(time) });

// What to record after a visit, and the form it is recorded in
const FORMS = {
    "Filter change": { form: "filters", label: "Record the filter change" },
    "Water test": { form: "tests", label: "Record the test results" },
};

/** { href, label } of the form that records what was done on a visit, or null */
export function recordLink({ purpose, clientId, systemId, day }) {
    const f = FORMS[purpose];
    if (!f) return null;
    const query = new URLSearchParams({ form: f.form, client: clientId, ...(systemId ? { system: systemId } : {}), date: day });
    return { href: `/dashboard/forms?${query}`, label: f.label };
}
