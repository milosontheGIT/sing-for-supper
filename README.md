# Sing for Supper

**Your pet sings. A shelter pet eats.**

Record a meow, a howl or a woof. The app tunes it into a duet with a shelter pet. Half the song is free, and a gift unlocks the rest and pays for that pet's care. This is an entry for the PetFinder.my AI Fur Good contest. Payments are simulated.

**Try it:** https://milosonthegit.github.io/sing-for-supper/

## Run it
Node 20 or newer. There is nothing to install.

```
npm start      # http://localhost:8080
npm test       # 15 tests
```

`public/` is the whole app: static files, no server and no outside requests. To publish it on GitHub Pages, run `npm run deploy`, push the `gh-pages` branch and choose that branch under Settings, Pages.

## Where things are
| File in `public/js/` | What it does |
|---|---|
| `voice.js` | Cleans the recording, finds the loud moments, tracks pitch, sings notes |
| `gate.js`, `net.js` | Turn sound into a spectrogram and run the cat/dog check (YAMNet body, our last layer, 3.3 MB) |
| `listen.js` | Joins the two into one verdict and a singing voice |
| `songs.js`, `mix.js` | Six tunes, the two-part harmony and the mix |
| `band.js` | Loads the recorded band in the key that suits both singers |
| `stage.js` | Draws the singing photos and the filling bowl |
| `fingerprint.js`, `choir.js` | Spot repeat recordings and apply the sponsor's rules |
| `money.js` | Every fee, price and cost-of-care number |
| `share.js` | Packs a song into a link, so nothing is stored on a server |
| `engine.js`, `worker.js`, `work.js`, `app.js` | Run the heavy work off the main thread, and the screens |
| `load.js` | Fetches files with a time limit and a retry, and names any that never arrive |

Shelters can add `embed.js` to their own listing page. See `public/listing-demo.html`.

## Rebuild or retrain the model
Python 3.11 with `numpy pandas scikit-learn scipy soundfile onnx onnxruntime`. Run these from the repository root:

1. Unpack FSD50K's metadata and ground truth in `data/`, then `python training/select_clips.py`. It keeps only CC0 and CC BY clips and writes the download list.
2. Download the clips to `data/wav/dev` and `data/wav/eval`, and YAMNet to `data/yamnet.onnx`. Then `python training/make_windows.py`.
3. `python training/train_and_pack.py` writes `public/model/`.
4. `python training/test_tuning.py` and `python training/test_fingerprints.py` measure the tuning and the repeat check.

The band in `public/band/` is played from public-domain recordings of real instruments. To change an arrangement, edit `training/band/arrangements.mjs`, run it, then `SAMPLES=<folder with the four sample libraries> BAND_OUT=<folder> python training/band/band.py`, copy the MP3s to `public/band/` and run `node training/band/starts.mjs <folder>`.

To skip the downloads, point step 3 at the Kaggle dataset: `python training/train_and_pack.py <dataset folder> data/yamnet.onnx public/model`. That rebuilds the shipped model exactly. To teach it new sounds, add rows to `clips.csv` and repeat steps 2 and 3.

## Before real money
- Move the ledger and the sponsor rules (`choir.js` is already a pure function) to a server. In this demo they run on the visitor's own device, where they could be edited.
- Replace the demo checkout with a payment provider that pays each rescuer's account.
- Check rescuers before they can receive money.

## Licences
Code: MIT. Writing and images made for this project: CC BY 4.0. Third-party work is listed in [CREDITS.md](CREDITS.md). Built with help from Claude, an AI model by Anthropic.
