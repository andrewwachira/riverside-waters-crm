import mongoose from "mongoose";

// A kind of purification system the company sells (Platinum Wasser, Aqua Afya, Curo, ...).
// Managed by admins in Settings. A type that is no longer sold is archived, never deleted:
// systems already installed keep pointing at it.
const systemTypeSchema = new mongoose.Schema(
    {
        name: {type: String, required: true, trim: true},
        isActive: {type: Boolean, default: true},   // false = archived: not offered for new systems
        archivedAt: {type: Date},
    },
    {
        timestamps: true
    }
);

// One type per name, ignoring case ("Curo" and "curo" are the same type)
systemTypeSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

const SystemType = mongoose.models?.SystemType || mongoose.model("SystemType", systemTypeSchema);
export default SystemType;
