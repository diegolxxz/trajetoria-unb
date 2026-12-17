"""Atualiza cargas horárias e co-requisitos publicados no catálogo público do SIGAA.

Consulta os prefixos presentes nas turmas do semestre configurado. A carga é
CH Total do componente; não usa horários ou cargas horárias dos professores.
Com --corequisitos, também consulta a ficha de detalhes de cada componente
e grava o campo opcional coRequisitos em forma normal disjuntiva (FND).
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import re
from threading import local
import time
from urllib.parse import urljoin

try:
    from .coletar_turmas import DATA, Sigaa, atomic_json, read_semester, text, timestamp
except ImportError:
    from coletar_turmas import DATA, Sigaa, atomic_json, read_semester, text, timestamp


SOURCE = "https://sigaa.unb.br/sigaa/public/componentes/busca_componentes.jsf"
CODE_RE = re.compile(r"^[A-Z]+\d+$")
TOKEN_RE = re.compile(r"\(|\)|[A-Za-z0-9]+")
DETAIL_ONCLICK_RE = re.compile(r"'([^']+)'\s*:\s*'([^']+)'\s*,\s*'id'\s*:\s*'(\d+)'")
MAX_DNF_CLAUSES = 64


def _simplify_dnf(clauses):
    unique = sorted(set(clauses), key=lambda clause: (len(clause), sorted(clause)))
    kept = []
    for clause in unique:
        if any(existing.issubset(clause) for existing in kept):
            continue
        kept.append(clause)
    if len(kept) > MAX_DNF_CLAUSES:
        raise ValueError(f"Expressão de co-requisito excedeu {MAX_DNF_CLAUSES} alternativas em FND.")
    return kept


def parse_expressao_requisitos(raw, self_code=None):
    """Converte expressão booleana do SIGAA (E, OU, parênteses) em FND.

    Retorna None quando não há co-requisito (ou quando é trivialmente satisfeito
    pelo próprio código) e list[list[str]] caso contrário: cada sublista é uma
    alternativa (OU) cujos códigos devem ser cursados juntos (E).
    """
    cleaned = " ".join(str(raw or "").split())
    if not cleaned or cleaned == "-":
        return None
    tokens = []
    pos = 0
    for match in TOKEN_RE.finditer(cleaned):
        if cleaned[pos : match.start()].strip():
            raise ValueError(f"Trecho inesperado na expressão de co-requisito: {cleaned!r}.")
        tokens.append(match.group(0).upper())
        pos = match.end()
    if cleaned[pos:].strip():
        raise ValueError(f"Trecho inesperado na expressão de co-requisito: {cleaned!r}.")
    if not tokens:
        return None

    index = 0

    def peek():
        return tokens[index] if index < len(tokens) else None

    def consume(expected=None):
        nonlocal index
        token = peek()
        if expected is not None and token != expected:
            raise ValueError(f"Esperado {expected!r} na expressão de co-requisito: {cleaned!r}.")
        index += 1
        return token

    def parse_atom():
        token = peek()
        if token == "(":
            consume("(")
            value = parse_or()
            consume(")")
            return value
        if token is None or token in (")", "E", "OU") or not CODE_RE.fullmatch(token):
            raise ValueError(f"Token inválido {token!r} na expressão de co-requisito: {cleaned!r}.")
        consume()
        return [frozenset([token])]

    def parse_and():
        left = parse_atom()
        while peek() == "E":
            consume("E")
            right = parse_atom()
            combined = [a | b for a in left for b in right]
            left = _simplify_dnf(combined)
        return left

    def parse_or():
        left = parse_and()
        while peek() == "OU":
            consume("OU")
            right = parse_and()
            left = _simplify_dnf(left + right)
        return left

    clauses = parse_or()
    if index != len(tokens):
        raise ValueError(f"Token excedente {tokens[index]!r} na expressão de co-requisito: {cleaned!r}.")
    if self_code:
        normalized_self = self_code.upper()
        reduced = [clause - {normalized_self} for clause in clauses]
        if any(not clause for clause in reduced):
            return None
        clauses = _simplify_dnf(reduced)
    return sorted([sorted(clause) for clause in clauses], key=lambda clause: (len(clause), clause))


def parse_componentes(soup):
    errors = [text(item) for item in soup.select("ul.erros li")]
    if errors:
        if all("Não foram encontrados resultados" in message for message in errors):
            return {}
        raise ValueError("SIGAA: " + " / ".join(errors))
    table = soup.select_one("table.listagem")
    if table is None:
        raise ValueError("Tabela de componentes ausente.")
    headers = [text(item) for item in table.select("thead th")]
    if headers[:4] != ["Código", "Nome", "Tipo", "CH Total"]:
        raise ValueError("Colunas do catálogo alteradas; CH Total não identificada.")
    result = {}
    for row in table.select("tbody tr"):
        cells = row.find_all("td", recursive=False)
        if len(cells) < 4:
            raise ValueError("Componente sem colunas esperadas.")
        code, name = text(cells[0]), text(cells[1])
        hours = re.fullmatch(r"(\d+)\s*h", text(cells[3]))
        if not CODE_RE.fullmatch(code) or not name or hours is None:
            raise ValueError(f"Metadados inválidos para {code!r}.")
        item = {"nome": name, "cargaHoraria": int(hours[1])}
        if code in result and result[code] != item:
            raise ValueError(f"Cargas horárias divergentes para {code}.")
        result[code] = item
    return result


def parse_detail_actions(soup):
    form = soup.find("form", id="formListagemComponentes")
    table = soup.select_one("table.listagem")
    if form is None or table is None or not form.get("action"):
        return None, {}, {}
    hidden = {field["name"]: field.get("value", "") for field in form.select("input[type=hidden][name]")}
    if not hidden.get("javax.faces.ViewState"):
        return None, {}, {}
    actions = {}
    for row in table.select("tbody tr"):
        cells = row.find_all("td", recursive=False)
        if len(cells) < 5:
            continue
        code = text(cells[0])
        link = cells[4].find("a", title="Detalhes do Componente Curricular")
        if not link or not link.get("onclick"):
            continue
        match = DETAIL_ONCLICK_RE.search(link["onclick"])
        if match:
            actions[code] = (match.group(1), match.group(2), match.group(3))
    return form["action"], hidden, actions


def parse_detalhe_corequisitos(soup, expected_code):
    table = soup.select_one("table.visualizacao")
    if table is None:
        raise ValueError(f"Ficha de detalhes ausente para {expected_code}.")
    found_code = None
    coreq_raw = None
    for row in table.find_all("tr"):
        th = row.find("th", recursive=False)
        td = row.find("td", recursive=False)
        if th is None or td is None:
            continue
        label = text(th).rstrip(":")
        if label == "Código" and found_code is None:
            found_code = text(td)
        elif label == "Co-Requisitos" and coreq_raw is None:
            coreq_raw = text(td)
    if found_code != expected_code:
        raise ValueError(f"Ficha inesperada: esperado {expected_code}, recebido {found_code!r}.")
    if coreq_raw is None:
        raise ValueError(f"Campo Co-Requisitos ausente para {expected_code}.")
    return parse_expressao_requisitos(coreq_raw, self_code=expected_code)


def component_payload(form, code, level):
    values = {field["name"]: field.get("value", "") for field in form.select("input[type=hidden][name]")}
    code_field = form.find("input", attrs={"onchange": "marcar('form:checkCodigo');"})
    if not values.get("javax.faces.ViewState") or code_field is None:
        raise ValueError("Formulário de componentes alterado ou sessão expirada.")
    for field in form.select("input[type=text][name]"):
        values[field["name"]] = ""
    values.update(
        {
            "form:nivel": level,
            "form:tipo": "0",
            "form:unidades": "0",
            "form:checkCodigo": "on",
            "form:btnBuscarComponentes": "Buscar Componentes",
            code_field["name"]: code,
        }
    )
    return values


def _search_soup(client, code, level):
    form = client.read(SOURCE).find("form", id="form")
    if form is None:
        raise ValueError("Formulário de componentes ausente.")
    return client.read(urljoin(SOURCE, form["action"]), component_payload(form, code, level))


def search(client, code, level):
    for attempt in range(3):
        try:
            return parse_componentes(_search_soup(client, code, level))
        except OSError, ValueError:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)
            client.reset()


def search_with_corequisitos(client, query, target_codes, level, pause=0.2):
    for attempt in range(3):
        try:
            soup = _search_soup(client, query, level)
            all_rows = parse_componentes(soup)
            break
        except OSError, ValueError:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)
            client.reset()

    rows = {code: dict(item) for code, item in all_rows.items() if code in target_codes}
    if not rows:
        return {}
    action, hidden, actions = parse_detail_actions(soup)
    if not action:
        raise ValueError(f"Formulário de detalhes ausente para {query}.")
    detail_url = urljoin(SOURCE, action)
    codes_to_fetch = sorted(rows)
    for idx, code in enumerate(codes_to_fetch):
        if idx and pause > 0:
            time.sleep(pause)
        if code not in actions:
            raise ValueError(f"Link de detalhes ausente para {code}.")
        for attempt in range(3):
            try:
                if attempt:
                    time.sleep(attempt)
                    client.reset()
                    soup = _search_soup(client, code, level)
                    sub_action, sub_hidden, sub_actions = parse_detail_actions(soup)
                    if not sub_action or code not in sub_actions:
                        raise ValueError(f"Link de detalhes ausente ao recarregar {code}.")
                    req_url = urljoin(SOURCE, sub_action)
                    req_hidden = sub_hidden
                    trigger_name, trigger_value, cid = sub_actions[code]
                else:
                    req_url = detail_url
                    req_hidden = hidden
                    trigger_name, trigger_value, cid = actions[code]
                payload = {**req_hidden, trigger_name: trigger_value, "id": cid, "publico": "public"}
                coreq = parse_detalhe_corequisitos(client.read(req_url, payload), code)
                if coreq is not None:
                    rows[code]["coRequisitos"] = coreq
                break
            except OSError, ValueError:
                if attempt == 2:
                    raise
    return rows


def _norm_name(value):
    return " ".join(str(value or "").upper().split())


def _load_offered_catalog(data_dir):
    codes = set()
    names = {}
    index_path = data_dir / "index.json"
    if index_path.exists():
        index = json.loads(index_path.read_text(encoding="utf-8"))
        for entry in index.get("semestres", []):
            arquivo = entry.get("arquivo")
            if isinstance(arquivo, str) and (data_dir / arquivo).exists():
                payload = json.loads((data_dir / arquivo).read_text(encoding="utf-8"))
                for item in payload.get("disciplinas", []):
                    code = item.get("codigo")
                    if not code:
                        continue
                    codes.add(code)
                    nome = _norm_name(item.get("nome"))
                    if nome:
                        names.setdefault(code, set()).add(nome)
    return codes, names


def _should_keep_previous(code, previous, item, offered_names, explicit_codes):
    if explicit_codes or not isinstance(previous, dict):
        return False
    names = offered_names.get(code)
    if not names:
        return False
    return _norm_name(previous.get("nome")) in names and _norm_name(item.get("nome")) not in names


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--codigo", action="append", help="Código específico; repetível. Padrão: todos os prefixos do semestre."
    )
    parser.add_argument(
        "--nivel", choices=["G", "S", "F", "L", "R"], default="G", help="Nível de ensino do catálogo (padrão: G)."
    )
    parser.add_argument(
        "--todos",
        action="store_true",
        help="Inclui todos os códigos presentes nos semestres publicados e em componentes.json.",
    )
    parser.add_argument(
        "--corequisitos",
        action="store_true",
        help="Também consulta os detalhes de cada componente para coletar o campo Co-Requisitos.",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=2,
        help="Número de sessões paralelas ao usar --corequisitos (1 a 4; padrão: 2).",
    )
    parser.add_argument(
        "--checkpoint",
        help="Arquivo JSON opcional para retomar uma coleta longa de --corequisitos sem alterar componentes.json antes do fim.",
    )
    args = parser.parse_args(argv)
    if args.workers < 1 or args.workers > 4:
        parser.exit(2, "--workers deve estar entre 1 e 4.\n")
    try:
        path = DATA / "componentes.json"
        cache = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"componentes": {}}
        components = {code: dict(item) for code, item in cache["componentes"].items()}
        explicit_codes = bool(args.codigo)
        if explicit_codes:
            if any(not CODE_RE.fullmatch(code) for code in args.codigo):
                raise ValueError("Código inválido; use, por exemplo, MAT0026.")
            offered_names = {}
            codes = set(args.codigo)
            queries = sorted(codes)
        else:
            offered_codes, offered_names = _load_offered_catalog(DATA)
            if args.todos:
                codes = set(components) | offered_codes
            else:
                semester = read_semester()
                subjects = json.loads((DATA / (semester.replace(".", "-") + ".json")).read_text(encoding="utf-8"))[
                    "disciplinas"
                ]
                codes = {item["codigo"] for item in subjects}
            queries = sorted({re.match(r"[A-Z]+", code)[0] for code in codes})

        checkpoint_path = Path(args.checkpoint) if args.checkpoint else None
        done_queries = {}
        if checkpoint_path and checkpoint_path.exists():
            saved = json.loads(checkpoint_path.read_text(encoding="utf-8"))
            if saved.get("nivel") == args.nivel and isinstance(saved.get("queries"), dict):
                done_queries = {k: v for k, v in saved["queries"].items() if isinstance(v, dict)}
                print(f"Retomando checkpoint: {len(done_queries)}/{len(queries)} consultas já concluídas.", flush=True)

        kept_other_level = set()
        found = set()

        def merge_component(code, item, preserve_coreq=False):
            previous = components.get(code)
            if _should_keep_previous(code, previous, item, offered_names, explicit_codes):
                kept_other_level.add(code)
                return False
            if preserve_coreq and isinstance(previous, dict) and "coRequisitos" in previous:
                item = {**item, "coRequisitos": previous["coRequisitos"]}
            components[code] = item
            found.add(code)
            return True

        if args.corequisitos:
            for query, saved_rows in done_queries.items():
                if query in queries:
                    for code, item in saved_rows.items():
                        if code in codes:
                            merge_component(code, item)
            pending = [query for query in queries if query not in done_queries]
            sessions = local()

            def _target_for(query):
                if args.codigo:
                    return {query}
                return {c for c in codes if re.match(r"[A-Z]+", c)[0] == query}

            def run_query(query):
                if not hasattr(sessions, "client"):
                    sessions.client = Sigaa()
                rows = search_with_corequisitos(sessions.client, query, _target_for(query), args.nivel)
                time.sleep(0.3)
                return rows

            if pending:
                completed = len(queries) - len(pending)

                def finish_query(query, rows):
                    nonlocal completed
                    completed += 1
                    done_queries[query] = rows
                    for code, item in rows.items():
                        merge_component(code, item)
                    if checkpoint_path:
                        atomic_json(checkpoint_path, {"nivel": args.nivel, "queries": done_queries})
                    com_coreq = sum(1 for item in rows.values() if "coRequisitos" in item)
                    print(
                        f"{completed}/{len(queries)} {query}: {len(rows)} componentes ({com_coreq} com co-requisito)",
                        flush=True,
                    )

                if args.workers == 1 or len(pending) == 1:
                    client = Sigaa()
                    for index, query in enumerate(pending):
                        if index:
                            time.sleep(0.3)
                        finish_query(query, search_with_corequisitos(client, query, _target_for(query), args.nivel))
                else:
                    with ThreadPoolExecutor(max_workers=args.workers) as pool:
                        tasks = {pool.submit(run_query, query): query for query in pending}
                        try:
                            for task in as_completed(tasks):
                                finish_query(tasks[task], task.result())
                        except Exception:
                            for task in tasks:
                                task.cancel()
                            raise
        else:
            client = Sigaa()
            for index, query in enumerate(queries):
                if index:
                    time.sleep(0.5)
                rows = search(client, query, args.nivel)
                rows = {code: item for code, item in rows.items() if code in codes}
                for code, item in rows.items():
                    merge_component(code, item, preserve_coreq=True)
                print(f"{index + 1}/{len(queries)} {query}: {len(rows)} componentes", flush=True)

        if not found and not kept_other_level:
            raise ValueError("Nenhum componente encontrado; cache anterior preservado.")
        now = timestamp()
        output = {
            "fonte": SOURCE,
            "atualizadoEm": now,
        }
        if (
            args.corequisitos
            and not args.codigo
            and args.nivel == "G"
            and (args.todos or not cache.get("corequisitosAtualizadoEm"))
        ):
            output["corequisitosAtualizadoEm"] = now
        elif "corequisitosAtualizadoEm" in cache:
            output["corequisitosAtualizadoEm"] = cache["corequisitosAtualizadoEm"]
        output["componentes"] = dict(sorted(components.items()))
        atomic_json(path, output)
        if checkpoint_path and checkpoint_path.exists():
            checkpoint_path.unlink()
        if kept_other_level:
            print(
                f"Preservados {len(kept_other_level)} componentes cujo nome no cache confere com a oferta publicada "
                "(use --codigo/--nivel para atualizar manualmente)."
            )
        total_coreq = sum(1 for item in components.values() if "coRequisitos" in item)
        print(
            f"Atualizados {len(found)} componentes ({total_coreq} com co-requisito no cache); "
            f"{len(codes - components.keys())} códigos sem carga no cache."
        )
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f"Coleta interrompida; cache anterior preservado: {error}\n")


if __name__ == "__main__":
    main()
