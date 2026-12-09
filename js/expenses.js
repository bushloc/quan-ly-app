"use strict";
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
  $("#fxCard").innerHTML=`<div class="chd"><h3>Chi cố định</h3><span class="muted">${rows.length?`Đã trả ${paidN}/${rows.length} · `:""}<b>${money(tot)}</b></span></div>`+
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
  $("#ccCard").innerHTML=`<div class="chd"><h3>Trả thẻ tín dụng</h3>${cs.length?`<span class="muted">Đã trả ${paidN}/${cs.length}</span>`:""}</div>`+
    // xếp theo ABC như mọi chỗ khác (J muốn v1.9.88)
    (cs.length?cardSort(cs).map(c=>({c,p:cardPay(c,spM)||{}})).map(({c,p})=>{const [st,lb]=cardState(c,spM),due=dueOf(c,spM);
      // nút "Đã trả / Chưa trả" bật tắt được; điền số tiền cũng tự thành đã trả
      return `<div class="ccrow ${st}" data-cc="${esc(c.id)}"><div class="ccchk"><span><b>${esc(c.name)}</b>${c.last4?` <span class="mono muted">••${esc(c.last4)}</span>`:""}<br>`+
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
function renderSpend(){
  if(holdWhileTyping("spend",$("#mod-spend"),renderSpend))return;
  $("#spMonth").textContent=mLabel(spM);
  const all=expOf(spM),list=all.filter(e=>e.type==="chi"||e.type==="thu"); // cố định + trả thẻ hiện ở 2 ô riêng
  const ms=monthStats(spM,calcShifts()),chi=all.filter(isChi).reduce((a,e)=>a+n(e.amount),0),thu=ms.ebay+ms.wage+list.filter(e=>e.type==="thu").reduce((a,e)=>a+n(e.amount),0);
  renderFixed();renderCards();foldCard($("#fxCard"),"fx");foldCard($("#ccCard"),"cc");
  const lim=Object.values(DB.budgets).reduce((a,v)=>a+n(v),0);
  const budSpent=Object.keys(DB.budgets).filter(c=>n(DB.budgets[c])>0).reduce((a,c)=>a+list.filter(e=>e.type==="chi"&&e.cat===c).reduce((x,e)=>x+n(e.amount),0),0);
  $("#spSum").innerHTML=`<div>Tổng chi<b>${money(chi)}</b></div><div>Tổng thu<b>${money(thu)}</b><small class="sub2">gồm lương &amp; eBay</small></div><div>Thu − chi<b class="${thu-chi>=0?"pos":"neg"}">${money(thu-chi)}</b></div>`+(lim>0?`<div>Ngân sách còn lại<b class="${lim-budSpent>=0?"pos":"neg"}">${money(lim-budSpent)}</b></div>`:"");
  // tiền chuyển vào đầu tư tháng này (góp Roth + nạp vào tài khoản đầu tư), chỉ để xem, KHÔNG tính là chi
  {const iv=(DB.meta&&DB.meta.inv&&Array.isArray(DB.meta.inv.tx))?DB.meta.inv.tx:[],ti=iv.filter(t=>t&&!t.sum&&!t.from&&(t.type==="contrib"||t.type==="dep")&&monthOf(t.date)===spM).reduce((a,t)=>a+n(t.amt),0);
   if(ti>0)$("#spSum").insertAdjacentHTML("beforeend",`<div class="spinv">Chuyển vào đầu tư<b>${money(ti)}</b><small class="sub2">không tính là chi · còn lại ${money(thu-chi-ti)}</small></div>`)}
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
  const ctag=e=>{const c=e.type==="chi"&&cardOf(e);return c?` <small class="exc" style="--cc:${cardColor(c)}"><i class="ccdot"></i>${esc(c.name)}</small>`:""};
  $("#spList").innerHTML=cbar+(days.length?days.map(d=>{
    const arr=byDay[d],dt=arr.filter(e=>e.type==="chi").reduce((a,e)=>a+n(e.amount),0);
    return `<div class="daygrp"><span>${DOW[parseD(d).getDay()]} ${d}</span><span>${dt?"chi "+money(dt):""}</span></div>`+
      arr.map(e=>`<div class="exrow" data-ex="${e.id}"><span class="tag s-kho">${esc(e.cat)}</span><span class="exn">${esc(e.note||"")}${ctag(e)}</span><span class="a ${e.type==="thu"?"pos":""}">${e.type==="thu"?"+":"-"}${money(n(e.amount))}</span></div>`).join("");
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
  fillCats(f.cat,exCur.cat);fillCardSel(f.card,exCur.card);exCardVis();$("#exDlg").showModal();
}
$("#exForm").onsubmit=e=>{
  e.preventDefault();const f=e.target;
  exCur=DB.expenses.find(x=>x.id===exCur.id)||(DB.expenses.push(exCur),exCur); // đồng bộ có thể đã thay object lúc đang mở
  Object.assign(exCur,{date:f.date.value,type:f.type.value,amount:n(f.amount.value),cat:f.cat.value,note:f.note.value.trim()});
  if(f.type.value==="chi"&&f.card.value){if(exCur.card!==f.card.value){exCur.card=f.card.value;setLastCard(exCur.card)}}else delete exCur.card;
  save();$("#exDlg").close();renderSpend();
};
// ô Thẻ chỉ hiện với khoản Chi khi đã có thẻ (hoặc khoản này đã có thẻ)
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
