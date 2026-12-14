// Google Apps Script. Only the two configuration values belong in Script Properties.
const START = '2023-11-01';

function report_() {
  const id = PropertiesService.getScriptProperties().getProperty('GA4_PROPERTY_ID');
  if (!/^\d+$/.test(id)) throw new Error('Missing GA4 property');
  const result = AnalyticsData.Properties.runReport({
    dateRanges: [{startDate: START, endDate: 'yesterday'}],
    dimensionFilter: {filter: {fieldName: 'hostName', stringFilter: {matchType: 'EXACT', value: 'zywhy9.github.io'}}},
    dimensions: [{name: 'pagePath'}, {name: 'countryId'}],
    metrics: [{name: 'screenPageViews'}, {name: 'activeUsers'}],
    limit: 250000
  }, 'properties/' + id);
  if (!result.rows || result.rows.length !== result.rowCount || result.metadata.dataLossFromOtherRow) {
    throw new Error('Incomplete GA4 report');
  }
  return result;
}

function summarize_(result, posts) {
  const today = Utilities.formatDate(new Date(), result.metadata.timeZone, 'yyyy-MM-dd');
  const through = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  function group() {
    return {views: 0, totals: {}, eligible: new Set()};
  }
  function add(target, code, n, users) {
    target.views += n;
    if (!/^[A-Z]{2}$/.test(code) || code === 'ZZ') return;
    target.totals[code] = (target.totals[code] || 0) + n;
    if (users >= 3) target.eligible.add(code);
  }
  function counts(target) {
    const regions = {};
    for (const code of target.eligible) {
      if (target.totals[code] >= 5) regions[code] = target.totals[code];
    }
    return {views: target.views, regions: regions};
  }
  const site = group(), articles = new Map();
  for (const row of result.rows) {
    const [path, code] = row.dimensionValues.map(v => v.value);
    const [n, users] = row.metricValues.map(v => Number(v.value));
    add(site, code, n, users);
    const match = /^\/(?:(?:en|zh)\/)?(?:blog|post)\/([a-z0-9-]+)(?:\/([\w-]+\.html)?)?$/.exec(path.toLowerCase());
    if (!match) continue;
    const [, slug, page] = match;
    if (!Array.isArray(posts[slug]) || (page && !posts[slug].includes(page))) continue;
    if (!articles.has(slug)) articles.set(slug, group());
    add(articles.get(slug), code, n, users);
  }
  const data = counts(site);
  data.since = START;
  data.through = through;
  data.posts = {};
  for (const [slug, item] of articles) {
    if (item.views > 0) data.posts[slug] = counts(item);
  }
  return data;
}

function doPost(e) {
  function json(value) {
    return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
  }
  try {
    const body = JSON.parse(e.postData.contents);
    if (typeof body.key !== 'string' || !/^[a-f0-9]{64}$/.test(body.key)) return json({error: 'denied'});
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, body.key, Utilities.Charset.UTF_8);
    const hex = digest.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
    if (hex !== PropertiesService.getScriptProperties().getProperty('REPORT_KEY_SHA256')) return json({error: 'denied'});
    return json(summarize_(report_(), body.posts));
  } catch (err) {
    return json({error: 'report unavailable'});
  }
}
