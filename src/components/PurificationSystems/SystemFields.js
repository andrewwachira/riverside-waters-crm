"use client";
// The fields of one purification system: type, county, location, installation date and onsite
// contact. Used by Form 1 and by the add / edit purification system page.

export const NEW_CONTACT = "other";
export const EMPTY_SYSTEM = { systemTypeId: "", county: "", residence: "", dateOfInstallation: "", contactKind: "primary", contactName: "", contactPhone: "" };
export const todayISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });

export const inputClass = "w-full rounded-xl border border-stroke bg-transparent px-4 py-2.5 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-gray-2 dark:border-strokedark dark:bg-form-input dark:text-white dark:disabled:bg-meta-4";

export function Field({ label, htmlFor, hint, required, children }) {
    return (
        <div>
            <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-black dark:text-white">
                {label}{required && <span className="text-meta-1"> *</span>}
            </label>
            {children}
            {hint && <p className="mt-1 text-xs text-body dark:text-bodydark">{hint}</p>}
        </div>
    );
}

/** The input shape savePurificationSystem / createClientWithSystem expect */
export const systemPayload = (v) => ({
    systemTypeId: v.systemTypeId,
    county: v.county,
    residence: v.residence,
    dateOfInstallation: v.dateOfInstallation,
    onsiteContact: { kind: v.contactKind, name: v.contactName, phoneNumber: v.contactPhone },
});

/** A message for the first missing / invalid field, or null */
export function systemProblem(v, validatePhone) {
    if (!v.systemTypeId) return "Choose the type of purification system";
    if (!v.county.trim()) return "Enter the county where the purification system is installed";
    if (!v.residence.trim()) return "Enter where the purification system is installed";
    if (!v.dateOfInstallation) return "Enter the date the purification system was installed";
    if (v.contactKind === NEW_CONTACT) {
        if (!v.contactName.trim()) return "Enter the onsite contact's name";
        const ok = validatePhone(v.contactPhone);
        if (ok !== true) return typeof ok === "string" ? ok : "Enter a valid Kenyan mobile number for the onsite contact";
    }
    return null;
}

/**
 * value / onChange: the fields above (EMPTY_SYSTEM shape)
 * types:   [{ _id, name, isActive }]
 * primary: { name, phoneNumber } and secondary: { name, phoneNumber } of the client, for the contact choice
 * savedOther: an existing "other" onsite contact, shown by name in the choice
 * dateLocked: the installation date can't change (the system has filter rounds)
 * idPrefix: keeps element ids unique when the fields appear twice on a page
 */
export default function SystemFields({ value, onChange, types = [], primary, secondary, savedOther, dateLocked = false, idPrefix = "system" }) {
    const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
    const id = (name) => `${idPrefix}-${name}`;
    const contactLabel = (name, phone) => [name, phone].filter(Boolean).join(" · ");

    return (
        <div className="space-y-5">
            <Field label="Type of purification system" htmlFor={id("type")} required
                hint={types.length ? null : "No types yet: add them in Settings first."}>
                <select id={id("type")} value={value.systemTypeId} onChange={set("systemTypeId")} className={inputClass}>
                    <option value="">Choose a type...</option>
                    {types.map((t) => <option key={t._id} value={t._id}>{t.name}{t.isActive ? "" : " (archived)"}</option>)}
                </select>
            </Field>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <Field label="County" htmlFor={id("county")} required>
                    <input id={id("county")} value={value.county} onChange={set("county")} placeholder="e.g. Nairobi" className={inputClass} />
                </Field>
                <Field label="Location" htmlFor={id("residence")} required hint="Estate, building or area where it is installed">
                    <input id={id("residence")} value={value.residence} onChange={set("residence")} placeholder="e.g. Westlands" className={inputClass} />
                </Field>
            </div>

            <Field label="Date of installation" htmlFor={id("date")} required
                hint={dateLocked ? "Filter rounds are counted from this date, so it can't be changed here." : null}>
                <input id={id("date")} type="date" max={todayISO()} value={value.dateOfInstallation}
                    onChange={set("dateOfInstallation")} disabled={dateLocked} className={inputClass} />
            </Field>

            <Field label="Choose an onsite contact for this purification system" htmlFor={id("contact")}
                hint="The person to deal with at this location. This system's filter reminders are sent to them.">
                <select id={id("contact")} value={value.contactKind} onChange={set("contactKind")} className={inputClass}>
                    <option value="primary">Primary contact{primary?.name || primary?.phoneNumber ? `: ${contactLabel(primary.name, primary.phoneNumber)}` : ""}</option>
                    <option value="secondary" disabled={!secondary?.name}>
                        Secondary contact: {secondary?.name ? contactLabel(secondary.name, secondary.phoneNumber) : "none recorded"}
                    </option>
                    <option value={NEW_CONTACT}>
                        {savedOther?.name ? `Onsite contact: ${contactLabel(savedOther.name, savedOther.phoneNumber)}` : "+ Add a new onsite contact"}
                    </option>
                </select>
            </Field>

            {value.contactKind === NEW_CONTACT && (
                <div className="grid grid-cols-1 gap-5 rounded-xl bg-gray-2 p-4 dark:bg-meta-4 sm:grid-cols-2">
                    <Field label="Onsite contact's name" htmlFor={id("contactName")} required>
                        <input id={id("contactName")} value={value.contactName} onChange={set("contactName")} placeholder="e.g. Jane Wanjiku" className={inputClass} />
                    </Field>
                    <Field label="Onsite contact's phone" htmlFor={id("contactPhone")} required>
                        <input id={id("contactPhone")} type="tel" value={value.contactPhone} onChange={set("contactPhone")} placeholder="0712 345 678" className={inputClass} />
                    </Field>
                </div>
            )}
        </div>
    );
}
