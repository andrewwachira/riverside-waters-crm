// Standalone queue run. The daily Vercel cron (/api/cron) already processes the queue
// right after filling it; this endpoint is a backup for an external scheduler
// (e.g. cron-job.org) to drain anything left over during the day.
import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { processQueue } from '@/lib/queue/processQueue';

export const dynamic = 'force-dynamic';
// Allow Vercel to run this function for up to 60s (accepted on every plan)
export const maxDuration = 60;

// How long one run keeps claiming new tasks (ms). It stays under cron-job.org's 30-second
// request timeout: a run that outlives the caller's timeout is reported as failed there,
// and cron-job.org disables jobs that keep failing. Unfinished tasks wait for the next run.
// Override with QUEUE_MAX_RUN_MS if the caller allows longer.
const MAX_EXECUTION_TIME = Number(process.env.QUEUE_MAX_RUN_MS) || 12000; // + at most one 12s SMS call and the 5s summary email = under 30s

export async function GET(req) {
    // Only Vercel cron (or someone holding CRON_SECRET) may trigger processing
    const authHeader = req.headers.get('authorization');
    if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        await db.connect();
        const result = await processQueue({ budgetMs: MAX_EXECUTION_TIME });
        // Visible in the cron service's run history
        return NextResponse.json({ success: true, ...result });
    } catch (error) {
        console.error('Error in queue processor:', error);
        return NextResponse.json({
            error: 'Queue processing failed',
            message: error.message
        }, { status: 500 });
    }
}
