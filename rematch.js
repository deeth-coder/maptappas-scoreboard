// Links carry the archive key and first pins so the round travels with the group chat.
const rematchStorage='maptappas-rematch-v1';
function storageGet(key){try{return localStorage.getItem(key)}catch{return null}}
function storageSet(key,value){try{localStorage.setItem(key,value);return true}catch{return false}}
let rematchCache={};
function rematch(){
  const query=new URLSearchParams(location.search), today=clubToday();
  const dateKey=query.get('rematchDay')||today;
  const validDay=/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(Date.parse(dateKey)) && dateKey<=today;
  panel.innerHTML=hero('Club challenge','Group rematch','One archived target. One new pin per friend. Closest pin wins.')+'<section id="rematchBoard"></section>';
  const host=document.querySelector('#rematchBoard');
  const pins=roundPins().filter(p=>p.day<dateKey && p.place && p.target && p.taps.filter(t=>t.km>=500).length>=2);
  if(!pins.length || !validDay){host.textContent='No eligible rematch for this date.';return}
  const key=p=>p.day+'/'+p.number, coverage=Math.max(...pins.map(p=>p.taps.length));
  const pool=pins.filter(p=>p.taps.length===coverage).sort((a,b)=>key(a).localeCompare(key(b)));
  const sharedKey=query.get('round'), p=sharedKey?pins.find(p=>key(p)===sharedKey):pool[Math.floor(Date.parse(dateKey)/86400000)%pool.length];
  if(!p){host.textContent='This archived round is unavailable.';return}
  const localKey=rematchStorage+'/'+dateKey+'/'+key(p), eligible=data.players;
  function decode(raw){
    try{
      const values=JSON.parse(raw||'{}'), entries={};
      for(const name of eligible){
        const point=values?.[name];
        if(Array.isArray(point)&&point.length===2&&point.every(Number.isFinite)&&Math.abs(point[0])<=180&&Math.abs(point[1])<=90)entries[name]=point;
      }
      return entries;
    }catch{return {}}
  }
  let entries={...decode(query.get('pins')),...decode(storageGet(localKey)),...rematchCache[localKey]};
  function save(){rematchCache[localKey]=entries;storageSet(localKey,JSON.stringify(entries))}
  save();
  function shareUrl(){
    const url=new URL(location.href);
    url.search='';url.searchParams.set('rematchDay',dateKey);url.searchParams.set('round',key(p));url.searchParams.set('pins',JSON.stringify(entries));url.hash='rematch';return url.href;
  }
  function draw(){
    panel.querySelector('.atlasStage')?.remove();
    const results=Object.entries(entries).map(([name,pin])=>{
      const km=Math.round(earthKm*d3.geoDistance(pin,geoPoint(p.target)));
      const baseline=p.taps.find(t=>t.player===name)?.km;
      return {name,km,gain:Number.isFinite(baseline)?baseline-km:null};
    }).sort((a,b)=>a.km-b.km||a.name.localeCompare(b.name));
    const rows=results.map(r=>'<tr><td>'+(results.findIndex(x=>x.km===r.km)+1)+'</td><th scope="row">'+escapeText(r.name)+'</th><td>'+r.km.toLocaleString()+'</td><td>'+(r.gain===null?'—':(r.gain>0?'+':'')+r.gain.toLocaleString())+'</td></tr>').join('');
    host.innerHTML='<small>'+dateKey+' · Replay of '+p.day+' · Round '+p.number+'</small><h2>'+escapeText(p.place)+'</h2><p>Use the latest rematch link from the group chat. Add your pin, then pass the updated standings along.</p>'+
    (rows?'<table class="records"><caption>Rematch standings in this link and on this device</caption><thead><tr><th>Rank</th><th>Player</th><th>Miss (km)</th><th>Gain (km)</th></tr></thead><tbody>'+rows+'</tbody></table><button id="shareRound">Copy standings link</button>':'<p>First pin takes the lead.</p>');
    if(rows)listen('shareRound','click',async()=>{try{await navigator.clipboard.writeText(shareUrl());document.querySelector('#shareRound').textContent='Link copied'}catch{window.prompt('Copy standings link',shareUrl())}});
    const available=eligible.filter(n=>!Object.hasOwn(entries,n));
    const known=storageGet(rematchStorage+'/name');
    if(!available.length)return;
    if(known && Object.hasOwn(entries,known)){
      host.insertAdjacentHTML('beforeend','<p>Your pin is saved as '+escapeText(known)+'.</p><button id="another">Another player on this device</button>');
      listen('another','click',()=>{document.querySelector('#another').remove();guess()});
    }else guess();
    function guess(){pinGame({place:p.place,day:p.day},null,async pin=>{
      const area=panel.querySelector('.flightPanel') || panel.querySelector('#gradePin').parentElement;
      const picked=available.includes(known)?available.indexOf(known):-1;
      area.insertAdjacentHTML('beforeend','<form id="saveRematch"><label>Save this pin as <select required><option value="">Choose your nickname</option>'+available.map((n,i)=>'<option value="'+i+'" '+(i===picked?'selected':'')+'>'+escapeText(n)+'</option>').join('')+'</select></label> <button>Save pin</button> <button type="button">Adjust pin</button></form>');
      const form=document.querySelector('#saveRematch');
      form.querySelector('select').focus();
      return new Promise(resolve=>{
        form.onsubmit=e=>{
          e.preventDefault();const name=available[Number(form.querySelector('select').value)];
          entries={...entries,...decode(storageGet(localKey))};
          if(!Object.hasOwn(entries,name))entries[name]=pin.map(v=>Number(v.toFixed(4)));
          save();storageSet(rematchStorage+'/name',name);history.replaceState(null,'',shareUrl());draw();resolve(true);
        };
        form.querySelector('[type=button]').onclick=()=>{form.remove();resolve(false)};
      });
    })}
  }
  draw();
}
