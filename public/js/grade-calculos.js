/* Motor de busca e geração de grades sem dependência da interface ou da rede. */
const GradeCalculos = (() => {
    const horarios = (() => {
        if (typeof GradeHorarios !== 'undefined') return GradeHorarios;
        if (typeof require === 'function') return require('./grade-horarios.js');
        throw new Error('GradeHorarios não carregado.');
    })();
    const obterClassificacao = () => {
        if (typeof GradeClassificacao !== 'undefined') return GradeClassificacao;
        if (typeof require === 'function') return require('./grade-classificacao.js');
        throw new Error('GradeClassificacao não carregado.');
    };
    const {
        periodos,
        indicePorPeriodo,
        JANELAS_POR_MASCARA,
        normalizar,
        parseHorario,
        horariosTurma,
        horarioVariavel,
        turmasConflitam,
        idTurma,
        idTurmaBase,
        avaliarGrade,
        mascarasConflitam,
        indexarFaixasPorSlot,
        faixasHorariosConflitam,
        horariosConflitam,
    } = horarios;

    function validarPedidos(pedidos) {
        if (!Array.isArray(pedidos) || pedidos.length > 20) {
            throw new Error('Informe até 20 pedidos de disciplinas.');
        }
        const codigos = new Set();
        return pedidos.map((pedido) => {
            const codigo = normalizar(pedido?.codigo);
            if (!codigo || codigos.has(codigo)) throw new Error('Cada pedido precisa de um código único.');
            if (!Array.isArray(pedido.turmas)) throw new Error('Informe as turmas de cada pedido.');
            let cargaHoraria = null;
            if (pedido.cargaHoraria != null) {
                if (!Number.isFinite(pedido.cargaHoraria) || pedido.cargaHoraria < 0) {
                    throw new Error('A carga horária de cada pedido deve ser um número não negativo.');
                }
                cargaHoraria = pedido.cargaHoraria;
            }
            codigos.add(codigo);
            return { ...pedido, codigo, obrigatoria: !!pedido.fixada || pedido.obrigatoria !== false, cargaHoraria };
        });
    }

    const PADRAO_MAX_NOS = 3000000;
    const LIMITE_MAX_NOS = 5000000;
    const PADRAO_MAX_TEMPO_MS = 2000;
    const LIMITE_MAX_TEMPO_MS = 10000;
    const EPS = 1e-9;

    function limitesBusca(opcoes) {
        const maxNos = opcoes.maxNos ?? PADRAO_MAX_NOS;
        const maxResultados = opcoes.maxResultados ?? 20;
        if (![maxNos, maxResultados].every((n) => Number.isSafeInteger(n) && n > 0)) {
            throw new Error('Os limites devem ser números inteiros positivos.');
        }
        let maxTempoMs = opcoes.maxTempoMs === undefined ? PADRAO_MAX_TEMPO_MS : opcoes.maxTempoMs;
        if (maxTempoMs !== null) {
            if (!Number.isFinite(maxTempoMs) || maxTempoMs <= 0) {
                throw new Error('Os limites devem ser números inteiros positivos.');
            }
            maxTempoMs = Math.min(maxTempoMs, LIMITE_MAX_TEMPO_MS);
        }
        let maxHoras = null;
        if (opcoes.maxHoras != null) {
            if (!Number.isFinite(opcoes.maxHoras) || opcoes.maxHoras <= 0) {
                throw new Error('O limite de horas deve ser um número positivo.');
            }
            maxHoras = opcoes.maxHoras;
        }
        return {
            maxNos: Math.min(maxNos, LIMITE_MAX_NOS),
            maxResultados: Math.min(maxResultados, 20),
            maxTempoMs,
            maxHoras,
        };
    }

    const pesoPedido = (pedido) => (Number.isFinite(pedido.cargaHoraria) ? pedido.cargaHoraria : 0);

    function criarControleBusca(orcamento, opcoes) {
        const agora =
            typeof opcoes.agora === 'function'
                ? opcoes.agora
                : () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const inicioMs = orcamento.inicioMs;
        const maxTempoMs = opcoes.maxTempoMs;
        const prazoMs = maxTempoMs !== null ? inicioMs + maxTempoMs : Infinity;
        const prazoAnalise =
            maxTempoMs !== null ? Math.min(prazoMs, inicioMs + Math.min(80, maxTempoMs * 0.1)) : Infinity;

        let passosRelogio = 0;
        let passosPesados = 0;
        let usaDatas = false;
        let cortadoPorTempo = false;
        let cortadoPorNos = false;

        function tempoEsgotado(limiteMs = prazoMs) {
            if (cortadoPorTempo) return true;
            if (maxTempoMs === null) return false;
            const atual = agora();
            if (atual >= prazoMs) {
                cortadoPorTempo = true;
                return true;
            }
            return atual >= limiteMs;
        }

        return {
            agora,
            orcamento,
            maxTempoMs,
            prazoMs,
            prazoAnalise,
            setUsaDatas(valor) {
                usaDatas = valor;
            },
            parou: () => cortadoPorTempo || cortadoPorNos,
            tempoEsgotado,
            tickPesado(limiteMs = prazoMs) {
                if (cortadoPorTempo || cortadoPorNos) return true;
                if (maxTempoMs === null) return false;
                return (++passosPesados & 31) === 0 && tempoEsgotado(limiteMs);
            },
            consumirPreparo(comDatas = false) {
                if (cortadoPorNos || cortadoPorTempo) return false;
                if (orcamento.explorados >= orcamento.maxNos) {
                    cortadoPorNos = true;
                    return false;
                }
                if ((++passosRelogio & (comDatas ? 7 : 63)) === 0 && tempoEsgotado(prazoMs)) return false;
                orcamento.explorados++;
                return true;
            },
            consumirNo(limiteNosRamo = Infinity, limiteTempoRamo = Infinity) {
                if (cortadoPorNos || cortadoPorTempo) return 'parar';
                if (orcamento.explorados >= orcamento.maxNos) {
                    cortadoPorNos = true;
                    return 'parar';
                }
                if (orcamento.explorados >= limiteNosRamo) return 'ramo';
                if ((++passosRelogio & (usaDatas ? 15 : 63)) === 0 && maxTempoMs !== null) {
                    const atual = agora();
                    if (atual >= prazoMs) {
                        cortadoPorTempo = true;
                        return 'parar';
                    }
                    if (atual >= limiteTempoRamo) return 'ramo';
                }
                orcamento.explorados++;
                return 'ok';
            },
            get cortadoPorTempo() {
                return cortadoPorTempo;
            },
            get cortadoPorNos() {
                return cortadoPorNos;
            },
        };
    }

    function analisarConflitos(ativos, usaDatas, controle) {
        if (ativos.length < 2 || controle.parou() || controle.tempoEsgotado(controle.prazoAnalise)) return;
        for (let i = 0; i < ativos.length; i++) {
            const a = ativos[i];
            for (let j = i + 1; j < ativos.length; j++) {
                if (controle.tickPesado(controle.prazoAnalise)) return;
                const b = ativos[j];
                if (!mascarasConflitam(a.slotsMask, b.slotsMask)) continue;
                const produto = a.horarios.length * b.horarios.length;
                let parcial = true;
                if (usaDatas && produto <= 2500) {
                    parcial = false;
                    for (let ia = 0; ia < a.horarios.length && !parcial; ia++) {
                        const ha = a.horarios[ia];
                        if (!mascarasConflitam(ha.mascaras, b.slotsMask)) continue;
                        for (let ib = 0; ib < b.horarios.length; ib++) {
                            if (controle.tickPesado(controle.prazoAnalise)) return;
                            if (faixasHorariosConflitam(ha, b.horarios[ib])) {
                                parcial = true;
                                break;
                            }
                        }
                    }
                }
                if (!parcial) continue;
                a.conflitosParciais++;
                b.conflitosParciais++;
                if (produto <= 2500) {
                    let todosConflitam = true;
                    for (let ia = 0; ia < a.horarios.length && todosConflitam; ia++) {
                        const ha = a.horarios[ia];
                        for (let ib = 0; ib < b.horarios.length; ib++) {
                            if (controle.tickPesado(controle.prazoAnalise)) return;
                            if (!horariosConflitam(ha, b.horarios[ib], usaDatas)) {
                                todosConflitam = false;
                                break;
                            }
                        }
                    }
                    if (todosConflitam) {
                        a.conflitosTotais++;
                        b.conflitosTotais++;
                    }
                }
            }
        }
    }

    function horarioPermitido(horario, { turnos, diasBloqueados }) {
        return (
            horario.valido &&
            !horario.blocos.some(
                (b) =>
                    (Array.isArray(turnos) && !turnos.includes(b.periodo[0])) ||
                    (Array.isArray(diasBloqueados) && diasBloqueados.includes(b.dia)),
            )
        );
    }

    function prepararPedidos(pedidos, opcoes, controle) {
        let bloqueadoPorDisponibilidade = false;
        const maxHoras = opcoes.maxHoras ?? null;
        const ordenar = typeof opcoes.ordenar === 'string' ? opcoes.ordenar : '';

        let truncadoTurmas = false;
        let horarioDesconhecido = false;
        let usaDatas = false;
        let proximoHorarioId = 0;

        const preparados = pedidos.map((pedido, ordem) => {
            const horarios = new Map();
            // shortcut: retemos até 500 turmas por disciplina; ampliar só com paginação das variantes.
            const quantidade = Math.min(pedido.turmas.length, 500);
            if (pedido.turmas.length > quantidade) truncadoTurmas = true;
            turmas: for (let i = 0; i < quantidade; i++) {
                const turma = pedido.turmas[i];
                const comDatas = Array.isArray(turma?.horariosPeriodos) && turma.horariosPeriodos.length > 0;
                if (!controle.consumirPreparo(comDatas)) break;
                if (pedido.fixada && idTurma(pedido.codigo, turma) !== pedido.fixada) continue;
                const horario = horariosTurma(turma);
                if (!horario.valido) {
                    horarioDesconhecido = true;
                    continue;
                }
                if (!pedido.fixada && !horarioPermitido(horario, opcoes)) continue;
                let preferencia = 0;
                if (opcoes.disponibilidade && !pedido.fixada) {
                    for (const b of horario.blocos) {
                        const valor = opcoes.disponibilidade[b.periodo] ?? opcoes.disponibilidade[b.dia + b.periodo];
                        if (valor === 'bloquear') {
                            bloqueadoPorDisponibilidade = true;
                            continue turmas;
                        }
                        if (valor === 'preferir') preferencia++;
                        if (valor === 'evitar') preferencia--;
                    }
                }
                if (horario.temDatas) usaDatas = true;
                const chave = horario.temDatas
                    ? horario.faixas
                          .map((f) => `${f.chave}@${f.inicioData ?? ''}-${f.fimData ?? ''}`)
                          .sort()
                          .join(',')
                    : horario.blocos.map((b) => b.dia + b.periodo).join(',');
                if (!horarios.has(chave)) {
                    const mascaras = [0, 0, 0, 0, 0, 0, 0];
                    const slotIds = [];
                    let somaInicio = 0;
                    for (const b of horario.blocos) {
                        const d = b.dia - 1;
                        const idx = indicePorPeriodo.get(b.periodo) ?? 0;
                        mascaras[d] |= 1 << idx;
                        slotIds.push(d * 15 + idx);
                        somaInicio += b.inicio;
                    }
                    let qtdDias = 0;
                    let janelasProprias = 0;
                    for (let d = 0; d < 7; d++) {
                        if (mascaras[d]) {
                            qtdDias++;
                            janelasProprias += JANELAS_POR_MASCARA[mascaras[d]];
                        }
                    }
                    const totalBlocos = horario.blocos.length;
                    horarios.set(chave, {
                        id: proximoHorarioId++,
                        preferencia,
                        mascaras,
                        slotIds,
                        qtdDias,
                        janelasProprias,
                        somaInicio,
                        totalBlocos,
                        mediaInicio: totalBlocos ? somaInicio / totalBlocos : 0,
                        idxOriginal: horarios.size,
                        faixas: horario.faixas,
                        faixasPorSlot: null,
                        turmas: [],
                    });
                }
                horarios.get(chave).turmas.push(turma);
            }
            const listaHorarios = [...horarios.values()];
            const slotsMask = [0, 0, 0, 0, 0, 0, 0];
            let minMedia = Infinity;
            let minBlocos = Infinity;
            let maxBlocos = 0;
            for (const h of listaHorarios) {
                for (let d = 0; d < 7; d++) slotsMask[d] |= h.mascaras[d];
                if (h.mediaInicio < minMedia) minMedia = h.mediaInicio;
                if (h.totalBlocos < minBlocos) minBlocos = h.totalBlocos;
                if (h.totalBlocos > maxBlocos) maxBlocos = h.totalBlocos;
            }
            obterClassificacao().ordenarHorariosPorCriterio(listaHorarios, ordenar);
            if (opcoes.disponibilidade) listaHorarios.sort((a, b) => b.preferencia - a.preferencia);
            return {
                ...pedido,
                ordem,
                horarios: listaHorarios,
                slotsMask,
                minMedia,
                minBlocos,
                maxBlocos,
                conflitosTotais: 0,
                conflitosParciais: 0,
            };
        });

        const estouraIndividual = (p) => maxHoras !== null && pesoPedido(p) > maxHoras + EPS;
        const ativos = preparados.filter((p) => p.horarios.length > 0 && !estouraIndividual(p));
        controle.setUsaDatas(usaDatas);
        if (usaDatas && !controle.parou()) {
            for (const item of ativos) {
                for (const h of item.horarios) {
                    if (controle.tickPesado()) break;
                    h.faixasPorSlot = indexarFaixasPorSlot(h.faixas);
                }
                if (controle.parou()) break;
            }
        }
        return {
            preparados,
            ativos,
            proximoHorarioId,
            usaDatas,
            truncadoTurmas,
            horarioDesconhecido,
            bloqueadoPorDisponibilidade,
            estouraIndividual,
        };
    }

    function criarEstadoSemana(usaDatas, maxHoras, controle) {
        const ocupadoDia = new Int32Array(7);
        const contagemSlot = usaDatas ? new Int16Array(105) : null;
        const horariosEscolhidos = [];
        let horasAtuais = 0;
        let somaInicioAtual = 0;
        let totalBlocosAtual = 0;

        return {
            get horas() {
                return horasAtuais;
            },
            get somaInicio() {
                return somaInicioAtual;
            },
            get totalBlocos() {
                return totalBlocosAtual;
            },
            get mediaInicio() {
                return totalBlocosAtual ? somaInicioAtual / totalBlocosAtual : 0;
            },
            saldoHoras: () => (maxHoras === null ? Infinity : maxHoras - horasAtuais),
            cabeHoras: (pedido) => maxHoras === null || horasAtuais + pesoPedido(pedido) <= maxHoras + EPS,
            conflita(h) {
                if (!mascarasConflitam(ocupadoDia, h.mascaras)) return false;
                if (!usaDatas) return true;
                if (controle.tickPesado()) return true;
                for (let i = 0; i < horariosEscolhidos.length; i++) {
                    if (faixasHorariosConflitam(h, horariosEscolhidos[i])) return true;
                    if (controle.tickPesado()) return true;
                }
                return false;
            },
            pioraCriterio(h, ordenar, parcial = false) {
                if (ordenar === 'mais-cedo')
                    return (
                        parcial ||
                        (somaInicioAtual + h.somaInicio) / (totalBlocosAtual + h.totalBlocos) > this.mediaInicio + EPS
                    );
                if (ordenar !== 'menos-dias' && ordenar !== 'menos-janelas') return false;
                // Uma faixa que abre um dia pode criar janelas com as próximas escolhas.
                if (parcial && usaDatas && ordenar === 'menos-janelas') return true;
                let delta = 0;
                for (let d = 0; d < ocupadoDia.length; d++) {
                    const atual = ocupadoDia[d];
                    const novos = h.mascaras[d];
                    if (!novos) continue;
                    if (!atual && (parcial || ordenar === 'menos-dias')) return true;
                    delta += JANELAS_POR_MASCARA[atual | novos] - JANELAS_POR_MASCARA[atual];
                }
                return ordenar === 'menos-janelas' && delta > 0;
            },
            ocupar(h, carga = 0) {
                if (usaDatas) {
                    horariosEscolhidos.push(h);
                    for (const s of h.slotIds) {
                        if (contagemSlot[s]++ === 0) ocupadoDia[(s / 15) | 0] |= 1 << (s % 15);
                    }
                } else {
                    const m = h.mascaras;
                    for (let d = 0; d < 7; d++) ocupadoDia[d] |= m[d];
                }
                horasAtuais += carga;
                somaInicioAtual += h.somaInicio;
                totalBlocosAtual += h.totalBlocos;
            },
            desocupar(h, carga = 0) {
                if (usaDatas) {
                    horariosEscolhidos.pop();
                    for (const s of h.slotIds) {
                        if (--contagemSlot[s] === 0) ocupadoDia[(s / 15) | 0] &= ~(1 << (s % 15));
                    }
                } else {
                    const m = h.mascaras;
                    for (let d = 0; d < 7; d++) ocupadoDia[d] &= ~m[d];
                }
                horasAtuais -= carga;
                somaInicioAtual -= h.somaInicio;
                totalBlocosAtual -= h.totalBlocos;
            },
            dias: () =>
                (ocupadoDia[0] ? 1 : 0) +
                (ocupadoDia[1] ? 1 : 0) +
                (ocupadoDia[2] ? 1 : 0) +
                (ocupadoDia[3] ? 1 : 0) +
                (ocupadoDia[4] ? 1 : 0) +
                (ocupadoDia[5] ? 1 : 0) +
                (ocupadoDia[6] ? 1 : 0),
            janelas: () =>
                JANELAS_POR_MASCARA[ocupadoDia[0]] +
                JANELAS_POR_MASCARA[ocupadoDia[1]] +
                JANELAS_POR_MASCARA[ocupadoDia[2]] +
                JANELAS_POR_MASCARA[ocupadoDia[3]] +
                JANELAS_POR_MASCARA[ocupadoDia[4]] +
                JANELAS_POR_MASCARA[ocupadoDia[5]] +
                JANELAS_POR_MASCARA[ocupadoDia[6]],
        };
    }

    function diagnosticarSemResultado(
        preparados,
        {
            truncado,
            horarioDesconhecido,
            bloqueadoPorDisponibilidade,
            turnos,
            diasBloqueados,
            maxHoras,
            estouraIndividual,
        },
    ) {
        const semTurmas = preparados.filter((p) => !p.horarios.length);
        const comHorarios = preparados.filter((p) => p.horarios.length > 0);
        const vazias = preparados.filter((p) => !p.turmas.length);
        if (semTurmas.length && vazias.length === preparados.length && vazias.length > 0) {
            return 'Sem turmas elegíveis para: ' + vazias.map((p) => p.codigo).join(', ') + '.';
        }
        if (truncado) return 'Busca inconclusiva: o limite foi atingido antes de verificar todas as alternativas.';
        if (horarioDesconhecido)
            return 'Não foi possível verificar todas as alternativas: há turmas sem horário válido.';
        if (bloqueadoPorDisponibilidade && !comHorarios.length)
            return 'Nenhuma turma passou pelos filtros. Revise os horários marcados em “Não quero”.';
        if (semTurmas.length && (turnos || diasBloqueados)) {
            return (
                'Sem turmas compatíveis com os turnos/dias selecionados para: ' +
                semTurmas.map((p) => p.codigo).join(', ') +
                '.'
            );
        }
        if (maxHoras !== null && comHorarios.length > 0 && comHorarios.every(estouraIndividual)) {
            const limiteTexto = maxHoras.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
            return `Nenhuma disciplina cabe no limite de ${limiteTexto} h.`;
        }
        return 'Nenhuma grade não vazia foi encontrada.';
    }

    const fixadasPrimeiro = (a, b) => Number(!!b.fixada) - Number(!!a.fixada);

    function encontrarGradeInicial(ativos, estado, controle) {
        if (controle.parou() || controle.orcamento.maxNos < 100 || ativos.length < 2) return null;
        const ordemInicial = [...ativos].sort(
            (a, b) =>
                fixadasPrimeiro(a, b) ||
                (b.obrigatoria ? 1 : 0) - (a.obrigatoria ? 1 : 0) ||
                a.horarios.length - b.horarios.length ||
                a.ordem - b.ordem,
        );
        const usadas = [];
        for (const pedido of ordemInicial) {
            if (controle.parou()) break;
            if (!estado.cabeHoras(pedido)) continue;
            let escolhido = null;
            for (const h of pedido.horarios) {
                if (!estado.conflita(h)) {
                    escolhido = h;
                    break;
                }
                if (controle.parou()) break;
            }
            if (!escolhido || controle.consumirNo() !== 'ok') continue;
            const carga = pesoPedido(pedido);
            estado.ocupar(escolhido, carga);
            usadas.push({ codigo: pedido.codigo, ordem: pedido.ordem, horario: escolhido, carga });
        }
        for (let i = usadas.length - 1; i >= 0; i--) estado.desocupar(usadas[i].horario, usadas[i].carga);
        if (!usadas.length) return null;
        usadas.sort((a, b) => a.ordem - b.ordem);
        return usadas.map((u) => ({ codigo: u.codigo, turmas: u.horario.turmas }));
    }

    function buscarGrades(pedidos, opcoes, orcamento) {
        const maxHoras = opcoes.maxHoras ?? null;
        const maxResultados = opcoes.maxResultados;
        const ordenar = typeof opcoes.ordenar === 'string' ? opcoes.ordenar : '';
        const ehOtimizacao = ordenar === 'menos-dias' || ordenar === 'menos-janelas' || ordenar === 'mais-cedo';
        const modoVariedade = !ehOtimizacao && Boolean(opcoes.diversificar || ordenar === 'variedade');

        const controle = criarControleBusca(orcamento, opcoes);
        const prep = prepararPedidos(pedidos, opcoes, controle);
        const { preparados, ativos, usaDatas, truncadoTurmas } = prep;
        const fixadas = preparados.filter((p) => p.fixada);
        if (fixadas.length && !controle.parou()) {
            for (const [i, p] of fixadas.entries()) {
                if (!p.horarios.length)
                    throw new Error(
                        `Turma fixada de ${p.codigo} indisponível. Confira a oferta e os filtros ou desafixe a turma.`,
                    );
                for (const outra of fixadas.slice(0, i)) {
                    if (turmasConflitam(p.horarios[0].turmas[0], outra.horarios[0].turmas[0]))
                        throw new Error(
                            `Conflito entre turmas fixadas de ${p.codigo} e ${outra.codigo}. Desafixe uma delas.`,
                        );
                }
            }
            if (maxHoras !== null && fixadas.reduce((s, p) => s + pesoPedido(p), 0) > maxHoras + EPS)
                throw new Error(
                    'As turmas fixadas ultrapassam o limite de horas. Ajuste o limite ou desafixe uma turma.',
                );
        }
        const estado = criarEstadoSemana(usaDatas, maxHoras, controle);

        // Guarda uma grade viável cedo (dentro do mesmo prazo) antes da análise de conflitos e da busca completa
        const gradeInicial = encontrarGradeInicial(ativos, estado, controle);
        analisarConflitos(ativos, usaDatas, controle);

        const ordenarBusca = (a, b) =>
            fixadasPrimeiro(a, b) ||
            b.conflitosTotais - a.conflitosTotais ||
            (b.conflitosParciais > 0 ? 1 : 0) - (a.conflitosParciais > 0 ? 1 : 0) ||
            a.horarios.length - b.horarios.length ||
            b.conflitosParciais - a.conflitosParciais ||
            a.ordem - b.ordem;
        const obrigLista = ativos.filter((p) => p.obrigatoria).sort(ordenarBusca);
        const extraLista = ativos.filter((p) => !p.obrigatoria).sort(ordenarBusca);

        const coletor = obterClassificacao().criarColetorResultados({
            ordenar,
            ehOtimizacao,
            modoVariedade,
            maxResultados,
            qtdPreparados: preparados.length,
            proximoHorarioId: prep.proximoHorarioId,
            maxHoras,
            extraLista,
        });

        const escolhas = [];
        let ramoSaturado = false;

        const minHorasLista = (arr, qtd) => {
            if (maxHoras === null || qtd <= 0) return 0;
            if (arr.length < qtd) return Infinity;
            const pesos = arr.map(pesoPedido).sort((a, b) => a - b);
            let soma = 0;
            for (let k = 0; k < qtd; k++) soma += pesos[k];
            return soma;
        };
        const maxCabemComSaldo = (arr, saldo) => {
            if (maxHoras === null) return arr.length;
            if (saldo < -EPS) return 0;
            const pesos = arr.map(pesoPedido).sort((a, b) => a - b);
            let soma = 0;
            let total = 0;
            for (const p of pesos) {
                if (soma + p > saldo + EPS) break;
                soma += p;
                total++;
            }
            return total;
        };
        const horariosCompativeis = (item) => {
            if (!estado.cabeHoras(item)) return [];
            const res = [];
            for (let i = 0; i < item.horarios.length; i++) {
                const h = item.horarios[i];
                if (!estado.conflita(h)) res.push(h);
                if (controle.parou()) return [];
            }
            return res;
        };
        const temHorarioCompativel = (item) => {
            for (let i = 0; i < item.horarios.length; i++) {
                if (!estado.conflita(item.horarios[i])) return true;
                if (controle.parou()) return false;
            }
            return false;
        };
        const resumoViaveis = (arr, inicio, faltam, saldo) => {
            if (faltam <= 0) return 0;
            if (arr.length - inicio < faltam) return null;
            let qtd = 0;
            const pesos = maxHoras !== null ? [] : null;
            for (let k = inicio; k < arr.length; k++) {
                if (controle.parou()) return null;
                const item = arr[k];
                if ((maxHoras === null || pesoPedido(item) <= saldo + EPS) && temHorarioCompativel(item)) {
                    qtd++;
                    if (pesos) pesos.push(pesoPedido(item));
                }
            }
            if (controle.parou() || qtd < faltam) return null;
            if (!pesos) return 0;
            pesos.sort((a, b) => a - b);
            let soma = 0;
            for (let k = 0; k < faltam; k++) soma += pesos[k];
            return soma <= saldo + EPS ? soma : null;
        };
        const extraMelhoraGrade = (item) =>
            estado.cabeHoras(item) &&
            item.horarios.some((h) => !controle.parou() && !estado.conflita(h) && !estado.pioraCriterio(h, ordenar));
        const podeOmitirExtra = (item, compativeisItem, lista, aPartirDe, qtdFuturas, saldo) => {
            if (qtdFuturas <= 0) return false;
            if (maxHoras !== null) {
                const pesos = [];
                for (let k = aPartirDe; k < lista.length; k++) pesos.push(pesoPedido(lista[k]));
                pesos.sort((a, b) => b - a);
                let maxFuturo = 0;
                for (let k = 0; k < qtdFuturas && k < pesos.length; k++) maxFuturo += pesos[k];
                if (pesoPedido(item) + maxFuturo > saldo + EPS) return true;
            }
            for (let i = 0; i < compativeisItem.length; i++) {
                const h = compativeisItem[i];
                if (estado.pioraCriterio(h, ordenar, true)) continue;
                let conflitaComFuturo = false;
                for (let k = aPartirDe; k < lista.length && !conflitaComFuturo; k++) {
                    const outro = lista[k];
                    if (maxHoras !== null && pesoPedido(outro) > saldo + EPS) continue;
                    if (!mascarasConflitam(h.mascaras, outro.slotsMask)) continue;
                    for (let j = 0; j < outro.horarios.length; j++) {
                        if (usaDatas && controle.tickPesado()) return true;
                        const hk = outro.horarios[j];
                        if (estado.conflita(hk)) {
                            if (controle.parou()) return true;
                            continue;
                        }
                        if (horariosConflitam(h, hk, usaDatas)) {
                            conflitaComFuturo = true;
                            break;
                        }
                    }
                }
                if (!conflitaComFuturo) return false;
            }
            return true;
        };

        function buscarNivel(alvoObrig, alvoExtra) {
            if (
                (alvoObrig === 0 && alvoExtra === 0) ||
                alvoObrig > obrigLista.length ||
                alvoExtra > extraLista.length
            ) {
                return;
            }
            if (
                maxHoras !== null &&
                minHorasLista(obrigLista, alvoObrig) + minHorasLista(extraLista, alvoExtra) > maxHoras + EPS
            ) {
                return;
            }

            const alvoTotal = alvoObrig + alvoExtra;
            let limiteNosRamo = Infinity;
            let limiteTempoRamo = Infinity;
            let cortouRamo = false;
            let dividiuNaRaiz = false;

            function escolher(lista, indice, escolhidas, alvo, opts) {
                if (coletor.atingiuLimitePadrao()) {
                    coletor.marcarExcedeu();
                    return;
                }
                if (controle.parou() || cortouRamo) return;
                const faltam = alvo - escolhidas;
                const restantes = lista.length - indice;
                if (restantes < faltam) return;
                if (faltam === 0) {
                    opts.aoCompletar(indice);
                    return;
                }
                const saldo = estado.saldoHoras();
                const minAtual = resumoViaveis(lista, indice, faltam, saldo);
                if (minAtual === null) return;
                if (opts.extraAlvo > 0 && resumoViaveis(extraLista, 0, opts.extraAlvo, saldo - minAtual) === null)
                    return;
                if (!coletor.podeContinuar(estado, lista, indice, faltam, opts.extraAlvo, alvoObrig, alvoTotal)) return;
                if (opts.puladas && opts.puladas.length) {
                    for (let p = 0; p < opts.puladas.length; p++) {
                        const omitida = opts.puladas[p];
                        const compOmitida = horariosCompativeis(omitida);
                        if (controle.parou()) return;
                        if (
                            compOmitida.length &&
                            !podeOmitirExtra(omitida, compOmitida, lista, indice, faltam, saldo)
                        ) {
                            return;
                        }
                        if (controle.parou()) return;
                    }
                }

                const item = lista[indice];
                let podePular = !item.fixada && restantes - 1 >= faltam;
                const carga = pesoPedido(item);
                const compativeis = horariosCompativeis(item);
                if (controle.parou()) return;
                if (!compativeis.length) {
                    if (podePular) {
                        if (opts.puladas) opts.puladas.push(item);
                        escolher(lista, indice + 1, escolhidas, alvo, opts);
                        if (opts.puladas) opts.puladas.pop();
                    }
                    return;
                }
                if (
                    podePular &&
                    opts.puladas &&
                    !podeOmitirExtra(item, compativeis, lista, indice + 1, faltam, saldo)
                ) {
                    podePular = false;
                }
                if (controle.parou()) return;

                const totalRamos = compativeis.length + (podePular ? 1 : 0);
                const dividirRamos = modoVariedade && opts.raiz && !dividiuNaRaiz && totalRamos >= 2;
                if (dividirRamos) dividiuNaRaiz = true;
                const optsFilho = dividirRamos ? { ...opts, raiz: false } : opts;

                for (let i = 0; i < totalRamos; i++) {
                    if (coletor.atingiuLimitePadrao()) {
                        coletor.marcarExcedeu();
                        break;
                    }
                    if (controle.parou() || (!dividirRamos && cortouRamo)) break;

                    if (dividirRamos) {
                        const ramosRestantes = totalRamos - i;
                        const nosRestantes = Math.max(0, orcamento.maxNos - orcamento.explorados);
                        limiteNosRamo =
                            ramosRestantes > 1
                                ? orcamento.explorados + Math.max(20, Math.floor(nosRestantes / ramosRestantes))
                                : Infinity;
                        if (controle.maxTempoMs !== null) {
                            const agoraMs = controle.agora();
                            const msRestantes = Math.max(0, controle.prazoMs - agoraMs);
                            limiteTempoRamo =
                                ramosRestantes > 1 ? agoraMs + Math.max(5, msRestantes / ramosRestantes) : Infinity;
                        }
                        cortouRamo = false;
                        coletor.resetarRamo();
                    }

                    const statusNo = controle.consumirNo(limiteNosRamo, limiteTempoRamo);
                    if (statusNo !== 'ok') {
                        if (statusNo === 'ramo' && dividirRamos) {
                            ramoSaturado = true;
                            continue;
                        }
                        if (statusNo === 'ramo') cortouRamo = true;
                        break;
                    }

                    if (i === compativeis.length) {
                        if (opts.puladas) opts.puladas.push(item);
                        escolher(lista, indice + 1, escolhidas, alvo, optsFilho);
                        if (opts.puladas) opts.puladas.pop();
                    } else {
                        const horario = compativeis[i];
                        estado.ocupar(horario, carga);
                        escolhas.push({
                            codigo: item.codigo,
                            ordem: item.ordem,
                            obrigatoria: item.obrigatoria,
                            horario,
                        });
                        escolher(lista, indice + 1, escolhidas + 1, alvo, optsFilho);
                        escolhas.pop();
                        estado.desocupar(horario, carga);
                    }

                    if (dividirRamos) {
                        if (cortouRamo) ramoSaturado = true;
                        cortouRamo = false;
                    } else if (coletor.ramoSaturado()) {
                        cortouRamo = true;
                        ramoSaturado = true;
                        return;
                    }
                    if (controle.parou()) break;
                }

                if (dividirRamos) {
                    limiteNosRamo = Infinity;
                    limiteTempoRamo = Infinity;
                    dividiuNaRaiz = false;
                }
            }

            escolher(obrigLista, 0, 0, alvoObrig, {
                raiz: alvoObrig > 0,
                extraAlvo: alvoExtra,
                puladas: null,
                aoCompletar: () => {
                    if (!extraLista.length) {
                        coletor.registrar(escolhas, estado);
                        return;
                    }
                    const viaveis = [];
                    for (const e of extraLista) {
                        if (estado.cabeHoras(e) && temHorarioCompativel(e)) viaveis.push(e);
                        if (controle.parou()) return;
                    }
                    if (viaveis.length < alvoExtra) return;
                    if (alvoExtra === 0) {
                        if (!viaveis.some(extraMelhoraGrade) && !controle.parou()) coletor.registrar(escolhas, estado);
                        return;
                    }
                    const puladas = [];
                    escolher(viaveis, 0, 0, alvoExtra, {
                        raiz: !dividiuNaRaiz,
                        extraAlvo: 0,
                        puladas,
                        aoCompletar: (indice) => {
                            for (let k = indice; k < viaveis.length; k++) {
                                if (extraMelhoraGrade(viaveis[k])) return;
                                if (controle.parou()) return;
                            }
                            for (const omitida of puladas) {
                                if (extraMelhoraGrade(omitida)) return;
                                if (controle.parou()) return;
                            }
                            coletor.registrar(escolhas, estado);
                        },
                    });
                },
            });
            coletor.consolidarFaixa();
        }

        function buscarParaAlvoObrig(alvoObrig) {
            const saldoMaximo = maxHoras === null ? Infinity : maxHoras - minHorasLista(obrigLista, alvoObrig);
            if (saldoMaximo < -EPS) return;
            const maxExtras = maxCabemComSaldo(extraLista, saldoMaximo);
            const minExtras = alvoObrig > 0 ? 0 : 1;
            for (let alvoExtra = maxExtras; alvoExtra >= minExtras; alvoExtra--) {
                if (controle.parou() || controle.tempoEsgotado()) break;
                buscarNivel(alvoObrig, alvoExtra);
                if (coletor.nivelCheio(alvoObrig, alvoExtra)) break;
            }
        }

        if ((obrigLista.length > 0 || extraLista.length > 0) && !controle.parou()) {
            if (orcamento.explorados >= orcamento.maxNos) {
                controle.consumirNo();
            } else {
                for (
                    let alvoObrig = obrigLista.length;
                    alvoObrig >= Math.max(1, fixadas.length) && !coletor.temSolucao();
                    alvoObrig--
                ) {
                    if (controle.parou() || controle.tempoEsgotado()) break;
                    buscarParaAlvoObrig(alvoObrig);
                }
                if (
                    !fixadas.length &&
                    !coletor.temSolucao() &&
                    extraLista.length > 0 &&
                    !controle.parou() &&
                    !controle.tempoEsgotado()
                ) {
                    buscarParaAlvoObrig(0);
                }
            }
        }

        let finais = coletor.finalizar();
        if (!finais.length && gradeInicial && fixadas.every((p) => gradeInicial.some((e) => e.codigo === p.codigo)))
            finais = [gradeInicial];
        const cortadoPorTempo = controle.cortadoPorTempo;
        const cortadoPorNos = controle.cortadoPorNos;
        const truncado =
            cortadoPorTempo || cortadoPorNos || truncadoTurmas || coletor.excedeuMaxResultados || ramoSaturado;
        const confirmado = finais.length > 0 && ehOtimizacao && !cortadoPorTempo && !cortadoPorNos && !truncadoTurmas;
        const diagnostico = finais.length
            ? ''
            : diagnosticarSemResultado(preparados, {
                  truncado,
                  horarioDesconhecido: prep.horarioDesconhecido,
                  bloqueadoPorDisponibilidade: prep.bloqueadoPorDisponibilidade,
                  turnos: opcoes.turnos,
                  diasBloqueados: opcoes.diasBloqueados,
                  maxHoras,
                  estouraIndividual: prep.estouraIndividual,
              });

        return {
            grupos: finais,
            truncado,
            cortadoPorTempo,
            cortadoPorNos,
            confirmado,
            diagnostico,
            parcial: finais.length > 0 && finais.some((g) => g.length < preparados.length),
        };
    }

    function gerarGrades(pedidos, opcoes = {}) {
        const agora =
            typeof opcoes.agora === 'function'
                ? opcoes.agora
                : () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const inicioMs = agora();
        const normalizados = validarPedidos(pedidos);
        const limites = limitesBusca(opcoes);
        const orcamento = { maxNos: limites.maxNos, explorados: 0, inicioMs };
        const { grupos, truncado, cortadoPorTempo, cortadoPorNos, confirmado, diagnostico, parcial } = buscarGrades(
            normalizados,
            { ...opcoes, ...limites, agora },
            orcamento,
        );
        return {
            grupos,
            truncado,
            cortadoPorTempo,
            cortadoPorNos,
            confirmado,
            explorados: orcamento.explorados,
            diagnostico,
            parcial,
        };
    }

    return {
        parseHorario,
        horariosTurma,
        horarioVariavel,
        turmasConflitam,
        idTurma,
        idTurmaBase,
        gerarGrades,
        horarioPermitido,
        avaliarGrade,
        periodos,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GradeCalculos;
