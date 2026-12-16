// src/services/systemReport.service.ts
// "Generate full system report" on the Admin Reports screen: gathers live
// platform data, renders it as a printable HTML document and turns it into a
// PDF the admin can share or download.

import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { supabase } from '../lib/supabase';
import {
  adminService,
  AdminAuditLogItem,
  AdminContractItem,
  AdminOverviewSnapshot,
  DisputeItem,
  VerificationRequestItem,
} from './admin.service';
import { adminReportsService, AdminReportData, COMPLIANCE_FOLLOW_UP, ReportPeriod } from './adminReports.service';

/** Everything that goes into the report. Optional parts are null when their source failed. */
interface SystemReportData {
  generatedAt: Date;
  overview: AdminOverviewSnapshot;
  report: AdminReportData;
  roleProcesses: any | null;
  members: { total: number; farmers: number; buyers: number; suppliers: number; verified: number; joinedLast7Days: number } | null;
  contracts: AdminContractItem[];
  disputes: DisputeItem[];
  pendingVerifications: VerificationRequestItem[];
  auditLogs: AdminAuditLogItem[];
  /** Sections whose data could not be loaded, listed in the report. */
  unavailable: string[];
}

export interface GeneratedSystemReport {
  /** The rendered report document. */
  html: string;
  /** File name without extension, e.g. TraceRoot-System-Report-2026-12-16-0403. */
  baseName: string;
  /** File name with extension (.pdf on iOS/Android, .html on web). */
  fileName: string;
  periodLabel: string;
  generatedAt: string;
  /** Local PDF file (iOS/Android only). */
  uri?: string;
  pages?: number;
}

/** Load an optional section; on failure note it and return the fallback. */
async function optional<T>(name: string, unavailable: string[], load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (err: any) {
    console.warn(`[systemReport] ${name} unavailable:`, err?.message);
    unavailable.push(name);
    return fallback;
  }
}

async function collectData(period: ReportPeriod): Promise<SystemReportData> {
  const unavailable: string[] = [];
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  // The two core sources are required; without them there is no report.
  const [overview, report] = await Promise.all([
    adminService.getOverviewSnapshot(),
    adminReportsService.getReport(period),
  ]);

  const [roleProcesses, members, contracts, disputes, pendingVerifications, auditLogs] = await Promise.all([
    optional('Role pipelines', unavailable, async () => {
      const { data, error } = await supabase.rpc('admin_role_processes', {
        p_since: startOfToday.toISOString(),
        p_recent_limit: 0,
      });
      if (error) throw new Error(error.message);
      return data as any;
    }, null),
    optional('Member counts', unavailable, async () => (await adminService.getMembers({ limit: 1 })).counts, null),
    adminService.getContracts(),
    adminService.getDisputes('all'),
    adminService.getVerificationRequests('pending'),
    adminService.getAdminAuditLogs(15),
  ]);

  return {
    generatedAt: new Date(),
    overview,
    report,
    roleProcesses,
    members,
    contracts,
    disputes,
    pendingVerifications,
    auditLogs,
    unavailable,
  };
}

// ── HTML rendering ───────────────────────────────────────────────

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const num = (v: unknown) => (Number(v) || 0).toLocaleString();
const lkr = (v: unknown) => `LKR ${Math.round(Number(v) || 0).toLocaleString()}`;
const humanize = (v: string | undefined) =>
  (v ?? '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const dateText = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const dateTimeText = (d: Date) =>
  d.toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const CROP_COLORS = ['#D96528', '#52734D', '#9BB796', '#8D6238'];

function table(headers: string[], rows: string[][], emptyText: string, numericFrom = 1): string {
  if (rows.length === 0) return `<p class="empty">${esc(emptyText)}</p>`;
  return `<table>
    <thead><tr>${headers.map((h, i) => `<th class="${i >= numericFrom ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows
      .map((r) => `<tr>${r.map((c, i) => `<td class="${i >= numericFrom ? 'num' : ''}">${c}</td>`).join('')}</tr>`)
      .join('')}</tbody>
  </table>`;
}

function kpis(items: { label: string; value: string }[]): string {
  return `<div class="kpis">${items
    .map((k) => `<div class="kpi"><div class="kpi-value">${esc(k.value)}</div><div class="kpi-label">${esc(k.label)}</div></div>`)
    .join('')}</div>`;
}

function buildHtml(d: SystemReportData): string {
  const s = d.overview.stats;
  const r = d.report;
  const rp = d.roleProcesses;
  const maxBucket = Math.max(1, ...r.activity.map((b) => b.records));
  const followUps = r.regions.filter((g) => g.compliance !== null && g.compliance < COMPLIANCE_FOLLOW_UP);
  const openDisputes = d.disputes.filter((x) => x.status === 'open' || x.status === 'under_investigation');
  const contractsByStatus = d.contracts.reduce<Record<string, number>>((acc, c) => {
    acc[c.status] = (acc[c.status] ?? 0) + 1;
    return acc;
  }, {});
  const activeCommitment = d.contracts
    .filter((c) => c.status === 'active')
    .reduce((t, c) => t + c.totalCommitment, 0);

  const changeText =
    r.changePercent === null ? 'no comparable previous period' : `${r.changePercent >= 0 ? '+' : ''}${r.changePercent}% vs previous period`;

  const highlights: string[] = [
    `${num(r.records)} cultivation records captured in ${esc(r.periodLabel)} (${esc(changeText)}).`,
    r.compliance === null
      ? 'No records in this period to measure compliance.'
      : `Overall traceability compliance is ${r.compliance}% across ${num(r.activeFarms)} active farm${r.activeFarms === 1 ? '' : 's'}.`,
    followUps.length > 0
      ? `${followUps.length} region${followUps.length === 1 ? '' : 's'} below ${COMPLIANCE_FOLLOW_UP}% need follow-up: ${followUps.map((g) => esc(g.region)).join(', ')}.`
      : `No region is below the ${COMPLIANCE_FOLLOW_UP}% compliance threshold.`,
    `${num(s.pendingVerifications)} verification request${s.pendingVerifications === 1 ? '' : 's'} pending and ${num(s.openDisputes)} open dispute${s.openDisputes === 1 ? '' : 's'}.`,
  ];

  const roleSection = rp
    ? `
      <h3>Farmers</h3>
      ${table(
        ['Stage', 'Count'],
        [
          ['Growing (active journeys)', num(rp.farmers?.active_journeys)],
          ['Harvested', num(rp.farmers?.harvested)],
          ['Listed for sale', num(rp.farmers?.listed)],
          ['Sold / contracted', num(rp.farmers?.sold)],
          ['Orders to fulfil', num(rp.farmers?.incoming_orders)],
          ['Buy-back offers pending', num(rp.farmers?.buyback_offers)],
        ],
        ''
      )}
      <h3>Buyers</h3>
      ${table(
        ['Order stage', 'Count'],
        [
          ['Placed', num(rp.buyers?.orders_placed)],
          ['Confirmed', num(rp.buyers?.orders_confirmed)],
          ['Ready / in transit', num(rp.buyers?.orders_shipping)],
          ['Delivered', num(rp.buyers?.orders_delivered)],
          ['Declined / cancelled', num(rp.buyers?.orders_closed)],
          ['Delivered value', lkr(rp.buyers?.delivered_value)],
        ],
        ''
      )}
      <h3>Suppliers</h3>
      ${table(
        ['Measure', 'Count'],
        [
          ['Catalogue items in stock', num(rp.suppliers?.catalogue_available)],
          ['Catalogue items out of stock', num(rp.suppliers?.catalogue_out)],
          ['Input orders new / packing', `${num(rp.suppliers?.orders_new)} / ${num(rp.suppliers?.orders_packing)}`],
          ['Input orders completed / declined', `${num(rp.suppliers?.orders_completed)} / ${num(rp.suppliers?.orders_declined)}`],
          ['Active buy-back programs', num(rp.suppliers?.programs_active)],
          ['Farmers enrolled in programs', num(rp.suppliers?.enrolled_farmers)],
        ],
        ''
      )}`
    : '<p class="empty">Role pipeline figures are unavailable.</p>';

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>TraceRoot full system report</title>
<style>
  @page { margin: 28px; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #16301A; font-size: 11px; margin: 0; }
  header { background: #1E3523; color: #fff; padding: 18px 20px; border-radius: 10px; }
  header h1 { margin: 0 0 4px; font-size: 20px; }
  header .meta { color: #C8DCC9; font-size: 11px; }
  h2 { font-size: 14px; margin: 22px 0 8px; padding-bottom: 4px; border-bottom: 2px solid #E0E8DF; page-break-after: avoid; }
  h3 { font-size: 12px; margin: 12px 0 6px; color: #2E5E3A; }
  section { page-break-inside: avoid; }
  .kpis { display: flex; flex-wrap: wrap; gap: 8px; }
  .kpi { flex: 1 1 22%; background: #F3F7F2; border-radius: 8px; padding: 8px 10px; }
  .kpi-value { font-size: 16px; font-weight: 800; }
  .kpi-label { color: #6B7E6C; font-size: 10px; margin-top: 2px; }
  ul.highlights { margin: 0; padding-left: 16px; } ul.highlights li { margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #E5EAE3; vertical-align: top; }
  th { background: #F3F7F2; font-size: 10px; text-transform: uppercase; letter-spacing: .3px; color: #4E6351; }
  .num { text-align: right; }
  .empty { color: #6B7E6C; font-style: italic; }
  .bar { height: 8px; background: #E5EAE3; border-radius: 4px; overflow: hidden; min-width: 80px; }
  .bar > span { display: block; height: 100%; }
  .warn { color: #C4520E; font-weight: 700; }
  .stack { display: flex; height: 12px; border-radius: 6px; overflow: hidden; margin: 6px 0 8px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 4px; margin-right: 6px; }
  .note { color: #6B7E6C; font-size: 10px; margin-top: 4px; }
  footer { margin-top: 24px; color: #6B7E6C; font-size: 9px; text-align: center; }
</style></head>
<body>
  <header>
    <h1>TraceRoot — Full System Report</h1>
    <div class="meta">Generated ${esc(dateTimeText(d.generatedAt))} · Reporting period: ${esc(r.periodLabel)} (from ${esc(dateText(r.rangeStart))})</div>
  </header>

  <section>
    <h2>1. Executive summary</h2>
    <ul class="highlights">${highlights.map((h) => `<li>${h}</li>`).join('')}</ul>
  </section>

  <section>
    <h2>2. Platform overview (all time, live)</h2>
    ${kpis([
      { label: 'Farmers', value: num(s.farmers) },
      { label: 'Buyers', value: num(s.buyers) },
      { label: 'Suppliers', value: num(s.suppliers) },
      { label: 'Cultivation records', value: num(s.records) },
      { label: 'Records today', value: num(s.recordsToday) },
      { label: 'Active journeys', value: num(s.activeJourneys) },
      { label: 'Contracts active', value: num(s.activeContracts) },
      { label: 'Harvests listed', value: num(s.listedHarvests) },
    ])}
    ${
      d.members
        ? `<p class="note">${num(d.members.total)} members in total, ${num(d.members.verified)} verified, ${num(d.members.joinedLast7Days)} joined in the last 7 days.</p>`
        : ''
    }
  </section>

  <section>
    <h2>3. Period performance — ${esc(r.periodLabel)}</h2>
    ${kpis([
      { label: 'Records captured', value: num(r.records) },
      { label: 'Change vs previous', value: r.changePercent === null ? '—' : `${r.changePercent >= 0 ? '+' : ''}${r.changePercent}%` },
      { label: 'Corrections', value: num(r.corrections) },
      { label: 'Active farms', value: num(r.activeFarms) },
      { label: 'Trade value', value: lkr(r.tradeValue) },
      { label: 'Compliance', value: r.compliance === null ? '—' : `${r.compliance}%` },
    ])}
  </section>

  <section>
    <h2>4. Record activity</h2>
    ${table(
      ['Interval', 'Records', 'Corrections', ''],
      r.activity.map((b) => [
        esc(b.label),
        num(b.records),
        num(b.corrections),
        `<div class="bar"><span style="width:${Math.round((b.records / maxBucket) * 100)}%;background:#6B9071"></span></div>`,
      ]),
      'No records in this period.'
    )}
    <p class="note">${num(r.previousRecords)} records in the previous period of equal length.</p>
  </section>

  <section>
    <h2>5. Crop mix</h2>
    ${
      r.cropMix.length === 0
        ? '<p class="empty">No crop journeys in the field during this period.</p>'
        : `<div class="stack">${r.cropMix
            .map(
              (c, i) =>
                `<span style="flex:${c.journeys};background:${c.crop === 'Other' ? '#1E3523' : CROP_COLORS[i % CROP_COLORS.length]}"></span>`
            )
            .join('')}</div>
          ${table(
            ['Crop', 'Journeys', 'Share'],
            r.cropMix.map((c, i) => [
              `<span class="dot" style="background:${c.crop === 'Other' ? '#1E3523' : CROP_COLORS[i % CROP_COLORS.length]}"></span>${esc(c.crop)}`,
              num(c.journeys),
              `${c.percent}%`,
            ]),
            ''
          )}
          <p class="note">Share of ${num(r.cropJourneys)} crop journeys in the field.</p>`
    }
  </section>

  <section>
    <h2>6. Compliance by region</h2>
    ${table(
      ['Region', 'Farms', 'Records', 'Compliant', 'Missing evidence', 'Compliance'],
      r.regions.map((g) => {
        const flag = g.compliance !== null && g.compliance < COMPLIANCE_FOLLOW_UP;
        return [
          esc(g.region),
          num(g.farms),
          num(g.records),
          num(g.compliantRecords),
          num(g.missingEvidence),
          g.compliance === null ? 'No records' : `<span class="${flag ? 'warn' : ''}">${g.compliance}%${flag ? ' · follow up' : ''}</span>`,
        ];
      }),
      'No farms with crops or records in this period.'
    )}
    <p class="note">A record is compliant when it has photo evidence and a valid SHA-256 integrity seal. Regions below ${COMPLIANCE_FOLLOW_UP}% are flagged.</p>
  </section>

  <section>
    <h2>7. Role pipelines (live)</h2>
    ${roleSection}
  </section>

  <section>
    <h2>8. Buy-back contracts</h2>
    <p class="note">${Object.entries(contractsByStatus)
      .map(([st, n]) => `${esc(humanize(st))}: ${num(n)}`)
      .join(' · ') || 'No contracts.'}${activeCommitment > 0 ? ` · Active commitment ${lkr(activeCommitment)}` : ''}</p>
    ${table(
      ['Code', 'Crop', 'Supplier → Farmer', 'Quantity', 'Value', 'Status'],
      d.contracts.slice(0, 25).map((c) => [
        esc(c.agreementCode),
        esc(c.cropName),
        `${esc(c.supplierName)} → ${esc(c.farmerName)}`,
        `${num(c.targetQuantity)} ${esc(c.unit)}`,
        lkr(c.totalCommitment),
        esc(humanize(c.status)),
      ]),
      'No buy-back contracts.',
      3
    )}
    ${d.contracts.length > 25 ? `<p class="note">Showing the 25 most recent of ${num(d.contracts.length)} contracts.</p>` : ''}
  </section>

  <section>
    <h2>9. Governance</h2>
    <h3>Pending verification requests (${num(d.pendingVerifications.length)})</h3>
    ${table(
      ['Applicant', 'Role', 'Document', 'District', 'Submitted'],
      d.pendingVerifications.map((v) => [
        esc(v.userName),
        esc(humanize(v.userRole)),
        esc(humanize(v.documentType)),
        esc(v.userDistrict ?? '—'),
        esc(dateText(v.submittedAt)),
      ]),
      'No pending verification requests.',
      99
    )}
    <h3>Disputes (${num(openDisputes.length)} open of ${num(d.disputes.length)})</h3>
    ${table(
      ['Code', 'Category', 'Reporter → Respondent', 'Status', 'Opened'],
      d.disputes.slice(0, 20).map((x) => [
        esc(x.disputeCode),
        esc(humanize(x.category)),
        `${esc(x.reporterName)} → ${esc(x.respondentName)}`,
        esc(humanize(x.status)),
        esc(dateText(x.createdAt)),
      ]),
      'No disputes recorded.',
      99
    )}
    <h3>Recent admin actions</h3>
    ${table(
      ['When', 'Admin', 'Action', 'Target'],
      d.auditLogs.map((l) => [
        esc(dateText(l.createdAt)),
        esc(l.adminName ?? 'Administrator'),
        esc(humanize(l.action.toLowerCase())),
        esc(l.targetEntity),
      ]),
      'No admin actions recorded.',
      99
    )}
  </section>

  ${
    d.unavailable.length > 0
      ? `<p class="note">Not included (data unavailable when generated): ${d.unavailable.map(esc).join(', ')}.</p>`
      : ''
  }
  <footer>TraceRoot · Every record, rooted in trust · Figures reflect live data at ${esc(dateTimeText(d.generatedAt))}</footer>
</body></html>`;
}

// ── Output ───────────────────────────────────────────────────────

/** "TraceRoot-System-Report-2026-12-16-0403" (local time). */
function reportBaseName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `TraceRoot-System-Report-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

const isCancelled = (err: any) => /cancel/i.test(String(err?.message ?? err ?? ''));

/** Web: print the report from a hidden iframe (no pop-up window, so it is never blocked). */
function printHtmlOnWeb(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = (globalThis as any).document;
    if (!doc) {
      reject(new Error('Printing is not available here.'));
      return;
    }
    const iframe = doc.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    iframe.onload = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        // Keep the frame until the dialog has had time to read it.
        setTimeout(() => iframe.remove(), 60_000);
      }
    };
    iframe.srcdoc = html;
    doc.body.appendChild(iframe);
  });
}

/** Web: download the report as a self-contained HTML file. */
function downloadHtmlOnWeb(html: string, fileName: string): void {
  const g = globalThis as any;
  if (!g.document || !g.URL?.createObjectURL) throw new Error('Downloads are not available here.');
  const url = g.URL.createObjectURL(new g.Blob([html], { type: 'text/html;charset=utf-8' }));
  const a = g.document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  g.document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => g.URL.revokeObjectURL(url), 10_000);
}

class SystemReportService {
  /**
   * Build the full system report from live data for the given period.
   * On iOS/Android the PDF is written to the app cache with a readable name.
   */
  async generate(period: ReportPeriod): Promise<GeneratedSystemReport> {
    const data = await collectData(period);
    const html = buildHtml(data);
    const baseName = reportBaseName(data.generatedAt);
    const base = {
      html,
      baseName,
      periodLabel: data.report.periodLabel,
      generatedAt: data.generatedAt.toISOString(),
    };

    if (Platform.OS === 'web') {
      return { ...base, fileName: `${baseName}.html` };
    }

    // A4 portrait at 72 PPI.
    const printed = await Print.printToFileAsync({ html, width: 595, height: 842 });

    // Give the file a readable name so it is recognisable when shared or saved.
    const fileName = `${baseName}.pdf`;
    const named = new File(Paths.cache, fileName);
    try {
      if (named.exists) named.delete();
      new File(printed.uri).move(named);
    } catch (err) {
      console.warn('[systemReport] could not rename PDF, using the original file:', err);
      return { ...base, fileName, uri: printed.uri, pages: printed.numberOfPages };
    }
    return { ...base, fileName, uri: named.uri, pages: printed.numberOfPages };
  }

  /** Open the share sheet for the report (web: the browser share sheet or print dialog). */
  async share(report: GeneratedSystemReport): Promise<void> {
    if (Platform.OS === 'web') {
      const g = globalThis as any;
      const file =
        typeof g.File === 'function'
          ? new g.File([report.html], report.fileName, { type: 'text/html' })
          : null;
      if (file && g.navigator?.canShare?.({ files: [file] })) {
        try {
          await g.navigator.share({ files: [file], title: 'TraceRoot full system report' });
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
          // Fall through to printing.
        }
      }
      await printHtmlOnWeb(report.html);
      return;
    }

    if (!report.uri) throw new Error('The report file is missing. Generate the report again.');
    if (!(await Sharing.isAvailableAsync())) {
      throw new Error('Sharing is not available on this device. Use Download instead.');
    }
    await Sharing.shareAsync(report.uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Share TraceRoot system report',
    });
  }

  /**
   * Save the report on the device.
   *  - Android: the admin picks a folder (e.g. Downloads) and the PDF is written there.
   *  - iOS: the share sheet opens; choose "Save to Files".
   *  - Web: the browser downloads the report file.
   * Resolves with where it was saved, or null if the admin cancelled.
   */
  async download(report: GeneratedSystemReport): Promise<{ location: string } | null> {
    if (Platform.OS === 'web') {
      downloadHtmlOnWeb(report.html, report.fileName);
      return { location: 'your browser downloads' };
    }

    if (!report.uri) throw new Error('The report file is missing. Generate the report again.');

    if (Platform.OS === 'android') {
      let folder: Directory;
      try {
        folder = await Directory.pickDirectoryAsync();
      } catch (err) {
        if (isCancelled(err)) return null;
        throw err;
      }
      // Without an extension Android adds ".pdf" from the MIME type.
      const target = folder.createFile(report.baseName, 'application/pdf');
      const bytes = await new File(report.uri).bytes();
      await target.write(bytes);
      return { location: folder.name || 'the selected folder' };
    }

    // iOS: the system share sheet includes "Save to Files".
    if (!(await Sharing.isAvailableAsync())) throw new Error('Saving is not available on this device.');
    await Sharing.shareAsync(report.uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Save TraceRoot system report',
    });
    return { location: 'the location you chose' };
  }
}

export const systemReportService = new SystemReportService();
