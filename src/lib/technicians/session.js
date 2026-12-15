// Technician sign-in, kept apart from the admins' (next-auth): a signed cookie that only the /team pages
// read. A technician can never reach admin pages or actions with it, and admins' sessions mean nothing here.
// Server only.
import crypto from "crypto";
import { cookies } from "next/headers";
import db from "@/lib/db";
import Technician from "@/lib/db/models/Technician";

export const TECH_COOKIE = "rw_team";
export const SESSION_DAYS = 30;
export const CODE_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;

const secret = () => {
    const s = process.env.AUTH_SECRET;
    if (!s) throw new Error("AUTH_SECRET is not set");
    return s;
};
const sign = (text) => crypto.createHmac("sha256", secret()).update(text).digest("base64url");

/** The 6-digit code's hash, tied to the person so a code can't be tried against anyone else */
export const hashCode = (technicianId, code) => sign(`code:${technicianId}:${code}`);
export const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

/** Sets the session cookie after a correct code */
export function startSession(technician) {
    const payload = Buffer.from(JSON.stringify({ id: String(technician._id), v: technician.sessionVersion || 0, exp: Date.now() + SESSION_DAYS * 864e5 })).toString("base64url");
    cookies().set(TECH_COOKIE, `${payload}.${sign(payload)}`, {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/team", maxAge: SESSION_DAYS * 86400,
    });
}

export const endSession = () => cookies().set(TECH_COOKIE, "", { path: "/team", maxAge: 0 });

/**
 * The signed-in technician, or null. Checked against the database every time, so archiving someone,
 * turning off their sign-in or "Sign out everywhere" takes effect at once.
 */
export async function currentTechnician() {
    const raw = cookies().get(TECH_COOKIE)?.value;
    if (!raw || !raw.includes(".")) return null;
    const [payload, signature] = raw.split(".");
    if (!sameHash(signature, sign(payload))) return null;
    let data;
    try { data = JSON.parse(Buffer.from(payload, "base64url").toString()); } catch { return null; }
    if (!data?.id || !(data.exp > Date.now())) return null;
    await db.connect();
    const tech = await Technician.findById(data.id).lean().catch(() => null);
    if (!tech || tech.isActive === false || !tech.canSignIn || (tech.sessionVersion || 0) !== data.v) return null;
    return tech;
}
