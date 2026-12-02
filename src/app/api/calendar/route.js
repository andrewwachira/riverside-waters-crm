// The Google Calendar panel in Settings: GET = is it set up and when did it last run, POST = run it now
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import db from "@/lib/db";
import System from "@/lib/db/models/System";
import { calendarConfigured, calendarId, getCalendarName, serviceAccountEmail } from "@/lib/calendar/google";
import { syncCalendar } from "@/lib/calendar/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const RUN_MS = 15000; // the page asks again until nothing is left

const signedIn = async () => !!(await auth())?.user?._id;
const refused = () => NextResponse.json({ error: "Admin Login required" }, { status: 401 });

export async function GET() {
    if (!(await signedIn())) return refused();
    if (!calendarConfigured()) return NextResponse.json({ configured: false });
    const status = { configured: true, calendarId: calendarId(), account: serviceAccountEmail() };
    try {
        await db.connect();
        status.last = (await System.findOne().select("calendarSync").lean())?.calendarSync || null;
        status.name = await getCalendarName();
    } catch (error) {
        status.problem = error.message;
    }
    return NextResponse.json(status);
}

export async function POST() {
    if (!(await signedIn())) return refused();
    if (!calendarConfigured()) return NextResponse.json({ error: "Google Calendar is not set up yet." }, { status: 409 });
    try {
        await db.connect();
        return NextResponse.json(await syncCalendar({ budgetMs: RUN_MS }));
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
