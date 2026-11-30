import {env} from 'cloudflare:workers';

const db=()=>env.DB;
const now=()=>Date.now();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
const random=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const error=(message:string,status=400):never=>{throw Object.assign(new Error(message),{status})};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export const digest=async(value:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
const field=(data:any,name:string,max=200)=>{const v=typeof data[name]==='string'?data[name].trim():'';if(!v||v.length>max)error('Enter a valid '+name.replaceAll('_',' ')+'.');return v};
const loginName=(value:string)=>{const name=value.trim().toLowerCase();if(!/^[a-z0-9][a-z0-9._@+\-]{2,99}$/.test(name))error('Use 3–100 letters, numbers, dots, or an email address for your login name.');return name};
function password(data:any){const value=data.password;if(typeof value!=='string'||value.length<12||value.length>128)error('Use a password of 12–128 characters.');return value}
async function passwordHash(value:string,salt:string){
 const pepper=(env as any).AUTH_PASSWORD_PEPPER;if(!pepper)error('Account service is not configured. Please contact the administrator.',503);
 const hmac=await crypto.subtle.importKey('raw',new TextEncoder().encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const prehash=await crypto.subtle.sign('HMAC',hmac,new TextEncoder().encode(value));
 const key=await crypto.subtle.importKey('raw',prehash,'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:100000},key,256));
}
function equal(a:string,b:string){let difference=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)difference|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return difference===0}
async function limit(req:Request,kind:string,name:string,maximum:number,windowMs:number){
 const bucket=Math.floor(now()/windowMs),ip=req.headers.get('CF-Connecting-IP')||'unknown';
 const key=kind+':'+await digest(ip+':'+name)+':'+bucket;
 const r=await db().prepare('INSERT INTO auth_limits(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,now()+windowMs*2).first<any>();
 if(r.count>maximum)error('Too many attempts. Please try again later.',429);
}
const publicUser=(u:any)=>({id:u.id,username:u.username,full_name:u.full_name,company:u.company,department:u.department,status:u.status,role:u.role});
async function newSession(user:any){
 const token=random(),expires=now()+12*60*60*1000;
 await db().prepare('INSERT INTO organizer_sessions(token_hash,user_id,expires,created) VALUES(?,?,?,?)').bind(await digest(token),user.id,expires,now()).run();
 return {token,expires,user:publicUser(user)};
}
export async function accountFromRequest(req:Request){
 const header=req.headers.get('Authorization')||'';if(!header)return null;
 if(!/^Bearer [a-f0-9]{64}$/.test(header))error('Please sign in again.',401);
 const user=await db().prepare('SELECT a.* FROM organizer_sessions s JOIN organizer_accounts a ON a.id=s.user_id WHERE s.token_hash=? AND s.expires>?').bind(await digest(header.slice(7)),now()).first<any>();
 if(!user)error('Your session has expired. Please sign in again.',401);
 if(user.status!=='approved')error(user.status==='pending'?'Your account is waiting for administrator approval.':'Your account is not approved. Please contact the administrator.',403);
 return {...publicUser(user),userId:'account:'+user.id,displayName:user.full_name,account:true};
}
export function requireAdmin(user:any){if(user?.role!=='admin')error('Administrator access is required.',403)}
export async function authAction(req:Request,data:any={}){
 const path=new URL(req.url).pathname,method=req.method;
 if(path==='/api/auth/info'&&method==='GET'){
  const admin=await db().prepare("SELECT id FROM organizer_accounts WHERE role='admin' LIMIT 1").first();
  return json({registration_open:true,setup_available:!admin,login_required:true});
 }
 if(path==='/api/auth/setup'&&method==='POST'){
  const configured=(env as any).ORGANIZER_SETUP_TOKEN;
  if(!configured||typeof data.setup_token!=='string'||!equal(data.setup_token,configured))error('This administrator setup link is invalid.',403);
  if(await db().prepare("SELECT id FROM organizer_accounts WHERE role='admin' LIMIT 1").first())error('Administrator setup has already been completed. Please sign in.',409);
  const salt=random(),hash=await passwordHash(password(data),salt),id=crypto.randomUUID();
  const result=await db().prepare("INSERT OR IGNORE INTO organizer_accounts(id,username,full_name,company,department,reason,password_hash,password_salt,status,role,created,updated) SELECT ?,'wynn','Wynn Liu','ULSee','Document Management (DOM)','Site administrator',?,?,'approved','admin',?,? WHERE NOT EXISTS(SELECT 1 FROM organizer_accounts WHERE role='admin')").bind(id,hash,salt,now(),now()).run();
  if(!result.meta.changes)error('Administrator setup has already been completed.',409);
  const user=await db().prepare('SELECT * FROM organizer_accounts WHERE id=?').bind(id).first();
  return json(await newSession(user),201);
 }
 if(path==='/api/auth/register'&&method==='POST'){
  await limit(req,'register','',6,60*60*1000);
  const username=loginName(field(data,'username',100));if(username==='wynn')error('This login name is reserved for the administrator.');
  const name=field(data,'full_name',120),company=field(data,'company',100),department=field(data,'department',100),reason=field(data,'reason',1000);
  const salt=random(),hash=await passwordHash(password(data),salt),id=crypto.randomUUID();
  const result=await db().prepare("INSERT OR IGNORE INTO organizer_accounts(id,username,full_name,company,department,reason,password_hash,password_salt,status,role,created,updated) VALUES(?,?,?,?,?,?,?,?,'pending','organizer',?,?)").bind(id,username,name,company,department,reason,hash,salt,now(),now()).run();
  if(!result.meta.changes)error('This login name is already registered. Please sign in or contact the administrator.',409);
  return json({status:'pending',message:'Application submitted. Please contact Wynn for approval before signing in.'},201);
 }
 if(path==='/api/auth/login'&&method==='POST'){
  const username=loginName(field(data,'username',100));await limit(req,'login',username,8,15*60*1000);
  const user=await db().prepare('SELECT * FROM organizer_accounts WHERE username=?').bind(username).first<any>();
  const supplied=typeof data.password==='string'&&data.password.length<=128?data.password:'';
  const hash=await passwordHash(supplied,user?.password_salt||'invalid-account-salt');
  if(!user||!equal(hash,user.password_hash))error('Incorrect login name or password.',401);
  if(user.status!=='approved')error(user.status==='pending'?'Your application is pending. Please contact Wynn for approval.':'Your account is not approved. Please contact the administrator.',403);
  return json(await newSession(user));
 }
 const user=await accountFromRequest(req);if(!user)error('Please sign in to continue.',401);
 if(path==='/api/auth/me'&&method==='GET')return json({user});
 if(path==='/api/auth/logout'&&method==='POST'){
  await db().prepare('DELETE FROM organizer_sessions WHERE token_hash=?').bind(await digest((req.headers.get('Authorization')||'').slice(7))).run();return json({ok:true});
 }
 if(path==='/api/auth/password'&&method==='POST'){
  await limit(req,'password',user.id,5,15*60*1000);
  const account=await db().prepare('SELECT * FROM organizer_accounts WHERE id=?').bind(user.id).first<any>();
  if(typeof data.current_password!=='string'||data.current_password.length>128||!equal(await passwordHash(data.current_password,account.password_salt),account.password_hash))error('Your current password is incorrect.',401);
  const salt=random(),hash=await passwordHash(password(data),salt);
  await db().batch([db().prepare('UPDATE organizer_accounts SET password_hash=?,password_salt=?,updated=? WHERE id=?').bind(hash,salt,now(),user.id),db().prepare('DELETE FROM organizer_sessions WHERE user_id=?').bind(user.id)]);
  return json({ok:true,message:'Password updated. Sign in again with your new password.'});
 }
 if(path==='/api/auth/users'&&method==='GET'){
  requireAdmin(user);const result=await db().prepare('SELECT id,username,full_name,company,department,reason,status,role,created,updated FROM organizer_accounts ORDER BY CASE WHEN status=\'pending\' THEN 0 ELSE 1 END,created DESC').all();return json(result.results);
 }
 const action=path.match(/^\/api\/auth\/users\/([a-f0-9-]+)\/(approve|reject|disable)$/);
 if(action&&method==='POST'){
  requireAdmin(user);const [,id,operation]=action;
  const target=await db().prepare('SELECT id,role FROM organizer_accounts WHERE id=?').bind(id).first<any>();
  if(!target)error('Account not found.',404);if(target.role==='admin')error('The administrator account cannot be disabled or reassigned.',403);
  const status=operation==='approve'?'approved':operation==='reject'?'rejected':'disabled';
  await db().batch([db().prepare('UPDATE organizer_accounts SET status=?,updated=? WHERE id=? AND role=\'organizer\'').bind(status,now(),id),db().prepare('DELETE FROM organizer_sessions WHERE user_id=?').bind(id)]);
  return json({ok:true,status});
 }
 error('Page not found.',404);
}
