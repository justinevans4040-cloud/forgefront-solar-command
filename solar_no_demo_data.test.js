const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, 'V3.html'), 'utf8');

test('new workspace contains no fabricated business records', () => {
  for (const marker of [
    'Nova Mobility',
    'Helix Bio',
    'Priya Shah',
    'Jordan Lee',
    'marketing@example.com',
    'Reset DCE Command Center to demo data',
    'Demo data restored'
  ]) {
    assert.equal(html.includes(marker), false, `fabricated marker remains: ${marker}`);
  }
});

test('Solar initial record collections are empty and use the scoped rep namespace', () => {
  assert.match(html, /const EMPTY_SOLAR_STATE = \{solarLeads:\[\],solarCalls:\[\],solarDnc:\[\],solarConfig:\{\}\};/);
  assert.match(html, /const REP_PROFILE_KEY = 'dceSolarRepProfileV1';/);
  assert.doesNotMatch(html, /localStorage\.clear\s*\(/);
});
