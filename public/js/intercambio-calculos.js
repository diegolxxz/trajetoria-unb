/* global module, require */
const IntercambioCalculos = (() => {
    const calculos = typeof module !== 'undefined' ? require('./calculos.js') : CalculosUnB;

    const PAISES_CANONICOS = {
        alemanha: 'Alemanha',
        argentina: 'Argentina',
        austria: 'Áustria',
        belgica: 'Bélgica',
        bolivia: 'Bolívia',
        canada: 'Canadá',
        chile: 'Chile',
        china: 'China',
        colombia: 'Colômbia',
        'coreia do sul': 'Coreia do Sul',
        equador: 'Equador',
        espanha: 'Espanha',
        'estados unidos': 'Estados Unidos',
        finlandia: 'Finlândia',
        franca: 'França',
        india: 'Índia',
        italia: 'Itália',
        japao: 'Japão',
        letonia: 'Letônia',
        macau: 'China',
        mexico: 'México',
        polonia: 'Polônia',
        portugal: 'Portugal',
        russia: 'Rússia',
        'san marino': 'San Marino',
        taiwan: 'Taiwan',
        uruguai: 'Uruguai',
    };

    const ALIASES_UNIVERSIDADE = {
        "ecole nationale superieure de l'electronique et de ses applications":
            "École Nationale Supérieure de l'Electronique et de ses Applications (ENSEA)",
        "ecole nationale superieure de l'electronique et de ses applications (ensea)":
            "École Nationale Supérieure de l'Electronique et de ses Applications (ENSEA)",
        'universite franche - comte': 'Université Marie & Louis Pasteur',
        'universite marie & louis pasteur': 'Université Marie & Louis Pasteur',
        'universite de montpellier - iae': 'Université de Montpellier - IAE',
        "institut d'administration d'entreprises de l'universite de montpellier": 'Université de Montpellier - IAE',
        "institut d'administration des entreprises - university of montpellier (iae montpellier)":
            'Université de Montpellier - IAE',
        sciencespo: 'Sciences Po',
        "sciences po (institut d'etudes politiques de paris)": 'Sciences Po',
        'sciences po': 'Sciences Po',
        'universidad jaume i': 'Universitat Jaume I',
        'universitat jaume i': 'Universitat Jaume I',
        'universidade de beira interior': 'Universidade da Beira Interior',
        'universidade da beira interior': 'Universidade da Beira Interior',
        'universidade de vigo': 'Universidad de Vigo',
        'universidad de vigo': 'Universidad de Vigo',
        'university of new mexico': 'The University of New Mexico',
        'the university of new mexico': 'The University of New Mexico',
        'universita degli studi di firenze - scuola di achitettura':
            'Università degli Studi di Firenze – Scuola di Architettura',
        'universita degli studi di firenze - scuola di architettura':
            'Università degli Studi di Firenze – Scuola di Architettura',
        'universita degli studi di san marino': 'Università degli Studi di San Marino',
        'universidade do porto - faculdade de farmacia da universidade do porto':
            'Universidade do Porto - Faculdade de Farmácia',
        'universidade do porto - faculdade de farmacia': 'Universidade do Porto - Faculdade de Farmácia',
        'universidade do porto - faculdade de psicologia e de ciencias da educacao da universidade do porto':
            'Universidade do Porto - Faculdade de Psicologia e de Ciências da Educação',
        'universidade do porto - faculdade de psicologia e de ciencias da educacao':
            'Universidade do Porto - Faculdade de Psicologia e de Ciências da Educação',
        'universidade nova de lisboa - faculdade de ciencias e tecnologia':
            'Universidade Nova de Lisboa - Faculdade de Ciências e Tecnologia',
        'universidade politecnica de madri': 'Universidad Politécnica de Madrid',
        'universidad politecnica de madrid': 'Universidad Politécnica de Madrid',
        'universidade de santiago de compostela': 'Universidade de Santiago de Compostela',
        'universidade de navarra': 'Universidad de Navarra',
        'universidad de navarra': 'Universidad de Navarra',
        'universidade de evora': 'Universidade de Évora',
        'universitat de vic - universitat central de catalunya':
            'Universitat de Vic - Universitat Central de Catalunya',
        'universite bourgogne europe': 'Université Bourgogne Europe',
        'universite de bourgogne': 'Université Bourgogne Europe',
        'moscow state institute of international relations':
            'Moscow State Institute of International Relations (MGIMO)',
        'moscow state institute of international relations (mgimo)':
            'Moscow State Institute of International Relations (MGIMO)',
        'university of saint joseph - macau': 'University of Saint Joseph (Macau)',
        'university of saint joseph (macau)': 'University of Saint Joseph (Macau)',
        'sichuan university of science and engineering (suse)': 'Sichuan University of Science and Engineering (SUSE)',
        'hankuk university of foreign studies (hufs)': 'Hankuk University of Foreign Studies (HUFS)',
        'hamm - lippstadt university of applied sciences': 'Hamm-Lippstadt University of Applied Sciences',
        'universitat duisburg - essen': 'Universität Duisburg-Essen',
        'pontificia universidad javeriana - bogota': 'Pontificia Universidad Javeriana - Bogotá',
    };

    const IDIOMAS_CHAVE = [
        ['Alemão', /\balem[aã]o\b|\bgerman\b/i],
        ['Chinês', /\bchin[eê]s\b|\bmandarim\b|\bmandarin\b/i],
        ['Coreano', /\bcoreano\b|\bkorean\b|\btopik\b/i],
        ['Espanhol', /\bespanhol\b|\bspanish\b|\bdele\b|\bsiele\b|\bcelu\b/i],
        ['Francês', /\bfranc[eê]s\b|\bfrench\b/i],
        ['Inglês', /\bingl[eê]s\b|\benglish\b|\btoefl\b|\bielts\b|\bduolingo\b|\btoeic\b/i],
        ['Italiano', /\bitaliano\b|\bitalian\b/i],
        ['Japonês', /\bjapon[eê]s\b|\bjapanese\b|\bjlpt\b/i],
        ['Polonês', /\bpolon[eê]s\b|\bpolish\b/i],
        ['Português', /\bportugu[eê]s\b/i],
        ['Russo', /\brusso\b|\brussian\b/i],
    ];

    function chaveNorm(texto) {
        return calculos
            .normalizar(String(texto ?? '').replace(/[–—−]/g, '-'))
            .replace(/\s*-\s*/g, ' - ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function normalizarDestino(texto) {
        const bruto = String(texto ?? '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!bruto) return { pais: '', universidade: '' };
        let pais = '';
        let uni = bruto;
        const m = /^([^/-]+?)\s*(?:\/|-)\s+(.+)$/.exec(bruto);
        if (m) {
            const kPais = chaveNorm(m[1]);
            if (PAISES_CANONICOS[kPais]) {
                pais = PAISES_CANONICOS[kPais];
                uni = m[2].trim();
            }
        }
        uni = uni
            .replace(/\(\s*verificar\s+subitem\s+[\d.]+\s+do\s+edital\s*\)/gi, '')
            .replace(/\(\s*obrigat[oó]rio\s+o\s+envio\s+do\s+passaporte[^)]*\)\.?/gi, '')
            .replace(/\(\s*antiga\s+universit[eé]\s+franche-comt[eé]\s*\)/gi, '')
            .replace(/\*+/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (/^universidad\s+de\s+sevilla\s*[-–—]\s*/i.test(uni)) {
            uni = 'Universidad de Sevilla';
        }
        const canonico = ALIASES_UNIVERSIDADE[chaveNorm(uni)] || uni;
        return { pais, universidade: canonico };
    }

    function idiomasOferta(oferta) {
        const fonte = `${oferta.idioma || ''} ${oferta.proficiencia || ''}`;
        const encontrados = [];
        for (const [rotulo, rx] of IDIOMAS_CHAVE) {
            if (rx.test(fonte)) encontrados.push(rotulo);
        }
        return encontrados;
    }

    function idiomasOfertas(ofertas) {
        return [...new Set(ofertas.flatMap(idiomasOferta))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    }

    function mediana(valores) {
        if (!valores.length) return null;
        const ord = [...valores].sort((a, b) => a - b);
        const meio = Math.floor(ord.length / 2);
        return ord.length % 2 === 1 ? ord[meio] : (ord[meio - 1] + ord[meio]) / 2;
    }

    function cursoChave(nome) {
        return calculos
            .cursoBase(
                String(nome ?? '')
                    .replace(/\s+/g, ' ')
                    .trim(),
            )
            .normalize('NFC')
            .toLocaleUpperCase('pt-BR');
    }
    function numero(valor, maximo) {
        if (valor == null || String(valor).trim() === '') return null;
        const n = Number(valor);
        return Number.isFinite(n) && n >= 0 && n <= maximo ? n : null;
    }
    function alocados(edital) {
        return edital.resultados.filter((r) => r.alocacao != null && calculos.alocado(r.alocacao));
    }
    function comparar(editais, { curso = '', ira, ipf, incluirAlocados = true } = {}) {
        ira = numero(ira, 5);
        ipf = numero(ipf, 100);
        const chaveCurso = cursoChave(curso);
        return editais.map((edital) => {
            const referencias = edital.cursos.filter((c) => cursoChave(c.nome) === chaveCurso);
            const encontradas = referencias.flatMap((c) => c.variantes);
            const variantes = encontradas.length ? encontradas : [{}];
            return {
                slug: edital.slug,
                titulo: edital.titulo,
                temCurso: referencias.length > 0,
                mobilidade: edital.mobilidade,
                fontes: edital.fontes,
                formula: edital.formula,
                metodoReferencias: edital.metodoReferencias,
                referencias: variantes.map((v, indice) => ({
                    ...v,
                    indice: indice + 1,
                    media: Number.isFinite(v.media) ? v.media : null,
                    desvio: Number.isFinite(v.desvio) ? v.desvio : null,
                    diferenca: ira !== null && Number.isFinite(v.media) ? ira - v.media : null,
                    nota: v.motivo ? null : calculos.nota(ira, ipf, v.media, v.desvio, edital.formula),
                })),
                alocados: incluirAlocados ? alocados(edital) : [],
            };
        });
    }

    function agregarUniversidades(editais, indice = editais) {
        const ultimosDois = new Set(indice.slice(0, 2).map((e) => e.slug));
        const recentesCompletos =
            ultimosDois.size === 2 &&
            [...ultimosDois].every((slug) => editais.some((e) => e.slug === slug && e.vagas?.length));
        const paisPorUni = new Map();
        for (const edital of editais) {
            for (const v of edital.vagas || []) {
                const k = chaveNorm(v.universidade);
                if (v.pais && !paisPorUni.has(k)) paisPorUni.set(k, v.pais);
            }
        }
        const mapa = new Map();
        const obter = (universidade, paisInformado) => {
            const k = chaveNorm(universidade);
            if (!mapa.has(k)) {
                mapa.set(k, {
                    chave: k,
                    pais: paisInformado || paisPorUni.get(k) || '',
                    universidade,
                    porEditalMap: new Map(),
                    notasPadronizadas: [],
                    alocadosTotal: 0,
                });
            }
            const item = mapa.get(k);
            if (!item.pais && (paisInformado || paisPorUni.get(k))) {
                item.pais = paisInformado || paisPorUni.get(k);
            }
            return item;
        };

        const criarRegistroEdital = (edital) => ({
            slug: edital.slug,
            titulo: edital.titulo,
            mobilidade: edital.mobilidade,
            formulaTipo: edital.formula?.tipo || 'padronizado',
            temOferta: false,
            vagas: null,
            vagasTexto: '—',
            idioma: '',
            proficiencia: '',
            proficienciaResumo: '',
            cursos: '',
            cursosUrl: null,
            bolsa: null,
            observacao: null,
            alocados: 0,
            notas: [],
        });

        for (const edital of editais) {
            for (const v of edital.vagas || []) {
                const item = obter(v.universidade, v.pais);
                const reg = item.porEditalMap.get(edital.slug) || criarRegistroEdital(edital);
                reg.temOferta = true;
                reg.vagas = v.vagas ?? null;
                reg.vagasTexto = v.vagasTexto || (v.vagas != null ? String(v.vagas) : '—');
                reg.idioma = v.idioma || '';
                reg.proficiencia = v.proficiencia || '';
                reg.proficienciaResumo = (v.proficienciaResumo || reg.proficiencia).replaceAll('\n', ' / ');
                reg.cursos = v.cursos || '';
                reg.cursosUrl = v.cursosUrl || null;
                reg.bolsa = v.bolsa || null;
                reg.observacao = v.observacao || null;
                item.porEditalMap.set(edital.slug, reg);
            }
            for (const r of alocados(edital)) {
                const dest = normalizarDestino(r.alocacao);
                if (!dest.universidade) continue;
                const item = obter(dest.universidade, dest.pais);
                const reg = item.porEditalMap.get(edital.slug) || criarRegistroEdital(edital);
                reg.alocados++;
                item.alocadosTotal++;
                if (Number.isFinite(r.notaFinal)) {
                    reg.notas.push(r.notaFinal);
                    if (reg.formulaTipo === 'padronizado') item.notasPadronizadas.push(r.notaFinal);
                }
                item.porEditalMap.set(edital.slug, reg);
            }
        }

        const lista = [];
        for (const item of mapa.values()) {
            const porEdital = editais
                .filter((e) => item.porEditalMap.has(e.slug))
                .map((e) => {
                    const { notas, ...registro } = item.porEditalMap.get(e.slug);
                    return {
                        ...registro,
                        notaMinima: notas.length ? Math.min(...notas) : null,
                        notaMediana: mediana(notas),
                        notaMaxima: notas.length ? Math.max(...notas) : null,
                    };
                });
            const recente = porEdital.find((r) => r.temOferta) || porEdital[0];
            const teveOfertaNosUltimosDois = porEdital.some((r) => ultimosDois.has(r.slug) && r.temOferta);
            const semOfertaRecente = recentesCompletos && !teveOfertaNosUltimosDois;
            const notas = item.notasPadronizadas;
            lista.push({
                pais: item.pais || 'Não informado',
                universidade: item.universidade,
                ofertaRecente: recente,
                semOfertaRecente,
                editaisOfertados: porEdital.filter((r) => r.temOferta).length,
                alocadosTotal: item.alocadosTotal,
                notaMinima: notas.length ? Math.min(...notas) : null,
                notaMediana: mediana(notas),
                notaMaxima: notas.length ? Math.max(...notas) : null,
                porEdital,
            });
        }
        return lista.sort(
            (a, b) => a.pais.localeCompare(b.pais, 'pt-BR') || a.universidade.localeCompare(b.universidade, 'pt-BR'),
        );
    }

    return {
        comparar,
        alocados,
        numero,
        cursoChave,
        normalizarDestino,
        idiomasOferta,
        idiomasOfertas,
        agregarUniversidades,
    };
})();
if (typeof module !== 'undefined') module.exports = IntercambioCalculos;
