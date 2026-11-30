import gzip
import sys
from pathlib import Path

import mapbox_vector_tile
from pmtiles.reader import MmapSource, Reader

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from blocos import EXTENSAO, escrever, vizinhos_abaixo  # noqa: E402


def site(local, op, mask, lat=-23.55, lon=-46.63):
    return {"lat": lat, "lon": lon, "local": local, "op": op, "mask": mask, "uf": "SP"}


SITES = [site(0, 0, 12), site(0, 2, 4), site(0, 5, 8), site(1, 1, 3, lat=-3.1, lon=-60.0)]


def test_neighbours_below_are_higher_operator_indices_at_the_same_place():
    assert vizinhos_abaixo(SITES) == [{"b2": 4, "b5": 8}, {"b5": 8}, {}, {}]


def decode(reader, z, x, y):
    data = reader.get(z, x, y)
    layer = mapbox_vector_tile.decode(gzip.decompress(data), default_options={"y_coord_down": True})["sites"]
    return {f["properties"]["i"]: (f["geometry"]["coordinates"], f["properties"]) for f in layer["features"]}


def test_every_site_is_in_each_zoom_with_its_position_and_properties(tmp_path):
    path = tmp_path / "sites.pmtiles"
    escrever(SITES, path, zoom_maximo=2)
    with path.open("rb") as f:
        reader = Reader(MmapSource(f))
        assert (reader.header()["min_zoom"], reader.header()["max_zoom"]) == (0, 2)
        world = decode(reader, 0, 0, 0)
        assert sorted(world) == [0, 1, 2, 3]
        assert world[0][1] == {"i": 0, "op": 0, "mask": 12, "uf": "SP", "b2": 4, "b5": 8}
        # Sao Paulo em Web Mercator: x = 0,3705 e y = 0,5668 do mundo
        x, y = world[0][0]
        assert abs(x / EXTENSAO - 0.3705) < 0.001 and abs(y / EXTENSAO - 0.5668) < 0.001
        assert sorted(decode(reader, 2, 1, 2)) == [0, 1, 2, 3]
        assert reader.get(2, 3, 0) is None
