'use strict';
const fs=require('node:fs');
const file=process.argv[2];
const db=JSON.parse(fs.readFileSync(file,'utf8'));
const before=Object.keys(db.tokens||{}).length;
for(const [token,record] of Object.entries(db.tokens||{})){
 const generated=record&&record.name==='Stakeholder'&&record.email===''&&record.role==='Stakeholder'&&record.access===''&&Array.isArray(record.projectIds)&&record.projectIds.length===0&&String(record.createdAt||'')>='2026-08-21T19:45:00.000Z';
 if(generated)delete db.tokens[token];
}
const after=Object.keys(db.tokens||{}).length;
fs.copyFileSync(file,file+'.pre-test-cleanup');
fs.writeFileSync(file+'.tmp',JSON.stringify(db,null,2));fs.renameSync(file+'.tmp',file);
console.log(JSON.stringify({before,after,removed:before-after}));
