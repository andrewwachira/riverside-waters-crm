"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { getClients } from "@/actions/server";
import { sendClientMessages, getTemplates } from "@/actions/communications";
import { normalizeKenyanPhone, matchesSearchWord } from "@/lib/utils/phone";
import { PLACEHOLDERS, MAX_MESSAGE_LENGTH, renderTemplate, smsParts } from "@/lib/utils/messageTemplates";

const card = "rounded-md border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark";
const input = "w-full rounded border border-stroke bg-transparent px-4 py-2.5 text-black outline-none focus:border-primary dark:border-form-strokedark dark:bg-form-input dark:text-white";

// Compose and send an SMS to one or more Riverside Water clients
function SendMessage({ onSent, templatesVersion = 0 }) {
    const [clients, setClients] = useState([]);
    const [loadingClients, setLoadingClients] = useState(true);
    const [templates, setTemplates] = useState([]);
    const [selected, setSelected] = useState(() => new Set());
    const [search, setSearch] = useState("");
    const [message, setMessage] = useState("");
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState(null);
    const textRef = useRef(null);

    useEffect(() => {
        (async () => {
            const list = await getClients();
            if (Array.isArray(list)) setClients(list);
            else toast.error(list?.message || list?.error || "Failed to load clients", { id: "clients-load-error" });
            setLoadingClients(false);
        })();
    }, []);

    // Reloaded whenever templates change on the Templates tab
    useEffect(() => {
        (async () => {
            const tpl = await getTemplates();
            // Custom templates only: the reminder template needs {filters}, which only reminders can fill
            if (tpl?.status === 200) setTemplates(tpl.templates.filter((t) => !t.isSystem));
        })();
    }, [templatesVersion]);

    const shown = useMemo(() => {
        const words = search.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) return clients;
        return clients.filter((c) => {
            const hay = `${c.firstName} ${c.lastName} ${c.phoneNumber} ${c.residence}`;
            return words.every((w) => matchesSearchWord(hay, w));
        });
    }, [clients, search]);

    const selectedClients = clients.filter((c) => selected.has(c._id));
    const invalidSelected = selectedClients.filter((c) => !normalizeKenyanPhone(c.phoneNumber));
    const allShownSelected = shown.length > 0 && shown.every((c) => selected.has(c._id));

    const toggle = (id) => setSelected((prev) => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });
    const toggleShown = () => setSelected((prev) => {
        const next = new Set(prev);
        shown.forEach((c) => (allShownSelected ? next.delete(c._id) : next.add(c._id)));
        return next;
    });

    // Insert a placeholder at the cursor
    const insert = (token) => {
        const el = textRef.current;
        const start = el?.selectionStart ?? message.length;
        const end = el?.selectionEnd ?? message.length;
        setMessage(message.slice(0, start) + token + message.slice(end));
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + token.length, start + token.length); });
    };

    const preview = selectedClients[0] ? renderTemplate(message, {
        firstName: selectedClients[0].firstName?.trim(),
        lastName: selectedClients[0].lastName?.trim(),
        fullName: `${selectedClients[0].firstName ?? ""} ${selectedClients[0].lastName ?? ""}`.trim(),
    }) : message;
    const parts = smsParts(preview);

    const send = async (e) => {
        e.preventDefault();
        if (!selected.size) return toast.error("Select at least one client");
        if (!message.trim()) return toast.error("Write a message first");
        if (message.includes("{filters}")) return toast.error("{filters} only works in the automatic reminder template");
        const count = selected.size;
        if (!window.confirm(`Send this message to ${count} client${count === 1 ? "" : "s"}?`)) return;
        setSending(true);
        setResult(null);
        try {
            const res = await sendClientMessages({ clientIds: [...selected], message });
            if (res.error) {
                toast.error(res.error);
            } else {
                setResult(res);
                if (res.sent) toast.success(`Sent to ${res.sent} client${res.sent === 1 ? "" : "s"}`);
                if (res.failed) toast.error(`${res.failed} message${res.failed === 1 ? "" : "s"} failed - see the details below`);
                if (res.sent) { setSelected(new Set()); setMessage(""); }
                onSent?.();
            }
        } catch (err) {
            toast.error("Sending failed. Please try again.");
        } finally {
            setSending(false);
        }
    };

    return (
        <form onSubmit={send} className="grid gap-6 xl:grid-cols-2">
            {/* Recipients */}
            <div className={card}>
                <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-black dark:text-white">Recipients</h3>
                    <span className="text-sm">{selected.size} selected</span>
                </div>
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, phone or residence" className={`${input} mb-3`} />
                <label className="mb-2 flex cursor-pointer items-center gap-2 border-b border-stroke pb-2 text-sm dark:border-strokedark">
                    <input type="checkbox" checked={allShownSelected} onChange={toggleShown} disabled={!shown.length} />
                    {search ? `Select all ${shown.length} shown` : `Select all ${clients.length} clients`}
                </label>
                <div className="max-h-[420px] overflow-y-auto">
                    {loadingClients ? <p className="p-3 text-sm">Loading clients...</p>
                        : !shown.length ? <p className="p-3 text-sm">No clients match your search.</p>
                        : shown.map((c) => {
                            const valid = !!normalizeKenyanPhone(c.phoneNumber);
                            return (
                                <label key={c._id} className="flex cursor-pointer items-center gap-2 border-b border-stroke px-1 py-2 text-sm last:border-0 hover:bg-gray-2 dark:border-strokedark dark:hover:bg-meta-4">
                                    <input type="checkbox" checked={selected.has(c._id)} onChange={() => toggle(c._id)} />
                                    <span className="flex-1 text-black dark:text-white">{c.firstName} {c.lastName}</span>
                                    <span className={valid ? "text-body dark:text-bodydark" : "text-rose-500"} title={valid ? "" : "Not a valid Kenyan mobile number - this client can't receive SMS"}>
                                        {c.phoneNumber}{valid ? "" : " (invalid)"}
                                    </span>
                                </label>
                            );
                        })}
                </div>
            </div>

            {/* Message */}
            <div className={card}>
                <h3 className="mb-3 text-lg font-semibold text-black dark:text-white">Message</h3>
                {templates.length > 0 && (
                    <select className={`${input} mb-3`} value="" onChange={(e) => { const t = templates.find((x) => x._id === e.target.value); if (t) setMessage(t.body); }}>
                        <option value="">Start from a template...</option>
                        {templates.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                    </select>
                )}
                <textarea ref={textRef} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={MAX_MESSAGE_LENGTH} rows={7} placeholder="Type your message..." className={input} />
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span>Insert:</span>
                    {PLACEHOLDERS.filter((p) => !p.reminderOnly).map((p) => (
                        <button key={p.token} type="button" title={p.description} onClick={() => insert(p.token)} className="rounded border border-stroke px-2 py-1 hover:bg-gray-2 dark:border-strokedark dark:hover:bg-meta-4">{p.token}</button>
                    ))}
                    <span className="ml-auto">{[...preview].length} characters - {parts} SMS {parts === 1 ? "part" : "parts"} per client</span>
                </div>
                {message && selectedClients[0] && message !== preview && (
                    <div className="mt-3 rounded border border-stroke bg-gray-2 p-3 text-sm dark:border-strokedark dark:bg-meta-4">
                        <p className="mb-1 text-xs font-medium uppercase">Preview for {selectedClients[0].firstName}</p>
                        <p className="whitespace-pre-wrap">{preview}</p>
                    </div>
                )}
                {invalidSelected.length > 0 && (
                    <p className="mt-3 text-sm text-rose-500">{invalidSelected.length} selected client{invalidSelected.length === 1 ? " has" : "s have"} an invalid phone number and will be logged as failed.</p>
                )}
                <button type="submit" disabled={sending} className="mt-5 flex w-full justify-center rounded bg-primary p-3 font-medium text-white hover:bg-opacity-90 disabled:opacity-60">
                    {sending ? "Sending..." : `Send to ${selected.size} client${selected.size === 1 ? "" : "s"}`}
                </button>
                {result && (
                    <div className="mt-4 rounded border border-stroke p-3 text-sm dark:border-strokedark">
                        <p><span className="text-meta-3">{result.sent} sent</span>{result.failed ? <span className="text-rose-500"> - {result.failed} failed</span> : null}</p>
                        {result.failures?.length > 0 && (
                            <ul className="mt-2 list-disc pl-5 text-rose-500">
                                {result.failures.slice(0, 20).map((f, i) => <li key={i}>{f.name || f.phoneNumber}: {f.error}</li>)}
                                {result.failures.length > 20 && <li>...and {result.failures.length - 20} more (see the message log)</li>}
                            </ul>
                        )}
                    </div>
                )}
            </div>
        </form>
    );
}

export default SendMessage;
