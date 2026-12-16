// Expenses: the app. Settings live in config.js; data access in api.js.
{
const CFG=window.EXPENSES_CONFIG||{};
const API=window.makeExpensesApi(CFG);
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const inr=n=>'₹'+(Math.round((+n||0)*100)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const pad=n=>String(n).padStart(2,'0');
const isoOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>isoOf(new Date());
const fd=s=>{if(!s)return'';const[y,m,d]=String(s).slice(0,10).split('-').map(Number);return y?new Date(y,m-1,d).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):''};
const ft=ms=>ms?new Date(ms).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'';
const dayN=s=>{const[y,m,d]=String(s||'').slice(0,10).split('-').map(Number);return y?Math.round(Date.UTC(y,m-1,d)/864e5):NaN};
const ORG=String(CFG.companyName||'').trim().slice(0,40);

/* ---------- expense policy rules (the database enforces the same rules) ---------- */
const CAT_GROUPS=[
  ['Travel',[['travel_air','Air ticket'],['travel_rail','Train ticket'],['travel_bus','Bus ticket'],['hotel','Hotel stay'],['meal','Meal while travelling or working outside'],['interloc','Inter-location company travel']]],
  ['Local conveyance',[['local_public','Metro, bus or public transport'],['local_cab','App cab or taxi'],['local_auto','Auto-rickshaw'],['transfer','Airport or station transfer'],['mileage_2w','Own two-wheeler (₹4 per km)'],['mileage_car','Own car (₹10 per km)'],['parking','Parking and tolls']]],
  ['Clients and events',[['client_meal','Client lunch or dinner'],['hospitality','Client hospitality'],['flowers','Flowers, consumables and urgent event materials'],['logistics','Loading, unloading and event logistics'],['porterage','Porterage and handling'],['venue_transport','Event venue transport'],['emergency','Emergency purchase during installation'],['gifts','Client gifts']]],
  ['Other',[['communication','Business communication'],['other','Other, authorised by Management']]]
];
const CAT=new Map(CAT_GROUPS.flatMap(([g,l])=>l.map(([k,n])=>[k,{n,g}])));
const catL=k=>CAT.has(k)?CAT.get(k).n:(k||'Other');
const GRADES=[['mgmt','Management / Founder’s Office'],['head','Functional Head / Senior Manager'],['exec','Executive / Office Staff'],['ops','Retail, Florist, Driver or Operations']];
const gradeL=g=>(GRADES.find(x=>x[0]===g)||['',''])[1];
const MEALS=[['breakfast','Breakfast'],['lunch','Lunch'],['dinner','Dinner'],['day','Whole day (all meals)']];
const mealL=m=>(MEALS.find(x=>x[0]===m)||['',m])[1];
const set=a=>new Set(a);
const RULE={
  route:set(['travel_air','travel_rail','travel_bus','mileage_2w','mileage_car','interloc']),
  loc:set(['travel_air','travel_rail','travel_bus','hotel','meal','client_meal','mileage_2w','mileage_car']),
  att:set(['client_meal','hospitality']),
  pre:set(['client_meal','hospitality','emergency','gifts']),
  ev:set(['flowers','logistics','venue_transport']),
  noBill:set(['local_public','local_auto','porterage','parking']),
  km:{mileage_2w:4,mileage_car:10},
  mgmt:set(['gifts','other'])
};
const HINT={
  travel_air:'Economy class, booked early. Retail, florist, driver and operations staff need approval in advance.',
  travel_rail:'AC 2-tier for Management and functional heads; AC 3-tier or chair car for others.',
  hotel:'Room upgrades, minibar, spa, entertainment and personal guests aren’t reimbursable.',
  meal:'Attach the itemised bill. Don’t claim a meal that was included in the hotel rate or provided by the client or company. No alcohol or tobacco.',
  client_meal:'Needs your head of department’s approval in advance. Paid at actual cost against the bill.',
  hospitality:'Needs your functional head’s approval in advance. Record who attended and why.',
  local_cab:'For late nights, early set-ups, carrying materials, client visits, or where public transport isn’t practical.',
  mileage_2w:'Fuel, mileage and taxi can’t all be claimed for the same journey. Home-to-office commuting isn’t covered.',
  mileage_car:'Fuel, mileage and taxi can’t all be claimed for the same journey. Home-to-office commuting isn’t covered.',
  parking:'Traffic fines and parking penalties aren’t reimbursable.',
  flowers:'Must be within an approved event budget, or have written emergency approval.',
  venue_transport:'Must be within the approved event budget.',
  emergency:'Verbal approval is fine at the time. Record who approved it; written confirmation follows.',
  gifts:'Needs Management approval.',
  other:'Only for expenses Management has authorised. Goes to Management for approval.'
};
function capFor(cat,g,meal){
  const pick=(m,h,e,o)=>({mgmt:m,head:h,exec:e}[g]??o);
  if(cat==='travel_air')return g==='ops'?5000:7500;
  if(cat==='travel_rail')return pick(3500,3000,1800,1800);
  if(cat==='hotel')return pick(10000,7500,4000,2000);
  if(cat==='meal'){const v={breakfast:pick(500,200,150,100),lunch:pick(750,500,250,150),dinner:pick(750,500,250,150),day:pick(2000,1200,650,400)}[meal];return v??null}
  return null;
}
const MOREMGMT=15000,PREAMT=30000,LATEDAYS=7;

/* ---------- status ---------- */
const PENDING=['pending_head','pending_finance','pending_mgmt'];
const STC={pending_head:'wait',pending_finance:'wait',pending_mgmt:'wait',approved:'ok',paid:'paid',rejected:'bad',declined:'bad',withdrawn:'off'};
const STL={pending_head:'With functional head',pending_finance:'With Finance',pending_mgmt:'With Management',approved:'Approved, to pay',paid:'Reimbursed',rejected:'Sent back',declined:'Rejected',withdrawn:'Withdrawn'};
const ACT={submitted:'Submitted',resubmitted:'Resubmitted',edited:'Edited',head_ok:'Business review approved',fin_ok:'Finance check done',mgmt_ok:'Approved by Management',sent_back:'Sent back',declined:'Rejected',paid:'Marked reimbursed',withdrawn:'Withdrawn',auto:'Routed'};
const PIPE=[['pending_head','Business review'],['pending_finance','Finance check'],['pending_mgmt','Management approval'],['approved','Approved, to pay'],['paid','Reimbursed']];
const TABS=[['mine','My claims'],['approvals','Approvals'],['dashboard','Dashboard'],['all','All expenses'],['events','Events'],['policy','Policy'],['team','Team']];
const S={me:null,uid:null,mine:null,role:null,owner:false,claims:new Map(),events:new Map(),people:new Map(),depts:[],policy:null,tab:'mine',want:null,mineF:'all',dper:'fy',dev:'',ddept:'',ready:false,f:{q:'',dept:'',ev:'',emp:'',st:''},sheet:null,allL:[],urls:new Map(),started:false,memQ:''};

const live=()=>[...S.claims.values()];
const sum=a=>a.reduce((t,c)=>t+(+c.amt||0),0);
const pname=id=>{const p=S.people.get(id);return(p&&p.name)||(id?String(id):'Someone')};
const nm=id=>!id?'nobody':id===S.me?((S.mine&&S.mine.name)?S.mine.name+' (you)':'You'):pname(id);
const deptOf=n=>S.depts.find(d=>d.name===n);
const ownerName=()=>{const o=[...S.people.values()].find(p=>p.role==='owner');return o?(o.name||o.email):'the tracker’s owner'};
function roles(){
  const m=S.mine||{};const fin=S.owner||m.role==='finance';
  const heads=S.me?S.depts.filter(d=>d.head===S.me||d.alt===S.me).map(d=>d.name):[];
  return{fin,heads,head:heads.length>0,appr:!!m.approver,reviewer:fin||heads.length>0||!!m.approver};
}
// 'head' when the department's functional head (or alternate) reviews; 'mgmt' when a Management approver does.
function path(c){const d=deptOf(c.dept);return d&&d.head&&c.by!==d.head&&c.by!==d.alt?'head':'mgmt'}
function myStep(c,r=roles()){
  if(!S.me||!S.mine||c.by===S.me)return null;
  if(c.st==='pending_head'){if(path(c)==='head'){const d=deptOf(c.dept);return d&&(d.head===S.me||d.alt===S.me)?'head':null}return r.appr?'head':null}
  if(c.st==='pending_finance')return r.fin&&S.me!==c.revBy?'finance':null;
  if(c.st==='pending_mgmt')return r.appr&&S.me!==c.revBy&&S.me!==c.chkBy?'mgmt':null;
  return null;
}
const mgmtStep=c=>c.needsM&&(c.revKind?c.revKind!=='mgmt':path(c)!=='mgmt');
const stL=c=>c.st==='pending_head'&&path(c)==='mgmt'?'With Management for review':(STL[c.st]||c.st);
function payDay(){const d=new Date();let y=d.getFullYear(),m=d.getMonth();if(d.getDate()>15){m++;if(m>11){m=0;y++}}return new Date(y,m,15)}
const payDayL=()=>payDay().toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
function wdays(from,to){let n=0,i=0;const d=new Date(from);d.setHours(0,0,0,0);const e=new Date(to);e.setHours(0,0,0,0);while(d<e&&i++<400){d.setDate(d.getDate()+1);const w=d.getDay();if(w!==0&&w!==6)n++}return n}
// Review targets from the policy: functional head 2 working days, Finance 3 working days.
function sla(c){const lim={pending_head:2,pending_finance:3}[c.st];if(!lim)return null;const h=c.hist||[];const since=h.length?h[h.length-1].at:c.up;const n=wdays(since,Date.now());return n>lim?{n,lim}:null}
function dupOf(c){
  const inv=String(c.inv||'').trim().toLowerCase();
  return live().filter(x=>x.id!==c.id&&!['withdrawn','declined'].includes(x.st)&&((inv&&String(x.inv||'').trim().toLowerCase()===inv&&+x.amt===+c.amt)||(x.by===c.by&&+x.amt===+c.amt&&x.date===c.date&&x.cat===c.cat)));
}
function flags(c,full){
  const f=[];
  if(c.exc)f.push(['Over cap','bad']);
  if(c.late)f.push(['Late claim','bad']);
  if(full&&c.pre)f.push(['Pre-approved','']);
  if(!(c.files||[]).length&&c.nobill)f.push(['No bill','']);
  if(['pending_head','pending_finance'].includes(c.st)&&mgmtStep(c))f.push(['Needs Management','']);
  const s=sla(c);if(s)f.push([`Overdue · ${s.n} working days`,'bad']);
  if(full&&dupOf(c).length)f.push(['Possible duplicate','bad']);
  return f;
}
const chips=f=>f.map(([l,k])=>`<span class="chip ${k}">${esc(l)}</span>`).join('');

let tt;
function toast(t,bad){const el=$('#toast');el.textContent=t;el.className='toast on'+(bad?' bad':'');clearTimeout(tt);tt=setTimeout(()=>el.className='toast'+(bad?' bad':''),3600)}
function msg(t){const m=$('#msg');m.textContent=t||'';m.hidden=!t}
const errMsg=e=>{const m=String((e&&(e.message||e.error_description))||e||'');if(/row-level security|permission denied/i.test(m))return'You don’t have permission to do that.';if(/failed to fetch|networkerror|load failed/i.test(m))return'Couldn’t reach the server. Check your connection and try again.';if(/JWT|session/i.test(m))return'Your sign-in has expired. Reload the page and sign in again.';return m||'Something went wrong. Try again.'};
async function call(fn,okMsg){try{const r=await fn();if(okMsg)toast(okMsg);refresh(true);return r===undefined||r===null?true:r}catch(e){toast(errMsg(e),true);return false}}
let rt=null;
function refresh(now){clearTimeout(rt);rt=setTimeout(load,now?0:350)}
async function load(){
  try{
    const d=await API.load();
    S.people=new Map(d.members.map(m=>[m.email,m]));
    S.mine=S.people.get(S.me)||null;S.role=S.mine?S.mine.role:null;S.owner=S.role==='owner';
    S.depts=d.depts;S.policy=d.policy&&Array.isArray(d.policy.sections)?d.policy:null;
    S.events=new Map(d.events.map(e=>[e.id,e]));S.claims=new Map(d.claims.map(c=>[c.id,c]));
    S.ready=true;msg('');
    if(!S.mine){state('nomember');$('#nmEmail').textContent=S.me;return}
    state('app');draw();
  }catch(e){msg('Couldn’t load the expense data. '+errMsg(e));if(document.body.dataset.state==='loading')state('app')}
}
function state(s){document.body.dataset.state=s}

/* ---------- rendering ---------- */
function draw(){
  const r=roles();
  drawWho(r);drawHero(r);drawTabs(r);drawNotes(r);
  ({mine:drawMine,approvals:drawAp,dashboard:drawDash,all:drawAll,events:drawEv,policy:drawPolicy,team:drawTeam})[S.tab](r);
  if(S.sheet&&S.sheet.k==='detail')drawDetail();
}
function drawWho(r){
  const el=$('#who');if(!S.me||document.body.dataset.state!=='app'){el.innerHTML='';el.dataset.h='';return}
  const cs=[S.owner?'Owner':'',r.fin?'Finance':'',r.head?'Functional head':'',r.appr?'Management':''].filter(Boolean);
  const name=nm(S.me).replace(' (you)','');
  const h=`<span class="wn"></span>${cs.map(c=>`<span class="chip">${c}</span>`).join('')}<button class="btn ghost sm" id="outBtn">Sign out</button>`;
  if(el.dataset.h!==h+name){el.innerHTML=h;el.querySelector('.wn').textContent=name;el.dataset.h=h+name;$('#outBtn').onclick=()=>API.signOut()}
}
function drawHero(r){
  const all=r.fin?live():live().filter(c=>c.by===S.me);
  const of=st=>all.filter(c=>st.includes(c.st));
  if(!S.ready)return;
  if(r.fin){
    $('#hLabel').textContent='Approved, to pay on '+payDayL();
    $('#hNum').textContent=inr(sum(of(['approved'])));
    const a=of(['approved']).length,p=of(PENDING);
    $('#hSub').textContent=`${a} claim${a===1?'':'s'} ready to pay. ${inr(sum(p))} across ${p.length} claim${p.length===1?' is':'s are'} still being approved.`;
    $('#pipeH').textContent='All claims, by stage';
  }else{
    $('#hLabel').textContent='Your claims in process';
    $('#hNum').textContent=inr(sum(of([...PENDING,'approved'])));
    const ap=of(['approved']);
    $('#hSub').textContent=`${inr(sum(ap))} approved${ap.length?`, to be paid on ${payDayL()}`:''}. ${inr(sum(of(['paid'])))} reimbursed so far.`;
    $('#pipeH').textContent='Your claims, by stage';
  }
  const rows=PIPE.map(([k,l])=>{const L=of([k]);return{l,n:L.length,v:sum(L)}});
  const mx=Math.max(1,...rows.map(x=>x.v));
  $('#pipe').innerHTML=rows.map(x=>`<li><span>${x.l} <span class="mute">· ${x.n}</span></span><b>${esc(inr(x.v))}</b><div class="bar"><i style="width:${(x.v/mx*100).toFixed(1)}%"></i></div></li>`).join('');
}
function drawTabs(r){
  const ok=TABS.filter(([k])=>k==='mine'||k==='policy'||(['approvals','dashboard','all','events'].includes(k)&&r.reviewer)||(k==='team'&&S.owner));
  if(S.want&&ok.some(([k])=>k===S.want))S.tab=S.want;else if(!ok.some(([k])=>k===S.tab))S.tab='mine';
  const qn=live().filter(c=>myStep(c,r)).length;
  const h=ok.map(([k,l])=>`<button class="tab" data-tab="${k}"${k===S.tab?' aria-current="page"':''}>${l}${k==='approvals'&&qn?`<span class="badge">${qn}</span>`:''}${k==='policy'&&S.policy&&!S.mine.ack?'<span class="badge">!</span>':''}</button>`).join('');
  const box=$('#tabsIn');if(box.dataset.h!==h){box.innerHTML=h;box.dataset.h=h}
  $('#tabs').hidden=ok.length<2;
  $$('.view').forEach(s=>s.hidden=s.id!=='v-'+S.tab);
}
function setupIssues(){
  const P=[...S.people.values()];const out=[];
  const noProf=P.filter(p=>!p.dept||!p.grade);
  if(noProf.length)out.push(`${noProf.length} ${noProf.length===1?'person has':'people have'} no department or grade yet, so they can’t submit claims.`);
  const ap=P.filter(p=>p.approver);
  if(!ap.length)out.push('Nobody is a Management approver yet. Approvers review claims from functional heads, Finance and departments without a head, and approve claims above ₹15,000 or over a cap.');
  else if(ap.length===1)out.push('There’s only one Management approver, so their own claims above ₹15,000 or over a cap can’t get Management approval. Add a second approver.');
  const fin=P.filter(p=>p.role==='owner'||p.role==='finance');
  if(fin.length<2)out.push('Only one person can do the Finance check, so their own claims can’t be checked or paid. Add a second person with the Finance role.');
  const used=new Set(P.map(p=>p.dept).filter(Boolean));
  const noHead=S.depts.filter(d=>!d.head&&used.has(d.name)&&d.name!=='Management and Founder\'s Office'&&d.name!=='Finance and Accounts');
  if(noHead.length)out.push(`No functional head set for ${noHead.map(d=>d.name).join('; ')}. Their claims go to a Management approver for review instead.`);
  return out;
}
function drawNotes(r){
  const m=S.mine||{};const n=[];
  if(!m.dept||!m.grade)n.push(S.owner?`<div class="note"><b>Set your own department and grade</b> on the Team tab before you submit claims. <button class="linkbtn" data-tab="team">Open Team</button></div>`:`<div class="note"><b>Your department and grade aren’t set yet,</b> so you can’t submit claims. Ask ${esc(ownerName())} to set them on the Team tab.</div>`);
  if(S.policy&&!m.ack&&S.tab!=='policy')n.push(`<div class="note"><b>Read and accept the expense policy</b> before your first claim. <button class="linkbtn" data-tab="policy">Read the policy</button></div>`);
  if(S.owner&&S.tab!=='team'){const k=setupIssues().length;if(k)n.push(`<div class="note"><b>${k} setup item${k===1?' needs':'s need'} attention</b> so claims reach the right approvers. <button class="linkbtn" data-tab="team">Open Team</button></div>`)}
  const h=n.join('');const el=$('#notes');if(el.dataset.h!==h){el.innerHTML=h;el.dataset.h=h}
}
function segs(c){return['r','f',...(mgmtStep(c)||c.st==='pending_mgmt'||c.backAt==='mgmt'?['m']:[]),'p']}
function prog(c){
  const sg=segs(c),n=sg.length;
  const idx={pending_head:0,pending_finance:1,pending_mgmt:2,approved:n-1,paid:n}[c.st];
  const at={head:0,finance:1,mgmt:2}[c.backAt]??0;
  return `<span class="prog" style="grid-template-columns:repeat(${n},minmax(0,1fr))" aria-hidden="true">${sg.map((_,i)=>{let k='';if(c.st==='rejected'||c.st==='declined')k=i<at?'d':i===at?'x':'';else if(idx!=null)k=i<idx?'d':i===idx?'c':'';return`<i class="${k}"></i>`}).join('')}</span>`;
}
function card(c){
  const ev=S.events.get(c.ev);
  const sub=[catL(c.cat),ev&&ev.name,fd(c.date),c.ref].filter(Boolean);
  const bk=c.st==='rejected'&&c.back?`<span class="back">Sent back: ${esc(c.back)}. Tap to fix and resubmit.</span>`:c.st==='declined'&&c.back?`<span class="back">Rejected: ${esc(c.back)}</span>`:c.st==='approved'?`<span class="nt2">To be paid on ${esc(payDayL())}</span>`:'';
  return `<button class="cl" data-open="${esc(c.id)}"><span class="ct"><b>${esc(c.desc)}</b><span class="mute">${sub.map(esc).join(' · ')}</span></span><span class="ca"><span class="num amt">${esc(inr(c.amt))}</span><span class="chip ${STC[c.st]||''}">${esc(stL(c))}</span></span>${prog(c)}${bk}</button>`;
}
function drawMine(){
  $$('#mineSeg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===S.mineF)));
  let L=live().filter(c=>c.by===S.me);
  if(S.mineF==='open')L=L.filter(c=>[...PENDING,'approved','rejected'].includes(c.st));
  else if(S.mineF==='done')L=L.filter(c=>['paid','withdrawn','declined'].includes(c.st));
  L.sort((a,b)=>(b.up||b.at||0)-(a.up||a.at||0));
  const out=$('#mineOut');
  if(!S.ready&&!L.length){out.innerHTML='<p class="mute">Loading…</p>';return}
  if(!L.length){out.innerHTML=S.mineF==='all'?`<div class="empty"><h3>No claims yet</h3><p class="mute">Tap <b>New claim</b>, choose what the expense was for, attach the bill and submit. Your department’s functional head reviews it, then Finance checks it. Above ₹15,000 or over a policy cap, Management approves it too. Payments go out on the 15th of each month.</p></div>`:'<p class="mute">Nothing here.</p>';return}
  out.innerHTML=`<div class="list">${L.map(card).join('')}</div>`;
}
function arow(c){
  const n=(c.files||[]).length;const f=flags(c,true);
  const meta=[nm(c.by),c.dept||'No department',catL(c.cat),fd(c.date),n?n+(n>1?' bills':' bill'):RULE.km[c.cat]?'no bill needed':'no bill'];
  return `<div class="ar"><button class="arm" data-open="${esc(c.id)}"><b>${esc(c.desc)}</b><span class="mute">${meta.map(esc).join(' · ')}</span>${f.length?`<span class="flags">${chips(f)}</span>`:''}</button><span class="num amt">${esc(inr(c.amt))}</span><div class="arb"><button class="btn pri" data-ok="${esc(c.id)}">Approve</button><button class="btn ghost" data-back="${esc(c.id)}">Send back</button><button class="btn ghost" data-decline="${esc(c.id)}">Reject</button></div></div>`;
}
function sec(t,note,L){
  L=[...L].sort((a,b)=>(a.at||0)-(b.at||0));
  return `<section class="sec"><div class="sh2"><h3>${t}</h3><span class="mute">${L.length} · ${esc(inr(sum(L)))}</span></div>${note?`<p class="mute secn">${note}</p>`:''}${L.length?`<div class="list">${L.map(arow).join('')}</div>`:'<p class="mute none">All clear.</p>'}</section>`;
}
function paySec(L){
  const g=new Map();for(const c of L){if(!g.has(c.by))g.set(c.by,[]);g.get(c.by).push(c)}
  const rows=[...g.entries()].sort((a,b)=>sum(b[1])-sum(a[1]));
  return `<section class="sec"><div class="sh2"><h3>Approved, ready to reimburse</h3><span class="mute">${L.length} · ${esc(inr(sum(L)))}</span></div><p class="mute secn">Payments go out on the 15th. Next run: ${esc(payDayL())}.</p>${rows.length?`<div class="list">${rows.map(([id,cs])=>`<div class="pg"><div class="pgm"><b>${esc(nm(id))}</b><span class="mute">${cs.length} claim${cs.length>1?'s':''} · ${esc(cs.slice(0,3).map(c=>c.ref).join(', '))}${cs.length>3?' …':''}</span></div><span class="num amt">${esc(inr(sum(cs)))}</span>${id===S.me?'<span class="mute">Another Finance person records your payment</span>':`<button class="btn pri" data-pay="${esc(id)}">Mark reimbursed</button>`}</div>`).join('')}</div>`:'<p class="mute none">Nothing waiting for payment.</p>'}</section>`;
}
function drawAp(r){
  const L=live();const by=k=>L.filter(c=>myStep(c,r)===k);
  const rev=by('head'),revH=rev.filter(c=>path(c)==='head'),revM=rev.filter(c=>path(c)==='mgmt');
  let h='';
  if(r.head||revH.length)h+=sec(`Business review: ${esc(r.heads.join(', ')||'your department')}`,'Check the expense was needed, fits the budget and follows the policy.',revH);
  if(r.appr)h+=sec('Business review for Management','Claims from functional heads, Finance and departments without a head.',revM);
  if(r.fin)h+=sec('Finance check','Check the bills, amounts, caps, possible duplicates and advance adjustments.',by('finance'));
  if(r.appr)h+=sec('Management approval','Claims above ₹15,000, over a policy cap, client gifts and other expenses.',by('mgmt'));
  if(r.fin)h+=paySec(L.filter(c=>c.st==='approved'));
  $('#apOut').innerHTML=h||'<p class="mute">Nothing to approve.</p>';
}
function setOpts(sel,all,pairs,cur){
  const h=`<option value="">${all}</option>`+pairs.map(([v,l])=>`<option value="${esc(v)}">${esc(l)}</option>`).join('');
  if(sel.dataset.h!==h&&document.activeElement!==sel){sel.innerHTML=h;sel.dataset.h=h;sel.value=cur}
}
function brows(m){
  const rows=[...m.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8);const mx=Math.max(1,...rows.map(x=>x[1]));
  return rows.length?rows.map(([l,v])=>`<div class="brow"><span class="bl">${esc(l)}</span><span class="bv">${esc(inr(v))}</span><div class="bar"><i style="width:${(v/mx*100).toFixed(1)}%"></i></div></div>`).join(''):'<p class="mute">No claims yet.</p>';
}
const deptPairs=base=>[...new Set([...S.depts.map(d=>d.name),...base.map(c=>c.dept).filter(Boolean)])].map(d=>[d,d]);
function drawAll(r){
  const base=live();
  $('#allScope').textContent=r.fin||r.appr?'Every claim across the company.':`Claims from ${r.heads.join(', ')}, and your own.`;
  setOpts($('#fdept'),'All departments',deptPairs(base),S.f.dept);
  setOpts($('#fev'),'All events',[...new Set([...base.map(c=>c.ev).filter(Boolean),...S.events.keys()])].map(k=>[k,S.events.get(k)?.name||'Unknown event']).sort((a,b)=>a[1].localeCompare(b[1])),S.f.ev);
  setOpts($('#femp'),'All employees',[...new Set(base.map(c=>c.by))].map(k=>[k,nm(k)]).sort((a,b)=>a[1].localeCompare(b[1])),S.f.emp);
  const q=S.f.q.trim().toLowerCase();
  const L=base.filter(c=>{if(S.f.dept&&c.dept!==S.f.dept)return false;if(S.f.ev&&c.ev!==S.f.ev)return false;if(S.f.emp&&c.by!==S.f.emp)return false;if(S.f.st?c.st!==S.f.st:c.st==='withdrawn')return false;if(!q)return true;const e=S.events.get(c.ev)||{};return[c.desc,c.ref,c.inv,c.note,catL(c.cat),c.loc,c.rf,c.rt,c.cc,c.dept,e.name,e.client,e.code,pname(c.by)].join(' ').toLowerCase().includes(q)});
  L.sort((a,b)=>String(b.date).localeCompare(String(a.date))||(b.at||0)-(a.at||0));
  S.allL=L;
  const out=$('#allOut');
  if(!S.ready&&!L.length){out.innerHTML='<p class="mute">Loading…</p>';return}
  const v=L.filter(c=>!['rejected','withdrawn','declined'].includes(c.st));const of=st=>v.filter(c=>st.includes(c.st));
  const byD=new Map(),byEv=new Map(),byEmp=new Map();const add=(m,k,c)=>m.set(k,(m.get(k)||0)+(+c.amt||0));
  for(const c of v){add(byD,c.dept||'No department',c);if(c.ev)add(byEv,S.events.get(c.ev)?.name||'Unknown event',c);add(byEmp,nm(c.by),c)}
  const shown=L.slice(0,300);
  out.innerHTML=`<div class="figs">
    <div><span class="mute">Total claimed</span><b class="num">${esc(inr(sum(v)))}</b><span class="mute">${v.length} claim${v.length===1?'':'s'}</span></div>
    <div><span class="mute">Being approved</span><b class="num">${esc(inr(sum(of(PENDING))))}</b><span class="mute">${of(PENDING).length} in review or checks</span></div>
    <div><span class="mute">To reimburse</span><b class="num">${esc(inr(sum(of(['approved']))))}</b><span class="mute">${of(['approved']).length} approved</span></div>
    <div><span class="mute">Reimbursed</span><b class="num">${esc(inr(sum(of(['paid']))))}</b><span class="mute">${of(['paid']).length} paid out</span></div></div>
  <div class="bds"><div class="bd"><h3>By department</h3>${brows(byD)}</div><div class="bd"><h3>By event or project</h3>${byEv.size?brows(byEv):'<p class="mute">No claims tagged to events.</p>'}</div><div class="bd"><h3>By employee</h3>${brows(byEmp)}</div></div>
  ${L.length?`<table class="tbl stack"><thead><tr><th>Bill date</th><th>Employee</th><th>Department</th><th>For</th><th class="r">Amount</th><th>Status</th></tr></thead><tbody>${shown.map(c=>{const ev=S.events.get(c.ev);return`<tr data-open="${esc(c.id)}"><td>${esc(fd(c.date))}</td><td>${esc(nm(c.by))}</td><td>${esc(c.dept||'—')}</td><td><button class="rowbtn" data-open="${esc(c.id)}">${esc(c.desc)}</button><br><span class="mute">${esc([catL(c.cat),ev&&ev.name,c.ref].filter(Boolean).join(' · '))}</span>${c.exc?' <span class="chip bad">Over cap</span>':''}</td><td class="r"><b>${esc(inr(c.amt))}</b></td><td><span class="chip ${STC[c.st]||''}">${esc(stL(c))}</span></td></tr>`}).join('')}</tbody></table>${L.length>300?`<p class="mute">Showing the latest 300 of ${L.length}. Narrow the filters, or download Excel for everything.</p>`:''}`:'<p class="mute">No claims match these filters.</p>'}`;
}
const inrK=n=>{n=+n||0;const a=Math.abs(n),f=(x,d)=>x.toFixed(d).replace(/\.0$/,'');return '₹'+(a>=1e7?f(n/1e7,a>=1e8?0:1)+' Cr':a>=1e5?f(n/1e5,a>=1e6?0:1)+' L':a>=1e3?f(n/1e3,a>=1e4?0:1)+'k':Math.round(n))};
const days=ms=>{const d=ms/864e5;return ms<36e5?'under 1 h':d<1?Math.round(ms/36e5)+' h':(d<10?d.toFixed(1).replace(/\.0$/,''):Math.round(d))+(d<1.05?' day':' days')};
function perStart(p){const d=new Date(),y=d.getFullYear(),m=d.getMonth()+1;if(p==='m')return`${y}-${pad(m)}-01`;if(p==='fy')return`${m>=4?y:y-1}-04-01`;if(p==='12'){const s=new Date(y,m-12,1);return`${s.getFullYear()}-${pad(s.getMonth()+1)}-01`}return''}
const PERL={m:'this month',fy:'this financial year','12':'in the last 12 months',all:'so far'};
function stageTimes(c){let sub=null,first=null,hd=null,fn=null,mg=null,pd=null;for(const x of c.hist||[]){if(x.a==='submitted'||x.a==='resubmitted'){sub=x.at;if(first==null)first=x.at;hd=fn=mg=null}else if(x.a==='head_ok')hd=x.at;else if(x.a==='fin_ok')fn=x.at;else if(x.a==='mgmt_ok')mg=x.at;else if(x.a==='paid')pd=x.at}
  return{head:hd&&sub?hd-sub:null,fin:fn&&(hd||sub)?fn-(hd||sub):null,mgmt:mg&&fn?mg-fn:null,pay:pd&&(mg||fn)?pd-(mg||fn):null,all:pd&&first?pd-first:null}}
function drawDash(r){
  $$('#dPer button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.per===S.dper)));
  let base=live().filter(c=>c.st!=='withdrawn'&&c.st!=='declined');
  setOpts($('#dDept'),'All departments',deptPairs(base),S.ddept);
  setOpts($('#dEv'),'All events',[...new Set([...base.map(c=>c.ev).filter(Boolean),...S.events.keys()])].map(k=>[k,S.events.get(k)?.name||'Unknown event']).sort((a,b)=>a[1].localeCompare(b[1])),S.dev);
  if(S.ddept)base=base.filter(c=>c.dept===S.ddept);
  if(S.dev)base=base.filter(c=>c.ev===S.dev);
  const out=$('#dashOut');
  if(!S.ready){out.innerHTML='<p class="mute">Loading…</p>';return}
  const st=perStart(S.dper);const P=base.filter(c=>!st||String(c.date)>=st);
  const V=P.filter(c=>c.st!=='rejected');const of=s=>V.filter(c=>s.includes(c.st));
  const spent=sum(of(['approved','paid'])),inAp=sum(of(PENDING)),toPay=sum(of(['approved'])),paid=sum(of(['paid']));
  const E=[...S.events.entries()].filter(([k])=>!S.dev||k===S.dev);
  const allV=live().filter(c=>!['withdrawn','rejected','declined'].includes(c.st)&&(!S.ddept||c.dept===S.ddept));
  const evRows=E.map(([k,e])=>{const cs=allV.filter(c=>c.ev===k);return{k,name:e.name,b:+e.budget||0,sp:sum(cs.filter(c=>['approved','paid'].includes(c.st))),pe:sum(cs.filter(c=>PENDING.includes(c.st)))}});
  const over=evRows.filter(x=>x.b&&x.sp>x.b);
  const dN=new Set(of(['approved','paid']).map(c=>c.dept||'-')).size;
  const head=V.length?`${inrK(spent)} spent ${PERL[S.dper]}${S.ddept?'':` across ${dN} department${dN===1?'':'s'}`}${over.length?`, ${over.length} event${over.length===1?'':'s'} over budget`:''}`:`No claims ${PERL[S.dper]==='so far'?'yet':PERL[S.dper]}`;
  if(!V.length){out.innerHTML=`<h2 class="dhead"></h2><div class="empty"><p class="mute">Nothing to show for this period. Try a longer period, or wait for the first claims to come in.</p></div>`;out.querySelector('.dhead').textContent=head;return}
  const now=new Date();const curM=now.getFullYear()*12+now.getMonth();
  let startM=st?(+st.slice(0,4))*12+(+st.slice(5,7))-1:Math.min(...base.map(c=>(+String(c.date).slice(0,4))*12+(+String(c.date).slice(5,7))-1).filter(isFinite),curM);
  startM=Math.max(Math.min(startM,curM-5),curM-23);
  const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const months=[];for(let m=startM;m<=curM;m++){const y=Math.floor(m/12),mo=m%12;const key=`${y}-${pad(mo+1)}`;const cs=base.filter(c=>['approved','paid'].includes(c.st)&&String(c.date).startsWith(key));months.push({lab:MN[mo]+(mo===0||m===startM?` ’${String(y).slice(2)}`:''),full:`${MN[mo]} ${y}`,v:sum(cs),n:cs.length,now:m===curM})}
  const mx=Math.max(1,...months.map(x=>x.v));const imx=months.reduce((a,x,i)=>x.v>months[a].v?i:a,0);
  const colsH=months.map((x,i)=>`<div class="colw${x.now?' now':''}" tabindex="0" data-tl="${esc(x.full)}" data-tv="${esc(inr(x.v))}" data-tn="${x.n} claim${x.n===1?'':'s'}" aria-label="${esc(x.full)}: ${esc(inr(x.v))}">${(i===imx||x.now)&&x.v?`<span class="colv">${esc(inrK(x.v))}</span>`:''}<i style="height:${x.v?Math.max(2,x.v/mx*100*.86).toFixed(1):0}%"></i></div>`).join('');
  const bva=evRows.filter(x=>x.sp||x.pe||x.b).sort((a,b)=>b.sp-a.sp).slice(0,8);const bmx=Math.max(1,...bva.map(x=>Math.max(x.b,x.sp)));
  const bvaH=bva.length?bva.map(x=>`<div class="hb"><span class="bn">${esc(x.name)}</span><span class="vv">${esc(inr(x.sp))}${x.b?`<span class="mute" style="font-weight:400"> of ${esc(inrK(x.b))}</span>`:''}</span><div class="tr"><i style="width:${(x.sp/bmx*100).toFixed(1)}%"></i>${x.b?`<b style="left:${(x.b/bmx*100).toFixed(1)}%"></b>`:''}</div>${x.b&&x.sp>x.b?`<span class="over">⚠ Over budget by ${esc(inr(x.sp-x.b))}</span>`:x.pe?`<span class="nt">${esc(inr(x.pe))} more being approved${x.b?` · ${Math.round(x.sp/x.b*100)}% of budget used`:''}</span>`:x.b?`<span class="nt">${Math.round(x.sp/x.b*100)}% of budget used</span>`:'<span class="nt">No budget set</span>'}</div>`).join(''):'<p class="mute">No event spending yet. Tag claims to events to see budget use here.</p>';
  const grp=(cs,f)=>{const m=new Map();for(const c of cs){const k=f(c);m.set(k,(m.get(k)||[]).concat(c))}return[...m].map(([k,v])=>({k,v:sum(v),n:v.length})).sort((a,b)=>b.v-a.v)};
  const SP=of(['approved','paid']);const tot=Math.max(1,sum(SP));
  const bars=(rows,lab)=>{const m=Math.max(1,...rows.map(x=>x.v));return rows.length?rows.map(x=>`<div class="hb"><span class="bn">${esc(lab(x))}</span><span class="vv">${esc(inr(x.v))}<span class="mute" style="font-weight:400"> · ${Math.round(x.v/tot*100)}%</span></span><div class="tr"><i style="width:${(x.v/m*100).toFixed(1)}%"></i></div></div>`).join(''):'<p class="mute">No approved spending in this period.</p>'};
  const top=(rows,n)=>{const t=rows.slice(0,n);if(rows.length>n){const rest=rows.slice(n);t.push({k:'Everything else',v:rest.reduce((a,x)=>a+x.v,0),n:rest.reduce((a,x)=>a+x.n,0)})}return t};
  const cats=top(grp(SP,c=>catL(c.cat)),7),depts=top(grp(SP,c=>c.dept||'No department'),8),ppl=grp(SP,c=>c.by).slice(0,8);
  const T={head:[],fin:[],mgmt:[],pay:[],all:[]};for(const c of P){const t=stageTimes(c);for(const k in T)if(t[k]!=null&&t[k]>=0)T[k].push(t[k])}
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const sp=[['Business review',avg(T.head),T.head.length,'target 2 working days'],['Finance check',avg(T.fin),T.fin.length,'target 3 working days'],['Management approval',avg(T.mgmt),T.mgmt.length,''],['Payout after approval',avg(T.pay),T.pay.length,'paid on the 15th']];const smx=Math.max(1,...sp.map(x=>x[1]||0));
  const spH=sp.map(([l,v,n,tg])=>`<div class="hb"><span class="bn">${l}</span><span class="vv">${v==null?'—':esc(days(v))}</span><div class="tr"><i style="width:${v==null?0:(v/smx*100).toFixed(1)}%"></i></div><span class="nt">${n?`average of ${n} claim${n===1?'':'s'}`:'no claims through this step yet'}${tg?` · ${tg}`:''}</span></div>`).join('');
  const nowMs=Date.now();const waiting=base.filter(c=>[...PENDING,'approved'].includes(c.st)).map(c=>{const hs=c.hist||[];return{c,since:hs.length?hs[hs.length-1].at:(c.up||c.at||nowMs)}}).sort((a,b)=>a.since-b.since).slice(0,5);
  const wlH=waiting.length?waiting.map(({c,since})=>`<button class="wr" data-open="${esc(c.id)}"><span><b>${esc(c.desc)}</b><br><span class="mute">${esc(nm(c.by))} · ${esc(inr(c.amt))} · ${esc(stL(c))}</span>${sla(c)?' <span class="chip bad">Overdue</span>':''}</span><span class="dd">${esc(days(nowMs-since))}</span></button>`).join(''):'<p class="mute">Nothing is waiting. Every claim has been dealt with.</p>';
  const exc=V.filter(c=>c.exc),late=V.filter(c=>c.late),nob=V.filter(c=>c.nobill&&!(c.files||[]).length);
  const ex=[['Over a policy cap',exc],['Submitted late',late],['No bill attached',nob]];const exm=Math.max(1,...ex.map(x=>x[1].length));
  const exH=ex.map(([l,cs])=>`<div class="hb"><span class="bn">${l}</span><span class="vv">${cs.length}<span class="mute" style="font-weight:400"> · ${esc(inr(sum(cs)))}</span></span><div class="tr"><i style="width:${(cs.length/exm*100).toFixed(1)}%"></i></div></div>`).join('');
  const e2e=avg(T.all);
  out.innerHTML=`<h2 class="dhead"></h2>
  <div class="figs">
    <div><span class="mute">Approved spend</span><b class="num">${esc(inr(spent))}</b><span class="mute">${SP.length} claim${SP.length===1?'':'s'}</span></div>
    <div><span class="mute">Being approved</span><b class="num">${esc(inr(inAp))}</b><span class="mute">${of(PENDING).length} in review or checks</span></div>
    <div><span class="mute">To reimburse</span><b class="num">${esc(inr(toPay))}</b><span class="mute">${esc(inr(paid))} already paid</span></div>
    <div><span class="mute">Bill to payout</span><b class="num">${e2e==null?'—':esc(days(e2e))}</b><span class="mute">${T.all.length?'average for paid claims':'no claims paid yet'}</span></div>
  </div>
  <div class="dg">
    <div class="dc wide"><h3>Approved spend by month</h3><p class="cap">By bill date. Hover or tap a bar for its total.</p>
      <div class="chart"><div class="cols">${colsH}</div><div class="cxl">${months.map(x=>`<span>${esc(x.lab)}</span>`).join('')}</div><div class="tip" hidden></div></div>
      <details class="tv"><summary>Show as a table</summary><table class="tbl" style="font-size:14px"><thead><tr><th>Month</th><th class="r">Approved spend</th><th class="r">Claims</th></tr></thead><tbody>${months.map(x=>`<tr style="cursor:default"><td>${esc(x.full)}</td><td class="r">${esc(inr(x.v))}</td><td class="r">${x.n}</td></tr>`).join('')}</tbody></table></details></div>
    <div class="dc"><h3>By department</h3><p class="cap">Approved spend in this period.</p><div>${bars(depts,x=>x.k)}</div></div>
    <div class="dc"><h3>Where the money goes</h3><p class="cap">Approved spend by category.</p><div>${bars(cats,x=>x.k)}</div></div>
    <div class="dc"><h3>Claims waiting longest</h3><p class="cap">Time since the last step. Tap one to open it.</p><div class="wl">${wlH}</div></div>
    <div class="dc"><h3>How long approvals take</h3><p class="cap">Average time at each step, for claims in this period.</p><div>${spH}</div></div>
    <div class="dc"><h3>Policy exceptions</h3><p class="cap">Claims in this period, by count and amount.</p><div>${exH}</div></div>
    <div class="dc"><h3>Top claimants</h3><p class="cap">Approved spend by employee.</p><div>${bars(ppl,x=>nm(x.k))}</div></div>
    <div class="dc wide"><h3>Event budgets against spend</h3><p class="cap">All-time approved spend per event${bva.length<evRows.filter(x=>x.sp||x.pe||x.b).length?', top 8':''}.</p><div class="key"><span><i></i>Approved spend</span><span><i class="mk"></i>Budget</span></div><div class="bva">${bvaH}</div></div>
  </div>`;
  out.querySelector('.dhead').textContent=head;
  const ch=out.querySelector('.chart'),tip=ch.querySelector('.tip');
  const show=el=>{tip.innerHTML='<b></b><span></span><br><span class="mute"></span>';tip.querySelector('b').textContent=el.dataset.tv;tip.querySelectorAll('span')[0].textContent=el.dataset.tl;tip.querySelectorAll('span')[1].textContent=el.dataset.tn;tip.hidden=false;const w=tip.offsetWidth,cw=ch.clientWidth;let x=el.offsetLeft+el.offsetWidth/2;x=Math.min(Math.max(x,w/2),cw-w/2);tip.style.left=x+'px'};
  $$('.colw',ch).forEach(el=>{el.addEventListener('pointerenter',()=>show(el));el.addEventListener('focus',()=>show(el));el.addEventListener('pointerleave',()=>tip.hidden=true);el.addEventListener('blur',()=>tip.hidden=true)});
}
function drawEv(r){
  $('#addEv').hidden=!r.fin;$('#bulkEv').hidden=!r.fin;
  const E=[...S.events.entries()];
  E.sort((a,b)=>(+(b[1].open!==false))-(+(a[1].open!==false))||String(b[1].date||'').localeCompare(String(a[1].date||'')));
  const out=$('#evOut');
  if(!S.ready&&!E.length){out.innerHTML='<p class="mute">Loading…</p>';return}
  if(!E.length){out.innerHTML=`<div class="empty"><h3>No events yet</h3><p class="mute">Add events or projects so people can tag bills to them, with a client, project code and budget. Flowers, event logistics and venue transport must be tagged to an event.</p>${r.fin?'<div class="acts"><button class="btn pri" data-goev="1">+ New event</button><button class="btn ghost" data-bulk="1">Add several from Excel</button></div>':''}</div>`;return}
  const L=live();
  out.innerHTML=`<div class="evs">${E.map(([k,e])=>{
    const C=L.filter(c=>c.ev===k);const sp=sum(C.filter(c=>['approved','paid'].includes(c.st))),pe=sum(C.filter(c=>PENDING.includes(c.st)));
    const b=+e.budget||0;const mx=Math.max(b,sp+pe,1);const open=e.open!==false;
    const meta=[e.client,e.code&&'Code '+e.code,e.date&&fd(e.date)].filter(Boolean);
    return `<article class="ev${open?'':' closed'}"><div class="evh"><h3>${esc(e.name)}</h3>${open?'':'<span class="chip off">Closed</span>'}</div>
      ${meta.length?`<div class="evf mute">${meta.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`:''}
      <div class="bar" title="Approved and pending spend"><i style="width:${(sp/mx*100).toFixed(1)}%"></i><i class="m" style="width:${(pe/mx*100).toFixed(1)}%"></i></div>
      <p><b>${esc(inr(sp))}</b> approved${b?` of ${esc(inr(b))} budget`:''}<span class="mute"> · ${esc(inr(pe))} being approved</span>${b&&sp+pe>b?' <span class="chip bad">Over budget</span>':''}</p>
      <div class="acts"><button class="btn ghost" data-see="${esc(k)}">See ${C.filter(c=>c.st!=='withdrawn').length} claims</button>${r.fin?`<button class="btn ghost" data-edit-ev="${esc(k)}">Edit</button><button class="btn ghost" data-tog-ev="${esc(k)}">${open?'Close':'Reopen'}</button>`:''}</div></article>`;
  }).join('')}</div>`;
}

/* ---------- policy ---------- */
function limitsCard(g){
  if(!g)return'';
  const row=(l,v,n)=>`<tr><td>${l}</td><td class="r"><b>${v}</b></td><td class="mute">${n||''}</td></tr>`;
  const m=k=>esc(inr(capFor('meal',g,k)));
  return `<section class="lim"><h3>Your limits</h3><p class="mute">For your grade: ${esc(gradeL(g))}.</p><table class="tbl"><tbody>
    ${row('Air ticket',esc(inr(capFor('travel_air',g))),g==='ops'?'Economy, only when approved in advance':'Economy, per ticket')}
    ${row('Train ticket',esc(inr(capFor('travel_rail',g))),'per ticket')}
    ${row('Hotel',esc(inr(capFor('hotel',g))),'per room per night')}
    ${row('Breakfast · lunch · dinner',`${m('breakfast')} · ${m('lunch')} · ${m('dinner')}`,'per meal, outside office')}
    ${row('Meals for a whole day',m('day'),'in total')}
    ${row('Own two-wheeler · own car','₹4 · ₹10','per km')}
    ${row('Client lunch or dinner','Actual cost','with your head of department’s approval in advance')}
  </tbody></table><p class="mute" style="font-size:14px">Above a cap, the website asks for a reason and the claim also needs Management approval. Claims above ₹15,000 always go to Management after Finance.</p></section>`;
}
function polBlock(b){
  if(b.t==='p')return`<p>${esc(b.x)}</p>`;
  if(b.t==='h')return`<h4>${esc(b.x)}</h4>`;
  if(b.t==='ul')return`<ul>${(b.items||[]).map(i=>`<li>${esc(i)}</li>`).join('')}</ul>`;
  if(b.t==='table')return`<div class="tw"><table class="tbl pt"><thead><tr>${(b.head||[]).map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${(b.rows||[]).map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return'';
}
function drawPolicy(){
  const out=$('#polOut');const P=S.policy;const m=S.mine||{};
  const key=JSON.stringify([!!P,P&&P.version,m.ack,m.grade]);if(out.dataset.h===key)return;out.dataset.h=key;
  if(!P){out.innerHTML=`${limitsCard(m.grade)}<div class="empty"><p class="mute">The full expense policy hasn’t been added to the website yet.</p></div>`;return}
  const ack=m.ack?`<div class="ackd">You accepted this policy on ${esc(ft(Date.parse(m.ack)))}.</div>`:`<div class="ackbox"><p><b>Before your first claim:</b> read the policy and confirm you’ll follow it.</p><button class="btn pri" data-ack="1">I have read and accept the policy</button></div>`;
  out.innerHTML=`<div class="polh"><p class="mute">${esc(P.company||'')}</p><h2>${esc(P.title||'Expense policy')}</h2>${P.effective?`<p class="mute">Effective ${esc(fd(P.effective))}</p>`:''}</div>
  ${m.ack?'':ack}
  ${limitsCard(m.grade)}
  <nav class="toc" aria-label="Policy sections">${P.sections.map(s=>`<a href="#pol-${esc(s.n)}">${esc(s.n)}. ${esc(s.h)}</a>`).join('')}</nav>
  <div class="pol">${P.sections.map(s=>`<section id="pol-${esc(s.n)}"><h3>${esc(s.n)}. ${esc(s.h)}</h3>${(s.blocks||[]).map(polBlock).join('')}</section>`).join('')}</div>
  ${ack}`;
}

/* ---------- team ---------- */
function drawTeam(){
  const issues=setupIssues();
  $('#chkOut').innerHTML=issues.length?`<ul class="issues">${issues.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="okline">✓ Everyone has a department and grade, and approvals are covered.</p>';
  const busy=el=>el.contains(document.activeElement)&&document.activeElement.matches('input,select');
  const ul=$('#memList');
  const M=[...S.people.values()].sort((a,b)=>(a.role==='owner'?-1:b.role==='owner'?1:0)||(a.name||a.email).localeCompare(b.name||b.email));
  const q=S.memQ.trim().toLowerCase();const shown=q?M.filter(p=>[p.name,p.email,p.dept,p.empId].join(' ').toLowerCase().includes(q)):M;
  const dOpts=v=>`<option value="">Department…</option>${S.depts.map(d=>`<option${d.name===v?' selected':''}>${esc(d.name)}</option>`).join('')}`;
  const gOpts=v=>`<option value="">Grade…</option>${GRADES.map(([k,l])=>`<option value="${k}"${k===v?' selected':''}>${esc(l)}</option>`).join('')}`;
  const h=shown.map(p=>`<li class="mrow" data-em="${esc(p.email)}"><div class="mm"><b>${esc(p.name||p.email)}</b><span class="mute">${esc(p.name?p.email:'Name not set yet')}</span></div>
    <div class="mf">${p.role==='owner'?'<span class="chip">Owner · Finance</span>':`<select data-mf="role" aria-label="Role"><option value="member"${p.role==='member'?' selected':''}>Employee</option><option value="finance"${p.role==='finance'?' selected':''}>Finance</option></select>`}
    <select data-mf="dept" aria-label="Department">${dOpts(p.dept)}</select><select data-mf="grade" aria-label="Grade">${gOpts(p.grade)}</select>
    <input data-mf="emp_id" value="${esc(p.empId)}" placeholder="Employee ID" maxlength="40" aria-label="Employee ID" autocomplete="off">
    <label class="chk"><input type="checkbox" data-mf="approver"${p.approver?' checked':''}> Management approver</label>
    ${p.role==='owner'?'':`<button class="btn ghost sm" data-rm-mem="${esc(p.email)}">Remove</button>`}</div>
    ${!p.dept||!p.grade?'<span class="warn">Needs a department and grade to submit claims</span>':''}</li>`).join('');
  if(ul.dataset.h!==h&&!busy(ul)){ul.dataset.h=h;ul.innerHTML=h||'<li class="mute">Nobody matches.</li>'}
  $('#memCount').textContent=`${M.length} ${M.length===1?'person':'people'}`;
  const md=$('#mDept'),mdh=dOpts('');if(md.dataset.h!==mdh){const cur=md.value;md.innerHTML=mdh;md.value=cur;md.dataset.h=mdh}const mg=$('#mGrade');if(!mg.dataset.h){mg.innerHTML=gOpts('');mg.dataset.h='1'}
  const pOpts=(v,none)=>`<option value="">${none}</option>${M.map(p=>`<option value="${esc(p.email)}"${p.email===v?' selected':''}>${esc(p.name?p.name+' · '+p.email:p.email)}</option>`).join('')}`;
  const dl=$('#deptList');
  const dh=S.depts.map(d=>{const n=M.filter(p=>p.dept===d.name).length;return`<li data-dept="${esc(d.name)}"><div class="mm"><b>${esc(d.name)}</b><span class="mute">${n} ${n===1?'person':'people'}${d.head?'':' · no head: a Management approver reviews'}</span></div><div class="mf"><label><span>Functional head</span><select data-df="head_email">${pOpts(d.head,'No functional head')}</select></label><label><span>Alternate</span><select data-df="alt_email">${pOpts(d.alt,'No alternate')}</select></label></div></li>`}).join('');
  if(dl.dataset.h!==dh&&!busy(dl)){dl.dataset.h=dh;dl.innerHTML=dh}
}

/* ---------- sheets ---------- */
const ov=$('#ov'),sb=$('#sb');
function openSheet(html,k,extra){S.sheet={k,...(extra||{})};sb.innerHTML=html;ov.hidden=false;document.body.style.overflow='hidden';sb.scrollTop=0;sb.focus({preventScroll:true})}
function closeSheet(){const s=S.sheet;S.sheet=null;if(s&&s.cleanup)s.cleanup();ov.hidden=true;sb.innerHTML='';document.body.style.overflow=''}
ov.addEventListener('click',e=>{if(e.target.closest('[data-close]')){closeSheet();return}if(e.target===ov&&S.sheet&&S.sheet.k==='detail')closeSheet()});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!$('#lb').hidden){$('#lb').hidden=true;return}if(S.sheet)closeSheet()});
$('#lb').addEventListener('click',()=>{$('#lb').hidden=true});

function thumb(f,i,rm){
  const x=rm?`<button type="button" class="rm" data-rmf="${i}" aria-label="Remove bill ${i+1}">×</button>`:'';
  const p=esc(f.id);
  return f.t==='application/pdf'?`<span class="th pdf"><a data-path="${p}" href="#" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;display:grid;place-items:center;width:100%;height:100%"><span>PDF<small>${esc(f.n||'Bill '+(i+1))}</small></span></a>${x}</span>`:`<span class="th"><img data-path="${p}" alt="Bill ${i+1}" style="cursor:zoom-in">${x}</span>`;
}
async function fillUrls(root){
  const els=$$('[data-path]',root);const now=Date.now();
  const need=[...new Set(els.map(e=>e.dataset.path))].filter(p=>{const u=S.urls.get(p);return!u||now-u.t>45*60e3});
  if(need.length){try{const m=await API.fileUrls(need);for(const[k,v]of Object.entries(m))S.urls.set(k,{u:v,t:now})}catch(e){}}
  for(const e of els){const u=S.urls.get(e.dataset.path);if(!u){if(e.tagName==='IMG')e.alt='Bill not available';continue}if(e.tagName==='IMG'){if(e.getAttribute('src')!==u.u)e.src=u.u;e.dataset.img=u.u}else e.href=u.u}
}
function openDetail(id){S.sheet={k:'detail',id};ov.hidden=false;document.body.style.overflow='hidden';drawDetail();sb.scrollTop=0;sb.focus({preventScroll:true})}
function nextLine(c){
  const my=myStep(c);if(my)return my==='finance'?'Waiting for your Finance check':my==='mgmt'?'Waiting for your approval':'Waiting for your review';
  if(c.st==='pending_head'){if(path(c)==='head'){const d=deptOf(c.dept);return`Waiting for ${nm(d.head)}${d.alt?` or ${nm(d.alt)}`:''}, ${c.dept}`}return'Waiting for a Management approver to review it'}
  if(c.st==='pending_finance')return'Waiting for the Finance check';
  if(c.st==='pending_mgmt')return'Waiting for Management approval';
  if(c.st==='approved')return'To be paid on '+payDayL();
  return'';
}
function drawDetail(){
  const c=S.claims.get(S.sheet.id);if(!c){closeSheet();return}
  const ev=S.events.get(c.ev);const mine=c.by===S.me;const step=myStep(c);const r=roles();
  const canPay=c.st==='approved'&&r.fin&&!mine;
  const canEdit=mine&&['pending_head','rejected'].includes(c.st);
  const canWd=mine&&[...PENDING,'rejected'].includes(c.st);
  const files=c.files||[];const f=flags(c,!!step||r.fin);const dup=step||r.fin?dupOf(c):[];
  const kv=[['Employee',nm(c.by)+(S.people.get(c.by)?.empId?' · '+S.people.get(c.by).empId:'')],['Department',c.dept],['Grade',gradeL(c.grade)],['Category',catL(c.cat)],['Bill date',fd(c.date)],
    ['Journey',c.rf||c.rt?`${c.rf} → ${c.rt}`:''],['Location',c.loc],['Stay',c.cat==='hotel'&&c.from?`${fd(c.from)} to ${fd(c.to)} · ${dayN(c.to)-dayN(c.from)} night${dayN(c.to)-dayN(c.from)===1?'':'s'}`:''],['Meal',c.meal?mealL(c.meal):''],['Distance',c.km!=null?`${c.km} km × ₹${RULE.km[c.cat]||'?'}`:''],
    ['Policy cap',c.cap!=null?inr(c.cap)+(c.exc?` · over by ${inr(c.amt-c.cap)}`:' · within cap'):''],['Exception reason',c.excR],['Approved in advance',c.pre],['Attendees',c.att],['Late claim reason',c.late],
    ['Event or project',ev?ev.name:''],['Client',ev&&ev.client],['Project code',ev&&ev.code],['Cost centre',c.cc],['Paid via',c.mode],['Invoice no.',c.inv],['Payment ref',c.paidRef?c.paidRef+(c.paidOn?' · '+fd(c.paidOn):''):''],['Note',c.note]].filter(x=>x[1]);
  const keep=sb.scrollTop;
  sb.innerHTML=`<div class="shh"><div><span class="mute">${esc(c.ref||'')}</span><h2 class="num" style="font-size:40px;margin-top:4px">${esc(inr(c.amt))}</h2></div><button class="x" data-close aria-label="Close">×</button></div>
  <p class="dsc"><b>${esc(c.desc)}</b></p>
  <p><span class="chip ${STC[c.st]||''}">${esc(stL(c))}</span> <span class="mute">${esc(nextLine(c))}</span></p>
  ${f.length?`<p class="flags" style="margin-top:8px">${chips(f)}</p>`:''}
  ${dup.length?`<p class="warnl">Possible duplicate of ${dup.slice(0,3).map(x=>`<button class="linkbtn" data-open="${esc(x.id)}">${esc(x.ref)}</button>`).join(', ')}: same ${dup.some(x=>x.inv&&x.inv.trim().toLowerCase()===String(c.inv).trim().toLowerCase())?'invoice number and amount':'employee, amount, date and category'}.</p>`:''}
  ${c.st==='rejected'&&c.back?`<p class="back" style="margin-top:10px">Sent back: ${esc(c.back)}</p>`:''}${c.st==='declined'&&c.back?`<p class="back" style="margin-top:10px">Rejected: ${esc(c.back)}</p>`:''}
  <dl class="kv">${kv.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  <h3 class="sub">Bills</h3>
  ${files.length?`<div class="thumbs">${files.map((x,i)=>thumb(x,i)).join('')}</div>`:`<p class="mute">${RULE.km[c.cat]?'No bill needed for mileage.':c.nobill?'No bill. See the note for why.':'No bills attached.'}</p>`}
  <h3 class="sub">History</h3>
  <ol class="tl">${(c.hist||[]).map(h=>`<li><b>${esc(ACT[h.a]||h.a)}</b> <span class="mute">${h.a==='auto'?'':esc(nm(h.by))+' · '}${esc(ft(h.at))}</span>${h.n?`<span class="tn">${esc(h.n)}</span>`:''}</li>`).join('')}</ol>
  <div class="acts">${step?`<button class="btn pri" id="dOk">${step==='finance'?'Checked, approve':'Approve'}</button><button class="btn ghost" id="dBack">Send back</button><button class="btn ghost" id="dDec">Reject</button>`:''}${canPay?'<button class="btn pri" id="dPay">Mark reimbursed</button>':''}${canEdit?`<button class="btn ${c.st==='rejected'?'pri':'ghost'}" id="dEdit">${c.st==='rejected'?'Fix and resubmit':'Edit'}</button>`:''}${canWd?'<button class="btn ghost" id="dWd">Withdraw</button>':''}</div>`;
  sb.scrollTop=keep;fillUrls(sb);
  const on=(id,fn)=>{const b=$('#'+id,sb);if(b)b.onclick=fn};
  on('dOk',async e=>{e.currentTarget.disabled=true;await approve(c.id)});
  on('dBack',()=>openBack(c.id,'back'));
  on('dDec',()=>openBack(c.id,'decline'));
  on('dPay',()=>openPay([c.id]));
  on('dEdit',()=>openClaimForm(c.id));
  on('dWd',async e=>{const b=e.currentTarget;if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to withdraw';return}b.disabled=true;if(!await call(()=>API.withdraw(c.id),'Claim withdrawn.'))b.disabled=false});
}
async function approve(id){
  try{const nx=await API.approve(id);toast({pending_finance:'Approved. It has gone to Finance for checking.',pending_mgmt:'Checked. It has gone to Management for approval.',approved:`Approved. It will be paid on ${payDayL()}.`}[nx]||'Approved.');refresh(true);return true}
  catch(e){toast(errMsg(e),true);refresh(true);return false}
}
function openBack(id,kind){
  const c=S.claims.get(id);if(!c)return;const dec=kind==='decline';
  openSheet(`<form id="bf" novalidate><div class="shh"><h2>${dec?'Reject claim':'Send back'}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <p class="mute">${esc(nm(c.by))} · ${esc(c.desc)} · ${esc(inr(c.amt))}</p>
  ${dec?'<p>Rejecting is final: the employee can’t fix and resubmit it. Use <b>Send back</b> instead if something can be corrected.</p>':''}
  <label>${dec?'Why is it being rejected?':'What needs fixing?'}<textarea id="bReason" rows="3" maxlength="300" placeholder="${dec?'e.g. Personal expense, not reimbursable under section 7.2':'e.g. Bill is unreadable, please upload a clearer photo'}"></textarea></label>
  <p id="bErr" class="err"></p><div class="acts"><button class="btn pri">${dec?'Reject claim':'Send back'}</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'back');
  $('#bf').onsubmit=async e=>{e.preventDefault();const n=$('#bReason').value.trim();if(!n){$('#bErr').textContent=dec?'Add the reason for rejecting it.':'Add a short reason so they know what to fix.';return}
    const cur=S.claims.get(id);if(!cur||!myStep(cur)){toast('This claim has already moved on.');closeSheet();return}
    const btn=$('#bf .btn.pri');btn.disabled=true;
    try{await(dec?API.decline(id,n):API.sendBack(id,n));closeSheet();toast(dec?'Claim rejected.':'Sent back to the employee.');refresh(true)}catch(err){$('#bErr').textContent=errMsg(err);btn.disabled=false}};
}
function openPay(ids){
  const L=ids.map(i=>S.claims.get(i)).filter(c=>c&&c.st==='approved'&&c.by!==S.me);if(!L.length){toast('Nothing left to pay here.');return}
  const who=L[0].by;
  openSheet(`<form id="pf" novalidate><div class="shh"><h2>Mark reimbursed</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <p>Record the payout to <b>${esc(nm(who))}</b> for ${L.length} claim${L.length>1?'s':''}.</p>
  <ul class="mute" style="margin:0;padding-inline-start:20px">${L.map(c=>`<li>${esc(c.ref)} · ${esc(c.desc)} · ${esc(inr(c.amt))}</li>`).join('')}</ul>
  <div class="total"><span>Total</span><b class="num" style="font-size:26px">${esc(inr(sum(L)))}</b></div>
  <div class="two"><label><span>Payment reference</span><input id="pRef" placeholder="UTR, UPI ref or payroll batch" maxlength="80" autocomplete="off"></label><label>Paid on<input id="pDate" type="date" value="${today()}"></label></div>
  <p class="mute">This only records the payment here. Send the money through your bank or payroll as usual. The policy’s payment day is the 15th.</p>
  <p id="pErr" class="err"></p><div class="acts"><button class="btn pri">Mark ${L.length} as reimbursed</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'pay');
  $('#pf').onsubmit=async e=>{e.preventDefault();const ref=$('#pRef').value.trim(),on=$('#pDate').value;if(!ref){$('#pErr').textContent='Add the payment reference so the record can be traced.';return}
    const btn=$('#pf .btn.pri');btn.disabled=true;
    try{const n=await API.markPaid(L.map(c=>c.id),ref,on);closeSheet();toast(n?`${n} claim${n>1?'s':''} marked reimbursed.`:'Nothing was left to mark.');refresh(true)}catch(err){$('#pErr').textContent=errMsg(err);btn.disabled=false}};
}

/* ---------- claim form ---------- */
async function prep(file){
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){if(file.size>32*1024*1024)throw{code:'too_large'};return{blob:file,type:'application/pdf'}}
  if(file.type.startsWith('image/')||/\.(heic|heif|jpe?g|png|webp|gif)$/i.test(file.name)){
    try{const bmp=await createImageBitmap(file);const k=Math.min(1,1800/Math.max(bmp.width,bmp.height));const cv=document.createElement('canvas');cv.width=Math.round(bmp.width*k);cv.height=Math.round(bmp.height*k);cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);const b=await new Promise(r=>cv.toBlob(r,'image/jpeg',.82));if(b)return{blob:b,type:'image/jpeg'}}catch(e){}
    if(['image/jpeg','image/png','image/webp','image/gif'].includes(file.type))return{blob:file,type:file.type};
    throw{code:'fmt'};
  }
  throw{code:'kind'};
}
const upErr=e=>{const c=e&&e.code;if(c==='fmt')return'That photo format can’t be read here. Please use JPG, PNG or PDF.';if(c==='kind')return'Only photos and PDFs can be attached.';if(c==='too_large'||/maximum allowed size|too large/i.test(e&&e.message||''))return'That file is over 32 MB.';return errMsg(e)};
function openClaimForm(id){
  const m=S.mine;if(!m)return;
  if(!m.dept||!m.grade){openSheet(`<div class="shh"><h2>New claim</h2><button class="x" data-close aria-label="Close">×</button></div><p>Your department and grade aren’t set yet. They decide who reviews your claims and which policy limits apply.</p><p class="mute" style="margin-top:10px">${S.owner?'Set them for yourself on the Team tab.':`Ask ${esc(ownerName())} to set them on the Team tab.`}</p><div class="acts">${S.owner?'<button class="btn pri" data-tab="team">Open Team</button>':''}</div>`,'info');return}
  if(S.policy&&!m.ack){toast('Read and accept the expense policy first.');if(S.sheet)closeSheet();location.hash='policy';setTab('policy');return}
  const c=id?S.claims.get(id):null;
  const evs=[...S.events.entries()].filter(([k,e])=>e.open!==false||k===c?.ev).sort((a,b)=>a[1].name.localeCompare(b[1].name));
  const F={files:c?[...(c.files||[])]:[],fresh:[],busy:0};const needName=!m.name;
  const g=m.grade;const v=k=>esc(c?.[k]??'');
  const catOpts=`<option value="">Choose…</option>${CAT_GROUPS.map(([gl,l])=>`<optgroup label="${esc(gl)}">${l.map(([k,n])=>`<option value="${k}"${c&&c.cat===k?' selected':''}>${esc(n)}</option>`).join('')}</optgroup>`).join('')}`;
  openSheet(`<form id="cf" novalidate><div class="shh"><h2>${c?(c.st==='rejected'?'Fix and resubmit':'Edit claim'):'New claim'}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  ${c&&c.st==='rejected'&&c.back?`<p class="back">Sent back: ${esc(c.back)}</p>`:''}
  <label>What was it for?<select id="cCat">${catOpts}</select></label>
  <p id="cHint" class="hint" hidden></p>
  <div id="cRest">
  ${needName?`<label><span>Your name <span class="opt">shown to approvers and Finance</span></span><input id="cName" maxlength="60" autocomplete="name"></label>`:''}
  <label><span>Business purpose</span><input id="cDesc" maxlength="140" placeholder="e.g. Site visit for Sharma wedding décor" value="${v('desc')}" autocomplete="off"></label>
  <label id="evL"><span>Event or project <span class="opt" id="evOpt">optional</span></span><select id="cEv"><option value="">${evs.length?'Not for a specific event':'No events set up yet'}</option>${evs.map(([k,e])=>`<option value="${esc(k)}"${k===c?.ev?' selected':''}>${esc(e.name)}${e.client?' · '+esc(e.client):''}</option>`).join('')}</select></label>
  <div class="two" id="routeL"><label>From<input id="cRf" maxlength="120" placeholder="Start point" value="${v('rf')}" autocomplete="off"></label><label>To<input id="cRt" maxlength="120" placeholder="Destination" value="${v('rt')}" autocomplete="off"></label></div>
  <label><span>Location <span class="opt" id="locOpt">optional</span></span><input id="cLoc" maxlength="120" placeholder="City, store or venue" value="${v('loc')}" autocomplete="off"></label>
  <div class="two" id="stayL"><label>Check-in<input id="cFrom" type="date" value="${v('from')}" max="${today()}"></label><label>Check-out<input id="cTo" type="date" value="${v('to')}"></label></div>
  <label id="mealL">Meal<select id="cMeal"><option value="">Choose…</option>${MEALS.map(([k,l])=>`<option value="${k}"${c&&c.meal===k?' selected':''}>${l}</option>`).join('')}</select></label>
  <label id="kmL">Kilometres travelled<input id="cKm" type="number" inputmode="decimal" min="0" step="0.1" value="${c&&c.km!=null?esc(c.km):''}"></label>
  <div class="two"><label id="amtL">Amount (₹)<input id="cAmt" type="number" inputmode="decimal" min="0" step="0.01" value="${c&&!RULE.km[c.cat]?esc(c.amt):''}"></label><label>Bill date<input id="cDate" type="date" value="${esc(c?.date||today())}" max="${today()}"></label></div>
  <p id="cCap" class="cap2" hidden></p>
  <label id="excL"><span>Why is it above the cap? <span class="opt">goes to Management</span></span><textarea id="cExc" rows="2" maxlength="400" placeholder="e.g. Only safe hotel near the venue for a 5 am installation">${v('excR')}</textarea></label>
  <label id="preL"><span>Approved in advance by <span class="opt">name, how and when</span></span><input id="cPre" maxlength="300" placeholder="e.g. Rahul (HOD) on WhatsApp, 12 Dec" value="${v('pre')}" autocomplete="off"></label>
  <label id="attL"><span>Who attended</span><textarea id="cAtt" rows="2" maxlength="400" placeholder="Client names and company, and colleagues present">${v('att')}</textarea></label>
  <label id="lateL"><span>Why is this claim late? <span class="opt">claims are due within 7 days</span></span><input id="cLate" maxlength="300" value="${v('late')}" autocomplete="off"></label>
  <p id="cRoute" class="mute" style="font-size:14px"></p>
  <div class="two"><label>Paid via<select id="cMode">${['UPI','Card','Cash','Bank transfer'].map(x=>`<option${x===(c?.mode||'UPI')?' selected':''}>${x}</option>`).join('')}</select></label><label><span>Bill or invoice no. <span class="opt">optional</span></span><input id="cInv" maxlength="60" value="${v('inv')}" autocomplete="off"></label></div>
  <label><span>Cost centre or project code <span class="opt">optional</span></span><input id="cCc" maxlength="60" value="${v('cc')}" autocomplete="off"></label>
  <fieldset id="billsL"><legend>Bills and receipts</legend><div id="cFiles" class="thumbs"></div>
    <label class="btn ghost up"><input id="cFile" type="file" accept="image/*,application/pdf" multiple hidden>Add photo or PDF</label>
    <p id="cUp" class="mute" style="font-size:14px"></p>
    <p id="nbNote" class="mute" style="font-size:14px" hidden>No receipt? You can submit without one. Explain the expense in the note below.</p></fieldset>
  <label><span>Note for approvers <span class="opt" id="noteOpt">optional</span></span><textarea id="cNote" rows="2" maxlength="500">${v('note')}</textarea></label>
  </div>
  <p id="cErr" class="err"></p>
  <div class="acts"><button class="btn pri" id="cSave">${c?(c.st==='rejected'?'Resubmit':'Save changes'):'Submit claim'}</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'claim',{cleanup:()=>{F.fresh.forEach(a=>API.removeFile(a).catch(()=>{}))}});
  const show=(id,on)=>{$('#'+id).hidden=!on};
  const amount=()=>{const cat=$('#cCat').value;if(RULE.km[cat]){const km=parseFloat($('#cKm').value);return km>0?Math.round(km*RULE.km[cat]*100)/100:0}return Math.round(parseFloat($('#cAmt').value)*100)/100||0};
  const nights=()=>{const n=dayN($('#cTo').value)-dayN($('#cFrom').value);return n>0?n:0};
  const capNow=()=>{const cat=$('#cCat').value;let cap=capFor(cat,g,$('#cMeal').value);if(cap!=null&&cat==='hotel'){const n=nights();cap=n?cap*n:null}return cap};
  function sync(){
    const cat=$('#cCat').value;const has=!!cat;
    $('#cRest').hidden=!has;$('#cHint').hidden=!HINT[cat];$('#cHint').textContent=HINT[cat]||'';
    show('evL',evs.length>0||RULE.ev.has(cat));$('#evOpt').textContent=RULE.ev.has(cat)?'required: must be within an approved event budget':'optional';
    show('routeL',RULE.route.has(cat));$('#locOpt').textContent=RULE.loc.has(cat)?'':'optional';
    show('stayL',cat==='hotel');show('mealL',cat==='meal');show('kmL',!!RULE.km[cat]);show('amtL',!RULE.km[cat]);show('attL',RULE.att.has(cat));
    const amt=amount();const cap=capNow();const over=cap!=null&&amt>cap;
    const cp=$('#cCap');let t='';
    if(RULE.km[cat])t=amt?`Amount: ${inr(amt)} (${$('#cKm').value} km × ₹${RULE.km[cat]}). No bill needed, but include the start point, destination and purpose.`:`Paid at ₹${RULE.km[cat]} per km.`;
    else if(cat==='hotel'){const base=capFor('hotel',g);const n=nights();t=`Your cap: ${inr(base)} per night${n?` × ${n} night${n>1?'s':''} = ${inr(base*n)}`:''}.`}
    else if(cat==='meal'&&$('#cMeal').value)t=`Your cap: ${inr(cap)} for ${$('#cMeal').value==='day'?'the whole day':mealL($('#cMeal').value).toLowerCase()}.`;
    else if(cap!=null)t=`Your cap: ${inr(cap)} per ticket.`;
    if(over)t+=` This is ${inr(amt-cap)} over. Explain why below; it will also need Management approval.`;
    cp.textContent=t;cp.hidden=!t;cp.classList.toggle('over',over);
    show('excL',over);
    const preReq=RULE.pre.has(cat)||amt>PREAMT||(cat==='travel_air'&&g==='ops');show('preL',preReq);
    const last=cat==='hotel'?$('#cTo').value:$('#cDate').value;const late=last&&dayN(today())-dayN(last)>LATEDAYS;show('lateL',!!late);
    const mg=amt>MOREMGMT||over||RULE.mgmt.has(cat);
    const d=deptOf(m.dept);const rp=d&&d.head&&S.me!==d.head&&S.me!==d.alt?`${nm(d.head)} (${m.dept})`:'a Management approver';
    $('#cRoute').textContent=`Goes to ${rp} for review, then Finance${mg&&rp!=='a Management approver'?', then Management':''}. Payments go out on the 15th.`;
    const noBill=RULE.noBill.has(cat),km=!!RULE.km[cat];
    show('billsL',!km);show('nbNote',noBill&&!F.files.length);$('#noteOpt').textContent=noBill&&!F.files.length?'required without a bill':'optional';
  }
  ['cCat','cMeal','cFrom','cTo','cDate'].forEach(i=>$('#'+i).addEventListener('change',sync));
  ['cAmt','cKm','cFrom','cTo','cDate'].forEach(i=>$('#'+i).addEventListener('input',sync));
  const df=()=>{$('#cFiles').innerHTML=F.files.map((f,i)=>thumb(f,i,true)).join('');fillUrls($('#cFiles'));$$('[data-rmf]',$('#cFiles')).forEach(b=>b.onclick=()=>{const f=F.files.splice(+b.dataset.rmf,1)[0];if(f&&F.fresh.includes(f.id)){F.fresh=F.fresh.filter(x=>x!==f.id);API.removeFile(f.id).catch(()=>{})}df();sync()})};df();sync();
  const upNote=$('#cUp');
  $('#cFile').onchange=async e=>{
    const fs=[...e.target.files];e.target.value='';
    F.busy++;$('#cSave').disabled=true;
    for(const f of fs){upNote.textContent='Uploading '+f.name+'…';
      try{const p=await prep(f);const res=await API.upload(p.blob,p.type,f.name.slice(0,80));S.urls.set(res.id,{u:URL.createObjectURL(p.blob),t:Infinity});F.files.push(res);F.fresh.push(res.id);df();sync();upNote.textContent=''}
      catch(err){upNote.textContent=upErr(err);break}}
    F.busy--;if(!F.busy)$('#cSave').disabled=false;
  };
  $('#cf').onsubmit=async e=>{
    e.preventDefault();const err=$('#cErr');err.textContent='';
    const cat=$('#cCat').value,val=i=>$('#'+i).value.trim(),vis=i=>!$('#'+i).hidden;
    if(!cat)return err.textContent='Choose what the expense was for.';
    const myName=needName?val('cName'):'';
    if(needName&&!myName)return err.textContent='Add your name so Finance knows who to reimburse.';
    if(!val('cDesc'))return err.textContent='Add the business purpose.';
    if(RULE.ev.has(cat)&&!$('#cEv').value)return err.textContent='Choose the event or project this belongs to.';
    if(RULE.route.has(cat)&&(!val('cRf')||!val('cRt')))return err.textContent='Add where the journey started and ended.';
    if(RULE.loc.has(cat)&&!val('cLoc'))return err.textContent='Add the location.';
    if(cat==='hotel'&&!nights())return err.textContent='Add the check-in and check-out dates.';
    if(cat==='meal'&&!$('#cMeal').value)return err.textContent='Choose which meal this was.';
    const amt=amount();if(!(amt>0))return err.textContent=RULE.km[cat]?'Enter the kilometres travelled.':'Enter the amount in rupees.';
    if(!$('#cDate').value)return err.textContent='Add the bill date.';
    if(vis('excL')&&!val('cExc'))return err.textContent='Explain why it’s above the policy cap.';
    if(vis('preL')&&!val('cPre'))return err.textContent='This needs approval in advance. Add who approved it and when.';
    if(RULE.att.has(cat)&&!val('cAtt'))return err.textContent='List who attended.';
    if(vis('lateL')&&!val('cLate'))return err.textContent='Add a reason for the late claim.';
    if(F.busy)return err.textContent='Wait for the upload to finish.';
    if(!RULE.km[cat]&&!F.files.length){if(!RULE.noBill.has(cat))return err.textContent='Attach the bill or receipt. It’s required for this category.';if(!val('cNote'))return err.textContent='No bill? Add a note explaining the expense.'}
    const btn=$('#cSave');btn.disabled=true;
    const payload={category:cat,event_id:$('#cEv').value||null,descr:val('cDesc'),amount:amt,bill_date:$('#cDate').value,location:val('cLoc'),cost_centre:val('cCc'),mode:$('#cMode').value,inv:val('cInv'),note:val('cNote'),
      route_from:RULE.route.has(cat)?val('cRf'):'',route_to:RULE.route.has(cat)?val('cRt'):'',meal:cat==='meal'?$('#cMeal').value:'',attendees:RULE.att.has(cat)?val('cAtt'):'',
      preapproval:vis('preL')?val('cPre'):'',exception_reason:vis('excL')?val('cExc'):'',late_reason:vis('lateL')?val('cLate'):'',
      date_from:cat==='hotel'?$('#cFrom').value:null,date_to:cat==='hotel'?$('#cTo').value:null,km:RULE.km[cat]?parseFloat($('#cKm').value):null,
      files:RULE.km[cat]?[]:F.files.map(f=>({path:f.id,type:f.t,name:f.n}))};
    try{
      if(needName)await API.setMyName(myName);
      if(c)await API.editClaim(c.id,payload);else await API.submitClaim(payload);
    }catch(x){err.textContent=errMsg(x);btn.disabled=false;return}
    F.fresh=[];closeSheet();toast(c?(c.st==='rejected'?'Resubmitted.':'Changes saved.'):'Claim submitted.');refresh(true);if(!c&&S.tab!=='mine')location.hash='mine';
  };
}

function openEvForm(id){
  const e=id?S.events.get(id):null;
  openSheet(`<form id="ef" novalidate><div class="shh"><h2>${e?'Edit event':'New event'}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <label>Event or project name<input id="eName" maxlength="80" value="${esc(e?.name||'')}" placeholder="e.g. Sharma wedding, Udaipur" autocomplete="off"></label>
  <div class="two"><label><span>Client <span class="opt">optional</span></span><input id="eClient" maxlength="80" value="${esc(e?.client||'')}" autocomplete="off"></label><label><span>Project code <span class="opt">optional</span></span><input id="eCode" maxlength="40" value="${esc(e?.code||'')}" autocomplete="off"></label></div>
  <div class="two"><label><span>Event date <span class="opt">optional</span></span><input id="eDate" type="date" value="${esc(e?.date||'')}"></label><label><span>Approved budget (₹) <span class="opt">optional</span></span><input id="eBud" type="number" inputmode="decimal" min="0" step="1" value="${e&&e.budget?esc(e.budget):''}"></label></div>
  <p class="mute" style="font-size:14px">Claims tagged to an event still go to the claimant’s functional head, then Finance.</p>
  <p id="eErr" class="err"></p><div class="acts"><button class="btn pri" id="eSave">Save event</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'ev');
  $('#ef').onsubmit=async ev=>{ev.preventDefault();const name=$('#eName').value.trim();if(!name){$('#eErr').textContent='Give the event a name.';return}
    const data={name,client:$('#eClient').value.trim(),code:$('#eCode').value.trim(),event_date:$('#eDate').value||null,budget:Math.max(0,+$('#eBud').value||0)};
    const btn=$('#eSave');btn.disabled=true;
    try{await API.saveEvent(e?id:null,data);closeSheet();toast(e?'Event updated.':'Event added.');refresh(true)}catch(x){$('#eErr').textContent=errMsg(x);btn.disabled=false}};
}

/* ---------- Excel files ---------- */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
function zip(files){
  const enc=new TextEncoder(),parts=[],cent=[];let off=0;const d=new Date();
  const dt=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate(),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1);
  for(const f of files){
    const nb=enc.encode(f.name),db=enc.encode(f.text),crc=crc32(db);
    const l=new DataView(new ArrayBuffer(30));l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x0800,true);l.setUint16(10,tm,true);l.setUint16(12,dt,true);l.setUint32(14,crc,true);l.setUint32(18,db.length,true);l.setUint32(22,db.length,true);l.setUint16(26,nb.length,true);
    parts.push(new Uint8Array(l.buffer),nb,db);
    const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,tm,true);c.setUint16(14,dt,true);c.setUint32(16,crc,true);c.setUint32(20,db.length,true);c.setUint32(24,db.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
    cent.push(new Uint8Array(c.buffer),nb);off+=30+nb.length+db.length;
  }
  const cs=cent.reduce((a,x)=>a+x.length,0),z=new DataView(new ArrayBuffer(22));z.setUint32(0,0x06054b50,true);z.setUint16(8,files.length,true);z.setUint16(10,files.length,true);z.setUint32(12,cs,true);z.setUint32(16,off,true);
  return new Blob([...parts,...cent,new Uint8Array(z.buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const xesc=s=>String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const colL=n=>{let s='';n++;while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=(n-m-1)/26}return s};
const serial=(y,m,d,hh=0,mi=0)=>(Date.UTC(y,m-1,d,hh,mi)-Date.UTC(1899,11,30))/864e5;
const dSer=iso=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||'');return m?serial(+m[1],+m[2],+m[3]):null};
const tSer=ms=>{if(!ms)return null;const d=new Date(ms);return serial(d.getFullYear(),d.getMonth()+1,d.getDate(),d.getHours(),d.getMinutes())};
const XNS='http://schemas.openxmlformats.org',XHEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const XSTYLES=XHEAD+`<styleSheet xmlns="${XNS}/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd-mmm-yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/><numFmt numFmtId="166" formatCode="dd-mmm-yyyy hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFB8F5D0"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
function sheetXml(sh){
  const sty={d:2,m:3,dt:4};
  const cell=(v,t,ref,hd)=>{
    if(v==null||v==='')return'';
    if(hd)return`<c r="${ref}" t="inlineStr" s="1"><is><t>${xesc(v)}</t></is></c>`;
    if(t==='d'||t==='dt'||t==='m'||t==='n'){const n=+v;return typeof v==='number'&&isFinite(n)?`<c r="${ref}"${sty[t]?` s="${sty[t]}"`:''}><v>${n}</v></c>`:''}
    return`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  };
  const rows=[sh.cols.map(c=>c.h),...sh.rows];
  return XHEAD+`<worksheet xmlns="${XNS}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${sh.cols.map((c,i)=>`<col min="${i+1}" max="${i+1}" width="${c.w||14}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r,ri)=>`<row r="${ri+1}">${r.map((v,ci)=>cell(v,sh.cols[ci].t,colL(ci)+(ri+1),ri===0)).join('')}</row>`).join('')}</sheetData>${sh.rows.length?`<autoFilter ref="A1:${colL(sh.cols.length-1)}${rows.length}"/>`:''}</worksheet>`;
}
function xlsx(sheets){
  const dn=sheets.map((s,i)=>s.rows.length?`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xesc(s.name)}'!$A$1:$${colL(s.cols.length-1)}$${s.rows.length+1}</definedName>`:'').join('');
  return zip([
    {name:'[Content_Types].xml',text:XHEAD+`<Types xmlns="${XNS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`},
    {name:'_rels/.rels',text:XHEAD+`<Relationships xmlns="${XNS}/package/2006/relationships"><Relationship Id="rId1" Type="${XNS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
    {name:'xl/workbook.xml',text:XHEAD+`<workbook xmlns="${XNS}/spreadsheetml/2006/main" xmlns:r="${XNS}/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${xesc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets>${dn?`<definedNames>${dn}</definedNames>`:''}</workbook>`},
    {name:'xl/_rels/workbook.xml.rels',text:XHEAD+`<Relationships xmlns="${XNS}/package/2006/relationships">${sheets.map((s,i)=>`<Relationship Id="rId${i+1}" Type="${XNS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${XNS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`},
    {name:'xl/styles.xml',text:XSTYLES},
    ...sheets.map((s,i)=>({name:`xl/worksheets/sheet${i+1}.xml`,text:sheetXml(s)}))
  ]);
}
async function readXlsx(buf){
  const u=new Uint8Array(buf),dv=new DataView(buf),td=new TextDecoder();
  let e=u.length-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw{code:'fmt'};
  const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const F={};
  for(let i=0;i<n&&p+46<=u.length;i++){if(dv.getUint32(p,true)!==0x02014b50)break;const nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true);F[td.decode(u.subarray(p+46,p+46+nl))]={m:dv.getUint16(p+10,true),cs:dv.getUint32(p+20,true),off:dv.getUint32(p+42,true)};p+=46+nl+xl+cl}
  const get=async nm=>{const f=F[nm];if(!f)return null;const s=f.off+30+dv.getUint16(f.off+26,true)+dv.getUint16(f.off+28,true);const d=u.subarray(s,s+f.cs);if(f.m===0)return td.decode(d);if(f.m!==8||typeof DecompressionStream==='undefined')throw{code:'fmt'};return new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()};
  const X=s=>new DOMParser().parseFromString(s||'<x/>','application/xml'),T=(el,tag)=>[...el.getElementsByTagNameNS('*',tag)];
  let path=null;
  try{const wb=X(await get('xl/workbook.xml'));const first=T(wb,'sheet')[0];const rid=first&&[...first.attributes].find(a=>a.localName==='id'&&a.prefix)?.value;const rel=T(X(await get('xl/_rels/workbook.xml.rels')),'Relationship').find(x=>x.getAttribute('Id')===rid);if(rel){const t=rel.getAttribute('Target');path=t.startsWith('/')?t.slice(1):'xl/'+t.replace(/^\.\//,'')}}catch(err){}
  if(!path||!F[path])path=Object.keys(F).filter(k=>/^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()[0];
  if(!path)throw{code:'fmt'};
  const ssx=await get('xl/sharedStrings.xml');const SS=ssx?T(X(ssx),'si').map(si=>T(si,'t').map(t=>t.textContent).join('')):[];
  const out=[];
  for(const r of T(X(await get(path)),'row')){
    const row=[];let ci=0;
    for(const c of T(r,'c')){const ref=c.getAttribute('r');if(ref&&/^[A-Z]+/.test(ref))ci=[...ref.match(/^[A-Z]+/)[0]].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1;
      const t=c.getAttribute('t'),v=T(c,'v')[0]?.textContent;let val='';
      if(t==='s')val=SS[+v]??'';else if(t==='inlineStr')val=T(c,'t').map(x=>x.textContent).join('');else if(t==='str'||t==='e')val=v??'';else if(t==='b')val=v==='1'?'TRUE':'FALSE';else if(v!=null&&v!=='')val=+v;
      if(ci<60)row[ci]=val;ci++}
    out.push(Array.from(row,x=>x??''));
    if(out.length>2000)break;
  }
  return out.map(r=>r.map(x=>typeof x==='string'?x.trim():x)).filter(r=>r.some(x=>x!==''));
}
function parseDelim(text,dl){
  const rows=[];let row=[],f='',q=false;
  for(let i=0;i<text.length;i++){const ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}
    else if(ch==='"'&&f==='')q=true;
    else if(ch===dl){row.push(f);f=''}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}
    else f+=ch}
  if(f!==''||row.length){row.push(f);rows.push(row)}
  return rows.map(r=>r.map(x=>x.trim())).filter(r=>r.some(Boolean));
}
const MON=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function toISO(v){
  if(v==null||v==='')return'';
  if(typeof v==='number'){if(v>20000&&v<80000){const d=new Date(Date.UTC(1899,11,30)+Math.round(v)*864e5);return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())}return null}
  const s=String(v).trim(),ok=(y,mo,d)=>{if(y<100)y+=2000;const t=new Date(y,mo-1,d);return t.getFullYear()===y&&t.getMonth()===mo-1&&t.getDate()===d?`${y}-${pad(mo)}-${pad(d)}`:null};let m;
  if(/^\d{5}(\.\d+)?$/.test(s))return toISO(+s);
  if(m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))return ok(+m[1],+m[2],+m[3]);
  if(m=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))return ok(+m[3],+m[2],+m[1]);
  if(m=s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,})\.?[\s,-]+(\d{2,4})$/)){const i=MON.indexOf(m[2].slice(0,3).toLowerCase());return i<0?null:ok(+m[3],i+1,+m[1])}
  if(m=s.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/)){const i=MON.indexOf(m[1].slice(0,3).toLowerCase());return i<0?null:ok(+m[3],i+1,+m[2])}
  return null;
}
function rowsToEvents(rows){
  if(!rows.length)return[];
  const low=rows[0].map(x=>String(x).toLowerCase());
  const looksHead=low.some(x=>/name|event|project|title/.test(x))&&(low.length===1?/^(event|project)?\s*(name|title)?s?$/.test(low[0].trim()):low.some(x=>/client|customer|code|date|budget/.test(x)));
  let map={name:0,client:1,code:2,date:3,budget:4};
  if(looksHead){map={};low.forEach((x,i)=>{const k=/client|customer/.test(x)?'client':/code|cost cent/.test(x)?'code':/date|when/.test(x)?'date':/budget|amount/.test(x)?'budget':/name|event|project|title/.test(x)?'name':null;if(k&&map[k]==null)map[k]=i});if(map.name==null)map.name=0;rows=rows.slice(1)}
  const have=new Set([...S.events.values()].map(e=>String(e.name).trim().toLowerCase()));
  const seen=new Set();const out=[];
  for(const r of rows.slice(0,500)){
    const gv=k=>map[k]==null?'':r[map[k]]??'';const name=String(gv('name')).trim().slice(0,80);if(!name)continue;
    const it={name,client:String(gv('client')).trim().slice(0,80),code:String(gv('code')).trim().slice(0,40),date:'',budget:0,notes:[],skip:false};
    const iso=toISO(gv('date'));if(iso===null){it.notes.push('date not understood, left blank')}else it.date=iso;
    const bv=gv('budget');if(bv!==''){const b=typeof bv==='number'?bv:parseFloat(String(bv).replace(/₹|rs\.?|inr|,|\s/gi,''));if(isFinite(b)&&b>=0)it.budget=Math.round(b);else it.notes.push('budget not understood, left blank')}
    const key=name.toLowerCase();if(have.has(key)){it.skip=true;it.notes=['already exists, skipped']}else if(seen.has(key)){it.skip=true;it.notes=['repeated in this list, skipped']}
    seen.add(key);out.push(it);
  }
  return out;
}
function openBulk(){
  if(!roles().fin){toast('Only Finance can add events.');return}
  let items=[];
  openSheet(`<div class="shh"><h2>Add several events</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <div style="display:grid;gap:14px">
  <p>Copy rows from Excel or Google Sheets and paste them below, or choose an Excel or CSV file. Use these columns in this order: <b>Event name, Client, Project code, Event date, Budget</b>. Only the name is needed, and a header row is fine.</p>
  <div class="acts" style="margin:0"><label class="btn ghost up"><input id="bxFile" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>Choose Excel or CSV file</label><button type="button" class="btn ghost" id="bxTpl">Download Excel template</button></div>
  <label><span>Or paste rows here</span><textarea id="bxText" rows="5" placeholder="One event per line. Paste straight from Excel to keep the columns."></textarea></label>
  <p id="bxMsg" class="mute" style="font-size:14px"></p>
  <div id="bxPrev"></div>
  <p id="bxErr" class="err"></p>
  <div class="acts"><button class="btn pri" id="bxGo" disabled>Add events</button><button type="button" class="btn ghost" data-close>Cancel</button></div></div>`,'bulk');
  const prev=()=>{
    const add=items.filter(i=>!i.skip),sk=items.length-add.length;
    $('#bxGo').disabled=!add.length;$('#bxGo').textContent=add.length?`Add ${add.length} event${add.length>1?'s':''}`:'Add events';
    if(!items.length){$('#bxPrev').innerHTML='';return}
    $('#bxPrev').innerHTML=`<p style="margin-bottom:8px"><b>${add.length} ready to add</b>${sk?`<span class="mute"> · ${sk} skipped</span>`:''}</p><div style="max-height:320px;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:0 12px"><table class="tbl stack" style="font-size:14px"><thead><tr><th>Event</th><th>Client</th><th>Code</th><th>Date</th><th class="r">Budget</th></tr></thead><tbody>${items.map(i=>`<tr style="cursor:default${i.skip?';opacity:.5':''}"><td><b>${esc(i.name)}</b>${i.notes.length?`<br><span style="color:var(--bad);font-size:13px">${esc(i.notes.join('; '))}</span>`:''}</td><td>${esc(i.client)}</td><td>${esc(i.code)}</td><td>${esc(fd(i.date))}</td><td class="r">${i.budget?esc(inr(i.budget)):''}</td></tr>`).join('')}</tbody></table></div>`;
  };
  let tmr;
  $('#bxText').addEventListener('input',e=>{clearTimeout(tmr);tmr=setTimeout(()=>{$('#bxMsg').textContent='';const t=e.target.value;items=t.trim()?rowsToEvents(parseDelim(t,'\t')):[];prev()},250)});
  $('#bxFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;$('#bxErr').textContent='';
    try{let rows;if(/\.csv$/i.test(f.name)||f.type==='text/csv'){const t=await f.text();rows=parseDelim(t.replace(/^﻿/,''),t.includes('\t')&&!t.includes(',')?'\t':',')}
      else if(/\.xlsx$/i.test(f.name)){rows=await readXlsx(await f.arrayBuffer())}
      else throw{code:'kind'};
      items=rowsToEvents(rows);$('#bxText').value='';$('#bxMsg').textContent=`From ${f.name}${items.length?'':': no event names found in the first sheet.'}`;prev()}
    catch(err){items=[];prev();$('#bxErr').textContent=err&&err.code==='kind'?'Choose an .xlsx or .csv file. For older .xls files, save as .xlsx in Excel first.':'That file couldn’t be read. Save it as .xlsx or .csv and try again.'}
  };
  $('#bxTpl').onclick=()=>saveFile('events-template.xlsx',xlsx([{name:'Events',cols:[{h:'Event name',w:30},{h:'Client',w:22},{h:'Project code',w:14},{h:'Event date',w:14,t:'d'},{h:'Budget',w:14,t:'m'}],rows:[]}]));
  $('#bxGo').onclick=async()=>{
    const add=items.filter(i=>!i.skip);if(!add.length)return;const btn=$('#bxGo');btn.disabled=true;btn.textContent='Adding…';
    try{await API.addEvents(add.map(i=>({name:i.name,client:i.client,code:i.code,event_date:i.date||null,budget:i.budget})));
      closeSheet();toast(`${add.length} event${add.length>1?'s':''} added.`);refresh(true);if(S.tab!=='events')location.hash='events'}
    catch(x){$('#bxErr').textContent=errMsg(x);prev()}
  };
}
function workbook(){
  const L=S.allL||[];
  const last=(c,a)=>[...(c.hist||[])].reverse().find(h=>h.a===a);const plain=id=>id?pname(id):'';
  const valid=x=>!['rejected','withdrawn','declined'].includes(x.st);
  const claims={name:'Claims',cols:[{h:'Ref',w:14},{h:'Bill date',w:13,t:'d'},{h:'Employee',w:22},{h:'Employee ID',w:12},{h:'Department',w:28},{h:'Grade',w:24},{h:'Category',w:26},{h:'Business purpose',w:36},{h:'Location',w:18},{h:'From',w:16},{h:'To',w:16},{h:'Check-in',w:12,t:'d'},{h:'Check-out',w:12,t:'d'},{h:'Km',w:8,t:'n'},{h:'Meal',w:12},{h:'Event or project',w:26},{h:'Client',w:20},{h:'Project code',w:14},{h:'Cost centre',w:14},{h:'Amount (₹)',w:14,t:'m'},{h:'Policy cap (₹)',w:14,t:'m'},{h:'Over cap',w:9},{h:'Exception reason',w:30},{h:'Approved in advance by',w:26},{h:'Attendees',w:26},{h:'Late claim reason',w:24},{h:'Paid via',w:12},{h:'Invoice no.',w:14},{h:'Status',w:24},{h:'Submitted on',w:18,t:'dt'},{h:'Business review by',w:22},{h:'Reviewed on',w:18,t:'dt'},{h:'Finance check by',w:22},{h:'Checked on',w:18,t:'dt'},{h:'Management approval by',w:22},{h:'Management approved on',w:18,t:'dt'},{h:'Reimbursed on',w:14,t:'d'},{h:'Payment ref',w:18},{h:'Bills attached',w:10,t:'n'},{h:'Note',w:36},{h:'Sent back or rejected reason',w:30}],
    rows:L.map(c=>{const ev=S.events.get(c.ev)||{};const hh=last(c,'head_ok'),f=last(c,'fin_ok'),mg=last(c,'mgmt_ok'),s=(c.hist||[])[0];return[c.ref,dSer(c.date),plain(c.by),S.people.get(c.by)?.empId||'',c.dept,gradeL(c.grade),catL(c.cat),c.desc,c.loc,c.rf,c.rt,c.cat==='hotel'?dSer(c.from):null,c.cat==='hotel'?dSer(c.to):null,c.km,c.meal?mealL(c.meal):'',ev.name||'',ev.client,ev.code,c.cc,+c.amt||0,c.cap,c.exc?'Yes':'',c.excR,c.pre,c.att,c.late,c.mode,c.inv,stL(c),s?tSer(s.at):null,hh?plain(hh.by):'',hh?tSer(hh.at):null,f?plain(f.by):'',f?tSer(f.at):null,mg?plain(mg.by):'',mg?tSer(mg.at):null,dSer(c.paidOn),c.paidRef,(c.files||[]).length,c.note,['rejected','declined'].includes(c.st)?c.back:'']})};
  const tot=(cs,st)=>sum(cs.filter(c=>st.includes(c.st)));
  const grp=(cs,key)=>{const m=new Map();for(const c of cs){const k=key(c);if(!m.has(k))m.set(k,[]);m.get(k).push(c)}return m};
  const V=L.filter(valid);
  const cols=first=>[...first,{h:'Claims',w:9,t:'n'},{h:'Total claimed (₹)',w:16,t:'m'},{h:'Being approved (₹)',w:17,t:'m'},{h:'Approved, to pay (₹)',w:18,t:'m'},{h:'Reimbursed (₹)',w:15,t:'m'},{h:'Over-cap claims',w:14,t:'n'}];
  const nums=cs=>[cs.length,sum(cs),tot(cs,PENDING),tot(cs,['approved']),tot(cs,['paid']),cs.filter(c=>c.exc).length];
  const byDept={name:'By department',cols:cols([{h:'Department',w:30}]),rows:[...grp(V,c=>c.dept||'No department')].map(([k,cs])=>[k,...nums(cs)]).sort((a,b)=>b[2]-a[2])};
  const byEmp={name:'By employee',cols:cols([{h:'Employee',w:24},{h:'Employee ID',w:12},{h:'Department',w:28}]),rows:[...grp(V,c=>c.by)].map(([k,cs])=>[plain(k),S.people.get(k)?.empId||'',S.people.get(k)?.dept||cs[0].dept,...nums(cs)]).sort((a,b)=>b[4]-a[4])};
  const byCat={name:'By category',cols:cols([{h:'Category',w:30}]),rows:[...grp(V,c=>catL(c.cat))].map(([k,cs])=>[k,...nums(cs)]).sort((a,b)=>b[2]-a[2])};
  const BV=live().filter(valid);
  const evs={name:'Events',cols:[{h:'Event',w:28},{h:'Client',w:20},{h:'Project code',w:14},{h:'Event date',w:13,t:'d'},{h:'Status',w:10},{h:'Budget (₹)',w:14,t:'m'},{h:'Approved spend (₹)',w:17,t:'m'},{h:'Being approved (₹)',w:17,t:'m'},{h:'Budget left (₹)',w:15,t:'m'},{h:'Claims',w:9,t:'n'}],
    rows:[...S.events.entries()].sort((a,b)=>String(a[1].name).localeCompare(String(b[1].name))).map(([k,e])=>{const cs=BV.filter(c=>c.ev===k);const sp=tot(cs,['approved','paid']);const b=+e.budget||0;return[e.name,e.client,e.code,dSer(e.date),e.open===false?'Closed':'Open',b||null,sp,tot(cs,PENDING),b?b-sp:null,cs.length]})};
  return xlsx([claims,byDept,byEmp,byCat,evs]);
}
function saveFile(name,data){
  const blob=data instanceof Blob?data:new Blob([data],{type:'text/csv;charset=utf-8'});const u=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000);return true;
}

/* ---------- events ---------- */
document.addEventListener('click',async e=>{
  const img=e.target.closest('[data-img]');if(img){const lb=$('#lb');lb.querySelector('img').src=img.dataset.img;lb.hidden=false;lb.focus();return}
  const b=e.target.closest('[data-tab],[data-open],[data-ok],[data-back],[data-decline],[data-pay],[data-see],[data-edit-ev],[data-tog-ev],[data-rm-mem],[data-f],[data-goev],[data-bulk],[data-per],[data-ack]');if(!b)return;
  const d=b.dataset;
  if(d.tab){if(S.sheet)closeSheet();if(location.hash.slice(1)===d.tab)setTab(d.tab);else location.hash=d.tab;return}
  if(d.goev){if(S.sheet)closeSheet();openEvForm();return}
  if(d.bulk){if(S.sheet)closeSheet();openBulk();return}
  if(d.f){S.mineF=d.f;drawMine();return}
  if(d.per){S.dper=d.per;drawDash(roles());return}
  if(d.open){openDetail(d.open);return}
  if(d.ok){b.disabled=true;await approve(d.ok);return}
  if(d.back){openBack(d.back,'back');return}
  if(d.decline){openBack(d.decline,'decline');return}
  if(d.pay){openPay(live().filter(c=>c.by===d.pay&&c.st==='approved').map(c=>c.id));return}
  if(d.see){S.f={q:'',dept:'',ev:d.see,emp:'',st:''};$('#fq').value='';$('#fst').value='';$('#femp').value='';$('#fdept').value='';$('#fev').dataset.h='';location.hash='all';setTab('all');return}
  if(d.editEv){openEvForm(d.editEv);return}
  if(d.togEv){const ev=S.events.get(d.togEv);if(!ev)return;b.disabled=true;await call(()=>API.setEventOpen(d.togEv,ev.open===false),ev.open===false?'Event reopened.':'Event closed. It no longer shows up for new claims.');b.disabled=false;return}
  if(d.rmMem){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to remove';return}b.disabled=true;if(!await call(()=>API.removeMember(d.rmMem),'Removed. They can no longer sign in to the tracker.'))b.disabled=false;return}
  if(d.ack){b.disabled=true;if(await call(()=>API.ackPolicy(),'Thanks. You can now submit claims.'))scrollTo(0,0);else b.disabled=false;return}
});
$('#newBtn').onclick=()=>openClaimForm();
$('#addEv').onclick=()=>openEvForm();
$('#bulkEv').onclick=()=>openBulk();
$('#fq').addEventListener('input',e=>{S.f.q=e.target.value;drawAll(roles())});
$('#dEv').addEventListener('change',e=>{S.dev=e.target.value;drawDash(roles())});
$('#dDept').addEventListener('change',e=>{S.ddept=e.target.value;drawDash(roles())});
$('#fdept').addEventListener('change',e=>{S.f.dept=e.target.value;drawAll(roles())});
$('#fev').addEventListener('change',e=>{S.f.ev=e.target.value;drawAll(roles())});
$('#femp').addEventListener('change',e=>{S.f.emp=e.target.value;drawAll(roles())});
$('#fst').addEventListener('change',e=>{S.f.st=e.target.value;drawAll(roles())});
$('#xl').addEventListener('click',()=>{if(!(S.allL||[]).length&&!S.events.size){toast('Nothing to download yet.');return}saveFile(`${ORG?ORG.replace(/[^\w -]+/g,'').trim().replace(/\s+/g,'-').toLowerCase()+'-':''}expenses-${today()}.xlsx`,workbook())});
function setTab(t){S.want=S.tab=t;draw();const a=$('#tabsAnchor').getBoundingClientRect().top;if(a<0)scrollBy(0,a)}
const okTab=h=>TABS.some(([k])=>k===h);
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(okTab(h))setTab(h)});
{const h=location.hash.slice(1);if(okTab(h))S.want=S.tab=h}

/* ---------- team ---------- */
const MFMSG={role:v=>v==='finance'?'They’re now in Finance.':'They’re now an employee.',dept:()=>'Department saved.',grade:()=>'Grade saved.',emp_id:()=>'Employee ID saved.',approver:v=>v?'They’re now a Management approver.':'They’re no longer a Management approver.'};
$('#memList').addEventListener('change',async e=>{
  const el=e.target.closest('[data-mf]');if(!el)return;const em=el.closest('[data-em]').dataset.em;const f=el.dataset.mf;
  const val=el.type==='checkbox'?el.checked:f==='emp_id'?el.value.trim():el.value;
  el.disabled=true;await call(()=>API.updateMember(em,{[f]:val}),MFMSG[f](val));el.disabled=false;
});
$('#memQ').addEventListener('input',e=>{S.memQ=e.target.value;drawTeam()});
$('#deptList').addEventListener('change',async e=>{
  const el=e.target.closest('[data-df]');if(!el)return;const name=el.closest('[data-dept]').dataset.dept;
  el.disabled=true;await call(()=>API.updateDept(name,{[el.dataset.df]:el.value||null}),'Saved. New claims from '+name+' go to the new reviewer.');el.disabled=false;
});
$('#addMem').addEventListener('submit',async e=>{
  e.preventDefault();const em=$('#mEmail').value.trim().toLowerCase(),name=$('#mName').value.trim(),er=$('#mErr');er.textContent='';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){er.textContent='Enter a valid email address.';return}
  if(S.people.has(em)){er.textContent='That email is already on the team.';return}
  const row={email:em,name,role:$('#mRole').value,dept:$('#mDept').value,grade:$('#mGrade').value,emp_id:$('#mEmp').value.trim(),approver:$('#mAppr').checked};
  const b=$('#addMem .btn');b.disabled=true;
  try{await API.addMember(row);['mEmail','mName','mEmp'].forEach(i=>$('#'+i).value='');$('#mAppr').checked=false;toast((name||em)+' added. Send them the website link.');refresh(true)}catch(x){er.textContent=/duplicate|already/i.test(x.message||'')?'That email is already on the team.':errMsg(x)}
  b.disabled=false;
});

/* ---------- sign-in ---------- */
$('#gBtn').onclick=async()=>{$('#sMsg').textContent='';try{await API.signInGoogle()}catch(x){$('#sMsg').textContent=/provider is not enabled|unsupported provider/i.test(x.message||'')?'Google sign-in isn’t switched on yet. The tracker’s owner needs to turn it on in Supabase (Authentication → Sign In / Providers → Google → Save).':errMsg(x)}};
$('#eForm').addEventListener('submit',async e=>{
  e.preventDefault();const em=$('#eMail').value.trim().toLowerCase(),m=$('#sMsg'),b=$('#eForm .btn');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){m.textContent='Enter your email address.';return}
  b.disabled=true;m.textContent='Sending…';
  try{await API.signInEmail(em);m.textContent=`Check ${em} for a sign-in link. Open it on this device.`}
  catch(x){m.textContent=/rate limit/i.test(x.message||'')?(CFG.googleSignIn?'Too many sign-in emails have been sent in the last hour. Use Continue with Google instead, or try again later.':'Sign-in emails are paused for now: the free email service sends only a few an hour. Ask the owner to switch on Google sign-in or an email service.'):/not authorized|not allowed/i.test(x.message||'')?'Sign-in emails can’t be sent to this address yet. Ask the owner to switch on Google sign-in or an email service.':errMsg(x)}
  b.disabled=false;
});
$('#nmOut').onclick=()=>API.signOut();
$('#gBtn').hidden=!CFG.googleSignIn;$('#orLine').hidden=!(CFG.googleSignIn&&CFG.emailSignIn!==false);$('#eForm').hidden=CFG.emailSignIn===false;
if(ORG){const t=ORG+' expenses';$('#brandName').textContent=t;$('#gateTitle').textContent=t;document.title=t}

/* ---------- start ---------- */
async function applySession(s){
  if(!s){S.me=null;S.uid=null;state('signin');drawWho(roles());return}
  if(S.me===s.email&&(S.started||S.pending)){return}
  S.me=s.email;S.uid=s.uid;S.pending=true;state('loading');
  try{await load()}finally{S.pending=false}
  if(!S.started){S.started=true;API.subscribe(()=>refresh());setInterval(()=>{if(document.visibilityState==='visible')refresh()},60000);addEventListener('focus',()=>refresh())}
}
(async()=>{
  if(API.error){state('setup');$('#setupMsg').textContent=API.error;return}
  API.onAuth(s=>applySession(s));
  try{await applySession(await API.session())}catch(e){state('signin');$('#sMsg').textContent=errMsg(e)}
})();
}
