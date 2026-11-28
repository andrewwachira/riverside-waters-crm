import { NextResponse as res } from "next/server";
import { auth } from "@/auth";
import { sendSMS } from "@/lib/utils/notificationService";

// Riverside Dental one-off SMS. Uses the shared sendSMS so the number is validated
// and a refusal from the gateway is reported instead of shown as a success.
export async function POST(req) {
    if (!(await auth())?.user) {
        return res.json({ message: "Admin Login required" }, { status: 401 });
    }
    const { client, message } = await req.json();
    try {
        await sendSMS([client], message);
        return res.json({ message: "Text sent successfully" });
    } catch (error) {
        return res.json({ message: error.message }, { status: 502 });
    }
}
