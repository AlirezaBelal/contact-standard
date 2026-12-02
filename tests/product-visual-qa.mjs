import {chromium,firefox,webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out=process.env.QA_OUTPUT||'qa-artifacts';await mkdir(out,{recursive:true});
const url=process.env.PRODUCT_URL||'http://127.0.0.1:8765/';
const engine=process.env.QA_ENGINE||'chromium';
const engines={chromium,firefox,webkit};
// Playwright's WebKit screenshot helper injects inline styles that the product CSP rejects.
const captureScreenshots=engine!=='webkit';
const browser=await engines[engine].launch(process.env.QA_CHANNEL?{channel:process.env.QA_CHANNEL}:{});
const results=[];
const header='First Name,Last Name,Phone 1 - Value,Phone 2 - Value\r\n';
const csv=header+'"نمونه, ساختگی",Example,۰۹۱۲۰۰۰۰۰۰۱,+989120000001\r\nSynthetic,Rejected,bad,02100000000\r\nShared,Number,09120000001,\r\n';
try{for(const width of [320,375,390,768,1024,1440,1920]){
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',acceptDownloads:true});const page=await context.newPage();
 const errors=[],requests=[],bad=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>requests.push(r.url()));page.on('response',r=>{if(r.status()>=400)bad.push([r.status(),r.url()]);});
 await page.addInitScript(()=>{
  window.qaVitals={lcp:null,cls:0};
  if(PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')){
   new PerformanceObserver(list=>{window.qaVitals.lcp=list.getEntries().at(-1).startTime;}).observe({type:'largest-contentful-paint',buffered:true});
   new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput)window.qaVitals.cls+=entry.value;}).observe({type:'layout-shift',buffered:true});
  }
 });
 await page.goto(url,{waitUntil:'load'});
 if(await page.evaluate(()=>PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint'))){
  await page.waitForFunction(()=>window.qaVitals.lcp!==null,{},{timeout:5000});
 }
 const vitals=await page.evaluate(()=>window.qaVitals);
 const typography=await page.evaluate(async()=>{
  const faces=await document.fonts.load('700 36px Vazirmatn','آماده‌سازی');
  const styles=['h1','#review h2','#status','#run','select','input','th'].map(selector=>{
   const css=getComputedStyle(document.querySelector(selector));
   return [css.fontFamily,css.fontWeight];
  });
  return {loaded:faces.some(face=>face.status==='loaded'&&face.weight==='100 900'),styles};
 });
 assert(typography.loaded,'official variable font loaded');
 assert(typography.styles.every(([font])=>font.startsWith('Vazirmatn')),'Persian UI font');
 assert.deepEqual(typography.styles.slice(0,4).map(([,weight])=>weight),['700','600','400','500']);
 const firstInteraction=requests.length;
 assert(await page.locator('#contact-file').evaluate(e=>e.getBoundingClientRect().bottom<innerHeight), 'file picker is above the fold');
 assert(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches && getComputedStyle(document.querySelector('#run')).transitionDuration==='0s'),'reduced motion');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow '+width);
 assert(await page.locator('img').evaluateAll(xs=>xs.every(x=>x.complete&&x.naturalWidth)),'assets');
 assert.equal(await page.locator('h1').count(),1);assert(await page.locator('h1').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)<=60));
 assert.equal(await page.locator('#workspace').getAttribute('dir'),'rtl');
 for(const a of await page.locator('a[href^="#"]').all()){const href=await a.getAttribute('href');assert(await page.locator(href).count(),'anchor '+href);}
 await page.keyboard.press('Tab');assert(await page.evaluate(()=>{const e=document.activeElement;return e!==document.body&&getComputedStyle(e).outlineStyle!=='none';}),'focus visibility');
 await page.locator('nav a[href="#workspace"]').click();assert.equal(new URL(page.url()).hash,'#workspace');
 await page.locator('#contact-file').focus();
 assert(await page.locator('.file-picker .button').evaluate(e=>getComputedStyle(e).outlineStyle==='solid'),'file picker keyboard focus');
 await page.locator('#run').press('Enter');assert.equal(await page.locator('#result-rows tr').count(),5);
 await page.locator('#view').selectOption('accepted');assert.equal(await page.locator('#result-rows tr').count(),4);
 await page.locator('#view').selectOption('review');assert.equal(await page.locator('#result-rows tr').count(),4);
 await page.locator('#reset').click();assert.equal(await page.locator('#result-rows tr').count(),0);assert(await page.locator('#export').isDisabled());
 assert(await page.locator('#run-file').isDisabled());
 const drop=files=>page.locator('#drop-zone').evaluate((zone,items)=>{
  const transfer=new DataTransfer();
  for(const [name,content] of items)transfer.items.add(new File([content],name,{type:'text/csv'}));
  zone.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
 },files);
 await drop([['fictional-invalid.csv','wrong,columns\n1,2']]);
 await page.locator('#file-error').waitFor();
 assert(await page.locator('#run-file').isDisabled());
 await drop([['fictional.csv',csv],['second-fictional.csv',csv]]);
 await page.locator('#file-error').waitFor();
 assert(await page.locator('#run-file').isDisabled());
 await drop([['fictional-drop.csv',csv]]);
 await page.locator('#run-file:enabled').waitFor();
 assert.equal(await page.locator('#file-name').textContent(),'fictional-drop.csv');
 await page.locator('#run-file').click();
 assert.equal(await page.locator('#result-rows tr').count(),3);
 await page.locator('#reset').click();
 await page.locator('#contact-file').setInputFiles({name:'fictional.csv',mimeType:'text/csv',buffer:Buffer.from('\uFEFF'+csv)});
 await page.locator('#run-file').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#run-file').disabled);
 await page.locator('#run-file').click();assert.equal(await page.locator('#result-rows tr').count(),3);assert.match(await page.locator('#contact-file').inputValue(),/fictional\.csv$/,'selected file remains visible');
 assert.equal(await page.locator('#metric-output').textContent(),'۲');assert.equal(await page.locator('#metric-rejected').textContent(),'۱');
 const downloadPromise=page.waitForEvent('download');await page.locator('#export').click();const download=await downloadPromise;
 const bytes=await readFile(await download.path());assert.deepEqual([...bytes.subarray(0,3)],[239,187,191]);const output=bytes.toString('utf8');assert.match(output,/selected_phone,mobile_operator/);assert.match(output,/"نمونه, ساختگی",Example,09120000001,MCI/);assert.doesNotMatch(output,/Synthetic,Rejected/);
 await page.locator('#view').selectOption('rejected');assert.equal(await page.locator('#result-rows tr').count(),1);
 await page.locator('#view').selectOption('all');await page.locator('.source-details summary').click();
 assert(await page.locator('.result-table').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'result table overflows at '+width);
 if(width<=768){
  const critical=page.locator('#result-rows tr').first().locator('td:nth-child(2),td:nth-child(3),td:nth-child(5),td:nth-child(6)');
  assert.equal(await critical.count(),4);
  assert(await critical.evaluateAll(cells=>cells.every(cell=>{const r=cell.getBoundingClientRect();return r.width>0 && r.left>=0 && r.right<=innerWidth;})),'mobile review fields clipped');
 }
 if(captureScreenshots)await page.screenshot({path:out+'/product-'+width+'.png',fullPage:true});
 const table=page.locator('.scroll').first();if(await table.evaluate(e=>e.scrollWidth>e.clientWidth)){await table.focus();const before=await table.evaluate(e=>e.scrollLeft);await page.keyboard.down('ArrowLeft');await page.waitForTimeout(350);await page.keyboard.up('ArrowLeft');await page.waitForTimeout(150);assert(await table.evaluate((e,b)=>e.scrollLeft!==b,before),'RTL keyboard table scroll');}
 const a11y=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();await writeFile(out+'/product-'+width+'-accessibility.json',JSON.stringify(a11y,null,2));assert.deepEqual(a11y.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],'axe violations');
 // Errors never include file content. Test encoding, malformed CSV, limits, and recovery.
 for(const buffer of [Buffer.from(header+'A,B'),Buffer.from(header+'"broken'),Buffer.from([255,254,0,0]),Buffer.alloc(1048577,65),Buffer.from('First Name,Last Name\r\nA,B'),Buffer.from(header.trimEnd()+',First Name\r\nA,B,C,D,E')]){
  await page.locator('#contact-file').setInputFiles({name:'fictional-invalid.csv',mimeType:'text/csv',buffer});await page.locator('#file-error').waitFor({state:'visible'});assert.match(await page.locator('#file-error').textContent(),/\p{Script=Arabic}/u);assert(await page.locator('#run-file').isDisabled());assert(await page.locator('#export').isDisabled());
 }
 await page.locator('#run').click();assert(await page.locator('#file-error').isHidden());assert.equal(await page.locator('#contact-file').inputValue(),'');
 // All-rejected input can still export the documented header-only schema.
 await page.locator('#contact-file').setInputFiles({name:'fictional-rejected.csv',mimeType:'text/csv',buffer:Buffer.from(header+'Synthetic,Rejected,bad,\r\n')});await page.waitForFunction(()=>!document.querySelector('#run-file').disabled);await page.locator('#run-file').click();
 assert.match(await page.locator('#status').textContent(),/هیچ ردیفی پذیرفته نشد/);
 await page.locator('#view').selectOption('accepted');assert(await page.locator('#empty').isVisible());
 const d2=page.waitForEvent('download');await page.locator('#export').click();assert.equal((await readFile(await(await d2).path())).toString('utf8'),'\uFEFFfirst_name,last_name,selected_phone,mobile_operator\r\n');
 // Race: reset after a read starts; stale promises cannot restore private data.
 await page.evaluate(()=>{const original=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(){return new Promise(resolve=>setTimeout(()=>original.call(this).then(resolve),150));};});
 await page.locator('#contact-file').setInputFiles({name:'fictional-race.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await page.locator('#reset').click();await page.waitForTimeout(250);assert(await page.locator('#run-file').isDisabled());assert.equal(await page.locator('#result-rows tr').count(),0);assert.equal(await page.locator('#contact-file').inputValue(),'');
 if(width===375||width===1440){
  await page.locator('#run').click();await page.locator('.scroll').evaluateAll(xs=>xs.forEach(x=>x.scrollLeft=0));
  if(captureScreenshots)await page.locator('#workspace').screenshot({path:out+'/workbench-'+width+'.png'});
  // 1,000-row input is paginated, not rendered as an unbounded DOM.
  await page.locator('#contact-file').setInputFiles({name:'fictional-boundary.csv',mimeType:'text/csv',buffer:Buffer.from(header+'Synthetic,Boundary,09120000001,\r\n'.repeat(1000))});await page.waitForFunction(()=>!document.querySelector('#run-file').disabled);await page.locator('#run-file').click();assert.equal(await page.locator('#result-rows tr').count(),25);await page.locator('#next').click();assert.match(await page.locator('#row-count').textContent(),/۲/);
 }
 assert.deepEqual(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length,cookies:document.cookie})),{local:0,session:0,cookies:''});
 const external=requests.filter(u=>/^https?:/.test(u)&&new URL(u).origin!==new URL(url).origin);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
 const interactionRequests=requests.slice(firstInteraction).filter(u=>/^https?:/.test(u) && !u.endsWith('/favicon.svg'));
 assert.deepEqual(interactionRequests,[],'no requests during CSV workflow');
 const pages=['rules.html','guide.html','cli.html','privacy.html','about.html'];
 const titles=new Set([await page.title()]);
 const navLinks=page.getByRole('navigation').locator('a');
 const expectedNav=['index.html',...pages];
 assert.equal(await page.locator('nav [aria-current="page"]').getAttribute('href'),'#workspace');
 assert.equal(await page.locator('nav [aria-current="page"]').evaluate(link=>getComputedStyle(link).boxShadow),'none');
 assert.equal(await page.getByText('v1.0.0',{exact:true}).count(),0);
 assert.equal(await page.locator('aside.docs').count(),0,'workbench has no guide sidebar');
 for(const [index,path] of pages.entries()){
  const destination=new URL(path,url).href;
  const direct=await page.goto(destination);
  assert(direct?.ok(),'direct URL '+path);
  const refreshed=await page.reload();
  assert(refreshed?.ok(),'refresh '+path);
  assert.equal(await page.getByRole('heading',{level:1}).count(),1);
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  assert.equal(await page.locator('nav [aria-current="page"]').count(),1);
  assert.equal(await navLinks.nth(index+1).getAttribute('aria-current'),'page');
  assert.deepEqual(await navLinks.evaluateAll(links=>links.slice(0,-1).map(a=>new URL(a.href).pathname.split('/').at(-1))),expectedNav);
  assert.equal(await navLinks.last().getAttribute('href'),'https://github.com/AlirezaBelal/iran-contact-data-pipeline');
  assert.equal(await page.locator('footer a[href="./about.html"]').count(),1);
  assert.equal(await page.getByText('v1.0.0',{exact:true}).count(),0);
  assert.equal(await page.getByText('1.0.0',{exact:true}).count(),0);
  assert.equal(await page.locator('footer .footer-brand img').count(),1);
  assert.equal(await page.locator('nav [aria-current="page"]').evaluate(link=>getComputedStyle(link).boxShadow),'none');
  if(path==='rules.html'){
   const targets=await page.locator('aside .section-links a').evaluateAll(links=>links.map(link=>Boolean(document.querySelector(link.hash))));
   assert.deepEqual(targets,[true,true,true]);
  }
  assert(await page.locator('main .button').evaluateAll(controls=>controls.every(control=>control.getBoundingClientRect().height>=44)));
  if(path==='privacy.html'){
   assert.equal(await page.locator('.info-section a.button.secondary').getAttribute('href'),'https://github.com/AlirezaBelal/iran-contact-data-pipeline/blob/master/SECURITY.md');
  }
  if(path==='about.html'){
   assert.equal(await page.title(),'درباره ما | مخاطب‌یار');
   assert.equal(await page.locator('main a.button.primary').getAttribute('href'),'https://alirezabelal.github.io/');
   assert.equal(await page.locator('main a.button.secondary').getAttribute('href'),'https://github.com/AlirezaBelal/iran-contact-data-pipeline');
  }
  titles.add(await page.title());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow '+path+' '+width);
  assert.equal(await page.locator('#contact-file,script[src="./app.js"]').count(),0,'information page does not load the workbench');
  assert.deepEqual(await page.locator('script').evaluateAll(scripts=>scripts.map(script=>script.getAttribute('src'))),path==='cli.html'?['./copy.js']:[]);
  assert.equal(await page.locator('main details').count(),0,'information content is visible without accordion controls');
  assert(await page.locator('footer').evaluate(footer=>{
   const bounds=footer.getBoundingClientRect();
   return getComputedStyle(footer).position!=='fixed'&&bounds.bottom+scrollY>=innerHeight-1;
  }),'footer reaches the viewport bottom without overlapping content');
  if(path==='cli.html'){
   await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.qaClipboard=text;}}}));
   for(const button of await page.locator('[data-copy]').all()){
    const target=await button.getAttribute('data-copy');
    await button.click();
    assert.equal(await page.evaluate(()=>window.qaClipboard),await page.locator('#'+target).textContent());
    assert.equal(await page.locator('#copy-status').textContent(),'دستورات کپی شدند.');
   }
  }
  const skip=page.locator('.skip-link');
  await page.keyboard.press('Tab');
  await skip.focus();
  assert(await skip.evaluate(a=>a===document.activeElement&&getComputedStyle(a).outlineStyle!=='none'));
  await skip.press('Enter');
  assert.equal(new URL(page.url()).hash,'#main');
  const pageA11y=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
  assert.deepEqual(pageA11y.violations.map(v=>v.id),[],path+' axe violations');
  if(captureScreenshots&&(width===375||width===1440))await page.screenshot({path:out+'/'+path.replace('.html','')+'-'+width+'.png',fullPage:true});
  await navLinks.first().click();
  assert.equal(new URL(page.url()).hash,'#workspace');
  await page.locator('#contact-file').waitFor({state:'visible'});
 }
 assert.equal(titles.size,expectedNav.length,'unique tab titles');
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
 assert.deepEqual(requests.filter(u=>/^https?:/.test(u)&&new URL(u).origin!==new URL(url).origin),[]);
 results.push({width,url,engine,vitals,interactionRequests,informationPages:pages,overflow:'passed',importExport:'passed',resetRace:'passed',accessibilityViolations:a11y.violations.length,unexpectedRequests:external,browserErrors:errors,hero:await page.locator('h1').evaluate(e=>getComputedStyle(e).fontSize)});await context.close();
}}finally{await writeFile(out+'/results.json',JSON.stringify(results,null,2));await browser.close();}
