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

    const MAX_CLAUSULAS_COREQ = 64;

    function validarCoRequisitos(valor, codigoProprio) {
        if (valor === undefined || valor === null) return null;
        if (!Array.isArray(valor) || valor.length > MAX_CLAUSULAS_COREQ) {
            throw new Error('Os co-requisitos de cada pedido devem ser uma lista de alternativas.');
        }
        if (!valor.length) return null;
        const vistas = new Set();
        const clausulas = [];
        for (const entrada of valor) {
            if (!Array.isArray(entrada) || !entrada.length) {
                throw new Error('Cada alternativa de co-requisito deve conter ao menos um código.');
            }
            const limpos = [];
            const conjunto = new Set();
            for (const item of entrada) {
                const codigo = normalizar(item);
                if (!codigo) throw new Error('Cada código de co-requisito deve ser um texto não vazio.');
                if (codigo === codigoProprio || conjunto.has(codigo)) continue;
                conjunto.add(codigo);
                limpos.push(codigo);
            }
            if (!limpos.length) return null;
            limpos.sort();
            const chave = limpos.join('\0');
            if (!vistas.has(chave)) {
                vistas.add(chave);
                clausulas.push(limpos);
            }
        }
        return clausulas.length ? clausulas : null;
    }

    function validarGruposJuntas(valor) {
        if (valor === undefined || valor === null) return [];
        if (!Array.isArray(valor) || valor.length > 20) {
            throw new Error('Informe até 20 grupos de disciplinas para cursar juntas.');
        }
        return valor.map((grupo) => {
            if (!Array.isArray(grupo) || grupo.length < 2 || grupo.length > 20) {
                throw new Error('Cada grupo de disciplinas juntas deve conter de 2 a 20 códigos.');
            }
            const vistos = new Set();
            const limpos = [];
            for (const item of grupo) {
                const codigo = normalizar(item);
                if (!codigo || vistos.has(codigo)) {
                    throw new Error('Cada grupo de disciplinas juntas deve conter códigos únicos e não vazios.');
                }
                vistos.add(codigo);
                limpos.push(codigo);
            }
            return limpos;
        });
    }

    function formatarLista(itens, conjuncao) {
        if (itens.length <= 1) return itens[0] || '';
        return `${itens.slice(0, -1).join(', ')} ${conjuncao} ${itens[itens.length - 1]}`;
    }

    function formatarCorequisitos(clausulas, rotular = (codigo) => codigo) {
        if (!Array.isArray(clausulas) || !clausulas.length) return '';
        const partes = clausulas.map((clausula) => {
            const nomes = clausula.map(rotular);
            const texto = formatarLista(nomes, 'e');
            return clausulas.length > 1 && nomes.length > 1 ? `(${texto})` : texto;
        });
        return formatarLista(partes, 'ou');
    }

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
            const coRequisitos = validarCoRequisitos(pedido.coRequisitos, codigo);
            codigos.add(codigo);
            return {
                ...pedido,
                codigo,
                obrigatoria: !!pedido.fixada || pedido.obrigatoria !== false,
                cargaHoraria,
                coRequisitos,
            };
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
            bloqueadosCoreq,
            temCorequisitos,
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
        if (
            bloqueadosCoreq &&
            bloqueadosCoreq.length &&
            bloqueadosCoreq.length === comHorarios.filter((p) => !estouraIndividual(p)).length
        ) {
            const detalhes = bloqueadosCoreq
                .slice(0, 3)
                .map(({ pedido, regras }) => `${pedido.codigo} exige ${formatarCorequisitos(regras)}`);
            const sufixo = bloqueadosCoreq.length > 3 ? ` e mais ${bloqueadosCoreq.length - 3}` : '';
            if (maxHoras !== null && bloqueadosCoreq.every((b) => b.motivo === 'horas')) {
                const limiteTexto = maxHoras.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
                return `Co-requisito ultrapassa o limite de ${limiteTexto} h: ${detalhes.join('; ')}${sufixo}. Ajuste o limite de horas ou desbloqueie o co-requisito no cartão.`;
            }
            return `Co-requisito pendente ou incompatível: ${detalhes.join('; ')}${sufixo}. Inclua a disciplina exigida ou desbloqueie o co-requisito no cartão.`;
        }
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
        if (temCorequisitos) {
            return 'Nenhuma grade atendeu simultaneamente aos co-requisitos e filtros atuais. Revise as opções ou desbloqueie um co-requisito no cartão.';
        }
        return 'Nenhuma grade não vazia foi encontrada.';
    }

    const fixadasPrimeiro = (a, b) => Number(!!b.fixada) - Number(!!a.fixada);

    function contarBits(n) {
        n -= (n >> 1) & 0x55555555;
        n = (n & 0x33333333) + ((n >> 2) & 0x33333333);
        return (((n + (n >> 4)) & 0x0f0f0f0f) * 0x01010101) >> 24;
    }

    function ordenarComCorequisitos(lista, ordenarBase) {
        if (lista.length <= 1) return [...lista].sort(ordenarBase);
        const mascaraLista = lista.reduce((m, item) => m | item.bit, 0);
        const porIdx = new Map(lista.map((item, i) => [item.bit, i]));
        const adj = lista.map((item) => {
            const vizinhos = [];
            let mask = 0;
            for (const c of item.reqClauses) mask |= c & mascaraLista;
            while (mask) {
                const lsb = mask & -mask;
                mask ^= lsb;
                const alvo = porIdx.get(lsb);
                if (alvo !== undefined) vizinhos.push(alvo);
            }
            return vizinhos;
        });
        // Tarjan: produz componentes fortemente conexas em ordem topológica reversa (dependências primeiro).
        let tempo = 0;
        const indice = new Int16Array(lista.length).fill(-1);
        const low = new Int16Array(lista.length);
        const naPilha = new Uint8Array(lista.length);
        const pilha = [];
        const componentes = [];
        const compDe = new Int16Array(lista.length);
        function dfs(u) {
            indice[u] = low[u] = tempo++;
            pilha.push(u);
            naPilha[u] = 1;
            for (const v of adj[u]) {
                if (indice[v] === -1) {
                    dfs(v);
                    if (low[v] < low[u]) low[u] = low[v];
                } else if (naPilha[v] && indice[v] < low[u]) {
                    low[u] = indice[v];
                }
            }
            if (low[u] === indice[u]) {
                const id = componentes.length;
                const grupo = [];
                while (true) {
                    const w = pilha.pop();
                    naPilha[w] = 0;
                    compDe[w] = id;
                    grupo.push(lista[w]);
                    if (w === u) break;
                }
                grupo.sort(ordenarBase);
                componentes.push(grupo);
            }
        }
        for (let i = 0; i < lista.length; i++) if (indice[i] === -1) dfs(i);
        // Ordenação topológica por Kahn sobre o DAG de SCCs, desempatando por ordenarBase.
        const grau = new Int16Array(componentes.length);
        const rev = Array.from({ length: componentes.length }, () => new Set());
        for (let u = 0; u < lista.length; u++) {
            for (const v of adj[u]) {
                if (compDe[u] !== compDe[v] && !rev[compDe[v]].has(compDe[u])) {
                    rev[compDe[v]].add(compDe[u]);
                    grau[compDe[u]]++;
                }
            }
        }
        const rank = new Int16Array(componentes.length);
        const prontos = [];
        for (let c = 0; c < componentes.length; c++) if (grau[c] === 0) prontos.push(c);
        let ordemAtual = 0;
        while (prontos.length) {
            prontos.sort((a, b) => ordenarBase(componentes[a][0], componentes[b][0]));
            const c = prontos.shift();
            rank[c] = ordemAtual++;
            for (const dep of rev[c]) {
                if (--grau[dep] === 0) prontos.push(dep);
            }
        }
        return [...lista].sort((a, b) => {
            const p = fixadasPrimeiro(a, b) || Number(!!b.forcada) - Number(!!a.forcada);
            if (p) return p;
            const ca = compDe[porIdx.get(a.bit)];
            const cb = compDe[porIdx.get(b.bit)];
            return rank[ca] - rank[cb] || ordenarBase(a, b);
        });
    }

    function compilarCorequisitos(preparados, ativosOriginais, fixadas, gruposJuntas, maxHoras, usaDatas, controle) {
        const juntosPorCodigo = new Map();
        for (const grupo of gruposJuntas) {
            for (const codigo of grupo) {
                let set = juntosPorCodigo.get(codigo);
                if (!set) juntosPorCodigo.set(codigo, (set = new Set()));
                for (const outro of grupo) if (outro !== codigo) set.add(outro);
            }
        }
        const regrasPorCodigo = new Map();
        for (const p of preparados) {
            const juntos = juntosPorCodigo.get(p.codigo);
            const sigaa = p.coRequisitos;
            if ((!juntos || !juntos.size) && (!sigaa || !sigaa.length)) continue;
            const extras = juntos ? [...juntos] : [];
            const base = sigaa && sigaa.length ? sigaa : [[]];
            const combinadas = base.map((cl) => [...new Set([...cl, ...extras])].sort());
            regrasPorCodigo.set(p.codigo, combinadas);
        }
        if (!regrasPorCodigo.size) return null;

        const cacheConflitoTotal = new Map();
        const todosConflitam = (a, b) => {
            if (a === b) return false;
            const chave = a.ordem < b.ordem ? `${a.ordem}:${b.ordem}` : `${b.ordem}:${a.ordem}`;
            if (cacheConflitoTotal.has(chave)) return cacheConflitoTotal.get(chave);
            if (!mascarasConflitam(a.slotsMask, b.slotsMask)) {
                cacheConflitoTotal.set(chave, false);
                return false;
            }
            const produto = a.horarios.length * b.horarios.length;
            if (produto > 2500 || controle.parou()) {
                cacheConflitoTotal.set(chave, false);
                return false;
            }
            let total = true;
            for (let i = 0; i < a.horarios.length && total; i++) {
                for (let j = 0; j < b.horarios.length; j++) {
                    if (controle.tickPesado()) {
                        cacheConflitoTotal.set(chave, false);
                        return false;
                    }
                    if (!horariosConflitam(a.horarios[i], b.horarios[j], usaDatas)) {
                        total = false;
                        break;
                    }
                }
            }
            cacheConflitoTotal.set(chave, total);
            return total;
        };

        const viaveis = new Map(ativosOriginais.map((p) => [p.codigo, p]));
        const eliminadosPorFixada = new Set();
        if (fixadas.length && !controle.parou()) {
            for (const [codigo, p] of [...viaveis]) {
                if (p.fixada) continue;
                if (fixadas.some((f) => todosConflitam(p, f))) {
                    viaveis.delete(codigo);
                    eliminadosPorFixada.add(codigo);
                }
            }
        }

        const clausulasPorCodigo = new Map();
        for (const [codigo, regras] of regrasPorCodigo) clausulasPorCodigo.set(codigo, regras);
        const bloqueadosCoreq = [];
        const motivoPorCodigo = new Map();
        let mudou = true;
        while (mudou && !controle.parou()) {
            mudou = false;
            for (const [codigo, p] of [...viaveis]) {
                if (!regrasPorCodigo.has(codigo)) continue;
                const pesoBase = pesoPedido(p);
                const sobreviventes = [];
                let falhouHoras = false;
                let falhouOutro = false;
                for (const cl of clausulasPorCodigo.get(codigo)) {
                    let ok = true;
                    let somaHoras = pesoBase;
                    let motivoHoras = false;
                    let motivoOutro = false;
                    for (let i = 0; i < cl.length; i++) {
                        const req = viaveis.get(cl[i]);
                        if (!req) {
                            ok = false;
                            if (motivoPorCodigo.get(cl[i]) === 'horas') motivoHoras = true;
                            else motivoOutro = true;
                            continue;
                        }
                        if (todosConflitam(p, req)) {
                            ok = false;
                            motivoOutro = true;
                            break;
                        }
                        if (maxHoras !== null) {
                            somaHoras += pesoPedido(req);
                            if (somaHoras > maxHoras + EPS) {
                                ok = false;
                                motivoHoras = true;
                                break;
                            }
                        }
                        for (let j = 0; j < i; j++) {
                            const reqAnterior = viaveis.get(cl[j]);
                            if (reqAnterior && todosConflitam(req, reqAnterior)) {
                                ok = false;
                                motivoOutro = true;
                                break;
                            }
                        }
                        if (motivoOutro) break;
                    }
                    if (ok) sobreviventes.push(cl);
                    else if (motivoHoras && !motivoOutro) falhouHoras = true;
                    else falhouOutro = true;
                }
                clausulasPorCodigo.set(codigo, sobreviventes);
                if (!sobreviventes.length) {
                    viaveis.delete(codigo);
                    const motivo = falhouHoras && !falhouOutro ? 'horas' : 'indisponivel';
                    motivoPorCodigo.set(codigo, motivo);
                    bloqueadosCoreq.push({ pedido: p, regras: regrasPorCodigo.get(codigo), motivo });
                    mudou = true;
                }
            }
        }

        const forcadosCodigos = new Set(fixadas.map((p) => p.codigo));
        const preparadoPorCodigo = new Map(preparados.map((p) => [p.codigo, p]));
        if (forcadosCodigos.size && !controle.parou()) {
            let expandiu = true;
            while (expandiu) {
                expandiu = false;
                for (const codigo of [...forcadosCodigos]) {
                    if (!viaveis.has(codigo)) {
                        const p = preparadoPorCodigo.get(codigo);
                        const regras = regrasPorCodigo.get(codigo);
                        if (p?.fixada && regras) {
                            if (motivoPorCodigo.get(codigo) === 'horas') {
                                throw new Error(
                                    `Turma fixada de ${codigo} e seu co-requisito (${formatarCorequisitos(regras)}) ultrapassam o limite de horas. Ajuste o limite, desafixe a turma ou desbloqueie o co-requisito.`,
                                );
                            }
                            throw new Error(
                                `Turma fixada de ${codigo} exige ${formatarCorequisitos(regras)}, que está indisponível ou conflita. Inclua a disciplina exigida, ajuste os filtros ou desbloqueie o co-requisito.`,
                            );
                        }
                        const detalhe = eliminadosPorFixada.has(codigo)
                            ? 'conflita com outra turma fixada'
                            : 'está indisponível ou conflita';
                        throw new Error(
                            `Co-requisito ${codigo}, exigido pelas turmas fixadas, ${detalhe}. Ajuste os filtros, desafixe a turma ou desbloqueie o co-requisito.`,
                        );
                    }
                    if (regrasPorCodigo.has(codigo)) {
                        const sobreviventes = clausulasPorCodigo.get(codigo);
                        const comuns = sobreviventes[0].filter((c) => sobreviventes.every((cl) => cl.includes(c)));
                        for (const c of comuns) {
                            if (!forcadosCodigos.has(c)) {
                                forcadosCodigos.add(c);
                                expandiu = true;
                            }
                        }
                    }
                }
            }
            if (maxHoras !== null) {
                let soma = 0;
                for (const c of forcadosCodigos) soma += pesoPedido(viaveis.get(c));
                if (soma > maxHoras + EPS) {
                    throw new Error(
                        'As turmas fixadas e seus co-requisitos ultrapassam o limite de horas. Ajuste o limite, desafixe a turma ou desbloqueie o co-requisito.',
                    );
                }
            }
        }

        const ativos = [...viaveis.values()];
        const bitPorCodigo = new Map();
        ativos.forEach((item, idx) => {
            item.bit = 1 << idx;
            bitPorCodigo.set(item.codigo, item.bit);
        });
        let obrigMask = 0;
        let extraMask = 0;
        let forcadosMask = 0;
        let forcadasObrig = 0;
        let forcadasExtra = 0;
        for (const item of ativos) {
            const sobreviventes = clausulasPorCodigo.get(item.codigo) || [];
            item.reqClauses = sobreviventes.map((cl) => cl.reduce((m, c) => m | bitPorCodigo.get(c), 0));
            item.reqAll = item.reqClauses.length ? item.reqClauses.reduce((a, b) => a & b) : 0;
            item.forcada = forcadosCodigos.has(item.codigo);
            item.dependentes = [];
            if (item.obrigatoria) {
                obrigMask |= item.bit;
                if (item.forcada) forcadasObrig++;
            } else {
                extraMask |= item.bit;
                if (item.forcada) forcadasExtra++;
            }
            if (item.forcada) forcadosMask |= item.bit;
        }
        for (const item of ativos) {
            let refs = 0;
            for (const c of item.reqClauses) refs |= c;
            while (refs) {
                const lsb = refs & -refs;
                refs ^= lsb;
                ativos[31 - Math.clz32(lsb)].dependentes.push(item);
            }
        }
        for (const item of ativos) item.temVinculo = item.reqClauses.length > 0 || item.dependentes.length > 0;

        const regraSatisfazivel = (item, mask) => {
            const cl = item.reqClauses;
            for (let i = 0; i < cl.length; i++) if ((cl[i] & mask) === cl[i]) return true;
            return cl.length === 0;
        };
        const todasSatisfeitas = (chosenMask) => {
            let m = chosenMask;
            while (m) {
                const lsb = m & -m;
                m ^= lsb;
                if (!regraSatisfazivel(ativos[31 - Math.clz32(lsb)], chosenMask)) return false;
            }
            return true;
        };

        return {
            ativos,
            todosMask: (1 << ativos.length) - 1,
            obrigMask,
            extraMask,
            forcadosMask,
            forcadasObrig,
            forcadasExtra,
            bloqueadosCoreq,
            regraSatisfazivel,
            regraSatisfeita: regraSatisfazivel,
            todasSatisfeitas,
        };
    }

    function encontrarGradeInicialCoreq(ativos, coreq, estado, controle) {
        if (controle.parou() || controle.orcamento.maxNos < 100 || !ativos.length) return null;
        const ordemInicial = [...ativos].sort(
            (a, b) =>
                fixadasPrimeiro(a, b) ||
                Number(!!b.forcada) - Number(!!a.forcada) ||
                (b.obrigatoria ? 1 : 0) - (a.obrigatoria ? 1 : 0) ||
                a.horarios.length - b.horarios.length ||
                a.ordem - b.ordem,
        );
        let chosenMask = 0;
        const usadas = [];

        const tentarFecho = (sementeMask) => {
            let alvo = chosenMask | sementeMask;
            let expandiu = true;
            while (expandiu) {
                expandiu = false;
                let m = alvo;
                while (m) {
                    const lsb = m & -m;
                    m ^= lsb;
                    const u = ativos[31 - Math.clz32(lsb)];
                    if (!u.reqClauses.length || coreq.regraSatisfeita(u, alvo)) continue;
                    let melhorCl = null;
                    let melhorNovos = Infinity;
                    for (const cl of u.reqClauses) {
                        const novos = contarBits(cl & ~alvo);
                        if (novos < melhorNovos) {
                            melhorNovos = novos;
                            melhorCl = cl;
                        }
                    }
                    if (melhorCl === null) return false;
                    alvo |= melhorCl;
                    expandiu = true;
                }
            }
            const novosMask = alvo & ~chosenMask;
            if (!novosMask) return true;
            const itens = [];
            let somaHoras = 0;
            let m = novosMask;
            while (m) {
                const lsb = m & -m;
                m ^= lsb;
                const u = ativos[31 - Math.clz32(lsb)];
                somaHoras += pesoPedido(u);
                itens.push(u);
            }
            if (somaHoras > estado.saldoHoras() + EPS) return false;
            itens.sort((a, b) => a.horarios.length - b.horarios.length || a.ordem - b.ordem);
            const adicionadas = [];
            for (const u of itens) {
                if (controle.parou()) break;
                let escolhido = null;
                for (const h of u.horarios) {
                    if (!estado.conflita(h)) {
                        escolhido = h;
                        break;
                    }
                    if (controle.parou()) break;
                }
                if (!escolhido || controle.consumirNo() !== 'ok') break;
                const carga = pesoPedido(u);
                estado.ocupar(escolhido, carga);
                adicionadas.push({ codigo: u.codigo, ordem: u.ordem, horario: escolhido, carga });
            }
            if (adicionadas.length !== itens.length) {
                for (let i = adicionadas.length - 1; i >= 0; i--) {
                    estado.desocupar(adicionadas[i].horario, adicionadas[i].carga);
                }
                return false;
            }
            chosenMask |= novosMask;
            usadas.push(...adicionadas);
            return true;
        };

        let ok = true;
        if (coreq.forcadosMask) ok = tentarFecho(coreq.forcadosMask);
        if (ok) {
            for (const pedido of ordemInicial) {
                if (controle.parou()) break;
                if (chosenMask & pedido.bit) continue;
                tentarFecho(pedido.bit);
            }
        }
        for (let i = usadas.length - 1; i >= 0; i--) estado.desocupar(usadas[i].horario, usadas[i].carga);
        if (!ok || !usadas.length || !coreq.todasSatisfeitas(chosenMask)) return null;
        usadas.sort((a, b) => a.ordem - b.ordem);
        return usadas.map((u) => ({ codigo: u.codigo, turmas: u.horario.turmas }));
    }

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
        const { preparados, usaDatas, truncadoTurmas } = prep;
        let { ativos } = prep;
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
        const coreq = compilarCorequisitos(
            preparados,
            ativos,
            fixadas,
            opcoes.gruposJuntas || [],
            maxHoras,
            usaDatas,
            controle,
        );
        if (coreq) ativos = coreq.ativos;
        const estado = criarEstadoSemana(usaDatas, maxHoras, controle);

        // Guarda uma grade viável cedo (dentro do mesmo prazo) antes da análise de conflitos e da busca completa
        const gradeInicial = coreq
            ? encontrarGradeInicialCoreq(ativos, coreq, estado, controle)
            : encontrarGradeInicial(ativos, estado, controle);
        analisarConflitos(ativos, usaDatas, controle);

        const ordenarBusca = (a, b) =>
            fixadasPrimeiro(a, b) ||
            b.conflitosTotais - a.conflitosTotais ||
            (b.conflitosParciais > 0 ? 1 : 0) - (a.conflitosParciais > 0 ? 1 : 0) ||
            a.horarios.length - b.horarios.length ||
            b.conflitosParciais - a.conflitosParciais ||
            a.ordem - b.ordem;
        const obrigLista = coreq
            ? ordenarComCorequisitos(
                  ativos.filter((p) => p.obrigatoria),
                  ordenarBusca,
              )
            : ativos.filter((p) => p.obrigatoria).sort(ordenarBusca);
        const extraLista = coreq
            ? ordenarComCorequisitos(
                  ativos.filter((p) => !p.obrigatoria),
                  ordenarBusca,
              )
            : ativos.filter((p) => !p.obrigatoria).sort(ordenarBusca);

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
        const resumoViaveis = (arr, inicio, faltam, saldo, mask = -1) => {
            if (faltam <= 0) return 0;
            if (arr.length - inicio < faltam) return null;
            let qtd = 0;
            const pesos = maxHoras !== null ? [] : null;
            for (let k = inicio; k < arr.length; k++) {
                if (controle.parou()) return null;
                const item = arr[k];
                if (mask !== -1 && !(mask & item.bit)) continue;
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
        const extraFechoMelhoraGrade = (semente, chosenMask, omitidasMask) => {
            const espaco = chosenMask | omitidasMask;
            let alvo = chosenMask | semente.bit;
            let expandiu = true;
            while (expandiu) {
                expandiu = false;
                let m = alvo;
                while (m) {
                    const lsb = m & -m;
                    m ^= lsb;
                    const u = ativos[31 - Math.clz32(lsb)];
                    if (!u.reqClauses.length || coreq.regraSatisfeita(u, alvo)) continue;
                    let melhor = null;
                    let melhorQtd = Infinity;
                    for (const cl of u.reqClauses) {
                        if ((cl & espaco) !== cl) continue;
                        const qtd = contarBits(cl & ~alvo);
                        if (qtd < melhorQtd) {
                            melhorQtd = qtd;
                            melhor = cl;
                        }
                    }
                    if (melhor === null) return false;
                    alvo |= melhor;
                    expandiu = true;
                }
            }
            const novosMask = alvo & ~chosenMask;
            const qtdNovos = contarBits(novosMask);
            if (!qtdNovos || qtdNovos > 4) return false;
            const itens = [];
            let somaHoras = 0;
            let m = novosMask;
            while (m) {
                const lsb = m & -m;
                m ^= lsb;
                const u = ativos[31 - Math.clz32(lsb)];
                somaHoras += pesoPedido(u);
                itens.push(u);
            }
            if (somaHoras > estado.saldoHoras() + EPS) return false;
            const diasAntes = ordenar === 'menos-dias' ? estado.dias() : 0;
            const janelasAntes = ordenar === 'menos-janelas' ? estado.janelas() : 0;
            const mediaAntes = ordenar === 'mais-cedo' ? estado.mediaInicio : 0;
            let tentativas = 0;
            const cabe = (pos) => {
                if (controle.parou() || ++tentativas > 256) return false;
                if (pos === itens.length) {
                    if (ordenar === 'menos-dias') return estado.dias() <= diasAntes;
                    if (ordenar === 'menos-janelas') return estado.janelas() <= janelasAntes;
                    if (ordenar === 'mais-cedo') return estado.mediaInicio <= mediaAntes + EPS;
                    return true;
                }
                const u = itens[pos];
                const carga = pesoPedido(u);
                for (let i = 0; i < u.horarios.length; i++) {
                    const h = u.horarios[i];
                    if (estado.conflita(h)) continue;
                    estado.ocupar(h, carga);
                    const ok = cabe(pos + 1);
                    estado.desocupar(h, carga);
                    if (ok) return true;
                }
                return false;
            };
            return cabe(0);
        };
        const extraMelhoraGrade = (item, chosenMask = 0, omitidasMask = 0) => {
            if (coreq && !coreq.regraSatisfeita(item, chosenMask)) {
                return extraFechoMelhoraGrade(item, chosenMask, omitidasMask);
            }
            return (
                estado.cabeHoras(item) &&
                item.horarios.some((h) => !controle.parou() && !estado.conflita(h) && !estado.pioraCriterio(h, ordenar))
            );
        };
        const podeOmitirExtra = (item, compativeisItem, lista, aPartirDe, qtdFuturas, saldo) => {
            if (coreq && item.temVinculo) return true;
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

        const propagar = coreq
            ? (chosenMask, availMask, forcedMask, faltamObrig, faltamExtra) => {
                  let mudou = true;
                  while (mudou) {
                      mudou = false;
                      if ((forcedMask & availMask) !== forcedMask) return null;
                      let ativosReq = chosenMask | forcedMask;
                      while (ativosReq) {
                          const lsb = ativosReq & -ativosReq;
                          ativosReq ^= lsb;
                          const u = ativos[31 - Math.clz32(lsb)];
                          const clausulas = u.reqClauses;
                          if (!clausulas.length) continue;
                          let inter = -1;
                          for (let i = 0; i < clausulas.length; i++) {
                              const c = clausulas[i];
                              if ((c & availMask) === c) inter &= c;
                          }
                          if (inter === -1) return null;
                          if ((forcedMask & inter) !== inter) {
                              forcedMask |= inter;
                              if ((forcedMask & availMask) !== forcedMask) return null;
                              mudou = true;
                          }
                      }
                      let indecisos = availMask & ~chosenMask;
                      while (indecisos) {
                          const lsb = indecisos & -indecisos;
                          indecisos ^= lsb;
                          const u = ativos[31 - Math.clz32(lsb)];
                          if (!u.reqClauses.length) continue;
                          if (!coreq.regraSatisfazivel(u, availMask)) {
                              if (forcedMask & lsb) return null;
                              availMask ^= lsb;
                              mudou = true;
                          }
                      }
                  }
                  const pendentes = forcedMask & ~chosenMask;
                  const disponiveis = availMask & ~chosenMask;
                  if (contarBits(pendentes & coreq.obrigMask) > faltamObrig) return null;
                  if (contarBits(pendentes & coreq.extraMask) > faltamExtra) return null;
                  if (contarBits(disponiveis & coreq.obrigMask) < faltamObrig) return null;
                  if (contarBits(disponiveis & coreq.extraMask) < faltamExtra) return null;
                  if (pendentes) {
                      let horasForcadas = 0;
                      const saldo = estado.saldoHoras();
                      let m = pendentes;
                      while (m) {
                          const lsb = m & -m;
                          m ^= lsb;
                          const u = ativos[31 - Math.clz32(lsb)];
                          if (maxHoras !== null) {
                              horasForcadas += pesoPedido(u);
                              if (horasForcadas > saldo + EPS) return null;
                          }
                          if (!temHorarioCompativel(u)) return null;
                          if (controle.parou()) return null;
                      }
                  }
                  return { availMask, forcedMask };
              }
            : null;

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
            let availInicial = -1;
            let forcedInicial = 0;
            if (coreq) {
                const inicial = propagar(0, coreq.todosMask, coreq.forcadosMask, alvoObrig, alvoExtra);
                if (!inicial) return;
                availInicial = inicial.availMask;
                forcedInicial = inicial.forcedMask;
            }

            const alvoTotal = alvoObrig + alvoExtra;
            let limiteNosRamo = Infinity;
            let limiteTempoRamo = Infinity;
            let cortouRamo = false;
            let dividiuNaRaiz = false;

            function escolher(lista, indice, escolhidas, alvo, opts, chosenMask = 0, availMask = -1, forcedMask = 0) {
                if (coletor.atingiuLimitePadrao()) {
                    coletor.marcarExcedeu();
                    return;
                }
                if (controle.parou() || cortouRamo) return;
                const faltam = alvo - escolhidas;
                const restantes = lista.length - indice;
                if (restantes < faltam) return;
                if (faltam === 0) {
                    opts.aoCompletar(indice, chosenMask, availMask, forcedMask);
                    return;
                }
                const saldo = estado.saldoHoras();
                const minAtual = resumoViaveis(lista, indice, faltam, saldo, coreq ? availMask : -1);
                if (minAtual === null) return;
                if (
                    opts.extraAlvo > 0 &&
                    resumoViaveis(extraLista, 0, opts.extraAlvo, saldo - minAtual, coreq ? availMask : -1) === null
                )
                    return;
                if (!coletor.podeContinuar(estado, lista, indice, faltam, opts.extraAlvo, alvoObrig, alvoTotal)) return;
                if (opts.puladas && opts.puladas.length) {
                    for (let p = 0; p < opts.puladas.length; p++) {
                        const omitida = opts.puladas[p];
                        if (coreq && !(availMask & omitida.bit)) continue;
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
                if (coreq && !(availMask & item.bit)) {
                    if (forcedMask & item.bit) return;
                    escolher(lista, indice + 1, escolhidas, alvo, opts, chosenMask, availMask, forcedMask);
                    return;
                }
                const obrigatorioAgora = Boolean(coreq && forcedMask & item.bit);
                let podePular = !item.fixada && !obrigatorioAgora && restantes - 1 >= faltam;
                const carga = pesoPedido(item);
                const compativeis = horariosCompativeis(item);
                if (controle.parou()) return;
                if (!compativeis.length) {
                    if (podePular) {
                        let proxAvail = availMask;
                        let proxForced = forcedMask;
                        if (coreq) {
                            const fObrig = opts.ehExtra ? 0 : faltam;
                            const fExtra = opts.ehExtra ? faltam : opts.extraAlvo;
                            const prox = propagar(chosenMask, availMask & ~item.bit, forcedMask, fObrig, fExtra);
                            if (!prox) return;
                            proxAvail = prox.availMask;
                            proxForced = prox.forcedMask;
                        }
                        if (opts.puladas) opts.puladas.push(item);
                        escolher(lista, indice + 1, escolhidas, alvo, opts, chosenMask, proxAvail, proxForced);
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
                        let proxAvail = availMask;
                        let proxForced = forcedMask;
                        let seguir = true;
                        if (coreq) {
                            const fObrig = opts.ehExtra ? 0 : faltam;
                            const fExtra = opts.ehExtra ? faltam : opts.extraAlvo;
                            const prox = propagar(chosenMask, availMask & ~item.bit, forcedMask, fObrig, fExtra);
                            if (prox) {
                                proxAvail = prox.availMask;
                                proxForced = prox.forcedMask;
                            } else seguir = false;
                        }
                        if (seguir) {
                            if (opts.puladas) opts.puladas.push(item);
                            escolher(lista, indice + 1, escolhidas, alvo, optsFilho, chosenMask, proxAvail, proxForced);
                            if (opts.puladas) opts.puladas.pop();
                        }
                    } else {
                        const horario = compativeis[i];
                        estado.ocupar(horario, carga);
                        const proxChosen = coreq ? chosenMask | item.bit : 0;
                        let proxAvail = availMask;
                        let proxForced = forcedMask;
                        let seguir = true;
                        if (coreq) {
                            const fObrig = opts.ehExtra ? 0 : faltam - 1;
                            const fExtra = opts.ehExtra ? faltam - 1 : opts.extraAlvo;
                            const prox = propagar(proxChosen, availMask, forcedMask | item.reqAll, fObrig, fExtra);
                            if (prox) {
                                proxAvail = prox.availMask;
                                proxForced = prox.forcedMask;
                            } else seguir = false;
                        }
                        if (seguir) {
                            escolhas.push({
                                codigo: item.codigo,
                                ordem: item.ordem,
                                obrigatoria: item.obrigatoria,
                                horario,
                            });
                            escolher(
                                lista,
                                indice + 1,
                                escolhidas + 1,
                                alvo,
                                optsFilho,
                                proxChosen,
                                proxAvail,
                                proxForced,
                            );
                            escolhas.pop();
                        }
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

            escolher(
                obrigLista,
                0,
                0,
                alvoObrig,
                {
                    raiz: alvoObrig > 0,
                    extraAlvo: alvoExtra,
                    ehExtra: false,
                    puladas: null,
                    aoCompletar: (_indiceObrig, chosenMask, availMask, forcedMask) => {
                        let avail = availMask;
                        let forced = forcedMask;
                        if (coreq) {
                            avail &= ~(coreq.obrigMask & ~chosenMask);
                            const prox = propagar(chosenMask, avail, forced, 0, alvoExtra);
                            if (!prox) return;
                            avail = prox.availMask;
                            forced = prox.forcedMask;
                        }
                        if (!extraLista.length) {
                            if (!coreq || ((forced & chosenMask) === forced && coreq.todasSatisfeitas(chosenMask))) {
                                coletor.registrar(escolhas, estado);
                            }
                            return;
                        }
                        let viaveis = [];
                        for (const e of extraLista) {
                            if (coreq && !(avail & e.bit)) continue;
                            if (estado.cabeHoras(e) && temHorarioCompativel(e)) viaveis.push(e);
                            else if (coreq) avail &= ~e.bit;
                            if (controle.parou()) return;
                        }
                        if (coreq) {
                            const prox = propagar(chosenMask, avail, forced, 0, alvoExtra);
                            if (!prox) return;
                            avail = prox.availMask;
                            forced = prox.forcedMask;
                            viaveis = viaveis.filter((e) => (avail & e.bit) !== 0);
                        }
                        if (viaveis.length < alvoExtra) return;
                        if (alvoExtra === 0) {
                            if (coreq && ((forced & chosenMask) !== forced || !coreq.todasSatisfeitas(chosenMask)))
                                return;
                            const omitidasMask = coreq ? viaveis.reduce((m, e) => m | e.bit, 0) : 0;
                            if (
                                !viaveis.some((e) => extraMelhoraGrade(e, chosenMask, omitidasMask)) &&
                                !controle.parou()
                            )
                                coletor.registrar(escolhas, estado);
                            return;
                        }
                        const todosViaveisMask = coreq ? viaveis.reduce((m, e) => m | e.bit, 0) : 0;
                        const puladas = [];
                        escolher(
                            viaveis,
                            0,
                            0,
                            alvoExtra,
                            {
                                raiz: !dividiuNaRaiz,
                                extraAlvo: 0,
                                ehExtra: true,
                                puladas,
                                aoCompletar: (indice, chosenFim, _availFim, forcedFim) => {
                                    if (coreq) {
                                        if ((forcedFim & chosenFim) !== forcedFim || !coreq.todasSatisfeitas(chosenFim))
                                            return;
                                        const omitidasMask = todosViaveisMask & ~chosenFim;
                                        for (let k = 0; k < viaveis.length; k++) {
                                            const cand = viaveis[k];
                                            if (chosenFim & cand.bit) continue;
                                            if (extraMelhoraGrade(cand, chosenFim, omitidasMask)) return;
                                            if (controle.parou()) return;
                                        }
                                        coletor.registrar(escolhas, estado);
                                        return;
                                    }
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
                            },
                            chosenMask,
                            avail,
                            forced,
                        );
                    },
                },
                0,
                availInicial,
                forcedInicial,
            );
            coletor.consolidarFaixa();
        }

        function buscarParaAlvoObrig(alvoObrig) {
            const saldoMaximo = maxHoras === null ? Infinity : maxHoras - minHorasLista(obrigLista, alvoObrig);
            if (saldoMaximo < -EPS) return;
            const maxExtras = maxCabemComSaldo(extraLista, saldoMaximo);
            const minExtras = Math.max(alvoObrig > 0 ? 0 : 1, coreq ? coreq.forcadasExtra : 0);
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
                const minObrig = coreq ? coreq.forcadasObrig : fixadas.length;
                for (
                    let alvoObrig = obrigLista.length;
                    alvoObrig >= Math.max(1, minObrig) && !coletor.temSolucao();
                    alvoObrig--
                ) {
                    if (controle.parou() || controle.tempoEsgotado()) break;
                    buscarParaAlvoObrig(alvoObrig);
                }
                if (
                    !minObrig &&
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
                  bloqueadosCoreq: coreq?.bloqueadosCoreq || [],
                  temCorequisitos: Boolean(coreq),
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
        const gruposJuntas = validarGruposJuntas(opcoes.gruposJuntas);
        const limites = limitesBusca(opcoes);
        const orcamento = { maxNos: limites.maxNos, explorados: 0, inicioMs };
        const { grupos, truncado, cortadoPorTempo, cortadoPorNos, confirmado, diagnostico, parcial } = buscarGrades(
            normalizados,
            { ...opcoes, ...limites, gruposJuntas, agora },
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
        formatarCorequisitos,
        horarioPermitido,
        avaliarGrade,
        periodos,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GradeCalculos;
