import { NextResponse as res } from 'next/server'
import County from "@/lib/db/models/County";
import User from "@/lib/db/models/User";
import db from "@/lib/db";
import { auth } from "@/auth";
import { counties } from '@/lib/utils/data/counties';

// Must never be static: a static GET runs during `next build` (it was re-seeding on every deploy)
export const dynamic = "force-dynamic";

// Replaces the county list with the built-in one. Root admin only.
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
    await County.deleteMany();
    await County.insertMany(counties);
    return res.json({message:"seeded succesfully"})
}
