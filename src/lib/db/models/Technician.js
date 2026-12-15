import mongoose from "mongoose";

// Someone who goes on site visits: mostly technicians, who have no admin account.
// Managed in Settings ("Visit team"). Archived when they leave, never deleted: past visits keep their name.
// With canSignIn they can sign in at /team (a code by SMS) to see their own visits, and nothing else.
const technicianSchema = new mongoose.Schema(
    {
        name: {type: String, required: true, trim: true},
        phoneNumber: {type: String},                // optional, 254XXXXXXXXX; sign-in codes are texted here
        email: {type: String, trim: true, lowercase: true}, // optional; can be used to sign in, and for the evening summary
        isActive: {type: Boolean, default: true},   // false = archived: not offered for new visits, can't sign in
        archivedAt: {type: Date},
        canSignIn: {type: Boolean, default: false},
        // Raised to sign the person out everywhere (their cookie carries the number it was made with)
        sessionVersion: {type: Number, default: 0},
        lastSignInAt: {type: Date},
        // Set when the person asked to join on /team/join; the office approves (sign-in on) or declines in Settings.
        // A new person who asked is kept with isActive false (not offered for visits) until approved.
        joinRequestedAt: {type: Date},
        // The day ("YYYY-MM-DD") whose visits were last emailed to them the evening before, so it goes once
        eveningEmailFor: {type: String},
    },
    {
        timestamps: true
    }
);

// One person per name, ignoring case
technicianSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

const Technician = mongoose.models?.Technician || mongoose.model("Technician", technicianSchema);
export default Technician;
