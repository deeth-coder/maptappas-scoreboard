// Run beside the freshly generated scores.js and edition.js.
const fs = require('node:fs');
const path = require('node:path');
const factsFor = require('./recap.js');
async function main() {
  const model = 'Qwen2.5-7B-Instruct-Q4_K_M';
  let needed=false;

  const data = JSON.parse(fs.readFileSync(path.join(__dirname,'scores.js'),'utf8').replace(/^window\.clubData = /,''));
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date());
  const yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  const historical=process.argv.includes('--all');
  const days=historical
    ? [...new Set(data.scores.map(row=>row.date))].filter(day=>day<=today).sort()
    : [yesterday,today];
  for(const day of days){
    const {facts,count,awards,closed}=factsFor(data, day, today);
    if (!closed || !count || !awards.length) continue;

    const signature = JSON.stringify([day,count,data.players.length,facts,awards]);
    const dest = path.join(__dirname,'edition.js');
    const prefix='window.clubEdition = ';
    const current=JSON.parse(fs.readFileSync(dest,'utf8').slice(prefix.length));
    const editions=current && !current.signature ? current : {};
    if(editions[day]?.signature===signature && editions[day].model===model && editions[day].voiceVersion===2) continue;
    needed=true;
    if(process.argv.includes('--check'))continue;
    const quips=[];
    for(const award of awards){
      const result=await fetch('http://127.0.0.1:8089/v1/chat/completions',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(120000),
        body:JSON.stringify({model,stream:false,max_tokens:200,temperature:0.55,messages:[
          {role:'system',content:'You are the overqualified official who hands out prizes after a geography game. Address the player as you. Deliver an original miniature award ceremony, 35 to 75 words. Start with sincere-sounding praise for a verifiable detail. Follow the logic of this specific miss until someone else has to deal with its consequences. End with a concrete prize whose drawback lands in the last few words. Use the named place when known. Example rhythm: Your reward is the key to the city. The city would very much like to know where you left it. No headings, stat recitation, made-up guess destinations, generic sass, borrowed fictional characters or catchphrases. Preserve the entire final sentence. Output only the narration.'},
          {role:'user',content:JSON.stringify({result:award.fact,premise:award.quip})}]})});
      if(!result.ok)throw Error('Commentary model returned '+result.status);
      const raw=(await result.json()).choices[0].message.content.trim();
      const line=raw.replace(/\s+/g,' ').trim();
      const usable=line.length>=55 && line.length<=560 && /[.!?][”"]?$/.test(line) && !/[0-9…]|\.\.|as an AI/i.test(line);
      quips.push(usable?line:award.quip);
    }
    const tmp=dest+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,prefix+JSON.stringify({...editions,[day]:{signature,model,voiceVersion:2,quips}})+'\n');
    fs.renameSync(tmp,dest);
  }
  if(process.argv.includes('--check'))console.log(needed?'yes':'no');
}
main().catch(err=>{console.error(err.message);process.exitCode=1});
