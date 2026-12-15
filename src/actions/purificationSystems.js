'use server'
// Server actions for a client's purification systems: add one, edit it, deactivate / reactivate it.
// Each action checks the session itself: server actions can be called from any page URL.
import mongoose from "mongoose";
import db from "@/lib/db";
import { auth } from "@/auth";
import Client from "@/lib/db/models/Client";
import Filter from "@/lib/db/models/Filter";
import SystemType from "@/lib/db/models/SystemType";
import PurificationSystem from "@/lib/db/models/PurificationSystem";
import AdminActivity from "@/lib/db/models/AdminActivity";
import { describeOnsiteContact, systemLabel } from "@/lib/utils/purificationSystems";
import { checkSystemInput, resolveClientSystem, serializeSystemOption, kenyanISODay } from "@/lib/purificationSystems/server";

const NOT_SIGNED_IN = { status: 401, error: "This operation is only possible if you are logged in as an admin" };
const CLIENT_NOT_FOUND = { status: 404, error: "Client not found. The account may have been deleted." };
const SYSTEM_NOT_FOUND = { status: 404, error: "That purification system no longer exists." };
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id ?? ""));
const trim = (v) => String(v ?? "").trim().replace(/\s+/g, " ");

async function signedInAdmin() {
    const user = (await auth())?.user;
    return user?._id ? user : null;
}

function logActivity(admin, name, action) {
    return new AdminActivity({ name, activity: { admin: admin.name, adminId: admin._id, action }, date: Date.now() }).save();
}

const clientName = (c) => `${trim(c.firstName)} ${trim(c.lastName)}`.trim();

/**
 * A client's purification systems for the forms (choose which system a round or test is for).
 * Returns { status: 200, systems: [{ _id, label, typeName, county, residence, dateOfInstallation, isActive }] }
 */
export const getClientSystems = async (clientId) => {
    try {
        if (!(await signedInAdmin())) return { ...NOT_SIGNED_IN, systems: [] };
        if (!isId(clientId)) return { ...CLIENT_NOT_FOUND, systems: [] };
        await db.connect();
        const { systems = [] } = await resolveClientSystem(clientId);
        // Active systems first
        const list = systems.map(serializeSystemOption).sort((a, b) => b.isActive - a.isActive);
        return { status: 200, systems: list };
    } catch (error) {
        return { status: 500, error: error.message, systems: [] };
    }
};

/**
 * What the add / edit purification system form needs: the client (with its two contacts),
 * the types to choose from (active ones, plus the system's own type if it was archived since),
 * and, when editing, the system itself.
 */
export const getPurificationSystemForm = async ({ clientId, systemId } = {}) => {
    try {
        if (!(await signedInAdmin())) return NOT_SIGNED_IN;
        if (!isId(clientId)) return CLIENT_NOT_FOUND;
        await db.connect();
        const client = await Client.findById(clientId).select("firstName lastName phoneNumber contactPerson county residence").lean();
        if (!client) return CLIENT_NOT_FOUND;

        let system = null;
        if (systemId) {
            if (!isId(systemId)) return SYSTEM_NOT_FOUND;
            system = await PurificationSystem.findOne({ _id: systemId, clientId }).lean();
            if (!system) return SYSTEM_NOT_FOUND;
        }
        const types = await SystemType.find({ $or: [{ isActive: true }, ...(system?.systemTypeId ? [{ _id: system.systemTypeId }] : [])] })
            .sort({ name: 1 }).lean();
        const hasRounds = system ? !!(await Filter.exists({ systemId: system._id })) : false;
        const otherSystems = await PurificationSystem.countDocuments({ clientId, ...(system ? { _id: { $ne: system._id } } : {}) });

        return {
            status: 200,
            client: {
                _id: String(client._id),
                name: clientName(client),
                phoneNumber: client.phoneNumber,
                secondary: { name: client.contactPerson?.name || "", phoneNumber: client.contactPerson?.phoneNumber || "" },
                county: client.county || "",
                residence: client.residence || "",
            },
            types: types.map((t) => ({ _id: String(t._id), name: t.name, isActive: t.isActive !== false })),
            system: system && {
                _id: String(system._id),
                systemTypeId: system.systemTypeId ? String(system.systemTypeId) : "",
                county: system.county || "",
                area: system.area || "",
                residence: system.residence || "",
                dateOfInstallation: kenyanISODay(system.dateOfInstallation),
                onsiteContact: {
                    kind: system.onsiteContact?.kind || "primary",
                    name: system.onsiteContact?.name || "",
                    phoneNumber: system.onsiteContact?.phoneNumber || "",
                },
                isActive: system.isActive !== false,
            },
            hasRounds,
            otherSystems,
        };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

/**
 * Adds a purification system to a client, or edits one (systemId given).
 * input: { clientId, systemId?, systemTypeId, county, residence, dateOfInstallation: "YYYY-MM-DD",
 *          onsiteContact: { kind: "primary" | "secondary" | "other", name, phoneNumber } }
 */
export const savePurificationSystem = async (input = {}) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        const { clientId, systemId } = input;
        if (!isId(clientId)) return CLIENT_NOT_FOUND;
        await db.connect();
        const client = await Client.findById(clientId).select("firstName lastName contactPerson").lean();
        if (!client) return CLIENT_NOT_FOUND;

        let existing = null;
        if (systemId) {
            if (!isId(systemId)) return SYSTEM_NOT_FOUND;
            existing = await PurificationSystem.findOne({ _id: systemId, clientId }).lean();
            if (!existing) return SYSTEM_NOT_FOUND;
        }

        const { fields, type, error } = await checkSystemInput(input, { client, existing });
        if (error) return { status: 422, error };
        const { onsiteContact } = fields;
        const label = systemLabel({ typeName: type.name, residence: fields.residence });
        if (existing) {
            await PurificationSystem.updateOne({ _id: existing._id }, { $set: fields });
            await logActivity(admin, "PURIFICATION SYSTEM UPDATE", `Updated the ${label} purification system of ${clientName(client)} (onsite contact: ${describeOnsiteContact(onsiteContact, client)})`);
            return { status: 200, systemId: String(existing._id) };
        }
        const created = await new PurificationSystem({ clientId: client._id, ...fields, isActive: true }).save();
        await logActivity(admin, "PURIFICATION SYSTEM ADDED", `Added a ${label} purification system for ${clientName(client)}`);
        return { status: 201, systemId: String(created._id) };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};

/** Deactivates a purification system (removed or replaced: keeps its history, gets no reminders) or brings it back. */
export const setPurificationSystemActive = async ({ systemId, active }) => {
    try {
        const admin = await signedInAdmin();
        if (!admin) return NOT_SIGNED_IN;
        if (!isId(systemId)) return SYSTEM_NOT_FOUND;
        await db.connect();
        const system = await PurificationSystem.findById(systemId).populate("systemTypeId", "name").lean();
        if (!system) return SYSTEM_NOT_FOUND;
        const client = await Client.findById(system.clientId).select("firstName lastName").lean();
        const update = active ? { $set: { isActive: true }, $unset: { deactivatedAt: 1 } } : { $set: { isActive: false, deactivatedAt: new Date() } };
        await PurificationSystem.updateOne({ _id: system._id }, update);
        const label = systemLabel({ typeName: system.systemTypeId?.name, residence: system.residence });
        await logActivity(admin, active ? "PURIFICATION SYSTEM REACTIVATED" : "PURIFICATION SYSTEM DEACTIVATED",
            `${active ? "Reactivated" : "Deactivated"} the ${label} purification system of ${client ? clientName(client) : "a deleted client"}`);
        return { status: 200 };
    } catch (error) {
        return { status: 500, error: error.message };
    }
};
