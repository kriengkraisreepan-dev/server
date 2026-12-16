let state, page = "dashboard", analytics = null, reportError = null, reportType = "month", reportPeriod = new Date().toISOString().slice(0, 7), reportFrom = new Date().toISOString().slice(0, 10), reportTo = new Date().toISOString().slice(0, 10), backups = null, healthStatus = null, billHistory = null, inventoryData = null, inventoryError = null, inventoryFilters = {}, posData = null, posOrder = null, posError = null, posHistory = [], posContext = { orderType:"WALK_IN", tableId:null }, reservationFormDirty = false, stateRefreshPromise = null;
const $ = s => document.querySelector(s);
// A table opened before midnight (Thai time, UTC+7) but paid after it must count toward the day it
// was OPENED, not the day the bill happened to close — mirrors billReportingTimestamp() in
// index.js. Walk-in bills have no play start, so those fall back to createdAt.
//
// The day itself rolls at businessDayStartHour (06:00 by default) rather than midnight, because the
// shop trades past midnight and the owner reconciles one night's takings as one number in the
// morning. Both this and part() in index.js must use the same hour: if the dashboard counted
// calendar days while the reports counted business days, at 02:00 the dashboard would show today's
// takings as zero while the night's bills sat under yesterday.
function businessDayStartHour(){ const hour=Number(state?.settings?.businessDayStartHour); return Number.isInteger(hour)&&hour>=0&&hour<=23?hour:6; }
function thaiDateKey(iso){ return new Date(new Date(iso).getTime()+(7-businessDayStartHour())*60*60*1000).toISOString().slice(0,10); }
function thaiTodayKey(){ return thaiDateKey(new Date().toISOString()); }
function billReportingDateKey(bill){ return thaiDateKey(bill.playStartedAt||bill.createdAt); }
const money = n => new Intl.NumberFormat("th-TH", { style:"currency", currency:"THB", minimumFractionDigits:0, maximumFractionDigits:0 }).format(Math.ceil(Number(n) || 0));
const time = s => new Date(s).toLocaleTimeString("th-TH", { hour:"2-digit", minute:"2-digit" });
const duration = n => `${String(Math.floor(n / 3600)).padStart(2,"0")}:${String(Math.floor(n % 3600 / 60)).padStart(2,"0")}:${String(n % 60).padStart(2,"0")}`;
async function api(url, options = {}) { const r = await fetch(url, { headers:{ "Content-Type":"application/json" }, ...options }); const contentType=r.headers.get("content-type")||"", isJson=contentType.includes("application/json"); let data; try { data=isJson ? await r.json() : await r.text(); } catch { data=null; } if (!r.ok) { const inventoryEndpoint=url.startsWith("/api/products")||url.startsWith("/api/product-categories"); const message=!isJson&&inventoryEndpoint ? "ไม่พบ API สำหรับจัดการสินค้า กรุณาตรวจสอบว่าเซิร์ฟเวอร์เป็นเวอร์ชันล่าสุด" : (isJson&&(data?.message||data?.error) ? (data.message||data.error) : "ไม่สามารถติดต่อ API ได้"); const error=Error(message); error.status=r.status; error.code=isJson?data?.error:undefined;if(isJson&&data?.emergency)error.emergency=data.emergency; console.error("API request failed",{url,status:r.status,code:error.code,message}); throw error; } if (!isJson) { const error=Error("API ตอบกลับข้อมูลไม่ถูกต้อง กรุณาตรวจสอบเซิร์ฟเวอร์"); error.status=r.status; throw error; } return data; }
async function refresh() { if(stateRefreshPromise)return stateRefreshPromise;stateRefreshPromise=(async()=>{try { state = await api("/api/state"); if(state.user.mustChangePassword) return showPasswordChange(); render(); } catch(error) { if(error.status===401) return showLogin(); throw error; }finally{stateRefreshPromise=null;}})();return stateRefreshPromise; }
function bindPasswordVisibility(toggleId, formId){const toggle=$(toggleId),form=$(formId);toggle.onchange=()=>form.querySelectorAll('input[name="currentPassword"],input[name="password"],input[data-password-field]').forEach(input=>input.type=toggle.checked?"text":"password");}
function showPasswordChange(){ document.querySelector("aside").style.display="none"; document.querySelector("main").innerHTML=`<div id="app"><div class="card form" style="max-width:420px;margin:10vh auto"><h2>เปลี่ยนรหัสผ่าน</h2><p class="muted">บัญชีนี้ต้องเปลี่ยนรหัสผ่านก่อนใช้งาน</p><form id="passwordForm"><label>รหัสผ่านเดิม</label><input name="currentPassword" type="password" required><label>รหัสผ่านใหม่</label><input name="password" type="password" minlength="8" required><small>รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัว</small><label class="password-toggle"><input id="showForcedPasswords" type="checkbox"> แสดงรหัสผ่าน</label><button>บันทึกรหัสผ่านใหม่</button></form></div></div>`; bindPasswordVisibility("#showForcedPasswords","#passwordForm"); $("#passwordForm").onsubmit=async event=>{event.preventDefault();try{await api(`/api/users/${state.user.userId}/password`,{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(event.target)))});location.reload();}catch(error){notify(error.message,true);}}; }
function showLogin(){ document.querySelector("aside").style.display="none"; document.querySelector("main").innerHTML=`<div id="app"><div class="card form" style="max-width:420px;margin:10vh auto"><h2>เข้าสู่ระบบ</h2><form id="loginForm"><label>ชื่อผู้ใช้</label><input name="username" autocomplete="username" required><label>รหัสผ่าน</label><input id="loginPassword" name="password" type="password" autocomplete="current-password" required><label class="password-toggle"><input id="showLoginPassword" type="checkbox"> แสดงรหัสผ่าน</label><button>เข้าสู่ระบบ</button></form><p class="muted">บัญชีเริ่มต้น: admin — โปรดเปลี่ยนรหัสผ่านทันทีหลังเข้าใช้งานครั้งแรก</p></div></div>`; $("#showLoginPassword").onchange=event=>$("#loginPassword").type=event.target.checked?"text":"password"; $("#loginForm").onsubmit=async event=>{event.preventDefault(); try{await api("/api/auth/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(event.target)))}); document.querySelector("aside").style.display=""; location.reload();}catch(error){notify(error.message,true);}}; }
function notify(text, bad = false) { const t = $("#toast"); t.textContent = text; t.style.background = bad ? "#991b1b" : "#166534"; t.style.opacity = 1; setTimeout(() => t.style.opacity = 0, 2600); }
function nav() { document.querySelectorAll("aside button[data-page]").forEach(b => b.onclick = async () => { page = b.dataset.page; if (page === "reports") await loadAnalytics(); if (page === "settings") await loadBackups(); if (page === "bills") await loadBillHistory(); render(); }); $("#refresh").onclick = refresh; $("#logout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});clearInterval(sessionTimer);sessionTimer=null;state=null;showLogin();}; }
async function loadBackups() { try { [backups,healthStatus] = await Promise.all([api("/api/backups"),api("/api/health")]); } catch (e) { notify(e.message, true); } }
function render() { if (!state) return; const names={dashboard:"ภาพรวม",tables:"โต๊ะสนุกเกอร์",pos:"POS อาหาร/เครื่องดื่ม",members:"สมาชิก",bills:"ประวัติบิล",reports:"รายงานและสถิติ",settings:"ตั้งค่าร้าน"}; $("#title").textContent=names[page]; $("#clock").textContent=new Date().toLocaleString("th-TH"); $("#currentUser").textContent=`${state.user.displayName} (${state.user.role})`; const pages={dashboard,tables,pos,members,bills,reports,settings}; $("#app").innerHTML=pages[page](); bind(); }
function dashboard(){ const paid=state.bills.filter(b=>b.status==="paid"&&billReportingDateKey(b)===thaiTodayKey()); const total=paid.reduce((s,b)=>s+b.total,0); return `<div class="grid"><div class="card"><div class="muted">รายได้วันนี้</div><div class="stat">${money(total)}</div></div><div class="card"><div class="muted">โต๊ะกำลังเล่น</div><div class="stat">${state.tables.filter(t=>t.status==="playing").length}/${state.tables.length}</div></div><div class="card"><div class="muted">สมาชิก</div><div class="stat">${state.members.length}</div></div><div class="card"><div class="muted">บิลวันนี้</div><div class="stat">${paid.length}</div></div></div><h3 style="margin-top:25px">สถานะโต๊ะ</h3><div class="grid">${state.tables.map(tableCardV2).join("")}</div>`; }
function tableCard(t){ const items=t.items.reduce((s,i)=>s+i.price*i.quantity,0); return `<div class="card table ${t.status}"><h3>${t.name}<span class="badge ${t.status}">${t.status==="playing"?"กำลังเล่น":"ว่าง"}</span></h3>${t.status==="playing"?`<div class="muted">${t.member?`สมาชิก: ${t.member.name}`:"ลูกค้าทั่วไป"}</div><p>เริ่ม ${time(t.startTime)} · ${duration(t.elapsedSeconds)}</p><div class="total">${money(t.currentPrice+items)}</div><small>ค่าโต๊ะ ${money(t.currentPrice)} · POS ${money(items)}</small>`:`<p class="muted">พร้อมใช้งาน</p>`}<div class="actions">${t.status==="free"?`<button data-start="${t.id}">เปิดโต๊ะ</button>`:`<button data-order="${t.id}">เพิ่มรายการ</button><button class="success" data-checkout="${t.id}">คิดเงิน</button>`}<button class="outline" data-relay="${t.id}">${t.relayState==="on"?"ปิด Relay":"เปิด Relay"}</button></div></div>`; }
function tableCardV2(t){ const items=t.items.reduce((sum,item)=>sum+item.price*item.quantity,0), active=t.status!=="free", label={playing:"กำลังเล่น",paused:"พักเวลา",awaiting_payment:"รอชำระเงิน",free:"ว่าง"}[t.status]||t.status; const details=active?`<div class="muted">${t.member?`สมาชิก: ${t.member.name}`:"ลูกค้าทั่วไป"}</div><p>เริ่ม ${time(t.startTime)} · ${duration(t.elapsedSeconds||0)}</p><div class="total">${money((t.currentPrice||0)+items)}</div><small>ค่าโต๊ะ ${money(t.currentPrice)} · POS ${money(items)}</small>`:`<p class="muted">พร้อมใช้งาน</p>`; const actions=t.status==="free"?`<button data-start="${t.id}">เปิดโต๊ะ</button>`:t.status==="playing"?`<button data-order="${t.id}">เพิ่มรายการ</button><button class="success" data-checkout="${t.id}">คิดเงิน</button><button class="danger" data-cancel="${t.id}">ยกเลิก</button>`:t.status==="paused"?`<button data-resume="${t.id}">เล่นต่อ</button><button class="success" data-checkout="${t.id}">คิดเงิน</button><button class="danger" data-cancel="${t.id}">ยกเลิก</button>`:`<span class="muted">รอยืนยันการชำระเงิน</span>`; return `<div class="card table ${t.status}"><h3>${t.name}<span class="badge ${t.status}">${label}</span></h3>${details}<div class="actions">${actions}<button class="outline" data-relay="${t.id}">${t.relayState==="on"?"ปิด Relay":"เปิด Relay"}</button></div></div>`; }
function tables(){ return `<div class="grid">${state.tables.map(tableCardV2).join("")}</div>`; }
function pos(){ const open=state.tables.filter(t=>t.status==="playing"); return `<div class="card"><h3>เลือกโต๊ะเพื่อเพิ่มรายการ</h3>${open.length?`<select id="posTable">${open.map(t=>`<option value="${t.id}">${t.name} — ${t.member?.name||"ลูกค้าทั่วไป"}</option>`).join("")}</select><div class="grid">${state.products.filter(p=>p.active).map(p=>`<div class="card"><b>${p.name}</b><p class="muted">${p.category}</p><div class="total">${money(p.price)}</div><button data-product="${p.id}">+ เพิ่มรายการ</button></div>`).join("")}</div>`:`<p class="muted">ยังไม่มีโต๊ะที่เปิดใช้งาน</p>`}</div><div class="card" style="margin-top:18px"><h3>เพิ่มสินค้า</h3><form id="productForm" class="two"><input name="name" placeholder="ชื่อสินค้า" required><input name="price" type="number" min="0" placeholder="ราคา" required><input name="category" placeholder="หมวดหมู่ เช่น เครื่องดื่ม"><button>บันทึกสินค้า</button></form></div>`; }
function members(){ return `<div class="grid"><div class="card form"><h3>เพิ่มสมาชิก</h3><form id="memberForm"><label>ชื่อ</label><input name="name" required><label>โทรศัพท์</label><input name="phone"><label>แต้มเริ่มต้น</label><input name="points" type="number" value="0"><label>หมายเหตุ</label><input name="note"><button>บันทึกสมาชิก</button></form></div><div class="card"><h3>รายชื่อสมาชิก (${state.members.length})</h3>${state.members.length?`<table><tr><th>รหัส</th><th>ชื่อ</th><th>โทรศัพท์</th><th>แต้ม</th></tr>${state.members.map(m=>`<tr><td>${m.code}</td><td>${m.name}</td><td>${m.phone||"-"}</td><td>${m.points}</td></tr>`).join("")}</table>`:`<p class="muted">ยังไม่มีข้อมูลสมาชิก</p>`}</div></div>`; }
// Bills, POS orders and the audit trail are kept in month files, and these screens read the most
// recent months unless a date range is given (see services/bill-history-service.js). Say so, so a
// count that only covers the default window is never mistaken for "this is all there is".
function historyScopeNote(scope){ return scope && scope.bounded ? ` · แสดง ${scope.months} เดือนล่าสุด — ระบุช่วงวันที่เพื่อดูย้อนหลัง` : ""; }
function bills(){ const result=billHistory||{items:state.bills,pagination:{page:1,total:state.bills.length,totalPages:1}}; const method=b=>b.paymentMethod==="transfer"?"โอนเงิน":b.paymentMethod==="qr"?"QR Payment":"เงินสด"; const label=b=>b.status==="paid"?"ชำระแล้ว":b.status==="void"?"ยกเลิก": "รอชำระ"; return `<div class="card"><h3>ประวัติบิล</h3><form id="billSearchForm" class="two"><input name="receipt" placeholder="ค้นหาเลขใบเสร็จ"><input name="table" placeholder="ค้นหาโต๊ะ / หมายเลขโต๊ะ"><input name="from" type="date"><input name="to" type="date"><select name="status"><option value="">ทุกสถานะ</option><option value="paid">ชำระแล้ว</option><option value="void">ยกเลิก</option><option value="awaiting_payment">รอชำระ</option></select><button>ค้นหา</button></form><p class="muted">พบ ${result.pagination.total} บิล · เรียงรายการล่าสุดก่อน${historyScopeNote(result.scope)}</p><table><tr><th>เลขบิล</th><th>เวลา</th><th>โต๊ะ / ลูกค้า</th><th>ยอด</th><th>การชำระ</th><th>สถานะ</th><th></th></tr>${result.items.map(b=>`<tr><td>${escapeHtml(b.receiptNumber||b.number)}</td><td>${new Date(b.createdAt).toLocaleString("th-TH")}</td><td>${escapeHtml(b.tableName)}<br><small>${escapeHtml(b.memberName)}</small></td><td>${money(b.total)}</td><td>${method(b)}</td><td><span class="badge ${b.status}">${label(b)}</span></td><td><div class="actions"><button class="outline" data-bill-details="${b.id}">รายละเอียด</button><button class="outline" data-bill-reprint="${b.id}">พิมพ์ซ้ำ</button>${b.status!=="void"?`<button class="danger" data-void-bill="${b.id}">Void</button>`:""}</div></td></tr>`).join("")||`<tr><td colspan="7" class="muted">ไม่พบบิลตามเงื่อนไข</td></tr>`}</table></div>`; }
// Bill History loads its own page of bills via /api/bills, which is not always the same
// set as the already-loaded state.bills that printBill() reads from (e.g. after a date-range
// search). Merge the found record into state.bills first so reprinting works for any bill
// visible in this table, using the exact same immutable stored data — same receipt number
// as the original print, per the Production Acceptance Checklist "reprint uses same number".
function reprintBillFromHistory(id){ const bill=(billHistory?.items||[]).find(item=>item.id===id)||state.bills.find(item=>item.id===id); if(!bill) return notify("ไม่พบบิลนี้",true); if(!state.bills.some(item=>item.id===id)) state.bills=[...state.bills,bill]; printBill(id); }
function reports(){ const a=analytics; const periodInput=reportType==="range"?`<input name="from" type="date" value="${reportFrom}" required><input name="to" type="date" value="${reportTo}" required>`:reportType==="year"?`<input name="period" type="number" min="2020" max="2100" value="${reportPeriod}" required>`:reportType==="day"?`<input name="period" type="date" value="${reportPeriod}" required>`:`<input name="period" type="month" value="${reportPeriod}" required>`; if(reportError)return `<div class="card"><h3>โหลดรายงานไม่สำเร็จ</h3><p class="muted">${escapeHtml(reportError)}</p><button id="retryReports">ลองใหม่</button></div>`; if(!a)return `<div class="card">กำลังโหลดรายงาน…</div>`; const hour=a.peakHour.bills?`${String(a.peakHour.hour).padStart(2,"0")}:00–${String(a.peakHour.hour).padStart(2,"0")}:59`:"ยังไม่มีข้อมูล"; const weekday=a.peakWeekday.bills?a.peakWeekday.name:"ยังไม่มีข้อมูล"; const max=Math.max(...a.daily.map(x=>x.revenue),1); return `<div class="card"><form id="reportFilter" class="two"><select name="type" id="reportType"><option value="day" ${reportType==="day"?"selected":""}>รายวัน</option><option value="month" ${reportType==="month"?"selected":""}>รายเดือน</option><option value="year" ${reportType==="year"?"selected":""}>รายปี</option><option value="range" ${reportType==="range"?"selected":""}>กำหนดช่วงวันที่เอง</option></select>${periodInput}<button>แสดงรายงาน</button></form></div><div class="grid" style="margin-top:18px"><div class="card"><div class="muted">รายได้รวม</div><div class="stat">${money(a.revenue)}</div></div><div class="card"><div class="muted">ค่าโต๊ะ / POS</div><div class="stat">${money(a.tableRevenue)} / ${money(a.posRevenue)}</div></div><div class="card"><div class="muted">จำนวนบิล / ยอดเฉลี่ย</div><div class="stat">${a.billCount} / ${money(a.averageBill)}</div></div><div class="card"><div class="muted">ช่วงเวลาลูกค้าเยอะที่สุด</div><div class="stat">${hour}</div><small>${a.peakHour.bills} บิล · ${money(a.peakHour.revenue)}</small></div></div>${profitSection(a)}`; }
// Axis ticks on round numbers (1/2/2.5/5 × 10^n) covering the data, so the gridlines land on
// values a person would actually say out loud rather than on 1,337.
function niceTicks(min,max){
  const span=(max-min)||Math.abs(max)||1, rough=span/4, magnitude=Math.pow(10,Math.floor(Math.log10(rough)));
  const step=[1,2,2.5,5,10].map(multiple=>multiple*magnitude).find(candidate=>candidate>=rough)||10*magnitude;
  const lo=Math.floor(min/step)*step, hi=Math.ceil(max/step)*step, ticks=[];
  for(let value=lo;value<=hi+step/2;value+=step)ticks.push(Number(value.toFixed(6)));
  return {ticks,lo,hi:hi===lo?lo+step:hi};
}
// Bars are revenue, the line is profit — BOTH in baht on ONE axis. The obvious "combo" here would
// have been revenue bars against a margin-% line on a second y-scale, and that is deliberately not
// what this is: with two independent scales the crossings and gaps mean whatever the scales were
// chosen to make them mean. Same-unit keeps every comparison honest, and it reads better anyway —
// the gap between a bar's cap and the line IS that product's cost.
// Rows arrive already shaped as {label, barValue, lineValue, tooltip[]}: the chart knows nothing
// about what they mean, so the same validated geometry, colours and one-axis rule serve the revenue
// view and would serve any other. The mapping from domain fields lives at each call site.
function comboChart(rows,{legend=["",""],ariaLabel="กราฟ",emptyText="ไม่มีข้อมูลในช่วงเวลานี้",labelMaxChars=13}={}){
  const products=rows;
  if(!products.length)return `<p class="muted">${escapeHtml(emptyText)}</p>`;
  const W=760,H=340,padL=70,padR=18,padT=22,padB=86,plotW=W-padL-padR,plotH=H-padT-padB;
  const revenues=products.map(item=>Number(item.barValue||0)),profits=products.map(item=>Number(item.lineValue||0));
  const {ticks,lo,hi}=niceTicks(Math.min(0,...profits),Math.max(0,...revenues,...profits));
  const y=value=>padT+plotH-((value-lo)/(hi-lo))*plotH;
  const band=plotW/products.length,barW=Math.min(24,band*0.5),centre=index=>padL+band*index+band/2;
  const zero=y(0);
  const grid=ticks.map(tick=>`<line x1="${padL}" x2="${W-padR}" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1"/><text x="${padL-10}" y="${(y(tick)+4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${Math.round(tick).toLocaleString("th-TH")}</text>`).join("");
  // 4px rounded cap, square where it meets the baseline — drawn as a path because rx would round
  // the foot of the bar too and detach it from the axis it is measured from.
  const column=(x,top,width,base)=>{const height=Math.abs(base-top),radius=Math.min(4,width/2,height);
    return `<path d="M${x} ${base} L${x} ${top+radius} Q${x} ${top} ${x+radius} ${top} L${x+width-radius} ${top} Q${x+width} ${top} ${x+width} ${top+radius} L${x+width} ${base} Z" fill="var(--chart-series-1)"/>`;};
  const bars=products.map((item,index)=>{const value=Number(item.barValue||0);if(!value)return "";return column(centre(index)-barW/2,y(value),barW,zero);}).join("");
  const line=`<polyline points="${products.map((item,index)=>`${centre(index).toFixed(1)},${y(Number(item.lineValue||0)).toFixed(1)}`).join(" ")}" fill="none" stroke="var(--chart-series-2)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const dots=products.map((item,index)=>`<circle cx="${centre(index).toFixed(1)}" cy="${y(Number(item.lineValue||0)).toFixed(1)}" r="4.5" fill="var(--chart-series-2)" stroke="var(--surface)" stroke-width="2"/>`).join("");
  // One direct label, on the tallest bar. A number over every bar is noise nobody reads; the rest of
  // the values live in the tooltip and the table below.
  const best=revenues.indexOf(Math.max(...revenues));
  const peak=revenues[best]?`<text x="${centre(best).toFixed(1)}" y="${(y(revenues[best])-10).toFixed(1)}" text-anchor="middle" class="chart-peak-text">${money(revenues[best])}</text>`:"";
  // Past a dozen or so columns the rotated labels are wider than their own band and overlap into an
  // unreadable smear — a month of daily bars collided on every adjacent pair. Thin them to roughly
  // ten, counted back from the most recent column so the newest is always the one that keeps its
  // label. Every column still names itself in the tooltip, so no date is actually lost.
  const labelStep=Math.max(1,Math.ceil(products.length/10));
  const labels=products.map((item,index)=>{if((products.length-1-index)%labelStep)return "";const name=String(item.label||"");const short=name.length>labelMaxChars?`${name.slice(0,labelMaxChars-1)}…`:name;const x=centre(index).toFixed(1),ly=(padT+plotH+16).toFixed(1);
    return `<text x="${x}" y="${ly}" text-anchor="end" transform="rotate(-32 ${x} ${ly})" class="chart-axis-text">${escapeHtml(short)}</text>`;}).join("");
  const hits=products.map((item,index)=>`<rect x="${(padL+band*index).toFixed(1)}" y="${padT}" width="${band.toFixed(1)}" height="${plotH}" fill="transparent" data-chart-point="${escapeHtml((item.tooltip||[]).join("|"))}"/>`).join("");
  // Two swatches for what is really one measure would invite the reader to look for a difference
  // between the bars and the line that does not exist. A single-series chart is named by its
  // heading instead.
  const legendBox=legend.filter(Boolean).length>1?`<div class="chart-legend"><span><i style="background:var(--chart-series-1)"></i>${escapeHtml(legend[0])}</span><span><i class="line" style="background:var(--chart-series-2)"></i>${escapeHtml(legend[1])}</span></div>`:"";
  return `${legendBox}
    <div class="chart-scroll"><div class="chart-holder"><svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="${escapeHtml(ariaLabel)}">
      ${grid}${lo<0?`<line x1="${padL}" x2="${W-padR}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}" stroke="var(--chart-axis)" stroke-width="1"/>`:""}
      ${bars}${line}${dots}${peak}${labels}${hits}
    </svg><div id="chartTip" class="chart-tip hidden"></div></div></div>`;
}
function bindProfitChart(){
  const holder=document.querySelector(".chart-holder"),tip=$("#chartTip");
  if(!holder||!tip)return;
  holder.querySelectorAll("[data-chart-point]").forEach(hit=>{
    // The caller decides what a point says; the first line is its heading, the rest are detail.
    const show=event=>{const parts=hit.dataset.chartPoint.split("|");
      tip.innerHTML=`<b>${escapeHtml(parts[0]||"")}</b>${parts.slice(1).map(part=>`<br>${escapeHtml(part)}`).join("")}`;
      tip.classList.remove("hidden");
      const box=holder.getBoundingClientRect(),tipBox=tip.getBoundingClientRect();
      // Clamp inside the chart so a tooltip on the last product doesn't hang off the right edge.
      const left=Math.min(Math.max(event.clientX-box.left+12,0),Math.max(box.width-tipBox.width,0));
      tip.style.left=`${left}px`;tip.style.top=`${Math.max(event.clientY-box.top-12,0)}px`;};
    hit.addEventListener("mouseenter",show);
    hit.addEventListener("mousemove",show);
    hit.addEventListener("mouseleave",()=>tip.classList.add("hidden"));
  });
  holder.addEventListener("mouseleave",()=>tip.classList.add("hidden"));
}
// Profit is revenue minus the cost of goods sold on POS items; table time carries no cost, so it
// is entirely margin. Shown to OWNER/MANAGER only — cost prices are not staff-facing.
function profitSection(a){
  if(!["OWNER","MANAGER"].includes(state.user.role))return "";
  const profit=Number(a.grossProfit||0), loss=profit<0;
  const estimated=Number(a.estimatedCostItems||0);
  const note=estimated?`<p class="wizard-status warning" style="margin-top:12px">มี ${estimated} รายการที่ไม่ได้บันทึกต้นทุนไว้ตอนขาย จึงใช้ต้นทุนล่าสุดของสินค้าประมาณการแทน ตัวเลขกำไรส่วนนี้เป็นค่าประมาณ</p>`:"";
  const rows=(a.topProducts||[]).map(item=>`<tr><td>${escapeHtml(item.name)}</td><td class="right">${item.quantity}</td><td class="right">${money(item.revenue)}</td><td class="right">${money(item.cost||0)}</td><td class="right" style="color:${Number(item.profit||0)<0?"#f87171":"#4ade80"}">${money(item.profit||0)}</td></tr>`).join("")||'<tr><td colspan="5" class="muted">ไม่มีข้อมูล</td></tr>';
  return `<div class="grid" style="margin-top:18px">
    <div class="card"><div class="muted">${loss?"ขาดทุนสุทธิ":"กำไรขั้นต้น"}</div><div class="stat" style="color:${loss?"#f87171":"#4ade80"}">${money(profit)}</div><small>อัตรากำไร ${a.profitMargin||0}%</small></div>
    <div class="card"><div class="muted">ต้นทุนสินค้าที่ขาย</div><div class="stat">${money(a.posCost||0)}</div><small>จากยอด POS ${money(a.posRevenue||0)}</small></div>
    <div class="card"><div class="muted">กำไรจาก POS</div><div class="stat" style="color:${Number(a.posProfit||0)<0?"#f87171":"#4ade80"}">${money(a.posProfit||0)}</div><small>อัตรากำไร POS ${a.posMargin||0}%</small></div>
    <div class="card"><div class="muted">กำไรจากค่าโต๊ะ</div><div class="stat" style="color:#4ade80">${money(a.tableRevenue||0)}</div><small>ค่าโต๊ะไม่มีต้นทุนสินค้า</small></div>
  </div>${revenueSection(a)}<div class="card" style="margin-top:18px"><h3>กำไรรายสินค้า</h3><table><tr><th>สินค้า</th><th class="right">จำนวน</th><th class="right">ยอดขาย</th><th class="right">ต้นทุน</th><th class="right">กำไร</th></tr>${rows}</table>${note}</div>`;
}
// Days with no bills are absent from a.daily entirely. Left as-is the line would run straight from
// one trading day to the next across the gap, drawing a slope through days that simply had no
// sales; filling them with zero says what actually happened. Only the interior is filled — the
// range is whatever the period actually returned, not invented either side of it.
function fillMissingDays(daily){
  if(daily.length<2)return daily;
  const byDate=new Map(daily.map(entry=>[entry.date,entry]));
  const out=[],cursor=new Date(`${daily[0].date}T00:00:00Z`),last=new Date(`${daily[daily.length-1].date}T00:00:00Z`);
  while(cursor<=last){
    const key=cursor.toISOString().slice(0,10);
    out.push(byDate.get(key)||{date:key,revenue:0,tableRevenue:0,posRevenue:0});
    cursor.setUTCDate(cursor.getUTCDate()+1);
  }
  return out;
}
// Same interior-only fill as days, one level up: a year with a quiet February should show February
// as a gap in the trend, not as a line drawn straight over it.
function fillMissingMonths(months){
  if(months.length<2)return months;
  const byKey=new Map(months.map(entry=>[entry.key,entry]));
  const out=[],cursor=new Date(`${months[0].key}-01T00:00:00Z`),last=new Date(`${months[months.length-1].key}-01T00:00:00Z`);
  while(cursor<=last){
    const key=cursor.toISOString().slice(0,7);
    out.push(byKey.get(key)||{key,revenue:0,tableRevenue:0,posRevenue:0});
    cursor.setUTCMonth(cursor.getUTCMonth()+1);
  }
  return out;
}
function monthBuckets(daily){
  const totals=new Map();
  for(const entry of daily||[]){
    const key=String(entry.date).slice(0,7), bucket=totals.get(key)||{key,revenue:0,tableRevenue:0,posRevenue:0};
    bucket.revenue+=Number(entry.revenue||0);bucket.tableRevenue+=Number(entry.tableRevenue||0);bucket.posRevenue+=Number(entry.posRevenue||0);
    totals.set(key,bucket);
  }
  return fillMissingMonths([...totals.values()].sort((a,b)=>a.key.localeCompare(b.key)));
}
// The x-axis follows the period the report is for, because that is the question being asked: a
// single day is a shape *within* that day, a month is its days, a year is its months.
function revenueBuckets(a){
  const asDate=iso=>new Date(`${iso}T00:00:00Z`);
  const split=entry=>[`ค่าโต๊ะ ${money(entry.tableRevenue||0)}`,`ค่าสินค้า ${money(entry.posRevenue||0)}`];
  if(reportType==="day"){
    const hours=a.hours||[], earning=hours.filter(entry=>Number(entry.revenue||0)>0);
    if(!earning.length)return [];
    // Trimmed to the hours the shop actually took money in, padded by one either side. A snooker
    // club is shut through most of the small hours and a dozen empty columns is just dead chart.
    const from=Math.max(0,earning[0].hour-1), to=Math.min(23,earning[earning.length-1].hour+1);
    return hours.slice(from,to+1).map(entry=>({
      label:`${String(entry.hour).padStart(2,"0")}:00`,
      value:Number(entry.revenue||0),
      detail:[`${entry.bills||0} บิล`]
    }));
  }
  const daily=a.daily||[];
  // A year is months. A custom range wider than about two months is too, or the columns become
  // slivers — days are still what a normal range asks for.
  if(reportType==="year"||fillMissingDays(daily).length>62){
    return monthBuckets(daily).map(entry=>({
      label:new Date(`${entry.key}-01T00:00:00Z`).toLocaleDateString("th-TH",{month:"short",year:"2-digit"}),
      value:Number(entry.revenue||0), detail:split(entry)
    }));
  }
  return fillMissingDays(daily).map(entry=>({
    label:asDate(entry.date).toLocaleDateString("th-TH",{day:"numeric",month:"short"}),
    value:Number(entry.revenue||0), detail:[asDate(entry.date).toLocaleDateString("th-TH",{weekday:"long"}),...split(entry)]
  }));
}
const REVENUE_BUCKET_CAPTION={day:"แบ่งตามชั่วโมงของวันที่เลือก (เฉพาะช่วงที่ร้านมีรายได้)",month:"แบ่งตามวันที่ในเดือนที่เลือก",year:"แบ่งตามเดือนของปีที่เลือก",range:"แบ่งตามวันในช่วงที่เลือก"};
// One series — total revenue — drawn as columns with a line across their caps, so the size of each
// period and the shape of the trend between them read at once. There is no second measure here, so
// there is no legend either: the heading already names what is plotted.
function revenueSection(a){
  const buckets=revenueBuckets(a);
  const rows=buckets.map(entry=>({
    label:entry.label, barValue:entry.value, lineValue:entry.value,
    tooltip:[entry.label,`รายได้รวม ${money(entry.value)}`,...(entry.detail||[])]
  }));
  const caption=reportType==="range"&&buckets.length&&/\d{2}$/.test(buckets[0].label)?"แบ่งตามเดือน (ช่วงที่เลือกยาวเกินกว่าจะแสดงรายวันได้)":REVENUE_BUCKET_CAPTION[reportType]||"";
  const numbers=buckets.length?buckets.map(entry=>`<tr><td>${escapeHtml(entry.label)}</td><td class="right"><b>${money(entry.value)}</b></td></tr>`).join(""):'<tr><td colspan="2" class="muted">ไม่มีข้อมูล</td></tr>';
  return `<div class="card" style="margin-top:18px"><h3>รายได้รวม</h3><p class="muted">${escapeHtml(caption)}</p>${comboChart(rows,{ariaLabel:"กราฟรายได้รวม",emptyText:"ไม่มีรายได้ในช่วงเวลานี้",labelMaxChars:11})}<details class="chart-table"><summary>ดูตัวเลขทั้งหมด</summary><table><tr><th>ช่วงเวลา</th><th class="right">รายได้รวม</th></tr>${numbers}</table></details></div>`;
}
let settingsTabView="general";
function settingsGeneralPanel(){ const s=state.settings; return `<div class="card form"><h3>ตั้งค่าร้าน</h3><form id="settingsForm"><label>ชื่อร้าน</label><input name="shopName" value="${s.shopName}"><label>จำนวนโต๊ะ</label><input name="tableCount" type="number" min="1" max="100" step="1" required value="${state.tables.length}"><small class="muted">เมื่อเพิ่ม ระบบจะสร้างโต๊ะใหม่อัตโนมัติ เมื่อลด ระบบจะลบโต๊ะลำดับท้ายที่ว่างเท่านั้นและสร้าง Backup ก่อนเปลี่ยน</small><label>อัตราค่าโต๊ะต่อชั่วโมง</label><input name="hourlyRate" type="number" min="0" value="${s.hourlyRate}"><label>ค่าบริการขั้นต่ำ</label><input name="minimumCharge" type="number" min="0" value="${s.minimumCharge}"><label>ตัดยอดรายวันเวลา (นาฬิกา)</label><input name="businessDayStartHour" type="number" min="0" max="23" step="1" required value="${s.businessDayStartHour??6}"><small class="muted">บิลที่เกิดก่อนเวลานี้จะนับเป็นยอดของวันก่อนหน้า เช่น ตั้ง 6 แปลว่าลูกค้าที่เล่นถึงตี 2 จะรวมอยู่ในยอดของเมื่อวาน ตั้ง 0 คือตัดยอดเที่ยงคืนแบบปฏิทินปกติ</small><label>PromptPay ID (สำหรับแสดงในขั้นต่อไป)</label><input name="promptPayId" value="${s.promptPayId||""}"><label>โฟลเดอร์สำรองข้อมูลภายนอก (ไม่บังคับ)</label><input name="backupExternalPath" placeholder="เช่น D:\\Backups หรือ \\\\NAS\\backups" value="${escapeHtml(s.backupExternalPath||"")}"><small class="muted">ถ้าระบุ ระบบจะคัดลอกไฟล์สำรองไปที่นี่ด้วยทุกครั้งที่สำรองข้อมูล (เช่น ไดรฟ์ USB ที่เสียบค้างไว้) โดยไม่กระทบการสำรองข้อมูลหลักถ้าไดรฟ์นี้ไม่พร้อมใช้งาน</small><button>บันทึก</button></form><p class="muted">หลังเพิ่มโต๊ะ ให้ไป Hardware Manager เพื่อผูกโต๊ะใหม่กับ Device และช่อง Relay</p></div>${backupSection()}`; }
// Pricing profiles + per-table override + Happy Hour rules. See domain/pricing.js#resolveEffectiveProfile.
const PRICING_WEEKDAY_LABELS=["อา","จ","อ","พ","พฤ","ศ","ส"];
// "3 แต้ม/รอบ" or "แต้มตามค่าเริ่มต้น" — an empty points field means the shop-wide loyalty setting,
// which has to read as a deliberate choice rather than as zero points.
function pointsPerIntervalInWords(points){
  const shopWide=state.settings.loyalty?.tablePointsPerHour??5;
  return points==null||points===""?`แต้มตามค่าเริ่มต้น (${shopWide})`:`${Number(points)} แต้ม/รอบ`;
}
function pricingProfileRuleSummary(rule){
  const days=Array.isArray(rule.weekdays)&&rule.weekdays.length?rule.weekdays.map(d=>PRICING_WEEKDAY_LABELS[d]).join(","):"ทุกวัน";
  const time=rule.startTime||rule.endTime?`${rule.startTime||"00:00"}-${rule.endTime||"24:00"}`:"ทั้งวัน";
  return `${escapeHtml(days)} ${escapeHtml(time)} — ${money(rule.rateSatang/100)}/ชม. · ${pointsPerIntervalInWords(rule.pointsPerInterval)}`;
}
function pricingProfilesPanel(){
  const profiles=state.settings.pricingProfiles||[], defaultId=state.settings.defaultPricingProfileId;
  const profileCards=profiles.map(p=>`<div class="card"><h3>${escapeHtml(p.name)}${p.id===defaultId?' <span class="badge">ค่าเริ่มต้น</span>':""}</h3><p>อัตรา ${money(p.rateSatang/100)}/ชม. · ${pointsPerIntervalInWords(p.pointsPerInterval)} · ขั้นต่ำ ${money(p.minimumChargeSatang/100)}</p><p>ซ้อมเดี่ยว: ${p.practiceRateSatang==null?'<span class="muted">ไม่เปิดใช้</span>':`<b>${money(p.practiceRateSatang/100)}/ชม.</b> · ${pointsPerIntervalInWords(p.practicePointsPerInterval)}`}</p>${(p.timeRules||[]).length?`<ul>${(p.timeRules||[]).map(r=>`<li>${pricingProfileRuleSummary(r)}</li>`).join("")}</ul>`:'<p class="muted">ไม่มีกฎราคาพิเศษ</p>'}<div class="actions"><button type="button" class="outline" data-edit-profile="${p.id}">แก้ไข</button>${p.id!==defaultId?`<button type="button" class="danger" data-delete-profile="${p.id}">ลบ</button>`:""}</div></div>`).join("");
  const tableRows=state.tables.map(t=>`<tr><td>${escapeHtml(t.name)}</td><td><select data-table-profile="${t.id}">${profiles.map(p=>`<option value="${p.id}" ${(t.pricingProfileId||defaultId)===p.id?"selected":""}>${escapeHtml(p.name)}${p.id===defaultId?" (ค่าเริ่มต้น)":""}</option>`).join("")}</select></td></tr>`).join("");
  return `<div class="card"><h3>โปรไฟล์ราคา</h3><p class="muted">แต่ละโปรไฟล์ตั้งอัตราค่าโต๊ะและกฎราคาพิเศษ (Happy Hour) ของตัวเองได้แยกกัน — โปรไฟล์ราคาถูกล็อกตอนกด "เปิดโต๊ะ" (แก้โปรไฟล์ทีหลังไม่กระทบโต๊ะที่เปิดอยู่) แต่ค่าโต๊ะคิดตามราคาของแต่ละช่วงเวลาจริง — เล่นคร่อม Happy Hour จะถูกแบ่งคิดตามเรตของแต่ละช่วง และใบเสร็จจะแสดงแยกบรรทัดให้เห็นชัด</p><div class="grid">${profileCards}</div><button type="button" id="addPricingProfile">+ เพิ่มโปรไฟล์</button></div><div class="card form" style="margin-top:18px"><h3>ราคาโต๊ะแยกตามโต๊ะ</h3><p class="muted">เช่น ห้อง VIP ที่ตั้งราคาไม่เหมือนโต๊ะทั่วไป — ไม่เลือกจะใช้โปรไฟล์เริ่มต้น</p><table><tr><th>โต๊ะ</th><th>โปรไฟล์ราคา</th></tr>${tableRows}</table></div>`;
}
function pricingProfileRuleRowHtml(rule={},index){
  return `<div class="card pricing-rule-row" data-rule-index="${index}" style="margin-top:10px"><div class="two">${PRICING_WEEKDAY_LABELS.map((label,day)=>`<label class="checkbox-line"><input type="checkbox" class="rule-weekday" value="${day}" ${Array.isArray(rule.weekdays)&&rule.weekdays.includes(day)?"checked":""}> ${label}</label>`).join("")}</div><label>เวลาเริ่ม (ว่าง = ทั้งวัน)</label>${hourMinuteFieldHtml({hiddenAttributes:'class="rule-start"',value:rule.startTime||"",emptyLabel:"ทั้งวัน"})}<label>เวลาสิ้นสุด</label>${hourMinuteFieldHtml({hiddenAttributes:'class="rule-end"',value:rule.endTime||"",emptyLabel:"ทั้งวัน"})}<label>อัตราพิเศษ (บาท/ชม.)</label><input type="number" min="0" step="1" class="rule-rate" required value="${rule.rateSatang!=null?rule.rateSatang/100:""}"><label>แต้มที่ได้ต่อรอบในช่วงนี้ (เว้นว่าง = ใช้ค่าเริ่มต้น)</label><input type="number" min="0" step="1" class="rule-points" placeholder="ค่าเริ่มต้น" value="${rule.pointsPerInterval!=null?rule.pointsPerInterval:""}"><button type="button" class="outline danger" data-remove-rule="${index}">ลบกฎนี้</button></div>`;
}
function pricingProfileFormHtml(profile){
  const rules=profile?.timeRules||[];
  return `<label>ชื่อโปรไฟล์</label><input id="profileName" required value="${escapeHtml(profile?.name||"")}"><label>อัตราค่าโต๊ะ (บาท/ชม.)</label><input id="profileRate" type="number" min="0" step="0.01" required value="${profile?profile.rateSatang/100:state.settings.hourlyRate}"><label>แต้มที่ได้ต่อรอบ (เว้นว่าง = ใช้ค่าเริ่มต้นของร้าน)</label><input id="profilePoints" type="number" min="0" step="1" placeholder="ค่าเริ่มต้น" value="${profile?.pointsPerInterval!=null?profile.pointsPerInterval:""}"><label>ค่าบริการขั้นต่ำ (บาท)</label><input id="profileMinCharge" type="number" min="0" step="0.01" required value="${profile?profile.minimumChargeSatang/100:state.settings.minimumCharge}"><h4 style="margin-top:14px">ซ้อมเดี่ยว</h4><p class="muted">ราคาสำหรับลูกค้าที่มาซ้อมคนเดียว — เว้นว่างคือไม่เปิดใช้ ปุ่ม "ซ้อม" จะไม่ขึ้นบนโต๊ะที่ใช้โปรไฟล์นี้ · ราคาซ้อมเป็นราคาคงที่ ไม่ถูก Happy Hour ทับ</p><label>ราคาซ้อมเดี่ยว (บาท/ชม.)</label><input id="profilePracticeRate" type="number" min="0" step="1" placeholder="ไม่เปิดใช้" value="${profile?.practiceRateSatang!=null?profile.practiceRateSatang/100:""}"><label>แต้มที่ได้ต่อรอบตอนซ้อม (เว้นว่าง = ใช้ค่าเริ่มต้น)</label><input id="profilePracticePoints" type="number" min="0" step="1" placeholder="ค่าเริ่มต้น" value="${profile?.practicePointsPerInterval!=null?profile.practicePointsPerInterval:""}"><h4 style="margin-top:14px">กฎราคาพิเศษ (Happy Hour)</h4><p class="muted">ไม่เลือกวัน = ทุกวัน, เว้นเวลาว่าง = ทั้งวัน ใช้กฎแรกที่ตรงเงื่อนไขตามลำดับที่แสดง</p><div id="pricingRuleRows">${rules.map((r,i)=>pricingProfileRuleRowHtml(r,i)).join("")}</div><button type="button" id="addPricingRule" class="outline" style="margin-top:10px">+ เพิ่มกฎราคาพิเศษ</button>`;
}
function bindPricingRuleRowRemoval(){document.querySelectorAll("[data-remove-rule]").forEach(button=>button.onclick=()=>button.closest(".pricing-rule-row").remove());}
// Blank stays blank all the way to the server: null means "fall back to the shop-wide rate", and
// coercing it to 0 here would quietly stop that Happy Hour from earning anything at all.
function optionalPointsField(input){
  const raw=String(input?.value??"").trim();
  return raw===""?null:Math.max(0,Math.round(Number(raw)||0));
}
function readPricingRulesFromForm(){
  return [...document.querySelectorAll(".pricing-rule-row")].map(row=>({
    id:row.dataset.ruleIndex,
    weekdays:[...row.querySelectorAll(".rule-weekday:checked")].map(el=>Number(el.value)),
    startTime:row.querySelector(".rule-start").value||"",
    endTime:row.querySelector(".rule-end").value||"",
    rateSatang:Math.round(Number(row.querySelector(".rule-rate").value||0)*100),
    pointsPerInterval:optionalPointsField(row.querySelector(".rule-points"))
  }));
}
function pricingProfileDialog(profileId){
  const profiles=state.settings.pricingProfiles||[], profile=profileId?profiles.find(p=>p.id===profileId):null;
  openModal(`<h3>${profile?"แก้ไขโปรไฟล์ราคา":"เพิ่มโปรไฟล์ราคา"}</h3>${pricingProfileFormHtml(profile)}<div class="actions" style="margin-top:14px"><button type="button" class="outline" id="cancelPricingProfile">กลับ</button><button type="button" class="success" id="savePricingProfile">บันทึก</button></div>`);
  bindPricingRuleRowRemoval();
  $("#addPricingRule").onclick=()=>{const rows=$("#pricingRuleRows");rows.insertAdjacentHTML("beforeend",pricingProfileRuleRowHtml({},rows.children.length));bindPricingRuleRowRemoval();};
  $("#cancelPricingProfile").onclick=closeModal;
  $("#savePricingProfile").onclick=async()=>{
    const name=$("#profileName").value.trim();
    if(!name)return notify("กรุณาระบุชื่อโปรไฟล์",true);
    const practiceRaw=String($("#profilePracticeRate").value??"").trim();
    const nextProfile={id:profile?.id||`profile-${Date.now().toString(36)}`,name,unit:"HOUR",rateSatang:Math.round(Number($("#profileRate").value||0)*100),minimumChargeSatang:Math.round(Number($("#profileMinCharge").value||0)*100),roundingRule:"UP_TO_BAHT",weekdayRules:[],pointsPerInterval:optionalPointsField($("#profilePoints")),practiceRateSatang:practiceRaw===""?null:Math.round(Number(practiceRaw||0)*100),practicePointsPerInterval:optionalPointsField($("#profilePracticePoints")),timeRules:readPricingRulesFromForm().map(({id,...rule})=>rule)};
    const nextProfiles=profile?profiles.map(p=>p.id===profile.id?nextProfile:p):[...profiles,nextProfile];
    const button=$("#savePricingProfile");button.disabled=true;
    try{await api("/api/settings",{method:"PUT",body:JSON.stringify({pricingProfiles:nextProfiles})});closeModal();await refresh();render();notify("บันทึกโปรไฟล์ราคาแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}
  };
}
async function deletePricingProfile(profileId){
  const profile=(state.settings.pricingProfiles||[]).find(p=>p.id===profileId);
  if(!profile)return;
  const affectedTables=state.tables.filter(t=>t.pricingProfileId===profileId).length;
  if(!confirm(`ยืนยันลบโปรไฟล์ "${profile.name}"?${affectedTables?`\nโต๊ะ ${affectedTables} โต๊ะที่ใช้โปรไฟล์นี้จะถูกดึงกลับไปใช้โปรไฟล์เริ่มต้นอัตโนมัติ`:""}`))return;
  try{await api("/api/settings",{method:"PUT",body:JSON.stringify({pricingProfiles:(state.settings.pricingProfiles||[]).filter(p=>p.id!==profileId)})});await refresh();render();notify("ลบโปรไฟล์ราคาแล้ว");}catch(error){notify(error.message,true);}
}
async function assignTablePricingProfile(tableId,pricingProfileId){
  try{await api(`/api/tables/${tableId}/pricing-profile`,{method:"PUT",body:JSON.stringify({pricingProfileId:pricingProfileId||null})});await refresh();notify("ตั้งค่าโปรไฟล์ราคาของโต๊ะแล้ว");}catch(error){notify(error.message,true);render();}
}
const bindPricingProfiles9e=bind;bind=function(){
  bindPricingProfiles9e();
  $("#addPricingProfile")&&($("#addPricingProfile").onclick=()=>pricingProfileDialog(null));
  document.querySelectorAll("[data-edit-profile]").forEach(button=>button.onclick=()=>pricingProfileDialog(button.dataset.editProfile));
  document.querySelectorAll("[data-delete-profile]").forEach(button=>button.onclick=()=>deletePricingProfile(button.dataset.deleteProfile));
  document.querySelectorAll("[data-table-profile]").forEach(select=>select.onchange=()=>assignTablePricingProfile(select.dataset.tableProfile,select.value));
};
// "พนักงาน", "Active Sessions", "บัญชีของฉัน" used to be separate top-level nav pages — folded in
// here as settings tabs so the sidebar isn't cluttered with account/admin plumbing. Their render
// functions (staff/sessions/account) and all existing bind()/data-loading wiring for them are
// untouched; only where they're reached from changed.
function settings(){
  const role=state.user.role, showAuditTab=auditLogAllowed();
  // Tab visibility mirrors each tab's own backend permission, so nobody sees a tab whose actions
  // would just 403 anyway: "ทั่วไป"/"พนักงาน"/"ราคาโต๊ะ" need OWNER (SETTINGS_MANAGE/USER_MANAGE),
  // "Active Sessions" needs OWNER or MANAGER, "บัญชีของฉัน" (change own password) is open to every
  // role — it must never end up gated out, since it's the only UI path to that for non-OWNER staff.
  const tabDefs=[];
  if(role==="OWNER")tabDefs.push(["general","ทั่วไป"]);
  if(role==="OWNER")tabDefs.push(["pricing","ราคาโต๊ะ"]);
  if(couponAllowed())tabDefs.push(["coupons","คูปอง"]);
  if(role==="OWNER")tabDefs.push(["staff","พนักงาน"]);
  if(["OWNER","MANAGER"].includes(role))tabDefs.push(["sessions","Active Sessions"]);
  tabDefs.push(["account","บัญชีของฉัน"]);
  if(showAuditTab)tabDefs.push(["auditlog","ประวัติการใช้งาน"]);
  // Task A3: Settings → AI Bridge (public/js/ai-bridge-settings.js). Main re-checks the role itself.
  if(typeof aiBridgePanel==="function"&&["OWNER","MANAGER"].includes(role))tabDefs.push(["aibridge","AI Bridge"]);
  const validTabs=tabDefs.map(([key])=>key);
  const activeTab=validTabs.includes(settingsTabView)?settingsTabView:tabDefs[0][0];
  // Persist the resolved tab back to the global: the general-tab-only patches below (Security,
  // Display, Reward, Reservation settings) key off this exact variable to decide whether to render
  // — if a non-OWNER role's requested tab fell back (e.g. "general" isn't in their tabDefs, so they
  // land on "account"), those patches must see the ACTUAL displayed tab, not the stale request.
  settingsTabView=activeTab;
  const tabs=`<div class="page-settings-tabs">${tabDefs.map(([key,label])=>`<button type="button" class="settings-tab-btn ${activeTab===key?"active":""}" data-settings-tab="${key}">${label}</button>`).join("")}</div>`;
  const panels={general:settingsGeneralPanel,pricing:pricingProfilesPanel,coupons,staff,sessions,account,auditlog,aibridge:()=>aiBridgePanel()};
  return `${tabs}${panels[activeTab]()}`;
}
function backupSection(){ const list=backups||[],health=healthStatus||{},external=health.backup?.externalBackup; const externalNote=!external?"":external.status==="VERIFIED"?`<p class="muted">สำรองภายนอกล่าสุด: <b style="color:#4ade80">✓ สำเร็จ</b> (${escapeHtml(external.path)}, ${new Date(external.checkedAt).toLocaleString("th-TH")})</p>`:`<p class="wizard-status warning">สำรองภายนอกล่าสุด: ✕ ไม่สำเร็จ — ${escapeHtml(external.message||"ตรวจสอบว่าไดรฟ์/โฟลเดอร์เชื่อมต่ออยู่หรือไม่")} (${escapeHtml(external.path)})</p>`; return `<div class="card" style="margin-top:18px"><h3>สถานะระบบ: ${escapeHtml(health.status||"ยังไม่ได้ตรวจ")}</h3><p class="muted">JSON: ${escapeHtml(health.repositories||"-")} · Integrity: ${escapeHtml(health.integrity?.status||"-")} · Recovery รอตรวจ: ${(health.pendingRecoveryItems||[]).length} · Uptime: ${duration(health.uptimeSeconds||0)}</p></div><div class="card" style="margin-top:18px"><h3>สำรองข้อมูล (Backup)</h3><p class="muted">ระบบสำรองข้อมูลอัตโนมัติทุก 24 ชั่วโมง เก็บล่าสุด ${MAX_BACKUPS_LABEL} ชุด และสำรองให้เองก่อนกู้คืนทุกครั้ง</p>${externalNote}<button id="backupNow">สำรองข้อมูลตอนนี้</button><table style="margin-top:14px"><tr><th>วันที่สำรอง</th><th>ขนาดไฟล์</th><th>ตรวจสอบ</th><th></th></tr>${list.length?list.map(b=>`<tr><td>${new Date(b.createdAt).toLocaleString("th-TH")}</td><td>${(b.size/1024).toFixed(1)} KB</td><td>${escapeHtml(b.verificationStatus||"UNKNOWN")}</td><td><div class="actions"><button class="outline" data-backup-download="${b.file}">ดาวน์โหลด</button><button data-backup-restore="${b.file}">กู้คืน</button><button class="danger" data-backup-delete="${b.file}">ลบ</button></div></td></tr>`).join(""):`<tr><td colspan="4" class="muted">ยังไม่มีข้อมูลสำรอง</td></tr>`}</table></div>`; }
const MAX_BACKUPS_LABEL = 30;
const dismissedUsbFlashOperations=new Set();let currentUsbFlashOperation=null;
// POS category/search selection lives outside the DOM because the POS page re-renders on every
// cart change; reading the active tab back out of the markup would lose the choice each time.
let posFilterState={categoryId:"",categoryName:"",search:""};
function openModal(html){ $("#modalBody").innerHTML=html; $("#modal").classList.remove("hidden"); $("#closeModal").onclick=closeModal; }
function closeModal(){const op=currentUsbFlashOperation,isFlasher=Boolean($("#usbFlashDone"));if(op&&isFlasher){dismissedUsbFlashOperations.add(op.id);currentUsbFlashOperation=null;if(["COMPLETED","FAILED","CANCELLED","ENROLLMENT_RECOVERY_REQUIRED","POST_FLASH_RECOVERY_REQUIRED"].includes(op.state))api(`/api/hardware/usb-flasher/${op.id}`,{method:"DELETE"}).catch(error=>{if(error.code!=="FLASH_OPERATION_NOT_FOUND"&&error.code!=="FLASH_DISMISSAL_UNSAFE")notify(error.message,true);});}$("#modal").classList.add("hidden");}
$("#closeModal").onclick=closeModal;
async function exportBackup(fileName){try{if(window.luckyDesktop?.exportBackup){const result=await window.luckyDesktop.exportBackup(fileName);notify(result.message|| (result.status==="CANCELLED"?"ยกเลิกการบันทึกไฟล์สำรองข้อมูลแล้ว":"บันทึกไฟล์สำรองข้อมูลสำเร็จ"));return;}const link=document.createElement("a");link.href=`/api/backups/${encodeURIComponent(fileName)}/download`;link.download=fileName;link.rel="noopener";document.body.appendChild(link);link.click();link.remove();}catch(_){notify("ไม่สามารถบันทึกไฟล์สำรองข้อมูลได้ กรุณาเลือกตำแหน่งอื่น",true);}}
function bind(){ document.querySelectorAll("[data-start]").forEach(b=>b.onclick=()=>startDialog(b.dataset.start)); document.querySelectorAll("[data-order]").forEach(b=>b.onclick=()=>orderDialog(b.dataset.order)); document.querySelectorAll("[data-checkout]").forEach(b=>b.onclick=()=>checkoutDialog(b.dataset.checkout)); document.querySelectorAll("[data-relay]").forEach(b=>b.onclick=()=>relay(b.dataset.relay)); document.querySelectorAll("[data-product]").forEach(b=>b.onclick=()=>addProduct(b.dataset.product)); document.querySelectorAll("[data-checkout]").forEach(b=>b.onclick=()=>checkoutDialog(b.dataset.checkout)); document.querySelectorAll("[data-relay]").forEach(b=>b.onclick=()=>relay(b.dataset.relay)); document.querySelectorAll("[data-product]").forEach(b=>b.onclick=()=>addProduct(b.dataset.product)); document.querySelectorAll("[data-print-bill]").forEach(b=>b.onclick=()=>printBill(b.dataset.printBill)); document.querySelectorAll("[data-delete-bill]").forEach(b=>b.onclick=()=>deleteBill(b.dataset.deleteBill)); $("#memberForm") && ($("#memberForm").onsubmit=submitMember); $("#productForm") && ($("#productForm").onsubmit=submitProduct); $("#settingsForm") && ($("#settingsForm").onsubmit=submitSettings); $("#reportFilter") && ($("#reportFilter").onsubmit=applyReportFilter); $("#reportType") && ($("#reportType").onchange=e=>{ reportType=e.target.value; if(reportType!=="range") reportPeriod=reportType==="year"?String(new Date().getFullYear()):reportType==="day"?new Date().toISOString().slice(0,10):new Date().toISOString().slice(0,7); render(); }); $("#backupNow") && ($("#backupNow").onclick=createBackup); document.querySelectorAll("[data-backup-download]").forEach(b=>b.onclick=()=>exportBackup(b.dataset.backupDownload)); document.querySelectorAll("[data-backup-restore]").forEach(b=>b.onclick=()=>restoreBackup(b.dataset.backupRestore)); document.querySelectorAll("[data-backup-delete]").forEach(b=>b.onclick=()=>deleteBackup(b.dataset.backupDelete)); }
const bindLegacyControls = bind;
bind = function(){ bindLegacyControls(); document.querySelectorAll("[data-pause]").forEach(button=>button.onclick=()=>tableSessionAction(button.dataset.pause,"pause")); document.querySelectorAll("[data-resume]").forEach(button=>button.onclick=()=>tableSessionAction(button.dataset.resume,"resume")); document.querySelectorAll("[data-cancel]").forEach(button=>button.onclick=()=>tableSessionAction(button.dataset.cancel,"cancel")); };
const bindSprint4Controls = bind;
bind = function(){ bindSprint4Controls(); $("#billSearchForm") && ($("#billSearchForm").onsubmit=searchBills); document.querySelectorAll("[data-bill-details]").forEach(button=>button.onclick=()=>viewBillDetails(button.dataset.billDetails)); document.querySelectorAll("[data-bill-reprint]").forEach(button=>button.onclick=()=>reprintBillFromHistory(button.dataset.billReprint)); document.querySelectorAll("[data-void-bill]").forEach(button=>button.onclick=()=>voidBillDialog(button.dataset.voidBill)); applyPermissionVisibility(); };
// Settings nav stays visible to every role now — "บัญชีของฉัน" (change own password) lives inside
// it and every role needs that; settings() itself restricts which TABS beyond "account" each role
// can reach (mirroring each tab's backend permission), so this no longer needs an all-or-nothing gate.
function applyPermissionVisibility(){ if(!state?.user) return; const allowed={OWNER:["start","pause","resume","checkout","void"],MANAGER:["start","pause","resume","checkout","void"],CASHIER:["start","checkout"],STAFF:["start","pause","resume"]}[state.user.role]||[]; [["[data-start]","start"],["[data-pause]","pause"],["[data-resume]","resume"],["[data-checkout]","checkout"],["[data-void-bill]","void"]].forEach(([selector,key])=>{if(!allowed.includes(key)) document.querySelectorAll(selector).forEach(button=>button.remove());}); if(!["OWNER","MANAGER"].includes(state.user.role)) document.querySelector('aside button[data-page="reports"]')?.remove(); }
async function loadBillHistory(query=""){ try { billHistory=await api(`/api/bills${query?`?${query}`:""}`); } catch(e) { notify(e.message,true); } }
async function searchBills(event){ event.preventDefault(); const params=new URLSearchParams(Object.fromEntries(new FormData(event.target))); params.set("page", "1"); params.set("pageSize", "50"); await loadBillHistory(params.toString()); render(); }
function billItemsTable(items){const list=Array.isArray(items)?items:[];if(!list.length)return `<p class="muted">ไม่มีรายการสินค้า</p>`;const rows=list.map(item=>`<tr><td>${escapeHtml(item.name||item.sku||"-")}</td><td style="text-align:right">${Number(item.quantity)||0}</td><td style="text-align:right">${money(item.price)}</td><td style="text-align:right">${money(item.total??(Number(item.price)||0)*(Number(item.quantity)||0))}</td></tr>`).join("");return `<h4>รายการสินค้า</h4><table><tr><th>สินค้า</th><th style="text-align:right">จำนวน</th><th style="text-align:right">ราคา</th><th style="text-align:right">รวม</th></tr>${rows}</table>`;}
async function viewBillDetails(id){ try{ const data=await api(`/api/bills/${id}`); const b=data.bill, snapshot=b.pricingSnapshot||{}; const events=data.auditEvents.map(e=>`<li>${new Date(e.occurredAt).toLocaleString("th-TH")} — ${escapeHtml(e.event)} <small>(${escapeHtml(e.actorId||e.userId||"UNKNOWN")})</small></li>`).join("")||"<li>ไม่มี Audit Event ที่เชื่อมโยง</li>"; const payments=data.payments.map(p=>`${p.method||"qr"}: ${money(p.amount)} (${p.status}) ${p.paidAt?new Date(p.paidAt).toLocaleString("th-TH"):""}`).join("<br>")||"ยังไม่มีข้อมูลการชำระ"; openModal(`<h3>รายละเอียดบิล ${escapeHtml(b.receiptNumber||b.number)}</h3><p>โต๊ะ: <b>${escapeHtml(b.tableName)}</b><br>เริ่ม: ${b.playStartedAt?new Date(b.playStartedAt).toLocaleString("th-TH"):"-"}<br>สิ้นสุด: ${b.playEndedAt?new Date(b.playEndedAt).toLocaleString("th-TH"):"-"}<br>ระยะเวลา: ${Number.isFinite(b.playDurationSeconds)?duration(b.playDurationSeconds):"-"}</p><p>ราคาที่ใช้: ${Array.isArray(b.rateSegments)&&b.rateSegments.length?b.rateSegments.map(seg=>`${new Date(seg.from).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit"})}–${new Date(seg.to).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit"})} · ${money(seg.rateSatang/100)}/ชม. · ${money(seg.satang/100)}${seg.ruleName?" ("+escapeHtml(seg.ruleName)+")":""}`).join("<br>"):(snapshot.rateSatang?money(snapshot.rateSatang/100)+" / ชั่วโมง":"ไม่มี Snapshot")}<br>ค่าโต๊ะ: ${money(b.playAmount)}${Number(b.discount)>0?`<br>ส่วนลด: -${money(b.discount)}`:""}</p>${billItemsTable(b.items)}<p>ก่อนปัด: ${money(((b.playAmountSatang||0)+(b.foodAmountSatang||0))/100)}<br>ยอดหลังปัด: <b>${money(b.total)}</b></p><p>วิธีชำระ / เวลาได้รับเงิน:<br>${payments}</p>${b.status==="void"?`<p class="danger">Void: ${escapeHtml(b.voidReason||"-")} (${escapeHtml(b.voidedBy||"UNKNOWN")})</p>`:""}<h4>Audit Events</h4><ul>${events}</ul></div>`); }catch(e){notify(e.message,true);} }
// Voiding a bill that carried products has to say what happened to the goods, because "void" alone
// leaves stock and revenue undecided. The tab option is offered only while the exact session the
// bill came from is still open — after the table closes, or reopens for the next customer, putting
// the drinks back would bill the wrong person, so the server refuses it too.
function voidModeChoices(bill){
  if(!bill.posOrderIds?.length) return "";
  const table=(state.tables||[]).find(item=>String(item.id)===String(bill.tableId));
  const tabOpen=Boolean(bill.partialOrdersOnly&&bill.tableSessionId&&table&&String(table.runtimeSessionId)===String(bill.tableSessionId));
  const option=(value,label,hint,{checked=false,disabled=false}={})=>`<label class="void-mode${disabled?" disabled":""}"><input type="radio" name="voidMode" value="${value}" ${checked?"checked":""} ${disabled?"disabled":""}><span><b>${label}</b><br><small>${hint}</small></span></label>`;
  return `<label>รายการสินค้าในบิลนี้จะให้ทำอย่างไร</label><div class="void-modes">
    ${option("RETURN_TO_TAB","เอากลับไปรวมบิลโต๊ะ",tabOpen?"ของส่งให้ลูกค้าแล้ว จะเก็บเงินตอนปิดโต๊ะ · สต็อกคงเดิม":"ใช้ไม่ได้ — โต๊ะปิดไปแล้ว หรือเปิดให้ลูกค้ารายใหม่แล้ว",{checked:tabOpen,disabled:!tabOpen})}
    ${option("CANCEL_RESTORE_STOCK","ยกเลิกการขาย คืนสต็อก","ลูกค้ายังไม่ได้รับของ · ของกลับเข้าคลัง ไม่เก็บเงิน",{checked:!tabOpen})}
    ${option("CANCEL_KEEP_STOCK","ยกเลิกบิล ไม่คืนสต็อก","ของถูกใช้ไปแล้วแต่ไม่เก็บเงิน (แถม/ของเสีย) · สต็อกคงเดิม")}
  </div>`;
}
function voidBillDialog(id){ const bill=(billHistory?.items||state.bills).find(item=>item.id===id); if(!bill) return; openModal(`<h3>Void บิล ${escapeHtml(bill.receiptNumber||bill.number)}</h3><p class="muted">ข้อมูลบิลและการชำระจะไม่ถูกลบ</p>${voidModeChoices(bill)}<label>เหตุผลการ Void</label><textarea id="voidReason" required></textarea><button class="danger" id="confirmVoid">ยืนยัน Void</button>`); $("#confirmVoid").onclick=async()=>{ const reason=$("#voidReason").value.trim(); if(!reason) return notify("กรุณาระบุเหตุผลการ Void",true); const voidMode=document.querySelector("input[name=voidMode]:checked")?.value; try{const result=await api(`/api/bills/${id}`,{method:"DELETE",body:JSON.stringify({reason,actorId:"SYSTEM",...(voidMode?{voidMode}:{})})}); closeModal(); await refresh(); await loadBillHistory(); render(); notify(result.message);}catch(e){notify(e.message,true);} }; }
async function tableSessionAction(tableId, action){ if(action==="cancel"&&!confirm("ยืนยันยกเลิก Session นี้? จะไม่สร้างยอดขาย")) return; try{ const result=await api(`/api/tables/${tableId}/${action}`,{method:"POST",body:"{}"}); await refresh(); notify(result.warning||({pause:"พักเวลาแล้ว",resume:"เล่นต่อแล้ว",cancel:"ยกเลิก Session แล้ว"}[action]),!!result.warning); }catch(error){ notify(error.message,true); } }
async function createBackup(){ try{ await api("/api/backups",{method:"POST"}); await loadBackups(); render(); notify("สำรองข้อมูลสำเร็จ"); }catch(e){ notify(e.message,true); } }
async function restoreBackup(file){try{const dryRun=await api(`/api/backups/${encodeURIComponent(file)}/dry-run`,{method:"POST",body:"{}"});if(dryRun.status==="INVALID")return notify("ไฟล์สำรองไม่ผ่านการตรวจสอบ จึงไม่สามารถกู้คืนได้",true);if(!confirm(`ผลตรวจสอบ: ${dryRun.status}\nยืนยันกู้คืนข้อมูลจากไฟล์นี้?\nข้อมูลปัจจุบันจะถูกแทนที่ (ระบบจะสำรองข้อมูลปัจจุบันไว้ให้ก่อน)`))return;const result=await api(`/api/backups/${encodeURIComponent(file)}/restore`,{method:"POST",body:"{}"});await refresh();await loadBackups();analytics=null;render();notify(result.message);}catch(e){notify(e.message,true);} }
async function deleteBackup(file){ if(!confirm(`ยืนยันลบไฟล์สำรองข้อมูลนี้?`)) return; try{ const result=await api(`/api/backups/${encodeURIComponent(file)}`,{method:"DELETE"}); await loadBackups(); render(); notify(result.message); }catch(e){ notify(e.message,true); } }
async function loadAnalytics(){ try { reportError=null; const range=reportType==="range"?`&from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}`:""; analytics=await api(`/api/reports/analytics?type=${encodeURIComponent(reportType)}&period=${encodeURIComponent(reportPeriod)}${range}`); } catch(e) { analytics=null; reportError=e.message||"ไม่สามารถโหลดรายงานได้"; } }
async function applyReportFilter(e){ e.preventDefault(); const d=Object.fromEntries(new FormData(e.target)); reportType=d.type; if(reportType==="range"){ if(d.from) reportFrom=d.from; if(d.to) reportTo=d.to; if(reportFrom>reportTo) [reportFrom,reportTo]=[reportTo,reportFrom]; } else if(d.period) reportPeriod=d.period; analytics=null; render(); await loadAnalytics(); render(); }
function startDialog(id){ openModal(`<h3>เปิด ${state.tables.find(t=>t.id==id).name}</h3><label>ผูกสมาชิก (ไม่บังคับ)</label><select id="memberChoice"><option value="">ลูกค้าทั่วไป</option>${state.members.map(m=>`<option value="${m.id}">${m.code} — ${m.name}</option>`).join("")}</select><button id="confirmStart">เริ่มจับเวลาและเปิด Relay</button>`); $("#confirmStart").onclick=async()=>{try{const data=await api(`/api/tables/${id}/start`,{method:"POST",body:JSON.stringify({memberId:$("#memberChoice").value||null})});closeModal();await refresh();notify(data.warning||"เปิดโต๊ะและสั่งเปิด Relay แล้ว",!!data.warning);}catch(e){notify(e.message,true)}}; }
async function orderDialog(id){ const table=state.tables.find(item=>String(item.id)===String(id)); if(!table)return; posContext={orderType:"TABLE",tableId:String(table.id)}; localStorage.setItem(`lucky_pos_context_${state.user.userId}`,JSON.stringify(posContext)); page="pos"; await loadPos(); render(); }
function checkoutDialog(id){ const t=state.tables.find(t=>t.id==id), food=t.items.reduce((s,i)=>s+i.price*i.quantity,0); openModal(`<h3>คิดเงิน ${t.name}</h3><p>ค่าโต๊ะ: ${money(t.currentPrice)}<br>อาหาร/เครื่องดื่ม: ${money(food)}</p><div class="total">รวมโดยประมาณ ${money(t.currentPrice+food)}</div><div class="actions"><button id="cash">เงินสด</button><button id="transfer">โอนเงิน</button></div>`); $("#cash").onclick=()=>checkout(id,"cash"); $("#transfer").onclick=()=>checkout(id,"transfer"); }
async function checkout(id,method){ try{const data=await api(`/api/tables/${id}/checkout`,{method:"POST",body:JSON.stringify({paymentMethod:method})}); openModal(`<h3>ยืนยันรับชำระ</h3><p>บิล <b>${data.bill.number}</b></p><p>วิธีชำระ: ${method==="transfer"?"โอนเงิน":"เงินสด"}</p><div class="total">ยอดรับชำระ ${money(data.payment.amount)}</div><p class="muted">โต๊ะจะถูกปิดหลังยืนยันการชำระเงิน</p><div class="actions"><button id="confirmPay">ยืนยันรับชำระ</button><button class="outline" id="cancelPay">ยกเลิกรายการชำระ</button></div>`); $("#confirmPay").onclick=async()=>{try{const confirmed=await api(`/api/payments/${data.payment.id}/confirm`,{method:"POST"});closeModal();await refresh();notify(confirmed.warning||"ชำระเงินแล้วและปิด Relay",!!confirmed.warning);offerPrint(data.bill.id);}catch(e){notify(e.message,true);}}; $("#cancelPay").onclick=async()=>{try{await api(`/api/payments/${data.payment.id}/cancel`,{method:"POST"});closeModal();await refresh();notify("ยกเลิกรายการชำระแล้ว");}catch(e){notify(e.message,true);}};}catch(e){notify(e.message,true)} }
async function deleteBill(id){ const bill=state.bills.find(b=>b.id===id); if(!bill || !confirm(`ยืนยันยกเลิกบิล ${bill.number}?\nข้อมูลเดิมจะถูกเก็บไว้ในประวัติการตรวจสอบ`)) return; try { const result=await api(`/api/bills/${id}`,{method:"DELETE"}); analytics=null; await refresh(); notify(result.message); } catch(e) { notify(e.message,true); } }
function escapeHtml(value){ return String(value??"").replace(/[&<>'"]/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;","\"":"&quot;"})[char]); }
function offerPrint(billId){ const bill=state.bills.find(b=>b.id===billId); if(!bill) return; openModal(`<h3>ชำระเงินสำเร็จ</h3><p>บิล <b>${bill.number}</b> ยอด ${money(bill.total)}</p><p>ต้องการพิมพ์ใบเสร็จให้ลูกค้าหรือไม่?</p><div class="actions"><button id="printNow">พิมพ์ใบเสร็จ</button><button class="outline" id="skipPrint">ไม่พิมพ์ตอนนี้</button></div>`); $("#printNow").onclick=()=>{closeModal();printBill(billId);}; $("#skipPrint").onclick=closeModal; }
function printBill(id){ const bill=state.bills.find(b=>b.id===id); if(!bill) return; const popup=window.open("","receipt","width=420,height=700"); if(!popup){ notify("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัป",true); return; } const items=(bill.items||[]).map(i=>`<tr><td>${escapeHtml(i.name)} × ${i.quantity}</td><td class="right">${money(i.total)}</td></tr>`).join("")||"<tr><td colspan=\"2\" class=\"small\">ไม่มีรายการอาหาร/เครื่องดื่ม</td></tr>"; const payment=bill.paymentMethod==="transfer"?"โอนเงิน":bill.paymentMethod==="qr"?"QR Payment":"เงินสด"; const start=bill.playStartedAt?new Date(bill.playStartedAt).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"-"; const end=bill.playEndedAt?new Date(bill.playEndedAt).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"-"; const played=Number.isFinite(bill.playDurationSeconds)?duration(bill.playDurationSeconds):"-"; popup.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบเสร็จ ${escapeHtml(bill.number)}</title><style>@page{size:58mm auto;margin:0}*{box-sizing:border-box}body{width:44mm;margin:0;padding:2mm;font-family:Arial,"Tahoma",sans-serif;color:#000;font-size:12px}.center{text-align:center}.right{text-align:right}h2{font-size:17px;margin:0 0 4px}.line{border-top:1px dashed #000;margin:9px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}td{padding:3px 0;overflow-wrap:break-word;word-wrap:break-word}.total{font-weight:bold;font-size:15px}.small{font-size:10px}@media print{body{width:44mm}}</style></head><body><div class="center"><h2>${escapeHtml(state.settings.shopName)}</h2><div>ใบเสร็จรับเงิน</div><div class="small">เลขที่ ${escapeHtml(bill.number)}</div></div><div class="line"></div><table><tr><td>วันที่</td><td class="right">${new Date(bill.createdAt).toLocaleString("th-TH")}</td></tr><tr><td>โต๊ะ</td><td class="right">${escapeHtml(bill.tableName)}</td></tr><tr><td>ลูกค้า</td><td class="right">${escapeHtml(bill.memberName)}</td></tr><tr><td>เริ่มเล่น</td><td class="right">${start}</td></tr><tr><td>หยุดเล่น</td><td class="right">${end}</td></tr><tr><td>เวลาเล่นรวม</td><td class="right">${played}</td></tr></table><div class="line"></div><table>${items}<tr><td>ค่าเวลาโต๊ะ</td><td class="right">${money(bill.playAmount)}</td></tr><tr><td>อาหาร/เครื่องดื่ม</td><td class="right">${money(bill.foodAmount)}</td></tr></table><div class="line"></div><table class="total"><tr><td>รวมทั้งสิ้น</td><td class="right">${money(bill.total)}</td></tr><tr class="small"><td>ชำระโดย</td><td class="right">${payment}</td></tr></table><div class="line"></div><div class="center small">ขอบคุณที่ใช้บริการ</div><div id="receiptExtensionPoint"></div></body></html>`); popup.document.close(); setTimeout(()=>{popup.focus();popup.print();},0); }
async function relay(id){const t=state.tables.find(t=>t.id==id);try{const r=await api(`/api/relay/${id}`,{method:"POST",body:JSON.stringify({state:t.relayState==="on"?"off":"on"})});await refresh();notify(r.warning||r.message);}catch(e){notify(e.message,true)}}
async function addProduct(productId){const tableId=$("#posTable")?.value;if(!tableId)return;try{await api(`/api/tables/${tableId}/items`,{method:"POST",body:JSON.stringify({productId})});await refresh();notify("เพิ่มรายการแล้ว");}catch(e){notify(e.message,true)}}
async function submitMember(e){e.preventDefault();const d=Object.fromEntries(new FormData(e.target));try{await api("/api/members",{method:"POST",body:JSON.stringify(d)});e.target.reset();await refresh();notify("เพิ่มสมาชิกแล้ว");}catch(x){notify(x.message,true)}} async function submitProduct(e){e.preventDefault();const d=Object.fromEntries(new FormData(e.target));try{await api("/api/products",{method:"POST",body:JSON.stringify(d)});await refresh();notify("เพิ่มสินค้าแล้ว");}catch(x){notify(x.message,true)}} async function submitSettings(e){e.preventDefault();const d=Object.fromEntries(new FormData(e.target));d.tableCount=Number(d.tableCount);d.hourlyRate=Number(d.hourlyRate);d.minimumCharge=Number(d.minimumCharge);if(!Number.isInteger(d.tableCount)||d.tableCount<1||d.tableCount>100)return notify("จำนวนโต๊ะต้องอยู่ระหว่าง 1 ถึง 100",true);try{await api("/api/settings",{method:"PUT",body:JSON.stringify(d)});await refresh();notify("บันทึกการตั้งค่าและจำนวนโต๊ะแล้ว");}catch(x){notify(x.message,true)}}
function tickPlayingTables(){
  if(!state || !state.tables.some(t=>t.status==="playing")) return;
  state.tables.forEach(t=>{
    if(t.status!=="playing") return;
    t.elapsedSeconds++;
  });
  if(page==="dashboard" || page==="tables") render();
}
let staffUsers=[], activeSessions=[];
async function loadStaff(){const r=await api("/api/users");staffUsers=r.users;}
async function loadSessions(){const r=await api("/api/sessions");activeSessions=r.sessions;}
function staff(){const rows=staffUsers.map(u=>`<tr><td>${escapeHtml(u.username)}</td><td>${escapeHtml(u.displayName)}</td><td><span class="badge">${u.role}</span></td><td><span class="status-badge ${u.status==="ACTIVE"?"status-active":"status-disabled"}">${u.status==="ACTIVE"?"🟢 ACTIVE":"🔴 DISABLED"}</span></td><td>${u.lastLoginAt?new Date(u.lastLoginAt).toLocaleString("th-TH"):"-"}</td><td>${u.failedLoginCount||0}</td><td><button data-edit-user="${u.userId}">แก้ไข</button><button data-reset-user="${u.userId}">Reset</button><button class="danger" data-status-user="${u.userId}" data-status="${u.status==="ACTIVE"?"DISABLED":"ACTIVE"}">${u.status==="ACTIVE"?"Disable":"Enable"}</button></td></tr>`).join("")||`<tr><td colspan="7" class="muted">ไม่พบพนักงาน</td></tr>`;return `<div class="card"><div class="actions"><h3>จัดการพนักงาน</h3><button id="addStaff">เพิ่มพนักงาน</button></div><input id="staffSearch" placeholder="ค้นหา Username หรือชื่อ"><table><tr><th>Username</th><th>Display Name</th><th>Role</th><th>Status</th><th>Last Login</th><th>Failed</th><th></th></tr>${rows}</table></div>`;}
function sessions(){return `<div class="card"><h3>Active Sessions</h3>${activeSessions.length?`<table><tr><th>User</th><th>Login</th><th>Last Activity</th><th>เหลือเวลา</th><th></th></tr>${activeSessions.map(s=>`<tr><td>${s.userId}</td><td>${new Date(s.loginTime).toLocaleString("th-TH")}</td><td>${new Date(s.lastActivity).toLocaleString("th-TH")}</td><td>${Math.ceil(s.remainingMs/60000)} นาที</td><td>${state.user.role==="OWNER"?`<button class="danger" data-revoke-session="${s.id}">Force Logout</button>`:""}</td></tr>`).join("")}</table>`:`<p class="muted">ไม่มี Session ที่ใช้งาน</p>`}</div>`;}
function account(){return `<div class="card form"><h3>บัญชีของฉัน</h3><p>${escapeHtml(state.user.displayName)} · ${escapeHtml(state.user.username)} · ${state.user.role}</p><form id="myPassword"><label>รหัสผ่านเดิม</label><input name="currentPassword" type="password" required><label>รหัสผ่านใหม่</label><input name="password" type="password" minlength="8" required><small>รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัว</small><label class="password-toggle"><input id="showMyPasswords" type="checkbox"> แสดงรหัสผ่าน</label><button>เปลี่ยนรหัสผ่าน</button></form></div>`;}
const oldNav=nav, oldRender=render, oldBind=bind;
nav=function(){document.querySelectorAll('aside button[data-page]').forEach(button=>button.onclick=async()=>{page=button.dataset.page;try{if(page==="reports")await loadAnalytics();if(page==="bills")await loadBillHistory();if(page==="settings")await loadBackups();if(page==="staff")await loadStaff();if(page==="sessions")await loadSessions();if(page==="products")await loadInventory();if(page==="pos"){posContext={orderType:"WALK_IN",tableId:null};localStorage.setItem(`lucky_pos_context_${state.user.userId}`,JSON.stringify(posContext));await loadPos();}if(page==="dashboard"&&["OWNER","MANAGER"].includes(state.user.role))await loadSecuritySummary();render();}catch(e){notify(e.message,true);render();}});$("#refresh").onclick=refresh;$("#logout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});state=null;showLogin();};};
render=function(){if(!state)return;const names={dashboard:"ภาพรวม",tables:"โต๊ะสนุกเกอร์",pos:"POS",products:"จัดการสินค้า",members:"สมาชิก",bills:"ประวัติบิล",reports:"รายงาน",settings:"ตั้งค่า",staff:"จัดการพนักงาน",sessions:"Active Sessions",account:"บัญชีของฉัน"};$("#title").textContent=names[page];$("#clock").textContent=new Date().toLocaleString("th-TH");$("#currentUser").textContent=`${state.user.displayName} (${state.user.role})`;const canManageProducts=["OWNER","MANAGER"].includes(state.user.role);$("#productsNav").classList.toggle("hidden",!canManageProducts);if(page==="products"&&!canManageProducts)page="dashboard";const pages={dashboard,tables,pos,products,members,bills,reports,settings,staff,sessions,account};$("#app").innerHTML=pages[page]();bind();};
bind=function(){oldBind();$("#addStaff")&&($("#addStaff").onclick=()=>staffDialog());$("#myPassword")&&($("#myPassword").onsubmit=e=>passwordSubmit(e,state.user.userId));$("#showMyPasswords")&&bindPasswordVisibility("#showMyPasswords","#myPassword");$("#retryReports")&&($("#retryReports").onclick=async()=>{await loadAnalytics();render();});document.querySelectorAll("[data-edit-user]").forEach(b=>b.onclick=()=>staffDialog(staffUsers.find(u=>u.userId===b.dataset.editUser)));document.querySelectorAll("[data-reset-user]").forEach(b=>b.onclick=()=>resetDialog(b.dataset.resetUser));document.querySelectorAll("[data-status-user]").forEach(b=>b.onclick=()=>statusUser(b.dataset.statusUser,b.dataset.status));document.querySelectorAll("[data-revoke-session]").forEach(b=>b.onclick=()=>revokeSession(b.dataset.revokeSession));};
function staffDialog(u){openModal(`<h3>${u?"แก้ไข":"เพิ่ม"} พนักงาน</h3><form id="staffForm"><input name="username" placeholder="Username" value="${u?.username||""}" required><input name="displayName" placeholder="Display Name" value="${u?.displayName||""}" required><select name="role">${["OWNER","MANAGER","CASHIER","STAFF"].map(r=>`<option ${u?.role===r?"selected":""}>${r}</option>`).join("")}</select>${u?"":`<input name="password" type="password" placeholder="รหัสชั่วคราว" required>`}<button>บันทึก</button></form>`);$("#staffForm").onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));if(/\s/.test(d.username))return notify("Username ห้ามมีช่องว่าง",true);try{await api(u?`/api/users/${u.userId}`:"/api/users",{method:u?"PATCH":"POST",body:JSON.stringify(d)});closeModal();await loadStaff();render();notify("บันทึกสำเร็จ");}catch(x){notify(x.message,true);}};}
function confirmAction({title,description,onConfirm}){openModal(`<h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p><div class="actions"><button class="outline" id="modalCancel">ยกเลิก</button><button class="danger" id="modalConfirm">ยืนยัน</button></div><p id="modalError" class="danger"></p>`);$("#modalCancel").onclick=closeModal;$("#modalConfirm").onclick=async()=>{const b=$("#modalConfirm");b.disabled=true;b.textContent="กำลังดำเนินการ…";try{await onConfirm();closeModal();}catch(e){$("#modalError").textContent=e.message;b.disabled=false;b.textContent="ยืนยัน";}};}
async function statusUser(id,status){const user=staffUsers.find(u=>u.userId===id);confirmAction({title:status==="DISABLED"?"ปิดการใช้งานผู้ใช้":"เปิดการใช้งานผู้ใช้",description:`${user?.username||id} จะถูก ${status==="DISABLED"?"ปิดการใช้งาน":"เปิดการใช้งาน"}`,onConfirm:async()=>{await api(`/api/users/${id}/status`,{method:"PATCH",body:JSON.stringify({status})});await loadStaff();render();}});}
function resetDialog(id){openModal(`<h3>Reset Password</h3><form id="resetPasswordForm"><input id="resetPassword" name="password" type="password" placeholder="รหัสชั่วคราว"><label class="password-toggle"><input id="showResetPassword" type="checkbox"> แสดงรหัสผ่าน</label><button id="doReset">Reset</button></form>`);bindPasswordVisibility("#showResetPassword","#resetPasswordForm");$("#resetPasswordForm").onsubmit=async e=>{e.preventDefault();try{await api(`/api/users/${id}/password`,{method:"PATCH",body:JSON.stringify({password:$("#resetPassword").value})});notify("รีเซ็ตรหัสแล้ว กรุณาส่งรหัสชั่วคราวอย่างปลอดภัย");closeModal();}catch(e){notify(e.message,true);}};}
async function passwordSubmit(e,id){e.preventDefault();try{await api(`/api/users/${id}/password`,{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});notify("เปลี่ยนรหัสผ่านสำเร็จ");e.target.reset();}catch(x){notify(x.message,true);}}
async function revokeSession(id){const target=activeSessions.find(s=>s.id===id);confirmAction({title:"Force Logout",description:`Session ของ ${target?.username||target?.userId||id} จะถูกออกจากระบบทันที`,onConfirm:async()=>{await api(`/api/sessions/${id}`,{method:"DELETE"});await loadSessions();render();}});}
nav(); refresh().catch(e=>notify(e.message,true)); setInterval(()=>tickPlayingTables(),1000); setInterval(()=>{ if(state && state.tables.some(t=>t.status==="playing")) refresh(); },15000);
let sessionTimer=null, sessionBusy=false, sessionWarningShown=false, securitySummary=null;
async function monitorSession(){if(!state||sessionBusy)return;sessionBusy=true;try{const status=await api("/api/session/status");if(status.remainingMs<=status.warningMs&&!sessionWarningShown){sessionWarningShown=true;openModal(`<h3>Session ใกล้หมดอายุ</h3><p id="sessionCountdown"></p><div class="actions"><button id="renewSession">ต่ออายุ Session</button><button class="outline" id="logoutSession">ออกจากระบบ</button></div>`);$("#renewSession").onclick=async()=>{await api("/api/session/refresh",{method:"PATCH"});sessionWarningShown=false;closeModal();};$("#logoutSession").onclick=()=>$("#logout").click();}const c=$("#sessionCountdown");if(c)c.textContent=`เหลือเวลา ${Math.ceil(status.remainingMs/60000)} นาที`;}catch(e){if(e.status===401){clearInterval(sessionTimer);sessionTimer=null;closeModal();state=null;showLogin();notify("Session หมดอายุ กรุณาเข้าสู่ระบบใหม่",true);}}finally{sessionBusy=false;}}
function startSessionTimer(){if(sessionTimer)return;sessionWarningShown=false;sessionTimer=setInterval(monitorSession,30000);monitorSession();}
const refresh7=refresh;refresh=async function(){await refresh7();if(state&&page==="dashboard"&&["OWNER","MANAGER"].includes(state.user.role)){await loadSecuritySummary();render();}if(state)startSessionTimer();};
async function loadSecuritySummary(){try{const summary=await api("/api/security/summary");securitySummary={active:summary.activeSessions,online:summary.onlineUsers,locked:summary.lockedAccounts,disabled:summary.disabledUsers,error:null};}catch(e){securitySummary={error:e.message};}}
const dashboard7=dashboard;dashboard=function(){const base=dashboard7();if(!["OWNER","MANAGER"].includes(state.user.role))return base;const x=securitySummary;return base+`<div class="grid" style="margin-top:18px"><div class="card"><h3>Security Summary</h3>${!x?"<p class=\"muted\">กำลังโหลด…</p>":x.error?`<p class="muted">ไม่สามารถโหลดข้อมูลความปลอดภัยได้</p><button id="refreshSecurity">ลองใหม่</button>`:`<p>Active Sessions: <b>${x.active}</b><br>Online Users: <b>${x.online}</b><br>Locked Accounts: <b>${x.locked}</b><br>Disabled Users: <b>${x.disabled}</b></p>`}</div></div>`;};
const settings7=settings;settings=function(){const base=settings7();if(settingsTabView!=="general")return base;const s=state.settings.security;return base+`<div class="card form" style="margin-top:18px"><h3>Security Settings</h3><form id="securityForm"><label>Session Timeout Minutes</label><input name="timeoutMinutes" type="number" min="1" value="${s.timeoutMinutes}"><label>Warning Before Timeout Minutes</label><input name="warningMinutes" type="number" min="0" value="${s.warningMinutes}"><label>Maximum Login Attempts</label><input name="maxLoginAttempts" type="number" min="1" value="${s.maxLoginAttempts}"><label>Account Lock Duration Minutes</label><input name="lockDurationMinutes" type="number" min="1" value="${s.lockDurationMinutes}"><button>บันทึก Security Settings</button></form></div>`;};
const bind7=bind;bind=function(){bind7();bindInventory();bindPos();$("#securityForm")&&($("#securityForm").onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));Object.keys(d).forEach(k=>d[k]=Number(d[k]));if(d.warningMinutes>=d.timeoutMinutes)return notify("Warning ต้องน้อยกว่า Timeout",true);try{await api("/api/settings/session",{method:"PATCH",body:JSON.stringify(d)});await refresh();notify("บันทึกสำเร็จ");}catch(x){notify(x.message,true);}});$("#refreshSecurity")&&($("#refreshSecurity").onclick=async()=>{await loadSecuritySummary();render();});};
document.addEventListener("visibilitychange",()=>{if(!document.hidden)monitorSession();});

// Sprint 9A.1: member management is server-backed; UI permissions only improve usability.
// Per-column filters, shared by the member and product tables.
//
// They run on rows already in the page rather than round-tripping: /api/members returns the whole
// matching set with no pagination, and the product list is fetched in one page, so everything the
// filter could match is already here. That makes filtering instant and — more importantly — means
// the visible result can never disagree with what a server query would have returned.
//
// Matching reads data-* attributes off the row, never the rendered text: "฿1,234" has to compare as
// a number and "20/8/2569" as a date, and the columns that show a badge instead of a value (stock)
// have no useful text to match at all.
let columnFilters={members:{},products:{}};
const COLUMN_FILTER_OPS={
  text:(cell,value)=>cell.includes(value),
  equals:(cell,value)=>cell===value,
  min:(cell,value)=>Number(cell||0)>=Number(value),
  from:(cell,value)=>Boolean(cell)&&cell>=value
};
function applyColumnFilters(scopeSelector,scopeName){
  const scope=document.querySelector(scopeSelector);
  if(!scope)return;
  const active=Array.from(scope.querySelectorAll("[data-filter-key]")).filter(control=>String(control.value).trim()!=="");
  const rows=Array.from(scope.querySelectorAll("tr[data-row]"));
  let shown=0;
  rows.forEach(row=>{
    const visible=active.every(control=>{
      const cell=String(row.dataset[control.dataset.filterKey]||"").toLowerCase();
      return COLUMN_FILTER_OPS[control.dataset.filterOp||"text"](cell,String(control.value).trim().toLowerCase());
    });
    row.classList.toggle("hidden",!visible);
    if(visible)shown+=1;
  });
  const counter=scope.querySelector("[data-filter-count]");
  if(counter)counter.textContent=active.length?`แสดง ${shown} จาก ${rows.length} รายการ`:`${rows.length} รายการ`;
  const clear=scope.querySelector("[data-filter-clear]");
  if(clear)clear.classList.toggle("hidden",!active.length);
  const empty=scope.querySelector("[data-filter-empty]");
  if(empty)empty.classList.toggle("hidden",Boolean(shown)||!rows.length);
  if(scopeName)columnFilters[scopeName]=Object.fromEntries(active.map(control=>[control.dataset.filterKey,control.value]));
}
// Sorting, for the columns where ordering is the useful question rather than matching. Only one
// column sorts at a time: sorting by two at once is not something anyone reads off a table, and a
// single active column keeps the arrows unambiguous.
let columnSorts={members:{},products:{}};
const SORT_LABELS={text:["ก→ฮ","ฮ→ก"],number:["น้อย→มาก","มาก→น้อย"],date:["เก่า→ใหม่","ใหม่→เก่า"]};
function applyColumnSort(scopeSelector,scopeName){
  const scope=document.querySelector(scopeSelector);
  if(!scope)return;
  const sort=columnSorts[scopeName]||{};
  scope.querySelectorAll("[data-sort-key]").forEach(button=>{
    const direction=sort.key===button.dataset.sortKey?sort.dir:null;
    const labels=SORT_LABELS[button.dataset.sortType]||SORT_LABELS.text;
    // The active column spells its direction out. An arrow alone is a convention people have to
    // already know; "มาก→น้อย" cannot be misread.
    button.innerHTML=direction==="asc"?`▲ <span>${escapeHtml(labels[0])}</span>`:direction==="desc"?`▼ <span>${escapeHtml(labels[1])}</span>`:"⇅";
    button.classList.toggle("active",Boolean(direction));
  });
  if(!sort.key||!sort.dir)return;   // untouched order = whatever the server sent
  const rows=Array.from(scope.querySelectorAll("tr[data-row]"));
  if(!rows.length)return;
  const direction=sort.dir==="desc"?-1:1, read=row=>String(row.dataset[sort.key]||"").trim();
  const compare=(a,b)=>{
    const left=read(a),right=read(b);
    // A blank is missing, not "smallest" — it belongs at the bottom whichever way the arrow points.
    if(!left&&!right)return 0;
    if(!left)return 1;
    if(!right)return -1;
    if(sort.type==="number")return (Number(left)-Number(right))*direction;
    if(sort.type==="date")return left.localeCompare(right)*direction;
    // numeric:true so DRK-2 sorts before DRK-10 rather than after it.
    return left.localeCompare(right,"th",{numeric:true,sensitivity:"base"})*direction;
  };
  const parent=rows[0].parentNode, anchor=rows[rows.length-1].nextSibling;
  rows.sort(compare).forEach(row=>parent.insertBefore(row,anchor));
}
// Re-applied after every render because the tables are rebuilt from scratch whenever a row action
// runs — without this, changing one member's status would silently drop the filters the user set.
function bindColumnFilters(scopeSelector,scopeName){
  const scope=document.querySelector(scopeSelector);
  if(!scope)return;
  scope.querySelectorAll("[data-filter-key]").forEach(control=>{
    const run=()=>applyColumnFilters(scopeSelector,scopeName);
    control.oninput=run;control.onchange=run;
  });
  scope.querySelectorAll("[data-sort-key]").forEach(button=>button.onclick=()=>{
    const key=button.dataset.sortKey, current=columnSorts[scopeName]||{};
    // none → ascending → descending → none, so a column can always be put back.
    const next=current.key!==key?"asc":current.dir==="asc"?"desc":null;
    columnSorts[scopeName]=next?{key,dir:next,type:button.dataset.sortType}:{};
    // Turning a sort off has to rebuild the table: reordering happens in the DOM, so simply
    // stopping would leave the rows in the last order they were dragged into while the control
    // claims nothing is sorted. Re-rendering restores the order the server actually sent.
    if(!next)return render();
    applyColumnSort(scopeSelector,scopeName);
    applyColumnFilters(scopeSelector,scopeName);
  });
  const clear=scope.querySelector("[data-filter-clear]");
  if(clear)clear.onclick=()=>{columnFilters[scopeName]={};columnSorts[scopeName]={};render();};
  applyColumnSort(scopeSelector,scopeName);
  applyColumnFilters(scopeSelector,scopeName);
}
const colSort=(scope,key,type,label)=>`<button type="button" class="col-sort" data-sort-key="${key}" data-sort-type="${type}" title="เรียงตาม${escapeHtml(label)} (${escapeHtml((SORT_LABELS[type]||SORT_LABELS.text).join(" / "))})" aria-label="เรียงตาม${escapeHtml(label)}">⇅</button>`;
const colPick=(scope,key,options,anyLabel)=>`<select class="col-filter" data-filter-key="${key}" data-filter-op="equals" aria-label="${escapeHtml(anyLabel)}"><option value="">${escapeHtml(anyLabel)}</option>${options.map(option=>{const value=typeof option==="string"?option:option.value,label=typeof option==="string"?option:option.label;return `<option value="${escapeHtml(value)}" ${String(columnFilters[scope][key]||"")===String(value)?"selected":""}>${escapeHtml(label)}</option>`;}).join("")}</select>`;
const colFilterNote=`<div class="col-filter-note"><span data-filter-count></span><button type="button" class="outline hidden" data-filter-clear>ล้างตัวกรองและการเรียง</button></div>`;
let memberUi={items:null,error:null,search:"",status:"",tier:""};
async function loadMembers(){try{memberUi.error=null;const q=new URLSearchParams({search:memberUi.search,status:memberUi.status,tier:memberUi.tier});const data=await api(`/api/members?${q}`);memberUi.items=data.items||[];}catch(error){memberUi.items=null;memberUi.error=error.message||"ไม่สามารถโหลดสมาชิกได้";}}
function memberCanManage(){return ["OWNER","MANAGER"].includes(state?.user?.role);}
function members(){if(memberUi.error)return `<div class="card"><h3>โหลดข้อมูลสมาชิกไม่สำเร็จ</h3><p class="muted">${escapeHtml(memberUi.error)}</p><button id="retryMembers">ลองใหม่</button></div>`;if(!memberUi.items)return `<div class="card">กำลังโหลดสมาชิก…</div>`;const rows=memberUi.items.map(m=>`<tr data-row data-code="${escapeHtml(m.memberCode||m.code||"")}" data-name="${escapeHtml(m.displayName||m.name||"")}" data-phone="${escapeHtml(m.phone||"")}" data-tier="${escapeHtml(m.tier||"STANDARD")}" data-points="${Number(m.points||0)}" data-visits="${Number(m.visitCount||0)}" data-spent="${Number(m.totalSpent||0)}" data-last="${escapeHtml(String(m.lastVisitAt||"").slice(0,10))}" data-status="${escapeHtml(m.status||"ACTIVE")}"><td>${escapeHtml(m.memberCode||m.code||"-")}</td><td>${escapeHtml(m.displayName||m.name||"-")}</td><td>${escapeHtml(m.phone||"-")}</td><td>${m.tier||"STANDARD"}</td><td>${Number(m.points||0)}</td><td>${Number(m.visitCount||0)}</td><td>${money(m.totalSpent||0)}</td><td>${m.lastVisitAt?new Date(m.lastVisitAt).toLocaleString("th-TH"):"-"}</td><td><span class="status-badge ${m.status==="ACTIVE"?"status-active":"status-disabled"}">${m.status||"ACTIVE"}</span></td><td><button data-member-points="${m.id}">แต้ม</button>${memberCanManage()?` <button data-edit-member="${m.id}">แก้ไข</button> <button data-member-status="${m.id}" data-status="${m.status==="ACTIVE"?"DISABLED":"ACTIVE"}">${m.status==="ACTIVE"?"ปิดใช้":"เปิดใช้"}</button>`:""}</td></tr>`).join("");return `<div class="card"><div class="section-head"><h3>สมาชิก</h3>${memberCanManage()?'<button id="addMember">เพิ่มสมาชิก</button>':""}</div><form id="memberSearch" class="inventory-filter"><input name="search" value="${escapeHtml(memberUi.search)}" placeholder="ค้นหารหัส ชื่อ โทรศัพท์ หรืออีเมล"><select name="status"><option value="">ทุกสถานะ</option><option value="ACTIVE" ${memberUi.status==="ACTIVE"?"selected":""}>ACTIVE</option><option value="DISABLED" ${memberUi.status==="DISABLED"?"selected":""}>DISABLED</option></select><select name="tier"><option value="">ทุกระดับ</option>${["STANDARD","SILVER","GOLD","PLATINUM"].map(t=>`<option ${memberUi.tier===t?"selected":""}>${t}</option>`).join("")}</select><button>ค้นหา</button></form></div><div class="card inventory-table-wrap" id="membersTable">${colFilterNote}<table><tr><th>รหัส</th><th>ชื่อ</th><th>โทรศัพท์</th><th>Tier</th><th>แต้ม</th><th>Visits</th><th>ยอดใช้จ่าย</th><th>ใช้ล่าสุด</th><th>สถานะ</th><th>จัดการ</th></tr><tr class="col-filter-row"><td>${colSort("members","code","text","รหัส")}</td><td>${colSort("members","name","text","ชื่อ")}</td><td>${colSort("members","phone","text","โทรศัพท์")}</td><td>${colPick("members","tier",["STANDARD","SILVER","GOLD","PLATINUM"],"ทุกระดับ")}</td><td>${colSort("members","points","number","แต้ม")}</td><td>${colSort("members","visits","number","Visits")}</td><td>${colSort("members","spent","number","ยอดใช้จ่าย")}</td><td>${colSort("members","last","date","ใช้ล่าสุด")}</td><td>${colPick("members","status",["ACTIVE","DISABLED"],"ทุกสถานะ")}</td><td></td></tr>${rows||'<tr><td colspan="10" class="muted">ไม่พบสมาชิก</td></tr>'}<tr data-filter-empty class="hidden"><td colspan="10" class="muted">ไม่มีสมาชิกที่ตรงกับตัวกรอง</td></tr></table></div>`;}
function memberDialog(member=null){const editing=!!member;// Each label+input is wrapped in .field so the form can lay out as two columns; without that a
// grid would split every label and input into separate cells. The 11-field form previously ran
// ~300px past the bottom of the dialog, pushing the save button out of sight on a normal screen.
const field=(label,html,full=false)=>`<div class="field${full?" full":""}"><label>${label}</label>${html}</div>`;openModal(`<h3>${editing?"แก้ไขสมาชิก":"เพิ่มสมาชิก"}</h3><form id="memberEditor" class="form form-grid">${field("Member Code",`<input name="memberCode" value="${escapeHtml(member?.memberCode||member?.code||"")}" ${editing?"":"placeholder=\"ระบบสร้างให้อัตโนมัติ\""}>`)}${field("ชื่อที่แสดง",`<input name="displayName" value="${escapeHtml(member?.displayName||member?.name||"")}" required>`)}${field("ชื่อ",`<input name="firstName" value="${escapeHtml(member?.firstName||"")}">`)}${field("นามสกุล",`<input name="lastName" value="${escapeHtml(member?.lastName||"")}">`)}${field("โทรศัพท์",`<input name="phone" value="${escapeHtml(member?.phone||"")}">`)}${field("Email",`<input name="email" type="email" value="${escapeHtml(member?.email||"")}">`)}${field("วันเกิด",`<input name="birthday" type="date" value="${escapeHtml(member?.birthday||"")}">`)}${field("เพศ",`<input name="gender" value="${escapeHtml(member?.gender||"")}">`)}${field("LINE ID",`<input name="lineId" value="${escapeHtml(member?.lineId||"")}">`)}${field("Tier",`<select name="tier">${["STANDARD","SILVER","GOLD","PLATINUM"].map(t=>`<option ${member?.tier===t?"selected":""}>${t}</option>`).join("")}</select>`)}${field("ที่อยู่",`<input name="address" value="${escapeHtml(member?.address||"")}">`,true)}<div class="dialog-actions"><button id="saveMemberEditor">บันทึก</button></div></form>`);const form=$("#memberEditor");form.onsubmit=async event=>{event.preventDefault();const button=$("#saveMemberEditor");button.disabled=true;try{const body=Object.fromEntries(new FormData(form));await api(editing?`/api/members/${member.id}`:"/api/members",{method:editing?"PATCH":"POST",body:JSON.stringify(body)});closeModal();await loadMembers();await refresh();notify("บันทึกสมาชิกแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}};}
async function memberPoints(id){try{const member=(memberUi.items||[]).find(x=>x.id===id),data=await api(`/api/members/${id}/points`),items=data.items||[];openModal(`<h3>ประวัติแต้ม: ${escapeHtml(member?.displayName||member?.name||"")}</h3><div class="movement-list">${items.length?items.map(tx=>`<div class="item"><span><b class="${tx.type==="EARN"?"status-active":tx.type==="VOID"||tx.type==="EXPIRE"?"status-disabled":""}">${tx.type==="EXPIRE"?"หมดอายุ":tx.type}</b><br><small>${new Date(tx.createdAt).toLocaleString("th-TH")} · ${escapeHtml(tx.billId||"-")}</small>${tx.type==="EARN"&&tx.expiresAt?`<br><small class="muted">หมดอายุ ${new Date(tx.expiresAt).toLocaleDateString("th-TH")}</small>`:""}</span><span>${Number(tx.points)>0?"+":""}${tx.points}<br><small>${tx.balanceBefore} → ${tx.balanceAfter}</small></span></div>`).join(""):'<p class="muted">ยังไม่มีประวัติแต้ม</p>'}</div>`);}catch(error){notify(error.message,true);}}
const bindMembers9a1=bind;bind=function(){bindMembers9a1();$("#retryMembers")&&($("#retryMembers").onclick=async()=>{await loadMembers();render();});$("#addMember")&&($("#addMember").onclick=()=>memberDialog());$("#memberSearch")&&($("#memberSearch").onsubmit=async event=>{event.preventDefault();const q=Object.fromEntries(new FormData(event.target));Object.assign(memberUi,q);await loadMembers();render();});document.querySelectorAll("[data-edit-member]").forEach(b=>b.onclick=()=>memberDialog((memberUi.items||[]).find(m=>m.id===b.dataset.editMember)));document.querySelectorAll("[data-member-points]").forEach(b=>b.onclick=()=>memberPoints(b.dataset.memberPoints));document.querySelectorAll("[data-member-status]").forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api(`/api/members/${b.dataset.memberStatus}/status`,{method:"PATCH",body:JSON.stringify({status:b.dataset.status})});await loadMembers();await refresh();render();}catch(error){notify(error.message,true);b.disabled=false;}});};

const navMembers9a1=nav;nav=function(){navMembers9a1();document.querySelectorAll("aside button[data-page]").forEach(button=>{if(button.dataset.page!=="members")return;button.onclick=async()=>{page="members";await loadMembers();render();};});};
const posNewOrder9a1=posNewOrder;posNewOrder=function(){const html=posNewOrder9a1();if(posContext.orderType!=="WALK_IN")return html;return html.replace('<label>หมายเหตุ</label>',`<label>สมาชิก (ไม่บังคับ)</label><input id="walkInMemberSearch" placeholder="ค้นหารหัส ชื่อ หรือโทรศัพท์" autocomplete="off"><input type="hidden" name="memberId" id="walkInMemberId"><div id="walkInMemberResults" class="muted"></div><label>หมายเหตุ</label>`);};
const bindPosMembers9a1=bindPos;bindPos=function(){bindPosMembers9a1();const search=$("#walkInMemberSearch");if(search){let timer;search.oninput=()=>{clearTimeout(timer);timer=setTimeout(async()=>{try{const data=await api(`/api/members/search?status=ACTIVE&search=${encodeURIComponent(search.value)}`),box=$("#walkInMemberResults");box.innerHTML=(data.items||[]).slice(0,8).map(m=>`<button type="button" data-select-member="${m.id}">${escapeHtml(m.memberCode||m.code)} — ${escapeHtml(m.displayName||m.name)} (${m.points||0} แต้ม)</button>`).join("")||"ไม่พบสมาชิก";box.querySelectorAll("[data-select-member]").forEach(b=>b.onclick=()=>{const m=(data.items||[]).find(x=>x.id===b.dataset.selectMember);$("#walkInMemberId").value=m.id;search.value=`${m.memberCode||m.code} — ${m.displayName||m.name}`;box.textContent=`เลือกสมาชิกแล้ว · ${m.tier} · ${m.points} แต้ม`;});}catch(error){notify(error.message,true);}},250);};}};

const dashboardMembers9a1=dashboard;dashboard=function(){const base=dashboardMembers9a1();if(!["OWNER","MANAGER"].includes(state.user.role))return base;const all=state.members||[],today=new Date().toISOString().slice(0,10),served=new Set((state.bills||[]).filter(b=>b.status==="paid"&&String(b.paidAt||b.createdAt).slice(0,10)===today&&b.memberId).map(b=>b.memberId)).size;return base+`<div class="grid" style="margin-top:18px"><div class="card"><div class="muted">สมาชิกทั้งหมด</div><div class="stat">${all.length}</div></div><div class="card"><div class="muted">สมาชิก ACTIVE</div><div class="stat">${all.filter(m=>(m.status||"ACTIVE")==="ACTIVE").length}</div></div><div class="card"><div class="muted">สมาชิกใหม่วันนี้</div><div class="stat">${all.filter(m=>String(m.createdAt||"").slice(0,10)===today).length}</div></div><div class="card"><div class="muted">สมาชิกใช้บริการวันนี้</div><div class="stat">${served}</div></div></div>`;};
const reportsMembers9a1=reports;reports=function(){const base=reportsMembers9a1();if(!analytics||!["OWNER","MANAGER"].includes(state.user.role))return base;const a=analytics,list=(rows,key)=>rows.length?rows.map(x=>`<li>${escapeHtml(x.memberCode||"-")} ${escapeHtml(x.name||"-")} — ${key==="revenue"?money(x.revenue):x.visits}</li>`).join(""):'<li class="muted">ไม่มีข้อมูล</li>';return base+`<div class="grid" style="margin-top:18px"><div class="card"><div class="muted">รายได้สมาชิก / ลูกค้าทั่วไป</div><div class="stat">${money(a.memberRevenue)} / ${money(a.nonMemberRevenue)}</div></div><div class="card"><div class="muted">แต้มได้รับ / แต้มคืน</div><div class="stat">${a.pointsEarned||0} / ${a.pointsVoided||0}</div></div><div class="card"><div class="muted">สมาชิกใหม่ในช่วง</div><div class="stat">${a.newMembers||0}</div></div><div class="card"><h3>Top Members by Spend</h3><ol>${list(a.topMembersBySpend||[],"revenue")}</ol><h3>Top Members by Visits</h3><ol>${list(a.topMembersByVisit||[],"visits")}</ol></div></div>`;};
const printBillMembers9a1=printBill;printBill=function(id){const bill=state.bills.find(item=>item.id===id);if(!bill)return;const oldOpen=window.open;window.open=function(...args){const popup=oldOpen.apply(window,args);if(!popup)return popup;const originalWrite=popup.document.write.bind(popup.document);popup.document.write=html=>{const member=bill.memberId?`<div class="line"></div><table><tr><td>สมาชิก</td><td class="right">${escapeHtml(bill.memberCode||"-")} ${escapeHtml(bill.memberName||"")}</td></tr><tr><td>แต้มที่ได้รับ</td><td class="right">${Number(bill.pointsEarned||0)} แต้ม</td></tr><tr><td>แต้มคงเหลือ</td><td class="right">${Number(bill.pointsBalance||0)} แต้ม</td></tr></table>`:"";originalWrite(String(html).replace('<div id="receiptExtensionPoint"></div>',`${member}<div id="receiptExtensionPoint"></div>`));};return popup;};try{return printBillMembers9a1(id);}finally{window.open=oldOpen;}};
const settingsDisplay54A=settings;
settings=function(){
  const base=settingsDisplay54A();if(settingsTabView!=="general")return base;const preferences=window.displayPreferences.snapshot();
  const themeOptions=[['dark','มืด'],['light','สว่าง'],['system','ตามระบบ']];
  const scaleOptions=[['small','เล็ก 90%'],['normal','ปกติ 100%'],['large','ใหญ่ 110%'],['xlarge','ใหญ่มาก 125%']];
  return base+`<section class="card display-preferences" aria-labelledby="displayPreferencesTitle"><h3 id="displayPreferencesTitle">การแสดงผล</h3><p class="muted">การตั้งค่านี้มีผลเฉพาะ Browser และคอมพิวเตอร์เครื่องนี้</p><fieldset><legend>รูปแบบสี</legend><div class="display-options">${themeOptions.map(([value,label])=>`<label class="display-option"><input type="radio" name="displayTheme" value="${value}" ${preferences.theme===value?'checked':''}> ${label}</label>`).join('')}</div></fieldset><fieldset><legend>ขนาดหน้าจอโปรแกรม</legend><div class="display-options">${scaleOptions.map(([value,label])=>`<label class="display-option"><input type="radio" name="displayScale" value="${value}" ${preferences.scale===value?'checked':''}> ${label}</label>`).join('')}</div></fieldset><p id="displayStorageStatus" class="${preferences.storageAvailable?'muted':'display-storage-warning'}">${preferences.storageAvailable?'บันทึกค่าบน Browser เครื่องนี้แล้ว':'Browser ไม่สามารถบันทึกค่าถาวรได้ แต่ค่ายังใช้ได้ในหน้าปัจจุบัน'}</p><button type="button" class="outline" id="resetDisplayPreferences">คืนค่าเริ่มต้น</button></section>`;
};
const bindDisplay54A=bind;
bind=function(){
  bindDisplay54A();
  document.querySelectorAll('input[name="displayTheme"]').forEach(input=>input.onchange=event=>{const saved=window.displayPreferences.updateTheme(event.target.value);if(!saved)notify('เปลี่ยนรูปแบบสีแล้ว แต่ Browser ไม่สามารถบันทึกค่าถาวรได้',true);});
  document.querySelectorAll('input[name="displayScale"]').forEach(input=>input.onchange=event=>{const saved=window.displayPreferences.updateScale(event.target.value);if(!saved)notify('เปลี่ยนขนาดแล้ว แต่ Browser ไม่สามารถบันทึกค่าถาวรได้',true);});
  const resetButton=$("#resetDisplayPreferences");
  if(resetButton)resetButton.onclick=()=>{window.displayPreferences.reset();render();notify('คืนค่าการแสดงผลเริ่มต้นแล้ว');};
};
nav();

// Sprint 12A — beginner-friendly, feature-flagged Hardware Setup Wizard.
let hardwareWizard=null,hardwareWizardBusy=false,hardwareLastHost="";
function hardwareWizardEnabled(){return state?.settings?.hardware?.setupWizardEnabled!==false;}
function wizardSteps(){return ["ยินดีต้อนรับ","ค้นหากล่อง","ตรวจสอบ","ยืนยันรหัส","ทดสอบ Relay","ตั้งชื่อ","สำเร็จ"];}
function wizardProgress(step){return `<div class="wizard-progress" aria-label="ขั้นตอนการตั้งค่า">${wizardSteps().map((name,index)=>`<span class="${index+1===step?"current":index+1<step?"done":""}">${index+1}. ${name}</span>`).join("")}</div>`;}
function wizardShell(step,body,actions=""){return `${wizardProgress(step)}<div class="wizard-body">${body}</div><div class="actions wizard-actions">${actions}<button type="button" class="outline" id="wizardCancel">ยกเลิก</button></div>`;}
async function cancelHardwareWizard(force=false){if(!hardwareWizard){closeModal();return;}if(!force&&hardwareWizard.stepNumber>2&&!confirm("ยกเลิกการตั้งค่าหรือไม่? ระบบจะปิด Relay ทั้งหมดเพื่อความปลอดภัย"))return;hardwareWizardBusy=true;try{await api(`/api/hardware/setup/${hardwareWizard.id}`,{method:"DELETE"});}catch(_){}hardwareWizard=null;hardwareWizardBusy=false;closeModal();}
function wireWizardCancel(){const cancel=$("#wizardCancel");if(cancel)cancel.onclick=()=>cancelHardwareWizard();$("#closeModal").onclick=()=>cancelHardwareWizard();}
async function startHardwareWizard(){if(hardwareWizardBusy)return;hardwareWizardBusy=true;try{hardwareWizard=await api("/api/hardware/setup/start",{method:"POST",body:"{}"});hardwareWizard.stepNumber=1;renderHardwareWizard();}catch(error){notify(error.message,true);}finally{hardwareWizardBusy=false;}}
function renderHardwareWizard(){
  if(!hardwareWizard)return;
  const step=hardwareWizard.stepNumber;
  if(step===1)openModal(wizardShell(1,`<h3>ตั้งค่ากล่องควบคุมไฟโต๊ะ</h3><p>ระบบจะช่วยตรวจสอบและตั้งค่ากล่องควบคุมให้พร้อมใช้งาน โดยไม่ต้องแก้โค้ดหรือเปิดโปรแกรมสำหรับช่าง</p><ul class="wizard-checklist"><li>กล่องควบคุมเปิดอยู่</li><li>กล่องเชื่อมต่อ Wi-Fi แล้ว</li><li>คอมพิวเตอร์กับกล่องอยู่ในเครือข่ายเดียวกัน</li></ul>`,`<button id="wizardStart">เริ่มตั้งค่า</button>`));
  if(step===2)openModal(wizardShell(2,`<h3>ค้นหากล่องควบคุม</h3><p>กรอกเลขที่แสดงในหน้าข้อมูลเครือข่ายของกล่อง</p><label>เลขอุปกรณ์ในเครือข่าย</label><input id="wizardHost" inputmode="decimal" placeholder="192.168.1.191" value="${escapeHtml(hardwareLastHost)}"><details><summary>ดูวิธีหาเลขอุปกรณ์</summary><p>เปิดหน้ารายชื่ออุปกรณ์ในเราเตอร์ มองหาชื่อ Lucky Relay Controller แล้วคัดลอกเลขรูปแบบ 192.168.x.x คอมพิวเตอร์ใช้ Wi-Fi 5 GHz ได้ หากอยู่เราเตอร์เดียวกับกล่องที่ใช้ 2.4 GHz</p></details><div id="wizardError" class="wizard-error"></div>`,`<button class="outline" id="wizardBack">ย้อนกลับ</button><button id="wizardVerify">ค้นหาและตรวจสอบ</button>`));
  if(step===3)openModal(wizardShell(3,`<h3>กำลังตรวจสอบกล่องควบคุม</h3><div class="wizard-loading">กรุณารอสักครู่…</div><ul><li>ติดต่อกล่องควบคุม</li><li>ตรวจสอบระบบสั่งงาน</li><li>ตรวจสอบข้อมูลอุปกรณ์</li><li>ตรวจสอบ Firmware</li><li>ตรวจสอบจำนวน Relay</li><li>ตรวจสอบสถานะ Wi-Fi และ Relay</li></ul>`));
  if(step===4){const v=hardwareWizard.verification,legacy=hardwareWizard.legacyMigration;openModal(wizardShell(4,`<h3>ตรวจสอบการเชื่อมต่อผ่านแล้ว</h3><div class="wizard-status success">ผ่าน — พบ ${escapeHtml(v.deviceName||"Lucky Relay Controller")}</div>${v.warning?'<div class="wizard-status warning">ควรตรวจสอบ — Firmware รุ่นใหม่กว่าที่ทดสอบไว้</div>':""}${legacy?`<div class="wizard-status warning">กล่องนี้เปลี่ยน Device ID จาก ${escapeHtml(v.previousDeviceId)} ระบบจะรักษาการผูกโต๊ะเดิมหลังตรวจรหัสและได้รับการยืนยันจากคุณ</div>`:""}<details><summary>รายละเอียดทางเทคนิค</summary><p>IP: ${escapeHtml(hardwareWizard.candidate.ipAddress)}<br>Device ID: ${escapeHtml(v.deviceId)}<br>Firmware: ${escapeHtml(v.firmwareVersion||"-")}<br>API: ${escapeHtml(v.apiVersion)}<br>Hardware: ${escapeHtml(v.hardwareStandard||"-")}<br>Board: ${escapeHtml(v.boardModel||"-")}<br>Relay: ${v.relayCount}<br>RSSI: ${v.rssi??"-"}<br>Uptime: ${v.uptimeSeconds??"-"}<br>Free heap: ${v.freeHeapBytes??"-"}</p></details><label>รหัสอุปกรณ์</label><div class="wizard-secret"><input id="wizardApiKey" type="password" autocomplete="new-password"><button type="button" class="outline" id="wizardShowKey">แสดง</button></div><small>การตรวจรหัสใช้ nonce และหลักฐาน HMAC โดยไม่เปิดหรือปิด Relay</small><label class="checkbox-line"><input id="wizardDeviceAccessConfirm" type="checkbox"> ยืนยันว่าใช้รหัสของกล่องควบคุมที่เลือก</label>${legacy?'<label class="checkbox-line"><input id="wizardLegacyMigrationConfirm" type="checkbox"> ยืนยันให้ย้ายข้อมูลกล่องเดิมและรักษาการผูก Relay กับโต๊ะ</label>':""}<div id="wizardError" class="wizard-error"></div>`,`<button class="outline" id="wizardBack">ย้อนกลับ</button><button id="wizardAuthenticate">ตรวจสอบรหัสอุปกรณ์</button>`));}
  if(step===5){const v=hardwareWizard.verification,tested=hardwareWizard.testedChannels||[];openModal(wizardShell(5,`<h3>คำเตือนก่อนทดสอบ</h3><p>การทดสอบจะเปิด Relay ทีละช่องช่วงสั้น ๆ ตรวจว่าไม่มีอุปกรณ์อันตรายหรือโหลดที่ไม่ควรเปิดเชื่อมต่ออยู่</p><label class="checkbox-line"><input id="wizardRelaySafe" type="checkbox"> ฉันตรวจสอบแล้วและสามารถทดสอบ Relay ได้อย่างปลอดภัย</label><div class="wizard-relays">${v.relays.map(relay=>`<div class="wizard-relay"><b>Relay ${relay.channel}</b><small>GPIO ${relay.gpio}</small><span>${tested.includes(relay.channel)?"ผ่าน — คำสั่งเปิดและปิดทำงาน":"ยังไม่ได้ทดสอบ"}</span><button data-wizard-relay="${relay.channel}">ทดสอบ</button></div>`).join("")}</div><div id="wizardError" class="wizard-error"></div>`,`<button class="danger" id="wizardEmergency">ปิด Relay ทั้งหมด</button><button class="outline" id="wizardSkip">ข้ามการทดสอบบางช่อง</button><button id="wizardRelayNext" ${tested.length===v.relayCount?"":"disabled"}>ถัดไป</button>`));}
  if(step===6){const v=hardwareWizard.verification;openModal(wizardShell(6,`<h3>ตั้งชื่อกล่องควบคุม</h3><label>ชื่อที่ใช้ในโปรแกรม</label><input id="wizardDeviceName" maxlength="80" value="${escapeHtml(v.deviceName||"กล่องควบคุมโซนหลัก")}"><label>ตำแหน่ง (ไม่บังคับ)</label><input id="wizardLocation" maxlength="120" placeholder="ห้องสนุกเกอร์ชั้น 1"><div class="card wizard-summary"><p>Device ID: ${escapeHtml(v.deviceId)}<br>เลขอุปกรณ์: ${escapeHtml(hardwareWizard.candidate.ipAddress)}<br>Firmware: ${escapeHtml(v.firmwareVersion||"-")}<br>Relay: ${v.relayCount}<br>รหัสอุปกรณ์: ตรวจสอบแล้ว<br>ผลทดสอบ: ${(hardwareWizard.skippedChannels||[]).length?"ผ่านบางช่อง — มีคำเตือน":"ผ่านทุกช่อง"}</p></div><div id="wizardError" class="wizard-error"></div>`,`<button class="outline" id="wizardBack">ย้อนกลับ</button><button id="wizardSave">บันทึกและเสร็จสิ้น</button>`));}
  if(step===7)openModal(wizardShell(7,`<h3>ตั้งค่ากล่องควบคุมสำเร็จ</h3><div class="wizard-status success">Online</div><p><b>${escapeHtml(hardwareWizard.saved.deviceName)}</b><br>Firmware ${escapeHtml(hardwareWizard.saved.firmwareVersion||"-")}<br>${hardwareWizard.saved.relayCount} Relay<br>${hardwareWizard.saved.relayTestStatus==="PASSED"?"ทดสอบครบทุกช่อง":"มีช่องที่ข้ามการทดสอบ"}</p>`,`<button id="wizardDone">ไปที่ Hardware Manager</button><button class="outline" id="wizardAnother">ตั้งค่ากล่องอื่น</button>`));
  wireWizardCancel();bindHardwareWizardStep();
}
function wizardError(error){const target=$("#wizardError");if(target)target.innerHTML=`<b>${escapeHtml(error.message)}</b><br><small>ตรวจข้อมูลและลองใหม่อีกครั้ง</small>`;else notify(error.message,true);}
function bindHardwareWizardStep(){
  $("#wizardStart")&&($("#wizardStart").onclick=()=>{hardwareWizard.stepNumber=2;renderHardwareWizard();});
  $("#wizardBack")&&($("#wizardBack").onclick=()=>{hardwareWizard.stepNumber=Math.max(1,hardwareWizard.stepNumber-1);renderHardwareWizard();});
  $("#wizardShowKey")&&($("#wizardShowKey").onclick=()=>{const input=$("#wizardApiKey");input.type=input.type==="password"?"text":"password";$("#wizardShowKey").textContent=input.type==="password"?"แสดง":"ซ่อน";});
  $("#wizardVerify")&&($("#wizardVerify").onclick=async()=>{if(hardwareWizardBusy)return;const host=$("#wizardHost").value.trim();hardwareLastHost=host;hardwareWizardBusy=true;hardwareWizard.stepNumber=3;renderHardwareWizard();try{hardwareWizard=await api(`/api/hardware/setup/${hardwareWizard.id}/verify`,{method:"POST",body:JSON.stringify({host,port:80})});hardwareWizard.stepNumber=4;renderHardwareWizard();}catch(error){hardwareWizard.stepNumber=2;renderHardwareWizard();wizardError(error);}finally{hardwareWizardBusy=false;}});
  $("#wizardAuthenticate")&&($("#wizardAuthenticate").onclick=async()=>{if(hardwareWizardBusy)return;const confirmedDeviceAccess=$("#wizardDeviceAccessConfirm").checked,confirmedLegacyMigration=!hardwareWizard.legacyMigration||$("#wizardLegacyMigrationConfirm")?.checked;if(!confirmedDeviceAccess)return wizardError(Error("กรุณายืนยันให้ระบบตรวจสอบอุปกรณ์อย่างปลอดภัย"));hardwareWizardBusy=true;$("#wizardAuthenticate").disabled=true;try{hardwareWizard=await api(`/api/hardware/setup/${hardwareWizard.id}/authenticate`,{method:"POST",body:JSON.stringify({confirmedDeviceAccess,confirmedLegacyMigration})});hardwareWizard.stepNumber=5;renderHardwareWizard();}catch(error){wizardError(error);$("#wizardAuthenticate").disabled=false;}finally{hardwareWizardBusy=false;}});
  document.querySelectorAll("[data-wizard-relay]").forEach(button=>button.onclick=async()=>{if(hardwareWizardBusy||!$("#wizardRelaySafe").checked)return wizardError(Error("กรุณายืนยันว่าทดสอบได้อย่างปลอดภัย"));hardwareWizardBusy=true;document.querySelectorAll("[data-wizard-relay],#wizardRelayNext,#wizardSkip").forEach(x=>x.disabled=true);try{hardwareWizard=await api(`/api/hardware/setup/${hardwareWizard.id}/relays/${button.dataset.wizardRelay}/test`,{method:"POST",body:JSON.stringify({durationMs:1000})});hardwareWizard.stepNumber=5;renderHardwareWizard();}catch(error){wizardError(error);}finally{hardwareWizardBusy=false;}});
  $("#wizardEmergency")&&($("#wizardEmergency").onclick=async()=>{try{await api(`/api/hardware/setup/${hardwareWizard.id}/relays/all/off`,{method:"POST",body:"{}"});notify("ปิด Relay ทั้งหมดแล้ว");}catch(error){wizardError(error);}});
  $("#wizardRelayNext")&&($("#wizardRelayNext").onclick=async()=>{try{hardwareWizard=await api(`/api/hardware/setup/${hardwareWizard.id}/naming`,{method:"POST",body:"{}"});hardwareWizard.stepNumber=6;renderHardwareWizard();}catch(error){wizardError(error);}});
  $("#wizardSkip")&&($("#wizardSkip").onclick=async()=>{if(!confirm("ช่องที่ไม่ได้ทดสอบจะแสดงสถานะคำเตือน ต้องการข้ามหรือไม่?"))return;const all=Array.from({length:hardwareWizard.verification.relayCount},(_,i)=>i+1),channels=all.filter(x=>!(hardwareWizard.testedChannels||[]).includes(x));try{hardwareWizard=await api(`/api/hardware/setup/${hardwareWizard.id}/skip`,{method:"POST",body:JSON.stringify({channels})});hardwareWizard.stepNumber=6;renderHardwareWizard();}catch(error){wizardError(error);}});
  $("#wizardSave")&&($("#wizardSave").onclick=async()=>{if(hardwareWizardBusy)return;const deviceName=$("#wizardDeviceName").value.trim(),locationLabel=$("#wizardLocation").value.trim();if(!deviceName)return wizardError(Error("กรุณาระบุชื่อที่ใช้ในโปรแกรม"));hardwareWizardBusy=true;$("#wizardSave").disabled=true;try{const result=await api(`/api/hardware/setup/${hardwareWizard.id}/save`,{method:"POST",body:JSON.stringify({deviceName,locationLabel})});hardwareWizard={stepNumber:7,saved:result.device};await loadHardware(true);renderHardwareWizard();}catch(error){wizardError(error);$("#wizardSave").disabled=false;}finally{hardwareWizardBusy=false;}});
  $("#wizardDone")&&($("#wizardDone").onclick=()=>{hardwareWizard=null;closeModal();render();});
  $("#wizardAnother")&&($("#wizardAnother").onclick=()=>{hardwareWizard=null;startHardwareWizard();});
}
const hardwareWizard12=hardware;hardware=function(){const base=hardwareWizard12(),button=hardwareWizardEnabled()?`<button id="startHardwareWizard">เริ่มตั้งค่ากล่องควบคุม</button>`:"";return base.replace('<button id="addHardware">',`${button}<button id="addHardware">`).replace("ยังไม่มีอุปกรณ์",hardwareWizardEnabled()?'ยังไม่มีอุปกรณ์<br><button id="startHardwareWizardEmpty">เริ่มตั้งค่ากล่องควบคุม</button>':"ยังไม่มีอุปกรณ์");};
const bindHardwareWizard12=bindHardware;bindHardware=function(){bindHardwareWizard12();$("#startHardwareWizard")&&($("#startHardwareWizard").onclick=startHardwareWizard);$("#startHardwareWizardEmpty")&&($("#startHardwareWizardEmpty").onclick=startHardwareWizard);};

// Phase 2 — verified Device ID-based discovery with Manual IP fallback.
let hardwareDiscoverySession=null,hardwareDiscoveryTimer=null,hardwareDiscoveryFromWizard=false;
function hardwareDiscoveryEnabled(){return state?.settings?.hardware?.discoveryEnabled!==false;}
function stopHardwareDiscoveryPolling(){if(hardwareDiscoveryTimer){clearTimeout(hardwareDiscoveryTimer);hardwareDiscoveryTimer=null;}}
async function cancelHardwareDiscovery(){stopHardwareDiscoveryPolling();if(hardwareDiscoverySession?.id)try{await api(`/api/hardware/discovery/${hardwareDiscoverySession.id}`,{method:"DELETE"});}catch(_){}hardwareDiscoverySession=null;closeModal();}
function discoveryResultCard(device){
  const changed=device.legacyMigration?'<div class="wizard-status warning">พบข้อมูลกล่องรุ่นเดิม ต้องตรวจรหัสและยืนยันก่อนย้ายการผูกโต๊ะ</div>':device.ipChanged?'<div class="wizard-status warning">พบกล่องเดิมที่เลขเครือข่ายใหม่ และอัปเดตข้อมูลแล้ว</div>':device.existingDevice?'<div class="wizard-status success">กล่องนี้มีอยู่ในระบบแล้ว</div>':'<div class="wizard-status success">ตรวจสอบแล้ว — พร้อมตั้งค่า</div>';
  return `<div class="card hardware-discovery-result"><h3>${escapeHtml(device.deviceName)}</h3>${changed}<p>Device ID: ${escapeHtml(device.deviceId)}<br>เลขอุปกรณ์ในเครือข่าย: ${escapeHtml(device.ipAddress)}<br>Firmware: ${escapeHtml(device.firmwareVersion||"-")}<br>Relay: ${device.relayCount}<br>สัญญาณ: ${device.health?.rssi??"-"}</p><button data-discovery-select="${escapeHtml(device.deviceId)}">เลือกกล่องนี้</button></div>`;
}
function renderHardwareDiscovery(){
  if(!hardwareDiscoverySession)return;
  const terminal=["COMPLETED","FAILED","CANCELLED"].includes(hardwareDiscoverySession.state),results=hardwareDiscoverySession.results||[];
  const content=results.length?results.map(discoveryResultCard).join(""):terminal?`<div class="wizard-error"><b>ยังไม่พบกล่องควบคุม</b><p>ตรวจสอบว่าเปิดกล่องแล้ว และคอมพิวเตอร์อยู่ในเครือข่ายเดียวกัน หาก Router แยกอุปกรณ์หรือเปิด Client Isolation ระบบอาจค้นหาไม่พบ</p></div>`:`<div class="wizard-loading">${escapeHtml(hardwareDiscoverySession.progressMessage||"กำลังค้นหาในเครือข่าย…")}</div>`;
  openModal(`<h3>ค้นหากล่องอัตโนมัติ</h3><p class="muted">ระบบตรวจสอบ Device ID และข้อมูลจากกล่องก่อนแสดงผล โดยไม่ส่งรหัสอุปกรณ์</p>${content}<div class="actions">${terminal?'<button id="discoveryRetry">ค้นหาอีกครั้ง</button>':""}<button class="outline" id="discoveryManual">กรอก IP ด้วยตนเอง</button><button class="outline" id="discoveryCancel">ยกเลิก</button></div>`);
  $("#discoveryCancel").onclick=cancelHardwareDiscovery;$("#closeModal").onclick=cancelHardwareDiscovery;
  $("#discoveryRetry")&&($("#discoveryRetry").onclick=()=>startHardwareDiscovery(hardwareDiscoveryFromWizard));
  $("#discoveryManual").onclick=()=>{stopHardwareDiscoveryPolling();hardwareDiscoverySession=null;if(hardwareDiscoveryFromWizard&&hardwareWizard){hardwareWizard.stepNumber=2;renderHardwareWizard();}else hardwareDialog();};
  document.querySelectorAll("[data-discovery-select]").forEach(button=>button.onclick=async()=>{const selected=results.find(item=>item.deviceId===button.dataset.discoverySelect);if(!selected)return;stopHardwareDiscoveryPolling();hardwareDiscoverySession=null;hardwareLastHost=selected.ipAddress;if(hardwareDiscoveryFromWizard){if(!hardwareWizard){await startHardwareWizard();}hardwareWizard.stepNumber=2;renderHardwareWizard();notify("เลือกกล่องแล้ว กรุณาตรวจสอบเลขอุปกรณ์และดำเนินการต่อ");}else if(selected.existingDevice){closeModal();await loadHardware();notify("ตรวจสอบและอัปเดตข้อมูลกล่องแล้ว");}else{closeModal();await startHardwareWizard();hardwareLastHost=selected.ipAddress;hardwareWizard.stepNumber=2;renderHardwareWizard();}});
}
async function pollHardwareDiscovery(){if(!hardwareDiscoverySession?.id)return;try{hardwareDiscoverySession=await api(`/api/hardware/discovery/${hardwareDiscoverySession.id}`);renderHardwareDiscovery();if(!["COMPLETED","FAILED","CANCELLED"].includes(hardwareDiscoverySession.state))hardwareDiscoveryTimer=setTimeout(pollHardwareDiscovery,500);}catch(error){stopHardwareDiscoveryPolling();notify(error.message,true);}}
async function startHardwareDiscovery(fromWizard=false){if(!hardwareDiscoveryEnabled())return notify("การค้นหาอัตโนมัติถูกปิดใช้งาน",true);stopHardwareDiscoveryPolling();hardwareDiscoveryFromWizard=fromWizard;try{hardwareDiscoverySession=await api("/api/hardware/discovery/start",{method:"POST",body:"{}"});renderHardwareDiscovery();hardwareDiscoveryTimer=setTimeout(pollHardwareDiscovery,300);}catch(error){notify(error.message,true);}}
const hardwareDiscovery2=hardware;hardware=function(){const base=hardwareDiscovery2(),button=hardwareDiscoveryEnabled()?'<button id="startHardwareDiscovery" class="outline">ค้นหากล่องอัตโนมัติ</button>':"";return base.replace('<button id="addHardware">',`${button}<button id="addHardware">`);};
const bindHardwareDiscovery2=bindHardware;bindHardware=function(){bindHardwareDiscovery2();$("#startHardwareDiscovery")&&($("#startHardwareDiscovery").onclick=()=>startHardwareDiscovery(false));};
const renderHardwareWizardDiscovery2=renderHardwareWizard;renderHardwareWizard=function(){renderHardwareWizardDiscovery2();if(hardwareWizard?.stepNumber===2&&hardwareDiscoveryEnabled()){const actions=document.querySelector(".wizard-actions");if(actions&&!$("#wizardAutoDiscovery"))actions.insertAdjacentHTML("afterbegin",'<button type="button" class="outline" id="wizardAutoDiscovery">ค้นหาอัตโนมัติ</button>');$("#wizardAutoDiscovery")&&($("#wizardAutoDiscovery").onclick=()=>startHardwareDiscovery(true));}};

const startDialogMembers9a1=startDialog;startDialog=function(id){const table=state.tables.find(t=>String(t.id)===String(id));if(!table)return;openModal(`<h3>เปิด ${escapeHtml(table.name)}</h3><label>ค้นหาสมาชิก (ไม่บังคับ)</label><input id="tableMemberSearch" placeholder="รหัส ชื่อ หรือโทรศัพท์" autocomplete="off"><input id="tableMemberId" type="hidden"><div id="tableMemberResults" class="muted">ลูกค้าทั่วไป</div><button id="confirmStart">เริ่มจับเวลาและเปิด Relay</button>`);let timer;$("#tableMemberSearch").oninput=e=>{clearTimeout(timer);timer=setTimeout(async()=>{try{const data=await api(`/api/members/search?status=ACTIVE&search=${encodeURIComponent(e.target.value)}`),box=$("#tableMemberResults");box.innerHTML=(data.items||[]).slice(0,8).map(m=>`<button type="button" data-table-member="${m.id}">${escapeHtml(m.memberCode||m.code)} — ${escapeHtml(m.displayName||m.name)} · ${m.points||0} แต้ม · ${m.tier}</button>`).join("")||"ไม่พบสมาชิก";box.querySelectorAll("[data-table-member]").forEach(button=>button.onclick=()=>{const m=(data.items||[]).find(x=>x.id===button.dataset.tableMember);$("#tableMemberId").value=m.id;$("#tableMemberSearch").value=`${m.memberCode||m.code} — ${m.displayName||m.name}`;box.textContent=`เลือก: ${m.memberCode||m.code} · ${m.displayName||m.name} · ${m.points||0} แต้ม · ${m.tier}`;});}catch(error){notify(error.message,true);}},250);};$("#confirmStart").onclick=async()=>{const button=$("#confirmStart");button.disabled=true;try{const data=await api(`/api/tables/${id}/start`,{method:"POST",body:JSON.stringify({memberId:$("#tableMemberId").value||null})});closeModal();await refresh();notify(data.warning||"เปิดโต๊ะแล้ว",!!data.warning);}catch(error){notify(error.message,true);button.disabled=false;}};};

async function loadInventory(){
  try { inventoryError=null; const query=new URLSearchParams({...inventoryFilters,pageSize:1000}); const [products,categories]=await Promise.all([api(`/api/products?${query}`),api("/api/product-categories")]); inventoryData={products:products.items,categories:categories.items}; }
  catch(error) { inventoryData=null; inventoryError=error.message||"โหลดข้อมูลสินค้าไม่สำเร็จ"; }
}
function inventoryStockBadge(product){ if(!product.trackStock)return `<span class="badge">ไม่ติดตามสต็อก</span>`; if(product.isOutOfStock)return `<span class="inventory-badge inventory-out">สินค้าหมด</span>`; if(product.isLowStock)return `<span class="inventory-badge inventory-low">ใกล้หมด</span>`; return `<span class="inventory-badge inventory-ok">พร้อมขาย</span>`; }
function products(){
  if(inventoryError)return `<div class="card"><h3>โหลดข้อมูลสินค้าไม่สำเร็จ</h3><p class="muted">${escapeHtml(inventoryError)}</p><button id="retryInventory">ลองใหม่</button></div>`;
  if(!inventoryData)return `<div class="card">กำลังโหลดสินค้า…</div>`;
  const items=inventoryData.products,categories=inventoryData.categories;
  return `<div class="card"><div class="section-head"><h3>สินค้าและสต็อก</h3><div class="actions"><button id="addCategory">เพิ่มหมวดหมู่</button><button id="addInventoryProduct">เพิ่มสินค้า</button></div></div><form id="inventoryFilter" class="inventory-filter"><input name="search" value="${escapeHtml(inventoryFilters.search||"")}" placeholder="ค้นหา SKU หรือชื่อสินค้า"><select name="category"><option value="">ทุกหมวดหมู่</option>${categories.map(category=>`<option value="${category.id}" ${inventoryFilters.category===category.id?"selected":""}>${escapeHtml(category.name)}</option>`).join("")}</select><select name="status"><option value="">ทุกสถานะ</option><option value="ACTIVE" ${inventoryFilters.status==="ACTIVE"?"selected":""}>ACTIVE</option><option value="DISABLED" ${inventoryFilters.status==="DISABLED"?"selected":""}>DISABLED</option></select><label class="checkbox-line"><input type="checkbox" name="lowStock" ${inventoryFilters.lowStock?"checked":""}> ใกล้หมด</label><button>ค้นหา</button></form></div><div class="card inventory-categories"><h3>หมวดหมู่</h3>${categories.map(category=>`<span class="category-chip">${escapeHtml(category.name)} <b>${category.status}</b> <button data-edit-category="${category.id}">แก้ไข</button><button data-category-status="${category.id}" data-status="${category.status==="ACTIVE"?"DISABLED":"ACTIVE"}">${category.status==="ACTIVE"?"ปิด":"เปิด"}</button></span>`).join("")}</div><div class="card inventory-table-wrap" id="productsTable">${colFilterNote}<table><tr><th>SKU</th><th>สินค้า</th><th>หมวดหมู่</th><th>ราคาขาย</th><th>ต้นทุน</th><th>สต็อก</th><th>สถานะ</th><th>จัดการ</th></tr><tr class="col-filter-row"><td>${colSort("products","sku","text","SKU")}</td><td>${colSort("products","name","text","ชื่อสินค้า")}</td><td>${colPick("products","category",[...new Set(items.map(product=>product.categoryName||product.category||"อื่น ๆ"))],"ทุกหมวดหมู่")}</td><td>${colSort("products","price","number","ราคาขาย")}</td><td>${colSort("products","cost","number","ต้นทุน")}</td><td>${colPick("products","stockstate",[{value:"OK",label:"พร้อมขาย"},{value:"LOW",label:"ใกล้หมด"},{value:"OUT",label:"สินค้าหมด"},{value:"UNTRACKED",label:"ไม่ติดตาม"}],"ทุกสถานะสต็อก")}</td><td>${colPick("products","status",["ACTIVE","DISABLED"],"ทุกสถานะ")}</td><td></td></tr>${items.length?items.map(product=>`<tr data-row data-sku="${escapeHtml(product.sku||"")}" data-name="${escapeHtml(product.name||"")}" data-category="${escapeHtml(product.categoryName||product.category||"อื่น ๆ")}" data-price="${Number(product.price||0)}" data-cost="${Number(product.cost||0)}" data-stockstate="${!product.trackStock?"UNTRACKED":product.isOutOfStock?"OUT":product.isLowStock?"LOW":"OK"}" data-status="${escapeHtml(product.status||"ACTIVE")}"><td>${escapeHtml(product.sku||"-")}</td><td><b>${escapeHtml(product.name)}</b><br>${inventoryStockBadge(product)}</td><td>${escapeHtml(product.categoryName||product.category||"อื่น ๆ")}</td><td>${money(product.price)}</td><td>${money(product.cost)}</td><td>${product.trackStock?`${product.stockQuantity} / ต่ำสุด ${product.lowStockThreshold}`:"ไม่ติดตาม"}</td><td><span class="status-badge ${product.status==="ACTIVE"?"status-active":"status-disabled"}">${product.status}</span></td><td><div class="inventory-actions"><button data-edit-product="${product.id}">แก้ไข</button>${product.trackStock?`<button data-receive-product="${product.id}">รับเข้า</button><button data-adjust-product="${product.id}">ปรับสต็อก</button><button data-movements-product="${product.id}">ประวัติ</button>`:""}<button class="${product.status==="ACTIVE"?"danger":"success"}" data-product-status="${product.id}" data-status="${product.status==="ACTIVE"?"DISABLED":"ACTIVE"}">${product.status==="ACTIVE"?"ปิด":"เปิด"}</button></div></td></tr>`).join(""):`<tr><td colspan="8" class="muted">ไม่พบสินค้า</td></tr>`}<tr data-filter-empty class="hidden"><td colspan="8" class="muted">ไม่มีสินค้าที่ตรงกับตัวกรอง</td></tr></table></div>`;
}
function productDialog(product=null){
  const categories=inventoryData?.categories||[];
  openModal(`<h3>${product?"แก้ไขสินค้า":"เพิ่มสินค้า"}</h3><form id="inventoryProductForm" class="form"><label>SKU</label><input name="sku" value="${escapeHtml(product?.sku||"")}" placeholder="ไม่บังคับ"><label>ชื่อสินค้า</label><input name="name" value="${escapeHtml(product?.name||"")}" required><label>หมวดหมู่</label><select name="categoryId"><option value="">อื่น ๆ</option>${categories.filter(category=>category.status==="ACTIVE"||category.id===product?.categoryId).map(category=>`<option value="${category.id}" ${product?.categoryId===category.id?"selected":""}>${escapeHtml(category.name)}</option>`).join("")}</select><label>ราคาขาย</label><input name="price" type="number" min="0" step="0.01" value="${product?.price??0}" required><label>ต้นทุน</label><input name="cost" type="number" min="0" step="0.01" value="${product?.cost??0}" required><label>สถานะ</label><select name="status"><option value="ACTIVE" ${product?.status!=="DISABLED"?"selected":""}>ACTIVE</option><option value="DISABLED" ${product?.status==="DISABLED"?"selected":""}>DISABLED</option></select><label class="checkbox-line"><input name="trackStock" type="checkbox" ${product?.trackStock!==false?"checked":""}> ติดตามสต็อก</label><div id="stockFields">${product?"":`<label>สต็อกเริ่มต้น</label><input name="initialStock" type="number" min="0" step="1" value="0">`}<label>สต็อกขั้นต่ำ</label><input name="lowStockThreshold" type="number" min="0" step="1" value="${product?.lowStockThreshold??0}"></div><button id="saveInventoryProduct">บันทึก</button></form>`);
  const form=$("#inventoryProductForm"),toggle=form.elements.trackStock; toggle.onchange=()=>$("#stockFields").classList.toggle("hidden",!toggle.checked); toggle.onchange();
  form.onsubmit=async event=>{event.preventDefault();const button=$("#saveInventoryProduct");button.disabled=true;const data=Object.fromEntries(new FormData(form));data.trackStock=toggle.checked;try{await api(product?`/api/products/${product.id}`:"/api/products",{method:product?"PATCH":"POST",body:JSON.stringify(data)});closeModal();await loadInventory();render();notify("บันทึกสินค้าแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}};
}
function categoryDialog(category=null){openModal(`<h3>${category?"แก้ไขหมวดหมู่สินค้า":"เพิ่มหมวดหมู่สินค้า"}</h3><form id="inventoryCategoryForm" class="form"><label>ชื่อหมวดหมู่</label><input name="name" value="${escapeHtml(category?.name||"")}" required><label>ลำดับ</label><input name="sortOrder" type="number" min="1" value="${category?.sortOrder??(inventoryData?.categories.length||0)+1}"><button id="saveInventoryCategory">บันทึก</button></form>`);$("#inventoryCategoryForm").onsubmit=async event=>{event.preventDefault();const button=$("#saveInventoryCategory");button.disabled=true;try{await api(category?`/api/product-categories/${category.id}`:"/api/product-categories",{method:category?"PATCH":"POST",body:JSON.stringify(Object.fromEntries(new FormData(event.target)))});closeModal();await loadInventory();render();notify("บันทึกหมวดหมู่แล้ว");}catch(error){notify(error.message,true);button.disabled=false;}};}
function stockDialog(product,receive){openModal(`<h3>${receive?"รับสินค้าเข้า":"ปรับสต็อก"}</h3><p><b>${escapeHtml(product.name)}</b><br>สต็อกปัจจุบัน: ${product.stockQuantity}</p><form id="stockForm" class="form"><label>${receive?"จำนวนที่รับเข้า":"จำนวนที่ปรับ (+/-)"}</label><input name="${receive?"quantity":"quantityChange"}" type="number" ${receive?"min=\"1\"":"step=\"1\""} required><label>เหตุผล${receive?"":" (จำเป็น)"}</label><input name="reason" ${receive?"":"required"}><p id="stockAfter" class="muted"></p><button id="saveStock">บันทึก</button></form>`);const form=$("#stockForm"),input=form.querySelector("input[type=number]"),after=$("#stockAfter");input.oninput=()=>after.textContent=`สต็อกหลังทำรายการ: ${product.stockQuantity+(Number(input.value)||0)}`;form.onsubmit=async event=>{event.preventDefault();const button=$("#saveStock");button.disabled=true;try{await api(`/api/products/${product.id}/stock/${receive?"receive":"adjust"}`,{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});closeModal();await loadInventory();render();notify("บันทึกสต็อกแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}};}
async function movementDialog(product){try{const result=await api(`/api/products/${product.id}/stock-movements`);openModal(`<h3>ประวัติสต็อก: ${escapeHtml(product.name)}</h3><div class="movement-list">${result.items.length?result.items.map(item=>`<div class="item"><span><b>${item.type}</b><br><small>${new Date(item.createdAt).toLocaleString("th-TH")} · ${escapeHtml(item.reason||"-")}</small></span><span>${item.quantityBefore} → ${item.quantityAfter} (${item.quantityChange>0?"+":""}${item.quantityChange})</span></div>`).join(""):`<p class="muted">ยังไม่มีประวัติสต็อก</p>`}</div>`);}catch(error){notify(error.message,true);}}
function bindInventory(){
  if(!$("#inventoryFilter")){ $("#retryInventory")&&($("#retryInventory").onclick=async()=>{await loadInventory();render();}); return; }
  $("#addInventoryProduct").onclick=()=>productDialog(); $("#addCategory").onclick=categoryDialog;
  $("#inventoryFilter").onsubmit=async event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.target));data.lowStock=event.target.elements.lowStock.checked;inventoryFilters=Object.fromEntries(Object.entries(data).filter(([,value])=>value!==""&&value!==false));await loadInventory();render();};
  document.querySelectorAll("[data-edit-product]").forEach(button=>button.onclick=()=>productDialog(inventoryData.products.find(product=>product.id===button.dataset.editProduct)));
  document.querySelectorAll("[data-edit-category]").forEach(button=>button.onclick=()=>categoryDialog(inventoryData.categories.find(category=>category.id===button.dataset.editCategory)));
  document.querySelectorAll("[data-receive-product]").forEach(button=>button.onclick=()=>stockDialog(inventoryData.products.find(product=>product.id===button.dataset.receiveProduct),true));
  document.querySelectorAll("[data-adjust-product]").forEach(button=>button.onclick=()=>stockDialog(inventoryData.products.find(product=>product.id===button.dataset.adjustProduct),false));
  document.querySelectorAll("[data-movements-product]").forEach(button=>button.onclick=()=>movementDialog(inventoryData.products.find(product=>product.id===button.dataset.movementsProduct)));
  document.querySelectorAll("[data-product-status]").forEach(button=>button.onclick=()=>{const product=inventoryData.products.find(item=>item.id===button.dataset.productStatus),status=button.dataset.status;confirmAction({title:status==="ACTIVE"?"เปิดขายสินค้า":"ปิดขายสินค้า",description:`${product?.name||"สินค้า"} จะถูกตั้งเป็น ${status}`,onConfirm:async()=>{await api(`/api/products/${product.id}/status`,{method:"PATCH",body:JSON.stringify({status})});await loadInventory();render();}});});
  document.querySelectorAll("[data-category-status]").forEach(button=>button.onclick=()=>{const status=button.dataset.status;confirmAction({title:status==="ACTIVE"?"เปิดใช้หมวดหมู่":"ปิดใช้หมวดหมู่",description:"ยืนยันการเปลี่ยนสถานะหมวดหมู่",onConfirm:async()=>{await api(`/api/product-categories/${button.dataset.categoryStatus}/status`,{method:"PATCH",body:JSON.stringify({status})});await loadInventory();render();}});});
}

function posScope(){return posContext.orderType==="TABLE"?`table:${posContext.tableId}`:"walk-in";}
function posStorageKey(){return state?`lucky_pos_draft_${state.user.userId}_${posScope()}`:"";}
function posContextKey(){return state?`lucky_pos_context_${state.user.userId}`:"";}
function rememberPosOrder(order){posOrder=order;if(order?.status==="DRAFT")localStorage.setItem(posStorageKey(),order.id);else localStorage.removeItem(posStorageKey());}
async function loadPos(){
  try{posError=null;posOrder=null;const stored=localStorage.getItem(posContextKey());if(stored){try{const parsed=JSON.parse(stored);if(parsed?.orderType==="TABLE"&&parsed.tableId)posContext={orderType:"TABLE",tableId:String(parsed.tableId)};}catch{localStorage.removeItem(posContextKey());}}const [products,categories,history]=await Promise.all([api("/api/products?status=ACTIVE&pageSize=100"),api("/api/product-categories"),api("/api/pos-orders?pageSize=10")]);posData={products:products.items,categories:categories.items};posHistory=history.items;const saved=localStorage.getItem(posStorageKey());if(saved){try{const result=await api(`/api/pos-orders/${saved}`),order=result.order,valid=order.status==="DRAFT"&&((posContext.orderType==="TABLE"&&order.orderType==="TABLE"&&String(order.tableId)===String(posContext.tableId))||(posContext.orderType==="WALK_IN"&&order.orderType==="WALK_IN"));if(valid)posOrder=order;else{localStorage.removeItem(posStorageKey());notify("พบรายการร่างของบริบทอื่น จึงไม่ได้เปิดใช้งาน",true);}}catch{localStorage.removeItem(posStorageKey());}}}catch(error){posError=error.message;}
}
function posStock(product){if(!product.trackStock)return `<span class="badge">ไม่ติดตามสต็อก</span>`;if(product.isOutOfStock)return `<span class="inventory-badge inventory-out">สินค้าหมด</span>`;if(product.isLowStock)return `<span class="inventory-badge inventory-low">ใกล้หมด</span>`;return `<span class="inventory-badge inventory-ok">เหลือ ${product.stockQuantity}</span>`;}
const legacyPos=pos;pos=function(){
  if(posError)return `<div class="card"><h3>โหลด POS ไม่สำเร็จ</h3><p class="muted">${escapeHtml(posError)}</p><button id="retryPos">ลองใหม่</button></div>`;
  if(!posData)return `<div class="card">กำลังโหลด POS…</div>`;
  const order=posOrder, editable=order?.status==="DRAFT", canConfirm=["OWNER","MANAGER","CASHIER"].includes(state.user.role), categories=posData.categories;
  // A remembered category that no longer exists (renamed or removed in Settings) would leave no tab
  // active and filter every product away, so fall back to showing all.
  if(posFilterState.categoryId&&!categories.some(c=>c.id===posFilterState.categoryId)){posFilterState.categoryId="";posFilterState.categoryName="";}
  return `${posContextHeader()}<div class="pos-layout"><section class="card"><div class="section-head"><h3>สินค้า</h3><input id="posSearch" placeholder="ค้นหาสินค้า" value="${escapeHtml(posFilterState.search)}"></div><div class="pos-category-tabs" id="posCategoryTabs"><button type="button" class="pos-cat-btn${posFilterState.categoryId?"":" active"}" data-pos-cat-tab="" data-pos-cat-name="">ทั้งหมด</button>${categories.map(c=>`<button type="button" class="pos-cat-btn${posFilterState.categoryId===c.id?" active":""}" data-pos-cat-tab="${c.id}" data-pos-cat-name="${escapeHtml(c.name)}">${escapeHtml(c.name)}</button>`).join("")}</div>${posFavoriteSection(posData.products,editable)}<div id="posProducts" class="grid">${posProductCards(posData.products,editable)}</div></section><section class="card pos-cart"><div class="section-head"><h3>ตะกร้าสินค้า</h3>${order?`<span class="badge">${escapeHtml(order.orderNumber)}</span>`:""}</div>${order?posCart(order,editable,canConfirm):posNewOrder()}</section></div><div class="card" style="margin-top:18px"><h3>ประวัติ POS ล่าสุด</h3>${posHistory.length?`<table><tr><th>เลขที่</th><th>ประเภท</th><th>ยอด</th><th>สถานะ</th></tr>${posHistory.map(item=>`<tr><td>${escapeHtml(item.orderNumber)}</td><td>${item.orderType}</td><td>${money(item.total)}</td><td>${item.status}</td></tr>`).join("")}</table>`:`<p class="muted">ยังไม่มีรายการ</p>`}</div>`;
};
function posContextHeader(){const table=posContext.orderType==="TABLE"?state.tables.find(item=>String(item.id)===String(posContext.tableId)):null;return `<div class="card pos-context"><h3>เพิ่มอาหาร/เครื่องดื่ม</h3>${table?`<b>${escapeHtml(table.name)}</b><span class="muted"> · ${table.member?.name||"ลูกค้าทั่วไป"}</span>`:`<b>ขายหน้าร้าน — ไม่ผูกโต๊ะ</b>`}${posOrder?`<span class="badge">รายการร่างเดิม ${escapeHtml(posOrder.orderNumber)}</span>`:""}<p class="muted">ยอดนี้เป็นค่าสินค้าเท่านั้น · ยังไม่รวมค่าโต๊ะ</p></div>`;}
function posProductCards(products,editable){return products.map(product=>`<div class="card pos-product" data-pos-name="${escapeHtml((product.name||"").toLowerCase())}" data-pos-category="${product.categoryId||""}" data-pos-category-name="${escapeHtml(product.categoryName||product.category||"")}"><b>${escapeHtml(product.name)}</b><p class="muted">${escapeHtml(product.categoryName||product.category||"อื่น ๆ")}</p><div class="total">${money(product.price)}</div>${posStock(product)}<button class="pos-add" data-pos-add="${product.id}" ${!editable||product.isOutOfStock?"disabled":""}>เพิ่ม</button></div>`).join("");}
// Frequently-tapped products float to a pinned row at the top of the POS product list, tracked
// per-device (localStorage) rather than server-side — no backend change needed. Counts increment
// only when a product is actually added to an order (addPosItem), not on every render.
function posTapCountsKey(){return "posTapCounts";}
function loadPosTapCounts(){try{return JSON.parse(localStorage.getItem(posTapCountsKey()))||{};}catch{return {};}}
function bumpPosTapCount(productId){const counts=loadPosTapCounts();counts[productId]=(counts[productId]||0)+1;try{localStorage.setItem(posTapCountsKey(),JSON.stringify(counts));}catch{}}
function posFavoriteProducts(products,limit=6){const counts=loadPosTapCounts();return products.filter(product=>counts[product.id]>0).sort((a,b)=>(counts[b.id]||0)-(counts[a.id]||0)).slice(0,limit);}
// Carries the same data attributes as the main grid's cards so the pinned row is filtered by the
// category tabs and the search box too. Without them these cards matched no filter selector and
// stayed on screen under every category, which read as "other categories are leaking in".
function posFavoriteCards(products,editable){return products.map(product=>`<div class="card pos-product" data-pos-name="${escapeHtml((product.name||"").toLowerCase())}" data-pos-category="${product.categoryId||""}" data-pos-category-name="${escapeHtml(product.categoryName||product.category||"")}"><b>${escapeHtml(product.name)}</b><div class="total">${money(product.price)}</div>${posStock(product)}<button class="pos-add" data-pos-add="${product.id}" ${!editable||product.isOutOfStock?"disabled":""}>เพิ่ม</button></div>`).join("");}
function posFavoriteSection(products,editable){const favorites=posFavoriteProducts(products);if(!favorites.length)return "";return `<div class="pos-favorites"><h4>ที่ใช้บ่อย</h4><div class="grid">${posFavoriteCards(favorites,editable)}</div></div>`;}
function posNewOrder(){const table=posContext.orderType==="TABLE"?state.tables.find(item=>String(item.id)===String(posContext.tableId)):null;return `<p class="muted">สร้างรายการร่างก่อนเพิ่มสินค้า</p><form id="newPosOrder" class="form"><input type="hidden" name="orderType" value="${posContext.orderType}">${table?`<input type="hidden" name="tableId" value="${table.id}"><p><b>${escapeHtml(table.name)}</b> · ยอดนี้เป็นค่าสินค้าเท่านั้น</p>`:`<p><b>ขายหน้าร้าน — ไม่ผูกโต๊ะ</b></p>`}<label>หมายเหตุ</label><input name="note"><button id="createPosOrder">สร้างรายการร่าง</button></form>`;}
function posCart(order,editable,canConfirm){const confirmLabel=order.orderType==="TABLE"?"บันทึกรายการเข้ากับโต๊ะ":"ยืนยันการขายสินค้า";return `<p class="muted">${order.orderType==="TABLE"?`โต๊ะ: ${escapeHtml(order.tableName)} · `:""}ยอดนี้เป็นค่าสินค้าเท่านั้น · ยังไม่รวมค่าโต๊ะ</p><div class="pos-items">${order.items.length?order.items.map(item=>`<div class="item"><span><b>${escapeHtml(item.name)}</b><br><small>${money(item.unitPrice)} × ${item.quantity}${item.note?` · ${escapeHtml(item.note)}`:""}</small></span><span>${editable?`<button data-pos-decrease="${item.id}">−</button><button data-pos-increase="${item.id}">+</button><button class="danger" data-pos-remove="${item.id}">ลบ</button>`:""}<b>${money(item.lineSubtotal)}</b></span></div>`).join(""):`<p class="muted">ยังไม่มีสินค้าในตะกร้า</p>`}</div>${editable?`<label>หมายเหตุ Order</label><input id="posOrderNote" value="${escapeHtml(order.note||"")}"><div class="actions">${canConfirm?`<button class="success" id="confirmPosOrder" ${order.items.length?"":"disabled"}>${confirmLabel}</button>`:""}<button class="danger" id="cancelPosOrder">ยกเลิกรายการร่าง</button></div>`:""}<div class="total">รวม ${money(order.total)}</div>`;}
// The cart used to carry a "บันทึกรายการร่าง" button, which despite its name saved nothing but the
// note field — items are already persisted server-side the moment they are added. Its only real
// job was covering for the confirm button, which posted no body and so silently dropped whatever
// was typed into the note. Confirming now flushes the note itself and the button is gone, which
// also buys back a row of height in the mobile cart. Every confirm path must call this: PATCH only
// when the text actually changed, so a plain confirm doesn't cost a request and an audit entry.
async function savePosNoteIfChanged(){const input=$("#posOrderNote");if(!input||!posOrder||input.value===(posOrder.note||""))return;const result=await api(`/api/pos-orders/${posOrder.id}`,{method:"PATCH",body:JSON.stringify({note:input.value})});rememberPosOrder(result.order);}
async function createPosOrder(form){const button=$("#createPosOrder");button.disabled=true;try{const data=Object.fromEntries(new FormData(form));const result=await api("/api/pos-orders",{method:"POST",body:JSON.stringify(data)});rememberPosOrder(result.order);await loadPos();render();notify(`สร้าง ${result.order.orderNumber} แล้ว`);}catch(error){notify(error.message,true);button.disabled=false;}}
async function addPosItem(productId){try{const result=await api(`/api/pos-orders/${posOrder.id}/items`,{method:"POST",body:JSON.stringify({productId,quantity:1})});bumpPosTapCount(productId);rememberPosOrder(result.order);render();}catch(error){notify(error.message,true);}}
async function updatePosItem(itemId,quantity){try{const result=await api(`/api/pos-orders/${posOrder.id}/items/${itemId}`,{method:"PATCH",body:JSON.stringify({quantity})});rememberPosOrder(result.order);render();}catch(error){notify(error.message,true);}}
function cancelPosOrder(){openModal(`<h3>ยกเลิก POS Order</h3><p>${escapeHtml(posOrder.orderNumber)} จะถูกยกเลิก${posOrder.status==="CONFIRMED"?"และคืนสต็อก":""}</p><form id="cancelPosForm"><label>เหตุผล</label><input name="reason" required><div class="actions"><button class="outline" type="button" id="cancelPosBack">กลับ</button><button class="danger" id="cancelPosSave">ยืนยันยกเลิก</button></div></form>`);$("#cancelPosBack").onclick=closeModal;$("#cancelPosForm").onsubmit=async event=>{event.preventDefault();const button=$("#cancelPosSave");button.disabled=true;try{const result=await api(`/api/pos-orders/${posOrder.id}/cancel`,{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(event.target)))});rememberPosOrder(result.order);closeModal();await refresh();await loadPos();render();notify("ยกเลิก Order แล้ว");}catch(error){notify(error.message,true);button.disabled=false;}};}
function bindPos(){
  if(!$("#posProducts")){ $("#retryPos")&&($("#retryPos").onclick=async()=>{await loadPos();render();}); return; }
  // Products that predate the category system keep categoryId==="" and are linked to their category
  // by NAME only — inventory-service.js backfills categoryName from the legacy free-text `category`
  // field, and its own server-side filter deliberately matches on id OR name for that reason. The
  // tab filter compared categoryId alone, which never matches "" for those products, so picking a
  // category left every product visible. Match on either, mirroring the server.
  // Search and category are applied together in one pass as well: both drive the same .hidden flag,
  // so as separate handlers whichever ran last silently undid the other.
  const posActiveCategory=()=>({id:posFilterState.categoryId,name:posFilterState.categoryName});
  const applyPosFilters=()=>{const search=($("#posSearch")?.value||"").toLowerCase(),category=posActiveCategory();
    document.querySelectorAll("[data-pos-name]").forEach(card=>{
      const matchesSearch=card.dataset.posName.includes(search);
      const matchesCategory=!category.id||card.dataset.posCategory===category.id||card.dataset.posCategoryName===category.name;
      card.classList.toggle("hidden",!(matchesSearch&&matchesCategory));});
    // The pinned row is filtered like everything else, so hide its heading once nothing in it
    // survives the filter — otherwise "ที่ใช้บ่อย" sits above an empty gap.
    const favorites=document.querySelector(".pos-favorites");
    if(favorites)favorites.classList.toggle("hidden",!favorites.querySelector("[data-pos-name]:not(.hidden)"));};
  $("#posSearch").oninput=event=>{posFilterState.search=event.target.value;applyPosFilters();};
  document.querySelectorAll("[data-pos-cat-tab]").forEach(tabButton=>tabButton.onclick=()=>{posFilterState.categoryId=tabButton.dataset.posCatTab||"";posFilterState.categoryName=tabButton.dataset.posCatName||"";document.querySelectorAll("[data-pos-cat-tab]").forEach(item=>item.classList.toggle("active",item===tabButton));applyPosFilters();});
  // Adding a product re-renders the whole POS page (addPosItem -> render), which rebuilds these
  // controls from scratch. Re-apply the remembered filter here so picking a category and then
  // tapping a product doesn't silently drop you back to showing every category again.
  applyPosFilters();
  document.querySelectorAll("[data-pos-add]").forEach(button=>button.onclick=()=>addPosItem(button.dataset.posAdd));
  const newForm=$("#newPosOrder");if(newForm)newForm.onsubmit=event=>{event.preventDefault();createPosOrder(newForm);};
  document.querySelectorAll("[data-pos-increase]").forEach(button=>button.onclick=()=>{const item=posOrder.items.find(entry=>entry.id===button.dataset.posIncrease);updatePosItem(item.id,item.quantity+1);});
  document.querySelectorAll("[data-pos-decrease]").forEach(button=>button.onclick=()=>{const item=posOrder.items.find(entry=>entry.id===button.dataset.posDecrease);if(item.quantity===1)return notify("ใช้ปุ่มลบเพื่อนำสินค้าออก",true);updatePosItem(item.id,item.quantity-1);});
  document.querySelectorAll("[data-pos-remove]").forEach(button=>button.onclick=()=>{const item=posOrder.items.find(entry=>entry.id===button.dataset.posRemove);confirmAction({title:"ลบสินค้าออกจากตะกร้า",description:item.name,onConfirm:async()=>{const result=await api(`/api/pos-orders/${posOrder.id}/items/${item.id}`,{method:"DELETE"});rememberPosOrder(result.order);render();}});});
  $("#confirmPosOrder")&&($("#confirmPosOrder").onclick=async()=>{const button=$("#confirmPosOrder");button.disabled=true;try{await savePosNoteIfChanged();const result=await api(`/api/pos-orders/${posOrder.id}/confirm`,{method:"POST"});rememberPosOrder(result.order);await refresh();await loadPos();render();notify(`ยืนยัน ${result.order.orderNumber} แล้ว`);}catch(error){notify(error.message,true);button.disabled=false;}});
  $("#cancelPosOrder")&&($("#cancelPosOrder").onclick=cancelPosOrder);
}

const tableCard8=tableCardV2;tableCardV2=function(table){const active=table.status!=="free",label={playing:"กำลังเล่น",paused:"พักเวลา",awaiting_payment:"รอชำระเงิน",free:"ว่าง"}[table.status]||table.status,confirmed=(state.posOrders||[]).filter(order=>order.status==="CONFIRMED"&&String(order.tableId)===String(table.id)).reduce((sum,order)=>sum+Number(order.total||0),0),temporary=(Number(table.currentPrice)||0)+confirmed;const details=active?`<div class="muted">${table.member?`สมาชิก: ${escapeHtml(table.member.name)}`:"ลูกค้าทั่วไป"}</div><p>เริ่ม ${time(table.startTime)} · ${duration(table.elapsedSeconds||0)}</p><p>ค่าโต๊ะ: <b>${money(table.currentPrice)}</b><br>ค่าสินค้ายืนยันแล้ว: <b>${money(confirmed)}</b><br>รวมชั่วคราว: <b>${money(temporary)}</b><br><small>รวมชั่วคราว — ยังไม่ได้สร้างบิลรวม</small></p>`:`<p class="muted">พร้อมใช้งาน</p>`;const actions=table.status==="free"?`<button data-start="${table.id}">เปิดโต๊ะ</button>`:table.status==="playing"?`<button data-order="${table.id}">เพิ่มอาหาร/เครื่องดื่ม</button><button class="success" data-checkout="${table.id}">คิดเงิน</button><button class="danger" data-cancel="${table.id}">ยกเลิก</button>`:table.status==="paused"?`<button data-order="${table.id}">เพิ่มอาหาร/เครื่องดื่ม</button><button data-resume="${table.id}">เล่นต่อ</button><button class="success" data-checkout="${table.id}">คิดเงิน</button><button class="danger" data-cancel="${table.id}">ยกเลิก</button>`:`<span class="muted">รอยืนยันการชำระเงิน</span>`;return `<div class="card table ${table.status}"><h3>${escapeHtml(table.name)}<span class="badge ${table.status}">${label}</span></h3>${details}<div class="actions">${actions}<button class="outline" data-relay="${table.id}">${table.relayState==="on"?"ปิด Relay":"เปิด Relay"}</button></div></div>`;};

// Sprint 8C: the table checkout button now starts with a read-only combined preview.
checkoutDialog=async function(id){
  const table=state.tables.find(item=>String(item.id)===String(id));
  if(!table?.runtimeSessionId)return notify("ไม่พบ Session ที่พร้อมคิดเงิน",true);
  try{
    const data=await api(`/api/table-sessions/${table.runtimeSessionId}/billing-preview`),preview=data.preview,breakdown=preview.breakdown;
    openModal(`<h3>ตัวอย่างบิลรวม — ${escapeHtml(table.name)}</h3><p>ค่าโต๊ะ: <b>${money(breakdown.tableCharge)}</b><br>อาหาร: <b>${money(breakdown.food)}</b><br>เครื่องดื่ม: <b>${money(breakdown.drink)}</b></p><p class="muted">รวม ${preview.posOrders.length} รายการ POS ที่ยืนยันแล้ว (ไม่รวม Draft/Cancelled)</p><div class="total">รวมทั้งสิ้น ${money(breakdown.total)}</div><label>วิธีชำระเงิน</label><select id="combinedPaymentMethod"><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="qr">QR Payment</option></select><div class="actions"><button class="outline" id="cancelCombinedPreview">กลับ</button><button class="success" id="confirmCombinedBill">ยืนยันสร้างบิล</button></div>`);
    $("#cancelCombinedPreview").onclick=closeModal;
    $("#confirmCombinedBill").onclick=async()=>{const button=$("#confirmCombinedBill");button.disabled=true;try{const created=await api(`/api/table-sessions/${table.runtimeSessionId}/create-bill`,{method:"POST",body:JSON.stringify({paymentMethod:$("#combinedPaymentMethod").value})});closeModal();await refresh();openPaymentConfirmation(created.bill,created.payment); }catch(error){notify(error.message,true);button.disabled=false;}};
  }catch(error){notify(error.message,true);}
};
const PAYMENT_METHOD_LABELS9g={cash:"เงินสด",transfer:"โอนเงิน",qr:"QR Payment"};
function paymentListSummary(payments){if(payments.length<=1){const p=payments[0];return `<div class="total">ยอดรับชำระ ${money(p.amount)}</div>`;}const rows=payments.map(p=>`<div class="item"><span>${escapeHtml(PAYMENT_METHOD_LABELS9g[p.method]||p.method)}</span><span>${money(p.amount)}</span></div>`).join("");const total=payments.reduce((s,p)=>s+Number(p.amount||0),0);return `<div class="movement-list">${rows}</div><div class="total">รวม ${money(total)}</div>`;}
// Confirms every leg of a (possibly split) payment sequentially — the backend only runs its
// "bill fully settled" side effects (relay off, session close, points) once the LAST leg pushes
// the bill to fully paid, so sequential awaiting here matters, not Promise.all.
async function confirmAllPayments(payments){let result=null;for(const p of payments)result=await api(`/api/payments/${p.id}/confirm`,{method:"POST"});return result;}
function openPaymentConfirmation(bill,payments){const list=Array.isArray(payments)?payments:[payments];openModal(`<h3>ยืนยันรับชำระ</h3><p>บิล <b>${escapeHtml(bill.number)}</b></p>${paymentListSummary(list)}<p class="muted">โต๊ะจะถูกปิดหลังยืนยันการชำระเงิน</p><div class="actions"><button id="confirmPay">ยืนยันรับชำระ</button><button class="outline" id="cancelPay">ยกเลิกรายการชำระ</button></div>`);$("#confirmPay").onclick=async()=>{const button=$("#confirmPay");button.disabled=true;try{const confirmed=await confirmAllPayments(list);closeModal();await refresh();notify(confirmed.warning||"ชำระเงินแล้วและปิด Relay",!!confirmed.warning);offerPrint(bill.id);}catch(error){notify(error.message,true);button.disabled=false;}};$("#cancelPay").onclick=async()=>{try{await Promise.all(list.map(p=>api(`/api/payments/${p.id}/cancel`,{method:"POST"})));closeModal();await refresh();notify("ยกเลิกรายการชำระแล้ว");}catch(error){notify(error.message,true);}};}

// Sprint 8C.1: only unbilled orders belonging to the current table session affect its live card.
const tableCard8c1=tableCardV2;tableCardV2=function(table){const active=table.status!=="free",currentOrders=(state.posOrders||[]).filter(order=>order.status==="CONFIRMED"&&order.billingStatus==="UNBILLED"&&String(order.tableId)===String(table.id)&&order.tableSessionId===table.runtimeSessionId),confirmed=currentOrders.reduce((sum,order)=>sum+Number(order.total||0),0);if(!active)return tableCard8c1(table);const html=tableCard8c1(table);return html.replace(/ค่าสินค้ายืนยันแล้ว: <b>[^<]*<\/b><br>รวมชั่วคราว: <b>[^<]*<\/b>/,`ค่าสินค้ายืนยันแล้ว: <b>${money(confirmed)}</b><br>รวมชั่วคราว: <b>${money((Number(table.currentPrice)||0)+confirmed)}</b>`);};

const posCart8c1=posCart;posCart=function(order,editable,canConfirm){const html=posCart8c1(order,editable,canConfirm);if(order.orderType!=="WALK_IN"||order.status!=="CONFIRMED"||!canConfirm)return html;return `${html}<div class="actions"><button class="success" id="walkInCheckout">คิดเงินสินค้าหน้าร้าน</button></div>`;};
const bindPos8c1=bindPos;bindPos=function(){bindPos8c1();$("#walkInCheckout")&&($("#walkInCheckout").onclick=()=>walkInCheckout(posOrder.id));};
async function walkInCheckout(orderId){try{const preview=await api(`/api/pos-orders/${orderId}/billing-preview`);openModal(`<h3>ตัวอย่างบิลขายหน้าร้าน</h3><p>เลขรายการ: <b>${escapeHtml(preview.orderNumber)}</b></p><p>ค่าสินค้า: <b>${money(preview.total)}</b></p><div class="total">รวมทั้งสิ้น ${money(preview.total)}</div><label>วิธีชำระเงิน</label><select id="walkInPaymentMethod"><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="qr">QR Payment</option></select><div class="actions"><button class="outline" id="cancelWalkIn">กลับ</button><button class="success" id="createWalkInBill">ยืนยันสร้างบิล</button></div>`);$("#cancelWalkIn").onclick=closeModal;$("#createWalkInBill").onclick=async()=>{const button=$("#createWalkInBill");button.disabled=true;try{const created=await api(`/api/pos-orders/${orderId}/create-bill`,{method:"POST",body:JSON.stringify({paymentMethod:$("#walkInPaymentMethod").value})});closeModal();await refresh();openWalkInPaymentConfirmation(created.bill,created.payment,orderId);}catch(error){notify(error.message,true);button.disabled=false;}};}catch(error){notify(error.message,true);}}
function openWalkInPaymentConfirmation(bill,payments,orderId){const list=Array.isArray(payments)?payments:[payments];openModal(`<h3>ยืนยันรับชำระ</h3><p>บิล <b>${escapeHtml(bill.number)}</b></p>${paymentListSummary(list)}<div class="actions"><button id="confirmWalkInPay">ยืนยันรับชำระ</button><button class="outline" id="cancelWalkInPay">ยกเลิกรายการชำระ</button></div>`);$("#confirmWalkInPay").onclick=async()=>{const button=$("#confirmWalkInPay");button.disabled=true;try{await confirmAllPayments(list);closeModal();localStorage.removeItem(posStorageKey());posOrder=null;await refresh();await loadPos();render();offerPrint(bill.id);}catch(error){notify(error.message,true);button.disabled=false;}};$("#cancelWalkInPay").onclick=async()=>{try{await Promise.all(list.map(p=>api(`/api/payments/${p.id}/cancel`,{method:"POST"})));closeModal();await refresh();await loadPos();render();notify("ยกเลิกรายการชำระแล้ว");}catch(error){notify(error.message,true);}};}

dashboard=function(){const paid=state.bills.filter(b=>b.status==="paid"&&billReportingDateKey(b)===thaiTodayKey()),total=paid.reduce((sum,b)=>sum+Number(b.total||0),0),tableRevenue=paid.reduce((sum,b)=>sum+Number(b.playAmount||0),0),productRevenue=paid.reduce((sum,b)=>sum+Number(b.foodAmount||0),0);return `<div class="grid"><div class="card"><div class="muted">รายได้วันนี้</div><div class="stat">${money(total)}</div></div><div class="card"><div class="muted">ค่าโต๊ะวันนี้</div><div class="stat">${money(tableRevenue)}</div></div><div class="card"><div class="muted">อาหาร/เครื่องดื่มวันนี้</div><div class="stat">${money(productRevenue)}</div></div><div class="card"><div class="muted">บิลวันนี้</div><div class="stat">${paid.length}</div></div></div><h3 style="margin-top:25px">สถานะโต๊ะ</h3><div class="grid">${state.tables.map(tableCardV2).join("")}</div>`;};

// A walk-in confirmation is not payment. Keep the confirmed order in view and immediately continue to the billing preview.
// This replaces the confirm handler bindPos just installed, so the note flush has to be repeated
// here — fixing it in bindPos alone would have no effect at runtime.
const bindPos8c2=bindPos;bindPos=function(){bindPos8c2();$("#confirmPosOrder")&&($("#confirmPosOrder").onclick=async()=>{const button=$("#confirmPosOrder");button.disabled=true;try{await savePosNoteIfChanged();const result=await api(`/api/pos-orders/${posOrder.id}/confirm`,{method:"POST"});posOrder=result.order;await refresh();render();if(result.order.orderType==="WALK_IN")await walkInCheckout(result.order.id);else{await loadPos();render();notify(`ยืนยัน ${result.order.orderNumber} แล้ว`);}}catch(error){notify(error.message,true);button.disabled=false;}});};

// Keep receipt rendering compatible with older bills while grouping combined POS snapshots.
printBill=function(id){const bill=state.bills.find(item=>item.id===id);if(!bill)return;const popup=window.open("","receipt","width=420,height=700");if(!popup)return notify("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัป",true);const drink=item=>/drink|beverage|เครื่องดื่ม/i.test(String(item.categoryName||item.category||item.categoryId||""));const rows=list=>list.map(item=>`<tr><td>${escapeHtml(item.name)} × ${item.quantity}</td><td class="right">${money(item.total)}</td></tr>`).join("");const drinks=(bill.items||[]).filter(drink),foods=(bill.items||[]).filter(item=>!drink(item));const productRows=`${drinks.length?`<tr><td colspan="2"><b>เครื่องดื่ม</b></td></tr>${rows(drinks)}`:""}${foods.length?`<tr><td colspan="2"><b>อาหาร / รายการอื่น</b></td></tr>${rows(foods)}`:""}`||"<tr><td colspan=\"2\">ไม่มีรายการสินค้า</td></tr>";const start=bill.playStartedAt?new Date(bill.playStartedAt).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"-",end=bill.playEndedAt?new Date(bill.playEndedAt).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"-",played=Number.isFinite(bill.playDurationSeconds)?duration(bill.playDurationSeconds):"-";popup.document.write(`<!doctype html><meta charset="utf-8"><style>@page{size:58mm auto;margin:0}*{box-sizing:border-box}body{width:44mm;margin:0;padding:2mm;font:12px Arial}.right{text-align:right}.line{border-top:1px dashed;margin:8px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}td{padding:3px 0;overflow-wrap:break-word;word-wrap:break-word}.total{font-weight:bold;font-size:15px}</style><div style="text-align:center"><b>${escapeHtml(state.settings.shopName)}</b><br>ใบเสร็จรับเงิน<br>${escapeHtml(bill.number)}</div><div class="line"></div><table><tr><td>โต๊ะ</td><td class="right">${escapeHtml(bill.tableName)}</td></tr><tr><td>เริ่มเล่น</td><td class="right">${start}</td></tr><tr><td>หยุดเล่น</td><td class="right">${end}</td></tr><tr><td>เวลาเล่นรวม</td><td class="right">${played}</td></tr></table><div class="line"></div><table><tr><td colspan="2"><b>ค่าโต๊ะ</b></td></tr><tr><td>ค่าบริการโต๊ะ</td><td class="right">${money(bill.playAmount)}</td></tr>${productRows}</table><div class="line"></div><table class="total"><tr><td>รวมทั้งสิ้น</td><td class="right">${money(bill.total)}</td></tr></table><div id="receiptExtensionPoint"></div>`);popup.document.close();setTimeout(()=>{popup.focus();popup.print();},0);};

// Sprint 9B rewards: the selected discount is only spent when payment is confirmed.
function normalizedRewardPayload(preview){const raw=$("#redeemedPoints")?.value, points=raw===undefined||raw===null||raw===""?0:Number(raw);return {memberId:preview.memberId||null,redeemedPoints:Number.isInteger(points)&&points>=0?points:0};}
function rewardPanel(preview){if(preview.saleSource==="WALK_IN"||!preview.memberId||!["OWNER","MANAGER","CASHIER"].includes(state.user.role))return "";return `<div class="card" id="rewardPanel"><h3>Member Rewards</h3><p id="rewardBalance" class="muted">กำลังโหลดสิทธิ์ใช้แต้ม…</p><label>ใช้แต้ม</label><input id="redeemedPoints" type="number" min="0" step="1" value="0"><div class="actions"><button type="button" id="rewardUseMax">ใช้สูงสุด</button><button type="button" id="rewardPreview">คำนวณส่วนลด</button></div><p id="rewardResult" class="muted"></p></div>`;}
async function bindRewardPanel(preview){const input=$("#redeemedPoints");if(!input)return;const request=async points=>api("/api/rewards/preview",{method:"POST",body:JSON.stringify({memberId:preview.memberId,totalSatang:preview.totalSatang||preview.breakdown?.totalSatang,total:preview.total||preview.breakdown?.total,saleSource:preview.saleSource||"TABLE",points})});try{const initial=await request(0);$("#rewardBalance").textContent=`แต้มคงเหลือ ${initial.memberBalance} · ใช้ได้สูงสุด ${initial.maximumPoints} แต้ม`;const show=async points=>{const result=await request(points);$("#rewardResult").textContent=`ส่วนลด ${money(result.discount)} · ยอดสุทธิ ${money(result.netTotal)}`;return result;};$("#rewardUseMax").onclick=async()=>{try{const r=await initial;input.value=r.maximumPoints;await show(r.maximumPoints);}catch(e){notify(e.message,true);}};$("#rewardPreview").onclick=async()=>{try{await show(input.value);}catch(e){notify(e.message,true);}};}catch(error){$("#rewardBalance").textContent=error.message;}}
checkoutDialog=async function(id){const table=state.tables.find(item=>String(item.id)===String(id));if(!table?.runtimeSessionId)return notify("ไม่พบ Session ที่พร้อมคิดเงิน",true);try{const data=await api(`/api/table-sessions/${table.runtimeSessionId}/billing-preview`),preview=data.preview,b=preview.breakdown,interval=(state.settings.loyalty?.tablePointIntervalMinutes||60)*60,estimated=Math.floor(Number(preview.playDurationSeconds||0)/interval)*(state.settings.loyalty?.tablePointsPerHour||5);openModal(`<h3>ตัวอย่างบิลรวม — ${escapeHtml(table.name)}</h3><p>ค่าโต๊ะ: <b>${money(b.tableCharge)}</b><br>อาหาร/เครื่องดื่ม: <b>${money(b.products)}</b><br>เวลาเล่น: <b>${duration(preview.playDurationSeconds||0)}</b><br>แต้มโดยประมาณหลังชำระ: <b>${preview.memberId?estimated:0} แต้ม</b></p><div class="total">รวม ${money(b.total)}</div>${rewardPanel(preview)}<label>วิธีชำระเงิน</label><select id="combinedPaymentMethod"><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="qr">QR Payment</option></select><div class="actions"><button class="outline" id="cancelCombinedPreview">กลับ</button><button class="success" id="confirmCombinedBill">ยืนยันสร้างบิล</button></div>`);await bindRewardPanel(preview);$("#cancelCombinedPreview").onclick=closeModal;$("#confirmCombinedBill").onclick=async()=>{const button=$("#confirmCombinedBill");button.disabled=true;try{const created=await api(`/api/table-sessions/${table.runtimeSessionId}/create-bill`,{method:"POST",body:JSON.stringify({paymentMethod:$("#combinedPaymentMethod").value,...normalizedRewardPayload(preview)})});closeModal();await refresh();openPaymentConfirmation(created.bill,created.payment);}catch(e){console.error("Combined bill creation failed",e);notify(e.message,true);button.disabled=false;}};}catch(e){notify(e.message,true);}};
walkInCheckout=async function(orderId){try{const preview=await api(`/api/pos-orders/${orderId}/billing-preview`);openModal(`<h3>ตัวอย่างบิลขายหน้าร้าน</h3><p>เลขรายการ: <b>${escapeHtml(preview.orderNumber)}</b></p><div class="total">รวม ${money(preview.total)}</div>${rewardPanel(preview)}<label>วิธีชำระเงิน</label><select id="walkInPaymentMethod"><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="qr">QR Payment</option></select><div class="actions"><button class="outline" id="cancelWalkIn">กลับ</button><button class="success" id="createWalkInBill">ยืนยันสร้างบิล</button></div>`);await bindRewardPanel(preview);$("#cancelWalkIn").onclick=closeModal;$("#createWalkInBill").onclick=async()=>{const button=$("#createWalkInBill");button.disabled=true;try{const created=await api(`/api/pos-orders/${orderId}/create-bill`,{method:"POST",body:JSON.stringify({paymentMethod:$("#walkInPaymentMethod").value,...normalizedRewardPayload(preview)})});closeModal();await refresh();openWalkInPaymentConfirmation(created.bill,created.payment,orderId);}catch(e){console.error("Walk-in bill creation failed",e);notify(e.message,true);button.disabled=false;}};}catch(e){notify(e.message,true);}};

const settingsRewards9b=settings;settings=function(){const base=settingsRewards9b();if(state.user.role!=="OWNER"||settingsTabView!=="general")return base;const r=state.settings.rewards||{};return base+`<div class="card form" style="margin-top:18px"><h3>Reward Settings</h3><form id="rewardSettingsForm"><label>มูลค่า 1 แต้ม (บาท)</label><input name="rewardPointValue" type="number" min="0.01" step="0.01" value="${r.rewardPointValue??1}"><label>แต้มขั้นต่ำที่ใช้ได้</label><input name="rewardMinimumPoints" type="number" min="1" step="1" value="${r.rewardMinimumPoints??100}"><label class="checkbox-line"><input name="allowPartialRedeem" type="checkbox" ${r.allowPartialRedeem!==false?"checked":""}> อนุญาตใช้แต้มบางส่วน</label><label class="checkbox-line"><input name="allowRedeemTable" type="checkbox" ${r.allowRedeemTable!==false?"checked":""}> ใช้กับบิลโต๊ะ</label><small class="muted">ใช้กับ Walk-in ปิดถาวร — ไม่มีค่าโต๊ะให้หักส่วนลด</small><button>บันทึก Reward Settings</button></form></div>`;};
// อัตราการให้แต้ม + วันหมดอายุแต้ม — was previously only settable via API/data file directly.
const settingsLoyalty9f=settings;settings=function(){const base=settingsLoyalty9f();if(state.user.role!=="OWNER"||settingsTabView!=="general")return base;const l=state.settings.loyalty||{};return base+`<div class="card form" style="margin-top:18px"><h3>อัตราการให้แต้มสมาชิก</h3><form id="loyaltySettingsForm"><label>แต้มที่ได้รับต่อรอบ</label><input name="tablePointsPerHour" type="number" min="0" step="1" value="${l.tablePointsPerHour??5}"><label>ระยะเวลาต่อรอบ (นาที)</label><input name="tablePointIntervalMinutes" type="number" min="1" step="1" value="${l.tablePointIntervalMinutes??60}"><small class="muted">เช่น ค่าเริ่มต้น 5 แต้มทุก 60 นาที = เล่นครบชั่วโมงได้ 5 แต้ม · ได้เฉพาะรอบที่ครบเท่านั้น เศษไม่ได้แต้ม<br>นี่คือค่าเริ่มต้นของทั้งร้าน — ถ้าอยากให้แต้มไม่เท่ากันตามราคา (ซ้อมเดี่ยว / Happy Hour / ปกติ) ให้ตั้งแยกในแต่ละเรตที่ ตั้งค่า → โปรไฟล์ราคา</small><label>แต้มหมดอายุภายใน (เดือน)</label><input name="pointExpiryMonths" type="number" min="0" step="1" value="${l.pointExpiryMonths??0}"><small class="muted">ใส่ 0 = ไม่มีวันหมดอายุ (ค่าเริ่มต้น) — แต้มแต่ละก้อนหมดอายุนับจากวันที่ได้รับ ไม่กระทบแต้มที่ได้รับไปแล้วถ้าเปลี่ยนค่านี้ทีหลัง</small><button>บันทึกอัตราแต้ม</button></form></div>`;};
const dashboardRewards9b=dashboard;dashboard=function(){const base=dashboardRewards9b();if(!["OWNER","MANAGER"].includes(state.user.role))return base;const today=new Date().toISOString().slice(0,10),bills=(state.bills||[]).filter(b=>b.status==="paid"&&String(b.paidAt||b.createdAt).slice(0,10)===today);return base+`<div class="grid" style="margin-top:18px"><div class="card"><div class="muted">แต้มที่ใช้วันนี้</div><div class="stat">${bills.reduce((s,b)=>s+Number(b.redeemedPoints||0),0)}</div></div><div class="card"><div class="muted">ส่วนลดจากแต้มวันนี้</div><div class="stat">${money(bills.reduce((s,b)=>s+Number(b.redeemValue||0),0))}</div></div></div>`;};
const reportsRewards9b=reports;reports=function(){const base=reportsRewards9b();if(!analytics||!["OWNER","MANAGER"].includes(state.user.role))return base;const rows=(analytics.topRedeemers||[]).map(x=>`<li>${escapeHtml(x.memberCode||"-")} ${escapeHtml(x.name||"-")} — ${x.points} แต้ม</li>`).join("")||'<li class="muted">ไม่มีข้อมูล</li>';return base+`<div class="grid" style="margin-top:18px"><div class="card"><div class="muted">แต้มที่ใช้ / ส่วนลด</div><div class="stat">${analytics.redeemedPoints||0} / ${money(analytics.rewardDiscount||0)}</div></div><div class="card"><div class="muted">แต้มหมดอายุ</div><div class="stat">${analytics.pointsExpired||0}</div></div><div class="card"><div class="muted">แต้มคงค้างทั้งหมด</div><div class="stat">${analytics.outstandingPoints||0}</div></div><div class="card"><h3>Top Redeemers</h3><ol>${rows}</ol></div></div>`;};
const bindRewards9b=bind;bind=function(){bindRewards9b();const form=$("#rewardSettingsForm");if(form)form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector("button"),d=Object.fromEntries(new FormData(form));button.disabled=true;d.rewardPointValue=Number(d.rewardPointValue);d.rewardMinimumPoints=Number(d.rewardMinimumPoints);["allowPartialRedeem","allowRedeemTable"].forEach(k=>d[k]=form.elements[k].checked);try{await api("/api/settings",{method:"PUT",body:JSON.stringify({rewards:d})});await refresh();notify("บันทึก Reward Settings แล้ว");}catch(e){notify(e.message,true);button.disabled=false;}};
  const loyaltyForm=$("#loyaltySettingsForm");if(loyaltyForm)loyaltyForm.onsubmit=async event=>{event.preventDefault();const button=loyaltyForm.querySelector("button"),d=Object.fromEntries(new FormData(loyaltyForm));button.disabled=true;d.tablePointsPerHour=Number(d.tablePointsPerHour);d.tablePointIntervalMinutes=Number(d.tablePointIntervalMinutes);d.pointExpiryMonths=Number(d.pointExpiryMonths);try{await api("/api/settings",{method:"PUT",body:JSON.stringify({loyalty:d})});await refresh();notify("บันทึกอัตราแต้มแล้ว");}catch(e){notify(e.message,true);button.disabled=false;}};
};

// Sprint 10A: reservation credit remains isolated from billing and revenue.
function reservationCardsHtml(){
  const canManage=["OWNER","MANAGER","CASHIER"].includes(state.user.role),canAdjust=["OWNER","MANAGER"].includes(state.user.role),deposits=state.reservationDeposits||[];
  return (state.reservations||[]).map(item=>{const deposit=deposits.find(x=>x.reservationId===item.id),table=state.tables.find(x=>String(x.id)===String(item.assignedTableId));return `<div class="card"><h3>${escapeHtml(item.reservationNumber)}</h3><p><b>${escapeHtml(item.customerName)}</b><br>${escapeHtml(item.phone)}<br>${new Date(item.reservedAt).toLocaleString("th-TH")}<br>มัดจำ: ${money((deposit?.amountSatang||0)/100)} (${escapeHtml(deposit?.status||"-")})<br>โต๊ะ: ${escapeHtml(table?.name||"-")}</p><span class="badge">${escapeHtml(item.status)}</span><div class="actions">${canManage&&item.status==="READY"?`<button class="success" data-res-checkin="${item.id}">CHECK-IN</button>`:""}${canManage&&["BOOKED","WAITING_TABLE","READY"].includes(item.status)?`<button class="danger" data-res-cancel="${item.id}">ยกเลิก</button>`:""}${canAdjust&&deposit?.status==="AVAILABLE"?`<button class="outline" data-deposit-action="refund" data-deposit-id="${deposit.id}">คืนมัดจำ</button><button class="outline" data-deposit-action="void" data-deposit-id="${deposit.id}">Void</button>`:""}</div></div>`;}).join("")||'<div class="card muted">ยังไม่มีรายการจอง</div>';
}
function reservations(){
  const canManage=["OWNER","MANAGER","CASHIER"].includes(state.user.role),canAdjust=["OWNER","MANAGER"].includes(state.user.role),config=state.settings.reservation||{},deposits=state.reservationDeposits||[];
  return `${canManage?`<div class="card form"><h3>สร้างการจองทางโทรศัพท์</h3><form id="reservationForm"><div class="grid"><div><label>ชื่อลูกค้า *</label><input name="customerName" required></div><div><label>โทรศัพท์ *</label><input name="phone" required></div><div><label>วันที่ *</label><input name="reservationDate" type="date" required></div><div><label>เวลา *</label>${reservationTimeFieldHtml()}</div><div><label>มัดจำ (บาท) *</label><input name="depositAmount" type="number" min="${config.minimumDepositAmount||0}" value="${config.defaultDepositAmount||100}" required></div><div><label>วิธีชำระ *</label><select name="paymentMethod" required><option value="">เลือก</option><option value="cash">เงินสด</option><option value="transfer">โอน</option><option value="qr">QR</option></select></div></div><label>เลขอ้างอิง</label><input name="paymentReference"><label>หมายเหตุ</label><textarea name="remark"></textarea><label class="checkbox-line"><input name="paymentConfirmed" type="checkbox" required> ยืนยันว่าได้รับเงินมัดจำแล้ว</label><button>สร้างการจองและใบรับมัดจำ</button></form></div>`:""}<h3 style="margin-top:20px">รายการจองและคิว</h3><div id="reservationLiveContent" class="grid">${reservationCardsHtml()}</div>`;
}
const renderReservations10=render;render=function(){if(page!=="reservations")return renderReservations10();if(!state)return;$("#title").textContent="การจอง";$("#clock").textContent=new Date().toLocaleString("th-TH");$("#currentUser").textContent=`${state.user.displayName} (${state.user.role})`;const preserveExistingForm=reservationFormDirty||Boolean($("#reservationForm"));if(preserveExistingForm&&window.ReservationRefresh?.patchReservationLiveContent(document,reservationCardsHtml())){bind();return;}$("#app").innerHTML=reservations();reservationFormDirty=false;bind();};
const dashboardReservations10=dashboard;dashboard=function(){const base=dashboardReservations10(),d=state.reservationDashboard||{};return base+`<h3 style="margin-top:25px">Smart Reservation</h3><div class="grid"><div class="card"><div class="muted">จองวันนี้</div><div class="stat">${d.todayReservations||0}</div></div><div class="card"><div class="muted">มัดจำรับวันนี้</div><div class="stat">${money((d.todayDepositReceivedSatang||0)/100)}</div></div><div class="card"><div class="muted">มัดจำคงค้าง</div><div class="stat">${money((d.outstandingDepositSatang||0)/100)}</div></div><div class="card"><div class="muted">คืนวันนี้</div><div class="stat">${money((d.todayRefundSatang||0)/100)}</div></div><div class="card"><div class="muted">No Show วันนี้</div><div class="stat">${d.todayNoShow||0}</div></div><div class="card"><div class="muted">คิวรอโต๊ะ</div><div class="stat">${d.waitingQueue||0}</div></div><div class="card"><div class="muted">พร้อม Check-in</div><div class="stat">${d.readyToCheckIn||0}</div></div></div>`;};
const reportsReservations10=reports;reports=function(){const base=reportsReservations10();if(!["OWNER","MANAGER"].includes(state.user.role))return base;const reservations10=state.reservations||[],deposits10=state.reservationDeposits||[],rows10=list=>list.map(x=>`<tr><td>${escapeHtml(x.reservationNumber||x.receiptNumber||x.id)}</td><td>${escapeHtml(x.customerName||x.paymentMethod||"-")}</td><td>${escapeHtml(x.status)}</td></tr>`).join("")||'<tr><td colspan="3" class="muted">ไม่มีข้อมูล</td></tr>';return base+`<h3 style="margin-top:25px">Reservation Reports</h3><div class="grid"><div class="card"><h3>Reservation Report</h3><table><tr><th>เลขที่</th><th>ลูกค้า</th><th>สถานะ</th></tr>${rows10(reservations10)}</table></div><div class="card"><h3>Deposit Report</h3><table><tr><th>ใบรับ</th><th>วิธีชำระ</th><th>สถานะ</th></tr>${rows10(deposits10)}</table></div><div class="card"><h3>Outstanding Deposit</h3><div class="stat">${money(deposits10.filter(x=>x.status==="AVAILABLE").reduce((s,x)=>s+x.amountSatang,0)/100)}</div></div><div class="card"><h3>Refund / No Show / Queue</h3><p>คืนมัดจำ: ${deposits10.filter(x=>x.status==="REFUNDED").length}<br>No Show: ${reservations10.filter(x=>x.status==="NO_SHOW").length}<br>รอคิว: ${reservations10.filter(x=>x.status==="WAITING_TABLE").length}</p></div></div>`;};
const settingsReservations10=settings;settings=function(){const base=settingsReservations10();if(state.user.role!=="OWNER"||settingsTabView!=="general")return base;const r=state.settings.reservation||{};return base+`<div class="card form" style="margin-top:18px"><h3>Reservation Settings</h3><form id="reservationSettingsForm"><label>มัดจำเริ่มต้น</label><input name="defaultDepositAmount" type="number" min="0" value="${r.defaultDepositAmount}"><label>มัดจำขั้นต่ำ</label><input name="minimumDepositAmount" type="number" min="0" value="${r.minimumDepositAmount}"><label>เวลาผ่อนผัน Check-in (นาที)</label><input name="checkInGraceMinutes" type="number" min="1" value="${r.checkInGraceMinutes}">${["depositRequired","autoAssignTable","autoLightOn","allowLightBeforeCheckIn"].map(k=>`<label class="checkbox-line"><input name="${k}" type="checkbox" ${r[k]?"checked":""}> ${k}</label>`).join("")}<button>บันทึก Reservation Settings</button></form></div>`;};
const bindReservations10=bind;bind=function(){bindReservations10();const form=$("#reservationForm");if(form)form.onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(form));d.amountSatang=Math.round(Number(d.depositAmount)*100);d.paymentConfirmed=form.elements.paymentConfirmed.checked;delete d.depositAmount;try{await api("/api/reservations",{method:"POST",body:JSON.stringify(d)});form.reset();reservationFormDirty=false;await refresh();notify("สร้างการจองแล้ว");}catch(x){notify(x.message,true);}};document.querySelectorAll("[data-res-checkin]").forEach(b=>b.onclick=async()=>{try{await api(`/api/reservations/${b.dataset.resCheckin}/check-in`,{method:"PATCH",body:"{}"});await refresh();notify("Check-in แล้ว");}catch(x){notify(x.message,true);}});document.querySelectorAll("[data-res-cancel]").forEach(b=>b.onclick=async()=>{if(!confirm("ยืนยันยกเลิกการจอง? มัดจำจะยังคง AVAILABLE"))return;try{await api(`/api/reservations/${b.dataset.resCancel}/cancel`,{method:"PATCH",body:"{}"});await refresh();notify("ยกเลิกการจองแล้ว");}catch(x){notify(x.message,true);}});document.querySelectorAll("[data-deposit-action]").forEach(b=>b.onclick=async()=>{const reason=prompt("ระบุเหตุผล (จำเป็น)");if(!reason?.trim())return;try{await api(`/api/reservation-deposits/${b.dataset.depositId}/${b.dataset.depositAction}`,{method:"PATCH",body:JSON.stringify({reason})});await refresh();notify("อัปเดตมัดจำแล้ว");}catch(x){notify(x.message,true);}});const sf=$("#reservationSettingsForm");if(sf)sf.onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(sf));["defaultDepositAmount","minimumDepositAmount","checkInGraceMinutes"].forEach(k=>d[k]=Number(d[k]));["depositRequired","autoAssignTable","autoLightOn","allowLightBeforeCheckIn"].forEach(k=>d[k]=sf.elements[k].checked);try{await api("/api/settings",{method:"PUT",body:JSON.stringify({reservation:d})});await refresh();notify("บันทึก Reservation Settings แล้ว");}catch(x){notify(x.message,true);}};};

// Sprint 10B: deposit settlement presentation; gross revenue remains bill.total.
const printBillSettlement10b=printBill;printBill=function(id){const bill=state.bills.find(x=>x.id===id);if(!bill?.depositId)return printBillSettlement10b(id);const originalOpen=window.open;window.open=function(...args){const popup=originalOpen.apply(window,args);if(!popup)return popup;const originalWrite=popup.document.write.bind(popup.document);popup.document.write=html=>{const settlement=`<div class="line"></div><table><tr><td>ยอดบิลก่อนมัดจำ</td><td class="right">${money((bill.grossTotalSatang||bill.totalSatang)/100)}</td></tr><tr><td>มัดจำการจอง</td><td class="right">-${money((bill.depositAppliedSatang||0)/100)}</td></tr><tr class="total"><td>ยอดรับชำระคงเหลือ</td><td class="right">${money((bill.remainingPaymentSatang||0)/100)}</td></tr><tr><td>วิธีชำระ</td><td class="right">${escapeHtml(bill.paymentMethod||"-")}</td></tr><tr><td>ยอดรวมบิล</td><td class="right">${money((bill.grossTotalSatang||bill.totalSatang)/100)}</td></tr></table>`;originalWrite(String(html).replace('<div id="receiptExtensionPoint"></div>',`${settlement}<div id="receiptExtensionPoint"></div>`));};return popup;};try{return printBillSettlement10b(id);}finally{window.open=originalOpen;}};
const dashboardSettlement10b=dashboard;dashboard=function(){const base=dashboardSettlement10b(),d=state.reservationDashboard||{};return base+`<div class="grid" style="margin-top:18px"><div class="card"><div class="muted">มัดจำตัดยอดวันนี้</div><div class="stat">${money((d.todayDepositSettledSatang||0)/100)}</div></div><div class="card"><div class="muted">มัดจำพร้อมใช้</div><div class="stat">${money((d.availableDepositSatang||0)/100)}</div></div><div class="card"><div class="muted">มัดจำคงค้างรวม Locked</div><div class="stat">${money((d.outstandingDepositSatang||0)/100)}</div></div></div>`;};
const reportsSettlement10b=reports;reports=function(){const base=reportsSettlement10b();if(!["OWNER","MANAGER"].includes(state.user.role))return base;const settled=(state.reservationDeposits||[]).filter(x=>x.status==="SETTLED"),reservations10b=state.reservations||[];return base+`<div class="card" style="margin-top:18px"><h3>Reservation Settlement Report</h3><table><tr><th>Reservation</th><th>Deposit Receipt</th><th>Bill</th><th>Deposit Applied</th><th>Settlement</th><th>Cashier</th></tr>${settled.map(x=>{const r=reservations10b.find(y=>y.id===x.reservationId);return `<tr><td>${escapeHtml(r?.reservationNumber||"-")}</td><td>${escapeHtml(x.receiptNumber||"-")}</td><td>${escapeHtml(x.settledBillNumber||"-")}</td><td>${money((x.settledAmountSatang||0)/100)}</td><td>${x.settledAt?new Date(x.settledAt).toLocaleString("th-TH"):"-"}</td><td>${escapeHtml(x.settledBy||"-")}</td></tr>`;}).join("")||'<tr><td colspan="6" class="muted">ไม่มีรายการ Settlement</td></tr>'}</table></div>`;};
const settingsSettlement10b=settings;settings=function(){const html=settingsSettlement10b();if(state.user.role!=="OWNER")return html;const r=state.settings.reservation||{},marker="<button>บันทึก Reservation Settings</button>";return html.replace(marker,`<label class="checkbox-line"><input name="autoApplyDeposit" type="checkbox" ${r.autoApplyDeposit!==false?"checked":""}> หักมัดจำอัตโนมัติเมื่อ Checkout</label><label class="checkbox-line"><input name="allowManualDepositRemoval" type="checkbox" ${r.allowManualDepositRemoval?"checked":""}> อนุญาตนำมัดจำออกด้วยตนเอง</label>${marker}`);};
const bindSettlement10b=bind;bind=function(){bindSettlement10b();const sf=$("#reservationSettingsForm");if(sf){const previous=sf.onsubmit;sf.onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(sf));["defaultDepositAmount","minimumDepositAmount","checkInGraceMinutes"].forEach(k=>d[k]=Number(d[k]));["depositRequired","autoAssignTable","autoLightOn","allowLightBeforeCheckIn","autoApplyDeposit","allowManualDepositRemoval"].forEach(k=>d[k]=sf.elements[k].checked);try{await api("/api/settings",{method:"PUT",body:JSON.stringify({reservation:d})});await refresh();notify("บันทึก Reservation Settings แล้ว");}catch(x){notify(x.message,true);}};}};
checkoutDialog=async function(id){const table=state.tables.find(x=>String(x.id)===String(id));if(!table?.runtimeSessionId)return notify("ไม่พบ Session ที่พร้อมคิดเงิน",true);try{const {preview}=await api(`/api/table-sessions/${table.runtimeSessionId}/billing-preview`),b=preview.breakdown,d=preview.deposit||{},interval=(state.settings.loyalty?.tablePointIntervalMinutes||60)*60,estimated=Math.floor(Number(preview.playDurationSeconds||0)/interval)*(state.settings.loyalty?.tablePointsPerHour||5);openModal(`<h3>ตัวอย่างบิลรวม — ${escapeHtml(table.name)}</h3><p>ค่าโต๊ะ: <b>${money(b.tableCharge)}</b><br>อาหาร/เครื่องดื่ม: <b>${money(b.products)}</b><br>มัดจำการจอง: <b>-${money((d.depositAppliedSatang||0)/100)}</b><br>เวลาเล่น: <b>${duration(preview.playDurationSeconds||0)}</b><br>แต้มโดยประมาณ: <b>${preview.memberId?estimated:0} แต้ม</b></p><div class="total">ยอดรับชำระ ${money((d.remainingPaymentSatang??b.totalSatang)/100)}</div>${rewardPanel(preview)}<label>วิธีชำระเงิน</label><select id="combinedPaymentMethod"><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="qr">QR Payment</option></select><div class="actions"><button class="outline" id="cancelCombinedPreview">กลับ</button><button class="success" id="confirmCombinedBill">ยืนยันสร้างบิล</button></div>`);await bindRewardPanel(preview);$("#cancelCombinedPreview").onclick=closeModal;$("#confirmCombinedBill").onclick=async()=>{const button=$("#confirmCombinedBill");button.disabled=true;try{const created=await api(`/api/table-sessions/${table.runtimeSessionId}/create-bill`,{method:"POST",body:JSON.stringify({paymentMethod:$("#combinedPaymentMethod").value,...normalizedRewardPayload(preview)})});closeModal();await refresh();openPaymentConfirmation(created.bill,created.payment);}catch(e){notify(e.message,true);button.disabled=false;}};}catch(e){notify(e.message,true);}};
const printBillRewards9b=printBill;printBill=function(id){const bill=state.bills.find(item=>item.id===id);if(!bill)return;const open=window.open;window.open=function(...args){const popup=open.apply(window,args);if(!popup)return popup;const write=popup.document.write.bind(popup.document);popup.document.write=html=>{const rewards=bill.memberId?`<div class="line"></div><table><tr><td colspan="2"><b>สมาชิก: ${escapeHtml(bill.memberName||bill.memberCode||"-")}</b></td></tr><tr><td>ใช้แต้ม</td><td class="right">${Number(bill.redeemedPoints||0)} แต้ม</td></tr><tr><td>ส่วนลดจากแต้ม</td><td class="right">${money(bill.redeemValue||0)}</td></tr><tr><td>แต้มที่ได้รับ</td><td class="right">${Number(bill.pointsEarned||0)} แต้ม</td></tr><tr><td>แต้มคงเหลือ</td><td class="right">${Number(bill.pointsBalance||bill.memberBalanceAfterRedeem||0)} แต้ม</td></tr></table>`:"";write(String(html).replace('<div id="receiptExtensionPoint"></div>',`${rewards}<div id="receiptExtensionPoint"></div>`));};return popup;};try{return printBillRewards9b(id);}finally{window.open=open;}};

// Split payment: pay one bill with cash + transfer (or any mix of methods) together in one
// checkout, instead of forcing the whole amount onto a single method. Shared between the table
// checkout and walk-in checkout dialogs. See PaymentService#createSplitPayments.
const SPLIT_METHODS9g=[["cash","เงินสด"],["transfer","โอนเงิน"]];
function paymentPanelHtml(totalSatang){
  const totalBaht=(totalSatang/100).toFixed(2);
  return `<div class="payment-panel"><label class="checkbox-line"><input type="checkbox" id="splitPaymentToggle"> แบ่งชำระหลายวิธี (เช่น เงินสด + โอนเงิน)</label>
    <div id="singlePaymentFields"><label>วิธีชำระเงิน</label><select id="paymentMethodSingle"><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="qr">QR Payment</option></select></div>
    <div id="splitPaymentFields" style="display:none" data-total-baht="${totalBaht}">${SPLIT_METHODS9g.map(([value,label])=>`<label>${label} (บาท)</label><input type="number" min="0" step="0.01" class="split-amount" data-split-method="${value}" value="0">`).join("")}<p id="splitPaymentStatus" class="muted"></p></div>
  </div>`;
}
function updateSplitPaymentStatus(){
  const wrap=$("#splitPaymentFields");if(!wrap)return;
  const totalBaht=Number(wrap.dataset.totalBaht||0);
  const sum=[...document.querySelectorAll(".split-amount")].reduce((s,el)=>s+(Number(el.value)||0),0);
  const diff=Number((totalBaht-sum).toFixed(2));
  const status=$("#splitPaymentStatus");if(!status)return;
  if(diff===0)status.innerHTML=`<span class="status-active">ยอดครบพอดี ✓</span>`;
  else if(diff>0)status.textContent=`ขาดอีก ${money(diff)}`;
  else status.innerHTML=`<span class="status-disabled">เกินยอด ${money(Math.abs(diff))}</span>`;
}
function bindPaymentPanel(){
  const toggle=$("#splitPaymentToggle"),single=$("#singlePaymentFields"),split=$("#splitPaymentFields");
  if(!toggle)return;
  toggle.onchange=()=>{
    const isSplit=toggle.checked;
    single.style.display=isSplit?"none":"";
    split.style.display=isSplit?"":"none";
    if(isSplit){
      // Auto-default to an even split across the two methods — the cashier just adjusts from there.
      const totalBaht=Number(split.dataset.totalBaht||0),half=Number((totalBaht/2).toFixed(2));
      const inputs=[...document.querySelectorAll(".split-amount")];
      if(inputs[0])inputs[0].value=half;
      if(inputs[1])inputs[1].value=Number((totalBaht-half).toFixed(2));
      updateSplitPaymentStatus();
    }
  };
  document.querySelectorAll(".split-amount").forEach(el=>el.oninput=updateSplitPaymentStatus);
}
// freshDueSatang (optional): the table charge keeps accruing per second, so a few seconds spent
// filling in the split fields can leave the cashier's entered amounts a satang or two short of what
// the server will actually charge by submit time. When given the just-refetched authoritative due
// amount, absorb that drift into the LAST leg — the cashier's entered proportions are respected,
// only the tiny remainder shifts — instead of the split being flakily rejected as a "mismatch".
function paymentPanelPayload(freshDueSatang){
  const toggle=$("#splitPaymentToggle");
  if(!toggle?.checked)return {paymentMethod:$("#paymentMethodSingle").value};
  const entries=[...document.querySelectorAll(".split-amount")].filter(el=>Number(el.value)>0).map(el=>({method:el.dataset.splitMethod,amountSatang:Math.round(Number(el.value)*100)}));
  if(entries.length<2){notify("กรุณาระบุยอดอย่างน้อย 2 วิธีชำระ",true);throw new Error("SPLIT_PAYMENT_TOO_FEW");}
  if(Number.isInteger(freshDueSatang)){const enteredSum=entries.reduce((sum,entry)=>sum+entry.amountSatang,0);entries[entries.length-1].amountSatang+=freshDueSatang-enteredSum;}
  if(entries.some(entry=>entry.amountSatang<=0)){notify("ยอดชำระต้องมากกว่าศูนย์ทุกวิธี",true);throw new Error("INVALID_SPLIT_AMOUNT");}
  return {paymentMethod:entries[0].method,splitPayments:entries.map(entry=>({method:entry.method,amount:Number((entry.amountSatang/100).toFixed(2))}))};
}
walkInCheckout=async function(orderId){try{const preview=await api(`/api/pos-orders/${orderId}/billing-preview`);openModal(`<h3>ตัวอย่างบิลขายหน้าร้าน</h3><p>เลขรายการ: <b>${escapeHtml(preview.orderNumber)}</b></p><div class="total">รวม ${money(preview.total)}</div>${rewardPanel(preview)}${paymentPanelHtml(preview.totalSatang)}<div class="actions"><button class="outline" id="cancelWalkIn">กลับ</button><button class="success" id="createWalkInBill">ยืนยันสร้างบิล</button></div>`);await bindRewardPanel(preview);bindPaymentPanel();$("#cancelWalkIn").onclick=closeModal;$("#createWalkInBill").onclick=async()=>{const button=$("#createWalkInBill");button.disabled=true;try{const created=await api(`/api/pos-orders/${orderId}/create-bill`,{method:"POST",body:JSON.stringify({...paymentPanelPayload(),...normalizedRewardPayload(preview)})});closeModal();await refresh();openWalkInPaymentConfirmation(created.bill,created.payments||[created.payment],orderId);}catch(e){notify(e.message,true);button.disabled=false;}};}catch(e){notify(e.message,true);}};

// Receipt: show a per-method breakdown when the bill was paid with a split (bill.paymentMethod
// is "mixed"), sourced from the actual confirmed payment records for the bill.
const printBillSplit9g=printBill;printBill=function(id){const bill=state.bills.find(item=>item.id===id);if(!bill||bill.paymentMethod!=="mixed")return printBillSplit9g(id);const payments=(state.payments||[]).filter(p=>p.billId===id&&p.status==="paid");if(payments.length<2)return printBillSplit9g(id);const open=window.open;window.open=function(...args){const popup=open.apply(window,args);if(!popup)return popup;const write=popup.document.write.bind(popup.document);popup.document.write=html=>{const rows=payments.map(p=>`<tr><td>${escapeHtml(PAYMENT_METHOD_LABELS9g[p.method]||p.method)}</td><td class="right">${money(p.amount)}</td></tr>`).join("");const breakdown=`<div class="line"></div><table><tr><td colspan="2"><b>แบ่งชำระ</b></td></tr>${rows}</table>`;write(String(html).replace('<div id="receiptExtensionPoint"></div>',`${breakdown}<div id="receiptExtensionPoint"></div>`));};return popup;};try{return printBillSplit9g(id);}finally{window.open=open;}};
const bindReservationFormPreservation=bind;bind=function(){bindReservationFormPreservation();const form=$("#reservationForm");if(form){form.oninput=()=>{reservationFormDirty=true;};form.onchange=()=>{reservationFormDirty=true;};}};

// Manual "ส่วนลด" button on table checkout — comes out of the table charge only (never
// products), same rule as member point redemption. Server caps an over-large amount at the raw
// table charge rather than rejecting it; only a negative amount is rejected. Re-fetches the
// billing preview (with ?discountAmount=) as the cashier types so tableCharge/total/reward cap
// all stay in sync, instead of computing it client-side and risking drift from the server's rule.
function pointsEstimateHint(preview){
  const lines=preview?.pointsEstimate?.breakdown||[];
  if(lines.length<2)return "";
  const parts=lines.map(line=>`${line.rateSatang!=null?money(line.rateSatang/100)+"/ชม.":"เรตปกติ"}${line.ruleName?" ("+escapeHtml(line.ruleName)+")":""} ${line.intervals} รอบ × ${line.pointsPerInterval} = ${line.points}`);
  return `<br><small class="muted">${parts.join(" · ")}</small>`;
}
async function fetchCombinedPreview(sessionId,discountAmount){const query=discountAmount?`?discountAmount=${encodeURIComponent(discountAmount)}`:"";return (await api(`/api/table-sessions/${sessionId}/billing-preview${query}`)).preview;}
// Merges two independently-built pieces of this same dialog: the discount input (live-recompute via
// fetchCombinedPreview with ?discountAmount=, targeted DOM patches so the field never loses focus)
// and the split-payment panel (cash+transfer together). The discount input changes the amount due,
// so its live-recompute handler also refreshes the split panel's total/status to match.
// The ส่วนลด field takes either baht or a percent of the table charge (the only part a manual
// discount may come out of — see the server-side cap). The server only ever receives baht, so a
// percent is resolved against the preview's undiscounted tableChargeBeforeDiscount right here.
function checkoutDiscountInput(preview){
  const type=$("#checkoutDiscountType")?.value||"baht",value=Math.max(0,Number($("#checkoutDiscountAmount")?.value)||0);
  if(type!=="percent")return {amount:value,percent:null};
  const percent=Math.min(100,value),base=Number(preview?.breakdown?.tableChargeBeforeDiscount??preview?.breakdown?.tableCharge)||0;
  return {amount:Math.round(base*percent)/100,percent};
}
checkoutDialog=async function(id){
  const table=state.tables.find(x=>String(x.id)===String(id));
  if(!table?.runtimeSessionId)return notify("ไม่พบ Session ที่พร้อมคิดเงิน",true);
  const sessionId=table.runtimeSessionId;
  try{
    let preview=await fetchCombinedPreview(sessionId,0);
    const renderBody=p=>{const b=p.breakdown,d=p.deposit||{},interval=(state.settings.loyalty?.tablePointIntervalMinutes||60)*60,estimated=p.estimatedPoints??Math.floor(Number(p.playDurationSeconds||0)/interval)*(state.settings.loyalty?.tablePointsPerHour||5),dueSatang=d.remainingPaymentSatang??b.totalSatang;
      return `<h3>ตัวอย่างบิลรวม — ${escapeHtml(table.name)}</h3><p>ค่าโต๊ะ: <b id="checkoutTableCharge">${money(b.tableCharge)}</b><br>อาหาร/เครื่องดื่ม: <b>${money(b.products)}</b><br><span id="checkoutDiscountLine" style="${b.discount>0?"":"display:none"}">ส่วนลด: <b id="checkoutDiscountValue">-${money(b.discount)}</b><br></span>มัดจำการจอง: <b>-${money((d.depositAppliedSatang||0)/100)}</b><br>เวลาเล่น: <b>${duration(p.playDurationSeconds||0)}</b>${p.sessionMode==="PRACTICE"?' · <b>ซ้อมเดี่ยว</b>':""}<br>แต้มโดยประมาณ: <b>${p.memberId?estimated:0} แต้ม</b>${p.memberId?pointsEstimateHint(p):""}</p>`
        +`<div class="total" id="checkoutTotal">ยอดรับชำระ ${money(dueSatang/100)}</div>`
        +`<label>ส่วนลดค่าโต๊ะ (ไม่บังคับ)</label><div style="display:flex;gap:8px;align-items:center"><input id="checkoutDiscountAmount" type="number" min="0" step="1" value="${b.discount||0}" style="flex:1"><select id="checkoutDiscountType" style="width:auto"><option value="baht">บาท</option><option value="percent">%</option></select></div><small class="muted" id="checkoutDiscountHint"></small>`
        +`<label>เหตุผลส่วนลด (ไม่บังคับ)</label><input id="checkoutDiscountReason" placeholder="เช่น โปรโมชั่น" value="${escapeHtml($("#checkoutDiscountReason")?.value||"")}">`
        +`${rewardPanel(p)}${paymentPanelHtml(dueSatang)}<div class="actions"><button class="outline" id="cancelCombinedPreview">กลับ</button><button class="success" id="confirmCombinedBill">ยืนยันสร้างบิล</button></div>`;};
    const bindBody=async p=>{
      bindPaymentPanel();
      $("#cancelCombinedPreview").onclick=closeModal;
      const onDiscountChange=async()=>{
        const {amount:value,percent}=checkoutDiscountInput(preview);
        const hint=$("#checkoutDiscountHint");if(hint)hint.textContent=percent!=null?`= ลด ${money(value)} (${percent}% ของค่าโต๊ะ)`:"";
        try{preview=await fetchCombinedPreview(sessionId,value);}catch(error){return notify(error.message,true);}
        // Only the price figures + reward cap refresh — re-rendering the whole modal here would
        // steal focus from the input the cashier is actively typing in (see tickPlayingTables fix).
        const b=preview.breakdown,d=preview.deposit||{},dueSatang=d.remainingPaymentSatang??b.totalSatang;
        $("#checkoutTableCharge").textContent=money(b.tableCharge);
        $("#checkoutTotal").textContent=`ยอดรับชำระ ${money(dueSatang/100)}`;
        const discountLine=$("#checkoutDiscountLine");if(discountLine){discountLine.style.display=b.discount>0?"":"none";$("#checkoutDiscountValue").textContent=`-${money(b.discount)}`;}
        // The discount changes the amount due, so the split panel's notion of "the total" (used for
        // its 50/50 default and shortfall/overage status) must track it too.
        const splitFields=$("#splitPaymentFields");if(splitFields){splitFields.dataset.totalBaht=(dueSatang/100).toFixed(2);updateSplitPaymentStatus();}
        await bindRewardPanel(preview);
      };
      $("#checkoutDiscountAmount").oninput=onDiscountChange;
      $("#checkoutDiscountType").onchange=onDiscountChange;
      $("#confirmCombinedBill").onclick=async()=>{const button=$("#confirmCombinedBill");button.disabled=true;try{const resolved=checkoutDiscountInput($("#checkoutDiscountType").value==="percent"?await fetchCombinedPreview(sessionId,0):preview),discountAmount=resolved.amount,typedReason=($("#checkoutDiscountReason").value||"").trim(),discountReason=resolved.percent!=null?[`ลด ${resolved.percent}%`,typedReason].filter(Boolean).join(" · "):typedReason;const fresh=await fetchCombinedPreview(sessionId,discountAmount),freshDue=fresh.deposit?.remainingPaymentSatang??fresh.breakdown.totalSatang;const created=await api(`/api/table-sessions/${sessionId}/create-bill`,{method:"POST",body:JSON.stringify({...paymentPanelPayload(freshDue),discountAmount,discountReason,...normalizedRewardPayload(preview)})});closeModal();await refresh();openPaymentConfirmation(created.bill,created.payments||[created.payment]);}catch(e){notify(e.message,true);button.disabled=false;}};
      await bindRewardPanel(p);
    };
    openModal(renderBody(preview));
    await bindBody(preview);
  }catch(e){notify(e.message,true);}
};

// Receipt line for the manual ฿ discount, alongside the existing point-redemption breakdown.
const printBillDiscount9c=printBill;printBill=function(id){const bill=state.bills.find(item=>item.id===id);if(!bill||!(Number(bill.discount)>0))return printBillDiscount9c(id);const open=window.open;window.open=function(...args){const popup=open.apply(window,args);if(!popup)return popup;const write=popup.document.write.bind(popup.document);popup.document.write=html=>{const line=`<div class="line"></div><table><tr><td>ส่วนลด${bill.discountReason?` (${escapeHtml(bill.discountReason)})`:""}</td><td class="right">-${money(bill.discount)}</td></tr></table>`;write(String(html).replace('<div id="receiptExtensionPoint"></div>',`${line}<div id="receiptExtensionPoint"></div>`));};return popup;};try{return printBillDiscount9c(id);}finally{window.open=open;}};

// Sprint 10C: staff decides before a reservation can open a table. Alerts are queued so modals never overlap.
let reservationAlertBusy=false, reservationAlertQueue=[], reservationPollingPaused=false, reservationAlertRequest=null;
function playReservationAlert(){const r=state?.settings?.reservation||{};if(!r.alertSoundEnabled)return;try{const C=window.AudioContext||window.webkitAudioContext,ctx=new C(),gain=ctx.createGain(),osc=ctx.createOscillator();gain.gain.value=Math.max(0,Math.min(100,Number(r.alertSoundVolume||80)))/200;osc.frequency.value=880;osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.18);}catch(_){/* Browser autoplay may block sound; visual alert remains. */}}
async function loadReservationAlerts(){if(reservationPollingPaused||reservationAlertBusy||reservationAlertRequest||!state||!["OWNER","MANAGER","CASHIER"].includes(state.user.role))return reservationAlertRequest;reservationAlertRequest=(async()=>{try{const data=await api("/api/reservation-alerts/pending"),alerts=Array.isArray(data)?data:(data.items||[]);reservationAlertQueue.push(...alerts.filter(x=>!reservationAlertQueue.some(y=>y.reservationId===x.reservationId)));showNextReservationAlert();}catch(error){console.error("Reservation alert load failed",error);}finally{reservationAlertRequest=null;}})();return reservationAlertRequest;}
async function submitReservationDecision(item,action){const request=version=>api(`/api/reservations/${item.reservationId}/${action}`,{method:"POST",body:JSON.stringify({expectedVersion:version})});try{return await request(item.version??(state.reservations||[]).find(x=>x.id===item.reservationId)?.version);}catch(error){if(error.code!=="VERSION_CONFLICT")throw error;const latest=await api("/api/reservations"),reservation=(latest.items||[]).find(x=>x.id===item.reservationId);if(!reservation)throw error;try{return await request(reservation.version);}catch(retryError){if(retryError.code==="VERSION_CONFLICT"){const friendly=Error("ข้อมูลการจองมีการเปลี่ยนแปลง กรุณาปิดหน้าต่างนี้แล้วลองใหม่อีกครั้ง");friendly.code="VERSION_CONFLICT";throw friendly;}throw retryError;}}}
function showNextReservationAlert(){if(reservationAlertBusy||!reservationAlertQueue.length)return;const item=reservationAlertQueue.shift();reservationAlertBusy=true;reservationPollingPaused=true;playReservationAlert();openModal(`<h3>${item.reason==="TABLE_FREE"?"มีโต๊ะว่างแล้ว":"ถึงเวลาการจองแล้ว"}</h3>${item.reason==="TABLE_FREE"?`<p class="muted">ลูกค้ารายนี้รออยู่ และตอนนี้มีโต๊ะว่างให้เปิดได้แล้ว</p>`:""}<p><b>${escapeHtml(item.reservationNumber)}</b><br>${escapeHtml(item.customerName)}${item.memberCode?` · ${escapeHtml(item.memberCode)}`:""}<br>${escapeHtml(item.phone)}<br>มัดจำ ${money(item.depositAmountSatang/100)}<br>โต๊ะว่าง: ${item.tableAvailable?escapeHtml(item.availableTableName||"มี"):"ไม่มี"}</p><div class="actions"><button class="success" id="reservationOpenNow">เปิดทันที</button><button id="reservationDefer">เลื่อน ${state.settings.reservation.deferMinutes} นาที</button><button class="outline" id="reservationLater">ปิดชั่วคราว</button></div>`);const done=()=>{reservationAlertBusy=false;reservationPollingPaused=false;$("#closeModal").onclick=closeModal;closeModal();showNextReservationAlert();};$("#closeModal").onclick=done;const decide=async(action,button)=>{button.disabled=true;try{await submitReservationDecision(item,action);await refresh();done();}catch(error){notify(error.message,true);button.disabled=false;}};$("#reservationOpenNow").onclick=()=>decide("open-now",$("#reservationOpenNow"));$("#reservationDefer").onclick=()=>decide("defer",$("#reservationDefer"));$("#reservationLater").onclick=done;}
const refreshReservationAlerts10c=refresh;refresh=async function(){await refreshReservationAlerts10c();if(state&&!reservationPollingPaused)loadReservationAlerts();};
const reservationCards10c=reservationCardsHtml;reservationCardsHtml=function(){return reservationCards10c().replace(/data-res-checkin/g,"data-res-checkin10c");};
const bindReservation10c=bind;bind=function(){bindReservation10c();document.querySelectorAll("[data-res-checkin10c]").forEach(button=>button.onclick=async()=>{button.disabled=true;try{await api(`/api/reservations/${button.dataset.resCheckin10c}/check-in`,{method:"POST",body:"{}"});await refresh();notify("ยืนยันการมาถึงแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}});};
const bindReservationCancel10c=bind;bind=function(){bindReservationCancel10c();document.querySelectorAll("[data-res-cancel]").forEach(button=>button.onclick=()=>{const id=button.dataset.resCancel;openModal(`<h3>ยกเลิกการจอง</h3><p>มัดจำจะยังคงเป็นเครดิต AVAILABLE และจะไม่คืนเงินอัตโนมัติ</p><div class="actions"><button class="outline" id="cancelReservationNo">กลับ</button><button class="danger" id="cancelReservationYes">ยืนยันยกเลิก</button></div>`);$("#cancelReservationNo").onclick=closeModal;$("#cancelReservationYes").onclick=async()=>{const yes=$("#cancelReservationYes");yes.disabled=true;try{await api(`/api/reservations/${id}/cancel`,{method:"PATCH",body:"{}"});closeModal();await refresh();notify("ยกเลิกการจองแล้ว");}catch(error){notify(error.message,true);yes.disabled=false;}};});};
const bindReservationMember10c=bind;bind=function(){bindReservationMember10c();const form=$("#reservationForm");if(!form||$("#reservationMemberSearch"))return;const block=document.createElement("div");block.innerHTML=`<label>สมาชิก (ไม่บังคับ)</label><input id="reservationMemberSearch" placeholder="ค้นหารหัส ชื่อ หรือโทรศัพท์" autocomplete="off"><input name="memberId" id="reservationMemberId" type="hidden"><div id="reservationMemberResults" class="muted"></div><small id="reservationMemberPhoneHint" class="member-phone-hint"></small><button type="button" id="reservationMemberClear" class="outline hidden">ล้างสมาชิก</button>`;form.insertBefore(block,form.querySelector("label[for], textarea")||form.lastElementChild);let timer;$("#reservationMemberSearch").oninput=e=>{clearTimeout(timer);timer=setTimeout(async()=>{const q=e.target.value.trim();if(!q){$("#reservationMemberResults").textContent="";return;}try{const data=await api(`/api/members/search?status=ACTIVE&search=${encodeURIComponent(q)}`);$("#reservationMemberResults").innerHTML=(data.items||[]).slice(0,6).map(m=>`<button type="button" data-res-member="${m.id}">${escapeHtml(m.memberCode||m.code||"")} — ${escapeHtml(m.displayName||m.name||"")} · ${escapeHtml(m.phone||"")}</button>`).join("")||"ไม่พบสมาชิก";document.querySelectorAll("[data-res-member]").forEach(button=>button.onclick=()=>{const m=(data.items||[]).find(x=>x.id===button.dataset.resMember);$("#reservationMemberId").value=m.id;$("#reservationMemberSearch").value=`${m.memberCode||m.code||""} — ${m.displayName||m.name||""}`;$("#reservationMemberResults").textContent=`เลือกสมาชิก: ${m.displayName||m.name||""}`;applyReservationMember10f(m);reservationFormDirty=true;});}catch(error){$("#reservationMemberResults").textContent=error.message;}},250);};};

// Final UI projection: deadline remains server-only; a reservation card never renders a countdown.
function reservationDisplayOrder(items){const createdTime=item=>{const created=item.createdAt||(item.timeline||[]).find(event=>event.event==="RESERVATION_CREATED")?.occurredAt||item.reservedAt,time=Date.parse(created);return Number.isFinite(time)?time:0;};return [...(items||[])].sort((a,b)=>createdTime(b)-createdTime(a));}
reservationCardsHtml=function(){const deposits=state.reservationDeposits||[],canCheckIn=["OWNER","MANAGER","CASHIER","STAFF"].includes(state.user.role),canManage=["OWNER","MANAGER","CASHIER"].includes(state.user.role);return reservationDisplayOrder(state.reservations).map(item=>{const deposit=deposits.find(x=>x.reservationId===item.id),table=state.tables.find(x=>String(x.id)===String(item.assignedTableId));return `<div class="card"><h3>${escapeHtml(item.reservationNumber)}</h3><p><b>${escapeHtml(item.customerName)}</b>${item.memberCode?` · ${escapeHtml(item.memberCode)}`:""}<br>${escapeHtml(item.phone)}<br>${new Date(item.effectiveReservationAt||item.reservedAt).toLocaleString("th-TH")}<br>มัดจำ: ${money((deposit?.amountSatang||0)/100)} (${escapeHtml(deposit?.status||"-")})<br>โต๊ะ: ${escapeHtml(table?.name||"-")}</p><span class="badge">${escapeHtml(item.status)}</span><div class="actions">${canCheckIn&&item.status==="OPENED_WAITING_CHECK_IN"?`<button class="success" data-res-checkin10c="${item.id}">CHECK-IN</button>`:""}${canManage&&["BOOKED","AWAITING_DECISION","DEFERRED","WAITING_TABLE"].includes(item.status)?`<button class="danger" data-res-cancel="${item.id}">ยกเลิก</button>`:""}</div></div>`;}).join("")||'<div class="card muted">ยังไม่มีรายการจอง</div>';};
setInterval(()=>{if(!state||reservationPollingPaused)return;if(page==="reservations"&&!reservationFormDirty)refresh().catch(error=>console.error("Reservation polling failed",error));else loadReservationAlerts();},30000);

// Sprint 11A Hardware Manager: all ESP32 traffic stays behind the server-side HAL.
let hardwareDevices=[],hardwareTimer=null,hardwarePollingBusy=false;
function hardwareAllowed(){return ["OWNER","ADMIN"].includes(state?.user?.role);}
// Background re-renders (health polling) blindly replace #app's innerHTML, which destroys and
// recreates every <select>/<input> on the page — including a native dropdown popup the user
// currently has open, or mid-typing keystrokes. That silently "eats" the interaction (the user
// sees a dropdown/input that stops responding). Skip a background re-render while the user is
// actively focused in a form control or has a modal open; the fetched data is still kept so the
// next safe render (page change, modal close, or a subsequent poll once focus moves on) is fresh.
function backgroundRenderSafe(){const el=document.activeElement;if(el&&["INPUT","SELECT","TEXTAREA"].includes(el.tagName))return false;return $("#modal").classList.contains("hidden");}
async function loadHardware(silent=false){if(!hardwareAllowed())return;try{const data=await api("/api/hardware/devices");hardwareDevices=data.devices||[];if(page==="hardware")render();}catch(error){if(!silent)notify(error.message,true);}}
function stopHardwarePolling(){if(hardwareTimer){clearInterval(hardwareTimer);hardwareTimer=null;}}
async function pollHardwareHealth(){if(hardwarePollingBusy||page!=="hardware"||!hardwareAllowed())return;hardwarePollingBusy=true;try{const data=await api('/api/hardware/health/check-all',{method:'POST',body:'{}'});hardwareDevices=data.devices||hardwareDevices;if(page==='hardware'&&backgroundRenderSafe())render();}catch(error){console.error('Hardware health polling failed',{code:error.code||'HEALTH_POLL_FAILED'});}finally{hardwarePollingBusy=false;}}
function startHardwarePolling(){if(hardwareTimer||page!=="hardware"||!hardwareAllowed())return;pollHardwareHealth();hardwareTimer=setInterval(pollHardwareHealth,15000);}
function hardwareBadge(status,lastErrorCode){const labels={ONLINE:"✓ ออนไลน์",OFFLINE:"✕ ออฟไลน์",CHECKING:"… กำลังตรวจสอบ",STALE:"! ไม่ได้ตรวจมานาน",TIMEOUT:"⌛ หมดเวลาติดต่อ",UNKNOWN:lastErrorCode==='DEVICE_ID_MISMATCH'||lastErrorCode==='RELAY_COUNT_MISMATCH'?"! ข้อมูลอุปกรณ์ไม่ตรง":"? ยังไม่ทราบสถานะ",WARNING:"! คำเตือน",ERROR:"✕ ผิดพลาด",REPLACED_ARCHIVED:"🗄 เปลี่ยนแทนแล้ว"};return `<span class="hardware-badge hw-${String(status||"UNKNOWN").toLowerCase()}">${labels[status]||labels.UNKNOWN}</span>`;}
function hardware(){
  const liveDevices=hardwareDevices.filter(device=>device.status!=="REPLACED_ARCHIVED");
  const archivedDevices=hardwareDevices.filter(device=>device.status==="REPLACED_ARCHIVED");
  const cards=liveDevices.map(device=>`<div class="card hardware-device">
    <div class="actions"><h3>${escapeHtml(device.deviceName)}</h3>${hardwareBadge(device.status,device.lastErrorCode)}</div>
    <p><b>Device ID:</b> ${escapeHtml(device.deviceId||"-")}<br><b>IP:</b> ${escapeHtml(device.ipAddress)}:${device.port}<br><b>API Key:</b> ${device.apiKeyMasked}<br><b>Relay:</b> ${device.relayCount||"-"} ช่อง<br><b>Firmware / API:</b> ${escapeHtml(device.firmwareVersion||"-")} / ${escapeHtml(device.apiVersion||"-")}<br><b>ออนไลน์ล่าสุด:</b> ${device.lastSeen?new Date(device.lastSeen).toLocaleString("th-TH"):"-"}<br><b>ตรวจล่าสุด:</b> ${device.lastCheckedAt?new Date(device.lastCheckedAt).toLocaleString("th-TH"):"-"}</p>
    <div class="hardware-metrics"><span>Uptime: ${device.health?.uptimeSeconds??"-"} วินาที</span><span>RSSI: ${device.health?.rssi??"-"} dBm</span><span>Latency: ${device.health?.latencyMs??"-"} ms</span>${device.status!=="ONLINE"?`<span>ล้มเหลวต่อเนื่อง: ${device.consecutiveFailures||0}</span>`:""}</div>${device.lastErrorCode?`<p class="hardware-health-message"><b>${hardwareBadge(device.status,device.lastErrorCode)}</b><br>${escapeHtml(device.healthRecoverySuggestion||"ตรวจสายไฟและ Wi-Fi แล้วลองใหม่")}</p>`:""}
    <label>Relay Count</label><select data-hw-count="${device.id}">${[2,4,8].map(n=>`<option value="${n}" ${n===device.relayCount?"selected":""}>${n}</option>`).join("")}</select>
    <label>ขั้ว Relay (Polarity)</label><select data-hw-polarity="${device.id}"><option value="low" ${!device.relayActiveHigh?"selected":""}>Active-Low (ค่าเริ่มต้น)</option><option value="high" ${device.relayActiveHigh?"selected":""}>Active-High</option></select>
    <div class="relay-test-grid">${Array.from({length:Number(device.relayCount)||0},(_,i)=>i+1).map(channel=>`<div><small>Relay ${channel}</small><button data-hw-relay="${device.id}" data-channel="${channel}" data-state="true" ${device.status!=="ONLINE"?"disabled":""}>ON</button><button class="outline" data-hw-relay="${device.id}" data-channel="${channel}" data-state="false" ${device.status!=="ONLINE"?"disabled":""}>OFF</button></div>`).join("")}</div>
    <div class="actions"><button data-hw-test="${device.id}">ทดสอบ/รีเฟรช</button><button class="outline" data-hw-wiring="${device.id}" ${device.status!=="ONLINE"?"disabled":""}>ตรวจสอบการต่อสาย</button><button class="outline" data-hw-key-enroll="${device.id}">สร้างรหัสอุปกรณ์เฉพาะกล่อง</button><button class="outline" data-hw-setup-code="${device.id}">${device.hasSetupCode?"เปลี่ยน Setup Code":"สร้าง Setup Code"}</button><button class="outline" data-hw-setup-mode="${device.id}" ${device.status!=="ONLINE"?"disabled":""}>โหมดกู้คืน Wi-Fi</button><button class="outline" data-hw-wifi="${device.id}" ${device.status!=="ONLINE"?"disabled":""}>เปลี่ยนเครือข่าย Wi-Fi</button><button class="outline" data-hw-usb-recovery="${device.id}">${device.credentialStatus==="REAUTHENTICATION_REQUIRED"?"ยืนยันอุปกรณ์อีกครั้ง":"กู้คืน Wi-Fi ผ่าน USB"}</button><button class="outline" data-hw-replace="${device.id}">เปลี่ยนกล่องควบคุม</button><button class="outline" data-hw-edit="${device.id}">แก้ไข</button><button class="outline" data-hw-alloff="${device.id}" ${device.status!=="ONLINE"?"disabled":""}>ปิด Relay ทั้งหมด</button><button class="danger" data-hw-delete="${device.id}">ลบ</button></div>
  </div>`).join("")||'<div class="card muted">ยังไม่มีอุปกรณ์ กด “เพิ่มอุปกรณ์” เพื่อเริ่มต้น</div>';
  const mappings=(state.tables||[]).map(table=>{const archivedCurrent=table.hardwareDeviceId&&archivedDevices.find(device=>device.id===table.hardwareDeviceId);const options=liveDevices.map(device=>`<option value="${device.id}" ${table.hardwareDeviceId===device.id?"selected":""}>${escapeHtml(device.deviceName)}</option>`).join("")+(archivedCurrent?`<option value="${archivedCurrent.id}" selected>${escapeHtml(archivedCurrent.deviceName)} (เปลี่ยนแทนแล้ว)</option>`:"");return `<tr><td>${escapeHtml(table.name)}</td><td><select data-map-device="${table.id}"><option value="">ยังไม่ผูก</option>${options}</select></td><td><select data-map-channel="${table.id}">${Array.from({length:8},(_,i)=>`<option value="${i+1}" ${Number(table.relayChannel)===i+1?"selected":""}>${i+1}</option>`).join("")}</select></td><td><button data-map-save="${table.id}">บันทึก</button></td></tr>`;}).join("");
  const archivedSection=archivedDevices.length?`<div class="card muted" style="margin-top:18px"><h3>อุปกรณ์ที่เปลี่ยนแทนแล้ว</h3><table><tr><th>ชื่อ</th><th>Device ID</th><th>แทนที่โดย</th><th>วันที่เปลี่ยน</th></tr>${archivedDevices.map(device=>`<tr><td>${escapeHtml(device.deviceName)}</td><td>${escapeHtml(device.deviceId||"-")}</td><td>${escapeHtml(hardwareDevices.find(item=>item.id===device.replacementDeviceId)?.deviceName||"-")}</td><td>${device.replacedAt?new Date(device.replacedAt).toLocaleString("th-TH"):"-"}</td></tr>`).join("")}</table></div>`:"";
  return `<div class="actions hardware-heading"><div><h3>Hardware Manager</h3><p class="muted">จัดการและทดสอบอุปกรณ์ควบคุมไฟโต๊ะ</p></div><div class="actions"><button id="usbFlasher" class="outline">ติดตั้ง/อัปเดต Firmware ผ่าน USB</button><button id="addHardware">เพิ่มอุปกรณ์</button></div></div><div class="hardware-grid">${cards}</div><div class="card" style="margin-top:18px"><h3>ผูก Relay กับโต๊ะ</h3><table><tr><th>โต๊ะ</th><th>อุปกรณ์</th><th>ช่อง Relay</th><th></th></tr>${mappings}</table></div>${archivedSection}`;
}
function hardwareDialog(device=null){
  openModal(`<h3>${device?"แก้ไข":"เพิ่ม"}อุปกรณ์ Relay Controller</h3><form id="hardwareForm"><label>ชื่ออุปกรณ์</label><input name="deviceName" value="${escapeHtml(device?.deviceName||"")}" required><label>IP Address</label><input name="ipAddress" value="${escapeHtml(device?.ipAddress||"")}" placeholder="192.168.1.50" required><label>Port</label><input name="port" type="number" min="1" max="65535" value="${device?.port||80}" required><label>API Key ${device?"(เว้นว่างเพื่อใช้ค่าเดิม)":""}</label><input name="apiKey" type="password" ${device?"":"required"} autocomplete="new-password"><label>Device Type</label><select name="deviceType"><option value="RELAY_CONTROLLER">RELAY_CONTROLLER</option></select><div id="hardwareTestResult" class="muted"></div><div class="actions"><button type="button" id="testHardwareCandidate" class="outline">Test Connection</button><button>Save</button><button type="button" id="cancelHardware">Cancel</button></div></form>`);
  const form=$("#hardwareForm"),payload=()=>{const d=Object.fromEntries(new FormData(form));d.port=Number(d.port);if(!d.apiKey)delete d.apiKey;if(device)d.existingDeviceId=device.id;return d;};
  $("#cancelHardware").onclick=closeModal;
  $("#testHardwareCandidate").onclick=async()=>{const result=$("#hardwareTestResult");result.textContent="กำลังทดสอบ…";try{await api("/api/hardware/devices/test-connection",{method:"POST",body:JSON.stringify(payload())});result.textContent="เชื่อมต่อสำเร็จ";}catch(error){result.textContent=error.message;}};
  form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('button:not([type="button"])');button.disabled=true;try{await api(device?`/api/hardware/devices/${device.id}`:"/api/hardware/devices",{method:device?"PUT":"POST",body:JSON.stringify(payload())});closeModal();await loadHardware();notify("บันทึกอุปกรณ์แล้ว");}catch(error){notify(error.message,true);button.disabled=false;}};
}
async function enrollHardwareKey(deviceId){if(!confirm("ระบบจะสร้างรหัสเฉพาะกล่องและไม่แสดงรหัสเต็ม ต้องการดำเนินการหรือไม่?"))return;try{await api(`/api/hardware/devices/${deviceId}/key/enroll`,{method:"POST",body:"{}"});await loadHardware();notify("สร้างและตรวจสอบรหัสอุปกรณ์เฉพาะกล่องแล้ว");}catch(error){notify(error.message,true);}}
async function enrollSetupCode(deviceId){if(!confirm("Relay ทุกช่องต้อง OFF ระบบจะสร้าง Base31 Setup Code ใหม่และรหัสเดิมจะใช้ไม่ได้หลังสำเร็จ ต้องการดำเนินการหรือไม่?"))return;try{const result=await api(`/api/hardware/devices/${deviceId}/setup-code/enroll`,{method:"POST",body:"{}"});openModal(`<h3>Setup Code — แสดงครั้งเดียว</h3><p class="wizard-status warning">จดหรือพิมพ์รหัสนี้เก็บไว้ รหัสใช้สำหรับเข้า Wi-Fi ของกล่องและ Portal จึงไม่ใช่ two-factor authentication</p><div class="stat" style="letter-spacing:.12em">${escapeHtml(result.setupCode)}</div><label class="checkbox-line"><input id="setupCodeRecorded" type="checkbox"> ฉันบันทึก Setup Code ไว้แล้ว</label><button id="setupCodeDone" disabled>ยืนยันและปิด</button>`);$("#setupCodeRecorded").onchange=e=>$("#setupCodeDone").disabled=!e.target.checked;$("#setupCodeDone").onclick=async()=>{try{await api(`/api/hardware/devices/${deviceId}/setup-code/acknowledge`,{method:"POST",body:"{}"});closeModal();await loadHardware();notify("บันทึกการยืนยัน Setup Code แล้ว");}catch(error){notify(error.message,true);}};}catch(error){notify(error.message,true);}}
async function openSetupMode(deviceId){try{const status=await api(`/api/hardware/devices/${deviceId}/setup-mode`);openModal(`<h3>โหมดกู้คืน Wi-Fi</h3><p>สถานะ: <b>${escapeHtml(status.state)}</b></p>${status.active?`<p>เชื่อมต่อ Wi-Fi <b>${escapeHtml(status.ssid)}</b> แล้วเปิด <b>http://192.168.4.1</b><br>เหลือเวลาประมาณ ${Math.ceil((status.remainingSeconds||0)/60)} นาที</p><button id="setupModeStop" class="danger">ปิด Setup Mode</button>`:`<p>ก่อนเปิดต้องปิดโต๊ะผ่าน workflow ปกติจน Relay ทุกช่อง OFF ระบบจะไม่ปิด Relay ให้อัตโนมัติ</p><label class="checkbox-line"><input id="setupModeConfirmed" type="checkbox"> ยืนยันว่า Relay ทุกช่อง OFF และต้องการเปิด Setup AP</label><button id="setupModeStart">เปิดโหมดตั้งค่า Wi-Fi</button>`}<button id="setupModeClose" class="outline">ปิดหน้าต่าง</button>`);$("#setupModeClose").onclick=closeModal;if(status.active)$("#setupModeStop").onclick=async()=>{try{await api(`/api/hardware/devices/${deviceId}/setup-mode/stop`,{method:"POST",body:"{}"});notify("ปิด Setup Mode แล้ว");closeModal();}catch(error){notify(error.message,true);}};else $("#setupModeStart").onclick=async event=>{if(!$("#setupModeConfirmed").checked)return notify("กรุณายืนยันความปลอดภัยก่อน",true);event.target.disabled=true;try{await api(`/api/hardware/devices/${deviceId}/setup-mode/start`,{method:"POST",body:JSON.stringify({confirmed:true})});notify("กำลังเปิด Setup AP");setTimeout(()=>openSetupMode(deviceId),1000);}catch(error){notify(error.message,true);event.target.disabled=false;}};}catch(error){notify(error.message,true);}}
async function openWifiChange(deviceId){openModal(`<h3>เปลี่ยนเครือข่าย Wi-Fi</h3><div class="wizard-loading">กำลังค้นหาเครือข่าย กรุณารอสักครู่…</div>`);try{let scan=await api(`/api/hardware/devices/${deviceId}/wifi/networks`);for(let i=0;i<20&&scan.scanning;i+=1){await new Promise(resolve=>setTimeout(resolve,500));scan=await api(`/api/hardware/devices/${deviceId}/wifi/networks`);}const options=(scan.networks||[]).map(item=>`<option value="${escapeHtml(item.ssid)}">${escapeHtml(item.ssid||"(เครือข่ายซ่อน)")} — ${item.rssi} dBm</option>`).join("");openModal(`<h3>เปลี่ยนเครือข่าย Wi-Fi</h3><form id="wifiChangeForm"><label>เครือข่าย</label><select name="ssid">${options}</select><label>หรือกรอกชื่อเครือข่าย</label><input name="manualSsid" maxlength="32"><label>รหัสผ่าน Wi-Fi</label><input name="password" type="password" maxlength="63" autocomplete="new-password"><label class="checkbox-line"><input name="confirmedSafe" type="checkbox"> ยืนยันว่าไม่มีโต๊ะกำลังใช้งานและ Relay ทุกช่องปิดอยู่</label><div class="wizard-status warning">หากมี Relay เปิดอยู่ ระบบจะปฏิเสธและจะไม่ปิด Relay ให้อัตโนมัติ</div><div class="actions"><button>เริ่มเปลี่ยน Wi-Fi</button><button type="button" class="outline" id="wifiChangeCancel">ยกเลิก</button></div></form>`);$("#wifiChangeCancel").onclick=closeModal;$("#wifiChangeForm").onsubmit=async event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.target));const ssid=String(data.manualSsid||data.ssid||"").trim();if(!ssid||data.confirmedSafe!=="on")return notify("กรุณาเลือกเครือข่ายและยืนยันความปลอดภัย",true);try{const session=await api(`/api/hardware/devices/${deviceId}/wifi/start`,{method:"POST",body:JSON.stringify({ssid,password:data.password||"",confirmedSafe:true})});event.target.reset();renderWifiProgress(session);}catch(error){notify(error.message,true);}};}catch(error){closeModal();notify(error.message,true);}}
function renderWifiProgress(session){openModal(`<h3>เปลี่ยนเครือข่าย Wi-Fi</h3><div class="${session.state==="FAILED"?"wizard-error":"wizard-loading"}">${escapeHtml(session.message)}</div><p>สถานะ: ${escapeHtml(session.state)}</p><button class="outline" id="wifiProgressClose">ปิด</button>`);$("#wifiProgressClose").onclick=closeModal;if(!["COMPLETED","FAILED"].includes(session.state))setTimeout(async()=>{try{renderWifiProgress(await api(`/api/hardware/wifi/${session.id}`));}catch(error){notify(error.message,true);}},1000);else loadHardware(true);}
async function openUsbRecovery(deviceId){try{const [ports,binding]=await Promise.all([api("/api/hardware/usb-flasher/ports"),api(`/api/hardware/devices/${deviceId}/usb-recovery/token`,{method:"POST",body:"{}"})]);const options=(ports.ports||[]).map(item=>`<option value="${escapeHtml(item.port)}">${escapeHtml(item.name||item.port)}</option>`).join("");const device=hardwareDevices.find(item=>item.id===deviceId),reauth=device?.credentialStatus==="REAUTHENTICATION_REQUIRED";openModal(`<h3>${reauth?"ยืนยันอุปกรณ์อีกครั้ง":"กู้คืน Wi-Fi ผ่าน USB"}</h3><div class="wizard-status warning">Relay ทุกช่องต้อง OFF ระบบจะไม่สั่งปิด Relay ให้อัตโนมัติ</div><form id="usbRecoveryForm"><label>COM Port</label><select name="port" required><option value="">เลือก COM Port</option>${options}</select>${reauth?'<label>Setup Code</label><input name="setupCode" type="password" autocomplete="off" required>':'<label>ชื่อ Wi-Fi</label><input name="ssid" maxlength="32" required><label>รหัสผ่าน Wi-Fi</label><input name="password" type="password" maxlength="63" autocomplete="new-password">'}<label class="checkbox-line"><input name="confirmed" type="checkbox" required> ยืนยันว่าปิดโต๊ะและ Relay ทุกช่องแล้ว</label><button>เริ่มดำเนินการ</button></form>`);$("#usbRecoveryForm").onsubmit=async event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.target));if(data.confirmed!=="on")return notify("กรุณายืนยันความปลอดภัยก่อน",true);try{const result=await api(reauth?"/api/hardware/usb-recovery/key-rotation":"/api/hardware/usb-recovery/wifi",{method:"POST",body:JSON.stringify({recoveryToken:binding.recoveryToken,port:data.port,setupCode:data.setupCode,ssid:data.ssid,password:data.password})});event.target.reset();openModal(`<h3>${reauth?"ยืนยันอุปกรณ์อีกครั้ง":"กู้คืน Wi-Fi ผ่าน USB"}</h3><p>สถานะ: ${escapeHtml(result.state)}</p>${result.message?`<p class="wizard-error">${escapeHtml(result.message)}</p>`:""}<button id="usbRecoveryDone">ปิด</button>`);$("#usbRecoveryDone").onclick=()=>{closeModal();loadHardware(true);};}catch(error){event.target.reset();notify(error.message,true);}};}catch(error){notify(error.message,true);}}
async function replaceHardwareDevice(oldId){const candidates=hardwareDevices.filter(item=>item.id!==oldId&&item.status==="ONLINE"&&item.credentialStatus!=="REAUTHENTICATION_REQUIRED");if(!candidates.length)return notify("ยังไม่มีกล่องใหม่ที่ยืนยันตัวตนแล้วสำหรับเปลี่ยนแทน",true);openModal(`<h3>เปลี่ยนกล่องควบคุม</h3><form id="replaceHardwareForm"><label>กล่องใหม่</label><select name="replacementRecordId">${candidates.map(item=>`<option value="${item.id}">${escapeHtml(item.deviceName)} — ${escapeHtml(item.deviceId)}</option>`).join("")}</select><div class="wizard-status warning">ระบบจะตรวจ Relay ทุกช่องซ้ำและย้าย mapping แบบ atomic กล่องเดิมจะถูกเก็บเป็น REPLACED_ARCHIVED</div><label class="checkbox-line"><input name="confirmed" type="checkbox"> ยืนยันการเปลี่ยนกล่องควบคุม</label><button>ตรวจสอบและเปลี่ยนกล่อง</button></form>`);$("#replaceHardwareForm").onsubmit=async event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.target));if(data.confirmed!=="on")return notify("กรุณายืนยันการเปลี่ยนกล่อง",true);try{await api(`/api/hardware/devices/${oldId}/replace`,{method:"POST",body:JSON.stringify({replacementRecordId:data.replacementRecordId,confirmed:true})});closeModal();await loadHardware(true);notify("เปลี่ยนกล่องควบคุมและย้าย mapping สำเร็จ");}catch(error){notify(error.message,true);}};}
async function openUsbFlasher(){
  try{
    try{const active=await api("/api/hardware/usb-flasher/active");return renderUsbFlashProgress(active);}catch(error){if(error.code!=="FLASH_OPERATION_NOT_FOUND")throw error;}
    const {ports}=await api("/api/hardware/usb-flasher/ports");
    const options=ports.map(item=>`<option value="${escapeHtml(item.port)}">${escapeHtml(item.port)} — ${escapeHtml(item.manufacturer||item.name||"ไม่ทราบผู้ผลิต")} ${item.vid?`(${item.vid}:${item.pid})`:""}</option>`).join("");
    openModal(`<h3>ติดตั้ง Firmware ผ่าน USB</h3><div class="wizard-status warning">ถอดโหลดไฟบ้านออกจาก Relay และปิดโต๊ะทุกโต๊ะก่อนเชื่อมต่อ USB</div><form id="usbFlashForm"><label>COM Port</label><select name="port" required><option value="">เลือกพอร์ตด้วยตนเอง</option>${options}</select><label>วิธีดำเนินการ</label><select name="mode"><option value="update">อัปเดตกล่องเดิม — รักษาการตั้งค่าทั้งหมด</option><option value="new">ติดตั้งกล่องใหม่ — ลบข้อมูลเดิมในกล่อง</option></select><label class="checkbox-line"><input name="safe" type="checkbox"> ยืนยันว่าปิดโต๊ะทั้งหมดและถอดโหลดไฟบ้านแล้ว</label><div id="newInstallConfirm" class="hidden"><label>Relay board</label><select name="relayCount"><option value="">เลือกจำนวนช่อง</option><option value="2">2 ช่อง</option><option value="4">4 ช่อง</option><option value="8">8 ช่อง</option></select><p class="wizard-error">การติดตั้งกล่องใหม่จะลบข้อมูลเดิมในกล่อง</p><label>พิมพ์ ERASE NEW DEVICE เพื่อยืนยัน</label><input name="destructiveConfirmation" autocomplete="off"></div><div class="actions"><button>ตรวจสอบและเริ่ม</button><button type="button" id="usbFlashClose" class="outline">ยกเลิก</button></div></form>`);
    const form=$("#usbFlashForm"),mode=form.elements.mode;
    const recoveryOption=document.createElement("option");recoveryOption.value="recover";recoveryOption.textContent="ตรวจสอบงานอัปเดตเดิมต่อ — ไม่ Flash ซ้ำ";mode.append(recoveryOption);
    mode.onchange=()=>$("#newInstallConfirm").classList.toggle("hidden",mode.value!=="new");$("#usbFlashClose").onclick=closeModal;
    form.onsubmit=async event=>{event.preventDefault();const data=Object.fromEntries(new FormData(form));if(data.safe!=="on")return notify("กรุณายืนยันความปลอดภัยก่อน",true);if(data.mode==="new"&&!["2","4","8"].includes(data.relayCount))return notify("กรุณาเลือกจำนวน Relay",true);try{const csrf=await api("/api/hardware/usb-flasher/csrf");const tokenResponse=await fetch("/api/hardware/usb-flasher/token",{method:"POST",headers:{"Content-Type":"application/json","X-Lucky-CSRF":csrf.csrfToken},body:"{}"});const token=await tokenResponse.json();if(!tokenResponse.ok)throw Error(token.message||token.error);const operation=await api("/api/hardware/usb-flasher/start",{method:"POST",body:JSON.stringify({mode:data.mode,port:data.port,relayCount:Number(data.relayCount),destructiveConfirmation:data.destructiveConfirmation,operationToken:token.operationToken})});renderUsbFlashProgress(operation);}catch(error){notify(error.message,true);}};
  }catch(error){notify(error.message,true);}
}
function renderUsbFlashProgress(operation){const pending=operation.state==="ENROLLMENT_PENDING",terminal=["COMPLETED","FAILED","CANCELLED","ENROLLMENT_RECOVERY_REQUIRED"].includes(operation.state),polling=!terminal&&(!pending||operation.enrollmentRunning);openModal(`<h3>${pending?"ตั้งค่ากล่องใหม่ต่อ":"กำลังติดตั้ง Firmware"}</h3><p>สถานะ: <b>${escapeHtml(operation.enrollmentState||operation.state)}</b></p><progress value="${Number(operation.progress||0)}" max="100" style="width:100%"></progress>${operation.message?`<p class="wizard-error">${escapeHtml(operation.message)}</p>`:""}${operation.enrollmentMessage?`<p class="${operation.enrollmentState==="RETRY_REQUIRED"?"wizard-error":"wizard-status warning"}">${escapeHtml(operation.enrollmentMessage)}</p>`:""}${operation.setupCode?`<div class="wizard-status warning">Setup Code แสดงครั้งเดียว กรุณาจดเก็บไว้</div><div class="stat">${escapeHtml(operation.setupCode)}</div>`:""}${pending&&!operation.enrollmentRunning?'<div class="wizard-status warning"><b>ห้ามปิด Server ระหว่าง Enrollment Pending</b><br>เชื่อมต่อ Setup AP และตั้ง Wi-Fi ผ่าน Portal ให้เสร็จก่อน แล้วจึงค้นหากล่องจากเครื่อง Server นี้</div><button id="usbEnrollmentContinue">ดำเนินการตั้งค่ากล่องต่อ</button>':""}${operation.state==="COMPLETED"&&operation.enrollmentWizard?'<button id="usbEnrollmentWizard">ตรวจสายและตั้งชื่อกล่องต่อ</button>':""}<button id="usbFlashDone" class="outline">${terminal?"ปิด":"ซ่อนหน้าต่าง"}</button>`);$("#usbFlashDone").onclick=closeModal;$("#usbEnrollmentContinue")&&($("#usbEnrollmentContinue").onclick=()=>beginEnrollmentHandoff(operation));$("#usbEnrollmentWizard")&&($("#usbEnrollmentWizard").onclick=()=>{hardwareWizard={...operation.enrollmentWizard,stepNumber:5};renderHardwareWizard();});if(polling)setTimeout(async()=>{try{renderUsbFlashProgress(await api(`/api/hardware/usb-flasher/${operation.id}`));}catch(error){notify(error.code==="FLASH_OPERATION_NOT_FOUND"?"Server ถูกเริ่มใหม่และข้อมูล Enrollment ในหน่วยความจำหายแล้ว กรุณาใช้ขั้นตอน recovery สำหรับ Test Hardware":error.message,true);}},700);}
async function beginEnrollmentHandoff(operation){if(!confirm("ยืนยันว่าตั้งค่า Wi-Fi ผ่าน Setup Portal สำเร็จแล้ว และ Server จะเปิดค้างไว้ระหว่างค้นหา?"))return;try{const token=await api(`/api/hardware/usb-flasher/${operation.id}/enrollment/token`,{method:"POST",body:"{}"});const response=await fetch(`/api/hardware/usb-flasher/${operation.id}/enrollment/start`,{method:"POST",headers:{"Content-Type":"application/json","X-Lucky-Enrollment-Token":token.enrollmentToken},body:"{}"}),data=await response.json();if(!response.ok)throw Object.assign(Error(data.message||data.error),{code:data.error});renderUsbFlashProgress(data);}catch(error){notify(error.message,true);}}
const renderUsbFlashProgressBase=renderUsbFlashProgress;
renderUsbFlashProgress=function(operation){if(dismissedUsbFlashOperations.has(operation.id))return;currentUsbFlashOperation=operation;return renderUsbFlashProgressBase(operation);};
let wiringAssistant=null;
async function openWiringAssistant(deviceId){try{wiringAssistant={deviceId,step:1,view:await api(`/api/hardware/devices/${deviceId}/wiring`),session:null};renderWiringAssistant();}catch(error){notify(error.message,true);}}
function wiringRows(mapping,interactive=false){return `<table class="wiring-table"><tr><th>Relay</th><th>ESP32 GPIO</th><th>Relay input</th><th>สถานะ</th><th></th></tr>${mapping.map(item=>`<tr><td>Relay ${item.relayChannel}</td><td>GPIO${item.gpio}</td><td>${item.inputLabel}</td><td>${escapeHtml(item.verificationStatus||"NOT_TESTED")}${item.actualChannel?` — ทำงานจริง IN${item.actualChannel}`:""}</td><td>${interactive?`<button data-wiring-test="${item.relayChannel}" ${(wiringAssistant.session?.state!=="READY")?"disabled":""}>เริ่มทดสอบ Relay ${item.relayChannel}</button>`:""}</td></tr>`).join("")}</table>`;}
function renderWiringAssistant(){const w=wiringAssistant,d=w.view.device;if(w.step===1){openModal(`<h3>ตรวจสอบการต่อสาย — ขั้นที่ 1</h3><p><b>${escapeHtml(d.deviceName)}</b><br>Device ID: ${escapeHtml(d.deviceId)}<br>IP: ${escapeHtml(d.ipAddress)}<br>สถานะ: ${escapeHtml(d.status)}<br>Firmware: ${escapeHtml(d.firmwareVersion||"-")}<br>Relay: ${d.relayCount} ช่อง<br>Hardware Standard: ${escapeHtml(w.view.hardwareStandard)}<br>ตรวจสายล่าสุด: ${d.lastWiringVerifiedAt?new Date(d.lastWiringVerifiedAt).toLocaleString("th-TH"):"ยังไม่เคยตรวจ"}</p><button id="wiringNext">ถัดไป</button><button class="outline" id="wiringClose">ปิด</button>`);$("#wiringNext").onclick=()=>{w.step=2;renderWiringAssistant();};$("#wiringClose").onclick=closeModal;return;}if(w.step===2){const checks=["ปิดโต๊ะทุกโต๊ะผ่าน workflow ปกติแล้ว","ไม่มี Active Table Session ที่ผูกกับกล่องนี้","ถอดโหลดไฟบ้านออกแล้ว","Relay ทุกช่องอยู่ OFF","พร้อมทดสอบทีละช่อง"];openModal(`<h3>คำเตือนความปลอดภัย — ขั้นที่ 2</h3><div class="wizard-status warning"><b>ถอดโหลดไฟบ้านออกจาก Relay ทุกช่อง</b><br>ใช้เฉพาะไฟแรงดันต่ำระหว่างการทดสอบ<br>ระบบจะสั่ง Relay ทำงานจริงทีละช่อง<br>ระบบจะไม่สั่งปิด Relay ทั้งหมดให้อัตโนมัติ</div>${checks.map((label,index)=>`<label class="checkbox-line"><input type="checkbox" data-wiring-confirm="${index}"> ${label}</label>`).join("")}<button id="wiringStart" disabled>เริ่มตรวจสาย</button><button class="outline" id="wiringBack">ย้อนกลับ</button>`);const boxes=[...document.querySelectorAll("[data-wiring-confirm]")];boxes.forEach(box=>box.onchange=()=>$("#wiringStart").disabled=!boxes.every(item=>item.checked));$("#wiringBack").onclick=()=>{w.step=1;renderWiringAssistant();};$("#wiringStart").onclick=async()=>{try{w.session=await api(`/api/hardware/devices/${w.deviceId}/wiring/session`,{method:"POST",body:JSON.stringify({confirmations:{tablesClosed:true,noActiveSessions:true,mainsDisconnected:true,relaysOff:true,readyForSingleChannelTest:true}})});w.step=3;renderWiringAssistant();}catch(error){notify(error.message,true);}};return;}const emergency=w.session?.emergency;openModal(`<h3>ผังสายและการทดสอบ — ขั้นที่ 3–4</h3>${emergency?`<div class="wiring-emergency"><b>หยุดทดสอบทันที</b><br>${escapeHtml(emergency.message)}</div>`:""}${wiringRows(w.session.mapping,true)}<p class="muted">สีสายเป็นเพียงตัวช่วย ต้องติดป้ายทั้งสองปลายเสมอ เช่น R1 / GPIO13 / IN1</p><div class="actions"><button id="wiringComplete" ${w.session.state!=="READY"||emergency?"disabled":""}>บันทึกผล</button><button class="outline" id="wiringCancel" ${emergency?"disabled":""}>ยกเลิก</button></div>`);document.querySelectorAll("[data-wiring-test]").forEach(button=>button.onclick=()=>runWiringPulse(Number(button.dataset.wiringTest)));$("#wiringComplete").onclick=completeWiringAssistant;$("#wiringCancel").onclick=cancelWiringAssistant;}
async function runWiringPulse(channel){try{wiringAssistant.session=await api(`/api/hardware/devices/${wiringAssistant.deviceId}/wiring/test`,{method:"POST",body:JSON.stringify({sessionId:wiringAssistant.session.id,channel})});openModal(`<h3>ยืนยันผล Relay ${channel}</h3><p>ไฟ/เสียงคลิกเกิดที่ช่อง IN${channel} หรือไม่?</p><select id="wiringResult"><option value="VERIFIED">ถูกต้อง</option><option value="MISMATCH">ไม่ถูกต้อง</option><option value="UNCERTAIN">ไม่แน่ใจ</option><option value="SKIPPED">ข้ามก่อน</option></select><label>ช่องที่ทำงานจริง (เมื่อไม่ถูกต้อง)</label><select id="wiringActual"><option value="">เลือกช่อง</option>${wiringAssistant.session.mapping.filter(item=>item.relayChannel!==channel).map(item=>`<option value="${item.relayChannel}">IN${item.relayChannel}</option>`).join("")}</select><button id="wiringResultSave">บันทึกผล</button>`);$("#wiringResultSave").onclick=async()=>{try{wiringAssistant.session=await api(`/api/hardware/devices/${wiringAssistant.deviceId}/wiring/result`,{method:"POST",body:JSON.stringify({sessionId:wiringAssistant.session.id,channel,status:$("#wiringResult").value,actualChannel:Number($("#wiringActual").value)||undefined})});renderWiringAssistant();}catch(error){notify(error.message,true);}};}catch(error){if(error.emergency)wiringAssistant.session.emergency=error.emergency;notify(error.message,true);renderWiringAssistant();}}
async function cancelWiringAssistant(){try{await api(`/api/hardware/devices/${wiringAssistant.deviceId}/wiring/cancel`,{method:"POST",body:JSON.stringify({sessionId:wiringAssistant.session.id})});wiringAssistant=null;closeModal();notify("ยกเลิก Wiring Test แล้ว");}catch(error){notify(error.message,true);}}
async function completeWiringAssistant(){try{const result=await api(`/api/hardware/devices/${wiringAssistant.deviceId}/wiring/complete`,{method:"POST",body:JSON.stringify({sessionId:wiringAssistant.session.id})});wiringAssistant.view=result.sheet;wiringAssistant.session.mapping=result.wiringProfile.mapping;renderWiringSheet(result.sheet,result.wiringProfile);await loadHardware(true);}catch(error){notify(error.message,true);}}
function renderWiringSheet(sheet,profile){const d=sheet.device,tableRows=(sheet.tableMappings||[]).map(item=>`<tr><td>${escapeHtml(item.tableName)}</td><td>Relay ${item.relayChannel}</td></tr>`).join("")||'<tr><td colspan="2">ยังไม่ผูกโต๊ะ</td></tr>';openModal(`<div id="wiringSheet"><h2>88 Snooker Manager — Wiring Sheet</h2><p>Device: ${escapeHtml(d.deviceName)}<br>Device ID: ${escapeHtml(d.deviceId)}<br>Relay Count: ${d.relayCount}<br>Firmware: ${escapeHtml(d.firmwareVersion||"-")}<br>Hardware Standard: ${escapeHtml(profile.hardwareStandard)}<br>วันที่ตรวจ: ${new Date(profile.verifiedAt).toLocaleString("th-TH")}<br>ผู้ตรวจ: ${escapeHtml(profile.verifiedBy)}</p>${wiringRows(profile.mapping)}<h3>Table mapping ปัจจุบัน</h3><table><tr><th>โต๊ะ</th><th>Relay</th></tr>${tableRows}</table><p class="wizard-status warning">คำเตือน: ตัดไฟบ้านก่อนแก้สาย ใช้สีสายเป็นตัวช่วยเท่านั้นและติดป้ายทั้งสองปลายเสมอ</p></div><button id="wiringPrint">พิมพ์แผนผังสาย</button><button class="outline" id="wiringDone">ปิด</button>`);$("#wiringPrint").onclick=()=>{const popup=window.open("","wiringsheet","width=800,height=900");if(!popup){notify("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัป",true);return;}popup.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>Wiring Sheet — ${escapeHtml(d.deviceName)}</title><style>body{font-family:Arial,"Tahoma",sans-serif;color:#000;padding:16px}table{width:100%;border-collapse:collapse;margin:8px 0}th,td{padding:8px;border:1px solid #ccc;text-align:left}.warning{background:#fff3cd;padding:10px;border-radius:6px;margin-top:12px}</style></head><body><h2>88 Snooker Manager — Wiring Sheet</h2><p>Device: ${escapeHtml(d.deviceName)}<br>Device ID: ${escapeHtml(d.deviceId)}<br>Relay Count: ${d.relayCount}<br>Firmware: ${escapeHtml(d.firmwareVersion||"-")}<br>Hardware Standard: ${escapeHtml(profile.hardwareStandard)}<br>วันที่ตรวจ: ${new Date(profile.verifiedAt).toLocaleString("th-TH")}<br>ผู้ตรวจ: ${escapeHtml(profile.verifiedBy)}</p>${wiringRows(profile.mapping)}<h3>Table mapping ปัจจุบัน</h3><table><tr><th>โต๊ะ</th><th>Relay</th></tr>${tableRows}</table><p class="warning">คำเตือน: ตัดไฟบ้านก่อนแก้สาย ใช้สีสายเป็นตัวช่วยเท่านั้นและติดป้ายทั้งสองปลายเสมอ</p></body></html>`);popup.document.close();setTimeout(()=>{popup.focus();popup.print();},0);};$("#wiringDone").onclick=()=>{wiringAssistant=null;closeModal();};}
function bindHardware(){
  $("#usbFlasher")&&($("#usbFlasher").onclick=openUsbFlasher);
  $("#addHardware")&&($("#addHardware").onclick=()=>hardwareDialog());
  document.querySelectorAll("[data-hw-key-enroll]").forEach(button=>button.onclick=()=>enrollHardwareKey(button.dataset.hwKeyEnroll));
  document.querySelectorAll("[data-hw-setup-code]").forEach(button=>button.onclick=()=>enrollSetupCode(button.dataset.hwSetupCode));
  document.querySelectorAll("[data-hw-setup-mode]").forEach(button=>button.onclick=()=>openSetupMode(button.dataset.hwSetupMode));
  document.querySelectorAll("[data-hw-wifi]").forEach(button=>button.onclick=()=>openWifiChange(button.dataset.hwWifi));
  document.querySelectorAll("[data-hw-usb-recovery]").forEach(button=>button.onclick=()=>openUsbRecovery(button.dataset.hwUsbRecovery));
  document.querySelectorAll("[data-hw-replace]").forEach(button=>button.onclick=()=>replaceHardwareDevice(button.dataset.hwReplace));
  document.querySelectorAll("[data-hw-wiring]").forEach(button=>button.onclick=()=>openWiringAssistant(button.dataset.hwWiring));
  document.querySelectorAll("[data-hw-edit]").forEach(button=>button.onclick=()=>hardwareDialog(hardwareDevices.find(device=>device.id===button.dataset.hwEdit)));
  document.querySelectorAll("[data-hw-test]").forEach(button=>button.onclick=async()=>{button.disabled=true;try{const result=await api(`/api/hardware/devices/${button.dataset.hwTest}/health/check`,{method:"POST",body:"{}"});hardwareDevices=hardwareDevices.map(device=>device.id===result.device.id?result.device:device);render();notify(result.device.status==="ONLINE"?"ตรวจสุขภาพอุปกรณ์สำเร็จ":"ตรวจแล้ว กรุณาดูคำแนะนำบนการ์ด",result.device.status!=="ONLINE");}catch(error){notify(error.message,true);}finally{setTimeout(()=>{const current=document.querySelector(`[data-hw-test="${button.dataset.hwTest}"]`);if(current)current.disabled=false;},3000);}});
  document.querySelectorAll("[data-hw-delete]").forEach(button=>button.onclick=async()=>{if(!confirm("ยืนยันลบอุปกรณ์นี้?"))return;try{await api(`/api/hardware/devices/${button.dataset.hwDelete}`,{method:"DELETE"});await loadHardware();notify("ลบอุปกรณ์แล้ว");}catch(error){notify(error.message,true);}});
  document.querySelectorAll("[data-hw-alloff]").forEach(button=>button.onclick=async()=>{try{await api(`/api/hardware/devices/${button.dataset.hwAlloff}/relays/all/off`,{method:"POST",body:"{}"});notify("ปิด Relay ทั้งหมดแล้ว");}catch(error){notify(error.message,true);}});
  document.querySelectorAll("[data-hw-relay]").forEach(button=>button.onclick=async()=>{try{await api(`/api/hardware/devices/${button.dataset.hwRelay}/relays/${button.dataset.channel}/state`,{method:"POST",body:JSON.stringify({state:button.dataset.state==="true"})});notify(`Relay ${button.dataset.channel} ${button.dataset.state==="true"?"ON":"OFF"} แล้ว`);}catch(error){notify(error.message,true);}});
  document.querySelectorAll("[data-hw-count]").forEach(select=>select.onchange=async()=>{try{await api(`/api/hardware/devices/${select.dataset.hwCount}/config/relay`,{method:"POST",body:JSON.stringify({relayCount:Number(select.value)})});await loadHardware();notify("เปลี่ยน Relay Count แล้ว");}catch(error){notify(error.message,true);}});
  document.querySelectorAll("[data-hw-polarity]").forEach(select=>select.onchange=async()=>{const deviceId=select.dataset.hwPolarity,device=hardwareDevices.find(item=>item.id===deviceId),activeHigh=select.value==="high";const revert=()=>{select.value=device?.relayActiveHigh?"high":"low";};if(!confirm("เปลี่ยนขั้ว Relay จะสั่งปิด Relay ทุกช่องก่อนเปลี่ยนค่า ต้องการดำเนินการหรือไม่?")){revert();return;}try{await api(`/api/hardware/devices/${deviceId}/config/relay`,{method:"POST",body:JSON.stringify({relayCount:Number(device.relayCount),activeHigh})});await loadHardware();notify("เปลี่ยนขั้ว Relay แล้ว");}catch(error){notify(error.message,true);revert();}});
  document.querySelectorAll("[data-map-save]").forEach(button=>button.onclick=async()=>{const tableId=button.dataset.mapSave,deviceId=$(`[data-map-device="${tableId}"]`).value,relayChannel=Number($(`[data-map-channel="${tableId}"]`).value);try{await api(`/api/hardware/tables/${tableId}/relay`,{method:"PUT",body:JSON.stringify({deviceId:deviceId||null,relayChannel})});await refresh();notify("บันทึกการผูก Relay แล้ว");}catch(error){notify(error.message,true);}});
}
const renderHardware11=render;render=function(){const navButton=$("#hardwareNav");if(navButton)navButton.classList.toggle("hidden",!hardwareAllowed());if(page!=="hardware")return renderHardware11();if(!state||!hardwareAllowed()){page="dashboard";return renderHardware11();}$("#title").textContent="Hardware Manager";$("#clock").textContent=new Date().toLocaleString("th-TH");$("#currentUser").textContent=`${state.user.displayName} (${state.user.role})`;$("#app").innerHTML=hardware();bindHardware();};
const navHardware11=nav;nav=function(){navHardware11();document.querySelectorAll("aside button[data-page]").forEach(button=>button.addEventListener("click",()=>{if(button.dataset.page!=="hardware")stopHardwarePolling();}));const button=$("#hardwareNav");if(button)button.onclick=async()=>{if(!hardwareAllowed())return;page="hardware";await loadHardware();startHardwarePolling();render();};const logout=$("#logout"),oldLogout=logout?.onclick;if(logout)logout.onclick=async event=>{stopHardwarePolling();return oldLogout?.call(logout,event);};};
const tableCardHardware11=tableCardV2;tableCardV2=function(table){let html=tableCardHardware11(table);const reason=!table.hardwareConfigured?"ยังไม่ได้ตั้งค่า Hardware":table.hardwareStatus!=="ONLINE"?"อุปกรณ์ Offline":"";if(reason)html=html.replace(`data-relay="${table.id}"`,`data-relay="${table.id}" disabled title="${reason}"`).replace("</div></div>",`<small class="hardware-table-warning">${reason}</small></div></div>`);return html;};

// Audit Log page — OWNER/MANAGER only. Read-only view over the audit trail every other service
// already writes to (services/audit-log-service.js just exposes it, filtered/paginated).
let auditLogData=null,auditLogFilters={},auditEventTypes=[];
function auditLogAllowed(){return ["OWNER","MANAGER"].includes(state?.user?.role);}
function auditLogQueryString(page){const params=new URLSearchParams();if(auditLogFilters.actorId)params.set("actorId",auditLogFilters.actorId);if(auditLogFilters.event)params.set("event",auditLogFilters.event);if(auditLogFilters.from)params.set("from",auditLogFilters.from);if(auditLogFilters.to)params.set("to",auditLogFilters.to);params.set("page",String(page||1));params.set("pageSize","50");return params.toString();}
async function loadAuditLog(query=""){try{auditLogData=await api(`/api/audit-logs${query?`?${query}`:""}`);}catch(e){notify(e.message,true);}}
async function loadAuditEventTypes(){try{auditEventTypes=(await api("/api/audit-logs/event-types")).items||[];}catch{auditEventTypes=[];}}
async function searchAuditLog(event){event.preventDefault();const data=Object.fromEntries(new FormData(event.target));auditLogFilters={actorId:data.actorId||"",event:data.event||"",from:data.from||"",to:data.to||""};await loadAuditLog(auditLogQueryString(1));render();}
async function goToAuditLogPage(page){await loadAuditLog(auditLogQueryString(page));render();}
function auditLogDetailSummary(entry){const refs=[];if(entry.tableId)refs.push(`โต๊ะ ${entry.tableId}`);if(entry.billId)refs.push(`บิล ${entry.billId}`);if(entry.paymentId)refs.push(`ชำระเงิน ${entry.paymentId}`);if(entry.sessionId)refs.push(`Session ${entry.sessionId}`);const detailsText=entry.details&&Object.keys(entry.details).length?JSON.stringify(entry.details):"";return [refs.join(" · "),detailsText].filter(Boolean).join(" — ")||"-";}
function auditLogPaginationHtml(pagination){if(!pagination||pagination.totalPages<=1)return "";return `<div class="actions" style="margin-top:12px"><button type="button" class="outline" id="auditLogPrev" ${pagination.page<=1?"disabled":""}>← หน้าก่อนหน้า</button><span class="muted"> หน้า ${pagination.page}/${pagination.totalPages} </span><button type="button" class="outline" id="auditLogNext" ${pagination.page>=pagination.totalPages?"disabled":""}>หน้าถัดไป →</button></div>`;}
function auditlog(){const result=auditLogData||{items:[],pagination:{page:1,total:0,totalPages:1}};const eventOptions=auditEventTypes.map(e=>`<option value="${escapeHtml(e)}" ${auditLogFilters.event===e?"selected":""}>${escapeHtml(e)}</option>`).join("");return `<div class="card"><h3>ประวัติการใช้งานระบบ</h3><form id="auditLogFilterForm" class="two"><input name="actorId" placeholder="ค้นหาผู้ดำเนินการ" value="${escapeHtml(auditLogFilters.actorId||"")}"><select name="event"><option value="">ทุกประเภทเหตุการณ์</option>${eventOptions}</select><input name="from" type="date" value="${escapeHtml(auditLogFilters.from||"")}"><input name="to" type="date" value="${escapeHtml(auditLogFilters.to||"")}"><button>ค้นหา</button></form><p class="muted">พบ ${result.pagination.total} รายการ · เรียงล่าสุดก่อน${historyScopeNote(result.scope)}</p><table><tr><th>เวลา</th><th>เหตุการณ์</th><th>ผู้ดำเนินการ</th><th>รายละเอียด</th></tr>${result.items.map(entry=>`<tr><td>${new Date(entry.occurredAt).toLocaleString("th-TH")}</td><td>${escapeHtml(entry.event||"-")}</td><td>${escapeHtml(entry.actorId||entry.userId||"UNKNOWN")}</td><td><small>${escapeHtml(auditLogDetailSummary(entry))}</small></td></tr>`).join("")||`<tr><td colspan="4" class="muted">ไม่พบรายการตามเงื่อนไข</td></tr>`}</table>${auditLogPaginationHtml(result.pagination)}</div>`;}
// Audit Log now lives as a tab inside the Settings page (not its own top-level nav item) —
// visiting Settings always resets to the "ทั่วไป" tab; switching to "ประวัติการใช้งาน" lazily
// loads the data (not preloaded with the rest of Settings, since most visits won't need it).
const navSettingsAuditTab1=nav;nav=function(){navSettingsAuditTab1();const settingsButton=document.querySelector('aside button[data-page="settings"]');if(settingsButton)settingsButton.onclick=async()=>{page="settings";settingsTabView="general";
  // allSettled, not all: a non-OWNER/MANAGER role 403s on loadStaff/loadSessions (tabs they won't
  // see anyway per settings()'s own role check) — that must not block "บัญชีของฉัน" from rendering.
  await Promise.allSettled([loadBackups(),loadStaff(),loadSessions()]);render();};};
const bindSettingsAuditTab1=bind;bind=function(){
  bindSettingsAuditTab1();
  document.querySelectorAll("[data-settings-tab]").forEach(button=>button.onclick=async()=>{
    settingsTabView=button.dataset.settingsTab;
    if(settingsTabView==="auditlog"&&auditLogAllowed()){auditLogFilters={};await Promise.all([loadAuditEventTypes(),loadAuditLog(auditLogQueryString(1))]);}
    if(settingsTabView==="coupons"&&couponAllowed())await loadCoupons();
    if(settingsTabView==="aibridge"&&typeof loadAiBridgeStatus==="function")await loadAiBridgeStatus();
    render();
  });
  const form=$("#auditLogFilterForm");if(form)form.onsubmit=searchAuditLog;
  $("#auditLogPrev")&&($("#auditLogPrev").onclick=()=>goToAuditLogPage((auditLogData?.pagination?.page||1)-1));
  $("#auditLogNext")&&($("#auditLogNext").onclick=()=>goToAuditLogPage((auditLogData?.pagination?.page||1)+1));
};

// "แยกบิลสั่งของ" — pay for a table's already-confirmed orders right now, without closing the
// table or interrupting the running time charge. See CombinedBillingService#createTableOrdersBill.
function tableOrdersBillableOrders(tableId){const table=state.tables.find(item=>String(item.id)===String(tableId));return (state.posOrders||[]).filter(order=>order.status==="CONFIRMED"&&order.billingStatus==="UNBILLED"&&String(order.tableId)===String(tableId)&&order.tableSessionId===table?.runtimeSessionId);}
const tableCardOrdersBill9d=tableCardV2;tableCardV2=function(table){const html=tableCardOrdersBill9d(table);if(table.status==="free"||!tableOrdersBillableOrders(table.id).length)return html;return html.replace('<button class="outline" data-relay=',`<button class="outline" data-orders-bill="${table.id}">แยกบิลสั่งของ</button><button class="outline" data-relay=`);};
function openOrdersBillPaymentConfirmation(bill,payment){openModal(`<h3>ยืนยันรับชำระ</h3><p>บิล <b>${escapeHtml(bill.number)}</b></p><div class="total">ยอดรับชำระ ${money(payment.amount)}</div><p class="muted">โต๊ะจะยังคงเล่นต่อได้ตามปกติหลังยืนยัน</p><div class="actions"><button id="confirmOrdersPay">ยืนยันรับชำระ</button><button class="outline" id="cancelOrdersPay">ยกเลิกรายการชำระ</button></div>`);$("#confirmOrdersPay").onclick=async()=>{try{await api(`/api/payments/${payment.id}/confirm`,{method:"POST"});closeModal();await refresh();notify("รับชำระค่าสั่งของแล้ว");offerPrint(bill.id);}catch(error){notify(error.message,true);}};$("#cancelOrdersPay").onclick=async()=>{try{await api(`/api/payments/${payment.id}/cancel`,{method:"POST"});closeModal();await refresh();notify("ยกเลิกรายการชำระแล้ว");}catch(error){notify(error.message,true);}};}
function ordersBillDialog(tableId){
  const orders=tableOrdersBillableOrders(tableId);
  if(!orders.length)return notify("ไม่มีรายการที่ยืนยันแล้วให้แยกบิล",true);
  const rows=orders.map(order=>`<label class="checkbox-line"><input type="checkbox" class="orders-bill-select" value="${order.id}" checked> <span><b>${escapeHtml(order.orderNumber)}</b> — ${money(order.total)}<br><small class="muted">${(order.items||[]).map(item=>`${escapeHtml(item.name||item.sku||"-")} ×${Number(item.quantity)||0}`).join(", ")||"-"}</small></span></label>`).join("");
  openModal(`<h3>แยกบิลสั่งของ</h3><p class="muted">เลือกรายการที่จะคิดเงินตอนนี้ โต๊ะจะยังคงเล่นต่อได้ตามปกติ</p>${rows}<div class="total" id="ordersBillTotal">รวม ${money(orders.reduce((s,o)=>s+Number(o.total||0),0))}</div><label>วิธีชำระเงิน</label><select id="ordersBillPaymentMethod"><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="qr">QR Payment</option></select><div class="actions"><button class="outline" id="cancelOrdersBill">กลับ</button><button class="success" id="confirmOrdersBill">ยืนยันแยกบิล</button></div>`);
  const recomputeTotal=()=>{const selected=[...document.querySelectorAll(".orders-bill-select:checked")].map(el=>el.value);const total=orders.filter(o=>selected.includes(o.id)).reduce((s,o)=>s+Number(o.total||0),0);$("#ordersBillTotal").textContent=`รวม ${money(total)}`;};
  document.querySelectorAll(".orders-bill-select").forEach(el=>el.onchange=recomputeTotal);
  $("#cancelOrdersBill").onclick=closeModal;
  $("#confirmOrdersBill").onclick=async()=>{
    const orderIds=[...document.querySelectorAll(".orders-bill-select:checked")].map(el=>el.value);
    if(!orderIds.length)return notify("กรุณาเลือกอย่างน้อย 1 รายการ",true);
    const button=$("#confirmOrdersBill");button.disabled=true;
    try{
      const created=await api(`/api/tables/${tableId}/orders/create-bill`,{method:"POST",body:JSON.stringify({orderIds,paymentMethod:$("#ordersBillPaymentMethod").value})});
      closeModal();await refresh();openOrdersBillPaymentConfirmation(created.bill,created.payment);
    }catch(error){notify(error.message,true);button.disabled=false;}
  };
}
const bindOrdersBill9d=bind;bind=function(){bindOrdersBill9d();document.querySelectorAll("[data-orders-bill]").forEach(button=>button.onclick=()=>ordersBillDialog(button.dataset.ordersBill));};
// Split-payment breakdown card: attributed from actual payment records, so a cash+transfer split
// bill correctly counts toward BOTH methods (unlike bill.paymentMethod, which just reads "mixed").
const METHOD_LABELS9g={cash:"เงินสด",transfer:"โอนเงิน",qr:"QR Payment"};
const reportsPaymentBreakdown9g=reports;reports=function(){const base=reportsPaymentBreakdown9g();if(!analytics||!analytics.paymentMethodBreakdown?.length)return base;const rows=analytics.paymentMethodBreakdown.map(entry=>`<div class="item"><span>${escapeHtml(METHOD_LABELS9g[entry.method]||entry.method)}</span><span>${money(entry.amount)} · ${entry.count} บิล · ${entry.percent}%</span></div>`).join("");return base+`<div class="card" style="margin-top:18px"><h3>แยกตามวิธีชำระเงิน</h3><div class="movement-list">${rows}</div></div>`;};
// The reports page rebuilds its chart on every render, so the tooltip handlers have to be re-bound
// with it — same override pattern every other late feature in this file uses.
const bindProfitChart11=bind;bind=function(){bindProfitChart11();bindProfitChart();};
// Column filters are attached after every render because both tables are rebuilt from scratch on
// each row action; bindColumnFilters also re-applies the remembered values so a filtered view
// survives editing a member or toggling a product.
const bindColumnFilters11=bind;bind=function(){bindColumnFilters11();bindColumnFilters("#membersTable","members");bindColumnFilters("#productsTable","products");};

// Happy Hour is now billed per time-of-day segment, so "ค่าบริการโต๊ะ" as a single number no longer
// tells the customer how it was reached. Replace that one row with a line per rate period, each
// naming its own rate — the point of the change is that the price is explainable at the counter.
// The lines come from bill.rateSegments, frozen when the session closed, so a reprint months later
// still shows the rates that were actually charged rather than today's rules.
const baht2=n=>{const value=Number(n)||0;return `฿${value.toLocaleString("th-TH",{minimumFractionDigits:Number.isInteger(value)?0:2,maximumFractionDigits:2})}`;};
function rateSegmentRows9h(bill){
  const clock=iso=>new Date(iso).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit"});
  return (bill.rateSegments||[]).map(segment=>{
    const minutes=Math.round(segment.seconds/60);
    const label=segment.ruleName?` · ${escapeHtml(segment.ruleName)}`:"";
    const paused=segment.pausedSeconds?` · พัก ${Math.round(segment.pausedSeconds/60)} น.`:"";
    return `<tr><td>${clock(segment.from)}–${clock(segment.to)}<br><small>${baht2(segment.rateSatang/100)}/ชม. · ${minutes} นาที${paused}${label}</small></td><td class="right">${baht2(segment.satang/100)}</td></tr>`;
  }).join("");
}
const printBillRates9h=printBill;printBill=function(id){
  const bill=state.bills.find(item=>item.id===id);
  if(!bill)return printBillRates9h(id);
  const segments=Array.isArray(bill.rateSegments)?bill.rateSegments:[];
  // Itemise ONLY when the session really spanned more than one rate. Someone who played entirely
  // inside a single rate gets the plain "ค่าบริการโต๊ะ" row they have always had — a time breakdown
  // of one line explains nothing and only makes a 58mm receipt longer.
  const itemise=segments.length>=2;
  // The bill rounds its grand total up to a whole baht, so the lines above it can end in satang and
  // fall short of it — ฿728.34 of table time printed under a ฿729.00 total. That gap was invisible
  // while the table charge was one row; with the charge itemised a customer WILL add the lines up.
  // Print the rounding as its own row so the receipt reconciles to the satang.
  const roundingSatang=Math.round((Number(bill.total||0)-(Number(bill.playAmount||0)+Number(bill.foodAmount||0)))*100);
  if(!itemise)return printBillRates9h(id);
  const open=window.open;
  window.open=function(...args){
    const popup=open.apply(window,args);
    if(!popup)return popup;
    const write=popup.document.write.bind(popup.document);
    popup.document.write=html=>{
      let out=String(html);
      if(itemise)out=out.replace(`<tr><td>ค่าบริการโต๊ะ</td><td class="right">${money(bill.playAmount)}</td></tr>`,rateSegmentRows9h(bill));
      if(roundingSatang)out=out.replace(`</table><div class="line"></div><table class="total">`,
        `<tr><td>ปัดเศษ</td><td class="right">${roundingSatang>0?"+":"-"}${baht2(Math.abs(roundingSatang)/100)}</td></tr></table><div class="line"></div><table class="total">`);
      write(out);
    };
    return popup;
  };
  try{return printBillRates9h(id);}finally{window.open=open;}
};

// Booking for a member should not ask staff to retype the name and phone the member record already
// holds — that is how a booking ends up under a misspelling of a customer who is already in the
// system. Selecting a member fills both fields from the record and locks them.
//
// The one thing that cannot be filled is a phone the member does not have. A phone reservation is
// unusable without a number to call back, so that field stays open, stays required, and says why.
function applyReservationMember10f(member){
  const form=$("#reservationForm"); if(!form)return;
  const nameField=form.elements.customerName, phoneField=form.elements.phone;
  const hint=$("#reservationMemberPhoneHint"), clear=$("#reservationMemberClear");
  if(!member){
    [nameField,phoneField].forEach(field=>{if(!field)return;field.readOnly=false;field.value="";field.required=true;field.classList.remove("prefilled");});
    if(hint)hint.textContent="";
    if(clear)clear.classList.add("hidden");
    return;
  }
  const name=member.displayName||member.name||"", phone=String(member.phone||"").trim();
  if(nameField){nameField.value=name;nameField.readOnly=true;nameField.required=true;nameField.classList.add("prefilled");}
  if(phoneField){
    phoneField.value=phone;
    phoneField.readOnly=Boolean(phone);
    phoneField.required=true;                       // required either way — the server enforces it too
    phoneField.classList.toggle("prefilled",Boolean(phone));
  }
  if(hint)hint.textContent=phone?"":"สมาชิกรายนี้ไม่มีเบอร์โทรในระบบ — กรุณากรอกเบอร์โทรเพื่อยืนยันการจอง";
  if(clear)clear.classList.remove("hidden");
  if(!phone&&phoneField)phoneField.focus();
}
const bindReservationMemberFill10f=bind;bind=function(){bindReservationMemberFill10f();
  const clear=$("#reservationMemberClear");
  if(clear)clear.onclick=()=>{const id=$("#reservationMemberId"),search=$("#reservationMemberSearch"),results=$("#reservationMemberResults");
    if(id)id.value="";if(search)search.value="";if(results)results.textContent="";
    applyReservationMember10f(null);};
};
// The banner half of the table-free signal. The popup interrupts; this does not — it sits above the
// table cards on the two screens staff actually watch, so a reservation that could be seated right
// now is visible even to someone who dismissed the popup or was mid-checkout when it fired.
// Server-filtered: state.waitingReservations only contains reservations that have a table free for
// them this instant, so the button here can never be offered against a full floor.
function waitingReservationBanner(){
  const items=state.waitingReservations||[];
  if(!items.length||!["OWNER","MANAGER","CASHIER"].includes(state.user.role))return "";
  const rows=items.map(item=>`<div class="item"><span><b>${escapeHtml(item.customerName||"")}</b>${item.memberCode?` · ${escapeHtml(item.memberCode)}`:""}<br><small>${escapeHtml(item.reservationNumber||"")} · ${escapeHtml(item.phone||"")}${item.deferCount?` · เลื่อนมาแล้ว ${item.deferCount} ครั้ง`:""}${item.status==="WAITING_TABLE"?" · รอโต๊ะอยู่":""}</small></span><span><small>ว่าง: ${escapeHtml(item.availableTableName||"-")}</small> <button class="success" data-waiting-open="${escapeHtml(item.reservationId)}">เปิดทันที</button></span></div>`).join("");
  return `<div class="card waiting-reservations"><h3>ลูกค้าจองรออยู่ ${items.length} ราย · มีโต๊ะว่างแล้ว</h3><div class="movement-list">${rows}</div></div>`;
}
const tablesWaiting10e=tables;tables=function(){return waitingReservationBanner()+tablesWaiting10e();};
const dashboardWaiting10e=dashboard;dashboard=function(){return waitingReservationBanner()+dashboardWaiting10e();};
const bindWaiting10e=bind;bind=function(){bindWaiting10e();document.querySelectorAll("[data-waiting-open]").forEach(button=>button.onclick=async()=>{
  button.disabled=true;
  const id=button.dataset.waitingOpen;
  const item=(state.waitingReservations||[]).find(entry=>entry.reservationId===id);
  try{
    const result=await submitReservationDecision(item||{reservationId:id},"open-now");
    await refresh();render();
    // openNow falls back to WAITING_TABLE when the table was taken between render and click; say so
    // rather than reporting a success that did not happen.
    notify(result?.table?`เปิด ${result.table.name} ให้ ${item?.customerName||"ลูกค้า"} แล้ว`:"โต๊ะถูกใช้ไปก่อนแล้ว — การจองถูกตั้งเป็นรอโต๊ะ",!result?.table);
  }catch(error){notify(error.message,true);button.disabled=false;}
});};


// ---- คูปอง (Sprint 11.2) -------------------------------------------------------------------
// The tab loads its own data on first click, the same way ประวัติการใช้งาน does — most visits to
// Settings have nothing to do with coupons, so this stays out of the initial Settings load.
let couponData=null;
function couponAllowed(){return ["OWNER","MANAGER"].includes(state?.user?.role);}
async function loadCoupons(){try{couponData=(await api("/api/coupons")).items||[];}catch(error){notify(error.message,true);couponData=couponData||[];}}
// The whole backend speaks integer satang; the form speaks baht, because that is what the owner
// types on a voucher. The conversion happens here and nowhere else.
const toSatang=baht=>Math.round(Number(baht||0)*100);
const COUPON_SCOPES={TABLE_CHARGE:"ค่าโต๊ะ",PRODUCTS:"อาหาร/เครื่องดื่ม",WHOLE_BILL:"ทั้งบิล"};
const COUPON_STATUSES={DRAFT:"ร่าง",ACTIVE:"ใช้งานอยู่",PAUSED:"หยุดชั่วคราว",EXPIRED:"หมดอายุ",DEPLETED:"ใช้ครบแล้ว"};
const COUPON_CHANNELS={TABLE:"โต๊ะ",WALK_IN:"ขายหน้าร้าน"};
const COUPON_REDEMPTION_STATUSES={RESERVED:"จองสิทธิ์ไว้",APPLIED:"ใช้แล้ว",RELEASED:"คืนสิทธิ์"};
function couponDiscountLabel(coupon){return coupon.discountType==="PERCENT"?`${coupon.discountValue}%${coupon.maxDiscountSatang?` (ไม่เกิน ${money(coupon.maxDiscountSatang/100)})`:""}`:money(coupon.discountValue/100);}
function couponQuotaLabel(coupon){return coupon.remainingQuota===null||coupon.remainingQuota===undefined?"ไม่จำกัด":`${coupon.remainingQuota}`;}
function couponFind(id){return (couponData||[]).find(coupon=>coupon.id===id)||null;}
// A coupon that has been claimed even once can no longer change what it is worth — past redemptions
// keep their own snapshot, so repricing it would quietly make one name mean two different things.
function couponLocked(coupon){return Boolean((coupon.summary?.applied||0)+(coupon.summary?.reserved||0));}
function couponRow(coupon){
  const actions=[`<button class="outline" data-coupon-edit="${coupon.id}">แก้ไข</button>`];
  if(coupon.status==="ACTIVE")actions.push(`<button class="outline" data-coupon-pause="${coupon.id}">หยุดชั่วคราว</button>`);
  if(["DRAFT","PAUSED"].includes(coupon.status))actions.push(`<button data-coupon-activate="${coupon.id}">เปิดใช้งาน</button>`);
  if(coupon.codeMode==="UNIQUE")actions.push(`<button class="outline" data-coupon-codes="${coupon.id}">ใบคูปอง</button>`);
  actions.push(`<button class="outline" data-coupon-usage="${coupon.id}">การใช้งาน</button>`);
  return `<tr><td>${escapeHtml(coupon.name)}</td><td>${coupon.codeMode==="UNIQUE"?`<small class="muted">ใบต่อใบ</small>`:`<code>${escapeHtml(coupon.code||"-")}</code>`}</td><td>${couponDiscountLabel(coupon)}</td><td>${COUPON_SCOPES[coupon.scope]||coupon.scope}</td><td>${(coupon.channels||[]).map(channel=>COUPON_CHANNELS[channel]||channel).join(" + ")}</td><td><small>${escapeHtml(coupon.startsAt||"-")} → ${escapeHtml(coupon.endsAt||"ไม่กำหนด")}</small></td><td>${couponQuotaLabel(coupon)}</td><td>${coupon.summary?.applied||0}${coupon.summary?.reserved?` <small class="muted">(+${coupon.summary.reserved} จองไว้)</small>`:""}</td><td><span class="badge ${coupon.status==="ACTIVE"?"playing":"free"}">${COUPON_STATUSES[coupon.status]||coupon.status}</span></td><td><div class="actions">${actions.join("")}</div></td></tr>`;
}
function coupons(){
  const items=couponData||[];
  const given=items.reduce((sum,coupon)=>sum+Number(coupon.summary?.discountSatang||0),0);
  return `<div class="card"><h3>คูปองส่วนลด</h3>
<p class="muted">คูปองใช้ได้เฉพาะสมาชิกเท่านั้น และใช้ร่วมกับการแลกแต้มในบิลเดียวกันไม่ได้ · สิทธิ์จะถูกจองตั้งแต่ตอนเปิดโต๊ะหรือเริ่มบิลขายหน้าร้าน แล้วตัดจริงเมื่อชำระเงิน ถ้ายกเลิกบิลสิทธิ์จะคืนอัตโนมัติ</p>
<div class="actions"><button id="couponCreate">+ สร้างคูปอง</button><button class="outline" id="couponReload">↻ โหลดใหม่</button></div>
<p class="muted" style="margin-top:12px">ทั้งหมด ${items.length} คูปอง · ส่วนลดที่ให้ไปแล้วรวม ${money(given/100)}</p>
<table><tr><th>ชื่อ</th><th>โค้ด</th><th>ส่วนลด</th><th>ใช้กับ</th><th>ใช้ได้ที่</th><th>ช่วงเวลา</th><th>คงเหลือ</th><th>ใช้แล้ว</th><th>สถานะ</th><th></th></tr>${items.map(couponRow).join("")||`<tr><td colspan="10" class="muted">ยังไม่มีคูปอง — กด "สร้างคูปอง" เพื่อเริ่ม</td></tr>`}</table></div>`;
}
function couponFormHtml(coupon){
  const editing=Boolean(coupon),data=coupon||{},locked=editing&&couponLocked(data);
  const channels=data.channels||["TABLE"];
  const option=(value,label,selected)=>`<option value="${value}" ${selected===value?"selected":""}>${label}</option>`;
  return `<h3>${editing?"แก้ไขคูปอง":"สร้างคูปอง"}</h3>
${locked?`<p class="muted">คูปองนี้ถูกใช้ไปแล้ว — แก้ชื่อ ช่วงเวลา และเงื่อนไขการใช้ได้ แต่เปลี่ยนมูลค่าส่วนลดหรือขอบเขตไม่ได้ เพราะบิลเก่าจะกลายเป็นคนละความหมาย</p>`:""}
<form id="couponForm" class="form">
<label>ชื่อคูปอง (ชื่อนี้จะขึ้นบนใบเสร็จ)</label><input name="name" required value="${escapeHtml(data.name||"")}">
${editing?"":`<label>รูปแบบโค้ด</label><select name="codeMode" id="couponCodeMode">${option("SHARED","โค้ดเดียว ใช้ร่วมกันทุกคน","SHARED")}${option("UNIQUE","คูปองใบต่อใบ (สุ่มโค้ดแยกแต่ละใบ)","SHARED")}</select>`}
<div id="couponSharedFields" ${editing&&data.codeMode==="UNIQUE"?'style="display:none"':""}><label>โค้ด${editing?"":" (เว้นว่างไว้ให้ระบบสุ่มให้)"}</label><input name="code" ${editing?"disabled":""} value="${escapeHtml(data.code||"")}" placeholder="เช่น SNK2026"></div>
${editing?"":`<div id="couponUniqueFields" style="display:none"><label>จำนวนใบคูปองที่จะพิมพ์</label><input name="codeCount" type="number" min="0" max="2000" value="0"><small class="muted">สร้างเพิ่มทีหลังได้จากปุ่ม "ใบคูปอง" · จำนวนใบคือโควตาของคูปองแบบนี้</small></div>`}
<label>ประเภทส่วนลด</label><select name="discountType" id="couponDiscountType" ${locked?"disabled":""}>${option("FIXED","ลดเป็นจำนวนเงิน (บาท)",data.discountType||"FIXED")}${option("PERCENT","ลดเป็นเปอร์เซ็นต์",data.discountType||"FIXED")}</select>
<label id="couponValueLabel">มูลค่าส่วนลด</label><input name="discountValue" type="number" min="1" step="1" required ${locked?"disabled":""} value="${data.discountType==="PERCENT"?(data.discountValue||""):(data.discountValue?data.discountValue/100:"")}">
<div id="couponMaxField" ${data.discountType==="PERCENT"?"":'style="display:none"'}><label>ส่วนลดสูงสุด (บาท)</label><input name="maxDiscount" type="number" min="1" step="1" ${locked?"disabled":""} value="${data.maxDiscountSatang?data.maxDiscountSatang/100:""}"><small class="muted">จำเป็นสำหรับส่วนลดแบบเปอร์เซ็นต์ — กันไม่ให้บิลยาว ๆ ลดเกินที่ตั้งใจ</small></div>
<label>ใช้ลดกับ</label><select name="scope" id="couponScope" ${locked?"disabled":""}>${option("TABLE_CHARGE","ค่าโต๊ะ",data.scope||"WHOLE_BILL")}${option("PRODUCTS","อาหาร/เครื่องดื่ม",data.scope||"WHOLE_BILL")}${option("WHOLE_BILL","ทั้งบิล",data.scope||"WHOLE_BILL")}</select>
<label>ใช้ได้ที่</label>
<label class="checkbox-line"><input type="checkbox" name="channels" value="TABLE" ${channels.includes("TABLE")?"checked":""}> โต๊ะสนุกเกอร์</label>
<label class="checkbox-line"><input type="checkbox" name="channels" value="WALK_IN" id="couponChannelWalkIn" ${channels.includes("WALK_IN")?"checked":""}> ขายหน้าร้าน (ไม่ได้เปิดโต๊ะ)</label>
<small class="muted" id="couponChannelNote">คูปองที่ลด "ค่าโต๊ะ" ใช้กับการขายหน้าร้านไม่ได้ เพราะบิลหน้าร้านไม่มีค่าโต๊ะให้ลด</small>
<label>ยอดขั้นต่ำ (บาท)</label><input name="minSpend" type="number" min="0" step="1" value="${data.minSpendSatang?data.minSpendSatang/100:0}"><small class="muted">ถ้ายอดไม่ถึงตอนคิดเงิน ระบบจะคืนคูปองให้ลูกค้าและปล่อยบิลผ่านตามปกติ ไม่บล็อกการชำระเงิน</small>
<label>วันเริ่มใช้</label><input name="startsAt" type="date" value="${escapeHtml(data.startsAt||"")}">
<label>วันสุดท้ายที่ใช้ได้</label><input name="endsAt" type="date" value="${escapeHtml(data.endsAt||"")}"><small class="muted">ใช้ได้ถึงสิ้นวันนั้น · เว้นว่าง = ไม่มีวันหมดอายุ</small>
<div id="couponQuotaField" ${(editing?data.codeMode:"SHARED")==="UNIQUE"?'style="display:none"':""}><label>โควตารวม (สิทธิ์)</label><input name="totalQuota" type="number" min="0" step="1" value="${data.totalQuota||0}"><small class="muted">0 = ไม่จำกัด</small></div>
<label>จำกัดต่อสมาชิก (ครั้ง)</label><input name="perMemberLimit" type="number" min="0" step="1" ${editing?"":'data-auto-default="1"'} value="${data.perMemberLimit??1}"><small class="muted">0 = ไม่จำกัด · โค้ดที่ใช้ร่วมกันเริ่มต้นที่ 1 ครั้ง คูปองใบต่อใบเริ่มต้นที่ไม่จำกัด เพราะแต่ละใบใช้ได้ครั้งเดียวอยู่แล้ว</small>
${editing?"":`<label>สถานะเริ่มต้น</label><select name="status">${option("DRAFT","ร่าง (ยังใช้ไม่ได้)","DRAFT")}${option("ACTIVE","เปิดใช้งานทันที","DRAFT")}</select>`}
<button>${editing?"บันทึกการแก้ไข":"สร้างคูปอง"}</button></form>`;
}
// Keeps the form honest about the three combinations the service refuses outright, so the owner
// finds out while filling the form in rather than on submit.
function bindCouponForm(coupon){
  const form=$("#couponForm"),editing=Boolean(coupon);
  const codeMode=()=>editing?(coupon.codeMode||"SHARED"):($("#couponCodeMode")?.value||"SHARED");
  const sync=()=>{
    const unique=codeMode()==="UNIQUE";
    if($("#couponSharedFields"))$("#couponSharedFields").style.display=unique?"none":"";
    if($("#couponUniqueFields"))$("#couponUniqueFields").style.display=unique?"":"none";
    if($("#couponQuotaField"))$("#couponQuotaField").style.display=unique?"none":"";
    const percent=$("#couponDiscountType").value==="PERCENT";
    $("#couponMaxField").style.display=percent?"":"none";
    $("#couponValueLabel").textContent=percent?"ส่วนลด (%)":"มูลค่าส่วนลด (บาท)";
    // A table-charge coupon on a walk-in sale could only ever discount zero, so the two controls
    // lock each other out instead of letting the owner build a coupon that does nothing.
    const walkIn=$("#couponChannelWalkIn").checked,scope=$("#couponScope");
    const tableChargeOption=[...scope.options].find(entry=>entry.value==="TABLE_CHARGE");
    if(tableChargeOption){tableChargeOption.disabled=walkIn;if(walkIn&&scope.value==="TABLE_CHARGE")scope.value="WHOLE_BILL";}
    $("#couponChannelNote").style.color=walkIn&&scope.value==="TABLE_CHARGE"?"#f87171":"";
    // Follow the service's own per-member default as the code mode changes, until the owner types
    // their own number — otherwise a unique-voucher coupon would silently be created with the
    // shared-code default of 1, which means something quite different.
    const limit=form.querySelector('[data-auto-default]');
    if(limit)limit.value=unique?"0":"1";
  };
  ["#couponCodeMode","#couponDiscountType","#couponScope","#couponChannelWalkIn"].forEach(selector=>{const element=$(selector);if(element)element.onchange=sync;});
  const limitInput=form.querySelector('[data-auto-default]');
  if(limitInput)limitInput.oninput=()=>limitInput.removeAttribute("data-auto-default");
  sync();
  form.onsubmit=async event=>{
    event.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    const channels=[...form.querySelectorAll('input[name="channels"]:checked')].map(input=>input.value);
    if(!channels.length)return notify("เลือกอย่างน้อยหนึ่งช่องทางที่ใช้คูปองได้",true);
    const percent=data.discountType==="PERCENT";
    const payload={name:data.name,scope:data.scope,channels,minSpendSatang:toSatang(data.minSpend),startsAt:data.startsAt||undefined,endsAt:data.endsAt||"",perMemberLimit:Number(data.perMemberLimit||0)};
    if(codeMode()!=="UNIQUE")payload.totalQuota=Number(data.totalQuota||0);
    // Locked coupons keep their frozen rule: sending it back at all would only risk a rounding
    // round-trip disagreeing with what is stored and being refused as an edit.
    if(!(editing&&couponLocked(coupon)))Object.assign(payload,{discountType:data.discountType,discountValue:percent?Number(data.discountValue):toSatang(data.discountValue),maxDiscountSatang:percent?toSatang(data.maxDiscount):null});
    if(!editing)Object.assign(payload,{codeMode:data.codeMode,code:data.code||"",codeCount:Number(data.codeCount||0),status:data.status});
    try{
      await api(editing?`/api/coupons/${coupon.id}`:"/api/coupons",{method:editing?"PATCH":"POST",body:JSON.stringify(payload)});
      closeModal();await loadCoupons();render();notify(editing?"บันทึกคูปองแล้ว":"สร้างคูปองแล้ว");
    }catch(error){notify(error.message,true);}
  };
}
function openCouponForm(coupon){openModal(couponFormHtml(coupon));bindCouponForm(coupon);}
async function openCouponCodes(couponId){
  const coupon=couponFind(couponId);
  try{
    const result=await api(`/api/coupons/${couponId}/codes`);
    const labels={UNUSED:"ยังไม่ใช้",RESERVED:"จองไว้",USED:"ใช้แล้ว",VOID:"ยกเลิก"};
    const rows=result.items.map(entry=>`<tr><td><code>${escapeHtml(entry.code)}</code></td><td>${labels[entry.status]||entry.status}</td><td><small>${new Date(entry.createdAt).toLocaleDateString("th-TH")}</small></td></tr>`).join("");
    openModal(`<h3>ใบคูปอง — ${escapeHtml(coupon?.name||"")}</h3><p class="muted">ทั้งหมด ${result.items.length} ใบ · เหลือใช้ได้ ${result.items.filter(entry=>entry.status==="UNUSED").length} ใบ</p>
<form id="couponCodeBatchForm" class="two"><input name="count" type="number" min="1" max="2000" placeholder="จำนวนใบที่จะสร้างเพิ่ม" required><button>สร้างเพิ่ม</button></form>
<p class="muted">โค้ดที่สร้างแล้วจะไม่ถูกสร้างซ้ำ — พิมพ์ใบใหม่ได้โดยไม่ต้องกลัวโค้ดชนกับใบที่แจกไปแล้ว</p>
<div style="max-height:45vh;overflow:auto"><table><tr><th>โค้ด</th><th>สถานะ</th><th>สร้างเมื่อ</th></tr>${rows||`<tr><td colspan="3" class="muted">ยังไม่มีใบคูปอง</td></tr>`}</table></div>`);
    $("#couponCodeBatchForm").onsubmit=async event=>{
      event.preventDefault();
      try{await api(`/api/coupons/${couponId}/codes`,{method:"POST",body:JSON.stringify({count:Number(new FormData(event.target).get("count"))})});await loadCoupons();await openCouponCodes(couponId);notify("สร้างใบคูปองเพิ่มแล้ว");render();}catch(error){notify(error.message,true);}
    };
  }catch(error){notify(error.message,true);}
}
async function openCouponUsage(couponId){
  const coupon=couponFind(couponId);
  try{
    const result=await api(`/api/coupons/${couponId}/redemptions`);
    const rows=result.items.map(entry=>{
      const member=state.members.find(item=>item.id===entry.memberId);
      return `<tr><td><small>${new Date(entry.reservedAt).toLocaleString("th-TH")}</small></td><td>${escapeHtml(member?.displayName||member?.name||entry.memberId||"-")}</td><td><code>${escapeHtml(entry.code||"-")}</code></td><td>${COUPON_CHANNELS[entry.channel]||entry.channel||"-"}</td><td>${entry.status==="APPLIED"?money(entry.discountSatang/100):"-"}</td><td>${COUPON_REDEMPTION_STATUSES[entry.status]||entry.status}${entry.releaseReason?`<br><small class="muted">${escapeHtml(entry.releaseReason)}</small>`:""}</td></tr>`;
    }).join("");
    openModal(`<h3>การใช้งาน — ${escapeHtml(coupon?.name||"")}</h3>
<p class="muted">ใช้จริง ${result.summary.applied} ครั้ง · จองไว้ ${result.summary.reserved} · คืนสิทธิ์ ${result.summary.released} · สมาชิก ${result.summary.members} คน · ส่วนลดรวม ${money(result.summary.discountSatang/100)}</p>
<div style="max-height:45vh;overflow:auto"><table><tr><th>เวลา</th><th>สมาชิก</th><th>โค้ด</th><th>ช่องทาง</th><th>ส่วนลด</th><th>สถานะ</th></tr>${rows||`<tr><td colspan="6" class="muted">ยังไม่มีการใช้งาน</td></tr>`}</table></div>`);
  }catch(error){notify(error.message,true);}
}
async function setCouponStatus(couponId,status){
  try{await api(`/api/coupons/${couponId}/status`,{method:"PATCH",body:JSON.stringify({status})});await loadCoupons();render();notify(status==="ACTIVE"?"เปิดใช้งานคูปองแล้ว":"หยุดคูปองชั่วคราวแล้ว");}catch(error){notify(error.message,true);}
}
const bindCouponTab=bind;bind=function(){
  bindCouponTab();
  if($("#couponCreate"))$("#couponCreate").onclick=()=>openCouponForm(null);
  if($("#couponReload"))$("#couponReload").onclick=async()=>{await loadCoupons();render();};
  document.querySelectorAll("[data-coupon-edit]").forEach(button=>button.onclick=()=>openCouponForm(couponFind(button.dataset.couponEdit)));
  document.querySelectorAll("[data-coupon-pause]").forEach(button=>button.onclick=()=>setCouponStatus(button.dataset.couponPause,"PAUSED"));
  document.querySelectorAll("[data-coupon-activate]").forEach(button=>button.onclick=()=>setCouponStatus(button.dataset.couponActivate,"ACTIVE"));
  document.querySelectorAll("[data-coupon-codes]").forEach(button=>button.onclick=()=>openCouponCodes(button.dataset.couponCodes));
  document.querySelectorAll("[data-coupon-usage]").forEach(button=>button.onclick=()=>openCouponUsage(button.dataset.couponUsage));
};


// ---- คูปองในการขายจริง (Sprint 11.3) ---------------------------------------------------------
// A coupon is claimed when the table opens, not at checkout, so the quota is held for the whole
// session. The field stays disabled until a member is chosen — coupons are members-only, and the
// service refuses a non-member anyway; this is the usability half of the same rule.
const startDialogCoupon11=startDialog;startDialog=function(id){
  startDialogCoupon11(id);
  const confirmButton=$("#confirmStart");
  if(!confirmButton)return;
  confirmButton.insertAdjacentHTML("beforebegin",`<label>คูปองส่วนลด (ไม่บังคับ)</label><select id="tableCouponPick" disabled><option value="">— เลือกคูปองที่ใช้ได้ —</option></select><input id="tableCouponCode" placeholder="หรือกรอกโค้ดคูปอง" autocomplete="off" disabled><div class="actions"><button type="button" class="outline" id="tableCouponCheck" disabled>ตรวจสอบคูปอง</button></div><p class="muted" id="tableCouponNote">เลือกสมาชิกก่อนจึงจะใช้คูปองได้ — คูปองใช้ได้เฉพาะสมาชิกเท่านั้น</p>`);
  const codeInput=$("#tableCouponCode"),checkButton=$("#tableCouponCheck"),note=$("#tableCouponNote"),pick=$("#tableCouponPick");
  const memberId=()=>$("#tableMemberId").value||"";
  // The dropdown holds only what this member can use right now (the server runs each coupon through
  // the same validate the reserve does). Re-fetched only when the chosen member actually changes.
  let listedFor=null;
  const loadAvailable=async()=>{
    const member=memberId();if(member===listedFor)return;listedFor=member;
    pick.innerHTML='<option value="">— เลือกคูปองที่ใช้ได้ —</option>';pick.disabled=true;
    if(!member)return;
    try{
      const items=(await api(`/api/coupons/available?memberId=${encodeURIComponent(member)}&channel=TABLE`)).items||[];
      if(memberId()!==member)return;
      pick.innerHTML=(items.length?'<option value="">— เลือกคูปองที่ใช้ได้ —</option>':'<option value="">ไม่มีคูปองที่สมาชิกนี้ใช้ได้ตอนนี้</option>')+items.map(item=>`<option value="${escapeHtml(item.code)}">${escapeHtml(item.name)} — ${escapeHtml(couponRuleInWords(item.rule))}</option>`).join("");
      pick.disabled=!items.length;
    }catch(error){pick.innerHTML='<option value="">โหลดรายการคูปองไม่ได้ — กรอกโค้ดแทน</option>';}
  };
  pick.onchange=()=>{codeInput.value=pick.value;if(pick.value)checkButton.click();else{note.style.color="";note.textContent="กรอกโค้ดแล้วกด \"ตรวจสอบคูปอง\" เพื่อดูส่วนลดก่อนเปิดโต๊ะ";}};
  codeInput.addEventListener("input",()=>{if(pick.value&&codeInput.value.trim()!==pick.value)pick.value="";});
  const syncEnabled=()=>{const has=Boolean(memberId());codeInput.disabled=!has;checkButton.disabled=!has;loadAvailable();if(has&&note.textContent.startsWith("เลือกสมาชิกก่อน"))note.textContent="กรอกโค้ดแล้วกด \"ตรวจสอบคูปอง\" เพื่อดูส่วนลดก่อนเปิดโต๊ะ";};
  // Delegated, so it runs after the member-search dialog's own click handler has set the hidden
  // field — rather than duplicating that search here just to hook into it.
  $("#tableMemberResults").addEventListener("click",()=>setTimeout(syncEnabled,0));
  syncEnabled();
  checkButton.onclick=async()=>{
    const code=codeInput.value.trim();
    if(!code)return notify("กรอกโค้ดคูปองก่อน",true);
    checkButton.disabled=true;
    try{
      const result=await api("/api/coupons/validate",{method:"POST",body:JSON.stringify({code,memberId:memberId(),channel:"TABLE"})});
      note.style.color="#4ade80";
      note.textContent=`ใช้ได้: ${result.rule.name} — ${couponRuleInWords(result.rule)}`;
    }catch(error){note.style.color="#f87171";note.textContent=couponMessage(error);}
    checkButton.disabled=false;
  };
  confirmButton.onclick=async()=>{
    confirmButton.disabled=true;
    try{
      const code=codeInput.value.trim();
      const data=await api(`/api/tables/${id}/start`,{method:"POST",body:JSON.stringify({memberId:memberId()||null,couponCode:code||undefined})});
      closeModal();await refresh();
      notify(data.warning||(data.coupon?`เปิดโต๊ะแล้ว · รับคูปอง ${data.coupon.couponSnapshot.name} ไว้แล้ว`:"เปิดโต๊ะแล้ว"),!!data.warning);
    }catch(error){notify(couponMessage(error),true);confirmButton.disabled=false;}
  };
};
// "20% ไม่เกิน ฿100 จากทั้งบิล" — the resolved rule in words, so the cashier can read it back to the
// customer before anything is committed.
function couponRuleInWords(rule){
  const amount=rule.discountType==="PERCENT"?`${rule.discountValue}%${rule.maxDiscountSatang?` ไม่เกิน ${money(rule.maxDiscountSatang/100)}`:""}`:money(rule.discountValue/100);
  const scope={TABLE_CHARGE:"ค่าโต๊ะ",PRODUCTS:"อาหาร/เครื่องดื่ม",WHOLE_BILL:"ทั้งบิล"}[rule.scope]||rule.scope;
  return `ลด ${amount} จาก${scope}${rule.minSpendSatang?` · ยอดขั้นต่ำ ${money(rule.minSpendSatang/100)}`:""}`;
}

// The checkout dialog shows the reserved coupon where the points panel would be, and says plainly
// why points are unavailable rather than silently dropping one of the two.
const rewardPanelCoupon11=rewardPanel;rewardPanel=function(preview){
  const coupon=preview?.coupon;
  if(!coupon)return rewardPanelCoupon11(preview);
  const shortfall=coupon.meetsMinSpend?"":`<br><span class="muted">ยอดที่คูปองนี้ลดได้คือ ${money(coupon.baseSatang/100)} ยังไม่ถึงขั้นต่ำ ${money(coupon.minSpendSatang/100)} — ระบบจะคืนคูปองให้ลูกค้าและปล่อยบิลผ่านตามปกติ</span>`;
  return `<div class="card" id="checkoutCouponPanel"><h3>คูปอง</h3><p>${escapeHtml(coupon.name)} · <code>${escapeHtml(coupon.code||"")}</code><br>ส่วนลด <b id="checkoutCouponAmount">-${money(coupon.discountSatang/100)}</b>${shortfall}</p><p class="muted">ใช้แต้มสมาชิกร่วมกับคูปองในบิลเดียวกันไม่ได้ — ถ้าลูกค้าอยากใช้แต้มแทน ให้นำคูปองออกก่อน</p><div class="actions"><button type="button" class="outline" id="removeCheckoutCoupon">นำคูปองออก</button></div></div>`;
};
// Also the refresh hook: the manual ฿ discount changes the scope base, so the coupon's own figure
// has to follow it. bindRewardPanel is called with a freshly fetched preview each time.
const bindRewardPanelCoupon11=bindRewardPanel;bindRewardPanel=async function(preview){
  const amount=$("#checkoutCouponAmount");
  if(amount&&preview?.coupon)amount.textContent=`-${money(preview.coupon.discountSatang/100)}`;
  const removeButton=$("#removeCheckoutCoupon");
  if(removeButton)removeButton.onclick=async()=>{
    removeButton.disabled=true;
    try{
      await api(`/api/table-sessions/${preview.tableSessionId}/coupon`,{method:"DELETE"});
      notify("นำคูปองออกแล้ว — สิทธิ์ถูกคืนให้ลูกค้า");
      closeModal();
      await checkoutDialog(preview.tableId);
    }catch(error){notify(error.message,true);removeButton.disabled=false;}
  };
  return bindRewardPanelCoupon11(preview);
};

// Receipt line, itemising the coupon's share of the ส่วนลด total — the same convention the
// point-redemption line already follows.
const printBillCoupon11=printBill;printBill=function(id){
  const bill=state.bills.find(item=>item.id===id);
  if(!bill||!Number(bill.couponDiscountSatang))return printBillCoupon11(id);
  const open=window.open;
  window.open=function(...args){
    const popup=open.apply(window,args);
    if(!popup)return popup;
    const write=popup.document.write.bind(popup.document);
    popup.document.write=html=>{
      const line=`<div class="line"></div><table><tr><td>ส่วนลดจากคูปอง<br><span style="font-size:10px">${escapeHtml(bill.couponName||"")}${bill.couponCode?` · ${escapeHtml(bill.couponCode)}`:""}</span></td><td class="right">-${money(bill.couponDiscountSatang/100)}</td></tr></table>`;
      write(String(html).replace('<div id="receiptExtensionPoint"></div>',`${line}<div id="receiptExtensionPoint"></div>`));
    };
    return popup;
  };
  try{return printBillCoupon11(id);}finally{window.open=open;}
};


// The service speaks English and returns a distinct code for every dead end; the counter speaks
// Thai and needs to know what to do next. Falls back to the server's own message for anything not
// listed, so a new code never shows up as a blank error.
const COUPON_ERROR_MESSAGES={
  COUPON_CODE_NOT_FOUND:"ไม่พบโค้ดคูปองนี้ ลองตรวจตัวอักษรอีกครั้ง",
  COUPON_EXPIRED:"คูปองนี้หมดอายุแล้ว",
  COUPON_NOT_STARTED:"คูปองนี้ยังไม่ถึงวันเริ่มใช้",
  COUPON_DEPLETED:"คูปองนี้ถูกใช้ครบจำนวนแล้ว",
  COUPON_NOT_ACTIVE:"คูปองนี้ยังไม่เปิดใช้งาน",
  COUPON_CODE_USED:"คูปองใบนี้ถูกใช้ไปแล้ว",
  COUPON_CHANNEL_NOT_ALLOWED:"คูปองนี้ใช้กับการขายแบบนี้ไม่ได้",
  COUPON_MEMBER_REQUIRED:"คูปองใช้ได้เฉพาะสมาชิกที่ยังใช้งานอยู่",
  COUPON_MEMBER_LIMIT:"สมาชิกรายนี้ใช้คูปองนี้ครบจำนวนครั้งที่กำหนดแล้ว",
  COUPON_ALREADY_RESERVED:"บิลนี้มีคูปองติดอยู่แล้ว",
  COUPON_POINTS_CONFLICT:"ใช้แต้มร่วมกับคูปองในบิลเดียวกันไม่ได้"
};
const couponMessage=error=>COUPON_ERROR_MESSAGES[error?.code]||error?.message||"ใช้คูปองไม่สำเร็จ";

// The same coupon field on a walk-in sale. A walk-in has no interval to protect — the claim and the
// payment are the same moment — so the code goes in here, at the till, rather than earlier.
const walkInCheckoutCoupon11=walkInCheckout;walkInCheckout=async function(orderId){
  await walkInCheckoutCoupon11(orderId);
  const confirmButton=$("#createWalkInBill");
  if(!confirmButton)return;
  let preview;
  try{preview=await api(`/api/pos-orders/${orderId}/billing-preview`);}catch{return;}
  const actions=confirmButton.parentElement;
  actions.insertAdjacentHTML("beforebegin",preview.memberId
    ?`<label>คูปองส่วนลด (ไม่บังคับ)</label><input id="walkInCouponCode" placeholder="กรอกโค้ดคูปอง" autocomplete="off"><div class="actions"><button type="button" class="outline" id="walkInCouponCheck">ตรวจสอบคูปอง</button></div><p class="muted" id="walkInCouponNote">คูปองที่ตั้งไว้ว่าใช้กับ "ขายหน้าร้าน" เท่านั้นจึงจะใช้ที่นี่ได้</p>`
    :`<p class="muted">ใช้คูปองกับรายการนี้ไม่ได้ เพราะยังไม่ได้ผูกสมาชิก — คูปองใช้ได้เฉพาะสมาชิก</p>`);
  const note=$("#walkInCouponNote"),codeInput=$("#walkInCouponCode");
  if($("#walkInCouponCheck"))$("#walkInCouponCheck").onclick=async()=>{
    const code=codeInput.value.trim();
    if(!code)return notify("กรอกโค้ดคูปองก่อน",true);
    try{
      const result=await api("/api/coupons/validate",{method:"POST",body:JSON.stringify({code,memberId:preview.memberId,channel:"WALK_IN",baseSatang:preview.totalSatang})});
      note.style.color="#4ade80";
      note.textContent=`ใช้ได้: ${result.rule.name} — ลดจริง ${money((result.discountSatang||0)/100)}`;
    }catch(error){note.style.color="#f87171";note.textContent=couponMessage(error);}
  };
  confirmButton.onclick=async()=>{
    confirmButton.disabled=true;
    try{
      const code=codeInput?.value.trim()||"";
      const created=await api(`/api/pos-orders/${orderId}/create-bill`,{method:"POST",body:JSON.stringify({...paymentPanelPayload(),...normalizedRewardPayload(preview),couponCode:code||undefined})});
      closeModal();await refresh();
      // The bill still went through — say so plainly rather than letting the cashier discover the
      // missing discount on the printed receipt.
      if(created.coupon?.released==="MIN_SPEND_NOT_MET")notify("ยอดไม่ถึงขั้นต่ำของคูปอง — คืนคูปองให้ลูกค้าและออกบิลตามปกติ",true);
      else if(created.coupon?.discountSatang)notify(`ใช้คูปองแล้ว ลด ${money(created.coupon.discountSatang/100)}`);
      openWalkInPaymentConfirmation(created.bill,created.payments||[created.payment],orderId);
    }catch(error){notify(couponMessage(error),true);confirmButton.disabled=false;}
  };
};


// ---- รายงานคูปอง (Sprint 11.4) ---------------------------------------------------------------
// Hidden entirely until coupons are actually in use — a shop that never runs a promotion should not
// carry a permanent "฿0" block on its reports page.
const reportsCoupons11=reports;reports=function(){
  const base=reportsCoupons11();
  if(!analytics||!["OWNER","MANAGER"].includes(state.user.role))return base;
  if(!analytics.couponRedemptions&&!analytics.outstandingCouponReservations)return base;
  const scopes={TABLE_CHARGE:"ค่าโต๊ะ",PRODUCTS:"อาหาร/เครื่องดื่ม",WHOLE_BILL:"ทั้งบิล"};
  const channelLabel=channels=>Object.entries(channels||{}).map(([key,count])=>`${key==="WALK_IN"?"หน้าร้าน":"โต๊ะ"} ${count}`).join(" · ")||"-";
  const couponRows=(analytics.topCoupons||[]).map(row=>`<tr><td>${escapeHtml(row.name)}${row.code?`<br><small class="muted">${escapeHtml(row.code)}</small>`:`<br><small class="muted">ใบต่อใบ</small>`}</td><td>${scopes[row.scope]||row.scope||"-"}</td><td>${row.redemptions}</td><td><small>${escapeHtml(channelLabel(row.channels))}</small></td><td>${row.members}</td><td>${money(row.discount)}</td></tr>`).join("")||`<tr><td colspan="6" class="muted">ยังไม่มีการใช้คูปองในช่วงนี้</td></tr>`;
  const memberRows=(analytics.topCouponMembers||[]).map(row=>`<li>${escapeHtml(row.memberCode||"-")} ${escapeHtml(row.name||"-")} — ${row.redemptions} ครั้ง · ${money(row.discount)}</li>`).join("")||'<li class="muted">ไม่มีข้อมูล</li>';
  return base+`<h3 style="margin-top:25px">คูปองส่วนลด</h3><div class="grid">`
    +`<div class="card"><div class="muted">ส่วนลดจากคูปอง</div><div class="stat">${money(analytics.couponDiscount||0)}</div></div>`
    +`<div class="card"><div class="muted">จำนวนครั้งที่ใช้</div><div class="stat">${analytics.couponRedemptions||0}</div></div>`
    +`<div class="card"><div class="muted">คูปองที่ถูกใช้ / สมาชิก</div><div class="stat">${analytics.couponsUsed||0} / ${analytics.couponMembers||0}</div></div>`
    // Claimed but not yet paid for: quota that is spoken for and has not cost the shop anything yet.
    +`<div class="card"><div class="muted">จองสิทธิ์ไว้ ยังไม่ชำระ</div><div class="stat">${analytics.outstandingCouponReservations||0}</div></div></div>`
    +`<div class="grid" style="margin-top:18px"><div class="card"><h3>คูปองที่ให้ส่วนลดมากที่สุด</h3><table><tr><th>คูปอง</th><th>ลดกับ</th><th>ใช้</th><th>ช่องทาง</th><th>สมาชิก</th><th>ส่วนลดรวม</th></tr>${couponRows}</table></div>`
    +`<div class="card"><h3>สมาชิกที่ใช้คูปองมากที่สุด</h3><ol>${memberRows}</ol></div></div>`;
};


// ---- ช่องเลือกเวลาแบบ 24 ชั่วโมง ----------------------------------------------------------------
// <input type="time"> renders in the BROWSER's UI locale, not the page's. On a Windows machine set
// to en-US that is a 12-hour box with AM/PM, which is not how anyone here reads a clock — and no
// page-level attribute changes it (lang="th" does not; only the browser or OS locale does). Two
// plain selects are the only way to guarantee 24 hours on every machine the app is installed on.
//
// Each field keeps a hidden input carrying the ORIGINAL name/class, so every reader downstream
// (the reservation form's FormData, the pricing dialog's row.querySelector(".rule-start")) is
// untouched and still sees a plain "HH:MM" string.
const TIME_MINUTE_STEP = 5;
function hourMinuteFieldHtml({ hiddenAttributes = "", value = "", required = false, emptyLabel = "ชม." } = {}) {
  const [currentHour = "", currentMinute = ""] = String(value || "").split(":");
  const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
  const minutes = Array.from({ length: 60 / TIME_MINUTE_STEP }, (_, index) => String(index * TIME_MINUTE_STEP).padStart(2, "0"));
  // A saved value that is not on the step grid (an old 17:07 rule, say) keeps its own option, so
  // simply opening a dialog and saving it again cannot quietly round somebody's rule boundary.
  if (currentMinute && !minutes.includes(currentMinute)) minutes.push(currentMinute);
  minutes.sort();
  const option = (candidate, selected) => `<option value="${candidate}" ${candidate === selected ? "selected" : ""}>${candidate}</option>`;
  return `<div class="two" data-time-field><select class="time-hour" ${required ? "required" : ""} aria-label="ชั่วโมง"><option value="">${emptyLabel}</option>${hours.map(hour => option(hour, currentHour)).join("")}</select>`
    + `<select class="time-minute" aria-label="นาที">${minutes.map(minute => option(minute, currentMinute || "00")).join("")}</select>`
    + `<input type="hidden" ${hiddenAttributes} value="${escapeHtml(value || "")}"></div>`;
}
// One delegated listener for every such field on the page, registered once. Per-field binding would
// have to be re-run after each render and after each dynamically added pricing rule row; this does
// not, which is the whole reason it is delegated.
document.addEventListener("change", event => {
  const field = event.target.closest?.("[data-time-field]");
  if (!field) return;
  const hour = field.querySelector(".time-hour"), minute = field.querySelector(".time-minute"), hidden = field.querySelector("input[type=hidden]");
  if (hour && minute && hidden) hidden.value = hour.value ? `${hour.value}:${minute.value}` : "";
});
// The hour carries the `required` and starts empty on purpose. A pair of selects that defaulted to
// 00:00 would let a distracted cashier submit a booking for midnight without choosing anything —
// the old time box started empty and refused to submit, and that guard has to survive the change.
function reservationTimeFieldHtml() {
  return hourMinuteFieldHtml({ hiddenAttributes: 'name="reservationTime" id="reservationTimeValue"', required: true })
    + `<small class="muted">แบบ 24 ชั่วโมง เช่น 19:30 = หนึ่งทุ่มครึ่ง</small>`;
}



// ---- ย้ายโต๊ะ ------------------------------------------------------------------------------------
// Sits next to the relay button on any table that is actually in play, the same way "แยกบิลสั่งของ"
// does — the moment a customer asks to move is the moment staff are looking at that card.
const tableCardMove=tableCardV2;tableCardV2=function(table){
  const html=tableCardMove(table);
  if(!["playing","paused"].includes(table.status))return html;
  return html.replace('<button class="outline" data-relay=',`<button class="outline" data-move="${table.id}">ย้ายโต๊ะ</button><button class="outline" data-relay=`);
};
function moveTableDialog(tableId){
  const table=state.tables.find(item=>String(item.id)===String(tableId));
  const free=state.tables.filter(item=>item.status==="free");
  if(!free.length)return notify("ไม่มีโต๊ะว่างให้ย้ายไป",true);
  openModal(`<h3>ย้าย ${escapeHtml(table.name)}</h3>`
    +`<p class="muted">เวลาที่เล่นไปแล้ว รายการอาหาร/เครื่องดื่ม สมาชิก และคูปอง จะย้ายตามไปทั้งหมด · <b>ค่าโต๊ะยังคิดตามเรตเดิมที่ลูกค้าได้ตอนเปิดโต๊ะ</b> แม้โต๊ะใหม่จะตั้งราคาไว้ต่างกัน</p>`
    +`<label>ย้ายไปโต๊ะ</label><select id="moveTarget">${free.map(item=>`<option value="${item.id}">${escapeHtml(item.name)}</option>`).join("")}</select>`
    +`<div class="actions"><button class="outline" id="cancelMove">กลับ</button><button class="success" id="confirmMove">ย้ายโต๊ะ</button></div>`);
  $("#cancelMove").onclick=closeModal;
  $("#confirmMove").onclick=async()=>{
    const button=$("#confirmMove");button.disabled=true;
    try{
      const result=await api(`/api/tables/${tableId}/move`,{method:"POST",body:JSON.stringify({targetTableId:$("#moveTarget").value})});
      closeModal();await refresh();
      notify(result.warning||`ย้ายไป ${result.to.name} แล้ว${result.posOrdersMoved?` · ย้ายรายการสั่งของ ${result.posOrdersMoved} รายการ`:""}`,!!result.warning);
    }catch(error){notify(error.message,true);button.disabled=false;}
  };
}
const bindMoveTable=bind;bind=function(){
  bindMoveTable();
  document.querySelectorAll("[data-move]").forEach(button=>button.onclick=()=>moveTableDialog(button.dataset.move));
};


// ---- การ์ดการจอง: เปิดทันที / เลือกโต๊ะ / ยกเลิกพร้อมจัดการมัดจำ ------------------------------------
// Every state a booking can be in before its table is opened. It is the same set the service treats
// as cancellable, which is what "แสดงตลอดจนกว่าจะเปิดโต๊ะ" means in practice.
const RESERVATION_OPEN_STATUSES=["BOOKED","DUE","AWAITING_DECISION","DEFERRED","WAITING_TABLE"];
reservationCardsHtml=function(){
  const canManage=["OWNER","MANAGER","CASHIER"].includes(state.user.role),canAdjust=["OWNER","MANAGER"].includes(state.user.role),deposits=state.reservationDeposits||[];
  return (state.reservations||[]).map(item=>{
    const deposit=deposits.find(entry=>entry.reservationId===item.id),table=state.tables.find(entry=>String(entry.id)===String(item.assignedTableId));
    const open=canManage&&RESERVATION_OPEN_STATUSES.includes(item.status);
    const actions=[];
    if(open)actions.push(`<button class="success" data-res-open="${item.id}">เปิดโต๊ะทันที</button>`);
    // The old card looked for the long-dead "READY" status, so the check-in button never appeared on
    // a booking that had actually had its table opened.
    if(canManage&&item.status==="OPENED_WAITING_CHECK_IN")actions.push(`<button class="success" data-res-checkin="${item.id}">CHECK-IN</button>`);
    if(open)actions.push(`<button class="danger" data-res-cancel="${item.id}">ยกเลิกการจอง</button>`);
    if(canAdjust&&deposit?.status==="AVAILABLE")actions.push(`<button class="outline" data-deposit-action="refund" data-deposit-id="${deposit.id}">คืนมัดจำ</button><button class="outline" data-deposit-action="void" data-deposit-id="${deposit.id}">Void</button>`);
    return `<div class="card"><h3>${escapeHtml(item.reservationNumber)}</h3><p><b>${escapeHtml(item.customerName)}</b><br>${escapeHtml(item.phone)}<br>${new Date(item.reservedAt).toLocaleString("th-TH")}<br>มัดจำ: ${money((deposit?.amountSatang||0)/100)} (${escapeHtml(deposit?.status||"-")})<br>โต๊ะ: ${escapeHtml(table?.name||"-")}</p><span class="badge">${escapeHtml(item.status)}</span><div class="actions">${actions.join("")}</div></div>`;
  }).join("")||'<div class="card muted">ยังไม่มีรายการจอง</div>';
};
function freeTablesNow(){return state.tables.filter(table=>table.status==="free");}
// Opening a booking's table, whether its time has come or the customer simply walked in early.
// Staff pick the table when there is a choice to make; with one free table there is nothing to ask.
function openReservationDialog(id){
  const item=(state.reservations||[]).find(entry=>entry.id===id);
  if(!item)return;
  const free=freeTablesNow();
  if(!free.length)return notify("ยังไม่มีโต๊ะว่าง — กดเปิดอีกครั้งเมื่อมีโต๊ะว่าง",true);
  const bookedFor=new Date(item.effectiveReservationAt||item.reservedAt);
  const early=bookedFor>new Date();
  openModal(`<h3>เปิดโต๊ะให้ ${escapeHtml(item.customerName)}</h3>`
    +(early?`<p class="muted">ลูกค้ามาก่อนเวลาจอง (จองไว้ ${bookedFor.toLocaleString("th-TH")}) — เปิดให้เลยได้ เวลาเริ่มนับจากตอนนี้</p>`:"")
    +(free.length>1
      ?`<label>เลือกโต๊ะ (ว่าง ${free.length} โต๊ะ)</label><select id="reservationTableChoice">${free.map(table=>`<option value="${table.id}">${escapeHtml(table.name)}</option>`).join("")}</select>`
      :`<p class="muted">มีโต๊ะว่างโต๊ะเดียว: <b>${escapeHtml(free[0].name)}</b></p>`)
    +`<div class="actions"><button class="outline" id="cancelOpenReservation">กลับ</button><button class="success" id="confirmOpenReservation">เปิดโต๊ะ</button></div>`);
  $("#cancelOpenReservation").onclick=closeModal;
  $("#confirmOpenReservation").onclick=async()=>{
    const button=$("#confirmOpenReservation");button.disabled=true;
    try{
      const tableId=$("#reservationTableChoice")?.value||free[0].id;
      const result=await api(`/api/reservations/${id}/open-now`,{method:"POST",body:JSON.stringify({tableId,expectedVersion:item.version})});
      closeModal();await refresh();
      notify(result.table?`เปิด ${result.table.name} ให้ ${escapeHtml(item.customerName)} แล้ว`:"โต๊ะถูกใช้ไปก่อนแล้ว — การจองถูกตั้งเป็นรอโต๊ะ",!result.table);
    }catch(error){notify(error.message,true);button.disabled=false;}
  };
}
// Cancelling is where the deposit is decided, and the two answers do opposite things to the shop's
// books, so they are two labelled buttons rather than one cancel and a follow-up question.
function cancelReservationDialog(id){
  const item=(state.reservations||[]).find(entry=>entry.id===id);
  if(!item)return;
  const deposit=(state.reservationDeposits||[]).find(entry=>entry.reservationId===id);
  const live=deposit&&deposit.status==="AVAILABLE";
  const amount=money((deposit?.amountSatang||0)/100);
  const canRefund=["OWNER","MANAGER"].includes(state.user.role);
  openModal(`<h3>ยกเลิกการจอง ${escapeHtml(item.reservationNumber)}</h3><p><b>${escapeHtml(item.customerName)}</b> · ${escapeHtml(item.phone)}<br>มัดจำ ${amount}</p>`
    +(live
      ?`<p class="muted">เลือกว่าจะทำอย่างไรกับเงินมัดจำ — เลือกแล้วแก้เองไม่ได้</p>`
        +`<div class="actions"><button class="danger" id="cancelForfeit">ไม่คืนเงิน — ตัดเข้ารายได้ร้าน ${amount}</button></div>`
        +(canRefund
          ?`<div class="actions"><button class="outline" id="cancelRefund">คืนเงินให้ลูกค้า ${amount}</button></div><p class="muted">เงินที่คืนจะไม่ถูกนับเป็นรายได้ของร้าน</p>`
          :`<p class="muted">การคืนเงินต้องให้เจ้าของร้านหรือผู้จัดการเป็นคนกด</p>`)
      :`<p class="muted">การจองนี้ไม่มีมัดจำที่ยังใช้ได้ (${escapeHtml(deposit?.status||"ไม่มีมัดจำ")})</p><div class="actions"><button class="danger" id="cancelPlain">ยกเลิกการจอง</button></div>`)
    +`<div class="actions"><button class="outline" id="cancelCancelReservation">กลับ</button></div>`);
  $("#cancelCancelReservation").onclick=closeModal;
  const send=async(depositAction,button)=>{
    button.disabled=true;
    try{
      await api(`/api/reservations/${id}/cancel`,{method:"PATCH",body:JSON.stringify({depositAction})});
      closeModal();await refresh();
      notify(depositAction==="FORFEIT"?`ยกเลิกการจองแล้ว · ตัดมัดจำ ${amount} เข้ารายได้ร้าน`:depositAction==="REFUND"?`ยกเลิกการจองแล้ว · คืนมัดจำ ${amount} ให้ลูกค้า`:"ยกเลิกการจองแล้ว");
    }catch(error){notify(error.message,true);button.disabled=false;}
  };
  if($("#cancelForfeit"))$("#cancelForfeit").onclick=()=>send("FORFEIT",$("#cancelForfeit"));
  if($("#cancelRefund"))$("#cancelRefund").onclick=()=>send("REFUND",$("#cancelRefund"));
  if($("#cancelPlain"))$("#cancelPlain").onclick=()=>send("KEEP",$("#cancelPlain"));
}
const bindReservationCard=bind;bind=function(){
  bindReservationCard();
  document.querySelectorAll("[data-res-open]").forEach(button=>button.onclick=()=>openReservationDialog(button.dataset.resOpen));
  // Replaces the older confirm()-and-cancel handler, which left the deposit sitting AVAILABLE with
  // nobody having decided anything about it.
  document.querySelectorAll("[data-res-cancel]").forEach(button=>button.onclick=()=>cancelReservationDialog(button.dataset.resCancel));
};
// มัดจำที่ยึดไว้คือรายได้ของร้าน และต้องเห็นได้ตั้งแต่วันที่ยึด — ส่วนมัดจำที่คืนลูกค้าไปแล้วต้องไม่ถูกนับเป็นรายได้เด็ดขาด
const dashboardForfeit=dashboard;dashboard=function(){
  const base=dashboardForfeit(),data=state.reservationDashboard||{};
  if(!data.todayForfeitedDepositSatang)return base;
  return base.replace('<h3 style="margin-top:25px">Smart Reservation</h3>',`<h3 style="margin-top:25px">Smart Reservation</h3>`)
    +`<div class="grid" style="margin-top:12px"><div class="card"><div class="muted">มัดจำที่ยึดวันนี้ (เข้ารายได้)</div><div class="stat">${money(data.todayForfeitedDepositSatang/100)}</div></div></div>`;
};
const reportsForfeit=reports;reports=function(){
  const base=reportsForfeit();
  if(!analytics||!["OWNER","MANAGER"].includes(state.user.role))return base;
  if(!analytics.forfeitedDepositSatang&&!analytics.refundedDepositSatang)return base;
  return base+`<h3 style="margin-top:25px">มัดจำที่ยกเลิก</h3><div class="grid">`
    +`<div class="card"><div class="muted">มัดจำที่ยึด (นับเป็นรายได้)</div><div class="stat">${money((analytics.forfeitedDepositSatang||0)/100)}</div><small class="muted">${analytics.forfeitedDepositCount||0} รายการ</small></div>`
    +`<div class="card"><div class="muted">มัดจำที่คืนลูกค้า (ไม่นับเป็นรายได้)</div><div class="stat">${money((analytics.refundedDepositSatang||0)/100)}</div><small class="muted">${analytics.refundedDepositCount||0} รายการ</small></div>`
    +`<div class="card"><div class="muted">รายได้รวม (บิล + มัดจำที่ยึด)</div><div class="stat">${money(analytics.totalIncome||0)}</div><small class="muted">ยอดจากบิล ${money(analytics.revenue||0)}</small></div></div>`;
};


// ---- เปิดโต๊ะแบบกำหนดเวลา -----------------------------------------------------------------------
// An optional "we told them two hours" limit. It is a reminder and nothing else: the light stays on,
// the customer plays on, and the bill is still whatever time they actually played. The countdown
// runs against BILLABLE time, so pausing the table pauses it too.
function plannedTimeFieldsHtml(seconds=0){
  const total=Math.max(0,Math.round(Number(seconds)||0)/60);
  return `<label>กำหนดเวลา (ไม่บังคับ)</label><div class="two">`
    +`<input id="plannedHours" type="number" min="0" max="23" step="1" placeholder="ชั่วโมง" value="${total?Math.floor(total/60):""}">`
    +`<input id="plannedMinutes" type="number" min="0" max="59" step="1" placeholder="นาที" value="${total?Math.round(total%60):""}">`
    +`</div><small class="muted">เว้นว่าง = ไม่กำหนด · เมื่อครบเวลาระบบจะเตือนเฉย ๆ ไฟไม่ดับ ลูกค้าเล่นต่อได้ และคิดเงินตามเวลาที่เล่นจริงเสมอ</small>`;
}
function plannedMinutesFromFields(){
  const hours=Math.max(0,Number($("#plannedHours")?.value)||0),minutes=Math.max(0,Number($("#plannedMinutes")?.value)||0);
  return hours*60+minutes;
}
const countdown=seconds=>duration(Math.abs(Math.round(seconds)));
// The card carries the countdown so it is visible wherever staff happen to be looking, and turns
// into an unmissable overtime line rather than a toast that has already faded.
const tableCardPlanned=tableCardV2;tableCardV2=function(table){
  const html=tableCardPlanned(table);
  if(!["playing","paused"].includes(table.status))return html;
  const remaining=Number(table.plannedSeconds||0)?Number(table.plannedSeconds)-Number(table.elapsedSeconds||0):null;
  const line=remaining===null
    ?""
    :remaining>0
      ?`<p class="muted">เหลือเวลาที่กำหนด <b>${countdown(remaining)}</b> (จาก ${countdown(table.plannedSeconds)})</p>`
      :`<p style="color:#f87171"><b>หมดเวลาที่กำหนดแล้ว</b> · เกินมา ${countdown(remaining)} — โต๊ะยังเปิดอยู่ตามปกติ</p>`;
  return html
    .replace('<div class="actions">',`${line}<div class="actions">`)
    .replace('<button class="outline" data-relay=',`<button class="outline" data-planned="${table.id}">${remaining===null?"กำหนดเวลา":"แก้เวลา"}</button><button class="outline" data-relay=`);
};
function plannedTimeDialog(tableId){
  const table=state.tables.find(item=>String(item.id)===String(tableId));
  if(!table)return;
  openModal(`<h3>กำหนดเวลาให้ ${escapeHtml(table.name)}</h3>`
    +`<p class="muted">เล่นไปแล้ว ${duration(table.elapsedSeconds||0)}</p>`
    +plannedTimeFieldsHtml(table.plannedSeconds)
    +`<div class="actions"><button class="outline" id="cancelPlanned">กลับ</button>${Number(table.plannedSeconds)?`<button class="outline danger" id="clearPlanned">ยกเลิกการกำหนดเวลา</button>`:""}<button class="success" id="savePlanned">บันทึก</button></div>`);
  $("#cancelPlanned").onclick=closeModal;
  const send=async(minutes,button)=>{
    button.disabled=true;
    try{
      await api(`/api/tables/${tableId}/planned-time`,{method:"POST",body:JSON.stringify({plannedMinutes:minutes})});
      closeModal();await refresh();
      notify(minutes?`กำหนดเวลา ${countdown(minutes*60)} ให้ ${table.name} แล้ว`:`ยกเลิกการกำหนดเวลาของ ${table.name} แล้ว`);
    }catch(error){notify(error.message,true);button.disabled=false;}
  };
  $("#savePlanned").onclick=()=>send(plannedMinutesFromFields(),$("#savePlanned"));
  if($("#clearPlanned"))$("#clearPlanned").onclick=()=>send(0,$("#clearPlanned"));
}
const startDialogPlanned=startDialog;startDialog=function(id){
  startDialogPlanned(id);
  const confirmButton=$("#confirmStart");
  if(!confirmButton)return;
  confirmButton.insertAdjacentHTML("beforebegin",plannedTimeFieldsHtml(0));
  // Wrapping rather than replacing: the coupon patch already owns this handler, and its own payload
  // (member, coupon code) still has to be sent. api() is swapped for the duration of the click so
  // the planned time rides along on the same request — the same trick the receipt patches use on
  // window.open.
  const original=confirmButton.onclick;
  confirmButton.onclick=async event=>{
    const minutes=plannedMinutesFromFields();
    if(!minutes)return original.call(confirmButton,event);
    const realApi=api;
    api=async(url,options={})=>{
      if(/\/api\/tables\/[^/]+\/start$/.test(url)&&options.method==="POST"){
        options={...options,body:JSON.stringify({...JSON.parse(options.body||"{}"),plannedMinutes:minutes})};
      }
      return realApi(url,options);
    };
    try{return await original.call(confirmButton,event);}finally{api=realApi;}
  };
};
// Fires once per session as the limit is crossed, wherever staff are in the app — the tick runs
// globally. Re-arms if the time is later extended, so a second overrun is announced too.
const overtimeAnnounced=new Set();
const tickPlanned=tickPlayingTables;tickPlayingTables=function(){
  tickPlanned();
  if(!state?.tables)return;
  for(const table of state.tables){
    if(!table.runtimeSessionId||!Number(table.plannedSeconds)||!["playing","paused"].includes(table.status)){overtimeAnnounced.delete(table.runtimeSessionId);continue;}
    if(Number(table.plannedSeconds)-Number(table.elapsedSeconds||0)>0){overtimeAnnounced.delete(table.runtimeSessionId);continue;}
    if(overtimeAnnounced.has(table.runtimeSessionId))continue;
    overtimeAnnounced.add(table.runtimeSessionId);
    notify(`${table.name} หมดเวลาที่กำหนดแล้ว — ไฟยังไม่ดับ ลูกค้าเล่นต่อได้`,true);
  }
};
const bindPlannedTime=bind;bind=function(){
  bindPlannedTime();
  document.querySelectorAll("[data-planned]").forEach(button=>button.onclick=()=>plannedTimeDialog(button.dataset.planned));
};


// ---- ซ้อมเดี่ยว --------------------------------------------------------------------------------
// A second way to open the same table, at the practice rate its pricing profile carries. A separate
// BUTTON rather than a choice inside the open dialog on purpose: the cashier is told "ซ้อมคนเดียว"
// before they touch the screen, and one press is harder to get wrong than a dropdown that defaults
// to the full rate. Tables whose profile has no practice rate simply do not show it.
const practiceRateOf=table=>table.practiceRateSatang==null?null:Number(table.practiceRateSatang)/100;
const tableCardPractice=tableCardV2;tableCardV2=function(table){
  const html=tableCardPractice(table),rate=practiceRateOf(table);
  if(table.status==="free")return rate==null?html:html.replace(`<button data-start="${table.id}">เปิดโต๊ะ</button>`,`<button data-start="${table.id}">เปิดโต๊ะ</button><button class="outline" data-practice="${table.id}">ซ้อม ${money(rate)}/ชม.</button>`);
  // Staff walking past need to see WHY this table is cheaper than the one next to it.
  if(table.sessionMode!=="PRACTICE")return html;
  return html.replace('<div class="actions">',`<p class="muted">โหมด <b>ซ้อมเดี่ยว</b> — ราคาคงที่ ไม่เข้าเงื่อนไข Happy Hour</p><div class="actions">`);
};
// Wrapping rather than replacing, exactly as the planned-time patch does: the coupon and
// planned-time handlers already own this button's onclick and their payloads still have to be sent,
// so api() is swapped for the duration of the click to add mode=PRACTICE to the same request.
const startDialogPractice=startDialog;startDialog=function(id,mode){
  startDialogPractice(id);
  if(String(mode||"").toUpperCase()!=="PRACTICE")return;
  const confirmButton=$("#confirmStart");
  if(!confirmButton)return;
  const table=state.tables.find(item=>String(item.id)===String(id)),rate=table?practiceRateOf(table):null;
  confirmButton.insertAdjacentHTML("beforebegin",`<p class="muted">โหมด <b>ซ้อมเดี่ยว</b>${rate==null?"":` · คิด ${money(rate)}/ชม.`} — ราคาคงที่ตลอดการเล่น ไม่เข้าเงื่อนไข Happy Hour</p>`);
  confirmButton.textContent="เริ่มซ้อมและเปิด Relay";
  const original=confirmButton.onclick;
  confirmButton.onclick=async event=>{
    const realApi=api;
    api=async(url,options={})=>{
      if(url.endsWith("/start")&&options.method==="POST"){
        options={...options,body:JSON.stringify({...JSON.parse(options.body||"{}"),mode:"PRACTICE"})};
      }
      return realApi(url,options);
    };
    try{return await original.call(confirmButton,event);}finally{api=realApi;}
  };
};
// Opening a table at the practice rate is still opening a table, so it follows the same permission
// as [data-start] — if that one was stripped for this role, this one goes with it.
const applyPermissionPractice=applyPermissionVisibility;applyPermissionVisibility=function(){
  const before=document.querySelectorAll("[data-start]").length;
  applyPermissionPractice();
  if(before&&!document.querySelectorAll("[data-start]").length)document.querySelectorAll("[data-practice]").forEach(button=>button.remove());
};
const bindPractice=bind;bind=function(){
  bindPractice();
  document.querySelectorAll("[data-practice]").forEach(button=>button.onclick=()=>startDialog(button.dataset.practice,"PRACTICE"));
};
// The receipt has to say it too — a ฿80 hour on a shop that charges ฿120 looks like a mistake
// months later otherwise.
const printBillPractice=printBill;printBill=function(id){
  const bill=state.bills.find(item=>item.id===id);
  if(bill?.sessionMode!=="PRACTICE")return printBillPractice(id);
  const open=window.open;
  window.open=function(...args){
    const popup=open.apply(window,args);
    if(!popup)return popup;
    const write=popup.document.write.bind(popup.document);
    popup.document.write=html=>write(String(html).replace('<div id="receiptExtensionPoint"></div>',`<div class="line"></div><table><tr><td>ประเภท</td><td class="right">ซ้อมเดี่ยว</td></tr></table><div id="receiptExtensionPoint"></div>`));
    return popup;
  };
  try{return printBillPractice(id);}finally{window.open=open;}
};

// ---- Seat tables (bar/lounge tabs) ----------------------------------------------------------
// A customer sits down and orders food/drink without playing a billiard table: no timer, no
// hardware, no combined table bill. Modeled on the WALK_IN flow, except the tab stays open across
// multiple confirmed orders and is checked out as one bill from the seat's own card, not per order.
// See docs/JSON_DATA_MODEL.md (Seat tables) and CombinedBillingService#createSeatBill.

function seatCardV2(seat){
  const occupied=seat.status==="occupied", awaitingPayment=seat.status==="awaiting_payment";
  const bill=awaitingPayment?(state.bills||[]).find(item=>String(item.seatId)===String(seat.id)&&item.status==="awaiting_payment"):null;
  const nicknameLine=seat.nickname?`<p class="muted">${escapeHtml(seat.nickname)}</p>`:"";
  const label=awaitingPayment?"รอชำระเงิน":occupied?"มีลูกค้า":"ว่าง";
  const details=awaitingPayment?`<p>ยอดค้างชำระ: <b>${money(bill?.total??0)}</b></p>`:occupied?`<p>ยอดค้างชำระ: <b>${money(seat.openTotal||0)}</b><br><small>${seat.openOrderCount||0} ออเดอร์ที่ยืนยันแล้ว</small></p>`:`<p class="muted">ว่าง</p>`;
  const actions=awaitingPayment
    ?`${bill?`<button class="success" data-resume-pay="${bill.id}">ชำระเงิน</button><button class="danger" data-cancel-awaiting="${bill.id}" data-cancel-awaiting-label="${escapeHtml(seat.name)}">ยกเลิก</button>`:""}`
    :`<button data-seat-order="${seat.id}">เพิ่มอาหาร/เครื่องดื่ม</button>${occupied?`<button class="success" data-seat-checkout="${seat.id}">คิดเงิน</button><button class="danger" data-seat-cancel-orders="${seat.id}">ยกเลิกบิล</button>`:""}<button class="outline" data-seat-nickname="${seat.id}">${seat.nickname?"เปลี่ยนชื่อเล่น":"ตั้งชื่อเล่น"}</button>`;
  return `<div class="card table ${seat.status}"><h3>${escapeHtml(seat.name)}<span class="badge ${seat.status}">${label}</span></h3>${nicknameLine}${details}<div class="actions">${actions}</div></div>`;
}
// Spliced in right after the table-status grid (not appended at the very end of the dashboard,
// which by now also carries every later sprint's stat cards) so seat cards sit directly under the
// billiard tables, not below Rewards/Reservation stats. state.tables.map(tableCardV2).join("") is
// a pure re-render of what dashboardSeats() already produced, so it reliably matches as the anchor.
const dashboardSeats=dashboard;dashboard=function(){
  const base=dashboardSeats();
  if(!(state.seatTables||[]).length)return base;
  const section=`<h3 style="margin-top:25px">โซนที่นั่ง/บาร์</h3><div class="grid">${state.seatTables.map(seatCardV2).join("")}</div>`;
  const marker=`${state.tables.map(tableCardV2).join("")}</div>`;
  return base.includes(marker)?base.replace(marker,`${marker}${section}`):`${base}${section}`;
};

async function seatOrderDialog(id){
  const seat=(state.seatTables||[]).find(item=>String(item.id)===String(id));
  if(!seat)return;
  posContext={orderType:"SEAT",seatId:String(seat.id)};
  localStorage.setItem(posContextKey(),JSON.stringify(posContext));
  page="pos";
  await loadPos();
  render();
}

// In-app modal (not window.prompt(), which Electron's renderer does not reliably show — the
// button looked like it did nothing when clicked) for the seat's transient "who's sitting here"
// label. See services/seat-table-service.js#setNickname.
function seatNicknameDialog(id){
  const seat=(state.seatTables||[]).find(item=>String(item.id)===String(id));
  if(!seat)return;
  openModal(`<h3>ชื่อเล่นลูกค้า — ${escapeHtml(seat.name)}</h3><form id="seatNicknameForm" class="form"><label>ชื่อเล่น (เว้นว่างเพื่อลบ)</label><input name="nickname" value="${escapeHtml(seat.nickname||"")}"><div class="actions"><button class="outline" type="button" id="cancelSeatNickname">ยกเลิก</button><button>บันทึก</button></div></form>`);
  $("#cancelSeatNickname").onclick=closeModal;
  $("#seatNicknameForm").onsubmit=async event=>{
    event.preventDefault();
    const nickname=new FormData(event.target).get("nickname"),button=event.target.querySelector("button:not(#cancelSeatNickname)");
    button.disabled=true;
    try{await api(`/api/seats/${id}/nickname`,{method:"PATCH",body:JSON.stringify({nickname})});closeModal();await refresh();notify(String(nickname||"").trim()?"ตั้งชื่อเล่นแล้ว":"ลบชื่อเล่นแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}
  };
}
// Same fix as seatNicknameDialog above — used from the Settings zone list (data-seat-rename).
function seatRenameDialog(id){
  const seat=(state.seatTables||[]).find(item=>String(item.id)===String(id));
  if(!seat)return;
  openModal(`<h3>เปลี่ยนชื่อโซนที่นั่ง</h3><form id="seatRenameForm" class="form"><label>ชื่อโซน</label><input name="name" value="${escapeHtml(seat.name)}" required><div class="actions"><button class="outline" type="button" id="cancelSeatRename">ยกเลิก</button><button>บันทึก</button></div></form>`);
  $("#cancelSeatRename").onclick=closeModal;
  $("#seatRenameForm").onsubmit=async event=>{
    event.preventDefault();
    const name=new FormData(event.target).get("name"),button=event.target.querySelector("button:not(#cancelSeatRename)");
    button.disabled=true;
    try{await api(`/api/seats/${id}`,{method:"PATCH",body:JSON.stringify({name})});closeModal();await refresh();notify("เปลี่ยนชื่อแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}
  };
}
// "ยกเลิกบิล" on an occupied seat card — same rule as cancelling a table from its card: the whole
// open tab becomes one "รอตรวจสอบ" bill in Bill History and the seat is freed. Nothing is restocked
// here; the owner decides that when closing the review out (see createSeatReviewBill).
function cancelSeatOrdersDialog(id){
  const seat=(state.seatTables||[]).find(item=>String(item.id)===String(id));
  const orders=(state.posOrders||[]).filter(order=>order.orderType==="SEAT"&&String(order.seatId)===String(id)&&order.status==="CONFIRMED"&&order.billingStatus==="UNBILLED");
  if(!orders.length){notify("ไม่มีรายการที่ยังไม่ได้ชำระสำหรับโซนนี้แล้ว",true);return;}
  const total=orders.reduce((sum,order)=>sum+Number(order.total||0),0);
  openModal(`<h3>ยกเลิกบิล — ${escapeHtml(seat?.name||"")}</h3><p class="muted">ไม่เก็บเงิน · ออเดอร์ที่ยืนยันแล้ว ${orders.length} รายการ (${money(total)}) จะไปอยู่ในประวัติบิลสถานะ <b>รอตรวจสอบ</b> ให้เจ้าของร้านตรวจสอบ</p><form id="cancelSeatOrdersForm" class="form"><label>เหตุผลที่ยกเลิก</label><input name="reason" required><div class="actions"><button class="outline" type="button" id="cancelSeatOrdersBack">กลับ</button><button class="danger">ยืนยันยกเลิกบิล</button></div></form>`);
  $("#cancelSeatOrdersBack").onclick=closeModal;
  $("#cancelSeatOrdersForm").onsubmit=async event=>{
    event.preventDefault();
    const reason=new FormData(event.target).get("reason"),button=event.target.querySelector("button.danger");
    button.disabled=true;
    try{await api(`/api/seats/${id}/cancel`,{method:"POST",body:JSON.stringify({reason})});closeModal();await refresh();notify("ยกเลิกบิลแล้ว — ส่งเข้ารายการรอตรวจสอบในประวัติบิล");}
    catch(error){notify(error.message,true);button.disabled=false;}
  };
}

const posScopeSeat=posScope;posScope=function(){return posContext.orderType==="SEAT"?`seat:${posContext.seatId}`:posScopeSeat();};

const posContextHeaderSeat=posContextHeader;posContextHeader=function(){
  if(posContext.orderType!=="SEAT")return posContextHeaderSeat();
  const seat=(state.seatTables||[]).find(item=>String(item.id)===String(posContext.seatId));
  return `<div class="card pos-context"><h3>เพิ่มอาหาร/เครื่องดื่ม</h3><b>${escapeHtml(seat?.name||"โซนที่นั่ง")}</b><span class="muted"> · ที่นั่ง/บาร์ ไม่มีค่าโต๊ะ</span>${posOrder?`<span class="badge">รายการร่างเดิม ${escapeHtml(posOrder.orderNumber)}</span>`:""}<p class="muted">ยอดนี้เป็นค่าสินค้าเท่านั้น · คิดเงินแยกจากบิลโต๊ะ</p></div>`;
};

const posNewOrderSeat=posNewOrder;posNewOrder=function(){
  if(posContext.orderType!=="SEAT")return posNewOrderSeat();
  const seat=(state.seatTables||[]).find(item=>String(item.id)===String(posContext.seatId));
  return `<p class="muted">สร้างรายการร่างก่อนเพิ่มสินค้า</p><form id="newPosOrder" class="form"><input type="hidden" name="orderType" value="SEAT"><input type="hidden" name="seatId" value="${escapeHtml(posContext.seatId)}"><p><b>${escapeHtml(seat?.name||"โซนที่นั่ง")}</b> · ยอดนี้เป็นค่าสินค้าเท่านั้น</p><label>หมายเหตุ</label><input name="note"><button id="createPosOrder">สร้างรายการร่าง</button></form>`;
};

// Full rewrite (not a wrap): SEAT needs the same context-restore-from-localStorage and
// draft-validity handling that TABLE already gets, both threaded through the middle of this
// function rather than appended at an edge, so wrapping it would mean duplicating the whole body
// anyway.
loadPos=async function(){
  try{
    posError=null;posOrder=null;
    const stored=localStorage.getItem(posContextKey());
    if(stored){
      try{
        const parsed=JSON.parse(stored);
        if(parsed?.orderType==="TABLE"&&parsed.tableId)posContext={orderType:"TABLE",tableId:String(parsed.tableId)};
        else if(parsed?.orderType==="SEAT"&&parsed.seatId)posContext={orderType:"SEAT",seatId:String(parsed.seatId)};
      }catch{localStorage.removeItem(posContextKey());}
    }
    const [products,categories,history]=await Promise.all([api("/api/products?status=ACTIVE&pageSize=100"),api("/api/product-categories"),api("/api/pos-orders?pageSize=10")]);
    posData={products:products.items,categories:categories.items};posHistory=history.items;
    const saved=localStorage.getItem(posStorageKey());
    if(saved){
      try{
        const result=await api(`/api/pos-orders/${saved}`),order=result.order,valid=order.status==="DRAFT"&&((posContext.orderType==="TABLE"&&order.orderType==="TABLE"&&String(order.tableId)===String(posContext.tableId))||(posContext.orderType==="SEAT"&&order.orderType==="SEAT"&&String(order.seatId)===String(posContext.seatId))||(posContext.orderType==="WALK_IN"&&order.orderType==="WALK_IN"));
        if(valid)posOrder=order;else{localStorage.removeItem(posStorageKey());notify("พบรายการร่างของบริบทอื่น จึงไม่ได้เปิดใช้งาน",true);}
      }catch{localStorage.removeItem(posStorageKey());}
    }
  }catch(error){posError=error.message;}
};

// No rewards/coupons/discount for a seat tab in this first pass (mirrors how WALK_IN started) —
// just the same split-payment panel table/walk-in checkout already uses.
async function seatCheckoutDialog(id){
  try{
    const preview=await api(`/api/seats/${id}/billing-preview`);
    openModal(`<h3>ตัวอย่างบิล — ${escapeHtml(preview.seatName)}</h3><p class="muted">รวม ${preview.orderIds.length} ออเดอร์ที่ยืนยันแล้ว</p><div class="total">รวมทั้งสิ้น ${money(preview.total)}</div>${paymentPanelHtml(preview.totalSatang)}<div class="actions"><button class="outline" id="cancelSeatCheckout">กลับ</button><button class="success" id="confirmSeatBill">ยืนยันสร้างบิล</button></div>`);
    bindPaymentPanel();
    $("#cancelSeatCheckout").onclick=closeModal;
    $("#confirmSeatBill").onclick=async()=>{
      const button=$("#confirmSeatBill");button.disabled=true;
      try{
        const created=await api(`/api/seats/${id}/create-bill`,{method:"POST",body:JSON.stringify(paymentPanelPayload())});
        closeModal();await refresh();
        openSeatPaymentConfirmation(created.bill,created.payments||[created.payment]);
      }catch(error){notify(error.message,true);button.disabled=false;}
    };
  }catch(error){notify(error.message,true);}
}
function openSeatPaymentConfirmation(bill,payments){
  const list=Array.isArray(payments)?payments:[payments];
  openModal(`<h3>ยืนยันรับชำระ</h3><p>บิล <b>${escapeHtml(bill.number)}</b></p>${paymentListSummary(list)}<div class="actions"><button id="confirmSeatPay">ยืนยันรับชำระ</button><button class="outline" id="cancelSeatPay">ยกเลิกรายการชำระ</button></div>`);
  $("#confirmSeatPay").onclick=async()=>{
    const button=$("#confirmSeatPay");button.disabled=true;
    try{await confirmAllPayments(list);closeModal();await refresh();notify("ชำระเงินแล้ว");offerPrint(bill.id);}catch(error){notify(error.message,true);button.disabled=false;}
  };
  $("#cancelSeatPay").onclick=async()=>{
    try{await Promise.all(list.map(p=>api(`/api/payments/${p.id}/cancel`,{method:"POST"})));closeModal();await refresh();notify("ยกเลิกรายการชำระแล้ว");}catch(error){notify(error.message,true);}
  };
}

// Settings: a plain named list (add/rename/remove), OWNER only — seats aren't hardware, so they
// don't belong in the table-count control above.
function seatZonesPanel(){
  const seats=state.seatTables||[];
  const rows=seats.map(seat=>`<tr><td>${escapeHtml(seat.name)}</td><td><span class="badge ${seat.status}">${seat.status==="occupied"?"มีลูกค้า":"ว่าง"}</span></td><td><div class="actions"><button type="button" class="outline" data-seat-rename="${seat.id}">เปลี่ยนชื่อ</button><button type="button" class="danger" data-seat-remove="${seat.id}">ลบ</button></div></td></tr>`).join("")||`<tr><td colspan="3" class="muted">ยังไม่มีโซนที่นั่ง</td></tr>`;
  return `<div class="card form" style="margin-top:18px"><h3>โซนที่นั่ง/บาร์</h3><p class="muted">สำหรับลูกค้าที่นั่งกินดื่มโดยไม่ได้เล่นโต๊ะสนุกเกอร์ — เพิ่มโซนไว้ล่วงหน้า แล้วกด "เพิ่มอาหาร/เครื่องดื่ม" จากหน้าภาพรวมได้เลย</p><table><tr><th>ชื่อ</th><th>สถานะ</th><th></th></tr>${rows}</table><form id="addSeatForm"><label>เพิ่มโซนใหม่</label><input name="name" placeholder="เช่น โต๊ะบาร์ 1" required><button>เพิ่มโซนที่นั่ง</button></form></div>`;
}
const settingsSeats=settings;settings=function(){
  const base=settingsSeats();
  if(state.user.role!=="OWNER"||settingsTabView!=="general")return base;
  return base+seatZonesPanel();
};

// One shared passcode, separate from anyone's login password, gating the product screen and Void —
// OWNER-only to view or change (a MANAGER still types it to get past those two gates, same as
// everyone else, but never sees whether it's set or gets to replace it).
function managerPasscodePanel(){
  const info=managerPasscodeInfo||{isSet:false,mustChange:false,setAt:null};
  const nag=info.mustChange?`<p class="wizard-status warning">รหัสผู้จัดการถูกรีเซ็ตฉุกเฉินเป็นค่าเริ่มต้น (00000000) — เปลี่ยนเป็นรหัสใหม่ด้วยแบบฟอร์มนี้โดยเร็ว</p>`:"";
  const status=info.isSet?`<p class="muted">ตั้งไว้แล้ว${info.setAt?` (${new Date(info.setAt).toLocaleString("th-TH")})`:""}</p>`:`<p class="muted">ยังไม่ได้ตั้ง — หน้าจัดการสินค้าและ Void จะยังไม่ถามรหัสจนกว่าจะตั้งที่นี่</p>`;
  return `<div class="card form" style="margin-top:18px"><h3>รหัสผู้จัดการ (จัดการสินค้า / Void บิล)</h3><p class="muted">รหัสเดียวใช้ร่วมกันทั้งร้าน แยกจากรหัสผ่านล็อกอินของแต่ละคน — คอมพิวเตอร์ร้านมีคนอื่นใช้งานด้วย รหัสนี้กันไม่ให้คนที่ไม่รู้รหัสจัดการสินค้าหรือ Void บิลได้ แม้จะล็อกอินอยู่</p>${nag}${status}<form id="managerPasscodeForm">${info.isSet?`<label>รหัสผู้จัดการเดิม</label><input name="currentPasscode" type="password" autocomplete="off" required>`:""}<label>รหัสผู้จัดการใหม่ (อย่างน้อย 8 ตัว)</label><input name="newPasscode" type="password" autocomplete="off" required minlength="8"><label>ยืนยันรหัสใหม่</label><input name="confirmPasscode" type="password" autocomplete="off" required minlength="8"><button>${info.isSet?"เปลี่ยนรหัสผู้จัดการ":"ตั้งรหัสผู้จัดการ"}</button></form></div>`;
}
let managerPasscodeInfo=null;
async function loadManagerPasscodeInfo(){try{managerPasscodeInfo=await api("/api/manager-passcode/status");}catch{managerPasscodeInfo=null;}}
const settingsManagerPasscode=settings;settings=function(){
  const base=settingsManagerPasscode();
  if(state.user.role!=="OWNER"||settingsTabView!=="general")return base;
  return base+managerPasscodePanel();
};
const bindManagerPasscode=bind;bind=function(){
  bindManagerPasscode();
  const form=$("#managerPasscodeForm");if(!form)return;
  form.onsubmit=async event=>{
    event.preventDefault();
    const data=Object.fromEntries(new FormData(form)),button=form.querySelector("button");
    if(data.newPasscode!==data.confirmPasscode)return notify("รหัสผู้จัดการใหม่ทั้งสองช่องไม่ตรงกัน",true);
    button.disabled=true;
    try{await api("/api/manager-passcode",{method:"PUT",body:JSON.stringify(data)});await loadManagerPasscodeInfo();render();notify("บันทึกรหัสผู้จัดการแล้ว");}
    catch(error){notify(error.message,true);button.disabled=false;}
  };
};
// Loaded once the Settings page is actually opened by an OWNER — not part of the shared /api/state
// poll everyone gets, since it is OWNER-only information.
const navManagerPasscode=nav;nav=function(){
  navManagerPasscode();
  document.querySelectorAll('aside button[data-page="settings"]').forEach(button=>{const original=button.onclick;button.onclick=async()=>{if(state?.user?.role==="OWNER")await loadManagerPasscodeInfo();await original();};});
};

const bindSeats=bind;bind=function(){
  bindSeats();
  document.querySelectorAll("[data-seat-order]").forEach(button=>button.onclick=()=>seatOrderDialog(button.dataset.seatOrder));
  document.querySelectorAll("[data-seat-checkout]").forEach(button=>button.onclick=()=>seatCheckoutDialog(button.dataset.seatCheckout));
  // Who's currently sitting here — a transient label, separate from the zone's permanent name in
  // Settings, and cleared automatically once the tab is paid off. Uses an in-app modal, not
  // window.prompt() — Electron's renderer does not reliably show that dialog, which made the
  // button look like it did nothing when clicked.
  document.querySelectorAll("[data-seat-nickname]").forEach(button=>button.onclick=()=>seatNicknameDialog(button.dataset.seatNickname));
  $("#addSeatForm")&&($("#addSeatForm").onsubmit=async event=>{
    event.preventDefault();
    const form=event.target,button=form.querySelector("button");
    button.disabled=true;
    try{await api("/api/seats",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});await refresh();notify("เพิ่มโซนที่นั่งแล้ว");}catch(error){notify(error.message,true);button.disabled=false;}
  });
  document.querySelectorAll("[data-seat-rename]").forEach(button=>button.onclick=()=>seatRenameDialog(button.dataset.seatRename));
  document.querySelectorAll("[data-seat-cancel-orders]").forEach(button=>button.onclick=()=>cancelSeatOrdersDialog(button.dataset.seatCancelOrders));
  document.querySelectorAll("[data-seat-remove]").forEach(button=>button.onclick=()=>{
    const seat=(state.seatTables||[]).find(item=>String(item.id)===String(button.dataset.seatRemove));
    confirmAction({title:"ลบโซนที่นั่ง",description:seat?.name||"",onConfirm:async()=>{
      try{await api(`/api/seats/${button.dataset.seatRemove}`,{method:"DELETE"});await refresh();notify("ลบโซนที่นั่งแล้ว");}catch(error){notify(error.message,true);}
    }});
  });
};

// Checkout is CASHIER/OWNER/MANAGER only (same TABLE_CLOSE permission the backend route enforces);
// STAFF never sees the button, same treatment as [data-checkout] on a table card.
const applyPermissionSeats=applyPermissionVisibility;applyPermissionVisibility=function(){
  applyPermissionSeats();
  if(!["OWNER","MANAGER","CASHIER"].includes(state.user?.role))document.querySelectorAll("[data-seat-checkout]").forEach(button=>button.remove());
  // [data-seat-cancel-orders] is deliberately NOT gated: like a table card's "ยกเลิก" it only sends
  // the tab to a "รอตรวจสอบ" bill — restocking and closing it out is the owner's password-gated Void.
};

// ---- Stuck "awaiting_payment" bills: pay or cancel, wherever one is visible ------------------
// A table/seat card, or a Bill History row, previously showed a bill sitting unpaid with no way to
// finish or back out of it — the only recourse was OWNER/MANAGER's Void, which asks a "what
// happened to the goods" question meant for reversing a completed sale, not for a checkout that was
// simply never finished. These two actions are shared (same data attributes) across every place an
// awaiting_payment bill can appear.
async function resumeBillPayment(billId){
  try{
    const data=await api(`/api/bills/${billId}`);
    const pending=(data.payments||[]).filter(p=>p.status==="pending");
    if(!pending.length){notify("บิลนี้ไม่มีรายการรอชำระแล้ว — ลองยกเลิกแล้วเปิดใหม่",true);return;}
    openModal(`<h3>ค้างชำระ — ${escapeHtml(data.bill.tableName||data.bill.number)}</h3><p>บิล <b>${escapeHtml(data.bill.number)}</b></p>${paymentListSummary(pending)}<div class="actions"><button id="confirmResumePay">ยืนยันรับชำระ</button><button class="outline" id="cancelResumeDialog">ปิด</button></div>`);
    $("#cancelResumeDialog").onclick=closeModal;
    $("#confirmResumePay").onclick=async()=>{
      const button=$("#confirmResumePay");button.disabled=true;
      try{await confirmAllPayments(pending);closeModal();await refresh();if(page==="bills"){await loadBillHistory();render();}notify("ชำระเงินแล้ว");offerPrint(data.bill.id);}catch(error){notify(error.message,true);button.disabled=false;}
    };
  }catch(error){notify(error.message,true);}
}
function cancelAwaitingBill(billId,label){
  confirmAction({title:"ยกเลิกบิลที่ค้างชำระ",description:label?`${label} — ลูกค้ายังไม่ได้ชำระเงิน จะคืนสถานะกลับไปเหมือนเดิมก่อนคิดเงิน`:"ลูกค้ายังไม่ได้ชำระเงิน จะคืนสถานะกลับไปเหมือนเดิมก่อนคิดเงิน",onConfirm:async()=>{
    // A bill's own page (Bill History) tracks a separate, paginated `billHistory` object that
    // refresh() never touches — without reloading it too, a just-cancelled row would keep showing
    // "รอชำระ" with stale action buttons until the next manual search or navigation.
    try{await api(`/api/bills/${billId}/reopen`,{method:"POST",body:"{}"});await refresh();if(page==="bills"){await loadBillHistory();render();}notify("ยกเลิกบิลที่ค้างชำระแล้ว");}catch(error){notify(error.message,true);}
  }});
}
const bindAwaitingPayment=bind;bind=function(){
  bindAwaitingPayment();
  document.querySelectorAll("[data-resume-pay]").forEach(button=>button.onclick=()=>resumeBillPayment(button.dataset.resumePay));
  document.querySelectorAll("[data-cancel-awaiting]").forEach(button=>button.onclick=()=>cancelAwaitingBill(button.dataset.cancelAwaiting,button.dataset.cancelAwaitingLabel));
};
// Same role gate as [data-checkout]/[data-seat-checkout] — STAFF can order but not touch money.
const applyPermissionAwaitingPayment=applyPermissionVisibility;applyPermissionVisibility=function(){
  applyPermissionAwaitingPayment();
  if(!["OWNER","MANAGER","CASHIER"].includes(state.user?.role))document.querySelectorAll("[data-resume-pay],[data-cancel-awaiting]").forEach(button=>button.remove());
};

// A table stuck "awaiting_payment" (bill created but never paid — the confirm dialog was closed, or
// the payment step itself failed) previously showed only a dead-end label. Give it the same
// pay/cancel actions a seat or Bill History row gets, keyed off the matching bill in state.bills.
const tableCardAwaitingPayment=tableCardV2;tableCardV2=function(table){
  const html=tableCardAwaitingPayment(table);
  if(table.status!=="awaiting_payment")return html;
  const bill=(state.bills||[]).find(item=>String(item.tableId)===String(table.id)&&item.status==="awaiting_payment");
  if(!bill)return html;
  return html.replace('<span class="muted">รอยืนยันการชำระเงิน</span>',`<button class="success" data-resume-pay="${bill.id}">ชำระเงิน</button><button class="danger" data-cancel-awaiting="${bill.id}" data-cancel-awaiting-label="${escapeHtml(table.name)}">ยกเลิก</button>`);
};

// Bill History: a "รอชำระ" row could only be Voided (OWNER/MANAGER, and framed as reversing a
// completed sale) — never actually paid, and never cancellable by a CASHIER at all. Full rewrite
// (not a wrap — there is nothing to compose with, this is the only definition) that is the base
// function plus one extra "ชำระเงิน" button per awaiting_payment row, reusing the same
// data-resume-pay action every other stuck-bill surface uses.
// "pending_review" is a tab cancelled from a table/seat card — nothing collected, waiting for the
// owner to check it and close it out (the row's "ตรวจสอบ" button is the same password-gated Void).
const BILL_STATUS_LABELS={paid:"ชำระแล้ว",awaiting_payment:"รอชำระ",void:"ยกเลิก",pending_review:"รอตรวจสอบ"};
// The search form used to come back blank after every search (the page re-renders from scratch), so
// a status filter that WAS applied looked like it had been ignored. Remember what was searched.
let billSearchValues={};
columnFilters.bills=columnFilters.bills||{};columnSorts.bills=columnSorts.bills||{};
searchBills=async function(event){event.preventDefault();billSearchValues=Object.fromEntries(new FormData(event.target));const params=new URLSearchParams(billSearchValues);params.set("page","1");params.set("pageSize","50");await loadBillHistory(params.toString());render();};
bills=function(){
  const result=billHistory||{items:state.bills,pagination:{page:1,total:state.bills.length,totalPages:1}};
  const method=b=>b.paymentMethod==="transfer"?"โอนเงิน":b.paymentMethod==="qr"?"QR Payment":"เงินสด";
  const label=b=>BILL_STATUS_LABELS[b.status]||"รอชำระ";
  const value=name=>escapeHtml(billSearchValues[name]||"");
  const statusOptions=Object.entries(BILL_STATUS_LABELS).map(([key,text])=>`<option value="${key}" ${billSearchValues.status===key?"selected":""}>${text}</option>`).join("");
  const reviewNote=b=>b.status==="pending_review"?`<br><small class="review-note">ยกเลิกจาก${b.reviewSource==="SEAT_CANCEL"?"โซนที่นั่ง":"การ์ดโต๊ะ"} · ${escapeHtml(b.reviewReason||"-")}</small>`:"";
  const row=b=>`<tr data-row data-status="${escapeHtml(b.status)}"><td>${escapeHtml(b.receiptNumber||b.number)}</td><td>${new Date(b.createdAt).toLocaleString("th-TH")}</td><td>${escapeHtml(b.tableName)}<br><small>${escapeHtml(b.memberName)}</small>${reviewNote(b)}</td><td>${money(b.total)}</td><td>${b.status==="pending_review"?"-":method(b)}</td><td><span class="badge ${escapeHtml(b.status)}">${label(b)}</span></td><td><div class="actions">${b.status==="awaiting_payment"?`<button class="success" data-resume-pay="${b.id}">ชำระเงิน</button><button class="danger" data-cancel-awaiting="${b.id}" data-cancel-awaiting-label="${escapeHtml(b.tableName||b.number)}">ยกเลิก</button>`:""}<button class="outline" data-bill-details="${b.id}">รายละเอียด</button><button class="outline" data-bill-reprint="${b.id}">พิมพ์ซ้ำ</button>${b.status==="pending_review"?`<button class="review" data-void-bill="${b.id}">ตรวจสอบ</button>`:b.status!=="void"?`<button class="danger" data-void-bill="${b.id}">Void</button>`:""}</div></td></tr>`;
  const statusPick=colPick("bills","status",Object.entries(BILL_STATUS_LABELS).map(([key,text])=>({value:key,label:text})),"ทุกสถานะ");
  return `<div class="card"><h3>ประวัติบิล</h3><form id="billSearchForm" class="two"><input name="receipt" placeholder="ค้นหาเลขใบเสร็จ" value="${value("receipt")}"><input name="table" placeholder="ค้นหาโต๊ะ / หมายเลขโต๊ะ" value="${value("table")}"><input name="from" type="date" value="${value("from")}"><input name="to" type="date" value="${value("to")}"><select name="status"><option value="">ทุกสถานะ</option>${statusOptions}</select><button>ค้นหา</button></form><p class="muted">พบ ${result.pagination.total} บิล · เรียงรายการล่าสุดก่อน${historyScopeNote(result.scope)}</p></div><div class="card inventory-table-wrap" id="billsTable">${colFilterNote}<table><tr><th>เลขบิล</th><th>เวลา</th><th>โต๊ะ / ลูกค้า</th><th>ยอด</th><th>การชำระ</th><th>สถานะ</th><th></th></tr><tr class="col-filter-row"><td></td><td></td><td></td><td></td><td></td><td>${statusPick}</td><td></td></tr>${result.items.map(row).join("")||`<tr><td colspan="7" class="muted">ไม่พบบิลตามเงื่อนไข</td></tr>`}<tr data-filter-empty class="hidden"><td colspan="7" class="muted">ไม่มีบิลที่ตรงกับตัวกรอง</td></tr></table></div>`;
};
const bindBillsColumnFilters=bind;bind=function(){bindBillsColumnFilters();bindColumnFilters("#billsTable","bills");};

// Every Void needs the account password (checked on the server too), and a pending_review bill opens
// as "ตรวจสอบ" — same Void underneath, worded as closing out the review. For a review bill no
// restock choice is pre-selected: whether the goods were really consumed is exactly what the
// reviewer is deciding, so they have to pick one rather than inherit a default.
voidBillDialog=function(id){
  const bill=(billHistory?.items||state.bills).find(item=>item.id===id);if(!bill)return;
  const review=bill.status==="pending_review";
  const choices=review?voidModeChoices(bill).replace(/\schecked(?=\s)/g,""):voidModeChoices(bill);
  const intro=review?`<p>ยกเลิกจาก${bill.reviewSource==="SEAT_CANCEL"?"โซนที่นั่ง":"การ์ดโต๊ะ"} <b>${escapeHtml(bill.tableName)}</b>${bill.memberName&&bill.memberName!=="ลูกค้าทั่วไป"?` (${escapeHtml(bill.memberName)})`:""}<br>ยอดที่ไม่ได้เก็บเงิน: <b>${money(bill.total)}</b>${Number(bill.playAmount)?` (ค่าโต๊ะ ${money(bill.playAmount)} · สินค้า ${money(bill.foodAmount)})`:""}<br>เหตุผลที่แจ้งตอนยกเลิก: ${escapeHtml(bill.reviewReason||"-")}</p>`:`<p class="muted">ข้อมูลบิลและการชำระจะไม่ถูกลบ</p>`;
  const passcodeSet=state.managerPasscodeSet;
  const passcodeField=passcodeSet?`<label>รหัสผู้จัดการ</label><input id="voidPassword" type="password" autocomplete="off" required>`:`<label>รหัสผู้จัดการ</label><p class="muted">ยังไม่ได้ตั้งรหัสผู้จัดการ — ตั้งได้ที่ตั้งค่า → ทั่วไป (ตอนนี้ยังไม่ต้องกรอก)</p>`;
  openModal(`<h3>${review?"ตรวจสอบและปิดรายการ":"Void บิล"} ${escapeHtml(bill.receiptNumber||bill.number)}</h3>${intro}${choices}<label>${review?"บันทึกผลการตรวจสอบ":"เหตุผลการ Void"}</label><textarea id="voidReason" required></textarea>${passcodeField}<button class="danger" id="confirmVoid">${review?"ยืนยันปิดรายการ":"ยืนยัน Void"}</button>`);
  $("#confirmVoid").onclick=async()=>{
    const reason=$("#voidReason").value.trim(),password=$("#voidPassword")?.value||"",hasChoices=Boolean(document.querySelector("input[name=voidMode]")),voidMode=document.querySelector("input[name=voidMode]:checked")?.value;
    if(!reason)return notify(review?"กรุณาบันทึกผลการตรวจสอบ":"กรุณาระบุเหตุผลการ Void",true);
    if(review&&hasChoices&&!voidMode)return notify("กรุณาเลือกว่าสินค้าในรายการนี้จะให้ทำอย่างไร",true);
    if(passcodeSet&&!password)return notify("กรุณาใส่รหัสผู้จัดการเพื่อยืนยัน",true);
    const button=$("#confirmVoid");button.disabled=true;
    try{const result=await api(`/api/bills/${id}`,{method:"DELETE",body:JSON.stringify({reason,password,...(voidMode?{voidMode}:{})})});closeModal();await refresh();await loadBillHistory();render();notify(result.message);}
    catch(error){notify(error.message,true);button.disabled=false;if(error.code==="WRONG_PASSCODE"&&$("#voidPassword")){$("#voidPassword").value="";$("#voidPassword").focus();}}
  };
};

// Cancelling a table from its card no longer makes the tab vanish: it becomes a "รอตรวจสอบ" bill in
// Bill History for the owner (see createTableReviewBill). The old handler was a bare confirm() with
// no reason — the reason is now required, since it is the first thing the reviewer will read.
function cancelTableForReviewDialog(id){
  const table=state.tables.find(item=>String(item.id)===String(id));if(!table)return;
  const orders=(state.posOrders||[]).filter(order=>order.status==="CONFIRMED"&&order.billingStatus==="UNBILLED"&&String(order.tableId)===String(id)&&order.tableSessionId===table.runtimeSessionId);
  const productTotal=orders.reduce((sum,order)=>sum+Number(order.total||0),0);
  openModal(`<h3>ยกเลิกโต๊ะ — ${escapeHtml(table.name)}</h3><p class="muted">ไม่เก็บเงิน · รายการนี้จะไปอยู่ในประวัติบิลสถานะ <b>รอตรวจสอบ</b> ให้เจ้าของร้านตรวจสอบ</p><p>ค่าโต๊ะที่ใช้ไปแล้ว: <b>${money(table.currentPrice||0)}</b><br>สินค้าที่สั่งแล้ว: <b>${money(productTotal)}</b> (${orders.length} ออเดอร์)</p><form id="cancelTableForm" class="form"><label>เหตุผลที่ยกเลิก</label><input name="reason" required><div class="actions"><button class="outline" type="button" id="cancelTableBack">กลับ</button><button class="danger">ยืนยันยกเลิกโต๊ะ</button></div></form>`);
  $("#cancelTableBack").onclick=closeModal;
  $("#cancelTableForm").onsubmit=async event=>{
    event.preventDefault();
    const reason=new FormData(event.target).get("reason"),button=event.target.querySelector("button.danger");button.disabled=true;
    try{const result=await api(`/api/tables/${id}/cancel`,{method:"POST",body:JSON.stringify({reason})});closeModal();await refresh();notify(result.warning||"ยกเลิกโต๊ะแล้ว — ส่งเข้ารายการรอตรวจสอบในประวัติบิล",!!result.warning);}
    catch(error){notify(error.message,true);button.disabled=false;}
  };
}
const bindTableCancelReview=bind;bind=function(){bindTableCancelReview();document.querySelectorAll("[data-cancel]").forEach(button=>button.onclick=()=>cancelTableForReviewDialog(button.dataset.cancel));};

// ---- Product screen: password step-up on a shared shop computer ------------------------------
// Staff use the shop computer too, so an OWNER/MANAGER session left open must not let whoever sits
// down edit prices or stock. The screen asks for the password once on the way in; every edit keeps
// it open for another 10 minutes; 10 idle minutes, or leaving the screen, locks it again. The server
// enforces the same rule (requireElevation in index.js) — this is the matching UI, not the guard.
const PRODUCTS_ELEVATION_MS=10*60*1000;
let productsElevatedUntil=0,productsElevatedFor=null;
function productsElevated(){return productsElevatedUntil>Date.now()&&productsElevatedFor===state?.user?.userId;}
function endProductsElevation(){if(!productsElevatedUntil)return;productsElevatedUntil=0;productsElevatedFor=null;api("/api/auth/elevate?scope=products",{method:"DELETE"}).catch(()=>{});}
const productsBeforeElevation=products;products=function(){
  if(productsElevated())return productsBeforeElevation();
  const notSetNote=state.managerPasscodeSet?"":`<p class="muted">ยังไม่ได้ตั้งรหัสผู้จัดการ — ตั้งได้ที่ตั้งค่า → ทั่วไป ก่อน ตอนนี้กดปุ่มด้านล่างได้เลยโดยไม่ต้องกรอกอะไร</p>`;
  return `<div class="card form products-lock"><h3>🔒 จัดการสินค้า</h3><p class="muted">หน้านี้แก้ไขราคาและสต็อกได้ — กรุณายืนยัน<b>รหัสผู้จัดการ</b>ก่อนเข้าใช้งาน (แยกจากรหัสผ่านบัญชีของคุณ)<br>ถ้าไม่มีการแก้ไขภายใน 10 นาที หรือออกจากหน้านี้ ระบบจะล็อกหน้านี้อีกครั้ง</p>${notSetNote}<form id="productsUnlockForm"><label>รหัสผู้จัดการ</label><input id="productsUnlockPassword" name="password" type="password" autocomplete="off" ${state.managerPasscodeSet?"required":""}><button>เข้าจัดการสินค้า</button></form></div>`;
};
const bindProductsElevation=bind;bind=function(){
  bindProductsElevation();
  const form=$("#productsUnlockForm");if(!form)return;
  form.onsubmit=async event=>{
    event.preventDefault();
    const input=$("#productsUnlockPassword"),button=form.querySelector("button");button.disabled=true;
    try{await api("/api/auth/elevate",{method:"POST",body:JSON.stringify({scope:"products",password:input.value})});productsElevatedUntil=Date.now()+PRODUCTS_ELEVATION_MS;productsElevatedFor=state.user.userId;await loadInventory();render();}
    catch(error){notify(error.message,true);input.value="";input.focus();button.disabled=false;}
  };
};
// Every successful product write keeps the screen open another 10 minutes (the server does the same
// on its side); a REAUTH_REQUIRED from the server means it lapsed there first — show the lock again.
const apiBeforeProductsElevation=api;api=async function(url,options={}){
  const productWrite=(url.startsWith("/api/products")||url.startsWith("/api/product-categories"))&&options.method&&options.method!=="GET";
  try{const result=await apiBeforeProductsElevation(url,options);if(productWrite&&productsElevated())productsElevatedUntil=Date.now()+PRODUCTS_ELEVATION_MS;return result;}
  catch(error){if(error.code==="REAUTH_REQUIRED"){productsElevatedUntil=0;productsElevatedFor=null;if(page==="products"){closeModal();render();}}throw error;}
};
// Leaving the screen locks it. Also keeps a half-typed unlock password across the periodic re-render
// (a table in play triggers a full re-render every 15 s, which would otherwise wipe the field).
let lastRenderedPageForElevation=null;
const renderBeforeProductsElevation=render;render=function(...args){
  if(lastRenderedPageForElevation==="products"&&page!=="products")endProductsElevation();
  lastRenderedPageForElevation=page;
  const field=$("#productsUnlockPassword"),typed=field?.value,focused=Boolean(field)&&document.activeElement===field;
  const result=renderBeforeProductsElevation.apply(this,args);
  const again=$("#productsUnlockPassword");if(again&&typed)again.value=typed;if(again&&(focused||typed))again.focus();
  return result;
};
setInterval(()=>{if(productsElevatedUntil&&!productsElevated()){productsElevatedUntil=0;productsElevatedFor=null;if(page==="products"){closeModal();render();notify("ไม่มีการแก้ไขสินค้าเกิน 10 นาที — ล็อกหน้าจัดการสินค้าแล้ว กรุณายืนยันรหัสผ่านอีกครั้ง",true);}}},15000);

// ---- เช็กสต็อก: a count sheet for the 58mm receipt printer ------------------------------------
// The last thing on ภาพรวม. Prints every active, stock-tracked product grouped by category, with the
// system's quantity and an empty box to write the counted number in, so the person counting can
// walk the shelves with the slip and the differences can be keyed in afterwards via "ปรับสต็อก".
// Same page setup as the receipt (58mm roll, ~48mm printable) so it goes to the same printer.
async function loadStockCheckProducts(){
  const all=[];
  for(let page=1;page<=50;page+=1){
    const result=await api(`/api/products?status=ACTIVE&pageSize=1000&page=${page}`);
    all.push(...(result.items||[]));
    if(page>=(result.pagination?.totalPages||1))break;
  }
  return all.filter(product=>product.trackStock);
}
function stockCheckSheetHtml(products,{shopName="",printedAt=new Date()}={}){
  const byCategory=new Map();
  for(const product of products){const key=product.categoryName||"อื่น ๆ";if(!byCategory.has(key))byCategory.set(key,[]);byCategory.get(key).push(product);}
  const groups=[...byCategory.entries()].sort(([a],[b])=>a.localeCompare(b,"th"));
  const qty=n=>Number(n||0).toLocaleString("th-TH");
  const rows=groups.map(([category,items])=>`<tr class="cat"><td colspan="3">${escapeHtml(category)} (${items.length})</td></tr>`
    +items.sort((a,b)=>String(a.name).localeCompare(String(b.name),"th")).map(product=>`<tr><td class="name">${escapeHtml(product.name)}</td><td class="num">${qty(product.stockQuantity)}</td><td class="count"><span class="box"></span></td></tr>`).join("")).join("");
  const stamp=printedAt.toLocaleString("th-TH",{dateStyle:"short",timeStyle:"short"});
  return `<!doctype html><meta charset="utf-8"><title>ใบเช็กสต็อก</title><style>@page{size:58mm auto;margin:0}*{box-sizing:border-box}body{width:48mm;margin:0;padding:2mm 1.5mm;font:12px Arial;color:#000}.center{text-align:center}.line{border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:3px 0;vertical-align:middle}th{font-size:10px;border-bottom:1px solid #000}.name{width:57%;overflow-wrap:anywhere;padding-right:2px}.num{width:22%;text-align:right;padding-right:3px}.count{width:21%;text-align:center}th{white-space:nowrap}th.num{text-align:right;padding-right:0}th.count{text-align:center}.box{display:inline-block;width:8mm;height:4.5mm;border:1px solid #000;vertical-align:middle}tr.cat td{font-weight:bold;padding-top:6px;border-bottom:1px dotted #000}tbody tr{break-inside:avoid}.sign{margin-top:10px;font-size:11px}.sign div{margin-top:10px}</style>`
    +`<div class="center"><b>${escapeHtml(shopName)}</b><br><b>ใบเช็กสต็อก</b><br><small>พิมพ์ ${escapeHtml(stamp)}</small></div><div class="line"></div>`
    +(products.length?`<table><thead><tr><th class="name" style="text-align:left">รายการ</th><th class="num">คงเหลือ</th><th class="count">นับ</th></tr></thead><tbody>${rows}</tbody></table>`:`<p class="center">ไม่มีสินค้าที่ติดตามสต็อก</p>`)
    +`<div class="line"></div><div>รวม ${products.length} รายการ</div><div class="sign"><div>ผู้นับ ......................................</div><div>วันที่ ......................................</div></div>`;
}
async function printStockCheck(){
  const button=$("#stockCheckPrint");if(button)button.disabled=true;
  // Open the window inside the click, before the await, or the popup blocker treats it as unsolicited.
  const popup=window.open("","stockcheck","width=420,height=700");
  if(!popup){if(button)button.disabled=false;return notify("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัป",true);}
  popup.document.write('<meta charset="utf-8"><p style="font:12px Arial">กำลังโหลดรายการสินค้า…</p>');
  try{
    const products=await loadStockCheckProducts();
    popup.document.open();popup.document.write(stockCheckSheetHtml(products,{shopName:state.settings?.shopName||""}));popup.document.close();
    setTimeout(()=>{popup.focus();popup.print();},0);
  }catch(error){popup.close();notify(error.message,true);}
  finally{if(button)button.disabled=false;}
}
const dashboardStockCheck=dashboard;dashboard=function(){return dashboardStockCheck()+`<div class="card" style="margin-top:18px"><div class="section-head"><div><h3>เช็กสต็อก</h3><p class="muted">พิมพ์รายการสินค้าในคลังพร้อมจำนวนคงเหลือ และช่องว่างไว้เขียนจำนวนที่นับได้ (เครื่องพิมพ์ 58mm)</p></div><button id="stockCheckPrint">เช็กสต็อก</button></div></div>`;};
const bindStockCheck=bind;bind=function(){bindStockCheck();const button=$("#stockCheckPrint");if(button)button.onclick=printStockCheck;};

nav();
