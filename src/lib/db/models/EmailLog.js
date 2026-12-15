import mongoose from "mongoose";

// One document per email the app sends (written by sendEmail). "Sent" means the mail server accepted it.
const emailLogSchema = new mongoose.Schema(
    {
        to: {type: String, required: true},
        subject: {type: String, required: true},
        type: {type: String, enum: ["Reminders", "PasswordReset", "Test", "TechnicianCode", "TeamSchedule"], required: true}, // Reminders = the office's summary of reminder texts
        html: {type: String},   // not kept for password resets: the link in them would let anyone reading the log in
        status: {type: String, enum: ["Sent", "Failed"], required: true},
        error: {type: String},
        sentBy: {type: String, default: "System"},
    },
    {
        timestamps: true
    }
);

emailLogSchema.index({ createdAt: -1 });

const EmailLog = mongoose.models?.EmailLog || mongoose.model("EmailLog", emailLogSchema);
export default EmailLog;
