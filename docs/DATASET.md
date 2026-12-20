# Dataset

## What the bundled model was trained on

The starter model uses public recordings, not recordings by this team. The main source, and the only one
it is tested on:

> **Mini Project - Sorting Trash**, Amanda Johansen, Edge Impulse project 574071, Apache-2.0.
> https://studio.edgeimpulse.com/public/574071/live

It holds 422 phone recordings (16 kHz, mono) of glass, metal, plastic, paper and noise, made on one phone
on 12 and 21 November 2024. Most last one second; 66 last ten seconds and contain several drops. The
source does not document the items, bins, rooms or drop heights.

`npm run fetch-dataset` downloads it to `data/raw`. The audio is not committed, apart from the demo
samples in `public/samples`.

### Extra training sounds

`npm run fetch-freesound` adds 1,002 Freesound recordings from **FSD50K**: 485 background, 180 glass, 180
metal, 87 paper and 70 plastic. 571 are CC0 and 431 are CC-BY 3.0. Every title, author and licence is in
[`scripts/freesound.json`](../scripts/freesound.json).

They are mostly not items landing in a bin, so they are used for training only and never for testing. At
most two events are cut from each, with one augmented copy instead of four, so they don't outweigh the
phone recordings. They left accuracy unchanged (47.6%, against 47.7% without them) and cut the calibration
error from 0.237 to 0.065.

## How clips are made

`scripts/train-default.ts` runs the app's own onset detector over every recording and cuts one second
per impact (100 ms before, 900 ms after). It fired on 397 of the 407 drop recordings, and found several
drops in most of the ten-second ones, giving 1,002 drop clips. Noise recordings also give a clip every
two seconds, for 134 background clips and 1,136 in total. The Freesound clips come on top of that.

Many source files end before the second is up. The gap is filled with that recording's own quietest
100 ms, mirrored, not digital silence. This is a compromise: where the fill starts differs by recording,
and a model could pick up on that.

## The evaluation split

**Leave one session out.** A session is one hour of one day. Each of the six sessions is held out in
turn; a fresh head is trained on the other five, plus the Freesound clips, and tested on the held-out one. Augmented copies are
never tested. Inside training, the validation split keeps all clips of one recording on the same side.

| Session | Recordings |
| --- | --- |
| 12 Nov, 12h | metal 73 |
| 12 Nov, 13h | plastic 71 |
| 21 Nov, 09h | glass 41, paper 75 |
| 21 Nov, 10h | glass 32, noise 8 |
| 21 Nov, 11h | glass 17, metal 15, paper 22 |
| 21 Nov, 12h | plastic 57, paper 4, noise 7 |

### Why this split is harsh, and still not enough

Sessions and materials are tangled together. Holding out 12 Nov 12h removes a large share of the
phone recordings of metal from training. That makes the score pessimistic for metal and plastic. In the other direction, everything was
recorded on one phone, so the score says nothing about other phones. "Session" is also only our proxy
for a room, because the source does not name one.

## Demo samples

Three recordings per material in `public/samples`, picked at random with a fixed seed **before** any model
was trained, among ten-second recordings with one clean, isolated drop. The whole recording each came from
is left out of the shipped model's training.

## Recording your own (do this before the demo)

In the Lab, one session per bin and room, named like `kitchen-bin-A`.

| | Aim for |
| --- | --- |
| Environments | 4 or more bins in different rooms |
| Items | 5 or more different items per material, in **every** session |
| Drops | 10 or more per material per session |
| Heights | rim height and about 30 cm above it |
| Fill | an empty bin and a half-full one |
| Background | lid slams, knocks, footsteps, bags, 5 s room noise per session |
| Phones | at least two models |

Covering every material in every session is what the public dataset lacks, and it matters more than the
number of clips. Log what you did here:

| Session | Bin | Room | Phone | Items | Drops | Heights |
| --- | --- | --- | --- | --- | --- | --- |
| `{{SESSION}}` | | | | | | |

Export the zip from Lab > Data. It contains WAV clips and a `labels.json`.
