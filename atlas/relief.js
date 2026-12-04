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
