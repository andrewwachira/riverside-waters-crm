import mongoose from "mongoose";

// A one-time sign-in code for a technician (see lib/technicians/session.js). Only a hash is kept.
// MongoDB deletes each one a day after it expires.
const technicianCodeSchema = new mongoose.Schema(
    {
        technicianId: {type: mongoose.Schema.Types.ObjectId, ref: "Technician", required: true},
        codeHash: {type: String, required: true},
        expiresAt: {type: Date, required: true},
        attempts: {type: Number, default: 0},   // wrong guesses; the code stops working after a few
        usedAt: {type: Date},
        sentTo: {type: String},                 // "sms" | "email"
    },
    {
        timestamps: true
    }
);

technicianCodeSchema.index({ technicianId: 1, createdAt: -1 });
technicianCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

const TechnicianCode = mongoose.models?.TechnicianCode || mongoose.model("TechnicianCode", technicianCodeSchema);
export default TechnicianCode;
