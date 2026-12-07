const {test,expect}=require('@playwright/test');
const fs=require('node:fs/promises');
const path=require('node:path');

// Restricted runners can serve fixtures through Playwright's request router.
// The real DOM and browser APIs still run; no socket/security settings change.
test.beforeEach(async({context})=>{if(process.env.KR_MOCK_HTTP){const root=path.resolve(__dirname,'../..');await context.route('http://127.0.0.1:4174/**',async route=>{const url=new URL(route.request().url()),file=path.join(root,url.pathname==='/'?'index.html':url.pathname);try{const body=await fs.readFile(file);const ext=path.extname(file),contentType={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png'}[ext]||'application/octet-stream';await route.fulfill({body,contentType});}catch(_){await route.fulfill({status:404,body:'Not found'});}});}});

async function ready(page){await page.goto('/');await expect(page.locator('#krDashboard')).toBeVisible();await expect(page.locator('#krBoot')).toHaveCount(0);}
async function seed(page){return page.evaluate(async()=>{
  const at=day=>`${selectedMonth}-${String(day).padStart(2,'0')}T12:00:00+07:00`;
  state.settings.hideIncomeHome=false;state.settings.themePreference='light';state.settings.dashboardPerson='all';state.settings.localNoticeDismissed=true;
  state.projects=[{id:'trip',name:'ทริปญี่ปุ่น',goal:30000,budget:30000,budgetTotal:30000,status:'Active'}];
  state.pockets=[{id:'pocket',name:'ทริปญี่ปุ่น · เปา',owner:'Pao',projectId:'trip',goal:30000,openingBalance:0}];
  state.transactions=[cleanTx({id:'income',type:'income',amount:45000,shares:{Pao:45000,Tim:0},category:'เงินเดือน',datetime:at(1)}),cleanTx({id:'reserve',type:'saving',amount:8000,direction:'in',allocations:[{user:'Pao',amount:8000,pocketId:'pocket'}],datetime:at(2)}),cleanTx({id:'expense',type:'expense',amount:600,paid:{Pao:600,Tim:0},shares:{Pao:300,Tim:300},category:'อาหาร',note:'อาหารเย็น',datetime:at(3)})];
  save();await KRStorage.flush();applyTheme();renderAll();
});}

test('modern dashboard has safe bottom navigation and both persistent themes',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewportSize({width:414,height:896});await ready(page);await seed(page);
  await expect(page.locator('.bottom>button')).toHaveCount(5);await expect(page.locator('[data-widget-id="available"] .kr-big')).toContainText('36,400');
  const pos=await page.locator('.bottom-add').boundingBox();expect(Math.abs(pos.x+pos.width/2-207)).toBeLessThan(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>KR.settings());await page.locator('[data-theme-value="dark"]').click();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.reload();await expect(page.locator('#krDashboard')).toBeAttached();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');expect(errors).toEqual([]);
});

test('center add opens direct entry, defaults to equal shares and saves one transaction',async({page})=>{
  await page.setViewportSize({width:414,height:896});await ready(page);await page.locator('.bottom-add').click();await expect(page.locator('#add')).toBeVisible();await expect(page.locator('#addSheet')).not.toBeVisible();
  await page.locator('#amount').fill('600');await page.locator('[data-owner="Both"]').click();await page.locator('#catChoices button').filter({hasText:'อาหาร'}).first().click();
  await page.locator('#optionalDetails>summary').click();await page.locator('#note').fill('ทดสอบมื้อเย็น');await page.locator('#saveTxButton').click();
  const result=await page.evaluate(async()=>{await KRStorage.flush();const t=state.transactions.find(x=>x.note==='ทดสอบมื้อเย็น');return {count:state.transactions.filter(x=>x.note==='ทดสอบมื้อเย็น').length,shares:t?.shares,debt:debtFor()};});
  expect(result.count).toBe(1);expect(result.shares).toEqual({Pao:300,Tim:300});expect(result.debt).toBe(300);
});

test('widget ordering, visibility and size persist through reload',async({page})=>{
  await page.setViewportSize({width:414,height:896});await ready(page);await page.locator('[data-kr-action="edit-layout"]').click();
  await page.locator('[data-widget-id="income"] [data-kr-action="widget-up"]').click();
  await page.locator('[data-widget-id="income"] [data-kr-action="widget-size"]').click();
  await page.locator('[data-widget-id="goals"] [data-kr-action="widget-hide"]').click();
  await page.locator('[data-kr-action="save-layout"]').click();await page.evaluate(()=>KRStorage.flush());await page.reload();await expect(page.locator('#krWidgetGrid')).toBeVisible();
  await expect(page.locator('#krWidgetGrid>.kr-widget').first()).toHaveAttribute('data-widget-id','income');
  await expect(page.locator('[data-widget-id="income"]')).toHaveClass(/kr-span-2/);await expect(page.locator('[data-widget-id="goals"]')).toHaveCount(0);
});

test('drag handle reorders widgets with a real pointer gesture',async({page})=>{
  await page.setViewportSize({width:414,height:896});await ready(page);await page.locator('[data-kr-action="edit-layout"]').click();
  const from=page.locator('[data-widget-id="available"] .kr-drag-handle'),target=page.locator('[data-widget-id="income"]');
  await from.scrollIntoViewIfNeeded();const a=await from.boundingBox(),b=await target.boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.waitForTimeout(80);await page.mouse.move(b.x+b.width/2,b.y+30,{steps:8});await page.mouse.up();
  expect(await page.evaluate(()=>state.settings.widgets[0].id)).not.toBe('available');
});

test('funded project expense counts once and updates both monthly reserve and wallet',async({page})=>{
  await page.setViewportSize({width:414,height:896});await ready(page);await seed(page);await page.evaluate(()=>KR.spendWallet('trip'));
  await page.locator('#amount').fill('2000');await page.locator('[data-owner="Pao"]').click();await page.locator('#catChoices button').filter({hasText:'อาหาร'}).first().click();await page.locator('#optionalDetails>summary').click();await page.locator('#note').fill('ใช้เงินทริป');await page.locator('#saveTxButton').click();
  const result=await page.evaluate(()=>({balance:pocketBalance('pocket'),summary:KR.summary(),funded:state.transactions.find(t=>t.note==='ใช้เงินทริป')?.useProjectFunds}));
  expect(result.balance).toBe(6000);expect(result.summary.expense).toBe(2600);expect(result.summary.saving).toBe(6000);expect(result.summary.available).toBe(36400);expect(result.funded).toBe(true);
});

test('Excel contains typed raw sheets and JSON can restore both data and widgets',async({page})=>{
  await ready(page);await seed(page);await page.evaluate(()=>KR.settings());
  const xlsxEvent=page.waitForEvent('download');await page.evaluate(()=>exportXLSX());const xlsx=await xlsxEvent;const xlsxPath=await xlsx.path();const buffer=await fs.readFile(xlsxPath);expect(buffer.subarray(0,2).toString()).toBe('PK');
  const workbook=await page.evaluate(async bytes=>{const b=new ExcelJS.Workbook();await b.xlsx.load(new Uint8Array(bytes));return {sheets:b.worksheets.map(s=>s.name),amount:b.getWorksheet('Transactions').getCell('C2').value,firstId:b.getWorksheet('Transactions').getCell('A2').value};},[...buffer]);
  expect(workbook.sheets).toEqual(expect.arrayContaining(['Transactions','Allocations','Wallets','WalletMoves','Settlements','SettlementApplications','People','Categories','DashboardLayout','Metadata']));expect(typeof workbook.amount).toBe('number');
  const jsonEvent=page.waitForEvent('download');await page.evaluate(()=>backup());const json=await jsonEvent;const backup=JSON.parse(await fs.readFile(await json.path(),'utf8'));
  expect(backup.backupMeta.version).toBe(7);expect(backup.settings.widgets.length).toBeGreaterThan(0);
  const valid=await page.evaluate(data=>validateBackup(data),backup);expect(valid.transactions).toHaveLength(3);
});

test('installed app shell reopens offline and can record and export',async({page,context})=>{
  test.skip(!!process.env.KR_MOCK_HTTP,'Service-worker lifecycle requires the normal local HTTP server, not intercepted fixtures');
  await page.goto('/?offline=1');await expect(page.locator('#krDashboard')).toBeVisible();await seed(page);await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await expect(page.locator('#krDashboard')).toBeVisible();
  await context.setOffline(true);await page.reload();await expect(page.locator('#krDashboard')).toBeVisible();
  await page.evaluate(()=>KR.add());await expect(page.locator('#add')).toBeVisible();await page.locator('#amount').fill('50');await page.locator('#catChoices button').filter({hasText:'อาหาร'}).first().click();await page.locator('#saveTxButton').click();
  const download=page.waitForEvent('download');await page.evaluate(()=>backup());expect((await download).suggestedFilename()).toContain('backup');await context.setOffline(false);
});

test('a second tab cannot overwrite the ledger or restore a stale backup', async ({page,context}) => {
  await ready(page);
  await seed(page);
  const second = await context.newPage();
  await ready(second);
  await expect(second.locator('#krStorageWarning')).toContainText('อีกแท็บ');

  await page.evaluate(async () => {
    state.transactions[0].note = 'รายการจากแท็บหลัก';
    save();
    await KRStorage.flush();
  });
  const rejected = await second.evaluate(() => {
    state.transactions[0].note = 'รายการจากแท็บเก่า';
    try { save(); } catch (error) { return error.name; }
  });
  expect(rejected).toBe('LocalSaveError');
  await second.evaluate(() => {
    presentRestore(clone(state),'backup.json',null,false);
    confirmRestore();
  });
  await expect(second.locator('#restoreError')).toContainText('อีกแท็บ');
  await page.close();
  await second.reload();
  await expect(second.locator('#krBoot')).toHaveCount(0);
  expect(await second.evaluate(() => state.transactions[0].note)).toBe('รายการจากแท็บหลัก');
  await second.evaluate(async () => { save(); await KRStorage.flush(); });
});

test('category detail reconciles the selected person and payer perspective', async ({page}) => {
  await ready(page);
  await seed(page);
  await page.evaluate(() => {
    state.transactions.push(cleanTx({
      id:'different-category',type:'expense',amount:27,paid:{Pao:27,Tim:0},
      shares:{Pao:27,Tim:0},category:'เดินทาง',note:'อาหารในบันทึก',
      datetime:selectedMonth+'-05T12:00:00+07:00'
    }));
    state.settings.dashboardPerson = 'Pao';
    state.settings.dashboardBasis = 'paid';
    save();
    renderAll();
    KR.category({dataset:{category:'อาหาร'}});
  });
  await expect(page.locator('#krModalBody')).toContainText('ผู้จ่ายจริง');
  await expect(page.locator('#krModalBody')).toContainText('600.00');
  await expect(page.locator('#krModalBody .kr-tx')).toHaveCount(1);
  await expect(page.locator('#krModalBody .kr-tx')).toContainText('อาหารเย็น');
});

test('restore preview shows balances and the replaced ledger can be recovered', async ({page}) => {
  await ready(page);
  await seed(page);
  await page.evaluate(() => {
    const backup = clone(state);
    backup.transactions[0].note = 'ข้อมูลจากไฟล์สำรอง';
    presentRestore(backup,'backup.json',null,false);
  });
  const incoming = page.locator('#restoreComparison .restore-comparison > div').last();
  await expect(incoming).toContainText('3 รายการ');
  await expect(incoming).toContainText('45,000');
  await expect(incoming).toContainText('8,000');
  await expect(incoming).toContainText('ติม คืน เปา');
  await expect(incoming).not.toContainText('ยังไม่มีวันที่');
  await page.locator('#confirmRestoreButton').click();
  await page.evaluate(() => KRStorage.flush());
  await page.reload();
  await expect(page.locator('#krBoot')).toHaveCount(0);
  expect(await page.evaluate(() => state.transactions[0].note)).toBe('ข้อมูลจากไฟล์สำรอง');
  await page.evaluate(() => previewRollback());
  await page.locator('#confirmRestoreButton').click();
  await page.evaluate(() => KRStorage.flush());
  expect(await page.evaluate(() => state.transactions[0].note)).not.toBe('ข้อมูลจากไฟล์สำรอง');
});
