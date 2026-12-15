"use client";
// Check areas: every purification system that has no area yet, with the area its location text
// suggests. The office corrects what is wrong, ticks what is right and saves them together.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { getAreaReview, saveSystemAreas } from "@/actions/areas";
import { areaOptions, countyOptions } from "@/lib/utils/areas";
import Combobox from "@/components/ui/Combobox";
import { Icon, fadeUp } from "@/components/ui";

// The row's dropdowns are a little more compact than the forms'
const compact = "!rounded-lg !px-3 !py-2";
const SHOW = [
    { id: "all", label: "All" },
    { id: "suggested", label: "Suggested" },
    { id: "none", label: "No suggestion" },
];

export default function CheckAreas() {
    const [rows, setRows] = useState(null); // [{ ...system, county, area, ticked }]
    const [usedAreas, setUsedAreas] = useState({});
    const [error, setError] = useState("");
    const [show, setShow] = useState("all");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        (async () => {
            const res = await getAreaReview();
            if (res.status !== 200) { setError(res.error || "Could not load the list."); return; }
            setUsedAreas(res.usedAreas || {});
            setRows(res.systems.map((s) => ({
                ...s,
                storedCounty: s.county,
                county: s.suggestion?.county || s.county || "Nairobi",
                area: s.suggestion?.area || "",
                ticked: !!s.suggestion,
            })));
        })();
    }, []);

    const edit = (id, changes) => setRows((all) => all.map((r) => (r._id === id ? { ...r, ...changes, ticked: true } : r)));
    const tick = (id, ticked) => setRows((all) => all.map((r) => (r._id === id ? { ...r, ticked } : r)));

    const suggested = rows?.filter((r) => r.suggestion).length ?? 0;
    const shown = useMemo(() => (rows || []).filter((r) => show === "all" || (show === "suggested" ? r.suggestion : !r.suggestion)), [rows, show]);
    const ticked = (rows || []).filter((r) => r.ticked);
    const incomplete = ticked.filter((r) => !r.county || !r.area.trim());
    const allShownTicked = shown.length > 0 && shown.every((r) => r.ticked);

    const save = async () => {
        if (saving || !ticked.length) return;
        if (incomplete.length) { toast.error(`${incomplete.length} ticked row${incomplete.length === 1 ? " has" : "s have"} no area yet. Choose one or untick ${incomplete.length === 1 ? "it" : "them"}.`); return; }
        setSaving(true);
        try {
            const res = await saveSystemAreas(ticked.map((r) => ({ systemId: r._id, county: r.county, area: r.area })));
            if (res.status !== 200) { toast.error(res.error || "Could not save."); return; }
            const done = new Set(res.saved);
            setRows((all) => all.filter((r) => !done.has(r._id)));
            const skipped = ticked.length - res.saved.length;
            toast.success(`Saved ${res.saved.length} area${res.saved.length === 1 ? "" : "s"}` + (skipped ? `. ${skipped} had already been given an area by someone else.` : ""));
        } catch {
            toast.error("Could not save. Check the connection and try again.");
        } finally {
            setSaving(false);
        }
    };

    const head = fadeUp(0), body = fadeUp(1);
    return (
        <div className="mx-auto max-w-screen-xl space-y-5">
            <div style={head.style} className={head.className}>
                <Link href="/dashboard/clients" className="mb-2 inline-flex items-center gap-1 text-sm text-body hover:text-primary dark:text-bodydark">
                    <span aria-hidden>←</span> Clients
                </Link>
                <h1 className="text-2xl font-bold text-black dark:text-white sm:text-3xl">Check areas</h1>
                <p className="max-w-2xl text-sm text-body dark:text-bodydark">
                    Give each purification system its area, so systems close together can be visited on one trip.
                    The suggestions come from the location already recorded: correct any that are wrong, untick any you&apos;re unsure of, then save.
                </p>
            </div>

            {error && <p className="rounded-xl bg-meta-1/10 px-4 py-3 text-sm text-meta-1">{error}</p>}

            {!rows && !error && (
                <div className="space-y-3" role="status" aria-label="Loading">
                    {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white dark:bg-boxdark" />)}
                </div>
            )}

            {rows && rows.length === 0 && (
                <div className="flex flex-col items-center rounded-2xl border border-stroke bg-white px-6 py-14 text-center dark:border-strokedark dark:bg-boxdark">
                    <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-meta-3/10 text-meta-3"><Icon name="check" /></span>
                    <p className="font-semibold text-black dark:text-white">Every purification system has an area</p>
                    <p className="text-sm text-body dark:text-bodydark">New ones get theirs when they are added.</p>
                </div>
            )}

            {rows && rows.length > 0 && (
                <div style={body.style} className={`${body.className} space-y-3`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-body dark:text-bodydark">
                            <span className="font-semibold text-black dark:text-white">{rows.length}</span> without an area · {suggested} with a suggestion
                        </p>
                        <div role="tablist" aria-label="Show" className="flex gap-1 rounded-xl bg-gray-2 p-1 dark:bg-meta-4">
                            {SHOW.map((s) => (
                                <button key={s.id} type="button" role="tab" aria-selected={show === s.id} onClick={() => setShow(s.id)}
                                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${show === s.id ? "bg-white text-primary shadow-sm dark:bg-boxdark" : "text-body hover:text-black dark:text-bodydark dark:hover:text-white"}`}>
                                    {s.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark">
                        <label className="flex items-center gap-3 border-b border-stroke px-4 py-3 text-sm font-medium text-black dark:border-strokedark dark:text-white">
                            <input type="checkbox" className="h-4 w-4 accent-primary" checked={allShownTicked}
                                onChange={(e) => { const ids = new Set(shown.map((r) => r._id)); setRows((all) => all.map((r) => (ids.has(r._id) ? { ...r, ticked: e.target.checked } : r))); }} />
                            Tick all shown ({shown.length})
                        </label>
                        <ul className="divide-y divide-stroke dark:divide-strokedark">
                            {shown.map((r) => {
                                const listed = areaOptions(r.county, usedAreas[r.county] || []);
                                const countyChanged = r.storedCounty && r.county !== r.storedCounty;
                                return (
                                    <li key={r._id} className={`grid grid-cols-[auto,1fr] gap-x-3 gap-y-3 px-4 py-4 md:grid-cols-[auto,minmax(0,1.3fr),minmax(0,0.8fr),minmax(0,1fr)] md:items-center ${r.ticked ? "" : "opacity-75"}`}>
                                        <input type="checkbox" aria-label={`Save ${r.clientName}`} className="mt-1 h-4 w-4 accent-primary md:mt-0" checked={r.ticked} onChange={(e) => tick(r._id, e.target.checked)} />
                                        <div className="min-w-0">
                                            <Link href={`/dashboard/clients/${r.clientId}?system=${r._id}`} target="_blank" className="font-medium text-black hover:text-primary dark:text-white">{r.clientName}</Link>
                                            {!r.isActive && <span className="ml-2 rounded-full bg-gray-2 px-2 py-0.5 text-xs text-body dark:bg-meta-4 dark:text-bodydark">Removed</span>}
                                            <p className="truncate text-sm text-body dark:text-bodydark" title={r.residence}>{r.residence || "No location recorded"}{r.typeName ? ` · ${r.typeName}` : ""}</p>
                                        </div>
                                        <div className="col-start-2 md:col-start-auto">
                                            <Combobox aria-label={`County of ${r.clientName}`} value={r.county} options={countyOptions(r.county)} className={compact}
                                                searchPlaceholder="Search counties..." empty="No county by that name." onChange={(county) => county !== r.county && edit(r._id, { county, area: "" })} />
                                            {countyChanged && <p className="mt-1 text-xs text-warning">Was {r.storedCounty}</p>}
                                        </div>
                                        <div className="col-start-2 md:col-start-auto">
                                            <Combobox aria-label={`Area of ${r.clientName}`} value={r.area} options={areaOptions(r.county, [...(usedAreas[r.county] || []), r.area])} className={compact}
                                                placeholder="Choose an area..." searchPlaceholder="Search areas, or type a new one..." empty="Type the area's name to add it."
                                                allowNew newLabel={(t) => `Add “${t}” as a new area`} onChange={(area) => edit(r._id, { area })} />
                                            {r.area && !listed.some((o) => o.value === r.area) && <p className="mt-1 text-xs text-body dark:text-bodydark">New area for {r.county}</p>}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </div>
            )}

            {rows && rows.length > 0 && (
                // Sticks to the bottom of the content (not the window, where the sidebar would cover it)
                <div className="sticky bottom-3 z-30 rounded-2xl border border-stroke bg-white/95 px-4 py-3 shadow-default backdrop-blur dark:border-strokedark dark:bg-boxdark/95">
                    <div className="flex items-center justify-between gap-3">
                        <p className="text-sm text-body dark:text-bodydark">{ticked.length} ticked{incomplete.length ? `, ${incomplete.length} still need an area` : ""}</p>
                        <button type="button" onClick={save} disabled={saving || !ticked.length}
                            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                            {saving ? "Saving..." : `Save ${ticked.length || ""} area${ticked.length === 1 ? "" : "s"}`}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
