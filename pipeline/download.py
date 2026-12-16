"""Baixa as fontes publicas da Anatel e do IBGE para data/raw."""
import gzip
import json
import re
import shutil
import urllib.request
import zipfile
from pathlib import Path

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"

ANATEL_ZIP = (
    "https://www.anatel.gov.br/dadosabertos/paineis_de_dados/"
    "outorga_e_licenciamento/estacoes_smp.zip"
)
CSV_NAME = "Estacoes_SMP.csv"
COVERAGE_ZIP = (
    "https://www.anatel.gov.br/dadosabertos/paineis_de_dados/infraestrutura/cobertura_movel.zip"
)
COVERAGE_CSV = "cobertura_municipios.csv"
IBGE = "https://servicodados.ibge.gov.br/api"
_MALHA = "formato=application/vnd.geo%2Bjson&qualidade=minima"
_MALHAS = f"{IBGE}/v4/malhas/paises/BR?formato=application/vnd.geo%2Bjson&intrarregiao=municipio"
IBGE_SOURCES = {
    "municipios.json": f"{IBGE}/v1/localidades/municipios",
    # tabela 6579, variavel 9324: populacao residente estimada (ultimo periodo)
    "populacao.json": f"{IBGE}/v3/agregados/6579/periodos/-1/variaveis/9324?localidades=N6[all]",
    "malha_ufs.geojson": f"{IBGE}/v4/malhas/paises/BR?{_MALHA}&intrarregiao=UF",
    "malha_municipios.geojson": f"{IBGE}/v4/malhas/paises/BR?{_MALHA}&intrarregiao=municipio",
    # contornos para o zoom no estado e para conferir as coordenadas dos sites
    "malha_detalhada.geojson": f"{_MALHAS}&qualidade=intermediaria",
    "malha_conferencia.geojson": f"{_MALHAS}&qualidade=maxima",
}


def _open(url, headers=None):
    request = urllib.request.Request(url, headers={"User-Agent": "etl-dados-abertos", **(headers or {})})
    return urllib.request.urlopen(request, timeout=300)


def download_zip(manifest, key, url, target):
    """Baixa o zip somente se o servidor tiver uma versao nova. Retorna True se baixou."""
    with _open(url) as response:
        version = {k: response.headers.get(k) for k in ("ETag", "Last-Modified", "Content-Length")}
        if target.exists() and manifest.get(key) == version:
            print(f"Anatel ({key}): sem versao nova")
            return False
        print(f"Anatel ({key}): baixando versao de {version['Last-Modified']}")
        partial = target.with_suffix(".part")
        with partial.open("wb") as out:
            shutil.copyfileobj(response, out, 1024 * 1024)
        expected = int(version["Content-Length"] or 0)
        if expected and partial.stat().st_size != expected:
            raise IOError(f"download incompleto: {partial.stat().st_size} de {expected} bytes")
        partial.replace(target)
    manifest[key] = version
    return True


def extract(archive_path, member, target):
    with zipfile.ZipFile(archive_path) as archive:
        partial = target.with_name(target.name + ".part")
        with archive.open(member) as source, partial.open("wb") as out:
            shutil.copyfileobj(source, out, 1024 * 1024)
        partial.replace(target)


def member_by_name(names, name):
    """A Anatel ja entregou o CSV na raiz do zip e dentro de uma pasta."""
    found = [n for n in names if n.rsplit("/", 1)[-1] == name]
    if len(found) != 1:
        raise ValueError(f"zip deveria ter um {name}, tem {len(found)}")
    return found[0]


def latest_coverage_member(names):
    """O zip traz um arquivo por trimestre: escolhe o mais recente por municipio."""
    found = sorted(n for n in names if re.fullmatch(r"Cobertura_\d{4}_\d{2}_Municipios\.csv", n))
    if not found:
        raise ValueError("zip de cobertura sem arquivo por municipio")
    return found[-1]


def download_anatel(manifest):
    target = RAW / "estacoes_smp.zip"
    if download_zip(manifest, "anatel", ANATEL_ZIP, target):
        (RAW / CSV_NAME).unlink(missing_ok=True)
    if not (RAW / CSV_NAME).exists():
        print("Anatel: extraindo CSV de estacoes")
        with zipfile.ZipFile(target) as archive:
            member = member_by_name(archive.namelist(), CSV_NAME)
        extract(target, member, RAW / CSV_NAME)


def download_coverage(manifest):
    target = RAW / "cobertura_movel.zip"
    changed = download_zip(manifest, "cobertura", COVERAGE_ZIP, target)
    if changed or not (RAW / COVERAGE_CSV).exists():
        with zipfile.ZipFile(target) as archive:
            member = latest_coverage_member(archive.namelist())
        print(f"Anatel: extraindo {member}")
        extract(target, member, RAW / COVERAGE_CSV)


def download_ibge():
    for name, url in IBGE_SOURCES.items():
        print(f"IBGE: baixando {name}")
        with _open(url) as response:
            body = response.read()
        if body[:2] == b"\x1f\x8b":  # a API pode responder comprimido mesmo sem pedir
            body = gzip.decompress(body)
        json.loads(body)  # falha cedo se a resposta nao for JSON
        (RAW / name).write_bytes(body)


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    manifest_path = RAW / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    download_anatel(manifest)
    manifest_path.write_text(json.dumps(manifest, indent=2))
    download_coverage(manifest)
    download_ibge()
    manifest_path.write_text(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
