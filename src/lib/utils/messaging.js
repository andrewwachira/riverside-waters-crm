// Server-side SMS helpers shared by the Communications page and the reminder queue.
// Every message sent through sendAndLog() gets one MessageLog entry per recipient.
import crypto from "crypto";
import MessageLog from "@/lib/db/models/MessageLog";
import MessageTemplate from "@/lib/db/models/MessageTemplate";
import { sendSMS, rejectedNumbers } from "@/lib/utils/notificationService";
import { normalizeKenyanPhone } from "@/lib/utils/phone";

import { REMINDER_TEMPLATE_KEY, DEFAULT_REMINDER_TEMPLATE, SYSTEM_TEMPLATES, FILTER_NAMES, renderTemplate, formatKenyanDate, describeFilters } from "@/lib/utils/messageTemplates";
export { REMINDER_TEMPLATE_KEY, DEFAULT_REMINDER_TEMPLATE, renderTemplate };

export const filterLabel = (code) => `${FILTER_NAMES[code] || code} filter`;
export { formatKenyanDate, describeFilters };

const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ");

export function clientVars(client) {
    const firstName = clean(client?.firstName);
    const lastName = clean(client?.lastName);
    return { firstName, lastName, fullName: `${firstName} ${lastName}`.trim() };
}

/** An automatic template's text: the saved one if an admin edited it, otherwise its default. */
export async function getSystemTemplateBody(key) {
    const fallback = SYSTEM_TEMPLATES.find((t) => t.key === key)?.defaultBody ?? DEFAULT_REMINDER_TEMPLATE;
    const saved = await MessageTemplate.findOne({ key }).select("body").lean();
    return saved?.body?.trim() ? saved.body : fallback;
}

/** The due-soon reminder template text. */
export const getReminderTemplateBody = () => getSystemTemplateBody(REMINDER_TEMPLATE_KEY);

const newBatchId = () => crypto.randomUUID();
const toLogError = (error) => String(error?.message || error).slice(0, 500);

/**
 * Sends an SMS to each recipient and logs one MessageLog entry per recipient.
 *
 * recipients: [{ clientId, firstName, lastName, phoneNumber }]
 * message:    text; {firstName}/{lastName}/{fullName} are filled in per recipient
 * type:       "Manual" | "Reminder" | "PastDue" | "Visit" | "Retry"
 * sentBy:     { adminId, name } (omit for automatic messages)
 *
 * Messages without placeholders go out in batches (one gateway call per 100 numbers);
 * personalised messages are sent one by one. Never throws for a gateway failure:
 * failures are logged and counted. Returns { batchId, sent, failed, results }.
 */
export async function sendAndLog({ recipients, message, type, sentBy, organisation = "rsw", notificationId, batchId = newBatchId() }) {
    const sender = sentBy?.name ? { adminId: sentBy.adminId, name: sentBy.name } : { name: "System" };
    const personalised = /\{(firstName|lastName|fullName)\}/.test(message);
    const results = [];

    const logEntry = (r, text, status, extra = {}) => ({
        organisation, batchId, type,
        clientId: r.clientId,
        clientName: clientVars(r).fullName || undefined,
        phoneNumber: normalizeKenyanPhone(r.phoneNumber) || String(r.phoneNumber ?? ""),
        message: text,
        status,
        sentBy: sender,
        notificationId,
        ...extra,
    });

    // Invalid numbers are logged as failed without calling the gateway
    const valid = [];
    for (const r of recipients) {
        if (normalizeKenyanPhone(r.phoneNumber)) valid.push(r);
        else results.push(logEntry(r, renderTemplate(message, clientVars(r)), "Failed", { error: "Not a valid Kenyan mobile number" }));
    }

    // A request can succeed overall while the gateway refuses individual numbers
    // (its reply lists them per number), so each recipient gets their own status.
    const outcomeFor = (r, text, gatewayResponse) => {
        const reason = rejectedNumbers(gatewayResponse).get(normalizeKenyanPhone(r.phoneNumber));
        return reason
            ? logEntry(r, text, "Failed", { error: reason, gatewayResponse })
            : logEntry(r, text, "Sent", { gatewayResponse });
    };

    if (personalised) {
        for (const r of valid) {
            const text = renderTemplate(message, clientVars(r));
            try {
                const res = await sendSMS([r.phoneNumber], text);
                results.push(outcomeFor(r, text, res.gatewayResponse));
            } catch (error) {
                results.push(logEntry(r, text, "Failed", { error: toLogError(error), gatewayResponse: error.gatewayResponse }));
            }
        }
    } else {
        for (let i = 0; i < valid.length; i += 100) {
            const chunk = valid.slice(i, i + 100);
            try {
                const res = await sendSMS(chunk.map((r) => r.phoneNumber), message);
                chunk.forEach((r) => results.push(outcomeFor(r, message, res.gatewayResponse)));
            } catch (error) {
                chunk.forEach((r) => results.push(logEntry(r, message, "Failed", { error: toLogError(error), gatewayResponse: error.gatewayResponse })));
            }
        }
    }

    if (results.length) {
        try {
            await MessageLog.insertMany(results, { ordered: false });
        } catch (error) {
            // Logging must never turn a sent message into a reported failure
            console.error("Failed to write message logs:", error.message);
        }
    }
    const sent = results.filter((r) => r.status === "Sent").length;
    return { batchId, sent, failed: results.length - sent, results };
}
