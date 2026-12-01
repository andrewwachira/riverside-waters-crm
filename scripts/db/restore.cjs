// Restores a backup made by backup.cjs into a database: every collection in the backup is
// replaced by the backed-up records (and its indexes recreated). Collections that are not in
// the backup are left alone.
//
//   node --env-file=.env.local scripts/db/restore.cjs <backup folder> <target database>
//
// The live database (the one MONGO_URI points at) is only replaced when --replace-live is
// added as well, so a test restore can never overwrite live data by mistake.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { EJSON } = require("bson");

async function restore(dir, target, { replaceLive = false } = {}) {
    if (!dir || !target) throw new Error("Usage: restore.cjs <backup folder> <target database> [--replace-live]");
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));

    await mongoose.connect(process.env.MONGO_URI);
    const liveName = mongoose.connection.db.databaseName;
    if (target === liveName && !replaceLive) {
        await mongoose.disconnect();
        throw new Error(`"${target}" is the live database. Add --replace-live to really replace it.`);
    }
    const db = mongoose.connection.useDb(target, { useCache: false }).db;

    const restored = {};
    for (const name of Object.keys(manifest.collections)) {
        const docs = EJSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8"), { relaxed: false });
        const indexes = JSON.parse(fs.readFileSync(path.join(dir, `${name}.indexes.json`), "utf8"));
        const exists = (await db.listCollections({ name }).toArray()).length > 0;
        if (exists) await db.collection(name).drop();
        await db.createCollection(name);
        if (docs.length) await db.collection(name).insertMany(docs, { ordered: true });
        for (const { key, name: indexName, v, ns, ...options } of indexes) {
            if (indexName === "_id_") continue;
            await db.collection(name).createIndex(key, { name: indexName, ...options });
        }
        restored[name] = docs.length;
    }
    await mongoose.disconnect();
    return { from: manifest.database, takenAt: manifest.takenAt, into: target, restored };
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const replaceLive = args.includes("--replace-live");
    const [dir, target] = args.filter((a) => !a.startsWith("--"));
    restore(dir, target, { replaceLive })
        .then((result) => console.log(result))
        .catch((error) => { console.error(error.message); process.exit(1); });
}

module.exports = { restore };
