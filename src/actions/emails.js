'use server'
// Server actions for the Communications page's email log.
// Each action checks the session itself: server actions can be called from any page URL.
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import EmailLog from "@/lib/db/models/EmailLog";
import { OFFICE_EMAIL, htmlToText, sendEmail } from "@/lib/utils/notificationService";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const PER_PAGE = 25;
const TYPES = ["Reminders", "PasswordReset", "TechnicianCode", "TeamSchedule", "Test"];

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

/** One page of the email log, newest first */
export const getEmailLogs = async ({ page = 1, type = "", status = "" } = {}) => {
    try {
        if (!(await signedInAdmin())) return NOT_SIGNED_IN;
        const query = {};
        if (TYPES.includes(type)) query.type = type;
        if (["Sent", "Failed"].includes(status)) query.status = status;
        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        await db.connect();
        const [total, failed, logs] = await Promise.all([
            EmailLog.countDocuments(query),
            EmailLog.countDocuments({ status: "Failed" }),
            EmailLog.find(query).sort({ createdAt: -1, _id: -1 }).skip((pageNum - 1) * PER_PAGE).limit(PER_PAGE).lean(),
        ]);
        return {
            status: 200, total, failed, pages: Math.max(1, Math.ceil(total / PER_PAGE)), office: OFFICE_EMAIL,
            logs: logs.map((l) => ({
                _id: String(l._id),
                createdAt: l.createdAt.toISOString(),
                to: l.to,
                subject: l.subject,
                type: l.type,
                status: l.status,
                error: l.error || "",
                sentBy: l.sentBy,
                text: l.html ? htmlToText(l.html) : "",
            })),
        };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

/** Sends the office a short email, to check that emails get through */
export const sendTestEmail = async () => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        await db.connect();
        await sendEmail(OFFICE_EMAIL, "Test email from the Riverside Water CMS",
            "<p>This is a test. If you can read it, emails from the Riverside Water CMS are arriving.</p>", { type: "Test", sentBy: admin.name });
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

/** Sends a failed email again, as a new entry in the log */
export const resendEmail = async (id) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!mongoose.Types.ObjectId.isValid(String(id ?? ""))) return { status: 404, error: "That email is no longer in the log." };
        await db.connect();
        const log = await EmailLog.findOne({ _id: id, status: "Failed" }).lean();
        if (!log?.html) return { status: 404, error: "That email can't be sent again." };
        await sendEmail(log.to, log.subject, log.html, { type: log.type, sentBy: admin.name });
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};
