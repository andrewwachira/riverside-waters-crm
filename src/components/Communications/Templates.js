"use client";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getTemplates, saveTemplate, deleteTemplate } from "@/actions/communications";
import { PLACEHOLDERS, MAX_MESSAGE_LENGTH, renderTemplate, smsParts } from "@/lib/utils/messageTemplates";

const card = "rounded-md border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark";
const input = "w-full rounded border border-stroke bg-transparent px-4 py-2.5 text-black outline-none focus:border-primary dark:border-form-strokedark dark:bg-form-input dark:text-white";
const btn = "rounded px-4 py-2 text-sm font-medium hover:bg-opacity-90 disabled:opacity-60";

// Sample values for previews
const SAMPLE = { firstName: "Jane", lastName: "Wanjiru", fullName: "Jane Wanjiru", filters: "Ultra 3 and Post Carbon filters (due 12 Jan 2027)", visitDate: "Thu 14 Jan", visitTime: "2:30 PM" };

function Counter({ text }) {
    const preview = renderTemplate(text, SAMPLE);
    const parts = smsParts(preview);
    return <span className="text-xs">{[...preview].length} characters with sample values - {parts} SMS {parts === 1 ? "part" : "parts"}</span>;
}

// One system template (a reminder or the visit text): edit, preview, save, restore default
function SystemTemplateCard({ template, saving, onSave }) {
    const [body, setBody] = useState(template.body);
    useEffect(() => { setBody(template.body); }, [template.body]);
    return (
        <div className={card}>
            <h3 className="text-lg font-semibold text-black dark:text-white">{template.name}</h3>
            <p className="mb-3 text-sm">{template.description} Must include {template.required.map((t, i) => <span key={t}>{i > 0 && " and "}<code>{t}</code></span>)}.
                {template.updatedBy && <> Last changed by {template.updatedBy}{template.updatedAt ? ` on ${new Date(template.updatedAt).toLocaleDateString("en-GB")}` : ""}.</>}
            </p>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={MAX_MESSAGE_LENGTH} className={input} />
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span>Placeholders:</span>
                {PLACEHOLDERS.filter((p) => !p.systemOnly || template.required.includes(p.token)).map((p) => <code key={p.token} title={p.description} className="rounded border border-stroke px-1.5 py-0.5 dark:border-strokedark">{p.token}</code>)}
                <span className="ml-auto"><Counter text={body} /></span>
            </div>
            <div className="mt-3 rounded border border-stroke bg-gray-2 p-3 text-sm dark:border-strokedark dark:bg-meta-4">
                <p className="mb-1 text-xs font-medium uppercase">Preview</p>
                <p className="whitespace-pre-wrap">{renderTemplate(body, SAMPLE)}</p>
            </div>
            <div className="mt-4 flex gap-3">
                <button type="button" disabled={saving || body === template.body} onClick={() => onSave(template.key, body)} className={`${btn} bg-primary text-white`}>Save template</button>
                <button type="button" disabled={saving || body === template.defaultBody} onClick={() => setBody(template.defaultBody)} className={`${btn} border border-stroke dark:border-strokedark`}>Restore default text</button>
            </div>
        </div>
    );
}

function Templates({ onChange }) {
    const [loading, setLoading] = useState(true);
    const [system, setSystem] = useState([]);
    const [custom, setCustom] = useState([]);
    const [editing, setEditing] = useState(null); // {_id?, name, body}
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        const res = await getTemplates();
        if (res.error) toast.error(res.error);
        const list = res.templates || [];
        setSystem(list.filter((t) => t.isSystem));
        setCustom(list.filter((t) => !t.isSystem));
        setLoading(false);
    }, []);

    useEffect(() => { load(); }, [load]);

    const run = async (fn, successMessage) => {
        setSaving(true);
        try {
            const res = await fn();
            if (res.status === 200) { toast.success(successMessage); await load(); onChange?.(); return true; }
            toast.error(res.error || "Something went wrong");
        } catch (err) {
            toast.error("Something went wrong");
        } finally {
            setSaving(false);
        }
        return false;
    };

    if (loading) return <div className={card}>Loading templates...</div>;

    return (
        <div className="grid gap-6">
            {system.map((t) => (
                <SystemTemplateCard key={t.key} template={t} saving={saving}
                    onSave={(key, body) => run(() => saveTemplate({ key, body }), "Template saved")} />
            ))}

            {/* Custom templates */}
            <div className={card}>
                <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-black dark:text-white">Saved templates</h3>
                    {!editing && <button type="button" onClick={() => setEditing({ name: "", body: "" })} className={`${btn} bg-primary text-white`}>New template</button>}
                </div>
                <p className="mb-4 text-sm">Reusable texts you can pick from when sending a message. <code>{"{firstName}"}</code>, <code>{"{lastName}"}</code> and <code>{"{fullName}"}</code> are filled in for each client.</p>

                {editing && (
                    <div className="mb-5 rounded border border-primary p-4">
                        <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Template name, e.g. Holiday closure" className={`${input} mb-3`} />
                        <textarea value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} rows={4} maxLength={MAX_MESSAGE_LENGTH} placeholder="Template text" className={input} />
                        <div className="mt-1"><Counter text={editing.body} /></div>
                        <div className="mt-3 flex gap-3">
                            <button type="button" disabled={saving} onClick={async () => { if (await run(() => saveTemplate({ id: editing._id, name: editing.name, body: editing.body }), "Template saved")) setEditing(null); }} className={`${btn} bg-primary text-white`}>Save</button>
                            <button type="button" onClick={() => setEditing(null)} className={`${btn} border border-stroke dark:border-strokedark`}>Cancel</button>
                        </div>
                    </div>
                )}

                {!custom.length ? <p className="text-sm">No saved templates yet.</p> : (
                    <ul className="divide-y divide-stroke dark:divide-strokedark">
                        {custom.map((t) => (
                            <li key={t._id} className="flex flex-wrap items-start gap-3 py-3">
                                <div className="min-w-0 flex-1">
                                    <p className="font-medium text-black dark:text-white">{t.name}</p>
                                    <p className="whitespace-pre-wrap text-sm">{t.body}</p>
                                </div>
                                <button type="button" onClick={() => setEditing({ _id: t._id, name: t.name, body: t.body })} className={`${btn} border border-stroke dark:border-strokedark`}>Edit</button>
                                <button type="button" disabled={saving} onClick={() => { if (window.confirm(`Delete the template "${t.name}"?`)) run(() => deleteTemplate(t._id), "Template deleted"); }} className={`${btn} bg-rose-600 text-white`}>Delete</button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

export default Templates;
