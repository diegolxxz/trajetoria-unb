"""Fixtures reduced from the public SIGAA response for MAT0026 (2026-10-27)."""

import unittest
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from bs4 import BeautifulSoup

from scripts.scrapers.coletar_componentes import (
    component_payload,
    main,
    parse_componentes,
    parse_detail_actions,
    parse_detalhe_corequisitos,
    parse_expressao_requisitos,
)


HTML = """
<table class="listagem"><thead><tr><th>Código</th><th>Nome</th><th>Tipo</th>
<!-- <th>CR Total</th> --><th>CH Total</th><th></th></tr></thead><tbody>
<tr class="linhaPar"><td>MAT0026</td><td>CÁLCULO 2</td><td>DISCIPLINA</td>
<td>90h</td><td><a title="Detalhes do Componente Curricular"
onclick="jsfcljs(document.getElementById('formListagemComponentes'),{'id':'177892','publico':'public'},'');">Detalhes</a></td></tr>
</tbody></table>
"""


class ComponentesTests(unittest.TestCase):
    def test_reads_official_total_workload_without_inventing_credits(self):
        self.assertEqual(
            parse_componentes(BeautifulSoup(HTML, "html.parser")),
            {"MAT0026": {"nome": "CÁLCULO 2", "cargaHoraria": 90}},
        )

    def test_missing_workload_is_not_zero(self):
        with self.assertRaises(ValueError):
            parse_componentes(BeautifulSoup(HTML.replace("90h", ""), "html.parser"))

    def test_rejects_changed_column_meaning(self):
        with self.assertRaises(ValueError):
            parse_componentes(BeautifulSoup(HTML.replace("CH Total", "CH Docente"), "html.parser"))

    def test_errors_and_missing_results_do_not_become_empty_cache(self):
        with self.assertRaises(ValueError):
            parse_componentes(BeautifulSoup("<ul class='erros'><li>Sessão expirada</li></ul>", "html.parser"))

    def test_conflicting_duplicate_metadata_is_rejected(self):
        row = BeautifulSoup(HTML, "html.parser").select_one("tbody tr")
        with self.assertRaises(ValueError):
            parse_componentes(
                BeautifulSoup(HTML.replace("</tbody>", str(row).replace("90h", "60h") + "</tbody>"), "html.parser")
            )

    def test_search_keeps_dynamic_code_input_and_public_viewstate(self):
        form = BeautifulSoup(
            """<form><input type="hidden" name="javax.faces.ViewState" value="j_id1">
        <input type="text" name="form:dynamic11" onchange="marcar('form:checkCodigo');">
        <input type="text" name="form:dynamic13" onchange="marcar('form:checkNome');"></form>""",
            "html.parser",
        ).form
        values = component_payload(form, "MAT", "G")
        self.assertEqual(values["form:dynamic11"], "MAT")
        self.assertEqual(values["javax.faces.ViewState"], "j_id1")
        self.assertEqual(values["form:checkCodigo"], "on")
        self.assertNotIn("form:checkNome", values)

    def test_network_failure_preserves_existing_cache(self):
        with TemporaryDirectory() as directory:
            data = Path(directory)
            (data / "2026-2.json").write_text(json.dumps({"disciplinas": [{"codigo": "MAT0026"}]}), encoding="utf-8")
            path = data / "componentes.json"
            previous = '{"componentes":{"MAT0026":{"cargaHoraria":90}}}'
            path.write_text(previous, encoding="utf-8")
            with (
                patch("scripts.scrapers.coletar_componentes.DATA", data),
                patch("scripts.scrapers.coletar_componentes.read_semester", return_value="2026.2"),
                patch("scripts.scrapers.coletar_componentes.Sigaa"),
                patch("scripts.scrapers.coletar_componentes.search", side_effect=OSError("network unavailable")),
            ):
                with self.assertRaises(SystemExit) as error:
                    main([])
            self.assertEqual(error.exception.code, 1)
            self.assertEqual(path.read_text(encoding="utf-8"), previous)

    def test_parses_and_simplifies_corequisite_expressions(self):
        self.assertIsNone(parse_expressao_requisitos("-"))
        self.assertIsNone(parse_expressao_requisitos("   "))
        self.assertEqual(parse_expressao_requisitos("( FGA0073 )"), [["FGA0073"]])
        self.assertEqual(parse_expressao_requisitos("( ( ENE0039 ) )"), [["ENE0039"]])
        self.assertEqual(parse_expressao_requisitos("( MAT0026 E MAT0025 )"), [["MAT0025", "MAT0026"]])
        self.assertEqual(parse_expressao_requisitos("( MAT0026 OU MAT0025 )"), [["MAT0025"], ["MAT0026"]])
        self.assertEqual(
            parse_expressao_requisitos("( MAT0025 E ( IFD0171 OU IFD0173 ) )"),
            [["IFD0171", "MAT0025"], ["IFD0173", "MAT0025"]],
        )
        self.assertEqual(parse_expressao_requisitos("( MAT0025 OU ( MAT0025 E MAT0031 ) )"), [["MAT0025"]])
        self.assertIsNone(parse_expressao_requisitos("( FGA0073 )", self_code="FGA0073"))
        for invalid in ["()", "( A E )", "A OU", "VER OBS", "A + B"]:
            with self.assertRaises(ValueError, msg=invalid):
                parse_expressao_requisitos(invalid)

    def test_parses_detail_actions_and_corequisite_summary(self):
        listing = """
        <form id="formListagemComponentes" action="/sigaa/public/componentes/busca_componentes.jsf">
          <input type="hidden" name="javax.faces.ViewState" value="j_id7" />
          <table class="listagem"><tbody>
            <tr><td>FGA0071</td><td>PRÁTICA</td><td>DISCIPLINA</td><td>30h</td><td>
              <a title="Detalhes do Componente Curricular"
                 onclick="jsfcljs(document.getElementById('formListagemComponentes'),{'formListagemComponentes:j_id_23':'formListagemComponentes:j_id_23','id':'178848','publico':'public'},'');"></a>
            </td></tr>
          </tbody></table>
        </form>
        """
        action, hidden, actions = parse_detail_actions(BeautifulSoup(listing, "html.parser"))
        self.assertEqual(action, "/sigaa/public/componentes/busca_componentes.jsf")
        self.assertEqual(hidden["javax.faces.ViewState"], "j_id7")
        self.assertEqual(
            actions["FGA0071"], ("formListagemComponentes:j_id_23", "formListagemComponentes:j_id_23", "178848")
        )

        detail = """
        <table class="visualizacao"><tbody>
          <tr><th>Código:</th><td>FGA0071</td></tr>
          <tr><th>Co-Requisitos:</th><td>( FGA0073 )</td></tr>
        </tbody></table>
        """
        self.assertEqual(parse_detalhe_corequisitos(BeautifulSoup(detail, "html.parser"), "FGA0071"), [["FGA0073"]])
        with self.assertRaises(ValueError):
            parse_detalhe_corequisitos(BeautifulSoup(detail, "html.parser"), "OUTRO01")

    def test_regular_run_preserves_existing_corequisites(self):
        with TemporaryDirectory() as directory:
            data = Path(directory)
            (data / "2026-2.json").write_text(json.dumps({"disciplinas": [{"codigo": "FGA0071"}]}), encoding="utf-8")
            path = data / "componentes.json"
            path.write_text(
                json.dumps(
                    {
                        "corequisitosAtualizadoEm": "2026-12-01T00:00:00+00:00",
                        "componentes": {
                            "FGA0071": {"nome": "PRÁTICA", "cargaHoraria": 30, "coRequisitos": [["FGA0073"]]}
                        },
                    }
                ),
                encoding="utf-8",
            )
            with (
                patch("scripts.scrapers.coletar_componentes.DATA", data),
                patch("scripts.scrapers.coletar_componentes.read_semester", return_value="2026.2"),
                patch("scripts.scrapers.coletar_componentes.Sigaa"),
                patch(
                    "scripts.scrapers.coletar_componentes.search",
                    return_value={"FGA0071": {"nome": "PRÁTICA DE ED1", "cargaHoraria": 30}},
                ),
            ):
                main([])
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(saved["corequisitosAtualizadoEm"], "2026-12-01T00:00:00+00:00")
            self.assertEqual(saved["componentes"]["FGA0071"]["coRequisitos"], [["FGA0073"]])

    def test_bulk_run_preserves_cached_component_matching_offered_name(self):
        with TemporaryDirectory() as directory:
            data = Path(directory)
            (data / "index.json").write_text(
                json.dumps({"semestres": [{"semestre": "2026.2", "arquivo": "2026-2.json"}]}),
                encoding="utf-8",
            )
            (data / "2026-2.json").write_text(
                json.dumps({"disciplinas": [{"codigo": "CCA0193", "nome": "GOVERNANÇA NO SETOR PÚBLICO"}]}),
                encoding="utf-8",
            )
            path = data / "componentes.json"
            path.write_text(
                json.dumps(
                    {
                        "corequisitosAtualizadoEm": "2026-12-01T00:00:00+00:00",
                        "componentes": {"CCA0193": {"nome": "GOVERNANÇA NO SETOR PÚBLICO", "cargaHoraria": 20}},
                    }
                ),
                encoding="utf-8",
            )
            with (
                patch("scripts.scrapers.coletar_componentes.DATA", data),
                patch("scripts.scrapers.coletar_componentes.Sigaa"),
                patch(
                    "scripts.scrapers.coletar_componentes.search_with_corequisitos",
                    return_value={"CCA0193": {"nome": "CONTABILIDADE RURAL", "cargaHoraria": 60}},
                ),
            ):
                main(["--corequisitos", "--todos"])
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(
                saved["componentes"]["CCA0193"],
                {"nome": "GOVERNANÇA NO SETOR PÚBLICO", "cargaHoraria": 20},
            )
            self.assertNotEqual(saved["corequisitosAtualizadoEm"], "2026-12-01T00:00:00+00:00")

            # Consulta explícita com --codigo permite sobrescrever intencionalmente
            with (
                patch("scripts.scrapers.coletar_componentes.DATA", data),
                patch("scripts.scrapers.coletar_componentes.Sigaa"),
                patch(
                    "scripts.scrapers.coletar_componentes.search",
                    return_value={"CCA0193": {"nome": "CONTABILIDADE RURAL", "cargaHoraria": 60}},
                ),
            ):
                main(["--nivel", "G", "--codigo", "CCA0193"])
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(saved["componentes"]["CCA0193"]["cargaHoraria"], 60)

    def test_partial_corequisites_run_keeps_existing_timestamp(self):
        with TemporaryDirectory() as directory:
            data = Path(directory)
            (data / "2026-4.json").write_text(json.dumps({"disciplinas": [{"codigo": "MAT0026"}]}), encoding="utf-8")
            path = data / "componentes.json"
            path.write_text(
                json.dumps(
                    {
                        "corequisitosAtualizadoEm": "2026-12-01T00:00:00+00:00",
                        "componentes": {"MAT0026": {"nome": "CÁLCULO 2", "cargaHoraria": 90}},
                    }
                ),
                encoding="utf-8",
            )
            with (
                patch("scripts.scrapers.coletar_componentes.DATA", data),
                patch("scripts.scrapers.coletar_componentes.read_semester", return_value="2026.4"),
                patch("scripts.scrapers.coletar_componentes.Sigaa"),
                patch(
                    "scripts.scrapers.coletar_componentes.search_with_corequisitos",
                    return_value={"MAT0026": {"nome": "CÁLCULO 2", "cargaHoraria": 90}},
                ),
            ):
                main(["--corequisitos"])
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(saved["corequisitosAtualizadoEm"], "2026-12-01T00:00:00+00:00")


if __name__ == "__main__":
    unittest.main()
