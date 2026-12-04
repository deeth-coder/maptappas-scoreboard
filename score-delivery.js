const SCORE_DELIVERY_STORAGE_KEY = 'maptappas.score-deliveries.v1';
let sessionDeliveryLedger = {};

function dailyScoreAwards(played, settled) {
  const awards = new Map();
  if (!settled || played.length < 5) return awards;
  const sorted = played.slice().sort((a, b) => b.value - a.value);
  const median = values => {
    const ordered = values.slice().sort((a, b) => a - b);
    return (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2;
  };
  for (const [candidate, neighbor, label] of [
    [sorted[0], sorted[1], 'Precision'],
    [sorted.at(-1), sorted.at(-2), 'Wrong way']
  ]) {
    if (candidate.value === neighbor.value) continue;
    const peers = sorted.filter(player => player !== candidate).map(player => player.value);
    const baseline = median(peers);
    const spread = median(peers.map(score => Math.abs(score - baseline)));
    // Three robust standard deviations, with an absolute floor for tightly clustered scores.
    const threshold = Math.max(85, Math.ceil(3 * 1.4826 * spread));
    const gap = candidate.value - baseline;
    if (Math.abs(gap) >= threshold) {
      awards.set(candidate.p, {
        label,
        caption: Math.abs(gap) + ' ' + (gap > 0 ? 'above' : 'below') + ' peer median',
        reason: Math.abs(gap) + ' points ' + (gap > 0 ? 'above' : 'below') +
          ' the other players’ median of ' + baseline + '. This puzzle’s cutoff is ' + threshold + ' points.'
      });
    }
  }
  return awards;
}

function scoreNeedsDelivery(player, previous, awards) {
  const old = previous?.get(player.name);
  const score = typeof old === 'number' ? old : old?.score;
  const label = awards.get(player.p)?.label;
  return score !== player.value || Boolean(label && label !== old?.award);
}

function readScoreDeliveryLedger() {
  try {
    const raw = localStorage.getItem(SCORE_DELIVERY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : sessionDeliveryLedger;
  } catch {
    return sessionDeliveryLedger;
  }
}

function writeScoreDeliveryLedger(dayKey, scores) {
  const ledger = readScoreDeliveryLedger();
  ledger[dayKey] = {...ledger[dayKey], ...Object.fromEntries(scores)};
  const keep = Object.keys(ledger).sort().slice(-45);
  sessionDeliveryLedger = Object.fromEntries(keep.map(day => [day, ledger[day]]));
  try {
    localStorage.setItem(SCORE_DELIVERY_STORAGE_KEY, JSON.stringify(sessionDeliveryLedger));
  } catch {
    // A private browsing context can deny localStorage. The board still works for the session.
  }
}

// A small articulated 3D model, projected onto the row's canvas with directional lighting.
function drawMapGoblin(ctx, x, ground, stride, walking, placing, retreating) {
  const faces = [];
  const step = Math.sin(stride) * walking;
  const bob = Math.abs(step) * 2;
  const facing = retreating ? -1 : 1;
  const project = ([px, py, pz]) => [x + facing * (px + pz * .13), ground - py + pz * .18, pz + py * .18];

  function shape(cx, cy, cz, rx, ry, rz, color, tilt = 0) {
    const points = [];
    const bands = 6, sides = 10;
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    for (let band = 0; band <= bands; band++) {
      const lat = band * Math.PI / bands;
      points[band] = [];
      for (let side = 0; side < sides; side++) {
        const lon = side * 2 * Math.PI / sides;
        const dx = Math.cos(lon) * Math.sin(lat);
        const dy = Math.cos(lat);
        const dz = Math.sin(lon) * Math.sin(lat);
        points[band].push({
          normal: [dx, dy, dz],
          screen: project([cx + dx * rx * cos - dy * ry * sin, cy + bob + dx * rx * sin + dy * ry * cos, cz + dz * rz])
        });
      }
    }
    for (let band = 0; band < bands; band++) {
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        const corners = [points[band][side], points[band][next], points[band + 1][next], points[band + 1][side]];
        const mean = (key, i) => corners.reduce((sum, corner) => sum + corner[key][i], 0) / corners.length;
        if (mean('normal', 2) + mean('normal', 1) * .18 < -.1) continue;
        const light = .79 - .23 * mean('normal', 0) + .21 * mean('normal', 1) + .14 * mean('normal', 2);
        faces.push({
          corners,
          depth: mean('screen', 2),
          color: 'rgb(' + color.map(channel => Math.min(255, Math.round(channel * light))).join(',') + ')'
        });
      }
    }
  }

  const skin = [153, 194, 98], ear = [191, 206, 118];
  const coat = [55, 100, 82], boot = [94, 54, 35], leather = [156, 95, 50];
  const backFoot = -27 + step * 5;
  const frontFoot = -28 - step * 6;
  shape(backFoot, 7 + Math.max(0, step) * 4, -9, 11, 5, 7, boot);
  shape(-20 + step * 3, 14, -7, 9, 7, 7, coat, -.5);
  shape(-10, 23, 0, 25, 13, 14, coat, .18);
  shape(-14, 35, -4, 15, 11, 12, leather, .13);
  shape(-18, 41, 0, 15, 4, 5, [227, 203, 140], -.28);
  shape(frontFoot, 6 + Math.max(0, -step) * 4, 10, 12, 5, 7, boot);
  shape(-21 - step * 3, 12, 9, 11, 7, 7, coat, -.52);

  // The far arm holds the parcel. The near hand plants between steps and pushes on release.
  shape(17, 24, -8, 15, 5, 6, skin, -.22);
  shape(30, 20, -7, 8, 6, 6, skin);
  const nearHand = 12 + step * 6 + placing * 20;
  shape((nearHand + 4) / 2, 15 + placing * 4, 11, 11 + placing * 3, 5, 6, skin, -.45 + placing * .5);
  shape(nearHand + 2, 7 + Math.max(0, step) * 5 + placing * 11, 13, 8, 5, 6, skin);

  shape(-1, 40, -9, 13, 4.5, 5, ear, -.34);
  shape(10, 39, 0, 17, 14, 12, skin, -.13);
  shape(-3, 40, 10, 13, 4.5, 5, ear, -.36);
  shape(-3, 40, 13, 7.5, 2, 2, [178, 136, 83], -.36);
  shape(6, 49, 1, 15, 7, 11, [119, 70, 44], -.18);
  shape(13, 46, 9, 14, 2.5, 7, leather, -.16);
  shape(18, 39, 11, 5, 4, 3, [252, 226, 149]);
  shape(19.5, 38.6, 13.6, 2, 3, 1, [38, 43, 23]);
  shape(25, 34, 6, 7, 4.5, 5, skin, -.2);
  shape(21, 30, 9, 5, 1.5, 2, [66, 75, 38], .18);
  shape(23, 30.8, 11, 1.6, 2.5, 1.3, [244, 232, 180]);

  ctx.fillStyle = '#173b3230';
  ctx.beginPath();
  ctx.ellipse(x - 6 * facing, ground + 4, 34, 5, 0, 0, 2 * Math.PI);
  ctx.fill();

  faces.sort((a, b) => a.depth - b.depth);
  for (const face of faces) {
    ctx.beginPath();
    face.corners.forEach(({screen: [px, py]}, i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = face.color;
    ctx.lineWidth = .6;
    ctx.fill();
    ctx.stroke();
  }
}

function playScoreDelivery(panel, played, previous, awards, onDelivered = () => {}) {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const noop = () => {};
  const changed = played.filter(player => scoreNeedsDelivery(player, previous, awards));
  const priorScore = name => {
    const entry = previous?.get(name);
    return typeof entry === 'number' ? entry : entry?.score;
  };
  const rowFor = player => panel.querySelector('.scoreline[data-player="' + player.p + '"]');
  if (!played.length || reduceMotion.matches || typeof Element.prototype.animate !== 'function') {
    changed.forEach(player => {
      const row = rowFor(player);
      delete row.dataset.pending;
      row.querySelector('.score-award')?.removeAttribute('hidden');
      onDelivered(player);
    });
    return noop;
  }

  if (!changed.length) return noop;
  const [leader, runnerUp] = played;
  const oldLeader = Math.max(-Infinity, ...played.map(player => priorScore(player.name) ?? -Infinity));
  const takesLead = Boolean(previous && runnerUp && leader.value > runnerUp.value && changed.includes(leader)
    && previous.has(runnerUp.name) && priorScore(leader.name) !== oldLeader);
  const goblin = takesLead ? leader : changed.find(player => awards.get(player.p)?.label === 'Precision');
  const list = panel.querySelector('.score-list');
  const rows = Array.from(list.querySelectorAll('.scoreline'));
  const live = panel.querySelector('#revealStatus');
  const deliveries = [];
  let frame, start;
  const clamp = value => Math.min(1, Math.max(0, value));
  const ease = value => value * value * (3 - 2 * value);
  const animations = [];
  const displayed = new Map(played.map(player => [rowFor(player), player.value]));

  function orderRows(animated) {
    const positions = animated ? rows.map(row => row.getBoundingClientRect().top) : [];
    animations.splice(0).forEach(animation => animation.cancel());
    const focused = document.activeElement;
    const ordered = rows.slice().sort((a, b) =>
      (displayed.get(b) ?? -1) - (displayed.get(a) ?? -1) || Number(a.dataset.player) - Number(b.dataset.player));
    ordered.forEach((row, index) => {
      const value = displayed.get(row);
      const rank = value == null ? '' : String(ordered.findIndex(other => displayed.get(other) === value) + 1);
      row.dataset.rank = rank;
      row.querySelector('.rank').textContent = rank || '–';
      if (list.children[index] !== row) list.insertBefore(row, list.children[index]);
    });
    if (rows.includes(focused) && document.activeElement !== focused) focused.focus({preventScroll: true});
    if (!animated) return;
    const shifts = rows.map((row, i) => positions[i] - row.getBoundingClientRect().top);
    rows.forEach((row, i) => {
      if (shifts[i]) animations.push(row.animate(
        [{transform: 'translateY(' + shifts[i] + 'px)'}, {transform: 'translateY(0)'}],
        {duration: 700, easing: 'cubic-bezier(.2,.72,.3,1)'}));
    });
  }

  function deliver(player, bird, promote, offset) {
    const row = rowFor(player);
    const score = row.querySelector('.score-value');
    const banner = player === leader ? panel.querySelector('.daily') : null;
    const bannerScore = banner?.querySelector('.bigscore b');
    const bannerTitle = banner?.querySelector('h1');
    const bannerStory = banner?.querySelector('p');
    const finalTitle = bannerTitle?.textContent, finalStory = bannerStory?.textContent;
    const before = priorScore(player.name);
    const stage = document.createElement('span');
    stage.className = 'score-delivery';
    stage.style.visibility = 'hidden';
    stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = (bird ? '<span class="delivery-pigeon">🕊️</span>' : '<canvas></canvas>')
      + '<span class="delivery-parcel"></span>';
    const parcel = stage.querySelector('.delivery-parcel');
    parcel.textContent = player.value;
    const canvas = stage.querySelector('canvas'), ctx = canvas?.getContext('2d');
    if (!bird && !ctx) {
      delete row.dataset.pending;
      row.querySelector('.score-award')?.removeAttribute('hidden');
      onDelivered(player);
      return;
    }
    const birdIcon = stage.querySelector('.delivery-pigeon');
    let landed = false;

    displayed.set(row, before);
    row.dataset.incoming = '';
    score.textContent = before ?? '—';
    if (bannerScore) bannerScore.textContent = before ?? '—';
    if (promote) {
      bannerTitle.textContent = 'Score incoming';
      bannerStory.textContent = row.querySelector('.score-player b').textContent + '’s score is on its way.';
    }
    list.append(stage);

    function land(animated) {
      if (landed) return;
      landed = true;
      delete row.dataset.incoming;
      delete row.dataset.pending;
      row.querySelector('.score-award')?.removeAttribute('hidden');
      score.textContent = player.value;
      displayed.set(row, player.value);
      orderRows(animated);
      if (bannerScore) bannerScore.textContent = player.value;
      if (promote) {
        bannerTitle.textContent = finalTitle;
        bannerStory.textContent = finalStory;
      }
      if (animated) {
        row.classList.add('score-stamped');
        live.textContent = player.name + ' scored ' + player.value + (promote ? ' and takes first place.' : '.');
        onDelivered(player);
      }
    }

    const travelTime = bird ? 2300 : player === goblin ? 5050 : 1900;
    const dropTime = bird ? 360 : 670;
    const departTime = bird ? 400 : 950;
    deliveries.push({
      land,
      stage,
      draw(elapsed) {
        const time = elapsed - offset;
        if (time < 0) return true;
        const touchDown = travelTime + dropTime;
        if (time >= touchDown) land(true);
        if (time >= touchDown + departTime) {
          stage.remove();
          return false;
        }
        const activeRow = promote && !landed ? list.firstElementChild : row;
        const dest = activeRow.querySelector('.score-value');
        const width = list.clientWidth, height = activeRow.offsetHeight;
        const target = dest.offsetLeft + dest.offsetWidth / 2;
        const middle = dest.offsetTop + dest.offsetHeight / 2;
        stage.style.top = activeRow.offsetTop + 'px';
        stage.style.height = height + 'px';
        stage.style.visibility = 'visible';
        const travel = ease(clamp(time / travelTime));
        const placing = ease(clamp((time - travelTime) / dropTime));
        const leaving = ease(clamp((time - touchDown) / departTime));
        const approach = bird ? target : target - 64;
        const origin = bird ? width + 60 : -70;
        const turn = width * .52;
        const birdX = travel < .5
          ? origin + (turn - origin) * travel * 2
          : turn + (approach - turn) * (travel - .5) * 2;
        const x = leaving
          ? approach + leaving * (bird ? width + 40 - approach : -60 - approach)
          : bird ? birdX : origin + (approach - origin) * travel;
        const parcelX = x + (bird ? 12 * (1 - placing) : 45 + placing * 19);
        const parcelY = middle - (bird ? 20 * (1 - placing) : 5 * (1 - placing));
        parcel.style.transform = 'translate(' + parcelX + 'px,' + parcelY + 'px) translate(-50%,-50%) scale(' + (1 - placing * .27) + ')';
        parcel.style.opacity = landed ? '0' : '1';
        if (bird) {
          birdIcon.style.transform = 'translate(' + (x - 15) + 'px,' + (middle - 30 + Math.sin(time / 155) * 5) + 'px) scaleX(' + (travel < .5 ? 1 : -1) + ')';
        } else {
          const ratio = Math.min(2, devicePixelRatio || 1);
          const pixels = Math.round(width * ratio), lines = Math.round(height * ratio);
          if (canvas.width !== pixels || canvas.height !== lines) {
            canvas.width = pixels;
            canvas.height = lines;
          }
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          ctx.clearRect(0, 0, width, height);
          const walking = leaving ? Math.min(1, leaving * 6) : 1 - placing;
          drawMapGoblin(ctx, x, middle + 26, time / 117, walking, placing, leaving > .06);
        }
        return true;
      }
    });
  }

  if (goblin) deliver(goblin, false, takesLead, 650);
  changed.filter(player => player !== goblin).forEach((player, index) => {
    deliver(player, awards.get(player.p)?.label === 'Wrong way', false, 650 + index * 900 + (takesLead ? 5720 : 0));
  });
  orderRows(false);
  let active = deliveries;
  function tick(now) {
    start ??= now;
    active = active.filter(delivery => delivery.draw(now - start));
    if (active.length) frame = requestAnimationFrame(tick);
    else reduceMotion.removeEventListener('change', settleWithoutMotion);
  }
  function stop() {
    cancelAnimationFrame(frame);
    reduceMotion.removeEventListener('change', settleWithoutMotion);
    deliveries.forEach(({land, stage}) => {land(false);stage.remove()});
    animations.forEach(animation => animation.cancel());
  }
  function settleWithoutMotion() {
    stop();
    changed.forEach(onDelivered);
  }
  if (active.length) {
    frame = requestAnimationFrame(tick);
    reduceMotion.addEventListener('change', settleWithoutMotion);
  }
  return stop;
}
