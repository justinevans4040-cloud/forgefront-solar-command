const test = require('node:test');
const assert = require('node:assert/strict');
const { createSolarCopilotUI, mergeConfirmedFields, encodeWav } = require('./solar_copilot_ui.js');

test('start and stop control listening state and speech lifecycle', () => {
  let starts=0, stops=0;
  const controller=createSolarCopilotUI({
    request:async()=>({}),
    speechFactory:()=>({start(){starts++},stop(){stops++}})
  });
  controller.start();
  assert.equal(controller.getState().listening,true);
  assert.equal(starts,1);
  controller.stop();
  assert.equal(controller.getState().listening,false);
  assert.equal(stops,1);
});

test('finalized speech appends transcript and renders returned suggestion', async () => {
  let speech;
  const controller=createSolarCopilotUI({
    context:()=>({stage:'QUALIFY'}),
    request:async payload=>{
      assert.equal(payload.transcript,'My highest bill was 410 dollars.');
      return {objection:'',sayNext:'Was that mostly summer usage?',nextMove:'Capture annual pattern.',fieldSuggestions:{highestBill:410},confidence:.9,source:'ollama'};
    },
    speechFactory:handlers=>(speech={...handlers,start(){},stop(){}})
  });
  controller.start();
  await speech.onFinal('My highest bill was 410 dollars.');
  const state=controller.getState();
  assert.equal(state.transcript,'My highest bill was 410 dollars.');
  assert.equal(state.sayNext,'Was that mostly summer usage?');
  assert.deepEqual(state.fieldSuggestions,{highestBill:410});
});

test('suggested fields require explicit acceptance before application', async () => {
  const applied=[];
  const controller=createSolarCopilotUI({
    request:async()=>({sayNext:'Next',nextMove:'Move',fieldSuggestions:{utility:'ComEd'},confidence:.8,source:'ollama'}),
    applyFields:fields=>applied.push(fields)
  });
  await controller.submitManual('I use ComEd.');
  assert.deepEqual(applied,[]);
  controller.acceptFields();
  assert.deepEqual(applied,[{utility:'ComEd'}]);
});

test('manual transcript works without browser speech recognition', async () => {
  const controller=createSolarCopilotUI({request:async()=>({sayNext:'Manual works',nextMove:'Continue',fieldSuggestions:{},confidence:.5,source:'ollama'})});
  await controller.submitManual('Typed homeowner response');
  assert.equal(controller.getState().transcript,'Typed homeowner response');
  assert.equal(controller.getState().sayNext,'Manual works');
});

test('reset clears call-only transcript and rejects stale responses', async () => {
  let release;
  const controller=createSolarCopilotUI({request:()=>new Promise(resolve=>{release=resolve})});
  const pending=controller.submitManual('old lead speech');
  controller.reset();
  release({sayNext:'stale',nextMove:'stale',fieldSuggestions:{utility:'Wrong'},confidence:1,source:'ollama'});
  await pending;
  assert.deepEqual(controller.getState(),{listening:false,status:'READY',transcript:'',objection:'',sayNext:'',nextMove:'',fieldSuggestions:{},confidence:0,source:''});
});

test('confirmed notes append key metrics and hot buttons without overwriting existing notes', () => {
  assert.deepEqual(mergeConfirmedFields(
    {notes:'Homeowner works nights.',highestBill:''},
    {notes:'Highest bill: $410. Hot button: rate increases. Motivation: predictable payment.',highestBill:410}
  ),{
    notes:'Homeowner works nights.\nHighest bill: $410. Hot button: rate increases. Motivation: predictable payment.',
    highestBill:410
  });
});

test('confirmed suggestions never replace a nonblank operator field', () => {
  assert.deepEqual(mergeConfirmedFields({utility:'Ameren'},{utility:'ComEd'}),{});
});

test('local microphone samples encode as mono 16-bit WAV',()=>{
 const wav=encodeWav(new Float32Array([0,-1,1,.5]),16000);
 assert.equal(wav.byteLength,52);
 const view=new DataView(wav);
 assert.equal(String.fromCharCode(...new Uint8Array(wav,0,4)),'RIFF');
 assert.equal(String.fromCharCode(...new Uint8Array(wav,8,4)),'WAVE');
 assert.equal(view.getUint32(24,true),16000);
 assert.equal(view.getUint16(22,true),1);
 assert.equal(view.getUint16(34,true),16);
});
