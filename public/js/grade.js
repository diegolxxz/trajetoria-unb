/* global GradeCalculos, GradeArquivos */
(() => {
    const $ = (id) => document.getElementById(id);
    const el = AppUnB.elemento;
    const chave = 'trajetoria-unb:grade:v1';
    const chaveFiltrosInterface = 'trajetoria-unb:grade:filtros-interface:v1';
    const objetoPlano = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const mapaNulo = () => Object.create(null);
    function normalizarFiltrosInterface(bruto) {
        if (!objetoPlano(bruto)) return {};
        const resultado = {};
        if (typeof bruto.busca === 'string' && bruto.busca) resultado.busca = bruto.busca;
        if (typeof bruto.unidade === 'string' && bruto.unidade) resultado.unidade = bruto.unidade;
        if (objetoPlano(bruto.turmas)) {
            const turmas = mapaNulo();
            for (const [planoId, porMateria] of Object.entries(bruto.turmas)) {
                if (!objetoPlano(porMateria)) continue;
                const materias = mapaNulo();
                for (const [codigo, texto] of Object.entries(porMateria)) {
                    if (typeof texto === 'string' && texto.trim()) materias[codigo] = texto;
                }
                if (Object.keys(materias).length) turmas[planoId] = materias;
            }
            if (Object.keys(turmas).length) resultado.turmas = turmas;
        }
        return resultado;
    }
    let filtrosMemoria = {};
    let persistenciaFiltrosOk = true;
    function lerFiltrosInterface() {
        if (!persistenciaFiltrosOk) return normalizarFiltrosInterface(filtrosMemoria);
        let texto;
        try {
            texto = localStorage.getItem(chaveFiltrosInterface);
        } catch {
            return normalizarFiltrosInterface(filtrosMemoria);
        }
        if (texto === null) return {};
        try {
            return normalizarFiltrosInterface(JSON.parse(texto));
        } catch {
            return {};
        }
    }
    function atualizarFiltrosInterface(mutar) {
        const atualizados = lerFiltrosInterface();
        const mudou = mutar(atualizados) !== false;
        filtrosMemoria = atualizados;
        if (mudou) persistenciaFiltrosOk = AppUnB.salvar(chaveFiltrosInterface, atualizados);
        return atualizados;
    }
    function obterFiltroTurma(planoId, codigo, filtros = lerFiltrosInterface()) {
        return filtros.turmas?.[planoId]?.[codigo] || '';
    }
    function editarFiltroTurma(filtros, planoId, codigo, valor) {
        const limpo = typeof valor === 'string' && valor.trim() ? valor : '';
        const atualValor = filtros.turmas?.[planoId]?.[codigo] || '';
        if (atualValor === limpo) return false;
        if (limpo) {
            filtros.turmas ||= mapaNulo();
            filtros.turmas[planoId] ||= mapaNulo();
            filtros.turmas[planoId][codigo] = limpo;
            return true;
        }
        delete filtros.turmas[planoId][codigo];
        if (!Object.keys(filtros.turmas[planoId]).length) delete filtros.turmas[planoId];
        if (!Object.keys(filtros.turmas).length) delete filtros.turmas;
        return true;
    }
    function definirFiltroTurma(planoId, codigo, valor) {
        atualizarFiltrosInterface((filtros) => editarFiltroTurma(filtros, planoId, codigo, valor));
    }
    function paresEstado(dados) {
        const pares = [];
        const conjunto = new Set();
        for (const p of dados?.planos || []) {
            for (const d of p.disciplinas || []) {
                const chavePar = `${p.id}\0${d.codigo}`;
                if (!conjunto.has(chavePar)) {
                    conjunto.add(chavePar);
                    pares.push([p.id, d.codigo, chavePar]);
                }
            }
        }
        return { pares, conjunto };
    }
    function capturarFiltrosTurmas(dados, filtros = lerFiltrosInterface()) {
        const salvas = [];
        for (const [planoId, codigo] of paresEstado(dados).pares) {
            const texto = obterFiltroTurma(planoId, codigo, filtros);
            if (texto) salvas.push([planoId, codigo, texto]);
        }
        return salvas;
    }
    function podarFiltrosInicio(dados) {
        const { conjunto } = paresEstado(dados);
        atualizarFiltrosInterface((filtros) => {
            if (!filtros.turmas) return false;
            let mudou = false;
            for (const [planoId, porMateria] of Object.entries(filtros.turmas)) {
                for (const codigo of Object.keys(porMateria)) {
                    if (!conjunto.has(`${planoId}\0${codigo}`)) {
                        editarFiltroTurma(filtros, planoId, codigo, '');
                        mudou = true;
                    }
                }
            }
            return mudou;
        });
    }
    function sincronizarDeltaTurmas(estadoAnterior, estadoAtual, entradasRestaurar = []) {
        const antes = paresEstado(estadoAnterior);
        const depois = paresEstado(estadoAtual);
        const removidos = antes.pares.filter(([, , chavePar]) => !depois.conjunto.has(chavePar));
        const adicionados = depois.pares.filter(([, , chavePar]) => !antes.conjunto.has(chavePar));
        if (!removidos.length && !adicionados.length) return;
        const mapaRestaurar = new Map(entradasRestaurar.map(([p, c, t]) => [`${p}\0${c}`, t]));
        atualizarFiltrosInterface((filtros) => {
            let mudou = false;
            for (const [planoId, codigo] of removidos) {
                if (editarFiltroTurma(filtros, planoId, codigo, '')) mudou = true;
            }
            for (const [planoId, codigo, chavePar] of adicionados) {
                if (editarFiltroTurma(filtros, planoId, codigo, mapaRestaurar.get(chavePar) || '')) mudou = true;
            }
            return mudou;
        });
    }
    const ordemPadrao = 'menos-janelas';
    const dias = [2, 3, 4, 5, 6, 7];
    const nomesDias = { 2: 'Segunda', 3: 'Terça', 4: 'Quarta', 5: 'Quinta', 6: 'Sexta', 7: 'Sábado' };
    const cores = [
        '#6cb2ff',
        '#4ade80',
        '#fb923c',
        '#ca94ff',
        '#f984c4',
        '#22d3ee',
        '#facc15',
        '#a3e635',
        '#ee82fb',
        '#9aa8ff',
    ];
    const misturarHex = (baseHex, corHex, proporcao) => {
        const lerRgb = (hex) => {
            const n = parseInt(hex.slice(1), 16);
            return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        };
        const base = lerRgb(baseHex);
        const cor = lerRgb(corHex);
        return (
            '#' +
            base
                .map((v, i) => Math.round(v * (1 - proporcao) + cor[i] * proporcao))
                .map((v) => v.toString(16).padStart(2, '0'))
                .join('')
        );
    };
    const normalizar = (s) =>
        String(s ?? '')
            .normalize('NFD')
            .replace(/\p{Diacritic}/gu, '')
            .toLowerCase();
    const professores = (t) => (t.professores || []).map((p) => (typeof p === 'string' ? p : p.nome)).join(' · ');
    const capitalizar = (palavra) =>
        palavra ? palavra[0].toLocaleUpperCase('pt-BR') + palavra.slice(1).toLocaleLowerCase('pt-BR') : '';
    const primeirosNomesProfessores = (t) => {
        const nomes = (t.professores || [])
            .map((p) => (typeof p === 'string' ? p : p?.nome) || '')
            .map((n) => n.trim())
            .filter((n) => n && !/^a\s+definir\b/i.test(n))
            .map((n) => capitalizar(n.split(/\s+/)[0]));
        if (!nomes.length) return '';
        if (nomes.length <= 2) return nomes.join(', ');
        return `${nomes.slice(0, 2).join(', ')} +${nomes.length - 2}`;
    };
    const palavrasIgnoradasAbrev = new Set([
        'DE',
        'DA',
        'DO',
        'DAS',
        'DOS',
        'E',
        'EM',
        'A',
        'AS',
        'O',
        'OS',
        'AO',
        'AOS',
        'PARA',
        'COM',
        'NA',
        'NAS',
        'NO',
        'NOS',
    ]);
    const abreviarMateria = (nome, codigo = '') => {
        const limpo = normalizar(nome).toUpperCase().trim();
        if (!limpo || (codigo && limpo === normalizar(codigo).toUpperCase().trim())) return '';
        const tokens = limpo
            .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
            .split(/\s+/)
            .filter(Boolean);
        if (!tokens.length) return '';
        const palavras = tokens.filter((p) => !palavrasIgnoradasAbrev.has(p));
        if (!palavras.length) return tokens.join('').slice(0, 10);
        if (palavras.length === 1) return palavras[0].slice(0, 10);
        return palavras
            .map((p) => (/^\d+$/.test(p) || /^(?:II|III|IV|VI|VII|VIII|IX)$/.test(p) ? p : p[0]))
            .join('')
            .slice(0, 10);
    };
    const hora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const dataBr = (iso) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
        return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
    };
    const dataCurta = (iso) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
        return m ? `${m[3]}/${m[2]}` : '';
    };
    const formatarIntervalos = (periodos, curto = false) =>
        (periodos || [])
            .map((iv) => {
                const fn = curto ? dataCurta : dataBr;
                const ini = fn(iv.inicio);
                const fim = fn(iv.fim);
                return ini && fim ? `${ini}–${fim}` : '';
            })
            .filter(Boolean)
            .join(', ');
    const formatarHorariosTurma = (t, { sinalizarVariavel = true, vazio = 'Horário não informado' } = {}) => {
        const periodos = Array.isArray(t?.horariosPeriodos) ? t.horariosPeriodos : [];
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
                return sinalizarVariavel && GradeCalculos.horarioVariavel(t) ? `Varia por semana: ${texto}` : texto;
            }
        }
        return (t?.horarios || []).join(' · ') || vazio;
    };
    const turmasConflitam = (a, b) => GradeCalculos.turmasConflitam(a, b);
    const copiar = (v) => JSON.parse(JSON.stringify(v));
    const itemValido = (item) =>
        item &&
        typeof item.semestre === 'string' &&
        /^\d{4}\.[1-4]$/.test(item.semestre) &&
        typeof item.arquivo === 'string' &&
        /^[A-Za-z0-9_-]+\.json$/.test(item.arquivo);
    const rotuloSemestre = (semestre) => {
        if (semestre.endsWith('.4')) return `${semestre} (Verão)`;
        if (semestre.endsWith('.3')) return `${semestre} (Férias)`;
        return semestre;
    };

    const limparNomeUnidade = (nome) =>
        String(nome ?? '')
            .replace(/\s*-\s*BRAS[IÍ]LIA\s*$/i, '')
            .trim();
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
    const palavrasTexto = (s) =>
        normalizar(s)
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
            .split(/\s+/)
            .filter(Boolean);

    const indicePorPeriodo = new Map(GradeCalculos.periodos.map((per, i) => [per.periodo, i]));
    let catalogo = [];
    let disciplinas = new Map();
    let componentes = {};
    let componentesEstado = 'ocioso';
    let promessaComponentes = null;
    let unidades = {};
    let promessaUnidades = null;
    let catalogoUnidades = [];
    let semestreCarregado = '';
    let carregamento = 0;
    let geracaoExecucao = 0;
    let worker = null;
    let historico;
    let modo =
        document.body?.dataset?.modoInicial === 'gerador' || location.pathname?.includes('gerador-grade')
            ? 'gerador'
            : 'manual';
    const abertas = new Set();
    const selecaoLimpa = new Set();
    let geracoes = [];
    let escolhasGeracao = [];
    let geracaoAtiva = 0;
    let emPrevia = false;
    let geracaoSolicitada = false;
    let limiteBuscaAtual = 12;
    let buscaAberta = false;
    let interacaoNaBusca = false;
    const telaLarga = matchMedia('(min-width: 1060px)');

    const LIMITE_HORAS_MIN = 330;
    const LIMITE_HORAS_MAX = 960;
    const LIMITE_HORAS_PASSO = 15;

    const criarHistoricoLocal = (dados) =>
        GradeArquivos.criarHistorico({ dados, filtrosTurmas: capturarFiltrosTurmas(dados) });
    const estadoAtual = () => historico.atual.dados;

    try {
        const backupInicial = GradeArquivos.validarBackup(AppUnB.ler(chave, { versao: 1, ativo: '', planos: [] }));
        podarFiltrosInicio(backupInicial);
        historico = criarHistoricoLocal(backupInicial);
    } catch {
        historico = criarHistoricoLocal({ versao: 1, ativo: '', planos: [] });
        mensagem(
            'Não foi possível ler os planos salvos. O conteúdo anterior será mantido até você criar ou importar um plano.',
        );
    }

    const atual = () => estadoAtual().planos.find((p) => p.id === estadoAtual().ativo);
    const corDisciplina = (plano, codigo) => {
        const idx = plano?.disciplinas.findIndex((d) => d.codigo === codigo) ?? -1;
        return cores[(idx < 0 ? 0 : idx) % cores.length];
    };

    function mensagem(texto) {
        $('mensagemGrade').hidden = !texto;
        $('mensagemGrade').textContent = texto;
    }

    function menuPlanoAberto() {
        const ferramentas = $('ferramentasPlanoGrade');
        try {
            return Boolean(ferramentas?.hidePopover && ferramentas.matches?.(':popover-open'));
        } catch {
            return false;
        }
    }

    function fecharMenuPlano() {
        if (menuPlanoAberto()) $('ferramentasPlanoGrade').hidePopover();
    }

    function novoPlano(semestre, nomeBase) {
        const data = new Date().toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        });
        const base = nomeBase ?? `Grade · ${data.replace(',', '')}`;
        let nome = base;
        for (let n = 2; estadoAtual().planos.some((p) => p.nome === nome); n++) nome = `${base} (${n})`;
        return {
            id: crypto.randomUUID(),
            nome,
            semestre,
            disciplinas: [],
            selecionadas: [],
            inicio: '',
            fim: '',
        };
    }

    function cancelar() {
        geracaoExecucao++;
        if (worker) worker.terminate();
        worker = null;
        $('cancelarGrade').hidden = true;
        $('gerarGrade').disabled = !pedidosGerador().length || semestreCarregado !== atual()?.semestre;
    }

    function limparGeracoes() {
        geracoes = [];
        escolhasGeracao = [];
        geracaoAtiva = 0;
        emPrevia = false;
        geracaoSolicitada = false;
        $('combinacoesGrade').replaceChildren();
        $('estadoGeradorGrade').textContent = '';
    }

    function registrar(
        proximo,
        { preservarGeracoes = false, preservarLimpa = false, preservarLimiteBusca = false } = {},
    ) {
        const validado = GradeArquivos.validarBackup(proximo);
        mensagem('');
        const dadosAnteriores = estadoAtual();
        const anterior = atual();
        const filtrosAnteriores = capturarFiltrosTurmas(dadosAnteriores);
        const conjuntoNovo = paresEstado(validado).conjunto;
        const filtrosProximos = filtrosAnteriores.filter(([p, c]) => conjuntoNovo.has(`${p}\0${c}`));
        historico.atual.filtrosTurmas = filtrosAnteriores;
        historico = GradeArquivos.registrar(historico, { dados: validado, filtrosTurmas: filtrosProximos });
        sincronizarDeltaTurmas(dadosAnteriores, estadoAtual());
        const plano = atual();
        if (anterior?.id !== plano?.id || anterior?.semestre !== plano?.semestre) {
            abertas.clear();
            selecaoLimpa.clear();
            if ($('buscaGrade').value.trim().length < 2) buscaAberta = false;
        } else {
            const codigosValidos = new Set((plano?.disciplinas || []).map((d) => d.codigo));
            for (const c of [...abertas]) if (!codigosValidos.has(c)) abertas.delete(c);
            for (const c of [...selecaoLimpa]) if (!codigosValidos.has(c) || !preservarLimpa) selecaoLimpa.delete(c);
        }
        AppUnB.salvar(chave, estadoAtual());
        if (!preservarGeracoes) {
            cancelar();
            limparGeracoes();
        }
        renderizar();
        buscar({ preservarLimite: preservarLimiteBusca });
    }

    function alterar(fn, opcoes = {}) {
        const proximo = copiar(estadoAtual());
        fn(proximo.planos.find((p) => p.id === proximo.ativo));
        registrar(proximo, opcoes);
    }

    async function json(caminho, opcoes) {
        const resposta = await fetch(new URL(caminho, AppUnB.raiz), opcoes);
        if (!resposta.ok) throw new Error('Não foi possível carregar a oferta. Tente novamente recarregando a página.');
        return resposta.json();
    }

    function construirCatalogoUnidades(listaDisciplinas) {
        const prefixosPorUnidade = new Map();
        for (const d of listaDisciplinas) {
            const prefixo = d.codigo?.match(/^[A-Za-z]+/)?.[0]?.toUpperCase();
            for (const t of d.turmas || []) {
                for (const id of t.unidades || []) {
                    if (!prefixosPorUnidade.has(id)) prefixosPorUnidade.set(id, new Map());
                    if (prefixo) {
                        const mapa = prefixosPorUnidade.get(id);
                        mapa.set(prefixo, (mapa.get(prefixo) || 0) + 1);
                    }
                }
            }
        }
        const idsDisponiveis = [...prefixosPorUnidade.keys()].filter((id) => unidades[id]);
        const siglasPorId = new Map();
        const unidadesOferta = idsDisponiveis
            .map((id) => {
                const nomeOriginal = unidades[id];
                const rotulo = limparNomeUnidade(nomeOriginal) || nomeOriginal;
                const norm = normalizar(nomeOriginal);
                const prefixosOrdenados = [...(prefixosPorUnidade.get(id)?.entries() || [])]
                    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                    .map(([codigo]) => codigo);
                const siglas = new Set(prefixosOrdenados.map((p) => p.toLowerCase()));
                const apelidos = [];
                for (const [trecho, extras] of apelidosUnidade) {
                    if (norm.includes(trecho)) {
                        for (const sigla of extras) {
                            siglas.add(sigla);
                            apelidos.push(sigla.toUpperCase());
                        }
                    }
                }
                if (norm.includes('faculdade de educacao') && !norm.includes('educacao fisica')) siglas.add('fe');
                siglasPorId.set(id, [...siglas]);
                const distintivos = [];
                for (const codigo of prefixosOrdenados.slice(0, 2)) {
                    if (!distintivos.includes(codigo)) distintivos.push(codigo);
                }
                const campusComNovaSigla = norm.includes('campus unb ceilandia') || norm.includes('campus unb gama');
                for (const sigla of apelidos) {
                    if ((prefixosOrdenados.includes(sigla) || campusComNovaSigla) && !distintivos.includes(sigla)) {
                        distintivos.push(sigla);
                    }
                }
                return {
                    id,
                    rotulo,
                    rotuloSelect: distintivos.length ? `${rotulo} (${distintivos.join(' · ')})` : rotulo,
                    siglas: [...siglas],
                };
            })
            .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
        return { unidadesOferta, siglasPorId };
    }

    function prepararOferta(dados) {
        const lista = dados?.disciplinas;
        if (!Array.isArray(lista) || !lista.every((d) => d && typeof d.codigo === 'string' && Array.isArray(d.turmas)))
            throw new Error('A oferta de turmas recebida é inválida.');
        const { unidadesOferta, siglasPorId } = construirCatalogoUnidades(lista);
        const materias = new Map(
            lista.map((d) => {
                const unidadesIds = [...new Set(d.turmas.flatMap((t) => t.unidades || []))];
                const nomesUnidades = unidadesIds.map((id) => limparNomeUnidade(unidades[id])).filter(Boolean);
                const siglasUnidades = unidadesIds.flatMap((id) => siglasPorId.get(id) || []);
                const codigoNorm = normalizar(d.codigo);
                const nomeNorm = normalizar(d.nome);
                const alternativosNorm = (d.nomesAlternativos || []).map(normalizar);
                const profsNorm = normalizar(d.turmas.map(professores).join(' '));
                const unidadesNorm = normalizar([...nomesUnidades, ...siglasUnidades].join(' '));
                return [
                    d.codigo,
                    {
                        ...d,
                        codigoNorm,
                        nomeNorm,
                        palavrasNome: palavrasTexto(d.nome),
                        alternativosNorm,
                        profsNorm,
                        unidadesIds,
                        unidadeRotulo: nomesUnidades[0] || '',
                        unidadesNorm,
                        busca: [codigoNorm, nomeNorm, ...alternativosNorm, profsNorm, unidadesNorm]
                            .filter(Boolean)
                            .join(' '),
                    },
                ];
            }),
        );
        return { materias, unidadesOferta };
    }

    function ativarOferta(semestre, { materias, unidadesOferta }) {
        disciplinas = materias;
        catalogoUnidades = unidadesOferta;
        const select = $('unidadeGrade');
        const wrap = $('unidadeBuscaWrapGrade');
        if (select) {
            const anterior = lerFiltrosInterface().unidade || '';
            const fragmento = document.createDocumentFragment();
            const todas = el('option', '', 'Todas as unidades');
            todas.value = '';
            fragmento.append(todas);
            for (const item of catalogoUnidades) {
                const op = el('option', '', item.rotuloSelect);
                op.value = item.id;
                fragmento.append(op);
            }
            select.replaceChildren(fragmento);
            select.value = catalogoUnidades.some((u) => u.id === anterior) ? anterior : '';
            select.disabled = !catalogoUnidades.length;
        }
        if (wrap) wrap.hidden = !catalogoUnidades.length;
        buscaAberta = false;
        $('buscaGrade').disabled = false;
        $('ofertaGrade').textContent = '';
        $('ofertaGrade').hidden = true;
        semestreCarregado = semestre;
    }

    function carregarComponentes() {
        if (componentesEstado === 'ok') return Promise.resolve(true);
        if (!promessaComponentes) {
            componentesEstado = 'carregando';
            promessaComponentes = json('data/turmas/componentes.json', { priority: 'low' })
                .then((dadosComp) => {
                    componentes = dadosComp?.componentes || {};
                    componentesEstado = 'ok';
                    if (atual()) renderizar();
                    return true;
                })
                .catch(() => {
                    componentesEstado = 'erro';
                    promessaComponentes = null;
                    if (atual()) renderizar();
                    return false;
                });
        }
        return promessaComponentes;
    }

    function carregarUnidades() {
        if (!promessaUnidades) {
            promessaUnidades = json('data/turmas/unidades.json')
                .then((dadosUnidades) => {
                    if (dadosUnidades?.unidades && typeof dadosUnidades.unidades === 'object') {
                        unidades = dadosUnidades.unidades;
                    }
                })
                .catch(() => {
                    /* O cadastro de unidades é opcional para priorizar resultados na busca. */
                    promessaUnidades = null;
                });
        }
        return promessaUnidades;
    }

    async function carregarOferta(semestre) {
        const token = ++carregamento;
        cancelar();
        limparGeracoes();
        semestreCarregado = '';
        disciplinas = new Map();
        catalogoUnidades = [];
        buscaAberta = false;
        $('buscaGrade').disabled = true;
        if ($('unidadeGrade')) $('unidadeGrade').disabled = true;
        $('ofertaGrade').hidden = false;
        $('ofertaGrade').textContent = 'Carregando a oferta de turmas…';
        $('resultadosBuscaGrade').replaceChildren();
        renderizar();
        const item = catalogo.find((c) => c.semestre === semestre);
        if (!item) {
            $('ofertaGrade').textContent =
                `Semestre ${semestre} sem oferta disponível. As escolhas salvas foram preservadas.`;
            return;
        }
        try {
            const [dados] = await Promise.all([
                json(`data/turmas/${item.arquivo}`, { priority: 'high' }),
                carregarUnidades(),
            ]);
            if (token !== carregamento) return;
            ativarOferta(semestre, prepararOferta(dados));
            renderizar();
            buscar();
        } catch (erro) {
            if (token === carregamento) {
                $('ofertaGrade').textContent = erro.message;
                renderizar();
            }
        }
    }

    function lerLimiteTexto(valorBruto, { badInput = false, validoNativo = true } = {}) {
        if (badInput || !validoNativo) return { ok: false, valor: null };
        const texto = String(valorBruto ?? '').trim();
        if (!texto) return { ok: true, valor: null };
        if (!/^\d+$/.test(texto)) return { ok: false, valor: null };
        const numero = Number(texto);
        if (
            !Number.isSafeInteger(numero) ||
            numero < LIMITE_HORAS_MIN ||
            numero > LIMITE_HORAS_MAX ||
            numero % LIMITE_HORAS_PASSO !== 0
        )
            return { ok: false, valor: null };
        return { ok: true, valor: numero };
    }

    function lerLimiteCampo(campo) {
        const validoNativo = typeof campo.checkValidity === 'function' ? campo.checkValidity() : true;
        return lerLimiteTexto(campo.value, {
            badInput: Boolean(campo.validity?.badInput),
            validoNativo,
        });
    }

    function atualizarRotuloLimite(campo) {
        const wrap = $('limiteHorasWrapGrade');
        if (!campo) return;
        const { ok, valor } = lerLimiteCampo(campo);
        if (wrap) wrap.classList.toggle('grade-pill-limite-ativo', ok && valor !== null);
    }

    function opcoesPlanos() {
        const dados = estadoAtual();
        $('planoGrade').replaceChildren(
            ...dados.planos.map((p) => {
                const opcao = el('option', '', p.nome);
                opcao.value = p.id;
                return opcao;
            }),
        );
        const nova = el('option', '', '+ Criar nova grade');
        let valorNovo = '__nova_grade__';
        while (dados.planos.some((p) => p.id === valorNovo)) valorNovo += '_';
        nova.value = valorNovo;
        nova.dataset.acao = 'novo';
        $('planoGrade').append(nova);
        $('planoGrade').value = dados.ativo;
        const p = atual();
        if (!p) return;
        if (![...$('semestreGrade').options].some((o) => o.value === p.semestre)) {
            const opcao = el('option', '', `${p.semestre} (backup)`);
            opcao.value = p.semestre;
            $('semestreGrade').append(opcao);
        }
        $('semestreGrade').value = p.semestre;
        $('somenteVagasGrade').checked = p.filtros?.vagas || false;
        $('encaixeGrade').checked = p.filtros?.encaixe || false;
        $('ocultarExtrasGrade').checked = p.filtros?.extras || false;
        const prefs = p.preferenciasGerador;
        $('ordenarGrade').value = prefs?.ordenar ?? ordemPadrao;
        for (const turno of document.querySelectorAll('input[name="turnoGrade"]'))
            turno.checked = prefs?.turnos?.includes(turno.value) ?? true;
        for (const dia of document.querySelectorAll('input[name="diaAceitoGrade"]'))
            dia.checked = !prefs?.diasBloqueados?.includes(Number(dia.value));
        const campoLimite = $('limiteHorasGrade');
        if (campoLimite) {
            const textoLimite = p.limiteHoras != null ? String(p.limiteHoras) : '';
            if (document.activeElement !== campoLimite) campoLimite.value = textoLimite;
            atualizarRotuloLimite(campoLimite);
        }
    }

    function pontuarBusca(d, consulta, termos) {
        let pontos = 0;
        if (d.codigoNorm === consulta) pontos += 2000;
        else if (d.codigoNorm.startsWith(consulta)) pontos += 1200;

        if (d.nomeNorm === consulta || d.alternativosNorm.includes(consulta)) pontos += 1500;
        else if (d.nomeNorm.startsWith(consulta)) pontos += 900;
        else if (d.nomeNorm.includes(consulta)) pontos += 600;
        else if (d.alternativosNorm.some((alt) => alt.includes(consulta))) pontos += 500;

        const todasPalavrasExatas = termos.every((t) => d.palavrasNome.includes(t));
        const todasPalavrasPrefixo =
            !todasPalavrasExatas && termos.every((t) => d.palavrasNome.some((p) => p.startsWith(t)));
        const todosNoNome =
            !todasPalavrasExatas &&
            !todasPalavrasPrefixo &&
            termos.every((t) => d.nomeNorm.includes(t) || d.alternativosNorm.some((alt) => alt.includes(t)));
        if (todasPalavrasExatas) pontos += 500;
        else if (todasPalavrasPrefixo) pontos += 350;
        else if (todosNoNome) pontos += 180;

        for (const t of termos) {
            if (d.palavrasNome.includes(t)) pontos += 60;
            else if (d.palavrasNome.some((p) => p.startsWith(t))) pontos += 40;
            else if (d.nomeNorm.includes(t)) pontos += 15;
            if (d.codigoNorm === t || d.codigoNorm.startsWith(t)) pontos += 50;
            if (d.unidadesNorm && d.unidadesNorm.includes(t)) pontos += 25;
        }
        return pontos - d.nomeNorm.length * 0.1;
    }

    function fecharBusca() {
        buscaAberta = false;
        $('resultadosBuscaGrade').replaceChildren();
    }

    function buscar({ preservarLimite = false } = {}) {
        if (!preservarLimite) limiteBuscaAtual = 12;
        const bruto = normalizar($('buscaGrade').value.trim());
        const unidadeId = $('unidadeGrade')?.value || '';
        const resultados = $('resultadosBuscaGrade');
        const topoAnterior = preservarLimite ? resultados.scrollTop : 0;
        resultados.replaceChildren();
        if (!atual()) return;
        const temConsulta = bruto.length >= 2;
        if (!buscaAberta || (!temConsulta && !unidadeId)) return;

        const escolhidas = new Set(atual().disciplinas.map((d) => d.codigo));
        const fragmento = document.createDocumentFragment();
        const renderizarItem = (d) => {
            const linha = el('div', 'grade-busca-item');
            const texto = el('p');
            const horasTexto = horasCurta(d.codigo);
            const detalhes = [`${d.turmas.length} ${d.turmas.length === 1 ? 'turma' : 'turmas'}`, d.unidadeRotulo || '']
                .filter(Boolean)
                .join(' · ');
            texto.append(
                el('strong', '', d.codigo),
                ` · ${d.nome}`,
                ...(horasTexto ? [el('span', 'grade-horas', ` – ${horasTexto}`)] : []),
                el('small', '', detalhes),
            );
            const jaNoPlano = escolhidas.has(d.codigo);
            const botao = el('button', 'grade-botao', jaNoPlano ? 'No plano' : 'Adicionar');
            botao.type = 'button';
            botao.disabled = jaNoPlano || escolhidas.size >= 20;
            botao.setAttribute('aria-label', jaNoPlano ? `No plano: ${d.nome}` : `Adicionar ${d.nome}`);
            botao.onclick = () => {
                const botoesAntes = [...resultados.querySelectorAll('.grade-busca-item button')];
                const indiceBotao = botoesAntes.indexOf(botao);
                buscaAberta = true;
                if (modo === 'manual') abertas.add(d.codigo);
                alterar((p) => p.disciplinas.push({ codigo: d.codigo, obrigatoria: true }), {
                    preservarLimiteBusca: true,
                });
                const botoesDepois = [...resultados.querySelectorAll('.grade-busca-item button, .grade-busca-mais')];
                const proximoAlvo =
                    botoesDepois.slice(indiceBotao + 1).find((b) => !b.disabled) ||
                    botoesDepois
                        .slice(0, Math.max(0, indiceBotao))
                        .reverse()
                        .find((b) => !b.disabled) ||
                    $('buscaGrade');
                proximoAlvo?.focus({ preventScroll: true });
            };
            linha.append(texto, botao);
            fragmento.append(linha);
        };

        const adicionarBotaoMais = (restantes) => {
            if (restantes <= 0) return;
            const mais = el('button', 'grade-link-acao grade-busca-mais', `Mostrar mais (${restantes} restante(s))`);
            mais.type = 'button';
            mais.onclick = () => {
                const qtdAntes = resultados.querySelectorAll('.grade-busca-item').length;
                limiteBuscaAtual += 12;
                buscar({ preservarLimite: true });
                const botoesDepois = [...resultados.querySelectorAll('.grade-busca-item button, .grade-busca-mais')];
                const proximoAlvo =
                    botoesDepois.slice(qtdAntes).find((b) => !b.disabled) ||
                    resultados.querySelector('.grade-busca-mais') ||
                    $('buscaGrade');
                proximoAlvo?.focus({ preventScroll: true });
            };
            fragmento.append(mais);
        };

        const unidadeAtiva = unidadeId ? catalogoUnidades.find((u) => u.id === unidadeId) : null;
        if (!temConsulta && unidadeId) {
            const daUnidade = [];
            for (const d of disciplinas.values()) {
                if (d.unidadesIds.includes(unidadeId)) daUnidade.push(d);
            }
            daUnidade.sort((a, b) => a.codigo.localeCompare(b.codigo));
            fragmento.append(
                el('p', 'grade-busca-secao', `${unidadeAtiva?.rotulo || 'Unidade selecionada'} (${daUnidade.length})`),
            );
            for (const d of daUnidade.slice(0, limiteBuscaAtual)) renderizarItem(d);
            adicionarBotaoMais(daUnidade.length - limiteBuscaAtual);
            fragmento.append(
                el(
                    'p',
                    'grade-muted grade-busca-rodape',
                    daUnidade.length
                        ? `Mostrando ${Math.min(limiteBuscaAtual, daUnidade.length)} de ${daUnidade.length} disciplina(s). Digite acima para filtrar.`
                        : 'Nenhuma disciplina encontrada nesta unidade.',
                ),
            );
        } else {
            const termos = bruto.split(/\s+/).filter(Boolean);
            const pontuados = [];
            for (const d of disciplinas.values()) {
                if (termos.every((t) => d.busca.includes(t))) {
                    pontuados.push({ d, pontos: pontuarBusca(d, bruto, termos) });
                }
            }
            pontuados.sort((a, b) => b.pontos - a.pontos || a.d.codigo.localeCompare(b.d.codigo));
            const encontrados = pontuados.map((entrada) => entrada.d);

            if (unidadeId && encontrados.length) {
                const naUnidade = encontrados.filter((d) => d.unidadesIds.includes(unidadeId));
                const outrasUnidades = encontrados.filter((d) => !d.unidadesIds.includes(unidadeId));
                if (naUnidade.length) {
                    const qtdUnidade = Math.min(naUnidade.length, limiteBuscaAtual);
                    const qtdOutras = Math.min(
                        outrasUnidades.length,
                        Math.max(Math.ceil(limiteBuscaAtual / 2), limiteBuscaAtual - qtdUnidade),
                    );
                    fragmento.append(el('p', 'grade-busca-secao', `Nesta unidade (${naUnidade.length})`));
                    for (const d of naUnidade.slice(0, qtdUnidade)) renderizarItem(d);
                    if (outrasUnidades.length) {
                        fragmento.append(el('p', 'grade-busca-secao', `Em outras unidades (${outrasUnidades.length})`));
                        for (const d of outrasUnidades.slice(0, qtdOutras)) renderizarItem(d);
                    }
                    const exibidos = qtdUnidade + qtdOutras;
                    adicionarBotaoMais(encontrados.length - exibidos);
                    fragmento.append(
                        el(
                            'p',
                            'grade-muted grade-busca-rodape',
                            exibidos < encontrados.length
                                ? `Mostrando ${exibidos} de ${encontrados.length} disciplinas. Refine a busca ou clique em Mostrar mais.`
                                : `${encontrados.length} disciplina(s).`,
                        ),
                    );
                } else {
                    fragmento.append(
                        el(
                            'p',
                            'grade-busca-secao',
                            `Nada em ${unidadeAtiva?.rotulo || 'unidade selecionada'}. Resultados gerais (${outrasUnidades.length}):`,
                        ),
                    );
                    for (const d of outrasUnidades.slice(0, limiteBuscaAtual)) renderizarItem(d);
                    adicionarBotaoMais(outrasUnidades.length - limiteBuscaAtual);
                    fragmento.append(
                        el(
                            'p',
                            'grade-muted grade-busca-rodape',
                            outrasUnidades.length > limiteBuscaAtual
                                ? `Mostrando ${limiteBuscaAtual} de ${outrasUnidades.length} disciplinas.`
                                : `${outrasUnidades.length} disciplina(s).`,
                        ),
                    );
                }
            } else {
                for (const d of encontrados.slice(0, limiteBuscaAtual)) renderizarItem(d);
                adicionarBotaoMais(encontrados.length - limiteBuscaAtual);
                fragmento.append(
                    el(
                        'p',
                        'grade-muted grade-busca-rodape',
                        encontrados.length > limiteBuscaAtual
                            ? `Mostrando ${limiteBuscaAtual} de ${encontrados.length} disciplinas. Refine a busca ou clique em Mostrar mais.`
                            : encontrados.length
                              ? `${encontrados.length} disciplina(s).`
                              : 'Nenhuma disciplina encontrada.',
                    ),
                );
            }
        }
        if (escolhidas.size >= 20)
            fragmento.append(
                el(
                    'p',
                    'grade-muted grade-busca-rodape',
                    'Este plano já tem 20 disciplinas. Remova uma para adicionar outra.',
                ),
            );
        resultados.append(fragmento);
        if (preservarLimite && topoAnterior) resultados.scrollTop = topoAnterior;
    }

    function horasCurta(codigo) {
        const horas = componentes[codigo]?.cargaHoraria;
        return Number.isFinite(horas) ? `${AppUnB.numero(horas)} h` : '';
    }

    function mapaLegadoUnico(codigo) {
        const todas = disciplinas.get(codigo)?.turmas || [];
        const contagem = new Map();
        const candidatos = new Map();
        for (const t of todas) {
            const base = GradeCalculos.idTurmaBase(codigo, t);
            const atualId = GradeCalculos.idTurma(codigo, t);
            contagem.set(base, (contagem.get(base) || 0) + 1);
            if (base !== atualId) candidatos.set(base, atualId);
        }
        const mapa = new Map();
        for (const [base, atualId] of candidatos) {
            if (contagem.get(base) === 1) mapa.set(base, atualId);
        }
        return mapa;
    }

    function resolverPermitidas(codigo, permitidas) {
        if (permitidas == null) return null;
        const mapa = mapaLegadoUnico(codigo);
        if (!mapa.size) return permitidas;
        return [...new Set(permitidas.map((id) => mapa.get(id) ?? id))];
    }

    function idTurmaAtual(codigo, turma) {
        const id = GradeCalculos.idTurma(codigo, turma);
        if (Array.isArray(turma?.horariosPeriodos) && turma.horariosPeriodos.length) return id;
        return mapaLegadoUnico(codigo).get(id) ?? id;
    }

    function elegiveis(codigo, restrita = true) {
        const pedido = atual()?.disciplinas.find((d) => d.codigo === codigo);
        const permitidas = restrita ? resolverPermitidas(codigo, pedido?.permitidas) : null;
        return (disciplinas.get(codigo)?.turmas || []).filter((t) => {
            if (
                $('somenteVagasGrade').checked &&
                !(t.vagas != null && t.matriculados != null && t.matriculados < t.vagas)
            )
                return false;
            return permitidas == null || permitidas.includes(GradeCalculos.idTurma(codigo, t));
        });
    }

    function pedidosGerador() {
        const ignorarExtras = $('ocultarExtrasGrade')?.checked;
        return (atual()?.disciplinas || [])
            .filter((d) => d.ativa !== false && (!ignorarExtras || d.obrigatoria))
            .map((d) => {
                const carga = componentes[d.codigo]?.cargaHoraria;
                return {
                    ...d,
                    cargaHoraria: Number.isFinite(carga) ? carga : null,
                    turmas: elegiveis(d.codigo),
                };
            });
    }

    function estadoManual(codigo, turma) {
        const outras = atual().selecionadas.filter((s) => s.codigo !== codigo);
        if (outras.some((s) => turmasConflitam(turma, s.turma))) return 'incompativel';
        if (
            !GradeCalculos.horariosTurma(turma).valido ||
            outras.some((s) => !GradeCalculos.horariosTurma(s.turma).valido)
        )
            return 'desconhecido';
        return 'compativel';
    }

    function visiveis(codigo) {
        return elegiveis(codigo, false).filter(
            (t) => modo !== 'manual' || !$('encaixeGrade').checked || estadoManual(codigo, t) !== 'incompativel',
        );
    }

    function confirmarAcao(tituloTexto, texto, rotulo, aplicar, { focarConfirmar = false } = {}) {
        const dialog = el('dialog', 'grade-confirmacao');
        const titulo = el('h2', '', tituloTexto);
        titulo.id = 'tituloConfirmacaoGrade';
        dialog.setAttribute('aria-labelledby', titulo.id);
        dialog.append(titulo, el('p', '', texto));
        const btnCancelar = el('button', 'grade-botao', 'Cancelar');
        btnCancelar.type = 'button';
        btnCancelar.onclick = () => dialog.close();
        const confirmar = el('button', 'grade-botao grade-principal', rotulo);
        confirmar.type = 'button';
        confirmar.onclick = () => {
            aplicar();
            dialog.close();
        };
        const acoes = el('div', 'grade-acoes');
        acoes.append(btnCancelar, confirmar);
        dialog.append(acoes);
        const foco = document.activeElement;
        dialog.addEventListener('close', () => {
            dialog.remove();
            if (foco?.isConnected) foco.focus();
            else $('buscaGrade')?.focus();
        });
        dialog.addEventListener('click', (e) => {
            const r = dialog.getBoundingClientRect();
            if (
                e.target === dialog &&
                (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            )
                dialog.close();
        });
        document.body.append(dialog);
        dialog.showModal();
        (focarConfirmar ? confirmar : btnCancelar).focus();
    }

    function abrirRenomearPlano() {
        const p = atual();
        if (!p) return;
        fecharMenuPlano();
        const dialog = el('dialog', 'grade-confirmacao');
        const titulo = el('h2', '', 'Renomear grade');
        titulo.id = 'tituloRenomearGrade';
        dialog.setAttribute('aria-labelledby', titulo.id);
        const input = el('input', 'form-control');
        input.type = 'text';
        input.value = p.nome;
        input.maxLength = 200;
        input.setAttribute('aria-label', 'Novo nome da grade');
        const form = el('form');
        const btnCancelar = el('button', 'grade-botao', 'Cancelar');
        btnCancelar.type = 'button';
        btnCancelar.onclick = () => dialog.close();
        const salvar = el('button', 'grade-botao grade-principal', 'Salvar');
        salvar.type = 'submit';
        const acoes = el('div', 'grade-acoes');
        acoes.append(btnCancelar, salvar);
        form.append(input, acoes);
        form.onsubmit = (e) => {
            e.preventDefault();
            const nome = input.value.trim();
            if (!nome) return;
            alterar(
                (plano) => {
                    plano.nome = nome;
                },
                { preservarGeracoes: true },
            );
            dialog.close();
        };
        dialog.append(titulo, form);
        dialog.addEventListener('close', () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
        input.focus();
        input.select?.();
    }

    function salvarTurma(codigo, turma) {
        const conflitantes = turma
            ? atual().selecionadas.filter((s) => s.codigo !== codigo && turmasConflitam(turma, s.turma))
            : [];
        function aplicar() {
            abertas.add(codigo);
            alterar((p) => {
                p.selecionadas = p.selecionadas.filter(
                    (s) => s.codigo !== codigo && !conflitantes.some((c) => c.codigo === s.codigo),
                );
                if (turma) p.selecionadas.push({ codigo, nome: disciplinas.get(codigo).nome, turma: copiar(turma) });
            });
        }
        if (!conflitantes.length) {
            aplicar();
            return;
        }
        confirmarAcao(
            'Conflito de horário',
            `A turma ${turma.numero} de ${disciplinas.get(codigo)?.nome || codigo} conflita com ${conflitantes.map((c) => `${c.nome || disciplinas.get(c.codigo)?.nome || c.codigo} (turma ${c.turma.numero})`).join(', ')}. Substituir essas escolhas?`,
            'Confirmar substituição',
            aplicar,
        );
    }

    function alternarTurmaPermitida(pedido, turma, marcada) {
        const todas = disciplinas.get(pedido.codigo)?.turmas || [];
        const todosIds = todas.map((t) => GradeCalculos.idTurma(pedido.codigo, t));
        const idAlvo = GradeCalculos.idTurma(pedido.codigo, turma);
        let conjunto;
        if (selecaoLimpa.has(pedido.codigo)) {
            conjunto = new Set();
        } else if (pedido.permitidas == null) {
            conjunto = new Set(todosIds);
        } else {
            conjunto = new Set(resolverPermitidas(pedido.codigo, pedido.permitidas));
        }
        if (marcada) {
            conjunto.add(idAlvo);
            selecaoLimpa.delete(pedido.codigo);
        } else {
            conjunto.delete(idAlvo);
            if (!conjunto.size) {
                selecaoLimpa.add(pedido.codigo);
                if (pedido.ativa !== false) {
                    alterar(
                        (p) => {
                            p.disciplinas.find((d) => d.codigo === pedido.codigo).ativa = false;
                        },
                        { preservarLimpa: true },
                    );
                } else {
                    renderizarDisciplinas(atual());
                }
                return;
            }
        }
        const todasMarcadas = todosIds.length > 0 && todosIds.every((id) => conjunto.has(id));
        const proximoPermitidas = todasMarcadas ? null : [...conjunto];
        alterar((p) => {
            const alvo = p.disciplinas.find((d) => d.codigo === pedido.codigo);
            alvo.permitidas = proximoPermitidas;
            alvo.ativa = true;
        });
    }

    function celulasTurma(t, mostrarVagas) {
        const horario = formatarHorariosTurma(t);
        const local = t.local || 'Local a definir';
        const ocupacao = `${t.matriculados ?? '—'}/${t.vagas ?? '—'}`;
        const docente = el('td', 'grade-turma-docente');
        docente.append(el('span', 'grade-turma-professor', professores(t) || 'Docente não informado'));
        const contexto = el('div', 'grade-turma-contexto');
        contexto.append(el('span', 'grade-turma-horario', horario));
        if (mostrarVagas) contexto.append(el('span', 'grade-turma-ocupacao', `${ocupacao} matriculados`));
        contexto.append(el('span', 'grade-turma-local', local));
        docente.append(contexto);
        const celulas = [
            el('td', 'grade-turma-numero', t.numero),
            docente,
            el('td', 'grade-turma-coluna', horario),
            el('td', 'grade-turma-coluna', local),
        ];
        if (mostrarVagas) celulas.push(el('td', 'grade-vagas grade-turma-coluna', ocupacao));
        return celulas;
    }

    function corpoTurmas(pedido, salva, corpo) {
        const planoId = atual().id;
        const todas = disciplinas.get(pedido.codigo)?.turmas || [];
        const turmasBase = visiveis(pedido.codigo);
        const idSalvaAtual = salva ? idTurmaAtual(pedido.codigo, salva.turma) : '';
        if (
            modo === 'manual' &&
            salva &&
            !turmasBase.some((t) => GradeCalculos.idTurma(pedido.codigo, t) === idSalvaAtual)
        ) {
            turmasBase.unshift(salva.turma);
        }
        const mostrarVagas =
            !turmasBase.length ||
            !turmasBase.every((t) => t.matriculados === 0 && Number.isFinite(t.vagas) && t.vagas > 0);
        const scroll = el('div', 'grade-turmas-scroll');
        const tabela = el('table', 'grade-turmas-tabela');
        const legenda = el('caption', 'visually-hidden', `Turmas de ${pedido.codigo}`);
        const head = el('thead');
        const trHead = el('tr');
        const rotuloAcao = modo === 'manual' ? 'Escolher' : 'Permitir';
        for (const texto of [
            'Turma',
            'Professor(a)',
            'Horário',
            'Local',
            ...(mostrarVagas ? ['Vagas'] : []),
            rotuloAcao,
        ]) {
            const th = el('th', '', texto === rotuloAcao ? '' : texto);
            th.scope = 'col';
            if (texto === rotuloAcao) th.append(el('span', 'visually-hidden', texto));
            if (texto === 'Vagas') th.title = 'Matriculados / total de vagas';
            trHead.append(th);
        }
        head.append(trHead);
        const tbody = el('tbody');
        const vazioMsg = el('p', 'grade-muted grade-aviso-card', 'Nenhuma turma com estes filtros.');
        const idsPermitidos =
            pedido.permitidas == null ? null : new Set(resolverPermitidas(pedido.codigo, pedido.permitidas));
        let filtro = obterFiltroTurma(planoId, pedido.codigo);

        function preencherLinhas() {
            const termo = normalizar(filtro.trim());
            const filtradas = termo
                ? turmasBase.filter((t) =>
                      normalizar([t.numero, professores(t), ...(t.horarios || []), t.local || ''].join(' ')).includes(
                          termo,
                      ),
                  )
                : turmasBase;
            tbody.replaceChildren();
            for (const t of filtradas) {
                const id = GradeCalculos.idTurma(pedido.codigo, t);
                const escolhida = !!salva && idSalvaAtual === id;
                const linha = el('tr', modo === 'manual' && escolhida ? 'grade-turma-escolhida' : 'grade-candidata');
                const acao = el('td', 'grade-turma-acao');
                if (modo === 'manual') {
                    const botao = el(
                        'button',
                        `grade-botao grade-selecionar-turma${escolhida ? ' grade-retirar-turma' : ''}`,
                        escolhida ? '−' : '+',
                    );
                    botao.type = 'button';
                    botao.id = `turmaManual-${pedido.codigo}-${turmasBase.indexOf(t)}`;
                    botao.setAttribute('aria-pressed', String(escolhida));
                    botao.setAttribute(
                        'aria-label',
                        `${escolhida ? 'Retirar' : 'Adicionar'} turma ${t.numero} de ${pedido.codigo}`,
                    );
                    botao.onclick = () => {
                        salvarTurma(pedido.codigo, escolhida ? null : t);
                        $(`toggleMateriaGrade-${pedido.codigo}`)?.focus({ preventScroll: true });
                    };
                    acao.append(botao);
                } else {
                    const label = el('label', 'grade-check-turma');
                    const check = el('input');
                    check.type = 'checkbox';
                    check.id = `candidataGrade-${pedido.codigo}-${todas.indexOf(t)}`;
                    check.checked =
                        !selecaoLimpa.has(pedido.codigo) && (idsPermitidos === null || idsPermitidos.has(id));
                    check.setAttribute('aria-label', `Permitir turma ${t.numero} de ${pedido.codigo}`);
                    check.onchange = () => alternarTurmaPermitida(pedido, t, check.checked);
                    label.append(check);
                    acao.append(label);
                }
                linha.append(...celulasTurma(t, mostrarVagas), acao);
                tbody.append(linha);
            }
            vazioMsg.hidden = filtradas.length > 0;
        }

        const mostrarFiltro = turmasBase.length > 8 || filtro.trim().length > 0;
        const precisaFerramentas = mostrarFiltro || modo === 'gerador';
        if (precisaFerramentas) {
            const ferramentas = el('div', 'grade-turmas-ferramentas');
            if (mostrarFiltro) {
                const filtroInput = el('input', 'form-control grade-turmas-busca');
                filtroInput.id = `filtroCardGrade-${pedido.codigo}`;
                filtroInput.type = 'search';
                filtroInput.placeholder = 'Filtrar professor ou horário…';
                filtroInput.value = filtro;
                filtroInput.setAttribute('aria-label', `Filtrar turmas de ${pedido.codigo}`);
                filtroInput.oninput = () => {
                    filtro = filtroInput.value;
                    definirFiltroTurma(planoId, pedido.codigo, filtro);
                    preencherLinhas();
                };
                ferramentas.append(filtroInput);
            }
            if (modo === 'gerador') {
                const links = el('div', 'grade-turmas-links');
                if (salva && todas.some((t) => GradeCalculos.idTurma(pedido.codigo, t) === idSalvaAtual)) {
                    const btnFixar = el('button', 'grade-link-acao', `Só a escolhida (T.${salva.turma.numero})`);
                    btnFixar.type = 'button';
                    btnFixar.id = `fixarEscolhidaGrade-${pedido.codigo}`;
                    btnFixar.onclick = () => {
                        selecaoLimpa.delete(pedido.codigo);
                        const idSalva = idSalvaAtual;
                        alterar((p) => {
                            const alvo = p.disciplinas.find((d) => d.codigo === pedido.codigo);
                            alvo.permitidas = [idSalva];
                            alvo.ativa = true;
                        });
                    };
                    links.append(btnFixar);
                }
                const btnTodas = el('button', 'grade-link-acao grade-todas', 'Permitir todas');
                btnTodas.type = 'button';
                btnTodas.id = `todasGrade-${pedido.codigo}`;
                btnTodas.onclick = () => {
                    selecaoLimpa.delete(pedido.codigo);
                    alterar((p) => {
                        const alvo = p.disciplinas.find((d) => d.codigo === pedido.codigo);
                        alvo.permitidas = null;
                        alvo.ativa = true;
                    });
                };
                const btnLimpar = el('button', 'grade-link-acao', 'Desmarcar todas');
                btnLimpar.type = 'button';
                btnLimpar.id = `limparTurmasGrade-${pedido.codigo}`;
                btnLimpar.onclick = () => {
                    selecaoLimpa.add(pedido.codigo);
                    if (pedido.ativa !== false) {
                        alterar(
                            (p) => {
                                p.disciplinas.find((d) => d.codigo === pedido.codigo).ativa = false;
                            },
                            { preservarLimpa: true },
                        );
                    } else {
                        renderizarDisciplinas(atual());
                    }
                };
                links.append(btnTodas, btnLimpar);
                ferramentas.append(links);
            }
            corpo.append(ferramentas);
        }

        if (modo === 'gerador' && selecaoLimpa.has(pedido.codigo)) {
            corpo.append(
                el(
                    'p',
                    'grade-muted grade-aviso-card',
                    'Nenhuma turma marcada — disciplina desativada no gerador. Marque uma turma para reativá-la.',
                ),
            );
        }

        preencherLinhas();
        tabela.append(legenda, head, tbody);
        scroll.append(tabela);
        corpo.append(scroll, vazioMsg);
    }

    function renderizarDisciplinas(p) {
        const focoId = document.activeElement?.closest?.('.grade-materia') ? document.activeElement.id : '';
        const lista = $('disciplinasGrade');
        lista.replaceChildren();
        $('planoVazioGrade').hidden = !!p.disciplinas.length;
        let exibidas = 0;

        p.disciplinas.forEach((pedido, indice) => {
            const d = disciplinas.get(pedido.codigo);
            const salva = p.selecionadas.find((s) => s.codigo === pedido.codigo);
            const disponiveis = visiveis(pedido.codigo);
            const ocultaPorExtra =
                $('ocultarExtrasGrade').checked && !pedido.obrigatoria && (modo === 'gerador' || !salva);
            const filtroEncaixeAtivo = modo === 'manual' && $('encaixeGrade').checked;
            const ocultaPorFiltro =
                !disponiveis.length &&
                (filtroEncaixeAtivo || $('somenteVagasGrade').checked) &&
                !salva &&
                !abertas.has(pedido.codigo) &&
                (modo === 'manual' || pedido.ativa === false);
            if (ocultaPorExtra || ocultaPorFiltro) return;
            exibidas++;

            const aberta = abertas.has(pedido.codigo);
            const artigo = el(
                'article',
                `grade-materia${salva ? ' grade-materia-selecionada' : ''}${modo === 'gerador' && pedido.ativa === false ? ' grade-materia-inativa' : ''}`,
            );
            artigo.dataset.codigo = pedido.codigo;
            artigo.style.setProperty('--grade-cor', corDisciplina(p, pedido.codigo));

            const cabecalho = el('div', 'grade-materia-cabecalho');
            if (modo === 'gerador') {
                const usarRotulo = el('label', 'grade-usar');
                usarRotulo.title = 'Incluir disciplina no gerador';
                const usar = el('input');
                usar.id = `usarGrade${indice}`;
                usar.type = 'checkbox';
                usar.checked = pedido.ativa !== false;
                usar.setAttribute('aria-label', `Incluir ${d?.nome || pedido.codigo} nas combinações`);
                usar.onchange = () => {
                    if (usar.checked) selecaoLimpa.delete(pedido.codigo);
                    alterar((plano) => {
                        plano.disciplinas.find((x) => x.codigo === pedido.codigo).ativa = usar.checked;
                    });
                };
                usarRotulo.append(usar);
                cabecalho.append(usarRotulo);
            }

            const corpoId = `corpoMateriaGrade-${pedido.codigo}`;
            const toggle = el('button', 'grade-materia-toggle');
            toggle.type = 'button';
            toggle.id = `toggleMateriaGrade-${pedido.codigo}`;
            toggle.setAttribute('aria-expanded', String(aberta));
            toggle.setAttribute('aria-controls', corpoId);
            const linhaTitulo = el('span', 'grade-disciplina-linha');
            const horasTexto = horasCurta(pedido.codigo);
            linhaTitulo.append(
                el('span', 'grade-codigo', pedido.codigo),
                el('h3', '', d?.nome || salva?.nome || pedido.codigo),
                ...(horasTexto ? [el('span', 'grade-horas', `– ${horasTexto}`)] : []),
            );
            let textoSubtitulo;
            let subtituloOk = false;
            if (modo === 'manual') {
                if (salva) {
                    textoSubtitulo = `✓ Turma ${salva.turma.numero} · ${formatarHorariosTurma(salva.turma, { vazio: 'Sem horário' })} · ${professores(salva.turma) || 'Docente não informado'}`;
                    subtituloOk = true;
                } else {
                    textoSubtitulo = `${disponiveis.length} ${disponiveis.length === 1 ? 'turma disponível' : 'turmas disponíveis'}`;
                }
            } else {
                const total = d?.turmas.length || 0;
                const elegiveisAtuais = elegiveis(pedido.codigo).length;
                textoSubtitulo =
                    pedido.ativa === false || selecaoLimpa.has(pedido.codigo)
                        ? 'Fora'
                        : `${elegiveisAtuais}/${total} ${total === 1 ? 'turma' : 'turmas'}`;
            }
            toggle.append(
                linhaTitulo,
                el(
                    'span',
                    `grade-materia-subtitulo${subtituloOk ? ' grade-materia-subtitulo-ok' : ''}`,
                    textoSubtitulo,
                ),
            );
            toggle.onclick = () => {
                if (abertas.has(pedido.codigo)) abertas.delete(pedido.codigo);
                else abertas.add(pedido.codigo);
                renderizarDisciplinas(atual());
                $(toggle.id)?.focus({ preventScroll: true });
            };

            const acoes = el('div', 'grade-materia-acoes');
            const rotuloPrioridade = pedido.obrigatoria ? 'Obrigatória' : 'Extra';
            const prioridade = el(
                'button',
                `grade-botao grade-prioridade${pedido.obrigatoria ? ' grade-prioridade-obrigatoria' : ''}`,
                rotuloPrioridade,
            );
            prioridade.id = `obrigatoriaGrade${indice}`;
            prioridade.type = 'button';
            prioridade.setAttribute(
                'aria-label',
                `${rotuloPrioridade} — alternar prioridade de ${d?.nome || pedido.codigo}`,
            );
            prioridade.title = 'Alternar obrigatória/extra';
            prioridade.onclick = () =>
                alterar((plano) => {
                    plano.disciplinas.find((x) => x.codigo === pedido.codigo).obrigatoria = !pedido.obrigatoria;
                });

            const seta = el('button', 'grade-botao grade-escolher grade-seta');
            seta.id = `escolherGrade-${pedido.codigo}`;
            seta.type = 'button';
            seta.setAttribute('aria-controls', corpoId);
            seta.setAttribute('aria-expanded', String(aberta));
            seta.setAttribute('aria-label', `${aberta ? 'Recolher' : 'Ver'} turmas de ${d?.nome || pedido.codigo}`);
            seta.onclick = toggle.onclick;

            const remover = el('button', 'grade-botao grade-remover-disciplina', '×');
            remover.id = `removerGrade-${pedido.codigo}`;
            remover.type = 'button';
            remover.title = 'Remover disciplina';
            remover.setAttribute('aria-label', `Remover ${d?.nome || pedido.codigo} do plano`);
            remover.onclick = () =>
                confirmarAcao(
                    'Remover disciplina?',
                    `Remover ${d?.nome || salva?.nome || pedido.codigo} e suas escolhas deste plano?`,
                    'Remover disciplina',
                    () => {
                        abertas.delete(pedido.codigo);
                        selecaoLimpa.delete(pedido.codigo);
                        alterar((plano) => {
                            plano.disciplinas = plano.disciplinas.filter((x) => x.codigo !== pedido.codigo);
                            plano.selecionadas = plano.selecionadas.filter((x) => x.codigo !== pedido.codigo);
                        });
                        mensagem(`${pedido.codigo} removida. Use Desfazer para restaurar.`);
                        $('buscaGrade').focus();
                        buscar();
                    },
                    { focarConfirmar: true },
                );

            acoes.append(prioridade, seta, remover);
            cabecalho.append(toggle, acoes);
            artigo.append(cabecalho);

            if (modo === 'gerador' && pedido.ativa !== false && !disponiveis.length && $('somenteVagasGrade').checked) {
                artigo.append(
                    el(
                        'p',
                        'grade-muted grade-aviso-card grade-aviso-filtros',
                        'Nenhuma turma disponível com os filtros atuais.',
                    ),
                );
            } else if (
                modo === 'gerador' &&
                pedido.ativa !== false &&
                pedido.permitidas &&
                !elegiveis(pedido.codigo).length
            ) {
                artigo.append(
                    el(
                        'p',
                        'grade-conflito grade-aviso-card grade-aviso-filtros',
                        'Nenhuma turma permitida está elegível na oferta atual.',
                    ),
                );
            }

            const corpo = el('div', 'grade-materia-corpo');
            corpo.id = corpoId;
            corpo.hidden = !aberta;
            if (aberta) {
                if (!d) corpo.append(el('p', 'grade-muted', 'Disciplina ausente da oferta deste semestre.'));
                else corpoTurmas(pedido, salva, corpo);
            }
            artigo.append(corpo);
            lista.append(artigo);
        });

        if (p.disciplinas.length && !exibidas) {
            lista.append(
                el(
                    'p',
                    'grade-vazio',
                    `Nenhuma das ${p.disciplinas.length} disciplina(s) aparece com os filtros atuais. Desmarque os filtros acima para vê-las.`,
                ),
            );
        }

        if (focoId && $(focoId) && document.activeElement?.id !== focoId) $(focoId).focus({ preventScroll: true });
    }

    function selecionadasAtuais(p) {
        if (emPrevia && geracoes[geracaoAtiva]) {
            const mapa = escolhasGeracao[geracaoAtiva];
            return geracoes[geracaoAtiva].map((s) => ({
                codigo: s.codigo,
                nome: disciplinas.get(s.codigo)?.nome || s.codigo,
                turma: mapa.get(s.codigo) || s.turmas[0],
            }));
        }
        return p.selecionadas;
    }

    function combinacaoIgualSalva(p, indice) {
        const comb = geracoes[indice];
        const mapa = escolhasGeracao[indice];
        if (!comb || !mapa || comb.length !== p.selecionadas.length) return false;
        return comb.every((s) => {
            const salva = p.selecionadas.find((x) => x.codigo === s.codigo);
            const escolhida = mapa.get(s.codigo) || s.turmas[0];
            return salva && idTurmaAtual(s.codigo, salva.turma) === GradeCalculos.idTurma(s.codigo, escolhida);
        });
    }

    function aplicarCombinacaoAtiva() {
        const comb = geracoes[geracaoAtiva];
        const mapa = escolhasGeracao[geracaoAtiva];
        if (!comb || !mapa) return;
        emPrevia = false;
        alterar(
            (plano) => {
                plano.selecionadas = comb.map((s) => ({
                    codigo: s.codigo,
                    turma: copiar(mapa.get(s.codigo) || s.turmas[0]),
                    nome: disciplinas.get(s.codigo)?.nome || s.codigo,
                }));
            },
            { preservarGeracoes: true },
        );
        renderizarExplorador();
        mensagem(`Opção ${geracaoAtiva + 1} aplicada à sua grade.`);
    }

    function renderizarExplorador() {
        const container = $('combinacoesGrade');
        container.replaceChildren();
        const p = atual();
        if (!geracoes.length || !p) return;

        const comb = geracoes[geracaoAtiva];
        const mapa = escolhasGeracao[geracaoAtiva];
        const pedidos = pedidosGerador();
        const incluidos = new Set(comb.map((s) => s.codigo));
        const obrigatoriasFora = pedidos.filter((d) => d.obrigatoria && !incluidos.has(d.codigo));
        const extrasIncluidas = pedidos.filter((d) => !d.obrigatoria && incluidos.has(d.codigo));
        const metricas = GradeCalculos.avaliarGrade(
            comb.map((s) => ({ codigo: s.codigo, turmas: [mapa.get(s.codigo) || s.turmas[0]] })),
        );
        const jaAplicada = combinacaoIgualSalva(p, geracaoAtiva);

        const card = el('div', 'grade-explorador');
        const topo = el('div', 'grade-explorador-topo');
        const nav = el('div', 'grade-explorador-nav');
        const anterior = el('button', 'grade-botao', '←');
        anterior.type = 'button';
        anterior.id = 'anteriorCombinacaoGrade';
        anterior.setAttribute('aria-label', 'Opção anterior');
        anterior.disabled = geracoes.length <= 1;
        anterior.onclick = () => {
            geracaoAtiva = (geracaoAtiva - 1 + geracoes.length) % geracoes.length;
            emPrevia = !combinacaoIgualSalva(atual(), geracaoAtiva);
            renderizarExplorador();
            renderizarSemana(atual());
        };
        const contador = el('span', 'grade-explorador-contador', `Opção ${geracaoAtiva + 1} de ${geracoes.length}`);
        const proxima = el('button', 'grade-botao', '→');
        proxima.type = 'button';
        proxima.id = 'proximaCombinacaoGrade';
        proxima.setAttribute('aria-label', 'Próxima opção');
        proxima.disabled = geracoes.length <= 1;
        proxima.onclick = () => {
            geracaoAtiva = (geracaoAtiva + 1) % geracoes.length;
            emPrevia = !combinacaoIgualSalva(atual(), geracaoAtiva);
            renderizarExplorador();
            renderizarSemana(atual());
        };
        nav.append(anterior, contador, proxima);

        const usar = el('button', 'grade-botao grade-principal', jaAplicada ? 'Aplicada' : 'Usar esta grade');
        usar.type = 'button';
        usar.id = 'usarCombinacaoGrade';
        usar.disabled = jaAplicada;
        usar.onclick = aplicarCombinacaoAtiva;
        topo.append(nav, usar);
        card.append(topo);

        const formatarDisciplinas = (itens) => {
            const nomes = itens.map((d) => disciplinas.get(d.codigo)?.nome || d.codigo);
            const distintos = nomes.map((nome, i) =>
                nomes.indexOf(nome) === nomes.lastIndexOf(nome) ? nome : `${nome} (${itens[i].codigo})`,
            );
            return new Intl.ListFormat('pt-BR').format(distintos);
        };

        if (pedidos.length > incluidos.size && (obrigatoriasFora.length || extrasIncluidas.length)) {
            const avisoParcial = el('div', 'grade-explorador-parcial');
            avisoParcial.append(el('strong', 'grade-explorador-parcial-titulo', 'Grade parcial'));
            if (extrasIncluidas.length) {
                const rotulo = extrasIncluidas.length === 1 ? 'Extra incluída' : 'Extras incluídas';
                avisoParcial.append(
                    el(
                        'p',
                        'grade-explorador-parcial-texto grade-explorador-extras',
                        `${rotulo}: ${formatarDisciplinas(extrasIncluidas)}.`,
                    ),
                );
            }
            if (obrigatoriasFora.length) {
                const rotulo = obrigatoriasFora.length === 1 ? 'Obrigatória de fora' : 'Obrigatórias de fora';
                avisoParcial.append(
                    el(
                        'p',
                        'grade-explorador-parcial-texto grade-conflito',
                        `${rotulo}: ${formatarDisciplinas(obrigatoriasFora)}.`,
                    ),
                );
            }
            card.append(avisoParcial);
        }

        const cargasComb = comb.map((s) => componentes[s.codigo]?.cargaHoraria);
        const textoHorasComb =
            cargasComb.length && cargasComb.every(Number.isFinite)
                ? ` · ${AppUnB.numero(cargasComb.reduce((a, b) => a + b, 0))} h`
                : '';
        const resumoMetricas = `${comb.length} matéria(s)${textoHorasComb} · ${metricas.dias} ${metricas.dias === 1 ? 'dia' : 'dias'} · ${metricas.janelas} ${metricas.janelas === 1 ? 'janela' : 'janelas'}`;
        card.append(el('p', 'grade-explorador-metricas', resumoMetricas));

        const listaItens = el('div', 'grade-explorador-lista');
        comb.forEach((s, indice) => {
            const item = el('div', 'grade-explorador-item');
            const escolhida = mapa.get(s.codigo) || s.turmas[0];
            const cab = el('div', 'grade-explorador-item-cabecalho');
            const badge = el('span', 'grade-codigo', s.codigo);
            badge.style.setProperty('--grade-cor', corDisciplina(p, s.codigo));
            cab.append(badge, el('strong', '', disciplinas.get(s.codigo)?.nome || s.codigo));
            item.append(cab);

            if (s.turmas.length === 1) {
                item.append(
                    el(
                        'span',
                        'grade-muted',
                        `Turma ${escolhida.numero} · ${professores(escolhida) || 'Docente não informado'} · ${formatarHorariosTurma(escolhida, { vazio: '' })}`,
                    ),
                );
            } else {
                const rotulo = el('label', 'grade-muted', `${s.turmas.length} turmas neste horário`);
                const select = el('select', 'form-select');
                select.id = `alternativaGrade-${indice}`;
                rotulo.htmlFor = select.id;
                s.turmas.forEach((t, n) => {
                    const op = el(
                        'option',
                        '',
                        `Turma ${t.numero} · ${professores(t)} · ${formatarHorariosTurma(t, { vazio: '' })}`,
                    );
                    op.value = String(n);
                    select.append(op);
                });
                const idxAtual = Math.max(0, s.turmas.indexOf(escolhida));
                select.value = String(idxAtual);
                select.onchange = () => {
                    mapa.set(s.codigo, s.turmas[Number(select.value)]);
                    emPrevia = !combinacaoIgualSalva(atual(), geracaoAtiva);
                    renderizarExplorador();
                    renderizarSemana(atual());
                };
                item.append(rotulo, select);
            }
            listaItens.append(item);
        });
        card.append(listaItens);

        if (jaAplicada) {
            const rodape = el('div', 'grade-explorador-rodape');
            rodape.append(el('span', 'grade-aplicada-selo', '✓ Esta combinação está salva na sua grade'));
            card.append(rodape);
        }
        container.append(card);
    }

    function conflitos(itens, limiteHoras = null) {
        const conflitantes = new Set();
        const avisos = [];
        if (limiteHoras != null && itens.length) {
            if (componentesEstado === 'erro') {
                avisos.push({
                    classe: 'grade-aviso-limite',
                    texto: `Não foi possível carregar as cargas horárias para verificar o limite de ${AppUnB.numero(limiteHoras)} h.`,
                });
            } else {
                const cargas = itens.map((s) => componentes[s.codigo]?.cargaHoraria);
                const conhecidas = cargas.filter(Number.isFinite);
                const totalConhecido = conhecidas.reduce((a, b) => a + b, 0);
                const faltantes = itens.length - conhecidas.length;
                if (totalConhecido > limiteHoras + 1e-9) {
                    avisos.push({
                        classe: 'grade-aviso-limite',
                        texto: `Limite excedido: ${AppUnB.numero(totalConhecido)} h de ${AppUnB.numero(limiteHoras)} h (+${AppUnB.numero(totalConhecido - limiteHoras)} h).`,
                    });
                } else if (faltantes > 0 && componentesEstado === 'ok') {
                    avisos.push({
                        classe: 'grade-aviso-datas',
                        texto: `Limite de ${AppUnB.numero(limiteHoras)} h: ${faltantes} ${faltantes === 1 ? 'disciplina está' : 'disciplinas estão'} sem carga horária informada.`,
                    });
                }
            }
        }
        itens.forEach((a, i) => {
            const info = GradeCalculos.horariosTurma(a.turma);
            if (!info.valido) {
                avisos.push({
                    classe: 'grade-conflito',
                    texto: `${a.nome || a.codigo}: horário não informado ou incompleto. Não é possível garantir a compatibilidade.`,
                });
            } else if (info.variavel) {
                const datasParciais = [
                    ...new Set(
                        info.blocos
                            .filter((b) => b.parcial)
                            .map((b) => formatarIntervalos(b.periodos))
                            .filter(Boolean),
                    ),
                ].join('; ');
                avisos.push({
                    classe: 'grade-aviso-datas',
                    texto: `${a.nome || a.codigo} (T.${a.turma.numero}): alguns horários ocorrem só em datas específicas${datasParciais ? ` (${datasParciais})` : ''} e aparecem tracejados na grade.`,
                });
            }
            for (const b of itens.slice(i + 1)) {
                if (turmasConflitam(a.turma, b.turma)) {
                    conflitantes.add(a.codigo);
                    conflitantes.add(b.codigo);
                    avisos.push({
                        classe: 'grade-conflito',
                        texto: `Conflito: ${a.nome || a.codigo} e ${b.nome || b.codigo} ocupam o mesmo horário.`,
                    });
                }
            }
        });
        $('conflitosGrade').replaceChildren(...avisos.map((aviso) => el('p', aviso.classe, aviso.texto)));
        return conflitantes;
    }

    function eventos(p, itens) {
        const resultado = [];
        for (const s of itens) {
            const blocos = GradeCalculos.horariosTurma(s.turma).blocos;
            for (const b of blocos) {
                const linha = indicePorPeriodo.get(b.periodo) ?? -1;
                const rotuloDatas = formatarIntervalos(b.periodos, true);
                const rotuloDatasCompletas = formatarIntervalos(b.periodos, false);
                const chaveDatas = `${b.parcial ? '1' : '0'}:${rotuloDatasCompletas}`;
                const anterior = resultado.at(-1);
                if (
                    anterior &&
                    anterior.codigo === s.codigo &&
                    anterior.dia === b.dia &&
                    anterior.ultimaLinha + 1 === linha &&
                    anterior.chaveDatas === chaveDatas
                ) {
                    anterior.ultimaLinha = linha;
                    anterior.fim = b.fim;
                } else
                    resultado.push({
                        ...s,
                        dia: b.dia,
                        primeiraLinha: linha,
                        ultimaLinha: linha,
                        inicio: b.inicio,
                        fim: b.fim,
                        parcial: b.parcial,
                        rotuloDatas,
                        rotuloDatasCompletas,
                        chaveDatas,
                        cor: corDisciplina(p, s.codigo),
                    });
            }
        }
        return resultado;
    }

    function periodosDaGrade(itens) {
        const usados = new Set(itens.flatMap((s) => GradeCalculos.horariosTurma(s.turma).blocos.map((b) => b.periodo)));
        return GradeCalculos.periodos.filter(
            (per) => (!per.periodo.startsWith('N') && per.periodo !== 'T6') || usados.has(per.periodo),
        );
    }

    function alocarFaixas(listaDia) {
        const ordenados = [...listaDia].sort(
            (a, b) => a.primeiraLinha - b.primeiraLinha || a.ultimaLinha - b.ultimaLinha,
        );
        const grupos = [];
        for (const ev of ordenados) {
            const ultimoGrupo = grupos.at(-1);
            if (ultimoGrupo && ev.primeiraLinha <= ultimoGrupo.maxFim) {
                ultimoGrupo.itens.push(ev);
                ultimoGrupo.maxFim = Math.max(ultimoGrupo.maxFim, ev.ultimaLinha);
            } else {
                grupos.push({ itens: [ev], maxFim: ev.ultimaLinha });
            }
        }
        const posicionados = [];
        for (const grupo of grupos) {
            const finsFaixa = [];
            const alocados = grupo.itens.map((ev) => {
                let faixa = finsFaixa.findIndex((fim) => fim < ev.primeiraLinha);
                if (faixa === -1) {
                    faixa = finsFaixa.length;
                    finsFaixa.push(ev.ultimaLinha);
                } else {
                    finsFaixa[faixa] = ev.ultimaLinha;
                }
                return { ev, faixa };
            });
            const totalFaixas = Math.max(1, finsFaixa.length);
            for (const item of alocados) posicionados.push({ ...item, totalFaixas });
        }
        return posicionados;
    }

    function desenharSemana(p, itens, conflitantes) {
        const quadro = $('semanaGrade');
        const fragmento = document.createDocumentFragment();
        const todos = eventos(p, itens);
        const temSabado = todos.some((e) => e.dia === 7);
        const opcaoSabado = $('diaGrade')?.querySelector('option[value="7"]');
        if (opcaoSabado) opcaoSabado.hidden = !temSabado && $('diaGrade').value !== '7';
        const dia = Number($('diaGrade').value);
        const visiveisDias = dia ? [dia] : temSabado ? dias : dias.filter((d) => d !== 7);
        const colunaDia = new Map(visiveisDias.map((d, i) => [d, i + 2]));
        quadro.classList.toggle('grade-dia', !!dia);
        quadro.classList.toggle('grade-sem-sabado', !dia && !temSabado);
        visiveisDias.forEach((d, indice) => {
            const titulo = el('div', 'grade-dia-titulo grade-celula', nomesDias[d]);
            titulo.style.gridColumn = indice + 2;
            titulo.style.gridRow = 1;
            fragmento.append(titulo);
        });
        const periodosVisiveis = periodosDaGrade(itens);
        const linhaPeriodo = new Map(periodosVisiveis.map((per, i) => [per, i]));
        const alturaLinha = dia ? 'var(--grade-linha-dia, 58px)' : 'var(--grade-linha, 36px)';
        quadro.style.gridTemplateRows = `32px repeat(${periodosVisiveis.length}, ${alturaLinha})`;
        periodosVisiveis.forEach((per, i) => {
            const rotulo = el('div', 'grade-hora grade-celula');
            rotulo.append(el('span', '', hora(per.inicio)), el('span', '', per.periodo));
            rotulo.style.gridRow = i + 2;
            rotulo.style.gridColumn = 1;
            fragmento.append(rotulo);
            visiveisDias.forEach((_, coluna) => {
                const celula = el('div', 'grade-celula');
                celula.style.gridRow = i + 2;
                celula.style.gridColumn = coluna + 2;
                fragmento.append(celula);
            });
        });
        for (const d of visiveisDias) {
            const posicionados = alocarFaixas(todos.filter((e) => e.dia === d));
            for (const { ev: evento, faixa, totalFaixas } of posicionados) {
                const nomeProfessor = professores(evento.turma) || 'Docente não informado';
                const bloco = el(
                    'div',
                    `grade-evento${evento.parcial ? ' grade-evento-parcial' : ''}${conflitantes.has(evento.codigo) ? ' grade-evento-conflito' : ''}${emPrevia ? ' grade-evento-previa' : ''}`,
                );
                bloco.style.gridColumn = colunaDia.get(evento.dia);
                bloco.style.gridRow = `${linhaPeriodo.get(GradeCalculos.periodos[evento.primeiraLinha]) + 2} / ${linhaPeriodo.get(GradeCalculos.periodos[evento.ultimaLinha]) + 3}`;
                if (totalFaixas > 1) {
                    bloco.style.width = `calc(${100 / totalFaixas}% - 3px)`;
                    bloco.style.marginLeft = `calc(${(faixa * 100) / totalFaixas}% + 1.5px)`;
                    bloco.style.justifySelf = 'start';
                }
                bloco.style.setProperty('--grade-evento-cor', evento.cor);
                const intervaloTooltip = evento.rotuloDatasCompletas
                    ? `\n${evento.parcial ? 'Somente ' : ''}${evento.rotuloDatasCompletas}`
                    : '';
                bloco.title = `${evento.nome} · Turma ${evento.turma.numero}\n${nomeProfessor}${intervaloTooltip}`;
                if (dia) {
                    bloco.append(
                        el('strong', '', `${evento.codigo} — ${evento.nome}`),
                        el('span', 'grade-evento-detalhe', `Turma ${evento.turma.numero} · ${nomeProfessor}`),
                        el('span', 'grade-evento-detalhe', evento.turma.local || 'Local a definir'),
                    );
                    if (evento.rotuloDatasCompletas) {
                        bloco.append(
                            el(
                                'span',
                                'grade-evento-datas',
                                evento.parcial ? `Somente ${evento.rotuloDatasCompletas}` : evento.rotuloDatasCompletas,
                            ),
                        );
                    }
                } else {
                    const profCurto = primeirosNomesProfessores(evento.turma);
                    const linhas = evento.ultimaLinha - evento.primeiraLinha + 1;
                    if (linhas >= 2) {
                        const abrev = abreviarMateria(evento.nome, evento.codigo);
                        bloco.append(
                            el('strong', '', evento.codigo),
                            el('span', 'grade-evento-turma', `T.${evento.turma.numero}`),
                        );
                        if (evento.rotuloDatas) {
                            bloco.append(el('span', 'grade-evento-datas', evento.rotuloDatas));
                        } else if (profCurto) {
                            bloco.append(el('span', 'grade-evento-prof', profCurto));
                        }
                        if (abrev) {
                            const sigla = el('span', 'grade-evento-abrev', abrev);
                            sigla.setAttribute('aria-hidden', 'true');
                            bloco.append(sigla, el('span', 'visually-hidden', evento.nome));
                        }
                    } else {
                        bloco.append(
                            el('strong', '', evento.codigo),
                            el(
                                'span',
                                evento.rotuloDatas ? 'grade-evento-datas' : 'grade-evento-turma',
                                evento.rotuloDatas
                                    ? evento.rotuloDatas
                                    : profCurto
                                      ? `T.${evento.turma.numero} · ${profCurto}`
                                      : `T.${evento.turma.numero}`,
                            ),
                        );
                    }
                }
                fragmento.append(bloco);
            }
        }
        quadro.replaceChildren(fragmento);
    }

    function renderizarSemana(p) {
        const itens = selecionadasAtuais(p);
        const mostrarPrevia = emPrevia && !!geracoes[geracaoAtiva];
        $('previaBannerGrade').hidden = !mostrarPrevia;
        if (mostrarPrevia) {
            $('previaTextoGrade').textContent = `Prévia: Opção ${geracaoAtiva + 1} de ${geracoes.length}`;
        }
        $('resumoGrade').textContent = `${itens.length} disciplina(s)`;
        const limiteHoras = p.limiteHoras ?? null;
        const horas = itens.map((s) => componentes[s.codigo]?.cargaHoraria);
        if (horas.length && horas.every(Number.isFinite)) {
            const total = horas.reduce((a, b) => a + b, 0);
            $('resumoGrade').textContent +=
                limiteHoras != null
                    ? ` · ${AppUnB.numero(total)} / ${AppUnB.numero(limiteHoras)} h`
                    : ` · ${AppUnB.numero(total)} h`;
        }
        const temItens = itens.length > 0;
        const secao = $('semanaMontadaGrade');
        secao.hidden = !temItens && !telaLarga.matches;
        $('semanaVaziaGrade').hidden = temItens;
        $('rolagemGrade').hidden = !temItens;
        $('exportarGradePng').disabled = !temItens;
        if ($('atalhosMoveisGrade')) $('atalhosMoveisGrade').hidden = !temItens;
        if ($('totalSemanaGrade')) $('totalSemanaGrade').textContent = String(itens.length);
        if (temItens) desenharSemana(p, itens, conflitos(itens, limiteHoras));
        else {
            $('conflitosGrade').replaceChildren();
            $('semanaGrade').replaceChildren();
        }
    }

    function renderizar() {
        const foco = document.activeElement?.id;
        opcoesPlanos();
        const p = atual();
        $('desfazerGrade').disabled = !historico.passado.length;
        $('refazerGrade').disabled = !historico.futuro.length;
        $('excluirPlanoGrade').disabled = !p;
        if ($('renomearPlanoGrade')) $('renomearPlanoGrade').disabled = !p;
        $('copiarPlanoGrade').disabled =
            !p?.disciplinas.length || !catalogo.some((item) => item.semestre !== p.semestre);
        $('exportarGradeJson').disabled = !estadoAtual().planos.length;
        $('planoGrade').disabled = !p && !catalogo.length;
        $('modoManualGrade').disabled = !p;
        $('modoGeradorGrade').disabled = !p;
        $('modoManualGrade').setAttribute('aria-pressed', String(modo === 'manual'));
        $('modoGeradorGrade').setAttribute('aria-pressed', String(modo === 'gerador'));
        if ($('tituloPaginaGrade'))
            $('tituloPaginaGrade').textContent = modo === 'gerador' ? 'Gerar combinações' : 'Montar minha grade';
        if ($('filtroEncaixeGrade')) $('filtroEncaixeGrade').hidden = modo === 'gerador';
        $('painelGeradorGrade').hidden = modo !== 'gerador';
        if (!p) return;
        renderizarDisciplinas(p);
        $('gerarGrade').disabled = !!worker || !pedidosGerador().length || semestreCarregado !== p.semestre;
        $('planoVazioGrade').textContent =
            modo === 'manual'
                ? 'Adicione sua primeira disciplina acima para escolher uma turma.'
                : 'Adicione as disciplinas acima, ajuste se quiser as turmas permitidas e clique em Encontrar grades possíveis.';
        renderizarExplorador();
        renderizarSemana(p);
        if (foco && $(foco) && document.activeElement?.id !== foco) $(foco).focus({ preventScroll: true });
    }

    function baixar(conteudo, tipo, nome) {
        const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
        const link = el('a');
        link.href = url;
        link.download = nome;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function preferenciasGerador() {
        const marcado = (i) => (typeof i.checked === 'boolean' ? i.checked : i.hasAttribute('checked'));
        const turnosMarcados = [...document.querySelectorAll('input[name="turnoGrade"]')]
            .filter(marcado)
            .map((i) => i.value);
        const diasDesmarcados = [...document.querySelectorAll('input[name="diaAceitoGrade"]')]
            .filter((i) => !marcado(i))
            .map((i) => Number(i.value));
        const ordenar = $('ordenarGrade')?.value || ordemPadrao;
        return {
            turnos: turnosMarcados.length < 3 ? turnosMarcados : undefined,
            diasBloqueados: diasDesmarcados.length ? diasDesmarcados : undefined,
            ordenar,
            diversificar: ordenar === 'variedade',
        };
    }

    function executarGeracao(tokenGeracao) {
        if (tokenGeracao !== geracaoExecucao) return;
        const pedidos = pedidosGerador();
        const prefs = preferenciasGerador();
        const maxHoras = atual()?.limiteHoras ?? null;
        const limparResultadosAtuais = () => {
            geracoes = [];
            escolhasGeracao = [];
            geracaoAtiva = 0;
            emPrevia = false;
            $('combinacoesGrade').replaceChildren();
            $('estadoGeradorGrade').textContent = '';
            if (atual()) renderizarSemana(atual());
        };
        if (prefs.turnos && !prefs.turnos.length) {
            limparResultadosAtuais();
            mensagem('Selecione pelo menos um turno (Manhã, Tarde ou Noite) para gerar combinações.');
            return;
        }
        if (prefs.diasBloqueados && prefs.diasBloqueados.length >= dias.length) {
            limparResultadosAtuais();
            mensagem('Selecione pelo menos um dia da semana para gerar combinações.');
            return;
        }
        if (!('Worker' in window)) {
            mensagem(
                'Este navegador não suporta a geração automática. Você ainda pode escolher as turmas manualmente.',
            );
            return;
        }
        mensagem('');
        const semCargaCount = maxHoras != null ? pedidos.filter((p) => p.cargaHoraria == null).length : 0;
        worker = new Worker(new URL('js/grade-worker.js', AppUnB.raiz));
        const ativo = worker;
        $('cancelarGrade').hidden = false;
        $('gerarGrade').disabled = true;
        $('combinacoesGrade').replaceChildren();
        $('estadoGeradorGrade').textContent = 'Procurando combinações…';
        worker.onmessage = ({ data }) => {
            if (worker !== ativo) return;
            cancelar();
            if (data.erro) {
                mensagem(data.erro);
                return;
            }
            geracoes = data.resultado.grupos;
            escolhasGeracao = geracoes.map((comb) => new Map(comb.map((s) => [s.codigo, s.turmas[0]])));
            geracaoAtiva = 0;
            emPrevia = geracoes.length > 0 && !combinacaoIgualSalva(atual(), geracaoAtiva);
            geracaoSolicitada = true;
            const { truncado, cortadoPorTempo, cortadoPorNos, confirmado, diagnostico } = data.resultado;
            const ehVariedade = prefs.diversificar || prefs.ordenar === 'variedade';
            let avisoLimite = '';
            if (geracoes.length > 0) {
                if (cortadoPorTempo) {
                    avisoLimite = `Tempo limite atingido — mostrando ${ehVariedade ? 'opções variadas' : 'as melhores opções'} encontradas.`;
                } else if (cortadoPorNos) {
                    avisoLimite = `Limite da busca atingido — mostrando ${ehVariedade ? 'opções variadas' : 'as melhores opções'} encontradas.`;
                } else if (truncado && confirmado) {
                    avisoLimite = `Mostrando as ${geracoes.length} melhores opções.`;
                } else if (truncado && ehVariedade) {
                    avisoLimite = `Mostrando ${geracoes.length} opções variadas.`;
                } else if (truncado) {
                    avisoLimite = 'Mostrando até 20 opções.';
                }
            }
            const avisoSemCarga = semCargaCount
                ? `(${semCargaCount} ${semCargaCount === 1 ? 'disciplina sem carga informada não entrou' : 'disciplinas sem carga informada não entraram'} na soma do limite.)`
                : '';
            $('estadoGeradorGrade').textContent = [
                `${geracoes.length} grade(s) encontrada(s).`,
                avisoLimite,
                diagnostico || '',
                avisoSemCarga,
            ]
                .filter(Boolean)
                .join(' ');
            renderizarExplorador();
            renderizarSemana(atual());
        };
        worker.onerror = () => {
            if (worker !== ativo) return;
            cancelar();
            mensagem('Não foi possível gerar combinações. Tente novamente.');
            $('estadoGeradorGrade').textContent = '';
        };
        worker.postMessage({ pedidos, ...prefs, ...(maxHoras != null ? { maxHoras } : {}) });
    }

    function gerar() {
        cancelar();
        geracaoSolicitada = true;
        const tokenGeracao = ++geracaoExecucao;
        const maxHoras = atual()?.limiteHoras ?? null;
        if (maxHoras != null && componentesEstado !== 'ok') {
            mensagem('');
            $('cancelarGrade').hidden = false;
            $('gerarGrade').disabled = true;
            $('estadoGeradorGrade').textContent = 'Carregando cargas horárias…';
            carregarComponentes().then((ok) => {
                if (tokenGeracao !== geracaoExecucao || !atual() || semestreCarregado !== atual().semestre) return;
                if (!ok) {
                    cancelar();
                    $('estadoGeradorGrade').textContent = '';
                    mensagem(
                        'Não foi possível carregar as cargas horárias para aplicar o limite de horas. Clique em Encontrar grades possíveis para tentar novamente ou limpe o limite.',
                    );
                    return;
                }
                executarGeracao(tokenGeracao);
            });
            return;
        }
        executarGeracao(tokenGeracao);
    }

    function imagem() {
        const p = atual();
        const itens = selecionadasAtuais(p);
        const periodos = periodosDaGrade(itens);
        const todosEventos = eventos(p, itens);
        const diasImagem = todosEventos.some((e) => e.dia === 7) ? dias : dias.filter((d) => d !== 7);
        const conflitantesPng = new Set();
        itens.forEach((a, i) => {
            for (const b of itens.slice(i + 1)) {
                if (turmasConflitam(a.turma, b.turma)) {
                    conflitantesPng.add(a.codigo);
                    conflitantesPng.add(b.codigo);
                }
            }
        });
        const left = 98;
        const right = 42;
        const top = 136;
        const row = 64;
        const larguraCanvas = 1640;
        const larguraQuadro = larguraCanvas - left - right;
        const col = larguraQuadro / diasImagem.length;
        const fimQuadro = top + periodos.length * row;
        const colunasLegenda = itens.length > 4 ? 2 : 1;
        const linhasLegenda = Math.ceil(itens.length / colunasLegenda);
        const textoConflitos = $('conflitosGrade').textContent.trim();
        const alturaLinhaLegenda = 36;
        const alturaRodape = 48 + linhasLegenda * alturaLinhaLegenda + (textoConflitos ? 34 : 0) + 20;
        const canvas = el('canvas');
        canvas.width = larguraCanvas;
        canvas.height = fimQuadro + alturaRodape;
        const ctx = canvas.getContext('2d');
        const fundoCanvas = '#0d1016';
        const fundoQuadro = '#131720';
        const fundoBaseCard = '#0e1117';
        const medir = (texto) =>
            typeof ctx.measureText === 'function' ? ctx.measureText(texto).width : String(texto).length * 7.5;
        const desenharCaixa = (x, y, w, h, raio, preenchimento, borda, espessuraBorda = 1) => {
            const arredondado = typeof ctx.roundRect === 'function';
            if (preenchimento) {
                ctx.fillStyle = preenchimento;
                if (arredondado && raio > 0 && typeof ctx.fill === 'function') {
                    ctx.beginPath();
                    ctx.roundRect(x, y, w, h, raio);
                    ctx.fill();
                } else {
                    ctx.fillRect(x, y, w, h);
                }
            }
            if (borda) {
                ctx.strokeStyle = borda;
                ctx.lineWidth = espessuraBorda;
                ctx.beginPath();
                if (arredondado && raio > 0) {
                    ctx.roundRect(x, y, w, h, raio);
                } else {
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + w, y);
                    ctx.lineTo(x + w, y + h);
                    ctx.lineTo(x, y + h);
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.lineWidth = 1;
            }
        };
        const truncarLinha = (texto, maxLargura) => {
            const bruto = String(texto ?? '').trim();
            if (!bruto || medir(bruto) <= maxLargura) return bruto;
            let fim = bruto.length;
            while (fim > 1 && medir(`${bruto.slice(0, fim).trimEnd()}…`) > maxLargura) fim--;
            return `${bruto.slice(0, fim).trimEnd()}…`;
        };
        const quebrarTexto = (texto, maxLargura, maxLinhas) => {
            const limpo = String(texto ?? '')
                .trim()
                .replace(/\s+/g, ' ');
            if (!limpo || maxLinhas <= 0) return [];
            if (maxLinhas === 1 || medir(limpo) <= maxLargura) return [truncarLinha(limpo, maxLargura)];
            const palavras = limpo.split(' ');
            const linhas = [];
            let atualLinha = '';
            for (let i = 0; i < palavras.length; i++) {
                const palavra = palavras[i];
                const tentativa = atualLinha ? `${atualLinha} ${palavra}` : palavra;
                if (medir(tentativa) <= maxLargura) {
                    atualLinha = tentativa;
                    continue;
                }
                if (linhas.length + 1 === maxLinhas) {
                    const restante = [atualLinha, ...palavras.slice(i)].filter(Boolean).join(' ');
                    linhas.push(truncarLinha(restante, maxLargura));
                    return linhas;
                }
                if (atualLinha) {
                    linhas.push(atualLinha);
                    atualLinha = palavra;
                    if (medir(atualLinha) > maxLargura) {
                        if (linhas.length + 1 === maxLinhas) {
                            linhas.push(truncarLinha(palavras.slice(i).join(' '), maxLargura));
                            return linhas;
                        }
                        linhas.push(truncarLinha(atualLinha, maxLargura));
                        atualLinha = '';
                    }
                } else {
                    linhas.push(truncarLinha(palavra, maxLargura));
                }
            }
            if (atualLinha) linhas.push(truncarLinha(atualLinha, maxLargura));
            return linhas.slice(0, maxLinhas);
        };

        ctx.fillStyle = fundoCanvas;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Cabeçalho
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 27px system-ui';
        ctx.fillText(truncarLinha(p.nome, larguraCanvas - 56), 28, 44);
        const resumoTexto = $('resumoGrade')?.textContent?.trim();
        const subtitulo = ['Trajetória UnB', p.semestre, resumoTexto, 'Planejamento pessoal']
            .filter(Boolean)
            .join(' · ');
        ctx.font = '15.5px system-ui';
        ctx.fillStyle = '#cfd7e6';
        ctx.fillText(truncarLinha(subtitulo, larguraCanvas - 56), 28, 74);

        // Fundo da grade e cabeçalho dos dias
        ctx.fillStyle = fundoQuadro;
        ctx.fillRect(left, top, larguraQuadro, periodos.length * row);
        ctx.fillStyle = '#1d2330';
        ctx.fillRect(left, top - 36, larguraQuadro, 36);
        ctx.font = 'bold 15.5px system-ui';
        ctx.fillStyle = '#ffffff';
        diasImagem.forEach((d, i) => ctx.fillText(nomesDias[d], left + i * col + 14, top - 12));

        // Linhas horizontais e horários
        periodos.forEach((per, i) => {
            const y = top + i * row;
            ctx.fillStyle = '#f0f4fa';
            ctx.font = 'bold 14px system-ui';
            ctx.fillText(hora(per.inicio), 28, y + 26);
            ctx.fillStyle = '#b4bfd2';
            ctx.font = '600 12px system-ui';
            ctx.fillText(per.periodo, 28, y + 45);
            ctx.strokeStyle = i === 0 ? '#4a5366' : '#343c4c';
            ctx.beginPath();
            ctx.moveTo(left, y);
            ctx.lineTo(left + larguraQuadro, y);
            ctx.stroke();
        });
        ctx.strokeStyle = '#4a5366';
        ctx.beginPath();
        ctx.moveTo(left, fimQuadro);
        ctx.lineTo(left + larguraQuadro, fimQuadro);
        ctx.moveTo(left, top - 36);
        ctx.lineTo(left + larguraQuadro, top - 36);
        ctx.stroke();

        // Divisórias verticais dos dias
        for (let i = 0; i <= diasImagem.length; i++) {
            const x = left + i * col;
            ctx.strokeStyle = i === 0 || i === diasImagem.length ? '#4a5366' : '#2b3240';
            ctx.beginPath();
            ctx.moveTo(x, top - 36);
            ctx.lineTo(x, fimQuadro);
            ctx.stroke();
        }

        // Eventos detalhados por dia (equivalentes à visão de dia detalhado)
        for (const d of diasImagem) {
            const xDia = left + diasImagem.indexOf(d) * col;
            const posicionados = alocarFaixas(todosEventos.filter((e) => e.dia === d));
            for (const { ev: evento, faixa, totalFaixas } of posicionados) {
                const linhas = evento.ultimaLinha - evento.primeiraLinha + 1;
                const y = top + periodos.indexOf(GradeCalculos.periodos[evento.primeiraLinha]) * row;
                const larguraUtilDia = col - 8;
                const cardX = xDia + 4 + (faixa * larguraUtilDia) / totalFaixas;
                const cardW = larguraUtilDia / totalFaixas - (totalFaixas > 1 ? 3 : 0);
                const cardY = y + 3;
                const cardH = linhas * row - 6;
                const emConflito = conflitantesPng.has(evento.codigo);
                const corDestaque = emConflito ? '#ff8f85' : evento.cor;
                const fundoCard = emConflito ? '#5c2224' : misturarHex(fundoBaseCard, evento.cor, 0.21);
                const bordaCard = emConflito ? '#ff8f85' : misturarHex(fundoBaseCard, evento.cor, 0.62);

                const usarRecorte =
                    typeof ctx.save === 'function' &&
                    typeof ctx.restore === 'function' &&
                    typeof ctx.clip === 'function' &&
                    typeof ctx.roundRect === 'function';
                if (usarRecorte) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.roundRect(cardX, cardY, cardW, cardH, 6);
                    ctx.clip();
                }
                ctx.fillStyle = fundoCard;
                ctx.fillRect(cardX, cardY, cardW, cardH);
                ctx.fillStyle = corDestaque;
                ctx.fillRect(cardX, cardY, 6, cardH);
                if (usarRecorte) ctx.restore();
                if (evento.parcial && typeof ctx.setLineDash === 'function') ctx.setLineDash([6, 4]);
                desenharCaixa(
                    cardX + 0.5,
                    cardY + 0.5,
                    cardW - 1,
                    cardH - 1,
                    6,
                    null,
                    evento.parcial ? corDestaque : bordaCard,
                    evento.parcial ? 1.75 : 1.25,
                );
                if (evento.parcial && typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

                const tx = cardX + 14;
                const maxW = Math.max(40, cardW - 22);
                const nomeVisivel =
                    evento.nome && normalizar(evento.nome) !== normalizar(evento.codigo)
                        ? `${evento.codigo} — ${evento.nome}`
                        : evento.codigo;
                const nomeProf = professores(evento.turma) || 'Docente não informado';
                const textoTurmaProf = `Turma ${evento.turma.numero} · ${nomeProf}`;
                const textoLocalBase = evento.turma.local || 'Local a definir';
                const textoLocal = evento.rotuloDatas
                    ? `${evento.parcial ? 'Somente ' : ''}${evento.rotuloDatas} · ${textoLocalBase}`
                    : textoLocalBase;

                if (linhas === 1) {
                    ctx.fillStyle = '#ffffff';
                    ctx.font = 'bold 12.5px system-ui';
                    ctx.fillText(truncarLinha(nomeVisivel, maxW), tx, cardY + 18);
                    ctx.fillStyle = '#e8eef7';
                    ctx.font = '11.5px system-ui';
                    ctx.fillText(truncarLinha(textoTurmaProf, maxW), tx, cardY + 34);
                    ctx.fillStyle = '#cfd8e8';
                    ctx.font = '11px system-ui';
                    ctx.fillText(truncarLinha(textoLocal, maxW), tx, cardY + 49);
                } else {
                    const limiteInferior = cardY + cardH - 12;
                    ctx.fillStyle = '#ffffff';
                    ctx.font = 'bold 13.5px system-ui';
                    const linhasTitulo = quebrarTexto(nomeVisivel, maxW, linhas >= 3 ? 3 : 2);
                    linhasTitulo.forEach((linha, idx) => ctx.fillText(linha, tx, cardY + 21 + idx * 17));

                    const baseProf = cardY + 21 + (linhasTitulo.length - 1) * 17 + 20;
                    const maxLinhasProf = Math.max(
                        1,
                        Math.min(linhas >= 3 ? 3 : 2, Math.floor((limiteInferior - 19 - baseProf) / 16) + 1),
                    );
                    ctx.fillStyle = '#e8eef7';
                    ctx.font = '12.5px system-ui';
                    const linhasProf = quebrarTexto(textoTurmaProf, maxW, maxLinhasProf);
                    linhasProf.forEach((linha, idx) => ctx.fillText(linha, tx, baseProf + idx * 16));

                    const baseLocal = baseProf + (linhasProf.length - 1) * 16 + 20;
                    if (baseLocal <= limiteInferior + 4) {
                        const maxLinhasLocal = Math.max(
                            1,
                            Math.min(linhas >= 3 ? 3 : 2, Math.floor((limiteInferior - baseLocal) / 15) + 1),
                        );
                        ctx.fillStyle = '#cfd8e8';
                        ctx.font = '12px system-ui';
                        const linhasLocal = quebrarTexto(textoLocal, maxW, maxLinhasLocal);
                        linhasLocal.forEach((linha, idx) => ctx.fillText(linha, tx, baseLocal + idx * 15));
                    }
                }
            }
        }

        // Legenda de alto contraste no rodapé com amostra grande e selo colorido por disciplina
        ctx.strokeStyle = '#343c4c';
        ctx.beginPath();
        ctx.moveTo(28, fimQuadro + 20);
        ctx.lineTo(larguraCanvas - 28, fimQuadro + 20);
        ctx.stroke();

        const larguraColunaLegenda = colunasLegenda === 2 ? (larguraCanvas - 96) / 2 : larguraCanvas - 56;
        ctx.font = 'bold 13.5px system-ui';
        const larguraSelo = Math.max(84, ...itens.map((s) => Math.ceil(medir(s.codigo)) + 20));
        itens.forEach((s, i) => {
            const colLegenda = Math.floor(i / linhasLegenda);
            const linhaLegenda = i % linhasLegenda;
            const x = 28 + colLegenda * (larguraColunaLegenda + 40);
            const yCentro = fimQuadro + 48 + linhaLegenda * alturaLinhaLegenda;
            const cor = corDisciplina(p, s.codigo);
            const fundoSelo = misturarHex(fundoBaseCard, cor, 0.24);
            const bordaSelo = misturarHex(fundoBaseCard, cor, 0.72);

            // Quadrado de cor ampliado (16×16) + selo colorido uniforme com código
            desenharCaixa(x, yCentro - 8, 16, 16, 4, cor, '#ffffff33', 1);
            ctx.font = 'bold 13.5px system-ui';
            desenharCaixa(x + 24, yCentro - 12, larguraSelo, 24, 5, fundoSelo, bordaSelo, 1.25);
            const offsetCodigo = Math.max(8, (larguraSelo - medir(s.codigo)) / 2);
            ctx.fillStyle = cor;
            ctx.fillText(s.codigo, x + 24 + offsetCodigo, yCentro + 5);

            const horasTexto = horasCurta(s.codigo);
            const infoHorario = GradeCalculos.horariosTurma(s.turma);
            const datasUnicas =
                infoHorario.temDatas && !infoHorario.variavel
                    ? formatarIntervalos(infoHorario.blocos[0]?.periodos, true)
                    : '';
            const textoNome = [
                s.nome,
                `T.${s.turma.numero}`,
                horasTexto,
                !infoHorario.valido ? 'Sem horário' : infoHorario.variavel ? 'Datas específicas' : datasUnicas,
            ]
                .filter(Boolean)
                .join(' · ');
            const inicioTexto = x + 24 + larguraSelo + 12;
            const larguraDisponivel = Math.max(80, x + larguraColunaLegenda - inicioTexto);
            ctx.font = '500 14px system-ui';
            ctx.fillStyle = '#f2f5fa';
            ctx.fillText(truncarLinha(textoNome, larguraDisponivel), inicioTexto, yCentro + 5);
        });
        if (textoConflitos) {
            ctx.fillStyle = $('conflitosGrade')?.querySelector('.grade-conflito') ? '#ff9c94' : '#b4bfd2';
            ctx.font = '600 13.5px system-ui';
            ctx.fillText(truncarLinha(textoConflitos, larguraCanvas - 56), 28, canvas.height - 20);
        }
        canvas.toBlob((blob) => {
            if (blob) baixar(blob, 'image/png', `grade-${p.semestre}.png`);
        }, 'image/png');
    }

    function mudarModo(proximo) {
        if (modo === proximo) return;
        modo = proximo;
        cancelar();
        selecaoLimpa.clear();
        abertas.clear();
        if (modo === 'manual') emPrevia = false;
        else if (geracoes[geracaoAtiva] && atual()) emPrevia = !combinacaoIgualSalva(atual(), geracaoAtiva);
        if (document.body) document.body.dataset.modoInicial = modo;
        try {
            if (typeof history !== 'undefined' && history.replaceState && location.pathname) {
                history.replaceState(
                    null,
                    '',
                    new URL(proximo === 'gerador' ? 'gerador-grade/' : 'grade/', AppUnB.raiz),
                );
            }
        } catch {
            /* Ignorado em contextos sem histórico de navegação. */
        }
        renderizar();
    }

    const dentroDaBusca = (alvo) => Boolean(alvo?.closest?.('.grade-busca-barra, #resultadosBuscaGrade'));
    $('buscaGrade').addEventListener('click', () => {
        if (buscaAberta) return;
        buscaAberta = true;
        buscar();
    });
    $('buscaGrade').addEventListener('keydown', (event) => {
        if (
            event.key === 'ArrowDown' &&
            !buscaAberta &&
            ($('unidadeGrade')?.value || $('buscaGrade').value.trim().length >= 2)
        ) {
            event.preventDefault();
            buscaAberta = true;
            buscar();
        }
    });
    const buscaInicial = lerFiltrosInterface().busca;
    if (buscaInicial) $('buscaGrade').value = buscaInicial;
    $('buscaGrade').addEventListener('input', () => {
        const valor = $('buscaGrade').value;
        atualizarFiltrosInterface((filtros) => {
            if (valor) {
                if (filtros.busca === valor) return false;
                filtros.busca = valor;
                return true;
            }
            if (!Object.hasOwn(filtros, 'busca')) return false;
            delete filtros.busca;
            return true;
        });
        if (valor.trim().length >= 2) buscaAberta = true;
        buscar();
    });
    $('unidadeGrade')?.addEventListener('change', () => {
        const valor = $('unidadeGrade').value;
        atualizarFiltrosInterface((filtros) => {
            if (valor) {
                if (filtros.unidade === valor) return false;
                filtros.unidade = valor;
                return true;
            }
            if (!Object.hasOwn(filtros, 'unidade')) return false;
            delete filtros.unidade;
            return true;
        });
        buscaAberta = buscaAberta && $('buscaGrade').value.trim().length >= 2;
        buscar();
    });
    document.addEventListener(
        'pointerdown',
        (event) => {
            interacaoNaBusca = dentroDaBusca(event.target);
        },
        true,
    );
    document.addEventListener(
        'click',
        (event) => {
            if (dentroDaBusca(event.target)) interacaoNaBusca = true;
        },
        true,
    );
    document.addEventListener('click', () => {
        const manterAberta = interacaoNaBusca;
        interacaoNaBusca = false;
        if (!manterAberta && (buscaAberta || $('resultadosBuscaGrade').childElementCount)) {
            fecharBusca();
        }
    });
    $('modoManualGrade').onclick = () => mudarModo('manual');
    $('modoGeradorGrade').onclick = () => mudarModo('gerador');
    $('diaGrade').onchange = () => {
        const p = atual();
        if (p) renderizarSemana(p);
    };
    telaLarga.addEventListener?.('change', () => {
        const p = atual();
        if (p) renderizarSemana(p);
    });
    $('ferramentasPlanoGrade')?.addEventListener('click', (event) => {
        if (event.target.closest('button')) fecharMenuPlano();
    });
    if ($('renomearPlanoGrade')) $('renomearPlanoGrade').onclick = abrirRenomearPlano;
    $('copiarPlanoGrade').onclick = abrirCopiaPlano;
    $('aplicarPreviaGrade').onclick = aplicarCombinacaoAtiva;
    $('sairPreviaGrade').onclick = () => {
        emPrevia = false;
        renderizarSemana(atual());
    };
    $('gerarGrade').onclick = () => gerar();
    for (const controle of [
        ...document.querySelectorAll('input[name="turnoGrade"], input[name="diaAceitoGrade"]'),
        $('ordenarGrade'),
    ]) {
        if (controle) {
            controle.addEventListener('change', () => {
                if (!atual()) return;
                const regenerar = geracaoSolicitada || !$('cancelarGrade').hidden;
                const { turnos, diasBloqueados, ordenar } = preferenciasGerador();
                alterar((p) => {
                    p.preferenciasGerador = { turnos, diasBloqueados, ordenar };
                });
                if (regenerar && pedidosGerador().length && semestreCarregado === atual()?.semestre) gerar();
            });
        }
    }
    $('cancelarGrade').onclick = () => {
        cancelar();
        geracaoSolicitada = false;
        $('estadoGeradorGrade').textContent = 'Busca cancelada.';
    };

    for (const id of ['somenteVagasGrade', 'encaixeGrade', 'ocultarExtrasGrade'])
        $(id).onchange = () => {
            const filtros = {
                vagas: $('somenteVagasGrade').checked,
                encaixe: $('encaixeGrade').checked,
                extras: $('ocultarExtrasGrade').checked,
            };
            alterar((p) => {
                p.filtros = filtros;
            });
        };

    function aplicarLimiteHoras() {
        const campo = $('limiteHorasGrade');
        const p = atual();
        if (!campo || !p) return;
        const { ok, valor } = lerLimiteCampo(campo);
        if (!ok) {
            campo.value = p.limiteHoras != null ? String(p.limiteHoras) : '';
            atualizarRotuloLimite(campo);
            campo.setAttribute('aria-describedby', 'ajudaLimiteHorasGrade mensagemGrade');
            mensagem('Informe um limite de 330 a 960 horas, de 15 em 15 horas, ou deixe em branco para sem limite.');
            return;
        }
        campo.setAttribute('aria-describedby', 'ajudaLimiteHorasGrade');
        const anterior = p.limiteHoras ?? null;
        atualizarRotuloLimite(campo);
        if (valor === anterior) {
            mensagem('');
            return;
        }
        const tinhaBusca = Boolean(worker || geracaoSolicitada);
        alterar((plano) => {
            if (valor === null) delete plano.limiteHoras;
            else plano.limiteHoras = valor;
        });
        if (modo === 'gerador' && tinhaBusca && pedidosGerador().length && semestreCarregado === atual()?.semestre) {
            gerar();
        }
    }

    $('limiteHorasGrade')?.addEventListener('input', () => {
        const campo = $('limiteHorasGrade');
        atualizarRotuloLimite(campo);
        if (lerLimiteCampo(campo).ok) campo.setAttribute('aria-describedby', 'ajudaLimiteHorasGrade');
    });
    $('limiteHorasGrade')?.addEventListener('change', aplicarLimiteHoras);
    $('limiteHorasGrade')?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            aplicarLimiteHoras();
        }
    });

    function criarPlano() {
        const dados = estadoAtual();
        if (dados.planos.length >= 20) {
            mensagem('Você pode guardar até 20 planos. Exporte um backup e exclua um plano para criar outro.');
            renderizar();
            return;
        }
        const plano = novoPlano(atual()?.semestre || catalogo[0]?.semestre);
        if (!plano.semestre) return;
        registrar({ ...dados, ativo: plano.id, planos: [...dados.planos, plano] });
    }

    function abrirCopiaPlano() {
        fecharMenuPlano();
        if (estadoAtual().planos.length >= 20) {
            mensagem('Limite de 20 planos. Exclua um plano para criar a cópia.');
            return;
        }
        const origem = atual();
        const destinos = catalogo.filter((item) => item.semestre !== origem.semestre);
        const dialog = el('dialog', 'grade-confirmacao');
        const titulo = el('h2', '', 'Copiar para outro semestre');
        titulo.id = 'tituloCopiaGrade';
        dialog.setAttribute('aria-labelledby', titulo.id);
        const formulario = el('form');
        const rotulo = el('label', 'form-label', 'Semestre de destino');
        const semestre = el('select', 'form-select form-control');
        semestre.id = 'destinoCopiaGrade';
        rotulo.htmlFor = semestre.id;
        for (const destino of destinos) {
            const opcao = el('option', '', rotuloSemestre(destino.semestre));
            opcao.value = destino.semestre;
            semestre.append(opcao);
        }
        const estado = el('p');
        estado.setAttribute('role', 'status');
        semestre.onchange = () => {
            estado.textContent = '';
        };
        const acoes = el('div', 'grade-acoes');
        const cancelarCopia = el('button', 'grade-botao', 'Cancelar');
        cancelarCopia.type = 'button';
        cancelarCopia.onclick = () => dialog.close();
        const copiarPlano = el('button', 'grade-botao grade-principal', 'Copiar disciplinas');
        copiarPlano.type = 'submit';
        acoes.append(cancelarCopia, copiarPlano);
        formulario.append(rotulo, semestre, estado, acoes);
        dialog.append(
            titulo,
            el('p', '', 'A cópia usa as disciplinas ofertadas. Escolha as turmas no novo plano.'),
            formulario,
        );
        dialog.addEventListener('close', () => {
            dialog.remove();
            const foco =
                dialog.returnValue === 'copiado'
                    ? $('planoGrade')
                    : document.querySelector('[popovertarget="ferramentasPlanoGrade"]');
            foco?.focus();
        });
        formulario.onsubmit = async (event) => {
            event.preventDefault();
            if (copiarPlano.disabled) return;
            const destino = destinos.find((item) => item.semestre === semestre.value);
            if (!destino) return;
            copiarPlano.disabled = true;
            semestre.disabled = true;
            estado.textContent = 'Consultando a oferta do semestre…';
            try {
                const [oferta] = await Promise.all([json(`data/turmas/${destino.arquivo}`), carregarUnidades()]);
                if (!dialog.hasAttribute('open')) return;
                const preparada = prepararOferta(oferta);
                const temTurmas = (d) => preparada.materias.get(d.codigo)?.turmas.length;
                const ofertadas = origem.disciplinas.filter(temTurmas);
                const ausentes = origem.disciplinas
                    .filter((d) => !temTurmas(d))
                    .map(({ codigo }) => {
                        const nome =
                            disciplinas.get(codigo)?.nome ||
                            origem.selecionadas.find((s) => s.codigo === codigo)?.nome ||
                            componentes[codigo]?.nome;
                        return nome ? `${nome} (${codigo})` : codigo;
                    });
                const resumo = ausentes.length
                    ? ` Sem oferta em ${destino.semestre}: ${new Intl.ListFormat('pt-BR').format(ausentes)}.`
                    : '';
                if (!ofertadas.length) {
                    estado.textContent = `Nenhuma disciplina pôde ser copiada.${resumo}`;
                    return;
                }
                const nome = `${origem.nome.slice(0, 180).trimEnd()} · ${destino.semestre}`;
                const plano = {
                    ...origem,
                    ...novoPlano(destino.semestre, nome),
                    disciplinas: ofertadas.map(({ codigo, obrigatoria, ativa }) => ({ codigo, obrigatoria, ativa })),
                };
                const dados = estadoAtual();
                ++carregamento;
                ativarOferta(destino.semestre, preparada);
                registrar({ ...dados, ativo: plano.id, planos: [...dados.planos, plano] });
                dialog.close('copiado');
                if (semestreCarregado === destino.semestre)
                    mensagem(`Grade copiada para ${destino.semestre}.${resumo}`);
            } catch {
                estado.textContent = 'Não foi possível copiar a grade. Tente novamente.';
            } finally {
                copiarPlano.disabled = false;
                semestre.disabled = false;
            }
        };
        document.body.append(dialog);
        dialog.showModal();
        semestre.focus();
    }

    $('excluirPlanoGrade').onclick = () => {
        const planos = estadoAtual().planos.filter((p) => p.id !== atual().id);
        if (!planos.length) planos.push(novoPlano(atual().semestre));
        registrar({ versao: 1, ativo: planos[0].id, planos });
        if (semestreCarregado !== atual().semestre) carregarOferta(atual().semestre);
        mensagem('Plano excluído. Use Desfazer para restaurá-lo.');
    };

    $('planoGrade').onchange = () => {
        const opcao = [...$('planoGrade').options].find((o) => o.value === $('planoGrade').value);
        if (opcao?.dataset.acao === 'novo') {
            criarPlano();
            return;
        }
        const dados = estadoAtual();
        if (!dados.planos.some((p) => p.id === $('planoGrade').value)) {
            renderizar();
            return;
        }
        registrar({ ...dados, ativo: $('planoGrade').value });
        if (semestreCarregado !== atual().semestre) carregarOferta(atual().semestre);
    };

    $('semestreGrade').onchange = () => {
        const semestre = $('semestreGrade').value;
        const dados = estadoAtual();
        const existente = dados.planos.find((p) => p.semestre === semestre);
        if (!existente && !catalogo.some((item) => item.semestre === semestre)) {
            renderizar();
            return;
        }
        if (existente) registrar({ ...dados, ativo: existente.id });
        else {
            if (dados.planos.length >= 20) {
                mensagem('Limite de 20 planos. Exclua um plano para usar outro semestre.');
                renderizar();
                return;
            }
            const p = novoPlano(semestre);
            registrar({ ...dados, ativo: p.id, planos: [...dados.planos, p] });
        }
        carregarOferta(semestre);
    };

    function moverHistorico(metodo) {
        if (!(metodo === 'desfazer' ? historico.passado : historico.futuro).length) return false;
        mensagem('');
        cancelar();
        limparGeracoes();
        selecaoLimpa.clear();
        const dadosAnteriores = estadoAtual();
        historico.atual.filtrosTurmas = capturarFiltrosTurmas(dadosAnteriores);
        historico = GradeArquivos[metodo](historico);
        sincronizarDeltaTurmas(dadosAnteriores, estadoAtual(), historico.atual.filtrosTurmas);
        AppUnB.salvar(chave, estadoAtual());
        renderizar();
        buscar();
        if (atual() && semestreCarregado !== atual().semestre) carregarOferta(atual().semestre);
        return true;
    }

    $('desfazerGrade').onclick = () => moverHistorico('desfazer');
    $('refazerGrade').onclick = () => moverHistorico('refazer');

    document.addEventListener('keydown', (event) => {
        if (
            event.key === 'Escape' &&
            !event.defaultPrevented &&
            !event.isComposing &&
            $('resultadosBuscaGrade').childElementCount > 0 &&
            !document.querySelector('dialog[open]') &&
            !menuPlanoAberto()
        ) {
            const dentroResultados = Boolean(event.target?.closest?.('#resultadosBuscaGrade'));
            fecharBusca();
            if (dentroResultados) $('buscaGrade')?.focus();
            event.preventDefault();
            return;
        }
        if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
        if (
            document.querySelector('dialog[open]') ||
            event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
        )
            return;
        const tecla = event.key.toLowerCase();
        const metodo =
            tecla === 'z'
                ? event.shiftKey
                    ? 'refazer'
                    : 'desfazer'
                : tecla === 'y' && !event.shiftKey
                  ? 'refazer'
                  : null;
        if (metodo && moverHistorico(metodo)) event.preventDefault();
    });

    $('exportarGradeJson').onclick = () =>
        baixar(JSON.stringify(estadoAtual(), null, 2), 'application/json', 'trajetoria-planos.json');
    $('importarGradeJson').onclick = () => $('arquivoGrade').click();
    $('arquivoGrade').onchange = async () => {
        const arquivo = $('arquivoGrade').files[0];
        if (!arquivo) return;
        try {
            if (arquivo.size > 1024 * 1024) throw new Error('Use um arquivo JSON de até 1 MB.');
            const backup = GradeArquivos.validarBackup(JSON.parse(await arquivo.text()));
            if (!backup.planos.length) throw new Error('O arquivo não contém planos.');
            registrar(backup);
            await carregarOferta(atual().semestre);
            mensagem('Planos importados. Use Desfazer para voltar aos planos anteriores.');
        } catch (erro) {
            mensagem(
                `Importação cancelada. ${erro instanceof SyntaxError ? 'O arquivo não é um JSON válido.' : erro.message}`,
            );
        }
        $('arquivoGrade').value = '';
    };
    $('exportarGradePng').onclick = imagem;

    async function iniciar() {
        carregarComponentes();
        try {
            const dados = await json('data/turmas/index.json', { priority: 'high' });
            catalogo = (Array.isArray(dados.semestres) ? dados.semestres : [])
                .filter(itemValido)
                .sort((a, b) => b.semestre.localeCompare(a.semestre));
            $('semestreGrade').replaceChildren(
                ...catalogo.map((s) => {
                    const opcao = el('option', '', rotuloSemestre(s.semestre));
                    opcao.value = s.semestre;
                    return opcao;
                }),
            );
            $('semestreGrade').disabled = !catalogo.length;
            if (!atual() && catalogo.length) {
                const principal = catalogo.find((s) => s.semestre === dados.semestrePrincipal) ?? catalogo[0];
                const p = novoPlano(principal.semestre);
                historico = criarHistoricoLocal({ versao: 1, ativo: p.id, planos: [p] });
            }
            if (atual()) await carregarOferta(atual().semestre);
            else $('ofertaGrade').textContent = 'Nenhuma oferta publicada ainda.';
        } catch (erro) {
            $('ofertaGrade').textContent = erro.message;
        }
    }
    iniciar();
})();
