"""Fingerprint test: alters real clips the way a cheat might and compares them. Run after make_windows.py. Needs ffmpeg."""

import pandas as pd, numpy as np, subprocess, json, os, shutil
from scipy.signal import butter, sosfilt
from concurrent.futures import ThreadPoolExecutor

D = "data/"
T = "/tmp/fp"
shutil.rmtree(T, ignore_errors=True)
os.makedirs(T)
s = pd.read_csv(D + "clips.csv")
q = np.load(D + "windows.npz")
s = s[s.y.isin(["cat", "dog"]) & s.id.isin(q["clip"])]
rng = np.random.default_rng(0)
s = pd.concat([s[s.split == "dev"].sample(200, random_state=0), s[s.split == "eval"]])


def codec(x, args, ext):
    p = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "f32le",
            "-ar",
            "32000",
            "-ac",
            "1",
            "-i",
            "-",
            *args,
            "-f",
            ext,
            "-",
        ],
        input=x.tobytes(),
        capture_output=True,
    ).stdout
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", "-", "-f", "f32le", "-ar", "32000", "-ac", "1", "-"],
        input=p,
        capture_output=True,
    ).stdout
    return np.frombuffer(r, "float32")


def room(x, g):
    y = sosfilt(butter(4, [350, 7000], "bandpass", fs=32000, output="sos"), x)
    h = np.zeros(9600)
    h[0] = 1
    t = g.integers(200, 9600, 60)
    h[t] = g.normal(0, 0.25, 60) * np.exp(-t / 2500)
    y = np.convolve(y, h)[: len(x)]
    return (y + g.normal(0, 0.05 * np.sqrt((y**2).mean()) + 1e-5, len(y))).astype("float32")


def job(r):
    x = np.fromfile(f"data/raw/{r.id}.f32", "float32")
    g = np.random.default_rng(r.id)
    a = {}
    pk = np.abs(x).max()
    a["orig"] = x
    a["MP3 32 kbps"] = codec(x, ["-c:a", "libmp3lame", "-b:a", "32k"], "mp3")
    a["WhatsApp-style Opus 16 kbps"] = codec(x, ["-ar", "16000", "-c:a", "libopus", "-b:a", "16k"], "ogg")
    a["noise at 15 dB"] = (x + g.normal(0, np.sqrt((x**2).mean()) * 10 ** (-15 / 20), len(x))).astype(
        "float32"
    )
    a["quieter, start trimmed"] = (x[int(0.13 * 32000) :] * 0.3).astype("float32")
    a["played from a speaker in a room"] = room(x, g)
    n = int(len(x) / 1.06)
    a["sped up 6%"] = np.interp(np.arange(n) * 1.06, np.arange(len(x)), x).astype("float32")
    o = []
    for k, v in a.items():
        p = f"{T}/{r.id}__{k}.f32"
        v.tofile(p)
        o.append(p)
    return o


with ThreadPoolExecutor(4) as e:
    fs = sum(e.map(job, s.itertuples()), [])
for i in range(4):
    open(f"{T}/l{i}", "w").write("\n".join(fs[i::4]))
ps = [subprocess.Popen(["node", "training/fp.mjs", f"{T}/l{i}", f"{T}/r{i}"]) for i in range(4)]
[p.wait() for p in ps]
R = sum([json.load(open(f"{T}/r{i}")) for i in range(4)], [])
key = [(int(f.split("/")[-1].split("__")[0]), f.split("__")[1][:-4]) for f, _ in R]
ix = {k: i for i, k in enumerate(key)}
P = []
L = []
sp = s.set_index("id").split
up = s.set_index("id").up
ids = [i for i in s.id if (i, "orig") in ix]
for (i, k), n in ix.items():
    if k != "orig" and (i, "orig") in ix:
        P.append((ix[(i, "orig")], n))
        L.append((sp[i], k, i, i))
for a in range(len(ids)):
    for b in range(a):
        if sp[ids[a]] == sp[ids[b]]:
            P.append((ix[(ids[a], "orig")], ix[(ids[b], "orig")]))
            L.append(
                (sp[ids[a]], "SAME UPLOADER" if up[ids[a]] == up[ids[b]] else "different", ids[a], ids[b])
            )
fp = [r for _, r in R]
h = [list(range(i, len(P), 4)) for i in range(4)]
for i in range(4):
    json.dump(dict(fp=fp, pairs=[P[j] for j in h[i]]), open(f"{T}/p{i}", "w"))
ps = [subprocess.Popen(["node", "training/fpcmp.mjs", f"{T}/p{i}", f"{T}/d{i}"]) for i in range(4)]
[p.wait() for p in ps]
d = np.zeros(len(P))
for i in range(4):
    d[h[i]] = json.load(open(f"{T}/d{i}"))
r = pd.DataFrame(L, columns=["split", "k", "a", "b"])
r["d"] = d
r.to_csv(D + "fp.csv", index=False)
print(r.groupby(["split", "k"]).d.describe(percentiles=[0.001, 0.01, 0.05, 0.5, 0.95]).round(3).to_string())
