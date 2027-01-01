import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTraceReportHtml } from '../src/utils/traceReport.ts';

test('audit PDF source omits both hash formats while retaining verification results', () => {
  const verification = {
    status: 'Verified', verifiedCount: 1, totalCount: 1,
    rootHash: 'abcd'.repeat(16), shortHash: '0xABCD...ABCD',
  };
  const report = {
    harvestId: 'test-id', cropName: 'Rice', batchCode: 'B1', farmingType: 'Open field',
    farmerName: 'Test farmer', farmLocation: 'Kandy', activities: [], verification,
  };
  for (const approved of [false, true]) {
    const html = buildTraceReportHtml(report, [], approved);
    assert.doesNotMatch(html, /root hash/i);
    assert.ok(!html.includes(verification.rootHash));
    assert.ok(!html.includes(verification.shortHash));
    assert.match(html, /SHA-256 verification: Verified/);
  }
});
