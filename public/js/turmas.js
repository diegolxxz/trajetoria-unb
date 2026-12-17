/* global GradeHorarios, GradeArquivos */
(() => {
    const semestreSelect = document.getElementById('semestreTurmas');
    const busca = document.getElementById('buscaTurmas');
    const departamento = document.getElementById('departamentoTurmas');
    const limparDepartamento = document.getElementById('limparDepartamentoTurmas');
    const listaDepartamentos = document.getElementById('listaDepartamentosTurmas');
    const horario = document.getElementById('horarioTurmas');
    const lotacao = document.getElementById('lotacaoTurmas');
    const lista = document.getElementById('listaDisciplinas');
    const estado = document.getElementById('estadoTurmas');
    const contagem = document.getElementById('contagemTurmas');
    const atualizacao = document.getElementById('atualizacaoTurmas');
    const sentinela = document.getElementById('sentinelaTurmas');
    const passo = 24;
    const chaveSemestre = 'trajetoria-unb:turmas:semestre';
    const iconeAdicionar =
        '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3.25v9.5M3.25 8h9.5" /></svg>';
    const iconeRemover =
        '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>';
    const refsBotaoGrade = new WeakMap();
    const conectores = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'a', 'o', 'ao']);
    const expansoes = {
        depto: ['departamento'],
        arq: ['arquitetura'],
        urban: ['urbanismo'],
        urbanism: ['urbanismo'],
        expres: ['expressao'],
        repres: ['representacao'],
        publ: ['publicas'],
        multidisciplin: ['multidisciplinares'],
        ling: ['linguas', 'linguistica'],
        port: ['portugues'],
    };
    const apelidosUnidade = [
        ['relacoes internacionais', ['irel']],
        ['ciencia politica', ['ipol']],
        ['ciencias da saude', ['fs', 'fcs']],
        ['ciencias biologicas', ['ib', 'icb']],
        ['ciencias humanas', ['ih', 'ich']],
        ['ciencias exatas', ['ie', 'ice']],
        ['ciencias da computacao', ['cic']],
        ['estudos avancados multidisciplin', ['ceam']],
        ['campus unb gama', ['fga', 'fcte']],
        ['campus unb ceilandia', ['fce', 'fcts']],
        ['faculdade de planaltina', ['fup']],
        ['faculdade de tecnologia', ['ft']],
        ['faculdade de direito', ['fd']],
        ['faculdade de educacao fisica', ['fef']],
        ['faculdade de medicina', ['fm']],
        ['instituto de fisica', ['if']],
        ['instituto de quimica', ['iq']],
        ['instituto de geociencias', ['ig']],
        ['instituto de letras', ['il']],
        ['instituto de psicologia', ['ip']],
        ['instituto de artes', ['ida']],
    ];
    let disciplinas = [];
    let indiceDisciplinas = [];
    let unidades = {};
    let unidadesNormalizadas = new Map();
    let catalogoDepartamentos = [];
    let sugestoesAtuais = [];
    let indiceAtivo = -1;
    let unidadeSelecionadaId = '';
    let componentes = {};
    let semestresPorArquivo = new Map();
    let arquivoSelecionado = '';
    const itemValido = (item) =>
        item &&
        typeof item.semestre === 'string' &&
        /^\d{4}\.[1-4]$/.test(item.semestre) &&
        typeof item.arquivo === 'string' &&
        /^[A-Za-z0-9_-]+\.json$/.test(item.arquivo);

    let gruposFiltrados = [];
    let gruposExibidos = 0;
    let observador;

    function normalizar(valor) {
        return String(valor ?? '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLocaleLowerCase('pt-BR');
    }

    function normalizarBusca(valor) {
        return normalizar(valor)
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
    }

    function distanciaEdicao(a, b) {
        if (Math.abs(a.length - b.length) > 1) return 2;
        const linhas = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
        for (let i = 0; i <= a.length; i++) linhas[i][0] = i;
        for (let j = 0; j <= b.length; j++) linhas[0][j] = j;
        for (let i = 1; i <= a.length; i++) {
            for (let j = 1; j <= b.length; j++) {
                linhas[i][j] = Math.min(
                    linhas[i - 1][j] + 1,
                    linhas[i][j - 1] + 1,
                    linhas[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
                );
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
                    linhas[i][j] = Math.min(linhas[i][j], linhas[i - 2][j - 2] + 1);
            }
        }
        return linhas[a.length][b.length];
    }

    function limparNomeUnidade(nome) {
        return String(nome ?? '')
            .replace(/\s*-\s*BRAS[IÍ]LIA\s*$/i, '')
            .trim();
    }

    function construirCatalogoDepartamentos() {
        unidadesNormalizadas = new Map(Object.entries(unidades).map(([id, nome]) => [id, normalizar(nome)]));
        const prefixosPorUnidade = new Map();
        for (const disciplina of disciplinas) {
            const prefixo = disciplina.codigo?.match(/^[A-Za-z]+/)?.[0]?.toUpperCase();
            for (const turma of disciplina.turmas || []) {
                for (const id of turma.unidades || []) {
                    if (!prefixosPorUnidade.has(id)) prefixosPorUnidade.set(id, new Map());
                    if (prefixo) {
                        const mapa = prefixosPorUnidade.get(id);
                        mapa.set(prefixo, (mapa.get(prefixo) || 0) + 1);
                    }
                }
            }
        }
        const idsDisponiveis =
            disciplinas.length > 0 && prefixosPorUnidade.size > 0
                ? [...prefixosPorUnidade.keys()].filter((id) => unidades[id])
                : Object.keys(unidades);

        catalogoDepartamentos = idsDisponiveis
            .map((id) => {
                const nomeOriginal = unidades[id];
                const rotulo = limparNomeUnidade(nomeOriginal) || nomeOriginal;
                const normalizado = normalizarBusca(nomeOriginal);
                const palavrasBase = normalizado.split(' ').filter(Boolean);
                const palavras = new Set(palavrasBase);
                for (const palavra of palavrasBase) {
                    for (const extra of expansoes[palavra] || []) palavras.add(extra);
                }
                const prefixosOrdenados = [...(prefixosPorUnidade.get(id)?.entries() || [])]
                    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                    .map(([codigo]) => codigo);
                const siglas = new Set(prefixosOrdenados.map((p) => p.toLowerCase()));
                const apelidosDaUnidade = [];
                for (const [trecho, extras] of apelidosUnidade) {
                    if (normalizado.includes(trecho)) {
                        for (const sigla of extras) {
                            siglas.add(sigla);
                            apelidosDaUnidade.push(sigla.toUpperCase());
                        }
                    }
                }
                if (normalizado.includes('faculdade de educacao') && !normalizado.includes('educacao fisica')) {
                    siglas.add('fe');
                }
                const iniciais = normalizarBusca(rotulo)
                    .split(' ')
                    .filter((p) => p && !conectores.has(p) && p !== 'depto' && p !== 'departamento')
                    .map((p) => p[0])
                    .join('');
                if (iniciais.length >= 2 && iniciais.length <= 5) siglas.add(iniciais);
                for (const sigla of siglas) palavras.add(sigla);
                const distintivos = [];
                const incluirDistintivo = (codigo) => {
                    if (codigo && !distintivos.includes(codigo)) distintivos.push(codigo);
                };
                for (const codigo of prefixosOrdenados.slice(0, 2)) incluirDistintivo(codigo);
                const campusComNovaSigla =
                    normalizado.includes('campus unb ceilandia') || normalizado.includes('campus unb gama');
                for (const sigla of apelidosDaUnidade) {
                    if (prefixosOrdenados.includes(sigla) || campusComNovaSigla) incluirDistintivo(sigla);
                }
                return {
                    id,
                    nome: nomeOriginal,
                    rotulo,
                    distintivo: distintivos.join(' · '),
                    busca: [...palavras].join(' '),
                    palavras: [...palavras],
                    palavrasSet: palavras,
                    siglas: [...siglas],
                    siglasSet: siglas,
                };
            })
            .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
    }

    function pontuarDepartamento(item, tokens, consultaNormalizada) {
        if (!tokens.length) return 1;
        let pontos = 0;
        for (const token of tokens) {
            if (item.siglasSet.has(token)) pontos += 120;
            else if (item.siglas.some((s) => s.startsWith(token))) pontos += 90;
            else if (item.palavrasSet.has(token)) pontos += 80;
            else if (item.palavras.some((p) => p.startsWith(token))) pontos += 50;
            else if (item.busca.includes(token)) pontos += 25;
            else if (token.length >= 5 && item.palavras.some((p) => distanciaEdicao(token, p) <= 1)) pontos += 10;
            else return 0;
        }
        if (item.busca.startsWith(consultaNormalizada)) pontos += 30;
        return pontos;
    }

    function buscarDepartamentos(consulta) {
        const normalizada = normalizarBusca(consulta);
        const brutos = normalizada ? normalizada.split(' ').filter(Boolean) : [];
        const relevantes = brutos.filter((t) => !conectores.has(t));
        const tokens = relevantes.length ? relevantes : brutos;
        if (!tokens.length) return catalogoDepartamentos;
        return catalogoDepartamentos
            .map((item) => ({ item, pontos: pontuarDepartamento(item, tokens, normalizada) }))
            .filter((entrada) => entrada.pontos > 0)
            .sort((a, b) => b.pontos - a.pontos || a.item.rotulo.localeCompare(b.item.rotulo, 'pt-BR'))
            .map((entrada) => entrada.item);
    }

    function atualizarBotaoLimpar() {
        if (limparDepartamento) limparDepartamento.hidden = !departamento.value;
    }

    function fecharSugestoesDepartamento() {
        if (!listaDepartamentos) return;
        listaDepartamentos.hidden = true;
        departamento.setAttribute('aria-expanded', 'false');
        departamento.removeAttribute('aria-activedescendant');
        indiceAtivo = -1;
    }

    function atualizarSelecaoAtiva() {
        if (!listaDepartamentos) return;
        const opcoes = [...listaDepartamentos.querySelectorAll('.turmas-sugestao')];
        opcoes.forEach((opcao, indice) => {
            opcao.setAttribute('aria-selected', String(indice === indiceAtivo));
        });
        const ativa = opcoes[indiceAtivo];
        if (ativa) {
            departamento.setAttribute('aria-activedescendant', ativa.id);
            ativa.scrollIntoView?.({ block: 'nearest' });
        } else {
            departamento.removeAttribute('aria-activedescendant');
        }
    }

    function selecionarDepartamento(item) {
        if (!item) return;
        unidadeSelecionadaId = item.id;
        departamento.value = item.rotulo;
        atualizarBotaoLimpar();
        fecharSugestoesDepartamento();
        filtrar();
    }

    function renderizarSugestoesDepartamento() {
        if (!listaDepartamentos || departamento.disabled) return;
        sugestoesAtuais = buscarDepartamentos(departamento.value);
        indiceAtivo = -1;
        departamento.removeAttribute('aria-activedescendant');
        listaDepartamentos.replaceChildren();
        if (!sugestoesAtuais.length) {
            listaDepartamentos.append(
                AppUnB.elemento('p', 'turmas-sugestoes-vazio', 'Nenhum departamento encontrado.'),
            );
        } else {
            const fragmento = document.createDocumentFragment();
            sugestoesAtuais.forEach((item, indice) => {
                const opcao = AppUnB.elemento('button', 'turmas-sugestao');
                opcao.type = 'button';
                opcao.id = `sugestaoDepartamento-${indice}`;
                opcao.tabIndex = -1;
                opcao.dataset.indice = String(indice);
                opcao.setAttribute('role', 'option');
                opcao.setAttribute('aria-selected', 'false');
                if (item.distintivo) opcao.append(AppUnB.elemento('span', 'turmas-sugestao-sigla', item.distintivo));
                opcao.append(AppUnB.elemento('span', '', item.rotulo));
                fragmento.append(opcao);
            });
            listaDepartamentos.append(fragmento);
        }
        listaDepartamentos.hidden = false;
        departamento.setAttribute('aria-expanded', 'true');
    }

    function mostrarEstado(titulo, descricao = '') {
        estado.hidden = false;
        estado.replaceChildren(AppUnB.elemento('p', '', titulo));
        if (descricao) estado.append(AppUnB.elemento('p', '', descricao));
        lista.replaceChildren();
        sentinela.hidden = true;
        contagem.textContent = '';
    }

    function disponibilidade(turma) {
        if (turma.vagas == null || turma.matriculados == null) return 'indisponivel';
        return turma.matriculados >= turma.vagas ? 'lotada' : 'vagas';
    }

    function semestreSelecionado() {
        return semestresPorArquivo.get(arquivoSelecionado)?.semestre || '';
    }

    function idTurmaSeguro(codigo, turma) {
        if (typeof GradeHorarios !== 'undefined') return GradeHorarios.idTurma(codigo, turma);
        return JSON.stringify([codigo, turma.numero, turma.horarios || [], turma.professores || [], turma.local ?? '']);
    }

    function turmaCorresponde(codigo, selecionadaTurma, ofertaTurma) {
        if (idTurmaSeguro(codigo, selecionadaTurma) === idTurmaSeguro(codigo, ofertaTurma)) return true;
        if (
            typeof GradeHorarios !== 'undefined' &&
            !Array.isArray(selecionadaTurma?.horariosPeriodos) &&
            Array.isArray(ofertaTurma?.horariosPeriodos) &&
            ofertaTurma.horariosPeriodos.length
        ) {
            return (
                GradeHorarios.idTurmaBase(codigo, selecionadaTurma) === GradeHorarios.idTurmaBase(codigo, ofertaTurma)
            );
        }
        return false;
    }

    function planoDoSemestre(dados, semestre) {
        if (!dados || !semestre) return null;
        const ativo = dados.planos.find((p) => p.id === dados.ativo);
        if (ativo?.semestre === semestre) return ativo;
        return dados.planos.find((p) => p.semestre === semestre) || null;
    }

    function mapaSelecionadasPlano(plano) {
        const mapa = new Map();
        for (const item of plano?.selecionadas || []) mapa.set(item.codigo, item.turma);
        return mapa;
    }

    function mapaSelecionadasAtual() {
        const dados = GradeArquivos.lerLocal();
        return dados ? mapaSelecionadasPlano(planoDoSemestre(dados, semestreSelecionado())) : new Map();
    }

    function turmaSelecionadaNoMapa(mapa, disciplina, turma) {
        const salva = mapa.get(disciplina.codigo);
        return Boolean(salva && turmaCorresponde(disciplina.codigo, salva, turma));
    }

    function criarIdPlano() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        return `plano-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }

    function criarPlanoSemestre(dados, semestre) {
        const base = `Grade ${semestre}`;
        let nome = base;
        for (let n = 2; dados.planos.some((p) => p.nome === nome); n++) nome = `${base} (${n})`;
        return {
            id: criarIdPlano(),
            nome,
            semestre,
            disciplinas: [],
            selecionadas: [],
            inicio: '',
            fim: '',
        };
    }

    function copiarTurmaParaGrade(turma) {
        const copia = {
            numero: turma.numero,
            horarios: [...(turma.horarios || [])],
            professores: [...(turma.professores || [])],
            local: turma.local ?? null,
            vagas: turma.vagas ?? null,
            matriculados: turma.matriculados ?? null,
            unidades: [...(turma.unidades || [])],
        };
        if (Array.isArray(turma.horariosPeriodos) && turma.horariosPeriodos.length) {
            copia.horariosPeriodos = turma.horariosPeriodos.map((bloco) => ({
                horarios: [...(bloco.horarios || [])],
                inicio: bloco.inicio ?? null,
                fim: bloco.fim ?? null,
            }));
        }
        return copia;
    }

    function atualizarBotaoGrade(botao, disciplina, turma, adicionada) {
        botao.classList.toggle('turma-oferta-adicionada', adicionada);
        botao.innerHTML = adicionada ? iconeRemover : iconeAdicionar;
        botao.title = adicionada ? 'Remover da grade' : 'Adicionar à grade';
        botao.setAttribute(
            'aria-label',
            adicionada
                ? `Remover turma ${turma.numero} de ${disciplina.codigo} da grade`
                : `Adicionar turma ${turma.numero} de ${disciplina.codigo} à grade`,
        );
    }

    function atualizarBotoesGrade(codigoFiltro = '', mapaFornecido = null) {
        const mapa = mapaFornecido || mapaSelecionadasAtual();
        for (const botao of lista.querySelectorAll('.turma-oferta-botao')) {
            const ref = refsBotaoGrade.get(botao);
            if (!ref || (codigoFiltro && ref.disciplina.codigo !== codigoFiltro)) continue;
            atualizarBotaoGrade(
                botao,
                ref.disciplina,
                ref.turma,
                turmaSelecionadaNoMapa(mapa, ref.disciplina, ref.turma),
            );
        }
    }

    function alternarTurmaNaGrade(disciplina, turma) {
        const semestre = semestreSelecionado();
        const dados = GradeArquivos.lerLocal();
        if (!semestre || !dados) return;
        let plano = planoDoSemestre(dados, semestre);
        const selecionada = plano?.selecionadas.find((s) => s.codigo === disciplina.codigo);
        const jaAdicionada = Boolean(selecionada && turmaCorresponde(disciplina.codigo, selecionada.turma, turma));
        if (jaAdicionada) {
            plano.selecionadas = plano.selecionadas.filter((s) => s.codigo !== disciplina.codigo);
            const disc = plano.disciplinas.find((d) => d.codigo === disciplina.codigo);
            const emGrupo = (plano.gruposJuntas || []).some((g) => g.includes(disciplina.codigo));
            if (
                disc &&
                disc.obrigatoria !== false &&
                disc.ativa !== false &&
                !disc.fixada &&
                !disc.permitidas &&
                !disc.corequisitoLiberado &&
                !emGrupo
            ) {
                plano.disciplinas = plano.disciplinas.filter((d) => d.codigo !== disciplina.codigo);
            }
        } else {
            if (!plano) {
                if (dados.planos.length >= 20) return;
                plano = criarPlanoSemestre(dados, semestre);
                dados.planos.push(plano);
                if (!dados.ativo) dados.ativo = plano.id;
            }
            if (!plano.disciplinas.some((d) => d.codigo === disciplina.codigo)) {
                if (plano.disciplinas.length >= 20) return;
                plano.disciplinas.push({ codigo: disciplina.codigo, obrigatoria: true });
            }
            plano.selecionadas = plano.selecionadas.filter((s) => s.codigo !== disciplina.codigo);
            plano.selecionadas.push({
                codigo: disciplina.codigo,
                nome: disciplina.nome,
                turma: copiarTurmaParaGrade(turma),
            });
        }
        let validado;
        try {
            validado = GradeArquivos.validarBackup(dados);
        } catch {
            return;
        }
        if (!GradeArquivos.salvarLocal(validado)) return;
        atualizarBotoesGrade(disciplina.codigo, mapaSelecionadasPlano(planoDoSemestre(validado, semestre)));
    }

    function dataBr(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
        return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
    }

    function formatarHorarios(turma) {
        const periodos = Array.isArray(turma.horariosPeriodos) ? turma.horariosPeriodos : [];
        if (periodos.length) {
            const partes = periodos
                .map((bloco) => {
                    const codigos = (bloco.horarios || []).join(' · ');
                    const inicio = dataBr(bloco.inicio);
                    const fim = dataBr(bloco.fim);
                    const intervalo = inicio && fim ? ` (${inicio}–${fim})` : '';
                    return codigos ? `${codigos}${intervalo}` : '';
                })
                .filter(Boolean);
            if (partes.length) {
                const texto = partes.join('; ');
                return periodos.length > 1 ? `Varia por semana: ${texto}` : texto;
            }
        }
        return (turma.horarios || []).join(' · ') || 'Horário não informado';
    }

    function criarSeparadorMeta() {
        const sep = AppUnB.elemento('span', 'turma-oferta-sep', '·');
        sep.setAttribute('aria-hidden', 'true');
        return sep;
    }

    function criarLinhaTurma(disciplina, turma, mapaSelecionadas) {
        const linha = AppUnB.elemento('article', 'turma-oferta');
        const info = AppUnB.elemento('div', 'turma-oferta-info');
        const meta = AppUnB.elemento('div', 'turma-oferta-meta');
        meta.append(
            AppUnB.elemento('span', 'turma-oferta-horario', formatarHorarios(turma)),
            criarSeparadorMeta(),
            AppUnB.elemento('span', 'turma-oferta-local', turma.local || 'Local não informado'),
            criarSeparadorMeta(),
            AppUnB.elemento('span', 'turma-oferta-numero', `T${turma.numero}`),
        );
        info.append(
            meta,
            AppUnB.elemento(
                'div',
                'turma-oferta-professores',
                (turma.professores || []).join(' · ') || 'Professor(a) não informado(a)',
            ),
        );

        const acoes = AppUnB.elemento('div', 'turma-oferta-acoes');
        const situacao = disponibilidade(turma);
        const vagas = AppUnB.elemento(
            'span',
            `turma-oferta-vagas turma-situacao-${situacao}`,
            `${turma.matriculados ?? '—'} / ${turma.vagas ?? '—'}`,
        );
        vagas.title =
            turma.matriculados != null && turma.vagas != null
                ? `${turma.matriculados} matriculados de ${turma.vagas} vagas (SIGAA)`
                : 'Vagas não informadas no SIGAA';

        const botao = AppUnB.elemento('button', 'turma-oferta-botao');
        botao.type = 'button';
        refsBotaoGrade.set(botao, { disciplina, turma });
        atualizarBotaoGrade(botao, disciplina, turma, turmaSelecionadaNoMapa(mapaSelecionadas, disciplina, turma));
        botao.addEventListener('click', () => alternarTurmaNaGrade(disciplina, turma));

        acoes.append(vagas, botao);
        linha.append(info, acoes);
        return linha;
    }

    function textoCargaHoraria(codigo) {
        const horas = componentes[codigo]?.cargaHoraria;
        return Number.isFinite(horas)
            ? `${AppUnB.numero(horas)} h · ${AppUnB.numero(horas / 15)} créditos`
            : 'Carga horária curricular não informada';
    }

    function atualizarCargasExibidas() {
        const limite = Math.min(lista.children.length, gruposFiltrados.length);
        for (let i = 0; i < limite; i++) {
            const cargaEl = lista.children[i]?.querySelector('.turma-materia-carga');
            if (cargaEl) cargaEl.textContent = textoCargaHoraria(gruposFiltrados[i].disciplina.codigo);
        }
    }

    function criarGrupo(grupo, mapaSelecionadas) {
        const detalhe = document.createElement('details');
        detalhe.className = 'turma-materia';
        detalhe.open = grupo.aberto;

        const resumo = document.createElement('summary');
        resumo.className = 'turma-materia-resumo';
        const identificacao = AppUnB.elemento('span', 'turma-materia-identificacao');
        identificacao.append(
            AppUnB.elemento('small', 'turma-materia-codigo', grupo.disciplina.codigo),
            AppUnB.elemento('strong', '', grupo.disciplina.nome),
            AppUnB.elemento('span', 'turma-materia-carga', textoCargaHoraria(grupo.disciplina.codigo)),
        );
        resumo.append(identificacao);
        const finalResumo = AppUnB.elemento('span', 'turma-materia-final');
        finalResumo.append(
            AppUnB.elemento(
                'span',
                'turma-materia-contagem',
                `${grupo.turmas.length} ${grupo.turmas.length === 1 ? 'turma' : 'turmas'}`,
            ),
        );
        const seta = AppUnB.elemento('span', 'turma-materia-seta', '⌄');
        seta.setAttribute('aria-hidden', 'true');
        finalResumo.append(seta);
        resumo.append(finalResumo);
        detalhe.append(resumo);

        const linhas = AppUnB.elemento('div', 'turma-ofertas');
        for (const turma of grupo.turmas) linhas.append(criarLinhaTurma(grupo.disciplina, turma, mapaSelecionadas));
        detalhe.append(linhas);
        return detalhe;
    }

    function adicionarProximoLote() {
        const proximos = gruposFiltrados.slice(gruposExibidos, gruposExibidos + passo);
        if (!proximos.length) {
            sentinela.hidden = true;
            observador?.disconnect();
            return;
        }
        const mapaSelecionadas = mapaSelecionadasAtual();
        const fragmento = document.createDocumentFragment();
        for (const grupo of proximos) fragmento.append(criarGrupo(grupo, mapaSelecionadas));
        lista.append(fragmento);
        gruposExibidos += proximos.length;
        sentinela.hidden = gruposExibidos >= gruposFiltrados.length;
        if (sentinela.hidden) observador?.disconnect();
        else observador?.observe(sentinela);
    }

    function indexarDisciplinas() {
        indiceDisciplinas = disciplinas.map((disciplina) => ({
            disciplina,
            buscaMateria: normalizar(
                [disciplina.codigo, disciplina.nome, ...(disciplina.nomesAlternativos || [])].join(' '),
            ),
            turmas: (disciplina.turmas || []).map((turma) => ({
                turma,
                unidades: turma.unidades || [],
                horariosNorm: (turma.horarios || []).map(normalizar),
                situacao: disponibilidade(turma),
                professoresNorm: (turma.professores || []).map(normalizar),
                buscaTurma: normalizar([...(turma.professores || []), turma.local, turma.numero].join(' ')),
            })),
        }));
    }

    function filtrar() {
        const termo = normalizar(busca.value.trim());
        const consultaDepartamento = departamento.value.trim();
        const unidadeNormalizada = normalizar(consultaDepartamento);
        const idsDepartamento = unidadeSelecionadaId
            ? new Set([unidadeSelecionadaId])
            : consultaDepartamento
              ? new Set(buscarDepartamentos(consultaDepartamento).map((item) => item.id))
              : null;
        const codigoHorario = normalizar(horario.value.trim());
        const filtroLotacao = lotacao.value;
        gruposFiltrados = [];
        let turmasEncontradas = 0;

        for (const entrada of indiceDisciplinas) {
            const correspondeMateria = !termo || entrada.buscaMateria.includes(termo);
            const turmas = [];
            let encontrouProfessor = false;

            for (const item of entrada.turmas) {
                if (idsDepartamento) {
                    const correspondePorId = item.unidades.some((id) => idsDepartamento.has(id));
                    const correspondePorNome =
                        !unidadeSelecionadaId &&
                        item.unidades.some((id) =>
                            (unidadesNormalizadas.get(id) ?? normalizar(id)).includes(unidadeNormalizada),
                        );
                    if (!correspondePorId && !correspondePorNome) continue;
                }
                if (codigoHorario && !item.horariosNorm.some((h) => h.includes(codigoHorario))) continue;

                if (filtroLotacao === 'vagas' && item.situacao !== 'vagas') continue;
                if (filtroLotacao === 'lotadas' && item.situacao !== 'lotada') continue;

                if (termo) {
                    if (!correspondeMateria && !item.buscaTurma.includes(termo)) continue;
                    if (
                        !correspondeMateria &&
                        !encontrouProfessor &&
                        item.professoresNorm.some((n) => n.includes(termo))
                    )
                        encontrouProfessor = true;
                }
                turmas.push(item.turma);
            }

            if (!turmas.length) continue;
            turmasEncontradas += turmas.length;
            gruposFiltrados.push({
                disciplina: entrada.disciplina,
                turmas,
                aberto: Boolean(termo && encontrouProfessor && !correspondeMateria),
            });
        }

        gruposExibidos = 0;
        observador?.disconnect();
        lista.replaceChildren();
        estado.hidden = gruposFiltrados.length > 0;
        sentinela.hidden = gruposFiltrados.length === 0;
        if (!gruposFiltrados.length) {
            mostrarEstado('Nenhuma turma encontrada.', 'Ajuste a busca ou escolha outros filtros.');
            return;
        }

        contagem.textContent = `${turmasEncontradas.toLocaleString('pt-BR')} turmas · ${gruposFiltrados.length.toLocaleString('pt-BR')} disciplinas`;
        adicionarProximoLote();
    }

    async function carregarSemestre(arquivo, { salvar = false } = {}) {
        if (!semestresPorArquivo.has(arquivo)) {
            semestreSelect.value = arquivoSelecionado;
            return;
        }
        arquivoSelecionado = arquivo;
        semestreSelect.value = arquivo;
        if (salvar) AppUnB.salvar(chaveSemestre, semestresPorArquivo.get(arquivo).semestre);
        mostrarEstado('Carregando turmas…');
        const dataAtualizacao = semestresPorArquivo.get(arquivo)?.atualizadoEm;
        if (dataAtualizacao) {
            const data = new Date(dataAtualizacao);
            atualizacao.textContent = Number.isNaN(data.valueOf())
                ? ''
                : `Atualizado em ${new Intl.DateTimeFormat('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                      timeZone: 'UTC',
                  }).format(data)}`;
            atualizacao.hidden = !atualizacao.textContent;
        } else {
            atualizacao.hidden = true;
        }
        fecharSugestoesDepartamento();
        for (const controle of [semestreSelect, busca, departamento, horario, lotacao]) controle.disabled = true;
        if (limparDepartamento) limparDepartamento.disabled = true;
        try {
            const response = await fetch(new URL(`data/turmas/${arquivo}`, AppUnB.raiz), { priority: 'high' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!Array.isArray(data.disciplinas)) throw new Error('Formato de dados inválido.');
            disciplinas = data.disciplinas;
            indexarDisciplinas();
            construirCatalogoDepartamentos();
            for (const controle of [semestreSelect, busca, departamento, horario, lotacao]) controle.disabled = false;
            if (limparDepartamento) limparDepartamento.disabled = false;
            atualizarBotaoLimpar();
            filtrar();
        } catch {
            mostrarEstado('Não foi possível carregar as turmas.', 'Tente atualizar a página em alguns instantes.');
        }
    }

    async function iniciar() {
        mostrarEstado('Carregando semestres e departamentos…');
        const promessaComponentes = fetch(new URL('data/turmas/componentes.json', AppUnB.raiz), { priority: 'low' })
            .then((resposta) => (resposta.ok ? resposta.json() : {}))
            .then((carga) => {
                componentes = carga?.componentes || {};
                atualizarCargasExibidas();
            })
            .catch(() => {});
        try {
            const [indiceResponse, unidadesResponse] = await Promise.all([
                fetch(new URL('data/turmas/index.json', AppUnB.raiz), { priority: 'high' }),
                fetch(new URL('data/turmas/unidades.json', AppUnB.raiz)),
            ]);
            if (!indiceResponse.ok || !unidadesResponse.ok) throw new Error('Catálogo indisponível.');
            const [indice, cadastro] = await Promise.all([indiceResponse.json(), unidadesResponse.json()]);
            unidades = cadastro.unidades || {};
            const semestres = (Array.isArray(indice.semestres) ? indice.semestres : []).filter(itemValido);
            semestreSelect.replaceChildren();
            semestreSelect.disabled = !semestres.length;
            semestresPorArquivo = new Map(semestres.map((item) => [item.arquivo, item]));
            if (!semestres.length) {
                construirCatalogoDepartamentos();
                mostrarEstado('Nenhum semestre publicado ainda.');
                await promessaComponentes;
                return;
            }

            const opcoesSemestre = document.createDocumentFragment();
            for (const item of semestres) {
                const option = AppUnB.elemento('option', '', item.semestre);
                option.value = item.arquivo;
                opcoesSemestre.append(option);
            }
            semestreSelect.append(opcoesSemestre);

            const semestreSalvo = AppUnB.ler(chaveSemestre, '');
            const inicial =
                (typeof semestreSalvo === 'string' && semestres.find((item) => item.semestre === semestreSalvo)) ||
                semestres.find((item) => item.semestre === indice.semestrePrincipal) ||
                semestres[0];
            await carregarSemestre(inicial.arquivo);
            await promessaComponentes;
        } catch {
            mostrarEstado(
                'Não foi possível carregar o catálogo de turmas.',
                'Tente atualizar a página em alguns instantes.',
            );
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        observador = new IntersectionObserver(
            (entradas) => {
                if (entradas.some((entrada) => entrada.isIntersecting)) adicionarProximoLote();
            },
            { rootMargin: '400px 0px' },
        );
        const botaoFiltros = document.getElementById('botaoMaisFiltrosTurmas');
        const painelFiltros = document.getElementById('painelFiltrosTurmas');
        botaoFiltros.addEventListener('click', () => {
            const aberto = botaoFiltros.getAttribute('aria-expanded') === 'true';
            botaoFiltros.setAttribute('aria-expanded', String(!aberto));
            botaoFiltros.textContent = aberto ? 'Mais filtros' : 'Menos filtros';
            painelFiltros.hidden = aberto;
        });
        semestreSelect.addEventListener('change', () => carregarSemestre(semestreSelect.value, { salvar: true }));
        for (const controle of [busca, horario, lotacao]) {
            controle.addEventListener(controle.tagName === 'SELECT' ? 'change' : 'input', filtrar);
        }
        departamento.addEventListener('focus', renderizarSugestoesDepartamento);
        departamento.addEventListener('click', () => {
            if (listaDepartamentos?.hidden) renderizarSugestoesDepartamento();
        });
        departamento.addEventListener('input', () => {
            unidadeSelecionadaId = '';
            atualizarBotaoLimpar();
            renderizarSugestoesDepartamento();
            filtrar();
        });
        departamento.addEventListener('keydown', (evento) => {
            if (!listaDepartamentos || listaDepartamentos.hidden) {
                if (evento.key === 'ArrowDown') {
                    evento.preventDefault();
                    renderizarSugestoesDepartamento();
                    if (sugestoesAtuais.length) {
                        indiceAtivo = 0;
                        atualizarSelecaoAtiva();
                    }
                }
                return;
            }
            if (evento.key === 'Escape' || evento.key === 'Tab') {
                fecharSugestoesDepartamento();
            } else if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
                if (!sugestoesAtuais.length) return;
                evento.preventDefault();
                indiceAtivo =
                    indiceAtivo < 0
                        ? evento.key === 'ArrowDown'
                            ? 0
                            : sugestoesAtuais.length - 1
                        : (indiceAtivo + (evento.key === 'ArrowDown' ? 1 : sugestoesAtuais.length - 1)) %
                          sugestoesAtuais.length;
                atualizarSelecaoAtiva();
            } else if (evento.key === 'Enter') {
                const alvo =
                    indiceAtivo >= 0
                        ? sugestoesAtuais[indiceAtivo]
                        : departamento.value.trim()
                          ? sugestoesAtuais[0]
                          : null;
                if (alvo) {
                    evento.preventDefault();
                    selecionarDepartamento(alvo);
                }
            }
        });
        departamento.addEventListener('blur', fecharSugestoesDepartamento);
        listaDepartamentos?.addEventListener('pointerdown', (evento) => {
            if (evento.target.closest('.turmas-sugestao')) evento.preventDefault();
        });
        listaDepartamentos?.addEventListener('click', (evento) => {
            const opcao = evento.target.closest('.turmas-sugestao');
            if (opcao) selecionarDepartamento(sugestoesAtuais[Number(opcao.dataset.indice)]);
        });
        limparDepartamento?.addEventListener('click', () => {
            unidadeSelecionadaId = '';
            departamento.value = '';
            atualizarBotaoLimpar();
            fecharSugestoesDepartamento();
            filtrar();
        });
        document.addEventListener('pointerdown', (evento) => {
            if (
                evento.target !== departamento &&
                !listaDepartamentos?.contains(evento.target) &&
                evento.target !== limparDepartamento
            )
                fecharSugestoesDepartamento();
        });
        if (typeof window !== 'undefined') {
            window.addEventListener('storage', (evento) => {
                if (evento.key === GradeArquivos.chave || evento.key === null) atualizarBotoesGrade();
            });
        }
        iniciar();
    });
})();
