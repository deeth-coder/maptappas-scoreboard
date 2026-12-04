// Identical rules for the browser, replay categories and optional AI editor.
function clockAward(ms,km) {
  if (!Number.isFinite(ms) || ms<=0 || !(km>=1000)) return '';
  return ms<=8000?'fast':ms>=30000?'slow':'';
}
function clubToday(now=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(now);
}
function recapFacts(snapshot, day, today=clubToday()) {
  const games=new Map(snapshot.scores.filter(g=>g.date===day && Number.isFinite(g.score)).map(g=>[g.player,g]));
  const missing=snapshot.players.filter(p=>!games.has(p));
  const count=snapshot.players.length-missing.length;
  const closed=day<today || (day===today && count>0 && !missing.length);
  if (!count || !closed) return {closed,count,missing,facts:[],awards:[]};
  const rows=snapshot.players.filter(p=>games.has(p)).map(p=>games.get(p)).sort((a,b)=>b.score-a.score);
  const winners=rows.filter(g=>g.score===rows[0].score).map(g=>g.player);
  const facts=[winners.join(' and ')+(winners.length>1?' tied for first with ':' finished first with ')+rows[0].score+'.'];
  const rounds=rows.flatMap(g=>(g.rounds||[]).filter(r=>Number.isFinite(r.km)).map(r=>({...r,player:g.player}))).sort((a,b)=>b.km-a.km);
  const context=rows.map(g=>g.player+' scored '+g.score+'; '+(g.rounds||[]).map(r=>r.place+' '+r.points+'/100 '+r.km+' km').join(', ')).join(' | ');
  const awards=[];
  function caption(kind,r) {
    const place=r.place?.split(',')[0] || 'the target';
    const distance=r.km.toLocaleString('en-US');
    if(place==='Gibraltar' && r.km>=3000 && rounds.some(t=>t.number===r.number && t.points===100))return 'The Rock of Gibraltar has spent its entire career preparing for this round. It stood still. It posed for maps. Several of your friends found it in precisely the condition it had rehearsed. Your reward is a rematch. The rock has graciously agreed to repeat its performance.';
    if(place==='Gander' && r.km>500)return 'Gander has an airport. This was thoughtful of Gander, because the people who landed at your pin are going to need a connecting flight. You have been promoted to gate agent. Go tell them.';
    if(kind==='fast') return 'A courtesy bell sounds in '+place+'. Somewhere '+distance+' km away, a pin is already taking its coat off. It appears we gave the pin a head start and forgot to tell it where the race ends.';
    if(kind==='slow') return 'Somewhere in '+place+', a little brass plaque reads “You are here.” We allowed '+r.player+' time to consider this. The plaque would now like its statement entered into evidence.';
    if(r.km>17000) return 'Imagine a search party leaving '+place+' to find your pin. They pack sandwiches. They pack tents. By lunch somebody asks whether it would be quicker to dig straight down. For the first time in rescue history, this gets a serious hearing.';
    const peers=rounds.filter(t=>t.number===r.number && t.player!==r.player && t.points===100);
    if(peers.length) return peers.map(t=>t.player).join(', ')+' got full marks. There was room for one more pin in '+place+'. We even put out a little folding chair. Someone will have to drive it '+distance+' km to you.';
    if(r.km>=5000) return 'The lost-property desk in '+place+' has received your claim. Under “where did you last see it?” you wrote “Earth.” Staff concede that this does narrow things down.';
    return 'Your pin has opened a tourist office for '+place+'. The first visitor would like directions to '+place+'. This is going to be an extremely long shift.';
  }
  const papal=rows.find(g=>g.player==='CarpMaps' && g.score===986 && g.rounds?.some(r=>r.place==='Vatican City' && r.km===250) && ['Istanbul','Kyiv','Tijuana'].every(city=>g.rounds.some(r=>r.place.startsWith(city) && r.points===100)));
  if(papal) awards.push({kind:'dispatch',title:'The postmark is doing a lot of work',fact:'CarpMaps scored 986. Full marks on Istanbul, Kyiv and Tijuana. Vatican City was 250 km away from the pin.',quip:'Your imaginary embassy finally has a visitor. A Swiss Guard stands at reception holding the invitation you drew him. He has spent considerably more time in the car than a man in striped trousers should reasonably be asked to spend. He would like your map privileges revoked. He would also like petrol money.',replayKey:'2026-12-01/1',context});
  for (const kind of ['fast','slow']) {
    const r=rounds.find(r=>clockAward(r.ms,r.km)===kind);
    if (r) awards.push({kind, fact:r.player+' clocked '+(r.ms/1000).toFixed(1)+' seconds on round '+r.number+' and missed by '+r.km.toLocaleString('en-US')+' km.',quip:caption(kind,r),replayKey:day+'/'+r.number,context});
  }
  const worst=rounds[0];
  if (worst && worst.km>=500 && !awards.some(a=>a.fact.startsWith(worst.player+' clocked') && a.fact.includes('round '+worst.number+' '))) {
    awards.push({kind:'detour',fact:worst.player+' landed '+worst.km.toLocaleString('en-US')+' km from '+(worst.place||'the target on round '+worst.number)+'.',quip:caption('detour',worst),replayKey:day+'/'+worst.number,context});
  }
  return {closed,count,missing,facts,awards};
}
if (typeof module !== 'undefined') module.exports=recapFacts;
