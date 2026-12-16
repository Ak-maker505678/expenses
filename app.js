// Event expenses: the app. Settings live in config.js; data access in api.js.
{
const CFG=window.EXPENSES_CONFIG||{};
const API=window.makeExpensesApi(CFG);
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const inr=n=>'₹'+(Math.round((+n||0)*100)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const fd=s=>{if(!s)return'';const[y,m,d]=String(s).slice(0,10).split('-').map(Number);return y?new Date(y,m-1,d).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):''};
const ft=ms=>ms?new Date(ms).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'';
const CATS=['Travel','Local conveyance','Food & refreshments','Venue & setup','Accommodation','Printing & materials','Gifts & giveaways','Vendor payment','Other'];
const MODES=['UPI','Card','Cash','Bank transfer'];
const ST={pending_head:{l:'With event head',c:'wait'},pending_finance:{l:'With Finance',c:'wait'},approved:{l:'Approved, to pay',c:'ok'},paid:{l:'Reimbursed',c:'paid'},rejected:{l:'Sent back',c:'bad'},withdrawn:{l:'Withdrawn',c:'off'}};
const STAGES=[['pending_head','With event head'],['pending_finance','With Finance'],['approved','Approved, to pay'],['paid','Reimbursed']];
const ACT={submitted:'Submitted',resubmitted:'Resubmitted',edited:'Edited',head_ok:'Approved by event head',fin_ok:'Approved by Finance',sent_back:'Sent back',paid:'Marked reimbursed',withdrawn:'Withdrawn',auto:'Routed'};
const DONE={head_ok:'Approved. It has gone to Finance.',fin_ok:'Approved. It is ready to reimburse.',sent_back:'Sent back to the employee.',paid:'Marked as reimbursed.',withdrawn:'Claim withdrawn.'};
const TABS=[['mine','My claims'],['approvals','Approvals'],['dashboard','Dashboard'],['all','All expenses'],['events','Events'],['team','Team']];
const S={me:null,uid:null,role:null,owner:false,admin:false,canW:true,claims:new Map(),events:new Map(),people:new Map(),finance:[],tab:'mine',want:null,mineF:'all',dper:'fy',dev:'',ready:{c:false,e:false,r:false},f:{q:'',ev:'',emp:'',st:''},sheet:null,allL:[],allBase:[],urls:new Map(),started:false};

const live=()=>[...S.claims.values()];
const sum=a=>a.reduce((t,c)=>t+(+c.amt||0),0);
const pname=id=>{const p=S.people.get(id);return(p&&p.label)||(id?String(id):'Someone')};
const nm=id=>!id?'nobody':id===S.me?((S.people.get(id)||{}).label?S.people.get(id).label+' (you)':'You'):pname(id);
function roles(){const fin=!!S.me&&(S.owner||S.finance.includes(S.me));const headEvs=[...S.events.entries()].filter(([,e])=>e.head&&e.head===S.me).map(([k])=>k);return{fin,head:headEvs.length>0,headEvs}}
function queue(r){const L=live();const head=L.filter(c=>c.st==='pending_head'&&c.by!==S.me&&S.events.get(c.ev)?.head===S.me);const fin=r.fin?L.filter(c=>c.st==='pending_finance'):[];const pay=r.fin?L.filter(c=>c.st==='approved'):[];return{head,fin,pay,n:head.length+fin.filter(c=>c.by!==S.me||S.owner).length}}

let tt;
function toast(t,bad){const el=$('#toast');el.textContent=t;el.className='toast on'+(bad?' bad':'');clearTimeout(tt);tt=setTimeout(()=>el.className='toast'+(bad?' bad':''),3200)}
function msg(t){const m=$('#msg');m.textContent=t||'';m.hidden=!t}
const errMsg=e=>{const m=String((e&&(e.message||e.error_description))||e||'');if(/row-level security|permission denied/i.test(m))return'You don’t have permission to do that.';if(/failed to fetch|networkerror|load failed/i.test(m))return'Couldn’t reach the server. Check your connection and try again.';if(/JWT|session/i.test(m))return'Your sign-in has expired. Reload the page and sign in again.';return m||'Something went wrong. Try again.'};
async function call(fn,okMsg){try{const r=await fn();if(okMsg)toast(okMsg);refresh(true);return r===undefined||r===null?true:r}catch(e){toast(errMsg(e),true);return false}}
let rt=null;
function refresh(now){clearTimeout(rt);rt=setTimeout(load,now?0:350)}
async function load(){
  try{
    const d=await API.load();
    S.people=new Map(d.members.map(m=>[m.email,{label:m.name||'',role:m.role}]));
    const me=S.people.get(S.me);S.role=me?me.role:null;S.owner=S.role==='owner';S.admin=S.owner;
    S.finance=d.members.filter(m=>m.role==='finance').map(m=>m.email);
    S.events=new Map(d.events.map(e=>[e.id,e]));S.claims=new Map(d.claims.map(c=>[c.id,c]));
    S.ready.c=S.ready.e=S.ready.r=true;msg('');
    if(!me){state('nomember');$('#nmEmail').textContent=S.me;return}
    state('app');draw();
  }catch(e){msg('Couldn’t load the expense data. '+errMsg(e));if(document.body.dataset.state==='loading')state('app')}
}
function state(s){document.body.dataset.state=s}

/* ---------- rendering ---------- */
function render(){draw()}
function draw(){
  const r=roles();
  drawWho(r);drawHero(r);drawTabs(r);
  $('#setup').hidden=!(S.admin&&S.ready.e&&S.events.size===0);
  ({mine:drawMine,approvals:drawAp,dashboard:drawDash,all:drawAll,events:drawEv,team:drawTeam})[S.tab](r);
  if(S.sheet&&S.sheet.k==='detail')drawDetail();
}
function drawWho(r){
  const el=$('#who');if(!S.me||document.body.dataset.state!=='app'){el.innerHTML='';el.dataset.h='';return}
  const chips=[S.owner?'Owner':'',r.fin?'Finance':'',r.head?'Event head':''].filter(Boolean);
  const name=nm(S.me).replace(' (you)','');
  const h=`<span class="wn"></span>${chips.map(c=>`<span class="chip">${c}</span>`).join('')}${API.mode==='live'?'<button class="btn ghost sm" id="outBtn">Sign out</button>':''}`;
  if(el.dataset.h!==h+name){el.innerHTML=h;el.querySelector('.wn').textContent=name;el.dataset.h=h+name;const o=$('#outBtn');if(o)o.onclick=()=>API.signOut()}
}
function drawHero(r){
  const set=r.fin?live():live().filter(c=>c.by===S.me);
  const of=st=>set.filter(c=>st.includes(c.st));
  if(!S.ready.c&&!S.claims.size){return}
  if(r.fin){
    $('#hLabel').textContent='Approved and waiting to be reimbursed';
    $('#hNum').textContent=inr(sum(of(['approved'])));
    const a=of(['approved']).length,p=of(['pending_head','pending_finance']);
    $('#hSub').textContent=`${a} claim${a===1?'':'s'} ready to pay. ${inr(sum(p))} across ${p.length} claim${p.length===1?' is':'s are'} still being approved.`;
    $('#pipeH').textContent='All claims, by stage';
  }else{
    $('#hLabel').textContent='Your claims in process';
    $('#hNum').textContent=inr(sum(of(['pending_head','pending_finance','approved'])));
    $('#hSub').textContent=`${inr(sum(of(['approved'])))} approved and on its way. ${inr(sum(of(['paid'])))} reimbursed so far.`;
    $('#pipeH').textContent='Your claims, by stage';
  }
  const rows=STAGES.map(([k,l])=>{const L=of([k]);return{l,n:L.length,v:sum(L)}});
  const mx=Math.max(1,...rows.map(x=>x.v));
  $('#pipe').innerHTML=rows.map(x=>`<li><span>${x.l} <span class="mute">· ${x.n}</span></span><b>${esc(inr(x.v))}</b><div class="bar"><i style="width:${(x.v/mx*100).toFixed(1)}%"></i></div></li>`).join('');
}
function drawTabs(r){
  const ok=TABS.filter(([k])=>k==='mine'||((k==='approvals'||k==='dashboard'||k==='all'||k==='events')&&(r.fin||r.head))||(k==='team'&&S.admin));
  if(S.want&&ok.some(([k])=>k===S.want))S.tab=S.want;else if(!ok.some(([k])=>k===S.tab))S.tab='mine';
  const qn=queue(r).n;
  const h=ok.map(([k,l])=>`<button class="tab" data-tab="${k}"${k===S.tab?' aria-current="page"':''}>${l}${k==='approvals'&&qn?`<span class="badge">${qn}</span>`:''}</button>`).join('');
  const box=$('#tabsIn');if(box.dataset.h!==h){box.innerHTML=h;box.dataset.h=h}
  $('#tabs').hidden=ok.length<2;
  $$('.view').forEach(s=>s.hidden=s.id!=='v-'+S.tab);
}
function prog(c){
  const idx={pending_head:1,pending_finance:2,approved:3,paid:4}[c.st];const at=c.backAt==='finance'?2:1;
  return `<span class="prog" aria-hidden="true">${[0,1,2,3].map(i=>{let k='';if(c.st==='rejected')k=i<at?'d':i===at?'x':'';else if(idx!=null)k=i<idx?'d':i===idx?'c':'';return`<i class="${k}"></i>`}).join('')}</span>`;
}
function card(c){
  const ev=S.events.get(c.ev);const s=ST[c.st]||{l:c.st,c:''};
  return `<button class="cl" data-open="${esc(c.id)}"><span class="ct"><b>${esc(c.desc)}</b><span class="mute">${esc(ev?ev.name:'Unknown event')} · ${esc(fd(c.date))} · ${esc(c.ref||'')}</span></span><span class="ca"><span class="num amt">${esc(inr(c.amt))}</span><span class="chip ${s.c}">${s.l}</span></span>${prog(c)}${c.st==='rejected'&&c.back?`<span class="back">Sent back: ${esc(c.back)}. Tap to edit and resubmit.</span>`:''}</button>`;
}
function drawMine(){
  $$('#mineSeg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===S.mineF)));
  let L=live().filter(c=>c.by===S.me);
  if(S.mineF==='open')L=L.filter(c=>['pending_head','pending_finance','approved','rejected'].includes(c.st));
  else if(S.mineF==='done')L=L.filter(c=>['paid','withdrawn'].includes(c.st));
  L.sort((a,b)=>(b.up||b.at||0)-(a.up||a.at||0));
  const out=$('#mineOut');
  if(!S.ready.c&&!L.length){out.innerHTML='<p class="mute">Loading…</p>';return}
  if(!L.length){out.innerHTML=S.mineF==='all'?`<div class="empty"><h3>No claims yet</h3><p class="mute">Tap <b>New claim</b>, pick the event, add a photo or PDF of the bill and submit. Your event head approves it first, then Finance, then you get reimbursed.</p></div>`:'<p class="mute">Nothing here.</p>';return}
  out.innerHTML=`<div class="list">${L.map(card).join('')}</div>`;
}
function arow(c,stage){
  const ev=S.events.get(c.ev);const self=c.by===S.me&&!S.owner;const n=(c.files||[]).length;
  return `<div class="ar"><button class="arm" data-open="${esc(c.id)}"><b>${esc(c.desc)}</b><span class="mute">${esc(nm(c.by))} · ${esc(ev?ev.name:'')} · ${esc(c.cat)} · ${esc(fd(c.date))} · ${n?n+(n>1?' bills':' bill'):'no bill'}</span></button><span class="num amt">${esc(inr(c.amt))}</span><div class="arb">${self?'<span class="mute">Your own claim</span>':`<button class="btn pri" data-ok="${esc(c.id)}" data-stage="${stage}">Approve</button><button class="btn ghost" data-back="${esc(c.id)}">Send back</button>`}</div></div>`;
}
function sec(t,L,stage){
  L=[...L].sort((a,b)=>(a.at||0)-(b.at||0));
  return `<section class="sec"><div class="sh2"><h3>${t}</h3><span class="mute">${L.length} · ${esc(inr(sum(L)))}</span></div>${L.length?`<div class="list">${L.map(c=>arow(c,stage)).join('')}</div>`:'<p class="mute none">All clear.</p>'}</section>`;
}
function paySec(L){
  const g=new Map();for(const c of L){if(!g.has(c.by))g.set(c.by,[]);g.get(c.by).push(c)}
  const rows=[...g.entries()].sort((a,b)=>sum(b[1])-sum(a[1]));
  return `<section class="sec"><div class="sh2"><h3>Approved, ready to reimburse</h3><span class="mute">${L.length} · ${esc(inr(sum(L)))}</span></div>${rows.length?`<div class="list">${rows.map(([id,cs])=>`<div class="pg"><div class="pgm"><b>${esc(nm(id))}</b><span class="mute">${cs.length} claim${cs.length>1?'s':''} · ${esc(cs.slice(0,3).map(c=>c.ref).join(', '))}${cs.length>3?' …':''}</span></div><span class="num amt">${esc(inr(sum(cs)))}</span><button class="btn pri" data-pay="${esc(id)}">Mark reimbursed</button></div>`).join('')}</div>`:'<p class="mute none">Nothing waiting for payment.</p>'}</section>`;
}
function drawAp(r){
  const q=queue(r);let h='';
  if(r.head)h+=sec('Waiting for you as event head',q.head,'head');
  if(r.fin){h+=sec('Waiting for Finance approval',q.fin,'fin');h+=paySec(q.pay)}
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
function drawAll(r){
  const base=live().filter(c=>r.fin||r.headEvs.includes(c.ev));
  $('#allScope').textContent=r.fin?'Every claim across all events.':'Claims for the events you head.';
  const evIds=new Set([...base.map(c=>c.ev),...(r.fin?S.events.keys():r.headEvs)]);
  setOpts($('#fev'),'All events',[...evIds].map(k=>[k,S.events.get(k)?.name||'Unknown event']).sort((a,b)=>a[1].localeCompare(b[1])),S.f.ev);
  setOpts($('#femp'),'All employees',[...new Set(base.map(c=>c.by))].map(k=>[k,nm(k)]).sort((a,b)=>a[1].localeCompare(b[1])),S.f.emp);
  const q=S.f.q.trim().toLowerCase();
  const L=base.filter(c=>{if(S.f.ev&&c.ev!==S.f.ev)return false;if(S.f.emp&&c.by!==S.f.emp)return false;if(S.f.st?c.st!==S.f.st:c.st==='withdrawn')return false;if(!q)return true;const e=S.events.get(c.ev)||{};return[c.desc,c.ref,c.inv,c.note,c.cat,e.name,e.client,e.code,pname(c.by)].join(' ').toLowerCase().includes(q)});
  L.sort((a,b)=>String(b.date).localeCompare(String(a.date))||(b.at||0)-(a.at||0));
  S.allL=L;S.allBase=base;
  const out=$('#allOut');
  if(!S.ready.c&&!L.length){out.innerHTML='<p class="mute">Loading…</p>';return}
  const v=L.filter(c=>c.st!=='rejected'&&c.st!=='withdrawn');const of=st=>v.filter(c=>st.includes(c.st));
  const byEv=new Map(),byEmp=new Map();
  for(const c of v){const en=S.events.get(c.ev)?.name||'Unknown event';byEv.set(en,(byEv.get(en)||0)+(+c.amt||0));const pn=nm(c.by);byEmp.set(pn,(byEmp.get(pn)||0)+(+c.amt||0))}
  const shown=L.slice(0,300);
  out.innerHTML=`<div class="figs">
    <div><span class="mute">Total claimed</span><b class="num">${esc(inr(sum(v)))}</b><span class="mute">${v.length} claim${v.length===1?'':'s'}</span></div>
    <div><span class="mute">Being approved</span><b class="num">${esc(inr(sum(of(['pending_head','pending_finance']))))}</b><span class="mute">${of(['pending_head','pending_finance']).length} with head or Finance</span></div>
    <div><span class="mute">To reimburse</span><b class="num">${esc(inr(sum(of(['approved']))))}</b><span class="mute">${of(['approved']).length} approved</span></div>
    <div><span class="mute">Reimbursed</span><b class="num">${esc(inr(sum(of(['paid']))))}</b><span class="mute">${of(['paid']).length} paid out</span></div></div>
  <div class="bds"><div class="bd"><h3>By event</h3>${brows(byEv)}</div><div class="bd"><h3>By employee</h3>${brows(byEmp)}</div></div>
  ${L.length?`<table class="tbl stack"><thead><tr><th>Bill date</th><th>Employee</th><th>Event</th><th>For</th><th class="r">Amount</th><th>Status</th></tr></thead><tbody>${shown.map(c=>{const s=ST[c.st]||{l:c.st,c:''};return`<tr data-open="${esc(c.id)}"><td>${esc(fd(c.date))}</td><td>${esc(nm(c.by))}</td><td>${esc(S.events.get(c.ev)?.name||'Unknown event')}</td><td><button class="rowbtn" data-open="${esc(c.id)}">${esc(c.desc)}</button><br><span class="mute">${esc(c.cat)} · ${esc(c.ref||'')}</span></td><td class="r"><b>${esc(inr(c.amt))}</b></td><td><span class="chip ${s.c}">${s.l}</span></td></tr>`}).join('')}</tbody></table>${L.length>300?`<p class="mute">Showing the latest 300 of ${L.length}. Narrow the filters, or export the CSV for everything.</p>`:''}`:'<p class="mute">No claims match these filters.</p>'}`;
}
const inrK=n=>{n=+n||0;const a=Math.abs(n),f=(x,d)=>x.toFixed(d).replace(/\.0$/,'');return '₹'+(a>=1e7?f(n/1e7,a>=1e8?0:1)+' Cr':a>=1e5?f(n/1e5,a>=1e6?0:1)+' L':a>=1e3?f(n/1e3,a>=1e4?0:1)+'k':Math.round(n))};
const days=ms=>{const d=ms/864e5;return ms<36e5?'under 1 h':d<1?Math.round(ms/36e5)+' h':(d<10?d.toFixed(1).replace(/\.0$/,''):Math.round(d))+(d<1.05?' day':' days')};
function perStart(p){const d=new Date(),y=d.getFullYear(),m=d.getMonth()+1;if(p==='m')return`${y}-${pad(m)}-01`;if(p==='fy')return`${m>=4?y:y-1}-04-01`;if(p==='12'){const s=new Date(y,m-12,1);return`${s.getFullYear()}-${pad(s.getMonth()+1)}-01`}return''}
const PERL={m:'this month',fy:'this financial year','12':'in the last 12 months',all:'so far'};
function stageTimes(c){let sub=null,first=null,hd=null,fn=null,pd=null;for(const x of c.hist||[]){if(x.a==='submitted'||x.a==='resubmitted'){sub=x.at;if(first==null)first=x.at;hd=null;fn=null}else if(x.a==='head_ok')hd=x.at;else if(x.a==='fin_ok')fn=x.at;else if(x.a==='paid')pd=x.at}
  return{head:hd&&sub?hd-sub:null,fin:fn&&(hd||sub)?fn-(hd||sub):null,pay:pd&&fn?pd-fn:null,all:pd&&first?pd-first:null}}
function drawDash(r){
  $$('#dPer button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.per===S.dper)));
  let base=live().filter(c=>c.st!=='withdrawn'&&(r.fin||r.headEvs.includes(c.ev)));
  const evIds=new Set([...base.map(c=>c.ev),...(r.fin?S.events.keys():r.headEvs)]);
  setOpts($('#dEv'),'All events',[...evIds].map(k=>[k,S.events.get(k)?.name||'Unknown event']).sort((a,b)=>a[1].localeCompare(b[1])),S.dev);
  if(S.dev)base=base.filter(c=>c.ev===S.dev);
  const out=$('#dashOut');
  if(!S.ready.c){out.innerHTML='<p class="mute">Loading…</p>';return}
  const st=perStart(S.dper);const P=base.filter(c=>!st||String(c.date)>=st);
  const V=P.filter(c=>c.st!=='rejected');const of=s=>V.filter(c=>s.includes(c.st));
  const spent=sum(of(['approved','paid'])),inAp=sum(of(['pending_head','pending_finance'])),toPay=sum(of(['approved'])),paid=sum(of(['paid']));
  // events in scope with budget use (budget compares against all-time spend on that event)
  let E=[...S.events.entries()].filter(([k])=>(r.fin||r.headEvs.includes(k))&&(!S.dev||k===S.dev));
  const allV=live().filter(c=>c.st!=='withdrawn'&&c.st!=='rejected');
  const evRows=E.map(([k,e])=>{const cs=allV.filter(c=>c.ev===k);return{k,name:e.name,b:+e.budget||0,sp:sum(cs.filter(c=>['approved','paid'].includes(c.st))),pe:sum(cs.filter(c=>['pending_head','pending_finance'].includes(c.st))),pSp:sum(of(['approved','paid']).filter(c=>c.ev===k))}});
  const over=evRows.filter(x=>x.b&&x.sp>x.b);
  const evN=new Set(of(['approved','paid']).map(c=>c.ev)).size;
  const head=V.length?`${inrK(spent)} spent ${PERL[S.dper]}${S.dev?'':` across ${evN} event${evN===1?'':'s'}`}${over.length?`, ${over.length} over budget`:''}`:`No claims ${PERL[S.dper]==='so far'?'yet':PERL[S.dper]}`;
  if(!V.length){out.innerHTML=`<h2 class="dhead"></h2><div class="empty"><p class="mute">Nothing to show for this period. Try a longer period, or wait for the first claims to come in.</p></div>`;out.querySelector('.dhead').textContent=head;return}
  // monthly window
  const now=new Date();const curM=now.getFullYear()*12+now.getMonth();
  let startM=st?(+st.slice(0,4))*12+(+st.slice(5,7))-1:Math.min(...base.map(c=>(+String(c.date).slice(0,4))*12+(+String(c.date).slice(5,7))-1).filter(isFinite),curM);
  startM=Math.max(Math.min(startM,curM-5),curM-23);
  const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const months=[];for(let m=startM;m<=curM;m++){const y=Math.floor(m/12),mo=m%12;const key=`${y}-${pad(mo+1)}`;const cs=base.filter(c=>c.st!=='rejected'&&['approved','paid'].includes(c.st)&&String(c.date).startsWith(key));months.push({lab:MN[mo]+(mo===0||m===startM?` ’${String(y).slice(2)}`:''),full:`${MN[mo]} ${y}`,v:sum(cs),n:cs.length,now:m===curM})}
  const mx=Math.max(1,...months.map(x=>x.v));const imx=months.reduce((a,x,i)=>x.v>months[a].v?i:a,0);
  const colsH=months.map((x,i)=>`<div class="colw${x.now?' now':''}" tabindex="0" data-tl="${esc(x.full)}" data-tv="${esc(inr(x.v))}" data-tn="${x.n} claim${x.n===1?'':'s'}" aria-label="${esc(x.full)}: ${esc(inr(x.v))}">${(i===imx||x.now)&&x.v?`<span class="colv">${esc(inrK(x.v))}</span>`:''}<i style="height:${x.v?Math.max(2,x.v/mx*100*.86).toFixed(1):0}%"></i></div>`).join('');
  // budget vs actual: events with spend or budget, top 8 by spend
  const bva=evRows.filter(x=>x.sp||x.pe||x.b).sort((a,b)=>b.sp-a.sp).slice(0,8);const bmx=Math.max(1,...bva.map(x=>Math.max(x.b,x.sp)));
  const bvaH=bva.length?bva.map(x=>`<div class="hb"><span class="bn">${esc(x.name)}</span><span class="vv">${esc(inr(x.sp))}${x.b?`<span class="mute" style="font-weight:400"> of ${esc(inrK(x.b))}</span>`:''}</span><div class="tr"><i style="width:${(x.sp/bmx*100).toFixed(1)}%"></i>${x.b?`<b style="left:${(x.b/bmx*100).toFixed(1)}%"></b>`:''}</div>${x.b&&x.sp>x.b?`<span class="over">⚠ Over budget by ${esc(inr(x.sp-x.b))}</span>`:x.pe?`<span class="nt">${esc(inr(x.pe))} more being approved${x.b?` · ${Math.round(x.sp/x.b*100)}% of budget used`:''}</span>`:x.b?`<span class="nt">${Math.round(x.sp/x.b*100)}% of budget used</span>`:'<span class="nt">No budget set</span>'}</div>`).join(''):'<p class="mute">No events with spending yet.</p>';
  // category and people
  const grp=(cs,f)=>{const m=new Map();for(const c of cs){const k=f(c);m.set(k,(m.get(k)||[]).concat(c))}return[...m].map(([k,v])=>({k,v:sum(v),n:v.length})).sort((a,b)=>b.v-a.v)};
  const SP=of(['approved','paid']);const tot=Math.max(1,sum(SP));
  const bars=(rows,lab)=>{const m=Math.max(1,...rows.map(x=>x.v));return rows.length?rows.map(x=>`<div class="hb"><span class="bn">${esc(lab(x))}</span><span class="vv">${esc(inr(x.v))}<span class="mute" style="font-weight:400"> · ${Math.round(x.v/tot*100)}%</span></span><div class="tr"><i style="width:${(x.v/m*100).toFixed(1)}%"></i></div></div>`).join(''):'<p class="mute">No approved spending in this period.</p>'};
  const cats=grp(SP,c=>c.cat||'Other');const cTop=cats.slice(0,7);if(cats.length>7){const rest=cats.slice(7);cTop.push({k:'Everything else',v:rest.reduce((a,x)=>a+x.v,0),n:rest.reduce((a,x)=>a+x.n,0)})}
  const ppl=grp(SP,c=>c.by).slice(0,8);
  // approval speed
  const T={head:[],fin:[],pay:[],all:[]};for(const c of P){const t=stageTimes(c);for(const k in T)if(t[k]!=null&&t[k]>=0)T[k].push(t[k])}
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const sp=[['Event head approval',avg(T.head),T.head.length],['Finance approval',avg(T.fin),T.fin.length],['Payout after approval',avg(T.pay),T.pay.length]];const smx=Math.max(1,...sp.map(x=>x[1]||0));
  const spH=sp.map(([l,v,n])=>`<div class="hb"><span class="bn">${l}</span><span class="vv">${v==null?'—':esc(days(v))}</span><div class="tr"><i style="width:${v==null?0:(v/smx*100).toFixed(1)}%"></i></div><span class="nt">${n?`average of ${n} claim${n===1?'':'s'}`:'no claims through this step yet'}</span></div>`).join('');
  const nowMs=Date.now();const waiting=base.filter(c=>['pending_head','pending_finance','approved'].includes(c.st)).map(c=>{const hs=c.hist||[];return{c,since:hs.length?hs[hs.length-1].at:(c.up||c.at||nowMs)}}).sort((a,b)=>a.since-b.since).slice(0,5);
  const wlH=waiting.length?waiting.map(({c,since})=>{const s=ST[c.st];return`<button class="wr" data-open="${esc(c.id)}"><span><b>${esc(c.desc)}</b><br><span class="mute">${esc(nm(c.by))} · ${esc(inr(c.amt))} · ${s.l}</span></span><span class="dd">${esc(days(nowMs-since))}</span></button>`}).join(''):'<p class="mute">Nothing is waiting. Every claim has been dealt with.</p>';
  const e2e=avg(T.all);
  out.innerHTML=`<h2 class="dhead"></h2>
  <div class="figs">
    <div><span class="mute">Approved spend</span><b class="num">${esc(inr(spent))}</b><span class="mute">${SP.length} claim${SP.length===1?'':'s'}</span></div>
    <div><span class="mute">Being approved</span><b class="num">${esc(inr(inAp))}</b><span class="mute">${of(['pending_head','pending_finance']).length} with head or Finance</span></div>
    <div><span class="mute">To reimburse</span><b class="num">${esc(inr(toPay))}</b><span class="mute">${esc(inr(paid))} already paid</span></div>
    <div><span class="mute">Bill to payout</span><b class="num">${e2e==null?'—':esc(days(e2e))}</b><span class="mute">${T.all.length?'average for paid claims':'no claims paid yet'}</span></div>
  </div>
  <div class="dg">
    <div class="dc wide"><h3>Approved spend by month</h3><p class="cap">By bill date. Hover or tap a bar for its total.</p>
      <div class="chart"><div class="cols">${colsH}</div><div class="cxl">${months.map(x=>`<span>${esc(x.lab)}</span>`).join('')}</div><div class="tip" hidden></div></div>
      <details class="tv"><summary>Show as a table</summary><table class="tbl" style="font-size:14px"><thead><tr><th>Month</th><th class="r">Approved spend</th><th class="r">Claims</th></tr></thead><tbody>${months.map(x=>`<tr style="cursor:default"><td>${esc(x.full)}</td><td class="r">${esc(inr(x.v))}</td><td class="r">${x.n}</td></tr>`).join('')}</tbody></table></details></div>
    <div class="dc"><h3>Budget against spend</h3><p class="cap">All-time approved spend per event${bva.length<evRows.filter(x=>x.sp||x.pe||x.b).length?', top 8':''}.</p><div class="key"><span><i></i>Approved spend</span><span><i class="mk"></i>Budget</span></div><div>${bvaH}</div></div>
    <div class="dc"><h3>Claims waiting longest</h3><p class="cap">Time since the last step. Tap one to act on it.</p><div class="wl">${wlH}</div></div>
    <div class="dc"><h3>Where the money goes</h3><p class="cap">Approved spend by category.</p><div>${bars(cTop,x=>x.k)}</div></div>
    <div class="dc"><h3>Top claimants</h3><p class="cap">Approved spend by employee.</p><div>${bars(ppl,x=>nm(x.k))}</div></div>
    <div class="dc"><h3>How long approvals take</h3><p class="cap">Average time at each step, for claims in this period.</p><div>${spH}</div></div>
  </div>`;
  out.querySelector('.dhead').textContent=head;
  const ch=out.querySelector('.chart'),tip=ch.querySelector('.tip');
  const show=el=>{tip.innerHTML='<b></b><span></span><br><span class="mute"></span>';tip.querySelector('b').textContent=el.dataset.tv;tip.querySelectorAll('span')[0].textContent=el.dataset.tl;tip.querySelectorAll('span')[1].textContent=el.dataset.tn;tip.hidden=false;const w=tip.offsetWidth,cw=ch.clientWidth;let x=el.offsetLeft+el.offsetWidth/2;x=Math.min(Math.max(x,w/2),cw-w/2);tip.style.left=x+'px'};
  $$('.colw',ch).forEach(el=>{el.addEventListener('pointerenter',()=>show(el));el.addEventListener('focus',()=>show(el));el.addEventListener('pointerleave',()=>tip.hidden=true);el.addEventListener('blur',()=>tip.hidden=true)});
}
function drawEv(r){
  $('#addEv').hidden=!r.fin;$('#bulkEv').hidden=!r.fin;
  let E=[...S.events.entries()];if(!r.fin)E=E.filter(([k])=>r.headEvs.includes(k));
  E.sort((a,b)=>(+(b[1].open!==false))-(+(a[1].open!==false))||String(b[1].date||'').localeCompare(String(a[1].date||'')));
  const out=$('#evOut');
  if(!S.ready.e&&!E.length){out.innerHTML='<p class="mute">Loading…</p>';return}
  if(!E.length){out.innerHTML=`<div class="empty"><h3>No events yet</h3><p class="mute">Add an event or project so people can tag their bills to it. Each event can have a client, a project code, a budget and an event head who approves first.</p>${r.fin?'<div class="acts"><button class="btn pri" data-goev="1">+ New event</button><button class="btn ghost" data-bulk="1">Add several from Excel</button></div>':''}</div>`;return}
  const L=live();
  out.innerHTML=`<div class="evs">${E.map(([k,e])=>{
    const C=L.filter(c=>c.ev===k);const sp=sum(C.filter(c=>['approved','paid'].includes(c.st))),pe=sum(C.filter(c=>['pending_head','pending_finance'].includes(c.st)));
    const b=+e.budget||0;const mx=Math.max(b,sp+pe,1);const open=e.open!==false;
    const meta=[e.client,e.code&&'Code '+e.code,e.date&&fd(e.date)].filter(Boolean);
    return `<article class="ev${open?'':' closed'}"><div class="evh"><h3>${esc(e.name)}</h3>${open?'':'<span class="chip off">Closed</span>'}</div>
      ${meta.length?`<div class="evf mute">${meta.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`:''}
      <div class="evf"><span>Event head: <b>${esc(e.head?nm(e.head):'none, claims go straight to Finance')}</b></span></div>
      <div class="bar" title="Approved and pending spend"><i style="width:${(sp/mx*100).toFixed(1)}%"></i><i class="m" style="width:${(pe/mx*100).toFixed(1)}%"></i></div>
      <p><b>${esc(inr(sp))}</b> approved${b?` of ${esc(inr(b))} budget`:''}<span class="mute"> · ${esc(inr(pe))} being approved</span>${b&&sp+pe>b?' <span class="chip bad">Over budget</span>':''}</p>
      <div class="acts"><button class="btn ghost" data-see="${esc(k)}">See ${C.filter(c=>c.st!=='withdrawn').length} claims</button>${r.fin?`<button class="btn ghost" data-edit-ev="${esc(k)}">Edit</button><button class="btn ghost" data-tog-ev="${esc(k)}">${open?'Close':'Reopen'}</button>`:''}</div></article>`;
  }).join('')}</div>`;
}
function drawTeam(){
  const ul=$('#memList');const M=[...S.people.entries()].sort((a,b)=>(a[1].role==='owner'?-1:b[1].role==='owner'?1:0)||(a[1].label||a[0]).localeCompare(b[1].label||b[0]));
  const h=M.map(([e,p])=>`<li><span class="mm"><b></b><span class="mute"></span></span>${p.role==='owner'?'<span class="chip">Owner</span>':`<select data-role="${esc(e)}" aria-label="Role"><option value="member"${p.role==='member'?' selected':''}>Employee</option><option value="finance"${p.role==='finance'?' selected':''}>Finance</option></select><button class="btn ghost" data-rm-mem="${esc(e)}">Remove</button>`}</li>`).join('');
  if(ul.dataset.h===h+JSON.stringify(M))return;ul.dataset.h=h+JSON.stringify(M);ul.innerHTML=h;
  $$('li',ul).forEach((li,i)=>{const[e,p]=M[i];li.querySelector('b').textContent=p.label||e;li.querySelector('.mute').textContent=p.label?e:'Name not set yet'});
  $('#memCount').textContent=`${M.length} ${M.length===1?'person':'people'}`;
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
function drawDetail(){
  const c=S.claims.get(S.sheet.id);if(!c){closeSheet();return}
  const ev=S.events.get(c.ev)||{};const r=roles();const s=ST[c.st]||{l:c.st,c:''};const mine=c.by===S.me;
  const canHead=c.st==='pending_head'&&ev.head===S.me&&!mine;
  const canFin=c.st==='pending_finance'&&r.fin&&(!mine||S.owner);
  const canPay=c.st==='approved'&&r.fin;
  const canEdit=mine&&['pending_head','rejected'].includes(c.st)&&S.canW!==false;
  const canWd=mine&&['pending_head','pending_finance','rejected'].includes(c.st)&&S.canW!==false;
  const files=c.files||[];
  const next=c.st==='pending_head'?`Waiting for ${nm(ev.head)}, the event head`:c.st==='pending_finance'?'Waiting for Finance':c.st==='approved'?'Waiting for Finance to pay out':'';
  const keep=sb.scrollTop;
  sb.innerHTML=`<div class="shh"><div><span class="mute">${esc(c.ref||'')}</span><h2 class="num" style="font-size:40px;margin-top:4px">${esc(inr(c.amt))}</h2></div><button class="x" data-close aria-label="Close">×</button></div>
  <p class="dsc"><b>${esc(c.desc)}</b></p>
  <p><span class="chip ${s.c}">${s.l}</span> ${next?`<span class="mute">${esc(next)}</span>`:''}</p>
  ${c.st==='rejected'&&c.back?`<p class="back" style="margin-top:10px">Sent back: ${esc(c.back)}</p>`:''}
  <dl class="kv"><dt>Employee</dt><dd>${esc(nm(c.by))}</dd><dt>Event</dt><dd>${esc(ev.name||'Unknown event')}</dd>${ev.client?`<dt>Client</dt><dd>${esc(ev.client)}</dd>`:''}${ev.code?`<dt>Project code</dt><dd>${esc(ev.code)}</dd>`:''}<dt>Category</dt><dd>${esc(c.cat)}</dd><dt>Bill date</dt><dd>${esc(fd(c.date))}</dd><dt>Paid via</dt><dd>${esc(c.mode||'—')}</dd>${c.inv?`<dt>Invoice no.</dt><dd>${esc(c.inv)}</dd>`:''}${c.paidRef?`<dt>Payment ref</dt><dd>${esc(c.paidRef)}${c.paidOn?' · '+esc(fd(c.paidOn)):''}</dd>`:''}${c.note?`<dt>Note</dt><dd>${esc(c.note)}</dd>`:''}</dl>
  <h3 class="sub">Bills</h3>
  ${files.length?`<div class="thumbs">${files.map((f,i)=>thumb(f,i)).join('')}</div>`:`<p class="mute">${c.nobill?'No bill. See the note for why.':'No bills attached.'}</p>`}
  <h3 class="sub">History</h3>
  <ol class="tl">${(c.hist||[]).map(h=>`<li><b>${esc(ACT[h.a]||h.a)}</b> <span class="mute">${h.a==='auto'?'':esc(nm(h.by))+' · '}${esc(ft(h.at))}</span>${h.n?`<span class="tn">${esc(h.n)}</span>`:''}</li>`).join('')}</ol>
  <div class="acts">${canHead||canFin?'<button class="btn pri" id="dOk">Approve</button><button class="btn ghost" id="dBack">Send back</button>':''}${canPay?'<button class="btn pri" id="dPay">Mark reimbursed</button>':''}${canEdit?`<button class="btn ${c.st==='rejected'?'pri':'ghost'}" id="dEdit">${c.st==='rejected'?'Edit and resubmit':'Edit'}</button>`:''}${canWd?'<button class="btn ghost" id="dWd">Withdraw</button>':''}</div>`;
  sb.scrollTop=keep;fillUrls(sb);
  const on=(id,f)=>{const b=$('#'+id,sb);if(b)b.onclick=f};
  on('dOk',async e=>{e.currentTarget.disabled=true;await approve(c.id,canHead?'head':'fin')});
  on('dBack',()=>openBack(c.id));
  on('dPay',()=>openPay([c.id]));
  on('dEdit',()=>openClaimForm(c.id));
  on('dWd',async e=>{const b=e.currentTarget;if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to withdraw';return}b.disabled=true;if(!await call(()=>API.withdraw(c.id),DONE.withdrawn))b.disabled=false});
}

async function approve(id,stage){
  const c=S.claims.get(id);if(!c)return;
  const ok=await call(()=>API.approve(id),stage==='head'?DONE.head_ok:DONE.fin_ok);
  return ok;
}
function openBack(id){
  const c=S.claims.get(id);if(!c)return;
  openSheet(`<form id="bf" novalidate><div class="shh"><h2>Send back</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <p class="mute">${esc(nm(c.by))} · ${esc(c.desc)} · ${esc(inr(c.amt))}</p>
  <label>What needs fixing?<textarea id="bReason" rows="3" maxlength="300" placeholder="e.g. Bill is unreadable, please upload a clearer photo"></textarea></label>
  <p id="bErr" class="err"></p><div class="acts"><button class="btn pri">Send back</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'back');
  $('#bf').onsubmit=async e=>{e.preventDefault();const n=$('#bReason').value.trim();if(!n){$('#bErr').textContent='Add a short reason so they know what to fix.';return}
    const cur=S.claims.get(id);if(!cur||!['pending_head','pending_finance'].includes(cur.st)){toast('This claim has already moved on.');closeSheet();return}
    const btn=$('#bf .btn.pri');btn.disabled=true;
    try{await API.sendBack(id,n);closeSheet();toast(DONE.sent_back);refresh(true)}catch(err){$('#bErr').textContent=errMsg(err);btn.disabled=false}};
}
function openPay(ids){
  const L=ids.map(i=>S.claims.get(i)).filter(c=>c&&c.st==='approved');if(!L.length){toast('Nothing left to pay here.');return}
  const who=L[0].by;
  openSheet(`<form id="pf" novalidate><div class="shh"><h2>Mark reimbursed</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <p>Record the payout to <b>${esc(nm(who))}</b> for ${L.length} claim${L.length>1?'s':''}.</p>
  <ul class="mute" style="margin:0;padding-inline-start:20px">${L.map(c=>`<li>${esc(c.ref)} · ${esc(c.desc)} · ${esc(inr(c.amt))}</li>`).join('')}</ul>
  <div class="total"><span>Total</span><b class="num" style="font-size:26px">${esc(inr(sum(L)))}</b></div>
  <div class="two"><label><span>Payment reference</span><input id="pRef" placeholder="UTR, UPI ref or payroll batch" maxlength="80" autocomplete="off"></label><label>Paid on<input id="pDate" type="date" value="${today()}"></label></div>
  <p class="mute">This only records the payment here. Send the money through your bank or payroll as usual.</p>
  <p id="pErr" class="err"></p><div class="acts"><button class="btn pri">Mark ${L.length} as reimbursed</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'pay');
  $('#pf').onsubmit=async e=>{e.preventDefault();const ref=$('#pRef').value.trim(),on=$('#pDate').value;if(!ref){$('#pErr').textContent='Add the payment reference so the record can be traced.';return}
    const btn=$('#pf .btn.pri');btn.disabled=true;
    try{const n=await API.markPaid(L.map(c=>c.id),ref,on);closeSheet();toast(n?`${n} claim${n>1?'s':''} marked reimbursed.`:'Nothing was left to mark.');refresh(true)}catch(err){$('#pErr').textContent=errMsg(err);btn.disabled=false}};
}

/* ---------- forms ---------- */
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
  if(!S.me){toast('Sign in to Claude to submit claims.',true);return}
  const c=id?S.claims.get(id):null;
  const evs=[...S.events.entries()].filter(([k,e])=>e.open!==false||k===c?.ev).sort((a,b)=>a[1].name.localeCompare(b[1].name));
  if(!evs.length){
    openSheet(`<div class="shh"><h2>New claim</h2><button class="x" data-close aria-label="Close">×</button></div><p>No events have been set up yet, so there’s nothing to tag this bill to.</p><div class="acts">${roles().fin?'<button class="btn pri" data-goev="1">Add an event</button>':'<p class="mute">Ask Finance or the page owner to add the event first.</p>'}</div>`,'info');return;
  }
  const F={files:c?[...(c.files||[])]:[],fresh:[],busy:0};const needName=!(S.people.get(S.me)&&S.people.get(S.me).label);
  openSheet(`<form id="cf" novalidate><div class="shh"><h2>${c?(c.st==='rejected'?'Fix and resubmit':'Edit claim'):'New claim'}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  ${c&&c.st==='rejected'&&c.back?`<p class="back">Sent back: ${esc(c.back)}</p>`:''}
  <label>Event or project<select id="cEv" required><option value="">Choose the event…</option>${evs.map(([k,e])=>`<option value="${esc(k)}"${k===c?.ev?' selected':''}>${esc(e.name)}${e.client?' · '+esc(e.client):''}</option>`).join('')}</select></label>
  ${needName?`<label><span>Your name <span class="opt">shown to approvers and Finance</span></span><input id="cName" maxlength="60" value="" autocomplete="name"></label>`:''}
  <label>What was it for?<input id="cDesc" maxlength="140" placeholder="e.g. Cab to venue, snacks for volunteers" value="${esc(c?.desc||'')}" autocomplete="off"></label>
  <div class="two"><label>Amount (₹)<input id="cAmt" type="number" inputmode="decimal" min="0" step="0.01" value="${c?esc(c.amt):''}"></label><label>Bill date<input id="cDate" type="date" value="${esc(c?.date||today())}" max="${today()}"></label></div>
  <div class="two"><label>Category<select id="cCat">${CATS.map(x=>`<option${x===(c?.cat||'')?' selected':''}>${esc(x)}</option>`).join('')}</select></label><label>Paid via<select id="cMode">${MODES.map(x=>`<option${x===(c?.mode||'UPI')?' selected':''}>${esc(x)}</option>`).join('')}</select></label></div>
  <label><span>Bill or invoice no. <span class="opt">optional</span></span><input id="cInv" maxlength="60" value="${esc(c?.inv||'')}" autocomplete="off"></label>
  <fieldset><legend>Bills and receipts</legend><div id="cFiles" class="thumbs"></div>
    <label class="btn ghost up" id="cUpL"><input id="cFile" type="file" accept="image/*,application/pdf" multiple hidden>Add photo or PDF</label>
    <p id="cUp" class="mute" style="font-size:14px"></p>
    <label class="chk"><input id="cNo" type="checkbox"${c?.nobill?' checked':''}> I don’t have a bill for this. I’ll explain in the note.</label></fieldset>
  <label><span>Note for approvers <span class="opt">optional</span></span><textarea id="cNote" rows="2" maxlength="500">${esc(c?.note||'')}</textarea></label>
  <p id="cErr" class="err"></p>
  <div class="acts"><button class="btn pri" id="cSave">${c?(c.st==='rejected'?'Resubmit':'Save changes'):'Submit claim'}</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'claim',{cleanup:()=>{F.fresh.forEach(a=>API.removeFile(a).catch(()=>{}))}});
  const df=()=>{$('#cFiles').innerHTML=F.files.map((f,i)=>thumb(f,i,true)).join('');fillUrls($('#cFiles'));$$('[data-rmf]',$('#cFiles')).forEach(b=>b.onclick=()=>{const f=F.files.splice(+b.dataset.rmf,1)[0];if(f&&F.fresh.includes(f.id)){F.fresh=F.fresh.filter(x=>x!==f.id);API.removeFile(f.id).catch(()=>{})}df()})};df();
  const upNote=$('#cUp');
  $('#cFile').onchange=async e=>{
    const fs=[...e.target.files];e.target.value='';
    F.busy++;$('#cSave').disabled=true;
    for(const f of fs){upNote.textContent='Uploading '+f.name+'…';
      try{const p=await prep(f);const res=await API.upload(p.blob,p.type,f.name.slice(0,80));S.urls.set(res.id,{u:URL.createObjectURL(p.blob),t:Infinity});F.files.push(res);F.fresh.push(res.id);df();upNote.textContent=''}
      catch(err){upNote.textContent=upErr(err);break}}
    F.busy--;if(!F.busy)$('#cSave').disabled=false;
  };
  $('#cf').onsubmit=async e=>{
    e.preventDefault();const err=$('#cErr');err.textContent='';
    const ev=$('#cEv').value,desc=$('#cDesc').value.trim(),amt=Math.round(parseFloat($('#cAmt').value)*100)/100,date=$('#cDate').value,nob=$('#cNo').checked,note=$('#cNote').value.trim();
    if(!ev)return err.textContent='Choose the event this bill belongs to.';
    if(!desc)return err.textContent='Say what the expense was for.';
    if(!(amt>0))return err.textContent='Enter the amount in rupees.';
    if(!date)return err.textContent='Add the bill date.';
    const myName=needName?$('#cName').value.trim():'';
    if(needName&&!myName)return err.textContent='Add your name so Finance knows who to reimburse.';
    if(F.busy)return err.textContent='Wait for the upload to finish.';
    if(!F.files.length&&!nob)return err.textContent='Attach at least one bill, or tick “I don’t have a bill”.';
    if(!F.files.length&&nob&&!note)return err.textContent='Add a note explaining why there’s no bill.';
    const btn=$('#cSave');btn.disabled=true;
    const payload={event_id:ev,descr:desc,amount:amt,bill_date:date,category:$('#cCat').value,mode:$('#cMode').value,inv:$('#cInv').value.trim(),note,nobill:nob&&!F.files.length,files:F.files.map(f=>({path:f.id,type:f.t,name:f.n}))};
    try{
      if(needName)await API.setMyName(myName);
      if(c)await API.editClaim(c.id,payload);else await API.submitClaim(payload);
    }catch(x){err.textContent=errMsg(x);btn.disabled=false;return}
    F.fresh=[];closeSheet();toast(c?(c.st==='rejected'?'Resubmitted.':'Changes saved.'):'Claim submitted.');refresh(true);if(!c&&S.tab!=='mine')location.hash='mine';
  };
}

function openEvForm(id){
  const e=id?S.events.get(id):null;let head=e?.head||null;
  openSheet(`<form id="ef" novalidate><div class="shh"><h2>${e?'Edit event':'New event'}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <label>Event or project name<input id="eName" maxlength="80" value="${esc(e?.name||'')}" placeholder="e.g. Dealer meet, Pune" autocomplete="off"></label>
  <div class="two"><label><span>Client <span class="opt">optional</span></span><input id="eClient" maxlength="80" value="${esc(e?.client||'')}" autocomplete="off"></label><label><span>Project code <span class="opt">optional</span></span><input id="eCode" maxlength="40" value="${esc(e?.code||'')}" autocomplete="off"></label></div>
  <div class="two"><label><span>Event date <span class="opt">optional</span></span><input id="eDate" type="date" value="${esc(e?.date||'')}"></label><label><span>Budget (₹) <span class="opt">optional</span></span><input id="eBud" type="number" inputmode="decimal" min="0" step="1" value="${e&&e.budget?esc(e.budget):''}"></label></div>
  <label><span>Event head <span class="opt">approves this event’s claims first</span></span><select id="eHead"><option value="">No event head: claims go straight to Finance</option>${[...S.people.entries()].sort((a,b)=>(a[1].label||a[0]).localeCompare(b[1].label||b[0])).map(([em,p])=>`<option value="${esc(em)}"${em===head?' selected':''}>${esc(p.label?p.label+' · '+em:em)}</option>`).join('')}</select></label>
  ${S.people.size<2?'<p class="mute" style="font-size:14px">Add people on the Team tab first to choose them as event heads.</p>':''}
  <p id="eErr" class="err"></p><div class="acts"><button class="btn pri" id="eSave">Save event</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`,'ev');
  $('#ef').onsubmit=async ev=>{ev.preventDefault();const name=$('#eName').value.trim();if(!name){$('#eErr').textContent='Give the event a name.';return}
    const now=Date.now();const data={name,client:$('#eClient').value.trim(),code:$('#eCode').value.trim(),event_date:$('#eDate').value||null,budget:Math.max(0,+$('#eBud').value||0),head_email:$('#eHead').value||null};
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
  const looksHead=low.some(x=>/name|event|project|title/.test(x))&&(low.length===1?/^(event|project)?\s*(name|title)?s?$/.test(low[0].trim()):low.some(x=>/client|customer|code|date|budget|head|approver/.test(x)));
  let map={name:0,client:1,code:2,date:3,budget:4,head:5};
  if(looksHead){map={};low.forEach((x,i)=>{const k=/head|approver/.test(x)?'head':/client|customer/.test(x)?'client':/code|cost cent/.test(x)?'code':/date|when/.test(x)?'date':/budget|amount/.test(x)?'budget':/name|event|project|title/.test(x)?'name':null;if(k&&map[k]==null)map[k]=i});if(map.name==null)map.name=0;rows=rows.slice(1)}
  const have=new Set([...S.events.values()].map(e=>String(e.name).trim().toLowerCase()));
  const ppl=[...S.people.entries()].map(([em,p])=>({id:em,n:(p.label||'').toLowerCase(),e:em}));
  const seen=new Set();const out=[];
  for(const r of rows.slice(0,500)){
    const g=k=>map[k]==null?'':r[map[k]]??'';const name=String(g('name')).trim().slice(0,80);if(!name)continue;
    const it={name,client:String(g('client')).trim().slice(0,80),code:String(g('code')).trim().slice(0,40),date:'',budget:0,head:null,headName:String(g('head')).trim(),notes:[],skip:false};
    const dv=g('date');const iso=toISO(dv);if(iso===null){it.notes.push('date not understood, left blank')}else it.date=iso;
    const bv=g('budget');if(bv!==''){const b=typeof bv==='number'?bv:parseFloat(String(bv).replace(/₹|rs\.?|inr|,|\s/gi,''));if(isFinite(b)&&b>=0)it.budget=Math.round(b);else it.notes.push('budget not understood, left blank')}
    if(it.headName){const q=it.headName.toLowerCase();const ex=ppl.filter(x=>x.e===q||(x.n&&x.n===q));const st=ex.length?ex:ppl.filter(x=>x.n&&x.n.startsWith(q));if(st.length===1)it.head=st[0].id;else it.notes.push('event head not found, set it later')}
    const key=name.toLowerCase();if(have.has(key)){it.skip=true;it.notes=['already exists, skipped']}else if(seen.has(key)){it.skip=true;it.notes=['repeated in this list, skipped']}
    seen.add(key);out.push(it);
  }
  return out;
}
function openBulk(){
  if(!roles().fin){toast('Only Finance or the page owner can add events.');return}
  let items=[];
  openSheet(`<div class="shh"><h2>Add several events</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
  <div style="display:grid;gap:14px">
  <p>Copy rows from Excel or Google Sheets and paste them below, or choose an Excel or CSV file. Use these columns in this order: <b>Event name, Client, Project code, Event date, Budget, Event head</b>. Only the name is needed, and a header row is fine.</p>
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
    $('#bxPrev').innerHTML=`<p style="margin-bottom:8px"><b>${add.length} ready to add</b>${sk?`<span class="mute"> · ${sk} skipped</span>`:''}</p><div style="max-height:320px;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:0 12px"><table class="tbl stack" style="font-size:14px"><thead><tr><th>Event</th><th>Client</th><th>Code</th><th>Date</th><th class="r">Budget</th><th>Head</th></tr></thead><tbody>${items.map(i=>`<tr style="cursor:default${i.skip?';opacity:.5':''}"><td><b>${esc(i.name)}</b>${i.notes.length?`<br><span style="color:var(--bad);font-size:13px">${esc(i.notes.join('; '))}</span>`:''}</td><td>${esc(i.client)}</td><td>${esc(i.code)}</td><td>${esc(fd(i.date))}</td><td class="r">${i.budget?esc(inr(i.budget)):''}</td><td>${esc(i.head?pname(i.head):i.headName?'':'')}</td></tr>`).join('')}</tbody></table></div>`;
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
  $('#bxTpl').onclick=async()=>{const ok=await saveFile('events-template.xlsx',xlsx([{name:'Events',cols:[{h:'Event name',w:30},{h:'Client',w:22},{h:'Project code',w:14},{h:'Event date',w:14,t:'d'},{h:'Budget',w:14,t:'m'},{h:'Event head',w:22}],rows:[]}]));if(!ok)toast('Downloads aren’t available here.',true)};
  $('#bxGo').onclick=async()=>{
    const add=items.filter(i=>!i.skip);if(!add.length)return;const btn=$('#bxGo');btn.disabled=true;btn.textContent='Adding…';
    try{await API.addEvents(add.map(i=>({name:i.name,client:i.client,code:i.code,event_date:i.date||null,budget:i.budget,head_email:i.head})));
      closeSheet();toast(`${add.length} event${add.length>1?'s':''} added.`);refresh(true);if(S.tab!=='events')location.hash='events'}
    catch(x){$('#bxErr').textContent=errMsg(x);prev()}
  };
}

/* ---------- events ---------- */
document.addEventListener('click',async e=>{
  const img=e.target.closest('[data-img]');if(img){const lb=$('#lb');lb.querySelector('img').src=img.dataset.img;lb.hidden=false;lb.focus();return}
  const b=e.target.closest('[data-tab],[data-open],[data-ok],[data-back],[data-pay],[data-see],[data-edit-ev],[data-tog-ev],[data-rm-mem],[data-f],[data-goev],[data-bulk],[data-per]');if(!b)return;
  const d=b.dataset;
  if(d.tab){if(S.sheet)closeSheet();if(location.hash.slice(1)===d.tab)setTab(d.tab);else location.hash=d.tab;return}
  if(d.goev){if(S.sheet)closeSheet();openEvForm();return}
  if(d.bulk){if(S.sheet)closeSheet();openBulk();return}
  if(d.f){S.mineF=d.f;drawMine();return}
  if(d.per){S.dper=d.per;drawDash(roles());return}
  if(d.open){openDetail(d.open);return}
  if(d.ok){b.disabled=true;await approve(d.ok,d.stage);return}
  if(d.back){openBack(d.back);return}
  if(d.pay){openPay(live().filter(c=>c.by===d.pay&&c.st==='approved').map(c=>c.id));return}
  if(d.see){S.f={q:'',ev:d.see,emp:'',st:''};$('#fq').value='';$('#fst').value='';$('#femp').value='';$('#fev').dataset.h='';location.hash='all';setTab('all');return}
  if(d.editEv){openEvForm(d.editEv);return}
  if(d.togEv){const ev=S.events.get(d.togEv);if(!ev)return;b.disabled=true;await call(()=>API.setEventOpen(d.togEv,ev.open===false),ev.open===false?'Event reopened.':'Event closed. It no longer shows up for new claims.');b.disabled=false;return}
  if(d.rmMem){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to remove';return}b.disabled=true;if(!await call(()=>API.removeMember(d.rmMem),'Removed. They can no longer sign in to the tracker.'))b.disabled=false;return}
});
$('#newBtn').onclick=()=>openClaimForm();
$('#addEv').onclick=()=>openEvForm();
$('#bulkEv').onclick=()=>openBulk();
$('#fq').addEventListener('input',e=>{S.f.q=e.target.value;drawAll(roles())});
$('#dEv').addEventListener('change',e=>{S.dev=e.target.value;drawDash(roles())});
$('#fev').addEventListener('change',e=>{S.f.ev=e.target.value;drawAll(roles())});
$('#femp').addEventListener('change',e=>{S.f.emp=e.target.value;drawAll(roles())});
$('#fst').addEventListener('change',e=>{S.f.st=e.target.value;drawAll(roles())});
function csvText(L){
  const last=(c,a)=>[...(c.hist||[])].reverse().find(h=>h.a===a);const plain=id=>id?pname(id):'';
  const hd=['Ref','Bill date','Employee','Event','Client','Project code','Category','Description','Amount (INR)','Paid via','Invoice no.','Status','Submitted on','Event head approval','Finance approval','Reimbursed on','Payment ref','Bills attached','Note'];
  const rows=L.map(c=>{const ev=S.events.get(c.ev)||{};const h=last(c,'head_ok'),f=last(c,'fin_ok'),s=(c.hist||[])[0];return[c.ref,c.date,plain(c.by),ev.name,ev.client,ev.code,c.cat,c.desc,(+c.amt||0).toFixed(2),c.mode,c.inv,(ST[c.st]||{}).l||c.st,s?ft(s.at):'',h?plain(h.by)+', '+ft(h.at):'',f?plain(f.by)+', '+ft(f.at):'',c.paidOn||'',c.paidRef||'',(c.files||[]).length,c.note||'']});
  const q=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return/[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  return '﻿'+[hd,...rows].map(r=>r.map(q).join(',')).join('\r\n');
}
function workbook(){
  const L=S.allL||[],base=S.allBase||[],r=roles();
  const last=(c,a)=>[...(c.hist||[])].reverse().find(h=>h.a===a);const plain=id=>id?pname(id):'';
  const valid=x=>x.st!=='rejected'&&x.st!=='withdrawn';
  const claims={name:'Claims',cols:[{h:'Ref',w:14},{h:'Bill date',w:13,t:'d'},{h:'Employee',w:22},{h:'Event',w:28},{h:'Client',w:20},{h:'Project code',w:14},{h:'Category',w:20},{h:'Description',w:36},{h:'Amount (₹)',w:14,t:'m'},{h:'Paid via',w:12},{h:'Invoice no.',w:14},{h:'Status',w:18},{h:'Submitted on',w:18,t:'dt'},{h:'Event head approval by',w:22},{h:'Event head approved on',w:18,t:'dt'},{h:'Finance approval by',w:22},{h:'Finance approved on',w:18,t:'dt'},{h:'Reimbursed on',w:14,t:'d'},{h:'Payment ref',w:18},{h:'Bills attached',w:10,t:'n'},{h:'Note',w:36},{h:'Sent back reason',w:30}],
    rows:L.map(c=>{const ev=S.events.get(c.ev)||{};const hh=last(c,'head_ok'),f=last(c,'fin_ok'),s=(c.hist||[])[0];return[c.ref,dSer(c.date),plain(c.by),ev.name||'Unknown event',ev.client,ev.code,c.cat,c.desc,+c.amt||0,c.mode,c.inv,(ST[c.st]||{}).l||c.st,s?tSer(s.at):null,hh?plain(hh.by):'',hh?tSer(hh.at):null,f?plain(f.by):'',f?tSer(f.at):null,dSer(c.paidOn),c.paidRef,(c.files||[]).length,c.note,c.st==='rejected'?c.back:'']})};
  const tot=(cs,st)=>sum(cs.filter(c=>st.includes(c.st)));
  const grp=(cs,key)=>{const m=new Map();for(const c of cs){const k=key(c);if(!m.has(k))m.set(k,[]);m.get(k).push(c)}return m};
  const V=L.filter(valid);
  const byEv={name:'By event',cols:[{h:'Event',w:28},{h:'Client',w:20},{h:'Project code',w:14},{h:'Claims',w:9,t:'n'},{h:'Total claimed (₹)',w:16,t:'m'},{h:'Being approved (₹)',w:17,t:'m'},{h:'Approved, to pay (₹)',w:18,t:'m'},{h:'Reimbursed (₹)',w:15,t:'m'}],
    rows:[...grp(V,c=>c.ev)].map(([k,cs])=>{const e=S.events.get(k)||{};return[e.name||'Unknown event',e.client,e.code,cs.length,sum(cs),tot(cs,['pending_head','pending_finance']),tot(cs,['approved']),tot(cs,['paid'])]}).sort((a,b)=>b[4]-a[4])};
  const byEmp={name:'By employee',cols:[{h:'Employee',w:24},{h:'Claims',w:9,t:'n'},{h:'Total claimed (₹)',w:16,t:'m'},{h:'Being approved (₹)',w:17,t:'m'},{h:'Approved, to pay (₹)',w:18,t:'m'},{h:'Reimbursed (₹)',w:15,t:'m'}],
    rows:[...grp(V,c=>c.by)].map(([k,cs])=>[plain(k),cs.length,sum(cs),tot(cs,['pending_head','pending_finance']),tot(cs,['approved']),tot(cs,['paid'])]).sort((a,b)=>b[2]-a[2])};
  let E=[...S.events.entries()];if(!r.fin)E=E.filter(([k])=>r.headEvs.includes(k));
  const BV=base.filter(valid);
  const evs={name:'Events',cols:[{h:'Event',w:28},{h:'Client',w:20},{h:'Project code',w:14},{h:'Event date',w:13,t:'d'},{h:'Event head',w:22},{h:'Status',w:10},{h:'Budget (₹)',w:14,t:'m'},{h:'Approved spend (₹)',w:17,t:'m'},{h:'Being approved (₹)',w:17,t:'m'},{h:'Budget left (₹)',w:15,t:'m'},{h:'Claims',w:9,t:'n'}],
    rows:E.sort((a,b)=>String(a[1].name).localeCompare(String(b[1].name))).map(([k,e])=>{const cs=BV.filter(c=>c.ev===k);const sp=tot(cs,['approved','paid']);const b=+e.budget||0;return[e.name,e.client,e.code,dSer(e.date),e.head?plain(e.head):'',e.open===false?'Closed':'Open',b||null,sp,tot(cs,['pending_head','pending_finance']),b?b-sp:null,cs.length]})};
  return xlsx([claims,byEv,byEmp,evs]);
}
function saveFile(name,data){
  const blob=data instanceof Blob?data:new Blob([data],{type:'text/csv;charset=utf-8'});const u=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000);return true;
}
$('#xl').addEventListener('click',()=>{if(!(S.allL||[]).length&&!S.events.size){toast('Nothing to download yet.');return}saveFile(`event-expenses-${today()}.xlsx`,workbook())});
function setTab(t){S.want=S.tab=t;draw();const a=$('#tabsAnchor').getBoundingClientRect().top;if(a<0)scrollBy(0,a)}
const okTab=h=>TABS.some(([k])=>k===h);
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(okTab(h))setTab(h)});
{const h=location.hash.slice(1);if(okTab(h))S.want=S.tab=h}

/* ---------- team ---------- */
$('#memList').addEventListener('change',async e=>{const s=e.target.closest('[data-role]');if(!s)return;s.disabled=true;await call(()=>API.updateMember(s.dataset.role,{role:s.value}),s.value==='finance'?'They’re now in Finance.':'They’re now an employee.');s.disabled=false});
$('#addMem').addEventListener('submit',async e=>{
  e.preventDefault();const em=$('#mEmail').value.trim().toLowerCase(),name=$('#mName').value.trim(),role=$('#mRole').value,er=$('#mErr');er.textContent='';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){er.textContent='Enter a valid email address.';return}
  if(S.people.has(em)){er.textContent='That email is already on the team.';return}
  const b=$('#addMem .btn');b.disabled=true;
  try{await API.addMember({email:em,name,role});$('#mEmail').value='';$('#mName').value='';toast((name||em)+' added. Send them the website link.');refresh(true)}catch(x){er.textContent=/duplicate|already/i.test(x.message||'')?'That email is already on the team.':errMsg(x)}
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
if(CFG.companyName){const t=String(CFG.companyName).slice(0,40)+' expenses';$('#brandName').textContent=t;$('#gateTitle').textContent=t;document.title=t}

/* ---------- preview mode ---------- */
if(API.mode==='demo'){
  $('#demoBar').hidden=false;
  $('#demoSample').onclick=()=>{API.loadSample();refresh(true);toast('Sample data added.')};
  $('#demoClear').onclick=e=>{const b=e.currentTarget;if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to clear';return}API.clear();b.dataset.sure='';b.textContent='Clear preview data';refresh(true);toast('Preview data cleared.')};
}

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