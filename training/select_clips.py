"""Step 1. Choose clips from FSD50K, keeping only CC0 and CC BY 3.0, and write the download list.
Needs FSD50K.metadata.zip and FSD50K.ground_truth.zip unpacked in data/ (https://zenodo.org/records/4060432).
"""

import json, pandas as pd

rows = []
for sp in ("dev", "eval"):
    gt = pd.read_csv(f"data/FSD50K.ground_truth/{sp}.csv")
    info = json.load(open(f"data/FSD50K.metadata/{sp}_clips_info_FSD50K.json"))
    rows += [
        dict(
            split=sp,
            id=x.fname,
            labels=x.labels,
            lic=info[str(x.fname)]["license"],
            up=info[str(x.fname)]["uploader"],
            title=info[str(x.fname)]["title"],
        )
        for x in gt.itertuples()
    ]
d = pd.DataFrame(rows)
d = d[d.lic.str.contains("zero|/by/")]


def kind(labels):
    s = set(labels.split(","))
    found = [k for k, tag in (("cat", "Cat"), ("dog", "Dog"), ("human", "Human_voice")) if tag in s]
    return found[0] if len(found) == 1 else "mixed" if found else "other"


d["y"] = d.labels.map(kind)
out = []
for sp, people, hard, easy in (("dev", 600, 500, 500), ("eval", 350, 300, 300)):
    q = d[d.split == sp]
    other = q[q.y == "other"]
    animal = other[other.labels.str.contains("Animal|Bird|Musical_instrument|Alarm|Siren|Squeak|Door")]
    out += [
        q[q.y.isin(["cat", "dog"])],
        q[q.y == "human"].sample(people, random_state=0),
        animal.sample(hard, random_state=0),
        other.drop(animal.index).sample(easy, random_state=0),
    ]
s = pd.concat(out)
q = d[(d.split == "dev") & ~d.id.isin(s.id)]
loud = q[
    (q.y == "human")
    & q.labels.str.contains("Scream|Laugh|Child|Cry|Yell|Shout|Sigh|Gasp|Breath|Cough|Sneeze|Singing")
]
s = pd.concat(
    [
        s,
        loud.sample(min(800, len(loud)), random_state=1),
        q[(q.y == "human") & ~q.id.isin(loud.id)].sample(300, random_state=1),
        q[q.y == "other"].sample(600, random_state=1),
    ]
)
s.to_csv("data/clips.csv", index=False)
print(s.groupby(["split", "y"]).size())
open("data/urls.txt", "w").write(
    "\n".join(
        f"https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/{r.split}/{r.id}.wav"
        for r in s.itertuples()
    )
)
