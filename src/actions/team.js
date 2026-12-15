'use server'
// Technicians' own actions (the /team pages): signing in with a code, signing out, and their visits.
// Nothing here gives access to anything but the signed-in technician's own visits.
import db from "@/lib/db";
import Technician from "@/lib/db/models/Technician";
import TechnicianCode from "@/lib/db/models/TechnicianCode";
import Visit from "@/lib/db/models/Visit";
import { findVisits } from "@/lib/visits/server";
import { syncVisit } from "@/lib/calendar/sync";
import { sendEmail, sendSMS } from "@/lib/utils/notificationService";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { dayKey, todayKey } from "@/lib/utils/schedule";
import { CODE_MINUTES, MAX_CODE_ATTEMPTS, currentTechnician, endSession, hashCode, newCode, sameHash, startSession } from "@/lib/technicians/session";

const SENT = "If that number or email belongs to someone on the visit team who may sign in, a code is on its way.";
const WRONG = { status: 401, error: "That code isn't right, or it has expired. Check it, or ask for a new one." };
const WAIT_SECONDS = 60, PER_HOUR = 5;
const MAX_OPEN_REQUESTS = 20; // new people waiting for the office; more are refused, so the list can't be flooded
const ASKED = "Thanks. The office will look at your request. Once they approve it, sign in with your phone number.";

/** The person a phone number or email names, if they may sign in */
async function findByLogin(login) {
    const text = String(login ?? "").trim();
    if (!text) return null;
    await db.connect();
    const query = text.includes("@") ? { email: text.toLowerCase() } : { phoneNumber: normalizeKenyanPhone(text) || "-" };
    return Technician.findOne({ ...query, isActive: { $ne: false }, canSignIn: true }).lean();
}

/**
 * Someone asks to join the visit team (public, nothing is texted). The office approves or declines it in
 * Settings, under Visit team; only then can they sign in, with a code texted to the phone given here.
 * Someone already on the list (same phone) gets their request marked on their own record.
 */
export async function requestToJoin({ name: rawName, phoneNumber, email: rawEmail } = {}) {
    try {
        const name = String(rawName ?? "").trim().replace(/\s+/g, " ");
        if (!name) return { status: 422, error: "Enter your name." };
        if (name.length > 60) return { status: 422, error: "The name is too long." };
        const phone = normalizeKenyanPhone(phoneNumber);
        if (!phone) return { status: 422, error: "Enter your Kenyan mobile number, e.g. 0712 345 678. Your sign-in codes are texted to it." };
        const email = String(rawEmail ?? "").trim().toLowerCase();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 422, error: "Enter a valid email address, or leave it empty." };

        await db.connect();
        const known = await Technician.findOne({ phoneNumber: phone }).lean();
        if (known) {
            // Already able to sign in: nothing to ask. The answer stays the same, so this can't be used to look people up.
            if (!(known.isActive !== false && known.canSignIn) && !known.joinRequestedAt) await Technician.updateOne({ _id: known._id }, { $set: { joinRequestedAt: new Date() } });
            return { status: 200, message: ASKED };
        }
        if (email && await Technician.exists({ email })) return { status: 409, error: "That email is already on the team list with another phone number. Call the office." };
        if (await Technician.exists({ name }).collation({ locale: "en", strength: 2 })) return { status: 409, error: `Someone named ${name} is already on the team list. Call the office to add your number.` };
        if (await Technician.countDocuments({ joinRequestedAt: { $ne: null }, isActive: false, archivedAt: null }) >= MAX_OPEN_REQUESTS)
            return { status: 429, error: "The office has a lot of requests waiting. Please call the office." };
        await Technician.create({ name, phoneNumber: phone, email: email || undefined, isActive: false, joinRequestedAt: new Date() });
        return { status: 201, message: ASKED };
    } catch (error) {
        if (error?.code === 11000) return { status: 409, error: "Someone with that name is already on the team list. Call the office." };
        return { status: 500, error: "Something went wrong. Try again, or call the office." };
    }
}

const masked = (phone) => `0${phone.slice(3, 4)}** *** ${phone.slice(-3)}`;

/**
 * Sends a 6-digit code: by SMS to the person's phone, or by email when they have no phone.
 * The answer is the same whether or not the login is known, so the page can't be used to find out who is on the team.
 */
export async function requestCode({ login } = {}) {
    try {
        if (!String(login ?? "").trim()) return { status: 422, error: "Enter your phone number or email." };
        const tech = await findByLogin(login);
        if (!tech || (!tech.phoneNumber && !tech.email)) return { status: 200, message: SENT };

        const recent = await TechnicianCode.find({ technicianId: tech._id, createdAt: { $gte: new Date(Date.now() - 3600e3) } }).sort({ createdAt: -1 }).select("createdAt").lean();
        if (recent[0] && Date.now() - recent[0].createdAt < WAIT_SECONDS * 1000) return { status: 429, error: "A code was just sent. Wait a minute before asking for another." };
        if (recent.length >= PER_HOUR) return { status: 429, error: "Too many codes asked for. Try again in an hour, or call the office." };

        const code = newCode();
        const viaSms = !!tech.phoneNumber;
        await TechnicianCode.updateMany({ technicianId: tech._id, usedAt: null }, { $set: { usedAt: new Date() } }); // only the newest works
        await TechnicianCode.create({ technicianId: tech._id, codeHash: hashCode(tech._id, code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60e3), sentTo: viaSms ? "sms" : "email" });
        const text = `Your Riverside Water sign-in code is ${code}. It expires in ${CODE_MINUTES} minutes. Don't share it.`;
        if (viaSms) await sendSMS(tech.phoneNumber, text);
        else await sendEmail(tech.email, "Your Riverside Water sign-in code", `<p>${text}</p>`, { type: "TechnicianCode", timeoutMs: 20000 });
        return { status: 200, message: SENT, sentTo: viaSms ? `a text to ${masked(tech.phoneNumber)}` : "an email" };
    } catch (error) {
        console.error("Technician code not sent:", error.message);
        return { status: 500, error: "The code couldn't be sent. Try again, or call the office." };
    }
}

/** Checks the code and signs the person in on this phone for 30 days */
export async function verifyCode({ login, code } = {}) {
    try {
        const digits = String(code ?? "").replace(/\D/g, "");
        if (digits.length !== 6) return { status: 422, error: "Enter the 6-digit code." };
        const tech = await findByLogin(login);
        if (!tech) return WRONG;
        const pending = await TechnicianCode.findOne({ technicianId: tech._id, usedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
        if (!pending || pending.attempts >= MAX_CODE_ATTEMPTS) return WRONG;
        if (!sameHash(pending.codeHash, hashCode(tech._id, digits))) {
            pending.attempts += 1;
            if (pending.attempts >= MAX_CODE_ATTEMPTS) pending.usedAt = new Date();
            await pending.save();
            return pending.usedAt ? { status: 401, error: "Too many wrong tries. Ask for a new code." } : WRONG;
        }
        pending.usedAt = new Date();
        await pending.save();
        await Technician.updateOne({ _id: tech._id }, { $set: { lastSignInAt: new Date() } });
        startSession(tech);
        return { status: 200 };
    } catch (error) {
        console.error("Technician sign-in failed:", error.message);
        return { status: 500, error: "Could not sign you in. Try again." };
    }
}

export async function signOutTechnician() {
    endSession();
    return { status: 200 };
}

/**
 * The signed-in technician's visits from today to 30 days ahead (cancelled ones left out), with only what
 * they need on site. { status, name, today, visits: [...] }
 */
const LATE_DAYS = 3; // earlier visits still not marked done are shown for this many days
const daysBefore = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const MAX_NOTE = 500;

/**
 * Marks one of the signed-in person's visits as done (on the day or after it), with an optional note for
 * the office. The office then records the filters on the client's page, as before.
 */
export async function markVisitDone({ id, note } = {}) {
    try {
        const tech = await currentTechnician();
        if (!tech) return { status: 401, error: "Please sign in again." };
        if (!/^[a-f\d]{24}$/i.test(String(id))) return { status: 404, error: "That visit wasn't found." };
        const text = String(note ?? "").trim();
        if (text.length > MAX_NOTE) return { status: 422, error: `Keep the note under ${MAX_NOTE} characters.` };
        const visit = await Visit.findOne({ _id: id, team: tech._id }).select("day status").lean();
        if (!visit) return { status: 404, error: "That visit wasn't found. Refresh your visits." };
        if (visit.status !== "Booked") return { status: 409, error: visit.status === "Done" ? "It's already marked done." : "The office cancelled this visit." };
        if (visit.day > todayKey()) return { status: 422, error: "You can mark it done on the day of the visit." };
        await Visit.updateOne({ _id: id, status: "Booked" }, { $set: { status: "Done", done: { at: new Date(), by: tech.name, technicianId: tech._id, ...(text ? { note: text } : {}) } } });
        await syncVisit(id);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: "Could not save. Check your connection and try again." };
    }
}

/** Undoes the signed-in person's own "done", the same day it was marked (e.g. tapped by mistake). */
export async function undoVisitDone(id) {
    try {
        const tech = await currentTechnician();
        if (!tech) return { status: 401, error: "Please sign in again." };
        if (!/^[a-f\d]{24}$/i.test(String(id))) return { status: 404, error: "That visit wasn't found." };
        const visit = await Visit.findOne({ _id: id, team: tech._id, status: "Done", "done.technicianId": tech._id }).select("done").lean();
        if (!visit || dayKey(visit.done.at) !== todayKey()) return { status: 409, error: "Only the office can change this now. Call them." };
        await Visit.updateOne({ _id: id }, { $set: { status: "Booked" }, $unset: { done: 1 } });
        await syncVisit(id);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: "Could not save. Check your connection and try again." };
    }
}

export async function getMyVisits() {
    try {
        const tech = await currentTechnician();
        if (!tech) return { status: 401, error: "Please sign in again." };
        const today = todayKey();
        const end = new Date(`${today}T12:00:00Z`);
        end.setUTCDate(end.getUTCDate() + 29); // the longest tab: today and the next 29 days
        // From today on, plus the last few days' visits nobody has marked done yet
        const visits = await findVisits({ team: tech._id, $or: [
            { status: { $ne: "Cancelled" }, day: { $gte: today, $lte: end.toISOString().slice(0, 10) } },
            { status: "Booked", day: { $gte: daysBefore(today, LATE_DAYS), $lt: today } },
        ] });
        return {
            status: 200,
            name: tech.name,
            today,
            visits: visits.map((v) => ({
                _id: v._id, day: v.day, time: v.time, purpose: v.purpose, status: v.status,
                clientName: v.clientName, place: v.place, address: v.address, area: v.area,
                contactName: v.contactName, phoneNumber: v.phoneNumber,
                notes: v.notes, trip: v.trip,
                done: v.done ? { at: v.done.at, by: v.done.by, note: v.done.note, mine: v.done.technicianId === String(tech._id) } : null,
                team: v.team.filter((t) => t._id !== String(tech._id)).map((t) => t.name),
            })),
        };
    } catch (error) {
        return { status: 500, error: "Could not load your visits. Pull down to try again." };
    }
}
