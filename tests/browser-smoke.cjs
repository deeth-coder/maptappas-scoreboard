const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',headless:true,args:['--disable-gpu','--no-sandbox']});
try{
const ctx=await browser.newContext({viewport:{width:390,height:844}});
const page=await ctx.newPage(), errors=[];
page.on('pageerror',e=>errors.push(e.message));
const url=process.argv[2];
await page.goto(url,{waitUntil:'domcontentloaded'});page.setDefaultTimeout(6000);
async function nav(name){await page.locator('nav').getByRole('button',{name,exact:true}).click()}
await page.getByRole('heading',{name:'Club standings'}).waitFor();
await page.getByRole('button',{name:'Open CarpMaps history'}).click();await page.locator('#player').waitFor();
await nav('Rivalries');await page.locator('[data-opp]').first().uncheck();await page.locator('[data-duel]').first().click();
await nav('Practice');await page.locator('#practiceMap').focus();await page.locator('#practiceMap').press('Enter');await page.locator('#gradePin').click();assert.match(await page.locator('#practiceResult').innerText(),/Retry/);
await nav('Moments');await page.locator('[aria-label="Zoom in"]').click();assert.equal(await page.locator('.atlasZoom output').innerText(),'2×');
await nav('Group rematch');await page.locator('#practiceMap').focus();await page.locator('#practiceMap').press('Enter');await page.locator('#gradePin').click();await page.locator('#saveRematch select').selectOption({label:'CarpMaps'});await page.getByRole('button',{name:'Save pin',exact:true}).click();
const share=page.url();assert(share.includes('pins='));
const p2=await browser.newPage();await p2.goto(share,{waitUntil:'domcontentloaded'});await p2.getByRole('rowheader',{name:'CarpMaps'}).waitFor();await p2.locator('#practiceMap').focus();await p2.locator('#practiceMap').press('Enter');await p2.locator('#gradePin').click();await p2.locator('#saveRematch select').selectOption({label:'MapTrumbo'});await p2.getByRole('button',{name:'Save pin',exact:true}).click();assert.equal(await p2.locator('.records tbody tr').count(),2);
await page.goto(url+'?day=2026-12-01#homeStory',{waitUntil:'domcontentloaded'});await page.locator('#homeStory').waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
console.log('Passed mobile standings, history, rivalry, globe zoom, practice, archive recap and two independent rematch browsers.');
} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
