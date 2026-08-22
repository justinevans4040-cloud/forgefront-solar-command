const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const {spawn} = require('node:child_process');
const path = require('node:path');

async function freePort(){
  return await new Promise((resolve,reject)=>{
    const s=net.createServer();
    s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});
    s.on('error',reject);
  });
}
async function waitFor(url, timeout=5000){
  const end=Date.now()+timeout;
  while(Date.now()<end){
    try{const r=await fetch(url); if(r.ok) return;}catch{}
    await new Promise(r=>setTimeout(r,50));
  }
  throw new Error('server did not become ready');
}
function startServer(env){
  return spawn(process.execPath,[path.join(__dirname,'DCE_V3_server.js')],{cwd:__dirname,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});
}
async function startFakeOllama(responseText){
  const port=await freePort();
  const server=require('node:http').createServer(async(req,res)=>{
    let body=''; for await(const chunk of req) body+=chunk;
    const parsed=JSON.parse(body||'{}');
    assert.equal(parsed.model,'llama3.2:3b');
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({response:responseText}));
  });
  await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
  return {server,url:`http://127.0.0.1:${port}/api/generate`};
}

test('state API requires token when DCE_API_TOKEN is configured', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const denied=await fetch(`http://127.0.0.1:${port}/api/state`);
  assert.equal(denied.status,401);
  const allowed=await fetch(`http://127.0.0.1:${port}/api/state`,{headers:{'x-dce-api-token':'secret-test-token'}});
  assert.equal(allowed.status,200);
});

test('non-loopback bind fails closed without token unless explicitly overridden', async ()=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'0.0.0.0',DCE_API_TOKEN:'',DCE_ALLOW_UNAUTHENTICATED:''});
  const result=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.kill();reject(new Error('server unexpectedly stayed running'));},2000);
    child.on('exit',(code)=>{clearTimeout(timer);resolve(code);});
  });
  assert.notEqual(result,0);
});

test('generated state and access JSON are never served as static files', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  for(const name of ['dce_v3_state.json','dce_v3_access.json','DCE_V3_SERVER_CONFIG_EXAMPLE.txt']){
    const r=await fetch(`http://127.0.0.1:${port}/${name}`);
    assert.equal(r.status,404,name);
  }
});

test('inbound webhook fails closed when no webhook secret is configured', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_WEBHOOK_SECRET:''});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const r=await fetch(`http://127.0.0.1:${port}/api/comms/inbound`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  assert.equal(r.status,503);
});

test('realtime events reject the long-lived API token in the URL and accept a one-use event ticket', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const leaked=await fetch(`http://127.0.0.1:${port}/api/events?token=secret-test-token`);
  assert.equal(leaked.status,401);
  const issued=await fetch(`http://127.0.0.1:${port}/api/events/token`,{method:'POST',headers:{'x-dce-api-token':'secret-test-token'}});
  assert.equal(issued.status,200);
  const {ticket}=await issued.json();
  assert.match(ticket,/^[A-Za-z0-9_-]{32,}$/);
  const stream=await fetch(`http://127.0.0.1:${port}/api/events?ticket=${encodeURIComponent(ticket)}`);
  assert.equal(stream.status,200);
  await stream.body.cancel();
  const replay=await fetch(`http://127.0.0.1:${port}/api/events?ticket=${encodeURIComponent(ticket)}`);
  assert.equal(replay.status,401);
});

test('stakeholder invitation returns a same-origin relative capability URL', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const r=await fetch(`http://127.0.0.1:${port}/api/access/invite`,{method:'POST',headers:{'content-type':'application/json','x-dce-api-token':'secret-test-token','host':'attacker.example','x-forwarded-proto':'https'},body:'{}'});
  assert.equal(r.status,200);
  const {url}=await r.json();
  assert.match(url,/^\/portal\/[A-Za-z0-9_-]+$/);
  assert.doesNotMatch(url,/attacker\.example/i);
});

test('app and stakeholder portal responses enforce browser security headers', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const invite=await fetch(`http://127.0.0.1:${port}/api/access/invite`,{method:'POST',headers:{'content-type':'application/json','x-dce-api-token':'secret-test-token'},body:'{}'});
  const {url}=await invite.json();
  for(const target of ['/V3.html',url]){
    const r=await fetch(`http://127.0.0.1:${port}${target}`);
    assert.equal(r.headers.get('x-content-type-options'),'nosniff');
    assert.equal(r.headers.get('referrer-policy'),'no-referrer');
    assert.equal(r.headers.get('x-frame-options'),'SAMEORIGIN');
    assert.match(r.headers.get('content-security-policy')||'',/default-src 'self'/);
    assert.match(r.headers.get('permissions-policy')||'',/camera=/);
  }
});

test('solar copilot endpoint requires API token and rejects wrong method', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const denied=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/suggest`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  assert.equal(denied.status,401);
  const wrongMethod=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/suggest`,{headers:{'x-dce-api-token':'secret-test-token'}});
  assert.equal(wrongMethod.status,405);
});

test('solar copilot endpoint returns validated local-model suggestion', async (t)=>{
  const fake=await startFakeOllama('{"objection":"general_resistance","sayNext":"What part concerns you most?","nextMove":"Identify the real concern.","fieldSuggestions":{},"confidence":0.9}');
  t.after(()=>fake.server.close());
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token',DCE_OLLAMA_URL:fake.url});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const r=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/suggest`,{method:'POST',headers:{'content-type':'application/json','x-dce-api-token':'secret-test-token'},body:JSON.stringify({stage:'QUALIFY',transcript:'I am not interested.',deterministicGuidance:{recommendedLine:'What is giving you hesitation?',objective:'Identify concern.'}})});
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{objection:'general_resistance',sayNext:'What part concerns you most?',nextMove:'Identify the real concern.',fieldSuggestions:{},confidence:0.9,source:'ollama'});
});

test('solar copilot endpoint bounds requests and falls back on malformed model output', async (t)=>{
  const fake=await startFakeOllama('not-json');
  t.after(()=>fake.server.close());
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_OLLAMA_URL:fake.url});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const tooLarge=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/suggest`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({transcript:'x'.repeat(70000)})});
  assert.equal(tooLarge.status,413);
  const fallbackResponse=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/suggest`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({transcript:'hello',deterministicGuidance:{recommendedLine:'Existing line.',objective:'Existing objective.'}})});
  assert.equal(fallbackResponse.status,200);
  const result=await fallbackResponse.json();
  assert.equal(result.source,'deterministic');
  assert.equal(result.sayNext,'Existing line.');
});

test('local transcription endpoint is protected and rejects invalid audio',async(t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const denied=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/transcribe`,{method:'POST',headers:{'content-type':'audio/wav'},body:Buffer.from('bad')});
  assert.equal(denied.status,401);
  const invalid=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/transcribe`,{method:'POST',headers:{'content-type':'audio/wav','x-dce-api-token':'secret-test-token'},body:Buffer.from('bad')});
  assert.equal(invalid.status,400);
  const wrongMethod=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/transcribe`,{headers:{'x-dce-api-token':'secret-test-token'}});
  assert.equal(wrongMethod.status,405);
});

test('live copilot sync requires API token when configured', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const deniedGet=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/live`);
  assert.equal(deniedGet.status,401);
  const deniedPut=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/live`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({sayNext:'nope'})});
  assert.equal(deniedPut.status,401);
  const put=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/live`,{method:'PUT',headers:{'content-type':'application/json','x-dce-api-token':'secret-test-token'},body:JSON.stringify({sayNext:'secured',transcript:'ok'})});
  assert.equal(put.status,200);
  const got=await fetch(`http://127.0.0.1:${port}/api/solar/copilot/live`,{headers:{'x-dce-api-token':'secret-test-token'}});
  assert.equal(got.status,200);
  const body=await got.json();
  assert.equal(body.sayNext,'secured');
});

test('loopback bootstrap returns token and operator docs are not static-served', async (t)=>{
  const port=await freePort();
  const child=startServer({DCE_PORT:String(port),DCE_HOST:'127.0.0.1',DCE_API_TOKEN:'secret-test-token'});
  t.after(()=>child.kill());
  await waitFor(`http://127.0.0.1:${port}/api/health`);
  const boot=await fetch(`http://127.0.0.1:${port}/api/session/bootstrap`);
  assert.equal(boot.status,200);
  assert.deepEqual(await boot.json(),{ok:true,authRequired:true,token:'secret-test-token'});
  const readme=await fetch(`http://127.0.0.1:${port}/README_SOLAR_COMMAND.md`);
  assert.equal(readme.status,404);
});
