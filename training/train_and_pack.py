"""Step 3. Train the last layer and write public/model/petgate.{json,bin}. To retrain on new sounds, add rows to clips.csv and repeat step 2.
Usage: python training/train_and_pack.py [folder with windows.npz and clips.csv] [yamnet.onnx] [output folder]
"""

import json, sys, numpy as np, onnx, pandas as pd, warnings
from onnx import helper, numpy_helper as nh
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold

warnings.filterwarnings("ignore")
folder, body, out = (sys.argv[1:] + ["data", "data/yamnet.onnx", "public/model"][len(sys.argv) - 1 :])[:3]
C, CLASSES = 0.003, ["cat", "dog", "human", "other"]  # C chosen by cross-validation in the notebook
clips = (
    pd.read_csv(f"{folder}/clips.csv")
    .rename(columns={"id": "clip", "y": "label", "up": "uploader"})
    .set_index("clip")
)
z = np.load(f"{folder}/windows.npz")
w, X = z["clip"], z["emb"].astype("float32")
t = clips.loc[w]
dev = (t.split == "dev").values
w, X, t = w[dev], X[dev], t[dev]
y = t.label.map(CLASSES.index).values
sw = 1 / pd.Series(w).map(pd.Series(w).value_counts()).values


def fit(a):
    mu, sd = X[a].mean(0), X[a].std(0) + 1e-3
    m = LogisticRegression(C=C, max_iter=300, class_weight="balanced").fit(
        (X[a] - mu) / sd, y[a], sample_weight=sw[a]
    )
    return (m.coef_ / sd).astype("float32"), (m.intercept_ - (m.coef_ * mu / sd).sum(1)).astype("float32")


def pet(X, W, b):
    q = X @ W.T + b
    q = np.exp(q - q.max(1, keepdims=True))
    return (q / q.sum(1, keepdims=True))[:, :2].sum(1)


p = np.zeros(len(X))
for a, b in StratifiedGroupKFold(5, shuffle=True, random_state=0).split(X, y, t.uploader):
    p[b] = pet(X[b], *fit(a))
best = pd.Series(p).groupby(w).max()
accept = float(np.quantile(best[clips.label.loc[best.index].isin(["cat", "dog"])], 0.10))
W, b = fit(np.arange(len(X)))
g = onnx.load(body).graph
T = {i.name: nh.to_array(i).astype("float32") for i in g.initializer}
for n in g.node:
    if n.op_type == "Cast" and n.input[0] in T:
        T[n.output[0]] = T[n.input[0]]
blob, layers = bytearray(), []


def put(a):
    while len(blob) % 4:
        blob.append(0)
    blob.extend(np.ascontiguousarray(a).tobytes())
    return len(blob) - a.nbytes


for n in g.node:
    if n.op_type != "Conv":
        continue
    at = {x.name: helper.get_attribute_value(x) for x in n.attribute}
    K = T[n.input[1]]
    s = np.abs(K.reshape(len(K), -1)).max(1) / 127
    s[s == 0] = 1
    layers.append(
        dict(
            t="dw" if at.get("group", 1) > 1 else "pw" if K.shape[2] == 1 else "conv",
            shape=list(K.shape),
            strides=list(at.get("strides", [1, 1])),
            pads=list(at.get("pads", [0] * 4)),
            w=put(np.round(K / s.reshape(-1, 1, 1, 1)).astype("int8")),
            s=put(s.astype("float32")),
            b=put(T[n.input[2]]),
        )
    )
layers.append(
    dict(t="fc", shape=list(W.shape), f=put(W), b=put(b))
)  # stays float: its range is too wide for int8
open(f"{out}/petgate.bin", "wb").write(blob)
json.dump(dict(layers=layers, classes=CLASSES, accept=round(accept, 4)), open(f"{out}/petgate.json", "w"))
print(f"{len(blob)} bytes, accept at {accept:.4f}")
