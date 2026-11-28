import mongoose from "mongoose";

// Reusable SMS texts. The template with key "filterReminder" is the one the
// automatic one-month reminder uses; it can be edited but not deleted.
const messageTemplateSchema = new mongoose.Schema(
    {
        organisation: {type: String, enum: ["rsw", "rsd"], default: "rsw"},
        key: {type: String, unique: true, sparse: true}, // only set for system templates
        name: {type: String, required: true, trim: true},
        body: {type: String, required: true},
        isSystem: {type: Boolean, default: false},
        updatedBy: {
            adminId: {type: mongoose.Schema.Types.ObjectId, ref: "User"},
            name: {type: String},
        },
    },
    {
        timestamps: true
    }
);

const MessageTemplate = mongoose.models?.MessageTemplate || mongoose.model("MessageTemplate", messageTemplateSchema);
export default MessageTemplate;
