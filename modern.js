/* กระเป๋าเรา 2026: a reversible presentation layer over the existing ledger.
   Stable Pao/Tim IDs, original backup key, schedules and editor are retained. */
(function () {
  'use strict';
  const C = KrapaoCore, F = FinanceCore;
  const base = {save,renderAll,show,applyTheme,resetForm,openEntry,saveTx,saveProjectModal,addProject,editProject,pocketBalance,validateBackup,confirmRestore};
  let editing = false, layoutBefore = null, pendingEntry = null, pendingProject = null, ready = false;
  let drag = null, projectDetail = null, filter = 'all';
  const icons = {
    plus:'<path d="M12 5v14M5 12h14"/>', settings:'<path d="M4 7h16M4 17h16"/><circle cx="8" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',
    arrow:'<path d="m9 5 7 7-7 7"/>', close:'<path d="m6 6 12 12M6 18 18 6"/>', grip:'<circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/>',
    up:'<path d="m5 15 7-7 7 7"/>',down:'<path d="m5 9 7 7 7-7"/>', check:'<path d="m5 12 4 4L19 6"/>', moon:'<path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z"/>',
    wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8h18M16 12h5v5h-5z"/>', chart:'<path d="M4 4v16h17M8 15v-4M13 15V7M18 15v-7"/>',
    back:'<path d="m15 5-7 7 7 7"/>', eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>', download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>'
  };
  const svg = name => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.wallet}</svg>`;
  const action = (name,label,cls='kr-chip',extra='') => `<button type="button" class="${cls}" data-kr-action="${name}" ${extra}>${label}</button>`;
  const safeId = value => encodeURIComponent(String(value));
  const person = () => ['Pao','Tim'].includes(state.settings.dashboardPerson) ? state.settings.dashboardPerson : 'all';
  const widgets = () => C.normalizeWidgets(state.settings.widgets);
  const amountText = n => money(n).replace(/\.00$/,'');
  const privacy = () => state.settings.hideIncomeHome !== false;
  const walletGoal = p => Number(p.goal || 0);
  const fullSummary = () => C.summary(state,selectedMonth,person(),state.settings.dashboardBasis || 'shares');

  function keepSettings() { if (!state.settings.widgets) state.settings.widgets = widgets(); }
  function clearDrag() {
    if (!drag) return; clearTimeout(drag.timer); cancelAnimationFrame(drag.raf);
    drag.ghost?.remove(); document.querySelectorAll('.kr-dragging,.kr-drop-target').forEach(n=>n.classList.remove('kr-dragging','kr-drop-target')); drag=null;
  }
  function storageWarning(message) {
    let banner=$('krStorageWarning');
    if (!banner) { banner=document.createElement('div');banner.id='krStorageWarning';banner.className='error-banner';banner.setAttribute('role','alert');$('mainContent').prepend(banner); }
    banner.textContent=message;
  }
  save = function () {
    if (pendingEntry) {
      const tx=state.transactions.find(x=>pendingEntry.editId ? x.id===pendingEntry.editId : !pendingEntry.ids.has(x.id));
      if (tx) { tx.useProjectFunds=tx.type==='expense' && !!tx.projectId && pendingEntry.funded; tx.updatedAt=new Date().toISOString();tx.createdAt ||= tx.updatedAt; }
    }
    if (pendingProject) {
      const p=state.projects.find(x=>pendingProject.id ? x.id===pendingProject.id : !pendingProject.ids.has(x.id));
      if (p) p.goal=pendingProject.goal;
    }
    base.save();
  };
  pocketBalance = function (pocketId) { return C.reservations(state).balances[pocketId] || 0; };
  const originalCoreTotals = F.totals;
  F.totals = function (rows,user) {
    const result=originalCoreTotals(rows,user), r=C.reservations(state);
    const released=rows.reduce((sum,tx)=>sum+(tx.type==='expense' ? F.toCents((r.funding[tx.id]||[]).filter(a=>a.user===user).reduce((n,a)=>n+a.amount,0)) : 0),0);
    result.saving=F.fromCents(F.toCents(result.saving)-released); result.available=F.fromCents(F.toCents(result.available)+released);
    result.rate=result.income>0 ? Math.max(0,result.saving)/result.income*100 : 0; return result;
  };
  validateBackup = function (input) {
    if (Number(input?.backupMeta?.version || input?.schemaVersion || 5)>7) throw new Error('ไฟล์นี้เป็นเวอร์ชันใหม่กว่าแอป กรุณาอัปเดตก่อน');
    const value=base.validateBackup(input);
    // Strict references apply to new exports. Legacy backups are preserved and
    // normalized by the original migration instead of silently discarding data.
    if (input.backupMeta?.version===7) C.validateReferences(value);
    value.settings.widgets=C.normalizeWidgets(value.settings.widgets);
    return value;
  };
  confirmRestore = function () {
    base.confirmRestore(); keepSettings(); applyTheme();
    renderModern();
  };
  applyTheme = function () {
    const preference=state.settings.themePreference || state.settings.theme || 'system';
    const theme=preference==='system' ? (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light') : preference;
    state.settings.theme=theme; document.documentElement.dataset.theme=theme;
    document.documentElement.style.colorScheme=theme;
    try { localStorage.setItem('kr-theme',preference); } catch (_) {}
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#101914':'#F7F8F2');
  };
  toggleTheme = function () { setTheme(state.settings.theme==='dark'?'light':'dark'); };
  function setTheme(theme) { state.settings.themePreference=theme;applyTheme();save();renderAll(); }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(state.settings.themePreference==='system'){applyTheme();renderModern();}});

  resetForm = function () { base.resetForm(); form.owner='Both';syncChoices();updateSplit();updateFormSummary();formBaseline=draftSignature(); };
  openEntry = function (kind='expense',options={}) {
    base.openEntry(kind,options);
    if (!form.editId && kind==='expense' && !draftCache[currentDraftKey()] && !options.keepOwner) {form.owner='Both';syncChoices();updateSplit();updateFormSummary();}
    if ($('krUseProjectFunds')) $('krUseProjectFunds').checked=!!form.useProjectFunds;
    syncEntry();
  };
  saveTx = function () {
    pendingEntry={ids:new Set(state.transactions.map(t=>t.id)),editId:form.editId,funded:!!$('krUseProjectFunds')?.checked};
    try { return base.saveTx(); } finally { pendingEntry=null; }
  };
  const oldEditTx=editTx;
  editTx = function (txid) { oldEditTx(txid);const tx=state.transactions.find(t=>t.id===txid);form.useProjectFunds=!!tx?.useProjectFunds;$('krUseProjectFunds').checked=form.useProjectFunds;syncEntry(); };
  saveProjectModal = function () {
    const goal=parseMoney($('krProjectGoal').value || '0');
    if (!Number.isFinite(goal)||goal<0) return fieldError('krProjectGoal','ใส่เป้าหมายที่ไม่ติดลบ');
    pendingProject={id:editingProjectId,ids:new Set(state.projects.map(p=>p.id)),goal};
    try { return base.saveProjectModal(); } finally {pendingProject=null;}
  };
  addProject = function () {base.addProject();$('krProjectGoal').value='';};
  editProject = function (id) {base.editProject(id);$('krProjectGoal').value=state.projects.find(p=>p.id===id)?.goal || '';};
  show = function (view,options={}) {
    if (editing && view!=='home') {state.settings.widgets=clone(layoutBefore);editing=false;clearDrag();}
    return base.show(view,options);
  };
  renderAll = function () {base.renderAll();if(ready)renderModern();};

  function makeChrome() {
    $('brandName').textContent='กระเป๋าเรา';$('brandSubtitle').textContent='เงินของฉัน เธอ และแผนของเรา';
    document.title='กระเป๋าเรา';document.querySelector('.logo').textContent='เรา';
    const head=$('home').querySelector('.head');
    head.innerHTML=`<div><p class="eyebrow">กระเป๋าเรา</p><h1 id="homeTitle" tabindex="-1">เงินของเรา</h1><p id="monthLabel"></p></div><div class="kr-head-actions">${action('settings',svg('settings'),'kr-icon','aria-label="ข้อมูลและตั้งค่า"')}${action('add','เพิ่มรายการ','kr-chip kr-selected')}</div>`;
    const dashboard=document.createElement('div');dashboard.id='krDashboard';head.after(dashboard);
    for(const child of [...$('home').children]) if(![head,dashboard,$('storageError'),$('localNotice'),$('draftNotice')].includes(child))child.classList.add('kr-legacy-home');
    const bottom=document.querySelector('.bottom');
    const buttons=[...bottom.querySelectorAll('[data-view]')];const order=['home','history','projects','shared'];
    const labels={home:'ภาพรวม',history:'รายการ',projects:'กระเป๋า',shared:'ระหว่างเรา'};
    for(const key of order){const b=buttons.find(b=>b.dataset.view===key);b.querySelector('.nav-label').textContent=labels[key];b.querySelector('.nav-ico')?.remove();bottom.append(b);}
    const center=bottom.querySelector('.bottom-add');center.removeAttribute('onclick');center.onclick=()=>KR.add();center.setAttribute('aria-label','เพิ่มรายการ');center.innerHTML=`<span class="kr-plus">${svg('plus')}</span><span class="nav-label">เพิ่ม</span>`;bottom.insertBefore(center,bottom.querySelector('[data-view="projects"]'));
    document.querySelector('.fab')?.classList.add('kr-old-fab');
    $('navAddButton').onclick=event=>{event.preventDefault();event.stopImmediatePropagation();KR.add();};
    const sidebarLabels={home:'ภาพรวม',history:'รายการ',summary:'วิเคราะห์',shared:'ระหว่างเรา',projects:'กระเป๋า',settings:'ข้อมูลและสำรอง'};
    document.querySelectorAll('.side [data-view]').forEach(b=>{if(sidebarLabels[b.dataset.view])b.textContent=sidebarLabels[b.dataset.view];});
    $('projects').querySelector('h1').textContent='กระเป๋าเฉพาะกิจ';$('projects').querySelector('.head p').textContent='เก็บเงินให้ถึงเป้า และใช้จ่ายอย่างมีแผน';
    const walletGrid=document.createElement('div');walletGrid.id='krWalletGrid';$('projects').querySelector('.head').after(walletGrid);$('projectList').classList.add('kr-legacy-projects');
    const debt=document.createElement('div');debt.id='krDebt';$('shared').querySelector('.head').after(debt);$('shared').querySelector('h1').textContent='ยอดระหว่างเรา';
    const settings=document.createElement('div');settings.id='krAppearance';settings.className='card';$('settings').querySelector('.head').after(settings);
    $('themeSwitch').closest('.card').hidden=true;
    const exportOptions=document.createElement('div');exportOptions.className='kr-export-options';exportOptions.innerHTML='<label for="krExportRange">ช่วงข้อมูล Excel</label><select id="krExportRange" class="input"><option value="all">ทุกช่วงเวลา (ข้อมูลดิบทั้งหมด)</option><option value="month">เฉพาะเดือนที่เลือก</option></select><small class="muted">JSON สำรองทั้งแอปเสมอ · ส่งไฟล์ไปเก็บใน Google Drive ได้</small>';$('backupSettings')?.prepend(exportOptions);
    const expenseProject=$('project').closest('.field');expenseProject.classList.add('kr-project-field');
    // Project is part of fast entry, rather than being buried in optional details.
    const projectHome=document.createElement('div');projectHome.id='krProjectQuick';expenseProject.after(projectHome);$('transactionForm').querySelector('.amount-field').after(expenseProject);expenseProject.after(projectHome);
    projectHome.innerHTML='<label class="kr-funding-toggle"><input type="checkbox" id="krUseProjectFunds">ใช้เงินที่กันไว้ในกระเป๋านี้</label><small id="krFundingHint" class="muted"></small>';
    $('project').addEventListener('change',syncEntry);$('krUseProjectFunds').addEventListener('change',()=>{form.useProjectFunds=$('krUseProjectFunds').checked;updateFormSummary();stashDraft();});
    const goal=document.createElement('div');goal.className='field';goal.innerHTML='<label for="krProjectGoal">เป้าหมายเก็บเงิน (ไม่บังคับ)</label><input id="krProjectGoal" class="input" inputmode="decimal" placeholder="เช่น 30000">';$('projectBudgetInput').closest('.field').after(goal);
    const dialog=document.createElement('div');dialog.id='krModal';dialog.className='modal';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','krModalTitle');dialog.setAttribute('aria-hidden','true');dialog.innerHTML='<div class="modalcard kr-modal-card" tabindex="-1"><div class="sect"><h2 id="krModalTitle"></h2><button type="button" class="kr-icon" data-kr-action="close" aria-label="ปิด">'+svg('close')+'</button></div><div id="krModalBody"></div></div>';dialog.addEventListener('click',e=>{if(e.target===dialog)closeModal('krModal');});document.body.append(dialog);
  }
  function syncEntry() {
    if (!$('krProjectQuick')) return;
    const isExpense=form.type==='expense';$('project').closest('.field').hidden=!isExpense;
    $('krProjectQuick').hidden=!isExpense||!$('project').value;
    if(isExpense&&$('project').value){const project=$('project').value, r=C.reservations(state);const balance=state.pockets.filter(p=>p.projectId===project).reduce((s,p)=>s+(r.balances[p.id]||0),0);$('krFundingHint').textContent=`กันไว้ ${money(balance)} · ส่วนที่ไม่พอจะใช้จากงบทั่วไป ไม่นับเงินซ้ำ`;}
    const nav=document.querySelector('.bottom-add');if(nav)nav.disabled=currentView()==='add';
  }
  function txLine(tx,amount=null) {
    const shared=tx.type==='expense', share=shared?F.expenseShares(tx):null;
    const description=shared?`${who(tx.payer)}จ่าย · ${tx.owner==='Both'?'หารกัน':'ของ'+who(tx.owner)}`:tx.type==='saving'?(tx.direction==='out'?'ถอนจากเงินกันไว้':'กันเงินเข้ากระเป๋า'):tx.type==='settlement'?`${who(tx.from)} → ${who(tx.to)}`:'รายรับของ'+who(tx.owner);
    const value=amount==null?(person()==='all'?tx.amount:Math.abs(F.economicShare(tx,person()))):amount;
    return `<button type="button" class="kr-tx" data-kr-action="transaction" data-id="${safeId(tx.id)}"><span class="kr-tx-avatar ${tx.type}">${tx.type==='income'?'↗':tx.type==='saving'?svg('wallet'):tx.type==='settlement'?'↔':(esc((tx.category||'ร').slice(0,1)))}</span><span class="kr-tx-body"><b>${esc(tx.note||tx.category||typeLabel(tx.type))}</b><small>${esc(description)} · ${new Date(tx.datetime).toLocaleDateString('th-TH',{day:'numeric',month:'short'})}</small></span><span class="kr-tx-amount ${tx.type==='income'?'kr-positive':''}">${tx.type==='expense'?'−':tx.type==='income'?'+':''}${amount == null ? amountText(value) : money(value)}</span></button>`;
  }
  function empty(text,label='เพิ่มรายการแรก',name='add') {return `<div class="kr-empty">${svg('wallet')}<p>${esc(text)}</p>${action(name,label,'kr-chip kr-selected')}</div>`;}
  function widgetBody(widget,s) {
    const ledger=C.debtLedger(state.transactions),net=ledger.net;
    switch(widget.type){
      case 'available':return `<div class="kr-hero-top"><span>เงินที่ยังใช้ได้เดือนนี้</span>${action('privacy',svg('eye'),'kr-icon','aria-label="ซ่อนหรือแสดงยอดเงิน"')}</div><div class="kr-big">${privacy()?'••••':amountText(s.available)}</div><p class="kr-formula">รายรับ − รายจ่าย − เงินกันไว้สุทธิ</p><div class="kr-hero-bottom"><div><small>ใช้ไป</small><b>${amountText(s.expense)}</b></div><div><small>เงินกันไว้สุทธิ</small><b>${amountText(s.saving)}</b></div></div>`;
      case 'income':return `<small class="kr-widget-label">รายรับทั้งหมด</small><b class="kr-metric">${privacy()?'••••':amountText(s.income)}</b><span class="kr-widget-foot">${person()==='all'?'ของเราทั้งสองคน':'ของ'+esc(who(person()))}</span>`;
      case 'debt':return `<small class="kr-widget-label">ยอดระหว่างเรา</small><b class="kr-metric">${amountText(Math.abs(net))}</b><span class="kr-widget-foot">${net===0?'ไม่มีใครค้างใคร':esc(who(net>0?'Tim':'Pao'))+'คืน'+esc(who(net>0?'Pao':'Tim'))}</span>${action('debt','ดูยอดค้างทั้งหมด','kr-text-link')}`;
      case 'categories':{
        const categories=Object.entries(s.categories).sort((a,b)=>b[1]-a[1]);
        return `<div class="kr-card-heading"><h2>ใช้จ่ายไปกับอะไร</h2>${action('analysis','ดูทั้งหมด','kr-text-link')}</div>${categories.length?categories.slice(0,4).map(([name,value],i)=>`<button type="button" class="kr-category-row" data-kr-action="category" data-category="${esc(name)}"><span>${esc(name)}</span><b>${amountText(value)} · ${s.expense?Math.round(value/s.expense*100):0}%</b><span class="kr-bar"><i style="width:${s.expense?value/s.expense*100:0}%;opacity:${1-i*.12}"></i></span></button>`).join(''):empty('หมวดรายจ่ายจะปรากฏเมื่อเริ่มบันทึก')}`;
      }
      case 'goals':return `<div class="kr-card-heading"><h2>แผนของเรา</h2>${action('wallets','ดูกระเป๋า','kr-text-link')}</div>${state.projects.filter(p=>p.status!=='Archived').slice(0,2).map(p=>walletRow(p)).join('')||empty('สร้างกระเป๋าสำหรับทริปหรือเป้าหมายถัดไป','สร้างกระเป๋า','new-wallet')}`;
      case 'recent':{
        const recent=C.chronological(currentMonthTx()).reverse().filter(t=>(!privacy()||t.type!=='income')&&(person()==='all'||Math.abs(F.economicShare(t,person()))>.001||t.type==='settlement')).slice(0,4);
        return `<div class="kr-card-heading"><h2>รายการล่าสุด</h2>${action('history','ทั้งหมด','kr-text-link')}</div>${recent.map(t=>txLine(t)).join('')||empty('ยังไม่มีรายการในเดือนนี้')}`;
      }
      case 'trend':{
        const daily=Array.from({length:31},()=>0);for(const t of currentMonthTx().filter(t=>t.type==='expense')){const day=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',day:'numeric'}).format(new Date(t.datetime)))-1;daily[day]+=(person()==='all'?t.amount:F.expenseShares(t)[person()]);}const max=Math.max(1,...daily);
        return `<div class="kr-card-heading"><h2>รายจ่ายรายวัน</h2><small>${formatMonth(selectedMonth)}</small></div><div class="kr-trend" role="img" aria-label="รายจ่ายแต่ละวันของเดือน">${daily.map((v,i)=>`<div title="วันที่ ${i+1}: ${money(v)}"><i style="height:${Math.max(3,v/max*100)}%"></i></div>`).join('')}</div><div class="kr-trend-axis"><small>1</small><small>15</small><small>31</small></div>`;
      }
    }
    return '';
  }
  const names={available:'เงินที่ยังใช้ได้',income:'รายรับ',debt:'ยอดค้าง',categories:'สัดส่วนหมวด',goals:'กระเป๋าใกล้เป้า',recent:'รายการล่าสุด',trend:'แนวโน้มรายจ่าย'};
  function renderDashboard() {
    const s=fullSummary(), layout=widgets();
    $('monthLabel').textContent='เงินของฉัน เธอ และแผนของเรา';
    const controls=`<div class="kr-dashboard-controls"><label class="kr-month"><span class="sr-only">เดือนที่แสดง</span><input type="month" id="krMonth" value="${selectedMonth}" aria-label="เดือนที่แสดง"></label><div class="kr-persons" role="group" aria-label="มุมมองค่าใช้จ่าย">${['all','Pao','Tim'].map(p=>action('person',p==='all'?'รวม':esc(who(p)),`kr-chip ${person()===p?'kr-selected':''}`,`data-person="${p}" aria-pressed="${person()===p}"`)).join('')}</div></div>`;
    const toolbar=editing?`<div class="kr-editbar"><div><b>จัดหน้าสรุป</b><small>กดค้างที่จุดแล้วลาก หรือใช้ปุ่มขึ้นลง</small></div><div>${action('cancel-layout','ยกเลิก','kr-text-link')}${action('save-layout','เสร็จ','kr-chip kr-selected')}</div></div>`:`<div class="kr-dashboard-caption"><span>ภาพรวมเดือนนี้</span>${action('edit-layout','ปรับหน้าสรุป','kr-text-link')}</div>`;
    $('krDashboard').innerHTML=controls+toolbar+`<div id="krWidgetGrid" class="kr-widget-grid ${editing?'kr-editing':''}">${layout.filter(w=>w.visible).map(w=>`<article class="kr-widget kr-span-${w.span} ${w.type==='available'?'kr-hero':''}" data-widget-id="${esc(w.id)}" aria-label="${names[w.type]}">${editing?`<div class="kr-widget-tools"><button type="button" class="kr-drag-handle" aria-label="ลาก ${names[w.type]}" title="ลากเพื่อย้าย หรือใช้ปุ่มลูกศร">${svg('grip')}</button><span>${names[w.type]}</span><button type="button" class="kr-icon" data-kr-action="widget-up" data-id="${safeId(w.id)}" aria-label="เลื่อน ${names[w.type]} ขึ้น">${svg('up')}</button><button type="button" class="kr-icon" data-kr-action="widget-down" data-id="${safeId(w.id)}" aria-label="เลื่อน ${names[w.type]} ลง">${svg('down')}</button></div>`:''}${widgetBody(w,s)}${editing?`<div class="kr-widget-footer">${action('widget-size',w.span===2?'เต็มแถว':'ครึ่งแถว','kr-chip',`data-id="${safeId(w.id)}"`)}${action('widget-hide','ซ่อน','kr-text-link',`data-id="${safeId(w.id)}"`)}</div>`:''}</article>`).join('')}</div>${editing?`<div class="kr-layout-actions">${action('add-widget',svg('plus')+' เพิ่ม widget','primary')}${action('reset-layout','คืนค่าเริ่มต้น','kr-text-link')}</div>`:''}`;
    $('krMonth').onchange=e=>setPeriod(e.target.value);
    $('krWidgetGrid').addEventListener('pointerdown',startDrag);
    $('krWidgetGrid').addEventListener('keydown',e=>{if(e.target.closest('.kr-drag-handle')&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();moveWidget(e.target.closest('[data-widget-id]').dataset.widgetId,e.key==='ArrowUp'?-1:1);}});
  }
  function walletStats(p) {
    const r=C.reservations(state), pockets=state.pockets.filter(x=>x.projectId===p.id);
    const balance=pockets.reduce((s,x)=>s+(r.balances[x.id]||0),0),spent=state.transactions.filter(t=>t.type==='expense'&&t.projectId===p.id).reduce((s,t)=>s+t.amount,0);
    const deposited=state.transactions.filter(t=>t.type==='saving').reduce((s,t)=>s+F.savingAllocations(t).filter(a=>pockets.some(p=>p.id===a.pocketId)).reduce((n,a)=>n+a.amount*(t.direction==='out'?-1:1),0),0)+pockets.reduce((s,p)=>s+Number(p.openingBalance||0),0);
    return {balance,spent,deposited,goal:walletGoal(p)};
  }
  function walletRow(p) {
    const s=walletStats(p),progress=s.goal?Math.min(100,Math.max(0,s.deposited/s.goal*100)):0;
    return `<button type="button" class="kr-goal-row" data-kr-action="wallet" data-id="${safeId(p.id)}"><span><b>${esc(p.name)}</b><small>กันไว้ ${amountText(s.balance)} · ใช้ ${amountText(s.spent)}</small></span><span>${s.goal?Math.round(progress)+'%':svg('arrow')}</span>${s.goal?`<span class="kr-bar"><i style="width:${progress}%"></i></span>`:''}</button>`;
  }
  function renderWallets() {
    const list=state.projects.filter(p=>filter==='archived'?p.status==='Archived':p.status!=='Archived');
    $('krWalletGrid').innerHTML=`<div class="kr-wallet-filter">${action('wallet-filter','กำลังใช้งาน',`kr-chip ${filter==='all'?'kr-selected':''}`,'data-filter="all"')}${action('wallet-filter','เก็บเข้าคลัง',`kr-chip ${filter==='archived'?'kr-selected':''}`,'data-filter="archived"')}</div><div class="kr-wallet-cards">${list.map((p,i)=>{const s=walletStats(p);return `<article class="kr-widget kr-wallet-card ${i===0?'kr-accent-card':''}"><div class="kr-card-heading"><h2>${esc(p.name)}</h2><span class="kr-badge">${p.goal?'เก็บ + ใช้':'คุมรายจ่าย'}</span></div><b class="kr-wallet-value">${amountText(s.balance)}</b><small>เงินที่กันไว้${s.goal?' · เป้าหมาย '+amountText(s.goal):''}</small>${walletRow(p)}<div class="kr-wallet-actions">${action('fund','เติมเงิน','kr-chip',`data-id="${safeId(p.id)}"`)}${action('spend','บันทึกรายจ่าย','kr-chip',`data-id="${safeId(p.id)}"`)}${action('wallet','รายละเอียด','kr-text-link',`data-id="${safeId(p.id)}"`)}</div></article>`;}).join('')||empty('สร้างกระเป๋าแรก แล้วเริ่มเก็บเงินสำหรับแผนของเรา','สร้างกระเป๋า','new-wallet')}</div>`;
  }
  function showWallet(id) {
    const p=state.projects.find(p=>p.id===id);if(!p)return;
    projectDetail=id;const s=walletStats(p), list=C.chronological(state.transactions.filter(t=>t.projectId===id||t.type==='saving'&&F.savingAllocations(t).some(a=>state.pockets.some(p=>p.id===a.pocketId&&p.projectId===id)))).reverse();
    $('krModalTitle').textContent=p.name;$('krModalBody').innerHTML=`<div class="kr-widget kr-accent-card"><span>เงินในกระเป๋า</span><b class="kr-big">${amountText(s.balance)}</b><div class="kr-hero-bottom"><span>เติมสุทธิ ${amountText(s.deposited)}</span><span>ใช้ไป ${amountText(s.spent)}</span></div></div><div class="kr-wallet-actions">${action('fund','เติมเงิน','primary',`data-id="${safeId(id)}"`)}${action('spend','บันทึกรายจ่าย','kr-chip',`data-id="${safeId(id)}"`)}${action('edit-wallet','แก้ไข','kr-text-link',`data-id="${safeId(id)}"`)}</div><p class="muted">รายจ่ายนับครั้งเดียว และปล่อยเงินกันไว้ตามส่วนรับผิดชอบของแต่ละคน</p><h3>ความเคลื่อนไหว</h3>${list.map(t=>txLine(t,t.amount)).join('')||'<p class="kr-empty">ยังไม่มีความเคลื่อนไหว</p>'}`;openModal('krModal');
  }
  function fundWallet(id) {
    closeModal('krModal');const p=state.projects.find(p=>p.id===id);if(!p)return;
    const user=primaryUser();let pocket=state.pockets.find(x=>x.projectId===id&&x.owner===user);
    if(!pocket){pocket={id:crypto.randomUUID(),name:p.name+' · '+who(user),owner:user,projectId:id,goal:p.goal||0,openingBalance:0,icon:'▣'};state.pockets.push(pocket);save();}
    openEntry('saving');form.savOwner=user;syncChoices();renderSelects();$('savingProject').value=id;$('pocket').value=pocket.id;updateSplit();updateFormSummary();stashDraft();
  }
  function spendWallet(id) {closeModal('krModal');openEntry('expense');$('project').value=id;form.useProjectFunds=true;$('krUseProjectFunds').checked=true;syncEntry();updateFormSummary();stashDraft();}
  function renderDebt() {
    const l=C.debtLedger(state.transactions),net=l.net;
    const obligations=l.obligations.filter(o=>o.type==='expense').reverse();
    $('krDebt').innerHTML=`<article class="kr-widget kr-accent-card kr-net"><small>ยอดค้างทั้งหมด · รวมทุกเดือน</small><h2>${net===0?'เราเคลียร์กันแล้ว':esc(who(net>0?'Tim':'Pao'))+'ต้องคืน'+esc(who(net>0?'Pao':'Tim'))}</h2><b class="kr-big">${amountText(Math.abs(net))}</b><p>หักกลบยอดสองทางและยอดที่โอนคืนแล้ว</p>${net?action('settle','บันทึกการโอนคืน','primary'):''}</article><article class="kr-widget"><div class="kr-card-heading"><h2>สถานะการหาร</h2><small>เก่าสุดก่อน</small></div>${obligations.slice(0,12).map(o=>{const tx=state.transactions.find(t=>t.id===o.transactionId);return `<div class="kr-obligation">${txLine(tx,tx.amount)}<div class="kr-obligation-status"><span class="kr-badge ${o.remaining?'kr-pending':''}">${o.remaining?(o.remaining<o.amount?'ชำระ / หักกลบบางส่วน':'ยังไม่ชำระ'):'เคลียร์แล้ว'}</span><span>${o.remaining?'ค้าง '+amountText(o.remaining):o.offset?'หักกลบ '+amountText(o.offset):'ชำระครบ'}${o.paid&&o.remaining?' · คืนแล้ว '+amountText(o.paid):''}</span></div></div>`;}).join('')||empty('รายการที่หารกันจะปรากฏที่นี่')}</article>`;
  }
  function renderAppearance() {
    const preference=state.settings.themePreference||state.settings.theme||'system';
    $('krAppearance').innerHTML=`<div class="kr-card-heading"><h2>ธีมแอป</h2>${svg('moon')}</div><div class="kr-theme-options">${[['system','ตามเครื่อง'],['light','สว่าง'],['dark','มืด']].map(([v,t])=>action('theme',t,`kr-chip ${preference===v?'kr-selected':''}`,`data-theme-value="${v}" aria-pressed="${preference===v}"`)).join('')}</div><p class="muted">ข้อมูลอยู่ในเครื่องนี้ · ใช้งานออฟไลน์ได้หลังโหลดครั้งแรก</p><div class="kr-install-help"><b>ติดตั้งบน iPhone</b><small>เปิดด้วย Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม</small></div>`;
  }
  function renderModern() {
    if(!ready)return;keepSettings();$('brandName').textContent='กระเป๋าเรา';$('homeTitle').textContent=person()==='all'?'เงินของเรา':'เงินของ'+who(person());renderDashboard();renderWallets();renderDebt();renderAppearance();syncEntry();
    const selectedTab=currentView()==='add'?(route.from||'home'):currentView()==='summary'?'home':currentView();
    document.querySelectorAll('.bottom [data-view]').forEach(b=>{const active=b.dataset.view===selectedTab;b.setAttribute('aria-current',active?'page':'false');b.classList.toggle('active',active);});
  }
  function modal(title,body) {$('krModalTitle').textContent=title;$('krModalBody').innerHTML=body;openModal('krModal');}
  function moveWidget(id,delta,target=null) {
    const list=widgets(),from=list.findIndex(w=>w.id===id);let to=target?list.findIndex(w=>w.id===target):from+delta;
    if(from<0||to<0||to>=list.length||from===to)return;
    const [item]=list.splice(from,1);list.splice(to,0,item);state.settings.widgets=list;renderDashboard();
    requestAnimationFrame(()=>document.querySelector(`[data-widget-id="${CSS.escape(id)}"] .kr-drag-handle`)?.focus({preventScroll:true}));
  }
  function startDrag(event) {
    const handle=event.target.closest('.kr-drag-handle');if(!editing||!handle||event.button!==0||!event.isPrimary)return;
    const card=handle.closest('[data-widget-id]');drag={id:card.dataset.widgetId,handle,pointer:event.pointerId,card,x:event.clientX,y:event.clientY,lastY:event.clientY,target:null,active:false};
    drag.timer=setTimeout(()=>{if(!drag)return;drag.active=true;handle.setPointerCapture(event.pointerId);card.classList.add('kr-dragging');const ghost=card.cloneNode(true),r=card.getBoundingClientRect();ghost.className+=' kr-drag-ghost';ghost.style.width=r.width+'px';ghost.style.left=r.left+'px';ghost.style.top=r.top+'px';document.body.append(ghost);drag.ghost=ghost;drag.left=r.left;drag.top=r.top;autoScroll();},event.pointerType==='mouse'?0:260);
  }
  function autoScroll() {if(!drag?.active)return;const y=drag.lastY;if(y<110)window.scrollBy(0,-10);else if(y>innerHeight-160)window.scrollBy(0,10);drag.raf=requestAnimationFrame(autoScroll);}
  document.addEventListener('pointermove',event=>{if(!drag||drag.pointer!==event.pointerId)return;drag.lastY=event.clientY;if(!drag.active){if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>14)clearDrag();return;}event.preventDefault();drag.ghost.style.transform=`translate(${event.clientX-drag.x}px,${event.clientY-drag.y}px)`;const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-widget-id]');document.querySelectorAll('.kr-drop-target').forEach(n=>n.classList.remove('kr-drop-target'));if(target&&target.dataset.widgetId!==drag.id){drag.target=target.dataset.widgetId;target.classList.add('kr-drop-target');}}, {passive:false});
  document.addEventListener('pointerup',event=>{if(!drag||drag.pointer!==event.pointerId)return;const {id,target,active}=drag;clearDrag();if(active&&target)moveWidget(id,0,target);});
  document.addEventListener('pointercancel',clearDrag);

  async function exportWorkbook() {
    if(!window.ExcelJS)return toastMsg('ยังโหลดตัวสร้าง Excel ไม่สำเร็จ กรุณาลองใหม่');
    const buttons=[...document.querySelectorAll('[data-export-excel]')];buttons.forEach(b=>b.disabled=true);
    try {
      const book=new ExcelJS.Workbook();book.creator='กระเป๋าเรา';book.created=new Date();addExcelSummary(book);
      const range=$('krExportRange').value, rows=range==='month'?currentMonthTx():state.transactions;
      const included=new Set(rows.map(t=>t.id)), reserve=C.reservations(state),ledger=C.debtLedger(state.transactions);
      const sheet=(name,headers,data)=>{const s=book.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});s.addRow(headers);data.forEach(row=>s.addRow(row.map(v=>v==null?'':typeof v==='object'?JSON.stringify(v):v)));s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF255C49'}};s.columns.forEach(c=>c.width=22);s.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,s.rowCount),column:headers.length}};return s;};
      sheet('Transactions',['id','type','amountTHB','amountMinor','currency','payer','owner','category','projectId','datetimeISO','note','useProjectFunds','sharesJSON','paidJSON','allocationsJSON'],rows.map(t=>[t.id,t.type,t.amount,F.toCents(t.amount),'THB',t.payer,t.owner,t.category,t.projectId,t.datetime,t.note,!!t.useProjectFunds,t.shares,t.paid,t.allocations]));
      sheet('Allocations',['transactionId','personId','amountTHB','amountMinor','paidTHB'],rows.filter(t=>t.type==='expense'||t.type==='income').flatMap(t=>F.USERS.map(u=>[t.id,u,(t.type==='expense'?F.expenseShares(t):F.incomeShares(t))[u],F.toCents((t.type==='expense'?F.expenseShares(t):F.incomeShares(t))[u]),t.type==='expense'?F.expensePaid(t)[u]:0])));
      sheet('Wallets',['id','kind','name','projectId','personId','goalTHB','openingBalanceTHB'],[...state.projects.map(p=>[p.id,'project',p.name,'','',p.goal||0,0]),...state.pockets.map(p=>[p.id,'reserve',p.name,p.projectId,p.owner,p.goal,p.openingBalance])]);
      sheet('WalletMoves',['transactionId','pocketId','personId','kind','amountTHB','amountMinor'],rows.flatMap(t=>t.type==='saving'?F.savingAllocations(t).map(a=>[t.id,a.pocketId,a.user,t.direction,a.amount,F.toCents(a.amount)]):(reserve.funding[t.id]||[]).map(a=>[t.id,a.pocketId,a.user,'expense-release',a.amount,F.toCents(a.amount)])));
      sheet('Settlements',['id','fromPersonId','toPersonId','amountTHB','amountMinor','datetimeISO','note'],rows.filter(t=>t.type==='settlement').map(t=>[t.id,t.from,t.to,t.amount,F.toCents(t.amount),t.datetime,t.note]));
      sheet('SettlementApplications',['sourceId','targetId','kind','appliedMinor'],ledger.applications.filter(a=>range==='all'||included.has(a.sourceId)||included.has(a.targetId)).map(a=>[a.sourceId,a.targetId,a.type,a.amountMinor]));
      sheet('People',['id','name'],F.USERS.map(u=>[u,who(u)]));sheet('Categories',['type','name'],Object.entries(state.categories).flatMap(([type,cats])=>cats.map(c=>[type,c])));
      sheet('Projects',['id','name','status','budgetTotalTHB','budgetSharesJSON','savingGoalTHB'],state.projects.map(p=>[p.id,p.name,p.status,p.budgetTotal||p.budget,p.budgetShares,p.goal||0]));
      sheet('Recurring',['id','kind','frequency','nextRunISO','enabled','totalInstallments','completedInstallments','templateJSON'],state.recurring.map(r=>[r.id,r.kind,r.frequency,r.nextRun,r.enabled,r.totalInstallments,r.completedInstallments,r.template]));
      sheet('AppSettings',['key','value'],Object.entries(state.settings));
      sheet('DashboardLayout',['id','type','order','span','visible'],widgets().map((w,i)=>[w.id,w.type,i,w.span,w.visible]));
      sheet('Metadata',['key','value'],[['schemaVersion',7],['exportedAt',new Date().toISOString()],['timezone','Asia/Bangkok'],['currency','THB'],['range',range==='all'?'all':selectedMonth],['completeness',range==='all'?'all records':'filtered export; application references can point outside range'],['summaryPeriod',selectedMonth],['summaryPerson',primaryUser()],['fullAppRestore','Use JSON backup']]);
      const bytes=await book.xlsx.writeBuffer();download(bytes,`krapao-rao-${range==='all'?'all':selectedMonth}.xlsx`,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');toastMsg('สร้าง Excel แล้ว · แยกชีตข้อมูลดิบและสรุป');return true;
    }catch(error){console.error(error);toastMsg('สร้าง Excel ไม่สำเร็จ กรุณาลองอีกครั้ง');return false;}finally{buttons.forEach(b=>b.disabled=false);}
  }
  exportXLSX=exportWorkbook;
  backup = async function (shareFile = false) {
    const when = new Date().toISOString();
    const contents = JSON.stringify({...state,backupMeta:{version:7,createdAt:when,exportId:id(),app:'กระเป๋าเรา'}},null,2);
    const filename = `krapao-rao-backup-${when.slice(0,10)}.json`;
    const type = 'application/json';
    if (shareFile) {
      const files = [new File([contents],filename,{type})];
      if (navigator.canShare?.({files})) {
        try {
          await navigator.share({files});
        } catch (error) {
          if (error.name !== 'AbortError') toastMsg('แชร์ไฟล์ไม่สำเร็จ กรุณาใช้ปุ่มดาวน์โหลด JSON');
          return;
        }
      } else {
        download(contents,filename,type);
      }
    } else {
      download(contents,filename,type);
    }
    try { localStorage.setItem(BACKUP_TIME_KEY,when); } catch (_) {}
    renderBackupStatus();
    toastMsg('สร้างไฟล์สำรองแล้ว · เก็บไว้ในแอปไฟล์หรือ Google Drive');
  };

  const handlers={
    add(){if(currentView()==='add')return;openEntry('expense');},settings(){show('settings');},history(){openHistory('all','all');},wallets(){show('projects');},debt(){show('shared');},settle(){settleDebt();},close(){closeModal('krModal');},'new-wallet'(){addProject();},
    person(b){state.settings.dashboardPerson=b.dataset.person;save();renderModern();},theme(b){setTheme(b.dataset.themeValue);},privacy(){state.settings.hideIncomeHome=!privacy();save();renderAll();},
    transaction(b){closeModal('krModal');openTx(decodeURIComponent(b.dataset.id));},wallet(b){showWallet(decodeURIComponent(b.dataset.id));},fund(b){fundWallet(decodeURIComponent(b.dataset.id));},spend(b){spendWallet(decodeURIComponent(b.dataset.id));},'edit-wallet'(b){closeModal('krModal');editProject(decodeURIComponent(b.dataset.id));},'wallet-filter'(b){filter=b.dataset.filter;renderWallets();},
    analysis(){const s=fullSummary();modal('มองเงินทุกมุม',`<div class="kr-analysis-tabs">${action('basis','ผู้รับผิดชอบ',`kr-chip ${(state.settings.dashboardBasis||'shares')==='shares'?'kr-selected':''}`,'data-basis="shares"')}${action('basis','ผู้จ่ายจริง',`kr-chip ${state.settings.dashboardBasis==='paid'?'kr-selected':''}`,'data-basis="paid"')}</div><p class="muted">${formatMonth(selectedMonth)} · ${person()==='all'?'รวมสองคน':esc(who(person()))}</p><div class="kr-widget kr-accent-card"><small>รายจ่ายรวม</small><b class="kr-big">${amountText(s.expense)}</b>${F.USERS.map(u=>`<div class="kr-analysis-line"><span>${esc(who(u))}</span><b>${amountText(s.people[u])}</b></div>`).join('')}</div>${Object.entries(s.categories).sort((a,b)=>b[1]-a[1]).map(([name,v])=>`<button class="kr-analysis-line" data-kr-action="category" data-category="${esc(name)}"><span>${esc(name)}</span><b>${amountText(v)} · ${s.expense?(v/s.expense*100).toFixed(1):0}%</b></button>`).join('')||empty('ยังไม่มีรายจ่ายในเดือนนี้')}`);},
    basis(b){state.settings.dashboardBasis=b.dataset.basis;save();renderDashboard();handlers.analysis();},category(b){
      const category = b.dataset.category, selectedPerson = person();
      const basis = state.settings.dashboardBasis || 'shares';
      const rows = C.chronological(currentMonthTx()).reverse()
        .filter(tx => tx.type === 'expense' && C.expenseCategory(tx) === category)
        .map(tx => ({tx, amount:C.expenseMinor(tx,selectedPerson,basis)}))
        .filter(row => row.amount !== 0);
      const total = F.fromCents(rows.reduce((sum,row) => sum + row.amount,0));
      const label = selectedPerson === 'all' ? 'รวมสองคน' : who(selectedPerson);
      const perspective = basis === 'paid' ? 'ผู้จ่ายจริง' : 'ผู้รับผิดชอบ';
      modal(category,`<p class="muted">${formatMonth(selectedMonth)} · ${esc(label)} · ${perspective}</p><p><b>รวม ${money(total)}</b></p>${rows.map(row => txLine(row.tx,F.fromCents(row.amount))).join('') || '<p>ไม่พบรายการในหมวดนี้</p>'}`);
    },
    'edit-layout'(){editing=true;layoutBefore=clone(widgets());renderDashboard();},'save-layout'(){editing=false;save();renderDashboard();toastMsg('จำรูปแบบหน้าสรุปแล้ว');},'cancel-layout'(){state.settings.widgets=clone(layoutBefore);editing=false;clearDrag();renderDashboard();},
    'widget-up'(b){moveWidget(decodeURIComponent(b.dataset.id),-1);},'widget-down'(b){moveWidget(decodeURIComponent(b.dataset.id),1);},'widget-size'(b){const list=widgets(),w=list.find(w=>w.id===decodeURIComponent(b.dataset.id));if(w)w.span=w.span===2?1:2;state.settings.widgets=list;renderDashboard();},'widget-hide'(b){state.settings.widgets=widgets().map(w=>w.id===decodeURIComponent(b.dataset.id)?{...w,visible:false}:w);renderDashboard();},'reset-layout'(){state.settings.widgets=C.normalizeWidgets(null);renderDashboard();},
    'add-widget'(){const layout=widgets();modal('เพิ่ม widget',Object.entries(names).map(([type,name])=>{const existing=layout.find(w=>w.type===type);return `<div class="kr-picker-row"><span><b>${name}</b><small>${existing?.visible?'อยู่ในหน้าสรุปแล้ว':'เพิ่มลงหน้าสรุปของเรา'}</small></span>${action('pick-widget',existing?.visible?'เพิ่มแล้ว':'เพิ่ม',`kr-chip ${existing?.visible?'':'kr-selected'}`,`data-type="${type}" ${existing?.visible?'disabled':''}`)}</div>`;}).join(''));},
    'pick-widget'(b){const layout=widgets(),w=layout.find(w=>w.type===b.dataset.type);if(w)w.visible=true;else layout.push({id:crypto.randomUUID(),type:b.dataset.type,span:2,visible:true});state.settings.widgets=layout;closeModal('krModal');renderDashboard();}
  };
  document.addEventListener('click',event=>{const b=event.target.closest('[data-kr-action]');if(!b||b.disabled)return;const fn=handlers[b.dataset.krAction];if(fn){event.preventDefault();fn(b,event);}});
  document.addEventListener('input',event=>{if(event.target.closest('#transactionForm'))syncEntry();});
  document.addEventListener('change',event=>{if(event.target.closest('#transactionForm'))syncEntry();});
  document.addEventListener('kr-storage-status',event=>{if(event.detail.error)storageWarning('ยังอัปเดตฐานข้อมูลไม่ได้ แต่มีสำเนากู้คืนในเครื่อง กรุณาส่งออก JSON ก่อนปิดแอป');});
  window.addEventListener('kr-storage-status',event=>{if(event.detail.error)storageWarning('ยังอัปเดตฐานข้อมูลไม่ได้ แต่มีสำเนากู้คืนในเครื่อง กรุณาส่งออก JSON ก่อนปิดแอป');});
  window.visualViewport?.addEventListener('resize',()=>document.body.classList.toggle('kr-keyboard',window.innerHeight-window.visualViewport.height>120));
  window.KR={...handlers,storageWarning,render:renderModern,summary:fullSummary,ledger:()=>C.debtLedger(state.transactions),fundWallet,spendWallet,
    offerUpdate(reg){let n=$('krUpdate');if(n)return;n=document.createElement('div');n.id='krUpdate';n.className='notice';n.innerHTML='<div><b>มีเวอร์ชันใหม่พร้อมแล้ว</b><p>บันทึกข้อมูลก่อน แล้วค่อยอัปเดตได้</p></div><button class="kr-chip kr-selected">อัปเดต</button>';n.querySelector('button').onclick=async()=>{stashDraft();await KRStorage.flush();reg.waiting?.postMessage({type:'ACTIVATE_UPDATE'});};$('home').querySelector('.head').after(n);let reload=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!reload){reload=true;location.reload();}});}
  };
  keepSettings();
  if(!localStorage.getItem(KEY)&&!state.transactions.length){state.settings.hideIncomeHome=false;state.settings.themePreference='system';}
  makeChrome();ready=true;applyTheme();renderModern();syncEntry();
  document.documentElement.classList.remove('kr-loading');
})();
