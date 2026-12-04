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
await nav('Practice');await page.locator('#practiceMap').waitFor();assert(await page.locator('#gradePin').isDisabled());
await nav('Moments');await page.locator('[aria-label="Zoom in"]').click();assert.equal(await page.locator('.atlasZoom output').innerText(),'2×');
await nav('Group rematch');await page.getByRole('heading',{name:'Group rematch'}).waitFor();assert.match(await page.locator('#rematchBoard').innerText(),/Gibraltar|rematch/i);
await page.goto(url+'?day=2026-12-01#homeStory',{waitUntil:'domcontentloaded'});await page.locator('#homeStory').waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
const deliveryPage=await ctx.newPage();
const fixtureDay='2026-12-03';
const fixture={
  updated_at:'2026-12-03T16:00:00.000Z',
  players:['Jefewolons','CarpMaps','Rojjo','catesby','ScooterMcgavin913'],
  scores:[['Jefewolons',948],['CarpMaps',942],['Rojjo',939]].map(([player,score])=>({player,date:fixtureDay,score,rounds:[]}))
};
await deliveryPage.addInitScript(()=>localStorage.setItem('maptappas.score-deliveries.v1', JSON.stringify({'2026-12-03':{'Jefewolons':948,'CarpMaps':942,'Rojjo':939}})));
await deliveryPage.route(/\/scores\.js(?:\?|$)/, route=>route.fulfill({contentType:'application/javascript',body:'window.clubData = '+JSON.stringify(fixture)}));
await deliveryPage.route(/\/revision\.json(?:\?|$)/, route=>route.fulfill({json:fixture.updated_at}));
await deliveryPage.goto(url,{waitUntil:'domcontentloaded'});
await deliveryPage.waitForLoadState('load');
await deliveryPage.waitForFunction(()=>!checking);
assert.equal(await deliveryPage.locator('.score-delivery').count(),0);
fixture.updated_at='2026-12-03T16:01:00.000Z';
for(const [player,score] of [['catesby',920],['ScooterMcgavin913',800]]) fixture.scores.push({player,date:fixtureDay,score,rounds:[]});
await deliveryPage.evaluate(()=>checkForScores());
assert.equal(await deliveryPage.locator('.delivery-pigeon').count(),1);
assert.equal(await deliveryPage.locator('.score-delivery').count(),2);
assert.equal(await deliveryPage.locator('[data-award="Wrong way"]:visible').count(),0);
await deliveryPage.locator('[data-award="Wrong way"]:visible').waitFor({timeout:10000});
assert.match(await deliveryPage.locator('[data-award="Wrong way"]').innerText(),/below peer median/);
const seen=await deliveryPage.evaluate(()=>JSON.parse(localStorage.getItem('maptappas.score-deliveries.v1'))['2026-12-03']);
assert.equal(seen.catesby.score,920);
assert.deepEqual(seen.ScooterMcgavin913,{score:800,award:'Wrong way'});
console.log('Passed mobile views, archive recap, and live deliveries for two newly fetched scores.');
} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
