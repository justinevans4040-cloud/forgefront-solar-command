(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.SolarOperatorRuntime=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const REP_PROFILE_KEY='dceSolarRepProfileV1';
  const SUNROOF_URL='https://sunroof.withgoogle.com/';
  function meaningfulLeadIdentity(state){
    const lead=state&&state.lead?state.lead:{};
    return Boolean(String(lead.name||lead.firstName||lead.phone||lead.email||lead.address||'').trim());
  }
  function createAutosaveController({save,debounceMs=850,hasMeaningfulIdentity=meaningfulLeadIdentity,onStatus}={}){
    if(typeof save!=='function')throw new TypeError('save function required');
    let timer=null,latestState=null,dirty=false,inFlight=null,queued=false,status='AUTO-SAVE READY',hydrating=false;
    const setStatus=s=>{status=s;if(typeof onStatus==='function')onStatus(s)};
    const clearTimer=()=>{if(timer){clearTimeout(timer);timer=null}};
    async function runSave(){
      clearTimer();
      if(hydrating||!dirty||!latestState||!hasMeaningfulIdentity(latestState)){
        if(!dirty||!hasMeaningfulIdentity(latestState))setStatus('AUTO-SAVE READY');
        return null;
      }
      if(inFlight){queued=true;return inFlight}
      const snapshot=latestState;setStatus('SAVING');
      inFlight=(async()=>{
        try{
          const result=await save(snapshot);
          if(latestState===snapshot){dirty=false;setStatus('SAVED')}else{dirty=true;setStatus('UNSAVED');queued=true}
          return result;
        }catch(err){dirty=true;setStatus('SAVE ERROR');throw err}
        finally{inFlight=null;if(queued){queued=false;if(dirty&&latestState&&hasMeaningfulIdentity(latestState))schedule()}}
      })();
      return inFlight;
    }
    function schedule(){clearTimer();if(hydrating||!dirty||!latestState||!hasMeaningfulIdentity(latestState))return;timer=setTimeout(()=>{runSave().catch(()=>{})},debounceMs)}
    function markDirty(state){latestState=state;if(hydrating)return;if(!hasMeaningfulIdentity(state)){dirty=false;setStatus('AUTO-SAVE READY');clearTimer();return}dirty=true;setStatus('UNSAVED');schedule()}
    async function flush(state){if(state!==undefined){latestState=state;if(hasMeaningfulIdentity(state))dirty=true}return runSave()}
    function beginHydration(){hydrating=true;clearTimer()}
    function endHydration(){hydrating=false}
    function getStatus(){return status}
    function isDirty(){return dirty}
    function cancel(){clearTimer();dirty=false;latestState=null;setStatus('AUTO-SAVE READY')}
    return {markDirty,flush,beginHydration,endHydration,status:getStatus,isDirty,cancel};
  }
  function pickRepProfile(source={}){return{repName:String(source.repName||'').trim(),repId:String(source.repId||'').trim(),approvedCompany:String(source.approvedCompany||source.companyIdentity||'').trim(),identityConfirmed:Boolean(source.identityConfirmed??source.companyIdentityApproved)}}
  function serializeRepProfile(source={}){
    const p=pickRepProfile(source);
    return{
      repName:p.repName,
      repId:p.repId,
      companyIdentity:p.approvedCompany,
      companyIdentityApproved:p.identityConfirmed,
      approvedCompany:p.approvedCompany,
      identityConfirmed:p.identityConfirmed
    };
  }
  function loadRepProfile(storage){
    const store=storage||(typeof localStorage!=='undefined'?localStorage:null);
    if(!store)return serializeRepProfile({});
    try{return serializeRepProfile(JSON.parse(store.getItem(REP_PROFILE_KEY)||'{}'));}catch{return serializeRepProfile({})}
  }
  function saveRepProfile(source={},storage){
    const store=storage||(typeof localStorage!=='undefined'?localStorage:null);
    const profile=serializeRepProfile(source);
    if(store){
      try{store.setItem(REP_PROFILE_KEY,JSON.stringify(profile));}catch{}
    }
    return profile;
  }
  function createCallTimer(nowFn=()=>Date.now()){
    let startedAt=null,accumulated=0,running=false;
    return {start(){if(!running){startedAt=Number(nowFn());running=true}},stop(){if(running){accumulated+=Math.max(0,Number(nowFn())-startedAt);startedAt=null;running=false}},reset(){startedAt=null;accumulated=0;running=false},elapsedMs(){return accumulated+(running?Math.max(0,Number(nowFn())-startedAt):0)},isRunning(){return running}};
  }
  function buildBillRequestText(state={}){const lead=state.lead||{};const first=String(lead.firstName||lead.name||'').trim().split(/\s+/)[0]||'';const prefix=first?`${first}, when`:'When';return `${prefix} you have a moment, please reply with screenshots of your electric bill so we can prepare the savings review.`}
  function pushLine(lines,label,value){const text=String(value??'').trim();if(text)lines.push(`${label}: ${text}`)}
  function buildAppointmentSummary(state={}){const lead=state.lead||{},appt=state.appointment||{};const complete=Boolean(String(appt.type||'').trim()&&String(appt.date||'').trim()&&String(appt.time||'').trim());const lines=[`Status: ${complete?'APPOINTMENT DETAILS COMPLETE':'INCOMPLETE APPOINTMENT'}`];pushLine(lines,'Homeowner',lead.name||lead.firstName);pushLine(lines,'Phone',lead.phone);pushLine(lines,'Email',lead.email);pushLine(lines,'Utility',lead.utility);pushLine(lines,'Highest bill',lead.highestBill??state.highestBill);pushLine(lines,'Average bill',lead.averageBill??state.averageBill);pushLine(lines,'Roof / sun notes',state.roofSunNotes||lead.roofSunNotes||lead.roofConcern||lead.shadeNotes);pushLine(lines,'Format',appt.type);pushLine(lines,'Date',appt.date);pushLine(lines,'Time',appt.time);pushLine(lines,'Bill status',state.billStatus);pushLine(lines,'Verification',state.verificationStatus);const issues=Array.isArray(state.openIssues)?state.openIssues.filter(Boolean).join('; '):state.openIssues;pushLine(lines,'Open issues',issues);pushLine(lines,'Closer notes',state.closerNotes||state.notes||lead.notes);return lines.join('\n')}
  function getSunroofAction(state={}){const lead=state.lead||{};const address=String(lead.address||state.address||'').trim();return{enabled:Boolean(address),address,url:SUNROOF_URL}}
  function appointmentLatch(fields={}){
    const missing=[];
    if(!String(fields.appointmentType||'').trim()) missing.push('type');
    if(!String(fields.appointmentDate||'').trim()) missing.push('date');
    if(!String(fields.appointmentTime||'').trim()) missing.push('time');
    const bill=fields.billReceived;
    const billSet=bill===true||bill===false||bill==='true'||bill==='false';
    if(!billSet) missing.push('bill');
    return {ok:missing.length===0, missing};
  }
  function buildCloserPacket({lead={},session={},copilot={},rep={}}={}){
    const latch=appointmentLatch(lead);
    const bill=lead.billReceived===true||lead.billReceived==='true'?'Received':(lead.billReceived===false||lead.billReceived==='false'?'Needed':'—');
    const lines=[
      'SOLAR CLOSER PACKET',
      `Rep: ${rep.repName||lead.repName||''}`.trim(),
      `Company: ${rep.companyIdentity||lead.companyIdentity||''}`.trim(),
      `Homeowner: ${lead.leadName||''}`,
      `Phone: ${lead.phone||''}`,
      `Email: ${lead.email||''}`,
      `Address: ${lead.address||''}`,
      `Utility: ${lead.utility||''}`,
      `Highest bill: ${lead.highestBill||''}`,
      `Average bill: ${lead.averageBill||''}`,
      `Sun/shade: ${lead.sunExposure||''}`,
      `Future load: ${lead.futureLoad||''}`,
      `Roof: ${lead.roofAgeYears||''} ${lead.roofConcern||''}`.trim(),
      `Stage: ${session.stage||''}`,
      `Objection path: ${session.branch||copilot.objection||'none'}`,
      `Say next / last line: ${copilot.sayNext||''}`,
      `Next move: ${copilot.nextMove||''}`,
      `Appointment: ${lead.appointmentType||''} ${lead.appointmentDate||''} ${lead.appointmentTime||''}`.trim(),
      `Bill: ${bill}`,
      `Verification: ${lead.verificationStatus||''}`,
      `Latch: ${latch.ok?'READY':'MISSING '+latch.missing.join(', ')}`,
      `Unresolved: ${(session.unresolved||[]).join(', ')||'none'}`,
      'Notes:',
      String(lead.notes||'').trim()||'(none)'
    ];
    return lines.join('\n');
  }
  const SCOREBOARD_KEY='dceSolarObjectionScoreboardV1';
  function loadScoreboard(storage){
    const store=storage||(typeof localStorage!=='undefined'?localStorage:null);
    if(!store) return {rows:[]};
    try{
      const raw=JSON.parse(store.getItem(SCOREBOARD_KEY)||'{}');
      return {rows:Array.isArray(raw.rows)?raw.rows:[]};
    }catch{return {rows:[]}}
  }
  function saveScoreboard(board,storage){
    const store=storage||(typeof localStorage!=='undefined'?localStorage:null);
    const clean={rows:Array.isArray(board?.rows)?board.rows.slice(-200):[]};
    if(store){try{store.setItem(SCOREBOARD_KEY,JSON.stringify(clean));}catch{}}
    return clean;
  }
  function recordCallOutcome({objection='',branch='',outcome='callback',stage=''}={},storage){
    const key=String(objection||branch||'general').trim().toLowerCase()||'general';
    const normalized=String(outcome||'').toLowerCase();
    const allowed=normalized==='booked'||normalized==='callback'||normalized==='dead'?normalized:'callback';
    const board=loadScoreboard(storage);
    board.rows.push({key,objection:key,branch:String(branch||''),outcome:allowed,stage:String(stage||''),at:new Date().toISOString()});
    return saveScoreboard(board,storage);
  }
  function rankScoreboard(board){
    const tallies={};
    for(const row of (board?.rows||[])){
      const key=String(row.objection||row.key||'general');
      if(!tallies[key]) tallies[key]={objection:key,booked:0,callback:0,dead:0,total:0};
      const o=String(row.outcome||'');
      if(o==='booked') tallies[key].booked+=1;
      else if(o==='dead') tallies[key].dead+=1;
      else tallies[key].callback+=1;
      tallies[key].total+=1;
    }
    return Object.values(tallies).map(t=>({
      ...t,
      bookRate:t.total?t.booked/t.total:0
    })).sort((a,b)=>b.bookRate-a.bookRate||b.booked-a.booked||b.total-a.total);
  }
  return{REP_PROFILE_KEY,SCOREBOARD_KEY,SUNROOF_URL,meaningfulLeadIdentity,createAutosaveController,pickRepProfile,serializeRepProfile,loadRepProfile,saveRepProfile,createCallTimer,buildBillRequestText,buildAppointmentSummary,getSunroofAction,appointmentLatch,buildCloserPacket,loadScoreboard,saveScoreboard,recordCallOutcome,rankScoreboard};
});
