from copy import deepcopy
import json
from unittest.mock import patch

from bs4 import BeautifulSoup
import pytest

from scripts.scrapers.coletar_turmas import (
    atomic_json,
    collect,
    merge_subjects,
    omit_standard_dates,
    parse_results,
    parse_units,
    payload,
    published_unit_ids,
    is_postgraduate,
    update_units,
    collect_catalog,
    read_semester,
    update_index,
    main,
)


def soup(html):
    return BeautifulSoup(html, "html.parser")


def result_html(semester="2026.2"):
    return soup(f"""<table class="listagem">
    <tr class="agrupador"><td><span class="tituloDisciplina">CIC0001 - COMPUTAÇÃO</span></td></tr>
    <tr class="linhaPar"><td>01</td><td>{semester}</td><td>ANA (30h)<br>JOÃO (30h)</td>
    <td>24M12 (10/08/2026 - 14/12/2026)<span class="popUp">Segunda e quarta</span></td>
    <td></td><td>0</td><td>--</td><td>ICC - SALA 01</td></tr></table>""")


def test_parse_classroom_preserves_source_values():
    subject, classroom = parse_results(result_html(), "2026.2")[0]
    assert subject == ("CIC0001", "COMPUTAÇÃO")
    assert classroom == {
        "numero": "01",
        "professores": [{"nome": "ANA", "cargaHoraria": 30}, {"nome": "JOÃO", "cargaHoraria": 30}],
        "horarios": ["24M12"],
        "horariosPeriodos": [{"horarios": ["24M12"], "inicio": "2026-08-10", "fim": "2026-12-14"}],
        "local": "ICC - SALA 01",
        "vagas": 0,
        "matriculados": None,
    }


def test_parse_classroom_splits_comma_separated_date_ranges():
    html = soup("""<table class="listagem">
    <tr class="agrupador"><td><span class="tituloDisciplina">CEM0142 - FUTMANOBOL</span></td></tr>
    <tr class="linhaPar"><td>01</td><td>2026.4</td><td>ANA (30h)</td>
    <td>2T56 7T123456 2N1234 (11/01/2027 - 12/02/2027), 2T56 7T123456 2N1234 7N12 (13/02/2027 - 17/02/2027)</td>
    <td></td><td>75</td><td>0</td><td>A definir</td></tr></table>""")
    _, classroom = parse_results(html, "2026.4")[0]
    assert classroom["horarios"] == ["2T56", "7T123456", "2N1234", "7N12"]
    assert classroom["horariosPeriodos"] == [
        {"horarios": ["2T56", "7T123456", "2N1234"], "inicio": "2027-01-11", "fim": "2027-02-12"},
        {"horarios": ["2T56", "7T123456", "2N1234", "7N12"], "inicio": "2027-02-13", "fim": "2027-02-17"},
    ]


def test_missing_table_or_wrong_semester_is_not_empty_result():
    with pytest.raises(ValueError):
        parse_results(soup("<html>Sessão expirada</html>"), "2026.2")
    with pytest.raises(ValueError):
        parse_results(result_html("2026.1"), "2026.2")
    assert parse_results(soup('<ul class="erros"><li>Não foram encontrados resultados</li></ul>'), "2026.2") == []
    with pytest.raises(ValueError):
        parse_results(
            soup('<ul class="erros"><li>Não foram encontrados resultados</li><li>Erro interno</li></ul>'), "2026.2"
        )


def test_form_keeps_viewstate_and_dynamic_button():
    form = soup("""<form><input name="formTurma" value="formTurma">
    <input name="javax.faces.ViewState" value="state123">
    <input type="submit" name="dynamic123" value="Buscar">
    <select name="formTurma:inputDepto"><option value="0">Escolha</option>
    <option value="508">COMPUTAÇÃO</option></select></form>""").form
    assert parse_units(form) == {"508": "COMPUTAÇÃO"}
    values = payload(form, "508", "2026.2")
    assert values["dynamic123"] == "Buscar"
    assert values["javax.faces.ViewState"] == "state123"
    assert values["formTurma:inputNivel"] == ""
    assert values["formTurma:inputDepto"] == "508"
    assert values["formTurma:inputAno"] == "2026"
    assert values["formTurma:inputPeriodo"] == "2"


def test_duplicates_merge_units_but_distinct_rows_are_preserved():
    rows = parse_results(result_html(), "2026.2")
    merged = merge_subjects({"508": rows, "504": deepcopy(rows)})
    assert len(merged) == 1
    assert len(merged[0]["turmas"]) == 1
    assert merged[0]["turmas"][0]["unidades"] == ["508", "504"]
    other = deepcopy(rows)
    other[0][1]["vagas"] = 30
    variants = merge_subjects({"508": rows, "504": other})[0]["turmas"]
    assert len(variants) == 2
    assert {row["vagas"] for row in variants} == {0, 30}
    assert {row["numero"] for row in variants} == {"01"}


def test_partial_collection_fails():
    class Client:
        def search(self, unit, semester):
            if unit == "504":
                raise RuntimeError("Falha de conexão")
            return parse_results(result_html(), semester)

    with patch("scripts.scrapers.coletar_turmas.time.sleep"), pytest.raises(RuntimeError):
        collect("2026.2", {"508": "Computação", "504": "Exatas"}, Client())


def test_failed_json_write_preserves_previous_file(tmp_path):
    path = tmp_path / "2026-2.json"
    path.write_text('{"anterior":true}', encoding="utf-8")
    with pytest.raises(ValueError):
        atomic_json(path, {"invalid": float("nan")})
    assert path.read_text(encoding="utf-8") == '{"anterior":true}'
    assert list(tmp_path.iterdir()) == [path]


def test_unit_selection_uses_complete_catalog_without_network():
    assert is_postgraduate("PROGRAMA DE PÓS-GRADUAÇÃO EM COMPUTAÇÃO")
    assert not is_postgraduate("DEPTO CIÊNCIAS DA COMPUTAÇÃO")
    catalog = {
        "semesters": ["2026.2"],
        "source": "sigaa",
        "generated_at": "2026-10-17",
        "units": {"1": "DEPARTAMENTO A", "2": "DEPARTAMENTO B", "3": "PROGRAMA DE PÓS-GRADUAÇÃO"},
        "units_without_classes": [2],
    }
    result = update_units("2026.2", catalog)
    assert result["unidades"] == {"1": "DEPARTAMENTO A"}
    assert result["unidadesColeta"] == ["1"]
    assert result["unidadesPosGraduacao"] == ["3"]
    assert result["unidadesSemTurmas"] == ["2"]
    preserved = update_units("2026.2", catalog, preserved_unit_ids={"2"})
    assert preserved["unidades"] == {"1": "DEPARTAMENTO A", "2": "DEPARTAMENTO B"}
    assert preserved["unidadesColeta"] == ["1"]
    with pytest.raises(ValueError):
        update_units("2027.1", catalog)


def test_complete_catalog_queries_every_unit_including_postgraduate():
    form = soup("""<form><select name="formTurma:inputDepto">
    <option value="1">DEPARTAMENTO A</option><option value="2">DEPARTAMENTO B</option>
    <option value="3">PROGRAMA DE PÓS-GRADUAÇÃO</option></select></form>""").form

    class Client:
        def form(self):
            return form

    rows = parse_results(result_html(), "2026.2")
    with patch("scripts.scrapers.coletar_turmas.query_units", return_value={"1": rows, "2": [], "3": rows}) as query:
        result = collect_catalog("2026.2", Client())
    assert set(query.call_args.args[1]) == {"1", "2", "3"}
    assert result["units_without_classes"] == [2]
    assert result["prefixes"] == {"CIC": [1, 3]}
    assert result["semesters"] == ["2026.2"]
    with patch("scripts.scrapers.coletar_turmas.query_units", return_value={"1": [], "2": [], "3": []}):
        with pytest.raises(ValueError):
            collect_catalog("2026.2", Client())


def test_alternative_names_for_same_code_are_preserved():
    rows = parse_results(result_html(), "2026.2")
    other = [(("CIC0001", "INTRODUÇÃO À COMPUTAÇÃO"), rows[0][1])]
    subject = merge_subjects({"508": rows, "504": other})[0]
    assert subject["nome"] == "COMPUTAÇÃO"
    assert subject["nomesAlternativos"] == ["INTRODUÇÃO À COMPUTAÇÃO"]
    assert len(subject["turmas"]) == 1


def test_semester_config_validates_value(tmp_path):
    path = tmp_path / "coleta.json"
    for valid in ["2026.1", "2026.2", "2026.3", "2026.4"]:
        path.write_text(json.dumps({"semestre": valid}), encoding="utf-8")
        assert read_semester(path) == valid
    for value in [{}, {"semestre": "2026.0"}, {"semestre": "2026.5"}, {"semestre": 2026.2}, []]:
        path.write_text(json.dumps(value), encoding="utf-8")
        with pytest.raises(ValueError):
            read_semester(path)


def test_published_unit_ids_and_active_collection_subset(tmp_path):
    (tmp_path / "index.json").write_text(
        json.dumps(
            {
                "versao": 1,
                "semestres": [
                    {"semestre": "2026.4", "arquivo": "2026-4.json"},
                    {"semestre": "2026.2", "arquivo": "2026-2.json"},
                ],
            }
        ),
        encoding="utf-8",
    )
    (tmp_path / "2026-4.json").write_text(
        json.dumps({"disciplinas": [{"codigo": "CIC0004", "nome": "APC", "turmas": [{"unidades": ["508"]}]}]}),
        encoding="utf-8",
    )
    (tmp_path / "2026-2.json").write_text(
        json.dumps({"disciplinas": [{"codigo": "MAT0025", "nome": "C1", "turmas": [{"unidades": ["518"]}]}]}),
        encoding="utf-8",
    )
    assert published_unit_ids(tmp_path) == {"508", "518"}

    (tmp_path / "unidades.json").write_text(
        json.dumps(
            {
                "versao": 1,
                "semestreVerificado": "2026.4",
                "unidades": {"508": "COMPUTAÇÃO", "518": "MATEMÁTICA"},
                "unidadesColeta": ["508"],
            }
        ),
        encoding="utf-8",
    )
    captured = {}

    def fake_collect(semester, units):
        captured["semester"] = semester
        captured["units"] = units
        return {
            "atualizadoEm": "2026-12-01T00:00:00+00:00",
            "semestre": semester,
            "disciplinas": [{"codigo": "CIC0004", "nome": "APC", "turmas": [{"numero": "01", "unidades": ["508"]}]}],
        }

    with (
        patch("scripts.scrapers.coletar_turmas.DATA", tmp_path),
        patch("scripts.scrapers.coletar_turmas.read_semester", return_value="2026.4"),
        patch("scripts.scrapers.coletar_turmas.collect", side_effect=fake_collect),
    ):
        main(["turmas"])

    assert captured == {"semester": "2026.4", "units": {"508": "COMPUTAÇÃO"}}
    index = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))
    assert [item["semestre"] for item in index["semestres"]] == ["2026.4", "2026.2"]
    assert (tmp_path / "2026-4.json").exists()
    assert json.loads((tmp_path / "2026-2.json").read_text(encoding="utf-8"))["disciplinas"][0]["codigo"] == "MAT0025"


def test_unidades_preserves_current_semester_units_when_subsequent_scrape_fails(tmp_path):
    (tmp_path / "index.json").write_text(
        json.dumps({"versao": 1, "semestres": [{"semestre": "2026.4", "arquivo": "2026-4.json"}]}),
        encoding="utf-8",
    )
    (tmp_path / "2026-4.json").write_text(
        json.dumps({"disciplinas": [{"codigo": "CIC0004", "nome": "APC", "turmas": [{"unidades": ["508"]}]}]}),
        encoding="utf-8",
    )
    (tmp_path / "classroom_code_units.json").write_text(
        json.dumps(
            {
                "source": "sigaa",
                "generated_at": "2026-12-02",
                "semesters": ["2026.4"],
                "units": {"508": "DEPTO COMPUTAÇÃO", "524": "INSTITUTO DE FÍSICA"},
                "units_without_classes": [508],
            }
        ),
        encoding="utf-8",
    )
    with (
        patch("scripts.scrapers.coletar_turmas.DATA", tmp_path),
        patch("scripts.scrapers.coletar_turmas.read_semester", return_value="2026.4"),
    ):
        main(["unidades"])
        with (
            patch("scripts.scrapers.coletar_turmas.collect", side_effect=RuntimeError("Falha de rede")),
            pytest.raises(SystemExit),
        ):
            main(["turmas"])

    unidades = json.loads((tmp_path / "unidades.json").read_text(encoding="utf-8"))
    assert unidades["unidades"] == {"508": "DEPTO COMPUTAÇÃO", "524": "INSTITUTO DE FÍSICA"}
    assert unidades["unidadesColeta"] == ["524"]


def test_index_preserves_other_semesters_without_duplicates():
    previous = {"semestre": "2026.1", "arquivo": "2026-1.json"}
    index = {"versao": 1, "semestrePrincipal": "2026.1", "semestres": [previous]}
    data = {"semestre": "2026.2", "atualizadoEm": "now", "disciplinas": [{"turmas": [{}, {}]}]}
    updated = update_index(update_index(index, data), data)
    assert updated["semestrePrincipal"] == "2026.1"
    assert len(updated["semestres"]) == 2
    assert updated["semestres"][0]["turmas"] == 2
    assert updated["semestres"][1] == previous
    assert index["semestres"] == [previous]


def test_semester_flag_removed_before_any_network_call():
    with patch("scripts.scrapers.coletar_turmas.Sigaa") as client:
        with pytest.raises(SystemExit) as error:
            main(["turmas", "--semestre", "2026.2"])
        assert error.value.code == 2
        client.assert_not_called()


def test_json_output_is_readable(tmp_path):
    path = tmp_path / "result.json"
    atomic_json(path, {"units": {"1": "Computação"}})
    assert '\n  "units": {' in path.read_text(encoding="utf-8")
    assert json.loads(path.read_text(encoding="utf-8")) == {"units": {"1": "Computação"}}


@pytest.mark.parametrize(
    ("semester", "start", "end"), [("2026.4", "2027-01-11", "2027-02-17"), ("2027.1", "2027-03-15", "2027-07-16")]
)
def test_omit_only_standard_dates(semester, start, end):
    regular = {"inicio": start, "fim": end, "horarios": ["2M1"]}
    short = {**regular, "fim": "2027-01-20" if semester == "2026.4" else "2027-05-14"}
    rows = [{"horarios": ["2M1"], "horariosPeriodos": periods} for periods in [[regular], [short], [regular, short]]]
    omit_standard_dates([{"turmas": rows}], semester)
    assert rows[0] == {"horarios": ["2M1"]}
    assert rows[1]["horariosPeriodos"] == [short]
    assert rows[2]["horariosPeriodos"] == [regular, short]


def test_correct_only_stale_fce0272_location():
    html = result_html("2027.1")
    html.select_one(".tituloDisciplina").string = "FCE0272 - EXEMPLO"
    cells = html.select(".linhaPar td")
    cells[0].string = "04"
    cells[7].string = "Sala UAC 01 - Etapa 3 = 12/09/2026; 8hs"
    assert parse_results(html, "2027.1")[0][1]["local"] == "Sala UAC 01"
    cells[7].string = "Sala UAC 01 - Etapa 3 = 12/05/2027; 8hs"
    assert parse_results(html, "2027.1")[0][1]["local"] == cells[7].string
