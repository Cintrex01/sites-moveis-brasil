import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from setores_tiles import cunha, escrever  # noqa: E402


def test_wedge_points_in_the_azimuth_direction():
    # azimute 90 = leste: a ponta do arco fica a leste, na mesma latitude
    pontos = cunha(-23.5, -46.6, 90, 10, comprimento=100)
    assert pontos[0] == (-46.6, -23.5)
    lon, lat = pontos[len(pontos) // 2]
    assert lon > -46.6 and abs(lat + 23.5) < 0.0001
    metros = (lon + 46.6) * 111320 * math.cos(math.radians(23.5))
    assert 95 < metros < 101


def test_writes_tiles_for_each_wedge(tmp_path):
    setores = [{"lat": -23.5, "lon": -46.6, "azimute": a, "abertura": 65, "op": 0, "ms": 4} for a in (0, 120, 240)]
    assert escrever(setores, tmp_path / "s.pmtiles") >= 1
    assert (tmp_path / "s.pmtiles").stat().st_size > 0
