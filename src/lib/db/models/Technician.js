import mongoose from "mongoose";

// Someone who goes on site visits: mostly technicians, who have no admin account.
// Managed in Settings ("Visit team"). Archived when they leave, never deleted: past visits keep their name.
const technicianSchema = new mongoose.Schema(
    {
        name: {type: String, required: true, trim: true},
        phoneNumber: {type: String},                // optional, 254XXXXXXXXX
        isActive: {type: Boolean, default: true},   // false = archived: not offered for new visits
        archivedAt: {type: Date},
    },
    {
        timestamps: true
    }
);

// One person per name, ignoring case
technicianSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

const Technician = mongoose.models?.Technician || mongoose.model("Technician", technicianSchema);
export default Technician;
