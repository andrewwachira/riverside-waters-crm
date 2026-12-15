// Server-side helpers for finding the purification system a form or page is about.
import mongoose from "mongoose";
import PurificationSystem from "@/lib/db/models/PurificationSystem";
import SystemType from "@/lib/db/models/SystemType";
import Filter from "@/lib/db/models/Filter";
import { systemLabel } from "@/lib/utils/purificationSystems";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import { canonicalArea, canonicalCounty } from "@/lib/utils/areas";

const isId = (id) => mongoose.Types.ObjectId.isValid(String(id ?? ""));
const trim = (v) => String(v ?? "").trim().replace(/\s+/g, " ");

// "YYYY-MM-DD" (or a Date) -> midnight UTC of that day, the way installation dates are stored
export function toInstallDay(value) {
    if (!value) return null;
    const text = String(value).slice(0, 10);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00.000Z`) : new Date(value);
    return isNaN(d) ? null : d;
}
// The calendar day in Kenya as YYYY-MM-DD. Older installation dates were saved at midnight Kenyan
// time (21:00 the day before in UTC), so the UTC date would be a day early for those.
export const kenyanISODay = (value) => value ? new Date(value).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }) : "";
const sameDay = (stored, day) => stored && day && kenyanISODay(stored) === new Date(day).toISOString().slice(0, 10);

/**
 * Checks a purification system's form input.
 * input:    { systemTypeId, county, area, residence, dateOfInstallation, onsiteContact: { kind, name, phoneNumber } }
 * client:   { contactPerson } (to check a "secondary" onsite contact), or { secondaryName } for a client being created
 * existing: the system being edited, if any
 * Returns { fields, type } ready to save, or { error }.
 */
export async function checkSystemInput(input = {}, { client, existing } = {}) {
    if (!isId(input.systemTypeId)) return { error: "Choose the type of purification system." };
    const type = await SystemType.findById(input.systemTypeId).lean();
    const keepsOwnType = existing && String(existing.systemTypeId) === String(input.systemTypeId);
    if (!type || (type.isActive === false && !keepsOwnType)) return { error: "That purification system type is no longer offered. Choose another." };

    const county = canonicalCounty(input.county);
    const area = canonicalArea(county, input.area);
    const residence = trim(input.residence);
    if (!county) return { error: "Choose the county where the purification system is installed." };
    if (!area) return { error: "Choose or type the area where the purification system is installed." };
    if (!residence) return { error: "Enter the address where the purification system is installed (road, estate, building...)." };

    const dateOfInstallation = toInstallDay(input.dateOfInstallation);
    if (!dateOfInstallation) return { error: "Enter the date the purification system was installed." };
    if (dateOfInstallation > new Date()) return { error: "The installation date can't be in the future." };
    if (existing && !sameDay(existing.dateOfInstallation, dateOfInstallation) && await Filter.exists({ systemId: existing._id })) {
        return { error: "This purification system already has filter rounds counted from its installation date, so the date can't be changed here." };
    }

    const kind = ["primary", "secondary", "other"].includes(input.onsiteContact?.kind) ? input.onsiteContact.kind : "primary";
    const onsiteContact = { kind };
    const hasSecondary = !!trim(client?.contactPerson?.name ?? client?.secondaryName);
    if (kind === "secondary" && !hasSecondary) {
        return { error: "This client has no secondary contact. Choose the primary contact or add a new onsite contact." };
    }
    if (kind === "other") {
        onsiteContact.name = trim(input.onsiteContact?.name);
        if (!onsiteContact.name) return { error: "Enter the onsite contact's name." };
        onsiteContact.phoneNumber = normalizeKenyanPhone(input.onsiteContact?.phoneNumber);
        if (!onsiteContact.phoneNumber) return { error: "Enter a valid Kenyan mobile number for the onsite contact, e.g. 0712 345 678." };
    }
    return { type, fields: { systemTypeId: type._id, county, area, residence, dateOfInstallation, onsiteContact } };
}

/**
 * The client's purification system that `systemId` names, or the client's only system when no
 * id is given. Returns { system, systems } (systems = all of the client's, oldest first),
 * or { error } with a message for the admin.
 */
export async function resolveClientSystem(clientId, systemId) {
    const systems = await PurificationSystem.find({ clientId }).populate("systemTypeId", "name").sort({ createdAt: 1 }).lean();
    if (!systems.length) return { systems, error: "This client has no purification system yet. Add one from the client's page first." };
    if (systemId) {
        if (!isId(systemId)) return { systems, error: "That purification system no longer exists." };
        const system = systems.find((s) => String(s._id) === String(systemId));
        return system ? { system, systems } : { systems, error: "That purification system doesn't belong to this client." };
    }
    if (systems.length === 1) return { system: systems[0], systems };
    return { systems, error: "This client has more than one purification system. Choose which one." };
}

/**
 * Query for the records (filter rounds, tests) of one system. Records saved before systems existed
 * have no systemId: they belong to the client's first system.
 */
export function systemRecordsQuery(system, systems) {
    const isFirst = String(systems?.[0]?._id) === String(system._id);
    return isFirst
        ? { clientId: system.clientId, $or: [{ systemId: system._id }, { systemId: { $exists: false } }, { systemId: null }] }
        : { systemId: system._id };
}

/** "Aqua Afya at Embu" for a populated system */
export const labelOf = (system) => systemLabel({ typeName: system?.systemTypeId?.name, residence: system?.residence, county: system?.county });

/** What the forms show for each of a client's systems */
export const serializeSystemOption = (s) => ({
    _id: String(s._id),
    label: labelOf(s),
    typeName: s.systemTypeId?.name || null,
    county: s.county || "",
    area: s.area || "",
    residence: s.residence || "",
    dateOfInstallation: kenyanISODay(s.dateOfInstallation) || null, // YYYY-MM-DD
    isActive: s.isActive !== false,
});
