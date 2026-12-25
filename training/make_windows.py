"""Step 2. Cut the same windows the app would (events.mjs runs the app's own code) and embed them with YAMNet.
Needs data/wav/{dev,eval}/ID.wav and data/yamnet.onnx (https://huggingface.co/audiojs/yamnet)."""

import json, math, os, subprocess
from concurrent.futures import ProcessPoolExecutor
import numpy as np, onnx, onnxruntime as ort, pandas as pd, soundfile as sf
from scipy.signal import resample_poly

HERE = os.path.dirname(os.path.abspath(__file__))
s = pd.read_csv("data/clips.csv")
os.makedirs("data/raw", exist_ok=True)


def convert(a):
    x, sr = sf.read(f"data/wav/{a[0]}/{a[1]}.wav", dtype="float32", always_2d=True)
    x = x.mean(1)[: sr * 8]
    g = math.gcd(sr, 32000)
    p = f"data/raw/{a[1]}.f32"
    resample_poly(x, 32000 // g, sr // g).astype("float32").tofile(p)
    return p


if __name__ == "__main__":
    with ProcessPoolExecutor() as ex:
        files = list(ex.map(convert, zip(s.split, s.id), chunksize=50))
    open("data/list.txt", "w").write("\n".join(files))
    subprocess.run(["node", f"{HERE}/events.mjs", "data/list.txt", "data/windows"], check=True)
    index = json.load(open("data/windows.json"))
    P = np.fromfile("data/windows.f32", "float32").reshape(-1, 96, 64)
    m = onnx.load("data/yamnet.onnx")
    m.graph.output.append(
        onnx.helper.make_tensor_value_info("embedding", onnx.TensorProto.FLOAT, ["n", 1024])
    )
    net = ort.InferenceSession(m.SerializeToString())
    E = np.concatenate(
        [net.run(["embedding"], {"patches": P[i : i + 256]})[0] for i in range(0, len(P), 256)]
    )
    np.savez_compressed("data/windows.npz", clip=np.array([i[0] for i in index]), emb=E.astype("float16"))
    print(E.shape)
