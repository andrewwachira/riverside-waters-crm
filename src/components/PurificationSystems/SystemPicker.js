"use client";
// Choose which of a client's purification systems a form is about (Forms 2 and 3).
// One system: shown as a line of text. Several: one option card each. None: a link to add one.

const fmt = (iso) => {
    if (!iso) return "";
    const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

export default function SystemPicker({ systems = [], loading = false, value, onChange, clientId }) {
    if (loading) return <p className="mt-3 text-sm text-body">Loading purification systems...</p>;
    if (!systems.length) {
        return (
            <p className="mt-3 rounded-xl border border-dashed border-stroke px-4 py-3 text-sm dark:border-strokedark">
                This client has no purification system yet. Add one with Form 1 (&ldquo;Add a system to an existing client&rdquo;)
                {clientId && <> or from <a href={`/dashboard/clients/${clientId}/systems/new`} className="font-medium text-primary hover:underline">the client&apos;s page</a></>}.
            </p>
        );
    }
    if (systems.length === 1) {
        const s = systems[0];
        return (
            <p className="mt-3 text-sm text-body dark:text-bodydark">
                Purification system: <span className="font-medium text-black dark:text-white">{s.label}</span> · installed {fmt(s.dateOfInstallation)}
                {!s.isActive && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-600">Inactive</span>}
            </p>
        );
    }
    return (
        <fieldset className="mt-4">
            <legend className="mb-2 block text-sm font-medium text-black dark:text-white">Which purification system?</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {systems.map((s) => {
                    const checked = value === s._id;
                    return (
                        <label key={s._id}
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${checked ? "border-primary ring-2 ring-primary/15" : "border-stroke hover:border-primary/50 dark:border-strokedark"} ${s.isActive ? "" : "opacity-70"}`}>
                            <input type="radio" name="purification-system" value={s._id} checked={checked} onChange={() => onChange(s._id)} className="mt-1" />
                            <span className="min-w-0">
                                <span className="block font-medium text-black dark:text-white">{s.typeName || "Type not set"}</span>
                                <span className="block truncate text-sm text-body dark:text-bodydark">{[s.residence, s.county].filter(Boolean).join(", ")}</span>
                                <span className="block text-xs text-body dark:text-bodydark">
                                    Installed {fmt(s.dateOfInstallation)}{!s.isActive && " · inactive"}
                                </span>
                            </span>
                        </label>
                    );
                })}
            </div>
        </fieldset>
    );
}
