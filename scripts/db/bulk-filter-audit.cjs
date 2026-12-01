// Audits a bulk entry: for every client the bulk plan marked "ready", reads the clean data sheet
// again (independently of bulk-filter-plan.cjs) and compares it with what is stored in the database.
//
//   node --env-file=.env.local scripts/db/bulk-filter-audit.cjs <database>
//
// Read-only. Writes exports/reports/bulk-audit.json and exports/reports/bulk-audit.html.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const ROOT = path.join(__dirname, "..", "..");
const SHEET = path.join(ROOT, "exports", "migration", "sheet-export.json");
const PLAN = path.join(ROOT, "exports", "migration", "bulk-plan.json");
const OUT_JSON = path.join(ROOT, "exports", "reports", "bulk-audit.json");
const OUT_HTML = path.join(ROOT, "exports", "reports", "bulk-audit.html");
const CODES = ["u3", "ro", "pc", "rc"];
const MONTHS = { u3: 3, ro: 24, pc: 24, rc: 24 };
const NAMES = { u3: "Ultra 3", ro: "Reverse Osmosis", pc: "Post Carbon", rc: "Remineralizing Cartilage" };

const iso = (d) => d.toISOString().slice(0, 10);
const fmt = (d) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-";
const utcDay = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
function addMonths(date, months) {
    const y = date.getUTCFullYear(), m = date.getUTCMonth() + months;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(date.getUTCDate(), last)));
}
// "4/5/2023", "05/02/2025- pre&post" -> { date, rest }
function readDate(cell) {
    const t = String(cell || "").trim();
    let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)(.*)$/), typo = false;
    if (!m) { m = t.match(/^(\d{1,2})\/(\d{2})(\d{4})(?!\d)(.*)$/); typo = !!m; }   // "31/102022": a slash left out
    if (!m) return null;
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return { date: utcDay(y, Number(m[2]), Number(m[1])), rest: m[4].replace(/^[\s\-–]+/, "").trim(), typo: typo ? t : null };
}
const isDash = (c) => /^[\s\-–—]+$/.test(String(c || "")) && String(c).trim() !== "";
// The office's rules for a remark
function filtersFor(remark) {
    const r = String(remark || "").toLowerCase().replace(/\s+/g, "");
    if (!r || /^pre-?filters?$/.test(r)) return { filters: ["u3"] };
    if (/^pre&post/.test(r)) return { filters: CODES };
    if (/^pre&ro/.test(r)) return { filters: ["u3", "ro"] };
    if (r === "post") return { filters: ["ro", "pc", "rc"] };
    return { filters: null, unknown: remark };
}
// Sheet row -> what should be in the system
function readSheet(fc, ci) {
    const install = readDate(ci?.[3] || fc[3])?.date || null;
    const items = [];              // {type:"change", date, remark} | {type:"dash"}
    for (let i = 4; i <= 14; i++) {
        const c = String(fc[i] || "").trim();
        if (!c) continue;
        if (isDash(c)) { items.push({ type: "dash" }); continue; }
        const d = readDate(c);
        if (d) { items.push({ type: "change", date: d.date, remark: d.rest, typo: d.typo }); continue; }
        const prev = items[items.length - 1];
        if (prev?.type === "change" && !prev.remark) prev.remark = c; else items.push({ type: "text", text: c });
    }
    const latestCell = String(fc[15] || "").trim();
    const latest = readDate(latestCell);
    const changes = items.filter((x) => x.type === "change");
    const last = changes[changes.length - 1];
    let latestNote = "";
    if (latest) {
        if (last && iso(last.date) === iso(latest.date)) { if (!last.remark && latest.rest) last.remark = latest.rest; latestNote = "repeats the last change"; }
        else { items.push({ type: "change", date: latest.date, remark: latest.rest, typo: latest.typo }); latestNote = "a further change"; }
    } else if (isDash(latestCell)) { items.push({ type: "dash", latest: true }); latestNote = "dash"; }
    else latestNote = latestCell ? `not a date: "${latestCell}"` : "blank";
    // Dash runs: between changes (or in "Latest") = one missing entry each; after the last change = padding
    const lastChangeAt = items.map((x) => x.type).lastIndexOf("change");
    const runs = [];
    items.forEach((x, i) => {
        if (x.type !== "dash") return;
        if (items[i - 1]?.type === "dash") return;
        const before = [...items.slice(0, i)].reverse().find((y) => y.type === "change");
        // A run that reaches a dash in "Latest" is a missing replacement, not padding
        let j = i; while (items[j + 1]?.type === "dash") j++;
        runs.push({ after: before ? before.date : install, trailing: i > lastChangeAt && !items[j].latest });
    });
    return { install, changes: items.filter((x) => x.type === "change"), runs, texts: items.filter((x) => x.type === "text").map((x) => x.text), latestNote, latestCell };
}

async function main() {
    const target = process.argv[2];
    if (!target) throw new Error("Usage: bulk-filter-audit.cjs <database>");
    const sheet = JSON.parse(fs.readFileSync(SHEET, "utf8"));
    const { plan } = JSON.parse(fs.readFileSync(PLAN, "utf8"));
    const ciByRow = new Map(sheet.clientInformation.map((r) => [r[0], r]));
    const fcByRow = new Map(sheet.filterChanges.map((r) => [r[0], r]));
    await mongoose.connect(process.env.MONGO_URI);
    const db = mongoose.connection.useDb(target, { useCache: false }).db;
    const types = new Map((await db.collection("systemtypes").find({}).toArray()).map((t) => [String(t._id), t.name]));

    const results = [];
    for (const e of plan.filter((p) => p.status === "ready")) {
        const fc = fcByRow.get(e.row), ci = ciByRow.get(e.row);
        const s = readSheet(fc, ci);
        const problems = [], notes = [];
        const system = await db.collection("purificationsystems").findOne({ _id: new mongoose.Types.ObjectId(e.systemId) });
        const client = system && await db.collection("clients").findOne({ _id: system.clientId });
        const rounds = system ? await db.collection("filters").find({ systemId: system._id }).toArray() : [];
        const rd = (r) => r.missing ? +r.missingAfter + 3600e3 : +r.changedOn;
        rounds.sort((a, b) => rd(a) - rd(b));
        const install = rounds.find((r) => r.changeCycle === "Installation");
        const known = rounds.filter((r) => !r.missing && r.changeCycle !== "Installation");
        const missing = rounds.filter((r) => r.missing);

        if (!system) problems.push("purification system not found");
        // 1. Client and installation
        const sheetName = String(ci?.[5] || fc[2] || "").trim();
        const dbName = client ? `${client.firstName} ${client.lastName}`.trim() : "";
        if (client && sheetName.toLowerCase().replace(/\W/g, "") !== dbName.toLowerCase().replace(/\W/g, "")) notes.push(`sheet name "${sheetName}", system name "${dbName}"`);
        if (!install) problems.push("no installation round");
        else if (s.install && iso(install.changedOn) !== iso(s.install)) problems.push(`installation ${fmt(install.changedOn)} in the system, ${fmt(s.install)} on the sheet`);
        // 2. Change dates
        const sd = s.changes.map((c) => iso(c.date)), dd = known.map((r) => iso(r.changedOn));
        const onlySheet = sd.filter((d) => !dd.includes(d)), onlyDb = dd.filter((d) => !sd.includes(d));
        if (onlySheet.length) problems.push(`on the sheet but not in the system: ${onlySheet.map((d) => fmt(new Date(d))).join(", ")}`);
        if (onlyDb.length) problems.push(`in the system but not on the sheet: ${onlyDb.map((d) => fmt(new Date(d))).join(", ")}`);
        // 3. Filters per change
        for (const c of s.changes) {
            const r = known.find((k) => iso(k.changedOn) === iso(c.date));
            if (!r) continue;
            const rule = filtersFor(c.remark);
            if (!rule.filters) { notes.push(`${fmt(c.date)}: remark "${rule.unknown}" read as ${r.filtersChanged.map((f) => NAMES[f]).join(" + ")}`); continue; }
            if ([...rule.filters].sort().join() !== [...r.filtersChanged].sort().join()) problems.push(`${fmt(c.date)}: sheet remark "${c.remark || "none"}" means ${rule.filters.map((f) => NAMES[f]).join(" + ")}, system has ${r.filtersChanged.map((f) => NAMES[f]).join(" + ")}`);
        }
        // 4. Missing filter information
        const expectedRuns = s.runs.filter((x) => !x.trailing);
        const trailingRuns = s.runs.filter((x) => x.trailing);
        if (expectedRuns.length !== missing.length) problems.push(`${expectedRuns.length} run(s) of dashes on the sheet, ${missing.length} "missing filter information" entr${missing.length === 1 ? "y" : "ies"} in the system`);
        else expectedRuns.forEach((x, i) => { if (x.after && iso(x.after) !== iso(missing[i].missingAfter)) problems.push(`missing entry ${i + 1}: after ${fmt(x.after)} on the sheet, after ${fmt(missing[i].missingAfter)} in the system`); });
        if (trailingRuns.length) {
            if (s.latestNote === "repeats the last change") notes.push("dashes after the last change (pink row): last change taken as the latest");
            else if (s.latestNote === "blank") notes.push("dash after the last change with a blank \"Latest Filter Change\": nothing recorded for it");
            else problems.push(`dashes after the last change, and "Latest Filter Change" is ${s.latestNote}: not covered by the rules`);
        }
        for (const c of s.changes) if (c.typo) notes.push(`sheet typo "${c.typo}" read as ${fmt(c.date)}`);
        if (s.texts.length) notes.push(`other text in the row: ${s.texts.map((t) => `"${t}"`).join(", ")}`);
        // 5. Latest round and statuses
        const active = rounds.filter((r) => (r.status || []).some((x) => x.status === "Active" || x.status === "Past Due"));
        const latestRound = known[known.length - 1] || install;
        if (active.length !== 1 || active[0] !== latestRound) problems.push(`${active.length} rounds have live filters; only the latest should`);
        // 6. Numbering
        rounds.filter((r) => r.changeCycle !== "Installation").forEach((r, i) => { if (r.changeCycleIndex !== i + 1) problems.push(`numbering: round ${i + 1} is stored as ${r.changeCycleIndex}`); });
        // 7. Next due dates, worked out again from the sheet
        const sheetDue = {};
        if (s.install) for (const f of CODES) sheetDue[f] = addMonths(s.install, MONTHS[f]);
        for (const c of s.changes) for (const f of filtersFor(c.remark).filters || []) sheetDue[f] = addMonths(c.date, MONTHS[f]);
        const dbDue = latestRound ? Object.fromEntries(CODES.map((f) => [f, latestRound[`${f}_ChangeDate`]])) : {};
        const dueDiff = CODES.filter((f) => sheetDue[f] && dbDue[f] && iso(sheetDue[f]) !== iso(new Date(dbDue[f])));
        if (dueDiff.length && !s.changes.some((c) => !filtersFor(c.remark).filters)) problems.push(`next due differs: ${dueDiff.map((f) => `${NAMES[f]} ${fmt(sheetDue[f])} (sheet) vs ${fmt(dbDue[f])} (system)`).join("; ")}`);

        results.push({
            row: e.row, year: e.year, sheetName, dbName,
            system: system ? `${types.get(String(system.systemTypeId)) || "Type not set"} at ${system.residence}` : "",
            install: s.install, sheetChanges: s.changes.length, dbChanges: known.length,
            sheetMissing: expectedRuns.length, dbMissing: missing.length,
            sheetLatest: s.changes.length ? s.changes[s.changes.length - 1].date : s.install,
            dbLatest: latestRound?.changedOn, due: dbDue, problems, notes,
        });
    }
    await mongoose.disconnect();
    const out = { database: target, auditedAt: new Date(), results };
    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(OUT_JSON, JSON.stringify(out, null, 2));
    const bad = results.filter((r) => r.problems.length);
    console.log(`${results.length} clients audited in ${target}: ${results.length - bad.length} match the sheet, ${bad.length} with differences, ${results.filter((r) => r.notes.length).length} with notes.`);
    for (const r of bad) console.log(`  row ${r.row} ${r.sheetName}: ${r.problems.join(" | ")}`);
    console.log(OUT_JSON);
}

main().catch((e) => { console.error(e); process.exitCode = 1; mongoose.disconnect(); });
