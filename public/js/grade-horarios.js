/* Interpretação de horários SIGAA, faixas de datas, conflitos, identidades e métricas de grade. */
const GradeHorarios = (() => {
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
    const JANELAS_POR_MASCARA = new Uint8Array(1 << 15);
    for (let mask = 1; mask < 1 << 15; mask++) {
        let lsb = 0;
        while ((mask & (1 << lsb)) === 0) lsb++;
        let msb = 14;
        while ((mask & (1 << msb)) === 0) msb--;
        let bits = 0;
        for (let b = lsb; b <= msb; b++) if (mask & (1 << b)) bits++;
        JANELAS_POR_MASCARA[mask] = msb - lsb + 1 - bits;
    }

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
        const inicioDia = (((Math.floor(inicioMs / DIA_MS) + 4) % 7) + 7) % 7;
        return (dia - 1 - inicioDia + 7) % 7 <= span;
    }

    function intervalosConflitam(dia, aInicio, aFim, bInicio, bFim) {
        if (aInicio == null || aFim == null || bInicio == null || bFim == null) return true;
        const inicio = Math.max(aInicio, bInicio);
        const fim = Math.min(aFim, bFim);
        return inicio <= fim && diaOcorreNoIntervalo(dia, inicio, fim);
    }

    function intervalosContiguos(lista) {
        if (lista.length <= 1) return true;
        const ordenados = [...lista].sort((a, b) => (a.inicioMs ?? -Infinity) - (b.inicioMs ?? -Infinity));
        for (let i = 1; i < ordenados.length; i++) {
            const ant = ordenados[i - 1];
            const atu = ordenados[i];
            if (ant.fimMs == null || atu.inicioMs == null || atu.inicioMs - ant.fimMs > DIA_MS) return false;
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
        return {
            valido,
            temDatas: faixas.some((f) => f.inicioMs != null && f.fimMs != null),
            variavel: listaPeriodos.length > 1 && blocos.some((b) => b.parcial),
            faixas,
            blocos,
            invalidos,
        };
    }

    function faixasConflitam(faixasA, faixasB) {
        const mapaA = new Map();
        for (const f of faixasA) {
            let lista = mapaA.get(f.chave);
            if (!lista) mapaA.set(f.chave, (lista = []));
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
        return { dias: blocosPorDia.size, janelas, mediaInicio: totalBlocos ? somaInicio / totalBlocos : 0 };
    }

    const mascarasConflitam = (a, b) =>
        ((a[0] & b[0]) |
            (a[1] & b[1]) |
            (a[2] & b[2]) |
            (a[3] & b[3]) |
            (a[4] & b[4]) |
            (a[5] & b[5]) |
            (a[6] & b[6])) !==
        0;

    function indexarFaixasPorSlot(faixas) {
        const mapa = new Map();
        for (let i = 0; i < faixas.length; i++) {
            const f = faixas[i];
            const slot = (f.dia - 1) * 15 + (indicePorPeriodo.get(f.periodo) ?? 0);
            let lista = mapa.get(slot);
            if (!lista) mapa.set(slot, (lista = []));
            lista.push(f);
        }
        return mapa;
    }

    function faixasHorariosConflitam(a, b) {
        if (!mascarasConflitam(a.mascaras, b.mascaras)) return false;
        const [menor, maior] =
            a.faixasPorSlot.size <= b.faixasPorSlot.size
                ? [a.faixasPorSlot, b.faixasPorSlot]
                : [b.faixasPorSlot, a.faixasPorSlot];
        for (const [slot, listaA] of menor) {
            const listaB = maior.get(slot);
            if (!listaB) continue;
            for (let i = 0; i < listaA.length; i++) {
                const fa = listaA[i];
                for (let j = 0; j < listaB.length; j++) {
                    const fb = listaB[j];
                    if (intervalosConflitam(fa.dia, fa.inicioMs, fa.fimMs, fb.inicioMs, fb.fimMs)) return true;
                }
            }
        }
        return false;
    }

    const horariosConflitam = (a, b, usaDatas) =>
        usaDatas ? faixasHorariosConflitam(a, b) : mascarasConflitam(a.mascaras, b.mascaras);

    return {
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
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GradeHorarios;
