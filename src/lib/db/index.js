const mongoose = require("mongoose");

// One connection is shared by every request on a server instance (and survives
// hot reloads in dev via globalThis). It is opened once and then reused.
const cached = globalThis._mongoose || (globalThis._mongoose = { promise: null });

async function connect(){
    // 1 = connected: reuse it
    if(mongoose.connection.readyState === 1){
        return mongoose.connection;
    }
    // Share one in-flight connection attempt between concurrent requests
    if(!cached.promise){
        // MONGO_DB_NAME picks another database on the same cluster (e.g. a test copy for local
        // development). Unset, the database named in MONGO_URI is used (the live one).
        const options = process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {};
        cached.promise = mongoose.connect(process.env.MONGO_URI, options).catch((error) => {
            cached.promise = null; // let the next request try again
            throw error;
        });
    }
    try {
        await cached.promise;
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);
        // Throw so callers fail fast instead of queries hanging for 10s and timing out
        throw error;
    }
    return mongoose.connection;
}

// Intentionally a no-op. Closing the shared connection broke any other request
// still using it (e.g. a delete right after the client page rendered). Mongoose
// reconnects on its own if the connection drops, and serverless instances are
// cleaned up by the platform. Existing calls are kept so nothing else must change.
async function disconnect(){
    return;
}

function convertClientDocToObj(doc){
    if(!doc){
        return null
    }
    if(doc?._id) doc._id = doc._id.toString();
    if(doc?.createdAt) doc.createdAt = doc.createdAt.toISOString();
    if(doc?.updatedAt) doc.updatedAt = doc.updatedAt.toISOString();
    if (doc.__v !== undefined) doc.__v = doc.__v.toString();
    return doc;
}

function convertFilterDocToObj(doc){
    if(!doc){
        return null
    }
    if(doc?._id) doc._id = doc._id.toString();
    if(doc?.createdAt) doc.createdAt = doc.createdAt.toISOString();
    if(doc?.updatedAt) doc.updatedAt = doc.updatedAt.toISOString();
    if(doc?.u3_ChangeDate) doc.u3_ChangeDate = doc.u3_ChangeDate.toISOString();
    if(doc?.ro_ChangeDate) doc.ro_ChangeDate = doc.ro_ChangeDate.toISOString();
    if(doc?.pc_ChangeDate) doc.pc_ChangeDate = doc.pc_ChangeDate.toISOString();
    if(doc?.rc_ChangeDate) doc.rc_ChangeDate = doc.rc_ChangeDate.toISOString();
    if(doc?.changeHistory.length > 0) changeHistory.map(change => {
            return  change._id = change._id.toString(),change.adminId = change.adminId.toString(),change.date = change.date.toISOString();
        }
    )
    if (doc.__v !== undefined) doc.__v = doc.__v.toString();
    return doc;
}

const db = {connect, disconnect,convertClientDocToObj,convertFilterDocToObj}
module.exports = db