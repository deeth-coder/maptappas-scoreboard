// Unweighted round points make the first and last pins comparable.
const HIT = 85;
const MISS = 65;
let momentFilter = 'All moments';
let momentPeriod = N;
let revealToday = false;

function sharedPins() {
  const byPuzzle = new Map();
  for (const game of data.scores) {
    for (const round of game.rounds || []) {
      const key = game.date + '/' + round.number;
      if (!byPuzzle.has(key)) byPuzzle.set(key, {day: game.date, number: round.number, names: new Set(), taps: []});
      const pin = byPuzzle.get(key);
      if (round.place) pin.names.add(round.place);
      pin.taps.push({player: game.player, points: round.points, km: round.km});
    }
  }
  return [...byPuzzle.values()].filter(pin => pin.taps.length >= 2 && pin.names.size <= 1).map(pin => ({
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
  const pins = sharedPins().filter(pin => pin.day >= cutoff && (revealToday || pin.day < today));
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
  panel.innerHTML=hero('Club moments','The group chat receipts','One pin, same puzzle. See who found it, who took a detour, and which places stumped the club.')+
    '<section class="row">'+select('momentPeriod','Period',[[7,'7 days'],[30,'30 days'],[N,'Season']],momentPeriod)+
    '<label>Show <select id="momentFilter">'+['All moments','Lone ranger','Wrong exit','Group detour'].map(type=>'<option '+(type===momentFilter?'selected':'')+'>'+type+'</option>').join('')+'</select></label><label><input id="spoilers" type="checkbox" '+(revealToday?'checked':'')+'> Reveal today’s locations</label></section>'+
    '<div class="layout"><section><h2>Round callouts</h2><p class="strap">At least three friends played. A hit is 85+ points and a miss is 65 or below.</p>'+ (cards||'<div class="box">No qualifying callouts in this selection. Try a longer period or another category.</div>')+
    '</section><aside><h2>Most missed places</h2><p class="strap">Named targets played by at least two friends. Ranked by total misses, then lowest average.</p>'+
    (roughest.slice(0,5).map(place=>'<div class="noteline"><h3>'+escapeText(place.name)+'</h3></div><small>'+place.misses+' misses / '+place.plays+' taps · '+(place.points/place.plays).toFixed(1)+' avg.</small>').join('')||'<p>No misses in this period.</p>')+'</aside></div>';
  choose('momentPeriod',v=>momentPeriod=v);
  listen('momentFilter','change',e=>{momentFilter=e.target.value;moments();document.querySelector('#momentFilter').focus()});
  listen('spoilers','change',e=>{revealToday=e.target.checked;moments();document.querySelector('#spoilers').focus()});
}
