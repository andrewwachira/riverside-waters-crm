'use server'
// Server actions for the purification system types (Platinum Wasser, Aqua Afya, Curo, ...),
// managed from Settings. Each action checks the session itself.
// Types are never deleted: archiving one stops it being offered for new installations, while
// purification systems already installed keep it.
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import SystemType from "@/lib/db/models/SystemType";
import PurificationSystem from "@/lib/db/models/PurificationSystem";
import AdminActivity from "@/lib/db/models/AdminActivity";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const NOT_FOUND = { status: 404, error: "That purification system type no longer exists." };
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id ?? ""));
const CASE_INSENSITIVE = { locale: "en", strength: 2 };
const MAX_NAME = 60;

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

function logActivity(admin, name, action) {
    return new AdminActivity({ name, activity: { admin: admin.name, adminId: admin._id, action }, date: Date.now() }).save();
}

const cleanName = (name) => String(name ?? "").trim().replace(/\s+/g, " ");

function checkName(name) {
    if (!name) return "Enter the name of the purification system type.";
    if (name.length > MAX_NAME) return `The name is too long (maximum ${MAX_NAME} characters).`;
    return null;
}

const nameTaken = (name, exceptId) => SystemType.findOne({ name, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .collation(CASE_INSENSITIVE).select("_id name isActive").lean();

/**
 * All types, active first, each with how many purification systems use it.
 * Returns { status: 200, types: [{ _id, name, isActive, archivedAt, systems }] }
 */
export const getSystemTypes = async () => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, types: [] };
        await db.connect();
        const [types, counts] = await Promise.all([
            SystemType.find({}).lean(),
            PurificationSystem.aggregate([{ $group: { _id: "$systemTypeId", n: { $sum: 1 } } }]),
        ]);
        const used = new Map(counts.map((c) => [String(c._id), c.n]));
        const list = types
            .map((t) => ({
                _id: String(t._id),
                name: t.name,
                isActive: t.isActive !== false,
                archivedAt: t.archivedAt ? t.archivedAt.toISOString() : null,
                systems: used.get(String(t._id)) || 0,
            }))
            .sort((a, b) => (b.isActive - a.isActive) || a.name.localeCompare(b.name));
        return { status: 200, types: list, untyped: used.get("null") || 0 };
    } catch (error) {
        return { status: 500, error: error.message, types: [] };
    }
};

/** Adds a new type. Adding a name that was archived brings that type back instead. */
export const addSystemType = async (rawName) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const name = cleanName(rawName);
        const problem = checkName(name);
        if (problem) return { status: 422, error: problem };
        await db.connect();

        const existing = await nameTaken(name);
        if (existing && existing.isActive !== false) return { status: 409, error: `"${existing.name}" is already on the list.` };
        if (existing) {
            await SystemType.updateOne({ _id: existing._id }, { $set: { isActive: true }, $unset: { archivedAt: 1 } });
            await logActivity(admin, "RESTORE SYSTEM TYPE", `Restored the purification system type "${existing.name}"`);
            return { status: 200, restored: true, name: existing.name };
        }
        await new SystemType({ name }).save();
        await logActivity(admin, "ADD SYSTEM TYPE", `Added the purification system type "${name}"`);
        return { status: 201, name };
    } catch (error) {
        if (error?.code === 11000) return { status: 409, error: "That name is already on the list." };
        return { status: 500, error: error.message };
    }
};

/** Renames a type (every purification system of that type shows the new name). */
export const renameSystemType = async (id, rawName) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!isId(id)) return NOT_FOUND;
        const name = cleanName(rawName);
        const problem = checkName(name);
        if (problem) return { status: 422, error: problem };
        await db.connect();
        if (await nameTaken(name, id)) return { status: 409, error: `"${name}" is already on the list.` };
        const before = await SystemType.findByIdAndUpdate(id, { name }).lean();
        if (!before) return NOT_FOUND;
        if (before.name !== name) await logActivity(admin, "RENAME SYSTEM TYPE", `Renamed the purification system type "${before.name}" to "${name}"`);
        return { status: 200 };
    } catch (error) {
        if (error?.code === 11000) return { status: 409, error: "That name is already on the list." };
        return { status: 500, error: error.message };
    }
};

/** Archives a type (no longer offered for new installations) or brings it back. */
export const setSystemTypeArchived = async (id, archived) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!isId(id)) return NOT_FOUND;
        await db.connect();
        const update = archived
            ? { $set: { isActive: false, archivedAt: new Date() } }
            : { $set: { isActive: true }, $unset: { archivedAt: 1 } };
        const type = await SystemType.findByIdAndUpdate(id, update).lean();
        if (!type) return NOT_FOUND;
        await logActivity(admin, archived ? "ARCHIVE SYSTEM TYPE" : "RESTORE SYSTEM TYPE",
            `${archived ? "Archived" : "Restored"} the purification system type "${type.name}"`);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};
