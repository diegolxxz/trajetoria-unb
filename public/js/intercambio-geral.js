/* global IntercambioCalculos */
(() => {
    const $ = (id) => document.getElementById(id);
    const el = AppUnB.elemento;
    const cursoChave = IntercambioCalculos.cursoChave;
    const mostrarReferencias = Boolean($('referenciasGerais'));
    const mostrarAlocados = Boolean($('alocadosGerais'));
    const mostrarUniversidades = Boolean($('tabelaUniversidades'));
    let editais = [];
    let alocadosPorEdital = new Map();
    let universidadesCatalogo = [];
    const formato = (valor) => (Number.isFinite(valor) ? AppUnB.numero(valor) : 'Indisponível');
    function link(edital) {
        const a = el('a', '', edital.titulo);
        a.href = new URL(`intercambio/${edital.slug}/`, AppUnB.raiz).href;
        return a;
    }
    function celula(linha, valor) {
        const td = el('td');
        if (typeof valor === 'object' && valor !== null) td.append(valor);
        else td.textContent = valor == null || String(valor).trim() === '' ? 'Indisponível' : valor;
        linha.append(td);
        return td;
    }
    function restaurarPerfil() {
        const perfil = AppUnB.perfil();
        for (const [id, campo] of [
            ['geralCurso', 'curso'],
            ['geralIra', 'ira'],
            ['geralIpf', 'ipf'],
        ])
            if ($(id)) {
                if (campo === 'curso') $(id).value = cursoChave(perfil.curso);
                else AppUnB.preencherNumero($(id), perfil[campo]);
            }
        AppUnB.atualizarCursos();
        if (!$('avisoCursoGeral')) return;
        $('avisoCursoGeral').hidden =
            !perfil.curso || [...$('geralCurso').options].some((o) => o.value === cursoChave(perfil.curso));
        $('avisoCursoGeral').textContent =
            `O curso salvo (${perfil.curso}) não aparece nos editais carregados. Escolha um curso para comparar suas referências.`;
    }
    function renderizar() {
        const ira = $('geralIra') ? AppUnB.valorNumero($('geralIra')) : '';
        const ipf = $('geralIpf') ? AppUnB.valorNumero($('geralIpf')) : '';
        for (const [id, valor, maximo] of [
            ['geralIra', ira, 5],
            ['geralIpf', ipf, 100],
        ])
            $(id)?.setAttribute(
                'aria-invalid',
                String(valor !== '' && IntercambioCalculos.numero(valor, maximo) === null),
            );
        if ($('erroPerfilGeral'))
            $('erroPerfilGeral').hidden = ![$('geralIra'), $('geralIpf')].some(
                (input) => input?.getAttribute('aria-invalid') === 'true',
            );
        const editalFiltro = $('editalGeral')?.value || '';
        if (mostrarReferencias) {
            const comparacao = IntercambioCalculos.comparar(editais, {
                curso: $('geralCurso')?.value || '',
                ira,
                ipf,
                incluirAlocados: false,
            });
            const selecionados = comparacao.filter((e) => !editalFiltro || e.slug === editalFiltro);
            renderizarReferencias(selecionados);
        }
        const tabelaAlocados = $('alocadosGerais');
        const alocados = tabelaAlocados?.querySelector('tbody');
        if (alocados) {
            const buscaAlocacao = CalculosUnB.normalizar($('buscaAlocacao')?.value.trim() || '');
            const cursoFiltro = $('cursoAlocados').value;
            const editalUnico = Boolean(editalFiltro);
            const titulos = [...tabelaAlocados.querySelectorAll('th')].map((th) => th.textContent.trim());
            const fragmento = document.createDocumentFragment();
            let totalAlocados = 0;
            editais.forEach((edital) => {
                if (editalFiltro && edital.slug !== editalFiltro) return;
                const lista = alocadosPorEdital.get(edital.slug) || [];
                for (const item of lista) {
                    if (cursoFiltro && item.cursoChave !== cursoFiltro) continue;
                    if (buscaAlocacao && !item.alocacaoNorm.includes(buscaAlocacao)) continue;
                    const r = item.registro;
                    const tr = el('tr');
                    const primeiraCelula = celula(tr, link(edital));
                    primeiraCelula.hidden = editalUnico;
                    for (const valor of [r.curso, formato(r.ira), formato(r.ipf), formato(r.notaFinal), r.alocacao])
                        celula(tr, valor);
                    tr.children[4].classList.add('nota-intercambio');
                    for (let i = 0; i < tr.children.length; i++) tr.children[i].dataset.label = titulos[i];
                    fragmento.append(tr);
                    totalAlocados++;
                }
            });
            alocados.replaceChildren(fragmento);
            tabelaAlocados.classList.toggle('edital-unico', editalUnico);
            tabelaAlocados.querySelector('thead th').hidden = editalUnico;
            $('vazioAlocados').hidden = totalAlocados > 0;
            $('contagemAlocados').textContent = `${totalAlocados} alocados nos editais carregados`;
            ocultarColunasAusentes('alocadosGerais', [2, 3, 4]);
        }
        if (mostrarUniversidades) renderizarUniversidades();
    }

    function ofertaUniversidade(u, edital) {
        return edital ? u.porEdital.find((r) => r.slug === edital) : u.ofertaRecente;
    }

    function celulaProficiencia(linha, texto) {
        const td = celula(linha, texto || '—');
        td.className = 'uni-proficiencia';
        return td;
    }

    function renderizarUniversidades() {
        const tabela = $('tabelaUniversidades');
        const corpo = tabela?.querySelector('tbody');
        if (!corpo) return;
        const paisFiltro = $('paisUniversidades')?.value || '';
        const idiomaFiltro = $('idiomaUniversidades')?.value || '';
        const editalFiltro = $('editalUniversidades')?.value || '';
        $('criteriosUniversidades').hidden = Boolean(editalFiltro);
        const ordem = $('ordemUniversidades')?.value || 'pais';
        const termo = CalculosUnB.normalizar($('buscaUniversidades')?.value.trim() || '');
        const titulos = [...tabela.querySelectorAll('th')].map((th) => th.textContent.trim());

        const linhas = [];
        for (const u of universidadesCatalogo) {
            if (paisFiltro && u.pais !== paisFiltro) continue;
            const oferta = ofertaUniversidade(u, editalFiltro);
            if (!oferta) continue;
            const registroEdital = editalFiltro ? oferta : null;
            if (idiomaFiltro && !IntercambioCalculos.idiomasOferta(oferta).includes(idiomaFiltro)) continue;
            if (termo) {
                const blob = CalculosUnB.normalizar(
                    [
                        u.pais,
                        u.universidade,
                        oferta.bolsa,
                        oferta.observacao,
                        oferta.proficiencia,
                        oferta.proficienciaResumo,
                        oferta.cursos,
                        oferta.idioma,
                    ].join(' '),
                );
                if (!blob.includes(termo)) continue;
            }
            const notaMinima = registroEdital ? registroEdital.notaMinima : u.notaMinima;
            const notaMediana = registroEdital ? registroEdital.notaMediana : u.notaMediana;
            const alocadosQtd = registroEdital ? registroEdital.alocados : u.alocadosTotal;
            linhas.push({
                u,
                registroEdital,
                vagasNum: oferta.vagas,
                vagasTexto: oferta.vagasTexto,
                proficiencia: oferta.proficienciaResumo,
                cursos: oferta.cursos,
                cursosUrl: oferta.cursosUrl,
                notaMinima,
                notaMediana,
                alocadosQtd,
                bolsaAtiva: oferta.bolsa,
                obsAtiva: oferta.observacao,
            });
        }

        const numAsc = (a, b) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : a - b);
        const numDesc = (a, b) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : b - a);
        linhas.sort((a, b) => {
            if (ordem === 'corte') {
                return (
                    numAsc(a.notaMinima, b.notaMinima) ||
                    b.alocadosQtd - a.alocadosQtd ||
                    a.u.universidade.localeCompare(b.u.universidade, 'pt-BR')
                );
            }
            if (ordem === 'alocados') {
                return (
                    b.alocadosQtd - a.alocadosQtd ||
                    numAsc(a.notaMinima, b.notaMinima) ||
                    a.u.universidade.localeCompare(b.u.universidade, 'pt-BR')
                );
            }
            if (ordem === 'vagas') {
                return (
                    numDesc(a.vagasNum, b.vagasNum) ||
                    b.alocadosQtd - a.alocadosQtd ||
                    a.u.universidade.localeCompare(b.u.universidade, 'pt-BR')
                );
            }
            return (
                a.u.pais.localeCompare(b.u.pais, 'pt-BR') || a.u.universidade.localeCompare(b.u.universidade, 'pt-BR')
            );
        });

        const fragmento = document.createDocumentFragment();
        linhas.forEach((item, idx) => {
            const { u } = item;
            const tr = el('tr');
            const tdPais = celula(tr, u.pais);
            tdPais.dataset.label = titulos[0];

            const tdUni = el('td', 'vagas-celula-uni');
            tdUni.dataset.label = titulos[1];
            tdUni.append(el('span', 'vagas-uni-nome', u.universidade));
            if (item.bolsaAtiva) {
                const badgeBolsa = el('span', 'badge-bolsa', 'Bolsa');
                badgeBolsa.title = item.bolsaAtiva;
                tdUni.append(' ', badgeBolsa);
            }
            if (u.semOfertaRecente) {
                const badgeInativa = el('span', 'badge-sem-oferta', 'Sem oferta recente');
                badgeInativa.title =
                    'Sem vagas nos últimos 2 editais; a parceria pode estar temporariamente suspensa ou descontinuada.';
                tdUni.append(' ', badgeInativa);
            }
            const subNotas = [item.bolsaAtiva, item.obsAtiva].filter(Boolean).join(' · ');
            if (subNotas) tdUni.append(el('small', 'vagas-uni-nota', subNotas));
            tr.append(tdUni);

            const tdVagas = el('td', 'vagas-celula-qtd');
            tdVagas.dataset.label = titulos[2];
            tdVagas.append(el('span', '', item.vagasTexto || '—'));
            if (!editalFiltro && u.editaisOfertados > 0) {
                tdVagas.append(
                    el(
                        'small',
                        'vagas-uni-sub',
                        `${u.editaisOfertados} ${u.editaisOfertados === 1 ? 'edital' : 'editais'}`,
                    ),
                );
            }
            tr.append(tdVagas);

            const tdProf = celulaProficiencia(tr, item.proficiencia);
            tdProf.dataset.label = titulos[3];

            const tdNota = el('td', 'nota-intercambio');
            tdNota.dataset.label = titulos[4];
            tdNota.append(el('span', '', Number.isFinite(item.notaMinima) ? AppUnB.numero(item.notaMinima) : '—'));
            if (item.alocadosQtd > 0) {
                tdNota.append(
                    el(
                        'small',
                        'vagas-uni-sub',
                        `${item.alocadosQtd} ${item.alocadosQtd === 1 ? 'alocado' : 'alocados'}`,
                    ),
                );
            }
            tr.append(tdNota);

            const tdDet = el('td', 'campo-detalhes');
            tdDet.dataset.label = titulos[5];
            const botao = el('button', 'abrir-detalhes', 'Ver detalhes');
            botao.type = 'button';
            botao.setAttribute('aria-expanded', 'false');
            botao.setAttribute('aria-label', `Ver histórico e cursos de ${u.universidade}`);

            const linhaDet = el('tr', 'linha-detalhes');
            linhaDet.id = `detalhes-uni-${idx}`;
            linhaDet.hidden = true;
            botao.setAttribute('aria-controls', linhaDet.id);

            const celDet = el('td', 'conteudo-detalhes');
            celDet.colSpan = 6;
            linhaDet.append(celDet);

            let detalhesMontados = false;
            botao.addEventListener('click', () => {
                const aberto = botao.getAttribute('aria-expanded') !== 'true';
                if (aberto && !detalhesMontados) {
                    preencherDetalhesUniversidade(celDet, item);
                    detalhesMontados = true;
                }
                botao.setAttribute('aria-expanded', String(aberto));
                botao.textContent = aberto ? 'Ocultar detalhes' : 'Ver detalhes';
                botao.setAttribute(
                    'aria-label',
                    `${aberto ? 'Ocultar' : 'Ver'} histórico e cursos de ${u.universidade}`,
                );
                linhaDet.hidden = !aberto;
            });

            tdDet.append(botao);
            tr.append(tdDet);
            fragmento.append(tr, linhaDet);
        });

        corpo.replaceChildren(fragmento);
        $('vazioUniversidades').hidden = linhas.length > 0;
        const paisesVisiveis = new Set(linhas.map((l) => l.u.pais)).size;
        $('contagemUniversidades').textContent =
            `${linhas.length} ${linhas.length === 1 ? 'universidade' : 'universidades'} em ${paisesVisiveis} ${paisesVisiveis === 1 ? 'país' : 'países'}`;
    }

    function preencherDetalhesUniversidade(celDet, item) {
        const { u } = item;
        const urlCursosValida = typeof item.cursosUrl === 'string' && /^https?:\/\/\S+$/i.test(item.cursosUrl);
        if (item.cursos || urlCursosValida) {
            const pCursos = el('p', 'uni-detalhe-texto');
            pCursos.append(el('strong', '', 'Cursos: '));
            if (item.cursos && urlCursosValida) {
                const aCursos = el('a', 'vagas-cursos-link', 'Ver cursos ↗');
                aCursos.href = item.cursosUrl;
                aCursos.target = '_blank';
                aCursos.rel = 'noopener noreferrer';
                pCursos.append(item.cursos, ' ', aCursos);
            } else if (urlCursosValida) {
                const aCursos = el('a', 'vagas-cursos-link', 'Ver oferta de cursos ↗');
                aCursos.href = item.cursosUrl;
                aCursos.target = '_blank';
                aCursos.rel = 'noopener noreferrer';
                pCursos.append(aCursos);
            } else {
                pCursos.append(item.cursos);
            }
            celDet.append(pCursos);
        }
        if (u.semOfertaRecente) {
            celDet.append(
                el(
                    'p',
                    'uni-detalhe-aviso',
                    'Sem vagas nos últimos 2 editais — a parceria pode ter sido suspensa ou descontinuada.',
                ),
            );
        }

        const rolagem = el('div', 'uni-historico-rolagem');
        rolagem.tabIndex = 0;
        const subTabela = el('table', 'uni-historico-tabela');
        const subHead = el('thead');
        const subTrH = el('tr');
        const colunas = ['Edital', 'Vagas', 'Alocados', 'Proficiência', 'Mín. / Mediana / Máx.'];
        for (const col of colunas) {
            const th = el('th', '', col);
            th.scope = 'col';
            subTrH.append(th);
        }
        subHead.append(subTrH);
        const subBody = el('tbody');
        const listaHistorico = item.registroEdital ? [item.registroEdital] : u.porEdital;
        for (const h of listaHistorico) {
            const str = el('tr');
            const tdEd = el('td');
            tdEd.append(link(h));
            if (h.bolsa) {
                const b = el('span', 'badge-bolsa', 'Bolsa');
                b.title = h.bolsa;
                tdEd.append(' ', b);
            }
            if (h.observacao) tdEd.append(el('small', 'vagas-uni-nota', h.observacao));
            if (h.formulaTipo === 'ira-direto') {
                tdEd.append(' ', el('small', 'formula-antiga', 'Fórmula antiga'));
            }
            str.append(tdEd);
            celula(str, h.vagasTexto || '—');
            celula(str, String(h.alocados));
            celulaProficiencia(str, h.proficienciaResumo);
            const resumoNotas =
                h.notaMinima != null
                    ? `${AppUnB.numero(h.notaMinima)} / ${AppUnB.numero(h.notaMediana)} / ${AppUnB.numero(h.notaMaxima)}`
                    : '—';
            celula(str, resumoNotas).classList.add('nota-intercambio');
            [...str.children].forEach((td, i) => (td.dataset.label = colunas[i]));
            subBody.append(str);
        }
        subTabela.append(subHead, subBody);
        rolagem.append(subTabela);
        celDet.append(rolagem);
    }
    function renderizarReferencias(selecionados) {
        const historico = $('referenciasGerais').querySelector('tbody');
        historico.replaceChildren();
        const visiveis = selecionados
            .map((edital) => ({
                ...edital,
                referencias: edital.temCurso
                    ? edital.referencias.filter((r) => Number.isFinite(r.media) || edital.formula.tipo === 'ira-direto')
                    : [],
            }))
            .filter((edital) => edital.referencias.length);
        const vazio = visiveis.length === 0;
        $('resumoGerais').hidden = vazio;
        $('vazioReferencias').hidden = !vazio;
        $('vazioReferencias').textContent = $('geralCurso').value
            ? 'Sem dados para este curso nos editais selecionados.'
            : 'Selecione um curso para consultar os dados dos editais.';
        const variasReferencias = visiveis.some((e) => e.referencias.length > 1);
        $('referenciasGerais').querySelector('thead tr').children[1].hidden = !variasReferencias;
        const fragmento = document.createDocumentFragment();
        visiveis.forEach((edital) => {
            const multiplas = edital.referencias.length > 1;
            edital.referencias.forEach((r) => {
                const tr = el('tr');
                const identificacao = el('span');
                identificacao.append(link(edital));
                if (edital.formula.tipo === 'ira-direto') {
                    const aviso = el('small', 'formula-antiga', 'Fórmula antiga');
                    aviso.title = 'Fórmula diferente da atual: usa o IRA diretamente.';
                    identificacao.append(el('br'), aviso);
                }
                celula(tr, identificacao);
                celula(tr, multiplas ? r.turno || `Referência ${r.indice}` : '—');
                tr.children[1].hidden = !variasReferencias;
                celula(tr, Number.isFinite(r.media) ? formato(r.media) : '—');
                celula(tr, r.nota ? formato(r.nota.final) : '—').classList.add('nota-intercambio');
                fragmento.append(tr);
            });
        });
        historico.append(fragmento);
        ocultarColunasAusentes('referenciasGerais', [2, 3]);
    }
    function ocultarColunasAusentes(id, indices) {
        const tabela = $(id);
        const cabecalho = tabela.querySelector('thead tr').children;
        const linhas = [...tabela.querySelector('tbody').children];
        // Reavalia após cada filtro, preservando valores numéricos iguais a zero.
        indices.forEach((indice) => {
            const ocultar =
                linhas.length > 0 && linhas.every((tr) => tr.children[indice].textContent === 'Indisponível');
            cabecalho[indice].hidden = ocultar;
            linhas.forEach((tr) => {
                tr.children[indice].hidden = ocultar;
            });
        });
    }
    async function json(caminho) {
        const resposta = await fetch(new URL(caminho, AppUnB.raiz));
        if (!resposta.ok) throw new Error('Falha no carregamento');
        return resposta.json();
    }
    async function iniciar() {
        try {
            const indice = await json('data/editais/index.json');
            const respostas = await Promise.allSettled(indice.map((e) => json(`data/editais/${e.slug}.json`)));
            editais = respostas.filter((r) => r.status === 'fulfilled').map((r) => r.value);
            if (!editais.length) throw new Error('Nenhum edital carregado');
            if (mostrarAlocados) {
                alocadosPorEdital = new Map(
                    editais.map((edital) => [
                        edital.slug,
                        IntercambioCalculos.alocados(edital).map((registro) => ({
                            registro,
                            cursoChave: cursoChave(registro.curso),
                            alocacaoNorm: CalculosUnB.normalizar(registro.alocacao || ''),
                        })),
                    ]),
                );
            }
            if (mostrarUniversidades) {
                universidadesCatalogo = IntercambioCalculos.agregarUniversidades(editais);
                const paises = [...new Set(universidadesCatalogo.map((u) => u.pais).filter(Boolean))].sort((a, b) =>
                    a.localeCompare(b, 'pt-BR'),
                );
                const fragPaises = document.createDocumentFragment();
                for (const pais of paises) {
                    const o = el('option', '', pais);
                    o.value = pais;
                    fragPaises.append(o);
                }
                $('paisUniversidades')?.append(fragPaises);

                const atualizarIdiomas = () => {
                    const filtro = $('editalUniversidades')?.value;
                    const select = $('idiomaUniversidades');
                    const anterior = select.value;
                    const ofertas = universidadesCatalogo.map((u) => ofertaUniversidade(u, filtro)).filter(Boolean);
                    const idiomas = IntercambioCalculos.idiomasOfertas(ofertas);
                    select.replaceChildren(
                        select.querySelector('option'),
                        ...idiomas.map((idm) => {
                            const o = el('option', '', idm);
                            o.value = idm;
                            return o;
                        }),
                    );
                    select.value = idiomas.includes(anterior) ? anterior : '';
                };
                atualizarIdiomas();
                $('editalUniversidades')?.addEventListener('change', atualizarIdiomas);

                if ($('editalUniversidades')) {
                    const fragEditais = document.createDocumentFragment();
                    for (const e of editais) {
                        const o = el('option', '', e.titulo);
                        o.value = e.slug;
                        fragEditais.append(o);
                    }
                    $('editalUniversidades').append(fragEditais);
                }
            }
            const falhas = indice.filter((_, i) => respostas[i].status === 'rejected');
            if (falhas.length) {
                $('erroCarregamento').hidden = false;
                $('erroCarregamento').textContent =
                    `Não foi possível carregar: ${falhas.map((e) => e.titulo).join(', ')}. Os demais editais continuam disponíveis.`;
            }
            const cursos = [
                ...new Set(
                    editais.flatMap((e) => [
                        ...e.cursos.map((c) => cursoChave(c.nome)),
                        ...e.resultados.map((r) => cursoChave(r.curso)),
                    ]),
                ),
            ]
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b, 'pt-BR'));
            for (const id of ['geralCurso', 'cursoAlocados']) {
                const select = $(id);
                if (!select) continue;
                const fragmento = document.createDocumentFragment();
                cursos.forEach((c) => {
                    const o = el('option', '', c);
                    o.value = c;
                    fragmento.append(o);
                });
                select.append(fragmento);
            }
            if ($('editalGeral')) {
                const fragmento = document.createDocumentFragment();
                editais.forEach((e) => {
                    const o = el('option', '', e.titulo);
                    o.value = e.slug;
                    fragmento.append(o);
                });
                $('editalGeral').append(fragmento);
            }
            restaurarPerfil();
            if ($('geralCurso')) AppUnB.iniciarCurso($('geralCurso'));
            if ($('cursoAlocados')) AppUnB.iniciarCurso($('cursoAlocados'), false);
            for (const [id, campo] of [
                ['geralCurso', 'curso'],
                ['geralIra', 'ira'],
                ['geralIpf', 'ipf'],
            ])
                $(id)?.addEventListener(id === 'geralCurso' ? 'change' : 'input', () => {
                    if (campo !== 'curso') AppUnB.salvarPerfil({ [campo]: AppUnB.editarNumero($(id)) });
                    if (campo === 'curso') $('avisoCursoGeral').hidden = true;
                    renderizar();
                });
            $('buscaAlocacao')?.addEventListener('input', renderizar);
            for (const id of ['editalGeral', 'cursoAlocados']) $(id)?.addEventListener('change', renderizar);
            $('buscaUniversidades')?.addEventListener('input', renderizar);
            for (const id of ['paisUniversidades', 'idiomaUniversidades', 'editalUniversidades', 'ordemUniversidades'])
                $(id)?.addEventListener('change', renderizar);
            window.addEventListener('storage', (event) => {
                if (event.key === AppUnB.chavePerfil) {
                    restaurarPerfil();
                    renderizar();
                }
            });
            $('comparacaoGeral').hidden = false;
            renderizar();
        } catch {
            $('erroCarregamento').hidden = false;
            $('erroCarregamento').textContent =
                'Não foi possível carregar os dados para comparação. Recarregue a página para tentar novamente.';
        }
    }
    document.addEventListener('DOMContentLoaded', iniciar);
})();
