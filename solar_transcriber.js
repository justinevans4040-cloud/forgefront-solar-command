'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFile}=require('node:child_process');

const ROOT=process.env.DCE_WHISPER_ROOT||'/home/the_founder/.local/src/whisper.cpp-v1.8.6-20260821/build';
const BIN=process.env.DCE_WHISPER_BIN||path.join(ROOT,'bin/whisper-cli');
const MODEL=process.env.DCE_WHISPER_MODEL||'/home/the_founder/.local/share/whisper/ggml-tiny.en.bin';

function runWhisper(input){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'solar-whisper-'));
  const audio=path.join(dir,'audio.wav');fs.writeFileSync(audio,input);
  return new Promise((resolve,reject)=>execFile(BIN,['-m',MODEL,'-f',audio,'-l','en','-t','4','-nt','-np'],{
    timeout:30000,maxBuffer:1024*1024,env:process.env
  },(error,stdout,stderr)=>{try{fs.rmSync(dir,{recursive:true,force:true})}catch{}if(error)return reject(new Error(stderr||error.message));resolve(stdout)}));
}

function createTranscriber(options={}){
  const runImpl=options.runImpl||runWhisper;
  return {async transcribe(input){
    if(!Buffer.isBuffer(input)||input.length<44||input.subarray(0,4).toString()!=='RIFF'||input.subarray(8,12).toString()!=='WAVE')throw Object.assign(new Error('valid WAV audio required'),{status:400});
    if(input.length>4_000_000)throw Object.assign(new Error('audio too large'),{status:413});
    const raw=await runImpl(input);
    const text=String(raw||'').replace(/\[[^\]]*-->[^\]]*\]/g,' ').replace(/\s+/g,' ').trim().slice(0,4000);
    return {text,source:'whisper.cpp'};
  }};
}
module.exports={createTranscriber};
