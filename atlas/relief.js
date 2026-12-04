// NASA GIBS geographic tiling uses 288 degrees per level-zero tile.
const reliefTiles = new Map();
const reliefSource = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/BlueMarble_ShadedRelief_Bathymetry/default/500m/';
function terrainTile(level, row, col) {
  const key = level + '/' + row + '/' + col;
  let tile = reliefTiles.get(key);
  if (tile && (!tile.failed || Date.now() - tile.failed < 60000)) return tile;
  const image = new Image();
  image.crossOrigin = 'anonymous';
  tile = {ready: new Promise(resolve => {
    image.onload = () => {
      try {
        const buffer = document.createElement('canvas');
        buffer.width = buffer.height = 512;
        const ctx = buffer.getContext('2d');
        ctx.drawImage(image, 0, 0);
        tile.pixels = new Uint32Array(ctx.getImageData(0, 0, 512, 512).data.buffer);
      } catch { tile.failed = Date.now(); }
      resolve();
    };
    image.onerror = () => {tile.failed = Date.now(); resolve();};
  })};
  reliefTiles.set(key, tile);
  if (reliefTiles.size > 48) {
    for (const [old, entry] of reliefTiles) {
      if (!old.startsWith('0/') && (entry.pixels || entry.failed)) { reliefTiles.delete(old); break; }
    }
  }
  image.src = level ? reliefSource + key + '.jpeg' : 'atlas/earth-' + col + '.jpg';
  return tile;
}

function reliefPainter() {
  const buffer = document.createElement('canvas'), ctx = buffer.getContext('2d');
  let timer, revision = 0, disposed = false;
  return {
    stop() {disposed = true; clearTimeout(timer);},
    paint(target, width, height, radius, center, redraw) {
      const version = ++revision;
      clearTimeout(timer);
      const shrink = Math.min(1, 520 / Math.max(width, height));
      const w = Math.round(width * shrink), h = Math.round(height * shrink);
      if (!w || !h) return false;
      buffer.width = w; buffer.height = h;
      const frame = ctx.createImageData(w, h), rgba = new Uint32Array(frame.data.buffer);
      const r = radius * shrink, rad = Math.PI / 180;
      const phi = center[1] * rad, s = Math.sin(phi), c = Math.cos(phi);
      const level = Math.max(0, Math.min(7, Math.ceil(Math.log2(r * rad * 288 / 512))));
      const scale = 2 ** level, stride = Math.ceil(360 / 288 * scale);
      const base = [terrainTile(0, 0, 0), terrainTile(0, 0, 1)];
      const visible = new Map(), missing = new Set();
      for (let y = 0; y < h; y++) {
        const north = (h / 2 - y - .5) / r;
        for (let x = 0; x < w; x++) {
          const east = (x + .5 - w / 2) / r, depth2 = 1 - east*east - north*north;
          if (depth2 < 0) continue;
          const depth = Math.sqrt(depth2);
          const lon = ((center[0] + Math.atan2(east, depth*c - north*s)/rad + 180) % 360 + 360) % 360;
          const lat = 90 - Math.asin(Math.min(1, Math.max(-1, north*c + depth*s)))/rad;
          const u = lon / 288, v = lat / 288;
          let pixels = base[Math.floor(u)].pixels, a = u, b = v;
          if (level) {
            const col = Math.floor(u*scale), row = Math.floor(v*scale), id = row*stride+col;
            if (!visible.has(id)) visible.set(id, reliefTiles.get(level+'/'+row+'/'+col)?.pixels);
            const detail = visible.get(id);
            if (detail) {pixels=detail; a*=scale; b*=scale;} else missing.add(id);
          }
          if (pixels) rgba[y*w+x] = pixels[((Math.floor(b*512)&511)*512)+(Math.floor(a*512)&511)];
        }
      }
      const pendingBase = base.filter(t=>!t.pixels && !t.failed);
      timer = setTimeout(async () => {
        const pending = [...pendingBase];
        for (const id of missing) {
          const tile = terrainTile(level, Math.floor(id/stride), id%stride);
          if (!tile.failed) pending.push(tile);
        }
        if (!pending.length) return;
        await Promise.all(pending.map(t=>t.ready));
        if (!disposed && version === revision) redraw();
      }, 110);
      ctx.putImageData(frame, 0, 0);
      target.drawImage(buffer, 0, 0, width, height);
      return base.every(t=>t.pixels);
    }
  };
}

// A single gesture can move from drag to pinch and back without becoming a tap.
function globeGestures(element, camera, update, onTap, interrupt=()=>{}) {
  const pointers=new Map();
  let tapOrigin=null, frame=0, pending=null;
  function flush(){
    cancelAnimationFrame(frame);frame=0;
    if(pending && element.isConnected)update(pending);
    pending=null;
  }
  function move(dx,dy,factor,focus){
    const state=pending||camera(), rect=element.getBoundingClientRect();
    const radius=Math.min(rect.width,rect.height)*.46;
    if(!radius)return;
    const zoom=Math.max(1,Math.min(256,state.zoom*factor));
    const degrees=180/Math.PI/(radius*state.zoom);
    const offset=1-state.zoom/zoom;
    const lat=Math.max(-90,Math.min(90,state.center[1]+(dy-(focus[1]-rect.top-rect.height/2)*offset)*degrees));
    const lon=state.center[0]+(-dx+(focus[0]-rect.left-rect.width/2)*offset)*degrees/Math.max(.15,Math.cos(state.center[1]*Math.PI/180));
    pending={zoom,center:[((lon+180)%360+360)%360-180,lat]};
    if(!frame)frame=requestAnimationFrame(flush);
  }
  function geometry(){
    const [a,b]=pointers.values();
    if(!b)return {point:a,span:0};
    return {point:[(a[0]+b[0])/2,(a[1]+b[1])/2],span:Math.hypot(a[0]-b[0],a[1]-b[1])};
  }
  element.onpointerdown=e=>{
    if(e.button!==0 || pointers.size>=2)return;
    interrupt();element.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    tapOrigin=pointers.size===1?[e.clientX,e.clientY]:null;
  };
  element.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return;
    if(tapOrigin && Math.hypot(e.clientX-tapOrigin[0],e.clientY-tapOrigin[1])<5)return;
    tapOrigin=null;
    const before=geometry();
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    const after=geometry();
    move(after.point[0]-before.point[0],after.point[1]-before.point[1],before.span>1 && after.span>1?after.span/before.span:1,after.point);
  };
  element.onpointerup=e=>{
    if(!pointers.has(e.pointerId))return;
    flush();const tap=tapOrigin && Math.hypot(e.clientX-tapOrigin[0],e.clientY-tapOrigin[1])<5;
    pointers.delete(e.pointerId);tapOrigin=null;
    if(tap && onTap)onTap(e);
  };
  element.onlostpointercapture=element.onpointercancel=e=>{if(pointers.delete(e.pointerId))tapOrigin=null};
  element.addEventListener('wheel',e=>{
    e.preventDefault();interrupt();
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?element.clientHeight:1);
    move(0,0,Math.exp(Math.max(-1,Math.min(1,-pixels*.003))),[e.clientX,e.clientY]);
  },{passive:false});
}
