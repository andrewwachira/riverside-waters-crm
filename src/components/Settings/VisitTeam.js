"use client";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getVisitTeam, saveTeamMember, setTeamMemberArchived } from "@/actions/visits";
import { Icon, Panel } from "@/components/ui";

const input = "min-w-0 rounded-xl border border-stroke bg-transparent px-4 py-2.5 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 dark:border-strokedark dark:bg-form-input dark:text-white";
const small = "rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark";
const primary = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60";

function PersonForm({ person, busy, onSave, onCancel }) {
    const [name, setName] = useState(person?.name || "");
    const [phoneNumber, setPhoneNumber] = useState(person?.phoneNumber || "");
    const submit = async (e) => {
        e.preventDefault();
        if (await onSave({ id: person?._id, name, phoneNumber }) && !person) { setName(""); setPhoneNumber(""); }
    };
    return (
        <form onSubmit={submit} className="flex w-full flex-wrap gap-2">
            <input aria-label="Name" placeholder="Name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={`${input} flex-1 basis-40`} />
            <input aria-label="Phone number (optional)" placeholder="Phone (optional)" type="tel" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} className={`${input} flex-1 basis-40`} />
            <button type="submit" disabled={busy} className={primary}>{person ? "Save" : <><Icon name="plus" className="h-4 w-4" />Add</>}</button>
            {person && <button type="button" onClick={onCancel} className={small}>Cancel</button>}
        </form>
    );
}

// Settings section: the people offered when a site visit is booked. They need no admin account.
export default function VisitTeam({ index = 0 }) {
    const [team, setTeam] = useState(null); // null while loading
    const [error, setError] = useState("");
    const [editing, setEditing] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const res = await getVisitTeam().catch(() => ({ error: "Could not load the visit team" }));
        setError(res.error || "");
        setTeam(res.team || []);
    }, []);
    useEffect(() => { load(); }, [load]);

    const run = async (action, message) => {
        setBusy(true);
        const res = await action().catch(() => ({ error: "Could not save. Check your connection and try again." }));
        setBusy(false);
        if (res.error) { toast.error(res.error); return false; }
        toast.success(message);
        setEditing(null);
        await load();
        return true;
    };

    const active = (team || []).filter((t) => t.isActive), archived = (team || []).filter((t) => !t.isActive);
    const row = (t) => (
        <li key={t._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            {editing === t._id ? <PersonForm person={t} busy={busy} onSave={(p) => run(() => saveTeamMember(p), "Details saved")} onCancel={() => setEditing(null)} /> : (
                <>
                    <div className="min-w-0 flex-1">
                        <p className="font-medium text-black dark:text-white">{t.name}</p>
                        {t.phoneNumber && <a href={`tel:+${t.phoneNumber}`} className="text-xs hover:text-primary">{t.phoneNumber}</a>}
                    </div>
                    {t.isActive && <button type="button" onClick={() => setEditing(t._id)} className={small}>Edit</button>}
                    <button type="button" disabled={busy} onClick={() => run(() => setTeamMemberArchived(t._id, t.isActive), t.isActive ? `${t.name} archived` : `${t.name} is back on the list`)} className={small}>{t.isActive ? "Archive" : "Restore"}</button>
                </>
            )}
        </li>
    );

    return (
        <Panel index={index} icon="users" title="Visit team" count={team ? active.length : undefined}
            subtitle="Technicians and anyone else who goes on site visits. They don't need an admin account. Archive people who leave; past visits keep their names.">
            {!team ? <p className="text-sm">Loading...</p> : (
                <>
                    {error && <p className="mb-3 text-sm text-danger">{error}</p>}
                    <ul className="mb-5 divide-y divide-stroke rounded-xl border border-stroke dark:divide-strokedark dark:border-strokedark">
                        {active.length ? active.map(row) : <li className="px-4 py-3 text-sm">Nobody yet. Add the first person below.</li>}
                    </ul>
                    <PersonForm busy={busy} onSave={(p) => run(() => saveTeamMember(p), `${p.name.trim()} added`)} />
                    {archived.length > 0 && (
                        <details className="group mt-5">
                            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium hover:text-primary"><Icon name="archive" className="h-4 w-4" />Archived ({archived.length})</summary>
                            <ul className="mt-2 divide-y divide-stroke rounded-xl border border-dashed border-stroke dark:divide-strokedark dark:border-strokedark">{archived.map(row)}</ul>
                        </details>
                    )}
                </>
            )}
        </Panel>
    );
}
