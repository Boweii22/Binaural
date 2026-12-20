# Rethinking waste: the theme, the metric, the pilot

## The problem

Recycling fails at the bin. One item in the wrong place can spoil what is around it: glass shards in
paper, food on card. Sorting plants find the mistake hours or days later, and the household never hears
about it. Binaural puts the feedback at the only moment the mistake can still be undone.

The scale of it in the UK:

- **525,000 tonnes** of household recycling were rejected at the point of sorting in 2019/20, at an extra
  cost of **over £48 million a year** (Local Government Association,
  [reported by Circular Online](https://www.circularonline.co.uk/news/over-half-a-million-tonnes-of-recycling-rejected-due-to-contamination-lga/)).
- **Four in five UK households** put things in their recycling that are not collected locally. Drinking and
  cookware glass is among the most common ([WRAP Recycling Tracker, 2020](https://wrap.org.uk/content/recycling-tracker-report-0)).

We found no reliable published figure for how much contamination is glass, so we do not quote one.

## The target metric

**Household contamination rate** = wrong-bin items / all classified items, per week.

"Not sure" events are left out of the rate and shown beside it. Hiding them would make the number look
better than it is. The code is `contamination()` in `src/store/stats.ts`.

## The four-week pilot

1. **Set up.** Mount the phone, choose the region and bin, run the calibration wizard.
2. **Weeks 1 and 2: baseline.** Turn on Silent mode. Every item is logged and nobody is alerted.
3. **Weeks 3 and 4: live.** Turn Silent mode off. Nothing else changes.
4. **Every week: audit.** Empty the bin by hand and count items per material and per mistake. Compare
   with the device's log for the same days.

The Impact page splits the log into the two halves by itself. Demo data is never counted.

### What would count as success

Agree the threshold before starting. A sensible plan compares each household with itself and reports
the spread across households, not only the average.

### What could mislead us

- **Detector error.** If the model is wrong more often for one material, the rate is biased. The audit
  measures this, and the rate should be corrected with it.
- **Novelty.** Any new gadget changes behaviour for a week. A longer live phase separates habit from
  curiosity.
- **Observation.** People who know they are being logged may sort better even in silent mode.
- **Missed items.** Soft items make little sound, so film and packets are undercounted in both halves.

## Why it can be deployed

- A retired phone and some tape. No account, server, subscription or network once installed.
- No camera. In Bin mode the audio is analysed in memory and not stored.
- Rules are a JSON file per region, so a council's instructions can be added without touching the model.
- A purpose-built lid (ESP32 and an I2S microphone, about £8 in parts by our own estimate) is future
  work, not something that exists today.
