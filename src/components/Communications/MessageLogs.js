"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getMessageLogs } from "@/actions/communications";

const input = "rounded border border-stroke bg-transparent px-3 py-2 text-sm text-black outline-none focus:border-primary dark:border-form-strokedark dark:bg-form-input dark:text-white";
const formatWhen = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) : "";

const TYPE_LABELS = { Manual: "Manual", Reminder: "Due-soon reminder", PastDue: "Past-due reminder", Visit: "Site visit", Retry: "Reminder retry" };

// Every SMS sent by one organisation, newest first. Dental texts are all sent by hand, so they have no type.
function MessageLogs({ refreshKey, organisation = "rsw", initialStatus = "" }) {
    const dental = organisation === "rsd";
    const columns = dental ? 6 : 7;
    const [logs, setLogs] = useState([]);
    const [total, setTotal] = useState(0);
    const [totals, setTotals] = useState({ sent: 0, failed: 0 });
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(25);
    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [type, setType] = useState("");
    const [status, setStatus] = useState(initialStatus);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [openId, setOpenId] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await getMessageLogs({ page, limit, search, type, status, organisation });
            if (res.error) setError(res.error);
            setLogs(res.logs || []);
            setTotal(res.total || 0);
            if (res.totals) setTotals(res.totals);
        } catch (err) {
            setError("Could not load the message log.");
        } finally {
            setLoading(false);
        }
    }, [page, limit, search, type, status, organisation]);

    useEffect(() => { load(); }, [load, refreshKey]);

    const lastPage = Math.max(1, Math.ceil(total / limit));
    const applyFilter = (setter) => (e) => { setter(e.target.value); setPage(1); };

    return (
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-6">
            <div className="mb-4 flex flex-wrap items-center gap-4">
                <h3 className="text-lg font-semibold text-black dark:text-white">Message log</h3>
                <span className="text-sm text-meta-3">{totals.sent} sent</span>
                <span className="text-sm text-rose-500">{totals.failed} failed</span>
                <button type="button" onClick={load} className="ml-auto rounded border border-stroke px-3 py-1.5 text-sm hover:bg-gray-2 dark:border-strokedark dark:hover:bg-meta-4">Refresh</button>
            </div>

            <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}>
                <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} aria-label="Search the message log" placeholder={dental ? "Search name, phone or message text" : "Search client, phone or message text"} className={`${input} min-w-[200px] flex-1`} />
                <button type="submit" className="rounded bg-primary px-4 py-2 text-sm text-white hover:bg-opacity-90">Search</button>
                {search && <button type="button" onClick={() => { setSearch(""); setSearchInput(""); setPage(1); }} className="rounded bg-rose-600 px-4 py-2 text-sm text-white hover:bg-opacity-90">Clear</button>}
                {!dental && <select aria-label="Type of message" value={type} onChange={applyFilter(setType)} className={input}>
                    <option value="">All types</option>
                    <option value="Manual">Manual</option>
                    <option value="Reminder">Due-soon reminders</option>
                    <option value="PastDue">Past-due reminders</option>
                    <option value="Visit">Site visits</option>
                    <option value="Retry">Reminder retries</option>
                </select>}
                <select aria-label="Sent or failed" value={status} onChange={applyFilter(setStatus)} className={input}>
                    <option value="">Sent and failed</option>
                    <option value="Sent">Sent</option>
                    <option value="Failed">Failed</option>
                </select>
            </form>

            {error && <div className="mb-4 rounded border border-rose-600 bg-rose-200 p-3 text-sm text-rose-800">{error}</div>}

            <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] table-auto text-left text-sm">
                    <thead>
                        <tr className="bg-gray-2 dark:bg-meta-4">
                            <th className="p-2.5 font-medium">Date (EAT)</th>
                            <th className="p-2.5 font-medium">{dental ? "Patient" : "Client"}</th>
                            <th className="p-2.5 font-medium">Phone</th>
                            {!dental && <th className="p-2.5 font-medium">Type</th>}
                            <th className="p-2.5 font-medium">Message</th>
                            <th className="p-2.5 font-medium">Status</th>
                            <th className="p-2.5 font-medium">Sent by</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan={columns} className="p-6 text-center">Loading...</td></tr>
                        ) : !logs.length ? (
                            <tr><td colSpan={columns} className="p-6 text-center">{search || type || status ? "No messages match these filters." : dental ? "No dental messages recorded yet. Texts sent before this log was added are not listed." : "No messages have been sent yet."}</td></tr>
                        ) : logs.map((l) => (
                            <Fragment key={l._id}>
                                <tr onClick={() => setOpenId(openId === l._id ? null : l._id)} className="cursor-pointer border-b border-stroke align-top hover:bg-gray-2 dark:border-strokedark dark:hover:bg-meta-4">
                                    <td className="whitespace-nowrap p-2.5">{formatWhen(l.createdAt)}</td>
                                    <td className="p-2.5 text-black dark:text-white">
                                        {l.clientId ? <Link href={`/dashboard/clients/${l.clientId}`} onClick={(e) => e.stopPropagation()} className="underline">{l.clientName || "Client"}</Link> : (l.clientName || "-")}
                                    </td>
                                    <td className="whitespace-nowrap p-2.5">{l.phoneNumber}</td>
                                    {!dental && <td className="whitespace-nowrap p-2.5">{TYPE_LABELS[l.type] || l.type}</td>}
                                    <td className="max-w-[320px] p-2.5"><p className={openId === l._id ? "whitespace-pre-wrap" : "truncate"}>{l.message}</p></td>
                                    <td className="p-2.5">
                                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${l.status === "Sent" ? "bg-green-100 text-green-700" : "bg-rose-100 text-rose-700"}`}>{l.status}</span>
                                    </td>
                                    <td className="whitespace-nowrap p-2.5">{l.sentBy}</td>
                                </tr>
                                {openId === l._id && (l.error || l.gatewayResponse) && (
                                    <tr className="border-b border-stroke bg-gray-2 dark:border-strokedark dark:bg-meta-4">
                                        <td colSpan={columns} className="p-3 text-xs">
                                            {l.error && <p className="text-rose-600"><b>Error:</b> {l.error}</p>}
                                            {l.gatewayResponse && <p className="break-all"><b>Gateway reply:</b> {l.gatewayResponse}</p>}
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-3 text-sm">
                <span>{total} message{total === 1 ? "" : "s"}</span>
                <select value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} className={input}>
                    {[25, 50, 100].map((n) => <option key={n} value={n}>{n} per page</option>)}
                </select>
                <span>page {Math.min(page, lastPage)} of {lastPage}</span>
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded border border-stroke px-3 py-1 disabled:opacity-40 dark:border-strokedark">Previous</button>
                <button type="button" disabled={page >= lastPage} onClick={() => setPage(page + 1)} className="rounded border border-stroke px-3 py-1 disabled:opacity-40 dark:border-strokedark">Next</button>
            </div>
        </div>
    );
}

export default MessageLogs;
