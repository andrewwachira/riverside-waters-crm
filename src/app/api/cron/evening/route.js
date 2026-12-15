// The evening Vercel cron (18:00 in Kenya): emails each person on the visit team their visits for tomorrow.
// The hourly queue run (/api/queue-processor) does the same as a backup; nobody is emailed twice.
import { NextResponse } from "next/server";
import db from "@/lib/db";
import { sendEveningEmails } from "@/lib/technicians/evening";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req) {
    if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
        await db.connect();
        return NextResponse.json({ success: true, evening: await sendEveningEmails() });
    } catch (error) {
        console.error("Evening team email failed:", error);
        return NextResponse.json({ error: "Evening email failed", message: error.message }, { status: 500 });
    }
}
