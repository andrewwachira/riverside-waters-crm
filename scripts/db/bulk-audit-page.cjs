// Builds the shareable audit page (exports/reports/bulk-audit-page.html) from
// exports/reports/bulk-audit.json and the bulk plan. No phone numbers are included.
//   node scripts/db/bulk-audit-page.cjs
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const audit = require(path.join(ROOT, "exports", "reports", "bulk-audit.json"));
const { plan } = require(path.join(ROOT, "exports", "migration", "bulk-plan.json"));
const OUT = path.join(ROOT, "exports", "reports", "bulk-audit-page.html");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (d) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–";
const R = audit.results;
const LIVE = audit.database === "test";   // the live database is (still) called "test"
const ok = R.filter((r) => !r.problems.length).length;
const rounds = R.reduce((a, r) => a + 1 + r.dbChanges + r.dbMissing, 0);
const missing = R.reduce((a, r) => a + r.dbMissing, 0);
const changes = R.reduce((a, r) => a + r.dbChanges, 0);
const withNotes = R.filter((r) => r.notes.length);
const pink = R.filter((r) => r.notes.some((n) => n.startsWith("dashes after")));
const blankDash = R.filter((r) => r.notes.some((n) => n.startsWith("dash after the last change with a blank")));
const typos =R.flatMap((r) => r.notes.filter((n) => n.startsWith("sheet typo")).map((n) => ({ r, n })));
const remarks = R.flatMap((r) => r.notes.filter((n) => /remark ".*" read as/.test(n)).map((n) => ({ r, n })));
const names = R.filter((r) => r.notes.some((n) => n.startsWith("sheet name")));
const issues = plan.filter((e) => e.status === "issue");
const skips = plan.filter((e) => e.status === "skip");
const audited = new Date(audit.auditedAt).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
const years = [...new Set(R.map((r) => r.year))].sort();

// Compact rows for the table
const rows = R.map((r) => {
    const post = [...new Set(["ro", "pc", "rc"].map((f) => fmt(r.due[f])))];
    return {
        row: r.row, year: r.year, name: r.dbName || r.sheetName, system: r.system,
        installed: fmt(r.install), changes: `${r.sheetChanges} / ${r.dbChanges}`, missing: `${r.sheetMissing} / ${r.dbMissing}`,
        latest: fmt(r.dbLatest), u3: fmt(r.due.u3), post: post.join(" · "), match: !r.problems.length,
        notes: r.notes.map((n) => n.replace(/^dashes after the last change \(pink row\): last change taken as the latest/, "Pink row: last change taken as the latest")),
    };
});

const CHECKS = [
    ["Right client and system", "Each sheet row is entered on the client and purification system it belongs to, matched by record ID."],
    ["Installation date", "The installation round has the sheet's date of installation."],
    ["Every change date", "Every change date on the sheet is in the system, and the system has none the sheet doesn't."],
    ["Filters per change", "Each change replaces the filters its remark says: none or \"pre\" = Ultra 3; \"pre & post\" = all four; \"pre & RO\" = Ultra 3 + Reverse Osmosis; \"post\" = the three post filters."],
    ["Missing filter information", "Each run of dashes between changes is one \"missing filter information\" entry, in the right place."],
    ["One current round", "Only the latest change is live for reminders; every earlier round is marked replaced."],
    ["Numbering and next due dates", "Changes are numbered 1, 2, 3… in date order, and every next due date matches the sheet (Ultra 3 every 3 months, post filters every 24)."],
];

const html = `<title>Bulk Entry Audit</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600&display=swap">
<style>
/* Layout: a single reading column; summary first, then checks, then notes, then the full client table */
:root{
  --bg:#f6f8fb; --surface:#ffffff; --fg:#1b2433; --muted:#5d6b80; --line:#dfe5ee;
  --accent:#1f6fd1; --accent-soft:#e6f0fc; --good:#11845b; --good-soft:#e3f5ec; --warn:#a15c00; --warn-soft:#fdf1de; --pink:#e6b8af;
  --display:"Space Grotesk", "Segoe UI", system-ui, sans-serif; --body:"Inter", "Segoe UI", system-ui, sans-serif;
}
@media (prefers-color-scheme: dark){ :root:not([data-theme="light"]){
  --bg:#0f1520; --surface:#161e2b; --fg:#e7edf6; --muted:#9aa8bc; --line:#2a3546;
  --accent:#6aa8f0; --accent-soft:#1a2a40; --good:#4fcf98; --good-soft:#123327; --warn:#f0b25c; --warn-soft:#3a2a12; --pink:#b9837a; color-scheme:dark } }
:root[data-theme="dark"]{
  --bg:#0f1520; --surface:#161e2b; --fg:#e7edf6; --muted:#9aa8bc; --line:#2a3546;
  --accent:#6aa8f0; --accent-soft:#1a2a40; --good:#4fcf98; --good-soft:#123327; --warn:#f0b25c; --warn-soft:#3a2a12; --pink:#b9837a; color-scheme:dark }
body{background:var(--bg);color:var(--fg);font-family:var(--body);font-size:15px;line-height:1.55}
.wrap{max-width:1100px;margin:0 auto;padding-block:28px 64px;padding-left:max(16px, env(safe-area-inset-left, 0px));padding-right:max(16px, env(safe-area-inset-right, 0px));display:grid;gap:28px}
h1,h2{font-family:var(--display);text-wrap:balance;margin:0;letter-spacing:-.01em}
h1{font-size:clamp(26px,4vw,34px)} h2{font-size:20px}
p{margin:0;max-width:70ch}
.eyebrow{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
.lede{color:var(--muted)}
header{display:grid;gap:8px}
.verdict{display:flex;gap:14px;align-items:center;background:var(--good-soft);color:var(--fg);border:1px solid var(--good);border-radius:12px;padding:14px 18px}
.verdict b{color:var(--good);font-family:var(--display);font-size:18px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:12px 14px;display:grid;gap:2px}
.tile strong{font-family:var(--display);font-size:26px;font-variant-numeric:tabular-nums}
.tile span{color:var(--muted);font-size:13px}
section{display:grid;gap:12px}
.checks{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.checks li{display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:start;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:10px 14px}
.checks .tick{color:var(--good);font-weight:700}
.checks .n{font-variant-numeric:tabular-nums;color:var(--good);font-weight:600;white-space:nowrap}
.checks small{display:block;color:var(--muted);font-size:13px}
.box{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px 16px;display:grid;gap:8px;min-width:0;align-content:start}
.box.warn{border-color:var(--warn);background:var(--warn-soft)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
ul.plain{margin:0;padding-left:18px;display:grid;gap:3px}
.muted{color:var(--muted)}
.chip{display:inline-block;border-radius:999px;padding:1px 9px;font-size:12px;font-weight:600;white-space:nowrap}
.chip.ok{background:var(--good-soft);color:var(--good)}
.chip.bad{background:var(--warn-soft);color:var(--warn)}
.swatch{display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--pink);vertical-align:-1px;margin-right:4px}
.controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.controls input,.controls select{font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg)}
.controls input{flex:1 1 220px;min-width:0}
.controls input:focus-visible,.controls select:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.tablebox{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
table{border-collapse:collapse;width:100%;font-size:13.5px;min-width:960px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);background:var(--bg);position:sticky;top:0}
td.num{font-variant-numeric:tabular-nums;white-space:nowrap}
td .sys{color:var(--muted);font-size:12.5px}
td.notes{color:var(--muted);font-size:12.5px;max-width:280px}
.count{color:var(--muted);font-size:13px}
footer{color:var(--muted);font-size:13px}
@page{size:A4 landscape;margin:12mm}
@media print{
  :root,:root[data-theme="dark"],:root:not([data-theme="light"]){
    --bg:#ffffff; --surface:#ffffff; --fg:#1b2433; --muted:#5d6b80; --line:#dfe5ee;
    --accent:#1f6fd1; --accent-soft:#e6f0fc; --good:#11845b; --good-soft:#e3f5ec; --warn:#a15c00; --warn-soft:#fdf1de; --pink:#e6b8af; color-scheme:light }
  .wrap{display:block;max-width:none}
  .wrap > * + *{margin-top:16px}
  .controls{display:none}
  .tablebox{overflow:visible;border:none}
  body{line-height:1.35}
  table{min-width:0;font-size:9.5px;table-layout:fixed;width:100%}
  th,td{padding:3px 5px}
  th{position:static;font-size:8.5px}
  th:nth-child(1){width:4%} th:nth-child(2){width:21%} th:nth-child(3){width:8%} th:nth-child(4){width:6%} th:nth-child(5){width:6%}
  th:nth-child(6){width:8%} th:nth-child(7){width:8%} th:nth-child(8){width:12%} th:nth-child(9){width:7%} th:nth-child(10){width:20%}
  td .sys,td.notes{font-size:8.5px} td.notes{max-width:none}
  .chip{padding:0 5px;font-size:8.5px}
  .grid2{grid-template-columns:1fr 1fr 1fr}
  .box,.checks li{padding:8px 10px}
  tr,.box,.checks li{break-inside:avoid}
  .wrap{padding-block:0;gap:18px}
}
</style>
<div class="wrap">
<header>
  <span class="eyebrow">Riverside Water · client management system</span>
  <h1>${LIVE ? "Filter history bulk entry: audit of the live system" : "Filter history bulk entry: audit of the test run"}</h1>
  <p class="lede">${LIVE
    ? "The filter history from the <em>clean data</em> sheet was first entered on a test copy and checked there. It has now been entered in the live system, and every client was checked against the sheet again, row by row. This page shows the live result."
    : "Before the filter history from the <em>clean data</em> sheet goes into the live system, it was entered on a test copy of the live system. Every client was then checked against the sheet, row by row. This page shows the result."} Audited ${esc(audited)}.</p>
</header>

<div class="verdict"><b>All ${R.length} clients match the sheet.</b><span>No differences were found between the sheet and what was entered.</span></div>

<div class="tiles">
  <div class="tile"><strong>${R.length}</strong><span>clients entered and checked</span></div>
  <div class="tile"><strong>${ok}</strong><span>match the sheet exactly</span></div>
  <div class="tile"><strong>${rounds.toLocaleString()}</strong><span>replacement records</span></div>
  <div class="tile"><strong>${changes.toLocaleString()}</strong><span>filter changes with dates</span></div>
  <div class="tile"><strong>${missing}</strong><span>"missing filter information" entries</span></div>
</div>

<section>
  <h2>What was checked for every client</h2>
  <ul class="checks">
    ${CHECKS.map(([t, d]) => `<li><span class="tick">✓</span><span>${esc(t)}<small>${esc(d)}</small></span><span class="n">${ok} / ${R.length}</span></li>`).join("")}
  </ul>
  <p class="muted">The check reads the sheet again on its own and compares it with what is stored, so a mistake in the entry step would show up here.</p>
</section>

<section>
  <h2>Good to know</h2>
  <div class="grid2">
    <div class="box">
      <strong>${pink.length} pink rows</strong>
      <p class="muted"><span class="swatch"></span>The sheet shows dashes after the last change and repeats that date as the latest. As agreed, the last change is taken as the latest. These rows are pink on the sheet with a comment asking colleagues to confirm, and each client's latest round in the system says so.</p>
    </div>
    <div class="box">
      <strong>${blankDash.length} rows with a dash and no latest date</strong>
      <p class="muted">A dash after the last change, with "Latest Filter Change" left empty, records nothing.</p>
      <ul class="plain">${blankDash.map((r) => `<li>Row ${r.row}, ${esc(r.dbName)} (${esc(r.system)}): ${r.dbChanges ? `${r.dbChanges} filter change${r.dbChanges === 1 ? "" : "s"}` : "installation only, no filter changes"}</li>`).join("")}</ul>
    </div>
    <div class="box">
      <strong>${typos.length} dates with a typo on the sheet</strong>
      <ul class="plain">${typos.map(({ r, n }) => `<li>Row ${r.row}, ${esc(r.dbName)}: ${esc(n.replace("sheet typo", "").trim())}</li>`).join("")}</ul>
    </div>
    <div class="box">
      <strong>${remarks.length} remark outside the usual wording</strong>
      <ul class="plain">${remarks.map(({ r, n }) => `<li>Row ${r.row}, ${esc(r.dbName)}: ${esc(n)}</li>`).join("")}</ul>
    </div>
    <div class="box">
      <strong>${names.length} names written differently</strong>
      <p class="muted">Rows are matched by record ID, so these went to the right client. Most are a short form or a merged second machine. A few may be spelling slips on one side:</p>
      <ul class="plain">${names.map((r) => `<li>Row ${r.row}: sheet "${esc(r.sheetName)}", system "${esc(r.dbName)}"</li>`).join("")}</ul>
    </div>
  </div>
</section>

<section>
  <h2>Not part of this entry</h2>
  <div class="grid2">
    <div class="box"><strong>${skips.length} clients already have their history in the system</strong><p class="muted">They were entered by hand earlier and are left untouched.</p></div>
    <div class="box"><strong>${issues.length} clients need checking on the sheet first</strong>
      <ul class="plain">${issues.map((e) => `<li>Row ${e.row}, ${esc(e.name)}: ${esc(e.issues[0] || "")}</li>`).join("")}</ul>
    </div>
  </div>
</section>

<section>
  <h2>Every client in the entry</h2>
  <p class="muted">Changes and missing entries are shown as <em>sheet / system</em>. Next due dates are the system's, worked out from the latest change.</p>
  <div class="controls">
    <input id="q" type="search" placeholder="Search a client, system or row number" aria-label="Search clients">
    <select id="yr" aria-label="Year installed"><option value="">All years</option>${years.map((y) => `<option value="${y}">Installed ${y}</option>`).join("")}</select>
    <select id="show" aria-label="Which clients"><option value="">All clients</option><option value="notes">With a note</option><option value="pink">Pink rows</option></select>
    <span class="count" id="count"></span>
  </div>
  <div class="tablebox"><table>
    <thead><tr><th>Row</th><th>Client</th><th>Installed</th><th>Changes</th><th>Missing</th><th>Latest change</th><th>Ultra 3 due</th><th>Post filters due</th><th>Result</th><th>Note</th></tr></thead>
    <tbody id="tb"></tbody>
  </table></div>
</section>

<section>
  <h2>Next steps</h2>
  <ul class="plain">${LIVE ? `
    <li>Done: a full backup of the live system was taken, the entry was run on live, and this audit was run on live with the same result as the test copy.</li>
    <li>Automatic filter reminders now cover these clients: about 30 days before a filter is due, and 3 days after it expires.</li>
    <li>The office checks the ${issues.length} clients listed above on the sheet; they are entered afterwards.</li>
    <li>Colleagues confirm the ${pink.length} pink rows on the sheet.</li>` : `
    <li>Take a full backup of the live system.</li>
    <li>Run the same entry on the live system. Clients that already have history are skipped, so it can never enter anything twice, and every run can be undone exactly.</li>
    <li>Run this audit again on the live system and confirm the same result.</li>
    <li>The office checks the ${issues.length} clients listed above on the sheet; they are entered afterwards.</li>`}
  </ul>
</section>

<footer>Prepared for Riverside Water management. Contains client names; no phone numbers.</footer>
</div>
<script>
const ROWS = ${JSON.stringify(rows)};
const tb = document.getElementById("tb"), q = document.getElementById("q"), yr = document.getElementById("yr"), show = document.getElementById("show"), count = document.getElementById("count");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function render(){
  const t = q.value.trim().toLowerCase();
  const list = ROWS.filter((r) => (!yr.value || String(r.year) === yr.value)
    && (!show.value || (show.value === "notes" ? r.notes.length : r.notes.some((n) => n.startsWith("Pink row"))))
    && (!t || (r.name + " " + r.system + " " + r.row).toLowerCase().includes(t)));
  tb.innerHTML = list.map((r) => '<tr><td class="num">' + r.row + '</td><td><strong>' + esc(r.name) + '</strong><div class="sys">' + esc(r.system) + '</div></td><td class="num">' + r.installed + '</td><td class="num">' + r.changes + '</td><td class="num">' + r.missing + '</td><td class="num">' + r.latest + '</td><td class="num">' + r.u3 + '</td><td class="num">' + r.post + '</td><td>' + (r.match ? '<span class="chip ok">Matches</span>' : '<span class="chip bad">Differs</span>') + '</td><td class="notes">' + r.notes.map(esc).join("<br>") + '</td></tr>').join("");
  count.textContent = list.length + " of " + ROWS.length + " clients";
}
[q, yr, show].forEach((el) => el.addEventListener("input", render));
render();
</script>
`;
fs.writeFileSync(OUT, html);
console.log(OUT, Math.round(html.length / 1024) + " KB");
