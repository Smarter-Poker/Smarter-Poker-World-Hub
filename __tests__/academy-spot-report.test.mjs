import test from 'node:test';
import assert from 'node:assert/strict';
import { academySpotPath, makeSpotReport, reportedSpotLink } from '../src/lib/academy/reportedSpot.mjs';
import { parseBugReportContent } from '../src/lib/bugReportInbox.mjs';

test('a routed report can reopen the same safe Academy example', () => {
  const report = makeSpotReport('Hand 2', '/hub/training/academy/felt-lab?drill=fold&step=replay&answer=fold&token=private', 'Turn · 7 hearts');
  const inbox = parseBugReportContent('Bug Report\nSubject: ' + report.subject + '\nPage: ' + report.currentPage + '\n\n' + report.description);
  const link = reportedSpotLink(inbox.page);
  assert.ok(link.startsWith('/hub/training/academy/felt-lab?drill=fold&step=replay&answer=fold#'));
  assert.ok(!link.includes('private'));
  assert.equal(new URLSearchParams(link.split('#')[1]).get('example'), 'Turn · 7 hearts');
  for (const path of ['//example.com/hub/poker-academy', 'javascript:alert(1)', '/hub/news', 'https://smarter.poker.example/hub/poker-academy']) {
    assert.equal(academySpotPath(path), null);
    assert.equal(reportedSpotLink(path), null);
  }
});
