"""Gera o arquivo PMTiles com os pontos dos sites, cortados em blocos por nivel de zoom.

O navegador baixa so os blocos da area visivel e filtra pelas propriedades de cada ponto.
"""
import gzip

import mapbox_vector_tile
import numpy as np
import shapely
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

CAMADA = "sites"
EXTENSAO = 4096  # coordenadas dentro de cada bloco
ZOOM_MAXIMO = 12  # cerca de 2,4 m por unidade; acima disso o mapa amplia o mesmo bloco
BITS_DA_EXTENSAO = EXTENSAO.bit_length() - 1


def _posicoes(lon, lat):
    """Coordenadas inteiras em Web Mercator, na grade do zoom maximo."""
    lon, lat = np.asarray(lon, dtype=float), np.radians(np.asarray(lat, dtype=float))
    x = (lon + 180) / 360
    y = (1 - np.arcsinh(np.tan(lat)) / np.pi) / 2
    lado = EXTENSAO << ZOOM_MAXIMO
    return ((np.clip(v * lado, 0, lado - 1)).astype(np.int64) for v in (x, y))


def vizinhos_abaixo(sites):
    """Para cada site, as tecnologias dos sites do mesmo local desenhados por dentro dele.

    Devolve dicionarios {"b<operadora>": ms}, com o "ms" de cada um (combinacoes de tecnologia das
    ERBs). Sao as operadoras de indice maior no mesmo local; o mapa usa isso para abrir os aneis conforme o filtro.
    """
    locais = {}
    for site in sites:
        locais.setdefault(site["local"], []).append(site)
    return [{f"b{outro['op']}": outro["ms"] for outro in locais[site["local"]] if outro["op"] > site["op"]}
            for site in sites]


def escrever(sites, destino, zoom_maximo=ZOOM_MAXIMO):
    """Grava os blocos. Cada site e um dicionario com lat, lon, local e as propriedades do ponto.

    A posicao na lista vira a propriedade "i", a mesma posicao do site em sites.json.
    """
    x, y = _posicoes([s["lon"] for s in sites], [s["lat"] for s in sites])
    propriedades = [
        {"i": i, **{k: v for k, v in site.items() if k not in ("lat", "lon", "local")}, **abaixo}
        for i, (site, abaixo) in enumerate(zip(sites, vizinhos_abaixo(sites)))
    ]
    quantidade = 0
    with open(destino, "wb") as arquivo:
        escritor = Writer(arquivo)
        for z in range(zoom_maximo + 1):
            desloca = ZOOM_MAXIMO - z
            px, py = x >> desloca, y >> desloca
            tx, ty = px >> BITS_DA_EXTENSAO, py >> BITS_DA_EXTENSAO
            pontos = shapely.points(px & (EXTENSAO - 1), py & (EXTENSAO - 1))
            blocos = {}
            for i, chave in enumerate(zip(tx.tolist(), ty.tolist())):
                blocos.setdefault(chave, []).append(i)
            # o formato fica mais compacto com os blocos gravados na ordem do identificador
            for tileid, indices in sorted((zxy_to_tileid(z, *chave), v) for chave, v in blocos.items()):
                dados = mapbox_vector_tile.encode(
                    [{"name": CAMADA, "features": [
                        {"geometry": pontos[i], "properties": propriedades[i]} for i in indices]}],
                    default_options={"y_coord_down": True, "extents": EXTENSAO})
                escritor.write_tile(tileid, gzip.compress(dados, mtime=0))
                quantidade += 1
        lons, lats = [s["lon"] for s in sites], [s["lat"] for s in sites]
        escritor.finalize({
            "tile_type": TileType.MVT,
            "tile_compression": Compression.GZIP,
            "min_lon_e7": int(min(lons) * 1e7), "min_lat_e7": int(min(lats) * 1e7),
            "max_lon_e7": int(max(lons) * 1e7), "max_lat_e7": int(max(lats) * 1e7),
            "center_zoom": 4, "center_lon_e7": int(-52 * 1e7), "center_lat_e7": int(-15 * 1e7),
        }, {"vector_layers": [{"id": CAMADA, "fields": {}, "minzoom": 0, "maxzoom": zoom_maximo}]})
    return quantidade
