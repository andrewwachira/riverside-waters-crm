"use client";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getSystemTypes, addSystemType, renameSystemType, setSystemTypeArchived } from "@/actions/systemTypes";
import { Icon, Panel } from "@/components/ui";

// Settings section: the kinds of purification system the company sells.
// Admins add new ones, rename them, and archive the ones no longer sold (installed systems keep theirs).
export default function SystemTypes({ index = 0 }) {
    const [types, setTypes] = useState(null);       // null while loading
    const [untyped, setUntyped] = useState(0);
    const [loadError, setLoadError] = useState("");
    const [newName, setNewName] = useState("");
    const [editing, setEditing] = useState(null);   // { id, name } while renaming
    const [busy, setBusy] = useState("");           // id of the row being saved, or "add"

    const load = async () => {
        const res = await getSystemTypes();
        if (res.status === 200) { setTypes(res.types); setUntyped(res.untyped || 0); setLoadError(""); }
        else { setTypes([]); setLoadError(res.error || "Could not load the purification system types"); }
    };
    useEffect(() => { load(); }, []);

    const run = async (key, action, success) => {
        setBusy(key);
        try {
            const res = await action();
            if (res.status === 200 || res.status === 201) {
                toast.success(typeof success === "function" ? success(res) : success);
                await load();
                return true;
            }
            toast.error(res.error || "Something went wrong");
            return false;
        } finally {
            setBusy("");
        }
    };

    const add = async () => {
        const name = newName.trim();
        if (!name) { toast.error("Enter the name of the purification system type"); return; }
        if (await run("add", () => addSystemType(name), (res) => res.restored ? `"${res.name}" is back on the list` : `"${res.name}" added`)) setNewName("");
    };

    const saveRename = async () => {
        if (!editing) return;
        if (await run(editing.id, () => renameSystemType(editing.id, editing.name), "Name updated")) setEditing(null);
    };

    const onEnter = (fn) => (e) => { if (e.key === "Enter") { e.preventDefault(); fn(); } if (e.key === "Escape") setEditing(null); };

    const active = (types || []).filter((t) => t.isActive);
    const archived = (types || []).filter((t) => !t.isActive);

    const smallBtn = "rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition disabled:opacity-60 dark:border-strokedark";
    const fmtDay = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

    const row = (t) => (
        <li key={t._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            {editing?.id === t._id ? (
                <input
                    autoFocus
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    onKeyDown={onEnter(saveRename)}
                    maxLength={60}
                    aria-label={`New name for ${t.name}`}
                    className="min-w-0 flex-1 rounded-lg border border-primary bg-transparent px-3 py-1.5 text-black outline-none ring-2 ring-primary/15 dark:text-white"
                />
            ) : (
                <div className="min-w-0 flex-1">
                    <p className={`font-medium ${t.isActive ? "text-black dark:text-white" : "text-body dark:text-bodydark"}`}>{t.name}</p>
                    <p className="text-xs text-body dark:text-bodydark">
                        {t.systems === 1 ? "1 installed" : `${t.systems} installed`}
                        {!t.isActive && t.archivedAt && ` · archived ${fmtDay(t.archivedAt)}`}
                    </p>
                </div>
            )}
            <div className="flex items-center gap-2">
                {editing?.id === t._id ? (
                    <>
                        <button type="button" onClick={saveRename} disabled={busy === t._id} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">Save</button>
                        <button type="button" onClick={() => setEditing(null)} className={`${smallBtn} hover:border-primary hover:text-primary`}>Cancel</button>
                    </>
                ) : t.isActive ? (
                    <>
                        <button type="button" onClick={() => setEditing({ id: t._id, name: t.name })} className={`${smallBtn} hover:border-primary hover:text-primary`}>Rename</button>
                        <button type="button" disabled={busy === t._id} title="Stop offering this type for new installations"
                            onClick={() => run(t._id, () => setSystemTypeArchived(t._id, true), `"${t.name}" archived`)}
                            className={`${smallBtn} hover:border-rose-300 hover:text-rose-600`}>Archive</button>
                    </>
                ) : (
                    <button type="button" disabled={busy === t._id}
                        onClick={() => run(t._id, () => setSystemTypeArchived(t._id, false), `"${t.name}" is back on the list`)}
                        className={`${smallBtn} hover:border-primary hover:text-primary`}>Restore</button>
                )}
            </div>
        </li>
    );

    return (
        <Panel index={index} icon="cube" title="Purification system types" count={types ? active.length : undefined}
            subtitle="The kinds of purification system offered to clients. Archiving a type hides it from the forms; systems already installed keep it.">
            {types === null ? (
                <p className="text-sm text-body">Loading...</p>
            ) : (
                <>
                    {loadError && <p className="mb-3 text-sm text-danger">{loadError}</p>}
                    <ul className="divide-y divide-stroke rounded-xl border border-stroke dark:divide-strokedark dark:border-strokedark">
                        {active.length ? active.map(row) : <li className="px-4 py-3 text-sm text-body">No purification system types yet.</li>}
                    </ul>
                    {untyped > 0 && (
                        <p className="mt-2 text-xs text-body dark:text-bodydark">
                            {untyped === 1 ? "1 installed purification system has" : `${untyped} installed purification systems have`} no type yet; set it on the client&apos;s page.
                        </p>
                    )}

                    <div className="mt-5 flex gap-2">
                        <input
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            onKeyDown={onEnter(add)}
                            maxLength={60}
                            placeholder="Add a type, e.g. Curo"
                            aria-label="New purification system type"
                            className="min-w-0 flex-1 rounded-xl border border-stroke bg-transparent px-4 py-2.5 text-sm text-black outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 dark:border-strokedark dark:bg-form-input dark:text-white"
                        />
                        <button type="button" onClick={add} disabled={busy === "add"}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">
                            <Icon name="plus" className="h-4 w-4" />{busy === "add" ? "Adding..." : "Add"}
                        </button>
                    </div>

                    {archived.length > 0 && (
                        <details className="group mt-5">
                            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-body hover:text-primary dark:text-bodydark">
                                <Icon name="archive" className="h-4 w-4" />
                                Archived ({archived.length})
                                <span className="text-xs transition group-open:rotate-90">›</span>
                            </summary>
                            <ul className="mt-2 divide-y divide-stroke rounded-xl border border-dashed border-stroke dark:divide-strokedark dark:border-strokedark">
                                {archived.map(row)}
                            </ul>
                        </details>
                    )}
                </>
            )}
        </Panel>
    );
}
