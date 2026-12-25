"""Tuning test: the app code sings three notes with every unseen pet clip it accepts; a separate meter checks the pitch,
and the listening model says whether each sung note still sounds like the same animal."""

import pandas as pd, numpy as np, json, subprocess, os, sys, shutil
from concurrent.futures import ProcessPoolExecutor
from scipy.signal import resample_poly
import soundfile as sf

D = "data/"
T = "/tmp/tune"
shutil.rmtree(T, ignore_errors=True)
os.makedirs(T + "/in")
os.makedirs(T + "/out")
s = pd.read_csv(D + "clips.csv")
s = s[(s.split == "eval") & s.y.isin(["cat", "dog"])]
fs = []
for r in s.itertuples():
    x, sr = sf.read(D + f"wav/{r.split}/{r.id}.wav", dtype="float32", always_2d=True)
    x = x.mean(1)[: sr * 8]
    g = np.gcd(sr, 32000)
    x = resample_poly(x, 32000 // g, sr // g).astype("float32")
    p = f"{T}/in/{r.id}.f32"
    x.tofile(p)
    fs.append(p)
for i in range(4):
    open(f"{T}/l{i}", "w").write("\n".join(fs[i::4]))
    os.makedirs(f"{T}/out/{i}")
ps = [subprocess.Popen(["node", "training/tune.mjs", f"{T}/l{i}", f"{T}/out/{i}"]) for i in range(4)]
[p.wait() for p in ps]


# independent pitch meter: harmonic product on a zero-padded spectrum, near the target +-600 cents, per 40 ms
def meter(p, hz):
    y = np.fromfile(p, "float32")
    n = 1600
    o = []
    top = np.sqrt((y**2).mean()) if len(y) else 0
    for a in range(800, len(y) - n - 800, 480):
        f = y[a : a + n]
        if np.sqrt((f**2).mean()) < 0.25 * top:
            continue
        S = np.abs(np.fft.rfft(f * np.hanning(n), 32768))
        fr = np.arange(len(S)) * 32000 / 32768
        c = hz * 2 ** (np.arange(-600, 601, 4) / 1200)
        sc = sum(np.interp(c * h, fr, np.log(S + 1e-3 * S.max())) for h in (1, 2, 3))
        o.append((np.arange(-600, 601, 4))[sc.argmax()])
    return o


R = []
for i in range(4):
    for r in json.load(open(f"{T}/out/{i}/index.json")):
        r["d"] = i
        R.append(r)
y = s.set_index("id").y
roles = pd.DataFrame([(y[int(r["f"].split("/")[-1][:-4])], r["role"]) for r in R], columns=["y", "role"])
print(roles.value_counts())
if __name__ == "__main__":
    rows = []
    for r in R:
        if r["role"] != "lead":
            continue
        for n in r["notes"]:
            for k in ("tuned", "flat", "naive"):
                m = meter(f"{T}/out/{r['d']}/{n['id']}_{k}.f32", n["hz"])
                if m:
                    rows.append(
                        (
                            r["f"],
                            y[int(r["f"].split("/")[-1][:-4])],
                            k,
                            np.median(np.abs(m)),
                            np.mean(np.abs(m) <= 50),
                            len(m),
                            n["same"][k],
                            r["own"],
                        )
                    )
    json.dump(R, open(D + "tune_index.json", "w"))
    q = pd.DataFrame(rows, columns=["f", "y", "k", "med", "in50", "n", "same", "own"])
    q.to_csv(D + "tune.csv", index=False)
    print(
        q.groupby(["y", "k"]).agg(
            notes=("f", "size"), clips=("f", "nunique"), median_cents=("med", "median"), in50=("in50", "mean")
        )
    )

    c = (
        q.groupby(["k", "f"])
        .agg(m=("med", "median"), i=("in50", "mean"))
        .groupby("k")
        .agg(["median", "mean"])
    )
    print(c)
    print(q.groupby(["y", "k"])[["same", "own"]].mean().round(3))
    print("notes over 25 cents", q.groupby("k").med.apply(lambda v: (v > 25).mean()))
