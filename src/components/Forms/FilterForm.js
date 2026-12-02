import React from 'react'
import {useState,useEffect} from 'react';
import { getClients, saveFilterInfo, getFilterData, saveMissingRound } from '@/actions/server';
import { getClientSystems } from '@/actions/purificationSystems';
import toast from 'react-hot-toast';
import ClientSelect from '../FormElements/ClientSelect';
import useFormLink from '@/hooks/useFormLink';
import SystemPicker from '../PurificationSystems/SystemPicker';
import FilterRoundFields, { FILTERS, DEFAULT_PERIODS, todayISO, toISODay } from '../FormElements/FilterElements/FilterRoundFields';

// Form 2: records one replacement round (the installation, or a later filter change) for one of a
// client's purification systems. The admin picks the client and system, the filters, the round, the
// day they were actually changed and each filter's replacement period; the server works out the due
// dates from the change date.
function FilterForm() {
    const [filterFormOpen,setFilterFormOpen] = useState(false);
    const [selectedClient,setSelectedClient] = useState("");
    const [clientsLoading,setClientsLoading] = useState(false);
    const [clients,setClients] = useState([]);
    const [systems,setSystems] = useState([]);         // the selected client's purification systems
    const [systemsLoading,setSystemsLoading] = useState(false);
    const [systemId,setSystemId] = useState("");
    const [rounds,setRounds] = useState([]);           // the selected system's saved rounds, oldest first
    const [roundsLoading,setRoundsLoading] = useState(false);
    const [filters,setFilters] = useState([]);         // filter codes ticked for this round
    const [selectionComplete,setSelectionComplete] = useState(false);
    const [changeCycle,setChangeCycle] = useState("");
    const [changedOn,setChangedOn] = useState("");     // YYYY-MM-DD
    const [periods,setPeriods] = useState({});         // { u3: 3, ro: 24, ... }
    const [adminComments,setAdminComments] = useState("");
    const [saving,setSaving] = useState(false);
    const [roundsVersion,setRoundsVersion] = useState(0);  // bumped to reload the rounds after a save
    const [missingOpen,setMissingOpen] = useState(false);  // recording "missing filter information"
    const [missingAfter,setMissingAfter] = useState("");   // id of the known round it follows
    const [missingComment,setMissingComment] = useState("");

    // Opened from a finished site visit: that client, system and day are filled in
    const link = useFormLink("filters", () => setFilterFormOpen(true));

    // Clients list, loaded when the form is opened
    useEffect(()=>{
        if(!filterFormOpen) return;
        let cancelled = false;
        (async () => {
            setClientsLoading(true);
            const list = await getClients();
            if(cancelled) return;
            // getClients returns an object ({message} / {error}) instead of a list when it fails
            if (Array.isArray(list)) {
                setClients(list);
                const linked = link.current && list.find((c) => c._id === link.current.client);
                if (linked) setSelectedClient(linked);
            }
            else {
                setClients([]);
                toast.error(list?.message || list?.error || "Failed to load clients", { id: "clients-load-error" });
            }
            setClientsLoading(false);
        })();
        return () => { cancelled = true; };
    },[filterFormOpen, link]);

    // The selected client's purification systems; one active system is picked straight away
    useEffect(()=>{
        setSystemId("");
        if(!selectedClient?._id){ setSystems([]); return; }
        let cancelled = false;
        (async () => {
            setSystemsLoading(true);
            const res = await getClientSystems(selectedClient._id);
            if(cancelled) return;
            const list = res.systems || [];
            setSystems(list);
            if(res.status !== 200) toast.error(res.error || "Could not load this client's purification systems");
            const active = list.filter((s) => s.isActive);
            const linked = link.current?.client === selectedClient._id && list.find((s) => s._id === link.current.system);
            if(linked) setSystemId(linked._id);
            else if(list.length === 1) setSystemId(list[0]._id);
            else if(active.length === 1) setSystemId(active[0]._id);
            setSystemsLoading(false);
        })();
        return () => { cancelled = true; };
    },[selectedClient?._id, link]);

    // The selected system's previous rounds
    useEffect(()=>{
        if(!selectedClient?._id || !systemId){ setRounds([]); return; }
        let cancelled = false;
        (async () => {
            setRoundsLoading(true);
            const res = await getFilterData(selectedClient._id, systemId);
            if(cancelled) return;
            setRounds(Array.isArray(res?.data) ? res.data : []);
            setRoundsLoading(false);
        })();
        return () => { cancelled = true; };
    },[selectedClient?._id, systemId, roundsVersion]);

    const selectedSystem = systems.find((s) => s._id === systemId);

    // Known rounds a "missing filter information" entry can follow, newest first; the ones that
    // already have such an entry after them are marked (one entry per gap)
    const dayOf = (iso) => String(iso || "").slice(0, 10);
    const knownRounds = [...rounds].filter((r) => !r.missing).reverse().map((r) => ({
        ...r,
        hasMissingAfter: rounds.some((m) => m.missing && dayOf(m.missingAfter) === dayOf(r.changedOn || r.roundDate)),
    }));
    const roundLabel = (r) => `${r.changeCycle === "Installation" ? "Installation" : `Filter change ${r.changeCycleIndex}`} · ${new Date(r.roundDate).toLocaleDateString("en-GB", {day:"numeric", month:"short", year:"numeric", timeZone:"UTC"})}`;

    const saveMissing = async () => {
        if(saving) return;
        if(!missingAfter){ toast.error("Choose the recorded change the missing information comes after"); return; }
        setSaving(true);
        try {
            const res = await saveMissingRound({ clientId: selectedClient._id, systemId, afterRoundId: missingAfter, adminComments: missingComment });
            if(res?.status === 201){
                toast.success(res.message || "Missing filter information recorded");
                setMissingOpen(false); setMissingAfter(""); setMissingComment("");
                setRoundsVersion((v) => v + 1);   // stay on this client: the next round can follow
            } else {
                toast.error(res?.message || "Could not record the missing filter information");
            }
        } finally {
            setSaving(false);
        }
    };

    // getFilterData returns the rounds oldest first by change date
    // The latest round with known filters (missing-information entries never count)
    const latestRound = [...rounds].reverse().find((r) => !r.missing);
    // The server numbers filter changes by date, so the form only needs installation vs change
    const nextRound = rounds.length ? "change" : "Installation";

    const resetRound = () => {
        setFilters([]);
        setSelectionComplete(false);
        setChangeCycle("");
        setChangedOn("");
        setPeriods({});
        setAdminComments("");
        setMissingOpen(false);
        setMissingAfter("");
        setMissingComment("");
    };

    // Picking the round fills in sensible defaults: the installation covers all four filters
    // and starts on the installation date; a filter change starts today
    const chooseRound = (value) => {
        setChangeCycle(value);
        if(!value) return;
        const codes = value === "Installation" ? FILTERS.map((f) => f.code) : filters;
        if(value === "Installation") setFilters(codes);
        setPeriods(Object.fromEntries(codes.map((code) => [code, DEFAULT_PERIODS[code]])));
        setChangedOn(value === "Installation" ? toISODay(selectedSystem?.dateOfInstallation) || todayISO()
            : (link.current?.system === systemId && link.current.date) || todayISO());
    };

    const finishSelection = () => {
        if(!filters.length){ toast.error("Choose the filter(s) that were replaced / installed"); return; }
        setSelectionComplete(true);
        chooseRound(nextRound);
    };

    const handleFilterInfo = async (e) => {
        e.preventDefault();
        if(saving) return;
        if(!selectedClient?._id){ toast.error("Please select a client"); return; }
        if(!systemId){ toast.error("Choose the purification system"); return; }
        if(!changeCycle){ toast.error("Select the change round"); return; }
        if(!changedOn){ toast.error("Choose the date the filters were changed"); return; }
        const missing = filters.filter((code) => !periods[code]);
        if(missing.length){ toast.error("Choose a replacement period for every filter"); return; }

        setSaving(true);
        try {
            const res = await saveFilterInfo({
                clientId: selectedClient._id,
                systemId,
                changeCycle,
                changedOn,
                periods: Object.fromEntries(filters.map((code) => [code, Number(periods[code])])),
                adminComments,
            });
            if (res?.status === 201) {
                toast.success(res.message || "Filter info saved");
                link.current = null;
                resetRound();
                setSelectedClient("");
                setSystemId("");
                setFilterFormOpen(false);
            } else {
                toast.error(res?.message || res?.error || "Could not save the filter info");
            }
        } catch (error) {
            toast.error("An error occurred while saving filter information");
        } finally {
            setSaving(false);
        }
    };

  return (
    <div className="flex m-5 flex-col gap-9">
        <div className="rounded-sm border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark">
            <div onClick={()=>setFilterFormOpen(!filterFormOpen)} className="border-b border-stroke px-6.5 py-4 bg-blue-800 rounded-md dark:border-strokedark flex justify-between cursor-pointer">
                <h3 className="font-medium text-white dark:text-white">FORM 2 - Filter Info Form</h3>
                <div>
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={24} height={24} className={ !filterFormOpen ? `rotate-0 transition ease-in-out` : "rotate-45 transition ease-in-out"} color={"#fff"} fill={"none"}>
                        <path d="M12 4V20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M4 12H20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                </div>
            </div>
            <form onSubmit={handleFilterInfo} id="filter-change-form" className={`overflow-hidden transition-all duration-500 ease-in-out ${ filterFormOpen ? "max-h-[15000px] opacity-100" : "max-h-0 opacity-0" }`}>
                <div className="p-6.5">
                        <label className="mb-2.5 block text-black dark:text-white"> Client </label>
                        <ClientSelect
                            clients={clients}
                            value={selectedClient}
                            loading={clientsLoading}
                            onChange={(client)=>{
                                // A different client: drop the previous client's choices
                                if(client._id !== selectedClient?._id) resetRound();
                                setSelectedClient(client);
                            }}
                        />
                        {selectedClient && (
                            <SystemPicker systems={systems} loading={systemsLoading} value={systemId} clientId={selectedClient._id}
                                onChange={(id) => { if(id !== systemId){ resetRound(); setSystemId(id); } }} />
                        )}
                </div>

                { selectedClient && selectedSystem && !selectionComplete &&
                <div className="p-6.5 pt-0">
                    <p>Which filters of {selectedClient?.firstName} {selectedClient.lastName}{systems.length > 1 ? `'s ${selectedSystem.label}` : ""} were installed / replaced?</p>
                    {roundsLoading
                        ? <p className="mt-2 text-sm text-body">Loading previous rounds...</p>
                        : <p className="mt-2 text-sm text-body">{latestRound
                            ? `${rounds.length} round${rounds.length === 1 ? "" : "s"} recorded, the latest on ${new Date(latestRound.roundDate).toLocaleDateString("en-GB", {day:"numeric", month:"short", year:"numeric", timeZone:"UTC"})}. Earlier changes can still be added to the history.`
                            : "No rounds yet: the first round is the installation (all four filters)."}</p>}
                    <div className="mt-4">
                        {FILTERS.map(({code, name}) => (
                            <div key={code} className='p-4.5 w-full border border-stroke my-2 rounded-md hover:bg-stone-50 dark:border-strokedark dark:bg-form-input'>
                                <input type="checkbox" id={code} name={code} value={code} checked={filters.includes(code)}
                                    onChange={(e)=>setFilters(prev => e.target.checked ? [...prev, code] : prev.filter(item => item !== code))} className="mr-2"/>
                                <label htmlFor={code} className="text-sm font-medium text-black dark:text-white">{name} Filter</label>
                            </div>
                        ))}
                        <div className="flex items-center justify-between">
                            <button type="button" disabled={roundsLoading} onClick={finishSelection} className="m-4.5 flex w-full justify-center rounded bg-primary p-3 font-medium text-white hover:bg-opacity-90 disabled:opacity-60">Done</button>
                            {filters.length > 0 && <button type="button" onClick={()=>setFilters([])} className="m-4.5 flex w-full justify-center rounded bg-danger p-3 font-medium text-white hover:bg-opacity-90">Clear All</button>}
                        </div>
                    </div>

                    {/* A replacement the records show without its date or filters (a dash in the sheet) */}
                    {knownRounds.length > 0 && (
                        <div className="mt-2 rounded-xl border border-dashed border-amber-300 p-4 dark:border-amber-500/40">
                            {!missingOpen ? (
                                <button type="button" onClick={() => setMissingOpen(true)} className="text-sm font-medium text-primary hover:underline">
                                    + Record missing filter information instead
                                </button>
                            ) : (
                                <div className="space-y-4">
                                    <div>
                                        <p className="text-sm font-medium text-black dark:text-white">Missing filter information</p>
                                        <p className="text-xs text-body dark:text-bodydark">For a replacement the records show (a dash in the sheet) without its date or filters. It is numbered like any change but changes no due dates and sends no reminders. One entry per gap.</p>
                                    </div>
                                    <div>
                                        <label htmlFor="missingAfter" className="mb-1.5 block text-sm font-medium text-black dark:text-white">It happened after</label>
                                        <select id="missingAfter" value={missingAfter} onChange={(e) => setMissingAfter(e.target.value)}
                                            className="w-full rounded border-[1.5px] border-stroke bg-transparent px-5 py-3 text-black outline-none transition focus:border-primary dark:border-form-strokedark dark:bg-form-input dark:text-white">
                                            <option value="">Choose the recorded change before the gap...</option>
                                            {knownRounds.map((r) => (
                                                <option key={r._id} value={r._id} disabled={r.hasMissingAfter}>
                                                    {roundLabel(r)}{r.hasMissingAfter ? " (already has a missing-information entry)" : ""}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label htmlFor="missingComment" className="mb-1.5 block text-sm font-medium text-black dark:text-white">Admin comments</label>
                                        <input id="missingComment" value={missingComment} onChange={(e) => setMissingComment(e.target.value)} placeholder="e.g. dashes in the sheet after the 12/10/2025 overhaul"
                                            className="w-full rounded border-[1.5px] border-stroke bg-transparent px-5 py-3 text-black outline-none transition focus:border-primary dark:border-form-strokedark dark:bg-form-input dark:text-white" />
                                    </div>
                                    <div className="flex gap-3">
                                        <button type="button" onClick={saveMissing} disabled={saving} className="rounded bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-opacity-90 disabled:opacity-60">
                                            {saving ? "Saving..." : "Save missing filter information"}
                                        </button>
                                        <button type="button" onClick={() => { setMissingOpen(false); setMissingAfter(""); setMissingComment(""); }} className="rounded border border-stroke px-5 py-2.5 text-sm font-medium dark:border-strokedark">Cancel</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
                }

                {selectionComplete && filters.length > 0 && selectedSystem &&
                <FilterRoundFields
                    client={selectedSystem /* its installation date is the earliest change date */}
                    filters={filters}
                    rounds={rounds}
                    latestRound={latestRound}
                    changeCycle={changeCycle}
                    onChangeCycle={chooseRound}
                    changedOn={changedOn}
                    setChangedOn={setChangedOn}
                    periods={periods}
                    setPeriod={(code, months) => setPeriods((prev) => ({...prev, [code]: months}))}
                    adminComments={adminComments}
                    setAdminComments={setAdminComments}
                    saving={saving}
                    onBack={() => { setSelectionComplete(false); setChangeCycle(""); }}
                />
                }
            </form>
        </div>
    </div>
    )
}

export default FilterForm
