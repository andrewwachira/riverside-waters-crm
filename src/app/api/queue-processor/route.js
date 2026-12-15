// Standalone queue run. The daily Vercel cron (/api/cron) already processes the queue
// right after filling it; this endpoint is a backup for an external scheduler
// (e.g. cron-job.org) to drain anything left over during the day. It also updates the Google calendar.
import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { processQueue } from '@/lib/queue/processQueue';
import { syncCalendar } from '@/lib/calendar/sync';
import { sendEveningEmails } from '@/lib/technicians/evening';

export const dynamic = 'force-dynamic';
// Allow Vercel to run this function for up to 60s (accepted on every plan)
export const maxDuration = 60;

// How long one run keeps claiming new tasks (ms). It stays under cron-job.org's 30-second
// request timeout: a run that outlives the caller's timeout is reported as failed there,
// and cron-job.org disables jobs that keep failing. Unfinished tasks wait for the next run.
// Override with QUEUE_MAX_RUN_MS if the caller allows longer.
const MAX_EXECUTION_TIME = Number(process.env.QUEUE_MAX_RUN_MS) || 12000; // + at most one 12s SMS call and the 5s summary email = under 30s

// The Google calendar is updated afterwards when the queue was quick (it usually is empty). One call to
// Google takes 8s at most, so this run still ends before the caller's 30 seconds.
const CALENDAR_BEFORE_MS = 10000;
const CALENDAR_UNTIL_MS = 18000;

export async function GET(req) {
    // Only Vercel cron (or someone holding CRON_SECRET) may trigger processing
    const authHeader = req.headers.get('authorization');
    if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const startTime = Date.now();
    try {
        await db.connect();
        // From 6 PM, the team's emails for tomorrow if the evening cron hasn't sent them (a few seconds at most)
        const evening = await sendEveningEmails().catch((error) => ({ error: error.message }));
        const result = await processQueue({ budgetMs: MAX_EXECUTION_TIME });
        const elapsed = Date.now() - startTime;
        const calendar = elapsed < CALENDAR_BEFORE_MS ? await syncCalendar({ budgetMs: CALENDAR_UNTIL_MS - elapsed }) : { skipped: true };
        // Visible in the cron service's run history
        return NextResponse.json({ success: true, ...result, calendar, evening });
    } catch (error) {
        console.error('Error in queue processor:', error);
        return NextResponse.json({
            error: 'Queue processing failed',
            message: error.message
        }, { status: 500 });
    }
}
