const test=require('node:test');
const assert=require('node:assert/strict');
const {createTranscriber}=require('./solar_transcriber.js');

function wav(){const b=Buffer.alloc(48);b.write('RIFF',0);b.writeUInt32LE(40,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4,40);return b}

test('transcriber rejects non-WAV and oversized audio before execution',async()=>{
 const t=createTranscriber({runImpl:async()=>{throw new Error('must not run')}});
 await assert.rejects(()=>t.transcribe(Buffer.from('not wav')),/valid WAV/i);
 await assert.rejects(()=>t.transcribe(Buffer.concat([wav(),Buffer.alloc(4_000_001)])),/too large/i);
});

test('transcriber returns clean local whisper text',async()=>{
 let inputLength=0;
 const t=createTranscriber({runImpl:async input=>{inputLength=input.length;return '  [00:00:00.000 --> 00:00:01.000]   Highest bill was four hundred.\n  '}});
 const result=await t.transcribe(wav());
 assert.equal(inputLength,48);
 assert.deepEqual(result,{text:'Highest bill was four hundred.',source:'whisper.cpp'});
});
