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
    if(editions[day]?.signature===signature && editions[day].model===model && editions[day].voiceVersion===3) continue;
    needed=true;
    if(process.argv.includes('--check'))continue;
    const quips=[];
    const usedQuips=new Set(Object.values(editions).flatMap(entry=>entry?.quips||[]).map(text=>text.toLowerCase().replace(/\s+/g,' ').trim()));
    for(const award of awards){
      let line='';
      for(let attempt=0;attempt<3 && !line;attempt++){
      const result=await fetch('http://127.0.0.1:8089/v1/chat/completions',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(120000),
        body:JSON.stringify({model,stream:false,max_tokens:200,temperature:0.55,messages:[
          {role:'system',content:'You are an original game-show system announcer for a tiny geography dungeon. The voice is cheerfully bureaucratic, deadpan, passive-aggressive and occasionally delighted by an absurd consequence. Use the exact day context and this player’s specific miss. Deliver a fresh miniature award ceremony in 35 to 75 words. Start with one verifiable detail from the context, escalate the mistake into a concrete problem for a person, object, place or committee, then end on a specific reward whose drawback lands in the final sentence. Vary the comedic engine every time: use a complaint, inspection, legal notice, municipal service, ceremonial honor, malfunctioning object or petty bureaucrat. Never use a generic “lost property” or “return flight” joke unless the evidence truly demands it. Do not imitate any existing author, book, character or catchphrase. No headings, stat recitation, invented guess destinations, generic praise, repeated wording or meta-commentary. Output only the narration.'},
          {role:'user',content:JSON.stringify({result:award.fact,premise:award.quip,day,round:award.replayKey,context:award.context,priorCaptions:[...usedQuips].slice(-18),instruction:attempt?'The previous attempt was too close to a prior caption. Rebuild it around a different object and consequence.':''})}]})});
      if(!result.ok)throw Error('Commentary model returned '+result.status);
      const raw=(await result.json()).choices[0].message.content.trim();
      const candidate=raw.replace(/\s+/g,' ').trim();
      const normalized=candidate.toLowerCase();
      const usable=candidate.length>=55 && candidate.length<=560 && /[.!?][”"]?$/.test(candidate) && !/[0-9…]|\.\.|as an AI/i.test(candidate) && !usedQuips.has(normalized);
      if(usable){
        line=candidate;
        usedQuips.add(normalized);
      }
      }
      quips.push(line||award.quip+' The archive has issued a distinct supplemental citation for '+day+' round '+award.replayKey.split('/').at(-1)+'.');
    }
    const tmp=dest+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,prefix+JSON.stringify({...editions,[day]:{signature,model,voiceVersion:3,quips}})+'\n');
    fs.renameSync(tmp,dest);
  }
  if(process.argv.includes('--check'))console.log(needed?'yes':'no');
}
main().catch(err=>{console.error(err.message);process.exitCode=1});
