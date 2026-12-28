// Compare the actual calculator script. Netlify can rewrite the HTML around it.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');

function calculator(html) {
  const script = html.replaceAll('\r', '').match(/const FEDERAL_BRACKETS[\s\S]+?<\/script>/);
  assert.ok(script, 'Missing Canadian tax calculator on the public page');
  return script[0];
}

function revision(sha) {
  const read = path => execFileSync('git', ['show', sha + ':' + path], { encoding: 'utf8' }).replaceAll('\r', '').trim();
  return {
    tax: calculator(read('tax-calculator.html')),
    cover: read('clarity-home-editorial.css'),
    sharedCss: read('clarity.css'),
  };
}

const previous = revision('b6d1d5284197539fb206af54c7c92b28e519429b');
const mobileFix = revision('8e9bb8a0a445662f63e97be2329e84af8c66ce17');
const release = revision('04601b33196f025f3309e8ed7fc7fca8b3a9ee3f');
const knownCovers = [previous.cover, mobileFix.cover, release.cover];
assert.notEqual(release.tax, previous.tax);
assert.equal(release.tax, mobileFix.tax);
assert.notEqual(release.cover, mobileFix.cover);

// Netlify pretty URLs can rewrite both the path and the attribute quotes.
function hasFireLink(html, target) {
  const links = html.matchAll(/<a\b[^>]*?\shref\s*=\s*(["'])([^"']*)\1[^>]*>\s*FIRE Calculator\s*<svg\b/gi);
  return [...links].some(match => match[2].endsWith('#fire-' + target));
}

assert.ok(hasFireLink('<a href="fire.html#fire-calculator">FIRE Calculator <svg>', 'calculator'));
assert.ok(hasFireLink("<a class='btn-primary' href='/us/fire#fire-planner'>FIRE Calculator <svg>", 'planner'));
assert.ok(!hasFireLink("<a href='/us/fire#fire-planner'>FIRE Calculator <svg>", 'calculator'));
assert.ok(!hasFireLink("<a href='/fire#fire-calculator'>Try the planner <svg>", 'calculator'));

async function fetchText(path) {
  const response = await fetch('https://accessible-finance.com' + path, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200);
  return (await response.text()).replaceAll('\r', '').trim();
}

async function check() {
  // Canada inlines the cover stylesheet. The US homepage links it separately.
  const [taxPage, home, usHome, css, apps, planner, privacy] = await Promise.all([
    fetchText('/tax-calculator'), fetchText('/'), fetchText('/us/'), fetchText('/clarity-home-editorial.css'),
    fetchText('/apps'), fetchText('/planner/'), fetchText('/privacy'),
  ]);
  const tax = calculator(taxPage);
  assert.ok([release.tax, previous.tax].includes(tax), 'Unrecognized public calculator');
  assert.ok(knownCovers.includes(css), 'Unrecognized public cover stylesheet');
  assert.ok(knownCovers.some(cover => home.includes(cover)), 'Unrecognized Canadian cover');
  // The previous hero label shared this stylesheet. Check the actual links too.
  const updated = hasFireLink(home, 'calculator') && hasFireLink(usHome, 'planner');
  // The earlier redesign already has these hero links and calculator rates.
  // The inlined shared stylesheet and new gallery distinguish the final build.
  const polished = home.includes(release.sharedCss) && apps.includes('id="rainy-day-run"');
  const moneyAI = planner.includes('Compare retirement scenarios with Money AI') && privacy.includes('id="money-ai"');
  return tax === release.tax && css === release.cover && home.includes(release.cover) && updated && polished && moneyAI
    ? 'current' : 'previous';
}

async function main() {
  const publishing = process.argv.includes('--wait');
  const deadline = Date.now() + (publishing ? 600000 : 60000);
  for (;;) {
    try {
      const version = await check();
      if (!publishing || version === 'current') {
        console.log(version);
        return;
      }
      console.error('Waiting for Netlify to publish the homepages, Apps, Planner with Money AI and Canadian tax calculator.');
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      console.error(error.message);
    }
    if (Date.now() >= deadline) throw new Error('Netlify is still serving the previous release.');
    await wait(15000);
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
