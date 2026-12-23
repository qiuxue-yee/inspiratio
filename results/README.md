# results: freeze and blind-grading records

> Tamper-evident records of the freeze and the one-shot blind test. Do not edit; most of
> these files are frozen (see `config/frozen-manifest.json`).

| File | Contents |
|---|---|
| `freeze.json` 🔒 | The frozen model (E028), parameters, numbers of trees, resampling seeds, interval factor |
| `submission.parquet` 🔒 | The sealed blind-grading answer sheet: submitted after the freeze and before the test data was seen |
| `final-test/` | Raw output of the GitHub Actions grader: scores, provenance record, SHA256 of the locked data |
| `expected/` | Expected hashes for the reproduction check (`pipeline.py` uses them to verify that a rerun matches bit for bit) |

## How the blind test was run

The 2012-2013 VIIRS data and all VIIRS data of the three holdout regions were kept off the development machine.
The estimates in `submission.parquet` were sealed first: their SHA256 is in `config/frozen-manifest.json`.
Then a person pushed the tag `final-test`, which started one GitHub Actions job. The job

1. stopped if results already existed on any branch, so the test could not be repeated;
2. checked every frozen file against the manifest;
3. downloaded the locked VIIRS files from NASA FIRMS onto GitHub's machine;
4. scored the sealed estimates with the frozen `harmonization/final_test.py`;
5. committed the scores.

It ran on 2026-11-04 at 03:50 UTC in the team's private working repository. The workflow is not copied here, so it can
never start from this repository. It can be read in the
[team repository](https://github.com/team-inspiratio/inspiratio-space-apps-2026-challenge/blob/285e82c/.github/workflows/grader.yml). Its hash stays in the manifest, so
`tools/guardrails.py check` reports that one file as missing.

The commits here are dated 14 November 2026 because that is when the work was copied into the public team repository.
The order "rules first, test later" is recorded in the private repository: the pre-registration commit is dated
3 November 2026, 19:04 UTC.

The readable version of the scores is in [`reports/final-test.md`](../reports/final-test.md).
