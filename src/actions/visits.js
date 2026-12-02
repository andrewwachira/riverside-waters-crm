'use server'
// Server actions for site visits (booked from the Scheduler) and the people who go on them.
// Each action checks the session itself: server actions can be called from any page URL.
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import Client from "@/lib/db/models/Client";
import PurificationSystem from "@/lib/db/models/PurificationSystem";
import "@/lib/db/models/SystemType";
import Technician from "@/lib/db/models/Technician";
import Visit from "@/lib/db/models/Visit";
import AdminActivity from "@/lib/db/models/AdminActivity";
import { syncVisit } from "@/lib/calendar/sync";
import { findVisits } from "@/lib/visits/server";
import { resolveClientSystem, serializeSystemOption } from "@/lib/purificationSystems/server";
import { reminderRecipient } from "@/lib/queue/reminders";
import { clientVars, getSystemTemplateBody, sendAndLog } from "@/lib/utils/messaging";
import { VISIT_TEMPLATE_KEY, renderTemplate } from "@/lib/utils/messageTemplates";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { VISIT_PURPOSES, formatTime, isDay, isPast, isTime, shortDay, visitVars } from "@/lib/utils/visits";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const VISIT_NOT_FOUND = { status: 404, error: "That visit no longer exists." };
const PERSON_NOT_FOUND = { status: 404, error: "That person is no longer on the list." };
const CASE_INSENSITIVE = { locale: "en", strength: 2 };
const MAX_NAME = 60, MAX_NOTES = 500;
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id ?? ""));
const trim = (v) => String(v ?? "").trim().replace(/\s+/g, " ");

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

function logActivity(admin, name, action) {
    return new AdminActivity({ name, activity: { admin: admin.name, adminId: admin._id, action }, date: Date.now() }).save();
}

// ---------- visits ----------

const contactFor = (system, client) => {
    const r = reminderRecipient(system, client);
    return { ...clientVars(r), phoneNumber: r.phoneNumber || "", phoneValid: !!normalizeKenyanPhone(r.phoneNumber) };
};

/**
 * What the booking form needs: who can go, the SMS wording and, once a client is chosen, their
 * purification systems with the person who would be texted.
 */
export const getVisitForm = async ({ clientId } = {}) => {
    try {
        if (!(await signedInAdmin())) return NOT_SIGNED_IN;
        await db.connect();
        const [team, template] = await Promise.all([
            Technician.find({ isActive: { $ne: false } }).sort({ name: 1 }).select("name").lean(),
            getSystemTemplateBody(VISIT_TEMPLATE_KEY),
        ]);
        const form = { status: 200, team: team.map((t) => ({ _id: String(t._id), name: t.name })), template, systems: [], contact: null };
        if (!clientId) return form;

        const client = isId(clientId) && await Client.findById(clientId).select("firstName lastName phoneNumber contactPerson").lean();
        if (!client) return { status: 404, error: "Client not found. The account may have been deleted." };
        const { systems = [] } = await resolveClientSystem(clientId);
        form.clientName = clientVars(client).fullName;
        form.contact = contactFor(null, client);
        form.systems = systems.map((s) => ({ ...serializeSystemOption(s), contact: contactFor(s, client) })).sort((a, b) => b.isActive - a.isActive);
        return form;
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

// Texts the client about a saved visit and records the outcome on it. Never throws: the visit is already booked.
async function textClient({ visit, client, system, admin }) {
    const sms = { at: new Date(), day: visit.day, time: visit.time };
    try {
        const recipient = reminderRecipient(system, client);
        const message = renderTemplate(await getSystemTemplateBody(VISIT_TEMPLATE_KEY), { ...clientVars(recipient), ...visitVars(visit) });
        const outcome = await sendAndLog({
            recipients: [{ clientId: client._id, firstName: recipient.firstName, lastName: recipient.lastName, phoneNumber: recipient.phoneNumber }],
            message,
            type: "Visit",
            sentBy: { adminId: admin._id, name: admin.name },
        });
        Object.assign(sms, outcome.sent ? { status: "Sent" } : { status: "Failed", error: outcome.results[0]?.error || "Not sent" });
        await Visit.updateOne({ _id: visit._id }, { $set: { sms } });
    } catch (error) {
        console.error("Visit SMS failed:", error);
        if (!sms.status) Object.assign(sms, { status: "Failed", error: error.message });
    }
    return { status: sms.status, error: sms.error };
}

/**
 * Books a visit, or changes a booked one (`id`). `text`: also text the client the day and time.
 * Returns { status, id, sms? } where sms is { status: "Sent" | "Failed", error }
 */
export const saveVisit = async ({ id, clientId, systemId, day, time, purpose, team, notes, text } = {}) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!isDay(day)) return { status: 422, error: "Choose the date of the visit." };
        if (!isTime(time)) return { status: 422, error: "Choose the time of the visit." };
        if (!VISIT_PURPOSES.includes(purpose)) return { status: 422, error: "Choose what the visit is for." };
        const cleanNotes = String(notes ?? "").trim();
        if (cleanNotes.length > MAX_NOTES) return { status: 422, error: `The notes are too long (maximum ${MAX_NOTES} characters).` };
        if (text && isPast(day, time)) return { status: 422, error: "That time has already passed, so the client can't be texted about it." };

        await db.connect();
        const existing = id ? isId(id) && await Visit.findById(id).lean() : null;
        if (id && !existing) return VISIT_NOT_FOUND;
        if (existing && existing.status !== "Booked") return { status: 409, error: `This visit is already marked as ${existing.status.toLowerCase()}.` };

        // A visit stays with its client: one for someone else is another visit
        const forClient = existing ? existing.clientId : clientId;
        const client = isId(forClient) && await Client.findById(forClient).select("firstName lastName phoneNumber contactPerson").lean();
        if (!client) return { status: 404, error: "Choose the client." };
        const system = systemId
            ? isId(systemId) && await PurificationSystem.findOne({ _id: systemId, clientId: client._id }).populate("systemTypeId", "name").lean()
            : null;
        if (systemId && !system) return { status: 404, error: "That purification system no longer exists." };
        if (!system && await PurificationSystem.exists({ clientId: client._id })) return { status: 422, error: "Choose the purification system." };
        const teamIds = [...new Set((Array.isArray(team) ? team : []).filter(isId).map(String))];
        const people = await Technician.find({ _id: { $in: teamIds } }).select("_id").lean();

        const fields = { systemId: system?._id, day, time, purpose, team: people.map((p) => p._id), notes: cleanNotes };
        const visit = existing
            ? await Visit.findOneAndUpdate({ _id: id, status: "Booked" }, { $set: fields }, { new: true, runValidators: true }).lean()
            : (await new Visit({ ...fields, clientId: client._id, bookedBy: { adminId: admin._id, name: admin.name } }).save()).toObject();
        if (!visit) return VISIT_NOT_FOUND;

        const [sms] = await Promise.all([text ? textClient({ visit, client, system, admin }) : undefined, syncVisit(visit._id)]);
        await logActivity(admin, existing ? "CHANGE VISIT" : "BOOK VISIT",
            `${existing ? "Changed the visit to" : "Booked a visit to"} ${clientVars(client).fullName}: ${purpose.toLowerCase()}, ${shortDay(day)} at ${formatTime(time)}`);
        return { status: existing ? 200 : 201, id: String(visit._id), sms };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

/** Marks a visit as Done or Cancelled, or puts it back to Booked. */
export const setVisitStatus = async (id, status) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!["Booked", "Done", "Cancelled"].includes(status)) return { status: 422, error: "Unknown status." };
        if (!isId(id)) return VISIT_NOT_FOUND;
        await db.connect();
        if (!(await Visit.updateOne({ _id: id }, { $set: { status } })).matchedCount) return VISIT_NOT_FOUND;
        const [[visit]] = await Promise.all([findVisits({ _id: id }), syncVisit(id)]);
        await logActivity(admin, "CHANGE VISIT", `Marked the visit to ${visit.clientName} on ${shortDay(visit.day)} as ${status.toLowerCase()}`);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

// ---------- the visit team ----------

/** Everyone on the list, active first: { status: 200, team: [{ _id, name, phoneNumber, isActive }] } */
export const getVisitTeam = async () => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, team: [] };
        await db.connect();
        const list = await Technician.find({}).lean();
        return {
            status: 200,
            team: list.map((t) => ({ _id: String(t._id), name: t.name, phoneNumber: t.phoneNumber || "", isActive: t.isActive !== false }))
                .sort((a, b) => (b.isActive - a.isActive) || a.name.localeCompare(b.name)),
        };
    } catch (error) {
        return { status: 500, error: error.message, team: [] };
    }
};

/** Adds a person, or changes one (`id`). Adding a name that was archived brings that person back. */
export const saveTeamMember = async ({ id, name: rawName, phoneNumber } = {}) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const name = trim(rawName);
        if (!name) return { status: 422, error: "Enter the person's name." };
        if (name.length > MAX_NAME) return { status: 422, error: `The name is too long (maximum ${MAX_NAME} characters).` };
        const phone = trim(phoneNumber) ? normalizeKenyanPhone(phoneNumber) : "";
        if (phone === null) return { status: 422, error: "Enter a valid Kenyan mobile number, e.g. 0712 345 678, or leave it empty." };
        if (id && !isId(id)) return PERSON_NOT_FOUND;

        await db.connect();
        const same = await Technician.findOne({ name, ...(id ? { _id: { $ne: id } } : {}) }).collation(CASE_INSENSITIVE).lean();
        if (same && (id || same.isActive !== false)) return { status: 409, error: `${same.name} is already on the list${same.isActive === false ? " (archived)" : ""}.` };

        if (id) {
            if (!await Technician.findByIdAndUpdate(id, { name, phoneNumber: phone })) return PERSON_NOT_FOUND;
            await logActivity(admin, "CHANGE VISIT TEAM", `Changed ${name}'s details`);
            return { status: 200, id, name };
        }
        if (same) {
            await Technician.updateOne({ _id: same._id }, { $set: { isActive: true, ...(phone ? { phoneNumber: phone } : {}) }, $unset: { archivedAt: 1 } });
            await logActivity(admin, "CHANGE VISIT TEAM", `Put ${same.name} back on the visit team`);
            return { status: 200, id: String(same._id), name: same.name };
        }
        const person = await new Technician({ name, phoneNumber: phone }).save();
        await logActivity(admin, "CHANGE VISIT TEAM", `Added ${name} to the visit team`);
        return { status: 201, id: String(person._id), name };
    } catch (error) {
        if (error?.code === 11000) return { status: 409, error: "That name is already on the list." };
        return { status: 500, error: error.message };
    }
};

/** Archives a person (no longer offered for new visits) or brings them back. */
export const setTeamMemberArchived = async (id, archived) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!isId(id)) return PERSON_NOT_FOUND;
        await db.connect();
        const person = await Technician.findByIdAndUpdate(id, archived
            ? { $set: { isActive: false, archivedAt: new Date() } }
            : { $set: { isActive: true }, $unset: { archivedAt: 1 } }).lean();
        if (!person) return PERSON_NOT_FOUND;
        await logActivity(admin, "CHANGE VISIT TEAM", archived ? `Took ${person.name} off the visit team` : `Put ${person.name} back on the visit team`);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};
