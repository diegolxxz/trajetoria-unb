/* Cálculos de grade sem dependência da interface ou da rede. */
const GradeCalculos = (() => {
    const periodos = [
        ['M1', 480, 535],
        ['M2', 535, 590],
        ['M3', 600, 655],
        ['M4', 655, 710],
        ['M5', 720, 775],
        ['T1', 775, 830],
        ['T2', 840, 895],
        ['T3', 895, 950],
        ['T4', 960, 1015],
        ['T5', 1015, 1070],
        ['T6', 1080, 1135],
        ['N1', 1140, 1190],
        ['N2', 1190, 1240],
        ['N3', 1250, 1300],
        ['N4', 1300, 1350],
    ].map(([periodo, inicio, fim]) => Object.freeze({ periodo, inicio, fim }));
    Object.freeze(periodos);
    const porPeriodo = new Map(periodos.map((p) => [p.periodo, p]));
    const indicePorPeriodo = new Map(periodos.map((p, i) => [p.periodo, i]));

    function parseHorario(entrada) {
        const partes = Array.isArray(entrada) ? entrada : [entrada];
        const invalidos = [];
        const unicos = new Map();
        for (const parte of partes) {
            if (typeof parte !== 'string' || !parte.trim()) {
                invalidos.push(typeof parte === 'string' ? parte : String(parte ?? ''));
                continue;
            }
            for (const token of parte.split(/[\s·]+/).filter(Boolean)) {
                const match = /^([1-7]+)([MTN])([1-6]+)$/i.exec(token);
                if (!match || [...match[3]].some((s) => !porPeriodo.has(match[2].toUpperCase() + s))) {
                    invalidos.push(token);
                    continue;
                }
                for (const dia of match[1]) {
                    for (const slot of match[3]) {
                        const periodo = match[2].toUpperCase() + slot;
                        unicos.set(dia + periodo, { dia: Number(dia), ...porPeriodo.get(periodo) });
                    }
                }
            }
        }
        const blocos = [...unicos.values()].sort((a, b) => a.dia - b.dia || a.inicio - b.inicio);
        return { valido: blocos.length > 0 && invalidos.length === 0, blocos, invalidos };
    }

    function normalizar(valor) {
        return String(valor ?? '')
            .trim()
            .replace(/\s+/g, ' ');
    }

    const DIA_MS = 86400000;

    function dataUtcMs(iso) {
        if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
        const ms = Date.parse(`${iso}T00:00:00Z`);
        return Number.isFinite(ms) ? ms : null;
    }

    function diaOcorreNoIntervalo(dia, inicioMs, fimMs) {
        if (inicioMs == null || fimMs == null) return true;
        if (fimMs < inicioMs) return false;
        const span = Math.round((fimMs - inicioMs) / DIA_MS);
        if (span >= 6) return true;
        const inicioDia = new Date(inicioMs).getUTCDay();
        const alvo = dia - 1;
        return (alvo - inicioDia + 7) % 7 <= span;
    }

    function intervalosConflitam(dia, aInicio, aFim, bInicio, bFim) {
        if (aInicio == null || aFim == null || bInicio == null || bFim == null) return true;
        const inicio = Math.max(aInicio, bInicio);
        const fim = Math.min(aFim, bFim);
        if (inicio > fim) return false;
        return diaOcorreNoIntervalo(dia, inicio, fim);
    }

    function intervalosContiguos(lista) {
        if (lista.length <= 1) return true;
        const ordenados = [...lista].sort((a, b) => (a.inicioMs ?? -Infinity) - (b.inicioMs ?? -Infinity));
        for (let i = 1; i < ordenados.length; i++) {
            const ant = ordenados[i - 1];
            const atu = ordenados[i];
            if (ant.fimMs == null || atu.inicioMs == null) return false;
            if (atu.inicioMs - ant.fimMs > DIA_MS) return false;
        }
        return true;
    }

    function unirIntervalos(lista) {
        const validos = lista
            .filter((iv) => iv.inicioMs != null && iv.fimMs != null)
            .sort((a, b) => a.inicioMs - b.inicioMs || a.fimMs - b.fimMs);
        const unidos = [];
        for (const iv of validos) {
            const ultimo = unidos.at(-1);
            if (ultimo && iv.inicioMs <= ultimo.fimMs + DIA_MS) {
                if (iv.fimMs > ultimo.fimMs) {
                    ultimo.fim = iv.fim;
                    ultimo.fimMs = iv.fimMs;
                }
            } else {
                unidos.push({ inicio: iv.inicio, fim: iv.fim, inicioMs: iv.inicioMs, fimMs: iv.fimMs });
            }
        }
        return unidos.map(({ inicio, fim }) => ({ inicio, fim }));
    }

    function horariosTurma(turma) {
        const listaPeriodos = Array.isArray(turma?.horariosPeriodos) ? turma.horariosPeriodos : [];
        if (!listaPeriodos.length) {
            const parse = parseHorario(turma?.horarios);
            const faixas = parse.blocos.map((b) => ({
                ...b,
                chave: b.dia + b.periodo,
                inicioData: null,
                fimData: null,
                inicioMs: null,
                fimMs: null,
            }));
            return {
                valido: parse.valido,
                temDatas: false,
                variavel: false,
                faixas,
                blocos: parse.blocos.map((b) => ({ ...b, parcial: false, periodos: [] })),
                invalidos: parse.invalidos,
            };
        }
        const invalidos = [];
        const faixas = [];
        const porChave = new Map();
        let algumValido = false;
        for (let idx = 0; idx < listaPeriodos.length; idx++) {
            const bloco = listaPeriodos[idx];
            const parse = parseHorario(bloco?.horarios);
            if (parse.invalidos.length) invalidos.push(...parse.invalidos);
            if (!parse.valido) continue;
            algumValido = true;
            const inicioData = typeof bloco?.inicio === 'string' ? bloco.inicio : null;
            const fimData = typeof bloco?.fim === 'string' ? bloco.fim : null;
            const inicioMs = dataUtcMs(inicioData);
            const fimMs = dataUtcMs(fimData);
            for (const b of parse.blocos) {
                const chave = b.dia + b.periodo;
                faixas.push({ ...b, chave, inicioData, fimData, inicioMs, fimMs });
                const entrada = porChave.get(chave) || { ...b, indices: new Set(), intervalos: [] };
                entrada.indices.add(idx);
                entrada.intervalos.push({ inicio: inicioData, fim: fimData, inicioMs, fimMs });
                porChave.set(chave, entrada);
            }
        }
        const valido = algumValido && invalidos.length === 0 && faixas.length > 0;
        const blocos = [...porChave.values()]
            .sort((a, b) => a.dia - b.dia || a.inicio - b.inicio)
            .map(({ indices, intervalos, ...b }) => {
                const cobreTodos =
                    listaPeriodos.length === 1 ||
                    (indices.size === listaPeriodos.length && intervalosContiguos(intervalos));
                return { ...b, parcial: !cobreTodos, periodos: unirIntervalos(intervalos) };
            });
        const variavel = listaPeriodos.length > 1 && blocos.some((b) => b.parcial);
        return {
            valido,
            temDatas: faixas.some((f) => f.inicioMs != null && f.fimMs != null),
            variavel,
            faixas,
            blocos,
            invalidos,
        };
    }

    function faixasConflitam(faixasA, faixasB) {
        const mapaA = new Map();
        for (const f of faixasA) {
            let lista = mapaA.get(f.chave);
            if (!lista) {
                lista = [];
                mapaA.set(f.chave, lista);
            }
            lista.push(f);
        }
        for (const fb of faixasB) {
            const listaA = mapaA.get(fb.chave);
            if (!listaA) continue;
            for (const fa of listaA) {
                if (intervalosConflitam(fb.dia, fa.inicioMs, fa.fimMs, fb.inicioMs, fb.fimMs)) return true;
            }
        }
        return false;
    }

    function turmasConflitam(turmaA, turmaB) {
        return faixasConflitam(horariosTurma(turmaA).faixas, horariosTurma(turmaB).faixas);
    }

    function horarioVariavel(turma) {
        return horariosTurma(turma).variavel;
    }

    function idTurmaBase(codigo, turma) {
        const ordenar = (valores) => (Array.isArray(valores) ? valores : [valores]).map(normalizar).sort();
        return JSON.stringify([
            normalizar(codigo),
            normalizar(turma.numero),
            ordenar(turma.horarios),
            ordenar((turma.professores || []).map((professor) => professor?.nome ?? professor)),
            normalizar(turma.local),
        ]);
    }

    function idTurma(codigo, turma) {
        const ordenar = (valores) => (Array.isArray(valores) ? valores : [valores]).map(normalizar).sort();
        if (!Array.isArray(turma?.horariosPeriodos) || !turma.horariosPeriodos.length) {
            return idTurmaBase(codigo, turma);
        }
        const base = JSON.parse(idTurmaBase(codigo, turma));
        base.push(
            turma.horariosPeriodos
                .map((bloco) => [normalizar(bloco?.inicio), normalizar(bloco?.fim), ordenar(bloco?.horarios || [])])
                .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
        );
        return JSON.stringify(base);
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
            codigos.add(codigo);
            return { ...pedido, codigo, obrigatoria: pedido.obrigatoria !== false, cargaHoraria };
        });
    }

    function limitesBusca(opcoes) {
        const maxNos = opcoes.maxNos ?? 25000;
        const maxResultados = opcoes.maxResultados ?? 20;
        if (![maxNos, maxResultados].every((n) => Number.isSafeInteger(n) && n > 0)) {
            throw new Error('Os limites devem ser números inteiros positivos.');
        }
        let maxHoras = null;
        if (opcoes.maxHoras != null) {
            if (!Number.isFinite(opcoes.maxHoras) || opcoes.maxHoras <= 0) {
                throw new Error('O limite de horas deve ser um número positivo.');
            }
            maxHoras = opcoes.maxHoras;
        }
        return { maxNos: Math.min(maxNos, 25000), maxResultados: Math.min(maxResultados, 20), maxHoras };
    }

    function avaliarGrade(grupo) {
        const blocosPorDia = new Map();
        let somaInicio = 0;
        let totalBlocos = 0;
        for (const item of grupo) {
            const horario = horariosTurma(item.turmas[0]);
            for (const b of horario.blocos) {
                const idx = indicePorPeriodo.get(b.periodo) ?? -1;
                if (!blocosPorDia.has(b.dia)) blocosPorDia.set(b.dia, new Set());
                blocosPorDia.get(b.dia).add(idx);
                somaInicio += b.inicio;
                totalBlocos++;
            }
        }
        let janelas = 0;
        for (const indices of blocosPorDia.values()) {
            const ordenados = [...indices].sort((a, b) => a - b);
            for (let i = 1; i < ordenados.length; i++) {
                const diff = ordenados[i] - ordenados[i - 1] - 1;
                if (diff > 0) janelas += diff;
            }
        }
        return {
            dias: blocosPorDia.size,
            janelas,
            mediaInicio: totalBlocos ? somaInicio / totalBlocos : 0,
        };
    }

    function diversificarGrupos(grupos, limite) {
        if (grupos.length <= 1) return grupos;
        const escolhidos = [];
        const restantes = [...grupos];
        const usoCodigo = new Map();
        const usoSlot = new Map();
        const alvo = Math.min(limite, grupos.length);
        while (escolhidos.length < alvo && restantes.length) {
            let melhorIdx = 0;
            let melhorScore = Infinity;
            for (let i = 0; i < restantes.length; i++) {
                const g = restantes[i];
                let sobreposicaoCodigo = 0;
                let sobreposicaoSlot = 0;
                for (const item of g) {
                    sobreposicaoCodigo += usoCodigo.get(item.codigo) || 0;
                    const chave = `${item.codigo}:${(item.turmas[0]?.horarios || []).join('|')}`;
                    sobreposicaoSlot += usoSlot.get(chave) || 0;
                }
                const score = sobreposicaoCodigo * 100000 + sobreposicaoSlot * 1000 + i;
                if (score < melhorScore) {
                    melhorScore = score;
                    melhorIdx = i;
                }
            }
            const [escolhido] = restantes.splice(melhorIdx, 1);
            escolhidos.push(escolhido);
            for (const item of escolhido) {
                usoCodigo.set(item.codigo, (usoCodigo.get(item.codigo) || 0) + 1);
                const chave = `${item.codigo}:${(item.turmas[0]?.horarios || []).join('|')}`;
                usoSlot.set(chave, (usoSlot.get(chave) || 0) + 1);
            }
        }
        return escolhidos;
    }

    function buscarGrades(pedidos, opcoes, orcamento) {
        const grupos = [];
        const escolhas = [];
        const ocupados = new Set();
        const turnosPermitidos = Array.isArray(opcoes.turnos) ? new Set(opcoes.turnos) : null;
        const diasBloqueados = Array.isArray(opcoes.diasBloqueados) ? new Set(opcoes.diasBloqueados) : null;
        const maxHoras = opcoes.maxHoras ?? null;
        const eps = 1e-9;
        const ordenar = typeof opcoes.ordenar === 'string' ? opcoes.ordenar : '';
        const usarPool = Boolean(ordenar || opcoes.diversificar);
        const limiteBusca = usarPool ? Math.max(opcoes.maxResultados, 120) : opcoes.maxResultados;
        let truncado = false;
        let horarioDesconhecido = false;
        let usaDatas = false;
        let horasAtuais = 0;
        function consumir() {
            if (orcamento.explorados >= orcamento.maxNos) {
                truncado = true;
                return false;
            }
            orcamento.explorados++;
            return true;
        }

        const preparados = pedidos.map((pedido, ordem) => {
            const horarios = new Map();
            // shortcut: retemos até 500 turmas por disciplina; ampliar só com paginação das variantes.
            const quantidade = Math.min(pedido.turmas.length, 500);
            if (pedido.turmas.length > quantidade) truncado = true;
            for (let i = 0; i < quantidade; i++) {
                if (!consumir()) break;
                const turma = pedido.turmas[i];
                const horario = horariosTurma(turma);
                if (!horario.valido) {
                    horarioDesconhecido = true;
                    continue;
                }
                if (turnosPermitidos && horario.blocos.some((b) => !turnosPermitidos.has(b.periodo[0]))) continue;
                if (diasBloqueados && horario.blocos.some((b) => diasBloqueados.has(b.dia))) continue;
                if (horario.temDatas) usaDatas = true;
                const chaves = horario.blocos.map((b) => b.dia + b.periodo);
                const chave = horario.temDatas
                    ? horario.faixas
                          .map((f) => `${f.chave}@${f.inicioData ?? ''}-${f.fimData ?? ''}`)
                          .sort()
                          .join(',')
                    : chaves.join(',');
                if (!horarios.has(chave))
                    horarios.set(chave, {
                        chaves,
                        chavesSet: new Set(chaves),
                        faixas: horario.faixas,
                        turmas: [],
                    });
                horarios.get(chave).turmas.push(turma);
            }
            const listaHorarios = [...horarios.values()];
            const slotsTodos = new Set();
            for (const h of listaHorarios) for (const c of h.chaves) slotsTodos.add(c);
            return {
                ...pedido,
                ordem,
                horarios: listaHorarios,
                slotsTodos,
                conflitosTotais: 0,
                conflitosParciais: 0,
            };
        });

        const peso = (p) => (Number.isFinite(p.cargaHoraria) ? p.cargaHoraria : 0);
        const pesoPorCodigo = new Map(preparados.map((p) => [p.codigo, peso(p)]));
        const cabeHoras = (p) => maxHoras === null || horasAtuais + peso(p) <= maxHoras + eps;
        const estouraIndividual = (p) => maxHoras !== null && peso(p) > maxHoras + eps;
        const horariosConflitam = (a, b) =>
            usaDatas ? faixasConflitam(a.faixas, b.faixas) : a.chaves.some((c) => b.chavesSet.has(c));
        const ativos = preparados.filter((p) => p.horarios.length > 0 && !estouraIndividual(p));
        for (let i = 0; i < ativos.length; i++) {
            const a = ativos[i];
            for (let j = i + 1; j < ativos.length; j++) {
                const b = ativos[j];
                let parcial = false;
                if (usaDatas) {
                    parcial =
                        a.horarios.length * b.horarios.length > 2500 ||
                        a.horarios.some((ha) => b.horarios.some((hb) => faixasConflitam(ha.faixas, hb.faixas)));
                } else {
                    for (const c of a.slotsTodos) {
                        if (b.slotsTodos.has(c)) {
                            parcial = true;
                            break;
                        }
                    }
                }
                if (!parcial) continue;
                a.conflitosParciais++;
                b.conflitosParciais++;
                if (
                    a.horarios.length * b.horarios.length <= 2500 &&
                    a.horarios.every((ha) => b.horarios.every((hb) => horariosConflitam(ha, hb)))
                ) {
                    a.conflitosTotais++;
                    b.conflitosTotais++;
                }
            }
        }
        const ordenarBusca = (a, b) =>
            b.conflitosTotais - a.conflitosTotais ||
            (b.conflitosParciais > 0 ? 1 : 0) - (a.conflitosParciais > 0 ? 1 : 0) ||
            a.horarios.length - b.horarios.length ||
            b.conflitosParciais - a.conflitosParciais ||
            a.ordem - b.ordem;
        const minHorasLista = (arr, qtd) => {
            if (maxHoras === null || qtd <= 0) return 0;
            if (arr.length < qtd) return Infinity;
            const pesos = arr.map(peso).sort((a, b) => a - b);
            let soma = 0;
            for (let k = 0; k < qtd; k++) soma += pesos[k];
            return soma;
        };
        const maxCabemComSaldo = (arr, saldo) => {
            if (maxHoras === null) return arr.length;
            if (saldo < -eps) return 0;
            const pesos = arr.map(peso).sort((a, b) => a - b);
            let soma = 0;
            let total = 0;
            for (const p of pesos) {
                if (soma + p > saldo + eps) break;
                soma += p;
                total++;
            }
            return total;
        };

        const ehObrigatoria = new Map(preparados.map((p) => [p.codigo, p.obrigatoria]));
        const obrigLista = ativos.filter((p) => p.obrigatoria).sort(ordenarBusca);
        const extraLista = ativos.filter((p) => !p.obrigatoria).sort(ordenarBusca);
        const totalObrigPedidos = preparados.filter((p) => p.obrigatoria).length;
        const totalExtraPedidos = preparados.length - totalObrigPedidos;

        const faixasEscolhidas = [];
        const conflitaAtual = (h) =>
            usaDatas
                ? faixasEscolhidas.some((faixas) => faixasConflitam(h.faixas, faixas))
                : h.chaves.some((chave) => ocupados.has(chave));
        const ocupar = (h, carga = 0) => {
            if (usaDatas) faixasEscolhidas.push(h.faixas);
            else h.chaves.forEach((chave) => ocupados.add(chave));
            horasAtuais += carga;
        };
        const desocupar = (h, carga = 0) => {
            if (usaDatas) faixasEscolhidas.pop();
            else h.chaves.forEach((chave) => ocupados.delete(chave));
            horasAtuais -= carga;
        };

        const resumoViaveis = (arr, inicio, faltam, saldo) => {
            if (faltam <= 0) return 0;
            if (arr.length - inicio < faltam) return null;
            let qtd = 0;
            const pesos = maxHoras !== null ? [] : null;
            for (let k = inicio; k < arr.length; k++) {
                const item = arr[k];
                if ((maxHoras === null || peso(item) <= saldo + eps) && item.horarios.some((h) => !conflitaAtual(h))) {
                    qtd++;
                    if (pesos) pesos.push(peso(item));
                }
            }
            if (qtd < faltam) return null;
            if (!pesos) return 0;
            pesos.sort((a, b) => a - b);
            let soma = 0;
            for (let k = 0; k < faltam; k++) soma += pesos[k];
            return soma <= saldo + eps ? soma : null;
        };

        let subconjuntoCortado = false;
        const reservaViavel = orcamento.maxNos >= 100 ? Math.min(40, ativos.length) : 0;
        const tetoSemSolucao = orcamento.maxNos - reservaViavel;

        function buscarNivel(alvoObrig, alvoExtra, limiteNosNivel = orcamento.maxNos) {
            if (alvoObrig === 0 && alvoExtra === 0) return;
            if (alvoObrig > obrigLista.length || alvoExtra > extraLista.length) return;
            if (
                maxHoras !== null &&
                minHorasLista(obrigLista, alvoObrig) + minHorasLista(extraLista, alvoExtra) > maxHoras + eps
            )
                return;

            const consumirNivel = () => {
                const limiteAtual = grupos.length ? orcamento.maxNos : limiteNosNivel;
                if (orcamento.explorados >= limiteAtual) {
                    truncado = true;
                    return false;
                }
                orcamento.explorados++;
                return true;
            };
            const limiteAtingido = () => orcamento.explorados >= (grupos.length ? orcamento.maxNos : limiteNosNivel);

            const limitarSubconjuntoObrig = alvoObrig > 0 && alvoObrig < obrigLista.length;
            const limitarSubconjuntoExtra = alvoObrig === 0 && alvoExtra < extraLista.length;
            const limiteSubconjunto = opcoes.maxResultados;
            const contagemSubconjunto = new Map();

            const subconjuntoEsgotado = (chave) => (contagemSubconjunto.get(chave) || 0) >= limiteSubconjunto;
            const chaveFixa = (arr, inicio, escolhidas, alvo, offset) => {
                const selecionadas = escolhas.slice(offset, offset + escolhidas).map((e) => e.codigo);
                if (escolhidas < alvo) {
                    for (let k = inicio; k < arr.length; k++) selecionadas.push(arr[k].codigo);
                }
                return selecionadas.join('|');
            };
            const registrar = (chaveSubconjunto) => {
                if (!escolhas.length) return;
                grupos.push(
                    [...escolhas].sort((a, b) => a.ordem - b.ordem).map(({ codigo, turmas }) => ({ codigo, turmas })),
                );
                if (chaveSubconjunto !== null) {
                    contagemSubconjunto.set(chaveSubconjunto, (contagemSubconjunto.get(chaveSubconjunto) || 0) + 1);
                }
            };

            function escolher(lista, indice, escolhidas, alvo, opts) {
                if (grupos.length >= limiteBusca) {
                    truncado = true;
                    return;
                }
                if (opts.chaveExterna !== null && subconjuntoEsgotado(opts.chaveExterna)) {
                    subconjuntoCortado = true;
                    return;
                }
                const faltam = alvo - escolhidas;
                const restantes = lista.length - indice;
                if (restantes < faltam) return;
                if (opts.limitarProprio && (faltam === 0 || restantes === faltam)) {
                    const chave = chaveFixa(lista, indice, escolhidas, alvo, opts.offset);
                    if (subconjuntoEsgotado(chave)) {
                        subconjuntoCortado = true;
                        return;
                    }
                }
                if (faltam === 0) {
                    opts.aoCompletar(indice);
                    return;
                }
                const saldo = maxHoras === null ? Infinity : maxHoras - horasAtuais;
                const minAtual = resumoViaveis(lista, indice, faltam, saldo);
                if (minAtual === null) return;
                if (opts.extraAlvo > 0 && resumoViaveis(extraLista, 0, opts.extraAlvo, saldo - minAtual) === null)
                    return;

                const item = lista[indice];
                const podePular = restantes - 1 >= faltam;
                const carga = peso(item);
                const compativeis = cabeHoras(item) ? item.horarios.filter((h) => !conflitaAtual(h)) : [];
                const pular = () => {
                    if (opts.puladas) opts.puladas.push(item);
                    escolher(lista, indice + 1, escolhidas, alvo, opts);
                    if (opts.puladas) opts.puladas.pop();
                };
                if (!compativeis.length) {
                    if (podePular) pular();
                    return;
                }
                const totalRamos = compativeis.length + (podePular ? 1 : 0);
                for (let i = 0; i < totalRamos; i++) {
                    if (grupos.length >= limiteBusca) {
                        truncado = true;
                        return;
                    }
                    if (opts.chaveExterna !== null && subconjuntoEsgotado(opts.chaveExterna)) {
                        subconjuntoCortado = true;
                        return;
                    }
                    if (!consumirNivel()) return;
                    if (i === compativeis.length) {
                        pular();
                    } else {
                        const horario = compativeis[i];
                        ocupar(horario, carga);
                        escolhas.push({ codigo: item.codigo, ordem: item.ordem, turmas: horario.turmas });
                        escolher(lista, indice + 1, escolhidas + 1, alvo, opts);
                        escolhas.pop();
                        desocupar(horario, carga);
                    }
                    if (limiteAtingido() || grupos.length >= limiteBusca) {
                        if (i + 1 < totalRamos) truncado = true;
                        if (truncado) return;
                    }
                    if (opts.chaveExterna !== null && subconjuntoEsgotado(opts.chaveExterna)) {
                        if (i + 1 < totalRamos) subconjuntoCortado = true;
                        return;
                    }
                    if (opts.limitarProprio && restantes === faltam) {
                        const chave = chaveFixa(lista, indice, escolhidas, alvo, opts.offset);
                        if (subconjuntoEsgotado(chave)) {
                            if (i + 1 < totalRamos) subconjuntoCortado = true;
                            return;
                        }
                    }
                }
            }

            escolher(obrigLista, 0, 0, alvoObrig, {
                chaveExterna: null,
                limitarProprio: limitarSubconjuntoObrig,
                offset: 0,
                extraAlvo: alvoExtra,
                puladas: null,
                aoCompletar: () => {
                    const chaveObrig = limitarSubconjuntoObrig
                        ? escolhas
                              .slice(0, alvoObrig)
                              .map((e) => e.codigo)
                              .join('|')
                        : null;
                    if (!extraLista.length) {
                        registrar(chaveObrig);
                        return;
                    }
                    const viaveis = extraLista.filter((e) => cabeHoras(e) && e.horarios.some((h) => !conflitaAtual(h)));
                    if (viaveis.length < alvoExtra) return;
                    if (alvoExtra === 0) {
                        if (!viaveis.length) registrar(chaveObrig);
                        return;
                    }
                    const puladas = [];
                    escolher(viaveis, 0, 0, alvoExtra, {
                        chaveExterna: chaveObrig,
                        limitarProprio: limitarSubconjuntoExtra,
                        offset: alvoObrig,
                        extraAlvo: 0,
                        puladas,
                        aoCompletar: (indice) => {
                            for (let k = indice; k < viaveis.length; k++) {
                                if (cabeHoras(viaveis[k]) && viaveis[k].horarios.some((h) => !conflitaAtual(h))) return;
                            }
                            for (const omitida of puladas) {
                                if (cabeHoras(omitida) && omitida.horarios.some((h) => !conflitaAtual(h))) return;
                            }
                            const chave = limitarSubconjuntoExtra
                                ? escolhas
                                      .slice(alvoObrig)
                                      .map((e) => e.codigo)
                                      .join('|')
                                : chaveObrig;
                            registrar(chave);
                        },
                    });
                },
            });
        }

        function buscarParaAlvoObrig(alvoObrig, temNivelInferior) {
            const saldoMaximo = maxHoras === null ? Infinity : maxHoras - minHorasLista(obrigLista, alvoObrig);
            if (saldoMaximo < -eps) return;
            const maxExtras = maxCabemComSaldo(extraLista, saldoMaximo);
            const minExtras = alvoObrig > 0 ? 0 : 1;
            for (let alvoExtra = maxExtras; alvoExtra >= minExtras; alvoExtra--) {
                const teto = grupos.length ? orcamento.maxNos : tetoSemSolucao;
                if (orcamento.explorados >= teto) {
                    truncado = true;
                    break;
                }
                if (grupos.length >= limiteBusca) break;
                const temProximo = alvoExtra > minExtras || temNivelInferior;
                const restante = teto - orcamento.explorados;
                const limiteNivel =
                    !grupos.length && temProximo && restante > 200
                        ? orcamento.explorados + Math.max(200, Math.floor(restante / 2))
                        : teto;
                buscarNivel(alvoObrig, alvoExtra, limiteNivel);
                const ehCompleta =
                    alvoObrig === totalObrigPedidos && alvoExtra === totalExtraPedidos && preparados.length > 0;
                if (ehCompleta && grupos.length > 0) break;
            }
        }

        function buscarGulosa() {
            const usadas = [];
            for (const pedido of [...obrigLista, ...extraLista]) {
                if (!cabeHoras(pedido)) continue;
                const horario = pedido.horarios.find((h) => !conflitaAtual(h));
                if (!horario) continue;
                if (!consumir()) break;
                const carga = peso(pedido);
                ocupar(horario, carga);
                usadas.push({ horario, carga });
                escolhas.push({ codigo: pedido.codigo, ordem: pedido.ordem, turmas: horario.turmas });
            }
            if (escolhas.length) {
                grupos.push(
                    [...escolhas].sort((a, b) => a.ordem - b.ordem).map(({ codigo, turmas }) => ({ codigo, turmas })),
                );
            }
            escolhas.length = 0;
            for (let i = usadas.length - 1; i >= 0; i--) desocupar(usadas[i].horario, usadas[i].carga);
        }

        if (obrigLista.length > 0 || extraLista.length > 0) {
            for (let alvoObrig = obrigLista.length; alvoObrig >= 1 && !grupos.length; alvoObrig--) {
                if (orcamento.explorados >= tetoSemSolucao) {
                    truncado = true;
                    break;
                }
                buscarParaAlvoObrig(alvoObrig, alvoObrig > 1 || extraLista.length > 0);
            }
            if (!grupos.length && extraLista.length > 0) {
                if (orcamento.explorados >= tetoSemSolucao) truncado = true;
                else buscarParaAlvoObrig(0, false);
            }
            if (!grupos.length && reservaViavel > 0 && orcamento.explorados < orcamento.maxNos) {
                buscarGulosa();
            }
        }
        if (subconjuntoCortado && grupos.length >= opcoes.maxResultados) truncado = true;

        const contarObrigatorias = (grupo) => grupo.filter((item) => ehObrigatoria.get(item.codigo)).length;
        const somarHoras = (grupo) => grupo.reduce((acc, item) => acc + (pesoPorCodigo.get(item.codigo) || 0), 0);
        const desempateHoras = (a, b) => (maxHoras !== null ? b.horas - a.horas : 0);
        const ordemPorCodigo = new Map(preparados.map((p) => [p.codigo, p.ordem]));
        const ordensExtras = (grupo) =>
            grupo.filter((item) => !ehObrigatoria.get(item.codigo)).map((item) => ordemPorCodigo.get(item.codigo) ?? 0);
        const compararListas = (a, b) => {
            const len = Math.min(a.length, b.length);
            for (let i = 0; i < len; i++) {
                if (a[i] !== b[i]) return a[i] - b[i];
            }
            return a.length - b.length;
        };
        let finais = grupos;
        if (usarPool && finais.length > 1) {
            const avaliados = finais.map((g, idx) => ({
                g,
                idx,
                obrig: contarObrigatorias(g),
                horas: maxHoras !== null ? somarHoras(g) : 0,
                extrasOrdem: ordensExtras(g),
                ...avaliarGrade(g),
            }));
            if (ordenar === 'menos-dias') {
                avaliados.sort(
                    (a, b) =>
                        b.obrig - a.obrig ||
                        b.g.length - a.g.length ||
                        a.dias - b.dias ||
                        a.janelas - b.janelas ||
                        desempateHoras(a, b) ||
                        compararListas(a.extrasOrdem, b.extrasOrdem) ||
                        a.idx - b.idx,
                );
                finais = avaliados.slice(0, opcoes.maxResultados).map((e) => e.g);
            } else if (ordenar === 'menos-janelas') {
                avaliados.sort(
                    (a, b) =>
                        b.obrig - a.obrig ||
                        b.g.length - a.g.length ||
                        a.janelas - b.janelas ||
                        a.dias - b.dias ||
                        desempateHoras(a, b) ||
                        compararListas(a.extrasOrdem, b.extrasOrdem) ||
                        a.idx - b.idx,
                );
                finais = avaliados.slice(0, opcoes.maxResultados).map((e) => e.g);
            } else if (ordenar === 'mais-cedo') {
                avaliados.sort(
                    (a, b) =>
                        b.obrig - a.obrig ||
                        b.g.length - a.g.length ||
                        a.mediaInicio - b.mediaInicio ||
                        desempateHoras(a, b) ||
                        compararListas(a.extrasOrdem, b.extrasOrdem) ||
                        a.idx - b.idx,
                );
                finais = avaliados.slice(0, opcoes.maxResultados).map((e) => e.g);
            } else {
                avaliados.sort(
                    (a, b) =>
                        b.obrig - a.obrig ||
                        b.g.length - a.g.length ||
                        desempateHoras(a, b) ||
                        compararListas(a.extrasOrdem, b.extrasOrdem) ||
                        a.idx - b.idx,
                );
                finais = [];
                for (let i = 0; i < avaliados.length && finais.length < opcoes.maxResultados;) {
                    const { obrig, g } = avaliados[i];
                    const faixa = [];
                    while (i < avaliados.length && avaliados[i].obrig === obrig && avaliados[i].g.length === g.length) {
                        faixa.push(avaliados[i].g);
                        i++;
                    }
                    finais.push(...diversificarGrupos(faixa, opcoes.maxResultados - finais.length));
                }
            }
            if (grupos.length > opcoes.maxResultados) truncado = true;
        } else {
            finais.sort(
                (a, b) =>
                    contarObrigatorias(b) - contarObrigatorias(a) ||
                    b.length - a.length ||
                    (maxHoras !== null ? somarHoras(b) - somarHoras(a) : 0) ||
                    compararListas(ordensExtras(a), ordensExtras(b)),
            );
        }
        const semTurmas = preparados.filter((p) => !p.horarios.length);
        const comHorarios = preparados.filter((p) => p.horarios.length > 0);
        const excedemLimite = comHorarios.filter(estouraIndividual);
        let diagnostico = '';
        if (!finais.length) {
            const vazias = preparados.filter((p) => !p.turmas.length);
            if (semTurmas.length && vazias.length === preparados.length && vazias.length > 0) {
                diagnostico = 'Sem turmas elegíveis para: ' + vazias.map((p) => p.codigo).join(', ') + '.';
            } else if (truncado) {
                diagnostico = 'Busca inconclusiva: o limite foi atingido antes de verificar todas as alternativas.';
            } else if (horarioDesconhecido) {
                diagnostico = 'Não foi possível verificar todas as alternativas: há turmas sem horário válido.';
            } else if (semTurmas.length && (turnosPermitidos || diasBloqueados)) {
                diagnostico =
                    'Sem turmas compatíveis com os turnos/dias selecionados para: ' +
                    semTurmas.map((p) => p.codigo).join(', ') +
                    '.';
            } else if (maxHoras !== null && comHorarios.length > 0 && excedemLimite.length === comHorarios.length) {
                const limiteTexto = maxHoras.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
                diagnostico = `Nenhuma disciplina cabe no limite de ${limiteTexto} h.`;
            } else {
                diagnostico = 'Nenhuma grade não vazia foi encontrada.';
            }
        }
        return {
            grupos: finais,
            truncado,
            diagnostico,
            parcial: finais.length > 0 && finais.some((g) => g.length < preparados.length),
        };
    }

    function gerarGrades(pedidos, opcoes = {}) {
        const normalizados = validarPedidos(pedidos);
        const limites = limitesBusca(opcoes);
        const orcamento = { maxNos: limites.maxNos, explorados: 0 };
        const { grupos, truncado, diagnostico, parcial } = buscarGrades(
            normalizados,
            { ...opcoes, ...limites },
            orcamento,
        );
        return { grupos, truncado, explorados: orcamento.explorados, diagnostico, parcial };
    }

    return {
        parseHorario,
        horariosTurma,
        horarioVariavel,
        turmasConflitam,
        idTurma,
        idTurmaBase,
        gerarGrades,
        avaliarGrade,
        periodos,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GradeCalculos;
