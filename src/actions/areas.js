'use server'
// The "Check areas" page: purification systems that have no area yet, with the area their location
// text suggests, and saving the county and area the office confirms. Each action checks the session.
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import Client from "@/lib/db/models/Client";
import PurificationSystem from "@/lib/db/models/PurificationSystem";
import AdminActivity from "@/lib/db/models/AdminActivity";
import "@/lib/db/models/SystemType";
import { suggestArea, canonicalArea, canonicalCounty, COUNTIES } from "@/lib/utils/areas";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const NO_AREA = { $or: [{ area: { $exists: false } }, { area: "" }, { area: null }] };
const name = (c) => `${String(c?.firstName ?? "").trim()} ${String(c?.lastName ?? "").trim()}`.trim();

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

/** How many systems still have no area (for the link on the clients page) */
export async function countSystemsWithoutArea() {
    try {
        if (!(await signedInAdmin())) return NOT_SIGNED_IN;
        await db.connect();
        return { status: 200, count: await PurificationSystem.countDocuments(NO_AREA) };
    } catch {
        return { status: 500, error: "Could not count the systems without an area." };
    }
}

/**
 * { status, systems: [{ _id, clientId, clientName, typeName, isActive, county, residence, suggestion: { county, area } | null }],
 *   usedAreas: { [county]: [areas already given to systems that aren't on the list] } }
 */
export async function getAreaReview() {
    try {
        if (!(await signedInAdmin())) return NOT_SIGNED_IN;
        await db.connect();
        const systems = await PurificationSystem.find(NO_AREA).populate("systemTypeId", "name").select("clientId systemTypeId county residence isActive").lean();
        const clients = new Map((await Client.find({ _id: { $in: systems.map((s) => s.clientId) } }).select("firstName lastName").lean()).map((c) => [String(c._id), c]));
        const rows = systems.map((s) => ({
            _id: String(s._id),
            clientId: String(s.clientId),
            clientName: name(clients.get(String(s.clientId))) || "Deleted client",
            typeName: s.systemTypeId?.name || null,
            isActive: s.isActive !== false,
            county: s.county || "",
            residence: s.residence || "",
            suggestion: suggestArea(s),
        }));
        // Areas with a suggestion first (quickest to confirm), then by area so neighbours sit together
        rows.sort((a, b) => (!!b.suggestion - !!a.suggestion) || String(a.suggestion?.area ?? "").localeCompare(String(b.suggestion?.area ?? "")) || a.clientName.localeCompare(b.clientName));

        const listed = new Set(COUNTIES.flatMap((c) => c.areas.map((a) => `${c.county}|${a}`)));
        const used = await PurificationSystem.aggregate([{ $match: { area: { $nin: [null, ""] } } }, { $group: { _id: { county: "$county", area: "$area" } } }]);
        const usedAreas = {};
        for (const { _id } of used) if (!listed.has(`${_id.county}|${_id.area}`)) (usedAreas[_id.county] ??= []).push(_id.area);

        return { status: 200, systems: rows, usedAreas };
    } catch {
        return { status: 500, error: "Could not load the systems without an area. Please refresh the page." };
    }
}

/**
 * Saves the county and area of several systems: items [{ systemId, county, area }].
 * Only systems that still have no area are changed, so two people checking at once don't overwrite each other.
 * Returns { status, saved: [systemId], error? }
 */
export async function saveSystemAreas(items = []) {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!Array.isArray(items) || !items.length) return { status: 422, error: "Nothing to save." };
        if (items.length > 400) return { status: 422, error: "Save fewer at a time." };
        const clean = [];
        for (const it of items) {
            if (!mongoose.Types.ObjectId.isValid(String(it?.systemId ?? ""))) return { status: 422, error: "One of the systems no longer exists. Refresh the page." };
            const county = canonicalCounty(it.county);
            const area = canonicalArea(county, it.area);
            if (!county || !area) return { status: 422, error: "Every ticked row needs a county and an area." };
            clean.push({ systemId: it.systemId, county, area });
        }
        await db.connect();
        const saved = [];
        for (const { systemId, county, area } of clean) {
            const r = await PurificationSystem.updateOne({ _id: systemId, ...NO_AREA }, { $set: { county, area } });
            if (r.modifiedCount) saved.push(systemId);
        }
        if (saved.length) {
            await new AdminActivity({ name: "AREAS CHECKED", activity: { admin: admin.name, adminId: admin._id, action: `Set the area of ${saved.length} purification system${saved.length === 1 ? "" : "s"}` }, date: Date.now() }).save();
        }
        return { status: 200, saved };
    } catch {
        return { status: 500, error: "Could not save the areas. Please try again." };
    }
}
