"""Gera public/data/globo/mapa.json a partir do Natural Earth (domínio público)."""

import argparse
import base64
import hashlib
import json
import math
import tempfile
import urllib.request
from pathlib import Path

VERSAO = "5.1.2"
URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
    f"v{VERSAO}/geojson/ne_50m_admin_0_countries.geojson"
)
SHA256 = "3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb"
LARGURA = 2048
ALTURA = 1024
SAIDA = Path(__file__).resolve().parents[1] / "public" / "data" / "globo" / "mapa.json"


def baixar(destino: Path) -> bytes:
    if not destino.exists():
        with urllib.request.urlopen(URL, timeout=60) as resposta:
            destino.write_bytes(resposta.read())
    conteudo = destino.read_bytes()
    if hashlib.sha256(conteudo).hexdigest() != SHA256:
        raise SystemExit(f"Arquivo do Natural Earth difere da versão {VERSAO}.")
    return conteudo


def poligonos(geometria):
    if geometria["type"] == "Polygon":
        return [geometria["coordinates"]]
    if geometria["type"] == "MultiPolygon":
        return geometria["coordinates"]
    return []


def preencher(raster: bytearray, aneis, valor: int) -> None:
    passo_lat = 180 / ALTURA
    passo_lon = 360 / LARGURA
    linhas: dict[int, list[float]] = {}
    for anel in aneis:
        for (x1, y1), (x2, y2) in zip(anel, anel[1:]):
            if y1 == y2:
                continue
            baixo, alto = min(y1, y2), max(y1, y2)
            # Linhas cujo centro fica em [baixo, alto).
            primeira = max(0, math.ceil((90 - alto) / passo_lat - 0.5))
            ultima = min(ALTURA - 1, math.floor((90 - baixo) / passo_lat - 0.5))
            for linha in range(primeira, ultima + 1):
                lat = 90 - (linha + 0.5) * passo_lat
                if not baixo <= lat < alto:
                    continue
                linhas.setdefault(linha, []).append(x1 + (lat - y1) * (x2 - x1) / (y2 - y1))
    for linha, cortes in linhas.items():
        cortes.sort()
        base = linha * LARGURA
        for inicio, fim in zip(cortes[::2], cortes[1::2]):
            x0 = max(0, math.ceil((inicio + 180) / passo_lon - 0.5))
            x1 = min(LARGURA - 1, math.floor((fim + 180) / passo_lon - 0.5))
            if x1 >= x0:
                raster[base + x0 : base + x1 + 1] = bytes([valor]) * (x1 - x0 + 1)


def rle(raster: bytearray) -> bytes:
    saida = bytearray()
    atual, tamanho = raster[0], 0
    for valor in raster:
        if valor == atual:
            tamanho += 1
            continue
        saida.append(atual)
        saida += varint(tamanho)
        atual, tamanho = valor, 1
    saida.append(atual)
    saida += varint(tamanho)
    return bytes(saida)


def varint(numero: int) -> bytes:
    saida = bytearray()
    while True:
        byte = numero & 0x7F
        numero >>= 7
        saida.append(byte | (0x80 if numero else 0))
        if not numero:
            return bytes(saida)


def gerar(conteudo: bytes) -> dict:
    dados = json.loads(conteudo)
    feicoes = sorted(dados["features"], key=lambda f: f["properties"]["ADM0_A3"])
    if len(feicoes) > 255:
        raise SystemExit("Países demais para um byte por célula.")
    raster = bytearray(LARGURA * ALTURA)
    paises = []
    for indice, feicao in enumerate(feicoes, start=1):
        p = feicao["properties"]
        for aneis in poligonos(feicao["geometry"]):
            preencher(raster, aneis, indice)
        paises.append(
            {
                "id": p["ADM0_A3"],
                "nome": p["NAME_PT"] or p["NAME"],
                "rotulo": [round(p["LABEL_X"], 4), round(p["LABEL_Y"], 4)],
            }
        )
    return {
        "fonte": {
            "nome": "Natural Earth 1:50m Admin 0 – Countries",
            "versao": VERSAO,
            "url": URL,
            "sha256": SHA256,
            "licenca": "Domínio público",
        },
        "largura": LARGURA,
        "altura": ALTURA,
        "paises": paises,
        "mapa": base64.b64encode(rle(raster)).decode("ascii"),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fonte", type=Path, help="GeoJSON já baixado (opcional).")
    args = parser.parse_args()
    if args.fonte:
        conteudo = baixar(args.fonte)
    else:
        with tempfile.TemporaryDirectory() as pasta:
            conteudo = baixar(Path(pasta) / "paises.geojson")
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    SAIDA.write_text(json.dumps(gerar(conteudo), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Mapa gravado em {SAIDA.relative_to(SAIDA.parents[3])}.")


if __name__ == "__main__":
    main()
