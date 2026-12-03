"use strict";
/* ===== Đầu tư: Roth IRA + tài khoản cá nhân (có thuế) =====
   Lưu trong DB.meta.inv: doc "meta" đã đồng bộ cloud sẵn, và bản app cũ (exe chưa cập nhật) giữ nguyên trường lạ trong meta
   nên không xoá mất dữ liệu đầu tư khi đồng bộ.
   inv = {tx:[{id,acc:"roth"|"tax",type:"buy"|"sell"|"contrib"|"div"|"dep"|"wd",date,sym,sh,px,amt,ty,dk,at}],
          cash:{roth,tax}, px:{MÃ:giá tự nhập}, mode:"auto"|"manual", key:"<khoá Finnhub>",
          rem:{on,amt,day}, lim:{năm:giới hạn Roth}, snap:{"YYYY-MM":{r,t,at}}}
   Giá tự động chỉ lưu trên máy này (localStorage "ql-px"), không đồng bộ. Bán: trừ lô theo FIFO (mặc định của công ty môi giới). */
const ROTH_LIM={2019:6000,2020:6000,2021:6000,2022:6000,2023:6500,2024:7000,2025:7000,2026:7500};
const INV_DEF={tx:[],cash:{roth:0,tax:0},cashAt:{},px:{},mode:"auto",key:"",rem:{on:true,amt:625,day:1},lim:{},snap:{}};
const KIDS=["k529","kutma"],kidName=()=>(inv().kid||"Jackson");
const ACC={roth:"Roth IRA",tax:"Cá nhân",get k529(){return "529 · "+kidName()},get kutma(){return "UTMA · "+kidName()}};
function inv(){const v=(DB.meta&&DB.meta.inv&&typeof DB.meta.inv==="object")?DB.meta.inv:{};
  return {...INV_DEF,...v,tx:Array.isArray(v.tx)?v.tx:[],cash:{...INV_DEF.cash,...(v.cash||{})},cashAt:{...(v.cashAt||{})},px:{...(v.px||{})},rem:{...INV_DEF.rem,...(v.rem||{})},lim:{...(v.lim||{})},snap:{...(v.snap||{})}}}
function invW(fn){if(!DB.meta)DB.meta={};const v=inv();v.tx=[...v.tx];fn(v);DB.meta.inv=v;save()}
const usd0=v=>(v<0?"−$":"$")+Math.abs(Math.round(v)).toLocaleString("en-US");
const sgn0=v=>(v>=0?"+":"−")+"$"+Math.abs(Math.round(v)).toLocaleString("en-US");
const pct1=v=>(v>=0?"+":"−")+Math.abs(v).toFixed(1)+"%";
const shF=v=>(+(+v).toFixed(4)).toLocaleString("en-US",{maximumFractionDigits:4});
const dmyS=s=>{const [y,m,d]=s.split("-");return (+d)+"/"+(+m)+"/"+y};
const rothLim=y=>{const v=inv();if(n(v.lim[y])>0)return n(v.lim[y]);if(ROTH_LIM[y])return ROTH_LIM[y];const ks=Object.keys(ROTH_LIM).map(Number);return ROTH_LIM[Math.max(...ks)]};
const ltFrom=d=>{const x=parseD(d);x.setFullYear(x.getFullYear()+1);x.setDate(x.getDate()+1);return ymd(x)}; // giữ hơn 1 năm = dài hạn
const isLT=(b,s)=>s>=ltFrom(b);
const ivDays=(a,b)=>Math.round((parseD(b)-parseD(a))/864e5);

/* ---- sổ: lô đang giữ, lãi đã chốt, cổ tức, tiền góp ---- */
function book(acc){
  const tx=inv().tx.filter(t=>t&&t.acc===acc).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.at||0)-(b.at||0));
  const lots={},real=[],divs=[],contrib=[];
  for(const t of tx){
    if(t.type==="buy"&&t.sym){(lots[t.sym]=lots[t.sym]||[]).push({id:t.id,date:t.date,sh:n(t.sh),px:n(t.px)})}
    else if(t.type==="sell"&&t.sym){let left=n(t.sh);const L=lots[t.sym]||[];
      while(left>1e-9&&L.length){const l=L[0],k=Math.min(left,l.sh);real.push({tx:t,sym:t.sym,sell:t.date,buy:l.date,sh:k,cost:k*l.px,proc:k*n(t.px),lt:isLT(l.date,t.date)});l.sh-=k;left-=k;if(l.sh<=1e-9)L.shift()}
      if(left>1e-9)real.push({tx:t,sym:t.sym,sell:t.date,buy:null,sh:left,cost:0,proc:left*n(t.px),lt:false,miss:true})}
    else if(t.type==="div")divs.push(t);
    else if(t.type==="contrib")contrib.push(t);
  }
  for(const s in lots){lots[s]=lots[s].filter(l=>l.sh>1e-9);if(!lots[s].length)delete lots[s]}
  return {lots,real,divs,contrib};
}
const heldSyms=()=>[...new Set(["roth","tax",...KIDS].flatMap(a=>Object.keys(book(a).lots)))].sort();

/* ---- giá ---- */
let PXC={};try{PXC=JSON.parse(localStorage.getItem("ql-px"))||{}}catch(e){}
let pxErr="",pxBusy=false;
function lastBuyPx(sym){const b=inv().tx.filter(t=>t.type==="buy"&&t.sym===sym).sort((a,b)=>a.date<b.date?1:-1)[0];return b?n(b.px):0}
function pxOf(sym){ // [giá, nguồn]
  const v=inv(),m=n(v.px[sym]),c=PXC[sym];
  if(v.mode==="manual"&&m>0)return [m,"tay"];
  if(v.mode==="auto"&&c&&c.p>0)return [c.p,"auto"];
  if(m>0)return [m,"tay"];
  return [lastBuyPx(sym),"mua"];
}
function holdings(acc){
  const {lots}=book(acc);
  return Object.keys(lots).sort().map(sym=>{const L=lots[sym],sh=L.reduce((a,l)=>a+l.sh,0),cost=L.reduce((a,l)=>a+l.sh*l.px,0),[px,src]=pxOf(sym),c=PXC[sym];
    return {sym,lots:L,sh,cost,px,src,val:sh*px,gain:sh*px-cost,day:src==="auto"&&c&&c.pc>0?sh*(c.p-c.pc):null}}).sort((a,b)=>b.val-a.val);
}
/* tiền mặt = số J nhập lần cuối + tiền của các giao dịch có đánh dấu "tính vào tiền mặt" ghi sau lần nhập đó */
const cashFlow=t=>t.type==="sell"?n(t.sh)*n(t.px):t.type==="buy"?-n(t.sh)*n(t.px):(t.type==="div"||t.type==="contrib"||t.type==="dep")?n(t.amt):t.type==="wd"?-n(t.amt):0;
function cashOf(acc){const v=inv(),at=n(v.cashAt[acc]);return n(v.cash[acc])+v.tx.filter(t=>t&&t.acc===acc&&t.cash===true&&!t.sum&&n(t.at)>at).reduce((a,t)=>a+cashFlow(t),0)}
const rothPrin=()=>{const v=inv().tx.filter(t=>t&&t.acc==="roth");return Math.max(0,v.filter(t=>t.type==="contrib").reduce((a,t)=>a+n(t.amt),0)-v.filter(t=>t.type==="wd").reduce((a,t)=>a+n(t.amt),0))}; // rút từ Roth tính vào tiền gốc trước
const cashMoves=acc=>inv().tx.filter(t=>t&&t.acc===acc&&(t.type==="dep"||t.type==="wd")).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.at||0)-(a.at||0));
const movesHtml=acc=>{const m=cashMoves(acc);if(!m.length)return "";return `<div class="card"><div class="chd"><h3>Nạp / rút tiền</h3><span class="row"><button type="button" class="chip" data-ivnew="dep" data-acc="${acc}">+ Nạp</button><button type="button" class="chip" data-ivnew="wd" data-acc="${acc}">− Rút</button></span></div>${m.slice(0,ivAllC?999:5).map(t=>`<button type="button" class="lrow ivrow" data-ivtx="${esc(t.id)}"><div class="grow"><b>${t.type==="wd"?(t.to?"Chuyển sang "+esc(ACC[t.to]||t.to):"Rút về bank"):(t.from?"Chuyển từ "+esc(ACC[t.from]||t.from):KIDS.includes(t.acc)?"Góp":"Nạp vào")}</b><div class="muted sm2">${dmyS(t.date)}</div></div><b class="nm ${t.type==="wd"?"neg":"pos"}">${t.type==="wd"?"−":"+"}${money(n(t.amt))}</b></button>`).join("")}</div>`};
/* vốn tài khoản cá nhân = tiền thật sự bỏ vào: giá mua mã đang giữ + tiền mặt − lời đã bán − cổ tức/lãi đã nhận (tiền mặt đã chứa các khoản đó) */
const taxIn=()=>{const bk=book("tax");return Math.max(0,holdings("tax").reduce((a,x)=>a+x.cost,0)+Math.max(0,cashOf("tax"))-bk.real.reduce((a,r)=>a+r.proc-r.cost,0)-bk.divs.reduce((a,d)=>a+n(d.amt),0))};
const acctVal=acc=>holdings(acc).reduce((a,h)=>a+h.val,0)+cashOf(acc);
const nyNow=()=>{const p=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"short",hour:"numeric",minute:"numeric",hourCycle:"h23"}).formatToParts(new Date());const g=k=>(p.find(x=>x.type===k)||{}).value;return {d:g("weekday"),m:(+g("hour")%24)*60+(+g("minute"))}};
const mktOpen=()=>{const x=nyNow();return !["Sat","Sun"].includes(x.d)&&x.m>=570&&x.m<960};
async function pxFetch(force){
  const v=inv();if(v.mode!=="auto"||!v.key||pxBusy)return;
  const syms=heldSyms();if(!syms.length)return;
  if(!force&&Date.now()-(PXC._at||0)<55e3)return;
  pxBusy=true;pxErr="";let got=0;
  for(const s of syms){
    try{
      const r=await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(s)}&token=${encodeURIComponent(v.key.trim())}`,{cache:"no-store"});
      if(r.status===401||r.status===403){pxErr="Khoá không đúng hoặc chưa kích hoạt";break}
      if(r.status===429){pxErr="Hết lượt miễn phí trong phút này, sẽ thử lại";break}
      if(!r.ok){pxErr="Nguồn giá lỗi ("+r.status+")";continue}
      const j=await r.json();
      if(j&&n(j.c)>0){PXC[s]={p:n(j.c),pc:n(j.pc),t:n(j.t)*1000||Date.now()};got++}
      else PXC[s]={...(PXC[s]||{}),none:1}; // quỹ tương hỗ/mã lạ: không có giá → dùng giá tự nhập
    }catch(e){pxErr=navigator.onLine===false?"Mất mạng, đang dùng giá lần trước":"Không lấy được giá";break}
  }
  PXC._at=Date.now();try{localStorage.setItem("ql-px",JSON.stringify(PXC))}catch(e){}
  pxBusy=false;
  if(got)qlog("Giá đầu tư: cập nhật "+got+"/"+syms.length+" mã");
  if(!$("#mod-inv").classList.contains("hidden"))renderInv();
  else if(got&&!$("#mod-home").classList.contains("hidden")&&typeof renderHome==="function")renderHome();
}
setInterval(()=>{if(document.visibilityState==="visible"&&!$("#mod-inv").classList.contains("hidden")&&mktOpen())pxFetch()},60e3);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&!$("#mod-inv").classList.contains("hidden"))pxFetch()});
function pxTimeTxt(){
  const v=inv();if(v.mode==="manual")return "Giá tự nhập";
  if(!v.key)return "Chưa có khoá lấy giá tự động";
  const ts=heldSyms().map(s=>PXC[s]&&PXC[s].t).filter(Boolean);if(!ts.length)return pxBusy?"Đang lấy giá…":"Chưa lấy được giá";
  const d=new Date(Math.max(...ts));
  return "Giá lúc "+d.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})+", "+["CN","T2","T3","T4","T5","T6","T7"][d.getDay()]+" "+d.getDate()+"/"+(d.getMonth()+1)+(mktOpen()?" · tự cập nhật mỗi phút":"");
}

/* ---- ghi lại giá trị cuối tháng (cho biểu đồ) ---- */
function snapNow(r,t){
  if(!(r>0||t>0))return;
  const mk=mKey(new Date()),s=inv().snap[mk];
  if(s&&Math.abs(s.r-r)<1&&Math.abs(s.t-t)<1)return;
  if(s&&Date.now()-(s.at||0)<30*60e3)return; // tối đa 30 phút ghi 1 lần (tránh đồng bộ liên tục)
  invW(v=>{v.snap[mk]={r:Math.round(r),t:Math.round(t),at:Date.now()}});
}

/* ---- giao diện ---- */
let ivKid="k529";try{ivKid=localStorage.getItem("ivKid")==="kutma"?"kutma":"k529"}catch(e){}
let ivTab="all",ivAl="tk",ivRY=null,ivTY=null,ivAllC=false,ivOpen=new Set();
try{ivTab=localStorage.getItem("ivTab")||"all"}catch(e){}
const C4=["--c1","--c2","--c3","--c4"];
const sw=c=>`<i class="ivsw" style="--g:var(${c})"></i>`;
function holdCard(h,acc){
  const showT=acc==="tax",open=ivOpen.has(acc+h.sym),today_=today();
  let lt=0,st=0;
  const rows=h.lots.map(l=>{const g=l.sh*(h.px-l.px),isL=isLT(l.date,today_);if(isL)lt+=g;else st+=g;
    const L=ltFrom(l.date),tag=!showT?"":isL?`<span class="tag ivt-ok">Dài hạn</span>`:`<span class="tag ivt-warn">Ngắn hạn · còn ${ivDays(today_,L)} ngày</span>`;
    return `<button type="button" class="ivlot" data-ivtx="${esc(l.id)}"><div><b>${shF(l.sh)} cổ × ${money(l.px)}</b><div class="d">mua ${dmyS(l.date)}${showT&&!isL?" · dài hạn từ "+dmyS(L):""}</div></div><div class="r"><b class="${g>=0?"pos":"neg"}">${sgn0(g)}</b>${tag?`<div>${tag}</div>`:""}</div></button>`}).join("");
  const srcT=h.src==="tay"?" · tự nhập":h.src==="mua"?" · giá mua":"";
  const gc=x=>x>=0?"pos":"neg";
  return `<div class="ivhold ${open?"open":""}" data-k="${esc(acc+h.sym)}"><button class="ivhh" type="button"><span class="ivtk">${esc(h.sym)}</span><div class="grow"><b>${shF(h.sh)} cổ</b><small>× ${money(h.px)}${srcT}</small></div><div class="rt"><b>${money(h.val)}</b><small class="${gc(h.gain)}">${h.gain>=0?"+":"−"}${money(Math.abs(h.gain))} · ${h.cost>0?pct1(h.gain/h.cost*100):"—"}</small></div></button>
  <div class="ivlots"><div class="ivstats"><div><span>Avg Cost</span><b>${money(h.cost/h.sh)}</b></div><div><span>Hôm nay</span><b class="${h.day!=null?gc(h.day):""}">${h.day!=null?(h.day>=0?"+":"−")+money(Math.abs(h.day)):"—"}</b></div><div><span>Vốn</span><b>${money(h.cost)}</b></div></div>${rows}<div class="ivlsum">${showT?`<div class="ivlt"><span>Dài hạn <b class="${gc(lt)}">${sgn0(lt)}</b></span><span>Ngắn hạn <b class="${gc(st)}">${sgn0(st)}</b></span></div>`:""}<button type="button" class="chip" data-ivren="${acc}|${esc(h.sym)}">✏️ Đổi mã</button><button type="button" class="chip" data-ivpx="${esc(h.sym)}">✏️ Giá${n(inv().px[h.sym])>0?": "+money(n(inv().px[h.sym])):""}</button></div></div></div>`;
}
const cashRow=acc=>`<button type="button" class="ivhh ivcash" data-ivcash="${acc}"><span class="ivtk">$</span><div class="grow"><b>Tiền mặt</b><small>chạm để sửa</small></div><div class="rt"><b class="${cashOf(acc)<0?"neg":""}">${money(cashOf(acc))}</b></div></button>`;
/* danh sách mã + tiền mặt gọn trong 1 thẻ */
const holdList=(hs,acc)=>`<div class="card ivlist">${hs.map(x=>holdCard(x,acc)).join("")}${cashRow(acc)}</div>`+(cashOf(acc)<-0.005&&inv().tx.some(t=>t&&t.acc===acc&&t.type==="buy"&&t.cash===true&&!t.own)?`<div class="card ivfix"><b>Tiền mặt đang âm ${money(-cashOf(acc))}</b><p>Nếu các mã ở trên là cổ phiếu đã có từ trước (không mua bằng tiền mặt trong tài khoản), bấm để không trừ tiền mặt nữa.</p><button type="button" class="btn primary" data-ivown="${acc}">Là cổ phiếu đã có sẵn</button></div>`:"");
/* số lớn đầu tab */
function ivHero(lab,val,hs,chips){
  const has=hs.some(x=>x.day!=null),day=hs.reduce((a,x)=>a+(x.day||0),0),base=val-day;
  return `<div class="ivnh"><div class="nl">${lab}</div><div class="nv" data-count="${val}">${money(val)}</div>
    ${has?`<div class="nd ${day>=0?"pos":"neg"}">${day>=0?"▲":"▼"} ${money(Math.abs(day))} <span>(${base>0?pct1(day/base*100):"—"}) hôm nay</span></div>`:""}
    <div class="npx"><span class="${pxErr?"neg":""}">${pxErr?"⚠ "+esc(pxErr):esc(pxTimeTxt())}</span>${inv().mode==="auto"&&inv().key?`<button type="button" class="ivref" id="ivRef">${pxBusy?"…":"↻"}</button>`:`<button type="button" class="ivref" id="ivToSet">⚙</button>`}</div>
    ${chips?`<div class="nc">${chips.map(([l,v,c])=>`<div><span>${l}</span><b class="${c||""}">${v}</b></div>`).join("")}</div>`:""}</div>`;
}
/* dòng gập/mở */
const ivFold=new Set();
const foldRow=(k,title,right,body)=>{const o=ivFold.has(k);return `<button type="button" class="ivfold ${o?"open":""}" data-ivfold="${k}"><span>${title}</span><span class="fr">${right} <i>›</i></span></button>${o?`<div class="ivfb">${body}</div>`:""}`};
/* phân bổ: 1 thanh màu */
function ivBar(mode){
  const d=allocData(mode),tot=d.reduce((a,b)=>a+b[1],0);if(!tot)return `<p class="muted ivempty">Chưa có gì để chia.</p>`;
  return `<div class="ivbar">${d.map(([nm,v],i)=>`<i style="flex:${v};background:var(${C4[i]||"--muted"})"></i>`).join("")}</div><div class="ivleg">${d.map(([nm,v],i)=>`<span><i style="background:var(${C4[i]||"--muted"})"></i>${esc(nm)} <b>${Math.round(v/tot*100)}%</b> <em>${usd0(v)}</em></span>`).join("")}</div>`;
}

function monthChart(v,lr,lt){
  const sn={...v.snap},cm=mKey(new Date());
  if(lr>0||lt>0)sn[cm]={r:lr,t:lt}; // tháng này luôn dùng số hiện tại, không đợi bản lưu 30 phút
  const ks=Object.keys(sn).filter(k=>/^\d{4}-\d{2}$/.test(k)).sort().slice(-12);
  if(!ks.length)return `<p class="muted ivempty">Biểu đồ bắt đầu ghi từ tháng này. Mỗi tháng app lưu giá trị cuối tháng của 2 tài khoản.</p>`;
  const R=ks.map(k=>n(sn[k].r)),T=ks.map(k=>n(sn[k].t)),mx0=Math.max(...ks.map((k,i)=>R[i]+T[i]),1);
  const step=[1e3,2e3,5e3,1e4,2e4,25e3,5e4,1e5,2e5,5e5,1e6].find(s=>mx0/s<=4)||1e6,max=Math.ceil(mx0/step)*step;
  const W=320,H=170,top=8,bot=20,left=36,cw=(W-left)/Math.max(ks.length,6),bw=Math.min(18,cw-6),y=v=>top+(H-top-bot)*(1-v/max);
  let s=`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Giá trị cuối mỗi tháng">`;
  for(let g=0;g<=max;g+=step)s+=`<line class="gl" x1="${left}" x2="${W}" y1="${y(g)}" y2="${y(g)}"/><text x="${left-6}" y="${y(g)+3}" text-anchor="end">${g>=1e3?(g/1e3)+"k":g}</text>`;
  ks.forEach((k,i)=>{const x=left+i*cw+(cw-bw)/2,r=R[i],t=T[i],y0=y(0),yr=y(r),yt=y(r+t),rad=Math.min(4,bw/2);
    const top_=t>0?yt:yr;
    s+=`<g class="ivcol" data-i="${i}"><rect class="hit" x="${left+i*cw}" y="${top}" width="${cw}" height="${H-top-bot}" rx="4"/>`;
    if(r>0)s+=t>0?`<rect x="${x}" y="${yr}" width="${bw}" height="${Math.max(0,y0-yr)}" fill="var(--c1)"/>`:`<path d="M${x} ${y0} V${yr+rad} a${rad} ${rad} 0 0 1 ${rad} -${rad} H${x+bw-rad} a${rad} ${rad} 0 0 1 ${rad} ${rad} V${y0} Z" fill="var(--c1)"/>`;
    if(t>0)s+=`<path d="M${x} ${yr-(r>0?2:0)} V${top_+rad} a${rad} ${rad} 0 0 1 ${rad} -${rad} H${x+bw-rad} a${rad} ${rad} 0 0 1 ${rad} ${rad} V${yr-(r>0?2:0)} Z" fill="var(--c2)"/>`;
    const [yy,mm]=k.split("-");if(ks.length<=6||i%2===ks.length%2||i===ks.length-1)s+=`<text x="${x+bw/2}" y="${H-5}" text-anchor="middle">${+mm===1?"1/"+yy.slice(2):+mm}</text>`;
    s+=`</g>`});
  s+="</svg>";
  ivChartData={ks,R,T};
  return `<div class="ivchart" id="ivChart">${s}</div>`;
}
let ivChartData=null;
function allocData(mode){
  const r=holdings("roth"),t=holdings("tax"),c={roth:Math.max(0,cashOf("roth")),tax:Math.max(0,cashOf("tax"))};
  if(mode==="acc")return [["Roth IRA",acctVal("roth")],["Cá nhân",acctVal("tax")]].filter(x=>x[1]>0);
  const m={};for(const h of [...r,...t])m[h.sym]=(m[h.sym]||0)+h.val;
  let a=Object.entries(m).sort((x,y)=>y[1]-x[1]);const cash=n(c.roth)+n(c.tax);
  if(a.length>4||(a.length===4&&cash>0)){const top=a.slice(0,3),rest=a.slice(3).reduce((s,x)=>s+x[1],0)+cash;return [...top,["Khác",rest]]}
  if(cash>0)a.push(["Tiền mặt",cash]);
  return a.filter(x=>x[1]>0);
}
function ivDonut(mode){
  const d=allocData(mode),tot=d.reduce((a,b)=>a+b[1],0);if(!tot)return `<p class="muted ivempty">Chưa có gì để chia.</p>`;
  const r=48,C=2*Math.PI*r;let off=0,s="";
  d.forEach(([nm,v],i)=>{const L=v/tot*C;s+=`<circle cx="60" cy="60" r="${r}" fill="none" stroke="var(${C4[i]})" stroke-width="16" stroke-dasharray="${Math.max(L-(d.length>1?2:0),0.5)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"><title>${esc(nm)}: ${usd0(v)}</title></circle>`;off+=L});
  s+=`<text x="60" y="56" text-anchor="middle" font-size="9" class="ivdm">Tổng</text><text x="60" y="71" text-anchor="middle" font-size="13" font-weight="700" class="ivdv">${usd0(tot)}</text>`;
  return `<div class="ivalloc"><svg viewBox="0 0 120 120" role="img" aria-label="Phân bổ">${s}</svg><div class="grow">${d.map(([nm,v],i)=>`<div class="lrow"><i class="gdot" style="--g:var(${C4[i]})"></i><span class="grow">${esc(nm)}</span><b class="nm">${usd0(v)}</b><span class="pc">${(v/tot*100).toFixed(1)}%</span></div>`).join("")}</div></div>`;
}
const ivSegs=(id,opts,cur)=>`<div class="ivsegs" data-seg="${id}">${opts.map(([v,l])=>`<button type="button" class="ivseg ${String(v)===String(cur)?"on":""}" data-v="${esc(v)}">${l}</button>`).join("")}</div>`;

/* nhắc góp Roth tháng này */
function rothDue(){
  const v=inv(),rm=v.rem;if(!rm.on||!(n(rm.amt)>0))return null;
  const t=today(),y=+t.slice(0,4),mk=t.slice(0,7);
  if(+t.slice(8)<Math.min(28,Math.max(1,n(rm.day)||1)))return null;
  const ct=book("roth").contrib;if(!ct.length)return null; // chưa ghi lần góp nào thì chưa nhắc
  const ytot=ct.filter(c=>+c.ty===y).reduce((a,c)=>a+n(c.amt),0),room=rothLim(y)-ytot;
  if(room<=0.009)return null;
  if(ct.some(c=>monthOf(c.date)===mk&&+c.ty===y))return null;
  return {amt:Math.min(n(rm.amt),room),y,room,full:Math.min(n(rm.amt),room)>=room-0.009};
}

/* lịch sử bán, gom theo tháng (yr: chỉ năm đó; lim: số tháng hiện trước khi bấm Xem hết) */
function soldCard(acc,yr,lim){
  const rl=book(acc).real.filter(r=>!yr||+r.sell.slice(0,4)===yr),sells={};for(const r of rl){const k=r.tx.id;(sells[k]=sells[k]||{t:r.tx,parts:[]}).parts.push(r)}
  const sl=Object.values(sells).sort((a,b)=>a.t.date<b.t.date?1:a.t.date>b.t.date?-1:(b.t.at||0)-(a.t.at||0)),showT=acc==="tax";
  if(lim&&!sl.length)return "";
  const gOf=x=>x.parts.reduce((a,r)=>a+r.proc-r.cost,0),tot=sl.reduce((a,x)=>a+gOf(x),0);
  const months=[];for(const x of sl){const m=x.t.date.slice(0,7);let g=months[months.length-1];if(!g||g.m!==m)months.push(g={m,xs:[]});g.xs.push(x)}
  const shown=lim&&!ivAllS[acc]?months.slice(0,lim):months;
  const row=({t,parts})=>{const g=gOf({parts}),L=parts.some(r=>r.lt),S_=parts.some(r=>!r.lt),miss=parts.some(r=>r.miss);
    return `<button type="button" class="lrow ivrow" data-ivtx="${esc(t.id)}"><span class="ivtk">${esc(t.sym)}</span><div class="grow"><b>${shF(n(t.sh))} cổ · ${dmyS(t.date).slice(0,-5)}</b><div class="muted sm2">bán ${money(n(t.sh)*n(t.px))} · ${miss?`<span class="neg">chưa ghi lần mua, lời chưa đúng</span>`:`mua ${[...new Set(parts.map(r=>dmyS(r.buy)))].join(", ")}`}${showT&&!miss?` · ${L?`<span class="tag ivt-ok">Dài hạn</span> `:""}${S_?`<span class="tag ivt-warn">Ngắn hạn</span>`:""}`:""}</div></div><b class="nm ${g>=0?"pos":"neg"}">${sgn0(g)}</b></button>`};
  return `<div class="card"><div class="chd"><h3>${yr?`Đã bán năm ${yr}`:"Lịch sử bán"}</h3>${sl.length?`<span>Lời <b class="${tot>=0?"pos":"neg"}">${sgn0(tot)}</b>${yr?"":" tất cả"}</span>`:`<button type="button" class="chip" data-ivnew="sell" data-acc="${acc}">+ Bán</button>`}</div>${sl.length?shown.map(g=>{const mt=g.xs.reduce((a,x)=>a+gOf(x),0);return `<div class="ivmh"><span>${mLabel(g.m)}</span><span>${g.xs.length} lần bán · <b class="${mt>=0?"pos":"neg"}">${sgn0(mt)}</b></span></div>${g.xs.map(row).join("")}`}).join("")+(lim&&months.length>lim?`<div class="lrow"><span class="grow"></span><button type="button" class="chip" data-ivalls="${acc}">${ivAllS[acc]?"Thu gọn":`Xem hết ${months.length} tháng`}</button></div>`:""):`<p class="muted ivempty">${yr?`Năm ${yr} chưa bán gì.`:"Chưa bán gì."}</p>`}</div>`;
}
let ivAllS={};
function soldFold(acc){const rl=book(acc).real;if(!rl.length)return "";const k=new Set(rl.map(r=>r.tx.id)).size,g=rl.reduce((a,r)=>a+r.proc-r.cost,0);
  return foldRow("sold-"+acc,"🧾 Lịch sử bán",`${k} lần · <b class="${g>=0?"pos":"neg"}">${sgn0(g)}</b>`,soldCard(acc,0,3))}
function moveFold(acc){const m=cashMoves(acc);if(!m.length&&acc!=="tax")return "";return foldRow("mv-"+acc,"🏦 Nạp / rút tiền",m.length?m.length+" lần":"",m.length?movesHtml(acc):`<div class="card"><div class="chd"><h3>Nạp / rút tiền</h3><span class="row"><button type="button" class="chip" data-ivnew="dep" data-acc="${acc}">+ Nạp</button><button type="button" class="chip" data-ivnew="wd" data-acc="${acc}">− Rút</button></span></div><p class="muted ivempty">Chưa có lần nạp/rút nào.</p></div>`)}
function renderInv(){
  const box=$("#mod-inv");if(!box||box.classList.contains("hidden"))return;
  if(holdWhileTyping("inv",box,renderInv))return;
  const v=inv(),rh=holdings("roth"),th=holdings("tax"),R=acctVal("roth"),T=acctVal("tax"),tot=R+T,t=today(),Y=+t.slice(0,4);
  snapNow(R,T);
  const pm=mShift(mKey(new Date()),-1),ps=v.snap[pm],pt=ps?n(ps.r)+n(ps.t):0;
  const empty=!v.tx.length&&!(cashOf("roth")+cashOf("tax"));
  let h=`<h2 class="pg">Đầu tư</h2><nav class="subnav ivtabs" id="ivTabs">${[["all","Tổng"],["roth","Roth IRA"],["tax","Cá nhân"],["kid","Của con"],["year","Thuế"]].map(([k,l])=>`<button type="button" data-ivt="${k}" class="${ivTab===k?"on":""}">${l}</button>`).join("")}</nav>`;

  if(ivTab==="all"){
    const due=rothDue(),gc=x=>x>=0?"pos":"neg",gs=x=>(x>=0?"+":"−")+money(Math.abs(x));
    // vốn: Roth = tiền đã góp (giống Fidelity); Cá nhân = giá vốn cổ phiếu + tiền mặt
    const rPrin=rothPrin(),rG=rPrin>0?R-rPrin:rh.reduce((a,x)=>a+x.gain,0),rIn=rPrin>0?rPrin:R-rG;
    const tIn=taxIn(),gIn=rIn+tIn;
    // lời/lỗ ĐÃ BÁN (đã chốt), không tính mã đang giữ
    const zY=["roth","tax"].reduce((s,a)=>s+book(a).real.filter(x=>+x.sell.slice(0,4)===Y).reduce((q,x)=>q+x.proc-x.cost,0),0);
    h+=ivHero("Tổng tài sản · 2 tài khoản",tot,[...rh,...th],empty?null:[["Vốn bỏ vào",money(gIn)],["Lời đã bán "+Y,gs(zY),gc(zY)]]);
    if(due)h+=`<div class="ivtodo"><span>🔔 Góp Roth tháng ${+t.slice(5,7)} · <b>${money(due.amt)}</b></span><button type="button" class="chip on" id="ivDue">Đã góp</button></div>`;
    if(empty)h+=`<div class="card ivwel"><b>Bắt đầu</b><p class="muted">Ghi lại các lần mua cổ phiếu/ETF và các lần góp Roth. App tự tính giá trị, lãi/lỗ, ngắn hạn/dài hạn và tóm tắt thuế.</p><div class="row"><button type="button" class="btn primary" data-ivnew="buy">+ Ghi lần mua</button><button type="button" class="btn" data-ivnew="contrib">+ Ghi lần góp Roth</button></div></div>`;
    else{
      const dOf=hs=>hs.some(x=>x.day!=null)?hs.reduce((a,x)=>a+(x.day||0),0):null;
      h+=`<div class="card ivacs">${[["roth","Roth IRA",R,dOf(rh),"--c1"],["tax","Cá nhân",T,dOf(th),"--c2"]].map(([k,l,v,d,c])=>`<button type="button" class="ivac" data-ivgo="${k}"><i style="background:var(${c})"></i><div class="grow"><b>${l}</b>${d!=null?`<small class="${gc(d)}">${gs(d)} hôm nay</small>`:""}</div><b class="av">${money(v)}</b><span class="fr">›</span></button>`).join("")}
        ${tot>0?`<div class="ivbar sm"><i style="flex:${Math.max(0,R)};background:var(--c1)"></i><i style="flex:${Math.max(0,T)};background:var(--c2)"></i></div>`:""}</div>`;
      {const K=KIDS.reduce((x,a)=>x+acctVal(a),0);if(K>0||inv().tx.some(t=>KIDS.includes(t.acc)))h+=`<button type="button" class="ivfold ivkrow" data-ivgo="kid"><span>👶 Của con · ${esc(kidName())}<small>không tính vào tổng</small></span><span class="fr"><b>${money(K)}</b> ›</span></button>`}
      h+=`<div class="card"><div class="chd"><h3>Phân bổ</h3>${ivSegs("al",[["tk","Theo mã"],["acc","Tài khoản"]],ivAl)}</div>${ivBar(ivAl)}</div>`;
      const nM=Object.keys(v.snap).filter(k=>/^\d{4}-\d{2}$/.test(k)).length||1;
      h+=foldRow("chart","📊 Giá trị theo tháng",nM+" tháng",`<div class="card"><div class="ivlg"><span>${sw("--c1")}Roth IRA</span><span>${sw("--c2")}Cá nhân</span></div>${monthChart(v,R,T)}<p class="hint">Chạm vào cột để xem số. Phần tăng gồm cả tiền góp thêm.</p></div>`);
    }
  }

  else if(ivTab==="roth"){
    const bk=book("roth"),ct=bk.contrib,yrs=new Set(ct.map(c=>+c.ty));yrs.add(Y);yrs.add(Y-1);
    const ys=[...yrs].sort((a,b)=>b-a).slice(0,4);if(!ivRY||!ys.includes(ivRY))ivRY=t<=Y+"-04-15"&&ct.filter(c=>+c.ty===Y-1).reduce((a,c)=>a+n(c.amt),0)<rothLim(Y-1)&&ct.some(c=>+c.ty===Y-1)?Y-1:Y;
    const got=ct.filter(c=>+c.ty===ivRY).reduce((a,c)=>a+n(c.amt),0),lim=rothLim(ivRY),p=Math.min(100,got/lim*100),dl=(ivRY+1)+"-04-15";
    const prin=rothPrin(),earn=R-prin;
    h+=ivHero("Roth IRA",R,rh,[["Tiền gốc",money(prin)],["Tiền "+(earn>=0?"lãi":"lỗ"),(earn>=0?"+":"−")+money(Math.abs(earn)),earn>=0?"pos":"neg"]]);
    const note=got>=lim-0.009?(got>lim+0.009?`<span class="neg">⚠ Góp dư ${money(got-lim)}, cần rút phần dư trước hạn khai thuế</span>`:"✓ Đã góp đủ"):t>dl?`Đã hết hạn góp cho năm ${ivRY}`:`Còn được góp <b>${money(lim-got)}</b> · hạn 15/4/${ivRY+1}`;
    h+=`<div class="ivtools"><button type="button" class="btn primary" data-ivnew="buy" data-acc="roth">+ Mua</button><button type="button" class="btn" data-ivnew="sell" data-acc="roth">Bán</button><button type="button" class="btn" data-ivnew="contrib" data-acc="roth">+ Góp</button></div>`;
    h+=`<div class="card"><div class="chd"><h3>Góp năm ${ivRY}</h3>${ivSegs("ry",ys.map(y=>[y,y]),ivRY)}</div>
      <div class="ivrbig"><b>${money(got)}</b><span>/ ${usd0(lim)}</span></div>
      <div class="ivprog ${got>=lim-0.009?"full":""}"><i style="width:${p}%"></i></div>
      <div class="ivmeta"><span>${note}</span></div>
      <div class="ivyact"><button type="button" class="chip" data-ivyset="${ivRY}">✏️ Điền tổng năm</button><a href="#" data-ivlim="${ivRY}">sửa giới hạn</a></div></div>`;
    h+=`<div class="chd ivsech"><h3>Đang giữ</h3></div>${holdList(rh,"roth")}`;
    const cl=[...ct].sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.at||0)-(a.at||0));
    h+=foldRow("contrib","💵 Các lần góp",cl.length+" lần",`<div class="card"><div class="chd"><h3>Các lần góp</h3><button type="button" class="chip" data-ivnew="contrib">+ Góp</button></div>${cl.length?cl.map(c=>`<button type="button" class="lrow ivrow" data-ivtx="${esc(c.id)}"><div class="grow"><b>${c.sum?"Tổng cả năm":dmyS(c.date)}</b>${c.from?`<div class="muted sm2">từ ${esc(ACC[c.from]||c.from)}</div>`:""}</div><span class="ivy ${+c.ty<+c.date.slice(0,4)?"prev":""}">năm thuế ${+c.ty}</span><b class="nm">${money(n(c.amt))}</b></button>`).join(""):`<p class="muted ivempty">Chưa ghi lần góp nào.</p>`}</div>`);
    h+=soldFold("roth")+moveFold("roth");
  }

  else if(ivTab==="tax"){
    const cost=th.reduce((a,x)=>a+x.cost,0),hv=th.reduce((a,x)=>a+x.val,0);
    const rzY=book("tax").real.filter(r=>+r.sell.slice(0,4)===Y).reduce((a,r)=>a+r.proc-r.cost,0);
    h+=ivHero("Tài khoản cá nhân",T,th,[["Vốn",usd0(taxIn())],["Lãi chưa bán",sgn0(hv-cost),hv-cost>=0?"pos":"neg"],["Lời đã bán "+Y,sgn0(rzY),rzY>=0?"pos":"neg"]]);
    h+=`<div class="ivtools"><button type="button" class="btn primary" data-ivnew="buy" data-acc="tax">+ Mua</button><button type="button" class="btn" data-ivnew="sell" data-acc="tax">Bán</button><button type="button" class="btn" data-ivnew="dep" data-acc="tax">+ Nạp</button><button type="button" class="btn" data-ivnew="div" data-acc="tax">+ Cổ tức</button></div>
      ${holdList(th,"tax")}${cashOf("tax")>0.005?`<div class="ivxf"><span>⇄ Chuyển tiền mặt sang</span>${[["roth","Roth IRA"],["kutma","UTMA"],["k529","529"]].map(([a,l])=>`<button type="button" class="chip" data-ivxf="${a}">${l}</button>`).join("")}</div>`:""}${soldFold("tax")}${moveFold("tax")}`;
  }

  else if(ivTab==="kid"){
    const kv=a=>acctVal(a),kin=a=>cashMoves(a).reduce((x,t)=>x+(t.type==="dep"?1:-1)*n(t.amt),0)+inv().tx.filter(t=>t&&t.acc===a&&t.type==="buy"&&t.own).reduce((x,t)=>x+n(t.sh)*n(t.px),0);
    const K=KIDS.reduce((x,a)=>x+kv(a),0),KI=KIDS.reduce((x,a)=>x+kin(a),0),kh=KIDS.flatMap(a=>holdings(a)),gs=x=>(x>=0?"+":"−")+money(Math.abs(x));
    h+=ivHero("Của con · "+esc(kidName()),K,kh,[["Đã góp",money(KI)],["Lãi/lỗ",KI>0?gs(K-KI):"—",KI>0?(K-KI>=0?"pos":"neg"):""]]);
    const a=ivKid,hs=holdings(a),v1=kv(a),in1=kin(a);
    h+=`<div class="ivkseg">${ivSegs("kid",KIDS.map(k=>[k,k==="k529"?"529":"UTMA"]),a)}</div>
      <div class="card ivkc"><div class="chd"><h3>${esc(ACC[a])}</h3><b class="nm">${money(v1)}</b></div>
      <div class="ivkm"><span>Đã góp${a==="k529"?" từ trước tới giờ":""} <b>${money(in1)}</b></span>${in1>0?`<span>Lãi/lỗ <b class="${v1-in1>=0?"pos":"neg"}">${gs(v1-in1)}</b></span>`:""}</div></div>`;
    h+=`<div class="ivtools"><button type="button" class="btn primary" data-ivnew="buy" data-acc="${a}">+ Mua</button><button type="button" class="btn" data-ivnew="sell" data-acc="${a}">Bán</button><button type="button" class="btn" data-ivnew="dep" data-acc="${a}">+ Góp</button></div>`;
    h+=holdList(hs,a);
    if(!hs.length&&!cashMoves(a).length&&!cashOf(a))h+=`<p class="muted ivempty">Chưa có gì. Bấm <b>+ Góp</b> để ghi lần góp, hoặc chạm Tiền mặt để nhập số dư hiện có.</p>`;
    const mv=cashMoves(a);
    if(mv.length)h+=foldRow("kmv-"+a,"💵 Các lần góp / rút",mv.length+" lần",movesHtml(a));
    h+=soldFold(a);
  }

  else{ // thuế
    const bk=book("tax"),yrs=new Set([Y,...bk.real.map(r=>+r.sell.slice(0,4)),...bk.divs.map(d=>+d.date.slice(0,4))]),ys=[...yrs].sort((a,b)=>b-a).slice(0,4);
    if(!ivTY||!ys.includes(ivTY))ivTY=Y;
    const rl=bk.real.filter(r=>+r.sell.slice(0,4)===ivTY),stg=rl.filter(r=>!r.lt).reduce((a,r)=>a+r.proc-r.cost,0),ltg=rl.filter(r=>r.lt).reduce((a,r)=>a+r.proc-r.cost,0);
    const dv=bk.divs.filter(d=>+d.date.slice(0,4)===ivTY),q=dv.filter(d=>d.dk==="q").reduce((a,d)=>a+n(d.amt),0),o=dv.filter(d=>d.dk==="o").reduce((a,d)=>a+n(d.amt),0),it=dv.filter(d=>d.dk==="i").reduce((a,d)=>a+n(d.amt),0);
    const cl=v=>v>0.005?"pos":v<-0.005?"neg":"",fx=v=>Math.abs(v)<0.005?"$0.00":(v>0?"+":"−")+money(Math.abs(v));
    h+=`<div class="card"><div class="chd"><h3>Tóm tắt thuế năm ${ivTY} · tài khoản cá nhân</h3>${ys.length>1?ivSegs("ty",ys.map(y=>[y,y]),ivTY):""}</div>
      <div class="ivtxg"><div class="tx"><span>Lãi/lỗ đã bán · ngắn hạn</span><b class="${cl(stg)}">${fx(stg)}</b><small>giữ ≤ 1 năm, tính như lương</small></div>
      <div class="tx"><span>Lãi/lỗ đã bán · dài hạn</span><b class="${cl(ltg)}">${fx(ltg)}</b><small>giữ &gt; 1 năm, thuế 0–15%</small></div>
      <div class="tx"><span>Cổ tức</span><b>${money(q+o)}</b><small>${money(q)} qualified · ${money(o)} thường</small></div>
      <div class="tx"><span>Lãi tiền mặt</span><b>${money(it)}</b><small>tính như lương</small></div></div>
      <div class="ivnet"><span>Tổng lãi/lỗ đã bán sau khi bù trừ</span><b class="${cl(stg+ltg)}">${fx(stg+ltg)}</b></div>
      ${stg+ltg<-3000?`<p class="hint">Lỗ ròng chỉ trừ vào thu nhập tối đa $3,000 mỗi năm, phần còn lại chuyển sang năm sau.</p>`:""}</div>`;
    h+=soldCard("tax",ivTY);
    const dl=[...dv].sort((a,b)=>a.date<b.date?1:-1);
    h+=`<div class="card"><div class="chd"><h3>Cổ tức và lãi đã nhận</h3><button type="button" class="chip" data-ivnew="div" data-acc="tax">+ Thêm</button></div>${dl.length?dl.slice(0,ivAllC?999:6).map(d=>`<button type="button" class="lrow ivrow" data-ivtx="${esc(d.id)}"><span class="ivtk">${esc(d.sym||"$")}</span><div class="grow"><b>${dmyS(d.date)}</b><div class="muted sm2">${{q:"Cổ tức qualified",o:"Cổ tức thường",i:"Lãi tiền mặt"}[d.dk]||"Cổ tức"}</div></div><b class="nm">${money(n(d.amt))}</b></button>`).join("")+(dl.length>6?`<div class="lrow"><span class="grow"></span><button type="button" class="chip" id="ivAllC">${ivAllC?"Thu gọn":"Xem hết"}</button></div>`:""):`<p class="muted ivempty">Chưa ghi cổ tức nào năm ${ivTY}.</p>`}</div>`;
    if(ivTY===Y){ // gợi ý: lô ngắn hạn đang lãi sắp thành dài hạn
      const tips=[];for(const x of th)for(const l of x.lots){const L=ltFrom(l.date),g=l.sh*(x.px-l.px);if(L>t&&g>0&&ivDays(t,L)<=120)tips.push({sym:x.sym,l,L,g})}
      tips.sort((a,b)=>a.L<b.L?-1:1);
      if(tips.length)h+=`<div class="card ivwarn"><b>💡 Đừng bán vội</b>${tips.slice(0,3).map(p=>`<p>${esc(p.sym)} (${shF(p.l.sh)} cổ mua ${dmyS(p.l.date)}) đang lãi ${sgn0(p.g)} nhưng còn ngắn hạn. Chờ tới <b>${dmyS(p.L)}</b> (${ivDays(t,p.L)} ngày nữa) để thành dài hạn.</p>`).join("")}</div>`;
    }
    h+=`<p class="hint">Số ước tính để tham khảo, khi khai thuế dùng form 1099 của công ty môi giới. Roth IRA không có gì phải khai.</p>`;
  }
  box.innerHTML=h;
  if(typeof countMoney==="function")try{countMoney(box)}catch(e){}
}

/* ---- sự kiện (gắn 1 lần vào vùng trang) ---- */
function ivTip(g){
  const tip=$("#ivTip")||(document.body.insertAdjacentHTML("beforeend",'<div id="ivTip" class="ivtip hidden"></div>'),$("#ivTip"));
  const i=+g.dataset.i,d=ivChartData;if(!d)return;$$("#ivChart .ivcol").forEach(c=>c.classList.toggle("on",c===g));
  const [yy,mm]=d.ks[i].split("-");
  tip.innerHTML=`<span class="t">Cuối tháng ${+mm}/${yy}</span><div>${sw("--c1")}Roth IRA<b>${usd0(d.R[i])}</b></div><div>${sw("--c2")}Cá nhân<b>${usd0(d.T[i])}</b></div><div class="tt">Tổng<b>${usd0(d.R[i]+d.T[i])}</b></div>`;
  tip.classList.remove("hidden");const r=g.getBoundingClientRect();let x=r.left+r.width/2-80;x=Math.max(8,Math.min(innerWidth-176,x));tip.style.left=x+"px";tip.style.top=Math.max(8,r.top-96)+"px";
  clearTimeout(ivTip.h);ivTip.h=setTimeout(()=>{tip.classList.add("hidden");$$("#ivChart .ivcol").forEach(c=>c.classList.remove("on"))},3500);
}
{
  const box=$("#mod-inv");
  box.addEventListener("click",async e=>{
    const el=e.target.closest("button,a,.ivcol");if(!el)return;
    if(el.matches("a"))e.preventDefault();
    if(el.dataset.ivt){ivTab=el.dataset.ivt;try{localStorage.setItem("ivTab",ivTab)}catch(x){}ivAllC=false;renderInv();scrollTo(0,0);return}
    if(el.classList.contains("ivcol")){ivTip(el);return}
    if(el.dataset.ivgo){ivTab=el.dataset.ivgo;try{localStorage.setItem("ivTab",ivTab)}catch(x){}renderInv();scrollTo(0,0);return}
    const sg=el.closest("[data-seg]");
    if(sg&&el.classList.contains("ivseg")){const k=sg.dataset.seg,val=el.dataset.v;
      if(k==="al")ivAl=val;else if(k==="kid"){ivKid=val;try{localStorage.setItem("ivKid",val)}catch(x){}}else if(k==="ry")ivRY=+val;else if(k==="ty")ivTY=+val;
      else if(k==="mode"){invW(v=>{v.mode=val});if(val==="auto")pxFetch(true)}
      renderInv();return}
    if(el.id==="ivRef"){pxFetch(true);renderInv();return}
    if(el.dataset.ivfold){const k=el.dataset.ivfold;ivFold.has(k)?ivFold.delete(k):ivFold.add(k);renderInv();return}
    if(el.dataset.ivalls){const a=el.dataset.ivalls;ivAllS[a]=!ivAllS[a];renderInv();return}
    if(el.id==="ivAllC"){ivAllC=!ivAllC;renderInv();return}
    if(el.id==="ivDue"){const d=rothDue();if(d){invW(v=>v.tx.push({id:uid(),acc:"roth",type:"contrib",cash:true,date:today(),amt:+d.amt.toFixed(2),ty:d.y,at:Date.now()}));toast(`Đã ghi góp Roth ${money(d.amt)} cho năm ${d.y}`,()=>{invW(v=>{v.tx=v.tx.filter(t=>!(t.type==="contrib"&&t.date===today()&&Math.abs(n(t.amt)-d.amt)<0.01))});renderInv()});renderInv()}return}
    if(el.id==="ivToSet"){showMod("set");setTimeout(()=>{if(window.openSet)openSet("invSet")},50);return}
    if(el.dataset.ivown){const a=el.dataset.ivown,at=n(inv().cashAt[a]),bak=JSON.parse(JSON.stringify(inv().tx));
      invW(v=>{v.tx=v.tx.map(t=>t&&t.acc===a&&t.type==="buy"&&t.cash===true&&!t.own&&n(t.at)>at?{...t,own:true,cash:false}:t)});renderInv();
      toast("Đã đánh dấu là cổ phiếu đã có sẵn",()=>{invW(v=>{v.tx=bak});renderInv()});return}
    if(el.dataset.ivxf){const d=el.dataset.ivxf;ivOpenTx(null,d==="roth"?"contrib":"dep",d,{lock:d,src:"tax"});return}
    if(el.dataset.ivnew){ivOpenTx(null,el.dataset.ivnew,el.dataset.acc);return}
    if(el.dataset.ivtx){const t=inv().tx.find(x=>x.id===el.dataset.ivtx);if(t)ivOpenTx(t);return}
    if(el.dataset.ivsell){const [a,sy]=el.dataset.ivsell.split("|");ivOpenTx(null,"sell",a);const f=$("#ivForm");f.sym.value=sy;const p=pxOf(sy)[0];if(p>0)f.px.value=+p.toFixed(4);ivForm();return}
    if(el.dataset.ivren){const [a,old]=el.dataset.ivren.split("|");const r=await ivAskVal(`Đổi mã ${old} · ${ACC[a]}`,old,`Sửa mọi lần mua, bán, cổ tức của ${old} trong tài khoản ${ACC[a]} sang mã mới.`,false,"text");if(r===undefined)return;
      const nw=String(r).trim().toUpperCase().replace(/\s+/g,"");if(!nw||nw===old)return;
      if(book(a).lots[nw]&&!await ask(`Tài khoản ${ACC[a]} đã có mã ${nw}. Gộp ${old} vào ${nw}?`))return;
      const bak=JSON.parse(JSON.stringify(inv().tx));
      invW(v=>{v.tx=v.tx.map(t=>t.acc===a&&t.sym===old?{...t,sym:nw}:t);if(v.px[old]&&!v.px[nw])v.px[nw]=v.px[old];if(!v.tx.some(t=>t.sym===old))delete v.px[old]});
      ivOpen.delete(a+old);ivOpen.add(a+nw);renderInv();pxFetch(true);
      toast(`Đã đổi ${old} → ${nw}`,()=>{invW(v=>{v.tx=bak});renderInv()});return}
    if(el.dataset.ivpx){const s=el.dataset.ivpx,cur=n(inv().px[s]);const r=await ivAskVal(`Giá tự nhập · ${s}`,cur||pxOf(s)[0],"Dùng khi chọn Tự nhập, hoặc khi mã này không có giá tự động (vd. quỹ tương hỗ). Để trống để bỏ.",true);if(r===undefined)return;invW(v=>{if(r>0)v.px[s]=r;else delete v.px[s]});renderInv();return}
    if(el.dataset.ivcash){const a=el.dataset.ivcash,r=await ivAskVal(`Tiền mặt · ${ACC[a]}`,+cashOf(a).toFixed(2),"Số dư tiền mặt hiện có trong tài khoản (Fidelity: dòng SPAXX / Cash). Từ giờ app tự cộng khi bán, nhận cổ tức, góp Roth và tự trừ khi mua.");if(r===undefined)return;invW(v=>{v.cash[a]=r||0;v.cashAt[a]=Date.now()});renderInv();return}
    if(el.dataset.ivyset){const y=+el.dataset.ivyset,old=book("roth").contrib.filter(c=>+c.ty===y),got=old.reduce((a,c)=>a+n(c.amt),0);
      const r=await ivAskVal(`Tổng đã góp năm thuế ${y}`,got||"",`Nhập tổng số đã góp vào Roth cho năm thuế ${y} (xem mục Contributions trong app môi giới hoặc form 5498).${old.length>1?` ${old.length} lần góp đã ghi của năm này sẽ gộp thành 1 dòng.`:""}`,true);
      if(r===undefined)return;const bak=JSON.parse(JSON.stringify(inv().tx));
      invW(v=>{v.tx=v.tx.filter(t=>!(t.acc==="roth"&&t.type==="contrib"&&+t.ty===y));if(r>0)v.tx.push({id:uid(),acc:"roth",type:"contrib",date:old.length?old.map(c=>c.date).sort().pop():(y===+today().slice(0,4)?today():y+"-12-31"),amt:+(+r).toFixed(2),ty:y,sum:1,at:Date.now()})});
      ivRY=y;renderInv();toast(r>0?`Năm ${y}: tổng góp ${money(r)}`:`Đã xoá tiền góp năm ${y}`,()=>{invW(v=>{v.tx=bak});renderInv()});return}
    if(el.dataset.ivlim){const y=+el.dataset.ivlim,r=await ivAskVal(`Giới hạn góp Roth năm ${y}`,rothLim(y),`Mặc định ${usd0(ROTH_LIM[y]||rothLim(y))}. Từ 50 tuổi được góp thêm (catch-up). Để trống để dùng mặc định.`,true);if(r===undefined)return;invW(v=>{if(r>0&&r!==ROTH_LIM[y])v.lim[y]=r;else delete v.lim[y]});renderInv();return}
    const hh=el.closest(".ivhh");if(hh&&el.classList.contains("ivhh")){const c=hh.closest(".ivhold"),k=c.dataset.k;c.classList.toggle("open");if(c.classList.contains("open"))ivOpen.add(k);else ivOpen.delete(k);return}
  });
  box.addEventListener("mouseover",e=>{const g=e.target.closest&&e.target.closest(".ivcol");if(g&&matchMedia("(hover:hover)").matches)ivTip(g)});
  box.addEventListener("change",e=>{
    const id=e.target.id;
    return;
    setTimeout(renderInv,0);
  });
}
function keyHelp(){
  say("Lấy khoá giá miễn phí (Finnhub):\n\n1. Mở finnhub.io trên máy tính hoặc điện thoại, bấm \"Get free API key\".\n2. Đăng ký bằng email (không cần thẻ).\n3. Vào Dashboard, chép dòng \"API key\".\n4. Quay lại đây, dán vào ô Khoá Finnhub.\n\nGói miễn phí: 60 lần lấy giá mỗi phút, đủ cho vài chục mã cổ phiếu và ETF Mỹ.").then(()=>{API.openUrl("https://finnhub.io/register")});
}

/* ---- hộp nhập 1 số (giá, tiền mặt, giới hạn) ---- */
function ivAskVal(title,val,hint,allowEmpty,kind){
  return new Promise(res=>{
    const d=$("#ivValDlg"),f=$("#ivValForm"),txt=kind==="text";
    f.val.type=txt?"text":"number";f.val.inputMode=txt?"text":"decimal";f.val.classList.toggle("mono",txt);f.val.autocapitalize=txt?"characters":"off";
    $("#ivValTitle").textContent=title;$("#ivValHint").textContent=hint||"";f.val.value=txt?(val||""):val?+(+val).toFixed(4):"";
    let done=false;
    f.onsubmit=e=>{e.preventDefault();const s=f.val.value.trim();if(!s&&!allowEmpty&&s!=="0"){f.val.focus();return}done=true;d.close();res(txt?s:s===""?0:Math.max(0,n(s)))};
    d.onclose=()=>{d.onclose=null;if(!done)res(undefined)};
    d.showModal();
  });
}

/* ---- hộp thêm/sửa giao dịch ---- */
let ivCur=null,ivLock=null,ivSrc="",ivOwn=null; // ivOwn: lần mua là cổ phiếu đã có sẵn (không trừ tiền mặt); null = tự chọn theo tiền mặt
function ivOpenTx(t,type,acc,o){o=o||{};
  if(t&&t.xid&&t.type==="wd"){const d=inv().tx.find(x=>x.xid===t.xid&&x.id!==t.id);if(d)t=d}
  ivSrc=t&&t.from||o.src||"";ivOwn=t?(t.type==="buy"?!!t.own:null):null;
  ivCur=t;const f=$("#ivForm");f.reset();
  ivLock=o.lock?o.lock:!t&&(ivTab==="roth"||ivTab==="tax"||ivTab==="kid")?(ivTab==="kid"?ivKid:ivTab):null; // mở từ trang Roth/Cá nhân: chỉ trong tài khoản đó
  const ty=t?t.type:(type||"buy"),ac=ivLock||(t?t.acc:(acc||(ty==="contrib"?"roth":"tax")));
  f.querySelector(`[name=type][value=${ty}]`).checked=true;
  f.querySelector(`[name=acc][value=${ac}]`).checked=true;
  f.date.value=t?t.date:today();
  f.sym.value=t?t.sym||"":"";f.sh.value=t&&t.sh!=null?t.sh:"";f.px.value=t&&t.px!=null?t.px:"";f.amt.value=t&&t.amt!=null?t.amt:"";
  if(!t&&ty==="contrib")f.amt.value=n(inv().rem.amt)||"";

  f.querySelector(`[name=dk][value=${t&&t.dk||"q"}]`).checked=true;
  ivTyOpts(t?+t.ty:null);
  $("#ivTitle").textContent=t?"Sửa giao dịch":ivLock?ACC[ivLock]:"Thêm giao dịch";$("#ivDel").style.display=t?"":"none";
  ivForm();$("#ivDlg").showModal();
}
function ivTyOpts(sel){
  const f=$("#ivForm"),d=f.date.value||today(),y=+d.slice(0,4),opts=[];for(let k=y;k>=Math.min(2018,y-8);k--)opts.push(k);
  if(sel&&!opts.includes(sel))opts.push(sel);
  f.ty.innerHTML=opts.map(o=>`<option value="${o}">${o}${o===y-1?" (năm trước)":""}</option>`).join("");
  f.ty.value=sel&&opts.includes(sel)?sel:y;
}
function ivForm(){
  const f=$("#ivForm"),ty=f.querySelector("[name=type]:checked").value,acc=f.querySelector("[name=acc]:checked").value;
  if(ty==="contrib"&&acc!=="roth")f.querySelector("[name=acc][value=roth]").checked=true;
  const show=(sel,on)=>$$(sel).forEach(x=>x.classList.toggle("hidden",!on));
  const mv=ty==="dep"||ty==="wd";show(".iv-acc",ty!=="contrib"&&!ivLock);f.querySelector("[name=type][value=contrib]").parentElement.classList.toggle("hidden",!!ivLock&&ivLock!=="roth");{const dl=f.querySelector("[name=type][value=dep]").parentElement;dl.lastChild.textContent=KIDS.includes(ivLock)?"Góp tiền":"Nạp tiền"}show(".iv-sym",ty!=="contrib"&&!mv);show(".iv-shpx",ty==="buy"||ty==="sell");show(".iv-amt",ty==="contrib"||ty==="div"||mv);
  show(".iv-ty",ty==="contrib");show(".iv-dk",ty==="div");
  $("#ivSymL").firstChild.textContent=ty==="div"?"Mã (để trống nếu là lãi tiền mặt)":"Mã";
  $("#ivDateL").firstChild.textContent=ty==="buy"?"Ngày mua":ty==="sell"?"Ngày bán":ty==="contrib"?"Ngày góp":ty==="wd"?"Ngày rút":ty==="dep"?"Ngày nạp":"Ngày nhận";
  $("#ivAmtL").firstChild.textContent=ty==="contrib"?"Số tiền góp ($)":ty==="wd"?"Số tiền rút về bank ($)":ty==="dep"?"Số tiền nạp vào ($)":"Số tiền ($)";
  // dòng tóm tắt
  const sym=f.sym.value.trim().toUpperCase(),sh=n(f.sh.value),px=n(f.px.value),d=f.date.value||today();let s="";
  if(ty==="buy"&&sh>0&&px>0)s=`Tổng <b>${money(sh*px)}</b>`+(acc==="tax"?` · thành <b>dài hạn</b> từ ${dmyS(ltFrom(d))}`:"");
  else if(ty==="sell"&&sym){const L=(book(acc).lots[sym]||[]).filter(l=>!ivCur||true),have=L.reduce((a,l)=>a+l.sh,0)+(ivCur&&ivCur.type==="sell"&&ivCur.sym===sym?n(ivCur.sh):0);
    s=have>0?`Đang giữ <b>${shF(have)}</b> cổ ${esc(sym)}`:`<span class="neg">Chưa có lần mua ${esc(sym)} trong tài khoản ${ACC[acc]}</span>`;
    if(sh>0&&px>0&&have>0){let left=sh,g=0,lt=0,st=0;for(const l of L){if(left<=0)break;const k=Math.min(left,l.sh),gg=k*(px-l.px);g+=gg;isLT(l.date,d)?lt+=gg:st+=gg;left-=k}
      s+=` · tiền bán <b>${money(sh*px)}</b> · lãi ước tính <b class="${g>=0?"pos":"neg"}">${sgn0(g)}</b>`+(acc==="tax"?` (dài hạn ${sgn0(lt)}, ngắn hạn ${sgn0(st)})`:"")+(sh>have+1e-9?` <span class="neg">· bán nhiều hơn số đang giữ</span>`:"")}}
  else if(ty==="contrib"){const y=+f.ty.value||+d.slice(0,4),got=book("roth").contrib.filter(c=>+c.ty===y&&(!ivCur||c.id!==ivCur.id)).reduce((a,c)=>a+n(c.amt),0),room=rothLim(y)-got,a=n(f.amt.value);
    s=`Năm ${y} đã góp ${money(got)} / ${usd0(rothLim(y))}`+(a>room+0.009?` · <span class="neg">vượt giới hạn ${money(a-room)}</span>`:` · còn ${money(Math.max(0,room-a))} sau lần này`)}
  // chọn nhanh mã đang có + bán hết
  const hs=holdings(acc),pk=$("#ivPick");
  if(ty!=="contrib"&&!mv&&hs.length){const cur=hs.find(h=>h.sym===sym);
    const html=`<div class="ivpl">${ty==="sell"?"Chọn mã đang có":"Mã đang có"}</div><div class="ivpc">${hs.map(h=>`<button type="button" class="chip ${h.sym===sym?"on":""}" data-pick="${esc(h.sym)}">${esc(h.sym)} <small>${shF(h.sh)}</small></button>`).join("")}</div>`+
      (ty==="sell"&&cur?`<button type="button" class="chip ivall ${Math.abs(n(f.sh.value)-cur.sh)<1e-9?"on":""}" data-allsh="${cur.sh}">Bán hết ${shF(cur.sh)} cổ</button>`:"");
    if(pk._h!==html){pk.innerHTML=html;pk._h=html} // không vẽ lại khi không đổi (vẽ lại giữa lúc bấm làm mất cú bấm)
    pk.classList.remove("hidden")}
  else{pk.innerHTML="";pk._h="";pk.classList.add("hidden")}
  // nguồn tiền khi nạp/góp: tiền mới hoặc chuyển từ tài khoản khác (có tiền mặt)
  {const sb=$("#ivSrc"),dest=ty==="contrib"?"roth":acc;let html="";
    if(ty==="buy"){const cash=cashOf(acc)+(ivCur&&ivCur.type==="buy"&&ivCur.cash===true&&!ivCur.own&&ivCur.acc===acc?n(ivCur.sh)*n(ivCur.px):0),own=ivOwn==null?cash<=0.005:ivOwn,tot=n(f.sh.value)*n(f.px.value);
      html=`<div class="ivpl">Tiền mua lấy từ</div><div class="ivpc"><button type="button" class="chip ${own?"":"on"}" data-own="0">Tiền mặt trong tài khoản <small>${money(cash)}</small></button><button type="button" class="chip ${own?"on":""}" data-own="1">Cổ phiếu đã có sẵn</button></div>`+
        (own?`<div class="ivsrcn">Không trừ tiền mặt. Dùng khi nhập mã đã mua từ trước${KIDS.includes(acc)?", giá mua được tính vào số đã góp":""}.</div>`:tot>cash+0.005?`<div class="ivsrcn neg">Tiền mặt chỉ còn ${money(cash)}, mua xong sẽ bị âm. Nếu là cổ phiếu đã có từ trước, chọn "Cổ phiếu đã có sẵn".</div>`:"")}
    else if(ty==="dep"||ty==="contrib"){
      const back=a=>ivCur&&ivCur.xid&&ivCur.from===a?n(ivCur.amt):0; // đang sửa: tiền nguồn đã bị trừ lần này
      const srcs=["roth","tax",...KIDS].filter(a=>a!==dest&&(a!=="kutma"||dest==="k529")).map(a=>[a,cashOf(a)+back(a)]).filter(([a,c])=>c>0.005||a===ivSrc);
      if(ivSrc&&!srcs.some(x=>x[0]===ivSrc))ivSrc="";
      if(srcs.length){const av=ivSrc?srcs.find(x=>x[0]===ivSrc)[1]:0,am=n(f.amt.value);
        const note=!ivSrc?"":ivSrc==="roth"?"⚠ Rút từ Roth: trừ vào tiền gốc đã góp. Tiền gốc rút ra không bị thuế, nhưng góp lại vẫn tính vào giới hạn năm."
          :ivSrc==="k529"&&!KIDS.includes(dest)?`⚠ Tiền 529 dành cho học phí của ${esc(kidName())}. Rút dùng việc khác thì phần lãi bị thuế và phạt 10%.`
          :ivSrc==="kutma"?`Tiền UTMA là của ${esc(kidName())}, chỉ chuyển sang 529 của bé.`:"";
        html=`<div class="ivpl">Nguồn tiền</div><div class="ivpc"><button type="button" class="chip ${ivSrc?"":"on"}" data-src="">Tiền mới (từ ngoài)</button>${srcs.map(([a,c])=>`<button type="button" class="chip ${ivSrc===a?"on":""}" data-src="${a}">Từ ${esc(ACC[a])} <small>${money(c)}</small></button>`).join("")}</div>`+
          (ivSrc&&am>av+0.005?`<div class="ivsrcn neg">Vượt tiền mặt đang có ở ${esc(ACC[ivSrc])} (${money(av)})</div>`:"")+(note?`<div class="ivsrcn">${note}</div>`:"")+
          (ivSrc&&av>0?`<button type="button" class="chip ivall" data-srcall="${+av.toFixed(2)}">Chuyển hết ${money(av)}</button>`:"")}}
    else ivSrc="";
    if(ty!=="buy"&&!ivCur)ivOwn=null;
    if(sb._h!==html){sb.innerHTML=html;sb._h=html}sb.classList.toggle("hidden",!html)}
  {const lb={buy:"Tiền mặt sau khi mua",sell:"Tiền mặt sau khi bán",div:"Tiền mặt sau khi nhận",contrib:"Tiền mặt Roth sau khi góp",dep:"Tiền mặt sau khi nạp",wd:"Tiền mặt sau khi rút"}[ty];$("#ivCashTxt").textContent=lb;
   const ownNow=ty==="buy"&&(ivOwn==null?cashOf(acc)+(ivCur&&ivCur.type==="buy"&&ivCur.cash===true&&!ivCur.own&&ivCur.acc===acc?n(ivCur.sh)*n(ivCur.px):0)<=0.005:ivOwn),flow=ty==="sell"?sh*px:ty==="buy"?(ownNow?0:-sh*px):ty==="wd"?-n(f.amt.value):n(f.amt.value),ac2=ty==="contrib"?"roth":acc;
   $(".ivcashck").classList.toggle("hidden",!flow);if(flow){const was=ivCur&&ivCur.cash===true&&ivCur.acc===ac2&&n(ivCur.at)>n(inv().cashAt[ac2])?cashFlow(ivCur):0,after=cashOf(ac2)-was+flow;$("#ivCashAfter").innerHTML=`<b class="${after<0?"neg":""}">${money(after)}</b>`}else $("#ivCashAfter").innerHTML="";}
  $("#ivInfo").innerHTML=s;$("#ivInfo").classList.toggle("hidden",!s);
}
{
  const f=$("#ivForm");
  f.addEventListener("input",e=>{if(e.target.name==="date"){ivTyOpts(+f.ty.value);}ivForm()});
  f.addEventListener("change",()=>ivForm());
  $("#ivSrc").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.own!=null)ivOwn=b.dataset.own==="1";else if(b.dataset.srcall){f.amt.value=b.dataset.srcall}else if(b.dataset.src!=null)ivSrc=b.dataset.src;ivForm()});
  $("#ivPick").addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b)return;
    if(b.dataset.pick){const sym=b.dataset.pick,ty=f.querySelector("[name=type]:checked").value;f.sym.value=sym;
      if(ty==="sell"&&!n(f.px.value)){const p=pxOf(sym)[0];if(p>0)f.px.value=+p.toFixed(4)}
      if(ty==="sell"&&n(f.sh.value)>0){const acc=f.querySelector("[name=acc]:checked").value,h=holdings(acc).find(x=>x.sym===sym);if(h&&n(f.sh.value)>h.sh)f.sh.value=""}}
    else if(b.dataset.allsh)f.sh.value=+(+b.dataset.allsh).toFixed(6);
    ivForm();
  });
  f.sym.addEventListener("blur",()=>{f.sym.value=f.sym.value.trim().toUpperCase()});
  f.onsubmit=async e=>{
    e.preventDefault();
    const ty=f.querySelector("[name=type]:checked").value,acc=ty==="contrib"?"roth":f.querySelector("[name=acc]:checked").value;
    const sym=f.sym.value.trim().toUpperCase().replace(/\s+/g,""),date=f.date.value,sh=n(f.sh.value),px=n(f.px.value),amt=n(f.amt.value);
    if(!date)return say("Chọn ngày.");
    if((ty==="buy"||ty==="sell")&&(!sym||!(sh>0)||!(px>0)))return say("Điền mã, số cổ và giá mỗi cổ.");
    if((ty==="contrib"||ty==="div"||ty==="dep"||ty==="wd")&&!(amt>0))return say("Điền số tiền.");
    if(ty==="wd"&&amt>cashOf(acc)+(ivCur&&ivCur.type==="wd"?n(ivCur.amt):0)+0.005&&!await ask(`Tiền mặt trong ${ACC[acc]} chỉ còn ${money(cashOf(acc))}. Vẫn ghi rút ${money(amt)}?`))return;
    if(ty==="sell"){const have=(book(acc).lots[sym]||[]).reduce((a,l)=>a+l.sh,0)+(ivCur&&ivCur.type==="sell"&&ivCur.sym===sym&&ivCur.acc===acc?n(ivCur.sh):0);
      if(sh>have+1e-9&&!await ask(`Tài khoản ${ACC[acc]} chỉ đang giữ ${shF(have)} cổ ${sym}. Vẫn lưu?\n(Phần thiếu sẽ không có giá vốn: nên ghi lần mua trước.)`))return}
    const xf=(ty==="dep"||ty==="contrib")&&ivSrc?ivSrc:"";
    if(xf){const av=cashOf(xf)+(ivCur&&ivCur.xid&&ivCur.from===xf?n(ivCur.amt):0);if(amt>av+0.005)return say(`${ACC[xf]} chỉ còn ${money(av)} tiền mặt.`)}
    const rec={id:ivCur?ivCur.id:uid(),acc,type:ty,date,at:ivCur&&ivCur.cash===true&&ivCur.at||Date.now(),cash:true}; // giao dịch ghi trước v1.9.66 (chưa tính tiền mặt): lưu lại là bắt đầu tính
    if(ty==="buy"||ty==="sell")Object.assign(rec,{sym,sh,px});
    if(ty==="buy"){const was=ivCur&&ivCur.type==="buy"&&ivCur.cash===true&&!ivCur.own&&ivCur.acc===acc?sh*0+n(ivCur.sh)*n(ivCur.px):0;if(ivOwn==null?cashOf(acc)+was<=0.005:ivOwn){rec.own=true;rec.cash=false}}
    if(ty==="contrib")Object.assign(rec,{amt,ty:+f.ty.value||+date.slice(0,4)});
    if(ty==="dep"||ty==="wd")Object.assign(rec,{amt});
    if(ty==="div")Object.assign(rec,{sym,amt,dk:f.querySelector("[name=dk]:checked").value});
    const oldX=ivCur&&ivCur.xid,pairOld=oldX?inv().tx.find(x=>x.xid===oldX&&x.id!==rec.id):null;
    if(xf){rec.from=xf;rec.xid=oldX||uid()}
    invW(v=>{const i=v.tx.findIndex(x=>x.id===rec.id);if(i>=0)v.tx[i]=rec;else v.tx.push(rec);
      if(oldX)v.tx=v.tx.filter(x=>!(x.xid===oldX&&x.id!==rec.id)); // bỏ phía rút cũ, ghi lại bên dưới
      if(xf)v.tx.push({id:pairOld?pairOld.id:uid(),acc:xf,type:"wd",to:rec.acc,xid:rec.xid,date,amt,cash:true,at:pairOld&&pairOld.at||rec.at})});
    $("#ivDlg").close();
    if(ty==="buy"&&inv().mode==="auto")pxFetch(true);
    renderInv();if(typeof renderHome==="function"&&!$("#mod-home").classList.contains("hidden"))renderHome();
  };
  $("#ivDel").onclick=async()=>{
    if(!ivCur)return;const t=ivCur;
    $("#ivDlg").close();
    const both=inv().tx.filter(x=>x.id===t.id||(t.xid&&x.xid===t.xid));
    invW(v=>{v.tx=v.tx.filter(x=>!both.some(y=>y.id===x.id))});renderInv();
    toast(both.length>1?"Đã xoá lần chuyển (cả 2 tài khoản)":"Đã xoá giao dịch",()=>{invW(v=>{for(const y of both)if(!v.tx.some(x=>x.id===y.id))v.tx.push(y)});renderInv()});
  };
}

/* ---- gắn vào app: tab dưới, nút +, nhắc ở Tổng quan ---- */
{
  const sm=showMod;let first=true;
  showMod=function(m){
    if(first){first=false;let lm="",h="";try{lm=localStorage.getItem("lastMod")||"";h=location.hash}catch(e){}if(m==="home"&&lm==="inv"&&h!=="#today"&&S().startPage!=="today")m="inv"}
    const r=sm.call(this,m);
    if(m==="inv"){try{localStorage.setItem("lastMod","inv")}catch(e){}renderInv();pxFetch()}
    return r;
  };
  const uf=updateFab;
  updateFab=function(){uf.apply(this,arguments);const m=(($$("#side button.on")[0]||{}).dataset||{}).mod,fab=$("#fab");if(m==="inv"&&fab){fab.classList.remove("hidden");fab.dataset.m="inv"}};
  const fab=$("#fab"),ofc=fab.onclick;
  fab.onclick=e=>{if(fab.dataset.m==="inv"){ivOpenTx(null,ivTab==="roth"?"contrib":"buy",ivTab==="roth"?"roth":"tax");return}return ofc.call(fab,e)};
  $$("#side button").forEach(b=>{if(b.dataset.mod==="inv")b.onclick=()=>showMod("inv")});
  // Tổng quan: thêm dòng nhắc góp Roth vào "Việc cần làm"
  const rh=renderHome;
  renderHome=function(){
    const r=rh.apply(this,arguments),d=rothDue(),box=$("#homeTodo");
    try{homeInvCard()}catch(e){}
    if(d&&box){
      const ok=box.querySelector(".todo-ok");if(ok)ok.remove();
      box.insertAdjacentHTML("beforeend",`<button type="button" class="tdo warn" data-ivhome><i class="tdot"></i><b>Góp Roth ${usd0(d.amt)}</b><span class="s">tháng ${+today().slice(5,7)}</span><span class="tpay" role="button" tabindex="0" data-ivpay>Đã góp</span></button>`);
      const b=box.querySelector("[data-ivhome]");
      b.onclick=e=>{
        if(e.target.closest("[data-ivpay]")){e.stopPropagation();const x=rothDue();if(!x)return;invW(v=>v.tx.push({id:uid(),acc:"roth",type:"contrib",cash:true,date:today(),amt:+x.amt.toFixed(2),ty:x.y,at:Date.now()}));toast(`Đã ghi góp Roth ${money(x.amt)} cho năm ${x.y}`);renderHome();return}
        ivTab="roth";try{localStorage.setItem("ivTab","roth")}catch(x){}showMod("inv");scrollTo(0,0);
      };
    }
    return r;
  };
}

/* ---- Cài đặt → Đầu tư: nguồn giá + khoá Finnhub ---- */
function renderInvSet(){
  const b=$("#invSetBody");if(!b)return;if(holdWhileTyping("invset",b,renderInvSet))return;
  const v=inv();
  b.innerHTML=`${ivSegs("mode",[["auto","Tự động"],["manual","Tự nhập"]],v.mode)}
    ${v.mode==="auto"?`<label class="ivkey">Khoá Finnhub <span class="muted" style="font-weight:400">· miễn phí, dán 1 lần, máy kia tự nhận</span><input id="ivKey" value="${esc(v.key)}" placeholder="dán khoá vào đây" autocomplete="off" autocapitalize="off" spellcheck="false" class="mono"></label>
    <p class="hint ${pxErr?"neg":""}">${pxErr?"⚠ "+esc(pxErr):esc(pxTimeTxt())}</p>
    <p class="hint">Chưa có khoá? <a href="#" id="ivKeyHow">Cách lấy khoá (2 phút)</a>. Giá tự cập nhật mỗi phút khi trang Đầu tư đang mở trong giờ thị trường (8:30 sáng đến 3:00 chiều giờ Central). Quỹ tương hỗ (kiểu FXAIX) không có giá tự động: ở trang Đầu tư bấm vào mã, chọn ✏️ Giá tự nhập.</p>`
    :`<p class="hint">Ở trang Đầu tư bấm vào mã rồi chọn ✏️ Giá tự nhập. Mã chưa nhập giá thì dùng giá mua gần nhất.</p>`}`;
  const s=$("#invSet .accs");if(s)s.textContent=v.mode==="manual"?"Tự nhập":v.key?"Tự động":"Chưa có khoá";
}
{
  const c=$("#invSet");
  c.addEventListener("click",e=>{
    const el=e.target.closest("button,a");if(!el)return;
    if(el.id==="ivKeyHow"){e.preventDefault();keyHelp();return}
    if(el.classList.contains("ivseg")&&el.closest("[data-seg=mode]")){invW(v=>{v.mode=el.dataset.v});if(el.dataset.v==="auto")pxFetch(true);renderInvSet()}
  });
  c.addEventListener("change",e=>{if(e.target.id==="ivKey"){const k=e.target.value.trim();invW(v=>{v.key=k});PXC._at=0;pxErr="";pxFetch(true).then(renderInvSet);setTimeout(renderInvSet,0)}});
  const rs=renderSet;renderSet=function(){const r=rs.apply(this,arguments);renderInvSet();return r};
}

/* ---- Cài đặt → Đầu tư: nhắc góp Roth hàng tháng ---- */
function renderInvRem(){
  const b=$("#invRemBody");if(!b)return;if(holdWhileTyping("invrem",b,renderInvRem))return;
  const v=inv(),Y=+today().slice(0,4),a=n(v.rem.amt);
  b.innerHTML=`<label class="ivremon"><span>Bật nhắc mỗi tháng</span><span class="ivsw2"><input type="checkbox" id="ivRemOn" ${v.rem.on?"checked":""}><span></span></span></label>
    <div class="f2 ivrem"><label>Số tiền ($)<input id="ivRemAmt" type="number" step="0.01" min="0" inputmode="decimal" value="${a||""}"></label><label>Nhắc từ ngày<input id="ivRemDay" type="number" min="1" max="28" inputmode="numeric" value="${n(v.rem.day)||1}"></label></div>
    <p class="hint">${money(a)} × 12 = ${money(a*12)}${Math.abs(a*12-rothLim(Y))<0.01?" (đúng giới hạn năm "+Y+")":` · giới hạn năm ${Y} là ${usd0(rothLim(Y))}, góp đều mỗi tháng là ${money(rothLim(Y)/12)}`}. Nhắc hiện ở Tổng quan và đầu trang Đầu tư, tự tắt khi tháng đó đã góp hoặc năm đó đã đủ.</p>`;
  const s=$("#invRem .accs");if(s)s.textContent=v.rem.on?money(a)+"/tháng":"Tắt";
}
{
  $("#invRem").addEventListener("change",e=>{
    const id=e.target.id;
    if(id==="ivRemOn")invW(v=>{v.rem.on=e.target.checked});
    else if(id==="ivRemAmt")invW(v=>{v.rem.amt=Math.max(0,n(e.target.value))});
    else if(id==="ivRemDay")invW(v=>{v.rem.day=Math.min(28,Math.max(1,Math.round(n(e.target.value))||1))});
    else return;
    setTimeout(renderInvRem,0);
  });
  const rs=renderSet;renderSet=function(){const r=rs.apply(this,arguments);renderInvRem();return r};
}

/* ---- Tổng quan: thẻ Đầu tư (kiểu A J chọn 30/11) ---- */
function homeInvCard(){
  const old=$("#homeInv");if(old)old.remove();
  const v=inv();if(!v.tx.length&&!(n(v.cash.roth)+n(v.cash.tax)))return;
  const R=acctVal("roth"),T=acctVal("tax"),tot=R+T,hs=[...holdings("roth"),...holdings("tax")],hasDay=hs.some(x=>x.day!=null),day=hs.reduce((a,x)=>a+(x.day||0),0),cash=cashOf("roth")+cashOf("tax");
  const Y=+today().slice(0,4),rz=["roth","tax"].reduce((s,a)=>s+book(a).real.filter(r=>+r.sell.slice(0,4)===Y).reduce((x,r)=>x+r.proc-r.cost,0),0);
  const ry=book("roth").contrib.filter(c=>+c.ty===Y).reduce((a,c)=>a+n(c.amt),0);
  const gs=x=>(x>=0?"+":"−")+money(Math.abs(x)),gc=x=>x>=0?"pos":"neg";
  const el=$("#homeHero");if(!el)return;
  el.insertAdjacentHTML("afterend",`<button type="button" class="card hinv" id="homeInv"><div class="top"><span class="lb">📈 Đầu tư · 2 tài khoản</span><span class="go">Xem ›</span></div>
   <div class="kv">${money(tot)}</div><div class="ch">${hasDay&&tot-day>0?`<span class="${gc(day)}">${day>=0?"▲":"▼"} ${gs(day).slice(1)} (${pct1(day/(tot-day)*100)}) hôm nay</span>`:`<span class="muted">${esc(pxTimeTxt())}</span>`}</div>
   <div class="g3"><div><span>Roth IRA</span><b>${money(R)}</b></div><div><span>Cá nhân</span><b>${money(T)}</b></div><div><span>Tiền mặt</span><b class="${cash<0?"neg":""}">${money(cash)}</b></div></div>
   <div class="ft"><span>Lời đã bán ${Y} <b class="${gc(rz)}">${gs(rz)}</b></span><span>Roth ${Y}: <b>${usd0(ry)}</b> / ${usd0(rothLim(Y))}</span></div></button>`);
  $("#homeInv").onclick=()=>{ivTab="all";try{localStorage.setItem("ivTab","all")}catch(e){}showMod("inv");scrollTo(0,0)};
  pxFetch();
}
