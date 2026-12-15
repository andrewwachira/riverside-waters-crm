"use client";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getVisitTeam, saveTeamMember, setTeamMemberArchived, setTeamMemberSignIn, signOutTeamMember, answerJoinRequest } from "@/actions/visits";
import Toggle from "./Toggle";
import { Icon, Panel } from "@/components/ui";

const input = "min-w-0 rounded-xl border border-stroke bg-transparent px-4 py-2.5 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 dark:border-strokedark dark:bg-form-input dark:text-white";
const small = "rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-60 dark:border-strokedark";
const primary = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60";

function PersonForm({ person, busy, onSave, onCancel }) {
    const [name, setName] = useState(person?.name || "");
    const [phoneNumber, setPhoneNumber] = useState(person?.phoneNumber || "");
    const [email, setEmail] = useState(person?.email || "");
    const submit = async (e) => {
        e.preventDefault();
        if (await onSave({ id: person?._id, name, phoneNumber, email }) && !person) { setName(""); setPhoneNumber(""); setEmail(""); }
    };
    return (
        <form onSubmit={submit} className="flex w-full flex-wrap gap-2">
            <input aria-label="Name" placeholder="Name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={`${input} flex-1 basis-40`} />
            <input aria-label="Phone number (optional)" placeholder="Phone (optional)" type="tel" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} className={`${input} flex-1 basis-40`} />
            <input aria-label="Email (optional)" placeholder="Email (optional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${input} flex-1 basis-48`} />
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

    const requests = (team || []).filter((t) => t.request && !(t.isActive && t.canSignIn));
    const active = (team || []).filter((t) => t.isActive), archived = (team || []).filter((t) => !t.isActive && !t.request?.new);
    const asked = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" });
    const row = (t) => (
        <li key={t._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            {editing === t._id ? <PersonForm person={t} busy={busy} onSave={(p) => run(() => saveTeamMember(p), "Details saved")} onCancel={() => setEditing(null)} /> : (
                <>
                    <div className="min-w-0 flex-1">
                        <p className="font-medium text-black dark:text-white">{t.name}</p>
                        <p className="flex flex-wrap gap-x-3 text-xs">
                            {t.phoneNumber && <a href={`tel:+${t.phoneNumber}`} className="hover:text-primary">{t.phoneNumber}</a>}
                            {t.email && <span className="break-all">{t.email}</span>}
                        </p>
                        {t.isActive && t.canSignIn && <p className="mt-0.5 text-xs text-meta-3">Can sign in{t.lastSignInAt ? `, last on ${new Date(t.lastSignInAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" })}` : ", hasn't yet"}</p>}
                    </div>
                    {t.isActive && (
                        <div className="flex items-center gap-2 text-sm" title="Lets them see their own visits on their phone, nothing else">
                            <Toggle label={`Let ${t.name} sign in`} initial={t.canSignIn} key={`${t._id}-${t.canSignIn}`}
                                onChange={async (on) => {
                                    const res = await setTeamMemberSignIn(t._id, on).catch(() => ({ error: "Could not save. Check your connection." }));
                                    if (res.error) { toast.error(res.error); return false; }
                                    toast.success(on ? `${t.name} can sign in at ${location.origin}/team` : `${t.name} can no longer sign in`, { duration: on ? 7000 : 4000 });
                                    await load();
                                }} />
                            <span className="hidden sm:inline">Sign-in</span>
                        </div>
                    )}
                    {t.isActive && t.canSignIn && t.lastSignInAt && <button type="button" disabled={busy} onClick={() => window.confirm(`Sign ${t.name} out on every phone? They can sign in again with a new code.`) && run(() => signOutTeamMember(t._id), `${t.name} signed out everywhere`)} className={small}>Sign out</button>}
                    {t.isActive && <button type="button" onClick={() => setEditing(t._id)} className={small}>Edit</button>}
                    <button type="button" disabled={busy} onClick={() => run(() => setTeamMemberArchived(t._id, t.isActive), t.isActive ? `${t.name} archived` : `${t.name} is back on the list`)} className={small}>{t.isActive ? "Archive" : "Restore"}</button>
                </>
            )}
        </li>
    );

    return (
        <Panel index={index} icon="users" title="Visit team" count={team ? active.length : undefined}
            subtitle="Technicians and anyone else who goes on site visits. They don't need an admin account. Turn on sign-in to let someone see their own visits on their phone (a code is texted to them). Archive people who leave; past visits keep their names.">
            {!team ? <p className="text-sm">Loading...</p> : (
                <>
                    {error && <p className="mb-3 text-sm text-danger">{error}</p>}
                    {requests.length > 0 && (
                        <div className="mb-5 rounded-xl border border-primary/30 bg-primary/5 p-3 dark:bg-primary/10">
                            <p className="mb-2 px-1 text-sm font-semibold text-black dark:text-white">Asking to join ({requests.length})</p>
                            <ul className="divide-y divide-stroke rounded-lg bg-white dark:divide-strokedark dark:bg-boxdark">
                                {requests.map((t) => (
                                    <li key={t._id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                                        <div className="min-w-0 flex-1 basis-40">
                                            <p className="font-medium text-black dark:text-white">{t.name}{!t.request.new && <span className="ml-2 text-xs font-normal">{t.isActive ? "on the list, asks to sign in" : "archived, asks to come back"}</span>}</p>
                                            <p className="flex flex-wrap gap-x-3 text-xs">
                                                {t.phoneNumber && <a href={`tel:+${t.phoneNumber}`} className="hover:text-primary">{t.phoneNumber}</a>}
                                                {t.email && <span className="break-all">{t.email}</span>}
                                                <span>asked {asked(t.request.at)}</span>
                                            </p>
                                        </div>
                                        <button type="button" disabled={busy} onClick={() => window.confirm(`Decline ${t.name}'s request?`) && run(() => answerJoinRequest(t._id, false), "Request declined")} className={small}>Decline</button>
                                        <button type="button" disabled={busy} onClick={() => run(() => answerJoinRequest(t._id, true), `${t.name} is on the team and can sign in at ${location.origin}/team`)}
                                            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">Approve</button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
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
