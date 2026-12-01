// Bulk filter-history entry: turns the review plan (exports/migration/bulk-plan.json, made by
// bulk-filter-plan.cjs) into a printable report for management, and prints it to PDF with a local
// Chrome / Edge in headless mode. Output stays in exports/reports/ (git-ignored: it names clients).
//
//   node scripts/db/bulk-filter-pdf.cjs
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = process.cwd();
const PLAN = path.join(ROOT, "exports", "migration", "bulk-plan.json");
const OUT_DIR = path.join(ROOT, "exports", "reports");
const HTML_OUT = path.join(OUT_DIR, "bulk-filter-report-print.html");
const PDF_OUT = path.join(OUT_DIR, "Riverside Water - Filter history bulk entry review.pdf");
const LOGO = path.join(ROOT, "public", "images", "riverside-water-logo.png");
const BROWSERS = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
];

const NAMES = { u3: "Ultra 3", ro: "Reverse Osmosis", pc: "Post Carbon", rc: "Remineralizing Cartilage" };
const POST = ["ro", "pc", "rc"];
const d = (v) => v ? new Date(v) : null;
const fmt = (v) => v ? d(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-";
const iso = (v) => v ? d(v).toISOString().slice(0, 10) : "";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function filtersText(f) { return f.length === 4 ? "all four" : f.map((k) => NAMES[k]).join(" + "); }
function chain(e) {
    return (e.rounds || []).map((r) => {
        if (r.type === "installation") return `<span class="ev">Installed ${fmt(r.date)}</span>`;
        if (r.type === "missing") {
            const est = r.before ? `due by schedule: ${r.expectedPre.length} pre${r.expectedPost.length ? `, ${r.expectedPost.length} post` : ""}` : "after the last change";
            return `<span class="ev miss">Missing info &middot; ${est}</span>`;
        }
        return `<span class="ev">${fmt(r.date)} &middot; ${esc(filtersText(r.filters))}</span>`;
    }).join(' <span class="arr">&rarr;</span> ');
}
function due(e) {
    if (!e.finalDue) return "";
    const same = POST.every((k) => iso(e.finalDue[k]) === iso(e.finalDue.ro));
    return `Ultra 3: ${fmt(e.finalDue.u3)}<br>${same ? `Post filters: ${fmt(e.finalDue.ro)}` : POST.map((k) => `${NAMES[k]}: ${fmt(e.finalDue[k])}`).join("<br>")}`;
}

// A plain-language suggestion for each kind of problem
function suggestion(issue) {
    if (/no record id in the sheet/.test(issue)) return "Register the client (Form 1), then their history can be entered.";
    if (/out of order|earlier than a listed change/.test(issue)) return "Check the paper records for the correct dates.";
    if (/not understood/.test(issue)) return "Correct the cell in the sheet, or tell us what it means.";
    if (/installation date/.test(issue)) return "Confirm the installation date (day and month may be swapped).";
    if (/repeated row/.test(issue)) return "Nothing: the other row is used.";
    if (/purification systems/.test(issue)) return "Tell us which system this row belongs to.";
    return "Check with the office.";
}

function render(planFile) {
    const { createdAt, plan } = planFile;
    const made = new Date(createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
    const by = (st) => plan.filter((e) => e.status === st);
    const ready = by("ready"), decision = by("decision"), issue = by("issue"), skip = by("skip");
    const trailing = plan.filter((e) => e.trailingDashes);
    const years = [...new Set(plan.map((e) => e.year).filter(Boolean))].sort();
    const n = (st, y) => plan.filter((e) => e.status === st && e.year === y).length;
    const rounds = ready.reduce((s, e) => s + e.rounds.length, 0);
    const missing = ready.reduce((s, e) => s + e.rounds.filter((r) => r.type === "missing").length, 0);
    const smsRows = ready.filter((e) => e.sms?.length);
    const logo = fs.existsSync(LOGO) ? `data:image/png;base64,${fs.readFileSync(LOGO).toString("base64")}` : "";

    const readyByYear = years.map((y) => {
        const list = ready.filter((e) => e.year === y);
        if (!list.length) return "";
        return `<h3>Installed in ${y} (${list.length})</h3>
<table class="detail"><thead><tr><th class="c-row">Row</th><th class="c-client">Client &amp; purification system</th><th>History that would be entered</th><th class="c-due">Next due</th></tr></thead><tbody>
${list.map((e) => `<tr><td class="c-row">${e.row}</td><td class="c-client"><strong>${esc(e.name)}</strong><div class="muted">${esc(e.systemLabel || "")}</div>${e.notes.length ? `<div class="note">${e.notes.map(esc).join("<br>")}</div>` : ""}</td><td>${chain(e)}</td><td class="c-due">${due(e)}</td></tr>`).join("")}
</tbody></table>`;
    }).join("");

    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Filter history bulk entry review</title>
<style>
@page { size: A4 landscape; margin: 14mm 12mm 16mm; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
body { font: 10.5px/1.45 "Segoe UI", system-ui, sans-serif; color: #1c2434; margin: 0; }
h1 { font-size: 22px; margin: 0; } h2 { font-size: 15px; margin: 18px 0 6px; color: #1c2434; border-bottom: 2px solid #3c50e0; padding-bottom: 3px; }
h3 { font-size: 12.5px; margin: 14px 0 4px; } p { margin: 4px 0; }
.cover { display: flex; align-items: center; gap: 16px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
.cover img { height: 58px; } .sub { color: #64748b; font-size: 11px; }
.cards { display: flex; gap: 8px; margin: 12px 0 6px; }
.card { flex: 1; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
.card b { display: block; font-size: 20px; color: #3c50e0; } .card.amber b { color: #b45309; } .card.red b { color: #be123c; } .card.grey b { color: #64748b; }
table { width: 100%; border-collapse: collapse; margin: 4px 0 8px; }
th, td { border-bottom: 1px solid #e2e8f0; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #f1f5f9; font-size: 9px; text-transform: uppercase; letter-spacing: .03em; color: #475569; }
thead { display: table-header-group; } tr { page-break-inside: avoid; }
.muted { color: #64748b; font-size: 9.5px; } .note { color: #475569; font-size: 9px; font-style: italic; }
.ev { display: inline-block; background: #eef2ff; color: #283593; border-radius: 4px; padding: 0 5px; margin: 1px 0; font-size: 9.5px; white-space: nowrap; }
.ev.miss { background: #fef3c7; color: #92400e; } .arr { color: #94a3b8; }
.c-row { width: 34px; color: #64748b; } .c-client { width: 190px; } .c-due { width: 150px; white-space: nowrap; font-size: 9.5px; }
.box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px; margin: 6px 0; background: #fff; }
.box.decide { border-color: #f59e0b; background: #fffbeb; } ol, ul { margin: 4px 0; padding-left: 18px; } li { margin: 2px 0; }
.yr td, .yr th { text-align: center; } .yr td:first-child, .yr th:first-child { text-align: left; }
.break { page-break-before: always; } .small { font-size: 9.5px; }
</style></head><body>

<div class="cover">${logo ? `<img src="${logo}" alt="Riverside Water">` : ""}<div>
<h1>Filter history: bulk entry review</h1>
<div class="sub">Riverside Water client management system &middot; prepared ${made} &middot; for management review</div></div></div>

<h2>Summary</h2>
<p>The office has been entering each client's filter replacement history into the new system one client at a time, from the <em>clean data</em> sheet. Instead, the whole sheet can be entered in one step. This report shows exactly what that step would enter, read from the sheet with the office's own rules, <strong>before anything is entered</strong>.</p>
<div class="cards">
<div class="card"><b>${plan.length}</b>clients in the sheet</div>
<div class="card"><b>${ready.length}</b>ready to enter now</div>
${decision.length ? `<div class="card amber"><b>${decision.length}</b>need one decision</div>` : ""}
<div class="card red"><b>${issue.length}</b>need checking first</div>
<div class="card grey"><b>${skip.length}</b>already entered</div>
</div>
<p>For the ${ready.length} ready clients this means <strong>${rounds.toLocaleString()} replacement records</strong>, including <strong>${missing} "missing filter information"</strong> entries where the sheet shows a replacement was done but its date and filters weren't written down.</p>

<table class="yr"><thead><tr><th>Installed in</th><th>Ready</th>${decision.length ? "<th>Need a decision</th>" : ""}<th>Need checking</th><th>Already entered</th><th>Total</th></tr></thead><tbody>
${years.map((y) => `<tr><td><strong>${y}</strong></td><td>${n("ready", y)}</td>${decision.length ? `<td>${n("decision", y)}</td>` : ""}<td>${n("issue", y)}</td><td>${n("skip", y)}</td><td>${plan.filter((e) => e.year === y).length}</td></tr>`).join("")}
<tr><td><strong>Total</strong></td><td><strong>${ready.length}</strong></td>${decision.length ? `<td><strong>${decision.length}</strong></td>` : ""}<td><strong>${issue.length}</strong></td><td><strong>${skip.length}</strong></td><td><strong>${plan.length}</strong></td></tr>
</tbody></table>

<h2>Decisions</h2>
<div class="box"><strong>Decided: a remark of just "post"</strong> means the three post filters (Reverse Osmosis, Post Carbon, Remineralizing Cartilage) were replaced, <em>not</em> the Ultra 3 prefilters. This happens when the Ultra 3 changes drifted off the 24-month cycle (some prefilter changes were late), or when the post filters had a problem.</div>
<div class="box"><strong>Decided: dashes after the last change.</strong> ${trailing.length} rows list a change, then dashes, then a "Latest Filter Change" that repeats the same date. Those dashes record nothing: the last listed change is taken as the latest change. The ${trailing.length} rows are highlighted pink on the sheet, each with a comment asking colleagues to confirm no later replacement was done. (Dashes <em>between</em> two changes, or a dash in the "Latest" column, are still recorded as missing filter information.)</div>

<h2>What happens next</h2>
<ol>
<li>A full backup of the system is taken. The entry is first run on a test copy and a sample of clients is checked there.</li>
<li>The entry runs on the live system, all at once or year by year. Clients that already have history are left untouched, so running it twice never duplicates anything.</li>
<li>The ${issue.length} clients that need checking are corrected by the office and entered afterwards, by hand or in a second run.</li>
</ol>
<p class="small"><strong>Text messages:</strong> entering the history switches on automatic filter reminders for these clients. ${smsRows.length ? `If entered today, <strong>${smsRows.length} clients</strong> have a filter that expired 3&ndash;9 days ago and would receive the "past due" SMS on the next morning's run (listed on the next page). All other overdue clients are past that window and get no automatic SMS.` : "No client would receive an SMS on the next run."}</p>

<h2>How the sheet is read</h2>
<ul class="small">
<li>A change date with <strong>no remark</strong> = prefilters (Ultra 3) only.</li>
<li><strong>"pre &amp; post"</strong> = complete overhaul, all four filters. <strong>"pre &amp; RO"</strong> = Ultra 3 and Reverse Osmosis only.</li>
<li>A run of <strong>dashes</strong> = a replacement was surely done but its date and filters are missing. It is recorded as one "missing filter information" entry, with how many replacements were due by schedule in that gap (prefilters every 3 months, post filters every 24 months). It changes no due dates and sends no messages.</li>
<li>"Latest Filter Change" is a new change unless it repeats the last listed date.</li>
<li>Next due dates count from the actual change date: Ultra 3 every 3 months, post filters every 24 months.</li>
</ul>

<div class="break"></div>
<h2>Clients that need checking first (${issue.length})</h2>
<p class="small">These are left out of the bulk entry until the point below is resolved.</p>
<table><thead><tr><th class="c-row">Row</th><th class="c-client">Client</th><th>What needs checking</th><th style="width:230px">Suggested action</th></tr></thead><tbody>
${issue.map((e) => `<tr><td class="c-row">${e.row}</td><td class="c-client"><strong>${esc(e.name)}</strong>${e.year ? `<div class="muted">installed ${e.year}</div>` : ""}</td><td>${e.issues.map(esc).join("<br>")}</td><td>${esc(suggestion(e.issues[0] || ""))}</td></tr>`).join("")}
</tbody></table>

${decision.length ? `<h2>Clients needing a decision (${decision.length})</h2>
<table><thead><tr><th class="c-row">Row</th><th class="c-client">Client</th><th>Remark and proposed reading</th><th>History that would be entered</th></tr></thead><tbody>
${decision.map((e) => `<tr><td class="c-row">${e.row}</td><td class="c-client"><strong>${esc(e.name)}</strong><div class="muted">${esc(e.systemLabel || "")}</div></td><td>${e.decisions.map(esc).join("<br>")}</td><td>${chain(e)}</td></tr>`).join("")}
</tbody></table>` : ""}

${smsRows.length ? `<h2>Clients who would receive a "past due" SMS on the next run (${smsRows.length})</h2>
<table><thead><tr><th class="c-row">Row</th><th class="c-client">Client</th><th>Reason</th></tr></thead><tbody>
${smsRows.map((e) => `<tr><td class="c-row">${e.row}</td><td class="c-client"><strong>${esc(e.name)}</strong></td><td>${e.sms.map((x) => esc(x.replace(/^past-due SMS /, ""))).join("<br>")}</td></tr>`).join("")}
</tbody></table>` : ""}

<div class="break"></div>
<h2>Appendix A: clients ready to enter (${ready.length})</h2>
<p class="small">For each client: the history that would be entered, oldest first, and the resulting next due dates. Amber entries are "missing filter information".</p>
${readyByYear}

<div class="break"></div>
<h2>Appendix B: clients already entered (${skip.length})</h2>
<p class="small">These purification systems already have filter history in the system, entered earlier by hand. The bulk entry leaves them as they are.</p>
<table><thead><tr><th class="c-row">Row</th><th class="c-client">Client</th><th>Purification system</th><th>Installed</th><th>Records in the system</th></tr></thead><tbody>
${skip.map((e) => `<tr><td class="c-row">${e.row}</td><td class="c-client">${esc(e.name)}</td><td>${esc(e.systemLabel || "")}</td><td>${e.year || ""}</td><td>${esc(e.skip.replace(/^already has /, ""))}</td></tr>`).join("")}
</tbody></table>
</body></html>`;
}

const planFile = JSON.parse(fs.readFileSync(PLAN, "utf8"));
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(HTML_OUT, render(planFile));
const browser = BROWSERS.find((b) => fs.existsSync(b));
if (!browser) throw new Error("No Chrome or Edge found to print the PDF");
execFileSync(browser, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${PDF_OUT}`, "file:///" + HTML_OUT.replace(/\\/g, "/")], { stdio: "ignore" });
console.log("PDF:", PDF_OUT, fs.statSync(PDF_OUT).size, "bytes");
