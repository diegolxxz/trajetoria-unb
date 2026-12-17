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
    function validarDisponibilidade(mapa) {
        if (!objeto(mapa)) falhar();
        const horarios = {};
        for (const [slot, valor] of Object.entries(mapa)) {
            if (!/^[2-7]?(M[1-5]|T[1-6]|N[1-4])$/.test(slot) || !['bloquear', 'evitar', 'preferir'].includes(valor))
                falhar();
            if (slot.length === 3 && Object.hasOwn(mapa, slot.slice(1))) falhar();
            horarios[slot] = valor;
        }
        // Planos anteriores guardavam seis chaves por faixa. Preserva exceções por dia.
        for (const slot of Object.keys(horarios)) {
            if (!slot.startsWith('2')) continue;
            const periodo = slot.slice(1);
            const semana = [2, 3, 4, 5, 6, 7].map((dia) => dia + periodo);
            if (semana.every((chave) => horarios[chave] === horarios[slot])) {
                horarios[periodo] = horarios[slot];
                for (const chave of semana) delete horarios[chave];
            }
        }
        return horarios;
    }

    // IDs salvos antes da remoção das datas regulares incluíam o bloco do semestre.
    const periodosRegulares = {
        2026.4: ['2027-01-11', '2027-02-17'],
        2027.1: ['2027-03-15', '2027-07-16'],
    };
    const localAntigo = 'Sala UAC 01 - Etapa 3 = 12/09/2026; 8hs';
    function localAtual(semestre, codigo, numero, local) {
        return semestre === '2027.1' && codigo === 'FCE0272' && numero === '04' && local === localAntigo
            ? 'Sala UAC 01'
            : local;
    }
    function atualizarId(id, semestre) {
        const regular = periodosRegulares[semestre];
        if (!regular || !id.startsWith('[') || (!id.includes(regular[0]) && !id.includes(localAntigo))) return id;
        let campos;
        try {
            campos = JSON.parse(id);
        } catch {
            return id;
        }
        if (![5, 6].includes(campos.length) || !Array.isArray(campos[2])) return id;
        campos[4] = localAtual(semestre, campos[0], campos[1], campos[4]);
        if (JSON.stringify(campos[5]) === JSON.stringify([[...regular, campos[2]]])) campos.pop();
        return JSON.stringify(campos);
    }

    function normalizarPlano(p) {
        if (!objeto(p)) falhar();
        const id = texto(p.id, 100);
        const nome = texto(p.nome);
        if (typeof p.semestre !== 'string' || !/^\d{4}\.[1-4]$/.test(p.semestre)) falhar();
        const regular = periodosRegulares[p.semestre];
        const codigos = new Set();
        const disciplinas = lista(p.disciplinas, 20).map((d) => {
            if (!objeto(d) || typeof d.obrigatoria !== 'boolean') falhar();
            const codigo = texto(d.codigo, 40);
            if (codigos.has(codigo)) falhar();
            codigos.add(codigo);
            const disciplina = { codigo, obrigatoria: d.obrigatoria };
            if (d.fixada !== undefined) disciplina.fixada = atualizarId(texto(d.fixada, 4000), p.semestre);
            if (d.ativa !== undefined) {
                if (typeof d.ativa !== 'boolean') falhar();
                disciplina.ativa = d.ativa;
            }
            if (d.corequisitoLiberado !== undefined) {
                if (typeof d.corequisitoLiberado !== 'boolean') falhar();
                disciplina.corequisitoLiberado = d.corequisitoLiberado;
            }
            if (d.permitidas !== undefined) {
                if (d.permitidas === null) disciplina.permitidas = null;
                else {
                    const permitidas = lista(d.permitidas, 500).map((id) => texto(id, 4000));
                    if (!permitidas.length || new Set(permitidas).size !== permitidas.length) falhar();
                    disciplina.permitidas = [...new Set(permitidas.map((id) => atualizarId(id, p.semestre)))];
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
            const salva = turma(s.turma);
            salva.local = localAtual(p.semestre, codigo, salva.numero, salva.local);
            const blocos = salva.horariosPeriodos;
            if (
                regular &&
                blocos?.length === 1 &&
                blocos[0].inicio === regular[0] &&
                blocos[0].fim === regular[1] &&
                JSON.stringify(blocos[0].horarios) === JSON.stringify(salva.horarios)
            )
                delete salva.horariosPeriodos;
            return { codigo, nome: texto(s.nome, 500), turma: salva };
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
            if (prefs.disponibilidade !== undefined)
                plano.preferenciasGerador.disponibilidade = validarDisponibilidade(prefs.disponibilidade);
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
        if (p.gruposJuntas !== undefined) {
            const usados = new Set();
            const grupos = lista(p.gruposJuntas, 20).map((g) => {
                const itens = lista(g, 20).map((codigo) => texto(codigo, 40));
                if (itens.length < 2 || new Set(itens).size !== itens.length) falhar();
                for (const codigo of itens) {
                    if (!codigos.has(codigo) || usados.has(codigo)) falhar();
                    usados.add(codigo);
                }
                return itens;
            });
            if (!grupos.length) falhar();
            plano.gruposJuntas = grupos;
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
    const chave = 'trajetoria-unb:grade:v1';
    function textoLocal() {
        try {
            return localStorage.getItem(chave);
        } catch {
            return undefined;
        }
    }
    function lerLocal(texto = textoLocal()) {
        if (texto === null) return { versao: 1, ativo: '', planos: [] };
        try {
            return validarBackup(JSON.parse(texto));
        } catch {
            return null;
        }
    }
    function salvarLocal(dados) {
        return AppUnB.salvar(chave, dados);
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
    return { chave, textoLocal, lerLocal, salvarLocal, validarBackup, criarHistorico, registrar, desfazer, refazer };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GradeArquivos;
