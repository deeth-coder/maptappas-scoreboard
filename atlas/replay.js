// The score snapshot stores [latitude, longitude]. D3 expects [longitude, latitude].
const geoPoint = ([lat, lon]) => [lon, lat];
const earthKm = 6371.0088;
const replayColors = ['#f3b276','#7dd6e6','#eeb4d6','#a8acff','#ffda78','#bde792','#ff9f99'];
let replayCategory = 'together';
let replayKey = '';
let stopFlight = () => {};

function makeReplays(pins) {
  const lists = {together:[], fast:[], rounds:[]};
  let timed = 0;
  for (const pin of pins) {
    const name = pin.place || 'Unnamed target';
    const id = pin.day+'/'+pin.number;
    const base = {id,pin,name};
    lists.rounds.push({...base, key:id, caption:name, featured:pin.taps});
    for (const [i,a] of pin.taps.entries()) {
      if (Number.isFinite(a.ms)) {
        timed++;
        if (a.km >= 5000) lists.fast.push({...base,key:id+'/'+a.player,caption:a.player+' · '+(a.ms/1000).toFixed(1)+'s',featured:[a],time:a.ms});
      }
      if (!a.pin || !(a.km >= 2000)) continue;
      for (const b of pin.taps.slice(i+1)) {
        if (!b.pin || !(b.km >= 2000)) continue;
        const distance = earthKm*d3.geoDistance(geoPoint(a.pin),geoPoint(b.pin));
        if (distance <= 250) lists.together.push({...base,key:id+'/'+a.player+'/'+b.player,caption:a.player+' + '+b.player,featured:[a,b],distance});
      }
    }
  }
  lists.together.sort((a,b)=>a.distance-b.distance);
  lists.fast.sort((a,b)=>a.time-b.time);
  lists.rounds.sort((a,b)=>b.pin.day.localeCompare(a.pin.day)||a.pin.number-b.pin.number);
  return {lists,timed};
}

function renderAtlas(pins) {
  stopFlight();
  const host=document.getElementById('roundAtlas');
  const {lists,timed}=makeReplays(pins);
  const categories={together:'They went together',fast:'Confidently incorrect',rounds:'All rounds'};
  function show(){
    stopFlight();
    const list=lists[replayCategory];
    const index=Math.max(0,list.findIndex(r=>r.key===replayKey));
    const record=list[index];
    replayKey=record?.key||'';
    const rules={
      together:'Pins within 250 km of each other, with both friends at least 2,000 km off. Closest pair first.',
      fast:'Recorded guesses at least 5,000 km off, fastest first. '+timed+' timed guesses in this period.',
      rounds:'Explore the club’s recorded guesses for each round, newest first.'
    };
    host.innerHTML='<div class="atlasTop"><h2>Globe replay</h2><div class="atlasTabs">'+Object.entries(categories).map(([key,text])=>'<button data-category="'+key+'" aria-pressed="'+(key===replayCategory)+'">'+text+'</button>').join('')+'</div></div><p class="strap">'+rules[replayCategory]+'</p>';
    host.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{replayCategory=b.dataset.category;replayKey='';show();host.querySelector('[data-category="'+replayCategory+'"]').focus()});
    if(!record){host.insertAdjacentHTML('beforeend','<p class="box">No qualifying rounds in this period. Try the full season or explore All rounds.</p>');return}
    const {pin,featured}=record;
    const title=replayCategory==='together'?featured.map(t=>t.player).join(' and ')+' went together.':replayCategory==='fast'?featured[0].player+' locked it in.':record.name;
    const punch=replayCategory==='together'?'Their pins landed '+(record.distance<1?'less than 1 km':Math.round(record.distance).toLocaleString()+' km')+' apart.':replayCategory==='fast'?(record.time/1000).toFixed(1)+' seconds to guess. '+featured[0].km.toLocaleString()+' km off.':'Select a player to fly to their guess.';
    host.insertAdjacentHTML('beforeend','<label class="atlasSelect">Replay <select id="replayChoice">'+list.map((r,i)=>'<option value="'+i+'" '+(i===index?'selected':'')+'>'+escapeText(r.pin.day+' · R'+r.pin.number+' · '+r.caption+(replayCategory==='rounds'?'':' · '+r.name))+'</option>').join('')+'</select></label><div class="atlasStage"><div><canvas tabindex="0" aria-label="Draggable globe. Use arrow keys to rotate, or use the pin buttons."></canvas><small>Drag to rotate · Arrow keys to turn</small><div class="atlasZoom"><button aria-label="Zoom out">−</button><button aria-label="Zoom in">+</button></div></div><div class="flightPanel"><small>'+pin.day+' · Round '+pin.number+'</small><h3>'+escapeText(title)+'</h3><p>'+escapeText(punch)+'</p><p>Target · <b>'+escapeText(record.name)+'</b></p><div class="pinControls"></div><p class="atlasStatus" aria-live="polite"></p></div></div>');
    host.querySelector('#replayChoice').onchange=e=>{replayKey=list[Number(e.target.value)].key;show();host.querySelector('#replayChoice').focus()};
    mountGlobe(host,record);
  }
  show();
}

function mountGlobe(host,record) {
  const canvas=host.querySelector('canvas'), ctx=canvas.getContext('2d');
  const taps=record.pin.taps.filter(t=>t.pin);
  const target=record.pin.target && geoPoint(record.pin.target);
  const featured=record.featured.filter(t=>t.pin);
  const initial=featured[0]||taps[0];
  let center=initial?geoPoint(initial.pin):target||[0,0];
  let active=initial, frame=0, zoom=1;
  const controls=host.querySelector('.pinControls'),status=host.querySelector('.atlasStatus');
  const color=t=>replayColors[Math.max(0,data.players.indexOf(t.player))%replayColors.length];
  const grid=d3.geoGraticule().step([30,30])();
  const projection=d3.geoOrthographic().clipAngle(90);
  const path=d3.geoPath(projection,ctx);
  function shape(obj,fill,stroke,width=1){
    ctx.beginPath();path(obj);
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
  }
  function marker(coords,fill,radius,diamond=false){
    if(d3.geoDistance(center,coords)>Math.PI/2)return;
    const [x,y]=projection(coords);
    ctx.save();ctx.translate(x,y);ctx.beginPath();
    if(diamond){ctx.rotate(Math.PI/4);ctx.rect(-radius*.75,-radius*.75,radius*1.5,radius*1.5)}
    else ctx.arc(0,0,radius,0,Math.PI*2);
    ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle='#132d32';ctx.lineWidth=1.8;ctx.stroke();ctx.restore();
  }
  function draw(){
    const width=canvas.clientWidth||320,height=canvas.clientHeight||320,ratio=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)}
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
    projection.translate([width/2,height/2]).scale(Math.min(width,height)*.46*zoom).rotate([-center[0],-center[1]]);
    shape({type:'Sphere'},'#18454d','#78a29c');shape(atlasLand,'#6b9788','#b1c4a6',.6);shape(grid,null,'#b4d6cb40',.65);
    if(target&&active)shape({type:'LineString',coordinates:[geoPoint(active.pin),target]},null,color(active),2.5);
    for(const tap of taps)marker(geoPoint(tap.pin),color(tap),tap===active?7:4.5);
    if(target)marker(target,'#fff4c9',6,true);
  }
  const [outButton,inButton]=host.querySelectorAll('.atlasZoom button');
  function setZoom(value){zoom=Math.max(1,Math.min(128,value));outButton.disabled=zoom===1;inButton.disabled=zoom===128;draw()}
  outButton.disabled=true;
  outButton.onclick=()=>setZoom(zoom/2);
  inButton.onclick=()=>setZoom(zoom*2);
  function cancel(){cancelAnimationFrame(frame)}
  function fly(end){
    cancel();const interpolate=d3.geoInterpolate(center,end),start=performance.now();
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){center=end;draw();return}
    function step(now){
      if(!canvas.isConnected)return;
      const t=Math.min(1,(now-start)/900);center=interpolate(t*t*(3-2*t));draw();
      if(t<1)frame=requestAnimationFrame(step);
    }
    frame=requestAnimationFrame(step);
  }
  function addButton(text,style,handler){
    const button=document.createElement('button');button.textContent=text;button.style.setProperty('--pin-color',style);button.onclick=handler;controls.append(button);
  }
  function describe(t){return t.player+' · '+t.points+'/100'+(Number.isFinite(t.km)?' · '+t.km.toLocaleString()+' km off':'')}
  for(const t of taps)addButton(t.player,color(t),()=>{active=t;status.textContent=describe(t);fly(geoPoint(t.pin))});
  if(target)addButton('Fly to target','#fff4c9',()=>{status.textContent='Target · '+record.name;fly(target)});
  status.textContent=featured.map(describe).join(' / ') || (target?'Target · '+record.name:'Coordinates unavailable for this round.');
  let pointer=null;
  canvas.onpointerdown=e=>{cancel();canvas.setPointerCapture(e.pointerId);pointer=[e.clientX,e.clientY]};
  canvas.onpointermove=e=>{if(!pointer)return;center=[center[0]-(e.clientX-pointer[0])*.45/zoom,Math.max(-90,Math.min(90,center[1]+(e.clientY-pointer[1])*.45/zoom))];pointer=[e.clientX,e.clientY];draw()};
  canvas.onlostpointercapture=()=>pointer=null;
  canvas.onkeydown=e=>{const move={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,12],ArrowDown:[0,-12]}[e.key];if(move){e.preventDefault();fly([center[0]+move[0],Math.max(-90,Math.min(90,center[1]+move[1]))])}};
  const resize=new ResizeObserver(draw);resize.observe(canvas);stopFlight=()=>{cancel();resize.disconnect()};draw();
}
