"use client";

export const FILTERS = [
    { code: "u3", name: "Ultra 3", hint: "prefilters" },
    { code: "ro", name: "Reverse Osmosis" },
    { code: "pc", name: "Post Carbon" },
    { code: "rc", name: "Remineralizing Cartilage" },
];

// Usual replacement periods: prefilters every 3 months, the post filters every 2 years
export const DEFAULT_PERIODS = { u3: 3, ro: 24, pc: 24, rc: 24 };

// Today in Kenya as YYYY-MM-DD
export const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());

// Any date value as YYYY-MM-DD (local calendar day), or "" if it can't be read
export const toISODay = (value) => {
    if (!value) return "";
    const d = new Date(value);
    if (isNaN(d)) return "";
    // ISO strings are UTC midnights; other strings ("Thu Jan 08 2026") are local days
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// YYYY-MM-DD + whole months, the same way the server does it (31 Jan + 1 month = 28/29 Feb)
const addMonthsISO = (iso, months) => {
    if (!iso || !months) return null;
    const [y, m, d] = iso.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m - 1 + Number(months) + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + Number(months), Math.min(d, lastDay)));
};

const fmt = (value) => {
    if (!value) return "-";
    const iso = toISODay(value);
    if (!iso) return "-";
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

const input = "w-full rounded border-[1.5px] border-stroke bg-transparent px-5 py-3 text-black outline-none transition focus:border-primary active:border-primary dark:border-form-strokedark dark:bg-form-input dark:text-white dark:focus:border-primary";

// The details of one replacement round: which round, the day the filters were changed,
// each filter's replacement period with a preview of its next due date, and a comment
function FilterRoundFields({ client, filters, latestRound, nextRound, changeCycle, changedOn, setChangedOn, periods, setPeriod, adminComments, setAdminComments, saving, onBack }) {
    const isInstallation = changeCycle === "Installation";
    const installedISO = toISODay(client?.dateOfInstallation);
    const lastChangeISO = toISODay(latestRound?.changedOn);
    const minDate = [installedISO, lastChangeISO].filter(Boolean).sort().pop() || undefined;

    return (
        <div className="p-6.5 pt-0">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-md bg-gray-2 px-4 py-3 text-sm dark:bg-meta-4">
                <span>
                    Round: <strong className="text-black dark:text-white">{isInstallation ? "Installation" : `Filter Change ${changeCycle}`}</strong>
                    {latestRound && <span className="text-body"> (previous: {latestRound.changeCycle === "Installation" ? "Installation" : `Filter Change ${latestRound.changeCycleIndex}`}{latestRound.changedOn ? `, changed ${fmt(latestRound.changedOn)}` : ""})</span>}
                </span>
                <button type="button" onClick={onBack} className="text-primary hover:underline">Change filters</button>
            </div>

            <label htmlFor="changedOn" className="mb-2.5 block text-sm font-medium text-black dark:text-white">
                {isInstallation ? "Date the filters were installed" : "Date the filters were changed"} <span className="text-meta-1">*</span>
            </label>
            <input id="changedOn" name="changedOn" type="date" required value={changedOn} min={minDate} max={todayISO()}
                onChange={(e) => setChangedOn(e.target.value)} className={input} />
            <p className="mt-1.5 text-xs text-body">The next due dates are counted from this day.</p>

            <div className="mt-6 space-y-3">
                {FILTERS.filter((f) => filters.includes(f.code)).map(({ code, name, hint }) => {
                    const nextDue = addMonthsISO(changedOn, periods[code]);
                    const currentDue = latestRound?.[`${code}_ChangeDate`];
                    return (
                        <div key={code} className="rounded-md border border-stroke p-4 dark:border-strokedark">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-[160px] flex-1">
                                    <p className="font-medium text-black dark:text-white">{name}{hint && <span className="text-sm font-normal text-body"> ({hint})</span>}</p>
                                    {currentDue && <p className="text-xs text-body">Currently due {fmt(currentDue)}</p>}
                                </div>
                                <label className="flex items-center gap-2 text-sm">
                                    <span className="sr-only">Replacement period for {name}</span>
                                    <select name={code} value={periods[code] ?? ""} onChange={(e) => setPeriod(code, e.target.value ? Number(e.target.value) : "")}
                                        className="rounded border border-stroke bg-transparent px-3 py-2 outline-none focus:border-primary dark:border-form-strokedark dark:bg-form-input">
                                        <option value="">Period...</option>
                                        {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? "month" : "months"}</option>)}
                                    </select>
                                </label>
                                <div className="min-w-[140px] text-right text-sm">
                                    <p className="text-xs text-body">Next due</p>
                                    <p className={`font-semibold ${nextDue ? "text-primary" : "text-orange-600"}`}>{nextDue ? fmt(nextDue.toISOString()) : "Choose a period"}</p>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {!isInstallation && latestRound && filters.length < FILTERS.length && (
                <p className="mt-3 text-xs text-body">Filters not selected keep their current due dates.</p>
            )}

            <label htmlFor="adminComments" className="mb-2.5 mt-6 block text-sm font-medium text-black dark:text-white">Admin comments</label>
            <input id="adminComments" name="adminComments" type="text" value={adminComments} onChange={(e) => setAdminComments(e.target.value)}
                placeholder="Notes for this round, e.g. 'prefilters changed during service visit'" className={input} />

            <button type="submit" disabled={saving}
                className="mt-6 flex w-full justify-center rounded bg-primary p-3 font-medium text-white hover:bg-opacity-90 disabled:opacity-60">
                {saving ? "Saving..." : "Save Filter Info"}
            </button>
        </div>
    );
}

export default FilterRoundFields;
