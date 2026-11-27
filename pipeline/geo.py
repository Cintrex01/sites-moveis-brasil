"""Confere se a coordenada de um site cai dentro do municipio declarado."""
import json
from pathlib import Path

import numpy as np

METERS_PER_DEGREE = 111_320


def load_polygons(path):
    """codigo do municipio -> array (n, 4) com os segmentos x1, y1, x2, y2 de todos os aneis."""
    features = json.loads(Path(path).read_text(encoding="utf-8"))["features"]
    polygons = {}
    for feature in features:
        geometry = feature["geometry"]
        parts = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            parts = [parts]
        segments = [np.hstack([ring[:-1], ring[1:]])
                    for part in parts for ring in (np.asarray(r, dtype=float) for r in part)]
        polygons[feature["properties"]["codarea"]] = np.vstack(segments)
    return polygons


def distance_outside(lon, lat, segments):
    """Distancia em metros ate o poligono: 0 para quem esta dentro."""
    x1, y1, x2, y2 = segments.T
    # regra par-impar sobre todos os aneis, o que trata buracos e ilhas
    crosses = (y1 > lat) != (y2 > lat)
    with np.errstate(divide="ignore", invalid="ignore"):
        at = x1 + (lat - y1) * (x2 - x1) / (y2 - y1)
    if np.count_nonzero(crosses & (lon < at)) % 2 == 1:
        return 0.0
    # projecao plana local, suficiente para distancias curtas
    scale = np.cos(np.radians(lat))
    ax, ay = (x1 - lon) * scale, y1 - lat
    dx, dy = (x2 - x1) * scale, y2 - y1
    length = dx * dx + dy * dy
    t = np.clip(-(ax * dx + ay * dy) / np.where(length == 0, 1, length), 0, 1)
    nearest = np.hypot(ax + t * dx, ay + t * dy).min()
    return float(nearest * METERS_PER_DEGREE)


def distances(sites, polygons):
    """sites: (site_id, codigo, lat, lon). Retorna (site_id, metros) ou None sem poligono."""
    return [(site, distance_outside(lon, lat, polygons[code]) if code in polygons else None)
            for site, code, lat, lon in sites]
