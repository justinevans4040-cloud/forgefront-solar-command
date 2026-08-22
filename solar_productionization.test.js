const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('V3.html','utf8');

test('loads SolarOperatorRuntime in the real V3 UI',()=>{
  assert.match(html, /<script src="\.\/solar_operator_runtime\.js"><\/script>/);
});
test('renders truthful autosave status and timer controls',()=>{
  assert.match(html, /id="solarSaveStatus"/);
  assert.match(html, /id="solarCallTimer"/);
});
test('wires prepared quick actions',()=>{
  assert.match(html, /id="solarSunroof"/);
  assert.match(html, /id="solarCopyBill"/);
  assert.match(html, /id="solarCopyHandoff"/);
});
test('wires keyboard operator controls',()=>{
  assert.match(html, /Ctrl\+S/);
  assert.match(html, /Alt\+L/);
  assert.match(html, /Alt\+P/);
});
test('uses namespaced local rep profile and server sanitization',()=>{
  assert.match(html, /dceSolarRepProfileV1/);
  assert.match(html, /delete serverState\.solarConfig\.repName/);
});
test('blocks blank Solar lead creation',()=>{
  assert.match(html, /Solar lead needs a name, phone, email, or address/);
});
test('provides scoped Solar clean-slate without global localStorage clear',()=>{
  assert.match(html, /id="solarCleanSlate"/);
  assert.doesNotMatch(html, /localStorage\.clear\s*\(/);
});
test('hosted deployment enforces a restrictive browser security policy',()=>{
  const config=JSON.parse(fs.readFileSync('vercel.json','utf8'));
  const headers=Object.fromEntries(config.headers[0].headers.map(({key,value})=>[key.toLowerCase(),value]));
  assert.match(headers['content-security-policy']||'',/default-src 'self'/);
  assert.match(headers['content-security-policy']||'',/frame-ancestors 'self'/);
  assert.match(headers['permissions-policy']||'',/camera=/);
});
