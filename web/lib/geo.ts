// Geometria do mapa (logica pura).
import type { Geometry, Position } from "geojson";
import type { Sites } from "./filtro.ts";

function aneisExternos(g: Geometry): Position[][] {
  if (g.type === "Polygon") return [g.coordinates[0]];
  if (g.type === "MultiPolygon") return g.coordinates.map((p) => p[0]);
  return [];
}

/** Centroide do maior poligono, onde fica o circulo proporcional da area. */
export function centro(g: Geometry): Position | null {
  let melhor: Position | null = null;
  let maiorArea = 0;
  for (const anel of aneisExternos(g)) {
    let area = 0;
    let x = 0;
    let y = 0;
    // coordenadas relativas ao primeiro vertice evitam perda de precisao
    const [x0, y0] = anel[0];
    for (let i = 0; i + 1 < anel.length; i++) {
      const [ax, ay] = [anel[i][0] - x0, anel[i][1] - y0];
      const [bx, by] = [anel[i + 1][0] - x0, anel[i + 1][1] - y0];
      const cruz = ax * by - bx * ay;
      area += cruz;
      x += (ax + bx) * cruz;
      y += (ay + by) * cruz;
    }
    if (Math.abs(area) > maiorArea) {
      maiorArea = Math.abs(area);
      melhor = [x0 + x / (3 * area), y0 + y / (3 * area)];
    }
  }
  return melhor;
}

/** Raio do circulo cuja AREA e proporcional ao valor. */
export function raioProporcional(valor: number, maximo: number, raioMaximo: number): number {
  return valor > 0 && maximo > 0 ? Math.max(2, raioMaximo * Math.sqrt(valor / maximo)) : 0;
}

/**
 * Sites no mesmo local viram aneis concentricos: o primeiro da lista de operadoras fica por
 * fora (maior) e os seguintes por dentro, para todas as cores aparecerem.
 */
export function escalasDosPontos(sites: Sites, indices: number[]): Map<number, number> {
  const porLocal = new Map<number, number[]>();
  for (const i of indices) {
    const grupo = porLocal.get(sites.local[i]);
    if (grupo) grupo.push(i);
    else porLocal.set(sites.local[i], [i]);
  }
  const escalas = new Map<number, number>();
  for (const grupo of porLocal.values()) {
    grupo.sort((a, b) => sites.op[a] - sites.op[b]);
    grupo.forEach((i, k) => escalas.set(i, 1 + 0.8 * (grupo.length - 1 - k)));
  }
  return escalas;
}

/** Endereco do Google Maps com um marcador na coordenada. */
export function linkGoogleMaps(lat: number, lon: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat}%2C${lon}`;
}

export interface Desenho {
  largura: number;
  altura: number;
  caminho: (g: Geometry) => string; // atributo "d" de um path SVG
}

/** Projecao plana simples para os mapas pequenos, corrigindo a largura pela latitude media. */
export function projetar(geometrias: Geometry[], largura = 300): Desenho {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const g of geometrias) {
    for (const anel of aneisExternos(g)) {
      for (const [x, y] of anel) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (minX > maxX) return { largura, altura: largura, caminho: () => "" };
  const achatamento = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const escala = largura / ((maxX - minX) * achatamento);
  const ponto = ([x, y]: Position) =>
    `${((x - minX) * achatamento * escala).toFixed(1)},${((maxY - y) * escala).toFixed(1)}`;
  return {
    largura,
    altura: Math.ceil((maxY - minY) * escala),
    caminho: (g) => {
      const aneis = g.type === "Polygon" ? g.coordinates
        : g.type === "MultiPolygon" ? g.coordinates.flat() : [];
      return aneis.map((a) => `M${a.map(ponto).join("L")}Z`).join("");
    },
  };
}
