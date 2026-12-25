// Draws the show. Everything on screen is a function of time, so playback, video export and still frames all match.
export const SIZE = 1080;
const INK = '#20160f',
  TEAL = '#0c4a50',
  DEEP = '#08343a',
  RED = '#e0342a',
  MILK = '#fff6df',
  GOLD = '#ffc52e';
const A = { x: 292, y: 442, r: 232 },
  B = { x: 788, y: 442, r: 232 },
  BOWL = { x: 540, y: 850, w: 440, h: 150 };

/** Square source image + mouth [x, y, width] in 0..1 -> parts that can be animated. */
export function makePuppet(img, mouth) {
  const S = 512,
    base = document.createElement('canvas');
  base.width = base.height = S;
  base.getContext('2d').drawImage(img, 0, 0, S, S);
  const [mx, my, mw] = mouth.map((v) => v * S),
    w = mw * 1.15,
    h = mw * 1.25,
    jaw = document.createElement('canvas');
  jaw.width = Math.ceil(w * 1.6);
  jaw.height = Math.ceil(h);
  const g = jaw.getContext('2d'),
    ox = mx - jaw.width / 2;
  g.save();
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(jaw.width / 2, mw * 0.16, jaw.width, 0);
  g.lineTo(jaw.width, h);
  g.lineTo(0, h);
  g.closePath();
  g.clip();
  g.drawImage(base, -ox, -my);
  g.restore();
  g.globalCompositeOperation = 'destination-in';
  g.translate(jaw.width / 2, 0);
  g.scale(jaw.width / 2, h);
  const f = g.createRadialGradient(0, 0, 0.45, 0, 0, 1);
  f.addColorStop(0, '#000');
  f.addColorStop(1, 'transparent');
  g.fillStyle = f;
  g.fillRect(-1, 0, 2, 1);
  return { base, jaw, mx: mx / S, my: my / S, mw: mw / S, S };
}

function opening(events, who, t) {
  for (const e of events)
    if (e.who === who && t >= e.t && t < e.t + e.dur) {
      const u = t - e.t,
        left = e.dur - u;
      return (
        Math.min(1, u / 0.05, left / 0.07) *
        (0.78 + 0.22 * Math.cos(u * 34)) *
        (0.75 + 0.25 * Math.min(1, e.dur))
      );
    }
  return 0;
}

function pet(c, spot, p, open, t, tilt) {
  c.save();
  c.translate(spot.x, spot.y - open * 12);
  c.rotate(tilt + open * Math.sin(t * 9) * 0.02);
  const r = spot.r;
  c.beginPath();
  c.arc(0, 0, r + 14, 0, 7);
  c.fillStyle = MILK;
  c.fill();
  c.beginPath();
  c.arc(0, 0, r, 0, 7);
  c.clip();
  const k = (2 * r) / p.S;
  c.translate(-r, -r);
  c.scale(k, k);
  c.drawImage(p.base, 0, 0);
  if (open > 0.02) {
    const x = p.mx * p.S,
      y = p.my * p.S,
      w = p.mw * p.S,
      d = open * w * 0.55;
    c.fillStyle = '#2a0d0d';
    c.beginPath();
    c.ellipse(x, y + d * 0.55, w * 0.44, d * 0.72, 0, 0, 7);
    c.fill();
    c.fillStyle = '#d9626b';
    c.beginPath();
    c.ellipse(x, y + d * 0.98, w * 0.27, d * 0.34, 0, 0, 7);
    c.fill();
    c.drawImage(p.jaw, x - p.jaw.width / 2, y + d);
  }
  c.restore();
}

function label(c, text, x, y, size, color, max, align = 'center') {
  let s = size;
  c.textAlign = align;
  c.textBaseline = 'middle';
  do {
    c.font = `${s}px Bowlby, sans-serif`;
    s -= 2;
  } while (s > 14 && c.measureText(text).width > max);
  c.fillStyle = color;
  c.fillText(text, x, y);
}
const rnd = (n) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};
function kibble(c, x, y, n, s = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(rnd(n) * 6);
  c.fillStyle = ['#b5651d', '#8f4a16', '#cf8a3a'][n % 3];
  const q = 13 * s;
  c.beginPath();
  if (n % 2) c.arc(0, 0, q, 0, 7);
  else
    for (let i = 0; i < 4; i++)
      c.arc(Math.cos(i * 1.57) * q * 0.65, Math.sin(i * 1.57) * q * 0.65, q * 0.62, 0, 7);
  c.fill();
  c.restore();
}

/** show: { plan, a:{name,puppet}, b:{name,puppet}, song, stopAt }  t: seconds (negative = before the show) */
export function draw(c, show, t) {
  const S = SIZE,
    ev = show.plan?.events || [];
  c.fillStyle = TEAL;
  c.fillRect(0, 0, S, S);
  c.fillStyle = DEEP;
  for (let i = 0; i < 9; i++) c.fillRect(i * 120 + 60, 0, 60, S);
  for (const s of [A, B]) {
    const g = c.createRadialGradient(s.x, s.y, 80, s.x, s.y, 420);
    g.addColorStop(0, 'rgba(255,214,92,.55)');
    g.addColorStop(1, 'rgba(255,214,92,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  }
  c.fillStyle = '#0a2b30';
  c.fillRect(0, 900, S, 180);
  c.fillStyle = RED;
  for (let i = 0; i < 9; i++) {
    c.beginPath();
    c.arc(60 + i * 120, 0, 74, 0, 7);
    c.fill();
  }
  c.fillRect(0, 0, S, 18);
  label(c, show.song.title, 540, 138, 58, GOLD, 960);
  const oa = opening(ev, 'A', t),
    ob = opening(ev, 'B', t);
  pet(c, A, show.a.puppet, oa, t, -0.03);
  pet(c, B, show.b.puppet, ob, t, 0.03);
  for (const [s, p, on] of [
    [A, show.a, oa],
    [B, show.b, ob],
  ]) {
    const w = 300;
    c.fillStyle = on ? GOLD : MILK;
    c.beginPath();
    c.roundRect(s.x - w / 2, s.y + 206, w, 62, 31);
    c.fill();
    label(c, p.name, s.x, s.y + 239, 34, INK, w - 40);
  }
  // supper: one piece of kibble per sung note
  const total = ev.length || 1,
    landed = [];
  let flying = [];
  ev.forEach((e, i) => {
    const u = (t - e.t) / 0.62;
    if (u >= 1) landed.push(i);
    else if (u > 0) flying.push([i, u, e.who === 'A' ? A : B, e.who === 'A' ? show.a.puppet : show.b.puppet]);
  });
  const full = landed.length / total;
  c.fillStyle = '#7d1712';
  c.beginPath();
  c.ellipse(BOWL.x, BOWL.y - 58, BOWL.w / 2 - 14, 36, 0, 0, 7);
  c.fill();
  const shown = Math.ceil(full * 64);
  for (let i = 0; i < shown; i++) {
    const a = rnd(i + 3) * 6.283,
      q = Math.sqrt(rnd(i + 40)),
      lift = (i / 64) * 58 * (1 - q * 0.75);
    kibble(
      c,
      BOWL.x + Math.cos(a) * q * (BOWL.w / 2 - 50),
      BOWL.y - 54 + Math.sin(a) * q * 20 - lift,
      i,
      1.25,
    );
  }
  for (const [i, u, s, p] of flying) {
    const x0 = s.x + (p.mx - 0.5) * 2 * s.r,
      y0 = s.y + (p.my - 0.5) * 2 * s.r + 20,
      x1 = BOWL.x + (rnd(i) - 0.5) * 180,
      y1 = BOWL.y - 70,
      v = 1 - u;
    kibble(c, x0 * v + x1 * u, y0 * v + y1 * u - Math.sin(Math.PI * u) * 90, i, 1.5);
  }
  c.fillStyle = RED;
  c.beginPath();
  c.moveTo(BOWL.x - BOWL.w / 2, BOWL.y - 58);
  c.quadraticCurveTo(BOWL.x, BOWL.y + 14, BOWL.x + BOWL.w / 2, BOWL.y - 58);
  c.lineTo(BOWL.x + BOWL.w / 2 + 46, BOWL.y + 78);
  c.quadraticCurveTo(BOWL.x, BOWL.y + 128, BOWL.x - BOWL.w / 2 - 46, BOWL.y + 78);
  c.closePath();
  c.fill();
  label(c, show.b.name, BOWL.x, BOWL.y + 48, 62, MILK, 400);
  label(c, show.footer || '', 540, 1018, 27, MILK, 980);
  return full;
}

/** A drawn face for pets without a photo. */
export function drawnFace(species) {
  const v = document.createElement('canvas');
  v.width = v.height = 512;
  const c = v.getContext('2d'),
    cat = species !== 'dog',
    fur = cat ? '#f0a23b' : '#b98052',
    dark = cat ? '#c97718' : '#6f4526';
  c.fillStyle = '#9ad0c8';
  c.fillRect(0, 0, 512, 512);
  c.fillStyle = fur;
  if (cat)
    for (const d of [-1, 1]) {
      c.beginPath();
      c.moveTo(256 + d * 170, 60);
      c.lineTo(256 + d * 185, 260);
      c.lineTo(256 + d * 50, 150);
      c.fill();
    }
  c.beginPath();
  c.ellipse(256, 280, 185, 170, 0, 0, 7);
  c.fill();
  if (!cat) {
    c.fillStyle = dark;
    for (const d of [-1, 1]) {
      c.beginPath();
      c.ellipse(256 + d * 180, 250, 48, 120, d * -0.25, 0, 7);
      c.fill();
    }
  } else {
    c.fillStyle = dark;
    for (const d of [-30, 0, 30]) c.fillRect(256 + d - 6, 112, 12, 52);
  }
  c.fillStyle = MILK;
  c.beginPath();
  c.ellipse(256, 350, 100, 82, 0, 0, 7);
  c.fill();
  c.fillStyle = INK;
  for (const d of [-1, 1]) {
    c.beginPath();
    c.ellipse(256 + d * 78, 248, 20, 26, 0, 0, 7);
    c.fill();
  }
  c.beginPath();
  c.ellipse(256, 312, cat ? 18 : 32, cat ? 12 : 22, 0, 0, 7);
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(206, 362);
  c.quadraticCurveTo(231, 384, 256, 362);
  c.quadraticCurveTo(281, 384, 306, 362);
  c.stroke();
  return { canvas: v, mouth: [0.5, 0.72, 0.21] };
}
