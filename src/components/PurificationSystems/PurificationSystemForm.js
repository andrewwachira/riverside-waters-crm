"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { getPurificationSystemForm, savePurificationSystem } from "@/actions/purificationSystems";
import { validateKenyanPhone } from "@/lib/utils/phone";
import { Icon, Panel } from "@/components/ui";
import SystemFields, { EMPTY_SYSTEM, systemPayload, systemProblem } from "./SystemFields";

// Add a purification system to a client (no systemId) or edit one.
export default function PurificationSystemForm({ clientId, systemId }) {
    const router = useRouter();
    const [data, setData] = useState(null);      // what the server sent
    const [loadError, setLoadError] = useState("");
    const [form, setForm] = useState(EMPTY_SYSTEM);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        (async () => {
            const res = await getPurificationSystemForm({ clientId, systemId });
            if (res.status !== 200) { setLoadError(res.error || "Could not load the form"); return; }
            setData(res);
            const s = res.system;
            setForm(s ? {
                systemTypeId: s.systemTypeId,
                county: s.county,
                area: s.area,
                residence: s.residence,
                dateOfInstallation: s.dateOfInstallation,
                contactKind: s.onsiteContact.kind,
                contactName: s.onsiteContact.name,
                contactPhone: s.onsiteContact.phoneNumber,
            } : {
                ...EMPTY_SYSTEM,
                // A first system usually sits where the client lives; later ones are elsewhere
                systemTypeId: res.types.length === 1 ? res.types[0]._id : "",
                county: res.otherSystems ? "Nairobi" : res.client.county || "Nairobi",
                residence: res.otherSystems ? "" : res.client.residence,
            });
        })();
    }, [clientId, systemId]);

    const backHref = `/dashboard/clients/${clientId}${systemId ? `?system=${systemId}` : ""}`;

    const submit = async (e) => {
        e.preventDefault();
        if (saving) return;
        const problem = systemProblem(form, validateKenyanPhone);
        if (problem) { toast.error(problem); return; }
        setSaving(true);
        const res = await savePurificationSystem({ clientId, systemId, ...systemPayload(form) });
        setSaving(false);
        if (res.status === 200 || res.status === 201) {
            toast.success(systemId ? "Purification system updated" : "Purification system added");
            router.push(`/dashboard/clients/${clientId}?system=${res.systemId}`);
            router.refresh();
        } else {
            toast.error(res.error || "Could not save the purification system");
        }
    };

    if (loadError) {
        return (
            <Panel icon="alert" tone="danger" title="Can't open this form">
                <p className="text-sm">{loadError}</p>
                <Link href={backHref} className="mt-4 inline-block text-sm font-medium text-primary hover:underline">Back to the client</Link>
            </Panel>
        );
    }
    if (!data) return <Panel icon="cube" title={systemId ? "Edit purification system" : "Add a purification system"}><p className="text-sm text-body">Loading...</p></Panel>;

    const { client, types, hasRounds } = data;
    const savedOther = data.system?.onsiteContact.kind === "other" ? data.system.onsiteContact : null;

    return (
        <Panel icon="cube" title={systemId ? "Edit purification system" : "Add a purification system"}
            subtitle={`${client.name}${systemId ? "" : " · a system installed at one of the client's locations"}`}>
            <form onSubmit={submit} className="max-w-2xl space-y-5" noValidate>
                <SystemFields value={form} onChange={setForm} types={types}
                    primary={{ name: client.name, phoneNumber: client.phoneNumber }} secondary={client.secondary}
                    savedOther={savedOther} dateLocked={hasRounds} />
                <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button type="submit" disabled={saving}
                        className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">
                        <Icon name="check" className="h-4.5 w-4.5" />{saving ? "Saving..." : systemId ? "Save changes" : "Add purification system"}
                    </button>
                    <Link href={backHref} className="rounded-xl border border-stroke px-5 py-2.5 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">Cancel</Link>
                </div>
            </form>
        </Panel>
    );
}
