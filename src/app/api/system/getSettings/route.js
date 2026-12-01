import { NextResponse as res } from "next/server";
import db from "@/lib/db";
import System from "@/lib/db/models/System";
import  {auth} from "@/auth";
import User from "@/lib/db/models/User";

export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const session = await auth();
        if(!session?.user){
            return res.json({ error: "Admin Login required" }, { status: 401 });
        }
        await db.connect();
        // Never send password hashes, reset tokens or the stored rootAdmin credentials to the browser
        const system = await System.findOne().select("-rootAdmin");
        // Root admin first, then by name
        const users = await User.find().select("name image isSuperAdmin").sort({ isSuperAdmin: -1, name: 1 });
        return res.json({system,users});

    } catch (error) {
        console.error("getSettings failed:", error);
        return res.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
