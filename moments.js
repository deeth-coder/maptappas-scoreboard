// Unweighted round points make the first and last pins comparable.
const HIT = 85;
const MISS = 65;
let momentFilter = 'All moments';
let momentPeriod = N;
let revealToday = false;

function roundPins() {
  const byPuzzle = new Map();
  for (const game of data.scores) {
    for (const round of game.rounds || []) {
      const key = game.date + '/' + round.number;
      if (!byPuzzle.has(key)) byPuzzle.set(key, {day: game.date, number: round.number, names: new Set(), taps: []});
      const pin = byPuzzle.get(key);
      if (round.place) pin.names.add(round.place);
      if (round.target) pin.target = round.target;
      pin.taps.push({player: game.player, points: round.points, km: round.km, pin:round.pin, ms:round.ms});
    }
  }
  return [...byPuzzle.values()].filter(pin => pin.names.size <= 1).map(pin => ({
    ...pin, place: [...pin.names][0] || '', taps: pin.taps.sort((a,b) => b.points - a.points)
  }));
}

function momentFor(pin) {
  const taps = pin.taps;
  if (taps.length < 3) return null;
  const top = taps[0], bottom = taps.at(-1);
  if (top.points >= HIT && taps[1].points <= MISS)
    return {type:'Lone ranger', line:escapeText(top.player)+' had the only hit.'};
  if (bottom.points <= MISS && taps.at(-2).points >= HIT)
    return {type:'Wrong exit', line:escapeText(bottom.player)+' took the scenic route.'};
  if (top.points <= MISS) return {type:'Group detour', line:'Everyone who played missed this one.'};
  return null;
}

function moments() {
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date());
  const cutoff = puzzleDate(Math.max(0,last-momentPeriod+1)).toISOString().slice(0,10);
  const allPins = roundPins().filter(pin => pin.day >= cutoff && (revealToday || pin.day < today));
  const pins = allPins.filter(pin=>pin.taps.length>=2);
  const momentsList = pins.map(pin => ({pin, moment:momentFor(pin)}))
    .filter(({moment})=>moment && (momentFilter==='All moments' || moment.type===momentFilter))
    .sort((a,b)=>b.pin.day.localeCompare(a.pin.day) || b.pin.number-a.pin.number);
  const places = new Map();
  for (const pin of pins) {
    if (!pin.place) continue;
    const place = places.get(pin.place) || {name:pin.place, misses:0, plays:0, points:0};
    place.misses += pin.taps.filter(tap=>tap.points<=MISS).length;
    place.plays += pin.taps.length;
    place.points += pin.taps.reduce((sum,tap)=>sum+tap.points,0);
    places.set(pin.place,place);
  }
  const roughest = [...places.values()].filter(place=>place.misses)
    .sort((a,b)=>b.misses-a.misses || a.points/a.plays-b.points/b.plays || a.name.localeCompare(b.name));
  const cards = momentsList.map(({pin,moment},i)=>'<details class="moment" '+(i===0?'open':'')+'><summary><small>'+moment.type+' · '+date((Date.parse(pin.day)-firstDay)/dayMillis,true)+' · Round '+pin.number+'</small><h3>'+moment.line+'</h3><span>'+escapeText(pin.place || 'Unlabeled target')+'</span></summary><div class="receipts">'+pin.taps.map(tap=>'<div><span>'+escapeText(tap.player)+'</span><strong>'+tap.points+' / 100</strong><small>'+(Number.isFinite(tap.km)?tap.km.toLocaleString()+' km away':'')+'</small></div>').join('')+'</div></details>').join('');
  const detours = farthestPins(cutoff,today);
  panel.innerHTML=hero('Club moments','The group chat receipts','One pin, same puzzle. See who found it, who took a detour, and which places stumped the club.')+
    '<section class="row">'+select('momentPeriod','Period',[[7,'7 days'],[30,'30 days'],[N,'Season']],momentPeriod)+
    '<label>Show <select id="momentFilter">'+['All moments','Lone ranger','Wrong exit','Group detour'].map(type=>'<option '+(type===momentFilter?'selected':'')+'>'+type+'</option>').join('')+'</select></label><label><input id="spoilers" type="checkbox" '+(revealToday?'checked':'')+'> Reveal today’s locations</label></section>'+
    '<section id="roundAtlas"></section><div class="layout"><section><h2>Round callouts</h2><p class="strap">At least three friends played. A hit is 85+ points and a miss is 65 or below.</p>'+ (cards||'<div class="box">No qualifying callouts in this selection. Try a longer period or another category.</div>')+
    '</section><aside><h2>Most missed places</h2><p class="strap">Named targets played by at least two friends. Ranked by total misses, then lowest average.</p>'+
    (roughest.slice(0,5).map(place=>'<div class="noteline"><h3>'+escapeText(place.name)+'</h3></div><small>'+place.misses+' misses / '+place.plays+' taps · '+(place.points/place.plays).toFixed(1)+' avg.</small>').join('')||'<p>No misses in this period.</p>')+'</aside></div>'+detourBoard(detours);
  renderAtlas(allPins);
  panel.querySelectorAll('[data-globe-detour]').forEach(b=>b.onclick=()=>{
    const r=detours[Number(b.dataset.globeDetour)];
    replayCategory='rounds';replayKey=r.day+'/'+r.round.number;
    renderAtlas(allPins);
    document.querySelector('#roundAtlas').scrollIntoView({block:'start'});
    const btn=[...document.querySelectorAll('.pinControls button')].find(el=>el.textContent===r.player);
    if(btn){btn.click();btn.focus({preventScroll:true})}
  });
  panel.querySelectorAll('[data-copy-detour]').forEach(button=>{
    button.addEventListener('click',async()=>{
      const line = detourLine(detours[Number(button.dataset.copyDetour)]);
      try {
        await navigator.clipboard.writeText(line);
        button.textContent='Copied';
      } catch {
        window.prompt('Copy this round for the group chat',line);
      }
    });
  });
  choose('momentPeriod',v=>momentPeriod=v);
  listen('momentFilter','change',e=>{momentFilter=e.target.value;moments();document.querySelector('#momentFilter').focus()});
  listen('spoilers','change',e=>{revealToday=e.target.checked;moments();document.querySelector('#spoilers').focus()});
}

function farthestPins(cutoff, today) {
  const records = new Map();
  for (const game of data.scores) {
    if (game.date < cutoff || (!revealToday && game.date >= today)) continue;
    for (const round of game.rounds || []) {
      if (!Number.isFinite(round.km) || round.km <= 0) continue;
      const previous = records.get(game.player);
      if (!previous || round.km > previous.round.km)
        records.set(game.player, {player:game.player, day:game.date, round});
    }
  }
  return [...records.values()].sort((a,b)=>b.round.km-a.round.km);
}

function detourLine(record) {
  const {player, round, day} = record;
  const target = round.place ? 'The target was '+round.place+'. ' : '';
  const pin = round.pin ? ' The pin landed at '+Math.abs(round.pin[0]).toFixed(2)+'°'+(round.pin[0]<0?'S':'N')+', '+Math.abs(round.pin[1]).toFixed(2)+'°'+(round.pin[1]<0?'W':'E')+'.' : '';
  return target+player+' missed by '+round.km.toLocaleString('en-US')+' km.'+pin+' '+round.points+'/100 · '+day+' · Round '+round.number;
}

function detourBoard(records) {
  const cards = records.map((record,i)=>{
    const {player,round,day} = record;
    return '<details class="moment" '+(i===0?'open':'')+'><summary><b>'+escapeText(player)+'</b> · '+round.km.toLocaleString('en-US')+' km off</summary>'+
      '<p class="strap">'+escapeText(detourLine(record))+'</p><div class="row">'+'<button data-globe-detour="'+i+'">Replay on globe</button>'+
      '<button type="button" data-copy-detour="'+i+'">Copy for the group chat</button></div></details>';
  }).join('');
  return '<section><h2>Longest detours</h2><p class="strap">Each friend’s farthest recorded miss in this period.</p>'+
    (cards||'<p>No recorded miss distances for this period.</p>')+'</section>';
}
