'use strict';
const started=Date.now();
const controller=new AbortController();
setTimeout(()=>controller.abort(),120000);
fetch('http://127.0.0.1:11434/api/generate',{method:'POST',headers:{'content-type':'application/json'},signal:controller.signal,body:JSON.stringify({model:process.argv[2]||'llama3.2:3b',stream:false,format:'json',prompt:'Return only this JSON object: {"ready":true}',options:{temperature:0,num_predict:20}})})
.then(async r=>{console.log(JSON.stringify({status:r.status,elapsedMs:Date.now()-started,body:await r.text()},null,2));process.exit(r.ok?0:1)})
.catch(e=>{console.error(JSON.stringify({error:e.message,elapsedMs:Date.now()-started}));process.exit(1)});
