import {env} from 'cloudflare:workers';
import {getChatGPTUser} from './chatgpt-auth';
import {accountFromRequest,authAction} from './organizer-auth';
import QRCode from 'qrcode';
import {exportsFor,recordPreview} from './exports';
import {rootHTML,checkinHTML} from './templates';
export {rootHTML,checkinHTML};
const COMPANIES=['ULSee','SKYVAULT','Other'];
const DEPARTMENTS=["Administration (ADM)", "Product Center (PDC)", "Product Center - BIM Design (BIM)", "Product Center - Product Design (PRD)", "Product Center - Simulation (SIM)", "Product Center - Document Management (DOM)", "Factory (FAC)", "Financial (FIN)", "Human Resources (HRM)", "Legal (LEG)", "Patent Department (PAT)", "Project Management (PMO)", "Supply Chain (SCM)", "DC & Network Operation (DNO)", "System Architecture (SAR)", "System Development (SDE)"];
const db=()=>{if(!env.DB)throw new Error('Database is unavailable.');return env.DB};
const stamp=()=>new Date().toISOString();
const normal=(v:string)=>v.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en');
const title=(v:string)=>v.trim().replace(/\s+/g,' ').toLocaleLowerCase('en').replace(/(^|[\s'’-])\p{L}/gu,s=>s.toLocaleUpperCase('en'));
const fail=(message:string,status=400)=>{throw Object.assign(new Error(message),{status})};
export const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function setting(key:string,fallback:any){if(key==='departments'){const version=await db().prepare('SELECT value FROM settings WHERE key=?').bind('departments_version').first<any>();if(version?.value!=='20261105.2')return DEPARTMENTS;}const r=await db().prepare('SELECT value FROM settings WHERE key=?').bind(key).first<any>();return r?JSON.parse(r.value):fallback}
async function linkOwner(key:string){
 if(!/^[a-f0-9]{64}$/.test(key))fail('Invalid management link.',403);
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return 'link:'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function authorize(req?:Request){
 const account=req?await accountFromRequest(req):null;
 if(account)return account;
 const user=await getChatGPTUser();if(!user)fail('Sign in to manage meetings.',401);
 let owner=await setting('owner_id',null);
 if(!owner&&(env as any).ALLOW_OWNER_SETUP==='1'){
  await db().prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)').bind('owner_id',JSON.stringify(user!.userId)).run();owner=await setting('owner_id',null);
 }
 if(owner!==user!.userId)fail('Only the meeting organizer can access this workspace.',403);return {...user!,role:'admin',account:false};
}
function text(d:any,k:string,required=false,limit=200){const v=typeof d[k]==='string'?d[k].trim():d[k]===undefined?'':String(d[k]);if(required&&!v)fail(k.replaceAll('_',' ')+' is required.');if(v.length>limit)fail(k+' is too long.');return v}
function meetingInput(d:any,old?:any){
 const v:any={};for(const k of ['subject','meeting_id','date','start','end','location','organizer','chair','contents','remarks'])v[k]=text(d,k,['subject','date','start','end','location','organizer'].includes(k),['contents','remarks'].includes(k)?4000:200);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||Number.isNaN(new Date(v.date+'T00:00:00Z').getTime()))fail('Enter a valid meeting date.');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.end)||v.end<=v.start)fail('End Time must be later than Start Time.');
 v.meeting_type=d.meeting_type===undefined?(old?.meeting_type||'meeting'):text(d,'meeting_type');
 if(!['meeting','training'].includes(v.meeting_type))fail('Select a valid meeting type.');
 v.trainer=d.trainer===undefined?(old?.trainer||''):text(d,'trainer',false,200);
 v.invited=Number(d.invited);if(!Number.isInteger(v.invited)||v.invited<0||v.invited>100000)fail('Invited Attendees must be a whole number from 0 to 100,000.');return v;
}
async function participantInput(d:any,old?:any){
 const first_name=title(text(d,'first_name',true,80)),last_name=title(text(d,'last_name',true,80)),company=text(d,'company',true,100),department=text(d,'department',true,100);
 if(!COMPANIES.includes(company)&&old?.company!==company)fail('Select a company from the list.');
 const depts=await setting('departments',DEPARTMENTS);if(!depts.includes(department)&&old?.department!==department)fail('Select a department from the list.');
 const bytes=new TextEncoder().encode(JSON.stringify([first_name,last_name,company,department].map(normal)));
 const hash=await crypto.subtle.digest('SHA-256',bytes);const identity=[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
 return {first_name,last_name,name:first_name+' '+last_name,company,department,identity};
}
async function getMeeting(id:string,owner?:string){const m=await db().prepare('SELECT * FROM meetings WHERE id=?').bind(id).first<any>();if(!m)fail('Meeting not found.',404);if(owner&&m.owner_id!==owner)fail('Access denied.',403);return m}
async function attendees(mid:string){const r=await db().prepare('SELECT id,first_name,last_name,name,company,department,source,checked_at FROM attendance WHERE meeting_id=? ORDER BY checked_at,id').bind(mid).all<any>();return r.results}
async function add(mid:string,d:any,source:string){
 const p=await participantInput(d),m=await getMeeting(mid),old=await db().prepare('SELECT name,company,department,checked_at FROM attendance WHERE meeting_id=? AND identity=?').bind(mid,p.identity).first<any>();
 if(old)return {duplicate:true,participant:old};if(m.closed&&source==='Offline QR')fail('Check-in is closed. Please contact the organizer.');
 const now=stamp(),id=crypto.randomUUID();
 const result=await db().prepare('INSERT OR IGNORE INTO attendance(id,meeting_id,identity,first_name,last_name,name,company,department,source,checked_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM meetings WHERE id=? AND (closed=0 OR ?=\'Manual\'))').bind(id,mid,p.identity,p.first_name,p.last_name,p.name,p.company,p.department,source,now,mid,source).run();
 if(!result.meta.changes){const duplicate=await db().prepare('SELECT name,company,department,checked_at FROM attendance WHERE meeting_id=? AND identity=?').bind(mid,p.identity).first<any>();if(duplicate)return {duplicate:true,participant:duplicate};fail('Check-in is closed. Please contact the organizer.');}
 return {duplicate:false,id,participant:{name:p.name,company:p.company,department:p.department,checked_at:now}};
}
async function body(req:Request){
 if(req.headers.get('X-Attendance-App')!=='1')fail('Use the application page to submit.',403);
 if(req.headers.get('Origin')&&req.headers.get('Origin')!==new URL(req.url).origin&&req.headers.get('Origin')!=='https://wynnalways.github.io')fail('Invalid request origin.',403);
 const raw=await req.text();if(raw.length>32768)fail('Request is too large.');try{const d=JSON.parse(raw);if(!d||typeof d!=='object'||Array.isArray(d))fail('Invalid request.');return d}catch{fail('Invalid request format.')}
}
export async function handle(req:Request){
 const origin=req.headers.get('Origin');
 const allowed=origin==='https://wynnalways.github.io'||origin===new URL(req.url).origin;
 if(req.method==='OPTIONS')return new Response(null,{status:allowed?204:403,headers:allowed?{'Access-Control-Allow-Origin':origin!,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Attendance-App, X-Meeting-Key, Authorization','Vary':'Origin'}:{}});
 const response=await handleInternal(req);
 if(allowed&&origin){response.headers.set('Access-Control-Allow-Origin',origin);response.headers.set('Access-Control-Expose-Headers','Content-Disposition');response.headers.set('Vary','Origin');}
 return response;
}
async function handleInternal(req:Request){
 try{
 const url=new URL(req.url),path=url.pathname,method=req.method;
 if(path.startsWith('/api/auth/'))return await authAction(req,method==='POST'?await body(req):{});
 if(path==='/api/health')return reply({ok:true,app:'Meeting Attendance Online',version:'1.0'});
 const pub=path.match(/^\/api\/checkin\/([A-Za-z0-9_-]{20,80})$/);
 if(pub){const m=await db().prepare('SELECT id,subject,date,start,end,closed FROM meetings WHERE token=?').bind(pub[1]).first<any>();if(!m)fail('This meeting link is no longer available.',404);if(method==='GET')return reply({...m,companies:COMPANIES,departments:await setting('departments',DEPARTMENTS)});return reply(await add(m.id,await body(req),'Offline QR'))}
 if(!path.startsWith('/api/admin')&&path!=='/api/create')fail('Page not found.',404);
 if(path==='/api/admin/config'&&method==='GET')return reply({base_url:url.origin,companies:COMPANIES,departments:await setting('departments',DEPARTMENTS)});
 if(path==='/api/create'&&method==='POST')return await createMeeting(req,await authorize(req));
 let user:any;
 try{user=await authorize(req)}catch(e:any){if(path==='/api/admin/meetings'&&method==='GET'&&e.status===401)return reply([]);throw e}
 const owner=user.userId;
 if(path==='/api/admin/claim'&&method==='POST'){
  const data=await body(req),id=text(data,'meeting_id',true),key=text(data,'key',true,64),m=await getMeeting(id);
  if(m.owner_id!==await linkOwner(key))fail('This management link cannot be linked to your account.',403);
  await db().prepare('UPDATE meetings SET owner_id=? WHERE id=? AND owner_id=?').bind(owner,id,m.owner_id).run();return reply({ok:true,id});
 }
 if(path==='/api/admin/status')return reply({initialized:true,user:user.displayName});
 if(path==='/api/admin/config'){
  if(user.role!=='admin')fail('Department settings belong to the site owner.',403);
  const d=await body(req);if(!Array.isArray(d.departments)||!d.departments.length||d.departments.length>100)fail('Provide 1 to 100 departments.');
  const list=d.departments.map((v:any)=>text({value:v},'value',true,100));if(new Set(list.map(normal)).size!==list.length)fail('Department names must be unique.');
  await db().prepare('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)').bind('departments',JSON.stringify(list)).run();
  return reply({companies:COMPANIES,departments:list});
 }
 if(path==='/api/admin/meetings'){
  if(method==='GET'){const sql='SELECT m.*,(SELECT COUNT(*) FROM attendance a WHERE a.meeting_id=m.id) AS count FROM meetings m'+(user.role==='admin'?'':' WHERE m.owner_id=?')+' ORDER BY created DESC';const query=db().prepare(sql);const r=await (user.role==='admin'?query:query.bind(owner)).all();return reply(r.results)}
  const d=meetingInput(await body(req)),id='MTG-'+d.date.slice(0,4)+'-'+crypto.randomUUID().slice(0,8).toUpperCase(),token=crypto.randomUUID().replace(/-/g,'')+crypto.randomUUID().replace(/-/g,'');
  await db().prepare('INSERT INTO meetings(id,meeting_id,owner_id,token,subject,date,start,end,location,organizer,chair,contents,invited,remarks,closed,created,meeting_type,trainer) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,d.meeting_id,owner,token,d.subject,d.date,d.start,d.end,d.location,d.organizer,d.chair,d.contents,d.invited,d.remarks,0,stamp(),d.meeting_type,d.trainer).run();return reply({id},201)
 }
 const mt=path.match(/^\/api\/admin\/meetings\/([A-Za-z0-9-]+)(?:\/(close|manual|delete|qr|xlsx|pdf|docx|record|participants)(?:\/([a-f0-9-]+)(?:\/(delete))?)?)?$/);
 if(mt){const [,mid,action,pid,remove]=mt;let m=await getMeeting(mid,user.role==='admin'?undefined:owner);
  if(!action){if(method==='POST'){const d=meetingInput(await body(req),m);await db().prepare('UPDATE meetings SET meeting_id=?,subject=?,date=?,start=?,end=?,location=?,organizer=?,chair=?,contents=?,invited=?,remarks=?,meeting_type=?,trainer=? WHERE id=? AND owner_id=?').bind(d.meeting_id,d.subject,d.date,d.start,d.end,d.location,d.organizer,d.chair,d.contents,d.invited,d.remarks,d.meeting_type,d.trainer,mid,m.owner_id).run();m=await getMeeting(mid,user.role==='admin'?undefined:owner)}return reply({...m,attendance:await attendees(mid),checkin_url:url.origin+'/checkin/'+m.token})}
  if(action==='close'&&method==='POST'){const d=await body(req);if(typeof d.closed!=='boolean')fail('Invalid check-in status.');await db().prepare('UPDATE meetings SET closed=? WHERE id=?').bind(d.closed?1:0,mid).run();return reply({ok:true})}
  if(action==='manual'&&method==='POST')return reply(await add(mid,await body(req),'Manual'));
  if(action==='delete'&&method==='POST'){if((await body(req)).confirm!==true)fail('Confirm meeting deletion.');await db().batch([db().prepare('DELETE FROM attendance WHERE meeting_id=?').bind(mid),db().prepare('DELETE FROM meetings WHERE id=?').bind(mid)]);return reply({ok:true})}
  if(action==='participants'&&pid&&method==='POST'){
   const old=await db().prepare('SELECT * FROM attendance WHERE meeting_id=? AND id=?').bind(mid,pid).first<any>();if(!old)fail('Participant not found.',404);const d=await body(req);
   if(remove){if(d.confirm!==true)fail('Confirm participant removal.');await db().prepare('DELETE FROM attendance WHERE meeting_id=? AND id=?').bind(mid,pid).run();return reply({ok:true})}
   const p=await participantInput(d,old);const duplicate=await db().prepare('SELECT id FROM attendance WHERE meeting_id=? AND identity=? AND id<>?').bind(mid,p.identity,pid).first();if(duplicate)fail('This participant is already on the attendance list.');
   await db().prepare('UPDATE attendance SET first_name=?,last_name=?,name=?,company=?,department=?,identity=? WHERE meeting_id=? AND id=?').bind(p.first_name,p.last_name,p.name,p.company,p.department,p.identity,mid,pid).run();return reply({ok:true})
  }
  if(action==='qr'&&method==='GET'){const frontend=url.searchParams.get('frontend');const target=frontend==='https://wynnalways.github.io/meeting-attendance/'?frontend+'checkin.html?meeting='+m.token:url.origin+'/checkin/'+m.token;const svg=await QRCode.toString(target,{type:'svg',margin:3,errorCorrectionLevel:'M'});return new Response(svg,{headers:{'Content-Type':'image/svg+xml','Cache-Control':'no-store'}})}
  if(['xlsx','pdf','docx','record'].includes(action)&&method==='GET'){
   const rows=await attendees(mid);if(action==='record')return new Response(recordPreview(m,rows),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
   const result=await exportsFor(action,m,rows);return new Response(new Uint8Array(result.bytes),{headers:{'Content-Type':result.mime,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(result.filename),'Cache-Control':'no-store'}})
  }
 }
 fail('Page not found.',404);
 }catch(e:any){if(!e.status)console.error(e.name,e.message);return reply({error:e.status?e.message:'Unable to complete the request. Please try again.'},e.status||500)}
}

async function createMeeting(req:Request,user:any){
 const d=meetingInput(await body(req)),owner=user.userId;
 const id='MTG-'+d.date.slice(0,4)+'-'+crypto.randomUUID().slice(0,8).toUpperCase(),token=crypto.randomUUID().replace(/-/g,'')+crypto.randomUUID().replace(/-/g,'');
 await db().prepare('INSERT INTO meetings(id,meeting_id,owner_id,token,subject,date,start,end,location,organizer,chair,contents,invited,remarks,closed,created,meeting_type,trainer) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,d.meeting_id,owner,token,d.subject,d.date,d.start,d.end,d.location,d.organizer,d.chair,d.contents,d.invited,d.remarks,0,stamp(),d.meeting_type,d.trainer).run();
 return reply({id},201);
}
