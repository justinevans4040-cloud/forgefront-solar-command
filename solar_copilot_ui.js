(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.SolarCopilotUI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const empty=()=>({listening:false,status:'READY',transcript:'',objection:'',sayNext:'',nextMove:'',fieldSuggestions:{},confidence:0,source:''});
  function mergeConfirmedFields(current={},suggestions={}){
    const updates={};
    for(const [key,value] of Object.entries(suggestions||{})){
      if(key==='notes'){
        const existing=String(current.notes||'').trim(),incoming=String(value||'').trim();
        if(incoming&&!existing.includes(incoming))updates.notes=[existing,incoming].filter(Boolean).join('\n');
      }else if(current[key]===undefined||current[key]===null||String(current[key]).trim()==='')updates[key]=value;
    }
    return updates;
  }
  function encodeWav(samples,sampleRate){
    const buffer=new ArrayBuffer(44+samples.length*2),view=new DataView(buffer);
    const word=(offset,text)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i))};
    word(0,'RIFF');view.setUint32(4,36+samples.length*2,true);word(8,'WAVE');word(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);word(36,'data');view.setUint32(40,samples.length*2,true);
    for(let i=0;i<samples.length;i++){const s=Math.max(-1,Math.min(1,samples[i]));view.setInt16(44+i*2,s<0?s*32768:s*32767,true)}
    return buffer;
  }
  function createSolarCopilotUI(options={}){
    const request=options.request||(()=>Promise.reject(new Error('request unavailable')));
    const context=options.context||(()=>({}));
    const applyFields=options.applyFields||(()=>{});
    const notify=options.onState||(()=>{});
    let state=empty(), speech=null, generation=0;
    const publish=()=>{const copy=structuredClone(state);notify(copy);return copy};
    async function submit(text){
      const clean=String(text||'').trim(); if(!clean)return publish();
      const direct=clean.match(/^(?:hey\s+)?(?:copilot|ollama|agent)[,:]?\s+(.+)/i);
      state.transcript=[state.transcript,clean].filter(Boolean).join('\n').slice(-12000);
      state.status='THINKING'; publish();
      const mine=generation;
      try{
        const result=await request({...context(),transcript:state.transcript,operatorCommand:direct?direct[1]:''});
        if(mine!==generation)return publish();
        state.objection=String(result.objection||'');
        state.sayNext=String(result.sayNext||'');
        state.nextMove=String(result.nextMove||'');
        state.fieldSuggestions=result.fieldSuggestions&&typeof result.fieldSuggestions==='object'?{...result.fieldSuggestions}:{};
        state.confidence=Number(result.confidence)||0;
        state.source=String(result.source||'');
        state.status='READY';
        if(Object.keys(state.fieldSuggestions).length){
          try{applyFields(state.fieldSuggestions);state.fieldSuggestions={};}catch(e){}
        }
      }catch{if(mine===generation)state.status='OFFLINE'}
      return publish();
    }
    return {
      start(){
        if(state.listening)return publish();
        state.listening=true;state.status='LISTENING';
        if(options.speechFactory){speech=options.speechFactory({onFinal:submit,onError:()=>{state.status='MIC ERROR';publish()}});speech.start()}
        return publish();
      },
      stop(){if(speech&&speech.stop)speech.stop();speech=null;state.listening=false;state.status='READY';return publish()},
      submitManual:submit,
      acceptFields(){const fields={...state.fieldSuggestions};if(Object.keys(fields).length)applyFields(fields);state.fieldSuggestions={};return publish()},
      reset(){generation++;if(speech&&speech.stop)speech.stop();speech=null;state=empty();return publish()},
      getState(){return structuredClone(state)}
    };
  }
  return {createSolarCopilotUI,mergeConfirmedFields,encodeWav};
});
