# Inspiratio

**One fire record across two generations of satellites.**
A harmonized monthly record of satellite fire detections, November 2000 – October 2026, on a single VIIRS scale,
for any place on Earth. Built for the NASA Space Apps Challenge 2026
(*Harmonization of MODIS and VIIRS Hot Spots*) by Team Inspiratio.

**Live site:** https://qiuxue-yee.github.io/inspiratio/

## What it does

- Tells the story of the 2012 seam (MODIS → VIIRS), the harmonization model and its one-time blind test.
- Lets you pick any region, draw a box or enter coordinates, then read a 26-year burn calendar, compare a month with
  the same month in earlier years, see what MODIS saw, what the model estimates and what VIIRS saw,
  and download monthly or per-cell CSV, a calendar image or a shareable link.

## Data

The site ships the published `global-v1` release (CC BY 4.0): monthly VIIRS-equivalent fire detections on a 0.25° grid,
derived from NASA FIRMS active-fire data (MODIS Collection 6.1 Terra/Aqua, VIIRS 375 m S-NPP and NOAA-20).
Values are counts of satellite fire detections, not fire events, burned area or fire danger.
Map layers: Natural Earth (public domain); zoomed-in basemaps © Esri, HERE, Garmin and © OpenStreetMap contributors.

`prep/` holds the scripts that build the map assets in `public/` from the release.

## Develop

```bash
npm ci
npm run dev       # http://localhost:5173
npm test          # science and anomaly-rule tests
npm run build     # static site in dist/
```

Pushing to `main` builds and deploys the site with GitHub Actions (`.github/workflows/pages.yml`).

AI coding assistants (Claude Code) were used to build this site, under human review.
