/* Classificação de grades, cotas de poda e seleção de variedade. */
const GradeClassificacao = (() => {
    const EPS = 1e-9;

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
                let sobreCodigo = 0;
                let sobreSlot = 0;
                for (const item of restantes[i]) {
                    sobreCodigo += usoCodigo.get(item.codigo) || 0;
                    sobreSlot += usoSlot.get(`${item.codigo}:${(item.turmas[0]?.horarios || []).join('|')}`) || 0;
                }
                const score = sobreCodigo * 100000 + sobreSlot * 1000 + i;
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

    function ordenarHorariosPorCriterio(listaHorarios, ordenar) {
        if (ordenar === 'mais-cedo') {
            listaHorarios.sort((a, b) => a.mediaInicio - b.mediaInicio || a.idxOriginal - b.idxOriginal);
        } else if (ordenar === 'menos-dias') {
            listaHorarios.sort(
                (a, b) =>
                    a.qtdDias - b.qtdDias || a.janelasProprias - b.janelasProprias || a.idxOriginal - b.idxOriginal,
            );
        } else if (ordenar === 'menos-janelas') {
            listaHorarios.sort(
                (a, b) =>
                    a.janelasProprias - b.janelasProprias || a.qtdDias - b.qtdDias || a.idxOriginal - b.idxOriginal,
            );
        }
        return listaHorarios;
    }

    function compararListas(a, b) {
        const len = Math.min(a.length, b.length);
        for (let i = 0; i < len; i++) if (a[i] !== b[i]) return a[i] - b[i];
        return a.length - b.length;
    }

    function somarExtremos(arr, inicio, qtd, campo, desc) {
        if (qtd <= 0) return 0;
        const vals = [];
        for (let k = inicio; k < arr.length; k++) vals.push(arr[k][campo]);
        vals.sort(desc ? (a, b) => b - a : (a, b) => a - b);
        let soma = 0;
        for (let k = 0; k < qtd && k < vals.length; k++) soma += vals[k];
        return soma;
    }

    function cotaMaisCedo(estado, lista, indice, faltamLista, extraAlvo, extraLista) {
        let minMedia = Infinity;
        if (faltamLista > 0) {
            for (let k = indice; k < lista.length; k++) if (lista[k].minMedia < minMedia) minMedia = lista[k].minMedia;
        }
        if (extraAlvo > 0) {
            for (let k = 0; k < extraLista.length; k++) {
                if (extraLista[k].minMedia < minMedia) minMedia = extraLista[k].minMedia;
            }
        }
        if (!Number.isFinite(minMedia)) return Infinity;
        const bMin =
            somarExtremos(lista, indice, faltamLista, 'minBlocos', false) +
            somarExtremos(extraLista, 0, extraAlvo, 'minBlocos', false);
        const bMax =
            somarExtremos(lista, indice, faltamLista, 'maxBlocos', true) +
            somarExtremos(extraLista, 0, extraAlvo, 'maxBlocos', true);
        const b = minMedia * estado.totalBlocos >= estado.somaInicio ? bMin : bMax;
        const denom = estado.totalBlocos + b;
        return denom ? (estado.somaInicio + minMedia * b) / denom : 0;
    }

    function criarConstrutorEntrada(maxHoras, modoVariedade) {
        return (escolhas, estado) => {
            const ordenadas = [...escolhas].sort((a, b) => a.ordem - b.ordem);
            const obrigOrdem = [];
            const extrasOrdem = [];
            const ordemTurmas = [];
            const grupo = [];
            const ordensDisc = [];
            const horarioIds = [];
            const slotIds = [];
            let preferencia = 0;
            for (const e of ordenadas) {
                preferencia += e.horario.preferencia;
                if (e.obrigatoria) obrigOrdem.push(e.ordem);
                else extrasOrdem.push(e.ordem);
                ordemTurmas.push(e.horario.idxOriginal);
                grupo.push({ codigo: e.codigo, turmas: e.horario.turmas });
                if (modoVariedade) {
                    ordensDisc.push(e.ordem);
                    horarioIds.push(e.horario.id);
                    for (const s of e.horario.slotIds) slotIds.push(s);
                }
            }
            return {
                obrig: obrigOrdem.length,
                total: ordenadas.length,
                dias: estado.dias(),
                janelas: estado.janelas(),
                preferencia,
                mediaInicio: estado.mediaInicio,
                horas: maxHoras !== null ? estado.horas : 0,
                obrigOrdem,
                extrasOrdem,
                ordemTurmas,
                grupo,
                ordensDisc,
                horarioIds,
                slotIds,
            };
        };
    }

    function criarColetorVariedade({
        maxResultados,
        qtdPreparados,
        proximoHorarioId,
        construirEntrada,
        compararDesempateBase,
    }) {
        const travadas = [];
        let faixa = [];
        const usoCodigo = new Int16Array(qtdPreparados);
        const usoTurma = new Int16Array(proximoHorarioId);
        const usoSlot = new Int16Array(105);
        let semMelhoraNoRamo = 0;
        let excedeuMaxResultados = false;

        const atualizar = (entrada, delta) => {
            for (let i = 0; i < entrada.ordensDisc.length; i++) {
                usoCodigo[entrada.ordensDisc[i]] += delta;
                usoTurma[entrada.horarioIds[i]] += delta;
            }
            for (let i = 0; i < entrada.slotIds.length; i++) usoSlot[entrada.slotIds[i]] += delta;
        };
        const redundanciaEntrada = (entrada) => {
            let c = 0;
            let t = 0;
            let s = 0;
            for (let i = 0; i < entrada.ordensDisc.length; i++) {
                c += usoCodigo[entrada.ordensDisc[i]] - 1;
                t += usoTurma[entrada.horarioIds[i]] - 1;
            }
            for (let i = 0; i < entrada.slotIds.length; i++) s += usoSlot[entrada.slotIds[i]] - 1;
            return c * 1000000 + t * 1000 + s;
        };
        const redundanciaEscolhas = (escolhas) => {
            let c = 0;
            let t = 0;
            let s = 0;
            for (let i = 0; i < escolhas.length; i++) {
                const e = escolhas[i];
                c += usoCodigo[e.ordem];
                t += usoTurma[e.horario.id];
                for (let j = 0; j < e.horario.slotIds.length; j++) s += usoSlot[e.horario.slotIds[j]];
            }
            return c * 1000000 + t * 1000 + s;
        };
        const consolidarFaixa = () => {
            if (!faixa.length) return;
            faixa.sort(compararDesempateBase);
            travadas.push(
                ...diversificarGrupos(
                    faixa.map((e) => e.grupo),
                    maxResultados - travadas.length,
                ),
            );
            faixa = [];
            usoCodigo.fill(0);
            usoTurma.fill(0);
            usoSlot.fill(0);
        };

        return {
            temSolucao: () => travadas.length + faixa.length > 0,
            nivelCheio: () => travadas.length + faixa.length >= maxResultados,
            atingiuLimitePadrao: () => false,
            podeContinuar: () => true,
            resetarRamo: () => {
                semMelhoraNoRamo = 0;
            },
            ramoSaturado: () => faixa.length >= maxResultados - travadas.length && semMelhoraNoRamo >= 200,
            consolidarFaixa,
            registrar(escolhas, estado) {
                if (!escolhas.length) return;
                const limiteFaixa = maxResultados - travadas.length;
                if (limiteFaixa <= 0) {
                    excedeuMaxResultados = true;
                    return;
                }
                if (faixa.length < limiteFaixa) {
                    const entrada = construirEntrada(escolhas, estado);
                    faixa.push(entrada);
                    atualizar(entrada, 1);
                    semMelhoraNoRamo = 0;
                    return;
                }
                excedeuMaxResultados = true;
                let piorIdx = 0;
                let piorScore = -1;
                for (let i = 0; i < faixa.length; i++) {
                    const score = redundanciaEntrada(faixa[i]);
                    if (score > piorScore) {
                        piorScore = score;
                        piorIdx = i;
                    }
                }
                const removida = faixa[piorIdx];
                atualizar(removida, -1);
                if (redundanciaEscolhas(escolhas) < piorScore) {
                    const entrada = construirEntrada(escolhas, estado);
                    faixa[piorIdx] = entrada;
                    atualizar(entrada, 1);
                    semMelhoraNoRamo = 0;
                    return;
                }
                atualizar(removida, 1);
                semMelhoraNoRamo++;
            },
            finalizar() {
                consolidarFaixa();
                return travadas.slice(0, maxResultados);
            },
            get excedeuMaxResultados() {
                return excedeuMaxResultados;
            },
        };
    }

    function criarColetorOtimizacao({
        ordenar,
        ehOtimizacao,
        maxResultados,
        extraLista,
        construirEntrada,
        compararDesempateBase,
    }) {
        const compararOtimizacao = (a, b) => {
            if (a.obrig !== b.obrig) return b.obrig - a.obrig;
            if (ordenar === 'menos-dias') {
                return a.dias - b.dias || b.total - a.total || a.janelas - b.janelas || compararDesempateBase(a, b);
            }
            if (ordenar === 'menos-janelas') {
                return a.janelas - b.janelas || b.total - a.total || a.dias - b.dias || compararDesempateBase(a, b);
            }
            if (ordenar === 'mais-cedo') {
                const diffMedia = a.mediaInicio - b.mediaInicio;
                if (Math.abs(diffMedia) > EPS) return diffMedia;
            }
            return b.total - a.total || compararDesempateBase(a, b);
        };

        const top = [];
        let excedeuMaxResultados = false;

        return {
            temSolucao: () => top.length > 0,
            // Um nível com menos extras ainda pode melhorar o critério escolhido.
            nivelCheio: () =>
                top.length >= maxResultados &&
                (!ehOtimizacao ||
                    (ordenar === 'menos-janelas' && top[maxResultados - 1].janelas === 0) ||
                    (ordenar === 'menos-dias' && top[maxResultados - 1].dias === 1)),
            atingiuLimitePadrao: () => !ehOtimizacao && top.length >= maxResultados,
            marcarExcedeu: () => {
                excedeuMaxResultados = true;
            },
            podeContinuar(estado, lista, indice, faltamLista, extraAlvo, alvoObrig, alvoTotal) {
                if (!ehOtimizacao || top.length < maxResultados) return true;
                const pior = top[maxResultados - 1];
                if (pior.obrig !== alvoObrig || alvoTotal > pior.total) return true;
                if (ordenar === 'menos-dias') {
                    const d = estado.dias();
                    if (d > pior.dias) return false;
                    if (d === pior.dias) {
                        if (alvoTotal < pior.total) return false;
                        const j = estado.janelas();
                        const bMax =
                            somarExtremos(lista, indice, faltamLista, 'maxBlocos', true) +
                            somarExtremos(extraLista, 0, extraAlvo, 'maxBlocos', true);
                        if (j > pior.janelas && j - bMax > pior.janelas) return false;
                    }
                    return true;
                }
                if (ordenar === 'menos-janelas') {
                    const j = estado.janelas();
                    if (j > pior.janelas) {
                        const bMax =
                            somarExtremos(lista, indice, faltamLista, 'maxBlocos', true) +
                            somarExtremos(extraLista, 0, extraAlvo, 'maxBlocos', true);
                        const minJ = Math.max(0, j - bMax);
                        return (
                            minJ < pior.janelas ||
                            (minJ === pior.janelas && alvoTotal === pior.total && estado.dias() <= pior.dias)
                        );
                    }
                    return pior.janelas > 0 || (alvoTotal === pior.total && estado.dias() <= pior.dias);
                }
                if (ordenar === 'mais-cedo' && estado.totalBlocos > 0) {
                    return (
                        cotaMaisCedo(estado, lista, indice, faltamLista, extraAlvo, extraLista) <=
                        pior.mediaInicio + EPS
                    );
                }
                return true;
            },
            resetarRamo: () => {},
            ramoSaturado: () => false,
            consolidarFaixa: () => {},
            registrar(escolhas, estado) {
                if (!escolhas.length) return;
                if (!ehOtimizacao) {
                    if (top.length >= maxResultados) {
                        excedeuMaxResultados = true;
                        return;
                    }
                    top.push(construirEntrada(escolhas, estado));
                    return;
                }
                if (top.length >= maxResultados) {
                    const pior = top[maxResultados - 1];
                    let obrig = 0;
                    for (const e of escolhas) if (e.obrigatoria) obrig++;
                    if (obrig < pior.obrig) {
                        excedeuMaxResultados = true;
                        return;
                    }
                    if (obrig === pior.obrig && escolhas.length === pior.total) {
                        const d = estado.dias();
                        const j = estado.janelas();
                        if (
                            (ordenar === 'menos-dias' && (d > pior.dias || (d === pior.dias && j > pior.janelas))) ||
                            (ordenar === 'menos-janelas' &&
                                (j > pior.janelas || (j === pior.janelas && d > pior.dias))) ||
                            (ordenar === 'mais-cedo' && estado.mediaInicio > pior.mediaInicio + EPS)
                        ) {
                            excedeuMaxResultados = true;
                            return;
                        }
                    }
                }
                const entrada = construirEntrada(escolhas, estado);
                if (top.length >= maxResultados && compararOtimizacao(entrada, top[maxResultados - 1]) >= 0) {
                    excedeuMaxResultados = true;
                    return;
                }
                let pos = top.length;
                while (pos > 0 && compararOtimizacao(entrada, top[pos - 1]) < 0) pos--;
                top.splice(pos, 0, entrada);
                if (top.length > maxResultados) {
                    top.pop();
                    excedeuMaxResultados = true;
                }
            },
            finalizar() {
                if (!ehOtimizacao) {
                    top.sort((a, b) => b.obrig - a.obrig || b.total - a.total || compararDesempateBase(a, b));
                }
                return top.slice(0, maxResultados).map((e) => e.grupo);
            },
            get excedeuMaxResultados() {
                return excedeuMaxResultados;
            },
        };
    }

    function criarColetorResultados(opcoes) {
        const { maxHoras, modoVariedade } = opcoes;
        const compararDesempateBase = (a, b) =>
            b.preferencia - a.preferencia ||
            (maxHoras !== null ? b.horas - a.horas : 0) ||
            compararListas(a.obrigOrdem, b.obrigOrdem) ||
            compararListas(a.extrasOrdem, b.extrasOrdem) ||
            compararListas(a.ordemTurmas, b.ordemTurmas);
        const construirEntrada = criarConstrutorEntrada(maxHoras, modoVariedade);
        if (modoVariedade) {
            return criarColetorVariedade({ ...opcoes, construirEntrada, compararDesempateBase });
        }
        return criarColetorOtimizacao({ ...opcoes, construirEntrada, compararDesempateBase });
    }

    return {
        diversificarGrupos,
        ordenarHorariosPorCriterio,
        criarColetorResultados,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GradeClassificacao;
