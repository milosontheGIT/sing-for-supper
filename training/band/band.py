"""Plays the backing tracks from real recorded instruments. All samples are CC0.
Usage: python band.py [song ids]   Needs the sample folders listed in SETS and ffmpeg."""

import glob, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
import numpy as np, soundfile as sf
from scipy.signal import resample_poly, fftconvolve, butter, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__))
S = os.environ.get("SAMPLES", HERE)
OUT = os.environ.get("BAND_OUT", HERE + "/band")
SR = 44100
V = S + "/VSCO-2-CE"
PITCHED = {
    "uke": f"{S}/ukulele1/samples/[A-G]*.flac",
    "bass": f"{S}/karoryfer.meatbass/Samples/pizz/[a-g]*_vl[23]_rr*.wav",
    "glock": f"{V}/Percussion/Glock/*.wav",
    "harp": f"{V}/Strings/Harp/*_mf.wav",
    "marimba": f"{V}/Percussion/Marimba/*.wav",
    "piano": f"{V}/Keys/Upright Nr1/UR1_*_mf_RR1.wav",
    "cello": f"{V}/Strings/Cello Section/susvib/*_v1_1.wav",
    "viola": f"{V}/Strings/Viola Section/susvib/*_v1_1.wav",
    "violin": f"{V}/Strings/Violin Section/susVib/*_v1.wav",
    "pizz": f"{V}/Strings/Violin Section/Pizz/*_v2_rr1.wav",
    "clar": f"{V}/Woodwinds/Clarinet/susLong/*_v2_*.wav",
    "flute": f"{V}/Woodwinds/Flute/susvib/*_1.wav",
    "tuba": f"{V}/Brass/Tuba/stac/*rr1*.wav",
}
W = V + "/VSCO 1 Percussion"
K = S + "/karoryfer.swirly-drums/Samples"
HITS = {
    "chuck": f"{S}/ukulele1/samples/chuck.wav",
    "tap": f"{S}/ukulele1/samples/body-tap.flac",
    "shaker": f"{W}/varWood/Camo's Shaker/shake*.wav",
    "sleigh": f"{W}/varMetal/various/sleighbell1_hit_[123].wav",
    "sleigh+": f"{W}/varMetal/various/sleighbell1_hit_loud*.wav",
    "tamb": f"{W}/varWood/tambourine_[Dd]own*.wav",
    "kick": f"{K}/kick_buzz/*vl4_rr*.wav",
    "snare": f"{K}/snare_main/*vl4_rr*_top.wav",
    "stir": f"{K}/snare_stir/stir_dl2_rr*.wav",
    "hat": f"{K}/hat_tight/*vl4_rr*.wav",
    "foot": f"{K}/hat_foot/*vl4_rr*.wav",
    "ride": f"{K}/ride/*vl4_rr*.wav",
    "tri": f"{V}/Percussion/Triangle3-Hit_v1_rr*.wav",
    "chimes": f"{W}/varMetal/various/windchimes_asc1.wav",
    "wood": f"{W}/varWood/wood_click_m*.wav",
    "crash": f"{V}/Percussion/cymbal-crash1_mp_rr*.wav",
}


def load(p):
    x, sr = sf.read(p, dtype="float32", always_2d=True)
    x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]
    if sr != SR:
        g = np.gcd(sr, SR)
        x = resample_poly(x, SR // g, sr // g).astype("float32")
    m = np.abs(x).max(1)
    on = int(np.argmax(m > m.max() * 0.06))
    return x[max(0, on - 60) :]


NOTE = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11)


def pitch(x):
    y = x.mean(1)
    y = y[int(0.08 * SR) : int(0.08 * SR) + 16384]
    if len(y) < 4096:
        y = np.pad(y, (0, 4096))
    y = y * np.hanning(len(y))
    F = np.fft.rfft(y, 1 << 17)
    r = np.fft.irfft(np.abs(F) ** 1.0)
    return r


def name_semi(
    p,
):  # note letter from the file name; the octave is found by listening, because libraries number octaves differently
    import re

    b = os.path.basename(p)
    m = re.match(r"^([a-gA-G])(#|b)?(\d)", b) or re.search(r"_([A-G])(#|b)?(\d)(?:_|\.)", b)
    return (NOTE[m[1].lower()] + dict([("#", 1), ("b", -1)]).get(m[2], 0)) % 12, int(m[3])


def true_midi(p, x):
    pc, o = name_semi(p)
    r = pitch(x)
    best = None
    F = np.abs(
        np.fft.rfft(
            x.mean(1)[int(0.05 * SR) : int(0.05 * SR) + 32768]
            * np.hanning(len(x.mean(1)[int(0.05 * SR) : int(0.05 * SR) + 32768])),
            1 << 18,
        )
    )
    hz = SR / (1 << 18)
    if "Glock" in p or "Marimba" in p or "Xylo" in p:  # bars ring at one strong frequency
        f = (100 + np.argmax(F[100:])) * hz
        m = 69 + 12 * np.log2(f / 440)
        return m
    c = []
    for oc in range(o - 1, o + 4):
        m0 = pc + 12 * (oc + 1)
        for cents in range(-60, 61, 4):
            f = 440 * 2 ** ((m0 + cents / 100 - 69) / 12)
            t = SR / f
            if f < 30 or t >= len(r) // 2 - 2:
                continue
            i = int(t)
            v = r[i] + (r[i + 1] - r[i]) * (t - i)
            c.append((v / r[0] + 0.02 * np.log2(f / 30), m0 + cents / 100))
    return max(c)[1]


@lru_cache(None)
def inst(name):
    files = sorted(glob.glob(PITCHED[name]))
    out = {}
    X = [load(f) for f in files]
    M = [true_midi(f, x) for f, x in zip(files, X)]
    bars = name in ("glock", "marimba")
    off = [] if bars else [round((m - pc - 12 * o) / 12) for m, (pc, o) in zip(M, map(name_semi, files))]
    octave = max(set(off), key=off.count) if off else 0
    for f, x, m in zip(files, X, M):
        if not bars:  # one library numbers its octaves one way, so outvote a misheard octave or a wild tuning
            pc, o = name_semi(f)
            k = pc + 12 * (o + octave)
            m = k + (m - k if abs(m - k) < 0.3 else 0)
        elif abs(m - round(m)) > 0.3:
            continue
        x = x / np.sqrt((x[: int(0.4 * SR)] ** 2).mean()) * 0.06
        out.setdefault(round(m), []).append((m, x))
    return out


@lru_cache(None)
def hits(name):
    fs = sorted(glob.glob(HITS[name]))
    assert fs, name
    r = [load(f) for f in fs]
    return [x / np.abs(x).max() * 0.3 for x in r]


@lru_cache(4000)
def note(name, midi, rr):
    I = inst(name)
    k = min(I, key=lambda q: abs(q - midi))
    t = I[k]
    m, x = t[rr % len(t)]
    r = 2 ** ((midi - m) / 12)
    n = int(len(x) / r) - 2
    q = np.arange(n) * r
    i = q.astype(int)
    f = (q - i)[:, None].astype("float32")
    return x[i] * (1 - f) + x[i + 1] * f


class Mix:
    def __init__(s, sec, seed):
        s.n = int(sec * SR)
        s.dry = np.zeros((s.n, 2), "float32")
        s.wet = np.zeros((s.n, 2), "float32")
        s.r = np.random.default_rng(seed)
        s.rr = 0

    def put(s, x, t, g, pan=0, send=0.2, jitter=0.005):
        o = int(max(0, t + s.r.normal(0, jitter)) * SR)
        if o >= s.n:
            return
        x = x[: s.n - o] * g * s.r.uniform(0.88, 1.08)
        a = (pan + 1) * np.pi / 4
        x = x * np.array([np.cos(a), np.sin(a)], "float32") * 1.414
        s.dry[o : o + len(x)] += x
        s.wet[o : o + len(x)] += x * send

    def play(s, name, midi, t, dur, g, pan=0, send=0.2, rel=0.12, att=0):
        s.rr += 1
        x = note(name, midi, s.rr)
        n = min(len(x), int((dur + rel) * SR))
        x = x[:n].copy()
        R = min(n, int(rel * SR))
        x[n - R :] *= np.linspace(1, 0, R)[:, None] ** 1.5
        if att:
            A = min(n, int(att * SR))
            x[:A] *= np.linspace(0, 1, A)[:, None]
        s.put(x, t, g, pan, send)

    def hit(s, name, t, g, pan=0, send=0.15):
        s.rr += 1
        h = hits(name)
        s.put(h[s.rr % len(h)], t, g, pan, send)

    def master(s):
        r = np.random.default_rng(5)
        n = int(1.3 * SR)
        t = np.arange(n) / SR
        ir = r.normal(size=(n, 2)) * np.exp(-t * 5.2)[:, None]
        ir[: int(0.012 * SR)] = 0
        ir = sosfilt(butter(1, [250, 5200], "bandpass", fs=SR, output="sos"), ir, axis=0)
        ir /= np.sqrt((ir**2).sum(0))
        y = s.dry + np.stack([fftconvolve(s.wet[:, c], ir[:, c])[: s.n] for c in (0, 1)], 1) * 0.9
        y = sosfilt(butter(2, 38, "highpass", fs=SR, output="sos"), y, axis=0)
        return y


STRINGS = [67, 60, 64, 69]


@lru_cache(None)
def shape(pcs):  # easiest ukulele fingering that sounds every note of the chord
    import itertools

    opts = [[f for f in range(0, 6) if (o + f) % 12 in pcs] for o in STRINGS]
    best = None
    for c in itertools.product(*opts):
        if {(o + f) % 12 for o, f in zip(STRINGS, c)} >= set(pcs):
            fr = [f for f in c if f]
            cost = sum(c) + 3 * (max(fr) - min(fr) if fr else 0)
            if best is None or cost < best[0]:
                best = (cost, c)
    return [o + f for o, f in zip(STRINGS, best[1])]


def strum(m, pcs, t, dur, g, up=False):
    s = shape(pcs)
    s = s[::-1][:3] if up else s
    for i, n in enumerate(s):
        m.play(
            "uke",
            n,
            t + i * (0.009 if up else 0.013),
            dur,
            g * (0.8 if up else 1) * m.r.uniform(0.85, 1.1),
            -0.28,
            0.16,
            0.1,
        )


def near(pc, lo):
    return lo + (pc - lo) % 12


def arrange(song, key):
    b = 60 / song["bpm"]
    lead = song["lead"]
    L = lead * b
    m = Mix((lead + song["beats"]) * b + song["tail"], 9 + key)
    st = song["style"]
    mt = song["meter"]
    T = lambda x: x * b
    chords = song["chords"]
    body = chords[-1]["at"] + chords[-1]["beats"]
    pick = song["pickup"]
    intro = lead + pick  # full bars before the tune's first strong beat
    prog = []
    first = chords[0]
    full = int(np.ceil(intro / mt))
    start = intro - full * mt
    prog += [
        dict(tones=first["tones"], a=intro - full * mt + i * mt, n=mt, bar=i - full) for i in range(full)
    ]
    if full > 1 and song.get("turn"):
        prog[-1]["tones"] = song["turn"]
    for c in chords:
        prog.append(dict(tones=c["tones"], a=c["at"] + lead, n=c["beats"], bar=0))
    end = lead + body
    both = next((n["at"] for n in song["notes"] if n["turn"] == "both"), 0) + lead
    for c in prog:
        pcs = tuple(sorted({(key + t) % 12 for t in c["tones"]}))
        root = (key + c["tones"][0]) % 12
        fifth = (key + c["tones"][2]) % 12
        third = (key + c["tones"][1]) % 12
        for q in np.arange(0, c["n"], 0.5):
            at = c["a"] + q
            if at < 0 or at >= end:
                continue
            pos = (at - intro) % mt
            t = T(at)
            on = abs(pos - round(pos)) < 1e-6
            big = at >= both - 0.01
            last = at >= end - mt
            first_hit = q == 0
            sw = song.get("swing", 0) * b if not on else 0
            t += sw
            R = near(root, 28)
            F = near(fifth, 28)
            if last and first_hit and c is prog[-1]:  # ending: one held chord
                m.play("bass", R, t, 2.2, 1.5, 0, 0.08, 0.5)
                strum(m, pcs, t, 2.5, 0.8)
                m.hit("kick", t, 0.5)
                m.hit("tri", t, 0.3, 0.4, 0.4)
                for i, p in enumerate((root, third, fifth)):
                    m.play("piano", near(p, 55), t + 0.01 * i, 2.4, 0.55, 0.15, 0.35, 0.6)
                if st in ("waltz", "hymn", "garden"):
                    for nme, p, lo in (("cello", root, 41), ("viola", third, 55), ("violin", fifth, 62)):
                        m.play(nme, near(p, lo), t, 2.0, 0.35, 0.2, 0.5, 0.7, 0.12)
                continue
            if c is prog[-1] and last:
                continue
            if st == "waltz":
                if on and pos == 0:
                    m.play("bass", R if (at // 3) % 2 == 0 or c["n"] < 3 else F, t, b * 1.6, 1.45, 0, 0.06)
                    m.hit("kick", t, 0.4, 0, 0.08)
                if on and pos in (1, 2):
                    strum(m, pcs, t, b * 0.7, 0.75)
                    m.hit("hat", t, 0.16, 0.3)
                if big and on and pos in (1, 2):
                    m.hit("tamb", t, 0.16, 0.35)
                if big and first_hit:
                    for nme, p, lo in (("cello", root, 41), ("viola", third, 55), ("violin", fifth, 62)):
                        m.play(nme, near(p, lo), t, T(c["n"]) - 0.08, 0.26, 0.25, 0.5, 0.3, 0.15)
            elif st == "sleigh":
                m.hit("sleigh+" if on and pos % 2 == 0 else "sleigh", t, 0.34 if on else 0.2, 0.35, 0.2)
                if on and pos in (0, 2):
                    m.play("bass", R if pos == 0 else F, t, b * 0.95, 1.5, 0, 0.05)
                    m.hit("kick", t, 0.5, 0, 0.06)
                if on and pos in (1, 3):
                    strum(m, pcs, t, b * 0.5, 0.8)
                    m.hit("snare", t, 0.3 if big else 0.17, 0.05, 0.2)
                if not on and pos in (1.5, 3.5):
                    strum(m, pcs, t, b * 0.35, 0.45, True)
                if on and big:
                    m.hit("hat", t, 0.13, 0.3)
                if big and on and pos in (1, 3):
                    for p in (root, third, fifth):
                        m.play("piano", near(p, 57), t, b * 0.4, 0.22, 0.2, 0.15)
            elif st == "lullaby":
                arp = shape(pcs)
                order = [1, 2, 3, 2, 0, 2, 3, 2]
                m.play("uke", arp[order[int(pos * 2) % 8]], t, b * 1.2, 0.8 if on else 0.6, -0.25, 0.22, 0.25)
                if on and pos in (0, 2):
                    m.play("bass", R if pos == 0 else (F if c["n"] > 2 else R), t, b * 1.7, 1.25, 0, 0.06)
                m.hit("shaker", t, 0.13 if on else 0.08, 0.4, 0.15)
                if big and on and pos in (1, 3):
                    m.hit("stir", t, 0.2, 0.1, 0.2)
                if big and on and pos == 0:
                    m.hit("kick", t, 0.32, 0, 0.08)
                if big and first_hit:
                    for nme, p, lo in (("cello", root, 41), ("viola", third, 55)):
                        m.play(nme, near(p, lo), t, T(c["n"]) - 0.05, 0.24, 0.25, 0.5, 0.3, 0.15)
            elif st == "garden":
                seq = [root, fifth, root, third, fifth, third, root, fifth]
                los = [48, 48, 60, 60, 60, 60, 60, 55]
                k = int(pos * 2) % 8
                m.play("harp", near(seq[k], los[k]), t, b * 1.8, 0.85 if on else 0.65, -0.2, 0.35, 0.5)
                if on and pos in (0, 2):
                    (
                        m.play("bass", R, t, b * 1.8, 1.0, 0, 0.08)
                        if pos == 0
                        else m.play("marimba", near(fifth, 55), t, b, 0.35, 0.3, 0.3)
                    )
                if on and pos == 2:
                    m.hit("wood", t, 0.1, 0.45, 0.4)
                if first_hit:
                    for nme, p, lo in (("cello", root, 41), ("viola", fifth, 53)):
                        m.play(
                            nme,
                            near(p, lo),
                            t,
                            T(c["n"]) - 0.05,
                            0.2 if not big else 0.3,
                            0.25,
                            0.5,
                            0.35,
                            0.2,
                        )
                if big and on and pos == 0:
                    m.hit("tri", t, 0.14, 0.4, 0.5)
            elif st == "parade":
                if on and pos in (0, 2):
                    m.play("bass", R if pos == 0 else F, t, b * 0.9, 1.4, 0, 0.06)
                    m.hit("kick", t, 0.48, 0, 0.08)
                if on and pos in (1, 3):
                    strum(m, pcs, t, b * 0.6, 0.7)
                    m.hit("snare", t, 0.16 if not big else 0.3, 0.05, 0.22)
                if not on and pos == 3.5:
                    strum(m, pcs, t, b * 0.35, 0.45, True)
                if big:
                    m.hit("hat", t, 0.15 if on else 0.08, 0.3)
                if big and on and pos in (1, 3):
                    m.hit("tamb", t, 0.15, 0.35)
                if first_hit:
                    for nme, p, lo in (("cello", root, 41), ("viola", third, 55), ("violin", fifth, 62)):
                        m.play(
                            nme,
                            near(p, lo),
                            t,
                            T(c["n"]) - 0.06,
                            0.16 if not big else 0.3,
                            0.25,
                            0.5,
                            0.3,
                            0.12,
                        )
            elif st == "hymn":
                if on and pos in (0, 2):
                    m.play("bass", R if pos == 0 else F, t, b * 1.7, 1.2, 0, 0.07)
                p3 = [near(root, 48), near(fifth, 48), near(root, 60), near(third, 60)]
                if on:
                    if pos in (0, 2):
                        for p in (root, third, fifth):
                            m.play("piano", near(p, 55), t, b * 1.8, 0.42, 0.12, 0.3, 0.3)
                    else:
                        strum(m, pcs, t, b * 0.8, 0.5)
                m.hit("shaker", t, 0.1 if on else 0.06, 0.4, 0.15)
                if big and on and pos in (1, 3):
                    m.hit("stir", t, 0.22, 0.1, 0.25)
                if big and on and pos in (0, 2):
                    m.hit("kick", t, 0.32, 0, 0.1)
                if first_hit:
                    for nme, p, lo in (("cello", root, 41), ("viola", third, 55), ("violin", fifth, 62)):
                        m.play(
                            nme,
                            near(p, lo),
                            t,
                            T(c["n"]) - 0.05,
                            0.15 if not big else 0.3,
                            0.25,
                            0.5,
                            0.35,
                            0.2,
                        )
    # the tune, quietly, under the singers
    for n in song["notes"]:
        t = T(n["at"] + lead)
        d = T(n["beats"])
        s = 60 + key + n["semi"]
        k = song["guide"]
        for name, up, g, pan in k["both" if n["turn"] == "both" else "solo"]:
            m.play(
                name,
                s + up,
                t,
                d * 0.92,
                g,
                pan,
                0.35,
                0.18,
                0.02 if name in ("clar", "flute", "violin") else 0,
            )
    if song.get("hook"):  # last line of the tune, played by the band as an introduction
        for at, beats, semi in song["hook"]:
            m.play("glock", 72 + key + semi, T(at), T(beats), 0.6, 0.2, 0.35, 0.4)
            m.play(song["hookwith"], 60 + key + semi, T(at), T(beats) * 0.9, 0.5, -0.1, 0.3, 0.15)
    return m.master()


def job(a):
    song, key = a
    y = arrange(song, key)
    y = y / np.sqrt((y[int(1 * SR) :] ** 2).mean()) * 0.1
    pk = np.abs(y).max()
    y = np.where(np.abs(y) > 0.6, np.sign(y) * (0.6 + 0.35 * np.tanh((np.abs(y) - 0.6) / 0.35)), y)
    f = int(0.5 * SR)
    y[-f:] *= np.linspace(1, 0, f)[:, None]
    p = f"{OUT}/{song['id']}_{key}"
    sf.write(p + ".wav", y, SR)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            p + ".wav",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "112k",
            "-map_metadata",
            "-1",
            p + ".mp3",
        ],
        check=True,
    )
    e = np.abs(y).max(1)
    on = int(np.argmax(e > 0.1 * e[: SR * 2].max()))
    return song["id"], key, on / SR, pk, len(y) / SR


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    songs = json.load(open(HERE + "/band.json"))
    pick = sys.argv[1:]
    for n in PITCHED:
        print(n, sorted((k, round(v[0][0] - k, 2)) for k, v in inst(n).items()))
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(job, [(s, k) for s in songs if not pick or s["id"] in pick for k in s["keys"]]):
            print(r)
