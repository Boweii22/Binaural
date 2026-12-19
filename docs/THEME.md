# Rethinking waste: the theme, the metric, the pilot

## The problem

Recycling fails at the bin. One item in the wrong place can spoil what is around it: glass shards in
paper, food on card. Sorting plants find the mistake hours or days later, and the household never hears
about it. Binaural puts the feedback at the only moment the mistake can still be undone.

Figures for the write-up (fill these in with a source; do not submit without one):

- `{{STAT_1}}`: share of household recycling rejected for contamination. Source: `{{SOURCE_1}}`
- `{{STAT_2}}`: yearly cost of contamination to a council. Source: `{{SOURCE_2}}`
- `{{STAT_3}}`: share of contamination that is glass in mixed recycling. Source: `{{SOURCE_3}}`

The same slots are editable on the app's Impact page. They stay marked as placeholders until both the
figure and the link are present.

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
