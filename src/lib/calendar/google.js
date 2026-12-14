// A small client for one Google calendar, signed in as a service account (no one's own Google sign-in).
// Set up with two environment variables (see README, "Google Calendar"):
//   GOOGLE_CALENDAR_ID          the calendar's ID
//   GOOGLE_SERVICE_ACCOUNT_KEY  the whole JSON key file of the service account
// Without them the calendar is simply off.
import crypto from "crypto";

const API = process.env.GOOGLE_CALENDAR_API || "https://www.googleapis.com/calendar/v3"; // replaced only to test against a stand-in
const SCOPE = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly";
const TIMEOUT_MS = 8000;

export class CalendarError extends Error {
    constructor(message, { status, rateLimited = false } = {}) {
        super(message);
        this.status = status;
        this.rateLimited = rateLimited;
    }
}

export const calendarConfigured = () => !!(process.env.GOOGLE_CALENDAR_ID?.trim() && process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.trim());
export const calendarId = () => process.env.GOOGLE_CALENDAR_ID?.trim();

function serviceAccount() {
    let key;
    try { key = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_KEY); } catch { /* reported below */ }
    if (!key?.client_email || !key?.private_key) {
        throw new CalendarError("GOOGLE_SERVICE_ACCOUNT_KEY is not a service account key. Paste the whole JSON file, from { to }.");
    }
    return key;
}

/** The address the calendar has to be shared with */
export const serviceAccountEmail = () => { try { return serviceAccount().client_email; } catch { return null; } };

async function call(url, options) {
    try {
        return await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), ...options });
    } catch {
        throw new CalendarError("Google Calendar could not be reached.");
    }
}

let token = null; // { value, expires }, reused until a minute before it runs out

async function accessToken() {
    if (token && token.expires > Date.now() + 60000) return token.value;
    const key = serviceAccount();
    const tokenUrl = key.token_uri || "https://oauth2.googleapis.com/token";
    const now = Math.floor(Date.now() / 1000);
    const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: key.client_email, scope: SCOPE, aud: tokenUrl, iat: now, exp: now + 3600 })}`;
    let signature;
    try {
        signature = crypto.createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
    } catch {
        throw new CalendarError("The private key in GOOGLE_SERVICE_ACCOUNT_KEY is damaged. Paste the whole JSON file again.");
    }
    const res = await call(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) {
        throw new CalendarError(`Google refused the service account key${body.error_description ? ` (${body.error_description})` : ""}. It may have been deleted: create a new one.`, { status: res.status });
    }
    token = { value: body.access_token, expires: Date.now() + (body.expires_in || 3600) * 1000 };
    return token.value;
}

const RATE_REASONS = ["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded", "calendarUsageLimitsExceeded"];

// method, path under the calendar ("" = the calendar itself), query and body -> Google's answer
async function request(method, path, { query, body } = {}) {
    const url = `${API}/calendars/${encodeURIComponent(calendarId())}${path}${query ? `?${new URLSearchParams(query)}` : ""}`;
    const res = await call(url, {
        method,
        headers: { Authorization: `Bearer ${await accessToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body && JSON.stringify(body),
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;

    const reason = data.error?.errors?.[0]?.reason;
    if (res.status === 401) token = null;
    if (res.status === 429 || RATE_REASONS.includes(reason)) throw new CalendarError("Google asked for a pause. The rest follows on the next run.", { status: res.status, rateLimited: true });
    if (reason === "accessNotConfigured") throw new CalendarError("The Google Calendar API is not turned on in the Google Cloud project.", { status: res.status });
    if (res.status === 403) throw new CalendarError(`The calendar must be shared with ${serviceAccountEmail()} with "Make changes and see all event details".`, { status: res.status });
    throw new CalendarError(data.error?.message || `Google Calendar answered ${res.status}.`, { status: res.status });
}

/** The calendar's name. Fails with what to fix when it can't be opened. */
export async function getCalendarName() {
    try {
        return (await request("GET", "")).summary;
    } catch (error) {
        if (error.status === 404) throw new CalendarError(`The calendar was not found. Check GOOGLE_CALENDAR_ID, and share the calendar with ${serviceAccountEmail()}.`, { status: 404 });
        throw error;
    }
}

/** All the app's own events between two times (others in the calendar are never touched) */
export async function listEvents({ timeMin, timeMax, property }) {
    const events = [];
    let pageToken;
    do {
        const page = await request("GET", "/events", {
            query: {
                timeMin, timeMax, privateExtendedProperty: property, maxResults: "2500", singleEvents: "true",
                fields: "nextPageToken,items(id,summary,start,extendedProperties)", ...(pageToken ? { pageToken } : {}),
            },
        });
        events.push(...(page.items || []));
        pageToken = page.nextPageToken;
    } while (pageToken);
    return events;
}

/** Creates or replaces an event by its id. Deleted events keep their id at Google, so creating one again has to replace it. */
export async function putEvent(event, exists = false) {
    const replace = () => request("PUT", `/events/${event.id}`, { query: { sendUpdates: "none" }, body: { ...event, status: "confirmed" } });
    const create = () => request("POST", "/events", { query: { sendUpdates: "none" }, body: event });
    try {
        return await (exists ? replace() : create());
    } catch (error) {
        if (exists && [404, 410].includes(error.status)) return create();
        if (!exists && error.status === 409) return replace();
        throw error;
    }
}

export async function deleteEvent(id) {
    try {
        await request("DELETE", `/events/${id}`, { query: { sendUpdates: "none" } });
    } catch (error) {
        if (![404, 410].includes(error.status)) throw error; // already gone
    }
}
