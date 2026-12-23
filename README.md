# Inspiratio

A monthly record of satellite fire detections for the whole world, November 2000 to October 2026, with two generations of NASA sensors put on one scale.

[Open the website](https://qiuxue-yee.github.io/inspiratio/) · [Download the data](#download-the-data) · [中文](README.zh.md)

[![From the film: joined as they are, the two records jump almost sixfold between 2011 and 2014](docs/images/film-loop.webp)](https://qiuxue-yee.github.io/inspiratio/film/inspiratio.mp4)

*Joined as they are, the two records jump almost sixfold. The planet did not catch fire; the camera got sharper. [Watch the film](https://qiuxue-yee.github.io/inspiratio/film/inspiratio.mp4) (1 min).*

## The problem

NASA has counted fires from space since 2000. Until 2012 the counts came from MODIS, whose pixels are 1 km wide. Then came VIIRS, with 375 m pixels, and it sees many more small fires. In southern Africa, VIIRS records [4.8 to 5.6 times](reports/validation.md) as many detections as the Aqua MODIS sensor for the same fires.

If you join the two records as they are, fire seems to explode in 2012. You cannot compare a fire season in 2005 with one in 2020. This project removes that jump.

![Monthly fire detections in southern Africa. When the MODIS record is joined to the VIIRS record as it is, the count jumps about five times in 2012.](reports/figures/d1-1-problem.png)

*Southern Africa, log scale. The solid line joins the old sensor to the new one with no correction. The dashed line is the old sensor carrying on after 2012: the fires did not change, the sensor did.*

## How it works

1. **Clean.** 529 million detections from four satellites, 444 million after quality control ([cleaning report](reports/cleaning.md)).
2. **Grid.** Count them by month in cells of 0.25° (about 28 km at the equator).
3. **Learn the difference.** From 2014 to 2021 both sensors were flying. A two-stage LightGBM model learns what VIIRS would count from MODIS data, latitude and calendar month. The first stage decides whether VIIRS would see any fire, the second how many. It won out of [37 logged experiments](harmonization/experiments.csv).
4. **Redraw the early years.** The model estimates every month up to 2013. From 2014 on, the record uses real VIIRS counts, except in the three test regions, where every month is an estimate. In 12 months when the first VIIRS satellite had gaps, scaled counts from the second one (NOAA-20) are used. Each value is labelled with its source.
5. **Test once.** The scoring rules were [written down and frozen](docs/preregistration.md) before any model was trained. The VIIRS data for the test years and test regions was never kept on the development machine. One cloud job fetched it, scored the sealed estimates and could not be run again ([how the test was run](results/README.md)).

## Results

The error score is MALE, the average gap between estimate and truth on a log scale. Lower is better. The baseline is a simple ratio: the MODIS count times a fixed factor for each cell and calendar month.

| Test | This model | Simple ratio | Difference | Source |
|---|---:|---:|---:|---|
| Blind test, three training regions, 2012–2013 | 0.258 | 0.332 | 22% lower | [final-test.md](reports/final-test.md) |
| Blind test, three regions never used in training, 2012–2021 | 0.644 | 0.857 | 25% lower | [final-test.md](reports/final-test.md) |
| Global model, validation years 2014–2017 | 0.534 | 0.619 | 14% lower | [global-scores.md](reports/global-scores.md) |

- The false jump is gone. The world total is 16.0 million detections in 2013 (model) and 16.6 million in 2014 (observed) ([global-review.md](reports/global-review.md)).
- An independent check agrees. Detections per km² of burned area stay level across 2012 in southern Africa, 2.77 before and 2.92 after. Without the correction they jump about five times ([validation.md](reports/validation.md)).

## Limits

- **The published global data was not blind-tested.** The blind test scored a model trained on three regions: California, Córdoba in Argentina and southern Africa. For the global release the same model was trained again on world data. It has validation scores only.
- **It is not better everywhere.** The global model beats the simple ratio by 14% overall and in 10 of 14 world regions. It is worse in Central America (CEAM), Equatorial Asia (EQAS), northern South America (NHSA) and southern South America (SHSA) ([scores by region](reports/global-scores.md)).
- **New places are harder.** In the three regions the model had never seen, the blind-test error was 2.5 times larger. Yearly totals in central Siberia and the Indo-Gangetic Plain were 14% to 45% too low ([final-test.md](reports/final-test.md)).
- **The uncertainty ranges are wide.** They were stretched by a factor of 16.75 to cover 90% of the validation months. Read them as a rough range ([data-interface-global.md](docs/data-interface-global.md)).
- **2012 and 2013 are estimates everywhere,** because those VIIRS years were kept for the test.
- **A detection is not a fire.** One fire gives many detections. The numbers do not measure burned area, emissions or danger.

## Download the data

The main table is [`dataset_global-v1.parquet`](https://github.com/qiuxue-yee/inspiratio/releases/download/global-v1/dataset_global-v1.parquet) (201 MB): 278,192 cells × 312 months, 86.8 million rows.

```python
import pandas as pd
df = pd.read_parquet("dataset_global-v1.parquet", columns=["month", "est"], filters=[("region", "==", "AUST")])
print(df.groupby("month")["est"].sum())
```

This needs `pandas` and `pyarrow`. It prints the monthly total for Australia and New Zealand, without the northern Australia test region, which has its own code. `est` is the harmonized count. The [data interface](docs/data-interface.md#2-basic-units-and-fields-dataset_v1parquet) explains every column and the [data card](docs/data-card.md) covers sources and proper use.

The [full release](https://github.com/qiuxue-yee/inspiratio/releases/tag/global-v1) (1.3 GB) adds a CSV version, regional totals, the website files, resampled estimates and checksums. The data is under [CC BY 4.0](LICENSE-DATA).

## Run it

**Website** (Node 22):

```bash
npm ci
npm run dev       # http://localhost:5173
npm test          # science, geography and anomaly-rule tests
npm run build     # static site in dist/
```

**Pipeline** (Python 3.12 with [uv](https://docs.astral.sh/uv/)):

```bash
uv sync
uv run pytest
uv run python -X utf8 pipeline.py list     # the stages
uv run python -X utf8 pipeline.py all      # rebuild from the raw NASA files
uv run python -X utf8 pipeline.py global   # then the global version
```

A full rebuild needs about 50 GB of disk and a free [FIRMS key](https://firms.modaps.eosdis.nasa.gov/api/map_key/). Copy `.env.example` to `.env` and fill it in. The shortcut `--from-release` only works for the team, because it downloads a private file.

| Folder | Contents |
|---|---|
| [`harmonization/`](harmonization/README.md) | Download, cleaning, model and scoring code |
| [`reports/`](reports/README.md), [`results/`](results/README.md) | Reports, figures and the blind-test record |
| [`docs/`](docs/README.md) | Data card, column guide, decisions, how AI was used |
| `config/`, `tests/`, `tools/` | Frozen settings, tests, repository checks (`tools/*.mjs` is for the website) |
| `src/`, `public/`, `prep/`, `test/` | Website, its data, and the scripts that prepare it |

## What I did

I was responsible for the data and algorithm side of the project: the download and cleaning of the records, the model, the blind test, the global version, and this website. I approved the three hold-out regions, reviewed the scoring code before it was frozen, and settled the budget and the release decisions ([decision records](docs/decisions/)).

Built with [Team Inspiratio](https://github.com/team-inspiratio/inspiratio-space-apps-2026-challenge) for the NASA Space Apps Challenge 2026, *Harmonization of MODIS and VIIRS Hot Spots*. Teammates translated many of the documents into English. The team repository has the full submission.

## License and sources

Code: [MIT](LICENSE). Data: [CC BY 4.0](LICENSE-DATA).

Fire detections come from [NASA FIRMS](https://www.earthdata.nasa.gov/firms), burned area from GFED4.1s. Map outlines are from Natural Earth. The night globe and the film use NASA Blue Marble, Worldview and GIBS imagery; the narrator is a synthetic voice (Kokoro-82M). The zoomed-in base maps are © Esri, HERE, Garmin and © OpenStreetMap contributors.
