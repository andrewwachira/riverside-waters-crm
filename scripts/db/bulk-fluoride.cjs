// Enters the fluoride readings of the "clean data" sheet (Client Information: "FL TEST BEFORE" and "FL TEST AFTER").
// They are taken once, after a purification system is installed: raw water against treated water. The sheet has no
// test dates, so none is saved. "ND" is the laboratory's "not detected".
//
//   node --env-file=.env.local scripts/db/bulk-fluoride.cjs <database>                    what would be entered
//   node --env-file=.env.local scripts/db/bulk-fluoride.cjs <database> --apply [--live]   enter it (--live for the live database)
//   node --env-file=.env.local scripts/db/bulk-fluoride.cjs <database> --undo <log> [--live]
//
// Reads exports/migration/fluoride-sheet.json: [{ row, recordId, uniqueId, installed, name, phone, phone2, before, after }]
// A system that already has a fluoride test is skipped, so a run can be repeated. Back up before a live run.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const DIR = path.join(process.cwd(), "exports", "migration");
const HOLD = path.join(DIR, "fluoride-hold.json"); // [sheet rows] kept back until the office has checked them
const [target, ...flags] = process.argv.slice(2);
const has = (f) => flags.includes(f);
const undoLog = has("--undo") ? flags[flags.indexOf("--undo") + 1] : null;

const last9 = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : null; };
const normName = (s) => String(s || "").toLowerCase().replace(/\b(dr|mr|mrs|ms)\b\.?/g, "").replace(/[^a-z]/g, "");
const day = (v) => new Date(v).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
const sheetDay = (s) => { const m = String(s).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null; };
const reading = (s) => {
    const t = String(s ?? "").trim();
    if (!t) return {};
    if (/^nd$/i.test(t)) return { nd: true, value: 0 };
    return /^\d+(\.\d+)?$/.test(t) ? { value: Number(t) } : { error: `"${t}" is not a reading` };
};

(async () => {
    if (!target || target.startsWith("--")) throw new Error("Name the database.");
    await mongoose.connect(process.env.MONGO_URI);
    const liveName = mongoose.connection.db.databaseName;
    if ((has("--apply") || undoLog) && target === liveName && !has("--live")) throw new Error(`"${target}" is the live database: add --live.`);
    const db = mongoose.connection.useDb(target).db;
    const tests = db.collection("tests");

    if (undoLog) {
        const log = JSON.parse(fs.readFileSync(undoLog, "utf8"));
        if (log.database !== target) throw new Error(`That log is for "${log.database}".`);
        const { deletedCount } = await tests.deleteMany({ _id: { $in: log.entered.map((e) => new mongoose.Types.ObjectId(e.testId)) } });
        console.log(`Removed ${deletedCount} of ${log.entered.length} tests.`);
        return mongoose.disconnect();
    }

    const rows = JSON.parse(fs.readFileSync(path.join(DIR, "fluoride-sheet.json"), "utf8"));
    const hold = new Set(fs.existsSync(HOLD) ? JSON.parse(fs.readFileSync(HOLD, "utf8")) : []);
    const clients = await db.collection("clients").find().toArray();
    const systems = await db.collection("purificationsystems").find().sort({ createdAt: 1 }).toArray();
    const existing = await tests.find().toArray();
    const firstSystem = (clientId) => systems.find((s) => String(s.clientId) === String(clientId));
    const tested = new Map(existing.filter((t) => t.testResults?.florideTest).map((t) => [String(t.systemId || firstSystem(t.clientId)?._id), t.testResults.florideTest]));

    const ready = [], already = [], issues = [], used = new Map();
    for (const r of rows) {
        const before = reading(r.before), after = reading(r.after);
        const label = `row ${r.row} ${r.name} (${r.before || "-"} -> ${r.after || "-"})`;
        const problem = (why) => issues.push({ row: r.row, label, why });
        if (before.error || after.error) { problem(before.error || after.error); continue; }

        // The record id of the sheet, the Unique ID kept on the system, or the phone number; the name must agree too
        const byId = clients.filter((c) => String(c._id) === r.recordId);
        const phone = last9(r.phone);
        const byPhone = clients.filter((c) => phone && [c.phoneNumber, c.contactPerson?.phoneNumber].some((p) => last9(p) === phone)
            || systems.some((s) => String(s.clientId) === String(c._id) && last9(s.onsiteContact?.phoneNumber) === phone && phone));
        // The second contact's number can be a relative who is a client too, so the name has to agree as well
        const bySecond = clients.filter((c) => last9(r.phone2) && last9(c.phoneNumber) === last9(r.phone2) && normName(`${c.firstName} ${c.lastName}`).includes(normName(r.name)));
        const owners = byId.length ? byId : byPhone.length ? byPhone : bySecond;
        const bySystem = systems.filter((s) => s.sheetRef && String(s.sheetRef) === String(r.uniqueId));
        const pool = owners.length ? systems.filter((s) => owners.some((c) => String(c._id) === String(s.clientId))) : bySystem;
        if (!pool.length) { problem("no client with this record id or phone number in the app"); continue; }
        const sameDay = pool.filter((s) => day(s.dateOfInstallation) === sheetDay(r.installed));
        const match = sameDay.length === 1 ? sameDay[0] : pool.length === 1 ? pool[0] : null;
        if (!match) { problem(`${pool.length} systems could be meant`); continue; }
        const client = clients.find((c) => String(c._id) === String(match.clientId));
        const appName = `${client.firstName || ""} ${client.lastName || ""}`.trim();
        const a = normName(appName), b = normName(r.name);
        const notes = [];
        if (a !== b && !a.includes(b) && !b.includes(a)) notes.push(`named "${appName}" in the app`);
        if (!sameDay.length) notes.push(`installed ${day(match.dateOfInstallation)} in the app, ${sheetDay(r.installed)} in the sheet`);

        const sid = String(match._id), item = { row: r.row, label, appName, systemId: sid, clientId: String(match.clientId), before, after, notes };
        if (tested.has(sid)) { already.push({ ...item, app: tested.get(sid) }); continue; }
        if (used.has(sid)) { problem(`the same system as row ${used.get(sid)}`); continue; }
        used.set(sid, r.row);
        if (hold.has(r.row)) { problem("kept back for the office to check"); continue; }
        if (before.value === undefined || after.value === undefined) { problem("only one of the two readings"); continue; }
        if (after.value > before.value) { problem("more fluoride after than before"); continue; }
        ready.push(item);
    }

    console.log(`${target}: ${rows.length} sheet rows | ${ready.length} to enter | ${already.length} already have a test | ${issues.length} need checking`);
    for (const i of ready) console.log(`  enter    ${i.label}${i.notes.length ? `   NOTE ${i.notes.join("; ")}` : ""}`);
    for (const i of already) console.log(`  already  ${i.label}   in the app: ${i.app.raw} -> ${i.app.treated}`);
    for (const i of issues) console.log(`  CHECK    ${i.label}: ${i.why}`);

    if (has("--apply") && ready.length) {
        const now = new Date();
        const file = path.join(DIR, `fluoride-apply-${target}-${now.toISOString().replace(/[:.]/g, "-")}.json`);
        const docs = ready.map((i) => ({
            _id: new mongoose.Types.ObjectId(),
            clientId: new mongoose.Types.ObjectId(i.clientId),
            systemId: new mongoose.Types.ObjectId(i.systemId),
            testResults: { florideTest: { raw: i.before.value, treated: i.after.value, ...(i.after.nd ? { treatedNotDetected: true } : {}), file: null }, otherTest: [] },
            createdAt: now, updatedAt: now, __v: 0,
        }));
        // The undo log is written first, so an interrupted run can still be undone
        fs.writeFileSync(file, JSON.stringify({ database: target, at: now, entered: docs.map((d, n) => ({ testId: String(d._id), row: ready[n].row, name: ready[n].appName })) }, null, 1));
        await tests.insertMany(docs);
        await db.collection("adminactivities").insertOne({
            name: "CLIENT TEST DOCUMENTATION",
            activity: { admin: "Andrew Wachira (via database script)", action: `Entered ${docs.length} fluoride tests from the clean data sheet` },
            date: now, createdAt: now, updatedAt: now,
        });
        console.log(`Entered ${docs.length} tests. Undo log: ${file}`);
    }
    await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
