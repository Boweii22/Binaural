# Dataset

## What the bundled model was trained on

The starter model uses a public dataset, not recordings by this team:

> **Mini Project - Sorting Trash**, Amanda Johansen, Edge Impulse project 574071, Apache-2.0.
> https://studio.edgeimpulse.com/public/574071/live

It holds 422 phone recordings (16 kHz, mono) of glass, metal, plastic, paper and noise, made on one phone
on 12 and 21 November 2024. Most last one second; 66 last ten seconds and contain several drops. The
source does not document the items, bins, rooms or drop heights.

`npm run fetch-dataset` downloads it to `data/raw`. The audio is not committed, apart from the demo
samples in `public/samples`.

## How clips are made

`scripts/train-default.ts` runs the app's own onset detector over every recording and cuts one second
per impact (100 ms before, 900 ms after). It fired on 397 of the 407 drop recordings, and found several
drops in most of the ten-second ones, giving 1,002 drop clips. Noise recordings also give a clip every
two seconds, for 134 background clips and 1,136 in total.

Many source files end before the second is up. The gap is filled with that recording's own quietest
100 ms, mirrored, not digital silence. This is a compromise: where the fill starts differs by recording,
and a model could pick up on that.

## The evaluation split

**Leave one session out.** A session is one hour of one day. Each of the six sessions is held out in
turn; a fresh head is trained on the other five and tested on the held-out one. Augmented copies are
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

Sessions and materials are tangled together. Holding out 12 Nov 12h removes most of the metal from
training. That makes the score pessimistic for metal and plastic. In the other direction, everything was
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
