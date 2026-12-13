/* exported GradeFiltros */
/* Persistência dos filtros de busca e restauração ao desfazer alterações. */
const GradeFiltros = (() => {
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
    return {
        lerFiltrosInterface,
        atualizarFiltrosInterface,
        obterFiltroTurma,
        definirFiltroTurma,
        paresEstado,
        capturarFiltrosTurmas,
        podarFiltrosInicio,
        sincronizarDeltaTurmas,
    };
})();
