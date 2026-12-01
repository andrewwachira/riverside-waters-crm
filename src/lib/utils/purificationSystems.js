// Shared wording for purification systems (pages, server actions, SMS).

/** "Aqua Afya at Embu", or "Purification system at Embu" when the type isn't known */
export function systemLabel({ typeName, residence, county } = {}) {
    const place = residence || county;
    const name = typeName || "Purification system";
    return place ? `${name} at ${place}` : name;
}

/**
 * The onsite contact of a system, resolved against its client:
 * { kind, name, phoneNumber, label } where label is "Primary contact" / "Secondary contact" / "Onsite contact".
 */
export function resolveOnsiteContact(onsiteContact, client) {
    const kind = onsiteContact?.kind || "primary";
    if (kind === "secondary") {
        return { kind, label: "Secondary contact", name: client?.contactPerson?.name || "", phoneNumber: client?.contactPerson?.phoneNumber || "" };
    }
    if (kind === "other") {
        return { kind, label: "Onsite contact", name: onsiteContact?.name || "", phoneNumber: onsiteContact?.phoneNumber || "" };
    }
    const name = `${(client?.firstName || "").trim()} ${(client?.lastName || "").trim()}`.trim();
    return { kind: "primary", label: "Primary contact", name, phoneNumber: client?.phoneNumber || "" };
}

/** "Jane Doe (primary contact)" for activity logs */
export function describeOnsiteContact(onsiteContact, client) {
    const c = resolveOnsiteContact(onsiteContact, client);
    return `${c.name || "unnamed"} (${c.label.toLowerCase()})`;
}
