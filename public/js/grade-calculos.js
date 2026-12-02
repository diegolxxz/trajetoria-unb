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

    function haConflito(aHorarios, bHorarios) {
        const ocupados = new Set(parseHorario(aHorarios).blocos.map((b) => b.dia + b.periodo));
        return parseHorario(bHorarios).blocos.some((b) => ocupados.has(b.dia + b.periodo));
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

    function gerarCombinacoes(pedidos, opcoes = {}) {
        if (!Array.isArray(pedidos) || pedidos.length > 20) {
            throw new Error('Informe até 20 pedidos de disciplinas.');
        }
        const codigos = new Set();
        const grupos = pedidos.map((pedido) => {
            const codigo = normalizar(pedido?.codigo);
            if (!codigo || codigos.has(codigo)) throw new Error('Cada pedido precisa de um código único.');
            if (!Array.isArray(pedido.turmas)) throw new Error('Informe as turmas de cada pedido.');
            codigos.add(codigo);
            return { ...pedido, codigo };
        });
        const maxResultados = opcoes.maxResultados ?? 20;
        const maxNos = opcoes.maxNos ?? 25000;
        if (![maxResultados, maxNos].every((n) => Number.isSafeInteger(n) && n > 0)) {
            throw new Error('Os limites devem ser números inteiros positivos.');
        }
        const combinacoes = [];
        const escolhidas = [];
        const ocupados = new Set();
        const faixasEscolhidas = [];
        const usaDatas = grupos.some((p) =>
            p.turmas.some((t) => Array.isArray(t?.horariosPeriodos) && t.horariosPeriodos.length > 0),
        );
        let explorados = 0;
        let truncado = false;

        function visitar(indice) {
            if (indice === grupos.length) {
                if (escolhidas.length) combinacoes.push([...escolhidas]);
                return;
            }
            const pedido = grupos[indice];
            const quantidade = pedido.turmas.length + (pedido.obrigatoria ? 0 : 1);
            for (let i = 0; i < quantidade; i++) {
                if (explorados >= maxNos || combinacoes.length >= maxResultados) {
                    truncado = true;
                    return;
                }
                explorados++;
                if (i === pedido.turmas.length) {
                    visitar(indice + 1);
                } else {
                    const turma = pedido.turmas[i];
                    const horario = horariosTurma(turma);
                    if (!horario.valido) continue;
                    if (usaDatas) {
                        if (faixasEscolhidas.some((f) => faixasConflitam(horario.faixas, f))) continue;
                        faixasEscolhidas.push(horario.faixas);
                        escolhidas.push({ codigo: pedido.codigo, turma });
                        visitar(indice + 1);
                        escolhidas.pop();
                        faixasEscolhidas.pop();
                    } else {
                        const chaves = horario.blocos.map((b) => b.dia + b.periodo);
                        if (chaves.some((chave) => ocupados.has(chave))) continue;
                        chaves.forEach((chave) => ocupados.add(chave));
                        escolhidas.push({ codigo: pedido.codigo, turma });
                        visitar(indice + 1);
                        escolhidas.pop();
                        chaves.forEach((chave) => ocupados.delete(chave));
                    }
                }
                if (truncado) return;
            }
        }

        visitar(0);
        return { combinacoes, truncado, explorados };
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
            codigos.add(codigo);
            return { ...pedido, codigo, obrigatoria: pedido.obrigatoria !== false };
        });
    }

    function limitesBusca(opcoes) {
        const maxNos = opcoes.maxNos ?? 25000;
        const maxResultados = opcoes.maxResultados ?? 20;
        if (![maxNos, maxResultados].every((n) => Number.isSafeInteger(n) && n > 0)) {
            throw new Error('Os limites devem ser números inteiros positivos.');
        }
        return { maxNos: Math.min(maxNos, 25000), maxResultados: Math.min(maxResultados, 20) };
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
        const ordenar = typeof opcoes.ordenar === 'string' ? opcoes.ordenar : '';
        const usarPool = Boolean(ordenar || opcoes.diversificar);
        const limiteBusca = usarPool ? Math.max(opcoes.maxResultados, 120) : opcoes.maxResultados;
        const exigirObrigatorias = Boolean(opcoes.exigirObrigatorias);
        let truncado = false;
        let horarioDesconhecido = false;
        let usaDatas = false;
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
            return { ...pedido, ordem, horarios: [...horarios.values()] };
        });

        const ehObrigatoria = new Map(preparados.map((p) => [p.codigo, p.obrigatoria]));
        const obrigLista = preparados
            .filter((p) => p.obrigatoria && p.horarios.length > 0)
            .sort((a, b) => a.horarios.length - b.horarios.length || a.ordem - b.ordem);
        const extraLista = preparados.filter((p) => !p.obrigatoria && p.horarios.length > 0);
        const totalObrigPedidos = preparados.filter((p) => p.obrigatoria).length;
        const totalExtraPedidos = preparados.length - totalObrigPedidos;

        const faixasEscolhidas = [];
        const conflitaAtual = (h) =>
            usaDatas
                ? faixasEscolhidas.some((faixas) => faixasConflitam(h.faixas, faixas))
                : h.chaves.some((chave) => ocupados.has(chave));
        const conflitamEntreSi = (a, b) =>
            usaDatas ? faixasConflitam(a.faixas, b.faixas) : a.chaves.some((c) => b.chavesSet.has(c));
        const ocupar = (h) => {
            if (usaDatas) faixasEscolhidas.push(h.faixas);
            else h.chaves.forEach((chave) => ocupados.add(chave));
        };
        const desocupar = (h) => {
            if (usaDatas) faixasEscolhidas.pop();
            else h.chaves.forEach((chave) => ocupados.delete(chave));
        };

        const registrarGrupo = () => {
            grupos.push(
                [...escolhas].sort((a, b) => a.ordem - b.ordem).map(({ codigo, turmas }) => ({ codigo, turmas })),
            );
        };

        function visitarTodas(lista, indice) {
            if (indice === lista.length) {
                if (escolhas.length) registrarGrupo();
                return;
            }
            const pedido = lista[indice];
            const quantidade = pedido.horarios.length;
            for (let i = 0; i < quantidade; i++) {
                if (grupos.length >= limiteBusca) {
                    truncado = true;
                    return;
                }
                if (!consumir()) return;
                const horario = pedido.horarios[i];
                if (conflitaAtual(horario)) continue;
                ocupar(horario);
                escolhas.push({ codigo: pedido.codigo, ordem: pedido.ordem, turmas: horario.turmas });
                visitarTodas(lista, indice + 1);
                escolhas.pop();
                desocupar(horario);
                if (orcamento.explorados >= orcamento.maxNos || grupos.length >= limiteBusca) {
                    if (i + 1 < quantidade) truncado = true;
                    if (truncado) return;
                }
            }
        }

        function podePularExtra(extraIdx, compativeis) {
            for (const h of compativeis) {
                let conflitaComFuturo = false;
                for (let k = extraIdx + 1; k < extraLista.length && !conflitaComFuturo; k++) {
                    for (const hk of extraLista[k].horarios) {
                        if (conflitaAtual(hk)) continue;
                        if (conflitamEntreSi(h, hk)) {
                            conflitaComFuturo = true;
                            break;
                        }
                    }
                }
                if (!conflitaComFuturo) return false;
            }
            return true;
        }

        function buscarComAlvo(lista, alvo, incluirExtras) {
            const contagemSubconjunto = new Map();
            const limiteSubconjunto = alvo < lista.length ? opcoes.maxResultados : limiteBusca;
            const puladasExtras = [];
            let subconjuntoCortado = false;

            const chaveSubconjuntoFixo = (indice, escolhidas) => {
                const selecionadas = escolhas.slice(0, escolhidas).map((e) => e.codigo);
                if (escolhidas < alvo) {
                    for (let k = indice; k < lista.length; k++) selecionadas.push(lista[k].codigo);
                }
                return selecionadas.join('|');
            };

            const subconjuntoEsgotado = (chave) => (contagemSubconjunto.get(chave) || 0) >= limiteSubconjunto;

            function visitarExtras(indice, chaveSubconjunto) {
                if (indice === extraLista.length) {
                    for (const omitida of puladasExtras) {
                        if (omitida.horarios.some((h) => !conflitaAtual(h))) return;
                    }
                    if (escolhas.length) {
                        registrarGrupo();
                        contagemSubconjunto.set(chaveSubconjunto, (contagemSubconjunto.get(chaveSubconjunto) || 0) + 1);
                    }
                    return;
                }
                const extra = extraLista[indice];
                const compativeis = extra.horarios.filter((h) => !conflitaAtual(h));
                if (!compativeis.length) {
                    puladasExtras.push(extra);
                    visitarExtras(indice + 1, chaveSubconjunto);
                    puladasExtras.pop();
                    return;
                }
                const permitePular = podePularExtra(indice, compativeis);
                const totalRamos = compativeis.length + (permitePular ? 1 : 0);
                for (let i = 0; i < totalRamos; i++) {
                    if (grupos.length >= limiteBusca) {
                        truncado = true;
                        return;
                    }
                    if (subconjuntoEsgotado(chaveSubconjunto)) {
                        subconjuntoCortado = true;
                        return;
                    }
                    if (!consumir()) return;
                    if (i === compativeis.length) {
                        puladasExtras.push(extra);
                        visitarExtras(indice + 1, chaveSubconjunto);
                        puladasExtras.pop();
                    } else {
                        const horario = compativeis[i];
                        ocupar(horario);
                        escolhas.push({ codigo: extra.codigo, ordem: extra.ordem, turmas: horario.turmas });
                        visitarExtras(indice + 1, chaveSubconjunto);
                        escolhas.pop();
                        desocupar(horario);
                    }
                    if (orcamento.explorados >= orcamento.maxNos || grupos.length >= limiteBusca) {
                        if (i + 1 < totalRamos) truncado = true;
                        if (truncado) return;
                    }
                    if (subconjuntoEsgotado(chaveSubconjunto)) {
                        if (i + 1 < totalRamos) subconjuntoCortado = true;
                        return;
                    }
                }
            }

            function visitarLista(indice, escolhidas) {
                const restantes = lista.length - indice;
                if (escolhidas + restantes < alvo) return;
                if (escolhidas === alvo || escolhidas + restantes === alvo) {
                    const chave = chaveSubconjuntoFixo(indice, escolhidas);
                    if (subconjuntoEsgotado(chave)) {
                        subconjuntoCortado = true;
                        return;
                    }
                }
                if (escolhidas === alvo) {
                    const chave = escolhas
                        .slice(0, escolhidas)
                        .map((e) => e.codigo)
                        .join('|');
                    if (incluirExtras && extraLista.length) {
                        visitarExtras(0, chave);
                    } else if (escolhas.length) {
                        registrarGrupo();
                        contagemSubconjunto.set(chave, (contagemSubconjunto.get(chave) || 0) + 1);
                    }
                    return;
                }
                const pedido = lista[indice];
                const podePular = escolhidas + (restantes - 1) >= alvo;
                const quantidade = pedido.horarios.length + (podePular ? 1 : 0);
                for (let i = 0; i < quantidade; i++) {
                    if (grupos.length >= limiteBusca) {
                        truncado = true;
                        return;
                    }
                    if (!consumir()) return;
                    if (i === pedido.horarios.length) {
                        visitarLista(indice + 1, escolhidas);
                    } else {
                        const horario = pedido.horarios[i];
                        if (conflitaAtual(horario)) continue;
                        ocupar(horario);
                        escolhas.push({ codigo: pedido.codigo, ordem: pedido.ordem, turmas: horario.turmas });
                        visitarLista(indice + 1, escolhidas + 1);
                        escolhas.pop();
                        desocupar(horario);
                    }
                    if (orcamento.explorados >= orcamento.maxNos || grupos.length >= limiteBusca) {
                        if (i + 1 < quantidade) truncado = true;
                        if (truncado) return;
                    }
                    if (escolhidas + restantes === alvo) {
                        const chave = chaveSubconjuntoFixo(indice, escolhidas);
                        if (subconjuntoEsgotado(chave)) {
                            if (i + 1 < quantidade) subconjuntoCortado = true;
                            return;
                        }
                    }
                }
            }

            visitarLista(0, 0);
            if (subconjuntoCortado && grupos.length >= opcoes.maxResultados) truncado = true;
        }

        const todasViaveis =
            preparados.length > 0 && obrigLista.length === totalObrigPedidos && extraLista.length === totalExtraPedidos;

        if (exigirObrigatorias) {
            if (obrigLista.length === totalObrigPedidos && preparados.length > 0) {
                if (todasViaveis) visitarTodas([...obrigLista, ...extraLista], 0);
                if (!grupos.length && totalExtraPedidos > 0) {
                    if (orcamento.explorados >= orcamento.maxNos) truncado = true;
                    else if (obrigLista.length > 0) buscarComAlvo(obrigLista, obrigLista.length, true);
                }
            }
        } else {
            if (todasViaveis && !opcoes.parcial) {
                visitarTodas([...obrigLista, ...extraLista], 0);
            }
            if (!grupos.length && (obrigLista.length > 0 || extraLista.length > 0)) {
                if (orcamento.explorados >= orcamento.maxNos) {
                    truncado = true;
                } else {
                    const pularMaximoObrig = todasViaveis && !opcoes.parcial && totalExtraPedidos === 0;
                    const inicioObrig = pularMaximoObrig ? obrigLista.length - 1 : obrigLista.length;
                    for (let alvoObrig = inicioObrig; alvoObrig >= 1 && !grupos.length; alvoObrig--) {
                        if (orcamento.explorados >= orcamento.maxNos) {
                            truncado = true;
                            break;
                        }
                        buscarComAlvo(obrigLista, alvoObrig, true);
                    }
                    if (!grupos.length && extraLista.length > 0) {
                        const pularMaximoExtra = todasViaveis && !opcoes.parcial && totalObrigPedidos === 0;
                        const inicioExtra = pularMaximoExtra ? extraLista.length - 1 : extraLista.length;
                        for (let alvoExtra = inicioExtra; alvoExtra >= 1 && !grupos.length; alvoExtra--) {
                            if (orcamento.explorados >= orcamento.maxNos) {
                                truncado = true;
                                break;
                            }
                            buscarComAlvo(extraLista, alvoExtra, false);
                        }
                    }
                }
            }
        }

        const contarObrigatorias = (grupo) => grupo.filter((item) => ehObrigatoria.get(item.codigo)).length;
        let finais = grupos;
        if (usarPool && finais.length > 1) {
            const avaliados = finais.map((g, idx) => ({
                g,
                idx,
                obrig: contarObrigatorias(g),
                ...avaliarGrade(g),
            }));
            if (ordenar === 'menos-dias') {
                avaliados.sort(
                    (a, b) =>
                        b.obrig - a.obrig ||
                        b.g.length - a.g.length ||
                        a.dias - b.dias ||
                        a.janelas - b.janelas ||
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
                        a.idx - b.idx,
                );
                finais = avaliados.slice(0, opcoes.maxResultados).map((e) => e.g);
            } else if (ordenar === 'mais-cedo') {
                avaliados.sort(
                    (a, b) =>
                        b.obrig - a.obrig || b.g.length - a.g.length || a.mediaInicio - b.mediaInicio || a.idx - b.idx,
                );
                finais = avaliados.slice(0, opcoes.maxResultados).map((e) => e.g);
            } else {
                avaliados.sort((a, b) => b.obrig - a.obrig || b.g.length - a.g.length || a.idx - b.idx);
                finais = diversificarGrupos(
                    avaliados.map((e) => e.g),
                    opcoes.maxResultados,
                );
            }
            if (grupos.length > opcoes.maxResultados) truncado = true;
        } else {
            finais.sort((a, b) => contarObrigatorias(b) - contarObrigatorias(a) || b.length - a.length);
        }
        const alvoDiagnostico = exigirObrigatorias ? preparados.filter((p) => p.obrigatoria) : preparados;
        const semTurmas = alvoDiagnostico.filter((p) => !p.horarios.length);
        let diagnostico = '';
        if (!finais.length) {
            const vazias = alvoDiagnostico.filter((p) => !p.turmas.length);
            if (semTurmas.length && vazias.length === alvoDiagnostico.length && vazias.length > 0) {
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
            } else if (exigirObrigatorias && alvoDiagnostico.length) {
                diagnostico =
                    'O conjunto de disciplinas obrigatórias não cabe em uma mesma grade: ' +
                    alvoDiagnostico.map((p) => p.codigo).join(', ') +
                    '.';
            } else {
                diagnostico = 'Nenhuma grade não vazia foi encontrada.';
            }
        }
        return {
            grupos: finais,
            truncado,
            diagnostico,
            horarioDesconhecido,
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

    function compatibilidades(pedidos, candidatos, opcoes = {}) {
        const obrigatorias = validarPedidos(pedidos).filter((p) => p.obrigatoria);
        const limites = limitesBusca(opcoes);
        if (!Array.isArray(candidatos) || candidatos.length > 500) {
            throw new Error('Informe até 500 candidatas por verificação.');
        }
        const filtros = { turnos: opcoes.turnos, diasBloqueados: opcoes.diasBloqueados };
        const turnosPermitidos = Array.isArray(opcoes.turnos) ? new Set(opcoes.turnos) : null;
        const diasBloqueados = Array.isArray(opcoes.diasBloqueados) ? new Set(opcoes.diasBloqueados) : null;
        const orcamento = { maxNos: limites.maxNos, explorados: 0 };
        let truncado = false;
        let conflitoObrigatorias = false;
        let horariosPorObrig = null;

        if (obrigatorias.length >= 2) {
            const base = buscarGrades(
                obrigatorias,
                { maxResultados: 1, exigirObrigatorias: true, ...filtros },
                orcamento,
            );
            if (base.truncado && !base.grupos.length) truncado = true;
            if (!base.grupos.length && !base.truncado && !base.horarioDesconhecido) {
                conflitoObrigatorias = true;
                horariosPorObrig = obrigatorias.map((p) => ({
                    codigo: p.codigo,
                    blocosTurmas: p.turmas
                        .slice(0, 500)
                        .map((t) => horariosTurma(t))
                        .filter(
                            (h) =>
                                h.valido &&
                                (!turnosPermitidos || h.blocos.every((b) => turnosPermitidos.has(b.periodo[0]))) &&
                                (!diasBloqueados || h.blocos.every((b) => !diasBloqueados.has(b.dia))),
                        )
                        .map((h) => h.faixas),
                }));
            }
        }

        const estados = candidatos.map((candidata) => {
            const codigo = normalizar(candidata?.codigo);
            if (!codigo || !candidata?.turma || typeof candidata.turma !== 'object') {
                throw new Error('Cada candidata precisa de código e turma.');
            }
            const id = idTurma(codigo, candidata.turma);
            if (conflitoObrigatorias) {
                const horario = horariosTurma(candidata.turma);
                if (!horario.valido) return { codigo, id, estado: 'desconhecido' };
                if (
                    (turnosPermitidos && horario.blocos.some((b) => !turnosPermitidos.has(b.periodo[0]))) ||
                    (diasBloqueados && horario.blocos.some((b) => diasBloqueados.has(b.dia)))
                ) {
                    return { codigo, id, estado: 'incompativel' };
                }
                const bloqueada = horariosPorObrig.some(
                    (p) =>
                        p.codigo !== codigo &&
                        p.blocosTurmas.length > 0 &&
                        p.blocosTurmas.every((faixasObrig) => faixasConflitam(horario.faixas, faixasObrig)),
                );
                return { codigo, id, estado: bloqueada ? 'incompativel' : 'compativel' };
            }
            if (orcamento.explorados >= orcamento.maxNos) {
                truncado = true;
                return { codigo, id, estado: 'desconhecido' };
            }
            const forcar = obrigatorias.filter((p) => p.codigo !== codigo);
            forcar.push({ codigo, obrigatoria: true, turmas: [candidata.turma] });
            const resultado = buscarGrades(
                forcar,
                { maxResultados: 1, exigirObrigatorias: true, ...filtros },
                orcamento,
            );
            let estado = 'desconhecido';
            if (resultado.grupos.length) {
                estado = 'compativel';
            } else if (!resultado.truncado && !resultado.horarioDesconhecido) {
                estado = 'incompativel';
            }
            if (resultado.truncado && !resultado.grupos.length) truncado = true;
            return { codigo, id, estado };
        });
        return { estados, truncado, explorados: orcamento.explorados, conflitoObrigatorias };
    }

    return {
        parseHorario,
        horariosTurma,
        horarioVariavel,
        haConflito,
        turmasConflitam,
        idTurma,
        idTurmaBase,
        gerarCombinacoes,
        gerarGrades,
        compatibilidades,
        avaliarGrade,
        periodos,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GradeCalculos;
