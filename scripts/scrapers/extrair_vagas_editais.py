"""Extrai e normaliza o Anexo I (Quadro de Vagas) dos editais de intercâmbio da INT/UnB."""

from __future__ import annotations

import argparse
import io
import json
import re
import unicodedata
from pathlib import Path
from urllib.request import Request, urlopen

import pdfplumber
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
DESTINO_PADRAO = ROOT / "public" / "data" / "editais"
RESUMOS = json.loads(Path(__file__).with_name("proficiencias.json").read_text(encoding="utf-8"))

FONTES_VAGAS = {
    "edital-int-n-7-2026": {
        "tipo": "html",
        "base": "https://sei.unb.br/sei/publicacoes/controlador_publicacoes.php?acao=publicacao_visualizar&id_documento=16368110&id_orgao_publicacao=0",
        "retificacoes": [
            "https://sei.unb.br/sei/publicacoes/controlador_publicacoes.php?acao=publicacao_visualizar&id_documento=16819617&id_orgao_publicacao=0",
        ],
    },
    "edital-int-n-1-2026-processo-de-pre-selecao-de-alunos-de-graduacao-da-unb-ao-intercambio-para-mobilidade-no-periodo-de-agosto-a-dezembro-de-2026": {
        "tipo": "pdf_1_2026",
        "base": "https://int.unb.br/wp-content/uploads/2026/07/Anexo-I-Edital-1-INT-2026.pdf",
        "retificacoes": [
            "https://int.unb.br/wp-content/uploads/2026/07/Anexo-I-Edital-1-INT-2026-RETIFICAO.pdf",
            "https://int.unb.br/wp-content/uploads/2026/07/Anexo-I-Edital-1-INT-2026-2a-RETIFICACAO.pdf",
            "https://int.unb.br/wp-content/uploads/2026/07/Anexo-I-Edital-1-INT-2026-3-RETIFICAO.pdf",
        ],
    },
    "edital-int-n-1-2025-processo-de-pre-selecao-de-alunos-de-graduacao-da-unb-ao-intercambio-para-mobilidade-no-periodo-de-agosto-a-dezembro-de-2025": {
        "tipo": "html",
        "base": "https://sei.unb.br/sei/publicacoes/controlador_publicacoes.php?acao=publicacao_visualizar&id_documento=13974476&id_orgao_publicacao=0",
        "retificacoes": [
            "https://sei.unb.br/sei/publicacoes/controlador_publicacoes.php?acao=publicacao_visualizar&id_documento=14099994&id_orgao_publicacao=0",
        ],
    },
    "edital-int-no-10-2024-processo-de-pre-selecao-de-alunos-de-graduacao-da-unb-ao-intercambio-para-mobilidade-no-periodo-de-janeiro-a-julho-de-2025": {
        "tipo": "pdf_2024",
        "base": "https://int.unb.br/wp-content/uploads/2026/07/Anexo-I-Quadro-de-Vagas-Edital-1-2025-para-publicar-Retificao-01-08.pdf",
        "retificacoes": [],
    },
    "edital-int-no-3-2024-processo-de-pre-selecao-de-alunos-de-graduacao-da-unb-ao-intercambio-para-mobilidade-no-periodo-de-agosto-a-dezembro-de-2024": {
        "tipo": "pdf_2024",
        "base": "https://int.unb.br/wp-content/uploads/2026/07/Anexo_I_-_Quadro_de_Vagas_Edital_1-2024_para_publicar.pdf",
        "retificacoes": [],
    },
}

PAISES_CONHECIDOS = {
    "alemanha": "Alemanha",
    "argentina": "Argentina",
    "austria": "Áustria",
    "belgica": "Bélgica",
    "bolivia": "Bolívia",
    "canada": "Canadá",
    "chile": "Chile",
    "china": "China",
    "colombia": "Colômbia",
    "coreia do": "Coreia do Sul",
    "coreia do sul": "Coreia do Sul",
    "equador": "Equador",
    "espanha": "Espanha",
    "estados": "Estados Unidos",
    "estados unidos": "Estados Unidos",
    "finlandia": "Finlândia",
    "franca": "França",
    "india": "Índia",
    "italia": "Itália",
    "japao": "Japão",
    "letonia": "Letônia",
    "macau": "China",
    "mexico": "México",
    "polonia": "Polônia",
    "portugal": "Portugal",
    "russia": "Rússia",
    "san marino": "San Marino",
    "taiwan": "Taiwan",
    "uruguai": "Uruguai",
}

VLINES_1_2026 = [36.0, 77.0, 124.9, 181.3, 227.5, 276.0, 618.7, 811.0]
VLINES_2024 = [36.0, 85.5, 178.6, 249.8, 291.1, 390.1, 546.4, 688.7, 766.5]
COLUNAS_2024 = [
    "País",
    "Idioma(s)",
    "Universidade",
    "Vaga(s)",
    "Prazo",
    "Curso",
    "Requisito de proficiência",
    "Vigência",
]
COLUNAS_1_2026 = [
    "País",
    "Idioma(s)",
    "Universidade",
    "Vaga(s)",
    "Prazo",
    "Curso",
    "Requisito de proficiência",
]

# Mapeamento canônico: chave normalizada -> nome canônico da universidade.
ALIASES_UNIVERSIDADE = {
    "ecole nationale superieure de l'electronique et de ses applications": "École Nationale Supérieure de l'Electronique et de ses Applications (ENSEA)",
    "ecole nationale superieure de l'electronique et de ses applications (ensea)": "École Nationale Supérieure de l'Electronique et de ses Applications (ENSEA)",
    "universite franche - comte": "Université Marie & Louis Pasteur",
    "universite marie & louis pasteur": "Université Marie & Louis Pasteur",
    "universite de montpellier - iae": "Université de Montpellier - IAE",
    "institut d'administration d'entreprises de l'universite de montpellier": "Université de Montpellier - IAE",
    "institut d'administration des entreprises - university of montpellier (iae montpellier)": "Université de Montpellier - IAE",
    "sciencespo": "Sciences Po",
    "sciences po (institut d'etudes politiques de paris)": "Sciences Po",
    "sciences po": "Sciences Po",
    "universidad jaume i": "Universitat Jaume I",
    "universitat jaume i": "Universitat Jaume I",
    "universidade de beira interior": "Universidade da Beira Interior",
    "universidade da beira interior": "Universidade da Beira Interior",
    "universidade de vigo": "Universidad de Vigo",
    "universidad de vigo": "Universidad de Vigo",
    "university of new mexico": "The University of New Mexico",
    "the university of new mexico": "The University of New Mexico",
    "universita degli studi di firenze - scuola di achitettura": "Università degli Studi di Firenze – Scuola di Architettura",
    "universita degli studi di firenze - scuola di architettura": "Università degli Studi di Firenze – Scuola di Architettura",
    "universita degli studi di san marino": "Università degli Studi di San Marino",
    "universidade do porto - faculdade de farmacia da universidade do porto": "Universidade do Porto - Faculdade de Farmácia",
    "universidade do porto - faculdade de farmacia": "Universidade do Porto - Faculdade de Farmácia",
    "universidade do porto - faculdade de psicologia e de ciencias da educacao da universidade do porto": "Universidade do Porto - Faculdade de Psicologia e de Ciências da Educação",
    "universidade do porto - faculdade de psicologia e de ciencias da educacao": "Universidade do Porto - Faculdade de Psicologia e de Ciências da Educação",
    "universidade nova de lisboa - faculdade de ciencias e tecnologia": "Universidade Nova de Lisboa - Faculdade de Ciências e Tecnologia",
    "universidade nova de lisboa - faculdade de ciencias e tecnologia (fct nova)": "Universidade Nova de Lisboa - Faculdade de Ciências e Tecnologia",
    "universidade politecnica de madri": "Universidad Politécnica de Madrid",
    "universidad politecnica de madrid": "Universidad Politécnica de Madrid",
    "universidade de santiago de compostela": "Universidade de Santiago de Compostela",
    "universidade de navarra": "Universidad de Navarra",
    "universidad de navarra": "Universidad de Navarra",
    "universidade de evora": "Universidade de Évora",
    "universitat de vic - universitat central de catalunya": "Universitat de Vic - Universitat Central de Catalunya",
    "universite bourgogne europe": "Université Bourgogne Europe",
    "universite de bourgogne": "Université Bourgogne Europe",
    "moscow state": "Moscow State Institute of International Relations (MGIMO)",
    "moscow state institute of international relations": "Moscow State Institute of International Relations (MGIMO)",
    "moscow state institute of international relations (mgimo)": "Moscow State Institute of International Relations (MGIMO)",
    "university of saint joseph - macau": "University of Saint Joseph (Macau)",
    "university of saint joseph (macau)": "University of Saint Joseph (Macau)",
    "sichuan university of science and engineering (suse)": "Sichuan University of Science and Engineering (SUSE)",
    "hankuk university of foreign studies (hufs)": "Hankuk University of Foreign Studies (HUFS)",
    "hamm - lippstadt university of applied sciences": "Hamm-Lippstadt University of Applied Sciences",
    "universitat duisburg - essen": "Universität Duisburg-Essen",
    "pontificia universidad javeriana - bogota": "Pontificia Universidad Javeriana - Bogotá",
}


def baixar(url: str) -> bytes:
    req = Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urlopen(req, timeout=45) as resp:
        return resp.read()


def limpar_texto(valor: str | None) -> str:
    if not valor:
        return ""
    sem_ctrl = "".join(ch for ch in valor if ch in "\n\r\t" or ord(ch) >= 32)
    return " ".join(sem_ctrl.split())


def juntar_hifen_pdf(texto: str) -> str:
    # Corrige quebras de linha após hífen em nomes compostos extraídos de PDF (ex.: "Hamm- Lippstadt")
    return re.sub(r"([A-Za-zÀ-ÿ])-\s+([A-Za-zÀ-ÿ])", r"\1-\2", texto)


def chave_norm(texto: str) -> str:
    s = unicodedata.normalize("NFD", limpar_texto(texto))
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = re.sub(r"[–—−]", "-", s)
    s = re.sub(r"\s*-\s*", " - ", s)
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


def normalizar_pais(pais_bruto: str) -> str:
    k = chave_norm(pais_bruto)
    if k in PAISES_CONHECIDOS:
        return PAISES_CONHECIDOS[k]
    return limpar_texto(pais_bruto)


def normalizar_universidade(nome_bruto: str) -> tuple[str, str | None, str | None]:
    """Retorna (nome_canonico, bolsa, observacao)."""
    bruto = juntar_hifen_pdf(limpar_texto(nome_bruto))
    notas: list[str] = []
    bolsa: str | None = None

    if re.search(r"escala\s+grado", bruto, re.I) or (
        re.search(r"verificar\s+subitem\s+5\.2", bruto, re.I)
        and any(u in chave_norm(bruto) for u in ("mayor de san andres", "santiago de chile"))
    ):
        bolsa = "Bolsa ESCALA Grado"
    if re.search(r"aux[ií]lio\s+para\s+viagem", bruto, re.I):
        bolsa = "Auxílio viagem €1.735 + €900/mês"

    if re.search(r"social\s+contribution\s+fee\s+360", bruto, re.I):
        notas.append("Taxa social 360 €")
    if re.search(r"taxa\s+administrativa\s+de\s+\$?175", bruto, re.I):
        notas.append("Taxa administrativa US$ 175")
    if re.search(r"registration\s+fee[:\s]+jpy\s*30[,.]?000", bruto, re.I):
        notas.append("Taxa de inscrição JPY 30.000")
    if re.search(r"alojamento\s+no\s+campus\s+isento", bruto, re.I):
        notas.append("Alojamento no campus isento")
    if re.search(r"obrigat[oó]rio\s+o\s+envio\s+do\s+passaporte", bruto, re.I):
        notas.append("Passaporte obrigatório na inscrição")
    if re.search(r"n[aã]o\s+permite\s+prorrogar", bruto, re.I):
        notas.append("Sem prorrogação após 2/2026")
    if re.search(r"franche-comt[eé]", bruto, re.I):
        notas.append("antiga Université Franche-Comté")

    limpo = bruto
    limpo = re.sub(r"\*+\s*bolsa\s+do\s+programa\s+escala\s+grado.*$", "", limpo, flags=re.I)
    limpo = re.sub(r"\*+\s*verificar\s+subitem\s+[\d.]+\s+do\s+edital\.?", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*verificar\s+subitem\s+[\d.]+\s+do\s+edital\s*\)", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*obrigat[oó]rio\s+o\s+envio\s+do\s+passaporte[^)]*\)?\.?", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*social\s+contribution\s+fee[^)]*\)?\.?", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*aplica-se\s+taxa\s+administrativa[^)]*\)?\.?", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*application\s*\(?\s*registration\s+fee[^)]*\)?\)?\.?", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*oferece\s+(?:alojamento|aux[ií]lio)[^)]*\)?\.?", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*n[aã]o\s+permite\s+prorrogar[^)]*\)?\.?", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*antiga\s+universit[eé]\s+franche-comt[eé]\s*\)", "", limpo, flags=re.I)
    limpo = re.sub(r"\(\s*institut\s+d'administration\s+d'entreprises[^)]*\)?", "", limpo, flags=re.I)
    limpo = re.sub(r"\*+observa[çc][õo]es?:.*$", "", limpo, flags=re.I)
    limpo = re.sub(r"\*+", "", limpo)
    limpo = re.sub(r"\s*\.\s*$", "", limpo)
    limpo = limpar_texto(limpo)

    if re.match(r"^universidad\s+de\s+sevilla\s*[-–—]\s*", limpo, re.I):
        limpo = "Universidad de Sevilla"

    k = chave_norm(limpo)
    canonico = ALIASES_UNIVERSIDADE.get(k, limpo)
    obs = " · ".join(dict.fromkeys(notas)) if notas else None
    return canonico, bolsa, obs


def limpar_idioma(texto: str) -> str:
    s = limpar_texto(texto)
    s = re.sub(r"\*+\s*h[aá]\s+aulas\s+em\s+ingl[eê]s.*$", "", s, flags=re.I)
    s = re.sub(r"\*+", "", s)
    s = limpar_texto(s)
    if not s:
        return ""
    return s[0].upper() + s[1:]


def limpar_proficiencia(texto: str) -> str:
    s = limpar_texto(texto)
    # Remove URLs inteiras e fragmentos quebrados em PDF (ex.: "bochum.de/...", "programme/language-requirements-...")
    s = re.sub(r"https?://\S+", "", s)
    s = re.sub(r"www\.\S+", "", s)
    s = re.sub(r"\b[a-z0-9-]+\.[a-z]{2,4}/\S+", "", s, flags=re.I)
    s = re.sub(r"\b\S+/\S*(?:\.html|\.pdf|%20)\S*", "", s, flags=re.I)
    s = re.sub(r"\b[a-z]\.\s*[a-z0-9-]+\.html\b", "", s, flags=re.I)
    s = re.sub(r"\b[a-z0-9-]+/[a-z0-9_/%-]{6,}\b", "", s, flags=re.I)
    s = re.sub(r"\b(?:programme|language-requirements|language-tests)\S*", "", s, flags=re.I)
    s = re.sub(r"\*+\s*h[aá]\s+aulas\s+em\s+ingl[eê]s.*$", "", s, flags=re.I)
    s = re.sub(r"\*+", "", s)
    s = re.sub(r"\s*\(\s*\)\s*", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" .;-:/")
    return s or "Consultar edital"


def extrair_url_cursos(texto: str) -> str | None:
    s = limpar_texto(texto)
    # Em PDFs, links quebrados em várias linhas podem ter espaço logo após barra ou hífen
    s_unido = re.sub(r"(https?://\S+?[/\-_])\s+([A-Za-z0-9%_?&=#.~/-]+)", r"\1\2", s)
    s_unido = re.sub(r"(https?://\S+?[/\-_])\s+([A-Za-z0-9%_?&=#.~/-]+)", r"\1\2", s_unido)
    m = re.search(r"(https?://[^\s,;)>\]]+|www\.[^\s,;)>\]]+)", s_unido, re.I)
    if not m:
        return None
    url = m.group(1).rstrip(".,;:)")
    if url.lower().startswith("www."):
        url = f"https://{url}"
    return url


def simplificar_cursos(texto: str) -> tuple[str, str | None]:
    url = extrair_url_cursos(texto)
    s = limpar_texto(texto)
    restrito = bool(re.search(r"apenas\s+os\s+cursos\s+discriminados\s+s[aã]o\s+eleg[ií]veis", s, re.I))
    s = re.sub(
        r"\*?\s*apenas\s+os\s+cursos\s+discriminados\s+s[aã]o\s+eleg[ií]veis\.?\s*(?:cursos\s+correlatos\s+n[aã]o\s+podem\s+se\s+candidatar\s+para\s+essa\(s\)\s+vaga\(s\)\.?)?",
        "",
        s,
        flags=re.I,
    )
    s = re.sub(r"link\s+de\s+candidatura\s*\([^)]*\)\s*:?\s*\S*", "", s, flags=re.I)
    s = re.sub(r"https?://\S+", "", s)
    s = re.sub(r"www\.\S+", "", s)
    s = re.sub(r"\b[a-z0-9-]+\.[a-z]{2,4}/\S+", "", s, flags=re.I)
    s = re.sub(r"link\s+para\s+(?:os\s+)?cursos\s*:?", "", s, flags=re.I)
    s = re.sub(r"consulte\s+(?:a\s+lista\s+de\s+)?cursos\s+(?:em|no\s+site)\s*:?", "", s, flags=re.I)
    s = re.sub(
        r"alunos\s+de\s+quaisquer\s+[aá]reas\s+que\s+encontrem\s+cursos\s+correspondentes[^.;]*\.?",
        "Qualquer área (com correspondência)",
        s,
        flags=re.I,
    )
    s = re.sub(
        r"alunos\s+de\s+gradua[çc][aã]o\s+de\s+quaisquer\s+[aá]reas[^.;]*\.?",
        "Qualquer área (com correspondência)",
        s,
        flags=re.I,
    )
    s = re.sub(r"apenas\s+alunos\s+dos\s+cursos\s+de\s+gradua[çc][aã]o\s+(?:em|da|do|de)\s+", "", s, flags=re.I)
    s = re.sub(r"apenas\s+alunos\s+de\s+gradua[çc][aã]o\s+(?:em|da|do|de)\s+", "", s, flags=re.I)
    s = re.sub(r"alunos\s+de\s+gradua[çc][aã]o\s+(?:em|da|do|de)\s+", "", s, flags=re.I)
    s = re.sub(r"\*+", "", s)
    s = re.sub(r"\s+", " ", s).strip(" .;-:")
    if not s:
        return ("", url) if url else ("Consultar oferta da universidade", None)
    if restrito and "somente" not in s.lower():
        s = f"{s} (somente listados)"
    return s, url


def extrair_vagas_num(vagas_bruto: str, cursos_bruto: str) -> tuple[int | None, str]:
    v = limpar_texto(vagas_bruto)
    if re.fullmatch(r"\d+", v):
        return int(v), v
    m = re.match(r"^(\d+)\s*\((.+)\)$", v)
    if m:
        det = m.group(2)
        if re.search(r"priorit[aá]rias", det, re.I):
            return int(m.group(1)), f"{m.group(1)} (vagas prioritárias)"
        if len(det) > 65:
            return int(m.group(1)), f"{m.group(1)} ({det[:62].rsplit(' ', 1)[0]}…)"
        return int(m.group(1)), f"{m.group(1)} ({det})"
    m2 = re.match(r"^(\d+)\b", v)
    if m2:
        return int(m2.group(1)), m2.group(1)
    if re.search(r"ver\s+(?:coluna\s+)?[“\"]?cursos?", v, re.I):
        nums = [int(n) for n in re.findall(r"(?:^|[;\s])(\d{1,2})\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]", cursos_bruto)]
        if nums:
            total = sum(nums)
            return total, f"{total} (por curso)"
        return None, "Por curso"
    return None, v or "—"


def extrair_html_tabela(html: bytes) -> list[dict[str, str]]:
    soup = BeautifulSoup(html, "html.parser")
    tabelas = []
    for tbl in soup.find_all("table"):
        linhas = tbl.find_all("tr")
        if not linhas:
            continue
        cabecalho = [
            limpar_texto(c.get_text(" ", strip=True)) for c in linhas[0].find_all(["th", "td"], recursive=False)
        ]
        if "País" in cabecalho and any("Universidade" in h for h in cabecalho):
            registros = []
            for tr in linhas[1:]:
                celulas = [
                    limpar_texto(c.get_text(" ", strip=True)) for c in tr.find_all(["th", "td"], recursive=False)
                ]
                if len(celulas) == len(cabecalho):
                    registros.append(dict(zip(cabecalho, celulas)))
            if registros:
                tabelas.append(registros)
    return tabelas[-1] if tabelas else []


def extrair_pdf_com_colunas(
    raw: bytes,
    vlines: list[float],
    colunas: list[str],
    crop_p1_top: float = 0.0,
    fechar_quebras: bool = False,
) -> list[dict[str, str]]:
    registros: list[dict[str, str]] = []
    with pdfplumber.open(io.BytesIO(raw)) as pdf:
        for pi, page in enumerate(pdf.pages):
            topo_corte = crop_p1_top if pi == 0 and crop_p1_top > 0 else 0.0
            fim_corte = page.height
            if fechar_quebras:
                assinatura = [
                    w["top"]
                    for w in page.extract_words()
                    if w["text"] in ("Documento", "autenticidade") and w["top"] > topo_corte + 20
                ]
                if assinatura:
                    fim_corte = min(assinatura) - 2.0
            if fim_corte <= topo_corte + 5.0:
                continue
            alvo = page.crop((0, topo_corte, page.width, fim_corte))
            if fechar_quebras:
                hlines = []
                for r in alvo.rects:
                    if r["width"] > 30:
                        hlines.extend([round(r["top"], 1), round(r["bottom"], 1)])
                hlines = sorted(set(hlines))
                cl: list[float] = []
                for y in hlines:
                    if not cl or y - cl[-1] > 2.5:
                        cl.append(y)
                topo_min = topo_corte if topo_corte > 0 else 20.0
                if cl:
                    if cl[0] > topo_min + 10:
                        cl.insert(0, topo_min)
                    if cl[-1] < fim_corte - 10:
                        cl.append(fim_corte - 2.0)
                if len(cl) < 2:
                    continue
                settings = {
                    "vertical_strategy": "explicit",
                    "explicit_vertical_lines": vlines,
                    "horizontal_strategy": "explicit",
                    "explicit_horizontal_lines": cl,
                }
            else:
                settings = {
                    "vertical_strategy": "explicit",
                    "explicit_vertical_lines": vlines,
                    "horizontal_strategy": "lines",
                }
            tbl = alvo.extract_table(settings)
            if not tbl:
                continue
            for row in tbl:
                cells = [limpar_texto(c) for c in row]
                if not any(cells):
                    continue
                if "País" in cells and any("Universidade" in c for c in cells):
                    continue
                if len(cells) < len(colunas):
                    cells = cells + [""] * (len(colunas) - len(cells))
                row_map = dict(zip(colunas, cells))
                pais = row_map.get("País", "")
                if pais and chave_norm(pais) in PAISES_CONHECIDOS:
                    registros.append(row_map)
                elif registros:
                    texto_linha = " ".join(cells)
                    if re.search(
                        r"documento assinado eletronicamente|autenticidade deste documento|boletim de atos oficiais|refer[êe]ncia:\s*processo|sei\s*n[º°]",
                        texto_linha,
                        re.I,
                    ):
                        continue
                    for k, val in row_map.items():
                        if val:
                            registros[-1][k] = limpar_texto(f"{registros[-1].get(k, '')} {val}")
    return registros


def extrair_pdf_retificacao_simples(raw: bytes) -> list[dict[str, str]]:
    """Extrai retificações de 1 página (1/2026) usando a tabela nativa."""
    registros: list[dict[str, str]] = []
    with pdfplumber.open(io.BytesIO(raw)) as pdf:
        for page in pdf.pages:
            for tbl in page.extract_tables() or []:
                cabecalho = None
                for row in tbl:
                    cells = [limpar_texto(c) for c in row]
                    if not any(cells):
                        continue
                    if "País" in cells and any("Universidade" in c for c in cells):
                        cabecalho = cells
                        continue
                    if not cabecalho:
                        if len(cells) >= 6 and chave_norm(cells[0]) in PAISES_CONHECIDOS:
                            cabecalho = COLUNAS_1_2026[: len(cells)]
                        else:
                            continue
                    row_map = dict(zip(cabecalho, cells))
                    if row_map.get("País") and chave_norm(row_map["País"]) in PAISES_CONHECIDOS:
                        registros.append(row_map)
                    elif registros:
                        texto_linha = " ".join(cells)
                        if re.search(r"documento assinado|boletim de atos|refer[êe]ncia:", texto_linha, re.I):
                            continue
                        for k, val in row_map.items():
                            if val:
                                registros[-1][k] = limpar_texto(f"{registros[-1].get(k, '')} {val}")
    return registros


def converter_registro(reg: dict[str, str]) -> dict:
    pais = normalizar_pais(reg.get("País", ""))
    uni_bruta = reg.get("Universidade", "")
    vagas_bruto = reg.get("Vaga(s)", "") or reg.get("Vagas", "")
    cursos_bruto = reg.get("Curso", "") or reg.get("Cursos", "")
    idioma_bruto = reg.get("Idioma(s)", "") or reg.get("Idioma", "")
    prof_bruto = reg.get("Requisito de proficiência", "") or reg.get("Requisito de Proficiência", "")
    universidade, bolsa, observacao = normalizar_universidade(uni_bruta)
    if not bolsa and re.search(r"escala\s+grado", cursos_bruto, re.I):
        bolsa = "Bolsa ESCALA Grado"
    vagas_num, vagas_texto = extrair_vagas_num(vagas_bruto, cursos_bruto)
    cursos_texto, cursos_url = simplificar_cursos(cursos_bruto)
    return {
        "pais": pais,
        "universidade": universidade,
        "universidadeFonte": limpar_texto(uni_bruta),
        "vagas": vagas_num,
        "vagasTexto": vagas_texto,
        "idioma": limpar_idioma(idioma_bruto),
        "proficiencia": limpar_proficiencia(prof_bruto),
        "cursos": cursos_texto,
        "cursosUrl": cursos_url,
        "bolsa": bolsa,
        "observacao": observacao,
    }


def mesclar_retificacao(base: list[dict], ret: list[dict]) -> list[dict]:
    por_chave = {(r["pais"], r["universidade"]): i for i, r in enumerate(base)}
    resultado = list(base)
    for item in ret:
        chave = (item["pais"], item["universidade"])
        if chave in por_chave:
            anterior = resultado[por_chave[chave]]
            if item["proficiencia"] == "Consultar edital" and anterior["proficiencia"] != "Consultar edital":
                item["proficiencia"] = anterior["proficiencia"]
            resultado[por_chave[chave]] = item
        else:
            por_chave[chave] = len(resultado)
            resultado.append(item)
    return resultado


def extrair_edital_vagas(slug: str) -> list[dict]:
    cfg = FONTES_VAGAS[slug]
    tipo = cfg["tipo"]
    if tipo == "html":
        brutos = extrair_html_tabela(baixar(cfg["base"]))
        itens = [converter_registro(r) for r in brutos]
        for url_ret in cfg["retificacoes"]:
            ret_itens = [converter_registro(r) for r in extrair_html_tabela(baixar(url_ret))]
            itens = mesclar_retificacao(itens, ret_itens)
    elif tipo == "pdf_1_2026":
        brutos = extrair_pdf_com_colunas(
            baixar(cfg["base"]),
            VLINES_1_2026,
            COLUNAS_1_2026,
            crop_p1_top=170.0,
            fechar_quebras=True,
        )
        itens = [converter_registro(r) for r in brutos]
        for url_ret in cfg["retificacoes"]:
            ret_itens = [converter_registro(r) for r in extrair_pdf_retificacao_simples(baixar(url_ret))]
            itens = mesclar_retificacao(itens, ret_itens)
    else:
        brutos = extrair_pdf_com_colunas(baixar(cfg["base"]), VLINES_2024, COLUNAS_2024, crop_p1_top=213.5)
        itens = [converter_registro(r) for r in brutos]
    itens = [i for i in itens if i["pais"] and i["universidade"]]
    itens.sort(key=lambda x: (chave_norm(x["pais"]), chave_norm(x["universidade"])))
    return itens


def normalizar_destino_alocacao(destino: str) -> tuple[str | None, str]:
    """Normaliza uma string de alocação/opção de resultados para (pais_ou_None, universidade)."""
    s = limpar_texto(destino)
    pais = None
    m = re.match(r"^([^/-]+?)\s*(?:/|-)\s+(.+)$", s)
    if m and chave_norm(m.group(1)) in PAISES_CONHECIDOS:
        pais = normalizar_pais(m.group(1))
        s = m.group(2)
    uni, _, _ = normalizar_universidade(s)
    return pais, uni


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destino", type=Path, default=DESTINO_PADRAO)
    parser.add_argument("--dry-run", action="store_true", help="Apenas exibe o resumo sem gravar arquivos.")
    args = parser.parse_args()

    for slug, cfg in FONTES_VAGAS.items():
        itens = extrair_edital_vagas(slug)
        caminho = args.destino / f"{slug}.json"
        dados = json.loads(caminho.read_text(encoding="utf-8"))
        nomes_vagas = {it["universidade"] for it in itens}
        sem_correspondencia = set()
        for r in dados["resultados"]:
            aloc = limpar_texto(r.get("alocacao"))
            aloc_l = chave_norm(aloc)
            if (
                not aloc
                or aloc_l in ("n/a", "-")
                or aloc_l.startswith(
                    ("nao alocado", "inscricao nao homologada", "nao consta", "desistente", "desistencia", "vide ")
                )
            ):
                continue
            _, uni = normalizar_destino_alocacao(aloc)
            if uni not in nomes_vagas:
                sem_correspondencia.add((aloc, uni))

        print(f"=== {dados['titulo']}: {len(itens)} universidades | alocados sem vaga={len(sem_correspondencia)} ===")
        for orig, uni in sorted(sem_correspondencia):
            print(f"  [AVISO SEM VAGA]: {orig!r} -> {uni!r}")
        for it in itens:
            # Um requisito alterado precisa de nova revisão antes de receber um resumo.
            if resumo := RESUMOS.get(it["proficiencia"]):
                it["proficienciaResumo"] = resumo
            flags = []
            if it["bolsa"]:
                flags.append(f"BOLSA={it['bolsa']}")
            if it["observacao"]:
                flags.append(f"OBS={it['observacao']}")
            extra = f" | {'; '.join(flags)}" if flags else ""
            print(
                f"  {it['pais']} / {it['universidade']} | vagas={it['vagas']} ({it['vagasTexto']}) | prof={it['proficiencia'][:55]}{extra}"
            )

        if not args.dry_run:
            dados["fontes"]["quadroVagas"] = cfg["base"]
            if cfg["retificacoes"]:
                dados["fontes"]["quadroVagasRetificacoes"] = cfg["retificacoes"]
            dados["vagas"] = [{k: v for k, v in it.items() if k != "universidadeFonte"} for it in itens]
            caminho.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
