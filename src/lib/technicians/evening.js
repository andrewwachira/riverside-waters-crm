// The evening email to the visit team: each person's visits for tomorrow, sent once, from 6 PM Kenyan time.
// By email, not SMS, so the SMS credits stay for client reminders. Run by the evening Vercel cron
// (/api/cron/evening) and, as a backup, by the hourly queue run; a person is never emailed twice for a day.
import Technician from "@/lib/db/models/Technician";
import { findVisits } from "@/lib/visits/server";
import { sendEmail } from "@/lib/utils/notificationService";
import { formatKey, todayKey } from "@/lib/utils/schedule";
import { formatTime } from "@/lib/utils/visits";
import { siteUrl } from "@/lib/utils/siteUrl";

export const EVENING_FROM_HOUR = 18; // Kenyan time; nothing is sent before this
const EMAIL_TIMEOUT_MS = 8000;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const kenyanHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "numeric", hourCycle: "h23" }).format(new Date()));
const nextDay = (day) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const phoneText = (p) => `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}`;
const mapsUrl = (address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, Kenya`)}`;

function visitHtml(v, personId) {
    const others = v.team.filter((t) => t._id !== personId).map((t) => t.name);
    const lines = [
        v.address && `${esc(v.address)} &middot; <a href="${mapsUrl(v.address)}">Directions</a>`,
        v.phoneNumber && `${v.contactName ? `Ask for ${esc(v.contactName)}: ` : "Call "}<a href="tel:+${v.phoneNumber}">${phoneText(v.phoneNumber)}</a>`,
        others.length && `With ${esc(others.join(", "))}`,
    ].filter(Boolean);
    return `<tr><td style="padding:14px 0;border-top:1px solid #e2e8f0;vertical-align:top;width:84px;font-weight:600;color:#1c2434">${formatTime(v.time)}${v.trip ? `<div style="font-weight:400;font-size:12px;color:#64748b">Stop ${v.trip.stop} of ${v.trip.of}</div>` : ""}</td>
<td style="padding:14px 0;border-top:1px solid #e2e8f0;vertical-align:top;color:#475569">
<div style="font-weight:600;color:#1c2434">${esc(v.clientName)} <span style="font-weight:500;font-size:12px;color:#3c50e0">${esc(v.purpose)}</span></div>
${lines.map((l) => `<div>${l}</div>`).join("")}
${v.notes ? `<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#fff7e6;border:1px solid #ffe0a3;color:#1c2434"><b>Office notes:</b> ${esc(v.notes).replace(/\n/g, "<br>")}</div>` : ""}
</td></tr>`;
}

function emailHtml(person, day, visits) {
    const site = siteUrl();
    const first = person.name.split(/\s+/)[0];
    const areas = [...new Set(visits.map((v) => v.area).filter(Boolean))].map((a) => a.replace(/ Town$/, ""));
    return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#475569;max-width:560px">
<p>Hi ${esc(first)},</p>
<p>Here ${visits.length === 1 ? "is your visit" : `are your ${visits.length} visits`} for tomorrow, <b>${formatKey(day)}</b>${areas.length ? ` (${esc(areas.join(", "))})` : ""}:</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${visits.map((v) => visitHtml(v, String(person._id))).join("")}</table>
${person.canSignIn && site ? `<p style="margin-top:18px"><a href="${site}/team" style="display:inline-block;padding:10px 16px;border-radius:10px;background:#3c50e0;color:#ffffff;text-decoration:none;font-weight:600">Open my visits</a></p><p style="font-size:12px;color:#64748b">Mark each visit done there once it's finished. Changes the office makes after this email show there too.</p>`
        : `<p style="font-size:12px;color:#64748b">If anything changes, the office will call you.</p>`}
<p>Riverside Water</p></div>`;
}

/**
 * Emails everyone on the team who has an email and booked visits tomorrow, once per day.
 * { skipped } before 6 PM; otherwise { day, sent, failed, nothing } (nothing = people with visits but no email).
 */
export async function sendEveningEmails({ force = false } = {}) {
    if (!force && kenyanHour() < EVENING_FROM_HOUR) return { skipped: `before ${EVENING_FROM_HOUR}:00 in Kenya` };
    const day = nextDay(todayKey());
    const visits = await findVisits({ day, status: "Booked" });
    const byPerson = new Map();
    for (const v of visits) for (const t of v.team) byPerson.set(t._id, [...(byPerson.get(t._id) || []), v]);
    if (!byPerson.size) return { day, sent: 0, failed: 0, nothing: 0 };

    const people = await Technician.find({ _id: { $in: [...byPerson.keys()] }, isActive: { $ne: false } }).lean();
    let sent = 0, failed = 0, nothing = 0;
    for (const person of people) {
        if (!person.email) { nothing++; continue; }
        // Claimed before sending, so two runs at once can't both email them
        const claimed = await Technician.updateOne({ _id: person._id, eveningEmailFor: { $ne: day } }, { $set: { eveningEmailFor: day } });
        if (!claimed.modifiedCount) continue;
        const list = byPerson.get(String(person._id));
        try {
            await sendEmail(person.email, `Your visits tomorrow: ${list.length} (${formatKey(day, { weekday: "long", day: "numeric", month: "short" })})`,
                emailHtml(person, day, list), { type: "TeamSchedule", timeoutMs: EMAIL_TIMEOUT_MS });
            sent++;
        } catch (error) {
            failed++;
            // The next run tries again
            await Technician.updateOne({ _id: person._id, eveningEmailFor: day }, { $set: { eveningEmailFor: person.eveningEmailFor || "" } });
        }
    }
    return { day, sent, failed, nothing };
}
