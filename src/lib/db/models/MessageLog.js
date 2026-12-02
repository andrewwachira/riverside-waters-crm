import mongoose from "mongoose";

// One document per SMS per recipient, for every message the system sends:
// manual messages from the Communications page and automatic filter reminders.
const messageLogSchema = new mongoose.Schema(
    {
        organisation: {type: String, enum: ["rsw", "rsd"], default: "rsw"},
        // Messages sent together (one "Send" click, one reminder) share a batchId
        batchId: {type: String, required: true},
        type: {type: String, enum: ["Manual", "Reminder", "PastDue", "Visit", "Retry"], required: true}, // Reminder = due soon, PastDue = filter expired, Visit = site visit booked
        clientId: {type: mongoose.Schema.Types.ObjectId, ref: "Client"},
        clientName: {type: String},            // kept even if the client is later deleted
        phoneNumber: {type: String, required: true},
        message: {type: String, required: true},
        status: {type: String, enum: ["Sent", "Failed"], required: true},
        error: {type: String},
        gatewayResponse: {type: mongoose.Schema.Types.Mixed}, // raw reply from the SMS provider
        sentBy: {
            adminId: {type: mongoose.Schema.Types.ObjectId, ref: "User"},
            name: {type: String, default: "System"},
        },
        notificationId: {type: mongoose.Schema.Types.ObjectId, ref: "Notification"},
    },
    {
        timestamps: true
    }
);

messageLogSchema.index({ organisation: 1, createdAt: -1 });
messageLogSchema.index({ clientId: 1, createdAt: -1 });

const MessageLog = mongoose.models?.MessageLog || mongoose.model("MessageLog", messageLogSchema);
export default MessageLog;
