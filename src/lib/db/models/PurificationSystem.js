import mongoose from "mongoose";

// A purification system installed at one of a client's locations. A client can have several
// (a home and an office, a business with branches). Filter rounds and water tests belong to a
// purification system; reminders go to the client's primary contact.
const purificationSystemSchema = new mongoose.Schema(
    {
        clientId: {type: mongoose.Schema.Types.ObjectId, ref: "Client", required: true},
        systemTypeId: {type: mongoose.Schema.Types.ObjectId, ref: "SystemType"}, // unknown for some older records
        county: {type: String, required: true, default: "Nairobi"},
        // From the county's list of areas (lib/utils/areas), so systems close together can share a trip.
        // Older systems get theirs when the office checks them; until then it is empty.
        area: {type: String},
        residence: {type: String, required: true},
        dateOfInstallation: {type: Date, required: true},
        // Who to deal with at this location. Most clients are home owners, so it is the client's
        // primary contact unless another person is chosen.
        //   primary   - the client's own name and phone
        //   secondary - the client's second contact (client.contactPerson)
        //   other     - someone else at this location (name and phone kept here)
        onsiteContact: {
            kind: {type: String, enum: ["primary", "secondary", "other"], default: "primary"},
            name: {type: String},
            phoneNumber: {type: String},
        },
        // Inactive = removed or replaced: keeps its history, gets no reminders
        isActive: {type: Boolean, default: true},
        deactivatedAt: {type: Date},
        // The Unique ID from the "clean data" sheet, only to match sheet rows; the app does not use it
        sheetRef: {type: String},
    },
    {
        timestamps: true
    }
);

purificationSystemSchema.index({ clientId: 1 });
purificationSystemSchema.index({ area: 1 });

const PurificationSystem = mongoose.models?.PurificationSystem || mongoose.model("PurificationSystem", purificationSystemSchema);
export default PurificationSystem;
