// Enters the filter history from the bulk plan (bulk-filter-plan.cjs) into a database.
// Only "ready" clients are entered, and only into purification systems that still have no
// filter records, so running it twice never duplicates anything. It writes the same records
// the Filter form does: an installation round, the filter changes in date order (numbered
// 1, 2, 3...), "missing filter information" entries for runs of dashes, and only the latest
// known change keeps Active filters (everything before it is Replaced).
//
//   node --env-file=.env.local scripts/db/bulk-filter-apply.cjs <database> --admin "<admin name>"
//        [--year 2025] [--rows 17,39] [--apply] [--live]
//   node --env-file=.env.local scripts/db/bulk-filter-apply.cjs <database> --undo <log file> [--apply] [--live]
//
// Without --apply it only reports what it would do. The live database also needs --live.
// Every applied run writes a log to exports/migration/ that --undo uses to remove exactly
// what that run added.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const ROOT = path.join(__dirname, "..", "..");
const PLAN = path.join(ROOT, "exports", "migration", "bulk-plan.json");
const CODES = ["u3", "ro", "pc", "rc"];
const NAMES = { u3: "Ultra 3", ro: "Reverse Osmosis", pc: "Post Carbon", rc: "Remineralizing Cartilage" };
const fmt = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const day = (d) => { const x = new Date(d); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate())); };

function arg(name) { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : undefined; }
const flag = (name) => process.argv.includes(name);

/** The Filter records for one plan entry, in order, plus a short description */
function buildRecords(entry, system, adminId, now) {
    const rounds = entry.rounds;
    if (!rounds?.length || rounds[0].type !== "installation") throw new Error("the plan has no installation round");
    const lastKnownAt = rounds.map((r) => r.type).lastIndexOf("change") > -1
        ? rounds.map((r) => r.type).lastIndexOf("change") : 0;
    const records = [];
    let number = 0, prevKnown = null;
    rounds.forEach((r, i) => {
        const base = { _id: new mongoose.Types.ObjectId(), clientId: system.clientId, systemId: system._id, adminId, createdAt: now, updatedAt: now, __v: 0 };
        if (r.type === "missing") {
            number += 1;
            records.push({
                ...base,
                missing: true,
                missingAfter: day(r.after),
                u3_ChangeDate: prevKnown.u3_ChangeDate, ro_ChangeDate: prevKnown.ro_ChangeDate,
                pc_ChangeDate: prevKnown.pc_ChangeDate, rc_ChangeDate: prevKnown.rc_ChangeDate,
                changeCycle: String(number), changeCycleIndex: number,
                filtersChanged: [], filterChangeHistory: [],
                comments: `From the clean data sheet (row ${entry.row}): dashes. A replacement was done after ${fmt(r.after)}, but its date and filters weren't written down.`,
                status: CODES.map((c) => ({ filterName: c, status: "Replaced", _id: new mongoose.Types.ObjectId() })),
            });
            return;
        }
        const isInstall = r.type === "installation";
        if (!isInstall) number += 1;
        const changedOn = day(r.date);
        const due = Object.fromEntries(CODES.map((c) => [c, day(r.due[c])]));
        const latest = i === lastKnownAt;
        let comments = `From the clean data sheet (row ${entry.row})${r.remark ? `, remark "${r.remark}"` : ""}.`;
        if (latest && entry.trailingDashes) comments += " The sheet shows dashes after this change; it is taken as the latest change until a colleague confirms no later replacement was done.";
        const rec = {
            ...base,
            changedOn,
            u3_ChangeDate: due.u3, ro_ChangeDate: due.ro, pc_ChangeDate: due.pc, rc_ChangeDate: due.rc,
            changeCycle: isInstall ? "Installation" : String(number),
            changeCycleIndex: isInstall ? 0 : number,
            filtersChanged: r.filters,
            filterChangeHistory: r.filters.map((c) => ({ _id: new mongoose.Types.ObjectId(), filterName: c, prevDate: changedOn, nextDate: due[c] })),
            comments,
            // Only the latest known round is live; the reminders look at every round with an Active filter
            status: CODES.map((c) => ({ filterName: c, status: latest ? "Active" : "Replaced", _id: new mongoose.Types.ObjectId() })),
        };
        records.push(rec);
        prevKnown = rec;
    });
    const missing = records.filter((r) => r.missing).length;
    const last = records[lastKnownAt];
    const summary = `${records.length} rounds (${number} filter changes${missing ? `, ${missing} missing` : ""}); latest ${fmt(last.changedOn)}, next due ${CODES.map((c) => `${NAMES[c]} ${fmt(last[`${c}_ChangeDate`])}`).join(", ")}`;
    return { records, summary, missing };
}

async function connect(target, live) {
    await mongoose.connect(process.env.MONGO_URI);
    const liveName = mongoose.connection.db.databaseName;
    if (!target) throw new Error("Name the database to write to (e.g. riverside_test).");
    if (target === liveName && !live) throw new Error(`"${target}" is the live database. Add --live to write to it.`);
    return mongoose.connection.useDb(target, { useCache: false }).db;
}

async function undo(target, logFile, apply, live) {
    const log = JSON.parse(fs.readFileSync(logFile, "utf8"));
    if (log.database !== target) throw new Error(`That log is for "${log.database}", not "${target}".`);
    const db = await connect(target, live);
    const filterIds = log.entries.flatMap((e) => e.filterIds).map((id) => new mongoose.Types.ObjectId(id));
    const activityIds = log.entries.map((e) => e.activityId).filter(Boolean).map((id) => new mongoose.Types.ObjectId(id));
    const found = await db.collection("filters").countDocuments({ _id: { $in: filterIds } });
    console.log(`${log.entries.length} clients, ${found} of ${filterIds.length} filter records still there.`);
    if (!apply) { console.log("Dry run: add --apply to remove them."); return; }
    const f = await db.collection("filters").deleteMany({ _id: { $in: filterIds } });
    const a = await db.collection("adminactivities").deleteMany({ _id: { $in: activityIds } });
    console.log(`Removed ${f.deletedCount} filter records and ${a.deletedCount} activity entries from ${target}.`);
}

async function main() {
    const target = process.argv[2];
    const apply = flag("--apply"), live = flag("--live");
    if (arg("--undo")) return undo(target, arg("--undo"), apply, live);

    const adminName = arg("--admin");
    if (!adminName) throw new Error('Name the admin the records are entered by: --admin "<admin name as in Settings>"');
    const year = arg("--year") ? Number(arg("--year")) : null;
    const onlyRows = arg("--rows") ? new Set(arg("--rows").split(",").map(Number)) : null;

    const { createdAt, plan } = JSON.parse(fs.readFileSync(PLAN, "utf8"));
    const db = await connect(target, live);
    const admin = await db.collection("users").findOne({ name: adminName });
    if (!admin) throw new Error(`No admin called "${adminName}" in ${target}.`);
    console.log(`Plan made ${new Date(createdAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })}. Target: ${target}. ${apply ? "APPLYING" : "Dry run"}.`);

    const chosen = plan.filter((e) => e.status === "ready" && (!year || e.year === year) && (!onlyRows || onlyRows.has(e.row)));
    const now = new Date();
    const results = [], skipped = [];
    let rounds = 0, missing = 0;
    // The undo log is saved before each client's records are written, so a run that stops
    // partway (lost connection) can still be undone exactly with --undo
    const file = path.join(ROOT, "exports", "migration", `bulk-apply-${target}-${now.toISOString().replace(/[:.]/g, "-")}.json`);
    const saveLog = () => fs.writeFileSync(file, JSON.stringify({ database: target, appliedAt: now, admin: admin.name, entries: results }, null, 2));
    for (const entry of chosen) {
        // Re-check against the target now: the system must exist, belong to the client and have no rounds yet
        const system = await db.collection("purificationsystems").findOne({ _id: new mongoose.Types.ObjectId(entry.systemId) });
        if (!system) { skipped.push(`row ${entry.row} ${entry.name}: purification system not found`); continue; }
        if (String(system.clientId) !== entry.clientId) { skipped.push(`row ${entry.row} ${entry.name}: the system now belongs to another client`); continue; }
        const existing = await db.collection("filters").countDocuments({ systemId: system._id });
        if (existing) { skipped.push(`row ${entry.row} ${entry.name}: already has ${existing} rounds`); continue; }
        const client = await db.collection("clients").findOne({ _id: system.clientId });
        let built;
        try { built = buildRecords(entry, system, admin._id, now); }
        catch (e) { skipped.push(`row ${entry.row} ${entry.name}: ${e.message}`); continue; }
        rounds += built.records.length; missing += built.missing;
        const who = client ? `${client.firstName} ${client.lastName}` : entry.name;
        const result = { row: entry.row, name: who, systemId: entry.systemId, summary: built.summary, filterIds: built.records.map((r) => String(r._id)) };
        results.push(result);
        if (apply) {
            const activityId = new mongoose.Types.ObjectId();
            result.activityId = String(activityId);
            saveLog();
            await db.collection("filters").insertMany(built.records);
            await db.collection("adminactivities").insertOne({
                _id: activityId,
                name: "CLIENT FILTER REGISTRATION",
                activity: { admin: admin.name, action: `Bulk entry from the clean data sheet (row ${entry.row}) for ${who} (${entry.systemLabel}): ${built.summary}` },
                date: now,
            });
        }
    }

    for (const r of results) console.log(`  row ${r.row} ${r.name}: ${r.summary}`);
    if (skipped.length) { console.log(`\nSkipped ${skipped.length}:`); for (const s of skipped) console.log(`  ${s}`); }
    console.log(`\n${results.length} clients, ${rounds} rounds (${missing} missing filter information)${apply ? " entered" : " would be entered"} in ${target}.`);
    if (apply && results.length) { saveLog(); console.log(`Log (for --undo): ${file}`); }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
