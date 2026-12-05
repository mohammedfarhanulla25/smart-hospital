import { escapeHtml } from "./format";

export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c ?? "");
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n");
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(filename: string, rows: (string | number)[][]): void {
  downloadFile(filename, toCsv(rows), "text/csv;charset=utf-8");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export interface ReportSection {
  title: string;
  headers: string[];
  rows: (string | number)[][];
}

/** Printable triage report (browser print dialog → "Save as PDF"). Uses a hidden iframe so no popups are needed. */
export function printReport(title: string, generatedAt: string, kpis: { label: string; value: string }[], sections: ReportSection[]): void {
  const kpiHtml = kpis
    .map((k) => `<div class="kpi"><div class="v">${escapeHtml(k.value)}</div><div class="l">${escapeHtml(k.label)}</div></div>`)
    .join("");
  const sectionsHtml = sections
    .map(
      (s) => `
      <h2>${escapeHtml(s.title)}</h2>
      <table><thead><tr>${s.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
      <tbody>${s.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(String(c))}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${s.headers.length}">No records</td></tr>`}</tbody></table>`,
    )
    .join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    *{box-sizing:border-box}body{font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#16233a;margin:32px;line-height:1.45}
    h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:26px 0 8px;border-bottom:2px solid #0891b2;padding-bottom:4px;text-transform:uppercase;letter-spacing:.06em}
    .meta{color:#5b6b85;font-size:12px}.kpis{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
    .kpi{border:1px solid #d5deeb;border-radius:8px;padding:10px 14px;min-width:130px}.kpi .v{font-size:20px;font-weight:700;color:#0e7490}.kpi .l{font-size:11px;color:#5b6b85;text-transform:uppercase;letter-spacing:.05em}
    table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #d5deeb;padding:6px 8px;text-align:left}th{background:#eef3fa}
    .foot{margin-top:28px;font-size:11px;color:#5b6b85;border-top:1px solid #d5deeb;padding-top:8px}
    @media print{body{margin:12mm}h2{break-after:avoid}tr{break-inside:avoid}}
  </style></head><body>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">Generated ${escapeHtml(generatedAt)} · Decision support only — not a clinical record.</div>
    <div class="kpis">${kpiHtml}</div>
    ${sectionsHtml}
    <div class="foot">PulseQ · Emergency Severity Index triage · binary min-heap ordering with anti-starvation aging</div>
  </body></html>`;
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const win = iframe.contentWindow;
  setTimeout(() => {
    try {
      win?.focus();
      win?.print();
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
  }, 300);
}
