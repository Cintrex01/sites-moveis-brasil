"""Gera o PMTiles com as cunhas de direcao das antenas (um setor = azimute e abertura do feixe).

A cunha mostra para onde a antena aponta, com comprimento fixo: nao representa alcance de sinal.
So existe no zoom 14, e o mapa a amplia acima disso.
"""
import gzip
import math

import mapbox_vector_tile
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from shapely.geometry import Polygon

CAMADA = "setores"
ZOOM = 14
EXTENSAO = 4096
COMPRIMENTO_M = 45
PASSO_GRAUS = 15


def _mercator(lon, lat):
    """Posicao em Web Mercator no zoom, em unidades de bloco (parte inteira = bloco)."""
    n = 1 << ZOOM
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


def cunha(lat, lon, azimute, abertura, comprimento=COMPRIMENTO_M):
    """Vertices (lon, lat) da cunha: o apice na antena e um arco de raio fixo."""
    graus = max(2, math.ceil(abertura / PASSO_GRAUS))
    pontos = [(lon, lat)]
    for k in range(graus + 1):
        a = math.radians(azimute - abertura / 2 + abertura * k / graus)
        pontos.append((lon + comprimento * math.sin(a) / (111320 * math.cos(math.radians(lat))),
                       lat + comprimento * math.cos(a) / 110540))
    return pontos


def escrever(setores, destino):
    """Cada setor: lat, lon, azimute, abertura e as propriedades que o mapa filtra. Devolve os blocos gravados."""
    blocos = {}
    for setor in setores:
        pontos = [_mercator(lon, lat) for lon, lat in cunha(setor["lat"], setor["lon"], setor["azimute"],
                                                              setor["abertura"])]
        xs, ys = [p[0] for p in pontos], [p[1] for p in pontos]
        propriedades = {k: v for k, v in setor.items() if k not in ("lat", "lon")}
        # a cunha entra em todo bloco que ela toca, para nao ser cortada na divisa
        for tx in range(math.floor(min(xs)), math.floor(max(xs)) + 1):
            for ty in range(math.floor(min(ys)), math.floor(max(ys)) + 1):
                geometria = Polygon([((x - tx) * EXTENSAO, (y - ty) * EXTENSAO) for x, y in pontos])
                blocos.setdefault((tx, ty), []).append({"geometry": geometria, "properties": propriedades})
    with open(destino, "wb") as arquivo:
        escritor = Writer(arquivo)
        for tileid, itens in sorted((zxy_to_tileid(ZOOM, tx, ty), v) for (tx, ty), v in blocos.items()):
            dados = mapbox_vector_tile.encode(
                [{"name": CAMADA, "features": itens}],
                default_options={"y_coord_down": True, "extents": EXTENSAO})
            escritor.write_tile(tileid, gzip.compress(dados, mtime=0))
        lons = [s["lon"] for s in setores] or [0]
        lats = [s["lat"] for s in setores] or [0]
        escritor.finalize({
            "tile_type": TileType.MVT, "tile_compression": Compression.GZIP,
            "min_lon_e7": int(min(lons) * 1e7), "min_lat_e7": int(min(lats) * 1e7),
            "max_lon_e7": int(max(lons) * 1e7), "max_lat_e7": int(max(lats) * 1e7),
            "center_zoom": ZOOM, "center_lon_e7": int(-52 * 1e7), "center_lat_e7": int(-15 * 1e7),
        }, {"vector_layers": [{"id": CAMADA, "fields": {}, "minzoom": ZOOM, "maxzoom": ZOOM}]})
    return len(blocos)
