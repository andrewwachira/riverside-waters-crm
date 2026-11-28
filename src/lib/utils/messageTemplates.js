// Template helpers with no server dependencies, so both the Communications page
// (browser) and the SMS sending code (server) can use them.

export const REMINDER_TEMPLATE_KEY = "filterReminder";

// Used when the reminder template hasn't been customised on the Communications page
// Kept short: messages are sent as unicode SMS (70 characters per part)
export const DEFAULT_REMINDER_TEMPLATE =
    "Hi {firstName}, Riverside Water reminder: your {filters} will be due for replacement in about a month. Call us to book.";

export const PAST_DUE_TEMPLATE_KEY = "filterPastDue";

// Sent a few days after a filter's replacement date has passed (and by the one-off catch-up)
export const DEFAULT_PAST_DUE_TEMPLATE =
    "URGENT {firstName}: your Riverside Water {filters} expired and your water is no longer protected. Call us today to book a replacement.";

// The automatic templates, in the order the Templates tab shows them
export const SYSTEM_TEMPLATES = [
    {
        key: REMINDER_TEMPLATE_KEY,
        name: "Filter due soon (automatic, ~30 days before)",
        description: "Sent automatically about one month before a client's filter is due.",
        defaultBody: DEFAULT_REMINDER_TEMPLATE,
    },
    {
        key: PAST_DUE_TEMPLATE_KEY,
        name: "Filter past due (automatic, 3 days after)",
        description: "Sent automatically 3 days after a filter's replacement date has passed, and by the past-due catch-up on the Scheduler.",
        defaultBody: DEFAULT_PAST_DUE_TEMPLATE,
    },
];
export const isSystemTemplateKey = (key) => SYSTEM_TEMPLATES.some((t) => t.key === key);

// Placeholders and what each is replaced with
export const PLACEHOLDERS = [
    { token: "{firstName}", description: "Client's first name" },
    { token: "{lastName}", description: "Client's last name" },
    { token: "{fullName}", description: "Client's first and last name" },
    { token: "{filters}", description: "Filters and their due dates (automatic templates only)", reminderOnly: true },
];

export const MAX_MESSAGE_LENGTH = 900;

export const FILTER_NAMES = {
    u3: "Ultra 3",
    ro: "Reverse Osmosis",
    pc: "Post Carbon",
    rc: "Remineralizing Cartilage",
};

// Due dates in messages are written for Kenyan readers, whatever the server's timezone
export const formatKenyanDate = (date) =>
    new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

/**
 * The text that replaces {filters}. Filters sharing a due date are grouped, which keeps
 * reminders short (fewer SMS parts): "Ultra 3 and Post Carbon filters (due 12 Jan 2027)".
 * items: [{ filterName: "u3"|"ro"|"pc"|"rc", dueDate }]
 */
export function describeFilters(items) {
    const groups = [];
    for (const item of items) {
        const when = formatKenyanDate(item.dueDate);
        const group = groups.find((g) => g.when === when);
        const name = FILTER_NAMES[item.filterName] || item.filterName;
        if (group) group.names.push(name);
        else groups.push({ when, names: [name] });
    }
    const list = (names) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
    return groups.map((g) => `${list(g.names)} filter${g.names.length > 1 ? "s" : ""} (due ${g.when})`).join("; ");
}

/** Replaces {placeholders} with values; unknown placeholders are left as typed. */
export function renderTemplate(body, vars = {}) {
    return String(body ?? "").replace(/\{(\w+)\}/g, (match, name) =>
        vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : match);
}

/**
 * How many SMS parts a text costs. Messages are sent as "unicode" (see notificationService),
 * where one SMS holds 70 characters and each part of a longer message holds 67.
 */
export function smsParts(text) {
    const length = [...String(text ?? "")].length;
    if (length === 0) return 0;
    return length <= 70 ? 1 : Math.ceil(length / 67);
}
