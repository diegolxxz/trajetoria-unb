/* global module */
const GradeArquivos = (() => {
    const copiar = (valor) => JSON.parse(JSON.stringify(valor));
    const falhar = () => {
        throw new Error('Backup ou plano inválido: confira os campos, limites e datas.');
    };
    const objeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    function texto(v, max = 200, vazio = false) {
        if (typeof v !== 'string' || v.length > max || (!vazio && !v.trim()) || v.includes(String.fromCharCode(0)))
            falhar();
        return v;
    }
    function lista(v, max) {
        if (!Array.isArray(v) || v.length > max) falhar();
        return v;
    }
    function data(v) {
        if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) falhar();
        const d = new Date(v + 'T00:00:00Z');
        if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== v) falhar();
        return d;
    }
    function turma(v) {
        if (!objeto(v)) falhar();
        const textos = (valores, max, tamanho) => lista(valores, max).map((s) => texto(s, tamanho));
        for (const campo of ['vagas', 'matriculados']) {
            if (v[campo] !== null && (!Number.isSafeInteger(v[campo]) || v[campo] < 0 || v[campo] > 1000000)) falhar();
        }
        const professores = lista(v.professores, 100).map((p) => {
            if (typeof p === 'string') return texto(p, 300);
            if (
                !objeto(p) ||
                (p.cargaHoraria !== null &&
                    (!Number.isFinite(p.cargaHoraria) || p.cargaHoraria < 0 || p.cargaHoraria > 10000))
            )
                falhar();
            return { nome: texto(p.nome, 300), cargaHoraria: p.cargaHoraria };
        });
        const resultado = {
            numero: texto(v.numero, 40),
            horarios: textos(v.horarios, 100, 200),
            professores,
            local: v.local === null ? null : texto(v.local, 1000, true),
            vagas: v.vagas,
            matriculados: v.matriculados,
            unidades: textos(v.unidades, 100, 300),
        };
        if (v.horariosPeriodos !== undefined) {
            const periodos = lista(v.horariosPeriodos, 50).map((bloco) => {
                if (!objeto(bloco)) falhar();
                const horariosBloco = textos(bloco.horarios, 100, 200);
                if (!horariosBloco.length) falhar();
                if ((bloco.inicio === null) !== (bloco.fim === null)) falhar();
                if (bloco.inicio !== null) {
                    const inicio = data(bloco.inicio);
                    const fim = data(bloco.fim);
                    if (fim < inicio) falhar();
                }
                return { horarios: horariosBloco, inicio: bloco.inicio, fim: bloco.fim };
            });
            if (!periodos.length) falhar();
            resultado.horariosPeriodos = periodos;
        }
        return resultado;
    }
    function normalizarPlano(p) {
        if (!objeto(p)) falhar();
        const id = texto(p.id, 100);
        const nome = texto(p.nome);
        if (typeof p.semestre !== 'string' || !/^\d{4}\.[1-4]$/.test(p.semestre)) falhar();
        const codigos = new Set();
        const disciplinas = lista(p.disciplinas, 20).map((d) => {
            if (!objeto(d) || typeof d.obrigatoria !== 'boolean') falhar();
            const codigo = texto(d.codigo, 40);
            if (codigos.has(codigo)) falhar();
            codigos.add(codigo);
            const disciplina = { codigo, obrigatoria: d.obrigatoria };
            if (d.ativa !== undefined) {
                if (typeof d.ativa !== 'boolean') falhar();
                disciplina.ativa = d.ativa;
            }
            if (d.permitidas !== undefined) {
                if (d.permitidas === null) disciplina.permitidas = null;
                else {
                    const permitidas = lista(d.permitidas, 500).map((id) => texto(id, 4000));
                    if (!permitidas.length || new Set(permitidas).size !== permitidas.length) falhar();
                    disciplina.permitidas = permitidas;
                }
            }
            return disciplina;
        });
        const escolhidas = new Set();
        const selecionadas = lista(p.selecionadas, 20).map((s) => {
            if (!objeto(s)) falhar();
            const codigo = texto(s.codigo, 40);
            if (!codigos.has(codigo) || escolhidas.has(codigo)) falhar();
            escolhidas.add(codigo);
            return { codigo, nome: texto(s.nome, 500), turma: turma(s.turma) };
        });
        for (const campo of ['inicio', 'fim']) if (p[campo] !== '') data(p[campo]);
        const plano = { id, nome, semestre: p.semestre, disciplinas, selecionadas, inicio: p.inicio, fim: p.fim };
        if (p.filtros !== undefined) {
            if (!objeto(p.filtros)) falhar();
            plano.filtros = {};
            for (const campo of ['vagas', 'encaixe', 'extras']) {
                if (typeof p.filtros[campo] !== 'boolean') falhar();
                plano.filtros[campo] = p.filtros[campo];
            }
        }
        if (p.preferenciasGerador !== undefined) {
            const prefs = p.preferenciasGerador;
            if (!objeto(prefs) || !['menos-janelas', 'variedade', 'menos-dias', 'mais-cedo'].includes(prefs.ordenar))
                falhar();
            plano.preferenciasGerador = { ordenar: prefs.ordenar };
            for (const [campo, aceitos] of [
                ['turnos', ['M', 'T', 'N']],
                ['diasBloqueados', [2, 3, 4, 5, 6, 7]],
            ]) {
                if (prefs[campo] === undefined) continue;
                const valores = lista(prefs[campo], aceitos.length);
                if (new Set(valores).size !== valores.length || valores.some((v) => !aceitos.includes(v))) falhar();
                plano.preferenciasGerador[campo] = [...valores];
            }
        }
        if (p.limiteHoras !== undefined) {
            if (p.limiteHoras === null) plano.limiteHoras = null;
            else {
                if (
                    !Number.isSafeInteger(p.limiteHoras) ||
                    p.limiteHoras < 330 ||
                    p.limiteHoras > 960 ||
                    p.limiteHoras % 15 !== 0
                )
                    falhar();
                plano.limiteHoras = p.limiteHoras;
            }
        }
        return plano;
    }
    function validarBackup(b) {
        if (!objeto(b) || b.versao !== 1) falhar();
        const planos = lista(b.planos, 20).map(normalizarPlano);
        const ids = new Set(planos.map((p) => p.id));
        if (ids.size !== planos.length || (planos.length ? !ids.has(b.ativo) : b.ativo !== '')) falhar();
        return { versao: 1, ativo: b.ativo, planos };
    }
    function criarHistorico(inicial) {
        return { passado: [], atual: copiar(inicial), futuro: [] };
    }
    function registrar(h, proximo) {
        if (JSON.stringify(h.atual) === JSON.stringify(proximo)) return copiar(h);
        return copiar({ passado: [...h.passado, h.atual].slice(-50), atual: proximo, futuro: [] });
    }
    function desfazer(h) {
        if (!h.passado.length) return copiar(h);
        return copiar({
            passado: h.passado.slice(0, -1),
            atual: h.passado.at(-1),
            futuro: [h.atual, ...h.futuro].slice(0, 50),
        });
    }
    function refazer(h) {
        if (!h.futuro.length) return copiar(h);
        return copiar({ passado: [...h.passado, h.atual].slice(-50), atual: h.futuro[0], futuro: h.futuro.slice(1) });
    }
    return { validarBackup, criarHistorico, registrar, desfazer, refazer };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GradeArquivos;
