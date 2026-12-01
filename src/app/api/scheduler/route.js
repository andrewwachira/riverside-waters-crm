import { NextResponse as res } from "next/server";
import db from "@/lib/db";
import Client from "@/lib/db/models/Client";
import { auth } from "@/auth";
import { latestFilterRecords, withoutInactiveSystems } from "@/lib/queue/reminders";

// Per-request data (and the session check below must run on every call)
export const dynamic = "force-dynamic";

// The calendar's data: active clients, and the current (latest) round of each active purification
// system. Older rounds are history and would put old due dates on the calendar, so they are not sent.
export async function GET() {
    try {
        const user = (await auth())?.user;
        if (!user) {
            return res.json({ message: "This operation is only possible if you are logged in as an admin" }, { status: 401 });
        }
        await db.connect();
        const [clients, latest] = await Promise.all([
            Client.find({ isActive: { $ne: false } }).select("firstName lastName phoneNumber residence").lean(),
            latestFilterRecords(),
        ]);
        const records = await withoutInactiveSystems(latest);

        const serClients = clients.map((c) => ({
            _id: String(c._id),
            firstName: c.firstName,
            lastName: c.lastName,
            phoneNumber: c.phoneNumber,
            residence: c.residence,
        }));
        const day = (d) => (d ? new Date(d).toDateString() : null);
        const serFilters = records.map((f) => ({
            _id: String(f._id),
            clientId: String(f.clientId),
            systemId: f.systemId ? String(f.systemId) : null,
            u3_ChangeDate: day(f.u3_ChangeDate),
            ro_ChangeDate: day(f.ro_ChangeDate),
            pc_ChangeDate: day(f.pc_ChangeDate),
            rc_ChangeDate: day(f.rc_ChangeDate),
        }));

        return res.json({ status: 200, payload: { clients: serClients, filters: serFilters } });
    } catch (error) {
        return res.json({ status: 500, message: error.message }, { status: 500 });
    }
}
