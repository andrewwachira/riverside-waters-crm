import { NextResponse as res } from 'next/server'
import User from '@/lib/db/models/User';
import db from "@/lib/db";
import { auth } from '@/auth';

export const dynamic = "force-dynamic";

export async function GET(){
    const session = await auth();
    if(!session?.user?.email){
        return res.json({ error: "Admin Login required" }, { status: 401 });
    }
    await db.connect();
    // The signed-in admin's own profile, without secrets
    const userData = await User.findOne({email:session.user.email})
        .select("-password -resetTokenHash -resetTokenExpires");
    return res.json(userData);
}
