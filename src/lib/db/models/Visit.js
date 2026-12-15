import mongoose from "mongoose";
import { VISIT_PURPOSES } from "@/lib/utils/visits";

// A site visit to a client. The day and time are kept as Kenyan wall-clock text ("2026-12-10", "14:30"),
// so they are the same whatever the server's or the device's timezone.
const visitSchema = new mongoose.Schema(
    {
        clientId: {type: mongoose.Schema.Types.ObjectId, ref: "Client", required: true},
        systemId: {type: mongoose.Schema.Types.ObjectId, ref: "PurificationSystem"}, // not set when the client has none yet
        day: {type: String, required: true},
        time: {type: String, required: true},
        purpose: {type: String, enum: VISIT_PURPOSES, required: true},
        team: [{type: mongoose.Schema.Types.ObjectId, ref: "Technician"}],
        notes: {type: String},
        status: {type: String, enum: ["Booked", "Done", "Cancelled"], default: "Booked"},
        // The latest text to the client about this visit, and the day and time it gave
        sms: {
            status: {type: String, enum: ["Sent", "Failed"]},
            at: {type: Date},
            error: {type: String},
            day: {type: String},
            time: {type: String},
        },
        // Visits booked together as one trip (same day and area) share trip.id; stop is the order of the visit
        trip: {
            id: {type: mongoose.Schema.Types.ObjectId},
            stop: {type: Number},
            of: {type: Number},
        },
        // Who marked it done, and when; the team can leave a note for the office (e.g. "only the prefilters changed")
        done: {
            at: {type: Date},
            by: {type: String},         // a name
            technicianId: {type: mongoose.Schema.Types.ObjectId, ref: "Technician"}, // set when the team marked it
            note: {type: String},
        },
        bookedBy: {
            adminId: {type: mongoose.Schema.Types.ObjectId, ref: "User"},
            name: {type: String},
        },
    },
    {
        timestamps: true
    }
);

visitSchema.index({ day: 1, time: 1 });
visitSchema.index({ clientId: 1, day: -1 });
visitSchema.index({ "trip.id": 1 });

const Visit = mongoose.models?.Visit || mongoose.model("Visit", visitSchema);
export default Visit;
