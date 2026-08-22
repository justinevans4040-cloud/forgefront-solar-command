const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ENGINE_PATH = './solar_call_engine.js';

function loadEngine() {
  delete require.cache[require.resolve(ENGINE_PATH)];
  return require(ENGINE_PATH);
}

test('new session starts at OPEN without mutating input', () => {
  const Engine = loadEngine();
  const input = {id:'call1', leadId:'lead1', repName:'Justin'};
  const before = structuredClone(input);
  const session = Engine.createSession(input);
  assert.equal(session.stage, 'OPEN');
  assert.deepEqual(input, before);
  assert.equal(session.leadId, 'lead1');
});

test('passive awareness continues to EXPLAIN while active awareness skips to question handling', () => {
  const Engine = loadEngine();
  const base = Engine.createSession({id:'c',leadId:'l'});
  const passive = Engine.applyEvent(base, 'aware_passive');
  const active = Engine.applyEvent(base, 'aware_active');
  assert.equal(passive.stage, 'EXPLAIN');
  assert.equal(active.stage, 'OBJECTION');
  assert.equal(active.branch, 'already_aware_active');
});

test('competitor shopper branch preserves comparison objective', () => {
  const Engine = loadEngine();
  const s = Engine.applyEvent(Engine.createSession({id:'c',leadId:'l'}), 'already_shopping');
  assert.equal(s.stage, 'OBJECTION');
  assert.equal(s.branch, 'competitor_comparison');
  assert.match(Engine.getGuidance(s).objective, /different|comparison|question/i);
});

test('qualification events capture payload without mutating prior session', () => {
  const Engine = loadEngine();
  let base = Engine.createSession({id:'c',leadId:'l'});
  base = Engine.applyEvent(base, 'program_unaware');
  base = Engine.applyEvent(base, 'explanation_complete');
  const next = Engine.applyEvent(base, 'qualification_update', {
    highestBill: 518,
    averageBill: 240,
    utility: 'ComEd',
    sunExposure: 'High',
    shadeNotes: 'One large tree on side',
    futureLoad: 'None planned'
  });
  assert.deepEqual(base.data, {});
  assert.equal(next.data.highestBill, 518);
  assert.equal(next.data.averageBill, 240);
  assert.equal(next.data.utility, 'ComEd');
  assert.equal(next.stage, 'QUALIFY');
});

test('old roof and warranty roof are separate unresolved branches', () => {
  const Engine = loadEngine();
  let base = Engine.createSession({id:'c',leadId:'l'});
  base = Engine.applyEvent(base, 'program_unaware');
  base = Engine.applyEvent(base, 'explanation_complete');
  const oldRoof = Engine.applyEvent(base, 'roof_old', {roofAgeYears:22});
  const warranty = Engine.applyEvent(base, 'roof_warranty', {roofAgeYears:2,roofInstaller:'Power Home and Remodeling'});
  assert.equal(oldRoof.branch, 'roof_old');
  assert.equal(warranty.branch, 'roof_warranty');
  assert.notEqual(oldRoof.branch, warranty.branch);
  assert.ok(oldRoof.unresolved.includes('roof_old'));
  assert.ok(warranty.unresolved.includes('roof_warranty'));
});

test('research trust objection is captured and routed to specialist-safe guidance', () => {
  const Engine = loadEngine();
  let base = Engine.createSession({id:'c',leadId:'l'});
  base = Engine.applyEvent(base, 'program_unaware');
  const s = Engine.applyEvent(base, 'research_trust');
  assert.equal(s.stage, 'OBJECTION');
  assert.equal(s.branch, 'research_trust');
  assert.ok(s.objections.includes('research_trust'));
  assert.match(Engine.getGuidance(s).recommendedLine, /question|specialist|information|research/i);
});

test('appointment, bill request and verification advance in sequence', () => {
  const Engine = loadEngine();
  let s = Engine.createSession({id:'c',leadId:'l'});
  s = Engine.applyEvent(s, 'program_unaware');
  s = Engine.applyEvent(s, 'explanation_complete');
  s = Engine.applyEvent(s, 'ready_for_appointment');
  assert.equal(s.stage, 'APPOINTMENT');
  s = Engine.applyEvent(s, 'appointment_booked', {appointmentDate:'2026-08-18',appointmentTime:'10:00'});
  assert.equal(s.stage, 'BILL_REQUEST');
  assert.equal(s.data.appointmentDate, '2026-08-18');
  s = Engine.applyEvent(s, 'bill_requested');
  assert.equal(s.stage, 'VERIFICATION');
  s = Engine.applyEvent(s, 'verification_complete');
  assert.equal(s.stage, 'COMPLETE');
  assert.equal(s.disposition, 'Appointment Ready');
});

test('do not contact terminates immediately', () => {
  const Engine = loadEngine();
  const s = Engine.applyEvent(Engine.createSession({id:'c',leadId:'l'}), 'do_not_contact');
  assert.equal(s.stage, 'TERMINATED');
  assert.equal(s.disposition, 'Do Not Contact');
  assert.deepEqual(Engine.getAvailableActions(s), []);
});

test('unknown event is non-destructive and records invalid event', () => {
  const Engine = loadEngine();
  const base = Engine.createSession({id:'c',leadId:'l'});
  const next = Engine.applyEvent(base, 'not_a_real_event');
  assert.equal(next.stage, base.stage);
  assert.equal(next.branch, base.branch);
  assert.equal(next.history.at(-1).type, 'invalid_event');
});

test('gated claims stay verify with a neutral fallback', () => {
  const Engine = loadEngine();
  for (const id of ['utility_affiliation','savings_40','savings_50','state_federal_funding','no_monthly_payment','roof_warranty','transfer_terms','rate_hike_18']) {
    const claim = Engine.getClaimStatus(id);
    assert.equal(claim.status, 'verify');
    assert.ok(claim.fallback.length > 0);
  }
});

test('required fields change by stage', () => {
  const Engine = loadEngine();
  let s = Engine.createSession({id:'c',leadId:'l'});
  assert.ok(Engine.getRequiredFields(s).includes('companyIdentity'));
  s = Engine.applyEvent(s, 'program_unaware');
  s = Engine.applyEvent(s, 'explanation_complete');
  assert.ok(Engine.getRequiredFields(s).includes('highestBill'));
  s = Engine.applyEvent(s, 'ready_for_appointment');
  assert.ok(Engine.getRequiredFields(s).includes('appointmentDate'));
});

test('applyEvent never mutates input session', () => {
  const Engine = loadEngine();
  const base = Engine.createSession({id:'c',leadId:'l'});
  const before = structuredClone(base);
  Engine.applyEvent(base, 'roof_warranty', {roofAgeYears:2});
  assert.deepEqual(base, before);
});

test('V3 integrates solar engine, state and sales navigation', () => {
  const html = fs.readFileSync(path.join(__dirname,'V3.html'),'utf8');
  assert.match(html, /solar_call_engine\.js/);
  assert.match(html, /\['SALES'/);
  assert.match(html, /solarLeads/);
  assert.match(html, /solarCalls/);
  assert.match(html, /solarConfig/);
});

test('V3 contains Live Call and Lead Queue implementation hooks', () => {
  const html = fs.readFileSync(path.join(__dirname,'V3.html'),'utf8');
  for (const marker of ['function solarLiveCall','function solarLeadQueue','function startSolarCall','function applySolarEvent','data-solar-event','solarLeads:[']) {
    assert.ok(html.includes(marker), `missing ${marker}`);
  }
});

test('service worker caches the solar engine', () => {
  const sw = fs.readFileSync(path.join(__dirname,'DCE_V3_sw.js'),'utf8');
  assert.match(sw, /\.\/solar_call_engine\.js/);
});

test('out-of-sequence events are rejected without changing call stage', () => {
  const Engine = loadEngine();
  const base = Engine.createSession({id:'c',leadId:'l'});
  const next = Engine.applyEvent(base, 'appointment_booked', {appointmentDate:'2026-08-18'});
  assert.equal(next.stage, 'OPEN');
  assert.equal(next.history.at(-1).type, 'invalid_transition');
});

test('bill can be marked received after bill request while in verification', () => {
  const Engine = loadEngine();
  let s = Engine.createSession({id:'c',leadId:'l'});
  s = Engine.applyEvent(s, 'program_unaware');
  s = Engine.applyEvent(s, 'explanation_complete');
  s = Engine.applyEvent(s, 'ready_for_appointment');
  s = Engine.applyEvent(s, 'appointment_booked', {appointmentDate:'2026-08-18',appointmentTime:'10:00'});
  s = Engine.applyEvent(s, 'bill_requested');
  assert.equal(s.stage, 'VERIFICATION');
  assert.ok(Engine.getAvailableActions(s).some(a => a.id === 'bill_received'));
  s = Engine.applyEvent(s, 'bill_received');
  assert.equal(s.stage, 'VERIFICATION');
  assert.equal(s.data.billReceived, true);
});

test('qualification guidance advances past highest bill when data is present', () => {
  const Engine = loadEngine();
  let s = Engine.createSession({id:'c',leadId:'l'});
  s = Engine.applyEvent(s, 'program_unaware');
  s = Engine.applyEvent(s, 'explanation_complete');
  const first = Engine.getGuidance(s);
  assert.match(first.recommendedLine, /highest electric bill/i);
  s = Engine.applyEvent(s, 'qualification_update', {highestBill:518});
  const second = Engine.getGuidance(s);
  assert.doesNotMatch(second.recommendedLine, /highest electric bill/i);
});

test('Jeff call concerns include payment structure and household succession branches', () => {
  const Engine = loadEngine();
  let s = Engine.createSession({id:'c',leadId:'l'});
  s = Engine.applyEvent(s, 'program_unaware');
  s = Engine.applyEvent(s, 'explanation_complete');
  const actions = Engine.getAvailableActions(s).map(a=>a.id);
  assert.ok(actions.includes('payment_structure'));
  assert.ok(actions.includes('household_succession'));
  const payment = Engine.applyEvent(s, 'payment_structure', {priorSolarExperience:'Prior monthly payment proposal'});
  assert.equal(payment.branch, 'payment_structure');
  assert.match(Engine.getGuidance(payment).recommendedLine, /payment|agreement|writing/i);
});

test('opening requires rep ID and does not claim nearby work unless verified', () => {
  const Engine = loadEngine();
  const s = Engine.createSession({id:'c',leadId:'l',repName:'Justin'});
  assert.ok(Engine.getRequiredFields(s).includes('repId'));
  const neutral = Engine.getGuidance(s,{repName:'Justin',repId:'J404',leadName:'Ryan',companyIdentity:'Approved Vendor',street:'David Lane',localWorkVerified:false,companyIdentityApproved:true});
  assert.match(neutral.recommendedLine, /J404/);
  assert.doesNotMatch(neutral.recommendedLine, /work near David Lane/i);
  const local = Engine.getGuidance(s,{repName:'Justin',repId:'J404',leadName:'Ryan',companyIdentity:'Approved Vendor',street:'David Lane',localWorkVerified:true,companyIdentityApproved:true});
  assert.match(local.recommendedLine, /work near David Lane/i);
});

test('V3 persists DNC identities and blocks starting calls on DNC leads', () => {
  const html = fs.readFileSync(path.join(__dirname,'V3.html'),'utf8');
  assert.match(html, /solarDnc/);
  assert.match(html, /function isSolarLeadDnc/);
  assert.match(html, /Do Not Contact — call start blocked/);
});

test('V3 only attempts shared server sync after health probe succeeds', () => {
  const html = fs.readFileSync(path.join(__dirname,'V3.html'),'utf8');
  assert.match(html, /serverAvailable/);
  assert.match(html, /probeServer/);
  assert.match(html, /if\(!serverAvailable\)/);
});

test('Vercel static preview config exists and routes root to DCE app', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname,'vercel.json'),'utf8'));
  assert.ok(Array.isArray(cfg.rewrites));
  assert.ok(cfg.rewrites.some(r=>r.source==='/' && /DCE_Command_Center_V3\.html/.test(r.destination)));
});

test('appointment stage requires explicit appointment format', () => {
  const Engine = loadEngine();
  let s=Engine.createSession({id:'c',leadId:'l'});
  s=Engine.applyEvent(s,'program_unaware');
  s=Engine.applyEvent(s,'explanation_complete');
  s=Engine.applyEvent(s,'ready_for_appointment');
  assert.ok(Engine.getRequiredFields(s).includes('appointmentType'));
});

test('CSV export neutralizes spreadsheet formulas from string cells', () => {
  const html = fs.readFileSync(path.join(__dirname,'V3.html'),'utf8');
  const m = html.match(/function safeCsvCell\(value\)\{[\s\S]*?\n  \}/);
  assert.ok(m, 'safeCsvCell helper missing');
  const fn = new Function(`${m[0]}; return safeCsvCell;`)();
  assert.match(fn('=2+2'), /^"'=/);
  assert.match(fn('  @SUM(A1:A2)'), /^"'  @/);
  assert.equal(fn(42), '"42"');
});

test('ICS export escapes CRLF and delimiter injection', () => {
  const html = fs.readFileSync(path.join(__dirname,'V3.html'),'utf8');
  const m = html.match(/function icsText\(value\)\{[^\n]+\}/);
  assert.ok(m, 'icsText helper missing');
  const fn = new Function(`${m[0]}; return icsText;`)();
  const out = fn('Normal\r\nATTENDEE:evil@example.com,semi;slash\\');
  assert.doesNotMatch(out, /\r|\n/);
  assert.match(out, /\\nATTENDEE/);
  assert.match(out, /\\,/);
  assert.match(out, /\\;/);
});

test('workspace import boundary rejects unsafe identifiers and prototype keys', () => {
  const html = fs.readFileSync(path.join(__dirname,'V3.html'),'utf8');
  assert.match(html, /function assertSafeStateIds/);
  assert.match(html, /Unsafe identifier in workspace data/);
  assert.match(html, /Unsafe object key in workspace data/);
  assert.match(html, /assertSafeStateIds\(imported\)/);
  assert.match(html, /assertSafeStateIds\(remote\)/);
});
