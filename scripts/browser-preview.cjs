const {chromium}=require('playwright'),path=require('node:path'),fs=require('node:fs/promises');
const root=path.resolve(__dirname,'..');
(async()=>{
  const browser=await chromium.launch(process.env.KR_BROWSER?{executablePath:process.env.KR_BROWSER,headless:true}:{channel:'msedge',headless:true});
  const context=await browser.newContext({viewport:{width:414,height:896},locale:'th-TH',timezoneId:'Asia/Bangkok',serviceWorkers:'block'});
  await context.route('http://127.0.0.1:4174/**',async route=>{const url=new URL(route.request().url()),file=path.join(root,url.pathname==='/'?'index.html':url.pathname);try{await route.fulfill({body:await fs.readFile(file),contentType:{'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png'}[path.extname(file)]||'application/octet-stream'});}catch(_){await route.fulfill({status:404,body:'Not found'});}});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.stack));await page.goto('http://127.0.0.1:4174');await page.waitForSelector('#krDashboard');
  await fs.mkdir(path.join(root,'output'),{recursive:true});await page.screenshot({path:path.join(root,'output/modern-mobile-light.png'),fullPage:false});
  await page.evaluate(()=>{state.settings.themePreference='dark';applyTheme();renderAll();});await page.screenshot({path:path.join(root,'output/modern-mobile-dark.png'),fullPage:false});
  // Rasterize the project's own vector mark for iOS home-screen assets.
  await page.goto('http://127.0.0.1:4174/icon.svg');for(const [size,name]of[[180,'apple-touch-icon.png'],[192,'icon-192.png'],[512,'icon-512.png']]){await page.setViewportSize({width:size,height:size});await page.locator('svg').evaluate((el,size)=>{el.style.width=size+'px';el.style.height=size+'px';document.documentElement.style.margin='0';document.body&&(document.body.style.margin='0');},size);await page.screenshot({path:path.join(root,name)});}
  console.log(JSON.stringify({errors,screenshots:['output/modern-mobile-light.png','output/modern-mobile-dark.png'],icons:true},null,2));await browser.close();
})().catch(error=>{console.error(error);process.exitCode=1;});
