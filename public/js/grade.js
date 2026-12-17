/* global GradeCalculos, GradeArquivos, GradeFiltros, abrirDisponibilidade, desenharGradePng */
(() => {
    const $ = (id) => document.getElementById(id);
    const el = AppUnB.elemento;
    const {
        lerFiltrosInterface,
        atualizarFiltrosInterface,
        obterFiltroTurma,
        definirFiltroTurma,
        paresEstado,
        capturarFiltrosTurmas,
        podarFiltrosInicio,
        sincronizarDeltaTurmas,
    } = GradeFiltros;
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
    const normalizar = (s) =>
        String(s ?? '')
            .normalize('NFD')
            .replace(/\p{Diacritic}/gu, '')
            .toLowerCase();
    const nomesProfessores = (t) => (t.professores || []).map((p) => (typeof p === 'string' ? p : p?.nome) || '');
    const professores = (t) => nomesProfessores(t).join(' · ');
    const capitalizar = (palavra) =>
        palavra ? palavra[0].toLocaleUpperCase('pt-BR') + palavra.slice(1).toLocaleLowerCase('pt-BR') : '';
    const primeirosNomesProfessores = (t) => {
        const nomes = nomesProfessores(t)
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
    let geracaoAnterior = null;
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

    let ultimaLeitura = GradeArquivos.textoLocal();
    let planosSalvos = true;
    const backupInicial = GradeArquivos.lerLocal(ultimaLeitura);
    if (backupInicial) {
        podarFiltrosInicio(backupInicial);
        historico = criarHistoricoLocal(backupInicial);
    } else {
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

    function popoverAberto(id) {
        const popover = $(id);
        try {
            return Boolean(popover?.hidePopover && popover.matches?.(':popover-open'));
        } catch {
            return false;
        }
    }

    function fecharMenuPlano() {
        if (popoverAberto('ferramentasPlanoGrade')) $('ferramentasPlanoGrade').hidePopover();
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
        geracaoAnterior = null;
        emPrevia = false;
        geracaoSolicitada = false;
        $('combinacoesGrade').replaceChildren();
        $('estadoGeradorGrade').textContent = '';
        if ($('anuncioCombinacaoGrade')) $('anuncioCombinacaoGrade').textContent = '';
    }

    function avisarPlanosPendentes(conflito) {
        const aviso = $('avisoPersistencia');
        const texto = conflito
            ? 'Há alterações nesta aba e em outra. Exporte esta versão antes de recarregar para ver a outra.'
            : 'Alteração mantida apenas nesta aba. Exporte um backup antes de sair.';
        mensagem('');
        const acao = el('button', 'grade-link-acao', conflito ? 'Exportar backup' : 'Tentar salvar');
        acao.type = 'button';
        acao.id = 'acaoPlanosPendentes';
        acao.onclick = conflito
            ? exportarPlanos
            : () => {
                  if (!sincronizarPlanos() && salvarPlanos()) {
                      mensagem('Planos salvos.');
                      renderizar();
                  }
              };
        aviso.replaceChildren(texto, ' ', acao);
        aviso.hidden = false;
    }

    function salvarPlanos() {
        planosSalvos = GradeArquivos.salvarLocal(estadoAtual());
        if (!planosSalvos) {
            avisarPlanosPendentes(false);
            return false;
        }
        if ($('acaoPlanosPendentes')) $('avisoPersistencia').hidden = true;
        ultimaLeitura = JSON.stringify(estadoAtual());
        return true;
    }

    function sincronizarPlanos() {
        const texto = GradeArquivos.textoLocal();
        if (texto === undefined || texto === ultimaLeitura) return false;
        if (!planosSalvos) {
            avisarPlanosPendentes(true);
            return true;
        }
        const dados = GradeArquivos.lerLocal(texto);
        if (!dados) {
            mensagem('Os planos em outra aba são inválidos. A gravação foi suspensa para preservar os dados.');
            return true;
        }
        const anterior = atual();
        const proximo = dados.planos.find((p) => p.id === dados.ativo);
        for (const dialog of document.querySelectorAll('dialog[open]')) {
            if (
                dialog.classList.contains('grade-disponibilidade') &&
                proximo &&
                proximo.id === anterior?.id &&
                JSON.stringify(proximo.preferenciasGerador) === JSON.stringify(anterior.preferenciasGerador)
            )
                continue;
            dialog.close();
        }
        ultimaLeitura = texto;
        planosSalvos = true;
        if (!proximo && catalogo.length) {
            const plano = novoPlano(anterior?.semestre || catalogo[0].semestre);
            dados.planos.push(plano);
            dados.ativo = plano.id;
        }
        // Um desfazer anterior à atualização externa restauraria planos desatualizados.
        historico = criarHistoricoLocal(dados);
        abertas.clear();
        selecaoLimpa.clear();
        cancelar();
        limparGeracoes();
        if (atual() && semestreCarregado !== atual().semestre) carregarOferta(atual().semestre);
        else {
            renderizar();
            buscar();
        }
        mensagem('Planos atualizados em outra aba. O histórico de desfazer foi reiniciado.');
        return true;
    }

    window.addEventListener?.('storage', (evento) => {
        if (evento.key === GradeArquivos.chave || evento.key === null) sincronizarPlanos();
    });
    window.addEventListener?.('pageshow', sincronizarPlanos);

    function registrar(
        proximo,
        { preservarGeracoes = false, preservarLimpa = false, preservarLimiteBusca = false } = {},
    ) {
        if (sincronizarPlanos()) return false;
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
        const salvo = salvarPlanos();
        if (!preservarGeracoes) {
            cancelar();
            limparGeracoes();
        }
        renderizar();
        buscar({ preservarLimite: preservarLimiteBusca });
        return salvo;
    }

    function alterar(fn, opcoes = {}) {
        const proximo = copiar(estadoAtual());
        fn(proximo.planos.find((p) => p.id === proximo.ativo));
        return registrar(proximo, opcoes);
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

    function corequisitosSigaa(codigo) {
        const lista = componentes[codigo]?.coRequisitos;
        return Array.isArray(lista) && lista.length ? lista : null;
    }

    function grupoManualDe(plano, codigo) {
        return (plano?.gruposJuntas || []).find((grupo) => grupo.includes(codigo)) || null;
    }

    function parceirasManuaisDe(plano, codigo) {
        return (grupoManualDe(plano, codigo) || []).filter((c) => c !== codigo);
    }

    function clausulasSatisfeitas(clausulas, conjunto) {
        return clausulas.some((clausula) => clausula.every((codigo) => conjunto.has(codigo)));
    }

    function rotuloCoreq(clausulas) {
        return GradeCalculos.formatarCorequisitos(clausulas);
    }

    function formatarListaCodigos(codigos) {
        if (codigos.length <= 1) return codigos[0] || '';
        return `${codigos.slice(0, -1).join(', ')} e ${codigos[codigos.length - 1]}`;
    }

    function sugestoesCoreq(clausulas, conjunto) {
        const ordenadas = [...clausulas].sort((a, b) => {
            const faltA = a.filter((c) => !conjunto.has(c));
            const faltB = b.filter((c) => !conjunto.has(c));
            const ofA = faltA.every((c) => disciplinas.has(c)) ? 0 : 1;
            const ofB = faltB.every((c) => disciplinas.has(c)) ? 0 : 1;
            return ofA - ofB || faltA.length - faltB.length;
        });
        const sugeridos = [];
        const vistos = new Set();
        const melhores = ordenadas[0]?.filter((c) => !conjunto.has(c)) || [];
        for (const c of melhores) {
            if (!vistos.has(c)) {
                vistos.add(c);
                sugeridos.push(c);
            }
        }
        if (sugeridos.length < 2 && clausulas.length > 1) {
            for (const cl of ordenadas.slice(1)) {
                if (cl.length === 1 && !conjunto.has(cl[0]) && !vistos.has(cl[0]) && disciplinas.has(cl[0])) {
                    vistos.add(cl[0]);
                    sugeridos.push(cl[0]);
                    if (sugeridos.length >= 2) break;
                }
            }
        }
        return sugeridos;
    }

    const iconeVinculoSvg =
        '<svg class="grade-coreq-icone" aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
    const iconeLiberadoSvg =
        '<svg class="grade-coreq-icone" aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 7.46-2"/></svg>';

    function obrigatoriosComunsSigaa(codigo, noPlano = null) {
        const clausulas = corequisitosSigaa(codigo);
        if (!clausulas) return new Set();
        const ativas = noPlano ? clausulas.filter((cl) => cl.every((c) => noPlano.has(c))) : [];
        const base = ativas.length ? ativas : clausulas;
        return new Set(base[0].filter((c) => base.every((cl) => cl.includes(c))));
    }

    function parceirasMutuasSigaa(codigo, noPlano = null) {
        const meus = obrigatoriosComunsSigaa(codigo, noPlano);
        if (!meus.size) return [];
        return [...meus].filter((outro) => obrigatoriosComunsSigaa(outro, noPlano).has(codigo));
    }

    function parceirasMutuasAtivas(plano, codigo) {
        const porCodigo = new Map(plano.disciplinas.map((d) => [d.codigo, d]));
        if (!porCodigo.has(codigo)) return new Set();
        const noPlano = new Set(porCodigo.keys());
        const visitados = new Set([codigo]);
        const fila = [codigo];
        while (fila.length) {
            const atualCod = fila.shift();
            const vizinhos = [...parceirasManuaisDe(plano, atualCod)];
            if (!porCodigo.get(atualCod).corequisitoLiberado) {
                for (const outro of parceirasMutuasSigaa(atualCod, noPlano)) {
                    if (porCodigo.has(outro) && !porCodigo.get(outro).corequisitoLiberado) vizinhos.push(outro);
                }
            }
            for (const outro of vizinhos) {
                if (porCodigo.has(outro) && !visitados.has(outro)) {
                    visitados.add(outro);
                    fila.push(outro);
                }
            }
        }
        return visitados;
    }

    function alinharPrioridadeGrupo(plano, codigo) {
        const alvos = parceirasMutuasAtivas(plano, codigo);
        if (alvos.size < 2) return;
        const itens = plano.disciplinas.filter((d) => alvos.has(d.codigo));
        if (itens.some((d) => d.obrigatoria)) {
            for (const alvo of itens) alvo.obrigatoria = true;
        }
    }

    function alternarPrioridadeDisciplina(codigo) {
        alterar((plano) => {
            const origem = plano.disciplinas.find((d) => d.codigo === codigo);
            if (!origem) return;
            const novaPrioridade = !origem.obrigatoria;
            const alvos = parceirasMutuasAtivas(plano, codigo);
            for (const alvo of plano.disciplinas) {
                if (alvos.has(alvo.codigo)) alvo.obrigatoria = novaPrioridade;
            }
        });
    }

    function alternarCorequisitoLiberado(codigo, liberar) {
        alterar((plano) => {
            const noPlano = new Set(plano.disciplinas.map((d) => d.codigo));
            const alvos = new Set([codigo, ...parceirasMutuasSigaa(codigo, noPlano)]);
            for (const alvo of plano.disciplinas) {
                if (!alvos.has(alvo.codigo)) continue;
                if (liberar) alvo.corequisitoLiberado = true;
                else delete alvo.corequisitoLiberado;
            }
            if (!liberar) alinharPrioridadeGrupo(plano, codigo);
        });
        $(`liberarCoreqGrade-${codigo}`)?.focus({ preventScroll: true });
    }

    function adicionarDisciplinaRapida(codigo, obrigatoria) {
        const plano = atual();
        if (!plano || plano.disciplinas.some((d) => d.codigo === codigo) || !disciplinas.has(codigo)) return;
        if (plano.disciplinas.length >= 20) {
            mensagem('Este plano já tem 20 disciplinas. Remova uma para adicionar o co-requisito.');
            return;
        }
        if (modo === 'manual') abertas.add(codigo);
        alterar((p) => p.disciplinas.push({ codigo, obrigatoria: obrigatoria !== false }));
        $(`toggleMateriaGrade-${codigo}`)?.focus({ preventScroll: true });
    }

    function incluirDisciplinaRapida(codigo, focoCodigo) {
        selecaoLimpa.delete(codigo);
        alterar((plano) => {
            const alvo = plano.disciplinas.find((d) => d.codigo === codigo);
            if (alvo) alvo.ativa = true;
        });
        $(`toggleMateriaGrade-${focoCodigo || codigo}`)?.focus({ preventScroll: true });
    }

    function nomeDisciplina(plano, codigo) {
        return (
            disciplinas.get(codigo)?.nome ||
            plano?.selecionadas.find((s) => s.codigo === codigo)?.nome ||
            componentes[codigo]?.nome ||
            codigo
        );
    }

    function mesmoGrupo(a, b) {
        if (!a || !b || a.length !== b.length) return false;
        const sa = [...a].sort();
        const sb = [...b].sort();
        return sa.every((codigo, i) => codigo === sb[i]);
    }

    function salvarGrupoManual(selecionados, grupoOriginal = null) {
        const escolhidos = [...new Set(selecionados)].sort();
        alterar((plano) => {
            const envolvidos = new Set([...(grupoOriginal || []), ...escolhidos]);
            const grupos = (plano.gruposJuntas || [])
                .map((g) => g.filter((c) => !envolvidos.has(c)))
                .filter((g) => g.length >= 2);
            if (escolhidos.length >= 2) grupos.push(escolhidos);
            if (grupos.length) plano.gruposJuntas = grupos;
            else delete plano.gruposJuntas;
            if (escolhidos.length >= 2) alinharPrioridadeGrupo(plano, escolhidos[0]);
        });
    }

    function removerGrupoManual(grupoAlvo) {
        alterar((plano) => {
            if (!plano.gruposJuntas) return;
            const grupos = plano.gruposJuntas.filter((g) => !mesmoGrupo(g, grupoAlvo));
            if (grupos.length) plano.gruposJuntas = grupos;
            else delete plano.gruposJuntas;
        });
    }

    function desvincularManual(codigo) {
        alterar((plano) => {
            if (!plano.gruposJuntas) return;
            const grupos = plano.gruposJuntas.map((g) => g.filter((c) => c !== codigo)).filter((g) => g.length >= 2);
            if (grupos.length) plano.gruposJuntas = grupos;
            else delete plano.gruposJuntas;
        });
        $(`toggleMateriaGrade-${codigo}`)?.focus({ preventScroll: true });
    }

    function abrirVincularDisciplinas(
        grupoInicial = null,
        focoRetornoId = 'vincularGrade',
        focoFallbackId = 'vincularGrade',
    ) {
        const abertoPorCartao = Boolean(grupoInicial);
        let editando = grupoInicial ? [...grupoInicial].sort() : null;

        const dialog = el('dialog', 'grade-confirmacao grade-vinculo');
        dialog.setAttribute('closedby', 'any');
        dialog.setAttribute('aria-labelledby', 'tituloVincularGrade');
        if (!('closedBy' in dialog)) {
            dialog.addEventListener('click', (evento) => {
                if (evento.target !== dialog) return;
                const r = dialog.getBoundingClientRect();
                if (
                    evento.clientX < r.left ||
                    evento.clientX > r.right ||
                    evento.clientY < r.top ||
                    evento.clientY > r.bottom
                )
                    dialog.close();
            });
        }

        function preencher() {
            if (!dialog.isConnected) return null;
            const plano = atual();
            if (!plano) {
                if (dialog.hasAttribute('open')) dialog.close();
                else dialog.remove();
                return null;
            }
            const materias = plano.disciplinas;
            const grupos = plano.gruposJuntas || [];
            if (editando && !grupos.some((g) => mesmoGrupo(g, editando))) editando = null;

            const titulo = el('h2', '', editando ? 'Editar vínculo' : 'Fazer juntas');
            titulo.id = 'tituloVincularGrade';
            const instrucao = el(
                'p',
                '',
                materias.length >= 2
                    ? editando
                        ? 'Ajuste as disciplinas que devem entrar juntas no mesmo semestre.'
                        : 'Marque 2 ou mais disciplinas para que entrem sempre no mesmo semestre.'
                    : 'Adicione pelo menos 2 disciplinas ao plano para criar um vínculo.',
            );

            const conteudo = [titulo, instrucao];
            if (materias.some((d) => corequisitosSigaa(d.codigo))) {
                conteudo.push(
                    el(
                        'p',
                        'grade-muted grade-vinculo-nota',
                        'Co-requisitos oficiais do SIGAA já são aplicados automaticamente; use Desbloquear no cartão quando precisar.',
                    ),
                );
            }

            if (!abertoPorCartao && !editando && grupos.length) {
                const secGrupos = el('div', 'grade-vinculo-grupos');
                for (const grupo of grupos) {
                    const linha = el('div', 'grade-vinculo-grupo');
                    linha.append(el('span', 'grade-coreq-codigos', grupo.join(' + ')));
                    const acoesGrupo = el('div', 'grade-coreq-acoes');
                    const btnEditar = el('button', 'grade-link-acao', 'Editar');
                    btnEditar.type = 'button';
                    btnEditar.setAttribute('aria-label', `Editar grupo ${grupo.join(' e ')}`);
                    btnEditar.onclick = () => {
                        editando = [...grupo];
                        preencher()?.focus();
                    };
                    const btnRemover = el('button', 'grade-link-acao grade-coreq-remover', 'Remover');
                    btnRemover.type = 'button';
                    btnRemover.setAttribute('aria-label', `Remover grupo ${grupo.join(' e ')}`);
                    btnRemover.onclick = () => {
                        removerGrupoManual(grupo);
                        preencher()?.focus();
                    };
                    acoesGrupo.append(btnEditar, btnRemover);
                    linha.append(acoesGrupo);
                    secGrupos.append(linha);
                }
                conteudo.push(secGrupos);
            }

            const form = el('form');
            const checks = [];
            let btnSalvar = null;
            let btnCancelar = null;
            const atualizarSalvar = () => {
                const marcados = checks.filter((c) => c.checked).length;
                if (btnSalvar) btnSalvar.disabled = marcados < 2;
                if (btnCancelar && materias.length >= 2) {
                    btnCancelar.textContent = editando || marcados > 0 ? 'Cancelar' : 'Fechar';
                }
            };
            if (materias.length >= 2) {
                const lista = el('div', 'grade-vinculo-lista');
                for (const item of materias) {
                    const id = `vincularOp-${item.codigo}`;
                    const linha = el('div', 'grade-vinculo-item');
                    const check = el('input');
                    check.type = 'checkbox';
                    check.id = id;
                    check.value = item.codigo;
                    check.checked = Boolean(editando?.includes(item.codigo));
                    check.onchange = atualizarSalvar;
                    checks.push(check);
                    const grupoItem = grupoManualDe(plano, item.codigo);
                    const outroGrupo = grupoItem && (!editando || !mesmoGrupo(grupoItem, editando)) ? grupoItem : null;
                    const rotulo = el('label', '');
                    rotulo.htmlFor = id;
                    rotulo.append(el('strong', '', item.codigo), ` — ${nomeDisciplina(plano, item.codigo)}`);
                    if (outroGrupo) {
                        rotulo.append(
                            el(
                                'small',
                                'grade-muted',
                                ` (com ${outroGrupo.filter((c) => c !== item.codigo).join(', ')})`,
                            ),
                        );
                    }
                    linha.append(check, rotulo);
                    lista.append(linha);
                }
                form.append(lista);
            }

            const acoes = el('div', 'grade-acoes');
            if (editando) {
                const btnDesvincular = el('button', 'grade-link-acao grade-coreq-remover', 'Desvincular');
                btnDesvincular.type = 'button';
                btnDesvincular.id = 'desvincularDialogGrade';
                btnDesvincular.onclick = () => {
                    const alvo = editando;
                    removerGrupoManual(alvo);
                    if (!dialog.isConnected) return;
                    if (abertoPorCartao) {
                        if (dialog.hasAttribute('open')) dialog.close();
                    } else {
                        editando = null;
                        preencher()?.focus();
                    }
                };
                acoes.append(btnDesvincular);
            }
            btnCancelar = el('button', 'grade-botao', editando ? 'Cancelar' : 'Fechar');
            btnCancelar.type = 'button';
            btnCancelar.onclick = () => {
                if (editando && !abertoPorCartao) {
                    editando = null;
                    preencher()?.focus();
                } else {
                    dialog.close();
                }
            };
            acoes.append(btnCancelar);
            if (materias.length >= 2) {
                btnSalvar = el('button', 'grade-botao grade-principal', editando ? 'Salvar' : 'Salvar grupo');
                btnSalvar.type = 'submit';
                btnSalvar.id = 'salvarVinculoGrade';
                atualizarSalvar();
                acoes.append(btnSalvar);
            }
            form.append(acoes);
            form.onsubmit = (evento) => {
                evento.preventDefault();
                const selecionados = checks.filter((c) => c.checked).map((c) => c.value);
                if (selecionados.length < 2) return;
                salvarGrupoManual(selecionados, editando);
                if (dialog.isConnected && dialog.hasAttribute('open')) dialog.close();
            };
            conteudo.push(form);
            dialog.replaceChildren(...conteudo);
            return checks[0] || btnCancelar;
        }

        dialog.addEventListener('close', () => {
            dialog.remove();
            const destino = $(focoRetornoId) || $(focoFallbackId) || $('vincularGrade');
            destino?.focus({ preventScroll: true });
        });
        document.body.append(dialog);
        const focoInicial = preencher();
        if (!focoInicial) return;
        dialog.showModal();
        focoInicial.focus();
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
        const permitidas = restrita
            ? resolverPermitidas(codigo, pedido?.fixada ? [pedido.fixada] : pedido?.permitidas)
            : null;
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
            .filter((d) => d.fixada || (d.ativa !== false && (!ignorarExtras || d.obrigatoria)))
            .map((d) => {
                const carga = componentes[d.codigo]?.cargaHoraria;
                const coRequisitos = d.corequisitoLiberado ? null : corequisitosSigaa(d.codigo);
                return {
                    ...d,
                    ...(d.fixada ? { fixada: resolverPermitidas(d.codigo, [d.fixada])[0] } : {}),
                    ...(coRequisitos ? { coRequisitos } : {}),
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
            foco = aplicar() ?? foco;
            dialog.close();
        };
        const acoes = el('div', 'grade-acoes');
        acoes.append(btnCancelar, confirmar);
        dialog.append(acoes);
        let foco = document.activeElement;
        dialog.addEventListener('close', () => {
            dialog.remove();
            if (foco?.isConnected) foco.focus({ preventScroll: true });
            else if (!focarConfirmar) $('buscaGrade')?.focus();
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

    function fixarTurma(codigo, id) {
        alterar(
            (p) => {
                const disciplina = p.disciplinas.find((d) => d.codigo === codigo);
                if (id) {
                    disciplina.fixada = id;
                } else delete disciplina.fixada;
            },
            { preservarLimpa: true },
        );
        $(`toggleMateriaGrade-${codigo}`)?.focus({ preventScroll: true });
    }

    function cadeado(codigo, id, numero) {
        const fechado = !id;
        const botao = el('button', 'grade-cadeado');
        botao.type = 'button';
        botao.title = `${fechado ? 'Desafixar' : 'Fixar'} turma ${numero ? numero + ' ' : ''}de ${codigo}`;
        botao.setAttribute('aria-label', botao.title);
        botao.setAttribute('aria-pressed', String(fechado));
        const arco = fechado ? 'M7 10V7a5 5 0 0 1 10 0v3' : 'M7 10V7a5 5 0 0 1 10 0';
        botao.innerHTML = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="${arco}M12 15v2"/></svg>`;
        botao.onclick = () => fixarTurma(codigo, id);
        return botao;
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
        const permitidas = pedido.fixada ? [pedido.fixada] : pedido.permitidas;
        const idsPermitidos = permitidas == null ? null : new Set(resolverPermitidas(pedido.codigo, permitidas));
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
                    check.disabled = !!pedido.fixada;
                    check.checked =
                        (!!pedido.fixada || !selecaoLimpa.has(pedido.codigo)) &&
                        (idsPermitidos === null || idsPermitidos.has(id));
                    check.setAttribute('aria-label', `Permitir turma ${t.numero} de ${pedido.codigo}`);
                    check.onchange = () => alternarTurmaPermitida(pedido, t, check.checked);
                    label.append(check);
                    acao.append(label);
                    const fechado = !!pedido.fixada && check.checked;
                    const trava = cadeado(pedido.codigo, fechado ? null : id, t.numero);
                    if (escolhida) trava.id = `fixarEscolhidaGrade-${pedido.codigo}`;
                    acao.append(trava);
                }
                linha.append(...celulasTurma(t, mostrarVagas), acao);
                tbody.append(linha);
            }
            vazioMsg.hidden = filtradas.length > 0;
        }

        const mostrarFiltro = turmasBase.length > 8 || filtro.trim().length > 0;
        const precisaFerramentas = mostrarFiltro || (modo === 'gerador' && !pedido.fixada);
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
            if (modo === 'gerador' && !pedido.fixada) {
                const links = el('div', 'grade-turmas-links');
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

        if (modo === 'gerador' && !pedido.fixada && selecaoLimpa.has(pedido.codigo)) {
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
        const porCodigo = new Map(p.disciplinas.map((x) => [x.codigo, x]));
        const noPlano = new Set(porCodigo.keys());
        const escolhidas = new Set(selecionadasAtuais(p).map((s) => s.codigo));
        const ignorarExtras = Boolean($('ocultarExtrasGrade')?.checked);
        const ativasGerador =
            modo === 'gerador'
                ? new Set(
                      p.disciplinas
                          .filter((x) => x.fixada || (x.ativa !== false && (!ignorarExtras || x.obrigatoria)))
                          .map((x) => x.codigo),
                  )
                : null;
        const alcancaveisGerador =
            modo === 'gerador'
                ? new Set(p.disciplinas.filter((x) => x.fixada || !ignorarExtras || x.obrigatoria).map((x) => x.codigo))
                : null;
        const criarLinhaCoreq = (classe, iconeSvg, partesTexto, botoes) => {
            const linha = el('div', classe ? `grade-coreq ${classe}` : 'grade-coreq');
            const blocoTexto = el('span', 'grade-coreq-texto');
            blocoTexto.innerHTML = iconeSvg;
            const textoSpan = el('span', 'grade-coreq-descricao');
            textoSpan.append(...partesTexto);
            blocoTexto.append(textoSpan);
            const blocoAcoes = el('div', 'grade-coreq-acoes');
            blocoAcoes.append(...botoes);
            linha.append(blocoTexto, blocoAcoes);
            return linha;
        };
        const adicionarBotoesIncluir = (codigos, pedidoCodigo, botoes, comId = false) => {
            for (const c of codigos) {
                const alvo = porCodigo.get(c);
                if (!alvo || alvo.ativa !== false || (ignorarExtras && !alvo.obrigatoria)) continue;
                const btnInc = el('button', 'grade-link-acao', `Incluir ${c}`);
                btnInc.type = 'button';
                if (comId) btnInc.id = `incluirCoreqGrade-${pedidoCodigo}-${c}`;
                btnInc.setAttribute('aria-label', `Incluir ${c} no gerador`);
                btnInc.onclick = () => incluirDisciplinaRapida(c, pedidoCodigo);
                botoes.push(btnInc);
            }
        };
        let exibidas = 0;

        p.disciplinas.forEach((pedido, indice) => {
            const d = disciplinas.get(pedido.codigo);
            const salva = p.selecionadas.find((s) => s.codigo === pedido.codigo);
            const disponiveis = visiveis(pedido.codigo);
            const incluida = !!pedido.fixada || pedido.ativa !== false;
            const ocultaPorExtra =
                !(modo === 'gerador' && pedido.fixada) &&
                ignorarExtras &&
                !pedido.obrigatoria &&
                (modo === 'gerador' || !salva);
            const filtroEncaixeAtivo = modo === 'manual' && $('encaixeGrade').checked;
            const ocultaPorFiltro =
                !pedido.fixada &&
                !disponiveis.length &&
                (filtroEncaixeAtivo || $('somenteVagasGrade').checked) &&
                !salva &&
                !abertas.has(pedido.codigo) &&
                (modo === 'manual' || !incluida);
            if (ocultaPorExtra || ocultaPorFiltro) return;
            exibidas++;

            const aberta = abertas.has(pedido.codigo);
            const artigo = el(
                'article',
                `grade-materia${salva ? ' grade-materia-selecionada' : ''}${modo === 'gerador' && !incluida ? ' grade-materia-inativa' : ''}`,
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
                usar.checked = incluida;
                usar.disabled = !!pedido.fixada;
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
                textoSubtitulo = !incluida ? 'Fora' : `${elegiveisAtuais}/${total} ${total === 1 ? 'turma' : 'turmas'}`;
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
            const vinculadasPrioridade = [...parceirasMutuasAtivas(p, pedido.codigo)]
                .filter((c) => c !== pedido.codigo)
                .sort();
            const listaVinculadas = vinculadasPrioridade.length ? formatarListaCodigos(vinculadasPrioridade) : '';
            prioridade.setAttribute(
                'aria-label',
                listaVinculadas
                    ? `${rotuloPrioridade} — alternar prioridade de ${d?.nome || pedido.codigo} e ${listaVinculadas}`
                    : `${rotuloPrioridade} — alternar prioridade de ${d?.nome || pedido.codigo}`,
            );
            prioridade.title = listaVinculadas
                ? `Alternar obrigatória/extra (também altera ${listaVinculadas})`
                : 'Alternar obrigatória/extra';
            prioridade.onclick = () => alternarPrioridadeDisciplina(pedido.codigo);

            const grupoManual = grupoManualDe(p, pedido.codigo);
            const nomeDisc = d?.nome || salva?.nome || pedido.codigo;

            const seta = el('button', 'grade-botao grade-escolher grade-seta');
            seta.id = `escolherGrade-${pedido.codigo}`;
            seta.type = 'button';
            seta.setAttribute('aria-controls', corpoId);
            seta.setAttribute('aria-expanded', String(aberta));
            seta.setAttribute('aria-label', `${aberta ? 'Recolher' : 'Ver'} turmas de ${nomeDisc}`);
            seta.onclick = toggle.onclick;

            const remover = el('button', 'grade-botao grade-remover-disciplina', '×');
            remover.id = `removerGrade-${pedido.codigo}`;
            remover.type = 'button';
            remover.title = 'Remover disciplina';
            remover.setAttribute('aria-label', `Remover ${d?.nome || pedido.codigo} do plano`);
            remover.onclick = () =>
                confirmarAcao(
                    'Remover disciplina?',
                    `Remover ${nomeDisc} e suas escolhas deste plano?`,
                    'Remover disciplina',
                    () => {
                        const vizinha = artigo.nextElementSibling ?? artigo.previousElementSibling;
                        abertas.delete(pedido.codigo);
                        selecaoLimpa.delete(pedido.codigo);
                        const removida = alterar((plano) => {
                            plano.disciplinas = plano.disciplinas.filter((x) => x.codigo !== pedido.codigo);
                            plano.selecionadas = plano.selecionadas.filter((x) => x.codigo !== pedido.codigo);
                            if (plano.gruposJuntas) {
                                const grupos = plano.gruposJuntas
                                    .map((g) => g.filter((c) => c !== pedido.codigo))
                                    .filter((g) => g.length >= 2);
                                if (grupos.length) plano.gruposJuntas = grupos;
                                else delete plano.gruposJuntas;
                            }
                        });
                        if (!removida) return;
                        mensagem(`${pedido.codigo} removida. Use Desfazer para restaurar.`);
                        return vizinha ? $(`toggleMateriaGrade-${vizinha.dataset.codigo}`) : $('desfazerGrade');
                    },
                    { focarConfirmar: true },
                );

            acoes.append(prioridade, seta, remover);
            cabecalho.append(toggle, acoes);
            artigo.append(cabecalho);
            if (modo === 'gerador' && pedido.fixada) {
                const turma = elegiveis(pedido.codigo)[0];
                const aviso = el('div', 'grade-turmas-links');
                aviso.append(
                    el(
                        'span',
                        turma ? 'grade-muted' : 'grade-conflito',
                        turma ? `Turma ${turma.numero} fixada` : 'Turma fixada indisponível na oferta ou nos filtros.',
                    ),
                );
                const soltar = cadeado(pedido.codigo, null, turma?.numero);
                soltar.id = `desafixarGrade-${pedido.codigo}`;
                aviso.append(soltar);
                artigo.append(aviso);
            } else if (
                modo === 'gerador' &&
                pedido.ativa !== false &&
                !disponiveis.length &&
                $('somenteVagasGrade').checked
            ) {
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
            const sigaa = corequisitosSigaa(pedido.codigo);
            const parceirasManuais = parceirasManuaisDe(p, pedido.codigo);
            if (sigaa || parceirasManuais.length) {
                const faixa = el('div', 'grade-coreq-faixa');
                if (sigaa) {
                    const textoRegra = rotuloCoreq(sigaa);
                    const botoes = [];
                    if (pedido.corequisitoLiberado) {
                        const reativar = el('button', 'grade-link-acao', 'Reativar');
                        reativar.type = 'button';
                        reativar.id = `liberarCoreqGrade-${pedido.codigo}`;
                        reativar.setAttribute('aria-label', `Reativar co-requisito de ${pedido.codigo}`);
                        reativar.onclick = () => alternarCorequisitoLiberado(pedido.codigo, false);
                        botoes.push(reativar);
                        faixa.append(
                            criarLinhaCoreq(
                                'grade-coreq-liberado',
                                iconeLiberadoSvg,
                                ['Co-requisito liberado · ', el('span', 'grade-coreq-codigos', textoRegra)],
                                botoes,
                            ),
                        );
                    } else {
                        const temNoPlano = clausulasSatisfeitas(sigaa, noPlano);
                        const pendenteManual =
                            modo === 'manual' &&
                            (!temNoPlano || (Boolean(salva) && !clausulasSatisfeitas(sigaa, escolhidas)));
                        const pendenteGerador =
                            modo === 'gerador' &&
                            incluida &&
                            (!temNoPlano || !clausulasSatisfeitas(sigaa, ativasGerador));
                        const bloqueadoPorExtraOculta =
                            pendenteGerador &&
                            temNoPlano &&
                            ignorarExtras &&
                            !clausulasSatisfeitas(sigaa, alcancaveisGerador);
                        const pendente = pendenteManual || pendenteGerador;
                        const codigosEl = el('span', 'grade-coreq-codigos', textoRegra);
                        let partes = ['Co-requisito: ', codigosEl];
                        if (!temNoPlano) partes = ['Co-requisito: ', codigosEl, ' (fora do plano)'];
                        else if (pendenteGerador)
                            partes = [
                                'Co-requisito: ',
                                codigosEl,
                                bloqueadoPorExtraOculta ? ' (extra oculta)' : ' (fora do gerador)',
                            ];
                        else if (modo === 'manual' && salva && !clausulasSatisfeitas(sigaa, escolhidas))
                            partes = ['Exige ', codigosEl, ' no mesmo semestre'];
                        if (!temNoPlano) {
                            for (const c of sugestoesCoreq(sigaa, noPlano)) {
                                if (!disciplinas.has(c)) continue;
                                const btnAdd = el('button', 'grade-link-acao', `Adicionar ${c}`);
                                btnAdd.type = 'button';
                                btnAdd.id = `adicionarCoreqGrade-${pedido.codigo}-${c}`;
                                btnAdd.disabled = p.disciplinas.length >= 20;
                                btnAdd.setAttribute('aria-label', `Adicionar ${c} ao plano`);
                                btnAdd.onclick = () => adicionarDisciplinaRapida(c, pedido.obrigatoria);
                                botoes.push(btnAdd);
                            }
                        } else if (pendenteGerador) {
                            adicionarBotoesIncluir(sugestoesCoreq(sigaa, ativasGerador), pedido.codigo, botoes, true);
                        }
                        const liberar = el('button', 'grade-link-acao', 'Desbloquear');
                        liberar.type = 'button';
                        liberar.id = `liberarCoreqGrade-${pedido.codigo}`;
                        liberar.title = 'Use se já cursou o co-requisito ou tem dispensa';
                        liberar.setAttribute('aria-label', `Desbloquear co-requisito de ${pedido.codigo}`);
                        liberar.onclick = () => alternarCorequisitoLiberado(pedido.codigo, true);
                        botoes.push(liberar);
                        faixa.append(
                            criarLinhaCoreq(pendente ? 'grade-coreq-pendente' : '', iconeVinculoSvg, partes, botoes),
                        );
                    }
                }
                if (parceirasManuais.length) {
                    const pendenteManual =
                        modo === 'manual' && Boolean(salva) && parceirasManuais.some((c) => !escolhidas.has(c));
                    const faltantesManuais =
                        modo === 'gerador' && incluida ? parceirasManuais.filter((c) => !ativasGerador.has(c)) : [];
                    const pendenteGerador = faltantesManuais.length > 0;
                    const bloqueadoPorExtraOculta =
                        pendenteGerador && ignorarExtras && faltantesManuais.every((c) => !alcancaveisGerador.has(c));
                    const pendente = pendenteManual || pendenteGerador;
                    const botoes = [];
                    if (pendenteGerador) adicionarBotoesIncluir(faltantesManuais, pedido.codigo, botoes);
                    const editar = el('button', 'grade-link-acao', 'Editar');
                    editar.type = 'button';
                    editar.id = `editarVinculoGrade-${pedido.codigo}`;
                    editar.setAttribute('aria-label', `Editar vínculo de ${pedido.codigo}`);
                    editar.onclick = () =>
                        abrirVincularDisciplinas(
                            grupoManual,
                            `editarVinculoGrade-${pedido.codigo}`,
                            `toggleMateriaGrade-${pedido.codigo}`,
                        );
                    const desvincular = el('button', 'grade-link-acao grade-coreq-remover', 'Desvincular');
                    desvincular.type = 'button';
                    desvincular.id = `desvincularGrade-${pedido.codigo}`;
                    desvincular.setAttribute('aria-label', `Desvincular ${pedido.codigo}`);
                    desvincular.onclick = () => desvincularManual(pedido.codigo);
                    botoes.push(editar, desvincular);
                    const listaEl = el('span', 'grade-coreq-codigos', formatarListaCodigos(parceirasManuais));
                    const partes = pendenteGerador
                        ? [
                              'Fazer junto com ',
                              listaEl,
                              bloqueadoPorExtraOculta ? ' (extra oculta)' : ' (fora do gerador)',
                          ]
                        : ['Fazer junto com ', listaEl];
                    faixa.append(
                        criarLinhaCoreq(pendente ? 'grade-coreq-pendente' : '', iconeVinculoSvg, partes, botoes),
                    );
                }
                artigo.append(faixa);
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
        const aplicada = alterar(
            (plano) => {
                plano.selecionadas = comb.map((s) => ({
                    codigo: s.codigo,
                    turma: copiar(mapa.get(s.codigo) || s.turmas[0]),
                    nome: disciplinas.get(s.codigo)?.nome || s.codigo,
                }));
            },
            { preservarGeracoes: true },
        );
        if (aplicada) mensagem(`Opção ${geracaoAtiva + 1} aplicada à sua grade.`);
    }

    function mudancaTurma(codigo, anterior, escolhida) {
        if (!anterior) return { classe: 'grade-mudanca-materia', rotulo: 'Entrou' };
        if (GradeCalculos.idTurma(codigo, anterior) === GradeCalculos.idTurma(codigo, escolhida)) return;

        const docentes = (turma) =>
            nomesProfessores(turma)
                .map((n) => normalizar(n).trim().replace(/\s+/g, ' '))
                .sort();
        const antes = docentes(anterior);
        const depois = docentes(escolhida);
        const mesmosProfessores =
            antes.length > 0 &&
            antes.length === depois.length &&
            antes.every((nome, i) => nome && !/^a definir\b/.test(nome) && nome === depois[i]);
        const classe = mesmosProfessores ? 'grade-mudanca-professor' : 'grade-mudanca-turma';
        const rotulo = mesmosProfessores
            ? antes.length === 1
                ? 'Mesmo professor'
                : 'Mesmos professores'
            : 'Professor diferente ou a definir';
        return { classe, rotulo, mesmosProfessores };
    }

    function compararTurmas(nome, anterior, atualTurma, mudanca) {
        const linha = el('section', `grade-comparacao-item ${mudanca.classe}`);
        const titulo = el('h3', '', nome);
        linha.append(titulo);
        if (!anterior || !atualTurma) {
            titulo.prepend(el('span', 'grade-comparacao-tipo', mudanca.rotulo + ' · '));
            return linha;
        }
        const colunas = el('div', 'grade-comparacao-colunas');
        for (const [rotulo, turma] of [
            ['Antes', anterior],
            ['Agora', atualTurma],
        ]) {
            const coluna = el('div');
            coluna.append(
                el('span', 'grade-muted', rotulo),
                el('strong', '', `Turma ${turma.numero}`),
                el('span', '', formatarHorariosTurma(turma)),
            );
            if (!mudanca.mesmosProfessores) {
                const nomes = nomesProfessores(turma).filter(Boolean);
                for (const docente of nomes.length ? nomes : ['A definir'])
                    coluna.append(el('span', 'grade-muted grade-comparacao-docente', docente));
            }
            colunas.append(coluna);
        }
        linha.append(colunas);
        if (mudanca.mesmosProfessores)
            linha.append(el('p', 'grade-muted', `${mudanca.rotulo} · ${professores(atualTurma)}`));
        return linha;
    }

    function mudarOpcaoCombinacao(passo, focoId) {
        if (geracoes.length <= 1 || !atual()) return false;
        const ativo = document.activeElement;
        const estavaNoExplorador = Boolean(ativo?.closest?.('#combinacoesGrade'));
        const estavaNoBannerPrevia = Boolean(ativo?.closest?.('#previaBannerGrade'));
        const idAnterior = focoId || (estavaNoExplorador ? ativo?.id : '');
        const eraMudancas =
            !idAnterior && estavaNoExplorador && ativo?.getAttribute?.('popovertarget') === 'mudancasCombinacaoGrade';
        geracaoAnterior = geracaoAtiva;
        geracaoAtiva = (geracaoAtiva + passo + geracoes.length) % geracoes.length;
        emPrevia = !combinacaoIgualSalva(atual(), geracaoAtiva);
        renderizarExplorador();
        renderizarSemana(atual());
        if ($('anuncioCombinacaoGrade')) {
            $('anuncioCombinacaoGrade').textContent = `Opção ${geracaoAtiva + 1} de ${geracoes.length}`;
        }
        const alvoFoco =
            (idAnterior && $(idAnterior)) ||
            (eraMudancas && document.querySelector('[popovertarget="mudancasCombinacaoGrade"]'));
        if (alvoFoco && !alvoFoco.disabled) alvoFoco.focus({ preventScroll: true });
        else if (estavaNoExplorador || (estavaNoBannerPrevia && $('previaBannerGrade')?.hidden))
            $(passo < 0 ? 'anteriorCombinacaoGrade' : 'proximaCombinacaoGrade')?.focus({ preventScroll: true });
        return true;
    }

    function alvoUsaSetasHorizontais(alvo) {
        if (!alvo || typeof alvo.closest !== 'function') return false;
        if (alvo.closest('textarea, select, [contenteditable]:not([contenteditable="false"]), #resultadosBuscaGrade'))
            return true;
        const input = alvo.closest('input');
        if (input) {
            const tipo = (input.type || input.getAttribute?.('type') || 'text').toLowerCase();
            if (!['checkbox', 'button', 'submit', 'reset'].includes(tipo)) return true;
        }
        const rolagem = alvo.closest('#rolagemGrade, .grade-turmas-scroll');
        return Boolean(rolagem && rolagem.scrollWidth > rolagem.clientWidth + 1);
    }

    function renderizarExplorador() {
        const container = $('combinacoesGrade');
        container.replaceChildren();
        const p = atual();
        if (!geracoes.length || !p) return;

        const comb = geracoes[geracaoAtiva];
        const mapa = escolhasGeracao[geracaoAtiva];
        const mapaAnterior = escolhasGeracao[geracaoAnterior];
        const sairam = mapaAnterior ? geracoes[geracaoAnterior].filter((s) => !mapa.has(s.codigo)) : [];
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
        anterior.title = 'Opção anterior (←)';
        anterior.setAttribute('aria-label', 'Opção anterior');
        anterior.setAttribute('aria-keyshortcuts', 'ArrowLeft');
        anterior.disabled = geracoes.length <= 1;
        anterior.onclick = () => mudarOpcaoCombinacao(-1, anterior.id);
        const contador = el('span', 'grade-explorador-contador', `Opção ${geracaoAtiva + 1} de ${geracoes.length}`);
        const proxima = el('button', 'grade-botao', '→');
        proxima.type = 'button';
        proxima.id = 'proximaCombinacaoGrade';
        proxima.title = 'Próxima opção (→)';
        proxima.setAttribute('aria-label', 'Próxima opção');
        proxima.setAttribute('aria-keyshortcuts', 'ArrowRight');
        proxima.disabled = geracoes.length <= 1;
        proxima.onclick = () => mudarOpcaoCombinacao(1, proxima.id);
        nav.append(anterior, contador, proxima);

        const usar = el('button', 'grade-botao grade-principal', jaAplicada ? 'Aplicada' : 'Usar esta grade');
        usar.type = 'button';
        usar.id = 'usarCombinacaoGrade';
        usar.disabled = jaAplicada;
        usar.onclick = aplicarCombinacaoAtiva;
        const acoes = el('div', 'grade-explorador-acoes');
        if (geracoes.length > 1) {
            const mudancas = el('button', 'grade-botao', 'Mudanças');
            mudancas.type = 'button';
            mudancas.disabled = !mapaAnterior;
            mudancas.setAttribute('popovertarget', 'mudancasCombinacaoGrade');
            if (sairam.length) {
                mudancas.classList.add('grade-mudanca-materia');
                mudancas.setAttribute('aria-label', 'Mudanças. Há disciplinas que saíram.');
            }
            acoes.append(mudancas);
        }
        acoes.append(usar);
        topo.append(nav, acoes);
        card.append(topo);

        const formatarDisciplinas = (itens) => {
            const nomes = itens.map((d) => disciplinas.get(d.codigo)?.nome || d.codigo);
            const distintos = nomes.map((nome, i) =>
                nomes.indexOf(nome) === nomes.lastIndexOf(nome) ? nome : `${nome} (${itens[i].codigo})`,
            );
            return new Intl.ListFormat('pt-BR').format(distintos);
        };

        const comparacao = mapaAnterior && el('div', 'grade-ferramentas grade-comparacao');
        if (comparacao) {
            comparacao.id = 'mudancasCombinacaoGrade';
            comparacao.setAttribute('popover', 'auto');
            const topoMudancas = el('div', 'grade-comparacao-topo');
            const titulo = el(
                'h2',
                'grade-ferramentas-titulo',
                `Opção ${geracaoAnterior + 1} → Opção ${geracaoAtiva + 1}`,
            );
            titulo.id = 'tituloMudancasGrade';
            comparacao.setAttribute('aria-labelledby', titulo.id);
            const fechar = el('button', 'grade-botao', '×');
            fechar.type = 'button';
            fechar.setAttribute('aria-label', 'Fechar mudanças');
            fechar.setAttribute('popovertarget', comparacao.id);
            fechar.setAttribute('popovertargetaction', 'hide');
            topoMudancas.append(titulo, fechar);
            comparacao.append(topoMudancas);
            for (const { codigo } of sairam) {
                comparacao.append(
                    compararTurmas(disciplinas.get(codigo)?.nome || codigo, mapaAnterior.get(codigo), null, {
                        classe: 'grade-mudanca-materia',
                        rotulo: 'Saiu',
                    }),
                );
            }
        }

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
            const nome = disciplinas.get(s.codigo)?.nome || s.codigo;
            cab.append(badge, el('strong', '', nome));
            item.append(cab);
            const mudanca = comparacao && mudancaTurma(s.codigo, mapaAnterior.get(s.codigo), escolhida);
            if (mudanca) {
                item.classList.add(mudanca.classe);
                cab.append(el('span', 'visually-hidden', mudanca.rotulo));
                comparacao.append(compararTurmas(nome, mapaAnterior.get(s.codigo), escolhida, mudanca));
            }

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
        if (comparacao) card.append(comparacao);

        if (jaAplicada && planosSalvos) {
            const rodape = el('div', 'grade-explorador-rodape');
            rodape.append(el('span', 'grade-aplicada-selo', '✓ Esta combinação está salva na sua grade'));
            card.append(rodape);
        }
        container.append(card);
    }

    function conflitos(itens, limiteHoras = null, plano = null) {
        const conflitantes = new Set();
        const avisos = [];
        if (plano && itens.length) {
            const escolhidos = new Set(itens.map((s) => s.codigo));
            for (const item of itens) {
                const pedido = plano.disciplinas.find((d) => d.codigo === item.codigo);
                if (pedido?.corequisitoLiberado) continue;
                const sigaa = corequisitosSigaa(item.codigo);
                if (sigaa && !clausulasSatisfeitas(sigaa, escolhidos)) {
                    const rotulo =
                        item.nome && item.nome !== item.codigo ? `${item.codigo} (${item.nome})` : item.codigo;
                    avisos.push({
                        classe: 'grade-aviso-corequisito',
                        texto: `Co-requisito pendente: ${rotulo} exige ${rotuloCoreq(sigaa)} no mesmo semestre.`,
                    });
                }
            }
            for (const grupo of plano.gruposJuntas || []) {
                const presentes = grupo.filter((c) => escolhidos.has(c));
                const ausentes = grupo.filter((c) => !escolhidos.has(c));
                if (presentes.length && ausentes.length) {
                    avisos.push({
                        classe: 'grade-aviso-corequisito',
                        texto: `Fazer juntas pendente: ${formatarListaCodigos(presentes)} precisa estar junto com ${formatarListaCodigos(ausentes)}.`,
                    });
                }
            }
        }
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
        return periodosVisiveis(usados);
    }

    function periodosVisiveis(usados) {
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
        if (temItens) desenharSemana(p, itens, conflitos(itens, limiteHoras, p));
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
        atualizarVinculos(p);
        if (!p) return;
        renderizarDisciplinas(p);
        const pedidos = pedidosGerador();
        if (modo === 'gerador') atualizarDisponibilidade(pedidos);
        $('gerarGrade').disabled = !!worker || !pedidos.length || semestreCarregado !== p.semestre;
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
            disponibilidade: atual()?.preferenciasGerador?.disponibilidade,
        };
    }

    function executarGeracao(tokenGeracao, { avisoCoreqIndisponivel = false } = {}) {
        if (tokenGeracao !== geracaoExecucao) return;
        const pedidos = pedidosGerador();
        const prefs = preferenciasGerador();
        const maxHoras = atual()?.limiteHoras ?? null;
        const gruposJuntas = atual()?.gruposJuntas;
        const limparResultadosAtuais = () => {
            geracoes = [];
            escolhasGeracao = [];
            geracaoAtiva = 0;
            geracaoAnterior = null;
            emPrevia = false;
            $('combinacoesGrade').replaceChildren();
            $('estadoGeradorGrade').textContent = '';
            if ($('anuncioCombinacaoGrade')) $('anuncioCombinacaoGrade').textContent = '';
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
        if ($('anuncioCombinacaoGrade')) $('anuncioCombinacaoGrade').textContent = '';
        $('estadoGeradorGrade').textContent = 'Procurando combinações…';
        worker.onmessage = ({ data }) => {
            if (worker !== ativo) return;
            cancelar();
            if (data.erro) {
                limparResultadosAtuais();
                mensagem(data.erro);
                return;
            }
            geracoes = data.resultado.grupos;
            escolhasGeracao = geracoes.map((comb) => new Map(comb.map((s) => [s.codigo, s.turmas[0]])));
            geracaoAtiva = 0;
            geracaoAnterior = null;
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
            const avisoCoreq = avisoCoreqIndisponivel ? '(Não foi possível verificar os co-requisitos do SIGAA.)' : '';
            $('estadoGeradorGrade').textContent = [
                `${geracoes.length} grade(s) encontrada(s).`,
                avisoLimite,
                diagnostico || '',
                avisoSemCarga,
                avisoCoreq,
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
        worker.postMessage({
            pedidos,
            ...prefs,
            ...(maxHoras != null ? { maxHoras } : {}),
            ...(gruposJuntas?.length ? { gruposJuntas } : {}),
        });
    }

    function gerar() {
        cancelar();
        geracaoSolicitada = true;
        const tokenGeracao = ++geracaoExecucao;
        const maxHoras = atual()?.limiteHoras ?? null;
        const precisaCoreq = (atual()?.disciplinas || []).some(
            (d) => (d.fixada || d.ativa !== false) && !d.corequisitoLiberado,
        );
        if ((maxHoras != null || precisaCoreq) && componentesEstado !== 'ok') {
            mensagem('');
            $('cancelarGrade').hidden = false;
            $('gerarGrade').disabled = true;
            $('estadoGeradorGrade').textContent =
                maxHoras != null ? 'Carregando cargas horárias…' : 'Verificando co-requisitos…';
            carregarComponentes().then((ok) => {
                if (tokenGeracao !== geracaoExecucao || !atual() || semestreCarregado !== atual().semestre) return;
                if (!ok && maxHoras != null) {
                    cancelar();
                    $('estadoGeradorGrade').textContent = '';
                    mensagem(
                        'Não foi possível carregar as cargas horárias para aplicar o limite de horas. Clique em Encontrar grades possíveis para tentar novamente ou limpe o limite.',
                    );
                    return;
                }
                executarGeracao(tokenGeracao, { avisoCoreqIndisponivel: !ok });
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
        const conflitantes = conflitos(itens, p.limiteHoras ?? null, p);
        for (const evento of todosEventos) {
            evento.nomeVisivel =
                evento.nome && normalizar(evento.nome) !== normalizar(evento.codigo)
                    ? `${evento.codigo} — ${evento.nome}`
                    : evento.codigo;
            evento.nomeProf = professores(evento.turma) || 'Docente não informado';
            evento.linha = periodos.indexOf(GradeCalculos.periodos[evento.primeiraLinha]);
            evento.emConflito = conflitantes.has(evento.codigo);
        }
        const legenda = itens.map((s) => {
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
            return { codigo: s.codigo, cor: corDisciplina(p, s.codigo), textoNome };
        });
        const canvas = desenharGradePng({
            titulo: p.nome,
            subtitulo: ['Trajetória UnB', p.semestre, $('resumoGrade').textContent.trim(), 'Planejamento pessoal']
                .filter(Boolean)
                .join(' · '),
            diasImagem: diasImagem.map((d) => ({
                nome: nomesDias[d],
                faixas: alocarFaixas(todosEventos.filter((e) => e.dia === d)),
            })),
            periodos: periodos.map((per) => ({ periodo: per.periodo, hora: hora(per.inicio) })),
            itens: legenda,
            textoConflitos: $('conflitosGrade').textContent.trim(),
            temConflito: !!$('conflitosGrade').querySelector('.grade-conflito'),
        });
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
    function salvarPreferencias(disponibilidade) {
        if (!atual()) return;
        const regenerar = geracaoSolicitada || !$('cancelarGrade').hidden;
        const { turnos, diasBloqueados, ordenar } = preferenciasGerador();
        alterar((p) => {
            p.preferenciasGerador = { turnos, diasBloqueados, ordenar, disponibilidade };
        });
        if (regenerar && pedidosGerador().length && semestreCarregado === atual()?.semestre) gerar();
    }

    function atualizarDisponibilidade(pedidos) {
        const prefs = preferenciasGerador();
        const { disponibilidade } = prefs;
        const usados = new Set();
        for (const pedido of pedidos) {
            for (const turma of pedido.turmas) {
                const horario = GradeCalculos.horariosTurma(turma);
                if (!GradeCalculos.horarioPermitido(horario, prefs)) continue;
                for (const b of horario.blocos) usados.add(b.periodo);
            }
        }
        const periodos = periodosVisiveis(usados);
        const marcados = periodos.filter(
            ({ periodo }) => disponibilidade?.[periodo] || dias.some((dia) => disponibilidade?.[dia + periodo]),
        ).length;
        const botao = $('disponibilidadeGrade');
        botao.textContent = marcados ? `Disponibilidade · ${marcados}` : 'Disponibilidade';
        botao.onclick = () => abrirDisponibilidade(disponibilidade, periodos, dias, hora, salvarPreferencias);
    }

    function atualizarVinculos(p) {
        const botao = $('vincularGrade');
        if (!botao) return;
        const qtd = (p?.gruposJuntas || []).length;
        botao.textContent = qtd ? `Fazer juntas · ${qtd}` : 'Fazer juntas';
        botao.disabled = (p?.disciplinas?.length || 0) < 2;
        botao.title = botao.disabled
            ? 'Adicione ao menos 2 disciplinas para vincular'
            : 'Escolher disciplinas que devem entrar juntas no mesmo semestre';
        botao.onclick = () => abrirVincularDisciplinas();
    }

    for (const controle of document.querySelectorAll(
        'input[name="turnoGrade"], input[name="diaAceitoGrade"], #ordenarGrade',
    )) {
        controle.addEventListener('change', () => salvarPreferencias(atual()?.preferenciasGerador?.disponibilidade));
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
            const opcao = el('option', '', destino.semestre);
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
                const ofertadasCodigos = new Set(ofertadas.map((d) => d.codigo));
                const gruposCopiados = (origem.gruposJuntas || [])
                    .map((g) => g.filter((c) => ofertadasCodigos.has(c)))
                    .filter((g) => g.length >= 2);
                const plano = {
                    ...origem,
                    ...novoPlano(destino.semestre, nome),
                    disciplinas: ofertadas.map(({ codigo, obrigatoria, ativa, corequisitoLiberado }) => ({
                        codigo,
                        obrigatoria,
                        ativa,
                        ...(corequisitoLiberado !== undefined ? { corequisitoLiberado } : {}),
                    })),
                };
                if (gruposCopiados.length) plano.gruposJuntas = gruposCopiados;
                else delete plano.gruposJuntas;
                const dados = estadoAtual();
                ++carregamento;
                ativarOferta(destino.semestre, preparada);
                const copiado = registrar({ ...dados, ativo: plano.id, planos: [...dados.planos, plano] });
                dialog.close('copiado');
                if (copiado && semestreCarregado === destino.semestre)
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
        const excluido = registrar({ versao: 1, ativo: planos[0].id, planos });
        if (semestreCarregado !== atual().semestre) carregarOferta(atual().semestre);
        if (excluido) mensagem('Plano excluído. Use Desfazer para restaurá-lo.');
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
        if (atual()?.semestre === semestre) carregarOferta(semestre);
    };

    function moverHistorico(metodo) {
        if (sincronizarPlanos()) return false;
        if (!(metodo === 'desfazer' ? historico.passado : historico.futuro).length) return false;
        mensagem('');
        cancelar();
        limparGeracoes();
        selecaoLimpa.clear();
        const dadosAnteriores = estadoAtual();
        historico.atual.filtrosTurmas = capturarFiltrosTurmas(dadosAnteriores);
        historico = GradeArquivos[metodo](historico);
        sincronizarDeltaTurmas(dadosAnteriores, estadoAtual(), historico.atual.filtrosTurmas);
        salvarPlanos();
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
            !popoverAberto('ferramentasPlanoGrade') &&
            !popoverAberto('mudancasCombinacaoGrade')
        ) {
            const dentroResultados = Boolean(event.target?.closest?.('#resultadosBuscaGrade'));
            fecharBusca();
            if (dentroResultados) $('buscaGrade')?.focus();
            event.preventDefault();
            return;
        }
        if (
            (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
            !event.defaultPrevented &&
            !event.isComposing &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey &&
            modo === 'gerador' &&
            !worker &&
            $('cancelarGrade')?.hidden &&
            geracoes.length > 1 &&
            $('combinacoesGrade').childElementCount > 0 &&
            !document.querySelector('dialog[open]') &&
            !popoverAberto('ferramentasPlanoGrade') &&
            !popoverAberto('mudancasCombinacaoGrade') &&
            !alvoUsaSetasHorizontais(event.target)
        ) {
            if (mudarOpcaoCombinacao(event.key === 'ArrowLeft' ? -1 : 1)) event.preventDefault();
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

    function exportarPlanos() {
        baixar(JSON.stringify(estadoAtual(), null, 2), 'application/json', 'trajetoria-planos.json');
    }
    $('exportarGradeJson').onclick = exportarPlanos;
    $('importarGradeJson').onclick = () => $('arquivoGrade').click();
    $('arquivoGrade').onchange = async () => {
        const arquivo = $('arquivoGrade').files[0];
        if (!arquivo) return;
        try {
            if (arquivo.size > 1024 * 1024) throw new Error('Use um arquivo JSON de até 1 MB.');
            const backup = GradeArquivos.validarBackup(JSON.parse(await arquivo.text()));
            if (!backup.planos.length) throw new Error('O arquivo não contém planos.');
            const importado = registrar(backup);
            const plano = atual();
            if (importado || !planosSalvos) await carregarOferta(plano.semestre);
            if (importado && atual() === plano)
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
                    const opcao = el('option', '', s.semestre);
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
