// Bulk filter-history entry, step 1: reads the "clean data" sheet export and the database (read-only)
// and works out, for every Filter Changes row, the replacement rounds it would create. Writes:
//   exports/migration/bulk-plan.json        - the rounds per client (input for the apply step)
//   exports/reports/bulk-filter-report.html - a review report: what would be entered, and what needs a person
// Nothing is written to the database.
//
//   node --env-file=.env.local scripts/db/bulk-filter-plan.cjs [database]     (default: the live database)
//
// How the sheet is read (rules agreed with the office, 1 Dec 2026):
//   - a change date with no remark = prefilters (Ultra 3)
//   - "pre&post" = complete overhaul: all four filters; "pre&RO" = Ultra 3 + Reverse Osmosis
//   - "post" on its own = the three post filters, without Ultra 3
//   - a run of dashes between two known changes = one "missing filter information" entry
//   - "Latest Filter Change" is a new change unless it is the same date as the last listed change;
//     a dash there = a replacement after the last listed change whose details are missing
//   - dashes after the final change (when "Latest" repeats it) are padding, not replacements
// Rows are matched to clients by ROW NUMBER (Client Information has the record id in column A);
// the Filter Changes "Client Name" column is not used because some Unique IDs are shared.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const ROOT = process.cwd();
const SHEET = path.join(ROOT, "exports", "migration", "sheet-export.json");
const PLAN_OUT = path.join(ROOT, "exports", "migration", "bulk-plan.json");
const REPORT_OUT = path.join(ROOT, "exports", "reports", "bulk-filter-report.html");

const ALL = ["u3", "ro", "pc", "rc"];
const POST = ["ro", "pc", "rc"];
const MONTHS = { u3: 3, ro: 24, pc: 24, rc: 24 };
const NAMES = { u3: "Ultra 3", ro: "Reverse Osmosis", pc: "Post Carbon", rc: "Remineralizing Cartilage" };
const DAY_MS = 864e5;

// ---------- dates ----------
const utc = (y, m, d) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
};
/** "14/09/2022" -> Date; "27/082025" -> Date with a note; otherwise { error } */
function parseDate(text) {
    const s = String(text || "");
    let m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) { const d = utc(+m[3], +m[2], +m[1]); return d ? { date: d, rest: s.replace(m[0], "") } : { error: `not a real date: "${m[0]}"` }; }
    m = s.match(/(\d{1,2})\/(\d{2})(\d{4})/);          // a slash missing: 27/082025
    if (m) { const d = utc(+m[3], +m[2], +m[1]); if (d) return { date: d, rest: s.replace(m[0], ""), note: `read "${m[0]}" as ${fmt(d)}` }; }
    return null;
}
function addMonths(date, months) {
    const y = date.getUTCFullYear(), m = date.getUTCMonth() + months;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(date.getUTCDate(), last)));
}
const fmt = (d) => d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-";
const iso = (d) => d ? d.toISOString().slice(0, 10) : null;
const kenyaDay = (v) => v ? new Date(new Date(v).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }) + "T00:00:00Z") : null;
// Phone numbers compared on their last 9 digits; names without titles, punctuation or case
const norm = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : null; };
const normName = (s) => String(s || "").toLowerCase().replace(/\b(dr|mr|mrs|ms|rev|hon)\b\.?/g, "").replace(/[^a-z]/g, "");

// ---------- remarks ----------
/** Remark text -> { filters } | { filters, decision } | { error } */
function parseRemark(text) {
    const t = String(text || "").toLowerCase().replace(/filters?|membrane/g, "").replace(/[-\s]+/g, " ").trim();
    if (!t) return { filters: ["u3"], rule: "no remark = prefilters" };
    const pre = /\bpre\b|pre/.test(t), post = /post/.test(t), ro = /\bro\b|&\s*ro|ro\b/.test(t);
    if (pre && post) return { filters: ALL, rule: "pre&post = all four" };
    if (pre && ro) return { filters: ["u3", "ro"], rule: "pre&RO = Ultra 3 + RO" };
    if (pre) return { filters: ["u3"], rule: "prefilters" };
    // Confirmed by management (1 Dec 2026): post filters only, e.g. when Ultra 3 drifted off the
    // 24-month sync through late prefilter changes, or the post filters had a problem
    if (post) return { filters: POST, rule: "post = RO + Post Carbon + Remineralizing" };
    return { error: `remark not understood: "${String(text).trim()}"` };
}

// ---------- one Filter Changes row -> events ----------
function readRow(fc) {
    const issues = [], notes = [], decisions = [];
    const events = [];     // { type: "change", date, remarkText, cells } | { type: "dash" }
    const isDash = (c) => /^-+$/.test(c);
    for (let i = 4; i <= 14; i++) {
        const c = String(fc[i] || "").trim();
        if (!c) continue;
        if (isDash(c)) { events.push({ type: "dash" }); continue; }
        const p = parseDate(c);
        if (p && p.date) {
            if (p.note) notes.push(p.note);
            events.push({ type: "change", date: p.date, remarkText: p.rest.replace(/^[\s-]+/, "").trim(), cell: c });
            continue;
        }
        if (p && p.error) { issues.push(p.error); continue; }
        // A remark in its own cell belongs to the date before it
        const last = events[events.length - 1];
        if (last && last.type === "change" && !last.remarkText) { last.remarkText = c; continue; }
        issues.push(`cell not understood: "${c}"`);
    }
    // "Latest Filter Change"
    const latestCell = String(fc[15] || "").trim();
    const knownBefore = events.filter((e) => e.type === "change");
    const lastKnown = knownBefore[knownBefore.length - 1];
    let latestIsDash = false;
    if (latestCell) {
        if (isDash(latestCell)) latestIsDash = true;
        else {
            const p = parseDate(latestCell);
            if (p && p.date) {
                if (p.note) notes.push(`Latest: ${p.note}`);
                const remark = p.rest.replace(/^[\s-]+/, "").trim();
                if (lastKnown && iso(lastKnown.date) === iso(p.date)) {
                    if (!lastKnown.remarkText && remark) lastKnown.remarkText = remark;
                    lastKnown.alsoLatest = true;
                } else if (lastKnown && p.date < lastKnown.date) {
                    issues.push(`"Latest Filter Change" (${fmt(p.date)}) is earlier than a listed change (${fmt(lastKnown.date)})`);
                } else {
                    events.push({ type: "change", date: p.date, remarkText: remark, cell: latestCell, isLatest: true });
                }
            } else issues.push(`"Latest Filter Change" not understood: "${latestCell}"`);
        }
    }
    // Dashes after the final known change are padding (unless "Latest" is itself a dash)
    let lastChangeAt = -1;
    events.forEach((e, i) => { if (e.type === "change") lastChangeAt = i; });
    const trimmed = events.filter((e, i) => e.type === "change" || i < lastChangeAt);
    const dashesAfterLast = events.some((e, i) => e.type === "dash" && i > lastChangeAt);
    // Decided: when "Latest" repeats the last change, those dashes are padding and the last change is the latest
    const trailingDashes = dashesAfterLast && !!lastKnown?.alsoLatest;
    if (trailingDashes) notes.push(`dashes after the last change: ${fmt(lastKnown.date)} is taken as the latest change (row is pink on the sheet, pending confirmation)`);
    // Decided too: dashes after the last change with "Latest" left blank are padding as well
    // (e.g. three Ultra 3 changes then a dash = three changes; installation then a dash = no changes)
    else if (dashesAfterLast && !latestCell) notes.push(`dash after the ${lastChangeAt >= 0 ? `last change (${fmt(events[lastChangeAt].date)})` : "installation"} with a blank "Latest Filter Change": nothing recorded for it`);
    if (latestIsDash) trimmed.push({ type: "dash", trailing: true });
    // Collapse each run of dashes into one missing entry
    const steps = [];
    for (const e of trimmed) {
        if (e.type === "dash") { if (steps[steps.length - 1]?.type !== "missing") steps.push({ type: "missing", trailing: !!e.trailing }); continue; }
        const r = parseRemark(e.remarkText);
        if (r.error) { issues.push(`${fmt(e.date)}: ${r.error}`); continue; }
        if (r.decision) decisions.push(`${fmt(e.date)}: ${r.decision}`);
        steps.push({ type: "change", date: e.date, filters: r.filters, remark: e.remarkText || "", rule: r.rule || "post only", isLatest: !!(e.isLatest || e.alsoLatest) });
    }
    // Order checks
    const known = steps.filter((s) => s.type === "change");
    for (let i = 1; i < known.length; i++) {
        if (known[i].date < known[i - 1].date) issues.push(`changes out of order: ${fmt(known[i - 1].date)} is listed before ${fmt(known[i].date)}`);
        if (iso(known[i].date) === iso(known[i - 1].date)) issues.push(`the same date is listed twice: ${fmt(known[i].date)}`);
    }
    return { steps, issues, notes, decisions, trailingDashes };
}

// ---------- rounds and due dates ----------
function buildRounds(installDate, steps, today) {
    const rounds = [{ type: "installation", date: installDate, filters: ALL }];
    let due = Object.fromEntries(ALL.map((k) => [k, addMonths(installDate, MONTHS[k])]));
    rounds[0].due = { ...due };
    let prevKnown = rounds[0];
    for (const s of steps) {
        if (s.type === "missing") { rounds.push({ type: "missing", after: prevKnown.date, trailing: s.trailing }); continue; }
        for (const k of s.filters) due[k] = addMonths(s.date, MONTHS[k]);
        const r = { type: "change", date: s.date, filters: s.filters, remark: s.remark, rule: s.rule, due: { ...due } };
        rounds.push(r);
        prevKnown = r;
    }
    // Missing entries: what was due by schedule until the next known change
    rounds.forEach((r, i) => {
        if (r.type !== "missing") return;
        const before = [...rounds.slice(0, i)].reverse().find((x) => x.type !== "missing");
        const after = rounds.slice(i + 1).find((x) => x.type !== "missing");
        r.before = after ? after.date : null;
        if (!after) return;
        const count = (start, months) => { const out = []; for (let d = start; d < after.date && out.length < 200; d = addMonths(d, months)) out.push(d); return out; };
        r.expectedPre = count(before.due.u3, 3);
        const post = new Map();
        for (const k of POST) for (const d of count(before.due[k], 24)) post.set(iso(d), d);
        r.expectedPost = [...post.values()];
    });
    const finalDue = { ...due };
    // Reminders the next daily run would send (same windows as the app)
    const monthAhead = addMonths(today, 1);
    const sms = [];
    for (const k of ALL) {
        const d = finalDue[k];
        const days = Math.round((d - today) / DAY_MS);
        if (Math.abs(d - monthAhead) <= 2 * DAY_MS) sms.push(`due-soon SMS (${NAMES[k]} due ${fmt(d)})`);
        else if (-days >= 3 && -days <= 9) sms.push(`past-due SMS (${NAMES[k]} expired ${fmt(d)})`);
    }
    return { rounds, finalDue, sms };
}

// ---------- main ----------
async function main(target) {
    const sheet = JSON.parse(fs.readFileSync(SHEET, "utf8"));
    const ciByRow = new Map(sheet.clientInformation.map((r) => [r[0], r]));
    // The name is looked up by Unique ID, so a row without one looks empty: its record id in Client Information counts too
    const rows = sheet.filterChanges.filter((r) => [r[1], r[2], ciByRow.get(r[0])?.[1]].some((v) => String(v || "").trim()));

    await mongoose.connect(process.env.MONGO_URI, target ? { dbName: target } : {});
    const db = mongoose.connection.db;
    const clients = await db.collection("clients").find({}).toArray();
    const clientById = new Map(clients.map((c) => [String(c._id), c]));
    const systems = await db.collection("purificationsystems").find({}).toArray();
    const types = new Map((await db.collection("systemtypes").find({}).toArray()).map((t) => [String(t._id), t.name]));
    const roundsBySystem = new Map((await db.collection("filters").aggregate([{ $group: { _id: "$systemId", n: { $sum: 1 } } }]).toArray()).map((x) => [String(x._id), x.n]));
    const today = kenyaDay(new Date());

    const plan = [];
    for (const fc of rows) {
        const row = fc[0];
        const ci = ciByRow.get(row) || [];
        const name = String(ci[5] || fc[2] || "").trim();
        const entry = { row, uniqueId: String(fc[1] || "").trim(), name, issues: [], notes: [], decisions: [] };
        plan.push(entry);

        // Installation date: Client Information, checked against Filter Changes
        const inst = parseDate(ci[3] || fc[3]);
        const instFc = parseDate(fc[3]);
        if (!inst || !inst.date) { entry.issues.push(`installation date not understood: "${ci[3] || fc[3] || ""}"`); }
        else if (instFc?.date && iso(instFc.date) !== iso(inst.date)) entry.issues.push(`installation date differs between the tabs (${fmt(inst.date)} / ${fmt(instFc.date)})`);
        entry.year = inst?.date ? inst.date.getUTCFullYear() : null;

        // The client and their purification system
        const recordId = String(ci[1] || "").trim();
        const sheetPhone = norm(ci[6]);
        let client = /^[0-9a-f]{24}$/.test(recordId) ? clientById.get(recordId) : null;
        let system = null;
        if (!client && !recordId) {
            // No record id in the sheet: the client with the same name and phone number
            const same = clients.filter((c) => normName(`${c.firstName} ${c.lastName}`) === normName(name) && (!sheetPhone || norm(c.phoneNumber) === sheetPhone));
            if (same.length === 1) { client = same[0]; entry.notes.push("matched by name and phone (no record id in the sheet)"); }
            else entry.issues.push(same.length ? "no record id in the sheet, and more than one client has this name" : "no record id in the sheet, and no client with this name and phone was found");
        } else if (!client) {
            // A record merged into another client today: its system moved, keeping this number as a contact
            const found = systems.filter((s) => {
                const owner = clientById.get(String(s.clientId));
                if (!owner || !inst?.date || iso(kenyaDay(s.dateOfInstallation)) !== iso(inst.date)) return false;
                return [s.onsiteContact?.phoneNumber, owner.phoneNumber, owner.contactPerson?.phoneNumber].map(norm).includes(sheetPhone);
            });
            if (found.length === 1) {
                system = found[0]; client = clientById.get(String(system.clientId));
                entry.notes.push(`merged record: now a system of ${client.firstName} ${client.lastName}`);
            } else entry.issues.push("record id not found in the system, and no merged system matches (installation date + phone)");
        }
        if (client) {
            entry.clientId = String(client._id);
            entry.phone = client.phoneNumber;
            const own = systems.filter((s) => String(s.clientId) === String(client._id));
            const sheetType = String(ci[4] || "").trim().toLowerCase();
            const byDate = own.filter((s) => inst?.date && iso(kenyaDay(s.dateOfInstallation)) === iso(inst.date));
            const byDateType = byDate.filter((s) => !sheetType || String(types.get(String(s.systemTypeId)) || "").toLowerCase() === sheetType);
            // Several systems installed the same day: the one whose onsite contact has this row's phone number
            const contactPhone = (s) => norm(s.onsiteContact?.kind === "other" ? s.onsiteContact.phoneNumber
                : s.onsiteContact?.kind === "secondary" ? client.contactPerson?.phoneNumber : client.phoneNumber);
            const byPhone = byDateType.filter((s) => sheetPhone && contactPhone(s) === sheetPhone);
            system = system || (own.length === 1 ? own[0] : byDateType.length === 1 ? byDateType[0] : byPhone.length === 1 ? byPhone[0] : null);
            if (!system) entry.issues.push(own.length ? `the client has ${own.length} purification systems and this row can't be matched to one` : "the client has no purification system");
            else {
                entry.systemId = String(system._id);
                entry.systemLabel = `${types.get(String(system.systemTypeId)) || "Type not set"} at ${system.residence}`;
                if (inst?.date && iso(kenyaDay(system.dateOfInstallation)) !== iso(inst.date)) entry.issues.push(`installation date in the system (${fmt(kenyaDay(system.dateOfInstallation))}) differs from the sheet (${fmt(inst.date)})`);
                const existing = roundsBySystem.get(String(system._id)) || 0;
                if (existing) entry.skip = `already has ${existing} round${existing === 1 ? "" : "s"} in the system`;
            }
        }

        // The rounds
        const read = readRow(fc);
        entry.issues.push(...read.issues); entry.notes.push(...read.notes); entry.decisions.push(...read.decisions);
        if (read.trailingDashes) entry.trailingDashes = true;   // sheet row is pink: last change taken as the latest
        if (inst?.date) {
            for (const s of read.steps) {
                if (s.type === "change" && s.date < inst.date) entry.issues.push(`${fmt(s.date)} is before the installation (${fmt(inst.date)})`);
                if (s.type === "change" && s.date > today) entry.issues.push(`${fmt(s.date)} is in the future`);
            }
            const built = buildRounds(inst.date, read.steps, today);
            entry.rounds = built.rounds; entry.finalDue = built.finalDue; entry.sms = built.sms;
        }
        entry.status = entry.skip ? "skip" : entry.issues.length ? "issue" : entry.decisions.length ? "decision" : "ready";
    }
    // Two rows for the same system (a repeated row in the sheet): keep the one with a record id
    const bySystem = new Map();
    for (const e of plan) if (e.systemId && !e.skip) (bySystem.get(e.systemId) || bySystem.set(e.systemId, []).get(e.systemId)).push(e);
    for (const list of bySystem.values()) {
        if (list.length < 2) continue;
        const keep = list.find((e) => !e.notes.some((n) => /matched by name/.test(n))) || list[0];
        for (const e of list) if (e !== keep) { e.issues.push(`same purification system as row ${keep.row} (a repeated row): left out`); e.status = "issue"; }
    }
    await mongoose.disconnect();

    fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
    fs.writeFileSync(PLAN_OUT, JSON.stringify({ createdAt: new Date().toISOString(), database: target || "live", plan }, null, 1));
    fs.writeFileSync(REPORT_OUT, renderReport(plan, today));
    return plan;
}

// ---------- report ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function chain(e) {
    if (!e.rounds) return "";
    return e.rounds.map((r, i) => {
        if (r.type === "installation") return `<span class="ev">Installed ${fmt(r.date)}</span>`;
        if (r.type === "missing") {
            const est = r.before ? ` &middot; due by schedule: ${r.expectedPre.length} pre${r.expectedPost.length ? `, ${r.expectedPost.length} post` : ""}` : " &middot; after the last change";
            return `<span class="ev miss">Missing info${est}</span>`;
        }
        const f = r.filters.length === 4 ? "all four" : r.filters.map((k) => NAMES[k]).join(" + ");
        return `<span class="ev">${fmt(r.date)} &middot; ${esc(f)}</span>`;
    }).join(' <span class="arr">&rarr;</span> ');
}
function dueText(e) {
    if (!e.finalDue) return "";
    const post = e.finalDue.ro, same = POST.every((k) => iso(e.finalDue[k]) === iso(post));
    return `Ultra 3: ${fmt(e.finalDue.u3)}<br>${same ? `Post filters: ${fmt(post)}` : POST.map((k) => `${NAMES[k]}: ${fmt(e.finalDue[k])}`).join("<br>")}`;
}
function renderReport(plan, today) {
    const groups = [
        ["ready", "Ready to enter", "Everything read cleanly under the agreed rules."],
        ["decision", "Needs a decision", "Readable, but uses a remark the rules don't cover yet (e.g. \"post\" on its own). Shown with my proposed reading."],
        ["issue", "Needs checking", "Something in the sheet or the system doesn't add up. These rows will be left out until fixed."],
        ["skip", "Already in the system", "This system already has filter rounds; the bulk entry leaves it alone."],
    ];
    const years = [...new Set(plan.map((e) => e.year).filter(Boolean))].sort();
    const count = (st, y) => plan.filter((e) => e.status === st && (!y || e.year === y)).length;
    const smsReady = plan.filter((e) => e.status === "ready" && e.sms?.length);
    const missingCount = plan.filter((e) => e.status === "ready").reduce((n, e) => n + (e.rounds || []).filter((r) => r.type === "missing").length, 0);
    const table = (st) => {
        const list = plan.filter((e) => e.status === st);
        if (!list.length) return "<p class=\"muted\">None.</p>";
        return `<table><thead><tr><th>Row</th><th>Client</th><th>Installed</th><th>History it would create</th><th>Current due dates</th><th>Notes</th></tr></thead><tbody>${list.map((e) => `
<tr data-year="${e.year || ""}"><td class="num">${e.row}</td><td><strong>${esc(e.name)}</strong>${e.systemLabel ? `<div class="muted">${esc(e.systemLabel)}</div>` : ""}</td><td>${e.year || "?"}</td>
<td class="chain">${chain(e)}</td><td class="due">${dueText(e)}</td>
<td>${[...(e.skip ? [esc(e.skip)] : []), ...e.issues.map((x) => `<div class="bad">&#9888; ${esc(x)}</div>`), ...e.decisions.map((x) => `<div class="dec">&#10067; ${esc(x)}</div>`), ...e.notes.map((x) => `<div class="muted">&#9998; ${esc(x)}</div>`), ...(e.sms || []).map((x) => `<div class="sms">&#9993; next run: ${esc(x)}</div>`)].join("")}</td></tr>`).join("")}</tbody></table>`;
    };
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Bulk filter entry: review</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--ink:#1c2434;--muted:#64748b;--line:#e2e8f0;--blue:#3c50e0;--amber:#b45309;--red:#be123c;--green:#047857}
body{font:14px/1.45 system-ui,Segoe UI,sans-serif;color:var(--ink);margin:0;background:#f1f5f9}
main{max-width:1280px;margin:0 auto;padding:28px}h1{margin:0 0 4px;font-size:22px}h2{margin:32px 0 4px;font-size:17px}
.muted{color:var(--muted);font-size:12px}.cards{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}
.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 16px;min-width:150px}.card b{display:block;font-size:24px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:12px;overflow:hidden;margin-top:8px}
th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--line)}th{background:#f8fafc;font-size:12px;text-transform:uppercase;letter-spacing:.03em;color:var(--muted)}
.num{color:var(--muted)}.chain{max-width:520px}.ev{display:inline-block;background:#eef2ff;color:#283593;border-radius:6px;padding:1px 6px;margin:1px 0;font-size:12px}
.ev.miss{background:#fef3c7;color:var(--amber)}.arr{color:#94a3b8}.due{white-space:nowrap;font-size:12px}
.bad{color:var(--red)}.dec{color:var(--amber)}.sms{color:var(--green)}
.rules{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 18px}.rules li{margin:3px 0}
.filter{margin:10px 0}select{font:inherit;padding:4px 8px;border-radius:8px;border:1px solid var(--line)}
</style></head><body><main>
<h1>Bulk filter entry &mdash; review report</h1>
<p class="muted">Made ${new Date().toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })} (Kenya) from the "clean data" sheet and the live system. Nothing has been entered yet.</p>
<div class="cards">
<div class="card"><b>${count("ready")}</b>ready to enter</div>
<div class="card"><b>${count("decision")}</b>need a decision</div>
<div class="card"><b>${count("issue")}</b>need checking</div>
<div class="card"><b>${count("skip")}</b>already in the system</div>
<div class="card"><b>${missingCount}</b>missing-info entries (ready rows)</div>
<div class="card"><b>${smsReady.length}</b>ready rows that would get an SMS on the next run</div>
</div>
<table><thead><tr><th>Installed in</th>${groups.map((g) => `<th>${g[1]}</th>`).join("")}</tr></thead><tbody>
${years.map((y) => `<tr><td><strong>${y}</strong></td>${groups.map((g) => `<td>${count(g[0], y)}</td>`).join("")}</tr>`).join("")}
</tbody></table>
<h2>How the sheet was read</h2><ul class="rules">
<li>A change date with no remark = prefilters (Ultra 3). "pre&amp;post" = all four filters. "pre&amp;RO" = Ultra 3 + Reverse Osmosis.</li>
<li>Each run of dashes between two known changes = one "missing filter information" entry, with the replacements due by schedule in that gap.</li>
<li>"Latest Filter Change" is a new change unless it repeats the last listed date. A dash there = a replacement after the last listed change, details missing.</li>
<li><strong>Decided:</strong> dashes after the final change, when "Latest" repeats it, create nothing; the last change is the latest. Those rows are pink on the sheet with a comment for colleagues to confirm.</li>
<li>Rows are matched to clients by row number (record id in Client Information column A). Due dates: Ultra 3 every 3 months, post filters every 24 months.</li>
</ul>
<div class="filter">Show year: <select id="yr" onchange="for(const tr of document.querySelectorAll('tr[data-year]'))tr.style.display=!this.value||tr.dataset.year===this.value?'':'none'"><option value="">All years</option>${years.map((y) => `<option>${y}</option>`).join("")}</select></div>
${groups.map((g) => `<h2>${g[1]} (${count(g[0])})</h2><p class="muted">${g[2]}</p>${table(g[0])}`).join("")}
</main></body></html>`;
}

if (require.main === module) {
    main(process.argv[2]).then((plan) => {
        const by = plan.reduce((m, e) => ((m[e.status] = (m[e.status] || 0) + 1), m), {});
        console.log(JSON.stringify(by), "\nplan:", PLAN_OUT, "\nreport:", REPORT_OUT);
    }).catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { readRow, parseRemark, parseDate, buildRounds };
