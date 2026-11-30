import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
const root=path.resolve(process.argv[2]);
const sqlite=new DatabaseSync(':memory:');
for(const file of (await fs.readdir(path.join(root,'drizzle'))).filter(f=>f.endsWith('.sql')).sort())sqlite.exec(await fs.readFile(path.join(root,'drizzle',file),'utf8'));
const DB={prepare(sql){let values=[];return {bind(...v){values=v;return this},async first(){return sqlite.prepare(sql).get(...values)||null},async all(){return {results:sqlite.prepare(sql).all(...values)}},async run(){return {meta:sqlite.prepare(sql).run(...values)}}}},async batch(statements){return Promise.all(statements.map(s=>s.run()))}};
globalThis.__attendanceTestDB=DB;
let source=await fs.readFile(path.join(root,'app/service.ts'),'utf8');
source=source.replace("import {env} from 'cloudflare:workers';","const env={DB:globalThis.__attendanceTestDB};")
 .replace("import {getChatGPTUser} from './chatgpt-auth';","const getChatGPTUser=async()=>null;")
 .replace("import QRCode from 'qrcode';","const QRCode={toString:async value=>'<svg>'+value+'</svg>'};")
 .replace("import {exportsFor,recordPreview} from './exports';","const exportsFor=async()=>({bytes:new Uint8Array([1]),mime:'application/octet-stream',filename:'test.docx'}),recordPreview=()=>'';")
 .replace("import {rootHTML,checkinHTML} from './templates';","const rootHTML='',checkinHTML='';");
const {handle}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const origin='https://wynn-meeting-attendance.cometantelope1.chatgpt.site';
async function request(endpoint,{key,data,method,originHeader='https://wynnalways.github.io'}={}){
 return handle(new Request(origin+endpoint,{method:method||(data?'POST':'GET'),headers:{'X-Attendance-App':'1','Origin':originHeader,...(key?{'X-Meeting-Key':key}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}));
}
const input={subject:'Access isolation test',meeting_id:'111',date:'2026-11-30',start:'15:00',end:'16:00',location:'Test Room',organizer:'Test Organizer',chair:'Chair',contents:'Topic',invited:2,meeting_type:'training',trainer:'Trainer'};
const a=await (await request('/api/create',{data:input})).json();
const b=await (await request('/api/create',{data:{...input,subject:'Second meeting'}})).json();
assert.match(a.management_key,/^[a-f0-9]{64}$/);assert.notEqual(a.management_key,b.management_key);
assert.deepEqual(await (await request('/api/admin/meetings')).json(),[]);
const list=await (await request('/api/admin/meetings',{key:a.management_key})).json();assert.equal(list.length,1);assert.equal(list[0].id,a.id);
const detail=await (await request('/api/admin/meetings/'+a.id,{key:a.management_key})).json();assert.notEqual(detail.owner_id,'link:'+a.management_key);
for(const endpoint of ['', '/manual','/close','/delete','/docx','/xlsx','/qr','/record']){
 assert.equal((await request('/api/admin/meetings/'+a.id+endpoint,{key:b.management_key,...(['/manual','/close','/delete'].includes(endpoint)?{data:{confirm:true,closed:true}}:{})})).status,403,endpoint+' must reject other meeting key');
 assert.equal((await request('/api/admin/meetings/'+a.id+endpoint)).status,401,endpoint+' must reject anonymous');
}
const participant={first_name:'timmy',last_name:'li',company:'ULSee',department:'System Architecture (SAR)'};
let result=await (await request('/api/checkin/'+detail.token,{data:participant})).json();assert.equal(result.duplicate,false);assert.equal(result.participant.name,'Timmy Li');
result=await (await request('/api/checkin/'+detail.token,{data:participant})).json();assert.equal(result.duplicate,true);
assert.equal((await request('/api/admin/meetings/'+a.id+'/close',{key:a.management_key,data:{closed:true}})).status,200);
assert.equal((await request('/api/checkin/'+detail.token,{data:{...participant,first_name:'Other'}})).status,400);
assert.equal((await request('/api/admin/meetings/'+a.id+'/manual',{key:a.management_key,data:{...participant,first_name:'Manual'}})).status,200);
assert.equal((await request('/api/admin/meetings/'+a.id+'/docx',{key:a.management_key})).status,200);
const qr=await request('/api/admin/meetings/'+a.id+'/qr?frontend='+encodeURIComponent('https://wynnalways.github.io/meeting-attendance/'),{key:a.management_key});assert.match(await qr.text(),/github.io\/meeting-attendance\/checkin.html\?meeting=/);
assert.equal((await request('/api/admin/config',{key:a.management_key,data:{departments:['Anything']}})).status,403);
assert.equal((await request('/api/create',{data:input,originHeader:'https://untrusted.example'})).status,403);
const preflight=await request('/api/create',{method:'OPTIONS'});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),'https://wynnalways.github.io');
console.log('PASS: anonymous creation, unique hashed keys, meeting isolation, private exports, check-in, deduplication, closure, manual additions, public QR target, restricted config, CORS.');
sqlite.close();
