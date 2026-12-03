'use server'
// Server actions for the Communications page (Riverside Water).
// Each action checks the session itself: server actions can be called from any page URL.
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import Client from "@/lib/db/models/Client";
import MessageLog from "@/lib/db/models/MessageLog";
import MessageTemplate from "@/lib/db/models/MessageTemplate";
import AdminActivity from "@/lib/db/models/AdminActivity";
import { sendAndLog } from "@/lib/utils/messaging";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { DEFAULT_REMINDER_TEMPLATE, MAX_MESSAGE_LENGTH, SYSTEM_TEMPLATES, isSystemTemplateKey } from "@/lib/utils/messageTemplates";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id ?? ""));

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

// ---------- sending ----------

/**
 * Sends a message to the chosen clients and logs each one.
 * {firstName}, {lastName} and {fullName} in the message are filled in per client.
 */
export const sendClientMessages = async ({ clientIds, message }) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const text = String(message ?? "").trim();
        if (!text) return { status: 422, error: "Write a message first." };
        if (text.length > MAX_MESSAGE_LENGTH) return { status: 422, error: `The message is too long (maximum ${MAX_MESSAGE_LENGTH} characters).` };
        const ids = [...new Set((Array.isArray(clientIds) ? clientIds : []).filter(isId).map(String))];
        if (!ids.length) return { status: 422, error: "Select at least one client." };

        await db.connect();
        const clients = await Client.find({ _id: { $in: ids } }).select("firstName lastName phoneNumber").lean();
        if (!clients.length) return { status: 404, error: "None of the selected clients exist any more." };

        const outcome = await sendAndLog({
            recipients: clients.map((c) => ({ clientId: c._id, firstName: c.firstName, lastName: c.lastName, phoneNumber: c.phoneNumber })),
            message: text,
            type: "Manual",
            sentBy: { adminId: admin._id, name: admin.name },
        });

        await new AdminActivity({
            name: "SEND SMS",
            activity: { admin: admin.name, adminId: admin._id, action: `Sent an SMS to ${outcome.sent} client(s)${outcome.failed ? `, ${outcome.failed} failed` : ""}` },
            date: Date.now(),
        }).save();

        return {
            status: outcome.failed && !outcome.sent ? 502 : 200,
            sent: outcome.sent,
            failed: outcome.failed,
            failures: outcome.results.filter((r) => r.status === "Failed").map((r) => ({ name: r.clientName, phoneNumber: r.phoneNumber, error: r.error })),
        };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

/**
 * Sends one Riverside Dental text to a phone number and logs it. Patients are not clients in this app;
 * the optional name is only kept in the log.
 */
export const sendDentalMessage = async ({ phoneNumber, name, message } = {}) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const phone = normalizeKenyanPhone(phoneNumber);
        if (!phone) return { status: 422, error: "Enter a valid Kenyan mobile number, e.g. 0712 345 678." };
        const text = String(message ?? "").trim();
        if (!text) return { status: 422, error: "Write a message first." };
        if (text.length > MAX_MESSAGE_LENGTH) return { status: 422, error: `The message is too long (maximum ${MAX_MESSAGE_LENGTH} characters).` };

        await db.connect();
        const outcome = await sendAndLog({
            recipients: [{ firstName: String(name ?? "").trim().slice(0, 80), phoneNumber: phone }],
            message: text,
            type: "Manual",
            organisation: "rsd",
            sentBy: { adminId: admin._id, name: admin.name },
        });
        if (!outcome.sent) return { status: 502, error: outcome.results[0]?.error || "The SMS gateway refused the message." };
        await logActivity(admin, "SEND SMS", `Sent a Riverside Dental SMS to ${phone}`);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

// ---------- logs ----------

/** One page of an organisation's message log, newest first, with optional search and filters. */
export const getMessageLogs = async ({ page = 1, limit = 25, search = "", type = "", status = "", clientId = "", organisation: org = "rsw" } = {}) => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, logs: [], total: 0 };
        const perPage = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
        const pageNum = Math.max(parseInt(page, 10) || 1, 1);

        const organisation = org === "rsd" ? "rsd" : "rsw";
        const query = { organisation };
        if (["Manual", "Reminder", "PastDue", "Visit", "Retry"].includes(type)) query.type = type;
        if (["Sent", "Failed"].includes(status)) query.status = status;
        if (isId(clientId)) query.clientId = clientId;
        const term = String(search ?? "").trim();
        if (term) {
            const pattern = { $regex: escapeRegex(term), $options: "i" };
            const or = [{ clientName: pattern }, { phoneNumber: pattern }, { message: pattern }];
            const digits = term.replace(/\D/g, "");
            if (digits.length >= 4 && digits.startsWith("0")) or.push({ phoneNumber: { $regex: "^254" + escapeRegex(digits.slice(1)) } });
            query.$or = or;
        }

        await db.connect();
        const [total, logs, sentCount, failedCount] = await Promise.all([
            MessageLog.countDocuments(query),
            MessageLog.find(query).sort({ createdAt: -1, _id: -1 }).skip((pageNum - 1) * perPage).limit(perPage).lean(),
            MessageLog.countDocuments({ organisation, status: "Sent" }),
            MessageLog.countDocuments({ organisation, status: "Failed" }),
        ]);

        return {
            status: 200,
            total,
            totals: { sent: sentCount, failed: failedCount },
            logs: logs.map((l) => ({
                _id: l._id.toString(),
                createdAt: l.createdAt?.toISOString(),
                type: l.type,
                status: l.status,
                clientId: l.clientId ? l.clientId.toString() : null,
                clientName: l.clientName || "",
                phoneNumber: l.phoneNumber,
                message: l.message,
                error: l.error || "",
                sentBy: l.sentBy?.name || "System",
                // short, readable version of the gateway's reply for troubleshooting
                gatewayResponse: l.gatewayResponse ? JSON.stringify(l.gatewayResponse).slice(0, 400) : "",
            })),
        };
    } catch (error) {
        return { status: 500, error: error.message, logs: [], total: 0 };
    }
};

// ---------- templates ----------

const serializeTemplate = (t) => ({
    _id: t._id ? t._id.toString() : null,
    key: t.key || null,
    name: t.name,
    body: t.body,
    isSystem: !!t.isSystem,
    updatedAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : null,
    updatedBy: t.updatedBy?.name || null,
});

/** The automatic templates (saved text or their defaults), then the custom templates. */
export const getTemplates = async () => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, templates: [] };
        await db.connect();
        const [saved, custom] = await Promise.all([
            MessageTemplate.find({ key: { $in: SYSTEM_TEMPLATES.map((t) => t.key) } }).lean(),
            MessageTemplate.find({ organisation: "rsw", isSystem: { $ne: true } }).sort({ name: 1 }).lean(),
        ]);
        const system = SYSTEM_TEMPLATES.map((def) => {
            const doc = saved.find((s) => s.key === def.key);
            return {
                ...(doc ? serializeTemplate(doc) : { _id: null, key: def.key, body: def.defaultBody, updatedAt: null, updatedBy: null }),
                name: def.name,
                description: def.description,
                defaultBody: def.defaultBody,
                required: def.required,
                isSystem: true,
            };
        });
        return { status: 200, templates: [...system, ...custom.map(serializeTemplate)], defaultReminder: DEFAULT_REMINDER_TEMPLATE };
    } catch (error) {
        return { status: 500, error: error.message, templates: [] };
    }
};

/** Creates or updates a template. Automatic templates are saved by their key. */
export const saveTemplate = async ({ id, key, name, body }) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const text = String(body ?? "").trim();
        const title = String(name ?? "").trim();
        if (!text) return { status: 422, error: "The template text can't be empty." };
        if (text.length > MAX_MESSAGE_LENGTH) return { status: 422, error: `The template is too long (maximum ${MAX_MESSAGE_LENGTH} characters).` };
        const updatedBy = { adminId: admin._id, name: admin.name };
        await db.connect();

        if (isSystemTemplateKey(key)) {
            const def = SYSTEM_TEMPLATES.find((t) => t.key === key);
            const left = def.required.filter((token) => !text.includes(token));
            if (left.length) return { status: 422, error: `This template must include ${left.join(" and ")}, otherwise the client won't know what is meant.` };
            await MessageTemplate.findOneAndUpdate(
                { key },
                { $set: { body: text, updatedBy }, $setOnInsert: { key, name: def.name, isSystem: true, organisation: "rsw" } },
                { upsert: true }
            );
            await logActivity(admin, "UPDATE SMS TEMPLATE", `Updated the "${def.name}" template`);
            return { status: 200 };
        }

        if (!title) return { status: 422, error: "Give the template a name." };
        if (id) {
            if (!isId(id)) return { status: 404, error: "Template not found." };
            const updated = await MessageTemplate.findOneAndUpdate({ _id: id, isSystem: { $ne: true } }, { name: title, body: text, updatedBy });
            if (!updated) return { status: 404, error: "Template not found." };
            await logActivity(admin, "UPDATE SMS TEMPLATE", `Updated SMS template "${title}"`);
        } else {
            await new MessageTemplate({ organisation: "rsw", name: title, body: text, updatedBy }).save();
            await logActivity(admin, "CREATE SMS TEMPLATE", `Created SMS template "${title}"`);
        }
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

/** Deletes a custom template (the automatic reminder template can't be deleted). */
export const deleteTemplate = async (id) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!isId(id)) return { status: 404, error: "Template not found." };
        await db.connect();
        const removed = await MessageTemplate.findOneAndDelete({ _id: id, isSystem: { $ne: true } });
        if (!removed) return { status: 404, error: "Template not found, or it's the automatic reminder template (which can't be deleted)." };
        await logActivity(admin, "DELETE SMS TEMPLATE", `Deleted SMS template "${removed.name}"`);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

function logActivity(admin, name, action) {
    return new AdminActivity({ name, activity: { admin: admin.name, adminId: admin._id, action }, date: Date.now() }).save();
}
