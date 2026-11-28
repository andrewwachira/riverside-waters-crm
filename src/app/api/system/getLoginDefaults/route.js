import { NextResponse as res } from "next/server";
import db from "@/lib/db";
import System from "@/lib/db/models/System";
import User from "@/lib/db/models/User";

// Must run per request: otherwise the admin count and Google setting are frozen at build time
export const dynamic = "force-dynamic";

export const GET = async()=> {
    try {
        await db.connect();
        const system = await System.findOne().select("googleSignIn adminAccounts");
        const users = await User.collection.countDocuments();
        return res.json({status:200,system,users});
    } catch (error) {
        return res.json({status:500,error:error.message})
    }
}