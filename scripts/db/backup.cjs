// Backs up every collection of a database to exports/backups/<database>-<time>/.
// Each collection is saved as Extended JSON (ObjectIds and dates survive), with its indexes
// and a manifest of record counts. exports/ is git-ignored: backups hold personal data.
//
//   node --env-file=.env.local scripts/db/backup.cjs                 (the live database)
//   node --env-file=.env.local scripts/db/backup.cjs riverside_test  (another database)
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { EJSON } = require("bson");

async function backup(dbName) {
    await mongoose.connect(process.env.MONGO_URI, dbName ? { dbName } : {});
    const db = mongoose.connection.db;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = path.join(process.cwd(), "exports", "backups", `${db.databaseName}-${stamp}`);
    fs.mkdirSync(dir, { recursive: true });

    const manifest = { database: db.databaseName, takenAt: new Date().toISOString(), collections: {} };
    for (const { name } of await db.listCollections().toArray()) {
        const docs = await db.collection(name).find({}).toArray();
        fs.writeFileSync(path.join(dir, `${name}.json`), EJSON.stringify(docs, { relaxed: false }));
        fs.writeFileSync(path.join(dir, `${name}.indexes.json`), JSON.stringify(await db.collection(name).indexes(), null, 1));
        manifest.collections[name] = docs.length;
    }
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
    await mongoose.disconnect();
    return { dir, manifest };
}

if (require.main === module) {
    backup(process.argv[2])
        .then(({ dir, manifest }) => { console.log(`Backed up to ${dir}`); console.log(manifest.collections); })
        .catch((error) => { console.error(error); process.exit(1); });
}

module.exports = { backup };
