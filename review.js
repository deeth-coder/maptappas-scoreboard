// Local review features. Official results are read from the bundled club snapshot.
const excludedOpponents = new Set();
let recordPeriod = 30;
let practicePerson = 0, practiceKey = '';

function matchup(subject, opponent, days) {
  const record = {wins:0, losses:0, ties:0, shared:0};
  for (const d of days) {
    const mine=score[d][subject], theirs=score[d][opponent];
    if (mine===null || theirs===null) continue;
    record.shared++;
    if (mine>theirs) record.wins++;
    else if (mine<theirs) record.losses++;
    else record.ties++;
  }
  return record;
}

function clubRecords() {
  const days=seq(last,recordPeriod);
  const rows=players.flatMap((name,i)=>i===player?[]:[{name,i,...matchup(player,i,days)}]);
  const selected=rows.filter(r=>!excludedOpponents.has(r.i));
  const total=field=>selected.reduce((sum,r)=>sum+r[field],0);
  panel.innerHTML=hero('Rivalries',players[player]+' vs. the club','One matchup per opponent on each puzzle you both played.')+
    '<section class="spread">'+select('subject','Player',players.map((p,i)=>[i,p]),player)+select('recordPeriod','Period',[[1,'Latest puzzle'],[7,'7 days'],[30,'30 days'],[N,'All history']],recordPeriod)+'</section>'+
    '<section class="recordBanner" aria-live="polite"><div><small>Combined W–L–T</small><h2>'+[total('wins'),total('losses'),total('ties')].join(' – ')+'</h2></div><p>'+total('shared')+' matchups against '+selected.length+' selected friends</p></section>'+
    '<table class="records"><caption>Choose opponents to include in the combined record.</caption><thead><tr><th>Opponent</th><th>W</th><th>L</th><th>T</th><th>Shared</th><th><span class="sr">Details</span></th></tr></thead><tbody>'+
    rows.map(r=>'<tr><th><label><input type="checkbox" data-opp="'+r.i+'" '+(excludedOpponents.has(r.i)?'':'checked')+'>'+r.name+'</label></th><td>'+r.wins+'</td><td>'+r.losses+'</td><td>'+r.ties+'</td><td>'+r.shared+'</td><td><button data-duel="'+r.i+'" aria-label="Replay rivalry with '+r.name+'">Replay</button></td></tr>').join('')+'</tbody></table>';
  choose('subject',v=>{player=v;excludedOpponents.clear()});choose('recordPeriod',v=>recordPeriod=v);
  panel.querySelectorAll('[data-opp]').forEach(box=>box.onchange=()=>{
    const i=+box.dataset.opp;
    if(box.checked)excludedOpponents.delete(i);else excludedOpponents.add(i);
    clubRecords();panel.querySelector('[data-opp="'+i+'"]').focus();
  });
  panel.querySelectorAll('[data-duel]').forEach(button=>button.onclick=()=>{
    rival=+button.dataset.duel;windowSize=recordPeriod;duels();
    panel.insertAdjacentHTML('afterbegin','<button id="backRecords">Back to club records</button>');
    listen('backRecords','click',clubRecords);
  });
}

function safeToday(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date())}
let storyView='recap';
function addHighlight(){
  const host=document.querySelector('#homeStory');
  const selectedDay=puzzleDate(day).toISOString().slice(0,10);
  const {closed,facts,count,missing,awards}=recapFacts(data,selectedDay);
  const archive=roundPins().filter(p=>p.day<=selectedDay && p.day<safeToday() && p.place)
    .map(pin=>({pin,moment:momentFor(pin)}))
    .filter(r=>['Lone ranger','Wrong exit'].includes(r.moment?.type))
    .sort((a,b)=>b.pin.day.localeCompare(a.pin.day)||a.pin.number-b.pin.number)[0];
  let guess=null,share='';
  function paint(){
    const quiz=storyView==='quiz' && archive;
    host.innerHTML='<div class="deskHeader"><h2>Club commentary</h2><div class="deskSwitch"><button data-story="recap" aria-pressed="'+!quiz+'">Daily recap</button>'+
      (archive?'<button data-story="quiz" aria-pressed="'+Boolean(quiz)+'">Guess the player</button>':'')+'</div></div><div class="deskBody"></div>';
    host.querySelectorAll('[data-story]').forEach(b=>b.onclick=()=>{storyView=b.dataset.story;paint();host.querySelector('[data-story="'+storyView+'"]').focus()});
    const body=host.querySelector('.deskBody');
    if(!quiz){
      if(!closed || !count){
        body.innerHTML='<small>'+date(day,true)+' · '+count+' of '+players.length+' scores in</small><h3>'+ (closed?'No scores recorded.':'The recap is waiting on the last pins.')+'</h3><p>'+(closed?'There were no submissions for this puzzle.':'Club commentary opens when everyone finishes or at midnight Pacific. Still to play: '+missing.map(escapeText).join(', ')+'.')+'</p>';
        const prior=seq(day-1,day).reverse().find(d=>score[d].some(Number.isFinite));
        if(prior!==undefined){
          body.insertAdjacentHTML('beforeend','<button id="priorRecap">Read the '+date(prior)+' recap</button>');
          listen('priorRecap','click',()=>{day=prior;render();document.querySelector('#homeStory').scrollIntoView()});
        }
      }else{
        const edition=window.clubEdition?.[selectedDay] || window.clubEdition, ai=edition?.voiceVersion===2 && edition?.model==='Qwen2.5-7B-Instruct-Q4_K_M' && edition?.signature===JSON.stringify([selectedDay,count,players.length,facts,awards]);
        const jokes=awards.map((a,i)=>ai?edition.quips[i]:a.quip);
        const titles={fast:'Premature dispatch',slow:'The deliberation medal',detour:'Excess baggage'};
        share=[date(day,true),facts[0],...awards.map((a,i)=>a.fact+' '+jokes[i])].join(' ');
        body.innerHTML='<small>'+date(day,true)+' · '+count+' of '+players.length+' scores in</small><h3>Daily recap</h3><p>'+escapeText(facts[0])+'</p>'+awards.map((a,i)=>'<div class="deskAnswer"><strong>'+escapeText(a.title||titles[a.kind])+'</strong><p>'+escapeText(a.fact)+'</p><p>'+escapeText(jokes[i])+'</p><button class="showMiss" data-miss="'+escapeText(a.replayKey||'')+'">Show me the miss</button></div>').join('')+(!awards.length?'<p>The complaint box is empty. Disturbingly competent work.</p>':'')+'<button id="storyCopy">Copy recap for chat</button>';
        body.querySelectorAll('.showMiss').forEach(button=>button.onclick=()=>{
          const key=button.dataset.miss;
          mode=4; replayCategory='rounds'; replayKey=key; render();
          document.querySelector('#roundAtlas')?.scrollIntoView({behavior:'smooth',block:'start'});
        });
      }
    }else{
      const {pin,moment}=archive, hit=moment.type==='Lone ranger';
      const outlier=hit?pin.taps[0]:pin.taps.at(-1);
      const choices=[...pin.taps].sort((a,b)=>a.player.localeCompare(b.player));
      const answer=outlier.player+' scored '+outlier.points+'/100'+(Number.isFinite(outlier.km)?' and landed '+outlier.km.toLocaleString()+' km from '+pin.place:' in '+pin.place)+'.';
      const clue=hit?'Everyone else scored '+pin.taps[1].points+' or lower.':'Everyone else scored at least '+pin.taps.at(-2).points+'.';
      share=pin.day+' · '+pin.place+'. '+answer+' '+clue;
      body.innerHTML='<small>From the archive · '+pin.day+' · Round '+pin.number+'</small><h3>Who '+(hit?'nailed':'missed')+' '+escapeText(pin.place)+'?</h3><p>'+clue+'</p>'+
      (guess===null?'<div class="deskChoices">'+choices.map((t,i)=>'<button data-answer="'+i+'">'+escapeText(t.player)+'</button>').join('')+'</div>':
        '<div class="deskAnswer" tabindex="-1"><strong>'+(guess===outlier.player?'You called it.':'It was '+escapeText(outlier.player)+'.')+'</strong><p>'+escapeText(answer)+'</p></div><div class="row"><button id="storyReplay">Replay the pins</button><button id="storyCopy">Copy for chat</button></div>');
      body.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>{guess=choices[+b.dataset.answer].player;paint();host.querySelector('.deskAnswer').focus()});
      if(guess!==null)listen('storyReplay','click',()=>{mode=4;momentPeriod=N;replayCategory='rounds';replayKey=pin.day+'/'+pin.number;render();document.querySelector('#roundAtlas').scrollIntoView()});
    }
    const copy=body.querySelector('#storyCopy');
    if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(share);copy.textContent='Copied'}catch{window.prompt('Copy for chat',share)}};
  }
  paint();
}

function practiceRounds(){
  return data.scores.filter(g=>g.player===data.players[practicePerson]&&g.date<safeToday())
    .flatMap(g=>g.rounds.filter(r=>r.place&&r.target&&r.km>0&&r.points<85).map(r=>({day:g.date,key:g.date+'/'+r.number,...r})))
    .sort((a,b)=>b.day.localeCompare(a.day)||b.km-a.km);
}

function practiceMisses(){
  const rounds=practiceRounds(), r=rounds.find(r=>r.key===practiceKey)||rounds[0];
  panel.innerHTML=hero('Club practice','Take a second shot', 'Pick a past miss, place a fresh pin, and see how much closer you get.')+
    '<section class="spread">'+select('practicePerson','Player',players.map((p,i)=>[i,p]),practicePerson)+'<button id="sprint">Play Latitude Sprint</button></section>';
  choose('practicePerson',v=>{practicePerson=v;practiceKey=''});listen('sprint','click',game);
  if(!r){panel.insertAdjacentHTML('beforeend','<p>No eligible past misses with a known target for this player.</p>');return}
  practiceKey=r.key;
  panel.insertAdjacentHTML('beforeend','<label class="atlasSelect">Practice round <select id="practiceRound">'+rounds.map(item=>'<option value="'+item.key+'" '+(r===item?'selected':'')+'>'+escapeText(item.place)+' · '+item.day+'</option>').join('')+'</select></label>');
  listen('practiceRound','change',e=>{practiceKey=e.target.value;practiceMisses()});
  pinGame(r,practicePerson);
}

function pinGame(r,person,submit){
  panel.insertAdjacentHTML('beforeend','<section class="atlasStage"><div><div class="practiceSurface"><canvas width="400" height="400" aria-hidden="true"></canvas><svg id="practiceMap" viewBox="0 0 400 400" tabindex="0" role="group" aria-label="Practice globe. Arrow keys rotate, Enter places a pin at center."></svg></div><small>NASA Blue Marble · Drag to rotate · Pinch or scroll to zoom · Tap to pin</small><label class="practiceZoom">Zoom <input type="range" min="0" max="8" step="0.01" value="0" id="practiceZoom"><output>1×</output></label><button id="resetPractice">Reset view</button></div><div><small>'+(submit?'Group rematch':players[person])+' · '+r.day+'</small><h2>'+escapeText(r.place)+'</h2>'+(submit?'':'<p>Original miss · '+r.km.toLocaleString()+' km</p>')+'<p id="practiceResult" aria-live="polite">Place your pin, then lock it in.</p><button id="gradePin" disabled>Lock in pin</button></div></section>');
  const svg=document.querySelector('#practiceMap'), projection=d3.geoOrthographic().translate([200,200]).scale(185);
  const path=d3.geoPath(projection), grid=d3.geoGraticule().step([30,30])();
  const target=r.target && geoPoint(r.target);let center=[0,12],pin=null,locked=false;
  const terrain=reliefPainter(), surface=document.querySelector('.practiceSurface canvas').getContext('2d');
  let zoom=1;
  listen('practiceZoom','input',e=>{zoom=2**Number(e.target.value);e.target.nextElementSibling.textContent=Number(zoom.toFixed(1))+'×';draw()});
  function draw(){
    if(!svg.isConnected){terrain.stop();return}
    surface.clearRect(0,0,400,400);
    const textured=terrain.paint(surface,400,400,185*zoom,center,draw);
    projection.scale(185*zoom).rotate([-center[0],-center[1]]);
    const dot=(point,color)=>{if(!point||d3.geoDistance(point,center)>Math.PI/2)return '';const [x,y]=projection(point);return '<circle cx="'+x+'" cy="'+y+'" r="6" fill="'+color+'" stroke="#132f32" />'};
    svg.innerHTML=(textured?'':'<circle cx="200" cy="200" r="185" fill="#18454d"/><path fill="#81ad99" d="'+path(atlasLand)+'"/><path fill="none" stroke="#b4d6cb55" d="'+path(grid)+'"/>')+dot(pin,'#ffad74')+(locked?dot(target,'#fff4c9'):'');
  }
  const button=document.querySelector('#gradePin'),status=document.querySelector('#practiceResult');
  function place(point){if(locked)return;pin=point;button.disabled=false;status.textContent='Pin placed. Tap again to adjust.';draw()}
  function setCamera(state){
    center=state.center;zoom=state.zoom;
    const slider=document.querySelector('#practiceZoom');slider.value=Math.log2(zoom);
    slider.nextElementSibling.textContent=Number(zoom.toFixed(1))+'×';draw();
  }
  globeGestures(svg,()=>({center,zoom}),setCamera,e=>{
    const xy=d3.pointer(e,svg);
    if(Math.hypot(xy[0]-200,xy[1]-200)<=185*zoom)place(projection.invert(xy));
  });
  listen('resetPractice','click',()=>setCamera({center:locked && target?target:[0,12],zoom:1}));
  svg.onkeydown=e=>{const offset={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,10],ArrowDown:[0,-10]}[e.key];if(offset){e.preventDefault();center=[center[0]+offset[0]/zoom,Math.max(-90,Math.min(90,center[1]+offset[1]/zoom))];draw()}else if(e.key==='Enter'){e.preventDefault();place([...center])}};
  button.onclick=async()=>{
    if(submit){
      button.disabled=true;locked=true;
      try {const saved=await submit([...pin]);if(saved===false){locked=false;button.disabled=false;}} catch {locked=false;button.disabled=false;status.textContent='Could not confirm that pin. Try again.'}
      return;
    }
    if(locked){practiceMisses();return}
    const km=Math.round(earthKm*d3.geoDistance(pin,target)),gain=r.km-km;
    status.textContent='Retry: '+km.toLocaleString()+' km off. '+(gain===0?'Same distance as the original.':Math.abs(gain).toLocaleString()+' km '+(gain>0?'closer':'farther')+' than the original.')+' Cream pin marks the target.';
    locked=true;center=target;button.textContent='Try again';draw();
  };
  draw();
}

// An open board can cross Pacific midnight while the score snapshot stays the same.
let commentaryDate=clubToday();
function checkCommentaryDate(){
  const today=clubToday();
  if(today===commentaryDate)return;
  commentaryDate=today;
  if(mode===0)addHighlight();
  if(mode===4)render();
}
setInterval(checkCommentaryDate,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkCommentaryDate()});
