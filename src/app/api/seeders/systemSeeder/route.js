import { NextResponse as res } from 'next/server'
import System from "@/lib/db/models/System";
import User from "@/lib/db/models/User";
import db from "@/lib/db";
import { auth } from "@/auth";

// Must never be static: a static GET runs during `next build`, which used to wipe
// the saved settings (admin slots, Google sign-in) on every deploy.
export const dynamic = "force-dynamic";

// Creates the system settings document only if none exists. It never deletes or
// resets existing settings. Root admin only.
export async function GET(){
    const sessionUser = (await auth())?.user;
    if(!sessionUser?._id){
        return res.json({message:"Admin Login required"},{status:401});
    }
    await db.connect();
    const admin = await User.findById(sessionUser._id).select("isSuperAdmin").lean();
    if(!admin?.isSuperAdmin){
        return res.json({message:"Only the Root admin can run seeders"},{status:403});
    }

    const existing = await System.findOne().lean();
    if(existing){
        return res.json({message:"System settings already exist; nothing changed."});
    }
    await new System({ googleSignIn:false, adminAccounts: 2 }).save();
    return res.json({message:"Success"});
}
