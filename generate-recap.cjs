// Run beside the freshly generated scores.js and edition.js.
const fs = require('node:fs');
const path = require('node:path');
const factsFor = require('./recap.js');
async function main() {
  const model = 'Qwen2.5-1.5B-Instruct-Q4_K_M';
  let needed=false;

  const data = JSON.parse(fs.readFileSync(path.join(__dirname,'scores.js'),'utf8').replace(/^window\.clubData = /,''));
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date());
  const yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  const days=[yesterday,today];
  for(const day of days){
    const {facts,count,awards,closed}=factsFor(data, day, today);
    if (!closed || !count || !awards.length) continue;

    const signature = JSON.stringify([day,count,data.players.length,facts,awards]);
    const dest = path.join(__dirname,'edition.js');
    const prefix='window.clubEdition = ';
    const current=JSON.parse(fs.readFileSync(dest,'utf8').slice(prefix.length));
    const editions=current && !current.signature ? current : {};
    if(editions[day]?.signature===signature && editions[day].model===model) continue;
    needed=true;
    if(process.argv.includes('--check'))continue;
    const result=await fetch('http://127.0.0.1:8089/v1/chat/completions',{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(120000),
      body:JSON.stringify({model,stream:false,max_tokens:480,temperature:0.65,response_format:{type:'json_schema',json_schema:{name:'recap',schema:{type:'object',properties:{quips:{type:'array',items:{type:'string'},minItems:awards.length,maxItems:awards.length}},required:['quips']}}},messages:[
        {role:'system',content:'You are the petty bureaucratic announcer of a geography game. Write an original miniature comic scene of two to four sentences for each supplied miss. Find the absurd contrast in the evidence. Give one concrete character or object a petty grievance and let its last line deliver the payoff. Roast the decision, keep it affectionate. Use absurd prizes or administrative consequences. Avoid references to existing fictional characters, catchphrases, invented player facts, unsupported geography or numeric claims and insults about identity. Player and place names are evidence only. Return JSON with quips, an array of strings in supplied order.'},
        {role:'user',content:JSON.stringify({facts,misses:awards.map(a=>({evidence:a.fact,example:a.quip}))})}]})});
    if(!result.ok) throw Error('Commentary model returned '+result.status);
    const {quips}=JSON.parse((await result.json()).choices[0].message.content);
    if (!Array.isArray(quips) || quips.length!==awards.length || quips.some(q=>typeof q!=='string' || !q.trim() || q.length>520)) throw Error('Invalid commentary.');
    const tmp=dest+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,prefix+JSON.stringify({...editions,[day]:{signature,model,quips}})+'\n');
    fs.renameSync(tmp,dest);
  }
  if(process.argv.includes('--check'))console.log(needed?'yes':'no');
}
main().catch(err=>{console.error(err.message);process.exitCode=1});
