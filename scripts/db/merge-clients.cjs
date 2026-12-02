// Merges a duplicate client record into the client it belongs to: the duplicate's purification
// systems (with their filter rounds, tests, reminders and SMS logs) move to the kept client, and
// the duplicate record is deleted. Used when a second machine was registered as a second client.
//
// The duplicate's phone number is kept as the onsite contact of the systems it brings, so their
// reminders keep going to the same number:
//   same number as the kept client          -> onsite contact: primary
//   the kept client's secondary contact     -> onsite contact: secondary
//   any other number                        -> onsite contact: that number, under the duplicate's name
//                                              (the kept client's name when both records are the same person)
//
//   node --env-file=.env.local scripts/db/merge-clients.cjs <database> <keepId> <duplicateId> [--first-name "Dr."] [--last-name "Mwaniki"] [--apply] [--live]
//
// Without --apply it only reports what it would do. The live database also needs --live.
// Take a backup first (scripts/db/backup.cjs).
const mongoose = require("mongoose");

const norm = (p) => {
    const d = String(p ?? "").replace(/\D/g, "");
    if (d.length === 12 && d.startsWith("254")) return d;
    if (d.length === 10 && d.startsWith("0")) return "254" + d.slice(1);
    if (d.length === 9) return "254" + d;
    return null;
};
const fullName = (c) => `${String(c.firstName || "").trim()} ${String(c.lastName || "").trim()}`.trim();

async function merge(target, keepId, dupId, { apply = false, live = false, lastName, firstName } = {}) {
    if (!target || !keepId || !dupId) throw new Error("Usage: merge-clients.cjs <database> <keepId> <duplicateId> [--last-name NAME] [--apply] [--live]");
    if (keepId === dupId) throw new Error("The two ids are the same client.");
    await mongoose.connect(process.env.MONGO_URI);
    const liveName = mongoose.connection.db.databaseName;
    if (target === liveName && apply && !live) {
        await mongoose.disconnect();
        throw new Error(`"${target}" is the live database. Add --live to really change it.`);
    }
    const db = mongoose.connection.useDb(target, { useCache: false }).db;
    const id = (x) => new mongoose.Types.ObjectId(x);
    const [keep, dup] = await Promise.all([db.collection("clients").findOne({ _id: id(keepId) }), db.collection("clients").findOne({ _id: id(dupId) })]);
    if (!keep || !dup) { await mongoose.disconnect(); throw new Error(`Client not found: ${!keep ? keepId : dupId}`); }

    const keptName = (firstName || lastName) ? `${firstName || String(keep.firstName).trim()} ${lastName || String(keep.lastName).trim()}` : fullName(keep);
    // The onsite contact is named after the duplicate record (e.g. a branch), unless it is the same name
    const dupClean = fullName(dup).replace(/\s*[-–(]+\s*(machine.*|aqua.*|platinum.*|curo.*)$/i, "").trim();
    const onsiteName = dupClean.toLowerCase() === keptName.toLowerCase() || dupClean.toLowerCase() === fullName(keep).toLowerCase() ? keptName : fullName(dup);
    const dupPhone = norm(dup.phoneNumber);
    let onsite;
    if (dupPhone && dupPhone === norm(keep.phoneNumber)) onsite = { kind: "primary" };
    else if (dupPhone && dupPhone === norm(keep.contactPerson?.phoneNumber)) onsite = { kind: "secondary" };
    else if (dupPhone) onsite = { kind: "other", name: onsiteName, phoneNumber: dupPhone };
    else onsite = { kind: "primary" };

    const q = { clientId: dup._id };
    const systems = await db.collection("purificationsystems").find(q).toArray();
    const counts = {};
    for (const c of ["filters", "tests", "notifications", "messagelogs"]) counts[c] = await db.collection(c).countDocuments(q);
    // The duplicate's secondary contact is copied when the kept client has none (and it isn't the kept client's own number)
    const copySecondary = !String(keep.contactPerson?.name || "").trim() && String(dup.contactPerson?.name || "").trim()
        && norm(dup.contactPerson?.phoneNumber) !== norm(keep.phoneNumber);
    // A kept number saved in another format (e.g. 07...) is stored the standard way once the duplicate is gone
    const keepPhoneFixed = norm(keep.phoneNumber) && norm(keep.phoneNumber) !== keep.phoneNumber ? norm(keep.phoneNumber) : null;

    const report = {
        database: target, mode: apply ? "APPLIED" : "dry run",
        keep: `${fullName(keep)} (${keep.phoneNumber})${keptName !== fullName(keep) ? ` -> renamed "${keptName}"` : ""}${keepPhoneFixed ? ` -> phone ${keepPhoneFixed}` : ""}`,
        absorb: `${fullName(dup)} (${dup.phoneNumber})`,
        systemsMoved: systems.length,
        onsiteContactForMovedSystems: onsite,
        recordsMoved: counts,
        secondaryContactCopied: copySecondary ? dup.contactPerson : null,
    };
    if (apply) {
        const now = new Date();
        // Systems that had their own onsite contact keep it; the rest get the duplicate's number
        for (const s of systems) {
            const set = { clientId: keep._id, updatedAt: now };
            if (!s.onsiteContact || s.onsiteContact.kind === "primary") set.onsiteContact = onsite;
            await db.collection("purificationsystems").updateOne({ _id: s._id }, { $set: set });
        }
        for (const c of ["filters", "tests", "notifications", "messagelogs", "visits"]) await db.collection(c).updateMany(q, { $set: { clientId: keep._id } });
        const clientSet = { updatedAt: now };
        if (firstName) clientSet.firstName = firstName;
        if (lastName) clientSet.lastName = lastName;
        if (copySecondary) clientSet.contactPerson = dup.contactPerson;
        await db.collection("clients").updateOne({ _id: keep._id }, { $set: clientSet });
        await db.collection("clients").deleteOne({ _id: dup._id });
        if (keepPhoneFixed) await db.collection("clients").updateOne({ _id: keep._id }, { $set: { phoneNumber: keepPhoneFixed } });
        await db.collection("adminactivities").insertOne({
            name: "MERGE CLIENTS",
            activity: { admin: "Andrew Wachira (via database script)", action: `Merged ${fullName(dup)} (${dup.phoneNumber}) into ${keptName} (${keep.phoneNumber}): ${systems.length} purification system(s) moved, onsite contact ${onsite.kind}${onsite.phoneNumber ? ` ${onsite.phoneNumber}` : ""}` },
            date: now,
        });
        report.after = {
            systemsOfKeptClient: await db.collection("purificationsystems").countDocuments({ clientId: keep._id }),
            duplicateStillExists: !!(await db.collection("clients").findOne({ _id: dup._id })),
            leftOnDuplicate: Object.fromEntries(await Promise.all(["purificationsystems", "filters", "tests", "notifications", "messagelogs", "visits"].map(async (c) => [c, await db.collection(c).countDocuments(q)]))),
        };
    }
    await mongoose.disconnect();
    return report;
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const flag = (n) => args.includes(n);
    const valueOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
    const lastName = valueOf("--last-name");
    const firstName = valueOf("--first-name");
    const positional = args.filter((a, i) => !a.startsWith("--") && !["--last-name", "--first-name"].includes(args[i - 1]));
    const [target, keepId, dupId] = positional;
    merge(target, keepId, dupId, { apply: flag("--apply"), live: flag("--live"), lastName, firstName })
        .then((r) => console.log(JSON.stringify(r, null, 1)))
        .catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { merge };
