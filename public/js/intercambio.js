/* global IntercambioCalculos */
(() => {
    const $ = (id) => document.getElementById(id);
    const el = AppUnB.elemento;
    const formato = AppUnB.numero;
    const slug = document.body.dataset.edital;
    const chaveFiltros = `calculadora-unb:filtros:${slug}`;
    const camposTabela = ['matricula', 'curso', 'ira', 'ipf', 'notaFinal', 'alocacao'];
    const rotulosTabela = ['Matrícula', 'Curso', 'IRA', 'IPF', 'Nota final', 'Alocação definitiva'];
    let dados;
    let cursosPorNome = new Map();
    let indiceResultados = new WeakMap();

    function explicarReferencias(curso) {
        if (curso.variantes.length < 2) return null;
        const ajuda = el('details', 'ajuda-referencias');
        ajuda.append(el('summary', '', `Por que há ${curso.variantes.length} referências?`));
        const semTurno = curso.variantes.some((v) => !v.turno);
        ajuda.append(
            el(
                'p',
                '',
                semTurno
                    ? 'Este curso tem mais de uma referência de média e desvio. A fonte não identifica o turno de todas elas. Compare sua simulação com a referência indicada em cada candidato.'
                    : 'Cada referência usa a média e o desvio do turno indicado na publicação. Compare sua simulação com os candidatos da mesma referência.',
            ),
        );
        return ajuda;
    }

    function temConteudo(valor) {
        return valor != null && !/^(?:\s*|[-–—]+|n\/a)$/i.test(String(valor).trim());
    }

    async function carregarJson(caminho) {
        const resposta = await fetch(new URL(caminho, AppUnB.raiz));
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        return resposta.json();
    }

    function opcoesCurso(select) {
        const fragmento = document.createDocumentFragment();
        dados.cursos.forEach((c) => {
            const opcao = el('option', '', c.nome);
            opcao.value = c.nome;
            fragmento.append(opcao);
        });
        select.append(fragmento);
    }

    function indexarDados() {
        cursosPorNome = new Map(dados.cursos.map((c) => [c.nome, c]));
        indiceResultados = new WeakMap();
        for (const r of dados.resultados) {
            const cursoBase = CalculosUnB.cursoBase(r.curso);
            const curso = cursosPorNome.get(cursoBase);
            let referencia = '';
            if (curso && curso.variantes.length >= 2) {
                const indice = curso.variantes.findIndex(
                    (v) => v.cursoFonte === r.curso && v.media === r.media && v.desvio === r.desvio,
                );
                if (indice >= 0) referencia = `Referência ${indice + 1}`;
            }
            indiceResultados.set(r, {
                cursoBase,
                alocado: CalculosUnB.alocado(r.alocacao),
                busca: CalculosUnB.normalizar(
                    [
                        r.matricula,
                        r.curso,
                        ...r.opcoes,
                        r.idiomas,
                        r.alocacao,
                        r.situacaoInscricao,
                        r.classificacao,
                        r.observacao,
                    ].join(' '),
                ),
                idiomas: AppUnB.idiomas(r.idiomas || ''),
                referencia,
            });
        }
    }

    function restaurarPerfil() {
        const perfil = AppUnB.perfil();
        AppUnB.preencherNumero($('meuIra'), perfil.ira);
        AppUnB.preencherNumero($('meuIpf'), perfil.ipf);
        AppUnB.preencherCurso($('meuCurso'), perfil.curso);
        AppUnB.atualizarCursos();
        const indisponivel = perfil.curso && !$('meuCurso').value;
        $('avisoCurso').hidden = !indisponivel;
        $('avisoCurso').textContent = indisponivel
            ? `O curso salvo (${perfil.curso}) não aparece nesta publicação. Selecione outro curso para simular; nenhuma média de outro edital será usada.`
            : '';
    }

    function simular() {
        const curso = cursosPorNome.get($('meuCurso').value);
        const iraTexto = AppUnB.valorNumero($('meuIra'));
        const ipfTexto = AppUnB.valorNumero($('meuIpf'));
        const ira = Number(iraTexto);
        const ipf = Number(ipfTexto);
        const incompleto = iraTexto === '' || ipfTexto === '';
        const invalido =
            !incompleto &&
            (!Number.isFinite(ira) || ira < 0 || ira > 5 || !Number.isFinite(ipf) || ipf < 0 || ipf > 100);
        $('meuIra').setAttribute(
            'aria-invalid',
            String($('meuIra').value !== '' && (!Number.isFinite(ira) || ira < 0 || ira > 5)),
        );
        $('meuIpf').setAttribute(
            'aria-invalid',
            String($('meuIpf').value !== '' && (!Number.isFinite(ipf) || ipf < 0 || ipf > 100)),
        );
        $('erroPerfil').hidden = !invalido;
        $('erroPerfil').textContent = 'Informe um IRA entre 0 e 5 e um IPF entre 0% e 100%.';
        $('notasSimuladas').replaceChildren();
        mostrarReferenciasCurso($('filtroCurso').value);
        if (dados.formula.tipo === 'ira-direto') {
            if (incompleto || invalido) return;
            const nota = CalculosUnB.nota(ira, ipf, null, null, dados.formula);
            const card = el('article', 'card-nota');
            card.append(el('h3', '', 'Sua nota final'));
            card.append(el('strong', 'nota-final', formato(nota.final, 5)));
            $('notasSimuladas').append(card);
            return;
        }
        if (!curso || incompleto || invalido) return;
        const fragmento = document.createDocumentFragment();
        curso.variantes.forEach((v, i) => {
            const nota = CalculosUnB.nota(ira, ipf, v.media, v.desvio, dados.formula);
            const card = el('article', 'card-nota');
            const titulo = curso.variantes.length > 1 ? `Referência ${i + 1}` : 'Sua nota';
            card.append(el('h3', '', v.turno ? `${titulo} · ${v.turno}` : titulo));
            if (v.motivo) {
                card.append(el('p', 'texto-apoio detalhes-calculo', v.motivo));
                fragmento.append(card);
                return;
            }
            card.append(
                el(
                    'strong',
                    'nota-final',
                    nota ? `${v.estimada ? '≈ ' : ''}${formato(nota.final, 4)}` : 'Indisponível',
                ),
            );
            const detalhes = el('div', 'detalhes-calculo');
            detalhes.append(el('span', '', `Média ${formato(v.media)}`), el('span', '', `Desvio ${formato(v.desvio)}`));
            if (nota) detalhes.append(el('span', '', `IRA padronizado ${formato(nota.padronizado)}`));
            if (v.estimada) detalhes.append(el('span', '', 'Valores estimados pelo IRA padronizado publicado.'));
            card.append(detalhes);
            fragmento.append(card);
        });
        const ajuda = explicarReferencias(curso);
        if (ajuda) fragmento.append(ajuda);
        $('notasSimuladas').append(fragmento);
    }

    function filtros() {
        return {
            curso: $('filtroCurso').value,
            alocacao: $('filtroAlocacao').value,
            busca: $('buscaResultado').value,
            ordem: $('ordemResultado').value,
            visualizacao: document.querySelector('[name="visualizacao"]:checked').value,
        };
    }

    function mostrarReferenciasCurso(nome) {
        const container = $('referenciasCurso');
        const curso = cursosPorNome.get(nome);
        container.replaceChildren();
        if (dados.formula.tipo === 'ira-direto' || nome === $('meuCurso').value) {
            container.hidden = true;
            return;
        }
        container.hidden = !curso;
        if (!curso) return;
        const fragmento = document.createDocumentFragment();
        fragmento.append(el('h3', 'referencias-titulo', `IRA médio e desvio — ${curso.nome}`));
        const lista = el('div', 'referencias-lista');
        curso.variantes.forEach((v, i) => {
            const card = el('div', 'referencia-curso');
            const titulo = curso.variantes.length > 1 ? `Referência ${i + 1}` : curso.nome;
            card.append(el('h4', '', v.turno ? `${titulo} · ${v.turno}` : titulo));
            if (v.motivo) {
                card.append(el('p', 'texto-apoio', v.motivo));
                lista.append(card);
                return;
            }
            const valores = el('div', 'referencia-valores');
            const media = el('p', '', 'IRA médio ');
            media.append(el('strong', '', formato(v.media, 4)));
            const desvio = el('p', '', 'Desvio padrão ');
            desvio.append(el('strong', '', formato(v.desvio, 4)));
            valores.append(media, desvio);
            card.append(valores);
            if (v.estimada)
                card.append(el('small', 'texto-apoio', 'Valores estimados pelo IRA padronizado publicado.'));
            lista.append(card);
        });
        fragmento.append(lista);
        const ajuda = explicarReferencias(curso);
        if (ajuda) fragmento.append(ajuda);
        container.append(fragmento);
    }

    function renderizarTabela() {
        const filtro = filtros();
        mostrarReferenciasCurso($('filtroCurso').value);
        const busca = CalculosUnB.normalizar(filtro.busca.trim());
        const linhas = dados.resultados
            .filter((r) => {
                const meta = indiceResultados.get(r);
                if (filtro.curso && meta.cursoBase !== filtro.curso) return false;
                if (filtro.alocacao === 'alocados' && !meta.alocado) return false;
                if (filtro.alocacao === 'nao-alocados' && meta.alocado) return false;
                return !busca || meta.busca.includes(busca);
            })
            .sort((a, b) => b[filtro.ordem] - a[filtro.ordem] || a.matricula.localeCompare(b.matricula));
        const completo = filtro.visualizacao === 'completo';
        const extras = [0, 1, 2, 3, 4].map((i) => ({ titulo: `${i + 1}ª opção`, valor: (r) => r.opcoes[i] }));
        extras.push({ titulo: 'Idiomas homologados', valor: (r) => indiceResultados.get(r).idiomas });
        const visiveis = extras.filter((c) => linhas.some((r) => temConteudo(c.valor(r))));
        const baseVisivel = camposTabela.map((c) =>
            (linhas.length ? linhas : dados.resultados).some((r) => temConteudo(r[c])),
        );
        baseVisivel[0] = completo && baseVisivel[0];
        const tabela = document.querySelector('.tabela-resultados');
        tabela.classList.toggle('modo-completo', completo);
        const cabecalho = el('tr');
        const titulos = [
            'Matrícula',
            'Curso',
            'IRA',
            'IPF',
            'Nota final',
            'Alocação definitiva',
            ...(completo ? visiveis.map((c) => c.titulo) : visiveis.length ? ['Detalhes'] : []),
        ];
        titulos.forEach((titulo, i) => {
            if (i < 6 && !baseVisivel[i]) return;
            const th = el('th', i > 5 ? 'coluna-extra' : `coluna-${i}`, titulo);
            if (titulo === 'Idiomas homologados') th.classList.add('coluna-idiomas');
            th.scope = 'col';
            cabecalho.append(th);
        });
        tabela.tHead.replaceChildren(cabecalho);
        const fragmento = document.createDocumentFragment();
        let alocados = 0;
        linhas.forEach((r) => {
            const meta = indiceResultados.get(r);
            if (meta.alocado) alocados++;
            const tr = el('tr');
            const valores = [
                r.matricula,
                r.curso,
                r.ira == null ? '—' : formato(r.ira),
                r.ipf == null ? '—' : `${formato(r.ipf, 2)}%`,
                r.notaFinal == null ? '—' : formato(r.notaFinal),
                r.alocacao || 'n/a',
            ];
            valores.forEach((valor, i) => {
                if (!baseVisivel[i]) return;
                const td = el('td', `campo-${i}`, valor);
                td.dataset.label = rotulosTabela[i];
                if (i === 1 && meta.referencia) td.append(el('small', 'referencia-linha', meta.referencia));
                if (i === 5 && meta.alocado) td.classList.add('celula-alocada');
                tr.append(td);
            });
            if (completo) {
                visiveis.forEach((c) => {
                    const valor = c.valor(r);
                    const td = el('td', 'campo-extra', temConteudo(valor) ? valor : '');
                    td.dataset.label = c.titulo;
                    tr.append(td);
                });
                fragmento.append(tr);
                return;
            }
            if (!visiveis.length) {
                fragmento.append(tr);
                return;
            }
            const td = el('td', 'campo-detalhes');
            const botao = el('button', 'abrir-detalhes', 'Ver detalhes');
            botao.type = 'button';
            botao.setAttribute('aria-label', `Ver detalhes da matrícula ${r.matricula}`);
            botao.setAttribute('aria-expanded', 'false');
            const linhaDetalhes = el('tr', 'linha-detalhes');
            linhaDetalhes.id = `detalhes-${r.matricula}`;
            linhaDetalhes.hidden = true;
            botao.setAttribute('aria-controls', linhaDetalhes.id);
            const celulaDetalhes = el('td', 'conteudo-detalhes');
            celulaDetalhes.colSpan = cabecalho.children.length;
            const lista = el('dl', 'lista-detalhes');
            const adicionar = (titulo, valor) => {
                const coluna = lista.children.length / 2 + 1;
                const termo = el('dt', '', titulo);
                const descricao = el('dd', '', valor);
                termo.style.setProperty('--coluna', coluna);
                descricao.style.setProperty('--coluna', coluna);
                lista.append(termo, descricao);
            };
            r.opcoes.forEach((v, i) => {
                if (temConteudo(v)) adicionar(`${i + 1}ª opção`, v);
            });
            if (temConteudo(r.idiomas)) adicionar('Idiomas homologados', meta.idiomas);
            if (lista.children.length) {
                lista.style.setProperty('--colunas', lista.children.length / 2);
                celulaDetalhes.append(lista);
                linhaDetalhes.append(celulaDetalhes);
                td.append(botao);
                botao.addEventListener('click', () => {
                    const aberto = botao.getAttribute('aria-expanded') !== 'true';
                    botao.setAttribute('aria-expanded', String(aberto));
                    botao.textContent = aberto ? 'Ocultar detalhes' : 'Ver detalhes';
                    botao.setAttribute(
                        'aria-label',
                        `${aberto ? 'Ocultar' : 'Ver'} detalhes da matrícula ${r.matricula}`,
                    );
                    linhaDetalhes.hidden = !aberto;
                });
            }
            tr.append(td);
            fragmento.append(tr);
            if (lista.children.length) fragmento.append(linhaDetalhes);
        });
        if (!linhas.length) {
            const tr = el('tr');
            const td = el('td', 'estado-vazio', 'Nenhum candidato encontrado. Tente outra busca ou limpe os filtros.');
            td.colSpan = cabecalho.children.length;
            tr.append(td);
            fragmento.append(tr);
        }
        $('linhasResultados').replaceChildren(fragmento);
        $('contagemResultados').textContent =
            `${linhas.length} ${linhas.length === 1 ? 'resultado' : 'resultados'} · ${alocados} ${alocados === 1 ? 'alocado' : 'alocados'}`;
    }

    function renderizarQuadroVagas() {
        const vagas = Array.isArray(dados?.vagas) ? dados.vagas : [];
        if (!vagas.length || !$('conteudoEdital')) return;
        let secao = $('secaoVagasEdital');
        if (!secao) {
            secao = el('section', 'vagas-edital');
            secao.id = 'secaoVagasEdital';
            secao.setAttribute('aria-labelledby', 'tituloVagasEdital');

            const cab = el('div', 'cabecalho-secao');
            const titulo = el('h2', '', 'Quadro de vagas');
            titulo.id = 'tituloVagasEdital';
            cab.append(titulo);

            const filtrosBox = el('div', 'filtros-vagas');
            const wrapPais = el('div');
            const lblPais = el('label', 'form-label', 'País');
            lblPais.htmlFor = 'filtroVagasPais';
            const selPais = el('select', 'form-select');
            selPais.id = 'filtroVagasPais';
            const optTodosPaises = el('option', '', 'Todos os países');
            optTodosPaises.value = '';
            selPais.append(optTodosPaises);
            const paises = [...new Set(vagas.map((v) => v.pais).filter(Boolean))].sort((a, b) =>
                a.localeCompare(b, 'pt-BR'),
            );
            for (const pais of paises) {
                const o = el('option', '', pais);
                o.value = pais;
                selPais.append(o);
            }
            wrapPais.append(lblPais, selPais);

            const wrapIdioma = el('div');
            const lblIdioma = el('label', 'form-label', 'Idioma');
            lblIdioma.htmlFor = 'filtroVagasIdioma';
            const selIdioma = el('select', 'form-select');
            selIdioma.id = 'filtroVagasIdioma';
            const optTodosIdiomas = el('option', '', 'Todos os idiomas');
            optTodosIdiomas.value = '';
            selIdioma.append(optTodosIdiomas);
            for (const idm of IntercambioCalculos.idiomasOfertas(vagas)) {
                const o = el('option', '', idm);
                o.value = idm;
                selIdioma.append(o);
            }
            wrapIdioma.append(lblIdioma, selIdioma);

            const wrapBusca = el('div');
            const lblBusca = el('label', 'form-label', 'Buscar no quadro');
            lblBusca.htmlFor = 'buscaVagasEdital';
            const inpBusca = el('input', 'form-control');
            inpBusca.id = 'buscaVagasEdital';
            inpBusca.type = 'search';
            inpBusca.enterKeyHint = 'search';
            inpBusca.placeholder = 'Universidade, curso ou proficiência';
            wrapBusca.append(lblBusca, inpBusca);

            filtrosBox.append(wrapPais, wrapIdioma, wrapBusca);

            const contagemVagas = el('p', 'texto-apoio contagem-vagas');
            contagemVagas.id = 'contagemVagasEdital';
            contagemVagas.setAttribute('role', 'status');

            const scroll = el('div', 'tabela-geral-rolagem tabela-vagas-scroll');
            scroll.tabIndex = 0;
            scroll.setAttribute('role', 'region');
            scroll.setAttribute('aria-label', 'Quadro de vagas do edital');

            const tabela = el('table', 'tabela-vagas');
            tabela.setAttribute('aria-labelledby', 'tituloVagasEdital');
            const thead = el('thead');
            const trHead = el('tr');
            for (const col of ['País', 'Universidade', 'Vaga(s)', 'Proficiência', 'Cursos']) {
                const th = el('th', '', col);
                th.scope = 'col';
                trHead.append(th);
            }
            thead.append(trHead);
            const tbody = el('tbody');
            tbody.id = 'linhasVagasEdital';
            tabela.append(thead, tbody);
            scroll.append(tabela);

            secao.append(cab, filtrosBox, contagemVagas, scroll);
            $('conteudoEdital').append(secao);

            const secaoResultados = document.querySelector(
                '#conteudoEdital > section[aria-labelledby="tituloResultados"]',
            );
            if (secaoResultados && !$('abasEdital')) {
                secaoResultados.id = 'secaoResultados';
                secaoResultados.setAttribute('role', 'tabpanel');
                secaoResultados.setAttribute('aria-labelledby', 'abaResultados');
                secao.setAttribute('role', 'tabpanel');
                secao.setAttribute('aria-labelledby', 'abaVagas');
                secao.hidden = true;

                const abas = el('div', 'edital-abas');
                abas.id = 'abasEdital';
                abas.setAttribute('role', 'tablist');
                abas.setAttribute('aria-label', 'Seções do edital');

                const abaResultados = el('button', 'edital-aba', 'Candidatos e destinos');
                abaResultados.id = 'abaResultados';
                abaResultados.type = 'button';
                abaResultados.setAttribute('role', 'tab');
                abaResultados.setAttribute('aria-selected', 'true');
                abaResultados.setAttribute('aria-controls', 'secaoResultados');
                abaResultados.tabIndex = 0;

                const abaVagas = el('button', 'edital-aba', 'Quadro de vagas');
                abaVagas.id = 'abaVagas';
                abaVagas.type = 'button';
                abaVagas.setAttribute('role', 'tab');
                abaVagas.setAttribute('aria-selected', 'false');
                abaVagas.setAttribute('aria-controls', 'secaoVagasEdital');
                abaVagas.tabIndex = -1;

                const botoesAba = [abaResultados, abaVagas];
                const ativarAba = (alvo) => {
                    const mostrarVagas = alvo === abaVagas;
                    abaResultados.setAttribute('aria-selected', String(!mostrarVagas));
                    abaResultados.tabIndex = mostrarVagas ? -1 : 0;
                    abaVagas.setAttribute('aria-selected', String(mostrarVagas));
                    abaVagas.tabIndex = mostrarVagas ? 0 : -1;
                    secaoResultados.hidden = mostrarVagas;
                    secao.hidden = !mostrarVagas;
                };
                botoesAba.forEach((btn, idx) => {
                    btn.addEventListener('click', () => ativarAba(btn));
                    btn.addEventListener('keydown', (e) => {
                        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                            e.preventDefault();
                            const proximo =
                                botoesAba[
                                    (idx + (e.key === 'ArrowRight' ? 1 : -1) + botoesAba.length) % botoesAba.length
                                ];
                            ativarAba(proximo);
                            proximo.focus();
                        } else if (e.key === 'Home') {
                            e.preventDefault();
                            ativarAba(botoesAba[0]);
                            botoesAba[0].focus();
                        } else if (e.key === 'End') {
                            e.preventDefault();
                            ativarAba(botoesAba[botoesAba.length - 1]);
                            botoesAba[botoesAba.length - 1].focus();
                        }
                    });
                });

                abas.append(abaResultados, abaVagas);
                secaoResultados.before(abas);
            }

            selPais.addEventListener('change', renderizarQuadroVagas);
            selIdioma.addEventListener('change', renderizarQuadroVagas);
            inpBusca.addEventListener('input', renderizarQuadroVagas);
        }

        const paisFiltro = $('filtroVagasPais')?.value || '';
        const idiomaFiltro = $('filtroVagasIdioma')?.value || '';
        const termo = CalculosUnB.normalizar($('buscaVagasEdital')?.value.trim() || '');
        const filtradas = vagas.filter((v) => {
            if (paisFiltro && v.pais !== paisFiltro) return false;
            if (idiomaFiltro && !IntercambioCalculos.idiomasOferta(v).includes(idiomaFiltro)) return false;
            if (termo) {
                const blob = CalculosUnB.normalizar(
                    [v.pais, v.universidade, v.proficiencia, v.cursos, v.idioma, v.bolsa, v.observacao].join(' '),
                );
                if (!blob.includes(termo)) return false;
            }
            return true;
        });

        const fragmento = document.createDocumentFragment();
        const rotulos = ['País', 'Universidade', 'Vaga(s)', 'Proficiência', 'Cursos'];
        for (const v of filtradas) {
            const tr = el('tr');
            const tdPais = el('td', '', v.pais || '—');
            tdPais.dataset.label = rotulos[0];

            const tdUni = el('td', 'vagas-celula-uni');
            tdUni.dataset.label = rotulos[1];
            const linhaNome = el('span', 'vagas-uni-nome', v.universidade);
            tdUni.append(linhaNome);
            if (v.bolsa) {
                const selo = el('span', 'badge-bolsa', 'Bolsa');
                selo.title = v.bolsa;
                tdUni.append(' ', selo);
            }
            const notas = [v.bolsa, v.observacao].filter(Boolean).join(' · ');
            if (notas) tdUni.append(el('small', 'vagas-uni-nota', notas));

            const tdVagas = el('td', 'vagas-celula-qtd', v.vagasTexto || (v.vagas != null ? String(v.vagas) : '—'));
            tdVagas.dataset.label = rotulos[2];

            const tdProf = el('td', '', v.proficiencia || '—');
            tdProf.dataset.label = rotulos[3];

            const tdCursos = el('td', 'vagas-celula-cursos');
            tdCursos.dataset.label = rotulos[4];
            const urlValida = typeof v.cursosUrl === 'string' && /^https?:\/\/\S+$/i.test(v.cursosUrl);
            if (v.cursos && urlValida) {
                const aCursos = el('a', 'vagas-cursos-link', 'Ver cursos ↗');
                aCursos.href = v.cursosUrl;
                aCursos.target = '_blank';
                aCursos.rel = 'noopener noreferrer';
                tdCursos.append(v.cursos, ' ', aCursos);
            } else if (urlValida) {
                const aCursos = el('a', 'vagas-cursos-link', 'Ver oferta de cursos ↗');
                aCursos.href = v.cursosUrl;
                aCursos.target = '_blank';
                aCursos.rel = 'noopener noreferrer';
                tdCursos.append(aCursos);
            } else {
                tdCursos.textContent = v.cursos || '—';
            }

            tr.append(tdPais, tdUni, tdVagas, tdProf, tdCursos);
            fragmento.append(tr);
        }
        if (!filtradas.length) {
            const tr = el('tr');
            const td = el('td', 'estado-vazio', 'Nenhuma universidade encontrada para os filtros selecionados.');
            td.colSpan = 5;
            tr.append(td);
            fragmento.append(tr);
        }
        $('linhasVagasEdital').replaceChildren(fragmento);
        const totalVagas = filtradas.reduce((acc, v) => acc + (Number.isFinite(v.vagas) ? v.vagas : 0), 0);
        $('contagemVagasEdital').textContent =
            `${filtradas.length} ${filtradas.length === 1 ? 'universidade' : 'universidades'} · ${totalVagas} ${totalVagas === 1 ? 'vaga' : 'vagas'}`;
    }

    function mudarFiltros() {
        AppUnB.salvar(chaveFiltros, filtros());
        renderizarTabela();
    }

    function configurarRolagemTabela() {
        const container = document.querySelector('.tabela-scroll');
        if (!container) return;
        let alvoPagina = null;
        let ultimoPagina = null;
        let quadro = 0;
        let ultimoQuadro = 0;

        const cancelar = () => {
            if (quadro && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(quadro);
            quadro = 0;
            alvoPagina = null;
            ultimoPagina = null;
            ultimoQuadro = 0;
        };

        const aplicarPagina = (topo) => {
            const destino = Math.max(0, topo);
            if (typeof window.scrollTo === 'function') window.scrollTo({ top: destino, behavior: 'instant' });
            else if (typeof window.scrollBy === 'function') window.scrollBy(0, destino - (window.scrollY || 0));
            ultimoPagina = window.scrollY || 0;
        };

        const animar = (agora) => {
            if (alvoPagina == null) {
                cancelar();
                return;
            }
            const atual = window.scrollY || 0;
            if (ultimoPagina != null && Math.abs(atual - ultimoPagina) > 2) {
                cancelar();
                return;
            }
            const dt = ultimoQuadro ? Math.min(Math.max(agora - ultimoQuadro, 4), 50) : 16.67;
            ultimoQuadro = agora;
            const falta = alvoPagina - atual;
            if (Math.abs(falta) <= 1.25) {
                aplicarPagina(alvoPagina);
                cancelar();
                return;
            }
            const passo = falta * (1 - Math.exp(-0.024 * dt));
            const passoEfetivo = Math.abs(passo) < 1 ? Math.sign(falta) : passo;
            const antes = atual;
            aplicarPagina(atual + passoEfetivo);
            if ((window.scrollY || 0) === antes) {
                cancelar();
                return;
            }
            quadro = requestAnimationFrame(animar);
        };

        window.addEventListener('pointerdown', cancelar, { passive: true });
        window.addEventListener('touchstart', cancelar, { passive: true });
        window.addEventListener('keydown', cancelar, { passive: true });

        container.addEventListener(
            'wheel',
            (event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
                if (container.scrollHeight - container.clientHeight <= 1) return;
                let deltaY = event.deltaY;
                if (event.deltaMode === 1) deltaY *= 40;
                else if (event.deltaMode === 2) deltaY *= window.innerHeight || 600;
                if (deltaY >= 0 || container.scrollTop > 0) {
                    cancelar();
                    return;
                }
                const atual = window.scrollY || 0;
                if (atual <= 0) {
                    cancelar();
                    return;
                }
                event.preventDefault();
                const reduzido = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
                const continuo = event.deltaMode === 0 && Math.abs(deltaY) < 48;
                if (continuo || reduzido || typeof requestAnimationFrame !== 'function') {
                    cancelar();
                    aplicarPagina(atual + deltaY);
                    return;
                }
                alvoPagina = Math.max(0, (alvoPagina == null ? atual : alvoPagina) + deltaY);
                if (!quadro) {
                    ultimoPagina = atual;
                    ultimoQuadro = 0;
                    quadro = requestAnimationFrame(animar);
                }
            },
            { passive: false },
        );
    }

    async function inicializar() {
        try {
            if (!slug) {
                const editais = await carregarJson('data/editais/index.json');
                $('listaEditais').replaceChildren();
                editais.sort(
                    (a, b) =>
                        Number(b.titulo.match(/\/(\d{4})/)[1]) - Number(a.titulo.match(/\/(\d{4})/)[1]) ||
                        Number(b.titulo.match(/nº (\d+)/)[1]) - Number(a.titulo.match(/nº (\d+)/)[1]),
                );
                const fragmento = document.createDocumentFragment();
                editais.forEach((edital) => {
                    const card = el('a', 'card-edital');
                    card.href = new URL(`intercambio/${edital.slug}/`, AppUnB.raiz);
                    const identificacao = el('div', 'edital-identificacao');
                    identificacao.append(
                        el('h2', '', edital.titulo),
                        el('p', 'texto-apoio', `Mobilidade: ${edital.mobilidade}`),
                    );
                    card.append(identificacao, el('span', 'abrir-edital', 'Consultar edital'));
                    fragmento.append(card);
                });
                $('listaEditais').append(fragmento);
                return;
            }
            dados = await carregarJson(`data/editais/${slug}.json`);
            indexarDados();
            opcoesCurso($('meuCurso'));
            opcoesCurso($('filtroCurso'));
            restaurarPerfil();
            const perfil = AppUnB.perfil();
            const salvo = AppUnB.ler(chaveFiltros, {
                curso: perfil.curso || '',
                alocacao: 'todos',
                busca: '',
                ordem: 'notaFinal',
            });
            $('filtroCurso').value = salvo.curso || '';
            $('filtroAlocacao').value = ['todos', 'alocados', 'nao-alocados'].includes(salvo.alocacao)
                ? salvo.alocacao
                : 'todos';
            $('buscaResultado').value = salvo.busca || '';
            $('ordemResultado').value = ['notaFinal', 'ira', 'ipf'].includes(salvo.ordem) ? salvo.ordem : 'notaFinal';
            document.querySelector(
                `[name="visualizacao"][value="${salvo.visualizacao === 'completo' ? 'completo' : 'compacto'}"]`,
            ).checked = true;
            AppUnB.iniciarCurso($('meuCurso'));
            AppUnB.iniciarCurso($('filtroCurso'), true, $('usarMeuCurso'));
            document
                .querySelectorAll('[name="visualizacao"]')
                .forEach((input) => input.addEventListener('change', mudarFiltros));
            $('meuIra').addEventListener('input', () => {
                AppUnB.salvarPerfil({ ira: AppUnB.editarNumero($('meuIra')) });
                simular();
            });
            $('meuIpf').addEventListener('input', () => {
                AppUnB.salvarPerfil({ ipf: AppUnB.editarNumero($('meuIpf')) });
                simular();
            });
            $('meuCurso').addEventListener('change', () => {
                $('avisoCurso').hidden = true;
                simular();
            });
            $('limparFiltros').addEventListener('click', () => {
                $('filtroCurso').value = '';
                AppUnB.atualizarCursos();
                $('filtroAlocacao').value = 'todos';
                $('buscaResultado').value = '';
                $('ordemResultado').value = 'notaFinal';
                mudarFiltros();
            });
            ['filtroCurso', 'filtroAlocacao', 'ordemResultado'].forEach((id) =>
                $(id).addEventListener('change', mudarFiltros),
            );
            $('buscaResultado').addEventListener('input', mudarFiltros);
            window.addEventListener('storage', (event) => {
                if (event.key === AppUnB.chavePerfil) {
                    restaurarPerfil();
                    simular();
                }
            });
            const descricao = '';
            if ($('resumoDados'))
                $('resumoDados').textContent =
                    `${dados.resultados.length} registros · ${dados.cursos.length} cursos · ${dados.resultados.filter((r) => indiceResultados.get(r).alocado).length} alocados.${descricao ? ` ${descricao}` : ''}`;
            simular();
            renderizarTabela();
            renderizarQuadroVagas();
            configurarRolagemTabela();
            $('carregando').hidden = true;
            $('conteudoEdital').hidden = false;
        } catch (erro) {
            console.error(erro);
            if ($('carregando')) $('carregando').hidden = true;
            if ($('listaEditais')) $('listaEditais').replaceChildren();
            $('erroCarregamento').hidden = false;
            $('erroCarregamento').textContent =
                'Não foi possível carregar os dados. Recarregue a página para tentar novamente.';
        }
    }
    document.addEventListener('DOMContentLoaded', inicializar);
})();
