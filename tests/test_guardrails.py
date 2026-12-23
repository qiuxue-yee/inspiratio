"""Smoke tests for the repository guardrails."""

import datetime as dt
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import guardrails  # noqa: E402

FAKE_KEY = "0123456789abcdef" * 2


@pytest.mark.parametrize(
    "command",
    [
        "curl -O https://firms.modaps.eosdis.nasa.gov/data/annual/viirs-snpp_2012_all.zip",
        "wget https://example.org/SUOMI_VIIRS_C2_Global_2013.zip",
        "python -c \"requests.get('https://firms.modaps.eosdis.nasa.gov/api/area/csv/K/"
        "VIIRS_SNPP_SP/world/10/2013-06-01')\"",
    ],
)
def test_locked_downloads_are_detected(command):
    assert guardrails.locked_download_reason(command)


@pytest.mark.parametrize(
    "command",
    [
        "curl -O https://firms.modaps.eosdis.nasa.gov/data/annual/viirs-snpp_2014_all.zip",
        "curl -O https://firms.modaps.eosdis.nasa.gov/data/annual/modis_2012_all.zip",
        'SNPP_START = "2012-01-20"  # constant only',
    ],
)
def test_allowed_requests_pass(command):
    assert guardrails.locked_download_reason(command) is None


def test_assert_download_allowed():
    with pytest.raises(guardrails.LockedDataError):
        guardrails.assert_download_allowed(
            "VIIRS_SNPP_SP", dt.date(2011, 12, 1), dt.date(2012, 2, 1)
        )
    guardrails.assert_download_allowed("VIIRS_SNPP_SP", dt.date(2014, 1, 1), dt.date(2014, 12, 31))
    guardrails.assert_download_allowed("MODIS_SP", dt.date(2012, 1, 1), dt.date(2013, 12, 31))
    guardrails.assert_download_allowed("VIIRS_NOAA20_SP", dt.date(2018, 4, 1), dt.date(2018, 5, 1))


def test_banned_features_are_detected(tmp_path, monkeypatch):
    features = tmp_path / "features.json"
    features.write_text(json.dumps(["modis_count", "frp_p75", "year", "viirs_count"]))
    monkeypatch.setattr(guardrails, "FEATURES", features)
    assert guardrails.check_features() == [
        "banned feature name: year",
        "banned feature name: viirs_count",
    ]


def test_map_key_pattern():
    assert guardrails.MAP_KEY_RE.search(f"FIRMS_MAP_KEY={FAKE_KEY}")
    assert guardrails.MAP_KEY_RE.search(f"/api/area/csv/{FAKE_KEY}/MODIS_SP/world/1")
    assert not guardrails.MAP_KEY_RE.search("/api/area/csv/{MAP_KEY}/MODIS_SP/world/1")


def test_frozen_hash_ignores_line_endings(tmp_path):
    a, b = tmp_path / "a.txt", tmp_path / "b.txt"
    a.write_bytes(b"x = 1\ny = 2\n")
    b.write_bytes(b"x = 1\r\ny = 2\r\n")
    assert guardrails.file_sha256(a) == guardrails.file_sha256(b)


def test_repository_passes_guardrails():
    # The one-time grading workflow stays in the team repository so that it can never run from here
    # (see results/README.md). Its recorded hash is kept; every other frozen file must be present.
    absent = "frozen file missing: .github/workflows/grader.yml"
    assert [e for e in guardrails.run_checks() if e != absent] == []
