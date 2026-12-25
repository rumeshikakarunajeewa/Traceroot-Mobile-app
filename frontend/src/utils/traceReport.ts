import { toQR } from 'toqr';
import type { HashableActivity, JourneyVerificationResult } from './sha256';

export interface JourneyReportData {
  harvestId: string;
  farmerId: string;
  cropName: string;
  batchCode: string;
  farmingType: string;
  farmerName: string;
  farmLocation: string;
  activities: HashableActivity[];
  verification: JourneyVerificationResult;
}

export function traceReportUrl(harvestId: string) {
  const base = (process.env.EXPO_PUBLIC_APP_URL || 'https://traceroot.app').replace(/\/+$/, '');
  return `${base}/trace/${encodeURIComponent(harvestId)}`;
}

export function canDownloadTraceReport(userId: string | undefined, role: string | undefined, farmerId: string) {
  return !!userId && (role === 'buyer' || (role === 'farmer' && userId === farmerId));
}

function escapeText(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// A four-module white border keeps the printed code readable beside text.
function qrSvg(url: string) {
  const cells = toQR(url, 0);
  const size = Math.sqrt(cells.length);
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size;) {
      if (!cells[y * size + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < size && cells[y * size + x]) x++;
      path += `M${start + 4} ${y + 4}h${x - start}v1H${start + 4}Z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="154" height="154" viewBox="0 0 ${size + 8} ${size + 8}" shape-rendering="crispEdges">
    <rect width="100%" height="100%" fill="white"/><path d="${path}" fill="#102619"/></svg>`;
}

export function buildTraceReportHtml(report: JourneyReportData, photos: (string | null)[] = [], approved = false) {
  const url = traceReportUrl(report.harvestId);
  const v = report.verification;
  const text = escapeText;
  const events = report.activities.map((activity, index) => {
    const date = activity.dateIso || activity.date_iso || activity.created_at;
    const notes = activity.notes || activity.description;
    const photo = photos[index];
    const image = photo && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)
      ? `<img src="${photo}" alt="Activity photo"/>`
      : activity.photoUrl || activity.photo_url ? '<small>Photo unavailable in this copy.</small>' : '';
    return `<article>
      <h3>${index + 1}. ${text(activity.title || activity.activity_type || 'Activity')}</h3>
      ${date ? `<small>${text(new Date(date).toLocaleString())}</small>` : ''}
      ${notes ? `<p>${text(notes)}</p>` : ''}${image}
    </article>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/>
    <title>TraceRoot Audit Report - ${text(report.batchCode)}</title>
    <style>
      @page{size:A4;margin:14mm}*{box-sizing:border-box}
      body{font:14px/1.5 Arial,sans-serif;color:#183423;margin:0;overflow-wrap:anywhere}
      header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #236345;padding-bottom:12px}
      header div{flex:1;min-width:0}aside{display:flex;flex-direction:column;align-items:center}
      h1{font-size:25px;margin:0}h2{font-size:19px;margin:20px 0 6px}h3,p{margin:5px 0}
      small{color:#476453;display:block;font-size:12px}a{color:#175c3d}
      section{margin:16px 0;padding:14px;border:1px solid #aec5b7;border-left:5px solid #427457;border-radius:6px}
      section.Failed{border-left-color:#b42318}section.Incomplete{border-left-color:#bc7608}
      code{font-size:11px;word-break:break-all}article{padding:10px 0;border-top:1px solid #dce6df}
      article p{white-space:pre-wrap}article,header,section{break-inside:avoid}h2{break-after:avoid}
      img{display:block;max-width:100%;max-height:175px;margin-top:8px}
    </style></head><body>
    <header><div><h1>TraceRoot Audit Report</h1><small>Generated ${new Date().toISOString()}</small>
    <h2>${text(report.cropName)}</h2>Batch: ${text(report.batchCode)}<br/>
    Farmer: ${text(report.farmerName)}<br/>Location: ${text(report.farmLocation)}<br/>
    Method: ${text(report.farmingType)}</div>
    ${approved ? `<aside>${qrSvg(url)}<small>Scan for the live report</small></aside>` : ''}</header>
    <section class="${v.status}"><strong>SHA-256 verification: ${v.status}</strong>
    · ${v.verifiedCount}/${v.totalCount} records
    ${v.reason ? `<p>${text(v.reason)}</p>` : ''}
    <small>Root hash</small><code>${text(v.rootHash)}</code></section>
    ${approved ? `<a href="${text(url)}">${text(url)}</a>` : ''}
    <h2>Farming Journey Timeline</h2>${events || '<p>No cultivation activities recorded for this batch.</p>'}
    </body></html>`;
}
