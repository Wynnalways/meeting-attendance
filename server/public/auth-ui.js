(() => {
 const tokenKey='attendance-organizer-session-v1';
 let token='';try{token=localStorage.getItem(tokenKey)||''}catch{}
 let user=null,onChange=async()=>{};
 const $=s=>document.querySelector(s);
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const setupKey=new URLSearchParams(location.hash.slice(1)).get('setup')||'';
 const headers=()=>({'Content-Type':'application/json','X-Attendance-App':'1',...(token?{Authorization:'Bearer '+token}:{})});
 async function call(path,data){const r=await fetch(path,{method:data===undefined?'GET':'POST',headers:headers(),body:data===undefined?undefined:JSON.stringify(data)});let value;try{value=await r.json()}catch{throw Error('The account service could not be reached. Please try again.')}if(!r.ok)throw Object.assign(Error(value.error||'Request failed.'),{status:r.status});return value}
 function persist(value){token=value;try{if(value)localStorage.setItem(tokenKey,value);else localStorage.removeItem(tokenKey)}catch{}}
 function message(text,success=false){$('#authMessage').textContent=text;$('#authMessage').classList.toggle('success-message',success)}
 function view(name){for(const id of ['login','register','setup'])$('#'+id+'Form').hidden=id!==name;$('#authTabs').hidden=name==='setup';document.querySelectorAll('[data-auth-view]').forEach(b=>b.classList.toggle('active',b.dataset.authView===name));message('')}
 async function display(){
  $('#authShell').hidden=!!user;$('#workspaceShell').hidden=!user;$('#appRail').hidden=!user;$('#logoutButton').hidden=!user;$('#approvalsButton').hidden=user?.role!=='admin';$('#settings').hidden=user?.role!=='admin';
  $('#workspaceLabel').textContent=user?(user.role==='admin'?'Administrator · ':'Organizer · ')+user.full_name:'Organizer workspace';
  $('#meetingListTitle').textContent=user?.role==='admin'?'All meetings':'Your meetings';
  await onChange(user);
  if(user?.role==='admin')await pendingCount().catch(()=>{});
 }
 async function accept(result){persist(result.token);user=result.user;for(const form of ['loginForm','registerForm','setupForm'])$('#'+form).reset();if(setupKey)history.replaceState(null,'',location.pathname);await display()}
 async function logout(){try{if(token)await call('/api/auth/logout',{})}catch{}persist('');user=null;$('#accountDialog').close();view('login');await display()}
 async function pendingCount(){const users=await call('/api/auth/users');const count=users.filter(u=>u.status==='pending').length;$('#pendingBadge').textContent=String(count);$('#pendingBadge').hidden=!count;return users}
 async function requests(){
  $('#approvalsError').textContent='';const users=await pendingCount();
  $('#accountRequests').innerHTML=users.map(u=>`<article class="account-request"><h3>${escape(u.full_name)} <span class="badge ${u.status==='approved'?'open':''}">${escape(u.status)}</span></h3><p class="muted">${escape(u.username==='wynn'?'Wynn':u.username)} · ${escape(u.company)} · ${escape(u.department)}</p><p>${escape(u.reason)}</p>${u.role==='admin'?'<span class="muted">Site administrator</span>':`<div class="actions">${u.status!=='approved'?`<button type="button" data-user="${u.id}" data-action="approve">Approve</button>`:''}${u.status==='pending'?`<button type="button" class="secondary" data-user="${u.id}" data-action="reject">Decline</button>`:''}${u.status==='approved'?`<button type="button" class="danger" data-user="${u.id}" data-action="disable">Disable Access</button>`:''}</div>`}</article>`).join('')||'<p class="empty">No applications yet.</p>';
  $('#accountRequests').querySelectorAll('[data-action]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{await call('/api/auth/users/'+button.dataset.user+'/'+button.dataset.action,{});await requests()}catch(e){$('#approvalsError').textContent=e.message;button.disabled=false}});
 }
 document.querySelectorAll('[data-auth-view]').forEach(button=>button.onclick=()=>view(button.dataset.authView));
 $('#loginForm').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;message('');try{await accept(await call('/api/auth/login',Object.fromEntries(new FormData(e.target))))}catch(error){message(error.message)}finally{button.disabled=false}};
 $('#registerForm').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;message('');try{const result=await call('/api/auth/register',Object.fromEntries(new FormData(e.target)));e.target.reset();view('login');message(result.message,true)}catch(error){message(error.message)}finally{button.disabled=false}};
 $('#setupForm').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;message('');try{const data=Object.fromEntries(new FormData(e.target));if(data.password!==data.confirm_password)throw Error('Your passwords do not match.');await accept(await call('/api/auth/setup',{password:data.password,setup_token:setupKey}))}catch(error){message(error.message)}finally{button.disabled=false}};
 $('#logoutButton').onclick=logout;
 $('#meetingsNav').onclick=()=>$('#meetingListTitle').scrollIntoView({behavior:'smooth',block:'start'});
 $('#approvalsButton').onclick=async()=>{$('#approvalsDialog').showModal();try{await requests()}catch(e){$('#approvalsError').textContent=e.message}};
 $('#accountButton').onclick=()=>{$('#passwordForm').reset();$('#passwordError').textContent='';$('#accountDescription').textContent=user.full_name+' · '+(user.username==='wynn'?'Wynn':user.username);$('#accountDialog').showModal()};
 $('#passwordForm').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;$('#passwordError').textContent='';try{await call('/api/auth/password',Object.fromEntries(new FormData(e.target)));e.target.reset();await logout();message('Password updated. Sign in with your new password.',true)}catch(error){$('#passwordError').textContent=error.message}finally{button.disabled=false}};
 window.AttendanceAuth={headers,call,get user(){return user},get token(){return token},async start(callback){onChange=callback;if(setupKey){view('setup');await display();return}if(token){try{user=(await call('/api/auth/me')).user}catch{persist('');user=null}}view('login');await display()},async expired(){persist('');user=null;view('login');await display();message('Your session has expired. Please sign in again.')}};
})();
