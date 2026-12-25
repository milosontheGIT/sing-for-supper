import { run } from './engine.js';
import { SONGS } from './songs.js';
import { RANGE, RATE, chooseKey } from './mix.js';
import { loadBand } from './band.js';
import { draw, makePuppet, drawnFace } from './stage.js';
import { admit, emptyChoir, RULES } from './choir.js';
import { CARE_PER_DAY, FEES, GIFTS, split, daysText, rm, parseAmount, MIN_GIFT, MAX_GIFT } from './money.js';
import { encodeCard, decodeCard } from './share.js';
import { bytes, json, within } from './load.js';
const $ = (id) => document.getElementById(id),
  esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const url = (p) => new URL('../' + p, import.meta.url).href,
  query = new URLSearchParams(location.search);
const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('sfs.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('sfs.' + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};
if (query.has('embed')) document.body.classList.add('embed');

const PETS = [
  {
    id: 'kopi',
    name: 'Kopi',
    species: 'cat',
    mouth: [0.5, 0.805, 0.182],
    bio: 'Four years old. Black cats like Kopi are easy to miss in a dark kennel.',
  },
  {
    id: 'satay',
    name: 'Satay',
    species: 'dog',
    mouth: [0.54, 0.708, 0.224],
    bio: 'Two years old. Howls along to every motorbike.',
  },
  {
    id: 'teh',
    name: 'Teh',
    species: 'cat',
    mouth: [0.521, 0.641, 0.176],
    bio: 'Five months old. Found behind a tea stall.',
  },
  {
    id: 'bintik',
    name: 'Bintik',
    species: 'dog',
    mouth: [0.521, 0.898, 0.219],
    bio: 'Eleven years old and blind in one eye. Has a lot to say about dinner.',
  },
  {
    id: 'roti',
    name: 'Roti',
    species: 'cat',
    mouth: [0.497, 0.762, 0.175],
    bio: 'Three years old. Has opinions and shares them.',
  },
  {
    id: 'kaya',
    name: 'Kaya',
    species: 'dog',
    mouth: [0.533, 0.796, 0.175],
    bio: 'One year old. Small dog, very high notes.',
  },
];
const SAMPLES = {
  biscuit: { name: 'Biscuit', species: 'cat', mouth: [0.347, 0.787, 0.153] },
  pepper: { name: 'Pepper', species: 'dog', mouth: [0.5, 0.84, 0.22] },
};

const me = {
  name: 'Biscuit',
  species: 'cat',
  img: null,
  mouth: [0.5, 0.7, 0.2],
  voice: null,
  result: null,
  puppet: null,
};
let partner = PETS[0],
  song = SONGS[0],
  mix = null,
  unlocked = false,
  actx = null,
  playing = null,
  job = 0;
const image = (src) =>
  within(
    20000,
    'The photo',
    new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error('The photo was blocked'));
      i.src = src;
    }),
  );
const why = (e) =>
  `<br><small>What went wrong: ${esc(String(e?.message || e).replace(/^(Error: )+/, ''))}.</small>`;
const audioContext = () => (actx ||= new (window.AudioContext || window.webkitAudioContext)());

async function decode(blob) {
  const buf = await audioContext().decodeAudioData(await blob.arrayBuffer()),
    n = Math.min(buf.length, buf.sampleRate * 20),
    x = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels;
  }
  return { audio: x, rate: buf.sampleRate };
}

/* ---------- singer ---------- */
const DESCRIBE = {
  pet: (r) => {
    const v = r.voice,
      kind = r.species === 'dog' ? 'dog' : 'cat';
    return v.role === 'lead'
      ? `<b>That's ${RANGE(v.hz) === 'alto' ? 'an' : 'a'} ${RANGE(v.hz)}.</b> We heard a ${kind} holding a note at ${Math.round(v.hz)} Hz.`
      : `<b>We have a rhythm section.</b> We heard a ${kind} with no clear pitch, so they'll ${kind === 'dog' ? 'bark' : 'chirp'} the tune in time.`;
  },
  human: (r) =>
    `<b>That sounded like a person.</b> ${r.voice ? 'You can still use it, or record again closer to your pet.' : 'Try again closer to your pet.'}`,
  unsure: (r) =>
    `<b>We're not sure that was a cat or dog.</b> ${r.voice ? "If it was, carry on. We'll sing with it." : 'Try again closer to your pet.'}`,
  silent: () => "<b>We couldn't hear anything.</b> Move closer and try again. A toy or a treat often helps.",
};
let ear = 0,
  hearing = false; // picking a song or partner meanwhile must not cancel the listening
async function hear(source, keepName) {
  const id = ++ear;
  hearing = true;
  job++;
  stop();
  $('verdict').innerHTML = 'Listening…';
  setBusy(true);
  try {
    const r = await run('listen', source);
    if (id !== ear) return;
    hearing = false;
    $('verdict').innerHTML = DESCRIBE[r.verdict](r);
    if (!r.voice) return remix();
    me.voice = r.voice;
    me.result = r;
    me.species = r.species;
    if (!me.img || me.drawn) useDrawn();
    if (!keepName && !me.named) setName(r.species === 'dog' ? 'My dog' : 'My cat');
    unlocked = false;
    await remix();
  } catch (e) {
    if (id !== ear) return;
    // The check may be missing, but the song only needs the sound itself.
    const voice = await run('voice', source).catch(() => null);
    if (id !== ear) return;
    hearing = false;
    if (voice) {
      Object.assign(me, { voice, result: null });
      if (!me.img || me.drawn) useDrawn();
      if (!keepName && !me.named) setName('My pet');
      unlocked = false;
      $('verdict').innerHTML =
        "<b>The cat and dog check didn't load.</b> You can still sing, but Choir Night needs it." + why(e);
    } else $('verdict').innerHTML = "<b>That didn't load.</b> Check your connection and try again." + why(e);
    await remix();
  }
}
const setName = (n) => {
  me.name = n;
  $('name').value = n;
};
function useDrawn() {
  const d = drawnFace(me.species);
  me.img = d.canvas;
  me.drawn = true;
  me.mouth = d.mouth;
  me.zoom = 1;
  me.src = d.canvas;
  $('zoom').value = 100;
  $('mouthSize').value = me.mouth[2] * 100;
  face();
}
/** Square crop of the chosen photo, centred on `at`. */
function crop(src, zoom, at) {
  const v = document.createElement('canvas');
  v.width = v.height = 512;
  const w = src.naturalWidth || src.width,
    h = src.naturalHeight || src.height,
    q = Math.min(w, h) / zoom,
    x = Math.max(0, Math.min(w - q, at[0] * w - q / 2)),
    y = Math.max(0, Math.min(h - q, at[1] * h - q / 2));
  v.getContext('2d').drawImage(src, x, y, q, q, 0, 0, 512, 512);
  return { canvas: v, x: x / w, y: y / h, qw: q / w, qh: q / h };
}
function face() {
  me.puppet = makePuppet(me.img, me.mouth);
  const c = $('face').getContext('2d'),
    S = 380;
  c.drawImage(me.img, 0, 0, S, S);
  const [x, y, w] = me.mouth;
  c.lineWidth = 5;
  c.strokeStyle = '#20160f';
  c.beginPath();
  c.ellipse(x * S, y * S, (w * S) / 2, (w * S) / 5, 0, 0, 7);
  c.stroke();
  c.lineWidth = 2.5;
  c.strokeStyle = '#ffc52e';
  c.stroke();
  paint();
}
let picking;
async function loadSample(k) {
  const s = SAMPLES[k];
  const id = ear,
    pick = (picking = {}),
    wav = bytes(url(`samples/${k}.bin`));
  Object.assign(me, { species: s.species, named: false, own: false });
  setName(s.name);
  if (!me.img) useDrawn(); // so there is a singer on stage while the photo loads
  image(url(`img/${k}.jpg`))
    .then((img) => {
      if (pick !== picking || me.own) return;
      Object.assign(me, { img, src: img, drawn: false, mouth: [...s.mouth], zoom: 1 });
      $('zoom').value = 100;
      $('mouthSize').value = s.mouth[2] * 100;
      face();
    })
    .catch(() => pick === picking && !me.own && useDrawn());
  const sound = wavData(await wav);
  if (id === ear && pick === picking) await hear(sound, true);
}
function wavData(buf) {
  const d = new Int16Array(buf, 44, (buf.byteLength - 44) >> 1);
  return { audio: Float32Array.from(d, (v) => v / 32768), rate: 32000 };
}

let recorder = null;
async function record() {
  if (recorder) return recorder.stop();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch {
    $('verdict').innerHTML =
      "<b>The microphone is off.</b> Allow it in your browser's settings, or choose a video instead.";
    return;
  }
  stop();
  const parts = [],
    r = (recorder = new MediaRecorder(stream));
  let left = 8;
  r.ondataavailable = (e) => parts.push(e.data);
  const tick = () => {
    $('rec').textContent = `Stop (${left}s)`;
    if (left-- <= 0 && r.state === 'recording') r.stop();
  };
  tick();
  const timer = setInterval(tick, 1000);
  $('verdict').innerHTML = 'Recording. Get close, and wait for the noise.';
  r.onstop = async () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    recorder = null;
    $('rec').textContent = 'Record again';
    await own(new Blob(parts, { type: r.mimeType }));
  };
  r.start();
}
async function own(blob) {
  let d;
  try {
    d = await decode(blob);
  } catch {
    $('verdict').innerHTML = "<b>We can't open that file.</b> Try an MP4, MOV, MP3, M4A or WAV.";
    return;
  }
  if (!me.own) {
    me.own = true;
    me.named = false;
    me.img = null;
  }
  await hear(d);
}
$('rec').onclick = record;
$('file').onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) own(f);
};
for (const [b, i] of [
  ['fileBtn', 'file'],
  ['photoBtn', 'photo'],
])
  $(b).onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      $(i).click();
    }
  };
document.querySelectorAll('[data-sample]').forEach(
  (b) =>
    (b.onclick = () => {
      job++;
      loadSample(b.dataset.sample).catch(
        (e) =>
          ($('verdict').innerHTML = "<b>That didn't load.</b> Check your connection and try again." + why(e)),
      );
    }),
);
$('name').oninput = (e) => {
  me.name = e.target.value.trim() || 'My pet';
  me.named = true;
  paint();
};
$('photo').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const u = URL.createObjectURL(f);
  try {
    const src = await image(u);
    Object.assign(me, { src, drawn: false, own: true, zoom: 1, at: [0.5, 0.5], mouth: [0.5, 0.62, 0.18] });
    $('zoom').value = 100;
    $('mouthSize').value = 18;
    me.img = crop(src, 1, me.at).canvas;
    $('mouthHelp').textContent = 'Now tap their mouth in the picture.';
    face();
  } catch {
    $('mouthHelp').textContent = "We can't open that picture. Try a JPG or PNG.";
  } finally {
    URL.revokeObjectURL(u);
  }
};
const tapMouth = (canvas, pet, redraw) =>
  (canvas.onpointerdown = (e) => {
    if (!pet().img) return;
    const move = (v) => {
      const r = canvas.getBoundingClientRect();
      pet().mouth[0] = Math.max(0.05, Math.min(0.95, (v.clientX - r.left) / r.width));
      pet().mouth[1] = Math.max(0.05, Math.min(0.95, (v.clientY - r.top) / r.height));
      redraw();
    };
    move(e);
    canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = move;
    canvas.onpointerup = canvas.onpointercancel = () => (canvas.onpointermove = null);
  });
tapMouth($('face'), () => me, face);
$('mouthSize').oninput = (e) => {
  me.mouth[2] = e.target.value / 100;
  face();
};
$('zoom').oninput = (e) => {
  // zoom towards the mouth, and keep the mouth marker on it
  const z = e.target.value / 100,
    now = crop(me.src, me.zoom || 1, me.at || [0.5, 0.5]),
    at = [now.x + me.mouth[0] * now.qw, now.y + me.mouth[1] * now.qh];
  const next = crop(me.src, z, at);
  me.at = [next.x + next.qw / 2, next.y + next.qh / 2];
  me.mouth = [
    (at[0] - next.x) / next.qw,
    (at[1] - next.y) / next.qh,
    Math.min(0.45, (me.mouth[2] * z) / (me.zoom || 1)),
  ];
  me.zoom = z;
  me.img = next.canvas;
  $('mouthSize').value = me.mouth[2] * 100;
  face();
};

/* ---------- partner and song ---------- */
async function ready(p) {
  if (p.voice) return p;
  if (!p.loading)
    p.loading = (async () => {
      const drawn = drawnFace(p.species);
      p.puppet ||= makePuppet(drawn.canvas, drawn.mouth);
      image(p.photo || url(`img/${p.id}.jpg`))
        .then((img) => {
          p.puppet = makePuppet(img, p.mouth);
          paint();
        })
        .catch(() => {});
      const wav = p.pcm ? null : await bytes(url(`samples/${p.id}.bin`));
      p.voice = await run(
        'voice',
        p.pcm ? { audio: Float32Array.from(p.pcm, (v) => v / 32768), rate: p.rate } : wavData(wav),
      );
      return p;
    })().catch((e) => {
      p.loading = null;
      throw e;
    });
  return p.loading;
}
function partners() {
  $('partners').innerHTML = PETS.map(
    (p) =>
      `<button data-p="${esc(p.id)}" aria-pressed="${p === partner}"><img src="${p.photo || url(`img/${p.id}.jpg`)}" alt="" loading="lazy">${esc(p.name)}<small>${p.species === 'dog' ? 'Dog' : 'Cat'}</small></button>`,
  ).join('');
  $('partnerNote').textContent = `${partner.bio} ${rm(CARE_PER_DAY[partner.species])} pays for one day.`;
}
function songs() {
  $('songs').innerHTML = SONGS.map(
    (s) =>
      `<button data-s="${s.id}" aria-pressed="${s === song}">${s.title}<small>${s.when}</small></button>`,
  ).join('');
}
$('partners').onclick = (e) => {
  const b = e.target.closest('[data-p]');
  if (b) {
    partner = PETS.find((p) => p.id === b.dataset.p);
    unlocked = false;
    partners();
    $('partners').querySelector('[aria-pressed=true]').focus();
    remix();
  }
};
$('songs').onclick = (e) => {
  const b = e.target.closest('[data-s]');
  if (b) {
    song = SONGS.find((s) => s.id === b.dataset.s);
    unlocked = false;
    songs();
    $('songs').querySelector('[aria-pressed=true]').focus();
    remix();
  }
};

/* ---------- show ---------- */
const stage = $('stage').getContext('2d'),
  key = () => [partner.id, song.id].join('|');
const club = () => store.get('club', false);
const open = () => unlocked || club();
const footer = (t) =>
  !mix
    ? ''
    : open()
      ? t >= mix.plan.seconds - 0.9
        ? `${partner.name}'s bowl is full. Thank you!`
        : `Singing for ${partner.name}'s supper`
      : t >= mix.plan.taster
        ? `Unlock the song to fill ${partner.name}'s bowl`
        : `Singing for ${partner.name}'s supper`;
function paint(t = playing ? now() : -1) {
  if (!me.puppet || !partner.puppet) return;
  draw(
    stage,
    {
      plan: mix?.plan,
      song,
      a: { name: me.name, puppet: me.puppet },
      b: { name: partner.name, puppet: partner.puppet },
      footer: footer(t),
    },
    t,
  );
}
function setBusy(b) {
  $('play').disabled = b || !mix;
  $('unlock').disabled = b || !mix;
  if (b) $('play').textContent = 'Tuning up…';
  else buttons();
}
function buttons() {
  $('play').textContent = playing ? 'Stop' : open() ? 'Play the song' : 'Play half free';
  $('unlock').hidden = open();
  $('shareRow').hidden = !open();
}
async function remix() {
  const id = ++job;
  stop();
  mix = null;
  setBusy(true);
  $('showNote').textContent = '';
  try {
    const p = partner,
      s = song;
    await ready(p);
    if (id !== job) return;
    paint(-1);
    if (!me.voice || hearing) return; // hear() mixes again when it is done
    let alone; // without the band, the pets can still sing
    const band = await loadBand(s, chooseKey(s, me.voice, p.voice).key).catch((e) => void (alone = e)),
      m = await run('render', { song: s, a: me.voice, b: p.voice, band });
    if (id !== job) return;
    mix = m;
    $('songNote').textContent =
      `${Math.round(m.plan.seconds)} seconds, in the key that suits both voices best.`;
    $('showNote').textContent = open()
      ? ''
      : `First ${Math.round(m.plan.taster)} of ${Math.round(m.plan.seconds)} seconds are free.`;
    if (alone) $('showNote').innerHTML += ` The band didn't load, so the pets sing alone.${why(alone)}`;
    setBusy(false);
    paint(-1);
  } catch (e) {
    if (id === job) {
      $('showNote').innerHTML = "The song didn't load. Check your connection, then pick it again." + why(e);
      $('play').textContent = 'Not ready';
    }
  }
}
const now = () => playing.ctx.currentTime - playing.t0;
function buffer(ctx, upTo) {
  const n = Math.min(mix.left.length, Math.round(upTo * RATE)),
    b = ctx.createBuffer(2, n, RATE);
  for (const [c, x] of [
    [0, mix.left],
    [1, mix.right],
  ]) {
    const d = b.getChannelData(c);
    d.set(x.subarray(0, n));
    for (let i = 1; i <= 1600 && i <= n; i++) d[n - i] *= i / 1600;
  }
  return b;
}
/** Firefox waits forever, without an error, when it can't reach the speakers. */
const wake = (ctx) =>
  Promise.race([
    ctx.resume().then(
      () => true,
      () => false,
    ),
    new Promise((done) => setTimeout(() => done(false), 3000)),
  ]);
async function play(record) {
  if (playing) return stop();
  if (!mix) return;
  const ctx = audioContext(),
    m = mix;
  if (!(await wake(ctx))) {
    actx = null; // start afresh on the next press
    ctx.close().catch(() => {});
    $('showNote').textContent =
      "Your browser isn't playing sound. Check your speakers or headphones, then restart the browser and try again.";
    return null;
  }
  if (playing || mix !== m) return false; // pressed twice, or another song was picked meanwhile
  const end = open() ? mix.plan.seconds : mix.plan.taster,
    src = ctx.createBufferSource();
  src.buffer = buffer(ctx, end);
  src.connect(ctx.destination);
  if (record) src.connect(record);
  playing = { ctx, src, t0: ctx.currentTime + 0.12, end };
  src.start(playing.t0);
  buttons();
  return new Promise((done) => {
    playing.done = done;
    const mine = playing;
    (function frame() {
      if (playing !== mine) return;
      const t = now();
      if (t >= end + (record ? 1 : 0.1)) {
        const free = !open();
        stop(end);
        if (free)
          $('showNote').textContent =
            `${partner.name}'s bowl is half full. Unlock the song to hear the rest.`;
        return;
      }
      paint(t);
      requestAnimationFrame(frame);
    })();
  });
}
function stop(at) {
  if (!playing) return;
  const p = playing;
  playing = null;
  try {
    p.src.stop();
  } catch {
    /* already over */
  }
  if (at !== undefined)
    draw(
      stage,
      {
        plan: mix.plan,
        song,
        a: { name: me.name, puppet: me.puppet },
        b: { name: partner.name, puppet: partner.puppet },
        footer: footer(at),
      },
      at,
    );
  buttons();
  p.done?.(at !== undefined);
}
$('play').onclick = () => play();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});

/* ---------- gift ---------- */
const pay = { amount: 15, method: 'wallet', kind: 'once' },
  payAmount = () => (pay.kind === 'club' ? 15 : pay.amount);
const sums = () => {
  const s = payAmount() ? split(payAmount(), pay.method) : { amount: 0, fee: 0, arrives: 0 };
  return `<tr><td>Your gift</td><td>${rm(s.amount)}</td></tr><tr><td>Payment fee</td><td>${rm(s.fee)}</td></tr><tr><td>Reaches ${esc(partner.name)}'s rescuer</td><td>${rm(Math.max(0, s.arrives))}</td></tr>`;
};
const giveLabel = () =>
  payAmount() ? `Give ${rm(payAmount())}${pay.kind === 'club' ? ' a month' : ''}` : 'Give';
function payForm(err = '') {
  const what =
    pay.kind === 'club'
      ? 'RM15 a month opens every song, with a new one each month.'
      : `This unlocks ${song.title} for you to keep and share.`;
  $('payBody').innerHTML =
    `<h2 id="payTitle">Fill ${esc(partner.name)}'s bowl</h2><p>${what}</p><form id="payForm" novalidate>
  <div class="pick two">${[
    ['once', 'One gift', 'This song'],
    ['club', 'Supper Club', 'RM15 a month'],
  ]
    .map(
      ([v, a, b]) =>
        `<label><input type="radio" name="kind" value="${v}" ${pay.kind === v ? 'checked' : ''}><span>${a}<small>${b}</small></span></label>`,
    )
    .join('')}</div>
  ${pay.kind === 'once' ? `<div class="pick">${GIFTS.map((g) => `<label><input type="radio" name="gift" value="${g}" ${pay.amount === g && !pay.other ? 'checked' : ''}><span>${rm(g)}<small>${daysText(g, partner.species)} of care</small></span></label>`).join('')}</div><label class="field">Or another amount in ringgit<input type="text" inputmode="decimal" id="other" value="${esc(pay.other || '')}" placeholder="25"></label>` : ''}
  <label class="field">Pay with<select id="method">${Object.entries(FEES)
    .map(([k, f]) => `<option value="${k}" ${pay.method === k ? 'selected' : ''}>${f.label}</option>`)
    .join('')}</select></label>
  <table class="sum" id="sum">${sums()}</table>
  <p role="alert" ${err ? 'class="test"' : ''}>${err}</p><button class="btn" style="width:100%">${giveLabel()}</button><p class="note">Demo checkout. No card details are asked for and no money is taken.</p></form>`;
  const f = $('payForm');
  f.onchange = (e) => {
    const n = e.target.name || e.target.id;
    if (n === 'kind') pay.kind = e.target.value;
    if (n === 'gift') {
      pay.amount = +e.target.value;
      pay.other = '';
    }
    if (n === 'method') pay.method = e.target.value;
    if (n === 'other') return;
    const focus = e.target.value,
      name = e.target.name;
    payForm();
    (name ? f.ownerDocument.querySelector(`[name=${name}][value="${focus}"]`) : $(n))?.focus();
  };
  if ($('other'))
    $('other').oninput = (e) => {
      pay.other = e.target.value.trim();
      pay.amount = pay.other ? parseAmount(pay.other) : 15;
      f.querySelectorAll('[name=gift]').forEach((r) => (r.checked = !pay.other && +r.value === pay.amount));
      $('sum').innerHTML = sums();
      f.querySelector('.btn').textContent = giveLabel();
    };
  f.onsubmit = (e) => {
    e.preventDefault();
    if (!payAmount()) {
      payForm(`Enter an amount from ${rm(MIN_GIFT)} to ${rm(MAX_GIFT)}.`);
      $('other').focus();
      return;
    }
    give();
  };
}
function give() {
  const amount = payAmount(),
    s = split(amount, pay.method),
    gift = {
      id: Date.now().toString(36),
      at: new Date().toISOString(),
      pet: partner.name,
      petId: partner.id,
      kind: pay.kind,
      method: FEES[pay.method].label,
      song: song.title,
      ...s,
    };
  const saved = store.set('gifts', [...store.get('gifts', []), gift]);
  if (pay.kind === 'club') store.set('club', true);
  unlocked = true;
  buttons();
  $('showNote').textContent = '';
  paint(-1);
  ledger();
  $('payBody').innerHTML =
    `<h2 id="payTitle">Supper is served</h2><p>${rm(s.arrives)} of your ${rm(s.amount)} goes to ${esc(partner.name)}. Your gift is worth ${daysText(s.amount, partner.species)} of care${pay.kind === 'club' ? ' every month' : ''}.</p><p class="note">Demo receipt ${gift.id}. No money was taken.${saved ? '' : ' Your browser is blocking storage, so this will not be remembered.'}</p><button class="btn" style="width:100%" id="hear">Hear the full song</button>`;
  $('hear').onclick = () => {
    $('pay').close();
    $('stage').scrollIntoView({ block: 'center' });
    play();
  };
  $('hear').focus();
}
$('unlock').onclick = () => {
  stop();
  payForm();
  $('pay').showModal();
};
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));

/* ---------- share ---------- */
$('video').onclick = async () => {
  if (!window.MediaRecorder || !$('stage').captureStream) {
    $('showNote').textContent = "This browser can't make videos. Copy a share link instead.";
    return;
  }
  stop();
  const type = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ].find((t) => MediaRecorder.isTypeSupported(t));
  const out = audioContext().createMediaStreamDestination(),
    stream = new MediaStream([
      ...$('stage').captureStream(30).getVideoTracks(),
      ...out.stream.getAudioTracks(),
    ]),
    parts = [],
    r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2.5e6 });
  r.ondataavailable = (e) => parts.push(e.data);
  const over = new Promise((k) => (r.onstop = k));
  paint(-1);
  r.start();
  $('video').disabled = true;
  $('showNote').textContent = 'Filming while it plays. Keep this page open.';
  const whole = await play(out);
  r.stop();
  await over;
  $('video').disabled = false;
  if (!whole) {
    if (whole === null) return;
    $('showNote').textContent = 'Stopped, so the video was not saved.';
    return;
  }
  const ext = type.includes('mp4') ? 'mp4' : 'webm',
    f = new File(
      [new Blob(parts, { type })],
      `${me.name} and ${partner.name}.${ext}`.replace(/[\\/:*?"<>|]/g, ''),
      { type: type.split(';')[0] },
    );
  download(f, f.name);
  $('showNote').textContent = 'Saved. Send it to someone with a pet.';
};
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
$('link').onclick = async () => {
  if (partner.pcm) {
    $('showNote').textContent =
      'Links work for the shelter pets listed online. For a pet you added here, save the video.';
    return;
  }
  const t = document.createElement('canvas');
  t.width = t.height = 128;
  t.getContext('2d').drawImage(me.img, 0, 0, 128, 128);
  const jpg = await new Promise((k) => t.toBlob(k, 'image/jpeg', 0.6));
  const link =
    location.href.split('#')[0] +
    '#' +
    encodeCard({
      name: me.name,
      species: me.species,
      partner: partner.id,
      song: song.id,
      full: true,
      voice: me.voice,
      photo: new Uint8Array(await jpg.arrayBuffer()),
      mouth: me.mouth,
    });
  try {
    await navigator.clipboard.writeText(link);
    $('showNote').textContent = 'Link copied. It holds the whole song, so it is a long one.';
  } catch {
    $('payBody').innerHTML =
      `<h2 id="payTitle">Your share link</h2><label class="field">Copy this<input type="text" readonly value="${esc(link)}"></label>`;
    $('pay').showModal();
    $('payBody').querySelector('input').select();
  }
};
async function openCard(d) {
  ear++;
  const id = ++job,
    img = d.photo
      ? await image(URL.createObjectURL(new Blob([d.photo], { type: 'image/jpeg' }))).catch(() => null)
      : null;
  if (id !== job) return false;
  partner = PETS.find((p) => p.id === d.partner) || PETS[0];
  song = SONGS.find((s) => s.id === d.song) || SONGS[0];
  partners();
  songs();
  me.species = d.species;
  if (img) Object.assign(me, { img, src: img, drawn: false, mouth: d.mouth, zoom: 1 });
  else useDrawn();
  setName(d.name);
  face();
  const voice = await run('voice', { audio: d.audio, rate: d.rate });
  if (!voice || id !== job) return false;
  me.voice = voice;
  me.result = null;
  unlocked = d.full;
  $('headline').textContent = `${d.name} sang for ${partner.name}'s supper.`;
  $('lede').textContent = `Press play. Then record your own pet and sing the next one.`;
  $('verdict').textContent = `This is ${d.name}'s voice. Record your pet to take over.`;
  await remix();
  return true;
}

/* ---------- choir ---------- */
const DAY = () => new Date().toISOString().slice(0, 10),
  START = 200;
const device =
  store.get('device', null) ||
  (() => {
    const d = Math.random().toString(36).slice(2);
    store.set('device', d);
    return d;
  })();
let choir = store.get('choir', emptyChoir());
function showChoir() {
  const raised = START + choir.paid;
  $('meter').style.width = Math.max(2, (100 * raised) / RULES.cap) + '%';
  $('choirTotal').innerHTML =
    `<b>${rm(raised)}</b> of ${rm(RULES.cap)} from ${100 + choir.voices.length} voices`;
  $('voices').innerHTML = choir.voices.map((v) => `<li>${esc(v.name)}</li>`).join('');
}
const SAY = {
  paid: (n) => `${n} is in the choir. The sponsor adds RM2.`,
  cap: (n) => `${n} is in the choir. Tonight's sponsor money has all been given out.`,
  human: () => 'That sounded like a person, so the sponsor cannot pay for it. Record your pet again.',
  unsure: () =>
    "We're not sure that was a cat or dog, so the sponsor cannot pay for it. Try a clearer recording.",
  silent: () => 'We heard nothing. Record your pet again.',
  short: () => 'That sound is too short to check. Try a longer one.',
  repeat: (n) => `This recording has already been counted. Record a new sound from ${n}.`,
  limit: () => 'This device has added three voices today. Come back tomorrow.',
};
$('join').onclick = () => {
  if (!me.result) {
    $('choirMsg').textContent = 'Record your pet on the Sing page first.';
    return;
  }
  const r = admit(
    choir,
    { verdict: me.result.verdict, fp: me.result.fp, device, day: DAY(), name: me.name },
    { ...RULES, cap: RULES.cap - START },
  );
  choir = r.choir;
  store.set('choir', choir);
  showChoir();
  $('choirMsg').textContent = SAY[r.reason](me.name);
};

/* ---------- shelters ---------- */
const added = store.get('residents', []);
PETS.push(...added);
const draft = { img: null, mouth: [0.5, 0.62, 0.18] };
const rFace = () => {
  const c = $('rFace').getContext('2d');
  c.drawImage(draft.img, 0, 0, 380, 380);
  const [x, y, w] = draft.mouth;
  c.lineWidth = 5;
  c.strokeStyle = '#20160f';
  c.beginPath();
  c.ellipse(x * 380, y * 380, w * 190, w * 76, 0, 0, 7);
  c.stroke();
  c.lineWidth = 2.5;
  c.strokeStyle = '#ffc52e';
  c.stroke();
};
const say = (t) => {
  $('rMsg').hidden = false;
  $('rMsg').textContent = t;
};
$('rPhoto').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const u = URL.createObjectURL(f);
  try {
    draft.img = crop(await image(u), 1, [0.5, 0.5]).canvas;
    $('rFaceBox').hidden = false;
    rFace();
  } catch {
    draft.img = null;
    e.target.value = '';
    say("We can't open that picture. Try a JPG or PNG.");
  } finally {
    URL.revokeObjectURL(u);
  }
};
tapMouth($('rFace'), () => draft, rFace);
$('rSize').oninput = (e) => {
  draft.mouth[2] = e.target.value / 100;
  rFace();
};
$('addPet').onsubmit = async (e) => {
  e.preventDefault();
  if (!draft.img) return say('Add a photo first.');
  say('Listening…');
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  try {
    const d = await decode($('rSound').files[0]),
      r = await run('listen', d);
    if (!r.voice) return say('We heard nothing in that recording. Try another.');
    if (r.verdict !== 'pet')
      return say(
        r.verdict === 'human'
          ? 'That sounded like a person. Try a recording of the pet alone.'
          : "We couldn't pick out a cat or dog. Try a clearer recording.",
      );
    const a = Math.max(0, r.voice.start - 0.35),
      x = d.audio.subarray(Math.floor(a * d.rate), Math.ceil((r.voice.end + 0.35) * d.rate)),
      peak = Math.max(...x.map(Math.abs), 1e-6);
    const small = document.createElement('canvas');
    small.width = small.height = 400;
    small.getContext('2d').drawImage(draft.img, 0, 0, 400, 400);
    const p = {
      id: 'r' + Date.now().toString(36),
      name: $('rName').value.trim(),
      species: $('rSpecies').value,
      mouth: [...draft.mouth],
      bio: 'Added by you.',
      photo: small.toDataURL('image/jpeg', 0.8),
      rate: d.rate,
      pcm: Array.from(x, (v) => Math.round((v / peak) * 30000)),
    };
    const saved = store.set('residents', [...added, p]);
    added.push(p);
    PETS.push(p);
    partner = p;
    unlocked = false;
    partners();
    remix();
    say(
      `${p.name} is on stage as ${r.voice.role === 'lead' ? (RANGE(r.voice.hz) === 'alto' ? 'an ' : 'a ') + RANGE(r.voice.hz) : 'a drummer'}.${saved ? '' : ' This browser is out of storage, so they will be gone when you reload.'} Go to the Sing page to hear them.`,
    );
    e.target.reset();
    $('rFaceBox').hidden = true;
    draft.img = null;
  } catch {
    say("We can't open that recording. Try an MP4, MOV, MP3, M4A or WAV.");
  } finally {
    btn.disabled = false;
  }
};
function ledger() {
  const g = store.get('gifts', []);
  $('csv').hidden = !g.length;
  if (!g.length) {
    $('ledger').innerHTML = '<tr><td>No gifts yet. Unlock a song to see one arrive.</td></tr>';
    return;
  }
  const by = new Map();
  for (const x of g) {
    const r = by.get(x.pet) || { n: 0, amount: 0, fee: 0, arrives: 0 };
    r.n++;
    for (const k of ['amount', 'fee', 'arrives']) r[k] += x[k];
    by.set(x.pet, r);
  }
  const sum = (k) => g.reduce((a, x) => a + x[k], 0),
    f = (v) => rm(Math.round(v * 100) / 100);
  $('ledger').innerHTML =
    `<tr><th>Pet</th><th>Gifts</th><th>Given</th><th>Fees</th><th>To pay out</th></tr>` +
    [...by]
      .map(
        ([n, r]) =>
          `<tr><td>${esc(n)}</td><td>${r.n}</td><td>${f(r.amount)}</td><td>${f(r.fee)}</td><td>${f(r.arrives)}</td></tr>`,
      )
      .join('') +
    `<tr><td>Total</td><td>${g.length}</td><td>${f(sum('amount'))}</td><td>${f(sum('fee'))}</td><td>${f(sum('arrives'))}</td></tr>`;
}
$('csv').onclick = () => {
  const cell = (v) => {
      const s = String(v);
      return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
    },
    cols = ['id', 'at', 'pet', 'kind', 'method', 'song', 'amount', 'fee', 'arrives'];
  download(
    new Blob(
      [
        [cols.join(','), ...store.get('gifts', []).map((g) => cols.map((c) => cell(g[c])).join(','))].join(
          '\n',
        ),
      ],
      { type: 'text/csv' },
    ),
    'gifts.csv',
  );
};

/* ---------- pages and start ---------- */
function view() {
  const v = ['choir', 'shelters', 'how'].find((n) => location.hash === '#' + n) || 'sing';
  document.querySelectorAll('[data-view]').forEach((d) => (d.hidden = d.dataset.view !== v));
  document
    .querySelectorAll('nav a')
    .forEach((a) =>
      a.getAttribute('href') === '#' + v
        ? a.setAttribute('aria-current', 'page')
        : a.removeAttribute('aria-current'),
    );
  if (v !== 'sing') stop();
  if (v === 'shelters') ledger();
  if (v === 'choir') showChoir();
  scrollTo(0, 0);
}
addEventListener('hashchange', () => (location.hash.includes('c=1') ? location.reload() : view()));
json(url('credits.json'))
  .then((c) => {
    $('credits').innerHTML =
      '<tr><th>Pet</th><th>Photo</th><th>Voice</th></tr>' +
      c
        .map(
          (x) =>
            `<tr><td>${esc(x.pet)}</td><td style="text-align:left"><a href="${esc(x.photo.url)}">${esc(x.photo.author)}</a>, ${x.photo.license}</td><td><a href="${esc(x.sound.url)}">${esc(x.sound.author)}</a>, ${x.sound.license}</td></tr>`,
        )
        .join('');
  })
  .catch(() => {});
const asked = PETS.find((p) => p.id === query.get('pet'));
if (asked) partner = asked;
partners();
songs();
view();
document.fonts?.load('40px Bowlby').then(() => paint());
const card = decodeCard(location.hash);
(async () => {
  if (card) {
    if (await openCard(card).catch(() => false)) return;
  }
  if (location.hash.startsWith('#c='))
    $('lede').textContent =
      'That link was cut short, so we could not open the song. Here is Biscuit instead. You can still record your own pet.';
  await loadSample('biscuit');
})().catch((e) => {
  $('verdict').innerHTML =
    "<b>Biscuit's sound didn't load.</b> You can still record your own pet, or reload the page." + why(e);
  $('play').textContent = 'Not ready';
  ready(partner)
    .catch(() => {})
    .then(() => paint());
});
window.sfs = {
  frame: (t) => paint(t),
  get mix() {
    return mix;
  },
  unlock: () => {
    unlocked = true;
    buttons();
  },
}; // used by the film and screenshot scripts
