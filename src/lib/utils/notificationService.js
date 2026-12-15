// notificationService.js

import axios from 'axios';
import nodemailer from 'nodemailer';
import EmailLog from "@/lib/db/models/EmailLog";
import { normalizeKenyanPhone } from './phone';

// The gateway can answer HTTP 200 and still refuse a message (no credit, bad number, ...),
// so read its reply. HostPinnacle's reply format isn't publicly documented: treat it as a
// failure when it carries a non-success `status` or a non-200 `statusCode`.
function gatewayRejection(data) {
    if (data == null) return "The SMS gateway returned an empty response";
    if (typeof data === "string") {
        return /error|fail|invalid|insufficient/i.test(data) ? data.slice(0, 300) : null;
    }
    const status = data.status ?? data.Status;
    if (status !== undefined && String(status).toLowerCase() !== "success") {
        return String(data.reason || data.message || data.errorMessage || `Gateway status: ${status}`);
    }
    const code = data.statusCode ?? data.StatusCode;
    if (code !== undefined && String(code) !== "200") {
        return String(data.reason || data.message || `Gateway status code: ${code}`);
    }
    return null;
}

/**
 * Numbers the gateway did not accept, even though the request as a whole succeeded.
 * A real HostPinnacle reply looks like:
 *   { status: "success", statusCode: "200", sms: [{ invalidMobile: [], validMobile: ["2547..."], status: "accepted", ... }] }
 * Returns a Map of number -> reason.
 */
export function rejectedNumbers(data) {
    const rejected = new Map();
    for (const part of (Array.isArray(data?.sms) ? data.sms : [])) {
        for (const n of part.invalidMobile || []) rejected.set(String(n), "Rejected by the gateway as an invalid number");
        const partStatus = String(part.status ?? "accepted").toLowerCase();
        if (partStatus !== "accepted" && partStatus !== "success") {
            for (const n of part.validMobile || part.inputMobile || []) {
                if (!rejected.has(String(n))) rejected.set(String(n), `Gateway status: ${part.reason || part.status}`);
            }
        }
    }
    return rejected;
}

/**
 * Sends one SMS text to one or more numbers.
 * Numbers are normalized to 254XXXXXXXXX; invalid ones are refused before calling the gateway.
 * Resolves with { status: 200, gatewayResponse } or throws an Error with a readable message.
 */
async function sendSMS(client, message) {
    const { SMS_USER_ID, SMS_PASSWORD, SMS_SENDER_ID } = process.env;
    if (!SMS_USER_ID || !SMS_PASSWORD) {
        throw new Error("SMS credentials missing: set SMS_USER_ID and SMS_PASSWORD");
    }
    const numbers = (Array.isArray(client) ? client : [client]);
    const cleanedNumbers = numbers.map((n) => normalizeKenyanPhone(n));
    const invalid = numbers.filter((n, i) => !cleanedNumbers[i]);
    if (invalid.length) {
        throw new Error(`Not a valid Kenyan mobile number: ${invalid.join(", ")}`);
    }
    if (!String(message ?? "").trim()) {
        throw new Error("The message is empty");
    }
    // Local testing against a copy of the database (which holds real clients' numbers): never text anyone
    if (process.env.SMS_DRY_RUN === "1") {
        console.log(`[SMS_DRY_RUN] to ${cleanedNumbers.join(", ")}: ${message}`);
        return { status: 200, message: "Dry run: not sent", gatewayResponse: { dryRun: true } };
    }

    let data;
    try {
         ({data} = await axios.post("https://smsportal.hostpinnacle.co.ke/SMSApi/send",
                  {
                        userid : SMS_USER_ID,
                        password : SMS_PASSWORD,
                        senderid : SMS_SENDER_ID || "RIVERSIDE",
                        msgType : "unicode",
                        duplicatecheck : "true",
                        sendMethod : "quick",
                        sms: [
                            {
                            mobile: cleanedNumbers,
                            msg: message
                            }
                        ]
                    },
                    { timeout: 12000 }, // a hung gateway must not push a cron run past its 30s limit
                ));
    } catch (error) {
        console.error('SMS sending error:', error.message);
        const detail = error.response?.data ? ` (${JSON.stringify(error.response.data).slice(0, 300)})` : "";
        const err = new Error(`SMS sending failed: ${error.message}${detail}`);
        err.gatewayResponse = error.response?.data;
        throw err;
    }

    const rejection = gatewayRejection(data);
    if (rejection) {
        const err = new Error(`SMS gateway refused the message: ${rejection}`);
        err.gatewayResponse = data;
        throw err;
    }
    return { status: 200, message: "Text sent successfully", gatewayResponse: data };
}

// ---------- Email (SMTP via Nodemailer) ----------
// Where the office gets its copies
export const OFFICE_EMAIL = "riversidewaterlimited@gmail.com";

// Works with any SMTP mailbox, configured with environment variables:
//   SMTP_HOST, SMTP_PORT (465 = SSL, 587 = STARTTLS), SMTP_USER, SMTP_PASS
//   MAIL_FROM (optional), e.g. "Riverside Water <contact@riversidefilters.co.ke>"
// For Gmail: host smtp.gmail.com, port 465, and an App Password (not the normal password).

let transporter = null;
function getTransporter() {
    if (transporter) return transporter;
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
        throw new Error("Email isn't configured: set SMTP_HOST, SMTP_USER and SMTP_PASS");
    }
    const port = Number(SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port,
        secure: port === 465, // 465 uses SSL from the start; 587 upgrades with STARTTLS
        auth: { user: SMTP_USER, pass: SMTP_PASS },
        // Fail fast rather than hold up a request or a cron run
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
    });
    return transporter;
}

// Plain-text copy for mail clients that don't show HTML (also helps deliverability)
const htmlToText = (html) => String(html ?? "")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, "$2 ($1)")
    .replace(/<\/(p|div|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();

// Logging must never turn a sent email into a reported failure. Returns the entry's id.
async function logEmail(entry) {
    try {
        return (await EmailLog.create(entry))._id;
    } catch (error) {
        console.error("Failed to write the email log:", error.message);
        return null;
    }
}

/**
 * Sends an HTML email and records it in the email log (Communications > Email log). The caller has
 * connected to the database. Resolves when the mail server accepted it, or throws an Error with a
 * readable message (callers decide whether a failure matters).
 * type:      "Reminders" | "PasswordReset" | "Test"
 * timeoutMs: give up waiting after this long; the email may still go out, and the log is then corrected
 */
async function sendEmail(email, subject, body, { type, sentBy, timeoutMs }) {
    const entry = { to: email, subject, type, sentBy, ...(["PasswordReset", "TechnicianCode"].includes(type) ? {} : { html: body }) }; // never keep a link or code that signs someone in
    if (process.env.SMS_DRY_RUN === "1") {
        console.log(`[SMS_DRY_RUN] email to ${email}: ${subject}`);
        await logEmail({ ...entry, status: "Sent" });
        return;
    }
    let timer, sending;
    try {
        sending = getTransporter().sendMail({
            from: process.env.MAIL_FROM || `Riverside Water <${process.env.SMTP_USER}>`,
            to: email,
            subject,
            html: body,
            text: htmlToText(body),
        });
        await (timeoutMs ? Promise.race([sending, new Promise((_, reject) => {
            timer = setTimeout(() => reject(Object.assign(new Error(`the mail server didn't answer within ${timeoutMs / 1000} seconds`), { late: true })), timeoutMs);
        })]) : sending);
    } catch (error) {
        console.error("Error sending email:", error.message);
        const id = await logEmail({ ...entry, status: "Failed", error: error.message });
        if (error.late) sending.then(() => id && EmailLog.updateOne({ _id: id }, { $set: { status: "Sent" }, $unset: { error: 1 } })).catch(() => {});
        throw new Error(`Email sending failed: ${error.message}`);
    } finally {
        clearTimeout(timer);
    }
    await logEmail({ ...entry, status: "Sent" });
}

export { sendSMS, sendEmail, htmlToText };