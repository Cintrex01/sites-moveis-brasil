import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from geo import distance_outside, distances, load_polygons  # noqa: E402


def square(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]


@pytest.fixture
def polygons(tmp_path):
    features = [
        # quadrado com um buraco no meio
        {"properties": {"codarea": "1"}, "geometry": {
            "type": "Polygon", "coordinates": [square(0, 0, 1, 1), square(0.4, 0.4, 0.6, 0.6)]}},
        # duas ilhas
        {"properties": {"codarea": "2"}, "geometry": {
            "type": "MultiPolygon", "coordinates": [[square(2, 0, 3, 1)], [square(4, 0, 5, 1)]]}},
    ]
    path = tmp_path / "malha.geojson"
    path.write_text(json.dumps({"features": features}))
    return load_polygons(path)


def test_inside_hole_and_outside(polygons):
    assert distance_outside(0.2, 0.2, polygons["1"]) == 0
    assert distance_outside(0.5, 0.45, polygons["1"]) == pytest.approx(0.05 * 111_320, rel=0.01)
    assert distance_outside(0.5, 1.01, polygons["1"]) == pytest.approx(0.01 * 111_320, rel=0.01)


def test_multipolygon_and_unknown_city(polygons):
    result = dict(distances([("a", "2", 0.5, 4.5), ("b", "2", 0.5, 3.5), ("c", "9", 0, 0)], polygons))
    assert result["a"] == 0
    assert result["b"] > 50_000
    assert result["c"] is None
