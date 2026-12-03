// Queue processing shared by the daily Vercel cron (/api/cron) and the standalone
// /api/queue-processor endpoint (e.g. for an external scheduler such as cron-job.org).
// The caller connects to the database and decides how long a run may take (budgetMs).
import ProcessingQueue from '@/lib/db/models/ProcessingQueue';
import Filter from '@/lib/db/models/Filter';
import Notification from '@/lib/db/models/Notification';
import PurificationSystem from '@/lib/db/models/PurificationSystem';
// Needed for .populate('clientId') below: the cron's fresh instance may not have loaded it yet
import '@/lib/db/models/Client';
import { sendAndLog } from '@/lib/utils/messaging';
import { sendFilterReminder, sendAdminDigest } from '@/lib/queue/reminders';

// Tasks stuck in "Processing" longer than this are assumed to be from a run that timed out
const STALE_PROCESSING_MS = 10 * 60 * 1000; // 10 minutes


// Client SMS sending window, in Kenyan time (08:00 to 19:59)
const SMS_START_HOUR = 8;
const SMS_END_HOUR = 20;
export function withinSendingHours(now = new Date()) {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Nairobi' }).format(now));
    return hour >= SMS_START_HOUR && hour < SMS_END_HOUR;
}

/**
 * Works through pending queue tasks, highest priority first, until the queue is empty or
 * budgetMs has passed (a task already started is always finished). Unfinished tasks stay
 * Pending for the next run. Returns counts for the caller to report.
 */
export async function processQueue({ budgetMs }) {
    const startTime = Date.now();
    let processedCount = 0;
    const adminNotes = []; // reminders sent in this run, emailed to the office together at the end

    // Put tasks abandoned by a timed-out run back in the queue
    const recovered = await ProcessingQueue.updateMany(
        {
            status: 'Processing',
            processingStartedAt: { $lt: new Date(Date.now() - STALE_PROCESSING_MS) }
        },
        { $set: { status: 'Pending' } }
    );
    if (recovered.modifiedCount > 0) {
        console.log(`Recovered ${recovered.modifiedCount} stale tasks`);
    }

    // Texts to clients only go out during the day in Kenya, however often the
    // processor is called; outside these hours only status updates run.
    const smsAllowed = withinSendingHours();

    // Process queue items until we're close to timeout or no more items
    let keepProcessing = true;

    while (keepProcessing) {
        // Check if we're approaching our time limit
        if (Date.now() - startTime > budgetMs) {
            console.log('Approaching execution time limit, stopping processing');
            break;
        }

        // Find and claim the next task with highest priority
        const task = await ProcessingQueue.findOneAndUpdate(
            smsAllowed ? { status: 'Pending' } : { status: 'Pending', taskType: 'StatusUpdate' },
              { 
                $set: {
                    status: 'Processing',
                    processingStartedAt: new Date()
                },
                $inc: { attempts: 1 }
            },
            { 
                sort: { priority: 1, createdAt: 1 },
                new: true 
            }
        );
        
        // If no more tasks, we're done
        if (!task) {
            console.log('No more pending tasks');
            keepProcessing = false;
            break;
        }
        
        console.log(`Processing task: ${task._id}, type: ${task.taskType}`);
        
        try {
            // Process the task based on its type
            switch (task.taskType) {
                case 'StatusUpdate':
                    await processStatusUpdate(task);
                    break;
                case 'NotificationCheck': // due-soon reminder (~30 days before)
                    await processReminderTask(task, 'dueSoon', adminNotes);
                    break;
                case 'PastDueCheck': // past-due reminder (3 days after)
                    await processReminderTask(task, 'pastDue', adminNotes);
                    break;
                case 'NotificationRetry':
                    await processNotificationRetry(task);
                    break;
                default:
                    throw new Error(`Unknown task type: ${task.taskType}`);
            }
            
            // Mark task as completed
            task.status = 'Completed';
            task.processingCompletedAt = new Date();
            await task.save();
            
            processedCount++;
        } catch (error) {
            console.error(`Error processing task ${task._id}:`, error);
            
            // Mark task as failed
            task.status = 'Failed';
            task.error = error.message;
            await task.save();
        }
    }
    
    const adminEmailed = await sendAdminDigest(adminNotes);

    const stillPending = await ProcessingQueue.countDocuments({ status: 'Pending' });
    return {
        processed: processedCount,
        stillPending,
        remindersSent: adminNotes.filter((n) => !n.error).length,
        adminEmailed,
        smsAllowedNow: smsAllowed,
        executionTime: `${Date.now() - startTime}ms`
    };
}

/**
 * Process a status update task - update filter status for past due filters
 */
async function processStatusUpdate(task) {
    const filter = await Filter.findById(task.filterId);
    if (!filter) {
        throw new Error(`Filter not found: ${task.filterId}`);
    }
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    let statusChanged = false;
    const updatedStatus = [...filter.status];
    
    // Check each filter type's date
    const filterTypes = [
        { name: 'u3', dateField: 'u3_ChangeDate' },
        { name: 'ro', dateField: 'ro_ChangeDate' },
        { name: 'pc', dateField: 'pc_ChangeDate' },
        { name: 'rc', dateField: 'rc_ChangeDate' }
    ];
    
    // Go through each filter type and check if it's past due
    for (const filterType of filterTypes) {
        const changeDate = new Date(filter[filterType.dateField]);
        changeDate.setHours(0, 0, 0, 0);
        
        // Find the status object for this filter type
        const statusIndex = updatedStatus.findIndex(s => s.filterName === filterType.name);
        
        // Only update if it's currently Active and it's past due
        if (statusIndex !== -1 && 
            updatedStatus[statusIndex].status === 'Active' && 
            changeDate < today) {
            
            updatedStatus[statusIndex].status = 'Past Due';
            statusChanged = true;
        }
    }
    
    // If any status was changed, update the document
    if (statusChanged) {
        await Filter.findByIdAndUpdate(filter._id, { status: updatedStatus });
        return { updated: true, changes: updatedStatus };
    }
    
    return { updated: false };
}

/**
 * Due-soon (NotificationCheck) and past-due (PastDueCheck) reminders for one filter record.
 * The rules (who qualifies, never twice for the same due date) live in reminders.js.
 */
async function processReminderTask(task, kind, adminNotes) {
    const filter = await Filter.findById(task.filterId).populate('clientId');
    if (!filter) {
        throw new Error(`Filter not found: ${task.filterId}`);
    }
    const result = await sendFilterReminder({ filter, kind });
    if (result.adminNote) adminNotes.push(result.adminNote);
    if (result.failed) {
        throw new Error(`Failed to send SMS: ${result.error}`);
    }
    return result;
}

/**
 * Process a notification retry task
 */
async function processNotificationRetry(task) {
    const notification = await Notification.findById(task.notificationId).populate('clientId');
    
    if (!notification) {
        throw new Error(`Notification not found: ${task.notificationId}`);
    }
    
    if (!notification.clientId) {
        // Client might have been deleted, mark as failed permanently
        notification.status = 'Failed';
        notification.nextRetryAt = null;
        await notification.save();
        return { skipped: true, reason: 'Client not found' };
    }

    // Client was deactivated after the reminder failed: don't retry it
    if (notification.clientId.isActive === false) {
        notification.nextRetryAt = null;
        await notification.save();
        return { skipped: true, reason: 'Client account is inactive' };
    }

    // Purification system was deactivated after the reminder failed: don't retry it either
    if (notification.systemId && !(await PurificationSystem.exists({ _id: notification.systemId, isActive: { $ne: false } }))) {
        notification.nextRetryAt = null;
        await notification.save();
        return { skipped: true, reason: 'Purification system is inactive' };
    }

    // Attempt to resend based on notification type (to the number it was meant for: notification.channel)
    if (notification.type === 'SMS') {
        const client = notification.clientId;
        const outcome = await sendAndLog({
            recipients: [{ clientId: client._id, firstName: client.firstName, lastName: client.lastName, phoneNumber: notification.channel }],
            message: notification.message,
            type: 'Retry',
            notificationId: notification._id,
        });
        const logged = outcome.results[0] || {};
        if (outcome.sent === 0) {
            // Count the attempt so the cron stops retrying after 3 failures
            notification.retryCount += 1;
            notification.responseData = { error: logged.error, gateway: logged.gatewayResponse ?? null };
            notification.nextRetryAt = new Date(Date.now() + 4 * 60 * 60 * 1000);
            await notification.save();
            throw new Error(`Retry failed: ${logged.error}`);
        }

        // Update with success information
        notification.status = 'Sent';
        notification.responseData = logged.gatewayResponse ?? null;
        notification.sentAt = new Date();
        notification.nextRetryAt = null;
        await notification.save();
        
        return { sent: true, retried: true };
    } else if (notification.type === 'Email' && notification.subject) {
        // Add email sending logic if needed
        throw new Error('Email sending not implemented');
    } else {
        throw new Error(`Unsupported notification type: ${notification.type}`);
    }
}
