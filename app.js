"use strict";
/* ==== js/storage.js ==== */

const APP_VER="1.9.99";
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const n=v=>{const x=parseFloat(v);return isFinite(x)?x:0};
const money=v=>(v<0?"-$":"$")+Math.abs(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ns=s=>String(s||"").toUpperCase().replace(/[\s\-_.:\/]/g,"");
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const ymd=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const today=()=>ymd(new Date());
const parseD=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
const addDays=(s,k)=>{const d=parseD(s);d.setDate(d.getDate()+k);return ymd(d)};
const monthOf=s=>String(s||"").slice(0,7);
const mKey=d=>ymd(d).slice(0,7);
const mShift=(k,delta)=>{const [y,m]=k.split("-").map(Number);return mKey(new Date(y,m-1+delta,1))};
const mLabel=k=>{const [y,m]=k.split("-");return "Tháng "+(+m)+"/"+y};
const DOW=["CN","T2","T3","T4","T5","T6","T7"];
const ST={kho:"Trong kho",ban:"Đã bán",tra:"Bị trả lại"};

/* ===== Lưu trữ: DB nằm trong bộ nhớ, ghi ra file qua API (Electron) hoặc localStorage (trình duyệt) ===== */
// nhật ký trên máy (150 dòng gần nhất) để tìm nguyên nhân khi có chuyện
function qlog(m){try{const a=JSON.parse(localStorage.getItem("ql-log")||"[]");a.push(new Date().toISOString().slice(0,19).replace("T"," ")+" v"+(typeof APP_VER!=="undefined"?APP_VER:"")+" · "+m);while(a.length>150)a.shift();localStorage.setItem("ql-log",JSON.stringify(a))}catch(e){}}
const recTxt=d=>d?`${(d.items||[]).length} món, ${(d.expenses||[]).length} khoản, ${(d.shifts||[]).length} ca`:"không có";
// trước khi ghi đè dữ liệu có món/khoản/ca bằng dữ liệu trống: cất bản cũ sang khoá "-cuu" để lấy lại được
const recN=d=>d?["items","expenses","shifts"].reduce((a,k)=>a+((d[k]||[]).length),0):0;
function guardSave(K,d){
  try{const j=JSON.stringify(d);
    if(!recN(d)){const old=localStorage.getItem(K);if(old&&old.length>200){let o=null;try{o=JSON.parse(old)}catch(e){}if(recN(o)>2){localStorage.setItem(K+"-cuu",old);localStorage.setItem(K+"-cuu-at",String(Date.now()));qlog("CHẶN: sắp ghi dữ liệu trống đè "+recTxt(o)+" → đã cất bản cứu")}}}
    localStorage.setItem(K,j)}catch(e){if(!guardSave.w){guardSave.w=1;qlog("LỖI lưu trên máy: "+(e&&e.name||e));typeof toast==="function"&&toast("⚠ Không lưu được trên máy (bộ nhớ đầy?)")}}
}
function browserApi(){
  const K="quan-ly-ca-nhan-db";
  return {
    info:{electron:false,dir:""},
    load:async()=>{let raw=null;try{raw=localStorage.getItem(K);const d=JSON.parse(raw);qlog("Mở app: "+(raw==null?"KHÔNG có dữ liệu trên máy":recTxt(d)+" · "+Math.round(raw.length/1024)+" KB"));return d}catch(e){qlog("Mở app: dữ liệu ĐỌC LỖI ("+(e&&e.message)+")");try{if(raw)localStorage.setItem(K+"-hong",raw)}catch(e2){}return null}}, // đọc lỗi: giữ nguyên bản gốc để cứu
    save:async d=>{guardSave(K,d);return true},
    saveSync:d=>{guardSave(K,d);return true},
    savePhoto:async d=>d, readPhoto:async n=>n, photoUrl:n=>n,
    openDir:async()=>{}, backupNow:async()=>"", openUrl:async u=>{window.open(u,"_blank","noopener")}
  };
}
const API=window.api||browserApi();
/* Hộp xác nhận/thông báo nằm trong app (thay confirm/alert gốc: trên Windows, sau hộp gốc của Electron
   ô nhập có thể không nhận phím cho tới khi bấm ra ngoài cửa sổ) */
function ask(msg,okOnly){
  return new Promise(res=>{
    const d=document.getElementById("askDlg"),back=document.activeElement;
    if(back&&back.blur&&back!==document.body)back.blur();
    document.getElementById("askMsg").textContent=msg;
    document.getElementById("askNo").style.display=okOnly?"none":"";
    d.returnValue="";
    d.onclose=()=>{d.onclose=null;res(okOnly?true:d.returnValue==="yes");if(back&&back.isConnected&&back.focus)setTimeout(()=>back.focus(),0)};
    d.showModal();setTimeout(()=>document.getElementById("askYes").focus(),0);
  });
}
const say=msg=>ask(msg,true);
// mở cửa sổ nào cũng đặt con trỏ vào ô nhập đầu tiên đang hiện
{const sm=HTMLDialogElement.prototype.showModal;
 HTMLDialogElement.prototype.showModal=function(){sm.call(this);if(this.id==="askDlg"||this.id==="viewer")return;
  setTimeout(()=>{const x=[...this.querySelectorAll("input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([disabled]),textarea,select")].find(e=>e.offsetParent!==null);if(x)x.focus()},0)}}
let DB={
  version:2, meta:{}, items:[], expenses:[], shifts:[], clock:null, budgets:{},
  cats:["Ăn uống","Nhà / Thuê","Xăng / Đi lại","Hoá đơn","Mua sắm","Sức khoẻ","Giải trí","Khác"],
  settings:{wage:23.5,otAfter:40,otMult:1.5,weekStart:0,lunch:30,payStart:"2026-11-01",theme:"dark"}
};
let saveT=null;
function save(){if(!dbReady)return;clearTimeout(saveT);saveT=setTimeout(()=>{API.save(DB).catch(()=>{});cloudSoon()},300)}
/* Đang gõ thì không vẽ lại vùng đó: vẽ lại dựng lại ô nhập nên mất focus (phone tụt bàn phím) và mất số đang gõ.
   Hoãn tới khi rời hẳn vùng đó (đồng bộ cloud, tải ảnh, lưu ô bên cạnh… đều đi qua đây) */
const isField=a=>!!(a&&a.matches&&a.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]),textarea,select"));
const typingIn=box=>{const a=document.activeElement;return isField(a)&&(!box||box.contains(a))};
const held=new Map();
function holdWhileTyping(key,box,fn){if(ptrDown){held.set(key,[box,fn]);return true}if(!typingIn(box))return false;held.set(key,[box,fn]);return true}
/* Đang nhấn chuột/ngón tay: chưa vẽ lại. Rời ô số (lưu + vẽ lại) xảy ra giữa lúc nhấn và thả nút Trả,
   vẽ lại lúc đó thay mất nút đang bấm nên cú bấm bị nuốt. Vẽ lại sau khi thả (sau click) */
let ptrDown=false;
const flushHeld=()=>{for(const [k,[box,fn]] of [...held])if(!typingIn(box)){held.delete(k);fn()}};
document.addEventListener("pointerdown",()=>{ptrDown=true},true);
for(const ev of ["pointerup","pointercancel"])document.addEventListener(ev,()=>setTimeout(()=>{ptrDown=false;flushHeld()},30),true);
document.addEventListener("focusout",()=>setTimeout(()=>{if(!ptrDown)flushHeld()},0));
// gửi form bằng Enter: rời ô trước để danh sách vẽ lại ngay
document.addEventListener("submit",()=>{const a=document.activeElement;if(isField(a))a.blur()},true);
function saveNow(){if(!dbReady)return;clearTimeout(saveT);try{API.saveSync(DB)}catch(e){}}
window.addEventListener("beforeunload",saveNow);
const S=()=>DB.settings;
const photoCache=new Map();
async function toFile(p){
  if(typeof p!=="string"||!p.startsWith("data:"))return p;
  if(photoCache.has(p))return photoCache.get(p);
  const name=await API.savePhoto(p);photoCache.set(p,name);return name;
}
async function procPhotos(v){
  for(const k of ["photos","packPhotos"])if(Array.isArray(v[k]))v[k]=await Promise.all(v[k].map(toFile));
}
const ph=d=>API.photoUrl(d);
const all=async()=>DB.items.map(x=>({...x}));
const put=async v=>{await procPhotos(v);const c={...v},k=DB.items.findIndex(i=>i.id===c.id);if(k>=0)DB.items[k]=c;else DB.items.push(c);save();return v};
const rm=async k=>{DB.items=DB.items.filter(i=>i.id!==k);save()};
const clr=async()=>{DB.items=[];save()};
const mget=async k=>DB.meta[k]!==undefined?{value:DB.meta[k]}:undefined;
const mput=async(k,v)=>{DB.meta[k]=v;save()};
var dbReady=false; // chưa đọc xong dữ liệu thì không được ghi (tránh ghi đè bằng dữ liệu trống khi app bị tắt lúc đang mở)
async function loadDb(){
  const d=await API.load();dbReady=true;
  if(d&&typeof d==="object"){
    DB={...DB,...d,settings:{...DB.settings,...(d.settings||{})}};
    for(const k of ["items","expenses","shifts","cats"])if(!Array.isArray(DB[k]))DB[k]=[];
    if(!DB.budgets||typeof DB.budgets!=="object")DB.budgets={};
    if(!DB.meta)DB.meta={};
    // đổi một lần: tuần CN–T7 (dữ liệu cũ lưu Thứ hai); sau đó tôn trọng lựa chọn trong Cài đặt
    if(!DB.meta.weekSun){DB.settings.weekStart=0;DB.meta.weekSun=1;save()}
  }
}

let items=[], cur=null, photos=[], packPhotos=[], PCT=15, status="kho";
const FEE_FIXED=0.40;
const calcFee=p=>p>0?+(p*PCT/100+FEE_FIXED).toFixed(2):0;
const shipShare=i=>n(i.shipTotal)/(n(i.shipN)||1);
// ship người mua trả (cả đơn) cộng vào doanh thu, chia đều như ship bạn trả; đơn không điền thì = 0 (đơn cũ không đổi)
const chargeShare=i=>i.shipMode==="buyer"?n(i.shipCharge)/(n(i.shipN)||1):0;
const profit=i=>i.status==="ban"?n(i.price)+chargeShare(i)-n(i.fees)-shipShare(i)-n(i.cost):null;

async function reload(){items=(await all()).sort((a,b)=>b.createdAt-a.createdAt);render();backupAge()}


$("#q").oninput=()=>render();$("#new").onclick=()=>openItem(null);
/* Tracking: có số tracking = đã ship = HOÀN THÀNH */
const shipped=i=>i.status==="ban"&&!!String(i.tracking||"").trim();
// mở thẳng web của hãng ship, đoán hãng theo dạng số tracking (không rõ thì USPS – hãng phổ biến nhất trên eBay)
function trackCarrier(s){
  if(/^1Z[0-9A-Z]{16}$/.test(s))return "UPS";
  if(/^(\d{12}|\d{15}|96\d{20}|0?\d{19}6\d{2})$/.test(s)&&!/^9[2-5]/.test(s))return "FedEx";
  if(/^\d{10}$/.test(s)||/^(JD|JJD|GM|LX|RX)[0-9A-Z]+$/.test(s))return "DHL";
  return "USPS";
}
function trackLink(t){
  const s=String(t||"").replace(/[\s-]/g,"").toUpperCase(),c=trackCarrier(s),e=encodeURIComponent(s);
  const u={UPS:"https://www.ups.com/track?tracknum="+e,FedEx:"https://www.fedex.com/fedextrack/?trknbr="+e,DHL:"https://www.dhl.com/us-en/home/tracking.html?tracking-id="+e+"&submit=1",USPS:"https://tools.usps.com/go/TrackConfirmAction?tLabels="+e}[c];
  return {c,u};
}
const fdate=s=>{const d=new Date(s);return isNaN(d)?"":d.getDate()+"/"+(d.getMonth()+1)};
 // tự cập nhật: mỗi số tối đa 1 lần/3 giờ; bấm tay: tối đa 1 lần/10 phút

;
/* ==== js/ebay.js ==== */

/* ===== Bán hàng eBay: tab theo bước, thẻ theo đơn, kho theo lô ===== */
let ebTab="kho",ebView="card",ebKf="all";
try{ebTab=localStorage.getItem("ebTab")||"kho"}catch(e){}
// có tracking = đã ship = Hoàn thành (trạng thái hãng chỉ hiện thêm trên thẻ)
function stageOf(i){
  if(i.status==="kho")return "kho";
  if(i.status==="tra")return "ret";
  return shipped(i)?"done":"ship";
}
// giao hàng: đã bấm "Đã giao" → ngày giao thật; chưa bấm mà ship quá 14 ngày → coi như đã giao (ước tính +5 ngày)
const RET_DAYS=30;
function dlvOf(o){
  const d=o.its.map(i=>i.deliveredAt).filter(Boolean).sort().pop(),sd=o.its.map(i=>i.shipDate).filter(Boolean).sort().pop()||o.f.saleDate||"";
  if(d)return {go:false,d,est:false,sd};
  if(sd&&daysAgo(sd)>14)return {go:false,d:addDays(sd,5),est:true,sd};
  return {go:true,n:sd?daysAgo(sd):0,sd};
}
function dlvLine(o){
  const v=dlvOf(o);
  if(v.go)return `<small class="dlv go${v.n>7?" slow":""}">Đang giao · ${v.n?`đã đi ${v.n} ngày`:"ship hôm nay"}</small>`;
  const left=RET_DAYS-daysAgo(v.d);
  return left>0?`<small class="dlv ok">Đã giao · còn ${left} ngày trả</small>`:`<small class="dlv safe">Đã giao · hết hạn trả hàng</small>`;
}
const STG={ship:["📮 Cần ship","st-ship"],go:["🚚 Đang giao","st-go"],done:["✅ Hoàn thành","st-done"],ret:["↩ Trả hàng","st-ret"]};
// gom món đã bán theo Order ID (món không có Order ID là một đơn riêng)
function ordersOf(list){
  const m=new Map();
  // kit = 1 đơn kể cả khi chưa có Order ID
  for(const i of list){const k=okey(i.orderId)?"o:"+okey(i.orderId):i.kitId?"k:"+i.kitId:"i:"+i.id;(m.get(k)||m.set(k,[]).get(k)).push(i)}
  return [...m.values()].map(its=>{
    its.sort((a,b)=>String(a.serial).localeCompare(String(b.serial)));
    const f=its[0],sum=k=>its.reduce((a,i)=>a+k(i),0);
    const stages=its.map(stageOf),stage=["ret","ship","go","done"].find(s=>stages.includes(s))||stages[0];
    return {its,f,stage,date:its.map(i=>i.saleDate||"").sort().pop()||"",
      price:sum(i=>n(i.price)),fees:sum(i=>n(i.fees)),ship:sum(i=>i.status==="kho"?0:shipShare(i)),cost:sum(i=>n(i.cost)),charge:sum(i=>i.status==="kho"?0:chargeShare(i)),
      profit:sum(i=>profit(i)||0),refund:sum(i=>n(i.refund))};
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.f.createdAt-a.f.createdAt);
}
const daysAgo=d=>d?Math.max(0,Math.round((parseD(today())-parseD(d))/864e5)):null;
const hit=(i,q,qs)=>!q||[i.name,i.pn,i.serial,i.orderId,i.buyer,i.tracking,i.notes].join(" ").toLowerCase().includes(q)||(qs&&[i.serial,i.tracking,i.orderId].some(v=>ns(v).includes(qs)));
function fillMonths(){
  const sel=$("#ebMonth"),now=mKey(new Date()),v=sel.dataset.init?sel.value:now,sm=items.filter(i=>i.status!=="kho"&&i.saleDate).map(i=>monthOf(i.saleDate)).sort();
  const lo=[sm[0]||now,v||now].sort()[0],hi=[sm[sm.length-1]||now,now,v||now].sort().pop(),ms=[];
  for(let m=hi;m>=lo&&ms.length<240;m=mShift(m,-1))ms.push(m);
  sel.innerHTML=`<option value="">Tất cả thời gian</option>`+ms.map(m=>`<option value="${m}">${mLabel(m)}</option>`).join("");
  sel.value=v&&ms.includes(v)?v:"";sel.dataset.init="1";
}
function trkLine(i){
  const t=String(i.tracking||"").trim();if(!t)return "";const k=trackLink(t);
  return `<div class="tpill" title="Số tracking"><span class="ti">🚚</span><span class="no">${esc(t)}</span><button type="button" class="mini" data-copy="${esc(t)}">Copy</button><a href="${esc(k.u)}" class="btn tbtn" data-trk="${esc(k.u)}" title="Mở trang track của ${k.c}">${k.c} ↗</a></div>`;
}
// gom theo listing: mỗi kit là 1 đơn vị (giữ thứ tự), món lẻ là 1 đơn vị
function unitsOf(its){
  const seen=new Set(),out=[];
  for(const i of its){
    if(i.kitId){if(seen.has(i.kitId))continue;seen.add(i.kitId);const ks=its.filter(x=>x.kitId===i.kitId);if(ks.length>1){out.push({its:ks,f:ks[0],kit:true});continue}}
    out.push({its:[i],f:i,kit:false});
  }
  return out.map(u=>({...u,sum:k=>u.its.reduce((a,i)=>a+n(i[k]),0),serials:u.its.map(i=>i.serial||"?").join(" + ")}));
}
const ebOpen=new Set();
function shipCard(o){
  const f=o.f,key=o.its.map(i=>i.id).join(","),us=unitsOf(o.its),wait=daysAgo(f.saleDate),open=ebOpen.has(key);
  const qv=(k,v)=>esc(qDraft[key+"|"+k]??v);
  const pic=(o.its.find(i=>(i.photos||[]).length)||{}).photos;
  const nm=(f.name||"(chưa đặt tên)")+(us.length>1?` +${us.length-1} món`:"");
  // hạn ship = ngày bán + số ngày xử lý
  // eBay tính handling theo ngày làm việc (bỏ T7, CN); mặc định 3
  const bizAdd=(d,k)=>{while(k>0){d=addDays(d,1);const w=parseD(d).getDay();if(w&&w<6)k--}return d};
  const due=f.saleDate?bizAdd(f.saleDate,n(S().ebHandle)||3):"",left=due?dayDiff(due,today()):null;
  const dl=left==null?"":left<0?`<span class="due late">⚠ trễ ${-left} ngày</span>`:left===0?`<span class="due today">⏰ hạn hôm nay</span>`:left===1?`<span class="due soon">hạn mai</span>`:`<span class="due">còn ${left} ngày</span>`;
  const sub=[esc(f.buyer||""),f.saleDate?"bán "+fdate(f.saleDate+"T12:00:00"):""].filter(Boolean).join(" · ");
  const form=open?`<div class="oc-sf">
    <label class="q-trk">Tracking<input class="mono" data-q="tracking" value="${qv("tracking","")}" placeholder="Dán số tracking…" autocomplete="off"></label>
    <label>Order ID<input class="mono" data-q="orderId" value="${qv("orderId",f.orderId||"")}" autocomplete="off"></label>
    <label>Người mua<input data-q="buyer" value="${qv("buyer",f.buyer||"")}" placeholder="Tên người mua eBay" autocomplete="off" autocapitalize="off"></label>
    <div class="oc-q2">
      <label>Phí eBay<input data-q="fees" type="number" step="0.01" min="0" inputmode="decimal" value="${qv("fees",o.fees?o.fees.toFixed(2):"")}"></label>
      <label>Ship bạn trả<input data-q="ship" type="number" step="0.01" min="0" inputmode="decimal" value="${qv("ship",f.shipTotal||"")}"></label>
    </div>
    <button type="button" class="btn primary" data-savetrk>Lưu · chuyển sang Xong</button>
    <button type="button" class="oc-back" data-unsell>↶ Đưa về kho</button></div>`:"";
  return `<div class="oc oc-ship ${STG.ship[1]}${open?" open":""}" data-ord="${esc(key)}"><div class="oc-sh" data-toggle role="button" tabindex="0"><span class="u-ph">${pic?`<img loading="lazy" decoding="async" class="thumb" src="${ph(pic[0])}" alt="">`:`<span class="lot-ic">📦</span>`}</span><span class="oc-sn"><b>${esc(nm)}</b><small>${sub}</small></span><span class="oc-sr"><span class="num">${money(o.price+o.charge)}</span>${dl}</span><span class="chev">▾</span></div>${open?"":`<div class="oc-qt"><input class="mono" data-q="tracking" value="${qv("tracking","")}" placeholder="Dán số tracking…" autocomplete="off" autocapitalize="characters"><button type="button" class="btn primary" data-savetrk1>📮 Đã ship</button></div>`}${form}</div>`;
}
function orderCard(o){
  if(o.stage==="ship")return shipCard(o);
  const f=o.f,[lb,cl]=STG[o.stage],us=unitsOf(o.its);
  const head=`<div class="oc-h"><span class="tag ${cl}">${lb}</span><span class="muted">${f.saleDate?"bán "+fdate(f.saleDate+"T12:00:00"):""}</span><span style="flex:1"></span>${us.length>1?`<span class="muted">${us.length} món</span>`:""}<button type="button" class="mini" data-unsell title="Bấm nhầm? Đưa về kho">↶ Về kho</button></div>
  <div class="oc-kv"><div><span>Order ID</span>${f.orderId?`<b class="mono">#${esc(f.orderId)}</b>`:`<b class="muted">(không có)</b>`}</div><div><span>Người mua</span><b>${esc(f.buyer||"—")}</b></div>${(o.stage==="done"||o.stage==="go")?`<div class="kvt"><span>Tracking</span><div><input class="mono" data-q="tracking" data-done value="${esc(qDraft[o.its.map(i=>i.id).join(",")+"|tracking"]??(f.tracking||""))}" placeholder="Số tracking" autocomplete="off"><div class="trk-act">${f.tracking?`<button type="button" class="mini" data-copy="${esc(f.tracking)}">Copy</button><a href="${esc(trackLink(f.tracking).u)}" class="btn tbtn" data-trk="${esc(trackLink(f.tracking).u)}">Track ↗</a>`:""}</div></div></div>`:f.tracking?`<div class="kvt"><span>Tracking</span><div>${trkLine(f)}</div></div>`:""}</div>`;
  const rows=us.map(u=>{const i=u.f,pic=(u.its.find(x=>(x.photos||[]).length)||{}).photos;return `<div class="oc-i"${(o.stage==="done"||o.stage==="go")?"":` data-open="${i.id}"`}>${pic?`<img loading="lazy" decoding="async" class="thumb sm" src="${ph(pic[0])}" alt="" data-zoom title="Xem ảnh lớn">`:""}<span class="oc-n" title="${esc(i.name||"")}"><b>${u.kit?`<span class="kit-tag">🔗 kit ${u.its.length} thanh</span> `:""}${esc(i.name||"(chưa đặt tên)")}</b><span class="mono muted">${esc(u.kit?u.serials:(i.serial||"thiếu serial"))}</span></span>${i.status==="tra"?`<span class="tag s-tra">trả ${u.sum("refund")?money(u.sum("refund")):""}</span>`:""}<span class="num">${money(u.sum("price"))}</span>${(o.stage==="done"||o.stage==="go")?`<button type="button" class="mini" data-rs="${i.id}" title="Restock: nhập thêm hàng giống ${u.kit?"kit":"món"} này">🔁</button>`:""}</div>`}).join("");
  // gọn: chỉ Bán và Lãi; bấm ▸ xem chi tiết
  const tot=`<details class="oc-t"><summary><span>Bán <b>${money(o.price+o.charge)}</b></span><span>Lãi <b class="${o.profit>=0?"pos":"neg"}">${money(o.profit)}</b></span></summary>
    <div><span>Giá bán</span><b>${money(o.price)}</b></div>${o.charge?`<div><span>Ship người mua trả</span><b>+${money(o.charge)}</b></div>`:""}<div><span>Phí eBay</span><b>−${money(o.fees)}</b></div><div><span>Ship bạn trả</span><b>−${money(o.ship)}</b></div><div><span>Vốn</span><b>−${money(o.cost)}</b></div></details>`;
  let foot="";
  const qv=(k,v)=>esc(qDraft[o.its.map(i=>i.id).join(",")+"|"+k]??v);
  if(o.stage==="ship")foot=`<div class="oc-f oc-q">
    <label>Order ID<input class="mono" data-q="orderId" value="${qv("orderId",f.orderId||"")}" autocomplete="off"></label>
    <label>Phí eBay<input data-q="fees" type="number" step="0.01" min="0" inputmode="decimal" value="${qv("fees",o.fees?o.fees.toFixed(2):"")}" title="Đang là phí gợi ý, sửa theo số eBay"></label>
    <label>Ship bạn trả<input data-q="ship" type="number" step="0.01" min="0" inputmode="decimal" value="${qv("ship",f.shipTotal||"")}"></label>
    <label class="q-trk">Tracking<input class="mono" data-q="tracking" value="${qv("tracking","")}" placeholder="Dán số tracking…" autocomplete="off"></label>
    <button type="button" class="btn primary" data-savetrk>Lưu</button></div>`;
  // tracking hiện ngay dưới tiêu đề thẻ (dễ thấy), kit dùng chung 1 tracking
  const trkRow="";
  if(o.stage==="ret")foot=`<div class="oc-f muted" style="font-size:12.5px">${us.filter(u=>u.f.status==="tra").map(u=>{const rs=u.its.map(i=>i.retSerial).filter(Boolean),ok=rs.every(r=>u.its.some(i=>ns(i.serial)===ns(r)));return `${esc(u.serials)}: hoàn ${money(u.sum("refund"))}${rs.length?` · serial nhận về <span class="mono">${rs.map(esc).join(" + ")}</span> ${ok?"<b class='pos'>khớp</b>":"<b class='neg'>KHÔNG khớp</b>"}`:""}`}).join("<br>")}</div>`;
  const dv=(o.stage==="done"||o.stage==="go")&&f.tracking?dlvOf(o):null,dlvRow=dv&&!dv.go&&!dv.est?`<div class="oc-dl"><button type="button" class="mini" data-undlv>↶ Chuyển lại Đang giao</button></div>`:"";
  const okey=o.its.map(i=>i.id).join(","),inner=`${head}${dlvRow}${trkRow}<div class="oc-b"><div class="oc-items">${rows}</div>${tot}</div>${foot}`;
  if((o.stage==="done"||o.stage==="go")){const open=ebOpen.has(okey);
    const pr=o.profit,pct=o.price?Math.round(pr/o.price*100):0;
    const pic=(o.its.find(i=>(i.photos||[]).length)||{}).photos,nm=(us[0].f.name||"(chưa đặt tên)")+(us.length>1?` +${us.length-1} món`:"");
    return `<div class="oc oc-fold ${STG[o.stage][1]}${open?" open":""}${pr<0?" loss":""}" data-ord="${esc(okey)}"><div class="oc-sh" data-toggle role="button" tabindex="0"><span class="u-ph">${pic?`<img loading="lazy" decoding="async" class="thumb" src="${ph(pic[0])}" alt="">`:`<span class="lot-ic">📦</span>`}</span><span class="oc-sn"><b>${us[0].kit?"🔗 ":""}${esc(nm)}</b><small class="od">${f.saleDate?"bán "+fdate(f.saleDate+"T12:00:00"):""}${f.orderId?` · #${esc(f.orderId)}`:""}</small>${f.tracking?dlvLine(o):""}<span class="oc-meta">${f.tracking?`<span class="tn mono">${esc(String(f.tracking).length>12?String(f.tracking).slice(0,4)+"…"+String(f.tracking).slice(-4):f.tracking)}</span><button type="button" class="mini" data-copy="${esc(f.tracking)}">Copy</button><a href="${esc(trackLink(f.tracking).u)}" class="mini trk" data-trk="${esc(trackLink(f.tracking).u)}">${trackLink(f.tracking).c} ↗</a>${dlvOf(o).go?`<button type="button" class="mini dlvb" data-dlv>Đã giao</button>`:""}`:`<span class="muted">chưa có tracking</span>`}</span></span><span class="oc-pf ${pr>=0?"pos":"neg"}"><b>${pr>=0?"+":"−"}${money(Math.abs(pr)).replace("-","")}</b><small>${pct}% lãi</small></span><span class="chev">▾</span></div>${open?`<div class="oc-ex">${inner}</div>`:""}</div>`}
  return `<div class="oc ${STG[o.stage][1]}" data-ord="${esc(okey)}">${inner}</div>`;
}
function orderTable(os){
  return `<div class="card tw" style="padding:0"><table class="ot"><thead><tr><th></th><th>Trạng thái</th><th>Order</th><th>Người mua</th><th>Món</th><th>Ngày bán</th><th>Tracking</th><th class="num">Bán</th><th class="num">Lãi</th></tr></thead><tbody>${os.map(o=>{const f=o.f;const pic=(o.its.find(x=>(x.photos||[]).length)||{}).photos;return `<tr data-open="${f.id}"><td>${pic?`<img loading="lazy" decoding="async" class="thumb sm" src="${ph(pic[0])}" alt="" data-zoom>`:""}</td><td><span class="tag ${STG[o.stage][1]}">${STG[o.stage][0]}</span></td><td class="mono">${esc(f.orderId||"—")}</td><td>${esc(f.buyer||"")}</td><td>${unitsOf(o.its).map(u=>(u.kit?"🔗 ":"")+esc(u.f.name)).join("<br>")}</td><td>${f.saleDate?fdate(f.saleDate+"T12:00:00"):""}</td><td class="mono" style="font-size:12px">${f.tracking?`${esc(f.tracking)} <a href="${esc(trackLink(f.tracking).u)}" class="tlink" data-trk="${esc(trackLink(f.tracking).u)}">Track ↗</a>`:""}</td><td class="num">${money(o.price+o.charge)}</td><td class="num ${o.profit>=0?"pos":"neg"}">${money(o.profit)}</td></tr>`}).join("")}</tbody></table></div>`;
}
function render(){
  if(holdWhileTyping("ebay",$("#list"),render))return;
  fillMonths();
  const q=$("#q").value.trim().toLowerCase(),qs=ns(q),mon=$("#ebMonth").value;
  const sold=items.filter(i=>i.status!=="kho"),stock=items.filter(i=>i.status==="kho");
  // đếm trên tab (Cần ship luôn đếm hết, không theo tháng)
  if(!["kho","ship","go","done"].includes(ebTab))ebTab="done";
  const allOrders=ordersOf(sold),cnt={kho:unitsOf(stock).length,ship:0,go:0,done:0};
  for(const o of allOrders)if(o.stage==="ret")o.stage="done"; // không dùng trả hàng nữa: đơn cũ bị trả hiện ở Xong
  for(const o of allOrders)if(o.stage==="done"&&o.f.tracking&&dlvOf(o).go)o.stage="go"; // đã ship, chưa giao
  for(const o of allOrders)cnt[o.stage]++;
  $$("#ebTabs [data-eb]").forEach(b=>{const i=b.querySelector("i");if(i){const c=cnt[b.dataset.eb];i.textContent=c||"";i.className=b.dataset.eb==="ship"&&c?"hot":""}});
  $$("#ebTabs [data-eb]").forEach(b=>{if(b.dataset.eb!=="check")b.classList.toggle("on",b.dataset.eb===ebTab&&!$("#tab-kho").classList.contains("hidden"))});
  $("#ebMbar").style.display=ebTab==="done"&&!q?"":"none";$("#ebMLbl").textContent=mon?mLabel(mon):"Tất cả các tháng";$("#ebMAll").classList.toggle("on",!mon);
  {const o=[...$("#ebMonth").options].map(x=>x.value).filter(Boolean);$('#ebMbar [data-mm="1"]').disabled=!!mon&&mon>=o[0];$('#ebMbar [data-mm="-1"]').disabled=!!mon&&mon<=o[o.length-1]}
  $$("#ebView button").forEach(b=>b.classList.toggle("on",b.dataset.v===ebView));
  let html="",empty="";
  if(ebTab==="kho"){
    // mỗi listing 1 dòng, cùng loại đứng cạnh nhau
    const fs2=stock.filter(i=>hit(i,q,qs)).sort((a,b)=>gkey(a).localeCompare(gkey(b))||a.createdAt-b.createdAt);
    const ua=unitsOf(fs2),nlc=ua.filter(u=>n(u.f.listPrice)).length,us2=ua.filter(u=>ebKf==="all"||(ebKf==="on")===!!n(u.f.listPrice));
    const chips=ua.length?`<div class="ebkf">${[["all","Tất cả",ua.length],["off","Chưa list",ua.length-nlc],["on","Đang list",nlc]].map(([k,l,c])=>`<button type="button" class="chip${ebKf===k?" on":""}" data-kf="${k}">${l} <i>${c}</i></button>`).join("")}</div>`:"";
    html=chips+(us2.length?`<div class="urows">${us2.map(unitRow).join("")}</div>`:ua.length?`<p class="muted ebkf0">Không có món nào ${ebKf==="on"?"đang list":"chưa list"}.</p>`:"");
    empty=stock.length?"Không tìm thấy":"Kho đang trống";
    const su=unitsOf(stock),sk=su.filter(u=>u.kit).length,nl=su.filter(u=>n(u.f.listPrice)).length;
    const listed=su.reduce((a,u)=>a+n(u.f.listPrice),0);
    $("#sum").innerHTML=`<div>Trong kho<b>${su.length}</b><span style="font-size:12px">🏷️ Đang list ${nl} · Chưa list ${su.length-nl}${sk?` · ${sk} kit`:""}</span></div><div>Vốn<b>${money(stock.reduce((a,i)=>a+n(i.cost),0))}</b></div><div>Tổng giá list<b>${money(listed)}</b></div>`;
  }else{
    const os=allOrders.filter(o=>o.stage===ebTab&&(ebTab!=="done"||!mon||q||monthOf(o.date)===mon)&&o.its.some(i=>hit(i,q,qs)));
    if(ebTab==="ship")os.sort((a,b)=>a.date.localeCompare(b.date)); // đơn chờ lâu nhất lên đầu
    const tbl=ebView==="table"&&!matchMedia("(max-width:760px)").matches;
    if(ebTab==="go")os.sort((a,b)=>dlvOf(b).n-dlvOf(a).n); // đi lâu nhất lên đầu
    // tổng tháng ở Đã giao tính cả đơn đang giao (tiền đã bán)
    const os0=ebTab==="done"?allOrders.filter(o=>(o.stage==="done"||o.stage==="go")&&(!mon||q||monthOf(o.date)===mon)&&o.its.some(i=>hit(i,q,qs))):os;
    if(ebTab==="done"&&!mon&&!q&&!tbl&&os.length){ // Tất cả: chia theo tháng
      const g=new Map();for(const o of os){const k=monthOf(o.date)||"";(g.get(k)||g.set(k,[]).get(k)).push(o)}
      html=[...g].map(([k,a])=>{const p=a.reduce((x,o)=>x+o.profit,0);return `<div class="mgrp"><b>${k?mLabel(k):"Chưa có ngày bán"}</b><span>${a.length} đơn · lãi <b class="${p>=0?"pos":"neg"}">${money(p)}</b></span></div>`+a.map(orderCard).join("")}).join("");
    }else if(ebTab==="done"&&mon&&!q&&!tbl&&os.length){ // 1 tháng: chia theo ngày
      const t0=today(),y0=addDays(t0,-1),w0=weekStartOf(t0),lab=d=>{if(!d)return "Chưa có ngày bán";if(d===t0)return "Hôm nay";if(d===y0)return "Hôm qua";if(d>=w0)return "Tuần này";const a=weekStartOf(d);return `Tuần ${dm(a)} – ${dm(addDays(a,6))}`};
      const g=new Map();for(const o of os){const k=lab(o.date);(g.get(k)||g.set(k,[]).get(k)).push(o)}
      html=[...g].map(([k,a])=>{const p=a.reduce((x,o)=>x+o.profit,0);return `<div class="mgrp dgrp"><b>${k}</b><span>${a.length} đơn · lãi <b class="${p>=0?"pos":"neg"}">${money(p)}</b></span></div>`+a.map(orderCard).join("")}).join("");
    }else html=os.length?(tbl?orderTable(os):os.map(orderCard).join("")):"";
    empty=q?"Không tìm thấy":{ship:"Không còn đơn cần ship",go:"Không có đơn đang giao",done:"Chưa có đơn đã giao"+(mon?" trong "+mLabel(mon).toLowerCase():"")}[ebTab];
    const S=k=>os0.reduce((a,o)=>a+o[k],0);
    // so với tháng trước (chỉ khi xem 1 tháng, không tìm)
    const pm=mon&&!q?mShift(mon,-1):"",pv=pm?allOrders.filter(o=>(o.stage==="done"||o.stage==="go")&&monthOf(o.date)===pm):[];
    const cmp=(a,b)=>{if(!pm)return "";if(!b)return `<small class="cmp">T${+pm.slice(5)}: —</small>`;const d=Math.round((a-b)/Math.abs(b)*100);if(!d)return `<small class="cmp">= T${+pm.slice(5)}</small>`;return `<small class="cmp ${d>=0?"up":"dn"}">${d>=0?"▲":"▼"}${Math.abs(d)}% so T${+pm.slice(5)}</small>`};
    $("#sum").innerHTML=ebTab==="go"?`<div>Đang giao<b>${os.length}</b></div><div>Tiền bán<b>${money(S("price")+S("charge"))}</b></div><div>Đi lâu nhất<b class="${os.length&&dlvOf(os[0]).n>7?"warn-t":""}">${os.length?dlvOf(os[0]).n+" ngày":"—"}</b></div>`
      :ebTab==="ship"?`<div>Cần ship<b class="${os.length?"warn-t":""}">${os.length}</b></div><div>Tiền chờ<b>${money(S("price")+S("charge"))}</b></div><div>Chờ lâu nhất<b>${os.length?daysAgo(os[0].f.saleDate)+" ngày":"—"}</b></div>`
      :false?`<div>Đơn bị trả<b>${os.length}</b></div><div>Tiền đã hoàn<b class="neg">${money(S("refund"))}</b></div><div>Serial không khớp<b class="${os.some(o=>o.its.some(i=>i.retSerial&&ns(i.retSerial)!==ns(i.serial)))?"neg":""}">${os.reduce((a,o)=>a+o.its.filter(i=>i.retSerial&&ns(i.retSerial)!==ns(i.serial)).length,0)}</b></div>`
      :`<div>Đơn${mon?` · T${+mon.slice(5)}`:""}<b>${os0.length}</b>${cmp(os0.length,pv.length)}</div><div>Tiền bán<b>${money(S("price")+S("charge"))}</b>${cmp(S("price")+S("charge"),pv.reduce((a,o)=>a+o.price+o.charge,0))}</div><div>Lãi<b class="${S("profit")>=0?"pos":"neg"}">${money(S("profit"))}</b>${cmp(S("profit"),pv.reduce((a,o)=>a+o.profit,0))}</div>`;
  }
  // đang tìm: cho biết tab khác cũng có kết quả (tìm Order ID, người mua… không cần nhớ đơn nằm ở tab nào)
  const mainHtml=html;
  if(q){
    const oc={kho:unitsOf(stock.filter(i=>hit(i,q,qs))).length,ship:0,go:0,done:0},TN={kho:"📦 Kho",ship:"📮 Cần ship",go:"🚚 Đang giao",done:"✅ Đã giao"};
    for(const o of allOrders)if(o.its.some(i=>hit(i,q,qs)))oc[o.stage]++;
    const other=Object.keys(oc).filter(k=>k!==ebTab&&oc[k]);
    if(other.length)html=`<div class="ebx">Cũng thấy ở: ${other.map(k=>`<button type="button" class="chip" data-ebgo="${k}">${TN[k]} (${oc[k]})</button>`).join("")}</div>`+html;
  }
  $("#list").innerHTML=html;
  $$("#list [data-ebgo]").forEach(b=>b.onclick=e=>{e.stopPropagation();const k=b.dataset.ebgo;if(k!=="ship"&&k!=="kho")$("#ebMonth").value="";$(`#ebTabs [data-eb="${k}"]`).click()});
  $("#empty").style.display=mainHtml?"none":"block";{const nf=empty==="Không tìm thấy",E=nf?["🔍",`Không có ${ebTab==="kho"?"món":"đơn"} nào khớp “${q}” ở tab này.`,"Xoá ô tìm","clrq"]
    :{kho:["📦","Thêm món đầu tiên để theo dõi vốn, giá list và lãi.","+ Thêm hàng","new"],ship:["🎉","Đơn mới bán sẽ hiện ở đây, kèm hạn ship 3 ngày làm việc."],go:["🚚","Đơn đã ship nằm ở đây cho tới khi giao xong."],done:["📭",mon?"Xem tháng khác, hoặc xem tất cả các tháng.":"Đơn giao xong sẽ nằm ở đây.",mon?"Xem tất cả":"",mon?"eball":""]}[ebTab]||["📭"];
    $("#empty").innerHTML=emptyBox(empty,E[0],E[2]||"",E[3]||"",E[1])}
}
// một bộ xử lý click cho cả danh sách
$("#list").addEventListener("click",async e=>{
  const t=e.target,a=t.closest("[data-trk]"),c=t.closest("[data-copy]");
  if(a){e.preventDefault();API.openUrl(a.dataset.trk);return}
  if(c){navigator.clipboard.writeText(c.dataset.copy).then(()=>{c.textContent="Đã copy";setTimeout(()=>c.textContent="Copy",1200)},()=>{});return}
  if(t.closest("input"))return;
  const z=t.closest("[data-zoom]");if(z){$("#viewer img").src=z.src;$("#viewer").showModal();return}
  const tg=t.closest("[data-toggle]");if(tg){const k=tg.closest("[data-ord]").dataset.ord;ebOpen.has(k)?ebOpen.delete(k):ebOpen.add(k);render();return}
  const ord=t.closest("[data-ord]"),lot=t.closest("[data-lot]"),ids=(ord||lot)?(ord||lot).dataset[ord?"ord":"lot"].split(","):[];
  if(t.closest("[data-qsell]")){
    const f=DB.items.find(i=>i.id===ids[0]),pin=lot.querySelector("[data-qprice]");
    if(!n(f&&f.listPrice)){if(!pin||!n(pin.value)){pin&&pin.focus();return}await quickSell(ids,n(pin.value));return}
    await quickSell(ids);return}
  // Cần ship: điền nhanh Order ID, phí, ship, tracking ngay trên thẻ
  if(t.closest("[data-savetrk1]")){ // chỉ lưu tracking, không đụng Order ID/phí
    const x=ord.querySelector('[data-q="tracking"]');if(!x.value.trim()){x.focus();return}
    const a=document.activeElement;if(isField(a))a.blur();
    saveQuick(ord,["tracking"]);await reload();return}
  if(t.closest("[data-savetrk]")){
    const a=document.activeElement;if(isField(a))a.blur();
    saveQuick(ord,["orderId","buyer","fees","ship","tracking"]);await reload();return}
  if(t.closest("[data-ret]")){openItem(t.closest("[data-ret]").dataset.ret);setStatus("tra");return}
  if(t.closest("[data-sell]")){openItem(ids[0]);setStatus("ban");F("price").focus();return}
  if(t.closest("[data-restock]")){restockFrom(items.find(i=>i.id===ids[0]));return}
  const rs=t.closest("[data-rs]");if(rs){restockFrom(items.find(i=>i.id===rs.dataset.rs));return}
  if(t.closest("[data-editlot]")){openLot(ids);return}
  if(t.closest("[data-unsell]")){if(await ask("Đưa đơn này về kho?"))await unsell(ids);return}
  const o=t.closest("[data-open]");if(o){openItem(o.dataset.open);return}
});
$("#list").addEventListener("keydown",e=>{
  if(e.key!=="Enter")return;
  if(e.target.matches("[data-toggle]")){e.preventDefault();e.target.click();return}
  if(e.target.matches("[data-q][data-done]")){e.target.blur();return}
  if(e.target.matches("[data-q]")){e.target.blur();const o=e.target.closest("[data-ord]");(o.querySelector("[data-savetrk]")||o.querySelector("[data-savetrk1]")).click()}
  if(e.target.matches("[data-qprice]")){e.target.blur();e.target.closest("[data-lot]").querySelector("[data-qsell]").click()}
});
/* Cần ship: số đang gõ giữ trong qDraft (vẽ lại không làm mất); Order ID, phí, ship tự lưu khi rời ô.
   Tracking chỉ lưu khi bấm Lưu/Enter vì có tracking là đơn rời khỏi Cần ship */
const qDraft={};
function saveQuick(ord,keys){
  const key=ord.dataset.ord,g=k=>{const x=ord.querySelector(`[data-q="${k}"]`);return x?x.value.trim():""};
  const its=key.split(",").map(id=>DB.items.find(i=>i.id===id)).filter(i=>i&&i.status==="ban"),now=Date.now();
  for(const k of keys){
    const v=g(k),fsplit=k==="fees"&&v!==""?splitC(v,its.length):null;
    its.forEach((i,j)=>{if(k==="orderId")i.orderId=v;if(k==="buyer")i.buyer=v;if(k==="tracking"){i.tracking=v;if(v&&!i.shipDate)i.shipDate=today()}if(fsplit)i.fees=fsplit[j];if(k==="ship"){i.shipTotal=v;i.shipN=its.length}i.updatedAt=now});
    delete qDraft[key+"|"+k];
  }
  save();
}
$("#list").addEventListener("input",e=>{const x=e.target;if(!x.matches("[data-q]"))return;qDraft[x.closest("[data-ord]").dataset.ord+"|"+x.dataset.q]=x.value});
$("#list").addEventListener("change",e=>{const x=e.target;if(!x.matches("[data-q]")||(x.dataset.q==="tracking"&&!x.hasAttribute("data-done")))return;
  saveQuick(x.closest("[data-ord]"),[x.dataset.q]);
  setTimeout(reload,400)}); // chờ chút để cú bấm nút Lưu kịp tới; render tự hoãn nếu đang sang ô khác trong danh sách
/* Sửa cả lô bằng chính form "Thêm hàng": serial mỗi dòng 1 cái (thêm dòng = thêm, xoá dòng = xoá), tick kit = ghép theo cặp */
let lotEdit=null;
const LOT_KEEP=["pn","cost","listPrice","shipMode","shipCharge","test","notes"];
function openLot(ids){
  const its=ids.map(id=>DB.items.find(i=>i.id===id)).filter(i=>i&&i.status==="kho");if(!its.length)return;
  const ord=[],seen=new Set();
  for(const i of its){if(seen.has(i.id))continue;(i.kitId?its.filter(x=>x.kitId===i.kitId):[i]).forEach(x=>{seen.add(x.id);ord.push(x)})}
  openItem(null);
  const f0=ord[0],kitOn=ord.length>1&&ord.every(i=>i.kitId),same=k=>ord.every(i=>String(i[k]??"")===String(f0[k]??""));
  F("name").value=f0.name||"";
  ["pn","listPrice","shipMode","shipCharge","test","notes"].forEach(k=>F(k).value=same(k)?(f0[k]??""):"");
  let costSame=same("cost"),cost=f0.cost??"";
  if(kitOn){const t=[...new Set(ord.map(i=>i.kitId))].map(k=>ord.filter(i=>i.kitId===k).reduce((a,i)=>a+n(i.cost),0).toFixed(2));costSame=t.every(x=>x===t[0]);cost=t[0]}
  F("cost").value=costSame?cost:"";
  F("kit").checked=kitOn;
  F("serials").value=ord.filter(i=>i.serial).map(i=>i.serial).join("\n");
  lotEdit={ord,init:{},same:{}};
  LOT_KEEP.forEach(k=>{lotEdit.init[k]=F(k).value;lotEdit.same[k]=k==="cost"?costSame:same(k)});
  $("#form").classList.add("lot-mode");
  const blank=ord.filter(i=>!i.serial).length;
  $("#title").textContent=`✏️ Sửa lô · ${ord.length} cái${blank?` (${blank} chưa có serial, giữ nguyên)`:""}`;
  shipModeUI();qtySync();kitTags();
  $("#moreF").open=!!(F("test").value||F("notes").value);
}
async function saveLot(){
  const {out:lines,dup}=serialLines(),name=F("name").value.trim();
  if(!name){F("name").focus();return}
  if(dup.length&&!await ask(`Bỏ serial gõ trùng: ${dup.join(", ")}?`))return;
  const ord=lotEdit.ord,withS=ord.filter(i=>i.serial),byKey=new Map(withS.map(i=>[ns(i.serial),i])),keys=new Set(lines.map(ns));
  const del=withS.filter(i=>!keys.has(ns(i.serial))),add=lines.filter(s=>!byKey.has(ns(s)));
  for(const s of add){const d=items.find(i=>ns(i.serial)===ns(s));if(d&&!await ask(`Serial ${s} đã có ở "${d.name}". Vẫn lưu?`))return}
  if(del.length&&!await ask(`Xoá ${del.length} cái khỏi kho: ${del.map(i=>i.serial).join(", ")}?`))return;
  const now=Date.now(),kitOn=F("kit").checked,v=k=>F(k).value.trim();
  DB.items=DB.items.filter(i=>!del.some(d=>d.id===i.id));
  const fin=[];
  for(const s of lines){const old=byKey.get(ns(s));let it=old&&DB.items.find(x=>x.id===old.id);
    if(!it){it={id:uid(),createdAt:now+fin.length,status:"kho",photos:[],serial:s};DB.items.push(it)}
    fin.push(it)}
  ord.filter(i=>!i.serial).forEach(i=>{const it=DB.items.find(x=>x.id===i.id);if(it)fin.push(it)});
  // ô không đổi và vốn dĩ mỗi cái khác nhau → giữ giá trị riêng của từng cái
  const keep=k=>F(k).value===lotEdit.init[k]&&!lotEdit.same[k];
  for(const it of fin){it.name=name;it.updatedAt=now;
    for(const k of LOT_KEEP)if(k!=="cost"&&!keep(k))it[k]=k==="shipMode"?F(k).value:v(k)}
  for(let p=0;p*(kitOn?KIT:1)<fin.length;p++){
    const g=kitOn?fin.slice(p*KIT,p*KIT+KIT):[fin[p]],kid=kitOn&&g.length>1?uid():null;
    g.forEach((it,j)=>{if(kid)it.kitId=kid;else delete it.kitId;if(!keep("cost")&&v("cost")!=="")it.cost=kitOn?splitC(v("cost"),KIT)[j]:n(v("cost")).toFixed(2)})}
  save();$("#dlg").close();await reload();
}
/* Về kho: huỷ bán/trả bấm nhầm (cả đơn, kit đi cùng); có Hoàn tác ngay sau đó */
const SALE_F=["price","orderId","buyer","tracking","carrier","trk","deliveredAt","fees","shipTotal","shipN","saleDate","packPhotos","refund","retSerial","retDate"];
let undoSnap=null;
const snap=ids=>ids.map(id=>JSON.parse(JSON.stringify(DB.items.find(i=>i.id===id)||null))).filter(Boolean);
function showUndo(msg){
  const bar=$("#undoBar");bar.classList.remove("hidden");
  bar.innerHTML=`${msg} <button type="button" class="mini" id="undoBtn">↶ Hoàn tác</button>`;
  clearTimeout(bar._t);bar._t=setTimeout(()=>bar.classList.add("hidden"),20000);
  $("#undoBtn").onclick=async()=>{if(!undoSnap)return;for(const o of undoSnap){const k=DB.items.findIndex(i=>i.id===o.id);if(k>=0)DB.items[k]=o}undoSnap=null;save();await reload();bar.textContent="Đã hoàn tác.";bar._t=setTimeout(()=>bar.classList.add("hidden"),4000)};
}
async function unsell(ids){
  undoSnap=snap(ids);
  for(const id of ids){const i=DB.items.find(x=>x.id===id);if(!i)continue;i.status="kho";SALE_F.forEach(f=>delete i[f]);i.updatedAt=Date.now()}
  save();await reload();showUndo(`Đã đưa ${ids.length} cái về kho.`);
}
/* Bán 1 chạm: giá bán = giá list (kit = giá cả kit), phí gợi ý, ngày bán hôm nay → vào Cần ship ngay */
async function quickSell(ids,price){
  const its=ids.map(id=>DB.items.find(i=>i.id===id)).filter(i=>i&&i.status==="kho");if(!its.length)return;
  const f=its[0],k=its.length,total=n(price!=null?price:f.listPrice),charge=f.shipMode==="buyer"?n(f.shipCharge):0;
  undoSnap=snap(its.map(i=>i.id));
  const ps=splitC(total.toFixed(2),k),fs=splitC(String(calcFee(total+charge)),k),now=Date.now();
  its.forEach((i,j)=>{Object.assign(i,{status:"ban",price:ps[j],fees:fs[j],saleDate:today(),shipN:k,updatedAt:now})});
  save();await reload();showUndo(`Đã bán ${esc(f.name||"")} ${money(total)} → 📮 Cần ship.`);
}
// mỗi listing trong kho là 1 dòng: tên + serial, giá list to, ✏️ và 💰 Bán
function unitRow(u){
  const f=u.f,lp=n(f.listPrice),c0=Math.min(...u.its.map(i=>i.createdAt||Date.now())),age=c0>1e12?Math.max(0,Math.floor((Date.now()-c0)/864e5)):null;
  const pic=(u.its.find(i=>(i.photos||[]).length)||{}).photos;
  const ship=f.shipMode==="buyer"?(n(f.shipCharge)?`+ ship ${money(n(f.shipCharge))}`:"+ ship người mua trả"):"Free ship";
  return `<div class="urow" data-lot="${esc(u.its.map(i=>i.id).join(","))}">
    <div class="u-ph">${pic?`<img loading="lazy" decoding="async" class="thumb" src="${ph(pic[0])}" alt="" data-zoom title="Xem ảnh lớn">`:`<span class="lot-ic">📦</span>`}</div>
    <div class="u-n" data-open="${f.id}" title="${esc(f.name||"")}"><b>${u.kit?`<span class="kit-tag">🔗 kit</span> `:""}${esc(f.name||"(chưa đặt tên)")}</b><span class="mono muted">${esc(u.serials)}${f.test?` · ${esc(f.test)}`:""}</span><span class="muted">vốn ${money(u.sum("cost"))}</span></div>
    <div class="u-p">${age!=null?`<span class="age ${age>=60?"old":age>=30?"mid":""}" title="Nằm kho ${age} ngày">${age} ngày</span>`:""}${lp?`<b class="lst-big">${money(lp)}</b><span>🏷️ ${ship}</span>`:`<span class="u-nl">Chưa list</span>`}</div>
    <div class="row ib">${lp?"":`<input class="mono" data-qprice type="number" step="0.01" min="0" inputmode="decimal" placeholder="Giá bán $">`}<button type="button" class="btn" data-open="${f.id}" title="Sửa">✏️</button><button type="button" class="btn primary" data-qsell title="Bán: chuyển vào Cần ship">💰 Bán</button></div>
  </div>`;
}

$("#ebMonth").onchange=render;
// Đã giao: bấm nút (không mở/đóng thẻ), sửa ngày ở phần mở rộng
$("#list").addEventListener("click",async e=>{
  const b=e.target.closest("[data-dlv],[data-undlv]");if(!b)return;e.stopPropagation();e.preventDefault();
  const ids=b.closest("[data-ord]").dataset.ord.split(","),its=ids.map(id=>DB.items.find(i=>i.id===id)).filter(Boolean),now=Date.now();
  its.forEach(i=>{if(b.hasAttribute("data-dlv"))i.deliveredAt=today();else delete i.deliveredAt;i.updatedAt=now});save();await reload();
},true);
$("#list").addEventListener("change",async e=>{
  const x=e.target;if(!x.matches("[data-dlvd]"))return;
  const its=x.closest("[data-ord]").dataset.ord.split(",").map(id=>DB.items.find(i=>i.id===id)).filter(Boolean),now=Date.now();
  its.forEach(i=>{if(x.value)i.deliveredAt=x.value;else delete i.deliveredAt;i.updatedAt=now});x.blur();save();await reload();
});
$("#list").addEventListener("click",e=>{const b=e.target.closest("[data-kf]");if(b){ebKf=b.dataset.kf;render()}});
$("#ebMbar").addEventListener("click",e=>{
  const s=$("#ebMonth"),o=[...s.options].map(x=>x.value).filter(Boolean);
  if(e.target.closest("#ebMAll")){s.value="";return render()}
  const b=e.target.closest("[data-mm]");if(!b)return;
  const cur=s.value||mKey(new Date()),nx=s.value?mShift(cur,+b.dataset.mm):cur;
  if(o.includes(nx)){s.value=nx;render()}
});
// menu ⋯ đóng khi bấm ra ngoài


const F=k=>$("#form").elements[k];
const FLD=["name","pn","serial","cost","test","notes","price","orderId","buyer","tracking","fees","shipTotal","refund","retSerial","listPrice","shipMode","shipCharge"];
const chargeNow=()=>F("shipMode").value==="buyer"?n(F("shipCharge").value):0;
function shipModeUI(){$("#chargeLbl").classList.toggle("hidden",F("shipMode").value!=="buyer")}
F("shipMode").addEventListener("change",()=>{shipModeUI();upd()});F("shipCharge").addEventListener("input",()=>upd());
function openItem(id){
  cur=id?items.find(i=>i.id===id):null;
  lotEdit=null;$("#form").classList.remove("lot-mode");
  const s=cur||{status:"kho"};
  FLD.forEach(k=>F(k).value=s[k]??"");
  photos=[...(s.photos||[])];packPhotos=[...(s.packPhotos||[])];drawPacks();ordHint(false);
  $("#title").textContent=cur?"Sửa món hàng":"Thêm hàng";
  $("#del").style.display=cur?"":"none";$("#restock").style.display=cur?"":"none";
  F("qty").value=1;F("serials").value="";F("kit").checked=false;
  $("#qtyLbl").classList.toggle("hidden",!!cur);$("#kitLbl").classList.toggle("hidden",!!cur);
  // kit: các ô tiền hiện tổng của cả kit, khi lưu app chia đều lại cho từng thanh
  const kit=kitOf(cur);
  if(kit.length>1)KIT_F.forEach(k=>{F(k).value=kit.some(i=>i[k]!==""&&i[k]!=null)?kit.reduce((a,i)=>a+n(i[k]),0).toFixed(2):""});
  // phí đã lưu đúng bằng phí gợi ý thì vẫn coi là tự điền (đổi giá sẽ tính lại); khác thì là số đã sửa tay
  {const p=n(F("price").value),sug=calcFee(p+chargeNow());F("fees").dataset.auto=F("fees").value!==""&&p&&Math.abs(n(F("fees").value)-sug)<0.005?F("fees").value:""}
  $("#kitNote").classList.toggle("hidden",kit.length<2);
  $("#kitNote").innerHTML=kit.length>1?`🔗 <b>Kit ${kit.length} thanh</b>: ${kit.map(i=>`<button type="button" class="kit-s mono${i.id===cur.id?" on":""}" data-kitopen="${i.id}" title="Sửa serial, test, ảnh của thanh này">${esc(i.serial||"?")}${i.test?` <span class="muted">(${esc(i.test)})</span>`:""}</button>`).join(" + ")}`:"";
  kitTags();renderKitTools();shipModeUI();
  $("#moreF").open=!!(s.test||s.notes||(s.photos||[]).length);$("#packF").open=!!(s.packPhotos||[]).length;
  // thêm mới: luôn dùng ô nhiều dòng; sửa món: một ô serial
  $("#snsLbl").classList.toggle("hidden",!!cur);$("#serialLbl").classList.toggle("hidden",!cur);qtySync();
  setStatus(s.status);
  drawPhotos();
  if(!$("#dlg").open)$("#dlg").showModal();
}
function setStatus(st){
  // bán: giá bán tự điền = giá list (sửa được khi bán theo offer)
  if(st==="ban"&&!F("price").value&&F("listPrice").value){F("price").value=F("listPrice").value;autoFee()}
  status=st;
  $("#stTag").className="tag s-"+st;$("#stTag").textContent=ST[st];
  $("#saleBox").classList.toggle("hidden",st==="kho");
  $("#retBox").classList.toggle("hidden",st!=="tra");
  const b=[];
  if(st==="kho")b.push(["ban","💰 Đánh dấu đã bán"]);
  if(st==="ban")b.push(["kho","↶ Về kho"]);
  if(st==="tra")b.push(["kho","↶ Về kho"],["ban","Quay lại: đã bán"]);
  $("#stBtns").innerHTML=b.map(([k,l])=>`<button type="button" class="btn" data-st="${k}">${l}</button>`).join("");
  renderMates();
  $$("[data-st]").forEach(x=>x.onclick=()=>{
    const to=x.dataset.st;
    if(to==="tra"&&!F("refund").value)F("refund").value=F("price").value;
    setStatus(to);if(to==="ban")F("price").focus();
  });
  upd();
}
const gkey=i=>((i.name||"")+"|"+(i.pn||"")).toLowerCase().trim();
function renderMates(){
  const box=$("#mates");
  // kit bán theo cả cặp nên không có danh sách tick; món lẻ không được tick thanh thuộc kit
  const mates=cur&&!cur.kitId&&cur.status==="kho"&&status==="ban"?items.filter(i=>i.id!==cur.id&&!i.kitId&&i.status==="kho"&&gkey(i)===gkey(cur)):[];
  box.classList.toggle("hidden",!mates.length);
  box.innerHTML=mates.length?`<div class="muted" style="font-size:13px">Bán cùng đơn thêm (tick serial đã bán):</div>`+mates.map(m=>`<label style="display:flex;gap:8px;align-items:center;margin:4px 0;color:var(--text)"><input type="checkbox" data-mate="${m.id}" style="width:auto;margin:0"><span class="mono">${esc(m.serial||"(chưa có serial)")}</span></label>`).join(""):"";
}
// serial nhiều dòng: bỏ dòng trống và serial trùng (so như lúc kiểm tra trả hàng)
function serialLines(){
  const seen=new Set(),out=[],dup=[];
  for(const x of F("serials").value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){const k=ns(x);if(seen.has(k)){dup.push(x);continue}seen.add(k);out.push(x)}
  return {out,dup};
}
// có serial thì số lượng = số dòng; chưa có serial thì dùng ô Số lượng
function qtySync(){
  const {out,dup}=serialLines(),q=F("qty"),kitOn=!cur&&F("kit").checked;
  q.disabled=out.length>0;if(out.length)q.value=kitOn?Math.ceil(out.length/KIT):out.length;
  $("#qtyNote").textContent=out.length?`(tự đếm: ${out.length} serial${kitOn?` = ${Math.floor(out.length/KIT)} kit${out.length%KIT?" + 1 thanh lẻ":""}`:""}${dup.length?`, bỏ ${dup.length} dòng trùng`:""})`:kitOn?"(số kit, dùng khi chưa có serial)":"(dùng khi chưa có serial)";
}
F("serials").addEventListener("input",()=>{qtySync();upd()});
F("kit").addEventListener("change",()=>{qtySync();kitTags();upd()});
/* Tách kit (kit chỉ tạo ở Thêm hàng): bỏ kitId, không đổi tiền của từng thanh */
async function setKit(ids,kitId){
  for(const id of ids){const i=DB.items.find(x=>x.id===id);if(!i)continue;if(kitId)i.kitId=kitId;else delete i.kitId;i.updatedAt=Date.now()}
  save();await reload();
}
function renderKitTools(){
  const box=$("#kitTools"),kit=kitOf(cur);
  if(!cur){box.classList.add("hidden");box.innerHTML="";return}
  box.innerHTML=kit.length>1?`<button type="button" class="btn" id="kitSplit" title="Tách thành món lẻ (tiền giữ nguyên)">✂️ Tách kit</button>`:"";
  box.classList.toggle("hidden",!box.innerHTML);
  const sp=$("#kitSplit");
  if(sp)sp.onclick=async()=>{if(!await ask("Tách kit này thành món lẻ?"))return;const id=cur.id;await setKit(kit.map(i=>i.id),null);openItem(id)};
}
$("#kitNote").addEventListener("click",e=>{const b=e.target.closest("[data-kitopen]");if(b&&b.dataset.kitopen!==(cur&&cur.id))openItem(b.dataset.kitopen)});

;
/* ==== js/kit.js ==== */

/* ===== Kit RAM: 2 thanh bán chung 1 listing (cùng kitId) ===== */
const KIT=2,KIT_F=["cost","price","fees","refund"];
const kitOf=i=>i&&i.kitId?items.filter(x=>x.kitId===i.kitId):[];
const kitN=()=>cur?Math.max(1,kitOf(cur).length):1;
// chia tổng theo xu cho đều mà vẫn cộng lại đúng tổng
function splitC(v,k){
  if(v===""||v==null)return Array(k).fill("");
  const c=Math.round(n(v)*100),b=Math.floor(c/k),r=c-b*k;
  return Array.from({length:k},(_,j)=>((b+(j<r?1:0))/100).toFixed(2));
}
function kitTags(){const on=(cur&&kitOf(cur).length>1)||(!cur&&F("kit").checked);$$("#form .kit-tag").forEach(t=>t.classList.toggle("hidden",!on))}
const okey=v=>String(v||"").trim().toLowerCase().replace(/[\s-]/g,"");
function orderMates(){
  const o=okey(F("orderId").value);
  return o?items.filter(i=>(!cur||i.id!==cur.id)&&i.status!=="kho"&&okey(i.orderId)===o):[];
}
function groupN(){
  const oth=orderMates().filter(i=>!(cur&&cur.kitId&&i.kitId===cur.kitId)).length; // thanh cùng kit đã tính trong kitN
  if(!cur){const L=serialLines().out.length,q=Math.max(1,Math.floor(n(F("qty").value)));return (L||(F("kit").checked?q*KIT:q))+oth}
  if(cur.status==="kho")return kitN()+$$("#mates [data-mate]:checked").length+oth;
  return kitN()+oth;
}
document.addEventListener("change",e=>{if(e.target.matches&&e.target.matches("#mates [data-mate]"))upd()});
function ordHint(fill){
  const oth=orderMates(),h=$("#ordHint");
  h.classList.toggle("hidden",!oth.length);
  if(!oth.length){h.innerHTML="";return}
  if(fill){
    const m=oth[0];
    if(!F("buyer").value)F("buyer").value=m.buyer||"";
    if(!F("tracking").value)F("tracking").value=m.tracking||"";
    if(!F("shipTotal").value&&m.shipTotal)F("shipTotal").value=m.shipTotal;
    if(!packPhotos.length&&(m.packPhotos||[]).length){packPhotos=[...m.packPhotos];drawPacks()}
  }
  h.innerHTML=`🔗 Order ID này đã có ${oth.length} cái khác (${oth.map(i=>esc(i.serial||i.name)).join(", ")}). App gộp thành <b>một đơn</b>: dùng chung người mua, tracking, ảnh đóng gói và chia đều tiền ship.`;
}
F("orderId").addEventListener("input",()=>{ordHint(true);upd()});
function upd(){
  const p=n(F("price").value),f=n(F("fees").value),c=n(F("cost").value);
  const gn=groupN(),kn=kitN(),sh=n(F("shipTotal").value)/gn*kn,ch=chargeNow()/gn*kn,lai=p+ch-f-sh-c;
  $("#profit").innerHTML=status==="ban"?`Lãi${kn>1?" cả kit":""}: <b class="${lai>=0?"pos":"neg"}">${money(lai)}</b> <span class="muted">(bán${ch?` + ship người mua ${money(ch)}`:""} − phí − ship${gn>kn?` ${money(sh)}`:""} − vốn)</span>`:"";
  // kit: serial nhận về khớp với bất kỳ thanh nào trong kit
  const sold=kn>1?kitOf(cur).map(i=>i.serial||""):[F("serial").value],b=ns(F("retSerial").value);
  $("#match").innerHTML=!b?"":sold.some(x=>ns(x)===b)?`<div class="result ok" style="padding:8px;margin:0">✅ Serial khớp</div>`:`<div class="result bad" style="padding:8px;margin:0">❌ Serial KHÔNG khớp (đã bán: ${sold.map(esc).join(" + ")})</div>`;
}
// phí gợi ý theo giá (eBay tính phí trên cả tiền ship người mua trả); đã sửa tay theo số eBay thì không ghi đè nữa
const feeAutoOk=()=>{const v=F("fees").value.trim();return v===""||F("fees").dataset.auto===v};
function autoFee(){if(!feeAutoOk())return;const v=calcFee(n(F("price").value)+chargeNow());F("fees").value=v?v.toFixed(2):"";F("fees").dataset.auto=F("fees").value}
F("price").addEventListener("input",()=>{autoFee();upd()});
["fees","shipTotal","cost","serial","retSerial"].forEach(k=>F(k).addEventListener("input",upd));
$$("[data-close]").forEach(b=>b.onclick=()=>$("#dlg").close());

function drawPhotos(){
  $("#photos").innerHTML=photos.map((d,i)=>`<div class="photo"><img src="${ph(d)}" data-v="${i}" alt=""><button type="button" data-x="${i}">✕</button></div>`).join("")+`<div class="add" id="add">+ ảnh</div>`;
  $$("#photos [data-v]").forEach(im=>im.onclick=()=>{$("#viewer img").src=im.src;$("#viewer").showModal()});
  $$("#photos [data-x]").forEach(b=>b.onclick=()=>{photos.splice(+b.dataset.x,1);drawPhotos()});
  const a=$("#add");a.onclick=()=>$("#pin").click();
  a.ondragover=e=>{e.preventDefault();a.classList.add("over")};a.ondragleave=()=>a.classList.remove("over");
  a.ondrop=e=>{e.preventDefault();a.classList.remove("over");addFiles(e.dataTransfer.files)};
}
function drawPacks(){
  $("#packs").innerHTML=packPhotos.map((d,i)=>`<div class="photo"><img src="${ph(d)}" data-pv="${i}" alt=""><button type="button" data-px="${i}">✕</button></div>`).join("")+`<div class="add" id="addp">+ ảnh</div>`;
  $$("#packs [data-pv]").forEach(im=>im.onclick=()=>{$("#viewer img").src=im.src;$("#viewer").showModal()});
  $$("#packs [data-px]").forEach(b=>b.onclick=()=>{packPhotos.splice(+b.dataset.px,1);drawPacks()});
  const a=$("#addp");a.onclick=()=>$("#pin2").click();
  a.ondragover=e=>{e.preventDefault();a.classList.add("over")};a.ondragleave=()=>a.classList.remove("over");
  a.ondrop=e=>{e.preventDefault();a.classList.remove("over");addFiles(e.dataTransfer.files,true)};
}
$("#viewer").onclick=()=>$("#viewer").close();
$("#pin").onchange=e=>{addFiles(e.target.files);e.target.value=""};
$("#pin2").onchange=e=>{addFiles(e.target.files,true);e.target.value=""};
document.addEventListener("paste",e=>{if(!$("#dlg").open)return;const f=[...(e.clipboardData?.items||[])].filter(i=>i.type.startsWith("image/")).map(i=>i.getAsFile());if(f.length){e.preventDefault();addFiles(f,!!(document.activeElement&&document.activeElement.closest&&document.activeElement.closest("#saleBox")))}});
async function addFiles(list,pack){const arr=pack?packPhotos:photos;for(const f of list)if(f.type.startsWith("image/"))arr.push(await shrink(f));pack?drawPacks():drawPhotos()}
function shrink(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();
  im.onload=()=>{const s=Math.min(1,1400/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext("2d").drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL("image/jpeg",.85))};
  im.onerror=()=>rej();im.src=u})}

$("#form").onsubmit=async e=>{
  e.preventDefault();
  if(lotEdit){await saveLot();return}
  const now=Date.now(), isNew=!cur;
  const {out:lines,dup}=isNew?serialLines():{out:[],dup:[]};
  if(dup.length&&!await ask(`Bỏ ${dup.length} serial bị gõ trùng: ${dup.join(", ")}. Lưu ${lines.length} món còn lại?`))return;
  const kitOn=isNew&&F("kit").checked,qn=Math.max(1,Math.floor(n(F("qty").value)));
  const N=isNew?(lines.length||(kitOn?qn*KIT:qn)):1;
  if(kitOn&&N%KIT&&!await ask(`Số thanh lẻ (${N}): thanh cuối sẽ là món lẻ, không thuộc kit. Vẫn lưu?`))return;
  const kitIds=kitOn?Array.from({length:Math.ceil(N/KIT)},()=>uid()):[];
  const serials=isNew?Array.from({length:N},(_,k)=>lines[k]||""):[F("serial").value.trim()];
  for(const sn of serials){const k=ns(sn);if(!k)continue;const d=items.find(i=>i!==cur&&ns(i.serial)===k);if(d&&!await ask(`Serial ${sn} đã có ở món "${d.name}". Vẫn lưu?`))return}
  if(serials.some(x=>!x)&&!await ask(N>1?"Một số cái chưa có serial (có thể điền sau). Không có serial thì không đối chiếu được khi trả hàng. Vẫn lưu?":"Chưa có serial thì không đối chiếu được khi bị trả hàng. Vẫn lưu?"))return;
  const saved=[];
  for(let j=0;j<N;j++){
    const it=cur?{...cur}:{id:uid(),createdAt:now+j};
    FLD.forEach(f=>it[f]=F(f).value.trim());
    it.serial=serials[j];
    if(kitOn){ // tiền nhập là của cả kit: chia cho từng thanh trong cặp
      const p=Math.floor(j/KIT),size=Math.min(KIT,N-p*KIT);
      if(size>1)it.kitId=kitIds[p];
      KIT_F.forEach(k=>{if(it[k]!==undefined)it[k]=splitC(it[k],KIT)[j%KIT]});
    }
    it.status=status;it.photos=photos;it.updatedAt=now;
    if(status==="kho")delete it.packPhotos;else it.packPhotos=packPhotos;
    if(status==="ban"&&!it.saleDate)it.saleDate=today();
    if(status==="tra"&&!it.retDate)it.retDate=today();
    if(status!=="kho")it.shipN=groupN();
    if(status==="kho")["price","orderId","buyer","tracking","carrier","trk","deliveredAt","fees","shipTotal","shipN","saleDate"].forEach(f=>delete it[f]);
    if(status!=="tra")["refund","retSerial","retDate"].forEach(f=>delete it[f]);
    await put(it);saved.push(it);
  }
  // kit: thanh còn lại theo đúng trạng thái/đơn; tiền của cả kit chia đều (cộng lại đúng tổng)
  const kitNow=kitOf(cur);
  if(cur&&kitNow.length>1){
    const a=saved[0],k=kitNow.length,sp=Object.fromEntries(KIT_F.map(f=>[f,splitC(a[f],k)]));
    const SH=["status","orderId","buyer","tracking","carrier","shipTotal","shipN","saleDate","retDate","packPhotos","name","pn","trk","listPrice","shipMode","shipCharge"];
    for(let j=0;j<k;j++){
      const m=kitNow[j],x=m.id===a.id?{...a}:{...m};
      if(m.id!==a.id){for(const f of SH){if(a[f]!==undefined)x[f]=a[f];else delete x[f]}x.updatedAt=now}
      KIT_F.forEach(f=>{if(a[f]===undefined)delete x[f];else x[f]=sp[f][j]});
      if(x.status!=="tra")delete x.retSerial;
      await put(x);
    }
  }
  if(cur&&status==="ban"){
    for(const cb of $$("#mates [data-mate]:checked")){
      const m=items.find(i=>i.id===cb.dataset.mate);if(!m)continue;
      const a=saved[0];
      await put({...m,status:"ban",price:a.price,orderId:a.orderId,buyer:a.buyer,tracking:a.tracking,fees:a.fees,shipTotal:a.shipTotal,shipN:a.shipN,shipMode:a.shipMode,shipCharge:a.shipCharge,saleDate:a.saleDate,packPhotos:a.packPhotos,updatedAt:now});
    }
  }
  if(status!=="kho"&&saved[0].orderId){
    const src=saved[0],o=okey(src.orderId);
    const fresh=(await all()).filter(i=>i.status!=="kho"&&okey(i.orderId)===o);
    if(fresh.length>1){
      const total=src.shipTotal||(fresh.find(i=>i.shipTotal)||{}).shipTotal||"";
      const buyer=src.buyer||(fresh.find(i=>i.buyer)||{}).buyer||"";
      const tsrc=src.tracking?src:(fresh.find(i=>i.tracking)||{}),trk=tsrc.tracking||"",carrier=tsrc.carrier||"";
      const pk=(src.packPhotos&&src.packPhotos.length)?src.packPhotos:((fresh.find(i=>(i.packPhotos||[]).length)||{}).packPhotos||[]);
      const msrc=src.shipMode?src:(fresh.find(i=>i.shipMode)||{}),shipMode=msrc.shipMode||"",shipCharge=msrc.shipCharge||"";
      for(const m of fresh)await put({...m,shipTotal:total,shipN:fresh.length,buyer,tracking:trk,carrier,packPhotos:pk,shipMode,shipCharge});
    }
  }
  $("#dlg").close();await reload();
};
// Restock: mở form Thêm hàng điền sẵn từ món này; cùng tên + P/N nên tự gom chung lô (gkey)
// Restock: mở form Thêm hàng điền sẵn từ một món (kể cả món đã bán); món gốc không đổi
function restockFrom(src){
  if(!src)return;
  openItem(null);
  ["name","pn","cost","listPrice","shipMode","shipCharge"].forEach(k=>F(k).value=src[k]??"");
  const sk=kitOf(src);if(sk.length>1){F("kit").checked=true;F("cost").value=sk.reduce((a,i)=>a+n(i.cost),0).toFixed(2)}
  qtySync();kitTags();shipModeUI();
  photos=[...(src.photos||[])];drawPhotos();
  $("#title").textContent="🔁 Restock: "+(src.name||"món hàng");
  setTimeout(()=>F("serials").focus(),20);
}
$("#restock").onclick=()=>restockFrom(cur);
$("#del").onclick=async()=>{if(cur&&await ask(`Xoá "${cur.name}"? Không hoàn tác được.`)){await rm(cur.id);$("#dlg").close();await reload()}};

$("#check").onclick=check;[$("#rs"),$("#ro")].forEach(i=>i.onkeydown=e=>{if(e.key==="Enter")check()});
function card(i){return `<div class="card" style="margin:10px 0 0;padding:12px;color:var(--text)"><b>${esc(i.name)}</b> <span class="tag s-${i.status}">${ST[i.status]}</span><br>
  P/N: <span class="mono">${esc(i.pn||"")}</span><br>Serial đã ghi: <b class="mono">${esc(i.serial||"(trống)")}</b><br>Order: <span class="mono">${esc(i.orderId||"")}</span> · Người mua: ${esc(i.buyer||"")}<br>Test: ${esc(i.test||"")}
  <div class="photos" style="margin:8px 0">${(i.photos||[]).map(d=>`<img loading="lazy" src="${ph(d)}" style="width:80px;height:80px;object-fit:cover;border-radius:6px;cursor:zoom-in" data-big>`).join("")}</div>
  ${(i.packPhotos||[]).length?`<div class="muted" style="font-size:13px">Ảnh đóng gói lúc gửi:</div><div class="photos" style="margin:4px 0 8px">${i.packPhotos.map(d=>`<img loading="lazy" src="${ph(d)}" style="width:80px;height:80px;object-fit:cover;border-radius:6px;cursor:zoom-in" data-big>`).join("")}</div>`:""}
  <button class="btn" data-open="${i.id}">Mở / ghi nhận trả hàng</button></div>`}
function check(){
  const s=$("#rs").value.trim(),k=ns(s),o=$("#ro").value.trim().toLowerCase(),out=$("#res");
  if(!k&&!o){out.innerHTML=`<div class="result warn">Nhập serial hoặc Order ID.</div>`;return}
  let html;
  const bySerial=k?items.filter(i=>ns(i.serial)===k):[];
  const byOrder=o?items.filter(i=>[i.orderId,i.buyer,i.tracking].some(v=>v&&v.toLowerCase().includes(o))):[];
  if(o&&!byOrder.length)html=`<div class="result warn"><h3>Không tìm thấy đơn “${esc(o)}”</h3>Kiểm tra lại Order ID.${bySerial.map(card).join("")}</div>`;
  else if(o&&!k)html=`<div class="result warn"><h3>Đơn này có ${byOrder.length} món</h3>Giờ gõ serial trên món nhận về để so.${byOrder.map(card).join("")}</div>`;
  else if(o){
    const hit=byOrder.find(i=>ns(i.serial)===k);
    html=hit?`<div class="result ok"><h3>✅ KHỚP: đúng món bạn đã bán</h3>${card(hit)}</div>`
      :`<div class="result bad"><h3>❌ KHÔNG KHỚP</h3>Serial nhận về <b class="mono">${esc(s)}</b> khác serial đã gửi trong đơn này.<br><b>Có thể người mua trả hàng khác.</b> Đừng hoàn tiền vội. Chụp ảnh nhãn serial rồi mở khiếu nại trên eBay (Resolution Center, “item returned is different”) kèm ảnh lúc bán.${byOrder.map(card).join("")}</div>`;
  } else html=bySerial.length?`<div class="result ok"><h3>Tìm thấy serial trong dữ liệu</h3>Nên đối chiếu thêm Order ID.${bySerial.map(card).join("")}</div>`
      :`<div class="result bad"><h3>❌ Serial không có trong dữ liệu của bạn</h3>Có thể không phải hàng bạn bán. Nhập thêm Order ID để biết serial lẽ ra phải là gì.</div>`;
  out.innerHTML=html;
  $$("#res [data-open]").forEach(b=>b.onclick=()=>{openItem(b.dataset.open);if(status==="ban")setStatus("tra");F("retSerial").value=s;upd()});
  $$("#res [data-big]").forEach(im=>im.onclick=()=>{$("#viewer img").src=im.src;$("#viewer").showModal()});
}

const dl=(name,text,type)=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
$("#bk").onclick=async()=>{
  const its=await all();
  for(const i of its){i.photos=await Promise.all((i.photos||[]).map(p=>API.readPhoto(p)));if(i.packPhotos)i.packPhotos=await Promise.all(i.packPhotos.map(p=>API.readPhoto(p)))}
  dl(`quanly-ebay-saoluu-${today()}.json`,JSON.stringify({app:"quanly-ebay-don-gian",pct:PCT,items:its,at:new Date().toISOString()}),"application/json");
  await mput("last",Date.now());backupAge();
};
$("#rf").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;let d;
  try{d=JSON.parse(await f.text())}catch{await say("File không đúng định dạng.");return}
  if(d.app!=="quanly-ebay-don-gian"||!Array.isArray(d.items)){await say("Không phải file sao lưu của app này.");return}
  if(!await ask(`File có ${d.items.length} món. OK = THAY TOÀN BỘ dữ liệu hiện tại.`))return;
  await clr();for(const i of d.items)await put(i);if(d.pct){PCT=d.pct;$("#pct").value=PCT;await mput("pct",PCT)}await reload();await say("Đã khôi phục.")};
$("#mf").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;let d;
  try{d=JSON.parse(await f.text())}catch{await say("File không đúng định dạng.");return}
  if(d.app!=="quanly-ebay-don-gian"||!Array.isArray(d.items)){await say("Không phải file của app này.");return}
  for(const i of d.items)await put(i);await reload();await say(`Đã thêm ${d.items.length} món (dữ liệu cũ giữ nguyên).`)};
$("#savepct").onclick=async()=>{PCT=n($("#pct").value);await mput("pct",PCT);$("#saved").textContent="Đã lưu";setTimeout(()=>$("#saved").textContent="",1500)};
$("#csv").onclick=()=>{
  const c=[["Tên",i=>i.name],["P/N",i=>i.pn],["Serial",i=>i.serial],["Trạng thái",i=>ST[i.status]],["Giá vốn",i=>i.cost],["Test",i=>i.test],["Ngày bán",i=>i.saleDate],["Giá bán",i=>i.price],["Phí eBay",i=>i.fees],["Ship (phần của cái này)",i=>i.status==="kho"||!i.shipTotal?"":shipShare(i).toFixed(2)],["Order ID",i=>i.orderId],["Người mua",i=>i.buyer],["Tracking",i=>i.tracking],["Lãi",i=>{const p=profit(i);return p==null?"":p.toFixed(2)}],["Hoàn tiền",i=>i.refund],["Serial nhận về",i=>i.retSerial],["Ghi chú",i=>i.notes]];
  const q=v=>{const s=String(v??"");return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s};
  dl(`quanly-ebay-${today()}.csv`,"\ufeff"+[c.map(x=>q(x[0])).join(","),...items.map(i=>c.map(x=>q(x[1](i))).join(","))].join("\r\n"),"text/csv;charset=utf-8");
};
async function backupAge(){
  const m=await mget("last"),last=m?m.value:0,w=$("#warn");
  $("#lastbk").textContent=API.info.electron||cget().on?"":(last?`Sao lưu gần nhất: ${new Date(last).toLocaleString("vi-VN")}`:"Chưa sao lưu lần nào.");
  const d=(Date.now()-last)/864e5;
  if(!API.info.electron&&!cget().on&&items.length&&d>7){w.style.display="block";w.innerHTML=(last?`Đã ${Math.floor(d)} ngày chưa sao lưu.`:"Bạn chưa sao lưu lần nào.")+` <a href="#" id="gb">Sao lưu ngay</a>`;$("#gb").onclick=e=>{e.preventDefault();showMod("set")}}else w.style.display="none";
}

;
/* ==== js/nav.js ==== */

/* ===== Điều hướng module ===== */
function showMod(m){
  $$("#side button").forEach(b=>b.classList.toggle("on",b.dataset.mod===m));
  $$("main>div[id^=mod-]").forEach(d=>d.classList.toggle("hidden",d.id!=="mod-"+m));
  const f={home:renderHome,ebay:render,spend:renderSpend,work:renderWork,set:renderSet}[m];
  if(f)f();
  updateFab();
}
function updateFab(){
  const m=($$("#side button").find(b=>b.classList.contains("on"))||{dataset:{}}).dataset.mod;
  const el=$("#fab");if(!el)return;
  el.classList.toggle("hidden",!(m==="spend"||(m==="ebay"&&!$("#tab-kho").classList.contains("hidden"))));
  el.dataset.m=m;
}
{let ly=0;addEventListener("scroll",()=>{const y=scrollY,el=$("#fab");if(!el)return;if(y>ly+8)el.classList.add("away");else if(y<ly-8||y<40)el.classList.remove("away");ly=y},{passive:true})}
$("#fab").onclick=()=>{
  if($("#fab").dataset.m==="ebay"){$("#new").click();return}
  if(typeof qaOpen==="function")qaOpen();
};
$$("#side button").forEach(b=>b.onclick=()=>showMod(b.dataset.mod));
$$(".subnav button").forEach(b=>b.onclick=()=>{
  $$(".subnav button").forEach(x=>x.classList.toggle("on",x===b));
  $$("#mod-ebay>section").forEach(s=>s.classList.toggle("hidden",s.id!=="tab-"+b.dataset.tab));
  if(b.dataset.eb&&b.dataset.eb!=="check"){ebTab=b.dataset.eb;try{localStorage.setItem("ebTab",ebTab)}catch(e){}render()}
  updateFab();
});
$$("[data-go]").forEach(b=>b.onclick=()=>{
  showMod(b.dataset.go);
  if(b.dataset.act)$(b.dataset.act).click();
  if(b.dataset.focus)$(b.dataset.focus).focus();
});
$$("[data-close-dlg]").forEach(b=>b.onclick=()=>$("#"+b.dataset.closeDlg).close());

;
/* ==== js/home.js ==== */

/* ===== Tổng quan ===== */
let homeM=mKey(new Date());
const PAL=["#6366f1","#10b981","#f59e0b","#ef4444","#06b6d4","#a855f7","#ec4899","#84cc16"];
function monthStats(mk,calc){
  const sold=DB.items.filter(i=>i.status==="ban"&&monthOf(i.saleDate)===mk);
  const ebay=sold.reduce((a,i)=>a+profit(i),0);
  const ex=DB.expenses.filter(e=>monthOf(e.date)===mk);
  const chi=ex.filter(isChi).reduce((a,e)=>a+n(e.amount),0),thu=ex.filter(e=>e.type==="thu").reduce((a,e)=>a+n(e.amount),0);
  const fixed=ex.filter(e=>e.type==="co").reduce((a,e)=>a+n(e.amount),0);
  const sh=DB.shifts.filter(s=>monthOf(s.date)===mk);
  const pay=sh.reduce((a,s)=>a+(calc[s.id]?calc[s.id].pay:0),0),hrs=sh.reduce((a,s)=>a+(calc[s.id]?calc[s.id].h:0),0);
  // pay = lương TRƯỚC thuế theo ngày làm (đầu tháng tới cuối tháng); wage = lương THỰC NHẬN theo ngày nhận check, dùng cho Thu
  const w=wageOf(mk,calc);
  return {sold:sold.length,ebay,chi,thu,fixed,pay,hrs,wage:w.v,wageEst:w.est,net:ebay+w.v+thu-chi};
}
/* Lương thực nhận (sau thuế): mỗi check 1 bản ghi type "pay" trong expenses (id pay_<ngày bắt đầu kỳ>), nên 2 máy không đè nhau.
   Chưa nhập số thật thì ước tính = trước thuế × tỷ lệ học từ các check gần nhất đã nhập (lần đầu dùng % thuế trong Cài đặt).
   Check chưa tới ngày nhận mà chưa nhập thì chưa tính vào Thu. */
const taxPct=()=>{const v=parseFloat(S().taxPct);return isFinite(v)&&v>=0&&v<100?v:20};
const payRec=pp=>DB.expenses.find(e=>e.type==="pay"&&e.id==="pay_"+pp.st);
const payHas=e=>e&&String(e.amount)!==""&&n(e.amount)>=0;
function netRatio(calc){
  let g=0,nn=0;
  const rs=DB.expenses.filter(e=>e.type==="pay"&&payHas(e)&&n(e.amount)>0).sort((a,b)=>b.st.localeCompare(a.st)).slice(0,6);
  for(const e of rs){const gr=n(e.gross)>0?n(e.gross):periodSum({st:e.st,en:addDays(e.st,13)},calc).pay;if(gr>0){g+=gr;nn+=n(e.amount)}}
  return g>0?Math.min(1,nn/g):1-taxPct()/100;
}
function payNet(pp,calc,ratio){
  const e=payRec(pp);
  if(payHas(e))return {v:n(e.amount),est:false};
  return {v:periodSum(pp,calc).pay*ratio,est:true};
}
function wageOf(mk,calc){
  const ratio=netRatio(calc),t=today(),k0=Math.floor(dayDiff(mk+"-01",payStart())/14);
  let v=0,est=false;
  for(let k=k0-3;k<=k0+4;k++){
    const pp=payPeriod(k);if(monthOf(pp.pay)!==mk)continue;
    const p=payNet(pp,calc,ratio);
    if(!p.est||pp.pay<=t){v+=p.v;if(p.est&&p.v>0)est=true}
  }
  return {v,est};
}
function countUp(root){
  const still=matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.querySelectorAll("[data-count]").forEach(el=>{
    const to=+el.dataset.count;el.textContent=money(to);if(still||!to)return;
    const t0=performance.now(),D=800,step=t=>{const p=Math.min(1,Math.max(0,(t-t0)/D)); /* t của khung đầu có thể < t0 */el.textContent=money(to*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  });
}
function barChart(mks,stats,cur){
  // thu gộp 1 cột (lãi eBay + tiền công + thu khác), chi màu đỏ; 12 tháng của năm, tháng chưa tới để trống
  const W=600,H=220,base=186,top=14,inc=stats.map(s=>s.ebay+s.wage+s.thu),chi=stats.map(s=>s.chi);
  const mx=Math.max(1,...inc,...chi),gw=W/mks.length,bw=Math.min(30,gw/3.2),sc=v=>Math.max(0,v)/mx*(base-top);
  let g="";for(let k=1;k<=3;k++){const y=base-(base-top)*k/3;g+=`<line class="grid" x1="0" x2="${W}" y1="${y}" y2="${y}"/>`}
  mks.forEach((mk,i)=>{
    const cx=gw*i+gw/2,hi=sc(inc[i]),hc=sc(chi[i]),dly=(i*0.04).toFixed(2);
    if(mk===cur)g+=`<rect class="sel" x="${gw*i+2}" y="${top-6}" width="${gw-4}" height="${base-top+36}" rx="8"/>`;
    g+=`<rect class="gr" x="${cx-bw-1}" y="${base-hi}" width="${bw}" height="${hi}" rx="4" fill="var(--ok)" style="animation-delay:${dly}s"><title>${mLabel(mk)} · thu ${money(inc[i])}</title></rect>`;
    g+=`<rect class="gr" x="${cx+1}" y="${base-hc}" width="${bw}" height="${hc}" rx="4" fill="var(--bad)" style="animation-delay:${dly}s"><title>${mLabel(mk)} · chi ${money(chi[i])}</title></rect>`;
    g+=`<text x="${cx}" y="${base+24}" text-anchor="middle" class="${mk===cur?"cur":""}">T${+mk.slice(5)}</text>`;
    g+=`<rect class="hit" data-m="${mk}" x="${gw*i}" y="0" width="${gw}" height="${H}" fill="transparent"><title>${mLabel(mk)}</title></rect>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Thu và chi 12 tháng">${g}<line class="grid" x1="0" x2="${W}" y1="${base}" y2="${base}"/></svg><div class="lgd"><span><i style="background:var(--ok)"></i>Thu</span><span><i style="background:var(--bad)"></i>Chi</span><span class="muted">· chạm một tháng để xem chi tiết</span></div>`+(()=>{const i=mks.indexOf(cur),s=stats[i];if(!s)return "";const th=inc[i],cc=chi[i],net=th-cc;return `<div class="cdet"><b>${mLabel(cur)}</b><div><span>Thu</span><b class="pos">${money(th)}</b></div><div><span>Chi</span><b class="neg">${money(cc)}</b></div><div><span>Còn lại</span><b class="${net>=0?"pos":"neg"}">${money(net)}</b></div><small>eBay ${money(s.ebay)} · Lương ${money(s.wage)} · Thu khác ${money(s.thu)}</small>${(()=>{const pv=stats[i-1];if(!pv||!(pv.chi||pv.ebay||pv.wage||pv.thu))return "";const d=cc-pv.chi,pn=pv.ebay+pv.wage+pv.thu-pv.chi;return `<small class="cmp">So với T${+mks[i-1].slice(5)}: chi <b class="${d>0?"neg":"pos"}">${d>0?"▲":"▼"} ${money(Math.abs(d))}</b> · còn lại <b class="${net-pn>=0?"pos":"neg"}">${net-pn>=0?"▲":"▼"} ${money(Math.abs(net-pn))}</b></small>`})()}</div>`})();
}
function donut(mk,inc){
  // vòng ngoài: chi theo danh mục (khoản cố định theo 6 nhóm, đúng màu nhóm); vòng trong: thu gộp.
  // 2 vòng cùng thước đo: bên nào lớn hơn là trọn vòng, nên nhìn là thấy thu đủ bù chi hay không
  const by={},fxCol={};for(const e of DB.expenses)if(isChi(e)&&monthOf(e.date)===mk){let c=e.cat;if(e.type==="co"){const g=FXM[fxCatOf(e)];c=g.l;fxCol[c]=g.c}by[c]=(by[c]||0)+n(e.amount)}
  let arr=Object.entries(by).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);const tot=arr.reduce((a,x)=>a+x[1],0);inc=Math.max(0,inc||0);
  if(!tot&&!inc)return `<p class="muted" style="margin:0">${mLabel(mk)} chưa có thu hay chi.</p>`;
  if(arr.length>6){const rest=arr.slice(5).reduce((a,x)=>a+x[1],0);arr=arr.slice(0,5).concat([["Khác (gộp)",rest]])}
  const col=c=>{if(fxCol[c])return fxCol[c];const k=DB.cats.indexOf(c);return PAL[(k<0?PAL.length-1:k)%PAL.length]};
  const mx=Math.max(tot,inc),R=51,C=2*Math.PI*R,r=39,c2=2*Math.PI*r;let acc=0,segs="";
  for(const [c,v] of arr){const len=v/mx*C;segs+=`<circle r="${R}" cx="60" cy="60" fill="none" stroke="${col(c)}" stroke-width="10" stroke-dasharray="${len.toFixed(2)} ${(C-len).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"><title>${esc(c)}: ${money(v)}</title></circle>`;acc+=len}
  const il=inc/mx*c2,net=inc-tot;
  segs+=`<circle r="${r}" cx="60" cy="60" fill="none" stroke="var(--line)" stroke-width="6"/><circle r="${r}" cx="60" cy="60" fill="none" stroke="var(--ok)" stroke-width="6" stroke-dasharray="${il.toFixed(2)} ${(c2-il).toFixed(2)}"><title>Thu: ${money(inc)}</title></circle>`;
  return `<div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="Thu và chi theo danh mục"><g transform="rotate(-90 60 60)">${segs}</g><text x="60" y="61" text-anchor="middle" class="ctr ${net>=0?"pos":"neg"}">${money(net)}</text><text x="60" y="73" text-anchor="middle" class="ctr2">thu − chi</text></svg>`+
    `<ul><li class="dthu"><i style="background:var(--ok);border-radius:50%"></i><span>Thu</span><span>${money(inc)}</span></li>${arr.map(([c,v])=>`<li><i style="background:${col(c)}"></i><span>${esc(c)}</span><span>${money(v)} <span class="muted" style="font-weight:400">${(v/tot*100).toFixed(0)}%</span></span></li>`).join("")}${tot?`<li class="dtot"><i></i><span>Tổng chi</span><span>${money(tot)}</span></li>`:""}</ul></div>`;
}
// Tổng kết năm: 3 số lớn + bảng T1–T12 (Thu · Chi · Còn lại) + dòng cả năm
let yrOpen=false;
function yearSummary(yr,mks,stats,cur){
  const now=mKey(new Date()),inc=s=>s.ebay+s.wage+s.thu,has=(m,s)=>m<=now||inc(s)||s.chi;
  const T=stats.reduce((a,s)=>({i:a.i+inc(s),c:a.c+s.chi,g:a.g+s.pay}),{i:0,c:0,g:0}),nm=mks.filter((m,i)=>m<=now&&has(m,stats[i])).length||1;
  const mY=v=>(v<0?"-$":"$")+Math.round(Math.abs(v)).toLocaleString("en-US"),cell=v=>`<td class="num">${mY(v)}</td>`;
  return `<h3>📅 Tổng kết năm ${yr}</h3><div class="ysum"><div><span>Tổng thu</span><b class="pos">${money(T.i)}</b></div><div><span>Tổng chi</span><b class="neg">${money(T.c)}</b></div><div><span>Còn lại</span><b class="${T.i-T.c>=0?"pos":"neg"}">${money(T.i-T.c)}</b></div></div>`+
    `<details class="ydet"${yrOpen?" open":""}><summary>Xem bảng 12 tháng</summary><table class="ytab"><thead><tr><th>Tháng <small>· lương trước thuế</small></th><th class="num">Thu</th><th class="num">Chi</th><th class="num">Còn lại</th></tr></thead><tbody>`+
    mks.map((m,i)=>{const s=stats[i],net=inc(s)-s.chi;return has(m,s)
      ?`<tr class="${m===cur?"cur":""}"><td>T${+m.slice(5)}${s.pay?`<small class="gr">lương ${mY(s.pay)}</small>`:""}</td>${cell(inc(s))}${cell(s.chi)}<td class="num ${net>=0?"pos":"neg"}">${mY(net)}</td></tr>`
      :`<tr class="fut"><td>T${+m.slice(5)}</td><td class="num">—</td><td class="num">—</td><td class="num">—</td></tr>`}).join("")+
    `</tbody><tfoot><tr><td>Cả năm<small class="gr">lương ${mY(T.g)}</small></td>${cell(T.i)}${cell(T.c)}<td class="num ${T.i-T.c>=0?"pos":"neg"}">${mY(T.i-T.c)}</td></tr><tr class="avg"><td>TB/tháng<small class="gr">lương ${mY(T.g/nm)}</small></td>${cell(T.i/nm)}${cell(T.c/nm)}${cell((T.i-T.c)/nm)}</tr></tfoot></table></details>`;
}
function renderHome(){
  const mk=homeM,t=today(),calc=calcShifts();
  // cả năm của tháng đang xem (T1–T12): dùng cho biểu đồ cột và bảng tổng kết năm
  const yr=mk.slice(0,4),mks=Array.from({length:12},(_,i)=>yr+"-"+String(i+1).padStart(2,"0")),stats=mks.map(m=>monthStats(m,calc)),s=stats[+mk.slice(5)-1];
  $("#homeTitle").textContent="Tổng quan";
  $("#hmLabel").textContent=mLabel(mk);
  // 1) việc cần làm ngay (luôn theo hôm nay, không theo tháng đang xem)
  const todo=[],nowM=mKey(new Date());
  const ship=ordersOf(DB.items.filter(i=>i.status!=="kho")).filter(o=>o.stage==="ship");
  if(ship.length){const w=Math.max(0,...ship.map(o=>daysAgo(o.f.saleDate)||0));todo.push([w>=2?"bad":"go","📮",`${ship.length} đơn cần ship`,w?`chờ ${w} ngày`:"hôm nay","ebay:ship"])}
  for(const c of ccCards()){const [st,lb]=cardState(c,nowM);if(st==="late"||st==="soon")todo.push([st==="late"?"bad":"warn","💳",`Trả thẻ ${c.name}`,lb,"spend",c.id])}
  // cùng nguồn fxRows với tab Thu & Chi: bấm Trả ở đó là hết nhắc ở đây
  const fxU=fxRows(nowM).filter(r=>!r.paid);
  for(const r of fxU.filter(r=>r.due)){const [st,lb]=fxState(r,nowM);if(st==="late"||st==="soon")todo.push([st==="late"?"bad":"warn","",`Trả ${r.name}`,lb,"spend"])}
  const fxTodo=fxU.filter(r=>!r.due).length;
  if(fxTodo)todo.push(["warn","",`${fxTodo} khoản cố định chưa trả`,mLabel(nowM),"spend"]);
  if(DB.clock)todo.push(clockLate()?["bad","⏱","Quên Clock Out?",`vào từ ${hhmm(new Date(DB.clock.start))} ${dmy(ymd(new Date(DB.clock.start)))}`,"work"]:["go","⏱","Đang trong ca",`từ ${hhmm(new Date(DB.clock.start))}`,"work"]);
  const rank={bad:0,warn:1,go:2};todo.sort((a,b)=>rank[a[0]]-rank[b[0]]); // quá hạn lên đầu
  $("#homeTodo").innerHTML=todo.length?todo.map(([cl,ic,t1,s,go,cc])=>`<button type="button" class="tdo ${cl}" data-todo="${go}"><i class="tdot"></i><b>${esc(t1)}</b><span class="s">${esc(s)}</span>${cc?`<span class="tpay" role="button" tabindex="0" data-ccpay="${esc(cc)}">Đã trả</span>`:""}</button>`).join(""):`<div class="todo-ok">✓ Không có việc gấp</div>`;
  $$("#homeTodo [data-todo]").forEach(b=>b.onclick=()=>{const [m,tab]=b.dataset.todo.split(":");if(tab){ebTab=tab;try{localStorage.setItem("ebTab",tab)}catch(e){}}showMod(m)});
  // 2) số chính: mỗi thẻ 1 con số + nhãn ngắn + 1 dòng phụ
  const {cur,next}=checkFor(t),ck=cur&&cur.pay>=t?cur:next,ckS=ck?periodSum(ck,calc):null,ckN0=ck?payNet(ck,calc,netRatio(calc)):null;
  // v1.9.95: check chưa tới ngày nhận → ước tính nếu đi làm đủ các ngày còn lại
  const ckP=ckN0&&ckN0.est?payProj(ck,calc,netRatio(calc)):null,ckN=ckP?{v:ckP.v,est:true,pj:true}:ckN0;
  const wk=weekStartOf(t),we=addDays(wk,6),wc=DB.shifts.filter(x=>x.date>=wk&&x.date<=we).reduce((a,x)=>addC(a,calc[x.id]),Z0());
  const lim=n(S().otAfter)||40,toOt=wc.h+(S().leaveOt?wc.hol+wc.pto:0);
  const box=(cls,lb,v,vcls,sub,i,extra="")=>`<div class="card hcard-in ${cls}" style="animation-delay:${i*0.06}s"><div><div class="lb">${lb}</div><div class="kv ${vcls}"${typeof v==="number"?` data-count="${v}"`:""}>${typeof v==="number"?money(v):v}</div>${extra}<div class="sub">${sub}</div></div></div>`;
  const inc=s.ebay+s.wage+s.thu,spentPct=inc>0?s.chi/inc*100:0;
  $("#homeHero").innerHTML=
    box("main",`Còn lại · ${mLabel(mk)}`,s.net,s.net>=0?"pos":"neg",`Thu <b>${money(s.ebay+s.wage+s.thu)}</b> · Chi <b>${money(s.chi)}</b><br><span class="muted">${s.pay>0||s.wage>0?`Lương tháng: trước thuế <b>${money(s.pay)}</b> · thực nhận <b>${s.wageEst?"~":""}${money(s.wage)}</b>`:"Lương tháng: chưa có ca"}</span>`,0,inc>0?`<div class="bar ${spentPct>100?"over":spentPct>85?"warn":"go"}" title="Đã chi so với thu nhập"><i style="width:${Math.min(100,spentPct)}%"></i></div>`:"")+
    box("chkc",ckN&&ckN.pj?"Check kế tiếp · dự kiến":ckN&&ckN.est&&ckN.v>0?"Check kế tiếp · ước tính":"Check kế tiếp",ckN&&ckN.v>0?ckN.v:"Chưa có ca",ckN&&ckN.v>0?"pos":"zero",ck?`${dowl(ck.pay)} ${dmy(ck.pay)}${ckN&&ckN.pj?" · nếu đi làm đủ":ckS.pay>0?` · trước thuế ${money(ckS.pay)}`:""}`:"",1)+
    box("","Lãi eBay",s.ebay,!s.ebay&&!s.sold?"zero":s.ebay>=0?"pos":"neg",s.sold?`${s.sold} món đã bán`:"Chưa bán món nào",2);
  const fh0=v=>fh(v).replace(/\.00$/,"");
  $("#homeHours").innerHTML=`<span class="hl">⏱ Giờ tuần này</span><b class="${wc.h||wc.hol||wc.pto?"":"zero"}">${fh0(wc.h)}<small> / ${lim}</small>${wc.hol?` <span class="lvtag hol">+${fh(wc.hol)} Holiday</span>`:""}${wc.pto?` <span class="lvtag pto">+${fh(wc.pto)} PTO</span>`:""}</b><span class="hbar bar ${hrBarCls(toOt,lim)}"><i style="width:${Math.min(100,toOt/lim*100)}%"></i></span><span class="hs">${wc.ot>0?`<b class="neg">+${fh(wc.ot)}h OT</b>`:`còn ${fh0(Math.max(0,lim-toOt))}h tới OT`}</span>`;
  countUp($("#homeHero"));
  // chi cố định theo 6 nhóm, đúng màu nhóm
  const fxm=fxRows(mk),fxT=fxm.reduce((a,r)=>a+n(r.amt),0),fxG=FXC.map(([k,l,c])=>({l,c,v:fxm.filter(r=>r.cat===k).reduce((a,r)=>a+n(r.amt),0)}));
  $("#homeFixed").innerHTML=fxm.length?`<div class="kvs"><b class="big">${money(fxT)}</b> <span class="muted">· đã trả ${fxm.filter(r=>r.paid).length}/${fxm.length}</span></div>`+
    `<div class="fxstack">${fxG.filter(g=>g.v>0).map(g=>`<i style="width:${g.v/(fxT||1)*100}%;background:${g.c}" title="${g.l}: ${money(g.v)}"></i>`).join("")}</div>`+
    `<div class="fxleg">${fxG.filter(g=>g.v>0).map(g=>`<div><i style="background:${g.c}"></i>${g.l}<b>${money(g.v)}</b></div>`).join("")}</div>`
    :`<span class="muted">${mLabel(mk)} chưa có khoản cố định.</span>`;
  // chi theo thẻ: chỉ 1 dòng gọn (ô đầy đủ ở Thu & Chi, J chọn 9/12): tổng + 2 thẻ xài nhiều nhất, bấm → Thu & Chi
  {const b=$("#homeCards"),cs=cardSpend(mk),has=cs.rows.some(r=>r.key);b.classList.toggle("hidden",!has);
   if(has){const top=cs.rows.filter(r=>r.key).sort((a,c)=>c.v-a.v).slice(0,2);
     b.innerHTML=`<span class="hl">💳 Chi theo thẻ</span><b class="cbtot">${money(cs.tot)}</b><span class="cbtop2">${top.map(r=>`<span style="--cc:${r.col}"><i class="ccdot"></i>${esc(r.name)} ${money(r.v)}</span>`).join("")}</span><span class="go">›</span>`;
     b.onclick=()=>openCardSpend(mk)}}
  $("#homeChartTitle").textContent="📊 Thu & chi · năm "+yr;
  $("#homeChart").innerHTML=barChart(mks,stats,mk);
  $("#homeDonutTitle").textContent="🍩 Thu & chi theo danh mục · "+mLabel(mk);
  $("#homeDonut").innerHTML=donut(mk,s.ebay+s.wage+s.thu);
  $("#homeYear").innerHTML=yearSummary(yr,mks,stats,mk);
  $("#homeBudgetTitle").textContent="🎯 Ngân sách · "+mLabel(mk);
  $("#homeBudget").innerHTML=budgetBars(mk)||emptyBox("Chưa đặt ngân sách","🎯","Đặt ngân sách","bud","Đặt mức chi cho từng danh mục, app báo khi gần chạm mức.").replace('class="emp"','class="emp sm"');
}
$("#homeYear").addEventListener("toggle",e=>{if(e.target.matches("details.ydet"))yrOpen=e.target.open},true);
$("#homeChart").addEventListener("click",e=>{const h=e.target.closest("[data-m]");if(h){homeM=h.dataset.m;renderHome()}});
$("#hmPrev").onclick=()=>{homeM=mShift(homeM,-1);renderHome()};
$("#hmNext").onclick=()=>{homeM=mShift(homeM,1);renderHome()};

// "Xem thêm" ở Tổng quan: nhớ mở/đóng trên máy này
{const d=$("#homeMore");if(d){try{d.open=localStorage.getItem("homeMore")==="1"}catch(e){}
 d.addEventListener("toggle",()=>{try{localStorage.setItem("homeMore",d.open?"1":"0")}catch(e){}})}}

;
/* ==== js/paycheck.js ==== */

/* ===== Check lương: kỳ 2 tuần, check nhận T5 của tuần sau khi kỳ kết thúc ===== */
const dayDiff=(a,b)=>Math.round((parseD(a)-parseD(b))/864e5);
const payStart=()=>/^\d{4}-\d{2}-\d{2}$/.test(S().payStart||"")?S().payStart:"2026-11-01";
const PAY_LAG=18; // ngày bắt đầu kỳ + 18 = thứ 5 sau khi kỳ 14 ngày kết thúc
function payPeriod(k){const st=addDays(payStart(),14*k);return {st,en:addDays(st,13),pay:addDays(st,PAY_LAG)}}
function periodSum(pp,calc){
  const ss=DB.shifts.filter(s=>s.date>=pp.st&&s.date<=pp.en),r=ss.reduce((a,s)=>addC(a,calc[s.id]),Z0());
  r.n=ss.filter(s=>!isLeave(s)).length;return r;
}
// kỳ có ngày nhận check rơi vào tuần chứa ref (hoặc null), và kỳ nhận check kế tiếp sau tuần đó
function checkFor(ref){
  const ws=weekStartOf(ref),we=addDays(ws,6),k0=Math.floor((dayDiff(ws,payStart())-PAY_LAG)/14);
  let cur=null,next=null;
  for(let k=k0-1;k<=k0+2;k++){const pp=payPeriod(k);if(pp.pay>=ws&&pp.pay<=we)cur=pp;else if(pp.pay>we&&!next)next=pp}
  return {cur,next};
}
const dmy=s=>{const d=parseD(s);return d.getDate()+"/"+(d.getMonth()+1)};
const dowl=s=>["CN","T2","T3","T4","T5","T6","T7"][parseD(s).getDay()];


;
/* ==== js/expenses.js ==== */

/* ===== Chi tiêu & Budget ===== */
let spM=mKey(new Date());
let spCard=null,cbOpen=null; // cbOpen: thẻ đang mở rộng trong ô Chi theo thẻ (xem xài vào gì) // lọc danh sách theo thẻ: null = tất cả, "" = không ghi thẻ, id thẻ
function expOf(mk){return DB.expenses.filter(e=>monthOf(e.date)===mk)}
/* Chi cố định: Cài đặt giữ 1 danh sách MẪU cố định (tên + nhóm) trong S().fixed, áp cho mọi tháng.
   Mỗi tháng chỉ lưu bản ghi type "co" khi có số tiền hoặc bấm Trả; id theo mẫu + tháng nên 2 máy không tạo trùng.
   Chưa ghi thì số tiền gợi ý = lần gần nhất trước đó (chữ mờ), bấm Trả là lấy số gợi ý.
   Trả thẻ tín dụng: type "the", chỉ để theo dõi, KHÔNG cộng vào chi (các món mua bằng thẻ đã ghi rồi, cộng nữa là trùng). */
const FIXED_CAT="📌 Cố định"; // giá trị cat đã lưu trong dữ liệu cũ, không hiện ra
const isChi=e=>e.type==="chi"||e.type==="co";
const fixedOf=mk=>DB.expenses.filter(e=>e.type==="co"&&monthOf(e.date)===mk).sort((a,b)=>(a.ord||0)-(b.ord||0));
/* 6 nhóm chi cố định, mỗi nhóm 1 màu (dùng ở Chi tiêu, Tổng quan, biểu đồ). Khoản cũ chưa có fxCat: đoán theo tên, không đoán được → Utilities */
const FXC=[["ins","Insurance","#3b82f6"],["sub","Subscription","#a855f7"],["rent","Rent/Mortgage","#f97316"],["car","Car Payment","#ec4899"],["util","Utilities","#06b6d4"],["loan","Loan/Credit","#a0785a"]];
const FXM=Object.fromEntries(FXC.map(([k,l,c])=>[k,{l,c}]));
const fxGuess=s=>{s=String(s||"").toLowerCase();return /insur|bảo hiểm|geico|allstate|progressive|state farm/.test(s)?"ins":/netflix|spotify|hulu|disney|youtube|prime|subscri|icloud|apple|gym|chatgpt|claude|adobe|xbox|playstation/.test(s)?"sub":/rent|mortgage|thuê|tiền nhà/.test(s)?"rent":/\bcar\b|xe|auto|toyota|honda|tesla/.test(s)?"car":/loan|credit|vay|nợ|student/.test(s)?"loan":"util"};
const fxCatOf=e=>FXM[e.fxCat]?e.fxCat:fxGuess(e.note);
// đã trả: bật/tắt bằng nút; khoản cũ chưa có cờ thì có số tiền = đã trả
const fxPaid=e=>e.paid!=null?!!e.paid:String(e.amount)!=="";
const fxLinked=(t,e)=>e.tplId===t.id||(!e.tplId&&e.note===t.name);
// danh sách mẫu; dữ liệu v1.6 (mỗi tháng 1 danh sách) chuyển 1 lần từ tháng gần nhất có khoản.
// id theo tên nên phone và máy tính tự chuyển ra cùng 1 mẫu, không bị đôi.
function fxTpl(){
  if(Array.isArray(S().fixed))return S().fixed;
  const cos=DB.expenses.filter(e=>e.type==="co"&&e.note),ms=[...new Set(cos.map(e=>monthOf(e.date)))].sort(),now=mKey(new Date());
  const src=ms.filter(m=>m<=now).pop()||ms[0],seen=new Set();
  S().fixed=(src?fixedOf(src):[]).filter(e=>e.note&&!seen.has(e.note)&&seen.add(e.note)).map(e=>({id:"n:"+e.note,name:e.note,fxCat:fxCatOf(e),from:monthOf(cos.filter(x=>x.note===e.note).map(x=>x.date).sort()[0])}));
  save();return S().fixed;
}
// số gợi ý: lần ghi gần nhất trước tháng mk
const fxSug=(t,mk)=>{const e=DB.expenses.filter(e=>e.type==="co"&&monthOf(e.date)<mk&&String(e.amount)!==""&&fxLinked(t,e)).sort((a,b)=>b.date.localeCompare(a.date))[0];return e?n(e.amount):""};
// 1 nguồn duy nhất cho Chi tiêu, Tổng quan và nhắc việc: mỗi mẫu 1 dòng (kèm bản ghi tháng đó nếu có) + khoản cũ không còn mẫu
function fxRows(mk){
  const recs=fixedOf(mk),used=new Set(),rows=[];
  fxTpl().forEach((t,i)=>{
    const e=recs.find(x=>!used.has(x)&&fxLinked(t,x));
    if(!e&&t.from&&mk<t.from)return; // tháng trước khi có khoản này
    if(e)used.add(e);
    rows.push({t,e,i,due:n(t.due)||0,name:t.name||"(chưa đặt tên)",cat:FXM[t.fxCat]?t.fxCat:fxGuess(t.name),amt:e?e.amount:"",paid:e?fxPaid(e):false,sug:e&&String(e.amount)!==""?"":fxSug(t,mk)});
  });
  for(const e of recs)if(!used.has(e))rows.push({t:null,e,i:999,due:0,name:e.note||"(chưa đặt tên)",cat:fxCatOf(e),amt:e.amount,paid:fxPaid(e),sug:""});
  const o=Object.fromEntries(FXC.map(([k],i)=>[k,i]));
  return rows.sort((a,b)=>o[a.cat]-o[b.cat]||a.i-b.i);
}
// bản ghi của 1 dòng trong tháng mk (tạo khi cần)
function fxRec(row,mk){
  if(row.e){const e=DB.expenses.find(x=>x.id===row.e.id);if(e)return e} // tìm lại: đồng bộ có thể đã thay object
  const t=row.t,id="co_"+t.id+"_"+mk;let e=DB.expenses.find(x=>x.id===id);
  if(!e){e={id,date:mk+"-01",type:"co",cat:FIXED_CAT,note:t.name,tplId:t.id,fxCat:row.cat,amount:"",paid:false,ord:row.i+1};DB.expenses.push(e)}
  return e;
}
/* ngày trả của chi cố định (Cài đặt → Chi cố định): chỉ để nhắc, như thẻ tín dụng */
const fxDueOf=(r,mk)=>mk+"-"+String(Math.min(Math.max(1,r.due),daysIn(mk))).padStart(2,"0");
function fxState(r,mk){
  if(r.paid)return ["paid","✓ Đã trả"];if(!r.due)return ["",""];
  const d=Math.round((parseD(fxDueOf(r,mk))-parseD(today()))/864e5),dt=fdate(fxDueOf(r,mk)+"T12:00:00");
  return d<0?["late",`Quá due ${-d} ngày`]:d<=3?["soon",d===0?"Due hôm nay":`Due ${dt} · còn ${d} ngày`]:["",`Due ${dt}`];
}
/* Chi tiêu: mỗi khoản 1 dòng: chấm màu nhóm · tên · số tiền (gợi ý mờ) · nút Trả. Thêm, đổi tên, đổi nhóm, xoá: Cài đặt → Chi cố định */
const foldOpen=new Set();
function foldCard(card,key){
  const rows=[...card.querySelectorAll("[data-fx],[data-cc]")];if(!rows.length)return;
  const all=rows.every(r=>r.matches(".paid")||r.querySelector('[aria-pressed="true"]'));
  const head=card.querySelector(".chd");if(!head)return;
  let body=card.querySelector(".cbody");
  if(!body){body=document.createElement("div");body.className="cbody";[...card.children].forEach(c=>{if(c!==head)body.appendChild(c)});card.appendChild(body)}
  const can=all||key==="fx";
  card.classList.toggle("foldable",can);card.classList.toggle("folded",can&&!foldOpen.has(key));
  head.onclick=can?e=>{if(e.target.closest("[data-fxall]"))return;foldOpen.has(key)?foldOpen.delete(key):foldOpen.add(key);card.classList.toggle("folded")}:null;
  const m=head.querySelector(".muted");if(m&&all&&!m.dataset.ok){m.dataset.ok=1;m.insertAdjacentHTML("beforeend",' <span class="okc">✓</span>')}
}
function renderFixed(){
  const rows=fxRows(spM),tot=rows.reduce((a,r)=>a+n(r.amt),0),paidN=rows.filter(r=>r.paid).length;
  $("#fxCard").innerHTML=`<div class="chd"><h3>📌 Chi cố định</h3><span class="muted">${rows.length?`Đã trả ${paidN}/${rows.length} · `:""}<b>${money(tot)}</b></span></div>`+
    (rows.length?`<div class="bar thin"><i style="width:${paidN/rows.length*100}%"></i></div>`+rows.map((r,k)=>`<div class="lrow fxrow${r.paid?" paid":""}" data-fx="${k}" style="--g:${FXM[r.cat].c}"><span class="fxN" title="${FXM[r.cat].l}"><i class="gdot"></i><span class="fxt"><span class="fxnm">${esc(r.name)}</span>${(()=>{const [st,lb]=fxState(r,spM);return lb&&!r.paid?`<small class="fxdue ${st}">${lb}</small>`:""})()}</span></span><input class="fxAmt" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(r.amt)}" placeholder="${r.sug!==""?n(r.sug).toFixed(2):"0.00"}" aria-label="Số tiền ${esc(r.name)}"><button type="button" class="pt${r.paid?" on":""}" data-fxpaid aria-pressed="${r.paid}">${r.paid?"Đã trả":"Trả"}</button></div>`).join("")
      :`<div class="emp1"><span class="muted">Chưa có khoản cố định (tiền nhà, điện nước…)</span><button type="button" class="btn" data-emp="fx">+ Thêm</button></div>`)+
    (rows.length?`<p class="hint">Số mờ là gợi ý theo tháng trước, bấm Trả là lấy số đó. Thêm, đổi tên, đổi nhóm ở <a href="#" id="fxGo">Cài đặt</a>.</p>`:`<a href="#" id="fxGo" class="hidden"></a>`);
  $$("#fxCard [data-fx]").forEach(el=>{
    const row=rows[+el.dataset.fx],inp=el.querySelector(".fxAmt");
    inp.oninput=inp.onchange=ev=>{const v=ev.target.value,e=fxRec(row,spM);e.amount=v===""?"":n(v);save();if(ev.type==="change")renderSpend()};
    // theo đúng nút đang thấy (không lật 2 lần khi ô số vừa lưu xong); chưa nhập số thì lấy số gợi ý
    el.querySelector("[data-fxpaid]").onclick=b=>{const e=fxRec(row,spM),pay=b.currentTarget.getAttribute("aria-pressed")!=="true";
      if(pay&&String(e.amount)==="")e.amount=inp.value!==""?n(inp.value):row.sug;
      e.paid=pay;save();renderSpend()};
  });
  $("#fxGo").onclick=e=>{e.preventDefault();showMod("set");$("#fxSet").scrollIntoView({block:"start"})};
}
// Cài đặt → Chi cố định: danh sách mẫu (tên + nhóm), dùng cho mọi tháng
function renderFixedSet(){
  const ts=fxTpl(),sel=k=>`<select class="fxCatSel" aria-label="Nhóm">${FXC.map(([v,l])=>`<option value="${v}"${v===k?" selected":""}>${l}</option>`).join("")}</select>`;
  $("#fxSetList").innerHTML=ts.map(t=>{const k=FXM[t.fxCat]?t.fxCat:"util";return `<div class="lrow fxsrow" data-fxs="${esc(t.id)}" style="--g:${FXM[k].c}"><i class="gdot"></i><input class="fxName" value="${esc(t.name||"")}" placeholder="Tên (vd. Rent)" aria-label="Tên khoản">${sel(k)}<button type="button" class="mini" data-fxdel title="Xoá khoản" aria-label="Xoá khoản">✕</button><div class="fxsdue"><label>Ngày trả<input class="fxDue" type="number" min="1" max="31" inputmode="numeric" value="${esc(t.due||"")}" placeholder="1–31"></label><span class="muted">ngày trong tháng, để nhắc</span></div></div>`}).join("")||`<p class="muted" style="margin:6px 0">Chưa có khoản nào.</p>`;
  $$("#fxSetList [data-fxs]").forEach(r=>{
    const id=r.dataset.fxs,t=()=>fxTpl().find(x=>x.id===id)||{};
    // đổi tên: gắn các tháng đã ghi theo tên cũ vào mẫu trước, để không rời khỏi mẫu
    r.querySelector(".fxName").oninput=r.querySelector(".fxName").onchange=ev=>{const x=t();for(const e of DB.expenses)if(e.type==="co"&&!e.tplId&&e.note===x.name)e.tplId=x.id;x.name=ev.target.value.trim();for(const e of DB.expenses)if(e.type==="co"&&e.tplId===x.id)e.note=x.name;save()};
    r.querySelector(".fxCatSel").onchange=ev=>{const x=t(),k=ev.target.value;for(const e of DB.expenses)if(e.type==="co"&&fxLinked(x,e))e.fxCat=k;x.fxCat=k;r.style.setProperty("--g",FXM[k].c);save()};
    const dI=r.querySelector(".fxDue");
    dI.oninput=dI.onchange=ev=>{const x=t(),v=dI.value.trim();x.due=v?Math.min(31,Math.max(1,Math.round(n(v))||1)):"";if(ev.type==="change")dI.value=x.due;save()};
    r.querySelector("[data-fxdel]").onclick=async()=>{const x=t();if(await ask(`Xoá “${x.name||"khoản này"}” khỏi chi cố định?\n(Các tháng đã trả vẫn giữ.)`)){
      const now=mKey(new Date());DB.expenses=DB.expenses.filter(e=>!(e.type==="co"&&fxLinked(x,e)&&monthOf(e.date)>=now&&!fxPaid(e)));
      S().fixed=fxTpl().filter(y=>y.id!==id);save();renderFixedSet()}};
  });
}
$("#fxsAdd").onclick=()=>{fxTpl().push({id:uid(),name:"",fxCat:"util",from:mKey(new Date())});save();renderFixedSet();const r=$$("#fxSetList .fxName");r[r.length-1].focus()};
const cards=()=>Array.isArray(S().cards)?S().cards:(S().cards=[]);
/* Thẻ dùng để chi (v1.9.85): cùng danh sách Cài đặt → Thẻ. kind "debit" = thẻ debit: không nhắc due, không có ô Trả thẻ.
   Mỗi khoản chi có thể có card = id thẻ; khoản cũ không có card vẫn chạy như cũ ("Không ghi thẻ"). */
const isDebit=c=>!!c&&c.kind==="debit";
const ccCards=()=>cardSort(cards().filter(c=>c.name&&!isDebit(c))); // chỉ thẻ tín dụng: nhắc due + ô Trả thẻ
// thẻ luôn hiện theo ABC (tên); thẻ chưa đặt tên xuống cuối
const cardSort=a=>[...a].sort((x,y)=>(!x.name-!y.name)||String(x.name||"").localeCompare(String(y.name||""),"vi",{sensitivity:"base",numeric:true}));
const useCards=()=>cardSort(cards().filter(c=>c.name)); // thẻ chọn được khi ghi chi
const CARDC=["#3b82f6","#f97316","#10b981","#a855f7","#ec4899","#06b6d4","#eab308","#ef4444"];
// màu cố định cho mỗi thẻ (lưu vào thẻ lần đầu), để đổi thứ tự thẻ không đổi màu
function cardColor(c){if(!c.color){const used=new Set(cards().map(x=>x.color).filter(Boolean));c.color=CARDC.find(x=>!used.has(x))||CARDC[Math.max(0,cards().indexOf(c))%CARDC.length];save()}return c.color}
const cardOf=e=>e&&e.card?cards().find(c=>c.id===e.card&&c.name)||null:null;
const cardLabel=c=>c.name+(c.last4?" ••"+c.last4:"");
/* thẻ mặc định (v1.9.90) = thẻ của khoản chi ghi gần nhất có chọn thẻ, lấy từ dữ liệu nên mọi máy giống nhau.
   "Gần nhất" = lúc ghi (id bắt đầu bằng giờ ghi, xem uid()), không phải ngày của khoản; id lạ thì dùng ngày. */
const exT=e=>{const m=/^[0-9a-z]{8}/.exec(String(e.id||""));const t=m?parseInt(m[0],36):NaN;return t>1.5e12&&t<4e12?t:(parseD(e.date)||new Date(0)).getTime()};
function lastCardId(){
  const ok=new Set(useCards().map(c=>c.id));let best=null,bt=-1;
  for(const e of DB.expenses){if(e.type!=="chi"||!e.card||!ok.has(e.card))continue;const t=exT(e);if(t>=bt){bt=t;best=e.card}}
  return best||"";
}
function setLastCard(){} // không còn lưu theo máy (v1.9.90)
/* Chi theo thẻ trong 1 tháng: chỉ khoản chi thường (chi cố định + trả thẻ không tính, tránh cộng trùng).
   Dùng chung cho ô "Chi theo thẻ" ở Thu & Chi và Tổng quan. Thẻ theo ABC, "Không ghi thẻ" cuối. */
function cardSpend(mk){
  const by=new Map(),cnt=new Map();let tot=0;
  for(const e of expOf(mk)){if(e.type!=="chi")continue;const c=cardOf(e),k=c?c.id:"",v=n(e.amount);by.set(k,(by.get(k)||0)+v);cnt.set(k,(cnt.get(k)||0)+1);tot+=v}
  const rows=useCards().filter(c=>by.get(c.id)>0).map(c=>({key:c.id,name:c.name,last4:c.last4,col:cardColor(c),v:by.get(c.id),n:cnt.get(c.id)}));
  if(by.get("")>0)rows.push({key:"",name:"Không ghi thẻ",col:"",v:by.get(""),n:cnt.get("")});
  return {rows,tot};
}
/* 1 thẻ xài vào gì trong tháng: theo danh mục + 3 nơi mua nhiều nhất (theo ghi chú) */
function cardDetail(mk,key){
  const es=expOf(mk).filter(e=>{if(e.type!=="chi")return false;const c=cardOf(e);return (c?c.id:"")===key}),tot=es.reduce((a,e)=>a+n(e.amount),0);
  const byC=new Map();for(const e of es){const k=e.cat||"Khác";byC.set(k,(byC.get(k)||0)+n(e.amount))}
  const byN=new Map();for(const e of es){const t=(e.note||"").trim();if(!t)continue;const k=unacc(t);const o=byN.get(k)||{t,v:0,n:0};o.v+=n(e.amount);o.n++;byN.set(k,o)}
  const cats=[...byC].sort((a,b)=>b[1]-a[1]),top=[...byN.values()].sort((a,b)=>b.v-a.v).slice(0,3),pc=v=>tot?Math.round(v/tot*100):0;
  return `<div class="cbdet"><div class="cbdh">Theo danh mục</div>${cats.map(([k,v])=>`<div class="cbdr"><span>${typeof catIc==="function"?catIc(k)+" ":""}${esc(k)}</span><b>${money(v)}</b><small>${pc(v)}%</small><span class="cbbar"><i style="width:${pc(v)}%"></i></span></div>`).join("")}`+
    (top.length?`<div class="cbdh">Nơi mua nhiều nhất</div><div class="cbtop">${top.map(o=>`<span>${esc(o.t)} <b>${money(o.v)}</b>${o.n>1?` <small>×${o.n}</small>`:""}</span>`).join("")}</div>`:"")+
    `<button type="button" class="btn cbgo" data-cbgo="${esc(key)}">Xem các khoản ›</button></div>`;
}
function cardSpendRows(cs,sel,mk,open){
  return cs.rows.map(r=>`<div class="cbitem${open===r.key?" open":""}"${r.col?` style="--cc:${r.col}"`:""}><button type="button" class="cbrow${sel===r.key||open===r.key?" on":""}${r.key?"":" none"}" data-cbk="${esc(r.key)}" aria-expanded="${open===r.key}"><span class="cbn"><i class="ccdot"></i><b>${esc(r.name)}</b>${r.last4?`<small class="mono">••${esc(r.last4)}</small>`:""}</span><span class="cbv"><b>${money(r.v)}</b><small>${r.n} khoản · ${cs.tot?Math.round(r.v/cs.tot*100):0}%</small></span><span class="cbbar"><i style="width:${cs.tot?r.v/cs.tot*100:0}%"></i></span></button>${open===r.key&&mk?cardDetail(mk,r.key):""}</div>`).join("");
}
// mở Thu & Chi ở ô Chi theo thẻ (từ dòng gọn ở Tổng quan)
function openCardSpend(mk){spM=mk;spCard=null;showMod("spend");setTimeout(()=>{const l=$("#cbCard");if(l)l.scrollIntoView({behavior:"smooth",block:"start"})},60)}
/* Chọn thẻ (v1.9.98, J: "drop down cho dễ chọn"): nút hiện thẻ đang chọn → bảng danh sách dòng to, đủ mọi thẻ, không phải cuộn ngang.
   Bảng gắn vào trong host (khung Ghi khoản hoặc hộp Sửa) để nằm trên cùng lớp với host. */
function cardBtnHtml(id,attr){
  const c=id?useCards().find(x=>x.id===id):null;
  return `<button type="button" class="cpk-btn${c?"":" none"}" ${attr}${c?` style="--cc:${cardColor(c)}"`:""}><span class="cpk-ic">💳</span>${c?`<i class="ccdot"></i><b>${esc(c.name)}</b>${c.last4?`<small class="mono">••${esc(c.last4)}</small>`:""}`:`<b>Không ghi thẻ</b>`}<span class="cpk-chev">▾</span></button>`;
}
function openCardPick(host,cur,onPick){
  closeCardPick();
  const cs=useCards(),row=(id,inner,st)=>`<button type="button" class="cpk-row${(cur||"")===id?" on":""}" data-cpk="${esc(id)}"${st?` style="${st}"`:""}>${inner}<span class="cpk-ok">${(cur||"")===id?"✓":""}</span></button>`;
  host.insertAdjacentHTML("beforeend",`<div class="cpk" id="cardPick"><div class="cpk-bd" data-cpkx></div><div class="cpk-p" role="listbox" aria-label="Chọn thẻ">
    <div class="cpk-h"><b>Chọn thẻ</b><button type="button" class="cpk-x" data-cpkx aria-label="Đóng">✕</button></div>
    <div class="cpk-l">${cs.map(c=>row(c.id,`<i class="ccdot"></i><span class="cpk-n"><b>${esc(c.name)}</b>${c.last4?`<small class="mono">••${esc(c.last4)}</small>`:""}</span>${isDebit(c)?`<em class="cpk-t">Debit</em>`:""}`,`--cc:${cardColor(c)}`)).join("")}
    ${row("",`<i class="ccdot"></i><span class="cpk-n"><b>Không ghi thẻ</b></span>`)}</div></div></div>`);
  const el=$("#cardPick");
  el.onclick=e=>{e.stopPropagation();const r=e.target.closest("[data-cpk]");if(r){closeCardPick();onPick(r.dataset.cpk);return}if(e.target.closest("[data-cpkx]"))closeCardPick()};
  const on=el.querySelector(".cpk-row.on");if(on)on.scrollIntoView({block:"nearest"});
}
function closeCardPick(){const el=$("#cardPick");if(el)el.remove()}
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("#cardPick")){e.preventDefault();e.stopPropagation();closeCardPick()}},true);
function paintExCard(){const f=$("#exForm"),b=$("#exCardBtn");if(!b)return;b.outerHTML=cardBtnHtml(f.card.value,'id="exCardBtn"');
  $("#exCardBtn").onclick=()=>openCardPick($("#exDlg"),f.card.value,id=>{if(id&&![...f.card.options].some(o=>o.value===id))fillCardSel(f.card,id);f.card.value=id;paintExCard()})}
function fillCardSel(sel,val){
  const cs=useCards();sel.innerHTML=`<option value="">Không ghi thẻ</option>`+cs.map(c=>`<option value="${esc(c.id)}">${esc(cardLabel(c))}</option>`).join("");
  if(val&&!cs.some(c=>c.id===val))sel.insertAdjacentHTML("beforeend",`<option value="${esc(val)}">(thẻ đã xoá)</option>`);
  sel.value=val||"";
}
const daysIn=mk=>{const [y,m]=mk.split("-").map(Number);return new Date(y,m,0).getDate()};
// thông tin thẻ (tên, 4 số cuối, due) chỉ sửa trong Cài đặt; Chi tiêu chỉ ghi nhận đã trả
const dueDay=c=>n(c.due)||1;
const dueOf=(c,mk)=>mk+"-"+String(Math.min(Math.max(1,dueDay(c,mk)),daysIn(mk))).padStart(2,"0");
const cardPay=(c,mk)=>DB.expenses.find(e=>e.type==="the"&&e.cardId===c.id&&e.month===mk);
// trạng thái 1 thẻ trong 1 tháng: đã trả / quá hạn / sắp due (≤3 ngày) / chưa tới
function cardState(c,mk){
  const p=cardPay(c,mk);if(p&&p.paid)return ["paid","✓ Đã trả"];
  const d=Math.round((parseD(dueOf(c,mk))-parseD(today()))/864e5);
  return d<0?["late",`Quá due ${-d} ngày`]:d<=3?["soon",d===0?"Due hôm nay":`Còn ${d} ngày`]:["",`Còn ${d} ngày`];
}
function renderCards(){
  const cs=ccCards();
  const paidN=cs.filter(c=>(cardPay(c,spM)||{}).paid).length;
  $("#ccCard").innerHTML=`<div class="chd"><h3>🏦 Trả thẻ tín dụng</h3>${cs.length?`<span class="muted">Đã trả ${paidN}/${cs.length}</span>`:""}</div>`+
    // xếp theo ABC như mọi chỗ khác (J muốn v1.9.88)
    (cs.length?cardSort(cs).map(c=>({c,p:cardPay(c,spM)||{}})).map(({c,p})=>{const [st,lb]=cardState(c,spM),due=dueOf(c,spM);
      // nút "Đã trả / Chưa trả" bật tắt được; điền số tiền cũng tự thành đã trả
      return `<div class="ccrow ${st}" data-cc="${esc(c.id)}" style="--cc:${cardColor(c)}"><div class="ccchk"><span><i class="ccdot"></i><b>${esc(c.name)}</b>${c.last4?` <span class="mono muted">••${esc(c.last4)}</span>`:""}<br>`+
        (p.paid?`<span class="ccpaid">Đã trả${p.date?` · ${fdate(p.date+"T12:00:00")}`:""}</span>`
          :`<span class="ccdue">Due ${fdate(due+"T12:00:00")} · ${lb}</span>`)+`</span></div>`+
        `<input class="ccAmt" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(p.amount==null?"":p.amount)}" placeholder="Số tiền" aria-label="Số tiền trả ${esc(c.name)}">`+
        `<button type="button" class="pt${p.paid?" on":""}" data-ccpaid aria-pressed="${!!p.paid}">${p.paid?"Đã trả":"Trả"}</button></div>`}).join("")
      +`<p class="hint">Chỉ nhắc ngày Due, không tính vào chi/thu. Sửa tên, 4 số cuối, due ở <a href="#" id="ccGo">Cài đặt</a>.</p>`
      :`<div class="emp1"><span class="muted">Chưa có thẻ tín dụng để nhắc Due</span><button type="button" class="btn" data-emp="cc">+ Thêm</button></div>`);
  if($("#ccGo"))$("#ccGo").onclick=e=>{e.preventDefault();showMod("set");$("#cardSet").scrollIntoView({block:"start"})};
  $$("#ccCard [data-cc]").forEach(r=>{
    const c=cs.find(x=>x.id===r.dataset.cc);
    const rec=()=>{let p=cardPay(c,spM);if(!p){p={id:"the_"+c.id+"_"+spM,type:"the",cardId:c.id,month:spM,note:c.name,cat:"💳 Trả thẻ",paid:false,amount:"",date:""};DB.expenses.push(p)}return p};
    // ô số tiền (chỉ để xem, không cộng vào chi); rời ô với số > 0 thì tự thành đã trả
    const inp=r.querySelector(".ccAmt");
    inp.oninput=inp.onchange=ev=>{const v=ev.target.value,p=rec();p.amount=v===""?"":n(v);p.note=c.name;if(ev.type==="change"){if(n(v)>0&&!p.paid){p.paid=true;p.date=p.date||today()}save();renderSpend()}else save()};
    // bấm lại để về chưa trả (giữ số tiền đã nhập)
    r.querySelector("[data-ccpaid]").onclick=b=>{const p=rec();p.paid=b.currentTarget.getAttribute("aria-pressed")!=="true"; /* theo nút đang thấy, không lật 2 lần khi ô số vừa tự đánh dấu đã trả */p.note=c.name;p.date=p.paid?(p.date||today()):"";save();renderSpend()};
  });
}
// Cài đặt → thẻ tín dụng
function renderCardSet(){
  cards().forEach(cardColor); // gán màu theo thứ tự cũ trước khi xếp, để màu không đổi
  $("#ccList").innerHTML=cardSort(cards()).map(c=>`<div class="ccset${isDebit(c)?" debit":""}" data-ccs="${esc(c.id)}" style="--cc:${cardColor(c)}"><label><span><i class="ccdot"></i>Tên thẻ</span><input data-k="name" value="${esc(c.name||"")}" placeholder="vd. Chase Freedom"></label><label>Loại<select data-k="kind"><option value="">Credit</option><option value="debit"${isDebit(c)?" selected":""}>Debit</option></select></label><label>4 số cuối<input data-k="last4" value="${esc(c.last4||"")}" inputmode="numeric" maxlength="4" placeholder="tuỳ chọn"></label><label class="ccdueL">Due ngày<input data-k="due" type="number" min="1" max="31" value="${esc(c.due||"")}" placeholder="1–31"></label><label>Ghi chú<input data-k="note" value="${esc(c.note||"")}" placeholder="vd. autopay"></label><button type="button" class="btn danger" data-ccdel title="Xoá thẻ">✕</button></div>`).join("")||`<p class="muted">Chưa có thẻ nào.</p>`;
  $$("#ccList [data-ccs]").forEach(r=>{
    const id=r.dataset.ccs;
    // tìm lại thẻ mỗi lần lưu: đồng bộ cloud có thể đã thay cả object cài đặt, sửa vào object cũ là mất
    const live=()=>{let c=cards().find(x=>x.id===id);if(!c){c={id,name:"",last4:"",due:"",note:""};cards().push(c)}return c};
    const val=(i,done)=>{let v=i.value.trim();if(i.dataset.k==="last4")v=v.replace(/\D/g,"").slice(-4);if(i.dataset.k==="due")v=v?Math.min(31,Math.max(1,Math.round(n(v))||1)):"";if(done)i.value=v;return v};
    // lưu ngay khi gõ (phone có thể đóng app mà không rời ô), rời ô thì làm gọn số
    r.querySelectorAll("input[data-k]").forEach(i=>{i.oninput=()=>{live()[i.dataset.k]=val(i);save()};i.onchange=()=>{live()[i.dataset.k]=val(i,true);save()}});
    // loại thẻ: debit thì ẩn ô due, không nhắc trả
    r.querySelector("select[data-k=kind]").onchange=ev=>{const c=live();if(ev.target.value==="debit")c.kind="debit";else delete c.kind;r.classList.toggle("debit",c.kind==="debit");save()};
    r.querySelector("[data-ccdel]").onclick=async()=>{const c=live();if(await ask(`Xoá thẻ “${c.name||"(chưa đặt tên)"}”?\nCác lần đã trả vẫn giữ trong dữ liệu.`)){S().cards=cards().filter(x=>x.id!==id);save();renderCardSet()}};
  });
}
$("#ccAdd").onclick=()=>{cards().push({id:uid(),name:"",last4:"",due:"",note:""});save();renderCardSet();const r=$$("#ccList [data-k=name]");r[r.length-1].focus()};
function budgetBars(mk){
  const spent={};for(const e of expOf(mk))if(e.type==="chi")spent[e.cat]=(spent[e.cat]||0)+n(e.amount);
  const rows=Object.keys(DB.budgets).filter(c=>n(DB.budgets[c])>0);
  const others=Object.keys(spent).filter(c=>!(n(DB.budgets[c])>0));
  let h="";
  for(const c of rows){
    const lim=n(DB.budgets[c]),sp=spent[c]||0,p=Math.min(100,sp/lim*100);
    const cm=mKey(new Date()),dim=new Date(+mk.slice(0,4),+mk.slice(5),0).getDate(),dn=new Date().getDate(),left=dim-dn+1,pace=mk===cm&&sp<=lim&&p>dn/dim*100+15;
    h+=`<div class="row" style="justify-content:space-between"><span>${esc(c)}</span><span class="${sp>lim?"neg":""}">${money(sp)} / ${money(lim)} <span class="muted">(còn ${money(lim-sp)})</span></span></div><div class="bar ${sp>lim?"over":p>85||pace?"warn":""}"><i style="width:${p}%"></i></div>${mk===cm&&sp<lim?`<div class="perday ${pace?"warn":""}">≈ ${money((lim-sp)/left)}/ngày · ${left} ngày còn lại${pace?" · đang chi nhanh hơn dự kiến":""}</div>`:""}`;
  }
  if(others.length)h+=`<div class="muted" style="font-size:13px">Chưa đặt hạn mức: ${others.map(c=>`${esc(c)} ${money(spent[c])}`).join(" · ")}</div>`;
  return h;
}
function fillCats(sel,val){
  sel.innerHTML=DB.cats.map(c=>`<option>${esc(c)}</option>`).join("");
  if(val&&!DB.cats.includes(val))sel.insertAdjacentHTML("beforeend",`<option>${esc(val)}</option>`);
  if(val)sel.value=val;
}
// "Hôm nay · 9/12", "Hôm qua · 8/12", "Thứ Hai · 7/12" (năm khác thì thêm năm)
const DOWF=["Chủ nhật","Thứ Hai","Thứ Ba","Thứ Tư","Thứ Năm","Thứ Sáu","Thứ Bảy"];
function dayLbl(d){
  const x=parseD(d);if(!x)return esc(d);const t=today(),y=new Date(parseD(t));y.setDate(y.getDate()-1);
  const dm=`${x.getDate()}/${x.getMonth()+1}${x.getFullYear()!==new Date().getFullYear()?"/"+x.getFullYear():""}`;
  const yd=`${y.getFullYear()}-${String(y.getMonth()+1).padStart(2,"0")}-${String(y.getDate()).padStart(2,"0")}`;
  return `${d===t?"Hôm nay":d===yd?"Hôm qua":DOWF[x.getDay()]} · ${dm}`;
}
function renderSpend(){
  if(holdWhileTyping("spend",$("#mod-spend"),renderSpend))return;
  $("#spMonth").textContent=mLabel(spM);
  const all=expOf(spM),list=all.filter(e=>e.type==="chi"||e.type==="thu"); // cố định + trả thẻ hiện ở 2 ô riêng
  const ms=monthStats(spM,calcShifts()),chi=all.filter(isChi).reduce((a,e)=>a+n(e.amount),0),thu=ms.ebay+ms.wage+list.filter(e=>e.type==="thu").reduce((a,e)=>a+n(e.amount),0);
  renderFixed();renderCards();foldCard($("#fxCard"),"fx");foldCard($("#ccCard"),"cc");
  const lim=Object.values(DB.budgets).reduce((a,v)=>a+n(v),0);
  const budSpent=Object.keys(DB.budgets).filter(c=>n(DB.budgets[c])>0).reduce((a,c)=>a+list.filter(e=>e.type==="chi"&&e.cat===c).reduce((x,e)=>x+n(e.amount),0),0);
  // v1.9.94: 1 số lớn "Còn lại" (thu − chi) + 1 dòng Thu/Chi + ngân sách, giống Tổng quan
  {const net=thu-chi,pct=thu>0?chi/thu*100:0;
   $("#spSum").innerHTML=`<div class="lb">Còn lại</div><div class="kv ${net>=0?"pos":"neg"}">${money(net)}</div>`+
     (thu>0?`<div class="bar ${pct>100?"over":pct>85?"warn":"go"}" title="Đã chi so với thu"><i style="width:${Math.min(100,pct)}%"></i></div>`:"")+
     `<div class="sub" title="Thu gồm lương &amp; eBay">Thu <b>${money(thu)}</b> · Chi <b>${money(chi)}</b>${lim>0?`<br>Ngân sách còn <b class="${lim-budSpent>=0?"pos":"neg"}">${money(lim-budSpent)}</b>`:""}</div>`}
  // tiền chuyển vào đầu tư tháng này (góp Roth + nạp vào tài khoản đầu tư), chỉ để xem, KHÔNG tính là chi
  {const iv=(DB.meta&&DB.meta.inv&&Array.isArray(DB.meta.inv.tx))?DB.meta.inv.tx:[],ti=iv.filter(t=>t&&!t.sum&&!t.from&&(t.type==="contrib"||t.type==="dep")&&monthOf(t.date)===spM).reduce((a,t)=>a+n(t.amt),0);
   if(ti>0)$("#spSum").insertAdjacentHTML("beforeend",`<div class="sub spinv">Chuyển vào đầu tư <b>${money(ti)}</b> · không tính là chi · còn <b>${money(thu-chi-ti)}</b></div>`)}
  // bảng tóm tắt theo danh mục (gập trong thẻ tổng). Trả thẻ không tính; chi cố định gộp 1 dòng
  {
    const by={},cnt={},inc={};let top=0;
    for(const e of all){
      if(isChi(e)){const k=e.type==="co"?"📌 Chi cố định":e.cat||"Khác";by[k]=(by[k]||0)+n(e.amount);cnt[k]=(cnt[k]||0)+1}
      else if(e.type==="thu"){const k=e.cat||"Khác";inc[k]=(inc[k]||0)+n(e.amount)}
    }
    const rows=Object.entries(by).filter(r=>r[1]>0).sort((a,b)=>b[1]-a[1]);top=rows.reduce((a,r)=>a+r[1],0);
    const tr=([k,v])=>`<div class="spcr"><span class="k">${esc(k)}</span><span class="c">${cnt[k]} khoản</span><span class="p">${top?Math.round(v/top*100):0}%</span><b class="a">${money(v)}</b><span class="bar thin"><i style="width:${top?v/top*100:0}%"></i></span></div>`;
    const irows=[...(ms.wage>0?[[`💵 Lương${ms.wageEst?" (ước tính)":""}`,ms.wage]]:[]),...(ms.ebay>0?[["📦 Lãi eBay",ms.ebay]]:[]),...Object.entries(inc).filter(r=>r[1]>0).sort((a,b)=>b[1]-a[1])];
    $("#spCatBody").innerHTML=(rows.length?`<div class="spch">Chi</div>${rows.map(tr).join("")}<div class="spcr tot"><span class="k">Tổng chi</span><b class="a neg">${money(top)}</b></div>`:`<p class="muted" style="margin:6px 0">Tháng này chưa có khoản chi.</p>`)+
      (irows.length?`<div class="spch">Thu</div>${irows.map(([k,v])=>`<div class="spcr"><span class="k">${esc(k)}</span><b class="a pos">${money(v)}</b></div>`).join("")}<div class="spcr tot"><span class="k">Tổng thu</span><b class="a pos">${money(irows.reduce((a,r)=>a+r[1],0))}</b></div>`:"");
  }
  const f=$("#spForm");
  if(!f.date.value)f.date.value=today();
  fillCats(f.cat,f.cat.value);
  $("#spBars").innerHTML=budgetBars(spM)||`<p class="muted" style="margin:0">Chưa đặt ngân sách. Bấm “Chỉnh ngân sách” để đặt mức chi mỗi danh mục.</p>`;
  // ô "Chi theo thẻ" (nổi bật, dưới ô Ghi khoản mới) + lọc danh sách theo thẻ
  const chiL=list.filter(e=>e.type==="chi"),cs=cardSpend(spM);
  if(spCard!==null&&!cs.rows.some(r=>r.key===spCard))spCard=null;
  if(cbOpen!==null&&!cs.rows.some(r=>r.key===cbOpen))cbOpen=null;
  {const b=$("#cbCard"),has=useCards().length||cs.rows.some(r=>r.key);b.classList.toggle("hidden",!has);
   if(has)b.innerHTML=`<div class="chd"><h3>💳 Chi theo thẻ</h3><span class="muted">${mLabel(spM)} · <b>${money(cs.tot)}</b></span></div>`+
     (cs.rows.length?`<div class="cblist">${cardSpendRows(cs,spCard,spM,cbOpen)}</div><p class="hint">Bấm 1 thẻ để xem xài vào gì. Không tính chi cố định và tiền trả thẻ.</p>`
       :`<p class="muted" style="margin:4px 0 0">Tháng này chưa có khoản chi.</p>`)}
  const shown=spCard===null?list:chiL.filter(e=>{const c=cardOf(e);return (c?c.id:"")===spCard});
  const fr=spCard!==null&&cs.rows.find(r=>r.key===spCard);
  const cbar=fr?`<div class="spfilt"${fr.col?` style="--cc:${fr.col}"`:""}><span><i class="ccdot"></i>Đang xem: <b>${esc(fr.name)}</b> · ${money(fr.v)}</span><button type="button" class="btn" data-spc="*">Bỏ lọc ✕</button></div>`:"";
  const byDay={};for(const e of shown)(byDay[e.date]??=[]).push(e);
  const days=Object.keys(byDay).sort().reverse();
  const ctag=e=>{const c=e.type==="chi"&&cardOf(e);return c?`<span class="exc" style="--cc:${cardColor(c)}"><i class="ccdot"></i>${esc(c.name)}</span>`:""};
  const ic=c=>typeof catIc==="function"?catIc(c||""):"🏷️";
  const exRow=e=>{const nt=(e.note||"").trim(),cat=e.cat||"Khác",sub=[nt?esc(cat):"",ctag(e)].filter(Boolean).join('<i class="exsep">·</i>');
    return `<div class="exrow${e.type==="thu"?" thu":""}" data-ex="${e.id}"><span class="exic" aria-hidden="true">${ic(cat)}</span><span class="exm"><b>${esc(nt||cat)}</b>${sub?`<small>${sub}</small>`:""}</span><span class="a ${e.type==="thu"?"pos":""}">${e.type==="thu"?"+":"-"}${money(n(e.amount))}</span></div>`};
  $("#spList").innerHTML=cbar+(days.length?days.map(d=>{
    const arr=byDay[d],dt=arr.filter(e=>e.type==="chi").reduce((a,e)=>a+n(e.amount),0);
    return `<div class="daygrp"><span>${dayLbl(d)}</span><span>${dt?"chi "+money(dt):""}</span></div>`+arr.map(exRow).join("");
  }).join(""):spCard!==null?`<p class="muted" style="padding:14px 20px;margin:0">Không có khoản chi nào với thẻ này.</p>`:emptyBox("Tháng này chưa có khoản nào","🧾","+ Ghi khoản đầu tiên","spend","Ghi chi tiêu hoặc tiền thu để biết cuối tháng còn lại bao nhiêu."));
  $$("#spList [data-ex]").forEach(r=>r.onclick=()=>openExpense(r.dataset.ex));
  $$("#spList [data-spc]").forEach(b=>b.onclick=()=>{spCard=null;renderSpend()});
  // bấm thẻ: mở/thu gọn phần "xài vào gì"; nút Xem các khoản: lọc danh sách bên dưới
  $$("#cbCard [data-cbk]").forEach(b=>b.onclick=()=>{const k=b.dataset.cbk;cbOpen=cbOpen===k?null:k;renderSpend()});
  $$("#cbCard [data-cbgo]").forEach(b=>b.onclick=()=>{spCard=b.dataset.cbgo;renderSpend();$("#spList").scrollIntoView({behavior:"smooth",block:"start"})});
}
$("#spPrev").onclick=()=>{spM=mShift(spM,-1);spCard=null;cbOpen=null;renderSpend()};
$("#spNext").onclick=()=>{spM=mShift(spM,1);spCard=null;cbOpen=null;renderSpend()};
$("#spForm").onsubmit=e=>{
  e.preventDefault();const f=e.target;
  DB.expenses.push({id:uid(),date:f.date.value||today(),type:f.type.value,amount:n(f.amount.value),cat:f.cat.value,note:f.note.value.trim(),...(f.type.value==="chi"&&lastCardId()?{card:lastCardId()}:{})});
  save();spM=monthOf(f.date.value||today());f.amount.value="";f.note.value="";renderSpend();f.amount.focus();
};
let exCur=null;
function openExpense(id){
  exCur=DB.expenses.find(e=>e.id===id);if(!exCur)return;
  const f=$("#exForm");f.date.value=exCur.date;f.type.value=exCur.type;f.amount.value=exCur.amount;f.note.value=exCur.note||"";
  fillCats(f.cat,exCur.cat);fillCardSel(f.card,exCur.card);paintExCard();exCardVis();$("#exDlg").showModal();
}
$("#exForm").onsubmit=e=>{
  e.preventDefault();const f=e.target;
  exCur=DB.expenses.find(x=>x.id===exCur.id)||(DB.expenses.push(exCur),exCur); // đồng bộ có thể đã thay object lúc đang mở
  Object.assign(exCur,{date:f.date.value,type:f.type.value,amount:n(f.amount.value),cat:f.cat.value,note:f.note.value.trim()});
  if(f.type.value==="chi"&&f.card.value){if(exCur.card!==f.card.value){exCur.card=f.card.value;setLastCard(exCur.card)}}else delete exCur.card;
  save();$("#exDlg").close();renderSpend();
};
// ô Thẻ chỉ hiện với khoản Chi khi đã có thẻ (hoặc khoản này đã có thẻ)
$("#exDlg").addEventListener("close",closeCardPick);
function exCardVis(){const f=$("#exForm");f.card.closest("label").classList.toggle("hidden",f.type.value!=="chi"||(!useCards().length&&!f.card.value))}
$("#exForm").type.addEventListener("change",exCardVis);
$("#exDel").onclick=()=>{if(exCur){delUndo("expenses",exCur,"Đã xoá khoản chi",renderSpend);$("#exDlg").close()}};
// ngân sách
function bgRow(name,limit,locked){
  return `<div class="row" style="margin-bottom:8px" data-bgrow><input class="bgName" value="${esc(name)}" ${locked?"readonly":""} placeholder="Tên danh mục" style="flex:1"><input class="bgLim" type="number" min="0" step="1" value="${limit??""}" placeholder="$/tháng" style="width:110px"><button type="button" class="btn danger" data-bgdel>✕</button></div>`;
}
$("#spBudgetEdit").onclick=()=>{
  $("#bgList").innerHTML=DB.cats.map(c=>bgRow(c,DB.budgets[c]||"",true)).join("");
  bindBgDel();$("#bgDlg").showModal();
};
function bindBgDel(){$$("#bgList [data-bgdel]").forEach(b=>b.onclick=async()=>{
  const row=b.closest("[data-bgrow]"),name=row.querySelector(".bgName").value.trim();
  if(name&&DB.expenses.some(e=>e.cat===name)){await say(`Danh mục “${name}” đã có khoản chi nên không xoá được.`);return}
  row.remove();
})}
$("#bgAdd").onclick=()=>{$("#bgList").insertAdjacentHTML("beforeend",bgRow("","",false));bindBgDel();const r=$$("#bgList .bgName");r[r.length-1].focus()};
$("#bgForm").onsubmit=e=>{
  e.preventDefault();const cats=[],bud={};
  $$("#bgList [data-bgrow]").forEach(r=>{const nm=r.querySelector(".bgName").value.trim();if(!nm||cats.includes(nm))return;cats.push(nm);const l=n(r.querySelector(".bgLim").value);if(l>0)bud[nm]=l});
  DB.cats=cats;DB.budgets=bud;save();$("#bgDlg").close();renderSpend();
};

;
/* ==== js/hours.js ==== */

/* ===== Giờ đi làm ===== */
const hhmm=d=>String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
const weekStartOf=s=>{const d=parseD(s),diff=(d.getDay()-n(S().weekStart)+7)%7;return addDays(s,-diff)};
/* Ngày Holiday / PTO: kind "hol"/"pto", số giờ trong hrs (mặc định 8). Trả lương thường, không bao giờ thành tăng ca;
   mặc định cũng không cộng vào mốc tăng ca của giờ làm thật (Cài đặt → leaveOt để đổi) */
const isLeave=sh=>sh.kind==="hol"||sh.kind==="pto";
const LV={hol:"🎉 Holiday",pto:"🌴 PTO"};
function shiftHours(sh){
  if(isLeave(sh))return Math.max(0,n(sh.hrs));
  if(!sh.start||!sh.end)return 0;
  const [a,b]=sh.start.split(":").map(Number),[c,d]=sh.end.split(":").map(Number);
  let m=(c*60+d)-(a*60+b);if(m<0)m+=1440;m-=n(sh.brk);return Math.max(0,m)/60;
}
let csKey="",csVal=null; // v1.9.93: Tổng quan gọi nhiều lần mỗi lần vẽ; khoá = toàn bộ ca + cài đặt liên quan nên sửa gì cũng tính lại
function calcShifts(){
  const key=JSON.stringify([DB.shifts,S().otAfter,S().wage,S().otMult,S().leaveOt,S().weekStart]);
  if(key===csKey&&csVal)return csVal;
  const res=calcShifts0();csKey=key;csVal=res;return res;
}
function calcShifts0(){
  const res={},byWeek={},lim=n(S().otAfter),w=n(S().wage),mult=n(S().otMult)||1.5;
  for(const sh of DB.shifts)(byWeek[weekStartOf(sh.date)]??=[]).push(sh);
  for(const wk in byWeek){
    const arr=byWeek[wk].slice().sort((a,b)=>(a.date+(a.start||"")).localeCompare(b.date+(b.start||"")));let cum=0;
    for(const sh of arr){
      const h=shiftHours(sh);
      // h: giờ làm thật (giờ nghỉ có lương để riêng ở hol/pto)
      if(isLeave(sh)){if(S().leaveOt)cum+=h;res[sh.id]={h:0,reg:0,ot:0,hol:sh.kind==="hol"?h:0,pto:sh.kind==="pto"?h:0,pay:h*w};continue}
      const reg=Math.max(0,Math.min(h,lim-cum)),ot=h-reg;cum+=h;res[sh.id]={h,reg,ot,hol:0,pto:0,pay:reg*w+ot*w*mult}}
  }
  return res;
}
const Z0=()=>({h:0,reg:0,ot:0,hol:0,pto:0,pay:0,n:0});
const addC=(a,c)=>{c=c||{};for(const k of ["h","reg","ot","hol","pto","pay"])a[k]+=c[k]||0;a.n++;return a};
const leaveTxt=c=>(c.hol?` + <b>${fh(c.hol)} giờ Holiday</b>`:"")+(c.pto?` + <b>${fh(c.pto)} giờ PTO</b>`:"");
const fh=h=>h.toFixed(2);
const lunch=()=>{const v=parseFloat(S().lunch);return isFinite(v)&&v>=0?v:30};
// thanh giờ tuần: xanh khi còn xa, vàng khi còn ≤5 giờ tới ngưỡng, đỏ khi tăng ca
const hrBarCls=(tot,lim)=>tot>lim?"over":tot>=lim-5?"warn":"go";
const dm=s=>{const d=parseD(s);return d.getDate()+"/"+(d.getMonth()+1)};
// trang Giờ làm theo tháng đang xem trên lịch (calM); OT vẫn tính theo tuần
function renderWork(){
  if(holdWhileTyping("work",$("#mod-work"),renderWork))return;
  const t=today();
  const calc=calcShifts(),mk=(typeof calM!=="undefined"&&calM)||monthOf(t),lim=n(S().otAfter)||40;
  const ms=DB.shifts.filter(s=>monthOf(s.date)===mk),m=ms.reduce((a,s)=>addC(a,calc[s.id]),Z0()),nw=ms.filter(s=>!isLeave(s)).length;
  // (v1.9.95) dòng "Tuần này" đã bỏ: trùng ô TUẦN NÀY trong lịch
  if(false){
    const w0=weekStartOf(t),w1=addDays(w0,6),w=DB.shifts.filter(s=>s.date>=w0&&s.date<=w1).reduce((a,s)=>addC(a,calc[s.id]),Z0());
    const toOt=w.h+(S().leaveOt?w.hol+w.pto:0),left=lim-toOt;
    $("#wkLine").innerHTML=`<span>Tuần này: <b>${fh(toOt).replace(/\.00$/,"")}</b> / ${lim} giờ</span><span class="bar ${hrBarCls(toOt,lim)}"><i style="width:${Math.min(100,toOt/lim*100)}%"></i></span><span class="${left>0?"":"neg"}">${left>0?`còn ${fh(left).replace(/\.00$/,"")}h tới OT`:`+${fh(w.ot)}h OT`}</span>`;
    $("#wkLine").style.display="";
  }
  // tổng kết giờ tháng: tách Regular / OT / PTO-Holiday, mỗi phần có giờ + tiền
  {const w=n(S().wage),mult=n(S().otMult)||1.5,lv=m.hol+m.pto,tot=m.h+lv,pc=x=>tot?(x/tot*100).toFixed(2)+"%":"0",
    col=(c,l,h,pay,sub)=>`<div class="ms-c ${c}${h>0?"":" zero"}"><span><i></i>${l}</span><b>${fh(h).replace(/\.00$/,"")}<small> giờ</small></b><em>${money(pay)}</em>${sub?`<small>${sub}</small>`:""}</div>`;
   $("#wkSum").innerHTML=`<div class="card msum"><div class="ms-h"><div><div class="lb">⏱ Giờ làm ${mLabel(mk).toLowerCase()}</div><div class="v">${fh(tot).replace(/\.00$/,"")} <span class="sub">giờ · ${nw} ca</span></div></div><div class="ms-p"><div class="lb">Tiền công</div><b>${money(m.pay)}</b><span class="sub">trước thuế</span></div></div>
    <div class="ms-bar">${m.reg?`<i class="brg" style="width:${pc(m.reg)}"></i>`:""}${m.ot?`<i class="bot" style="width:${pc(m.ot)}"></i>`:""}${m.hol?`<i class="bhl" style="width:${pc(m.hol)}"></i>`:""}${m.pto?`<i class="bpt" style="width:${pc(m.pto)}"></i>`:""}</div>
    <div class="ms-cols">${col("rg","Regular",m.reg,m.reg*w)}${col("ot","OT",m.ot,m.ot*w*mult,`×${mult}`)}${col("lv","PTO/Holiday",lv,lv*w,lv?[m.pto?`PTO ${fh(m.pto).replace(/\.00$/,"")}`:"",m.hol?`Holiday ${fh(m.hol).replace(/\.00$/,"")}`:""].filter(Boolean).join(" · "):"")}</div></div>`;}
  renderClock();
}
function renderClock(){
  const b=$("#clockBtn"),i=$("#clockInfo"),c=$("#clockCard");
  c.classList.toggle("on",!!DB.clock);$("#clockAtWrap").classList.toggle("hidden",!!DB.clock);
  if(DB.clock){
    const st=new Date(DB.clock.start),sec=Math.max(0,Math.floor((Date.now()-st)/1000));
    const hm=Math.floor(sec/3600)+":"+String(Math.floor(sec/60)%60).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");
    i.innerHTML=`<span class="st"><span class="dot"></span><b class="tm">${hm}</b></span><span class="since">${Date.now()<st?`chờ tới ${hhmm(st)}`:`vào ${hhmm(st)}`} · trừ nghỉ ${lunch()}′</span>`+
      (clockLate()?`<span class="cklate">⚠️ Quên Clock Out? Bấm Clock Out để nhập giờ ra thật</span>`:"");
    c.classList.toggle("late",clockLate());
    b.textContent="⏹ Clock Out";b.className="btn clockbtn stop";
  }else{
    i.innerHTML=`<span class="st"><span class="dot"></span>Chưa vào ca</span>`;c.classList.remove("late");
    b.textContent="▶ Clock In";b.className="btn clockbtn go";
  }
}
setInterval(()=>{if(DB.clock&&!$("#mod-work").classList.contains("hidden"))renderClock()},1000);
// mỗi ngày chỉ 1 ca làm: ca mới (Clock Out hoặc thêm tay) đè lên ca cũ cùng ngày; Holiday/PTO giữ nguyên
function putWork(v,cur){
  const same=DB.shifts.filter(s=>s.date===v.date&&!isLeave(s)&&s!==cur);
  const t=cur||same.shift(),rep=cur?same.length>0:!!t;
  if(t){Object.assign(t,v);delete t.hrs}else DB.shifts.push({id:uid(),note:"",...v});
  for(const s of same){const i=DB.shifts.indexOf(s);if(i>=0)DB.shifts.splice(i,1)}
  return rep;
}
$("#clockBtn").onclick=()=>{
  if(!DB.clock){
    // giờ vào lấy từ ô "Giờ vào" (mặc định 07:00) của hôm nay, không phải giờ bấm
    const [hh,mm]=($("#clockAt").value||"07:00").split(":").map(Number),st=new Date();st.setHours(hh,mm,0,0);
    DB.clock={start:st.getTime()};save();renderWork();return}
  if(clockLate()){const st=new Date(DB.clock.start),u=usualShift();
    openShift(null,ymd(st),"work");const f=$("#shForm");f.start.value=hhmm(st);f.end.value=u?u.end:"";f.brk.value=lunch();
    clockFix=true;$("#shTitle").textContent="Quên Clock Out? Nhập giờ ra";setTimeout(()=>f.end.focus(),50);return}
  const st=new Date(DB.clock.start),en=new Date(Math.max(Date.now(),DB.clock.start)); // Clock Out trước giờ vào thì không thành ca qua đêm
  const rep=putWork({date:ymd(st),kind:"work",start:hhmm(st),end:hhmm(en),brk:lunch()});
  DB.clock=null;save();calM=monthOf(ymd(st));renderWork();if(rep)toast("Đã thay ca cũ trong ngày bằng ca mới");
};
/* ===== v1.9.95 ===== */
// ca hay làm nhất (giờ vào / ra / nghỉ) trong 40 ca gần nhất; null khi chưa có ca
function usualShift(){
  const ws=DB.shifts.filter(s=>!isLeave(s)&&s.start&&s.end).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,40);
  if(!ws.length)return null;const cnt=new Map();let best=null,bn=0;
  for(const s of ws){const k=s.start+"|"+s.end+"|"+n(s.brk);const c=(cnt.get(k)||0)+1;cnt.set(k,c);if(c>bn){bn=c;best=s}}
  const h=shiftHours({...best,kind:"work"});return {start:best.start,end:best.end,brk:n(best.brk),hrs:h>0?h:8};
}
// thứ hay đi làm (6 tuần gần nhất, ≥2 lần); chưa có thì T2–T6
function workDays(){
  const t=today(),from=addDays(t,-42),c=[0,0,0,0,0,0,0];
  for(const s of DB.shifts)if(!isLeave(s)&&s.date>=from&&s.date<=t)c[parseD(s.date).getDay()]++;
  const d=c.map((x,i)=>x>=2?i:-1).filter(i=>i>=0);return new Set(d.length?d:[1,2,3,4,5]);
}
// ngày lễ liên bang Mỹ (rơi T7 thì nghỉ bù T6, CN thì nghỉ bù T2)
const holCache=new Map();
function usHolYear(y){
  if(holCache.has(y))return holCache.get(y);
  const p=(m,d)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  const nth=(m,dow,k)=>{const f=new Date(y,m-1,1).getDay();return p(m,1+(dow-f+7)%7+7*(k-1))};
  const lastMon=m=>{const L=new Date(y,m,0),d=L.getDate()-((L.getDay()-1+7)%7);return p(m,d)};
  const L=[[p(1,1),"New Year's Day","New Year"],[nth(1,1,3),"Martin Luther King Jr. Day","MLK"],[nth(2,1,3),"Presidents' Day","Presidents"],[lastMon(5),"Memorial Day","Memorial"],
    [p(6,19),"Juneteenth","Juneteenth"],[p(7,4),"Independence Day","July 4"],[nth(9,1,1),"Labor Day","Labor Day"],[nth(10,1,2),"Columbus Day","Columbus"],
    [p(11,11),"Veterans Day","Veterans"],[nth(11,4,4),"Thanksgiving","Thanksgiving"],[p(12,25),"Christmas","Christmas"]];
  const m=new Map();
  for(const [d,nm,sh] of L){m.set(d,{nm,sh});const w=parseD(d).getDay();if(w===6||w===0){const o=addDays(d,w===6?-1:1);if(!m.has(o))m.set(o,{nm:nm+" (nghỉ bù)",sh:"Nghỉ bù",obs:true})}}
  holCache.set(y,m);return m;
}
function holOn(ds){const y=+ds.slice(0,4);return usHolYear(y).get(ds)||usHolYear(y+1).get(ds)||null}
function nextHol(from,days){for(let k=0;k<=days;k++){const d=addDays(from,k),h=holOn(d);if(h&&!h.obs)return {d,...h,k}}return null}
// check chưa tới ngày nhận: ước tính nếu đi làm đủ các ngày còn lại trong kỳ (theo ca hay làm), không tính OT
function payProj(pp,calc,ratio){
  const t=today();if(pp.pay<=t)return null;
  const u=usualShift(),hrs=u?u.hrs:8,wd=workDays(),has=new Set(DB.shifts.map(s=>s.date));let add=0;
  for(let d=pp.st>t?pp.st:addDays(t,1);d<=pp.en;d=addDays(d,1))if(wd.has(parseD(d).getDay())&&!has.has(d))add+=hrs;
  if(!add)return null;
  return {v:(periodSum(pp,calc).pay+add*n(S().wage))*ratio,h:add};
}
const clockLate=()=>!!DB.clock&&Date.now()-DB.clock.start>12*36e5; // quên Clock Out
let clockFix=false;
let shCur=null;
function shKindUI(){
  const f=$("#shForm"),k=f.kind.value,lv=k==="hol"||k==="pto";
  $$("#shForm .kw").forEach(x=>x.classList.toggle("hidden",lv));$$("#shForm .kl").forEach(x=>x.classList.toggle("hidden",!lv));
  f.start.required=f.end.required=!lv;f.hrs.required=lv;
  f.note.placeholder=k==="hol"?"Tên ngày lễ (vd. Thanksgiving)":k==="pto"?"Lý do (tuỳ chọn)":"";
  $("#shTitle").textContent=(shCur?"Sửa ":"Thêm ")+(lv?LV[k]:"ca làm");
}
$$("#shForm [name=kind]").forEach(r=>r.onchange=shKindUI);
function openShift(id,date,kind){
  shCur=id?DB.shifts.find(s=>s.id===id):null;
  const u=!shCur&&(!kind||kind==="work")?usualShift():null;
  const f=$("#shForm"),s=shCur||{date:date||today(),start:u?u.start:"",end:u?u.end:"",brk:u?u.brk:lunch(),note:"",kind:kind||"work",hrs:8};
  f.date.value=s.date;f.start.value=s.start||"";f.end.value=s.end||"";f.brk.value=n(s.brk);f.note.value=s.note||"";
  f.kind.value=isLeave(s)?s.kind:"work";f.hrs.value=isLeave(s)?n(s.hrs):8;
  shKindUI();$("#shDel").style.display=shCur?"":"none";$("#shDlg").showModal();
}
$("#shForm").onsubmit=e=>{
  e.preventDefault();const f=e.target,k=f.kind.value;
  const v=k==="hol"||k==="pto"
    ?{date:f.date.value,kind:k,hrs:Math.min(24,Math.max(0,n(f.hrs.value))),start:"",end:"",brk:0,note:f.note.value.trim()}
    :{date:f.date.value,kind:"work",start:f.start.value,end:f.end.value,brk:n(f.brk.value),note:f.note.value.trim()};
  if(shCur)shCur=DB.shifts.find(s=>s.id===shCur.id)||(DB.shifts.push(shCur),shCur); // đồng bộ có thể đã thay object lúc đang mở
  let rep=false;
  if(v.kind==="work")rep=putWork(v,shCur);
  else if(shCur)Object.assign(shCur,v);else DB.shifts.push({id:uid(),...v});
  if(clockFix&&v.kind==="work"){DB.clock=null;clockFix=false}
  save();if(rep)toast("Đã thay ca cũ trong ngày bằng ca này");$("#shDlg").close();calM=monthOf(v.date);renderWork();
};
$("#shDlg").addEventListener("close",()=>{clockFix=false});
$("#shDel").onclick=()=>{if(shCur){delUndo("shifts",shCur,"Đã xoá ca",renderWork);$("#shDlg").close()}};

;
/* ==== js/settings.js ==== */

/* ===== Cài đặt ===== */
function renderSet(){
  if(holdWhileTyping("set",$("#mod-set"),renderSet))return;
  $("#stWage").value=S().wage;$("#stOtAfter").value=S().otAfter;$("#stOtMult").value=S().otMult;$("#stWeek").value=S().weekStart;$("#stLunch").value=lunch();$("#stLeaveOt").checked=!!S().leaveOt;$("#stPay").value=payStart();$("#stTax").value=taxPct();$("#stTheme").value=S().theme||"dark";
  $("#bkText").innerHTML=API.info.electron
    ?`Dữ liệu lưu thành file trong thư mục <b class="mono">${esc(API.info.dir)}</b> (ảnh nằm trong thư mục con <span class="mono">photos</span>). App tự lưu <b>1 bản dự phòng</b> vào <span class="mono">backup\\db-saoluu.json</span>, mỗi tuần ghi đè 1 lần. Nếu để thư mục này trong OneDrive thì có thêm bản dự phòng trên mạng.`
    :`Dữ liệu lưu trong trình duyệt này. Hãy tải file sao lưu thường xuyên và cất vào C:\\Dev\\Online hoặc OneDrive.`;
  $("#elBtns").classList.toggle("hidden",!API.info.electron);
  renderFixedSet();renderCardSet();
  backupAge();
}
$("#stSaveWork").onclick=()=>{
  Object.assign(S(),{wage:n($("#stWage").value),otAfter:n($("#stOtAfter").value)||40,otMult:n($("#stOtMult").value)||1.5,weekStart:+$("#stWeek").value,lunch:Math.max(0,n($("#stLunch").value)),leaveOt:$("#stLeaveOt").checked,payStart:$("#stPay").value||payStart(),taxPct:Math.min(60,Math.max(0,n($("#stTax").value)))});
  save();$("#stWorkSaved").textContent="Đã lưu";setTimeout(()=>$("#stWorkSaved").textContent="",1500);
};
// Giao diện: tối / sáng / theo Windows (đổi ngay, không cần bấm Lưu)
const darkMQ=matchMedia("(prefers-color-scheme: dark)");
function applyTheme(){const t=S().theme||"dark",h=new Date().getHours();document.documentElement.dataset.theme=t==="system"?(darkMQ.matches?"dark":"light"):t==="time"?(h>=18||h<7?"dark":"light"):t;if(typeof applyAccent==="function")applyAccent()}
darkMQ.addEventListener("change",applyTheme);
$("#stTheme").onchange=e=>{S().theme=e.target.value;applyTheme();save()};
$("#trkOpen").onclick=()=>{const t=F("tracking").value.trim();if(t)API.openUrl(trackLink(t).u);else F("tracking").focus()};
$("#openDir").onclick=()=>API.openDir();
$("#backupNow").onclick=async()=>{const p=await API.backupNow();await say("Đã tạo bản sao lưu:\n"+p)};

;
/* ==== js/sync.js ==== */

/* ===== Đồng bộ cloud (Supabase) =====
   Mỗi món / khoản chi / ca làm là 1 dòng trong bảng records; cài đặt, danh mục... là dòng coll="doc".
   "shadow" = bản đã đồng bộ lần cuối của từng dòng (lưu riêng trên thiết bị này) để biết dòng nào đổi.
   Đổi ở máy này chưa gửi + cloud cũng đổi: giữ bản ở máy này (vừa sửa, mới hơn) rồi gửi lên. */
const CK="ql-cloud",COLLS=["items","expenses","shifts"],DOCS=["clock","budgets","cats","settings","meta"];
const DEF={settings:{...DB.settings},cats:[...DB.cats]};
const cget=()=>{try{return JSON.parse(localStorage.getItem(CK))||{}}catch(e){return {}}};
const cset=v=>{try{localStorage.setItem(CK,JSON.stringify(v))}catch(e){}};
const NEED_LOGIN="Cần đăng nhập lại: gõ mật khẩu rồi bấm Kết nối";
let sb=null,sbUser=null,syncBusy=false,syncAgain=false,syncT=null,cloudErr="",cloudAt=0;
function sbClient(c){
  if(!c.url||!c.key||!window.supabase)return null;
  if(!sb)sb=supabase.createClient(c.url,c.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:"ql-sb-auth"}});
  return sb;
}
function recs(){
  const m=new Map();
  for(const c of COLLS)for(const r of DB[c]||[])if(r&&r.id)m.set(c+"/"+r.id,r);
  for(const k of DOCS)m.set("doc/"+k,DB[k]??null);
  return m;
}
const splitK=k=>{const i=k.indexOf("/");return [k.slice(0,i),k.slice(i+1)]};
async function pushAll(c){
  const sh=c.shadow||(c.shadow={}),now=recs(),rows=[];
  for(const [k,v] of now){const j=JSON.stringify(v);if(sh[k]!==j){const [coll,id]=splitK(k);rows.push({k,j,r:{user_id:sbUser.id,coll,id,data:v,deleted:false}})}}
  for(const k in sh)if(!now.has(k)){const [coll,id]=splitK(k);let old=null;try{old=JSON.parse(sh[k])}catch(e){}rows.push({k,r:{user_id:sbUser.id,coll,id,data:old,deleted:true}})} // giữ nội dung cũ trên cloud để cứu được
  // chặn xoá hàng loạt: máy này lỡ mất dữ liệu thì không được xoá theo trên cloud
  {const dn=rows.filter(x=>x.r.deleted&&x.r.coll!=="doc").length,tot=Object.keys(sh).filter(k=>!k.startsWith("doc/")).length;
   if(dn)qlog("Đồng bộ: xoá "+dn+"/"+tot+" dòng trên cloud");
   if(dn>=10&&dn>tot*0.3){qlog("CHẶN đồng bộ xoá hàng loạt "+dn+"/"+tot);throw new Error(`Đã chặn: máy này định xoá ${dn}/${tot} dòng trên cloud. Dữ liệu cloud được giữ nguyên.`)}}
  for(let i=0;i<rows.length;i+=200){
    const b=rows.slice(i,i+200);
    const {error}=await sb.from("records").upsert(b.map(x=>x.r),{onConflict:"user_id,coll,id"});
    if(error)throw error;
    for(const x of b){if(x.r.deleted)delete sh[x.k];else sh[x.k]=x.j}
    cset(c);
  }
  return rows.length;
}
function applyRow(c,r,first){
  const sh=c.shadow||(c.shadow={}),k=r.coll+"/"+r.id,j=r.deleted?undefined:JSON.stringify(r.data);
  const now=recs(),cur=now.has(k)?JSON.stringify(now.get(k)):undefined;
  if(cur===j){if(j===undefined)delete sh[k];else sh[k]=j;return 0}
  if(!first&&cur!==undefined&&cur!==sh[k]){if(j===undefined)delete sh[k];else sh[k]=j;return 0} // máy này vừa sửa, chưa gửi: giữ bản này
  if(j===undefined)delete sh[k];else sh[k]=j;
  if(r.coll==="doc"){
    if(!DOCS.includes(r.id)||r.deleted)return 0;
    if(first&&c.keep)return 0; // máy có dữ liệu kết nối lần đầu: giữ cài đặt của máy này (cloud có thể chỉ có mặc định của phone mới)
    const v=r.data;
    if(r.id==="settings")DB.settings={...DEF.settings,...(v||{})};
    else if(r.id==="cats")DB.cats=Array.isArray(v)?v:[...DEF.cats];
    else if(r.id==="budgets"||r.id==="meta")DB[r.id]=v&&typeof v==="object"?v:{};
    else DB[r.id]=v??null;
    return 1;
  }
  if(!COLLS.includes(r.coll))return 0;
  const a=DB[r.coll],ix=a.findIndex(x=>x&&x.id===r.id);
  if(r.deleted){if(ix>=0){a.splice(ix,1);return 1}return 0}
  if(ix>=0)a[ix]=r.data;else a.push(r.data);
  return 1;
}
async function pullAll(c){
  const first=!c.lastPull,from=new Date(Math.max(0,Date.parse(c.lastPull||0)-10000)).toISOString(); // lùi 10 giây cho chắc; áp lại dòng trùng không sao
  let ch=0,max=c.lastPull||"";
  for(let off=0;;off+=1000){
    const {data,error}=await sb.from("records").select("coll,id,data,deleted,updated_at").gt("updated_at",from).order("updated_at").range(off,off+999);
    if(error)throw error;
    for(const r of data){ch+=applyRow(c,r,first);if(!max||Date.parse(r.updated_at)>Date.parse(max))max=r.updated_at}
    if(data.length<1000)break;
  }
  if(max)c.lastPull=max;
  cset(c);
  return ch;
}
/* Ảnh: máy tính giữ file trong data\photos và đưa lên cloud; ảnh chụp trên phone thì máy tính tải về */
const toBlob=d=>fetch(d).then(r=>r.blob());
const toData=b=>new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=rej;f.readAsDataURL(b)});
const photoNames=()=>{const s=new Set();for(const i of DB.items)for(const k of ["photos","packPhotos"])for(const p of i[k]||[])if(typeof p==="string"&&p&&!p.startsWith("data:"))s.add(p);return s};
async function photoSync(c){
  if(!API.info.electron)return 0;
  c.up=c.up||{};c.miss=c.miss||{};let got=0;const pre=sbUser.id+"/";
  for(const nm of photoNames()){
    if(c.up[nm]||(c.miss[nm]&&Date.now()-c.miss[nm]<3600e3))continue;
    const d=await API.readPhoto(nm);
    if(d){
      const {error}=await sb.storage.from("photos").upload(pre+nm,await toBlob(d),{upsert:true,contentType:d.slice(5,d.indexOf(";"))});
      if(error)throw error;
    }else{
      const {data,error}=await sb.storage.from("photos").download(pre+nm);
      if(error){c.miss[nm]=Date.now();cset(c);continue}
      await API.putPhoto(nm,await toData(data));got++;
    }
    c.up[nm]=1;delete c.miss[nm];cset(c);
  }
  return got;
}
// phone/trình duyệt: ảnh nằm trên cloud, hiện qua link có hạn (7 ngày), lấy theo lô rồi vẽ lại
const BLANK="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const SIGK="ql-sig",LOCALPH=new Map();let SIG={};try{SIG=JSON.parse(localStorage.getItem(SIGK))||{}}catch(e){}
let sigQ=new Set(),sigT=null;
function cloudPhotoUrl(nm){
  if(!nm||nm.startsWith("data:"))return nm;
  if(LOCALPH.has(nm))return LOCALPH.get(nm);
  const s=SIG[nm];if(s&&s.exp>Date.now())return s.u;
  sigQ.add(nm);clearTimeout(sigT);sigT=setTimeout(fetchSigs,30);
  return s?s.u:BLANK;
}
async function fetchSigs(){
  const ns=[...sigQ];sigQ.clear();if(!sb||!sbUser||!ns.length)return;
  const {data,error}=await sb.storage.from("photos").createSignedUrls(ns.map(x=>sbUser.id+"/"+x),7*86400);
  if(error)return;
  ns.forEach((nm,i)=>{const r=data[i];SIG[nm]=r&&r.signedUrl?{u:r.signedUrl,exp:Date.now()+6*86400e3}:{u:BLANK,exp:Date.now()+600e3}});
  try{localStorage.setItem(SIGK,JSON.stringify(SIG))}catch(e){}
  render();
}
async function cloudSavePhoto(d){
  if(!sb||!sbUser)return d;
  const nm=uid()+"."+(/^data:image\/png/.test(d)?"png":"jpg");
  try{
    const {error}=await sb.storage.from("photos").upload(sbUser.id+"/"+nm,await toBlob(d),{upsert:true,contentType:d.slice(5,d.indexOf(";"))});
    if(error)throw error;
    LOCALPH.set(nm,d);return nm;
  }catch(e){return d} // mất mạng: giữ ảnh trong món, vẫn đồng bộ được (nặng hơn)
}
function cloudSoon(){if(cget().on){clearTimeout(syncT);syncT=setTimeout(cloudSync,2500)}}
async function cloudSync(){
  const c=cget();if(!c.on)return;
  if(syncBusy){syncAgain=true;return}
  syncBusy=true;let ch=0;
  try{
    if(!sbClient(c))throw new Error("Thiếu địa chỉ/khoá");
    const {data:{session}}=await sb.auth.getSession();
    if(!session)throw new Error(NEED_LOGIN);
    sbUser=session.user;
    // dữ liệu trên máy trống mà cloud từng có: lấy lại toàn bộ từ cloud thay vì xoá cloud
    if(c.lastPull&&!COLLS.some(k=>(DB[k]||[]).length)&&Object.keys(c.shadow||{}).some(k=>!k.startsWith("doc/"))){qlog("Máy trống nhưng cloud có dữ liệu → kéo lại toàn bộ từ cloud");c.shadow={};c.lastPull="";c.keep=false;cset(c)}
    if(!c.lastPull)ch+=await pullAll(c); // lần đầu trên thiết bị này: lấy cloud trước rồi mới gửi
    await pushAll(c);
    ch+=await pullAll(c);
    ch+=await photoSync(c);
    cloudErr="";cloudAt=Date.now();
    bakWeekly();
  }catch(e){cloudErr=navigator.onLine===false?"Mất mạng, sẽ thử lại":(e&&e.message)||String(e)}
  if(ch){
    for(const k of COLLS)if(!Array.isArray(DB[k]))DB[k]=[];
    if(DB.meta&&DB.meta.pct)PCT=DB.meta.pct;
    API.save(DB).catch(()=>{});applyTheme();await reload();
    $("#pct").value=PCT;
    const m=($$("#side button").find(b=>b.classList.contains("on"))||{dataset:{}}).dataset.mod;if(m&&m!=="ebay")showMod(m);
  }
  syncBusy=false;cloudUi();
  if(syncAgain){syncAgain=false;cloudSoon()}
}
function cloudUi(){
  const c=cget(),on=!!c.on,st=$("#cloudSt");if(!st)return;
  const relog=on&&cloudErr===NEED_LOGIN; // phiên đăng nhập hết hạn: hiện lại ô nhập để đăng nhập lại (giữ nguyên dữ liệu đồng bộ)
  $("#cloudForm").classList.toggle("hidden",on&&!relog);$("#cOn").classList.toggle("hidden",!on);
  st.textContent=!on?"Chưa kết nối. Dữ liệu chỉ nằm trên "+(API.info.electron?"máy tính này.":"thiết bị này.")
    :`Đã kết nối: ${c.email||""}`+(cloudErr?` · ⚠️ ${cloudErr}`:cloudAt?` · đồng bộ lúc ${String(new Date(cloudAt).getHours()).padStart(2,"0")}:${String(new Date(cloudAt).getMinutes()).padStart(2,"0")}`:" · đang đồng bộ…");
  st.classList.toggle("neg",!!cloudErr);
  if(on&&!API.info.electron)$("#warn").style.display="none";
  const b=$("#cloudDot");if(b){b.className="cdot"+(on?cloudErr?" bad":" ok":"");b.title=st.textContent}
}
// nhận cả link dashboard (…/project/<mã>) hay link có đuôi /rest/v1 → https://<mã>.supabase.co
const sbUrl=v=>{v=String(v||"").trim();let m=/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i.exec(v);if(m)return "https://"+m[1].toLowerCase()+".supabase.co";m=/^(?:https?:\/\/)?([a-z0-9-]+)\.supabase\.co\b/i.exec(v);if(m)return "https://"+m[1].toLowerCase()+".supabase.co";if(/^[a-z0-9]{15,}$/i.test(v))return "https://"+v.toLowerCase()+".supabase.co";return v};
async function cloudConnect(){
  const url=sbUrl($("#cUrl").value),key=$("#cKey").value.trim(),email=$("#cMail").value.trim(),pass=$("#cPass").value;
  if(!/^https:\/\/[\w-]+\.supabase\.co$/.test(url))return say("Project URL phải có dạng https://xxxx.supabase.co");
  if(!key||!email||!pass)return say("Điền đủ khoá, email và mật khẩu.");
  if(!window.supabase)return say("Không tải được thư viện cloud.");
  sb=null;const c={url,key,email};
  const btn=$("#cGo");btn.disabled=true;btn.textContent="Đang kết nối…";
  try{
    sbClient(c);
    const {data,error}=await sb.auth.signInWithPassword({email,password:pass});
    if(error)throw error;
    sbUser=data.user;$("#cPass").value="";
    const prev=cget();
    if(prev.on&&prev.url===url&&prev.email===email){cset({...prev,key});cloudErr="";cloudUi();await cloudSync();return} // chỉ đăng nhập lại
    const {count,error:e2}=await sb.from("records").select("id",{count:"exact",head:true}).neq("coll","doc").eq("deleted",false);
    if(e2)throw e2;
    const local=DB.items.length+DB.expenses.length+DB.shifts.length;
    if(local){
      const msg=count?`Cloud đã có ${count} dòng. Gộp ${local} dòng trên ${API.info.electron?"máy tính":"thiết bị"} này vào cloud?\n(Cài đặt giữ theo máy này.)`
        :`Cloud đang trống. Đưa toàn bộ dữ liệu trên ${API.info.electron?"máy tính":"thiết bị"} này lên cloud?\n(${DB.items.length} món, ${DB.expenses.length} khoản chi, ${DB.shifts.length} ca làm)`;
      if(!await ask(msg+(API.info.electron?"\n\nMáy sẽ tạo bản sao lưu trước.":""))){await sb.auth.signOut({scope:"local"});sb=null;sbUser=null;return}
      if(API.info.electron)await API.backupNow();
    }
    cset({...c,on:true,shadow:{},lastPull:"",keep:local>0});
    useCloudPhotos();cloudUi();await cloudSync();
  }catch(e){sb=null;await say("Không kết nối được: "+((e&&e.message)||e))}
  finally{btn.disabled=false;btn.textContent="Kết nối"}
}
async function cloudOff(){
  if(!await ask("Ngắt đồng bộ cloud trên "+(API.info.electron?"máy tính":"thiết bị")+" này?\nDữ liệu trên máy và trên cloud vẫn giữ nguyên."))return;
  try{if(sb)await sb.auth.signOut({scope:"local"})}catch(e){} /* chỉ thoát máy này, không đăng xuất các máy khác */
  cset({});sb=null;sbUser=null;cloudErr="";cloudUi();
}
function useCloudPhotos(){if(!API.info.electron){API.photoUrl=cloudPhotoUrl;API.savePhoto=cloudSavePhoto}}
$("#cGo").onclick=cloudConnect;$("#cNow").onclick=()=>cloudSync();$("#cOff").onclick=cloudOff;
function cloudStart(){
  const c=cget();
  if(c.url)$("#cUrl").value=c.url;if(c.key)$("#cKey").value=c.key;if(c.email)$("#cMail").value=c.email;
  if(c.on){useCloudPhotos();sbClient(c);cloudSync()}
  cloudUi();
  setInterval(()=>{if(!document.hidden)cloudSync()},60000);
  // ẩn app (vuốt tắt trên iPhone không có beforeunload): ghi ngay + gửi cloud ngay, không đợi hẹn giờ
  document.addEventListener("visibilitychange",()=>{if(document.hidden)saveNow();cloudSync()});
  window.addEventListener("online",()=>cloudSync());
}

/* Bản dự phòng trên cloud (kho "photos", thư mục <user>/_saoluu, không nằm trong bảng records nên đồng bộ không đụng tới):
   - du-phong-ngay.json: bản gần nhất, tự ghi đè tối đa mỗi 6 giờ
   - du-phong.json: bản tuần, tự ghi đè mỗi 7 ngày
   Không bao giờ tự lưu khi dữ liệu trống hoặc tụt mạnh so với bản trước (tránh đè bản tốt bằng bản hỏng). */
const BAKS={ngay:{f:"du-phong-ngay.json",ms:6*36e5,l:"Bản gần nhất",h:"tự lưu mỗi 6 giờ"},tuan:{f:"du-phong.json",ms:7*864e5,l:"Bản tuần",h:"tự lưu mỗi tuần"}};
const BAK_PATH=(k="tuan")=>sbUser.id+"/_saoluu/"+BAKS[k].f;
async function bakUpload(k="tuan"){
  const body=new Blob([JSON.stringify({app:"quan-ly-ca-nhan",ver:typeof APP_VER!=="undefined"?APP_VER:"",at:new Date().toISOString(),n:recN(DB),db:DB})]);
  let r=await sb.storage.from("photos").upload(BAK_PATH(k),body,{upsert:true,contentType:"application/json"});
  if(r.error)r=await sb.storage.from("photos").upload(BAK_PATH(k),body,{upsert:true,contentType:"image/png"}); // kho chỉ nhận ảnh: vẫn lưu được
  if(r.error)throw r.error;
  const c=cget();(c.bak||(c.bak={}))[k]={at:Date.now(),n:recN(DB)};if(k==="tuan")c.bakAt=Date.now();cset(c);qlog("Lưu "+BAKS[k].l.toLowerCase()+": "+recTxt(DB));return Date.now();
}
async function bakInfo(){
  try{const {data,error}=await sb.storage.from("photos").list(sbUser.id+"/_saoluu");if(error)return {};const o={};
    for(const k in BAKS){const f=(data||[]).find(x=>x.name===BAKS[k].f);if(f)o[k]=Date.parse(f.updated_at||f.created_at)}return o}catch(e){return {}}
}
async function bakWeekly(){
  const c=cget();if(!c.on||!sbUser)return;
  const n=recN(DB);if(!n)return; // trống: không lưu
  const bk=c.bak||(c.bak={});if(c.bakAt&&!bk.tuan)bk.tuan={at:c.bakAt,n:0};
  let info=null;
  for(const k of ["ngay","tuan"]){
    const b=bk[k]||{};if(b.at&&Date.now()-b.at<BAKS[k].ms)continue;
    info=info||await bakInfo();if(info[k]&&Date.now()-info[k]<BAKS[k].ms){bk[k]={at:info[k],n:b.n||0};cset(c);continue} // máy khác vừa lưu
    if(b.n&&n<b.n*0.5){qlog("KHÔNG tự lưu "+BAKS[k].l.toLowerCase()+": dữ liệu tụt từ "+b.n+" còn "+n+" dòng");continue}
    try{await bakUpload(k)}catch(e){}
  }
}
async function bakRestore(k="tuan"){
  const {data,error}=await sb.storage.from("photos").download(BAK_PATH(k));
  if(error)throw error;
  const o=JSON.parse(await data.text());if(!o||!o.db||!Array.isArray(o.db.items))throw new Error("File dự phòng không đọc được");
  return o;
}
function applyBackup(db){
  for(const k of COLLS)DB[k]=Array.isArray(db[k])?db[k]:[];
  for(const k of DOCS)if(k in db)DB[k]=db[k];
  if(DB.meta&&DB.meta.pct)PCT=DB.meta.pct;
}

// Cài đặt → Sao lưu: 2 bản dự phòng (gần nhất / tuần), lưu ngay, khôi phục, nhật ký
async function bakUi(){
  const box=$("#bakCloud");if(!box)return;
  const on=cget().on&&sbUser;box.classList.toggle("hidden",!on);if(!on)return;
  if(!API.info.electron){$("#bkText").innerHTML="Dữ liệu tự đồng bộ lên cloud. App giữ thêm <b>2 bản dự phòng</b> ở trên (bản gần nhất và bản tuần, tự ghi đè), để lấy lại khi lỡ mất hay xoá nhầm. Các nút dưới chỉ cần khi muốn có file riêng.";$("#lastbk").textContent=""}
  const info=await bakInfo();
  $("#bakRows").innerHTML=Object.keys(BAKS).map(k=>{const at=info[k];return `<div class="bakr"><div><b>${BAKS[k].l}</b><span>${at?`${new Date(at).toLocaleString("vi-VN",{hour:"2-digit",minute:"2-digit",day:"numeric",month:"numeric",year:"numeric"})} · ${BAKS[k].h}`:"Chưa có · app sẽ tự lưu"}</span></div><button type="button" class="btn" data-bakres="${k}"${at?"":" disabled"}>Khôi phục</button></div>`}).join("");
  const last=Math.max(0,...Object.values(info).filter(Boolean));
  const c=[...document.querySelectorAll("#mod-set .acc")].find(x=>/Sao lưu/.test((x.querySelector("h3")||{}).textContent||""));
  if(c&&c.querySelector(".accs"))c.querySelector(".accs").textContent=last?"Dự phòng "+new Date(last).toLocaleDateString("vi-VN",{day:"numeric",month:"numeric"}):"";
}
$("#bakNow")&&($("#bakNow").onclick=async()=>{const b=$("#bakNow");
  if(!recN(DB)){await say("Dữ liệu trên máy đang trống nên không lưu, để giữ bản dự phòng cũ.");return}
  b.disabled=true;b.textContent="Đang lưu…";try{await bakUpload("ngay");await bakUi();b.textContent="Đã lưu ✓"}catch(e){b.textContent="Lỗi";await say("Không lưu được: "+(e.message||e))}setTimeout(()=>{b.disabled=false;b.textContent="Lưu ngay"},1500)});
document.addEventListener("click",async e=>{const btn=e.target.closest("[data-bakres]");if(!btn)return;const k=btn.dataset.bakres;
  try{
    const o=await bakRestore(k),d=new Date(o.at).toLocaleString("vi-VN");
    if(!await ask(`Khôi phục về ${BAKS[k].l.toLowerCase()} lúc ${d}?\nBản này có ${recTxt(o.db)}. Hiện trên máy có ${recTxt(DB)}.\nMọi thay đổi sau thời điểm đó sẽ mất (trên cả iPhone và máy tính).`))return;
    applyBackup(o.db);qlog("Khôi phục "+BAKS[k].l.toLowerCase()+" lúc "+d+": "+recTxt(o.db));
    await API.save(DB);await reload();cloudSoon();await say("Đã khôi phục bản dự phòng lúc "+d+".");
  }catch(e){await say("Không khôi phục được: "+(e.message||e))}
});
$("#bakLog")&&($("#bakLog").onclick=()=>{let a=[];try{a=JSON.parse(localStorage.getItem("ql-log")||"[]")}catch(e){}say(a.length?a.slice(-40).reverse().join("\n"):"Chưa có gì.")});
{const rs=renderSet;renderSet=function(){const r=rs.apply(this,arguments);bakUi();return r}}

/* Mở app mà máy trống nhưng còn bản cứu trên máy: hỏi lấy lại */
async function rescueLocal(){
  if(recN(DB))return;let raw=null,o=null,at=0;
  try{raw=localStorage.getItem("quan-ly-ca-nhan-db-cuu");at=+localStorage.getItem("quan-ly-ca-nhan-db-cuu-at")||0;o=JSON.parse(raw)}catch(e){}
  if(!o||!recN(o))return;
  qlog("Máy trống, còn bản cứu "+recTxt(o));
  if(!await ask(`Dữ liệu trên máy đang trống, nhưng app còn cất 1 bản${at?" lúc "+new Date(at).toLocaleString("vi-VN"):""} (${recTxt(o)}).\nLấy lại bản này?`))return;
  applyBackup(o);for(const k of ["clock"])if(k in o)DB[k]=o[k];
  await API.save(DB);await reload();qlog("Đã lấy lại bản cứu trên máy");cloudSoon();
}

;
/* ==== js/polish.js ==== */

/* ===== Giao diện thêm: trạng thái trống, badge thanh bên, chip danh mục, tìm kiếm chung, vuốt xoá, màu nhấn ===== */

// 5) trạng thái trống: biểu tượng + câu + nút gợi ý (act = tên hành động xử lý ở dưới)
function emptyBox(msg,icon,btn,act,sub){
  return `<div class="emp"><div class="emi"><span>${icon}</span></div><div class="emt">${esc(msg)}</div>${sub?`<div class="ems">${esc(sub)}</div>`:""}${btn?`<button type="button" class="btn ${act==="clrq"||act==="eball"?"":"primary"}" data-emp="${act}">${esc(btn)}</button>`:""}</div>`;
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-emp]");if(!b)return;
  if(b.dataset.emp==="new")$("#new").click();
  else if(b.dataset.emp==="clrq"){const q=$("#q");q.value="";q.dispatchEvent(new Event("input",{bubbles:true}));render()}
  else if(b.dataset.emp==="eball")$("#ebMAll").click();
  else if(b.dataset.emp==="fx"||b.dataset.emp==="cc"){showMod("set");setTimeout(()=>{openSet(b.dataset.emp==="fx"?"fxSet":"cardSet");$("#"+(b.dataset.emp==="fx"?"fxSet":"cardSet")).scrollIntoView({block:"start"})},0)}
  else if(b.dataset.emp==="bud"){showMod("spend");setTimeout(()=>{const x=[...$$("#mod-spend button")].find(x=>/Chỉnh ngân sách/.test(x.textContent));x&&x.click()},50)}
  else if(b.dataset.emp==="spend"){qaOpen()}
});

// 8) badge số trên thanh dưới / thanh bên
function updateBadges(){
  if(typeof DB==="undefined"||!DB.items)return;
  const nowM=mKey(new Date());
  const ship=ordersOf(DB.items.filter(i=>i.status!=="kho")).filter(o=>o.stage==="ship").length;
  let late=0,due=0;
  for(const c of ccCards()){const [st]=cardState(c,nowM);if(st==="late")late++;else if(st==="soon")due++}
  const fx=fxRows(nowM).filter(r=>!r.paid).length;
  const v={ebay:[ship,ship?"warn":""],spend:[late+due+fx,late?"bad":"warn"],work:[DB.clock?1:0,"go"]};
  for(const b of $$("#side button[data-mod]")){
    const x=v[b.dataset.mod];let i=b.querySelector(".nbadge");
    if(!x||!x[0]){if(i)i.remove();continue}
    if(!i){i=document.createElement("i");b.appendChild(i)}
    i.className="nbadge "+x[1];i.textContent=b.dataset.mod==="work"?"":x[0]>99?"99+":x[0];
  }
}
setInterval(updateBadges,1500);

// 3) ghi chi tiêu nhanh: chip danh mục hay dùng, nhớ danh mục lần trước
function spChips(){
  const f=$("#spForm"),box=$("#spChips");if(!f||!box)return;
  if(!f.dataset.init){f.dataset.init="1";try{const c=localStorage.getItem("lastCat");if(c&&DB.cats.includes(c))f.cat.value=c}catch(e){}}
  const since=addDays(today(),-90),cnt={};
  for(const e of DB.expenses)if(e.type==="chi"&&e.date>=since&&DB.cats.includes(e.cat))cnt[e.cat]=(cnt[e.cat]||0)+1;
  const top=[...new Set([...Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]),...DB.cats])].slice(0,6);
  box.classList.toggle("hidden",f.type.value!=="chi");
  box.innerHTML=top.map(c=>`<button type="button" class="chip${f.cat.value===c?" on":""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("");
}
{
  const f=$("#spForm");f.insertAdjacentHTML("afterbegin",'<div class="catchips" id="spChips"></div>');
  $("#spChips").addEventListener("click",e=>{const b=e.target.closest("[data-cat]");if(!b)return;f.cat.value=b.dataset.cat;try{localStorage.setItem("lastCat",b.dataset.cat)}catch(x){}spChips();f.amount.focus()});
  f.cat.addEventListener("change",()=>{try{localStorage.setItem("lastCat",f.cat.value)}catch(x){}spChips()});
  f.type.addEventListener("change",spChips);
  const rs=renderSpend;renderSpend=function(){rs.apply(this,arguments);spChips()};
}

// 1) vuốt trái một khoản chi để xoá (hỏi lại trước khi xoá)
{
  const L=$("#spList");let st=null;
  L.addEventListener("touchstart",e=>{const r=e.target.closest(".exrow");if(!r||e.touches.length!==1){st=null;return}st={r,x:e.touches[0].clientX,y:e.touches[0].clientY,dx:0,on:false}},{passive:true});
  L.addEventListener("touchmove",e=>{if(!st)return;const dx=e.touches[0].clientX-st.x,dy=e.touches[0].clientY-st.y;
    if(!st.on){if(Math.abs(dy)>14&&Math.abs(dy)>Math.abs(dx)){st=null;return}if(dx<-14&&Math.abs(dx)>Math.abs(dy)*1.5)st.on=true}
    if(st.on){st.dx=dx;st.r.style.transform=`translateX(${Math.max(-120,dx)}px)`;st.r.classList.toggle("swd",dx<-90)}},{passive:true});
  L.addEventListener("touchend",async()=>{if(!st)return;const {r,dx,on}=st;st=null;r.style.transform="";r.classList.remove("swd");
    if(on&&dx<-90){r.dataset.noclick="1";setTimeout(()=>delete r.dataset.noclick,400);const id=r.dataset.ex;
      const ex=DB.expenses.find(x=>x.id===id);if(ex)delUndo("expenses",ex,"Đã xoá khoản chi",renderSpend)}});
  L.addEventListener("click",e=>{const r=e.target.closest(".exrow");if(r&&r.dataset.noclick)e.stopImmediatePropagation()},true);
}

// 7) màu nhấn + chế độ tối tự theo giờ
const ACCENTS={
  blue:{dark:["#60a5fa","#2563eb","#06b6d4"],light:["#2563eb","#2563eb","#0891b2"]},
  green:{dark:["#34d399","#059669","#06b6d4"],light:["#047857","#059669","#0891b2"]},
  orange:{dark:["#fb923c","#ea580c","#f59e0b"],light:["#c2410c","#ea580c","#d97706"]},
  pink:{dark:["#f472b6","#db2777","#a855f7"],light:["#be185d","#db2777","#9333ea"]}
};
function applyAccent(){
  const st=document.documentElement.style,k=S().accent,a=ACCENTS[k];
  for(const p of ["--accent","--soft","--grad","--glow","--glow-h","--hl"])st.removeProperty(p);
  if(!a)return;
  const th=document.documentElement.dataset.theme==="light"?"light":"dark",[ac,c1,c2]=a[th];
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(",");
  st.setProperty("--accent",ac);st.setProperty("--soft",`rgba(${rgb(c1)},${th==="light"?.1:.18})`);
  st.setProperty("--grad",`linear-gradient(135deg,${c1},${c2})`);
  st.setProperty("--glow",`0 6px 22px rgba(${rgb(c1)},${th==="light"?.32:.45})`);st.setProperty("--glow-h",`0 8px 30px rgba(${rgb(c1)},${th==="light"?.5:.68})`);
  st.setProperty("--hl",`rgba(${rgb(c1)},.45)`);
}
{
  const lab=$("#stTheme").closest("label");
  lab.insertAdjacentHTML("afterend",'<label style="max-width:260px;margin-bottom:0">Màu nhấn<select id="stAccent"><option value="">Tím (mặc định)</option><option value="blue">Xanh dương</option><option value="green">Xanh lá</option><option value="orange">Cam</option><option value="pink">Hồng</option></select></label>');
  $("#stTheme").insertAdjacentHTML("beforeend",'<option value="time">Tự động theo giờ (tối 18h–7h)</option>');
  $("#stAccent").onchange=e=>{S().accent=e.target.value;applyAccent();save()};
  const rs=renderSet;renderSet=function(){rs.apply(this,arguments);$("#stAccent").value=S().accent||""};
  setInterval(()=>{if(S().theme==="time")applyTheme()},600000);
}

// 8) xoá xong hiện thanh "Hoàn tác" 6 giây thay cho hộp hỏi lại
let toastT=null;
function toast(msg,undo){
  let t=$("#toast");if(!t){document.body.insertAdjacentHTML("beforeend",'<div id="toast" class="toast hidden" role="status"><span></span><button type="button" class="btn">Hoàn tác</button></div>');t=$("#toast")}
  t.querySelector("span").textContent=msg;const b=t.querySelector("button");b.style.display=undo?"":"none";
  b.onclick=()=>{clearTimeout(toastT);t.classList.add("hidden");if(undo)undo()};
  t.classList.remove("hidden");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.add("hidden"),6000);
}
function delUndo(arr,obj,label,rerender){
  const a=DB[arr],idx=a.indexOf(obj);if(idx<0)return;
  DB[arr]=a.filter(x=>x!==obj);save();rerender();
  toast(label,()=>{if(!DB[arr].some(x=>x.id===obj.id)){DB[arr].splice(Math.min(idx,DB[arr].length),0,obj);save();rerender()}});
}

// 1) lời chào + tóm tắt hôm nay trên Tổng quan (không bấm được: trang Hôm nay đã bỏ v1.9.93); 10) hướng dẫn lần đầu khi chưa có dữ liệu
{
  const rh=renderHome;
  renderHome=function(){
    rh.apply(this,arguments);
    const h=new Date().getHours(),g=h<11?"Chào buổi sáng ☀️":h<14?"Chào buổi trưa 🌤":h<18?"Chào buổi chiều 🌇":"Chào buổi tối 🌙";
    const k=$$("#homeTodo .tdo").length,bad=$$("#homeTodo .tdo.bad").length;
    const d=new Date(),dow=["Chủ nhật","Thứ Hai","Thứ Ba","Thứ Tư","Thứ Năm","Thứ Sáu","Thứ Bảy"][d.getDay()];
    let el=$("#greet");if(!el){$("#homeTodo").insertAdjacentHTML("beforebegin",'<div id="greet" class="greet"></div>');el=$("#greet")}
    // 1 khối 2 dòng: lời chào / ngày · tình trạng việc · Hôm nay › (ô "✓ Không có việc gấp" riêng đã bỏ)
    el.innerHTML=`<b>${g}</b><span>${dow} ${d.getDate()}/${d.getMonth()+1} · ${k?`<i class="${bad?"neg":""}">${k} việc cần để ý${bad?`, ${bad} đã trễ`:""}</i>`:`<i class="pos">✓ không có việc gấp</i>`}</span>`;
    let ob=$("#onboard");const empty=!DB.items.length&&!DB.expenses.length&&!DB.shifts.length;let dis=false;try{dis=localStorage.getItem("obDone")==="1"}catch(e){}
    if(empty&&!dis){
      if(!ob){el.insertAdjacentHTML("afterend",'<div id="onboard" class="card onb"><h3>Bắt đầu nhanh</h3><div class="onb-s"><button type="button" class="btn" data-go="ebay" data-act="#new"><b>1</b> Thêm món hàng đầu tiên</button><button type="button" class="btn" data-go="spend" data-focus="#spForm [name=amount]"><b>2</b> Ghi khoản chi đầu tiên</button><button type="button" class="btn" data-go="work"><b>3</b> Nhập giờ làm / Clock In</button></div><button type="button" class="btn" id="obX">Để sau</button></div>');
        $$("#onboard [data-go]").forEach(b=>b.onclick=()=>{showMod(b.dataset.go);if(b.dataset.act)$(b.dataset.act).click();if(b.dataset.focus)$(b.dataset.focus).focus()});
        $("#obX").onclick=()=>{try{localStorage.setItem("obDone","1")}catch(e){}$("#onboard").remove()}}
    }else if(ob)ob.remove();
  };
}

// 7) nút Clock Out nổi khi đang trong ca (ở mọi tab trừ Giờ làm)
{
  document.body.insertAdjacentHTML("beforeend",'<button type="button" id="clkFab" class="clkfab hidden"><i></i><span id="clkT">00:00:00</span><b>Clock Out</b></button>');
  const tick=()=>{
    const el=$("#clkFab");
    if(!DB.clock||!$("#mod-work").classList.contains("hidden")||($("#mod-today")&&!$("#mod-today").classList.contains("hidden"))){el.classList.add("hidden");return}
    const s=Math.max(0,Math.floor((Date.now()-DB.clock.start)/1000));
    $("#clkT").textContent=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(x=>String(x).padStart(2,"0")).join(":");el.classList.remove("hidden");
  };
  $("#clkFab").onclick=()=>{$("#clockBtn").click();tick()};
  setInterval(tick,1000);
}

// 4) xem ảnh lớn: vuốt hoặc bấm ‹ › để qua ảnh khác của cùng món
{
  let gal=[],gi=0;const v=$("#viewer");
  v.insertAdjacentHTML("beforeend",'<button type="button" class="vnav prev" aria-label="Ảnh trước">‹</button><button type="button" class="vnav next" aria-label="Ảnh sau">›</button><span class="vcnt"></span>');
  const cnt=()=>{v.querySelector(".vcnt").textContent=gal.length>1?`${gi+1}/${gal.length}`:"";v.classList.toggle("multi",gal.length>1)};
  const show=d=>{if(gal.length<2)return;gi=(gi+d+gal.length)%gal.length;v.querySelector("img").src=gal[gi];cnt()};
  document.addEventListener("click",e=>{
    const im=e.target.closest("img[data-zoom],img[data-v],img[data-pv],img[data-big]");if(!im)return;
    const sel=["data-zoom","data-v","data-pv","data-big"].find(a=>im.hasAttribute(a)),box=im.closest("#photos,#packs,#res,.oc,.u")||im.parentElement;
    gal=[...box.querySelectorAll(`img[${sel}]`)].map(x=>x.src);gi=Math.max(0,gal.indexOf(im.src));
    setTimeout(cnt,0);
  },true);
  v.querySelector(".prev").onclick=e=>{e.stopPropagation();show(-1)};v.querySelector(".next").onclick=e=>{e.stopPropagation();show(1)};
  let x0=null;v.addEventListener("touchstart",e=>{x0=e.touches[0].clientX},{passive:true});
  v.addEventListener("touchend",e=>{if(x0==null)return;const dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>50){show(dx<0?1:-1);v.dataset.sw="1";setTimeout(()=>delete v.dataset.sw,300)}});
  v.addEventListener("click",e=>{if(v.dataset.sw)e.stopImmediatePropagation()},true);
}

// 9) cỡ chữ + độ thoáng
function applyView(){const r=document.documentElement;r.dataset.fs=S().fs||"m";r.dataset.den=S().den||"n"}
{
  const lab=$("#stTheme").closest("label");
  lab.insertAdjacentHTML("afterend",'<label style="max-width:260px;margin-bottom:0">Cỡ chữ<select id="stFs"><option value="s">Nhỏ</option><option value="m">Vừa</option><option value="l">Lớn</option></select></label><label style="max-width:260px;margin-bottom:0">Khoảng cách<select id="stDen"><option value="c">Gọn</option><option value="n">Bình thường</option><option value="r">Thoáng</option></select></label>');
  $("#stFs").onchange=e=>{S().fs=e.target.value;applyView();save()};$("#stDen").onchange=e=>{S().den=e.target.value;applyView();save()};
  const rs=renderSet;renderSet=function(){rs.apply(this,arguments);$("#stFs").value=S().fs||"m";$("#stDen").value=S().den||"n"};
  const at=applyTheme;applyTheme=function(){at.apply(this,arguments);applyView()};
}

// 11) rung nhẹ khi bấm nút chính (Android/Chrome; iPhone chưa hỗ trợ web rung)
document.addEventListener("click",e=>{if(navigator.vibrate&&e.target.closest(".pt,.btn.primary,.clockbtn,.clkfab,#fab"))navigator.vibrate(12)},true);

;
/* ==== js/extras.js ==== */

/* ===== Lương cả năm (Giờ làm) + nổi bật, thao tác nhanh ===== */

// 8) Lương năm tới hôm nay: trước thuế theo ngày làm, thực nhận theo ngày nhận check, OT, PTO/Holiday; so với cùng kỳ năm trước
function yearPay(yr,calc,until){
  const w=n(S().wage),mult=n(S().otMult)||1.5,r={h:0,ot:0,otPay:0,hol:0,pto:0,gross:0,net:0,netEst:false,shifts:0};
  for(const s of DB.shifts){
    if(!s.date||s.date.slice(0,4)!==yr||s.date>until)continue;const c=calc[s.id];if(!c)continue;
    r.h+=c.h;r.ot+=c.ot;r.otPay+=c.ot*w*mult;r.hol+=c.hol;r.pto+=c.pto;r.gross+=c.pay;if(!isLeave(s))r.shifts++;
  }
  const lastM=until.slice(0,4)===yr?+until.slice(5,7):12;
  for(let m=1;m<=lastM;m++){const x=wageOf(yr+"-"+String(m).padStart(2,"0"),calc);r.net+=x.v;if(x.est&&x.v>0)r.netEst=true}
  return r;
}
function yearCard(){
  const t=today(),yr=t.slice(0,4),calc=calcShifts(),cur=yearPay(yr,calc,t);
  const py=String(+yr-1),prev=yearPay(py,calc,py+t.slice(4)),hasPrev=prev.gross>0;
  // nhịp tính từ ca đầu tiên trong năm (bắt đầu ghi giữa năm thì không bị kéo thấp), phần còn lại của năm theo nhịp đó
  const f0=DB.shifts.filter(s=>s.date&&s.date.slice(0,4)===yr&&s.date<=t).map(s=>s.date).sort()[0]||t;
  const days=Math.max(7,dayDiff(t,f0)+1),rest=Math.max(0,dayDiff(yr+"-12-31",t));
  const proj=cur.gross+cur.gross/days*rest,projNet=cur.net+cur.net/days*rest,diff=cur.gross-prev.gross;
  const row=(k,v,cls="")=>`<div><span>${k}</span><b class="${cls}">${v}</b></div>`;
  return `<details class="card ypay" id="yPay"${yOpen?" open":""}><summary><span>💰 Lương năm ${yr} tới nay</span><b class="pos">${money(cur.gross)}</b><span class="chev">▾</span></summary>
    <div class="ygrid">${row("Trước thuế",money(cur.gross),"pos")}${row(`Thực nhận${cur.netEst?" (~)":""}`,money(cur.net),"pos")}${row("Giờ làm",fh(cur.h)+"h")}${row("Tăng ca",`${fh(cur.ot)}h · ${money(cur.otPay)}`,cur.ot>0?"neg":"")}${row("Holiday / PTO",`${fh(cur.hol)}h / ${fh(cur.pto)}h`)}${row("Số ca",cur.shifts)}</div>
    <div class="yproj">📈 Giữ nhịp từ ${dmy(f0)} tới nay thì cả năm ≈ <b>${money(proj)}</b> trước thuế · <b>${money(projNet)}</b> thực nhận</div>
    ${hasPrev?`<div class="yprev">So với cùng kỳ ${py} (${money(prev.gross)}): <b class="${diff>=0?"pos":"neg"}">${diff>=0?"▲":"▼"} ${money(Math.abs(diff))}</b>${prev.gross?` (${diff>=0?"+":""}${Math.round(diff/prev.gross*100)}%)`:""} · giờ làm ${fh(prev.h)}h → ${fh(cur.h)}h</div>`:`<div class="yprev muted">Chưa có dữ liệu năm ${py} để so sánh.</div>`}
    <div class="muted ynote">Trước thuế tính theo ngày làm; thực nhận theo ngày nhận check (số nhập ở Check lương, chưa nhập thì ước tính).</div></details>`;
}
let yOpen=false;
{
  const rw=renderWork;
  renderWork=function(){
    rw.apply(this,arguments);
    const el=$("#yPayWrap");if(!el)return;
    el.innerHTML=yearCard();
    $("#yPay").addEventListener("toggle",e=>{yOpen=e.target.open});
  };
}

// (v1.9.93) trang "Hôm nay" đã bỏ theo yêu cầu J: trùng với Tổng quan

/* ===== Nổi bật + thao tác nhanh ===== */
// 2) thanh "chưa sao lưu" gọn 1 dòng, bấm ✕ để ẩn 3 ngày
{
  const ba=backupAge;
  backupAge=async function(){
    await ba.apply(this,arguments);
    const w=$("#warn");if(!w||w.style.display!=="block")return;
    let until=0;try{until=+localStorage.getItem("warnHide")||0}catch(e){}
    if(Date.now()<until){w.style.display="none";return}
    if(!w.querySelector(".wx")){w.insertAdjacentHTML("beforeend",'<button type="button" class="wx" aria-label="Ẩn 3 ngày">✕</button>');
      w.querySelector(".wx").onclick=()=>{try{localStorage.setItem("warnHide",String(Date.now()+3*864e5))}catch(e){}w.style.display="none"}}
  };
}
// 7) trả thẻ ngay trên Tổng quan (có Hoàn tác)
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-ccpay]");if(!b)return;e.preventDefault();e.stopPropagation();
  const c=cards().find(x=>x.id===b.dataset.ccpay);if(!c)return;const mk=mKey(new Date());
  let p=cardPay(c,mk);if(!p){p={id:"the_"+c.id+"_"+mk,type:"the",cardId:c.id,month:mk,note:c.name,cat:"💳 Trả thẻ",paid:false,amount:"",date:""};DB.expenses.push(p)}
  const was={paid:p.paid,date:p.date};p.paid=true;p.date=p.date||today();save();renderHome();
  toast(`Đã trả ${c.name}`,()=>{Object.assign(p,was);save();renderHome()});
},true);
// 7) trả hết chi cố định theo số gợi ý (có Hoàn tác)
function fxPayAll(){
  const rows=fxRows(spM).filter(r=>!r.paid),done=[];
  for(const r of rows){const e=fxRec(r,spM),was={amount:e.amount,paid:e.paid};if(String(e.amount)==="")e.amount=r.sug===""?"":n(r.sug);if(String(e.amount)==="")continue;e.paid=true;done.push([e,was])}
  if(!done.length){toast("Chưa có số gợi ý nào để trả. Nhập số vào từng khoản.");return}
  save();renderSpend();
  toast(`Đã trả ${done.length} khoản cố định`,()=>{for(const [e,w] of done)Object.assign(e,w);save();renderSpend()});
}
{
  const rf=renderFixed;
  renderFixed=function(){
    rf.apply(this,arguments);
    const rows=fxRows(spM),un=rows.filter(r=>!r.paid);if(!un.length)return;
    const sug=un.reduce((a,r)=>a+(String(r.amt)!==""?n(r.amt):n(r.sug)),0),m=$("#fxCard .chd .muted");
    if(m)m.insertAdjacentHTML("afterend",`<span class="fxsum">${un.length} chưa trả${sug?` · gợi ý ${money(sug)}`:""}</span><button type="button" class="btn fxallb" data-fxall>Trả hết</button>`);
    const bt=$("#fxCard [data-fxall]");if(bt)bt.onclick=e=>{e.stopPropagation();fxPayAll()};
  };
}
// 8) nút + ở Tổng quan mở menu nhỏ: Ghi chi · Thêm hàng · Clock In/Out
{
  document.body.insertAdjacentHTML("beforeend",'<div id="fabMenu" class="fabmenu hidden"><button type="button" data-fm="spend">💵 Ghi khoản chi</button><button type="button" data-fm="item">📦 Thêm hàng</button><button type="button" data-fm="clock"></button></div>');
  const fm=$("#fabMenu"),fab=$("#fab"),old=fab.onclick;
  const uf=updateFab;
  updateFab=function(){uf.apply(this,arguments);const m=($$("#side button").find(b=>b.classList.contains("on"))||{dataset:{}}).dataset.mod;if(m==="home"){fab.classList.remove("hidden");fab.dataset.m="home"}else fm.classList.add("hidden")};
  fab.onclick=e=>{
    if(fab.dataset.m!=="home"){fm.classList.add("hidden");return old.call(fab,e)}
    fm.querySelector('[data-fm="clock"]').textContent=DB.clock?"⏹ Clock Out":"▶ Clock In";
    fm.classList.toggle("hidden");fab.classList.toggle("open",!fm.classList.contains("hidden"));
  };
  fm.onclick=e=>{
    const b=e.target.closest("[data-fm]");if(!b)return;fm.classList.add("hidden");fab.classList.remove("open");
    const k=b.dataset.fm;
    if(k==="spend"){showMod("spend");qaOpen()}
    else if(k==="item"){showMod("ebay");$('#ebTabs [data-eb="kho"]').click();$("#new").click()}
    else{const late=clockLate();if(late)showMod("work");$("#clockBtn").click();renderHome();if(!late)toast(DB.clock?"Đã Clock In":"Đã Clock Out, ca đã lưu")}
  };
  document.addEventListener("click",e=>{if(!fm.classList.contains("hidden")&&!e.target.closest("#fabMenu,#fab")){fm.classList.add("hidden");fab.classList.remove("open")}});
}
// 11) nhớ tab lần trước
{
  const sm=showMod;let first=true;
  showMod=function(m){
    if(first){first=false;let h="",lm="";try{h=location.hash;lm=localStorage.getItem("lastMod")||""}catch(e){}
      if(m==="home"&&h!=="#today"&&S().startPage!=="today"&&["ebay","spend","work","set"].includes(lm))m=lm}
    sm.call(this,m);
    if(["home","ebay","spend","work","set"].includes(m))try{localStorage.setItem("lastMod",m)}catch(e){}
  };
}
// 10) vuốt trái/phải ở vùng trống để đổi tab trên phone
{
  const ORD=["home","ebay","spend","work"];let s=null;
  const skip=t=>t.closest("input,select,textarea,button,a,.exrow,.chart,svg,dialog,.oc,.subnav,.tdo,.lrow,.ccrow,.day,table,.fabmenu");
  document.querySelector("main").addEventListener("touchstart",e=>{s=e.touches.length===1&&!skip(e.target)?{x:e.touches[0].clientX,y:e.touches[0].clientY,t:Date.now()}:null},{passive:true});
  document.querySelector("main").addEventListener("touchend",e=>{
    if(!s||document.querySelector("dialog[open]"))return;const dx=e.changedTouches[0].clientX-s.x,dy=e.changedTouches[0].clientY-s.y,dt=Date.now()-s.t;s=null;
    if(dt>600||Math.abs(dx)<90||Math.abs(dy)>45)return;
    const m=($$("#side button").find(b=>b.classList.contains("on"))||{dataset:{}}).dataset.mod,i=ORD.indexOf(m);if(i<0)return;
    const j=i+(dx<0?1:-1);if(j<0||j>=ORD.length)return;showMod(ORD[j]);scrollTo(0,0);
  });
}

// số phiên bản trong Cài đặt (để biết điện thoại đã nhận bản mới chưa)
{
  const rs=renderSet;renderSet=function(){rs.apply(this,arguments);$("#appVer").textContent="Phiên bản "+APP_VER};
}
// iPhone: bàn phím mở thì trang bị đẩy lên; dời hộp hỏi theo vùng đang nhìn thấy
if(window.visualViewport){
  const vv=visualViewport,fix=()=>{for(const d of $$("dialog.ask[open]"))d.style.transform=vv.offsetTop>0?`translateY(${vv.offsetTop}px)`:""};
  vv.addEventListener("resize",fix);vv.addEventListener("scroll",fix);
  const sm=HTMLDialogElement.prototype.showModal;HTMLDialogElement.prototype.showModal=function(){sm.apply(this,arguments);fix()};
}

/* v1.9.91: chỉ trên app PC (Electron): so phiên bản với bản web (GitHub Pages, cùng mã nguồn).
   v1.9.99: exe có updCheck/updApply → hỏi "Có bản cập nhật mới" + nút Cập nhật ngay (tự tải, ghi đè mã app, mở lại;
   dữ liệu nằm ở thư mục data riêng nên không bị đụng). "Để sau" = ẩn tới lần mở app sau. */
{
  const isPC=!!(window.api&&window.api.info&&window.api.info.electron),auto=isPC&&typeof API.updCheck==="function",URL_V="https://bushloc.github.io/quan-ly-app/js/storage.js";
  const vn=v=>String(v||"").split(".").map(x=>+x||0),newer=(a,b)=>{const x=vn(a),y=vn(b);for(let i=0;i<Math.max(x.length,y.length);i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0)}return false};
  let webVer="",inf=null,later=false,busy=false,err="";
  const has=()=>auto?!!(inf&&inf.has):!!(webVer&&newer(webVer,APP_VER));
  const nv=()=>auto?(inf&&inf.v)||"":webVer;
  const hint=()=>!auto?"Build lại exe từ file zip mới nhất để PC giống iPhone.":inf.why==="electron"?"Bản này cần build lại exe một lần (đổi bản Electron).":inf.why==="dev"?"Đang chạy bằng npm start: tải mã nguồn mới về.":"";
  const bar=()=>{
    const b=$("#updBar");if(b)b.remove();
    if(!has()||(later&&!busy&&!err))return;
    if(!auto){let hid="";try{hid=localStorage.getItem("updHide")||""}catch(e){}if(hid===webVer)return}
    const v=esc(nv()),h=hint();
    const msg=busy?`⏳ Đang tải bản <b>v${v}</b>… app sẽ tự mở lại, dữ liệu giữ nguyên.`:err?`⚠️ Cập nhật chưa được: ${esc(err)}`:`🆕 Có bản cập nhật mới <b>v${v}</b> (máy này v${APP_VER}).${h?" "+h:""}`;
    const btns=busy?"":(auto&&inf.can?`<button type="button" class="btn primary" id="updGo">${err?"Thử lại":"Cập nhật ngay"}</button>`:"")+`<button type="button" class="btn" id="updX">${auto&&inf.can?"Để sau":"✕"}</button>`;
    document.body.insertAdjacentHTML("afterbegin",`<div id="updBar" class="updbar"><span>${msg}</span><span class="updbtns">${btns}</span></div>`);
    const go=$("#updGo");if(go)go.onclick=apply;
    const x=$("#updX");if(x)x.onclick=()=>{later=true;err="";if(!auto){try{localStorage.setItem("updHide",webVer)}catch(e){}}$("#updBar").remove()};
  };
  const line=()=>{
    const sv=$("#appVer");if(!sv)return;
    sv.innerHTML="Phiên bản "+esc(APP_VER)+(has()?` · <b>có bản mới ${esc(nv())}</b>`:"")+(auto?` <button type="button" class="btn updchk" id="updChk">${has()&&inf.can?"Cập nhật ngay":"Kiểm tra cập nhật"}</button>`:"");
    const c=$("#updChk");if(c)c.onclick=async()=>{if(has()&&inf.can)return apply();c.disabled=true;c.textContent="Đang kiểm tra…";await check();if(!has())say(inf?"Máy này đang dùng bản mới nhất (v"+APP_VER+").":"Không kiểm tra được (mất mạng?). Thử lại sau.");line()};
  };
  const show=()=>{bar();line()};
  async function apply(){
    if(busy)return;busy=true;err="";later=false;show();
    try{saveNow()}catch(e){}
    try{qlog("Tự cập nhật lên v"+nv());await API.updApply()}  // thành công: app tự đóng rồi mở lại
    catch(e){busy=false;err=String(e&&e.message||e).replace(/^Error invoking remote method '\w+': (Error: )?/,"");show()}
  }
  const check=async()=>{
    if(auto){try{inf=await API.updCheck();show()}catch(e){inf=null}return}
    try{const r=await fetch(URL_V+"?t="+Date.now(),{cache:"no-store"});if(!r.ok)return;const m=/APP_VER="([\d.]+)"/.exec(await r.text());if(m){webVer=m[1];show()}}catch(e){}
  };
  if(isPC){setTimeout(check,4000);setInterval(check,6*3600e3);const rs=renderSet;renderSet=function(){const r=rs.apply(this,arguments);show();return r}}
}


;
/* ==== js/more.js ==== */

/* ===== v1.9.30: kéo để đồng bộ, số trên biểu tượng app, biểu đồ chi, nhập nhanh, lịch tháng giờ làm ===== */
const unacc=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").toLowerCase();
const curMod=()=>{const d=$("main>div[id^=mod-]:not(.hidden)");return d?d.id.slice(4):"home"};

/* 2) Kéo xuống ở đầu trang để đồng bộ (điện thoại) */
(()=>{
  const ind=document.createElement("div");ind.id="ptr";document.body.appendChild(ind);
  let y0=null,x0=0,dy=0,busy=false;const TH=80;
  const top0=()=>(window.scrollY||document.documentElement.scrollTop||0)<=0;
  const can=()=>innerWidth<=760&&!busy&&!document.querySelector("dialog[open]")&&top0();
  const show=(t,p)=>{ind.textContent=t;ind.className="on"+(p?" "+p:"");};
  const hide=()=>{ind.className="";};
  addEventListener("touchstart",e=>{if(e.touches.length!==1||!can()){y0=null;return}y0=e.touches[0].clientY;x0=e.touches[0].clientX;dy=0},{passive:true});
  addEventListener("touchmove",e=>{
    if(y0==null)return;const t=e.touches[0];dy=t.clientY-y0;
    if(Math.abs(t.clientX-x0)>Math.abs(dy)||dy<0||!top0()){y0=null;hide();return}
    if(dy>12){show(dy>TH?"↻ Thả tay để đồng bộ":"↓ Kéo thêm để đồng bộ",dy>TH?"ready":"");ind.style.setProperty("--p",Math.min(1,dy/TH))}
  },{passive:true});
  addEventListener("touchend",async()=>{
    if(y0==null)return;y0=null;if(dy<=TH){hide();return}
    busy=true;show("Đang đồng bộ…","busy");typeof vibrate==="function"&&vibrate(10);
    let msg="✓ Đã cập nhật";
    try{if(typeof cget==="function"&&cget().on){await cloudSync();if(cloudErr)msg="⚠ "+cloudErr}else msg="✓ Đã làm mới (chưa bật đồng bộ cloud)"}catch(e){msg="⚠ Lỗi đồng bộ"}
    try{showMod(curMod())}catch(e){}
    show(msg,"done");setTimeout(()=>{hide();busy=false},1300);
  },{passive:true});
})();

/* 3) Số việc cần xử lý trên biểu tượng app (iPhone: cần mở từ màn hình chính + cho phép thông báo) */
function badgeCount(){
  if(typeof DB==="undefined"||!DB.items)return 0;
  const nowM=mKey(new Date());let c=ordersOf(DB.items.filter(i=>i.status!=="kho")).filter(o=>o.stage==="ship").length;
  for(const x of ccCards()){const [st]=cardState(x,nowM);if(st==="late"||st==="soon")c++}
  return c;
}
let lastBadge=-1;
function appBadge(force){
  if(!("setAppBadge" in navigator))return;
  if(S().appBadge===false){if(lastBadge!==0){lastBadge=0;navigator.clearAppBadge&&navigator.clearAppBadge().catch(()=>{})}return}
  const c=badgeCount();if(c===lastBadge&&!force)return;lastBadge=c;
  (c?navigator.setAppBadge(c):navigator.clearAppBadge()).catch(()=>{});
}
setInterval(()=>appBadge(),5000);
document.addEventListener("visibilitychange",()=>{if(document.hidden)appBadge(true)});
(()=>{
  const box=document.createElement("div");box.className="card";box.id="badgeSet";
  box.innerHTML=`<h3 style="margin-top:0">🔴 Số trên biểu tượng app</h3><p class="muted" style="margin:0 0 8px;font-size:13.5px">Hiện số việc cần xử lý (đơn cần ship + thẻ sắp/quá hạn) trên biểu tượng app ở màn hình chính.</p><div class="row"><button type="button" class="btn" id="badgeBtn"></button><span class="muted" id="badgeSt" style="font-size:13px"></span></div>`;
  $("#mod-set").appendChild(box);
  const ui=()=>{
    const sup="setAppBadge" in navigator,perm=typeof Notification!=="undefined"?Notification.permission:"none",on=S().appBadge!==false;
    const b=$("#badgeBtn"),st=$("#badgeSt");
    if(!sup){b.style.display="none";st.textContent="Máy/trình duyệt này chưa hỗ trợ. Trên iPhone: mở app từ biểu tượng màn hình chính (iOS 16.4 trở lên).";return}
    b.style.display="";
    if(perm==="default"){b.textContent="Bật";st.textContent="Cần cho phép thông báo một lần."}
    else if(perm==="denied"){b.style.display="none";st.textContent="Thông báo đang bị chặn. Vào Cài đặt iPhone › Thông báo › Quản Lý để bật lại."}
    else{b.textContent=on?"Tắt":"Bật";st.textContent=on?`Đang bật · hiện ${badgeCount()}`:"Đang tắt"}
  };
  $("#badgeBtn").onclick=async()=>{
    if(typeof Notification!=="undefined"&&Notification.permission==="default"){try{await Notification.requestPermission()}catch(e){}S().appBadge=true}
    else S().appBadge=S().appBadge===false;
    save();appBadge(true);ui();
  };
  const rs=renderSet;renderSet=function(){rs.apply(this,arguments);ui()};
})();

/* 7) Biểu đồ tròn chi theo danh mục + bấm để xem chi tiết */
let pieSel=null;
function spCatData(){
  const by={},ids={};
  for(const e of expOf(spM))if(isChi(e)){const k=e.type==="co"?"📌 Chi cố định":e.cat||"Khác";by[k]=(by[k]||0)+n(e.amount);(ids[k]??=[]).push(e)}
  return {rows:Object.entries(by).filter(r=>r[1]>0).sort((a,b)=>b[1]-a[1]),ids};
}
const pieCol=i=>i<7?`var(--s${i+1})`:"var(--s0)";
function pieSvg(rows){
  const tot=rows.reduce((a,r)=>a+r[1],0),R=52,C=2*Math.PI*R,gap=rows.length>1?2:0;let off=0;
  const segs=rows.map(([k,v],i)=>{const L=v/tot*C,d=Math.max(.01,L-gap),s=`<circle class="pseg${pieSel&&pieSel!==k?" dim":""}${pieSel===k?" sel":""}" data-pk="${esc(k)}" r="${R}" cx="70" cy="70" stroke="${pieCol(i)}" stroke-dasharray="${d} ${C-d}" stroke-dashoffset="${-off}"><title>${esc(k)}: ${money(v)} (${Math.round(v/tot*100)}%)</title></circle>`;off+=L;return s}).join("");
  const sel=pieSel&&rows.find(r=>r[0]===pieSel);
  return `<svg viewBox="0 0 140 140" class="pie" role="img" aria-label="Chi theo danh mục"><g transform="rotate(-90 70 70)">${segs}</g><text x="70" y="64" class="pl">${sel?esc(sel[0].replace(/^📌 /,"").slice(0,14)):"Tổng chi"}</text><text x="70" y="84" class="pv">${money(sel?sel[1]:tot).replace(/\.\d\d$/,"")}</text></svg>`;
}
function pieDetail(ids){
  if(!pieSel||!ids[pieSel])return"";
  const arr=ids[pieSel].slice().sort((a,b)=>b.date.localeCompare(a.date));
  return `<div class="piedet"><div class="pdh"><b>${esc(pieSel)}</b><span class="muted">${arr.length} khoản</span><button type="button" class="mini" data-pclose>✕</button></div>${arr.map(e=>`<div class="pdr" data-pex="${e.id}"><span class="d">${dm(e.date)}</span><span class="t">${esc(e.note||e.cat||"")}</span><b>${money(n(e.amount))}</b></div>`).join("")}</div>`;
}
function renderPie(){
  const body=$("#spCatBody");if(!body)return;
  const {rows,ids}=spCatData();if(pieSel&&!ids[pieSel])pieSel=null;
  $("#spPie")?.remove();
  if(!rows.length)return;
  body.insertAdjacentHTML("afterbegin",`<div id="spPie"><div class="pwrap">${pieSvg(rows)}</div><p class="muted phint">Bấm vào một phần (hoặc một dòng bên dưới) để xem các khoản.</p>${pieDetail(ids)}</div>`);
  // chấm màu + bấm được cho các dòng Chi
  const keys=rows.map(r=>r[0]);if($("#spCatBody .pdot"))return;
  for(const r of [...$("#spCatBody").children]){if(r.matches(".spcr.tot"))break;if(!r.matches(".spcr"))continue;const k=r.querySelector(".k")?.textContent,i=keys.indexOf(k);if(i<0)continue;r.dataset.pk=k;r.classList.add("pick");r.classList.toggle("sel",pieSel===k);r.querySelector(".k").insertAdjacentHTML("afterbegin",`<i class="pdot" style="background:${pieCol(i)}"></i>`)}
}
$("#spCatBody").addEventListener("click",e=>{
  const ex=e.target.closest("[data-pex]");if(ex)return openExpense(ex.dataset.pex);
  if(e.target.closest("[data-pclose]")){pieSel=null;return renderSpend()}
  const p=e.target.closest("[data-pk]");if(!p)return;
  pieSel=pieSel===p.dataset.pk?null:p.dataset.pk;renderSpend();
  if(pieSel)setTimeout(()=>$("#spPie .piedet")?.scrollIntoView({behavior:"smooth",block:"nearest"}),50);
});
$("#spCat summary").textContent="📊 Biểu đồ & chi tiết theo danh mục";

/* 8) Nhập nhanh một dòng: "15 ăn trưa", "+200 bán đồ" */
const QK=[
  ["Ăn uống",["an","uong","an trua","an sang","an toi","com","pho","bun","banh mi","cafe","ca phe","coffee","tra sua","nha hang","do an","di cho","cho","grocery","groceries","pizza","starbucks","mcdonald","mcdonalds","hmart","lunch","dinner","breakfast","food"]],
  ["Xăng",["xang","gas","do xang","uber","lyft","parking","gui xe","toll","sua xe","rua xe","thay nhot","oil change","bus","xe"]],
  ["Hoá đơn",["dien","nuoc","tien dien","tien nuoc","internet","wifi","phone","dien thoai","bill","hoa don","bao hiem","insurance","cable"]],
  ["Nhà",["thue nha","tien nha","rent","nha"]],
  ["Sức khoẻ",["thuoc","bac si","doctor","pharmacy","cvs","walgreens","kham","nha khoa","dentist","gym","vitamin"]],
  ["Giải trí",["phim","movie","netflix","spotify","youtube","game","du lich","di choi","karaoke","nhau"]],
  ["Mua sắm",["walmart","target","amazon","costco","sam","mua","ao","quan","giay","shop","shopping","tjmaxx","ross"]],
];
const QPAIRS=QK.flatMap(([c,ws])=>ws.map(w=>[w,c])).sort((a,b)=>b[0].length-a[0].length);
function qCat(note){
  const t=" "+unacc(note).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim()+" ";if(t.trim()==="")return null;
  // 1) đã từng ghi chú y hệt → dùng lại danh mục cũ
  const old=DB.expenses.slice().reverse().find(e=>e.note&&unacc(e.note).trim()===t.trim()&&DB.cats.includes(e.cat));if(old)return old.cat;
  for(const [w,c] of QPAIRS)if(t.includes(" "+w+" ")){const m=DB.cats.find(x=>unacc(x).startsWith(unacc(c)));if(m)return m}
  return null;
}
function qParse(s){
  const toks=String(s||"").trim().split(/\s+/).filter(Boolean);let amt=null,plus=false,rest=[];
  for(const t of toks){
    const m=amt==null&&t.match(/^([+-]?)\$?(\d{1,3}(?:,\d{3})+|\d+)(?:[.,](\d{1,2}))?\$?$/);
    if(m){amt=parseFloat(m[2].replace(/,/g,"")+(m[3]?"."+m[3]:""));plus=m[1]==="+";continue}
    rest.push(t);
  }
  const note=rest.join(" "),u=unacc(note);
  const type=plus||/^(thu|luong|hoan tien|refund)\b/.test(u)?"thu":"chi";
  return {amt,note,type,cat:qCat(note)};
}
(()=>{
  const f=$("#spForm");
  f.insertAdjacentHTML("afterbegin",`<div class="qwrap"><input name="quick" class="qin" placeholder="⚡ Nhập nhanh: 15 ăn trưa · +200 bán đồ" autocomplete="off" enterkeyhint="done"><div class="qprev muted" id="qPrev"></div></div>`);
  const q=f.quick,pv=$("#qPrev");
  q.addEventListener("input",()=>{
    const v=q.value.trim();if(!v){pv.textContent="";return}
    const r=qParse(v);
    if(r.amt==null||!(r.amt>0)){pv.innerHTML=`Gõ số tiền trước, vd. <b>15 ăn trưa</b>`;return}
    f.amount.value=r.amt;f.type.value=r.type;if(r.cat)f.cat.value=r.cat;f.note.value=r.note;spChips();
    pv.innerHTML=`→ <b class="${r.type==="thu"?"pos":""}">${r.type==="thu"?"Thu":"Chi"} ${money(r.amt)}</b> · ${esc(f.cat.value)}${r.note?` · “${esc(r.note)}”`:""} <span>· Enter để lưu</span>`;
  });
  f.addEventListener("submit",()=>{q.value="";pv.textContent=""});
})();

/* 9) Lịch tháng ở trang Giờ làm */
let calM=null;
function renderCal(){
  const box=$("#wkCal");if(!box)return;
  const mk=calM||monthOf(today()),calc=calcShifts(),t=today(),ws=n(S().weekStart);
  const [y,m]=mk.split("-").map(Number),first=`${mk}-01`,dim=new Date(y,m,0).getDate(),last=`${mk}-${String(dim).padStart(2,"0")}`;
  const lead=(parseD(first).getDay()-ws+7)%7,wk0=weekStartOf(t),wkEnd=addDays(wk0,6);
  const byD={};for(const s of DB.shifts){const c=calc[s.id]||{};const o=byD[s.date]??={h:0,ot:0,hol:0,pto:0};o.h+=c.h||0;o.ot+=c.ot||0;o.hol+=c.hol||0;o.pto+=c.pto||0}
  // ngày nhận check trong tháng
  const pays=new Map(),ratio=netRatio(calc);{let k=Math.floor((dayDiff(first,payStart())-PAY_LAG)/14)-1;for(let i=0;i<5;i++,k++){const pp=payPeriod(k);if(pp.pay>=first&&pp.pay<=last)pays.set(pp.pay,payNet(pp,calc,ratio))}}
  const f1=v=>{v=+(+v).toFixed(1);return v%1?v.toFixed(1):String(v)},lim=n(S().otAfter)||40;
  const payLab=p=>p.v>0?(p.v>=1000?"$"+(p.v/1000).toFixed(1).replace(/\.0$/,"")+"k":"$"+Math.round(p.v))+(p.est?"":" ✓"):"Lương";
  let h=`<div class="calh"><button type="button" class="btn" data-cm="-1" aria-label="Tháng trước">‹</button><b>${mLabel(mk)}</b><button type="button" class="btn" data-cm="1" aria-label="Tháng sau">›</button></div><div class="wcw">`;
  for(let k=0;k<7;k++)h+=`<span>${DOW[(ws+k)%7]}</span>`;
  h+=`</div>`;
  // mỗi tuần một thẻ; tổng tuần tính cả 7 ngày (kể cả ngày thuộc tháng bên cạnh), khớp cách tính OT
  for(let w0=addDays(first,-lead);w0<=last;w0=addDays(w0,7)){
    const we=addDays(w0,6),W={h:0,ot:0,hol:0,pto:0};
    for(let k=0;k<7;k++){const o=byD[addDays(w0,k)];if(o){W.h+=o.h;W.ot+=o.ot;W.hol+=o.hol;W.pto+=o.pto}}
    // đầu thẻ: tổng giờ được trả = thường + OT + Holiday + PTO; thanh chia màu, vạch ở mốc OT
    const rg=W.h-W.ot,tot=W.h+W.hol+W.pto,sc=Math.max(lim,tot),pc=v=>(v/sc*100).toFixed(2)+"%";
    const seg=[["rg",rg,"thường"],["ot",W.ot,"OT"],["hol",W.hol,"Holiday"],["pto",W.pto,"PTO"]].filter(x=>x[1]>0.001);
    const fut=w0>wkEnd&&tot<0.001; // tuần chưa tới, chưa có gì: thu gọn
    // Chép tuần trước: tuần này / tuần trước, các ngày đã qua còn trống (bỏ ngày lễ)
    let cp=0;if(!fut&&w0<=t&&w0>=addDays(wk0,-7)){const hs=new Set(DB.shifts.map(s=>s.date));for(const s of DB.shifts){if(isLeave(s)||s.date<addDays(w0,-7)||s.date>addDays(w0,-1))continue;const d=addDays(s.date,7);if(d<=t&&!hs.has(d)&&!holOn(d)){hs.add(d);cp++}}}
    h+=`<div class="wk${W.ot>0?" r":""}${w0===wk0?" now":""}${fut?" fut":""}"><div class="wkt"><span class="rg">${dm(w0)} – ${dm(we)}</span>${fut?"":`<b>${f1(tot)}<small>h</small></b>`}</div>${fut?"":`<div class="wkb">${seg.map(x=>`<i class="${x[0]}" style="width:${pc(x[1])}"></i>`).join("")}<u style="left:${pc(lim)}" title="${lim}h"></u></div>`}${seg.length?`<div class="wks">${seg.map((x,k)=>`${k?`<s>+</s>`:""}<span class="${x[0]}"><i></i>${f1(x[1])} ${x[2]}</span>`).join("")}</div>`:""}${cp?`<button type="button" class="wkcp" data-wkcp="${w0}">⧉ Chép tuần trước · ${cp} ngày</button>`:""}<div class="wkg">`;
    for(let k=0;k<7;k++){const ds=addDays(w0,k);
      if(ds<first||ds>last){h+=`<span></span>`;continue}
      const o=byD[ds]||{h:0,ot:0,hol:0,pto:0},tot=o.h+o.hol+o.pto,pay=pays.get(ds),hd=holOn(ds);
      const ty=o.ot>0?"ot":o.h>0?"w":o.hol>0?"hol":o.pto>0?"pto":ds<t?"off":"fut";
      const sub=o.ot>0?`+${f1(o.ot)} OT`:o.h>0&&o.hol?"+Holiday":o.h>0&&o.pto?"+PTO":ty==="hol"?(hd?hd.sh:"Holiday"):ty==="pto"?"PTO":hd?hd.sh:"";
      h+=`<button type="button" class="dc ${ty}${ds===t?" td":""}${pay?" pay":""}${hd?" hd":""}" data-cd="${ds}" title="${[hd?"🎉 "+hd.nm:"",pay?`Ngày nhận check · ${pay.est?"ước tính ":""}${money(pay.v)}`:""].filter(Boolean).join(" · ")}">${pay?`<i class="pm">${payLab(pay)}</i>`:""}<span class="n">${+ds.slice(8)}</span><span class="p">${tot?f1(tot):hd?"🎉":ty==="fut"&&!fut?"·":""}</span><span class="o">${esc(sub)}</span></button>`}
    h+=`</div></div>`}
  h+=`<div class="calk"><span><i class="k w"></i>Ca làm</span><span><i class="k ot"></i>OT</span><span><i class="k hol"></i>Holiday</span><span><i class="k pto"></i>PTO</span><span><i class="k pay"></i>Lương</span><span>🎉 Ngày lễ</span></div>`;
  {const nh=nextHol(t,90);if(nh)h+=`<button type="button" class="calhol" data-cd="${nh.d}">🎉 Lễ sắp tới: <b>${esc(nh.nm)}</b> · ${dowl(nh.d)} ${dmy(nh.d)} · ${nh.k===0?"hôm nay":nh.k===1?"ngày mai":`còn ${nh.k} ngày`}</button>`}
  box.innerHTML=h;
  renderMonthChecks(mk,calc);
}
$("#mod-work").addEventListener("click",e=>{
  const nav=e.target.closest("#wkCal [data-cm]");if(nav){calM=mShift(calM||monthOf(today()),+nav.dataset.cm);return renderWork()}
  const cpb=e.target.closest("#wkCal [data-wkcp]");if(cpb)return copyPrevWeek(cpb.dataset.wkcp);
  const c=e.target.closest("#wkCal [data-cd]");if(!c)return;
  const d=c.dataset.cd;
  if(c.classList.contains("pay"))return openPay(d);
  const ss=DB.shifts.filter(s=>s.date===d).sort((a,b)=>(isLeave(a)-isLeave(b))||String(a.start).localeCompare(String(b.start)));
  // ngày lễ chưa ghi gì: mở sẵn Holiday 8h có tên ngày lễ
  const hd=holOn(d);
  if(!ss.length&&hd){openShift(null,d,"hol");$("#shForm").note.value=hd.nm;return}
  ss.length?openShift(ss[0].id):openShift(null,d);
});
// chép các ca làm của tuần trước sang ngày tương ứng tuần này (chỉ ngày đã qua, còn trống, không phải ngày lễ)
function copyPrevWeek(w0){
  const t=today(),hs=new Set(DB.shifts.map(s=>s.date)),add=[];
  for(const s of DB.shifts){if(isLeave(s)||s.date<addDays(w0,-7)||s.date>addDays(w0,-1))continue;const d=addDays(s.date,7);
    if(d<=t&&!hs.has(d)&&!holOn(d)){hs.add(d);add.push({id:uid(),date:d,kind:"work",start:s.start,end:s.end,brk:n(s.brk),note:""})}}
  if(!add.length)return;DB.shifts.push(...add);save();renderWork();
  toast(`Đã chép ${add.length} ca từ tuần trước`,()=>{const ids=new Set(add.map(x=>x.id));DB.shifts=DB.shifts.filter(s=>!ids.has(s.id));save();renderWork()});
}
{const rw=renderWork;renderWork=function(){if(!calM)calM=monthOf(today());const r=rw.apply(this,arguments);renderCal();return r}}
{const rs=renderSpend;renderSpend=function(){const r=rs.apply(this,arguments);renderPie();return r}}

/* eBay cả năm theo tháng (Tổng quan) */
let ebY=null,ebYOpen=false;
function ebYear(yr){
  const ms=Array.from({length:12},(_,i)=>`${yr}-${String(i+1).padStart(2,"0")}`);
  const rows=ms.map(mk=>{
    const sold=DB.items.filter(i=>i.status==="ban"&&monthOf(i.saleDate)===mk),ret=DB.items.filter(i=>i.status==="tra"&&monthOf(i.saleDate)===mk);
    const s=k=>sold.reduce((a,i)=>a+k(i),0);
    return {mk,orders:ordersOf(sold).length,items:sold.length,sale:s(i=>n(i.price)+chargeShare(i)),fees:s(i=>n(i.fees)),ship:s(shipShare),cost:s(i=>n(i.cost)),profit:s(i=>profit(i)||0),ret:ret.length,refund:ret.reduce((a,i)=>a+n(i.refund),0)};
  });
  const T=rows.reduce((a,r)=>{for(const k in r)if(k!=="mk")a[k]=(a[k]||0)+r[k];return a},{});
  return {rows,T};
}
function ebYearHtml(){
  const yrs=[...new Set(DB.items.filter(i=>i.status!=="kho"&&i.saleDate).map(i=>+i.saleDate.slice(0,4)))].sort(),cy=new Date().getFullYear();
  if(!ebY)ebY=cy;
  const {rows,T}=ebYear(ebY),now=mKey(new Date()),act=rows.filter(r=>r.items||r.ret);
  const mx=Math.max(1,...rows.map(r=>Math.abs(r.profit))),best=act.length?act.reduce((a,r)=>r.profit>a.profit?r:a):null;
  const nm=act.length?rows.filter(r=>r.mk<=now||r.items).length:0;
  const canP=yrs.some(y=>y<ebY),canN=ebY<Math.max(cy,...yrs);
  const row=r=>`<button type="button" class="eyr${r.items||r.ret?"":" z"}" data-eym="${r.mk}"${r.items||r.ret?"":" disabled"}><span class="m">T${+r.mk.slice(5)}</span><span class="pb"><i class="${r.profit<0?"neg":""}" style="width:${Math.abs(r.profit)/mx*100}%"></i></span><b class="${r.profit>=0?"pos":"neg"}">${r.items||r.ret?money(r.profit):"—"}</b>${r.items||r.ret?`<small>${r.orders} đơn · bán ${money(r.sale)} · phí ${money(r.fees)} · ship ${money(r.ship)} · vốn ${money(r.cost)}</small>`:""}</button>`;
  return `<details class="ebyd"${ebYOpen?" open":""}><summary><span>📦 eBay cả năm ${ebY}</span><b class="${T.profit>=0?"pos":"neg"}">${money(T.profit)}</b><span class="chev">▾</span></summary>
  <div class="eyh"><button type="button" class="btn" data-ey="-1"${canP?"":" disabled"}>‹</button><b>${ebY}</b><button type="button" class="btn" data-ey="1"${canN?"":" disabled"}>›</button><button type="button" class="btn" id="eyCsv">⬇ Tải CSV</button></div>
  ${act.length?`<div class="eyl">${rows.map(row).join("")}</div>
  <div class="eyt"><div><span>Đơn</span><b>${T.orders}</b></div><div><span>Tiền bán</span><b>${money(T.sale)}</b></div><div><span>Phí eBay</span><b>−${money(T.fees)}</b></div><div><span>Ship bạn trả</span><b>−${money(T.ship)}</b></div><div><span>Vốn</span><b>−${money(T.cost)}</b></div><div class="big"><span>Lãi cả năm</span><b class="${T.profit>=0?"pos":"neg"}">${money(T.profit)}</b></div></div>
  <p class="muted eyn">TB mỗi tháng <b>${money(nm?T.profit/nm:0)}</b>${best&&best.profit>0?` · cao nhất <b>T${+best.mk.slice(5)}</b> (${money(best.profit)})`:""}<br>Bấm một tháng để xem các đơn đã bán.</p>`
  :`<p class="muted">Năm ${ebY} chưa có đơn bán.</p>`}</details>`;
}
function ebYearCsv(){
  const {rows,T}=ebYear(ebY),f=v=>(Math.round(v*100)/100).toFixed(2);
  const L=[["Thang","So don","So mon","Tien ban","Phi eBay","Ship tra","Von","Lai"].join(",")];
  for(const r of rows)L.push([r.mk,r.orders,r.items,f(r.sale),f(r.fees),f(r.ship),f(r.cost),f(r.profit)].join(","));
  L.push(["Tong "+ebY,T.orders,T.items,f(T.sale),f(T.fees),f(T.ship),f(T.cost),f(T.profit)].join(","));
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+L.join("\r\n")],{type:"text/csv"}));a.download=`ebay-${ebY}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
}
(()=>{
  $("#homeYear").insertAdjacentHTML("afterend",`<div class="card hsec" id="homeEbY"></div>`);
  const box=$("#homeEbY");
  box.addEventListener("toggle",e=>{if(e.target.matches("details.ebyd"))ebYOpen=e.target.open},true);
  box.addEventListener("click",e=>{
    const y=e.target.closest("[data-ey]");if(y){ebY+=+y.dataset.ey;box.innerHTML=ebYearHtml();return}
    if(e.target.closest("#eyCsv"))return ebYearCsv();
    const m=e.target.closest("[data-eym]");if(!m)return;
    $("#q").value="";showMod("ebay");$("#ebMonth").value=m.dataset.eym;$('#ebTabs [data-eb="done"]').click();scrollTo({top:0});
  });
  const rh=renderHome;renderHome=function(){const r=rh.apply(this,arguments);box.innerHTML=ebYearHtml();return r};
})();

/* Khung Check: bấm ngày lương trên lịch để xem kỳ và nhập số thực nhận thật */
let pcCur=null;
function openPay(payDate){
  const k=Math.round((dayDiff(payDate,payStart())-PAY_LAG)/14),pp=payPeriod(k);if(pp.pay!==payDate)return;
  pcCur=pp;const calc=calcShifts(),c=periodSum(pp,calc),e=payRec(pp),has=payHas(e),est=c.pay*netRatio(calc);
  $("#pcTitle").textContent=`💵 Check ${dowl(pp.pay)} ${dmy(pp.pay)}`;
  $("#pcInfo").innerHTML=`<div class="pci"><div><span>Kỳ lương</span><b>${dmy(pp.st)} – ${dmy(pp.en)}</b></div><div><span>Giờ thường</span><b>${fh(c.reg)}</b></div><div><span>Giờ OT</span><b class="${c.ot>0?"neg":""}">${fh(c.ot)}</b></div>${c.hol?`<div><span>Holiday</span><b>${fh(c.hol)}</b></div>`:""}${c.pto?`<div><span>PTO</span><b>${fh(c.pto)}</b></div>`:""}<div><span>Trước thuế</span><b>${money(c.pay)}</b></div><div><span>${has?"Đã nhập":"Ước tính thực nhận"}</span><b class="pos">${has?money(n(e.amount)):"~"+money(est)}</b></div></div>`;
  const f=$("#pcForm");f.net.value=has?e.amount:"";f.net.placeholder=est.toFixed(2);
  $("#pcClear").style.display=has?"":"none";
  $("#pcShift").textContent=DB.shifts.some(s=>s.date===payDate)?"✏️ Sửa ca ngày này":"+ Thêm ca ngày này";
  $("#pcDlg").showModal();
}
function pcSave(v){
  const pp=pcCur;if(!pp)return;let e=payRec(pp);
  if(!e){if(v==="")return;e={id:"pay_"+pp.st,type:"pay",st:pp.st,date:pp.pay,cat:"💵 Lương",note:"Check lương",amount:""};DB.expenses.push(e)}
  e.amount=v===""?"":n(v);e.gross=periodSum(pp,calcShifts()).pay;save();
}
$("#pcForm").onsubmit=ev=>{ev.preventDefault();pcSave($("#pcForm").net.value.trim());$("#pcDlg").close();renderWork();typeof toast==="function"&&toast("Đã lưu số thực nhận")};
$("#pcClear").onclick=()=>{pcSave("");$("#pcDlg").close();renderWork()};
$("#pcShift").onclick=()=>{const d=pcCur&&pcCur.pay;$("#pcDlg").close();if(!d)return;const ss=DB.shifts.filter(s=>s.date===d).sort((a,b)=>(isLeave(a)-isLeave(b))||String(a.start).localeCompare(String(b.start)));ss.length?openShift(ss[0].id):openShift(null,d)};

/* Thẻ Check theo tháng của lịch: mỗi check nhận trong tháng 1 dòng, bấm để nhập số thật */
function renderMonthChecks(mk,calc){
  const box=$("#wkCheck");if(!box)return;
  const first=`${mk}-01`,ratio=netRatio(calc),rows=[];
  let k=Math.floor((dayDiff(first,payStart())-PAY_LAG)/14)-1;
  for(let i=0;i<5;i++,k++){const pp=payPeriod(k);if(monthOf(pp.pay)===mk)rows.push(pp)}
  let tot=0,anyEst=false;
  const body=rows.map(pp=>{const q=payNet(pp,calc,ratio),pj=q.est?payProj(pp,calc,ratio):null,v=pj?pj.v:q.v;tot+=v;if(q.est)anyEst=true;
    return `<button type="button" class="mcr${q.est?"":" got"}" data-pay="${pp.pay}"><span class="d">${dowl(pp.pay)} ${dmy(pp.pay)}</span><span class="k">kỳ ${dmy(pp.st)}–${dmy(pp.en)}${pj?` · <i class="pj">dự kiến</i>`:""}</span><b class="${q.est?"est":"pos"}">${pj?"≈"+money(pj.v):q.est&&!q.v?"—":(q.est?"~":"")+money(q.v)+(q.est?"":" ✓")}</b></button>`}).join("");
  box.innerHTML=`<div class="mch"><span>💵 Check ${mLabel(mk).toLowerCase()}</span><b class="pos">${rows.length&&tot>0?(anyEst?"~":"")+money(tot):"—"}</b></div>${body||`<p class="muted" style="margin:4px 0 0">Không có check trong tháng này.</p>`}`;
}
$("#wkCheck").addEventListener("click",e=>{const r=e.target.closest("[data-pay]");if(r)openPay(r.dataset.pay)});

/* Cài đặt: chia nhóm, mỗi mục thu gọn, bấm tiêu đề mới mở (mở 1 mục 1 lúc) */
(()=>{
  const box=$("#mod-set");if(!box)return;
  const cards=[...box.querySelectorAll(":scope>.card")],ttl=c=>(c.querySelector("h3")||{}).textContent||"";
  const G=[["Lương & chi tiêu",["Lương","Chi cố định","Thẻ tín dụng"]],["eBay",["Phí eBay"]],["Đầu tư",["Giá cổ phiếu","Nhắc góp Roth"]],["Dữ liệu",["Đồng bộ","Apple Pay","Sao lưu"]],["Ứng dụng",["Giao diện","Số trên biểu tượng"]]];
  const used=new Set(),anchor=$("#appVer");
  for(const [g,ks] of G){
    const hd=document.createElement("div");hd.className="setgrp";hd.textContent=g;
    box.insertBefore(hd,anchor);
    for(const k of ks){const c=cards.find(x=>!used.has(x)&&ttl(x).includes(k));if(c){used.add(c);box.insertBefore(c,anchor)}}
  }
  for(const c of cards)if(!used.has(c))box.insertBefore(c,anchor); // mục khác (nếu có) cuối nhóm Ứng dụng
  for(const c of cards){const h=c.querySelector("h3");if(!h)continue;c.classList.add("acc");h.classList.add("acch");h.setAttribute("role","button");h.tabIndex=0;h.insertAdjacentHTML("beforeend",'<span class="accs"></span><span class="accv">›</span>')}
  const tog=c=>{const o=!c.classList.contains("open");cards.forEach(x=>x.classList.remove("open"));if(o){c.classList.add("open");setTimeout(()=>c.scrollIntoView({block:"start",behavior:"smooth"}),30)}};
  box.addEventListener("click",e=>{const h=e.target.closest(".acch");if(h)tog(h.closest(".acc"))});
  box.addEventListener("keydown",e=>{const h=e.target.closest(".acch");if(h&&(e.key==="Enter"||e.key===" ")){e.preventDefault();tog(h.closest(".acc"))}});
  // nút "đi tới cài đặt" ở trang khác: mở luôn mục đó
  window.openSet=id=>{const c=$("#"+id);if(c&&!c.classList.contains("open"))tog(c)};
  document.addEventListener("click",e=>{const b=e.target.closest("#fxGo,#ccGo");if(b)setTimeout(()=>openSet(b.id==="fxGo"?"fxSet":"cardSet"),0)});
  // tóm tắt giá trị hiện tại cạnh tiêu đề
  const sums=()=>{
    const put=(k,t)=>{const c=cards.find(x=>ttl(x).includes(k));if(c){const s=c.querySelector(".accs");if(s)s.textContent=t||""}};
    try{put("Lương",`$${n(S().wage)}/h · OT sau ${n(S().otAfter)||40}h`)}catch(e){}
    try{put("Chi cố định",`${fxTpl().length} khoản`)}catch(e){}
    try{put("Thẻ tín dụng",`${cards_().length} thẻ`)}catch(e){}
    try{const t=($("#cloudSt")||{}).textContent||"";put("Đồng bộ",/Đã kết nối/.test(t)?"Đã kết nối":"Chưa kết nối")}catch(e){}
    try{put("Phí eBay",$("#pct")&&$("#pct").value?$("#pct").value+"%":"")}catch(e){}
    try{put("Giao diện",S().theme==="light"?"Sáng":S().theme==="dark"?"Tối":"Tự động")}catch(e){}
    try{put("Số trên biểu tượng",S().appBadge?"Bật":"Tắt")}catch(e){}
  };
  const cards_=()=>Array.isArray(S().cards)?S().cards:[];
  const rs=renderSet;renderSet=function(){const r=rs.apply(this,arguments);sums();return r};
  sums();
})();

/* Tổng kết tháng: 10 ngày đầu tháng mới hiện thẻ tổng kết tháng trước ở Tổng quan; bấm ✕ để ẩn */
function recapHtml(mk){
  const calc=calcShifts(),s=monthStats(mk,calc),p=monthStats(mShift(mk,-1),calc),pm=mShift(mk,-1);
  const inc=x=>x.ebay+x.wage+x.thu,cmp=(a,b,good)=>{if(!b)return "";const d=Math.round((a-b)/Math.abs(b)*100);if(!d)return `<small class="rc">=</small>`;const up=d>0,ok=good?up:!up;return `<small class="rc ${ok?"up":"dn"}">${up?"▲":"▼"}${Math.abs(d)}%</small>`};
  // chi theo danh mục (top 3)
  const by=new Map();for(const e of DB.expenses)if(isChi(e)&&monthOf(e.date)===mk){const k=e.type==="co"?"Chi cố định":(e.cat||"Khác");by.set(k,(by.get(k)||0)+n(e.amount))}
  const top=[...by].sort((a,b)=>b[1]-a[1]).slice(0,3);
  // món lãi nhất
  const best=DB.items.filter(i=>i.status==="ban"&&monthOf(i.saleDate)===mk).sort((a,b)=>profit(b)-profit(a))[0];
  const ot=DB.shifts.filter(x=>monthOf(x.date)===mk).reduce((a,x)=>a+((calc[x.id]||{}).ot||0),0);
  const save=s.net,rate=inc(s)>0?Math.round(save/inc(s)*100):0;
  const row=(l,v,c,sub="")=>`<div class="rr"><span>${l}${sub?`<small>${sub}</small>`:""}</span><b class="${v<0?"neg":""}">${money(v)}</b>${c}</div>`;
  return `<div class="card recap" id="homeRecap"><button type="button" class="rx" data-rx aria-label="Ẩn">✕</button>
    <div class="rh">Tổng kết ${mLabel(mk).toLowerCase()}</div>
    <div class="rbig"><span>Để dành được</span><b class="${save>=0?"pos":"neg"}">${money(save)}</b>${cmp(save,p.net,true)}<em>${inc(s)>0?`${rate}% thu nhập`:""}</em></div>
    <div class="rrows">
      ${row("Lương thực nhận",s.wage,cmp(s.wage,p.wage,true),s.hrs?`${+s.hrs.toFixed(1)} giờ${ot?` · ${+ot.toFixed(1)} giờ OT`:""}`:"")}
      ${row("Lãi eBay",s.ebay,cmp(s.ebay,p.ebay,true),s.sold?`${s.sold} món`:"")}
      ${s.thu?row("Thu khác",s.thu,cmp(s.thu,p.thu,true)):""}
      ${row("Chi tiêu",-s.chi,cmp(s.chi,p.chi,false))}
    </div>
    ${top.length?`<div class="rtop"><div class="rl">Chi nhiều nhất</div>${top.map(([k,v])=>`<div><span>${esc(k)}</span><b>${money(v)}</b></div>`).join("")}</div>`:""}
    ${best&&profit(best)>0?`<div class="rbest">Món lãi nhất: <b>${esc(best.name||"")}</b> <span class="pos">+${money(profit(best))}</span></div>`:""}
    <div class="rfoot">so với ${mLabel(pm).toLowerCase()}</div></div>`;
}
{
  const rh=renderHome;renderHome=function(){const r=rh.apply(this,arguments);
    const old=$("#homeRecap");if(old)old.remove();
    const t=today(),pm=mShift(monthOf(t),-1),day=+t.slice(8);
    // tháng đó không có thu/chi/giờ làm/đơn bán thì không hiện (tránh thẻ toàn $0.00)
    const ps=monthStats(pm,calcShifts()),hasData=ps.ebay||ps.wage||ps.thu||ps.chi||ps.sold||ps.hrs;
    const show=window.RECAP_FORCE||(day<=10&&S().recapSeen!==pm&&hasData);
    if(show)$("#homeTodo").insertAdjacentHTML("beforebegin",recapHtml(pm));
    return r};
  document.addEventListener("click",e=>{if(e.target.closest("[data-rx]")){S().recapSeen=mShift(monthOf(today()),-1);save();const c=$("#homeRecap");c&&c.remove()}});
}

/* Giao diện: thanh tab nổi kiểu iOS (viên trượt theo tab), chuyển tab trượt theo hướng, số tiền đếm lên khi mở tab */
{
  const still=()=>matchMedia("(prefers-reduced-motion: reduce)").matches,mob=()=>matchMedia("(max-width:760px)").matches;
  const side=$("#side"),pill=document.createElement("i");pill.className="tpill";side.appendChild(pill);
  const MODS=["home","ebay","spend","inv","work","set"],cur=()=>(($$("#side button.on")[0]||{}).dataset||{}).mod||"home";
  let pillOn=false;
  function movePill(){const b=$("#side button.on");if(!b||!mob()){pill.style.opacity=0;return}
    if(!pillOn){pill.style.transition="none";requestAnimationFrame(()=>pill.style.transition="")}pillOn=true;
    pill.style.opacity=1;pill.style.width=b.offsetWidth+"px";pill.style.transform=`translateX(${b.offsetLeft}px)`}
  addEventListener("resize",movePill);
  // số tiền đếm lên (chỉ khi vừa mở tab, không chạy lúc đang gõ)
  const RX=/^(-?)\$([\d,]+\.\d{2})$/;
  window.countMoney=function(root){
    if(still()||!root)return;const els=[];
    for(const el of root.querySelectorAll("b,.v,strong,.big,.amt")){
      if(els.length>=40)break;if(el.children.length||el.closest("[data-count],input,.emp"))continue;
      const t=el.textContent.trim(),m=t.match(RX);if(!m)continue;const v=+m[2].replace(/,/g,"");if(!v)continue;
      const r=el.getBoundingClientRect();if(!r.width||r.top>innerHeight)continue;els.push([el,t,v*(m[1]?-1:1)]);
    }
    if(!els.length)return;const t0=performance.now(),D=650;
    const step=t=>{const p=Math.min(1,Math.max(0,(t-t0)/D)),e=1-Math.pow(1-p,3);
      for(const [el,t,v] of els)if(el.isConnected)el.textContent=p<1?money(v*e):t;
      if(p<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  };
  const slide=(el,dir)=>{if(!el||still()||!dir)return;el.style.animation="none";
    el.animate([{opacity:0,transform:`translateX(${dir*28}px)`},{opacity:1,transform:"none"}],{duration:280,easing:"cubic-bezier(.2,.8,.2,1)"})};
  const sm=showMod;showMod=function(m){
    const from=cur(),r=sm.apply(this,arguments);movePill();
    if(from!==m){const d=Math.sign(MODS.indexOf(m)-MODS.indexOf(from)),el=$("#mod-"+m);slide(el,d);setTimeout(()=>countMoney($("#mod-"+m)),30)}
    return r};
  $$("#side button").forEach(b=>b.onclick=()=>showMod(b.dataset.mod));
  // tab con của eBay: trượt theo hướng + đếm số
  const EB=["kho","ship","go","done"];
  $$("#ebTabs [data-eb]").forEach(b=>b.addEventListener("click",()=>{
    const d=Math.sign(EB.indexOf(b.dataset.eb)-EB.indexOf(window.__ebPrev||ebTab));window.__ebPrev=b.dataset.eb;
    if(d){slide($("#sum"),d);slide($("#list"),d);slide($("#empty"),d);setTimeout(()=>countMoney($("#sum")),30)}
  },true));
  requestAnimationFrame(movePill);setTimeout(movePill,300);
}

/* ===== Ghi khoản nhanh: bảng trượt lên (bàn phím số riêng, danh mục có icon, Chi/Thu, ngày),
   gợi ý nơi mua, mẫu 1 chạm, lặp lại khoản trước, hoàn tác ===== */
const CATIC=[["an uong","🍜"],["an","🍜"],["cho","🛒"],["grocer","🛒"],["xang","⛽"],["di lai","🚗"],["hoa don","🧾"],["nha","🏠"],["thue","🏠"],["mua sam","🛍️"],["suc khoe","💊"],["giai tri","🎬"],["con","🧸"],["gia dinh","👪"],["qua","🎁"],["luong","💵"],["thu","💵"],["khac","📦"]];
function catIc(c){const u=unacc(c);for(const [k,i] of CATIC)if(u.startsWith(k)||u.includes(" "+k))return i;return "🏷️"}
function catOrder(type){const since=addDays(today(),-90),cnt={};
  for(const e of DB.expenses)if(e.type===type&&e.date>=since)cnt[e.cat]=(cnt[e.cat]||0)+1;
  return [...new Set([...Object.keys(cnt).filter(c=>DB.cats.includes(c)).sort((a,b)=>cnt[b]-cnt[a]),...DB.cats])]}
// nơi mua / ghi chú đã dùng: gom theo chữ không dấu, nhớ danh mục hay đi kèm
function noteBook(){const m=new Map();
  for(const e of DB.expenses){const t=(e.note||"").trim();if(!t)continue;const k=unacc(t);const o=m.get(k)||{note:t,n:0,cats:{},last:""};
    o.n++;o.cats[e.cat]=(o.cats[e.cat]||0)+1;if(e.date>=o.last){o.last=e.date;o.note=t;o.type=e.type}m.set(k,o)}
  return [...m.values()].map(o=>({...o,cat:Object.keys(o.cats).sort((a,b)=>o.cats[b]-o.cats[a])[0]}));}
function noteSug(q,type){const u=unacc(q.trim());let a=noteBook().filter(o=>(o.type||"chi")===type);
  if(u)a=a.filter(o=>{const k=unacc(o.note);return k!==u&&(k.startsWith(u)||k.includes(" "+u))});
  return a.sort((x,y)=>y.n-x.n||y.last.localeCompare(x.last)).slice(0,5)}
// mẫu: cùng danh mục + số tiền + nơi mua, ghi ≥2 lần trong 120 ngày
function qaTemplates(){const since=addDays(today(),-120),m=new Map();
  for(const e of DB.expenses){if(e.type!=="chi"||e.date<since)continue;const k=e.cat+"|"+n(e.amount)+"|"+unacc(e.note||"");const o=m.get(k)||{cat:e.cat,amount:n(e.amount),note:(e.note||"").trim(),n:0,last:""};o.n++;if(e.date>=o.last){o.last=e.date;o.card=e.card||""}m.set(k,o)}
  return [...m.values()].filter(o=>o.n>=2).sort((a,b)=>b.n-a.n||b.last.localeCompare(a.last)).slice(0,4)}
function addExpense(x,label){
  const e={id:uid(),date:x.date||today(),type:x.type||"chi",amount:n(x.amount),cat:x.cat,note:(x.note||"").trim()};
  // thẻ: theo khoản mẫu nếu có, không thì thẻ dùng lần trước (chỉ khoản chi)
  {const cid=e.type==="chi"?(x.card!==undefined?x.card:lastCardId()):"";if(cid&&useCards().some(c=>c.id===cid))e.card=cid}
  if(x.ap)e.ap=String(x.ap); // v1.9.97: id khoản chờ từ Apple Pay (chống ghi trùng giữa các máy)
  DB.expenses.push(e);save();if(typeof spM!=="undefined")spM=monthOf(e.date);
  const re=()=>{const m=curMod();if(m==="spend")renderSpend();else if(m==="home")renderHome();else if(typeof renderToday==="function"&&m==="today")renderToday()};re();
  toast(`${label||"Đã thêm"} ${e.type==="thu"?"+":""}${money(e.amount)} · ${e.cat}${e.note?" · "+e.note:""}${cardOf(e)?" · 💳 "+cardOf(e).name:""}`,()=>{const i=DB.expenses.findIndex(y=>y.id===e.id);if(i>=0){DB.expenses.splice(i,1);save();re()}});
  return e}
function qaShort(){const box=$("#qaShort");if(!box)return;
  const t=qaTemplates(),last=DB.expenses[DB.expenses.length-1];
  const chip=(o,k,lab)=>`<button type="button" class="qsc" data-qt="${k}"><span>${catIc(o.cat)}</span><b>${money(o.amount)}</b><em>${esc(lab||o.note||o.cat)}</em></button>`;
  box.innerHTML=(last?chip(last,"last","↻ "+(last.note||last.cat)):"")+t.filter(o=>!last||!(o.cat===last.cat&&o.amount===n(last.amount)&&unacc(o.note)===unacc(last.note||""))).map((o,i)=>chip(o,i)).join("");
  box.classList.toggle("hidden",!box.innerHTML);box._t=t;box._last=last}
document.addEventListener("click",e=>{const b=e.target.closest("[data-qt]");if(!b)return;const box=b.closest(".qashort");
  const k=b.dataset.qt,o=k==="last"?box._last:box._t[+k];if(!o)return;
  addExpense({type:k==="last"?o.type:"chi",amount:o.amount,cat:o.cat,note:o.note,date:today(),...(o.card?{card:o.card}:{})},k==="last"?"Đã ghi lại":"Đã thêm");
  if(box.id==="qaSheetShort")qaClose()});

{
  document.body.insertAdjacentHTML("beforeend",`<div id="qaSheet" class="qas hidden" aria-hidden="true"><div class="qas-bd" data-qax></div>
  <div class="qas-p" role="dialog" aria-label="Ghi khoản">
    <div class="qas-g"></div>
    <div class="qas-top"><div class="qas-seg"><button type="button" data-qty="chi" class="on">Chi</button><button type="button" data-qty="thu">Thu</button></div><button type="button" class="qas-x" data-qax aria-label="Đóng">✕</button></div>
    <div class="qas-from hidden" id="qaFrom"></div>
    <div class="qas-amt" id="qaAmt"><span>$</span><b>0</b></div>
    <div class="qas-note"><input id="qaNote" placeholder="Nơi mua / ghi chú (tuỳ chọn)" autocomplete="off" enterkeyhint="done"><div class="qas-sug" id="qaSug"></div></div>
    <div class="qashort qas-short" id="qaSheetShort"></div>
    <div class="qas-cats" id="qaCats"></div>
    <div class="qas-card" id="qaCard"></div>
    <div class="qas-days" id="qaDays"><button type="button" data-qd="0" class="on">Hôm nay</button><button type="button" data-qd="-1">Hôm qua</button><label class="qas-dp"><span id="qaDpL">📅 Ngày khác</span><input type="date" id="qaDate"></label></div>
    <div class="qas-kp" id="qaKp">${["1","2","3","4","5","6","7","8","9",".","0","⌫"].map(k=>`<button type="button" data-qk="${k}">${k}</button>`).join("")}</div>
    <button type="button" class="btn primary qas-save" id="qaSave" disabled>Lưu</button>
  </div></div>`);
  const sh=$("#qaSheet"),st={type:"chi",amt:"",cat:"",date:today(),catHand:false,card:"",pre:null};
  const amtV=()=>parseFloat(st.amt||"0")||0;
  function paint(){
    $$("#qaSheet [data-qty]").forEach(b=>b.classList.toggle("on",b.dataset.qty===st.type));
    sh.classList.toggle("thu",st.type==="thu");
    const a=st.amt||"0",[i,d]=a.split(".");$("#qaAmt b").textContent=(+i).toLocaleString("en-US")+(d!==undefined?"."+d:"");
    const cats=catOrder(st.type);if(!st.cat||!DB.cats.includes(st.cat))st.cat=cats[0]||"Khác";
    $("#qaCats").innerHTML=cats.map(c=>`<button type="button" data-qc="${esc(c)}" class="${c===st.cat?"on":""}"><span>${catIc(c)}</span><em>${esc(c)}</em></button>`).join("");
    // chọn thẻ (chỉ khoản Chi): 1 hàng chip cuộn ngang, mặc định thẻ lần trước
    {const cs=useCards(),box=$("#qaCard");if(st.card&&!cs.some(c=>c.id===st.card))st.card="";
     box.innerHTML=st.type!=="chi"?"":cs.length?cardBtnHtml(st.card,"data-qcardpick")
       :`<span class="qcl">💳</span><button type="button" data-qcardset>+ Thêm thẻ để chọn khi chi</button>`;
     box.classList.toggle("hidden",!box.innerHTML)}
    const t=today(),y=addDays(t,-1);$$("#qaDays [data-qd]").forEach(b=>b.classList.toggle("on",addDays(t,+b.dataset.qd)===st.date));
    const other=st.date!==t&&st.date!==y;$(".qas-dp").classList.toggle("on",other);$("#qaDpL").textContent=other?"📅 "+dm(st.date):"📅 Ngày khác";
    const v=amtV(),cn=st.type==="chi"&&st.card?(useCards().find(c=>c.id===st.card)||{}).name:"";$("#qaSave").disabled=!(v>0);$("#qaSave").textContent=v>0?`Lưu ${st.type==="thu"?"+":""}${money(v)} · ${st.cat}${cn?" · "+cn:""}`:"Nhập số tiền";
    sug();
  }
  function sug(){const q=$("#qaNote").value,a=noteSug(q,st.type);
    $("#qaSug").innerHTML=a.map((o,i)=>`<button type="button" data-qs="${i}"><span>${catIc(o.cat)}</span>${esc(o.note)}</button>`).join("");$("#qaSug")._a=a;
    const sbox=$("#qaSheetShort");if(st.type==="chi"&&!st.amt&&!q){qaShortInto(sbox)}else sbox.innerHTML="";sbox.classList.toggle("hidden",!sbox.innerHTML)}
  function qaShortInto(box){const t=qaTemplates();box._t=t;box._last=null;box.innerHTML=t.map((o,i)=>`<button type="button" class="qsc" data-qt="${i}"><span>${catIc(o.cat)}</span><b>${money(o.amount)}</b><em>${esc(o.note||o.cat)}</em></button>`).join("")}
  /* pre (v1.9.97, Apple Pay / link ?chi=): {amt, note, card (id), date, from (HTML dòng trên cùng), onSave(e), onSkip(), onClose()} */
  window.qaOpen=(type,pre)=>{st.type=type||"chi";st.amt="";st.cat="";st.catHand=false;st.date=today();st.card=lastCardId();$("#qaNote").value="";st.pre=pre||null;
    try{const c=localStorage.getItem("lastCat");if(c&&DB.cats.includes(c)&&st.type==="chi")st.cat=c}catch(e){}
    if(pre){if(pre.amt)st.amt=String(pre.amt);if(pre.note){$("#qaNote").value=pre.note;const c=qCat(pre.note);if(c)st.cat=c}
      if(pre.card!==undefined&&pre.card!==null)st.card=pre.card;if(pre.date)st.date=pre.date}
    {const f=$("#qaFrom");f.innerHTML=pre&&pre.from||"";f.classList.toggle("hidden",!f.innerHTML)}
    if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
    sh.classList.remove("hidden");sh.setAttribute("aria-hidden","false");requestAnimationFrame(()=>sh.classList.add("on"));document.documentElement.classList.add("qa-lock");paint()};
  window.qaIsOpen=()=>sh.getAttribute("aria-hidden")==="false";
  window.qaClose=()=>{closeCardPick();const p=st.pre;st.pre=null;if(p&&p.onClose)try{p.onClose()}catch(e){}sh.classList.remove("on");sh.setAttribute("aria-hidden","true");document.documentElement.classList.remove("qa-lock");$("#qaNote").blur();setTimeout(()=>sh.classList.add("hidden"),220)};
  sh.addEventListener("click",e=>{
    if(e.target.closest("[data-qax]")){qaClose();return}
    if(e.target.closest("[data-qskip]")){const p=st.pre;if(p&&p.onSkip){p.onClose=null;p.onSkip()}qaClose();return}
    const ty=e.target.closest("[data-qty]");if(ty){st.type=ty.dataset.qty;st.cat="";st.catHand=false;paint();return}
    const k=e.target.closest("[data-qk]");if(k){const v=k.dataset.qk;let a=st.amt;
      if(v==="⌫")a=a.slice(0,-1);else if(v==="."){if(!a.includes("."))a=(a||"0")+"."}
      else{const [i,d]=a.split(".");if(d!==undefined){if(d.length<2)a+=v}else if(i.length<7)a=(a==="0"?"":a)+v}
      st.amt=a;navigator.vibrate&&navigator.vibrate(6);paint();return}
    const c=e.target.closest("[data-qc]");if(c){st.cat=c.dataset.qc;st.catHand=true;try{if(st.type==="chi")localStorage.setItem("lastCat",st.cat)}catch(x){}paint();return}
    if(e.target.closest("[data-qcardpick]")){openCardPick(sh,st.card,id=>{st.card=id;paint()});return}
    if(e.target.closest("[data-qcardset]")){qaClose();showMod("set");setTimeout(()=>{openSet("cardSet");$("#cardSet").scrollIntoView({block:"start"})},0);return}
    const d=e.target.closest("[data-qd]");if(d){st.date=addDays(today(),+d.dataset.qd);paint();return}
    const s=e.target.closest("[data-qs]");if(s){const o=$("#qaSug")._a[+s.dataset.qs];if(o){$("#qaNote").value=o.note;if(DB.cats.includes(o.cat)){st.cat=o.cat;st.catHand=true}$("#qaNote").blur();paint()}return}
  });
  $("#qaNote").addEventListener("input",()=>{if(!st.catHand){const c=qCat($("#qaNote").value);if(c)st.cat=c}paint()});
  $("#qaNote").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("#qaNote").blur()}});
  $("#qaDate").addEventListener("change",()=>{if($("#qaDate").value){st.date=$("#qaDate").value;paint()}});
  $("#qaSave").onclick=()=>{const v=amtV();if(!(v>0))return;if(st.type==="chi")setLastCard(st.card);const p=st.pre;const e=addExpense({type:st.type,amount:v,cat:st.cat,note:$("#qaNote").value,date:st.date,card:st.type==="chi"?st.card:"",...(p&&p.ap?{ap:p.ap}:{})});
    if(p&&p.onSave){p.onClose=null;try{p.onSave(e,st)}catch(x){}}qaClose()};
  // bàn phím máy tính
  addEventListener("keydown",e=>{if(sh.classList.contains("hidden")||e.target===$("#qaNote"))return;
    if(e.key==="Escape"){qaClose();return}if(e.key==="Enter"){$("#qaSave").click();return}
    const m={Backspace:"⌫",",":".",".":"."};const k=/^\d$/.test(e.key)?e.key:m[e.key];if(k){e.preventDefault();const b=$(`#qaKp [data-qk="${k}"]`);b&&b.click()}});
  // vuốt xuống để đóng
  {let y0=null;const p=$(".qas-p");p.addEventListener("touchstart",e=>{if(e.target.closest("#qaNote,.qas-cats,.qas-sug,.qashort,.qas-card"))return;y0=e.touches[0].clientY},{passive:true});
   p.addEventListener("touchmove",e=>{if(y0==null)return;const d=e.touches[0].clientY-y0;if(d>0)p.style.transform=`translateY(${d}px)`},{passive:true});
   p.addEventListener("touchend",e=>{if(y0==null)return;const d=(e.changedTouches[0].clientY-y0);y0=null;p.style.transform="";if(d>90)qaClose()},{passive:true})}

  // các lối vào: nút + ở Thu & Chi, menu + ở Tổng quan, nút "+ Ghi khoản", trạng thái trống
  $("#qaOpen").onclick=()=>qaOpen();
  const fab=$("#fab"),ofc=fab.onclick;fab.onclick=e=>{if(fab.dataset.m==="spend"){qaOpen();return}return ofc.call(fab,e)};
  document.addEventListener("click",e=>{const b=e.target.closest('[data-fm="spend"],[data-emp="spend"]');if(!b)return;e.stopImmediatePropagation();
    const fm=$("#fabMenu");if(fm){fm.classList.add("hidden");fab.classList.remove("open")}qaOpen()},true);
  // form cũ: thêm xong cũng có Hoàn tác
  $("#spForm").addEventListener("submit",()=>{setTimeout(()=>{const e=DB.expenses[DB.expenses.length-1];if(!e)return;
    toast(`Đã thêm ${e.type==="thu"?"+":""}${money(n(e.amount))} · ${e.cat}${e.note?" · "+e.note:""}`,()=>{const i=DB.expenses.findIndex(y=>y.id===e.id);if(i>=0){DB.expenses.splice(i,1);save();renderSpend()}})},0)});
  const rs=renderSpend;renderSpend=function(){const r=rs.apply(this,arguments);qaShort();return r};
}

/* eBay: tổng kết tháng luôn nằm trên cùng (mọi tab). Tính mọi đơn bán trong tháng (cả chưa ship / đang giao). */
function ebTopRender(){
  const box=$("#ebTop");if(!box)return;
  const sel=$("#ebMonth")&&$("#ebMonth").value,mk=ebTab==="done"&&sel?sel:monthOf(today()),pm=mShift(mk,-1);
  const os=ordersOf(items.filter(i=>i.status!=="kho"));
  const st=k=>{const a=os.filter(o=>monthOf(o.date)===k);return {n:a.length,rev:a.reduce((x,o)=>x+o.price+o.charge,0),pf:a.reduce((x,o)=>x+o.profit,0)}};
  const c=st(mk),p=st(pm);
  const cmp=(a,b)=>{if(!b)return `<small class="cmp">T${+pm.slice(5)}: —</small>`;const d=Math.round((a-b)/Math.abs(b)*100);return d?`<small class="cmp ${d>0?"up":"dn"}">${d>0?"▲":"▼"}${Math.abs(d)}%</small>`:`<small class="cmp">=</small>`};
  box.innerHTML=`<div class="ebt-h"><b>${mLabel(mk)}</b><span>so với T${+pm.slice(5)} ›</span></div>
   <div class="ebt-g"><div><span>Đơn bán</span><b>${c.n}</b>${cmp(c.n,p.n)}</div><div><span>Tiền bán</span><b>${money(c.rev)}</b>${cmp(c.rev,p.rev)}</div><div class="pf"><span>Lãi</span><b class="${c.pf>=0?"pos":"neg"}">${money(c.pf)}</b>${cmp(c.pf,p.pf)}</div></div>`;
  $("#sum").classList.toggle("hidden",ebTab==="done");
}
{const r0=render;render=function(){const r=r0.apply(this,arguments);try{ebTopRender()}catch(e){}return r}}
$("#ebTop").addEventListener("click",()=>{if(ebTab!=="done"){$("#ebMonth").value=monthOf(today());$('#ebTabs [data-eb="done"]').click()}});
// ===== Order ID eBay: tự định dạng 12-34567-89012 =====
const OID_SEL='input[name="orderId"],input[data-q="orderId"]';
function oidFmt(v){const s=String(v||"");if(/[^\d\s-]/.test(s))return s;const d=s.replace(/\D/g,"");if(!d)return "";
  return d.length<=2?d:d.length<=7?d.slice(0,2)+"-"+d.slice(2):d.slice(0,2)+"-"+d.slice(2,7)+"-"+d.slice(7);}
function oidState(x){let h=x.nextElementSibling;if(!h||!h.classList.contains("oidh")){h=document.createElement("small");h.className="oidh";x.after(h)}
  const v=x.value.trim(),d=v.replace(/\D/g,""),num=!/[^\d\s-]/.test(v);
  const ok=num&&d.length===12,warn=num&&d.length>0&&d.length!==12;
  x.classList.toggle("oid-ok",ok);x.classList.toggle("oid-warn",warn);
  h.className="oidh"+(ok?" ok":warn?" warn":"");
  h.textContent=ok?"✓ Đúng định dạng":warn?(d.length<12?"còn thiếu "+(12-d.length)+" số":"dư "+(d.length-12)+" số"):"";}
function oidFix(x){const nv=oidFmt(x.value);if(nv!==x.value&&/^\d{12}$/.test(x.value.trim())){x.value=nv;return true}return false}
function oidPrep(x){oidFix(x);if(x.dataset.oid)return;x.dataset.oid="1";x.setAttribute("inputmode","numeric");x.setAttribute("placeholder","12-34567-89012");x.setAttribute("autocomplete","off");x.setAttribute("maxlength","20");oidState(x)}
document.addEventListener("input",e=>{const x=e.target;if(!x.matches||!x.matches(OID_SEL))return;
  const nv=oidFmt(x.value);if(nv!==x.value){const atEnd=x.selectionStart>=x.value.length;x.value=nv;if(atEnd)try{x.setSelectionRange(nv.length,nv.length)}catch(_){}}
  oidPrep(x);oidState(x)},true);
document.addEventListener("paste",e=>{const x=e.target;if(!x.matches||!x.matches(OID_SEL))return;
  const t=(e.clipboardData||window.clipboardData)?.getData("text")||"";const d=t.replace(/\D/g,"");if(d.length<10||d.length>14)return;
  e.preventDefault();x.value=oidFmt(d);x.dispatchEvent(new Event("input",{bubbles:true}))},true);
{const scan=r=>{(r.matches&&r.matches(OID_SEL)?[r]:[...(r.querySelectorAll?r.querySelectorAll(OID_SEL):[])]).forEach(x=>{oidPrep(x);oidState(x)})};
 scan(document);new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.nodeType===1)scan(n)}).observe(document.body,{childList:true,subtree:true});
 // khi form được điền sẵn bằng code (sửa món), cập nhật dấu ✓
 ["blur","change","keyup"].forEach(ev=>document.addEventListener(ev,e=>{const x=e.target;if(!x.matches||!x.matches(OID_SEL))return;const nv=oidFmt(x.value);if(nv!==x.value){x.value=nv;if(ev!=="change")x.dispatchEvent(new Event("input",{bubbles:true}))}oidState(x)},true));
 document.addEventListener("focusin",e=>{if(e.target.matches&&e.target.matches(OID_SEL))oidState(e.target)},true);}
{const o0=openItem;openItem=function(){const r=o0.apply(this,arguments);try{const x=F("orderId");oidPrep(x);oidState(x)}catch(e){}return r}}

;
/* ==== js/applepay.js ==== */

/* ===== Apple Pay tự ghi (v1.9.97) =====
   iPhone không cho app đọc thông báo, và Phím tắt không mở thẳng app trên màn hình chính (link luôn mở Safari).
   Nên: Phím tắt "Giao dịch" (Wallet) gửi số tiền + cửa hàng + thẻ vào hộp chờ trên Supabase (bảng ql_inbox, qua hàm ql_add_chi + mã riêng).
   Mở app (hoặc mỗi lần đồng bộ) → lấy khoản chờ → mở bảng Ghi khoản điền sẵn. KHÔNG tự lưu: J chọn danh mục rồi bấm Lưu.
   Lưu xong khoản có ap = id dòng chờ, nên máy khác thấy đã ghi thì chỉ xoá dòng chờ, không hỏi lại.
   Thêm: link ?chi=12.50&the=Chase&ghi=Starbucks (mở trong trình duyệt) cũng mở bảng điền sẵn. */
const AP_SQL=`-- Quản Lý: hộp chờ Apple Pay. Chạy 1 lần (chạy lại cũng không sao).
create table if not exists public.ql_hook(
  user_id uuid primary key references auth.users on delete cascade,
  secret text unique not null);
create table if not exists public.ql_inbox(
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  amount text, merchant text, card text,
  created_at timestamptz not null default now());
alter table public.ql_hook enable row level security;
alter table public.ql_inbox enable row level security;
grant select, insert, update, delete on public.ql_hook to authenticated;
grant select, delete on public.ql_inbox to authenticated;
drop policy if exists "ql hook own" on public.ql_hook;
create policy "ql hook own" on public.ql_hook for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "ql inbox read" on public.ql_inbox;
create policy "ql inbox read" on public.ql_inbox for select to authenticated using (user_id = auth.uid());
drop policy if exists "ql inbox del" on public.ql_inbox;
create policy "ql inbox del" on public.ql_inbox for delete to authenticated using (user_id = auth.uid());
create or replace function public.ql_add_chi(k text, amount text default '', merchant text default '', card text default '')
returns text language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  select user_id into u from ql_hook where secret = k;
  if u is null then raise exception 'Sai ma'; end if;
  if (select count(*) from ql_inbox where user_id = u) >= 200 then raise exception 'Hop cho day'; end if;
  insert into ql_inbox(user_id, amount, merchant, card) values (u, left(amount, 40), left(merchant, 120), left(card, 120));
  return 'ok';
end $$;
revoke all on function public.ql_add_chi(text, text, text, text) from public;
grant execute on function public.ql_add_chi(text, text, text, text) to anon, authenticated;
`;
// "$1,234.56" / "12,50 $" / "US$ 7.5" → "1234.56" (chuỗi cho bàn phím của bảng nhập)
function apAmt(v){let s=String(v||"").replace(/[^\d.,]/g,"");if(!s)return "";
  const lc=s.lastIndexOf(","),ld=s.lastIndexOf(".");
  if(lc>=0&&ld>=0)s=lc>ld?s.replace(/\./g,"").replace(",","."):s.replace(/,/g,"");
  else if(lc>=0)s=/,\d{1,2}$/.test(s)&&s.split(",").length===2?s.replace(",","."):s.replace(/,/g,"");
  const x=parseFloat(s);if(!(x>0)||x>=1e7)return "";
  return (Math.round(x*100)/100).toFixed(2).replace(/\.00$/,"")}
// tên thẻ trong Wallet ("Chase Freedom Unlimited", "Apple Card", "…1234") → id thẻ trong app. Đã từng chọn tay thì nhớ.
const apKey=s=>unacc(String(s||"")).replace(/[^a-z0-9]+/g," ").trim();
function apCard(w){const k=apKey(w);if(!k)return null;const cs=useCards();
  const m=(S().apMap||{})[k];if(m!==undefined&&(m===""||cs.some(c=>c.id===m)))return m;
  const l4=/(\d{4})\D*$/.exec(String(w));if(l4){const c=cs.find(c=>c.last4&&String(c.last4).slice(-4)===l4[1]);if(c)return c.id}
  const wt=new Set(k.split(" ").filter(t=>t.length>1&&!/^\d+$/.test(t)));let best=null,bs=0,tie=false;
  for(const c of cs){const ct=apKey(c.name).split(" ").filter(t=>t.length>1);if(!ct.length)continue;
    const hit=ct.filter(t=>wt.has(t)).length;if(!hit)continue;const sc=hit/ct.length+hit*.01;
    if(sc>bs){bs=sc;best=c.id;tie=false}else if(sc===bs)tie=true}
  return best&&!tie?best:null}
function apLearn(w,cid){const k=apKey(w);if(!k)return;const m=S().apMap||(S().apMap={});if(m[k]!==cid){m[k]=cid;save()}}
const apDay=t=>{const d=new Date(t);return isNaN(d)?today():d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};

// ---- hộp chờ trên cloud ----
let apQ=[],apBusy=false,apSkip=new Set(),apErr="";
const apOn=()=>{const c=cget();return !!(c.on&&sb&&sbUser)};
async function apCheck(){
  if(apBusy||!apOn()||document.hidden)return;apBusy=true;
  try{const {data,error}=await sb.from("ql_inbox").select("id,amount,merchant,card,created_at").order("created_at").limit(50);
    if(error){apErr=/ql_inbox|relation|schema cache|does not exist/i.test(error.message||"")?"nosql":error.message;return}
    apErr="";const done=new Set(DB.expenses.filter(e=>e.ap).map(e=>e.ap));
    const old=(data||[]).filter(r=>done.has(String(r.id)));if(old.length)await sb.from("ql_inbox").delete().in("id",old.map(r=>r.id));
    apQ=(data||[]).filter(r=>!done.has(String(r.id)));
  }catch(e){}finally{apBusy=false;apUi()}
  apNext()}
function apNext(){
  const r=apQ.find(x=>!apSkip.has(x.id));if(!r||(window.qaIsOpen&&qaIsOpen()))return;
  const left=apQ.filter(x=>!apSkip.has(x.id)).length,amt=apAmt(r.amount),cid=apCard(r.card),day=apDay(r.created_at);
  const d=new Date(r.created_at),tm=isNaN(d)?"":String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
  const gone=async()=>{apQ=apQ.filter(x=>x.id!==r.id);try{await sb.from("ql_inbox").delete().eq("id",r.id)}catch(e){}apUi()};
  qlog("Apple Pay: mở khoản chờ "+(r.amount||"")+" "+(r.merchant||""));
  qaOpen("chi",{amt,note:String(r.merchant||"").trim(),card:cid===null?undefined:cid,date:day,ap:String(r.id),
    from:`<span>🍎 Apple Pay${tm?" · "+tm+(day!==today()?" "+dm(day):""):""}${r.card?" · "+esc(r.card):""}${left>1?` · <b>còn ${left-1} khoản</b>`:""}</span><button type="button" data-qskip>Bỏ khoản này</button>`,
    onSave:(e,st)=>{if(r.card&&e.type==="chi")apLearn(r.card,e.card||"");gone().then(()=>setTimeout(apNext,350))},
    onSkip:()=>{gone().then(()=>setTimeout(apNext,350))},
    onClose:()=>{apSkip.add(r.id)}}); // đóng ✕ = để sau: lần mở app tới hỏi lại
}
// gọi sau mỗi lần đồng bộ (mở app, mỗi phút, quay lại app)
{const cs0=cloudSync;cloudSync=async function(){const r=await cs0.apply(this,arguments);apCheck();return r}}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")apSkip.clear()});

// ---- Cài đặt ----
let apSecret="";
setTimeout(()=>apUi(),0);
function apUi(){const b=$("#apBody");if(!b)return;const c=cget();
  if(!c.on){b.innerHTML=`<p class="muted" style="margin:0">Trả bằng Apple Pay xong, lần mở app sau sẽ hiện sẵn bảng Ghi khoản (số tiền, thẻ, cửa hàng). Cần bật <b>☁️ Đồng bộ cloud</b> ở trên trước.</p>`;return}
  const ref=(/^https:\/\/([\w-]+)\.supabase\.co/.exec(c.url||"")||[])[1]||"";
  const row=(lab,v,k)=>`<div class="aprow"><span>${lab}</span><code class="mono">${esc(v)}</code><button type="button" class="btn" data-apcp="${k}">Chép</button></div>`;
  b.innerHTML=`<p class="muted" style="margin-top:0">Phím tắt trên iPhone gửi khoản Apple Pay vào hộp chờ. Mở app là bảng Ghi khoản hiện sẵn, bạn chọn danh mục rồi bấm Lưu. Không bao giờ tự lưu.</p>
    <ol class="apsteps">
      <li>Chép đoạn lệnh, mở Supabase → SQL Editor, dán và bấm <b>Run</b> (1 lần).<div class="row"><button type="button" class="btn" data-apcp="sql">📋 Chép đoạn lệnh</button>${ref?`<a class="btn" href="https://supabase.com/dashboard/project/${ref}/sql/new" target="_blank" rel="noopener">Mở SQL Editor ↗</a>`:""}</div></li>
      <li>Tạo mã riêng cho Phím tắt.<div class="row"><button type="button" class="btn primary" id="apMake">${apSecret?"Tạo mã mới":"Kiểm tra & tạo mã"}</button></div></li>
    </ol>
    ${apErr==="nosql"?`<p class="neg" style="margin:6px 0">Chưa có hộp chờ trên Supabase: làm bước 1 trước.</p>`:apErr?`<p class="neg" style="margin:6px 0">⚠️ ${esc(apErr)}</p>`:""}
    ${apSecret?`<div class="apkeys"><p style="margin:4px 0">Điền 3 thứ này vào Phím tắt (xem hướng dẫn):</p>
      ${row("Địa chỉ",c.url+"/rest/v1/rpc/ql_add_chi","url")}${row("apikey",c.key,"key")}${row("Mã (k)",apSecret,"k")}
      <div class="row"><button type="button" class="btn" id="apTest">Gửi thử $1.23</button></div></div>`:""}
    <p class="hint" style="margin-bottom:0">${apQ.length?`Đang chờ: ${apQ.length} khoản. `:""}Tên thẻ trong Wallet được khớp với thẻ trong app; chọn lại thẻ khác 1 lần là app nhớ.</p>`;
}
async function apLoadSecret(){if(!apOn())return;try{const {data,error}=await sb.from("ql_hook").select("secret").eq("user_id",sbUser.id).maybeSingle();
  if(error){apErr=/ql_hook|relation|schema cache|does not exist/i.test(error.message||"")?"nosql":error.message}else{apErr="";apSecret=data&&data.secret||""}}catch(e){}apUi()}
const apCopy=async(t,btn)=>{try{await navigator.clipboard.writeText(t);const o=btn.textContent;btn.textContent="✓ Đã chép";setTimeout(()=>btn.textContent=o,1500)}catch(e){toast("Không chép được, giữ ngón tay để chép tay")}};
document.addEventListener("click",async e=>{
  const cp=e.target.closest("[data-apcp]");if(cp){const c=cget(),k=cp.dataset.apcp;apCopy(k==="sql"?AP_SQL:k==="url"?c.url+"/rest/v1/rpc/ql_add_chi":k==="key"?c.key:apSecret,cp);return}
  if(e.target.closest("#apMake")){if(!apOn())return toast("Cloud chưa sẵn sàng, thử lại sau vài giây");
    if(apSecret&&!await ask("Tạo mã mới? Mã cũ trong Phím tắt sẽ không dùng được nữa."))return;
    const a=new Uint8Array(18);crypto.getRandomValues(a);const s=[...a].map(x=>"abcdefghijkmnpqrstuvwxyz23456789"[x%32]).join("");
    const {error}=await sb.from("ql_hook").upsert({user_id:sbUser.id,secret:s},{onConflict:"user_id"});
    if(error){apErr=/ql_hook|relation|schema cache|does not exist/i.test(error.message||"")?"nosql":error.message;apUi();return}
    apErr="";apSecret=s;apUi();toast("Đã tạo mã");return}
  if(e.target.closest("#apTest")){const c=cget();
    try{const r=await fetch(c.url+"/rest/v1/rpc/ql_add_chi",{method:"POST",headers:{apikey:c.key,"Content-Type":"application/json"},body:JSON.stringify({k:apSecret,amount:"$1.23",merchant:"Thử Apple Pay",card:""})});
      if(!r.ok)throw new Error((await r.text()).slice(0,160));toast("Đã gửi thử, đang mở…");apSkip.clear();apCheck()}catch(x){toast("Gửi thử lỗi: "+x.message)}}
});
{const so=showMod;showMod=function(m){const r=so.apply(this,arguments);if(m==="set")apLoadSecret();return r}}

// ---- link ?chi=…&the=…&ghi=… (trình duyệt / Safari) ----
function apBoot(){
  let q;try{q=new URLSearchParams(location.search)}catch(e){return}
  if(!q.has("chi"))return;
  const amt=apAmt(q.get("chi")),w=q.get("the")||"",cid=apCard(w);
  try{history.replaceState(null,"",location.pathname+location.hash)}catch(e){}
  qaOpen("chi",{amt,note:(q.get("ghi")||"").trim(),card:cid===null?undefined:cid,
    from:w?`<span>🔗 Từ link · ${esc(w)}</span>`:"",onSave:(e)=>{if(w)apLearn(w,e.card||"")}});
}

;
/* ==== js/invest.js ==== */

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

;
/* ==== js/boot.js ==== */

/* ===== Khởi động ===== */
(async()=>{
  await loadDb();applyTheme();
  const p=await mget("pct");if(p)PCT=p.value;$("#pct").value=PCT;
  await reload();
  showMod("home");try{apBoot()}catch(e){}
  try{await rescueLocal()}catch(e){}
  cloudStart();
  if("serviceWorker" in navigator&&location.protocol==="https:"){
    // v1.9.93: app mở bằng bản đã lưu; bản mới tải ở nền rồi hiện dải "chạm để tải lại"
    const had=!!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange",()=>{if(!had||$("#swBar"))return;qlog("Bản mới đã tải xong");
      document.body.insertAdjacentHTML("afterbegin",`<button type="button" id="swBar" class="updbar swbar">🆕 Có bản mới · <b>chạm để tải lại</b></button>`);
      $("#swBar").onclick=()=>location.reload()});
    navigator.serviceWorker.register("sw.js").then(reg=>{
      // iPhone mở lại app từ nền không tải lại trang → tự hỏi bản mới (tối đa 10 phút/lần)
      let last=Date.now();document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&Date.now()-last>600e3){last=Date.now();reg.update().catch(()=>{})}});
    }).catch(()=>{});
  }
})();
