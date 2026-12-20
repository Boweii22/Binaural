# Binaural

**Recycling, by ear.** An old phone in a bin lid hears what you threw away, and tells you straight away
if it's the wrong bin. No camera, no server. The audio never leaves the phone.

## How it works

1. **Something lands.** The phone notices the sharp edge of an impact and keeps one second of sound.
2. **It listens for the material.** Glass rings, metal clangs, plastic knocks, paper barely speaks.
3. **It checks your local rules.** Right bin: a quiet chime. Wrong bin: it says where the item goes. Not
   sure: it stays quiet and logs that it wasn't sure.

## Architecture

```mermaid
flowchart LR
  mic[Microphone or recorded sample] --> worklet[AudioWorklet]
  worklet -->|frames, direct port| ring
  subgraph worker [Analysis worker]
    ring[3 s ring buffer] --> onset[Onset detector]
    onset -->|1 s clip, 16 kHz| yam[YAMNet, frozen]
    onset --> phys[12 physical features]
    yam -->|2,048 values| vec[Feature vector]
    phys --> vec
    vec --> head[Dense head + temperature]
    vec --> knn[Your calibration drops]
    head --> blend[Blend and threshold]
    knn --> blend
  end
  blend --> rules[Region rules] --> verdict[Right bin / Wrong bin / Not sure]
```

The main thread never carries the audio. It draws, and it speaks.

| Folder | What's in it |
| --- | --- |
| `src/audio` | DSP, onset detector, resampler, physical features, audio graph |
| `src/ml` | YAMNet wrapper, head training, calibration, kNN, evaluation, model file format |
| `src/rules` | Verdict engine and region presets (JSON) |
| `src/workers` | The analysis worker and its typed client |
| `src/viz` | WebGL spectrogram, sound glyphs, canvas charts |
| `src/store` | Settings, live state, IndexedDB, dashboard maths |
| `src/ui` | Components and screens |

## Evaluation

The bundled starter model is **weak, and the app says so**. Tested on recording sessions it had never heard
(leave one session out, 6 sessions, 1,136 clips):

| | |
| --- | --- |
| Accuracy | **47.6%** (always guessing the largest class would score 22.9%) |
| Macro F1 | 0.500 |
| Calibration error (ECE) | 0.166 before temperature scaling, 0.065 after |
| At the default 60% threshold | names 34% of clips and is right on 69% of those; says "not sure" to the rest |

| | Precision | Recall | F1 | Clips |
| --- | --- | --- | --- | --- |
| Glass | 0.46 | 0.47 | 0.47 | 247 |
| Metal | 0.57 | 0.62 | 0.59 | 260 |
| Plastic | 0.17 | 0.18 | 0.17 | 240 |
| Paper | 0.54 | 0.45 | 0.49 | 255 |
| Background | 0.76 | 0.79 | 0.77 | 134 |

![Confusion matrix](docs/confusion-matrix.png)

- Plastic does worse than chance. Scores per session range from 16% to 71%.
- It is still a little overconfident. When it was 80 to 90% sure, it was right 77% of the time.
- Adding 1,002 Freesound recordings to the training did not raise accuracy (it was 47.7% without them). It
  cut the calibration error from 0.237 to 0.065, so the model now says "not sure" more often and is wrong
  less often when it does name a material. That trade suits a bin that interrupts people.
- The 12 demo samples were kept out of the shipped model's training. In two runs it named 3 and then 5
  correctly, 0 and then 1 wrongly, and said "not sure" to the rest. They play through the
  live audio path, so borderline samples can change between runs.
- The test clips are one person's recordings on one phone. They say nothing about your bin.
  [docs/DATASET.md](docs/DATASET.md) explains the split and its flaws.

The fix is better data, not a bigger network: record several bins in the Lab and retrain.

Analysis took 108 to 187 ms per sample over those two runs on an Intel Iris Xe laptop in Chrome. It has not been measured on a phone.

## Privacy

- There is no backend and no analytics. After the first visit the app works with the network off.
- In Bin mode each second of audio is analysed in memory and discarded. The log keeps the time, material,
  confidence, verdict and numbers describing the sound.
- The Lab stores the clips you record, on your device, until you delete them.

## Limitations

- Soft items (film, crisp packets, tissue) make little or no impact, so they are missed.
- It can't tell clean from dirty.
- A full bin damps the sound. Expect more "not sure".
- Two items dropped together are heard as one.
- Results appear about a second after the impact, because it listens for 0.9 s before deciding. The
  latency shown in the app is the thinking time after that.

## Run locally

```bash
npm install
npm run fetch-models   # YAMNet, about 15 MB, into public/models
npm run dev
```

The microphone needs HTTPS or `localhost`. To test on a phone, deploy a preview or use an HTTPS tunnel.

```bash
npm test               # unit tests
npm run lint
npm run build          # static site in dist/, works under any sub-path
```

Deploy `dist/` to Vercel, GitHub Pages or any static host. Run `fetch-models` before `build` in CI,
because the YAMNet files are not committed.

## Train your own model

In the app, open **Lab**:

1. **Record.** Pick a material, name the session after the bin and room, arm, and drop things.
2. **Train.** One button. It augments, embeds, trains and calibrates on your device.
3. **Evaluate.** Each session is held out in turn. Select a cell of the confusion matrix to hear its
   clips, and save any chart as PNG.
4. **Data.** Export the dataset as a zip and the model as a `.binaural` file. To ship your model to
   everyone, replace `public/models/head/default.binaural` with it.

To rebuild the bundled starter model from the public recordings:

```bash
npm run fetch-dataset
npm run fetch-freesound   # optional extra training sounds
npm run train-default     # writes data/candidate.binaural
```

Copy `data/candidate.binaural` over `public/models/head/default.binaural` to ship it.

See [docs/DATASET.md](docs/DATASET.md) for the data and the split, and [docs/THEME.md](docs/THEME.md) for
the waste problem and the pilot plan.

## Roadmap

- Many more recordings, from many more bins and phones
- More materials: foil, cartons, ceramics
- A bin lid with an ESP32 and an I2S microphone, so no phone is needed
- Opt-in weekly counts for councils, never audio

## Credits and licence

MIT, see [LICENSE](LICENSE). YAMNet by Google (Apache-2.0). Starter training data and demo samples:
"Mini Project - Sorting Trash" by Amanda Johansen (Apache-2.0). Extra training sounds: 1,002 Freesound
recordings from FSD50K, 571 CC0 and 431 CC-BY 3.0, each credited in
[scripts/freesound.json](scripts/freesound.json). Fonts: Instrument Serif, Inter Tight and
JetBrains Mono (SIL OFL).
