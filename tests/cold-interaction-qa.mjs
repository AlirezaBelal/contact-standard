import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';

const [before, after] = process.argv.slice(2);
assert(before && after, 'Pass loopback URLs for the before and after revisions');
const out = process.env.QA_OUTPUT || 'qa-artifacts';
await mkdir(out, {recursive: true});
const repeat = 20;
const samples = [];

async function measure(variant, url, run, trace = false) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: {width: 375, height: 900},
      reducedMotion: 'reduce',
    });
    if (trace) await context.tracing.start({snapshots: true, screenshots: true});
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.interactionTimings = {events: [], frames: [], tasks: []};
      function observe(type, collection, map, options = {}) {
        if (!PerformanceObserver.supportedEntryTypes.includes(type)) return;
        new PerformanceObserver(list => {
          window.interactionTimings[collection].push(...list.getEntries().map(map));
        }).observe({type, buffered: true, ...options});
      }
      function eventTiming(entry) {
        return {
          id: entry.interactionId,
          event: entry.name,
          target: entry.target?.id,
          duration: entry.duration,
          inputDelay: entry.processingStart - entry.startTime,
          processing: entry.processingEnd - entry.processingStart,
          presentation: Math.max(0, entry.duration - (entry.processingEnd - entry.startTime)),
        };
      }
      observe('event', 'events', eventTiming, {durationThreshold: 16});
      observe('first-input', 'events', eventTiming);
      observe('long-animation-frame', 'frames', entry => entry.toJSON());
      observe('longtask', 'tasks', entry => entry.toJSON());
    });
    await page.goto(url, {waitUntil: 'domcontentloaded'});
    const fontBefore = await page.evaluate(() => document.fonts.status);
    await page.locator('#run').click();
    await page.locator('#result-rows tr').first().waitFor();
    await page.waitForFunction(() => window.interactionTimings.events.some(entry => entry.target === 'run' && entry.id > 0));
    // Let the interaction's remaining event entries reach the observer.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const timing = await page.evaluate(() => ({
      ...window.interactionTimings,
      navigation: performance.getEntriesByType('navigation')[0]?.toJSON(),
      resources: performance.getEntriesByType('resource').map(entry => entry.toJSON()),
    }));
    const interaction = timing.events.filter(entry => entry.target === 'run' && entry.id > 0);
    const duration = Math.max(...interaction.map(entry => entry.duration));
    assert(Number.isFinite(duration), 'Sample button produced no Event Timing record');
    if (trace) await context.tracing.stop({path: join(out, variant + '-interaction-trace.zip')});
    return {variant, run, trace, fontBefore, duration, ...timing};
  } catch (error) {
    return {variant, run, trace, error: error.message};
  } finally {
    await browser.close();
  }
}

for (let run = 1; run <= repeat; run++) {
  const variants = [['before', before], ['after', after]];
  if (run % 2 === 0) variants.reverse();
  for (const [variant, url] of variants) samples.push(await measure(variant, url, run));
}
for (const [variant, url] of [['before', before], ['after', after]]) {
  samples.push(await measure(variant, url, 1, true));
}

function summary(variant) {
  const rows = samples.filter(row => row.variant === variant && !row.trace);
  const sorted = rows.filter(row => !row.error).map(row => row.duration).sort((a, b) => a - b);
  const percentile = p => sorted[Math.ceil(sorted.length * p) - 1] ?? null;
  const midpoint = Math.floor(sorted.length / 2);
  return {
    count: sorted.length,
    failures: rows.filter(row => row.error).length,
    median: sorted.length % 2 ? sorted[midpoint] : sorted.length ? (sorted[midpoint - 1] + sorted[midpoint]) / 2 : null,
    p75: percentile(.75),
    p95: percentile(.95),
    max: sorted.at(-1) ?? null,
    over200: sorted.filter(duration => duration > 200).length,
  };
}

const results = {before: summary('before'), after: summary('after')};
await writeFile(join(out, 'cold-interaction.json'), JSON.stringify({results, samples}, null, 2));
console.log(JSON.stringify(results));
assert.equal(results.before.count, repeat);
assert.equal(results.after.count, repeat);
