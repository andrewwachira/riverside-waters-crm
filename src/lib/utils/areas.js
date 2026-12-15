// Counties and their areas, for where a purification system is installed. Systems in the same area
// can be visited on one trip. The list is in data/counties.js (copied from the e-commerce project);
// an area that isn't on the list can still be typed in. No server dependencies.
import { counties } from "@/lib/utils/data/counties";

/** [{ county, areas: [] }] in alphabetical order, without the list's "Select here..." entry */
export const COUNTIES = counties.filter((c) => c.value).map((c) => ({ county: c.county, areas: c.area.filter(Boolean) }));

const key = (s) => String(s ?? "").toLowerCase().replace(/\btown\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** The areas of a county, [] for a county not on the list */
export const areasOf = (county) => COUNTIES.find((c) => key(c.county) === key(county))?.areas ?? [];

/** The county as the list spells it, or as typed when it isn't on the list */
export function canonicalCounty(county) {
    const typed = String(county ?? "").trim().replace(/\s+/g, " ");
    return COUNTIES.find((c) => key(c.county) === key(typed))?.county ?? typed;
}

/**
 * The area as the list spells it for that county ("langata" -> "Langata", "Ruiru" -> "Ruiru Town"),
 * or as typed when it isn't on the list, so the same place is always saved the same way.
 */
export function canonicalArea(county, area) {
    const typed = String(area ?? "").trim().replace(/\s+/g, " ");
    if (!typed) return "";
    return areasOf(county).find((a) => key(a) === key(typed)) ?? typed;
}

/** "Ruiru Town" -> "Ruiru": how an area reads on screens */
export const areaName = (area) => String(area ?? "").replace(/\s+Town$/i, "");

/** "Ndovu Close 2, Langata, Nairobi": address, area and county, leaving out a part an earlier one already names */
export function placeOf(system) {
    const parts = [system?.residence, areaName(system?.area), system?.county].map((p) => String(p ?? "").trim());
    return parts.filter((p, i) => p && !parts.slice(0, i).some((q) => q.toLowerCase().includes(p.toLowerCase()))).join(", ");
}

// Spellings seen in the records for areas on the list
const ALIASES = { hurlingum: "Hurlingham", hurlingam: "Hurlingham", kitusuru: "Kitisuru", "lang ata": "Langata", ktengela: "Kitengela Town", rongai: "Ongata Rongai Town", "ongata rongai": "Ongata Rongai Town", "buru buru": "BuruBuru", "ngong rd": "Ngong road", "jogoo rd": "Jogoo road" };
// "Ngong rd", "Kiambu rd", "Gatundu Close" name a road, not the town: a name followed by one of these doesn't count
const ROAD = /^(rd|road|close|lane|ln|avenue|ave|drive|dr|street|st|crescent|way|court|ct|gardens|apartments|apparts|appts)\b/;
function names(text, k) {
    for (let i = text.indexOf(` ${k} `); i >= 0; i = text.indexOf(` ${k} `, i + 1)) {
        if (/ (rd|road)$/.test(k) || !ROAD.test(text.slice(i + k.length + 2))) return true;
    }
    return false;
}
const countyOf = (area) => COUNTIES.find((c) => c.areas.includes(area))?.county;

/**
 * The area a location's text names ("Jabavu Residency Kilimani" -> Kilimani), for the office to confirm:
 * { county, area } or null. An area of the system's own county wins; otherwise the county comes with it
 * (many older records say Nairobi only because it was the default, e.g. "Thindigua" -> Kiambu).
 */
export function suggestArea({ county, residence }) {
    const text = ` ${key(residence).replace(/\bestate\b/g, " ").replace(/\s+/g, " ")} `;
    const own = canonicalCounty(county);
    const found = [];
    for (const c of COUNTIES) for (const a of c.areas) {
        const k = key(a).replace(/\bestate\b/g, "").trim();
        if (k.length > 2 && names(text, k)) found.push({ county: c.county, area: a, len: k.length, alias: 0 });
    }
    for (const [alias, area] of Object.entries(ALIASES)) if (names(text, alias)) found.push({ county: countyOf(area), area, len: alias.length, alias: 1 });
    if (!found.length) return null;
    const mine = (f) => (f.county === own ? 1 : 0);
    found.sort((a, b) => (mine(b) - mine(a)) || (b.len - a.len) || (b.alias - a.alias));
    return { county: found[0].county, area: found[0].area };
}

/** Combobox options for the county list, keeping an older record's county that isn't on it */
export function countyOptions(current) {
    const all = COUNTIES.map((c) => c.county);
    return current && !all.includes(current) ? [current, ...all] : all;
}

/** Combobox options for a county's areas ("Ruiru Town" shown as "Ruiru"), plus extra ones already in use */
export function areaOptions(county, extra = []) {
    const listed = areasOf(county);
    const more = extra.filter((a) => a && !listed.includes(a));
    return [...listed, ...[...new Set(more)].sort()].map((a) => ({ value: a, label: areaName(a), hint: listed.includes(a) ? null : "added" }));
}
