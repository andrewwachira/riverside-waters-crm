"use client";
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { createClientWithSystem, getClients } from '@/actions/server';
import { savePurificationSystem } from '@/actions/purificationSystems';
import { getSystemTypes } from '@/actions/systemTypes';
import { validateKenyanPhone } from '@/lib/utils/phone';
import ClientSelect from '../FormElements/ClientSelect';
import SystemFields, { EMPTY_SYSTEM, Field, inputClass, systemPayload, systemProblem } from '../PurificationSystems/SystemFields';

const EMPTY_CLIENT = { firstName: "", lastName: "", phoneNumber: "", contactName: "", contactCell: "" };

// Form 1: registers a new client together with their first purification system, or adds another
// purification system (a second location, a second machine) to an existing client.
function ClientRegistrationForm() {
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState("new");            // "new" | "existing"
    const [types, setTypes] = useState([]);
    const [clients, setClients] = useState([]);
    const [clientsLoading, setClientsLoading] = useState(false);
    const [existingClient, setExistingClient] = useState("");
    const [client, setClient] = useState(EMPTY_CLIENT);
    const [system, setSystem] = useState(EMPTY_SYSTEM);
    const [saving, setSaving] = useState(false);

    // Types for the choice (archived ones are not offered for new installations)
    useEffect(() => {
        if (!open) return;
        (async () => {
            const res = await getSystemTypes();
            const active = (res.types || []).filter((t) => t.isActive);
            setTypes(active);
            if (active.length === 1) setSystem((s) => ({ ...s, systemTypeId: s.systemTypeId || active[0]._id }));
        })();
    }, [open]);

    // Clients, for adding a system to an existing one
    useEffect(() => {
        if (!open || mode !== "existing" || clients.length) return;
        (async () => {
            setClientsLoading(true);
            const list = await getClients();
            if (Array.isArray(list)) setClients(list);
            else toast.error(list?.message || list?.error || "Failed to load clients", { id: "clients-load-error" });
            setClientsLoading(false);
        })();
    }, [open, mode, clients.length]);

    const setClientField = (key) => (e) => setClient((c) => ({ ...c, [key]: e.target.value }));
    const reset = () => { setClient(EMPTY_CLIENT); setSystem({ ...EMPTY_SYSTEM, systemTypeId: types.length === 1 ? types[0]._id : "" }); setExistingClient(""); };

    const submit = async (e) => {
        e.preventDefault();
        if (saving) return;
        if (mode === "new") {
            if (!client.firstName.trim() || !client.lastName.trim()) { toast.error("Enter the client's first and last name"); return; }
            const phone = validateKenyanPhone(client.phoneNumber);
            if (phone !== true) { toast.error(phone); return; }
            if (client.contactCell.trim() && validateKenyanPhone(client.contactCell) !== true) { toast.error("Enter a valid Kenyan mobile number for the secondary contact, or leave it blank"); return; }
        } else if (!existingClient?._id) {
            toast.error("Choose the client"); return;
        }
        const problem = systemProblem(system, validateKenyanPhone);
        if (problem) { toast.error(problem); return; }

        setSaving(true);
        try {
            const res = mode === "new"
                ? await createClientWithSystem({ ...client, system: systemPayload(system) })
                : await savePurificationSystem({ clientId: existingClient._id, ...systemPayload(system) });
            if (res.status === 201) {
                toast.success(mode === "new"
                    ? `${client.firstName.trim()} ${client.lastName.trim()} registered with their purification system`
                    : `Purification system added for ${existingClient.firstName} ${existingClient.lastName}`);
                reset();
                setOpen(false);
            } else {
                toast.error(res.error || res.message || "Could not save");
            }
        } catch (error) {
            toast.error(error.message);
        } finally {
            setSaving(false);
        }
    };

    const tab = (value, label) => (
        <button type="button" onClick={() => setMode(value)} aria-pressed={mode === value}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition ${mode === value ? "bg-white text-primary shadow dark:bg-boxdark" : "text-body hover:text-primary dark:text-bodydark"}`}>
            {label}
        </button>
    );
    const sectionTitle = (text) => <h4 className="mb-4 text-xs font-semibold uppercase tracking-wide text-body dark:text-bodydark">{text}</h4>;

    const primary = mode === "new"
        ? { name: `${client.firstName} ${client.lastName}`.trim(), phoneNumber: client.phoneNumber }
        : existingClient && { name: `${existingClient.firstName} ${existingClient.lastName}`, phoneNumber: existingClient.phoneNumber };
    const secondary = mode === "new"
        ? { name: client.contactName.trim(), phoneNumber: client.contactCell }
        : existingClient && { name: existingClient.contactName || "", phoneNumber: existingClient.contactCell || "" };

    return (
        <div className="flex m-5 flex-col gap-9 z-40">
            <div className="rounded-sm border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark">
                <div onClick={() => setOpen(!open)} className="border-b border-stroke px-6.5 py-4 bg-blue-900 rounded-md dark:border-strokedark flex justify-between cursor-pointer">
                    <h3 className="font-medium text-white dark:text-white">FORM 1 - Client Registration Form</h3>
                    <div>
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={24} height={24} className={!open ? `rotate-0 transition ease-in-out` : "rotate-45 transition ease-in-out"} color={"#fff"} fill={"none"}>
                            <path d="M12 4V20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M4 12H20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </div>
                </div>
                <form id="client-registration-form" onSubmit={submit} noValidate className={`overflow-hidden transition-all duration-500 ease-in-out ${open ? "max-h-[3000px] opacity-100" : "max-h-0 opacity-0"}`}>
                    <div className="space-y-8 p-6.5">
                        <div className="flex gap-1 rounded-xl bg-gray-2 p-1 dark:bg-meta-4" role="group" aria-label="What to register">
                            {tab("new", "New client")}
                            {tab("existing", "Add a system to an existing client")}
                        </div>

                        {mode === "new" ? (
                            <section>
                                {sectionTitle("Client")}
                                <div className="space-y-5">
                                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                                        <Field label="First name" htmlFor="client-firstName" required>
                                            <input id="client-firstName" value={client.firstName} onChange={setClientField("firstName")} placeholder="Client's first name" className={inputClass} />
                                        </Field>
                                        <Field label="Last name" htmlFor="client-lastName" required>
                                            <input id="client-lastName" value={client.lastName} onChange={setClientField("lastName")} placeholder="Client's last name" className={inputClass} />
                                        </Field>
                                    </div>
                                    <Field label="Phone number (primary contact)" htmlFor="client-phone" required hint="Filter reminders go to this number unless a system has another onsite contact.">
                                        <input id="client-phone" type="tel" value={client.phoneNumber} onChange={setClientField("phoneNumber")} placeholder="0720 123 123" className={inputClass} />
                                    </Field>
                                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                                        <Field label="Secondary contact name" htmlFor="client-contactName" hint="Another way to reach the client (optional)">
                                            <input id="client-contactName" value={client.contactName} onChange={setClientField("contactName")} placeholder="e.g. spouse, office manager" className={inputClass} />
                                        </Field>
                                        <Field label="Secondary contact phone" htmlFor="client-contactCell">
                                            <input id="client-contactCell" type="tel" value={client.contactCell} onChange={setClientField("contactCell")} placeholder="0720 123 123 (optional)" className={inputClass} />
                                        </Field>
                                    </div>
                                </div>
                            </section>
                        ) : (
                            <section>
                                {sectionTitle("Client")}
                                <ClientSelect clients={clients} value={existingClient} loading={clientsLoading}
                                    onChange={(c) => { setExistingClient(c); setSystem((s) => ({ ...s, contactKind: "primary" })); }} />
                            </section>
                        )}

                        <section>
                            {sectionTitle(mode === "new" ? "Their purification system" : "The new purification system")}
                            <SystemFields value={system} onChange={setSystem} types={types} primary={primary} secondary={secondary} idPrefix="form1-system" />
                        </section>

                        <button type="submit" disabled={saving} className="flex w-full justify-center rounded bg-primary p-3 font-medium text-gray hover:bg-opacity-90 disabled:opacity-60">
                            {saving ? "Saving..." : mode === "new" ? "Save Client" : "Add Purification System"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default ClientRegistrationForm;
