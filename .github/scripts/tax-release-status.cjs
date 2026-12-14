// Compare the actual calculator script. Netlify can rewrite the HTML around it.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');

function calculator(html) {
  const script = html.replaceAll('\r', '').match(/const FEDERAL_BRACKETS[\s\S]+?<\/script>/);
  assert.ok(script, 'Missing Canadian tax calculator on the public page');
  return script[0];
}

const fromGit = sha => calculator(execFileSync('git', ['show', sha + ':tax-calculator.html'], { encoding: 'utf8' }));
const previous = fromGit('b6d1d5284197539fb206af54c7c92b28e519429b');
const release = fromGit('258e59ddb8bb7483c0cf8ec27cdd1a43127b636a');
assert.notEqual(release, previous);

async function check() {
  const response = await fetch('https://accessible-finance.com/tax-calculator', {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200);
  const live = calculator(await response.text());
  if (live === release) return 'current';
  if (live === previous) return 'previous';
  throw new Error('Unrecognized public calculator. Check the deployed revision before proceeding.');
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
      console.error('Waiting for Netlify to publish the updated calculator.');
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
