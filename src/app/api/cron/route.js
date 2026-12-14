// app/api/cron/route.js 
import { NextResponse } from 'next/server';
import db from '@/lib/db';
import Filter from '@/lib/db/models/Filter';
import Notification from '@/lib/db/models/Notification';
import ProcessingQueue from '@/lib/db/models/ProcessingQueue';
import { processQueue } from '@/lib/queue/processQueue';
import { PAST_DUE_AFTER_DAYS, PAST_DUE_LAST_DAY } from '@/lib/queue/reminders';
import { syncCalendar } from '@/lib/calendar/sync';

// Force this route to be dynamically rendered at runtime (fixes the build error)
export const dynamic = 'force-dynamic';
// Vercel allows a function up to 60s on every plan; queueing takes a few seconds,
// the rest is used to process the queue in the same run.
export const maxDuration = 60;
const RUN_BUDGET_MS = 42000; // leaves time for a last SMS (12s at most) and the summary email (5s at most)
// Afterwards the Google calendar is updated with the time left, so due dates reach it at least once a day
// even if the hourly job (cron-job.org) stops. One call to Google takes 8s at most.
const CALENDAR_UNTIL_MS = 50000, CALENDAR_MIN_MS = 5000;

/**
 * Main handler for the daily Vercel cron job (08:00 in Kenya):
 * 1. finds the work to be done (status updates, reminders due in a month, retries) and queues it
 * 2. processes the queue straight away, so reminders go out in this same run
 * 3. updates the Google calendar with the time left.
 * Anything not finished stays queued for the next run (or for /api/queue-processor).
 */
export async function GET(req) {
    try {
        console.log('Received cron job request');

        // Verify the cron job signature (Vercel sends "Bearer <CRON_SECRET>")
        const authHeader = req.headers.get('authorization');
        if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
             return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
      
        console.log('Starting filter status check job');
        const startTime = Date.now();
        
        // Connect to the database
        await db.connect();
        
        // Current date references
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        const oneMonthFromNow = new Date();
        oneMonthFromNow.setMonth(oneMonthFromNow.getMonth() + 1);
        oneMonthFromNow.setHours(0, 0, 0, 0);
        
        // Matches a filter record where that specific filter is still Active and its date matches.
        // (Checking "any filter Active" + "any date" separately queued records whose only
        // past date belonged to a filter already marked Past Due - every day, forever.)
        const FILTERS = ['u3', 'ro', 'pc', 'rc'];
        const activeWithDate = (dateCondition) => ({
            $or: FILTERS.map((name) => ({
                [`${name}_ChangeDate`]: dateCondition,
                status: { $elemMatch: { filterName: name, status: 'Active' } }
            }))
        });

        // STEP 1: Queue filter status updates for past due filters
        const filtersToUpdate = await Filter.find(activeWithDate({ $lt: today })).select('_id').lean();
        
        console.log(`Found ${filtersToUpdate.length} filters to update status`);
        
        const updateQueue = filtersToUpdate.map(filter => ({
            filterId: filter._id,
            taskType: 'StatusUpdate',
            status: 'Pending',
            createdAt: new Date(),
            priority: 1
        }));
        
        // STEP 2: Queue notification creation for filters due in one month
        const monthWindow = 2; // 2 days window
        const DAY_MS = 24 * 60 * 60 * 1000;
        const filtersForNotification = await Filter.find(activeWithDate({
            $gte: new Date(oneMonthFromNow.getTime() - monthWindow * DAY_MS),
            $lte: new Date(oneMonthFromNow.getTime() + monthWindow * DAY_MS)
        })).select('_id').lean();
        
        console.log(`Found ${filtersForNotification.length} filters for notification checks`);
        
        const notificationQueue = filtersForNotification.map(filter => ({
            filterId: filter._id,
            taskType: 'NotificationCheck',
            status: 'Pending',
            createdAt: new Date(),
            priority: 2
        }));

        // STEP 2b: Queue past-due reminders for filters whose date passed 3-9 days ago
        // and that haven't been replaced (status Active or Past Due)
        const pastDueFrom = new Date(today.getTime() - PAST_DUE_LAST_DAY * DAY_MS);
        const pastDueTo = new Date(today.getTime() - PAST_DUE_AFTER_DAYS * DAY_MS);
        const filtersPastDue = await Filter.find({
            $or: FILTERS.map((name) => ({
                [`${name}_ChangeDate`]: { $gte: pastDueFrom, $lte: pastDueTo },
                status: { $elemMatch: { filterName: name, status: { $in: ['Active', 'Past Due'] } } }
            }))
        }).select('_id').lean();
        console.log(`Found ${filtersPastDue.length} filters for past-due checks`);
        const pastDueQueue = filtersPastDue.map(filter => ({
            filterId: filter._id,
            taskType: 'PastDueCheck',
            status: 'Pending',
            createdAt: new Date(),
            priority: 2
        }));

        // Step 3: Add retry tasks for failed notifications
        const failedNotifications = await Notification.find({
            status: 'Failed',
            retryCount: { $lt: 3 },
            nextRetryAt: { $lte: new Date() }
        }).select('_id').limit(100).lean();
        
        console.log(`Found ${failedNotifications.length} failed notifications for retry`);
        
        const retryQueue = failedNotifications.map(notification => ({
            notificationId: notification._id,
            taskType: 'NotificationRetry',
            status: 'Pending',
            createdAt: new Date(),
            priority: 3
        }));
        
        // Self-healing: when the processor hasn't been running, the same filter can be
        // waiting in the queue many times over. Keep one pending task per filter/notification.
        const duplicates = await ProcessingQueue.aggregate([
            { $match: { status: 'Pending' } },
            { $sort: { createdAt: 1 } },
            { $group: { _id: { t: '$taskType', f: '$filterId', n: '$notificationId' }, ids: { $push: '$_id' }, count: { $sum: 1 } } },
            { $match: { count: { $gt: 1 } } }
        ]);
        const extraIds = duplicates.flatMap((d) => d.ids.slice(1));
        if (extraIds.length) {
            await ProcessingQueue.deleteMany({ _id: { $in: extraIds } });
            console.log(`Removed ${extraIds.length} duplicate pending tasks`);
        }
        // A reminder check is only useful inside its ±2-day window; older pending ones would send nothing
        const expired = await ProcessingQueue.deleteMany({
            status: 'Pending', taskType: 'NotificationCheck',
            createdAt: { $lt: new Date(Date.now() - (monthWindow + 1) * DAY_MS) }
        });
        if (expired.deletedCount) console.log(`Removed ${expired.deletedCount} expired reminder checks`);

        // Combine all queue items, skipping any that are already waiting in the queue
        // (otherwise tasks pile up day after day whenever the processor isn't running)
        const waiting = await ProcessingQueue.find({ status: { $in: ['Pending', 'Processing'] } })
            .select('taskType filterId notificationId').lean();
        const waitingKeys = new Set(waiting.map((t) => `${t.taskType}:${t.filterId || t.notificationId}`));
        const processingQueue = [...updateQueue, ...notificationQueue, ...pastDueQueue, ...retryQueue]
            .filter((t) => !waitingKeys.has(`${t.taskType}:${t.filterId || t.notificationId}`));

        // Housekeeping: finished tasks older than 30 days are no longer useful
        const cleaned = await ProcessingQueue.deleteMany({
            status: { $in: ['Completed', 'Failed'] },
            updatedAt: { $lt: new Date(Date.now() - 30 * DAY_MS) }
        });
        if (cleaned.deletedCount) console.log(`Removed ${cleaned.deletedCount} old queue tasks`);

        if (processingQueue.length > 0) {
            await ProcessingQueue.insertMany(processingQueue);
            console.log(`Queued ${processingQueue.length} tasks for background processing`);
        }
        
        const queuedIn = Date.now() - startTime;

        // Process the queue in this same run (status updates, then reminders, then retries)
        // with whatever time is left; leftovers wait for the next run.
        const processing = await processQueue({ budgetMs: Math.max(RUN_BUDGET_MS - queuedIn, 0) });

        const calendarMs = CALENDAR_UNTIL_MS - (Date.now() - startTime);
        const calendar = calendarMs >= CALENDAR_MIN_MS ? await syncCalendar({ budgetMs: calendarMs }) : { skipped: true };

        const elapsed = Date.now() - startTime;
        console.log(`Cron job completed in ${elapsed}ms (processed ${processing.processed}, ${processing.stillPending} still pending)`);

        return NextResponse.json({
            success: true,
            message: 'Tasks queued and processed',
            stats: {
                filtersToUpdate: filtersToUpdate.length,
                filtersForNotification: filtersForNotification.length,
                filtersPastDue: filtersPastDue.length,
                failedNotifications: failedNotifications.length,
                totalTasks: processingQueue.length,
                removedDuplicates: extraIds.length,
                queueTime: `${queuedIn}ms`,
                executionTime: `${elapsed}ms`
            },
            processing,
            calendar
        }, { status: 200 });

    } catch (error) {
        console.error('Error in cron job:', error);
        return NextResponse.json({ 
            error: 'Cron job execution failed',
            message: error.message
        }, { status: 500 });
    } finally {
        try {
            await db.disconnect();
        } catch (err) {
            console.error('Error closing database connection:', err);
        }
    }
}