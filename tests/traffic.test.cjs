const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const source = readFileSync('scripts/apps-script/Code.gs', 'utf8');
const posts = {sample: ['index.html', 'zh.html', 'interview.html'], new: ['index.html']};
const fixtureKey = 'a'.repeat(64);
const sha256 = input => createHash('sha256').update(input).digest();

function invoke(rows, key = fixtureKey, overrides = {}) {
  let calls = 0;
  const props = {GA4_PROPERTY_ID: '123', REPORT_KEY_SHA256: sha256(fixtureKey).toString('hex')};
  const context = {
    PropertiesService: {getScriptProperties: () => ({getProperty: name => props[name]})},
    Utilities: {
      DigestAlgorithm: {}, Charset: {},
      computeDigest: (_, input) => Array.from(new Int8Array(sha256(input))),
      formatDate: () => '2026-12-14'
    },
    ContentService: {MimeType: {}, createTextOutput: text => ({setMimeType: () => JSON.parse(text)})},
    AnalyticsData: {Properties: {runReport(query, property) {
      calls++;
      assert.equal(property, 'properties/123');
      assert.equal(query.dimensionFilter.filter.stringFilter.value, 'zywhy9.github.io');
      assert.equal(query.dateRanges[0].endDate, 'yesterday');
      return {
        rowCount: rows.length,
        rows: rows.map(([path, code, views, users]) => ({
          dimensionValues: [{value: path}, {value: code}],
          metricValues: [{value: String(views)}, {value: String(users)}]
        })),
        metadata: {timeZone: 'America/Toronto'}, ...overrides
      };
    }}}
  };
  vm.runInNewContext(source, context);
  const output = context.doPost({postData: {contents: JSON.stringify({key, posts})}});
  return {output, calls};
}

test('unverified requests cannot query GA4', () => {
  for (const key of [null, 'b'.repeat(64)]) {
    assert.deepEqual(invoke([], key), {output: {error: 'denied'}, calls: 0});
  }
});

test('count only published articles, including aliases and translations', () => {
  const {output, calls} = invoke([
    ['/post/sample', 'CA', 1, 1], ['/en/post/sample/', 'CA', 2, 2],
    ['/zh/blog/sample/', 'CA', 3, 3], ['/blog/sample/index.html', 'CA', 4, 3],
    ['/blog/sample/zh.html', 'CA', 5, 3], ['/blog/sample/interview.html', 'CA', 6, 4],
    ['/blog/', 'CA', 8, 4], ['/blog/sample/404.html', 'CA', 7, 3],
    ['/blog/sample/123456/', 'CA', 6, 3], ['/blog/not-listed/', 'CA', 5, 3]
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(output, {
    since: '2023-11-01', through: '2026-12-13', views: 47, regions: {CA: 47},
    posts: {sample: {views: 21, regions: {CA: 21}}}
  });
});

test('a new article appears with its first recorded view', () => {
  const rows = [['/blog/new/', 'CA', 0, 0]];
  assert.deepEqual(invoke(rows).output.posts, {});
  rows.push(['/blog/new/', 'CA', 1, 1]);
  assert.deepEqual(invoke(rows).output.posts, {new: {views: 1, regions: {}}});
});

test('unknown regions and small groups only contribute to totals', () => {
  const {output} = invoke([
    ['/blog/sample/', 'GB', 3, 2], ['/blog/sample/index.html', 'GB', 4, 2],
    ['/blog/sample/', 'FR', 4, 4], ['/blog/sample/', '(not set)', 7, 5],
    ['/', 'GB', 8, 5], ['/blog/sample/', 'SG', 5, 3]
  ]);
  assert.equal(output.views, 31);
  assert.deepEqual(output.regions, {GB: 15, SG: 5});
  assert.deepEqual(output.posts.sample, {views: 23, regions: {SG: 5}});
});

test('truncated reports cannot be published', () => {
  for (const partial of [{rowCount: 3}, {metadata: {dataLossFromOtherRow: true}}]) {
    assert.deepEqual(invoke([], fixtureKey, partial).output, {error: 'report unavailable'});
  }
});
