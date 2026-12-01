// Moves the data to "one client, many purification systems", one to one:
//   1. Adds the purification system types (Platinum Wasser, Aqua Afya, Curo) if missing.
//   2. Gives every client that has no purification system one, carrying the client's county,
//      residence and installation date, with the client's primary contact as onsite contact.
//      Its type comes from a types file (client id -> type name), read from the clean data sheet.
//   3. Links every filter round, water test and reminder without a system to that system.
// Client fields are left in place (nothing is deleted), so restoring a backup or re-running is safe.
// Running it again does nothing new.
//
//   node --env-file=.env.local scripts/db/migrate-purification-systems.cjs <database> [types.json] [--apply]
//
// Without --apply it is a dry run: it reports what it would do and writes nothing.
// The live database also needs --live, so a test run can never change live data by mistake.
const fs = require("fs");
const mongoose = require("mongoose");

const TYPE_NAMES = ["Platinum Wasser", "Aqua Afya", "Curo"];

// "PLATINUM WASSER" / "aqua afya" / "Curo" -> the type's proper name
function typeNameFrom(text) {
    const t = String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
    return TYPE_NAMES.find((name) => name.toLowerCase() === t) || null;
}

async function migrate(target, { typesFile, apply = false, live = false } = {}) {
    if (!target) throw new Error("Usage: migrate-purification-systems.cjs <database> [types.json] [--apply] [--live]");
    await mongoose.connect(process.env.MONGO_URI);
    const liveName = mongoose.connection.db.databaseName;
    if (target === liveName && apply && !live) {
        await mongoose.disconnect();
        throw new Error(`"${target}" is the live database. Add --live to really change it.`);
    }
    const db = mongoose.connection.useDb(target, { useCache: false }).db;
    const now = new Date();
    const report = { database: target, mode: apply ? "APPLIED" : "dry run", typesAdded: [], systemsCreated: 0, byType: {}, unknownType: [], unrecognisedTypeText: [], filtersLinked: 0, testsLinked: 0, notificationsLinked: 0, orphans: [] };

    // 1. Types
    const types = db.collection("systemtypes");
    const typeIds = {};
    for (const name of TYPE_NAMES) {
        const existing = await types.findOne({ name }, { collation: { locale: "en", strength: 2 } });
        if (existing) { typeIds[name] = existing._id; continue; }
        report.typesAdded.push(name);
        const _id = new mongoose.Types.ObjectId();
        typeIds[name] = _id;
        if (apply) await types.insertOne({ _id, name, isActive: true, createdAt: now, updatedAt: now, __v: 0 });
    }

    // Type per client, from the sheet
    const typeOf = typesFile ? JSON.parse(fs.readFileSync(typesFile, "utf8")) : {};

    // 2. One system per client
    const systems = db.collection("purificationsystems");
    const clients = await db.collection("clients").find({}).toArray();
    const systemOf = new Map(); // client id -> system id
    for (const s of await systems.find({}).project({ clientId: 1 }).toArray()) {
        if (!systemOf.has(String(s.clientId))) systemOf.set(String(s.clientId), s._id);
    }
    for (const c of clients) {
        if (systemOf.has(String(c._id))) continue;
        const sheetType = typeOf[String(c._id)];
        const typeName = typeNameFrom(sheetType);
        if (sheetType && !typeName) report.unrecognisedTypeText.push(`${c.firstName} ${c.lastName}: "${sheetType}"`);
        if (!typeName) report.unknownType.push(`${c.firstName} ${c.lastName}`);
        report.byType[typeName || "(unknown)"] = (report.byType[typeName || "(unknown)"] || 0) + 1;

        const _id = new mongoose.Types.ObjectId();
        systemOf.set(String(c._id), _id);
        report.systemsCreated++;
        if (apply) await systems.insertOne({
            _id,
            clientId: c._id,
            ...(typeName ? { systemTypeId: typeIds[typeName] } : {}),
            county: c.county || "Nairobi",
            residence: c.residence || "",
            dateOfInstallation: c.dateOfInstallation,
            onsiteContact: { kind: "primary" },
            isActive: true,
            createdAt: c.createdAt || now,
            updatedAt: now,
            __v: 0,
        });
    }

    // 3. Link rounds, tests and reminders to the client's (only) system
    async function link(collectionName, key) {
        const coll = db.collection(collectionName);
        const docs = await coll.find({ systemId: { $exists: false } }).project({ clientId: 1 }).toArray();
        const ops = [];
        for (const d of docs) {
            const systemId = systemOf.get(String(d.clientId));
            if (!systemId) { report.orphans.push(`${collectionName} ${d._id} (client ${d.clientId} not found)`); continue; }
            ops.push({ updateOne: { filter: { _id: d._id }, update: { $set: { systemId } } } });
        }
        report[key] = ops.length;
        if (apply && ops.length) await coll.bulkWrite(ops);
    }
    await link("filters", "filtersLinked");
    await link("tests", "testsLinked");
    await link("notifications", "notificationsLinked");

    if (apply) await systems.createIndex({ clientId: 1 });
    await mongoose.disconnect();
    return report;
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const [target, typesFile] = args.filter((a) => !a.startsWith("--"));
    migrate(target, { typesFile, apply: args.includes("--apply"), live: args.includes("--live") })
        .then((r) => {
            const { unknownType, ...summary } = r;
            console.log(JSON.stringify(summary, null, 1));
            console.log(`Clients with no type in the sheet (${unknownType.length}): ${unknownType.join(", ")}`);
        })
        .catch((error) => { console.error(error.message); process.exit(1); });
}

module.exports = { migrate };
