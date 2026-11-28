import { NextResponse as res ,} from "next/server";
import Filter from "@/lib/db/models/Filter";
import {auth } from "@/auth";
import db from "@/lib/db";
import mongoose from "mongoose";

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
        // find() returns [] (never null) when there are no records, so check for "latest" directly
        const latest = await Filter.findOne({clientId}).sort({createdAt:-1});
        if(!latest){
            return res.json({status:404, error:"This client has no filter information yet. Add it from the Filter Info Form first."});
        }
        return res.json({status:200, filter:latest});
    }catch (error) {
        return res.json({status:500,error:error.message});
    }
}
