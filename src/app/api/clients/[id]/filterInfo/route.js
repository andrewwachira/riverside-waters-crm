import { NextResponse as res ,} from "next/server";
import Filter from "@/lib/db/models/Filter";
import {auth } from "@/auth";
import db from "@/lib/db";
import mongoose from "mongoose";
import { latestRoundOf } from "@/lib/utils/filterRounds";
import { resolveClientSystem, systemRecordsQuery, labelOf } from "@/lib/purificationSystems/server";

export const dynamic = "force-dynamic";

// Returns the client's latest filter record (the one the edit-filter page edits)
export async function GET(request,{params}) {
    //the request arguement above seems not being used, do not remove it as the function wont work.
    try {
        const clientId = params.id;
        const user = (await auth())?.user;
        if(!user){
            return res.json({status:401, error:"This operation is only possible if you are logged in as an admin"},{status:401});
        }
        if(!mongoose.Types.ObjectId.isValid(clientId)){
            return res.json({status:404, error:"Client not found."});
        }
        await db.connect();
        // One purification system's rounds (?system=<id>; the client's only system when not given)
        const {system, systems, error} = await resolveClientSystem(clientId, request.nextUrl.searchParams.get("system") || undefined);
        if(error) return res.json({status:422, error});
        // Latest by change date, not by when it was saved (older rounds can be entered later)
        const latest = latestRoundOf(await Filter.find(systemRecordsQuery(system, systems)));
        if(!latest){
            return res.json({status:404, error:"This purification system has no filter information yet. Add it from the Filter Info Form first."});
        }
        return res.json({status:200, filter:latest, system:{_id:String(system._id), label:labelOf(system), many:systems.length > 1}});
    }catch (error) {
        return res.json({status:500,error:error.message});
    }
}
