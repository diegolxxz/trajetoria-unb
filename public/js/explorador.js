(() => {
    const D = ExploradorDados;
    const $ = (id) => document.getElementById(id);
    const corpo = document.body;
    const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ponteiroFino = matchMedia('(pointer: fine)').matches;
    const numero = (valor) => AppUnB.numero(valor);
    const CHAVE_AVISOS = 'trajetoria-explorador:avisos';
    const CHAVE_FILTROS = 'trajetoria-explorador:filtros';
    const BRASILIA = [-47.8828, -15.7939];
    const GLIFOS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=<>';
    const FILTROS = {
        edital: 'filtroEdital',
        continente: 'filtroContinente',
        curso: 'filtroCurso',
        procura: 'filtroProcura',
        alocacao: 'filtroAlocacao',
    };

    const el = {
        cena: $('cena'),
        canvas: $('globo'),
        pinos: $('pinos'),
        busca: $('busca'),
        caixa: $('buscaCaixa'),
        campo: $('campoBusca'),
        limpar: $('limparBusca'),
        resultados: $('resultadosBusca'),
        painelResultados: $('painelResultados'),
        contagem: $('contagemBusca'),
        painel: $('painel'),
        rolagem: $('painelRolagem'),
        lista: $('listaUniversidades'),
        cursorArraste: $('cursorArraste'),
        cursorPais: $('cursorPais'),
        anuncio: $('anuncio'),
    };

    const estado = {
        modo: 'inicio',
        mapa: null,
        destinos: null,
        filtros: { edital: '', continente: '', curso: '', procura: '', alocacao: '' },
        filtrados: [],
        porId: new Map(),
        indice: [],
        resultados: [],
        ativo: -1,
        pais: null,
        arrastou: false,
        filtrosAbertos: false,
    };
    const pinos = new Map();
    let globo = null;

    function suave(a, b, x) {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
    }
    function plural(n, singular, pluralTexto) {
        return `${numero(n)} ${n === 1 ? singular : pluralTexto}`;
    }
    function anunciar(texto) {
        el.anuncio.textContent = '';
        requestAnimationFrame(() => (el.anuncio.textContent = texto));
    }
    function tituloCurso(nome) {
        const menores = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em']);
        return nome
            .toLocaleLowerCase('pt-BR')
            .split(' ')
            .map((p, i) => (i && menores.has(p) ? p : p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1)))
            .join(' ');
    }
    function tituloCurto(titulo) {
        return titulo.replace(/^Edital\s+/i, '');
    }

    function embaralhar(alvo, texto, duracao = 650) {
        cancelAnimationFrame(alvo._embaralhar);
        if (reduzido || !texto) {
            alvo.textContent = texto;
            return;
        }
        alvo.setAttribute('aria-label', texto);
        const inicio = performance.now();
        const passo = (agora) => {
            const t = Math.min(1, (agora - inicio) / duracao);
            const fixos = Math.floor(t * texto.length);
            let saida = texto.slice(0, fixos);
            for (let i = fixos; i < texto.length; i++) {
                saida += /\s/.test(texto[i]) ? texto[i] : GLIFOS[Math.floor(Math.random() * GLIFOS.length)];
            }
            alvo.textContent = saida;
            if (t < 1) alvo._embaralhar = requestAnimationFrame(passo);
            else alvo.removeAttribute('aria-label');
        };
        alvo._embaralhar = requestAnimationFrame(passo);
    }

    // Carregamento -----------------------------------------------------------
    const carregamento = { alvo: 0, atual: 0, fim: null };
    function animarCarregamento() {
        const valor = $('carregandoValor');
        const linha = $('carregandoLinha');
        const passo = () => {
            carregamento.atual += (carregamento.alvo - carregamento.atual) * (reduzido ? 1 : 0.09);
            if (carregamento.alvo - carregamento.atual < 0.4) carregamento.atual = carregamento.alvo;
            valor.textContent = `${Math.round(carregamento.atual)}%`;
            linha.style.transform = `scaleX(${carregamento.atual / 100})`;
            if (carregamento.atual >= 100) carregamento.fim?.();
            else requestAnimationFrame(passo);
        };
        requestAnimationFrame(passo);
    }
    async function buscarJson(url, peso) {
        const resposta = await fetch(url);
        if (!resposta.ok) throw new Error(`Falha ao carregar ${url}`);
        const dados = await resposta.json();
        carregamento.alvo += peso;
        return dados;
    }
    function fontes() {
        if (!document.fonts?.ready) return Promise.resolve();
        return Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]).then(() => {
            carregamento.alvo += 10;
        });
    }
    function quantidadePontos() {
        const pequeno = Math.min(innerWidth, innerHeight) < 640 || (navigator.hardwareConcurrency || 4) <= 4;
        return pequeno ? 230000 : 420000;
    }

    // Câmera por modo ----------------------------------------------------------
    function mobile() {
        return innerWidth < 760;
    }
    function cameraInicio() {
        const { largura, altura } = globo.tamanho;
        const raio = Math.min(altura * 0.47, largura * (mobile() ? 0.62 : 0.5));
        return { dist: globo.distanciaParaRaio(raio), dx: 0, dy: mobile() ? -0.08 : -0.14 };
    }
    function cameraMapa() {
        const { largura, altura } = globo.tamanho;
        const raio = Math.min(altura * 0.38, largura * (mobile() ? 0.46 : 0.42));
        return { dist: globo.distanciaParaRaio(raio), dx: 0, dy: mobile() ? -0.02 : -0.08 };
    }
    function cameraPais(regiao) {
        const { largura, altura } = globo.tamanho;
        const caixa = el.painel.getBoundingClientRect();
        let dx = 0;
        let dy = -0.1;
        let fracao;
        if (mobile()) {
            const topo = el.busca.offsetTop + el.busca.offsetHeight + 16;
            const folha = Math.min(altura * 0.5, 560) + 8;
            const faixa = Math.max(120, altura - folha - topo);
            dy = 1 - (topo + faixa / 2) / (altura / 2);
            fracao = Math.min((0.8 * faixa) / altura, (0.8 * largura) / altura);
        } else {
            const painel = (caixa.width || 452) + 24;
            dx = -painel / largura;
            fracao = Math.min(0.36, (0.42 * (largura - painel)) / altura);
        }
        const dist = Math.max(1.22, Math.min(4.4, globo.distanciaParaRegiao(regiao.raio, fracao)));
        return { lon: regiao.centro[0], lat: regiao.centro[1], dist, dx, dy };
    }

    // Modos ------------------------------------------------------------------
    function flipBusca(mudar) {
        const antes = el.busca.getBoundingClientRect();
        mudar();
        if (reduzido) return;
        const depois = el.busca.getBoundingClientRect();
        const dx = antes.left + antes.width / 2 - (depois.left + depois.width / 2);
        const dy = antes.top - depois.top;
        if (Math.abs(dx) + Math.abs(dy) < 2) return;
        el.busca.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
            duration: 1000,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
    }

    function definirModo(modo, { voar = true } = {}) {
        if (estado.modo === modo) return;
        const anterior = estado.modo;
        fecharResultados();
        flipBusca(() => {
            estado.modo = modo;
            corpo.dataset.modo = modo;
            if (modo !== 'inicio') definirFiltrosAbertos(false);
            else definirFiltrosAbertos(!mobile(), false);
        });
        globo.definirGiro(modo === 'inicio' ? 4 : modo === 'mapa' ? 1.6 : 0);
        globo.definirParallax(0, 0);
        if (modo !== 'pais') {
            fecharPainel();
            if (estado.pais) {
                estado.pais = null;
                globo.definirFoco(0);
                globo.selecionarArco(null);
                globo.definirDetalhe(null);
                atualizarEstadosGlobo();
                atualizarPinosAtivos();
            }
        }
        atualizarTrilha();
        if (!voar) return;
        if (modo === 'inicio') globo.irPara(cameraInicio(), 1600);
        else if (modo === 'mapa') globo.irPara({ ...cameraMapa(), lat: anterior === 'pais' ? 15 : undefined }, 1600);
    }

    function atualizarTrilha() {
        const pais = estado.pais ? estado.porId.get(estado.pais) || paisPorId(estado.pais) : null;
        $('trilhaPais').hidden = !pais;
        $('trilhaSeparador').hidden = !pais;
        $('trilhaMapa').toggleAttribute('aria-current', !pais);
        if (pais) embaralhar($('trilhaPais'), pais.nome, 500);
    }

    // Dados e filtros ------------------------------------------------------------
    function paisPorId(id) {
        return estado.destinos.paises.find((p) => p.id === id);
    }
    function indicePais(id) {
        return estado.mapa.indicePorId.get(id) || 0;
    }
    function rotulo(id) {
        return estado.mapa.paises[indicePais(id) - 1]?.rotulo || [0, 0];
    }

    function preencherFiltros() {
        const { destinos } = estado;
        const opcao = (select, valor, texto) => select.append(new Option(texto, valor));
        for (const e of destinos.editais) {
            if (
                e.temOpcoes ||
                destinos.paises.some((p) => p.universidades.some((u) => u.editais.some((x) => x.slug === e.slug)))
            ) {
                opcao($('filtroEdital'), e.slug, `${tituloCurto(e.titulo)} · ${e.mobilidade}`);
            }
        }
        for (const c of [...new Set(destinos.paises.map((p) => p.continente))].sort((a, b) =>
            a.localeCompare(b, 'pt-BR'),
        )) {
            opcao($('filtroContinente'), c, c);
        }
        for (const c of destinos.cursos) opcao($('filtroCurso'), c, tituloCurso(c));
        const salvos = AppUnB.ler(CHAVE_FILTROS, {});
        for (const [chave, id] of Object.entries(FILTROS)) {
            const select = $(id);
            if (typeof salvos?.[chave] === 'string' && [...select.options].some((o) => o.value === salvos[chave])) {
                select.value = salvos[chave];
                estado.filtros[chave] = salvos[chave];
            }
            select.addEventListener('change', () => {
                estado.filtros[chave] = select.value;
                try {
                    localStorage.setItem(CHAVE_FILTROS, JSON.stringify(estado.filtros));
                } catch {}
                aplicarFiltros(true);
            });
        }
        $('limparFiltros').addEventListener('click', () => {
            for (const [chave, id] of Object.entries(FILTROS)) {
                $(id).value = '';
                estado.filtros[chave] = '';
            }
            try {
                localStorage.removeItem(CHAVE_FILTROS);
            } catch {}
            aplicarFiltros(true);
        });
    }

    function aplicarFiltros(anunciarMudanca) {
        estado.filtrados = D.filtrar(estado.destinos, estado.filtros);
        estado.porId = new Map(estado.filtrados.map((p) => [p.id, p]));
        estado.indice = D.indiceBusca(estado.filtrados);
        const ativos = Object.values(estado.filtros).filter(Boolean).length;
        $('contagemFiltros').hidden = !ativos;
        $('contagemFiltros').textContent = ativos;
        $('alternarFiltros').setAttribute('aria-label', ativos ? `Filtros (${ativos} ativos)` : 'Mostrar filtros');
        $('limparFiltros').hidden = !ativos;
        for (const [chave, id] of Object.entries(FILTROS))
            $(id).classList.toggle('ativo', Boolean(estado.filtros[chave]));
        for (const [id, p] of pinos) {
            const visivel = estado.porId.has(id);
            p.filtrado = visivel;
            p.el.tabIndex = visivel ? 0 : -1;
            p.el.setAttribute('aria-hidden', String(!visivel));
            const dados = estado.porId.get(id);
            if (dados)
                p.el.setAttribute(
                    'aria-label',
                    `${dados.nome}: ${plural(dados.universidades.length, 'universidade', 'universidades')}`,
                );
        }
        globo.definirArcos(
            BRASILIA,
            estado.filtrados.map((p) => {
                const [lon, lat] = rotulo(p.id);
                return { chave: p.id, lon, lat };
            }),
        );
        globo.selecionarArco(estado.pais);
        atualizarEstadosGlobo();
        atualizarResumo();
        if (estado.pais) renderizarPainel(estado.pais, null, false);
        if (el.campo.value.trim()) atualizarBusca();
        const total = D.resumo(estado.filtrados);
        document.querySelectorAll('[data-total="paises"]').forEach((n) => (n.textContent = numero(total.paises)));
        if (anunciarMudanca) {
            anunciar(
                total.paises
                    ? `${plural(total.paises, 'país', 'países')} e ${plural(total.universidades, 'universidade', 'universidades')} com estes filtros.`
                    : 'Nenhum destino com estes filtros.',
            );
        }
    }

    function atualizarEstadosGlobo() {
        const estados = new Float32Array(256);
        for (const p of estado.filtrados) estados[indicePais(p.id)] = 1;
        if (estado.pais) estados[indicePais(estado.pais)] = 2;
        globo.definirEstados(estados);
    }

    function atualizarResumo() {
        const r = D.resumo(estado.filtrados);
        for (const dd of document.querySelectorAll('[data-resumo]')) {
            const texto = numero(r[dd.dataset.resumo] ?? 0);
            if (dd.textContent !== texto) embaralhar(dd, texto, 500);
        }
    }

    function definirFiltrosAbertos(aberto, animar = true) {
        estado.filtrosAbertos = aberto;
        corpo.classList.toggle('filtros-abertos', aberto);
        $('alternarFiltros').setAttribute('aria-expanded', String(aberto));
        if (aberto && animar && !reduzido) {
            $('filtros').animate(
                [
                    { opacity: 0, transform: 'translateY(-8px)' },
                    { opacity: 1, transform: 'none' },
                ],
                {
                    duration: 420,
                    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                },
            );
        }
    }

    // Pins -------------------------------------------------------------------
    function criarPino(id, nome, classe = 'pino') {
        const [lon, lat] = id === 'origem' ? BRASILIA : rotulo(id);
        const botao = document.createElement(id === 'origem' ? 'span' : 'button');
        botao.className = classe;
        if (id !== 'origem') {
            botao.type = 'button';
            botao.dataset.pais = id;
        } else {
            botao.setAttribute('aria-hidden', 'true');
        }
        const haste = document.createElement('span');
        haste.className = 'pino-haste';
        const anel = document.createElement('span');
        anel.className = 'pino-anel';
        const cabeca = document.createElement('span');
        cabeca.className = 'pino-cabeca';
        const texto = document.createElement('span');
        texto.className = 'pino-rotulo';
        texto.textContent = nome;
        botao.append(anel, haste, cabeca, texto);
        el.pinos.append(botao);
        return { el: botao, lon, lat, haste, cabeca, texto, filtrado: true, opacidade: -1 };
    }

    function criarPinos() {
        pinos.set('origem', criarPino('origem', 'UnB · Brasília', 'pino pino-origem'));
        for (const pais of estado.destinos.paises) {
            const pino = criarPino(pais.id, pais.nome);
            pino.el.addEventListener('click', () => selecionarPais(pais.id));
            pino.el.addEventListener('focus', () => {
                if (estado.modo !== 'pais' && !globo.emVoo && pino.ultimoFrente < 0.35) {
                    globo.irPara({ lon: pino.lon, lat: pino.lat }, 900);
                }
            });
            pinos.set(pais.id, pino);
        }
        globo.aoQuadro(atualizarPinos);
    }

    function atualizarPinos(g) {
        const intro = corpo.classList.contains('globo-pronto') ? 1 : 0;
        for (const [id, p] of pinos) {
            const base = g.projetar(p.lon, p.lat, 0);
            const topo = g.projetar(p.lon, p.lat, 0.04);
            p.ultimoFrente = base.frente;
            const ativo = id === estado.pais;
            const visivel = (id === 'origem' || p.filtrado ? 1 : 0) * suave(0.0, 0.16, base.frente) * intro;
            const escala = 0.55 + 0.45 * suave(0, 0.6, base.frente);
            const inclina = Math.max(-16, Math.min(16, (topo.x - base.x) * 0.45));
            const altura = (ativo ? 34 : 24) * escala;
            p.el.style.transform = `translate3d(${base.x.toFixed(1)}px, ${base.y.toFixed(1)}px, 0)`;
            p.haste.style.transform = `rotate(${Math.atan2(-altura, inclina).toFixed(3)}rad) scaleX(${Math.hypot(altura, inclina).toFixed(1)})`;
            const ponta = `translate(${inclina.toFixed(1)}px, ${(-altura).toFixed(1)}px)`;
            p.cabeca.style.transform = `${ponta} scale(${escala.toFixed(2)})`;
            p.texto.style.transform = ponta;
            if (Math.abs(p.opacidade - visivel) > 0.01) {
                p.opacidade = visivel;
                p.el.style.opacity = visivel.toFixed(2);
                p.el.classList.toggle('pino-oculto', visivel < 0.15);
            }
        }
    }

    function atualizarPinosAtivos() {
        for (const [id, p] of pinos) p.el.classList.toggle('ativo', id === estado.pais);
    }

    // Busca --------------------------------------------------------------------
    function atualizarBusca() {
        const termo = el.campo.value;
        el.limpar.hidden = !termo;
        estado.resultados = D.buscar(estado.indice, termo, 40);
        estado.ativo = estado.resultados.length ? 0 : -1;
        renderizarResultados();
    }

    function subtitulo(item) {
        if (item.tipo === 'pais') {
            return `País na ${item.detalhe.continente} · ${plural(item.detalhe.universidades.length, 'universidade', 'universidades')}`;
        }
        return `Universidade em ${item.pais} · ${plural(item.detalhe.opcoes, 'opção', 'opções')}`;
    }

    function renderizarResultados() {
        const aberto = Boolean(el.campo.value.trim());
        el.painelResultados.hidden = !aberto;
        el.caixa.classList.toggle('aberta', aberto);
        if (aberto) {
            const base = el.caixa.querySelector('.busca-linha').getBoundingClientRect().bottom;
            el.caixa.style.setProperty('--busca-maximo', `${Math.max(160, innerHeight - base - 24)}px`);
        }
        el.campo.setAttribute('aria-expanded', String(aberto));
        el.resultados.replaceChildren();
        if (!aberto) {
            el.campo.removeAttribute('aria-activedescendant');
            return;
        }
        const n = estado.resultados.length;
        el.contagem.textContent = n ? plural(n, 'resultado', 'resultados') : 'Nenhum destino encontrado';
        estado.resultados.forEach((item, i) => {
            const li = document.createElement('li');
            li.id = `resultado-${i}`;
            li.className = 'resultado';
            li.setAttribute('role', 'option');
            li.setAttribute('aria-selected', String(i === estado.ativo));
            li.style.setProperty('--i', Math.min(i, 12));
            const nome = document.createElement('span');
            nome.className = 'resultado-nome';
            nome.textContent = item.nome;
            const chip = document.createElement('span');
            chip.className = 'resultado-chip';
            chip.textContent = item.id.toLowerCase();
            nome.append(' ', chip);
            const sub = document.createElement('span');
            sub.className = 'resultado-sub';
            sub.textContent = subtitulo(item);
            li.append(nome, sub);
            li.addEventListener('pointerdown', (e) => e.preventDefault());
            li.addEventListener('click', () => escolher(item));
            li.addEventListener('pointermove', () => marcarAtivo(i, false));
            el.resultados.append(li);
        });
        marcarAtivo(estado.ativo, false);
    }

    function marcarAtivo(indice, rolar = true) {
        estado.ativo = indice;
        [...el.resultados.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === indice)));
        const atual = el.resultados.children[indice];
        if (atual) {
            el.campo.setAttribute('aria-activedescendant', atual.id);
            if (rolar) atual.scrollIntoView({ block: 'nearest' });
        } else {
            el.campo.removeAttribute('aria-activedescendant');
        }
    }

    function fecharResultados(limpar = false) {
        if (limpar) el.campo.value = '';
        el.limpar.hidden = !el.campo.value;
        el.painelResultados.hidden = true;
        el.caixa.classList.remove('aberta');
        el.campo.setAttribute('aria-expanded', 'false');
        el.campo.removeAttribute('aria-activedescendant');
    }

    function escolher(item) {
        fecharResultados(true);
        el.campo.blur();
        selecionarPais(item.id, { universidade: item.tipo === 'universidade' ? item.nome : null });
    }

    let placeholderTimer = 0;
    function ciclarPlaceholder() {
        if (reduzido) return;
        const exemplos = [
            'Pesquise um país ou universidade',
            'Experimente: Japão',
            'Experimente: Coimbra',
            'Experimente: Canadá',
        ];
        let indice = 0;
        const digitar = (texto, i = 0) => {
            el.campo.placeholder = texto.slice(0, i) || ' ';
            if (i < texto.length) placeholderTimer = setTimeout(() => digitar(texto, i + 1), 38);
            else placeholderTimer = setTimeout(proximo, 3800);
        };
        const proximo = () => {
            if (estado.modo !== 'inicio' || document.activeElement === el.campo || el.campo.value) {
                el.campo.placeholder = exemplos[0];
                placeholderTimer = setTimeout(proximo, 3800);
                return;
            }
            indice = (indice + 1) % exemplos.length;
            digitar(exemplos[indice]);
        };
        placeholderTimer = setTimeout(proximo, 4200);
    }

    // País e painel --------------------------------------------------------------
    async function selecionarPais(id, { universidade = null, historico = true } = {}) {
        const pais = paisPorId(id);
        if (!pais) return;
        const mesmo = estado.pais === id;
        estado.pais = id;
        if (historico && new URLSearchParams(location.search).get('pais') !== D.slug(pais.nome)) {
            history.pushState({ pais: id }, '', `/?pais=${D.slug(pais.nome)}`);
        }
        definirModo('pais', { voar: false });
        atualizarTrilha();
        atualizarPinosAtivos();
        renderizarPainel(id, universidade, !mesmo);
        if (mesmo) return;
        SomExplorador.tocar('voo');
        atualizarEstadosGlobo();
        globo.definirFoco(1);
        globo.selecionarArco(id);
        globo.definirDetalhe(null);
        anunciar(`${pais.nome} selecionado.`);
        const regiao = D.regiaoPais(estado.mapa, id);
        const camera = cameraPais(regiao);
        await globo.irPara(camera, 2300);
        if (estado.pais !== id) return;
        globo.definirDetalhe(detalhePais(regiao, camera.dist, indicePais(id)));
    }

    // Pontos extras em volta do país, limitados a um ponto a cada ~28 px² da tela.
    function detalhePais(regiao, dist, semente) {
        const calota = Math.max(6, Math.min(45, regiao.raio * 3.4));
        const pxPorRadiano = globo.tamanho.altura / 2 / ((dist - 1) * Math.tan((17.5 * Math.PI) / 180));
        const densidade = Math.min(3000 / Math.max(1e-5, D.areaRegiao(estado.mapa, regiao)), pxPorRadiano ** 2 / 28);
        if (densidade < (1.5 * quantidadePontos()) / (4 * Math.PI)) return null;
        const area = 2 * Math.PI * (1 - Math.cos((calota * Math.PI) / 180));
        return D.pontosNaCalota(estado.mapa, regiao.centro, calota, Math.min(110000, Math.round(densidade * area)), semente);
    }

    function selecionarPorSlug(slug, historico) {
        const pais = estado.destinos.paises.find((p) => D.slug(p.nome) === slug);
        if (pais) selecionarPais(pais.id, { historico });
    }

    function fecharPais(historico = true) {
        if (historico) history.pushState({}, '', '/');
        SomExplorador.tocar('fechar');
        definirModo('mapa');
    }

    function abrirPainel() {
        if (!el.painel.hidden && el.painel.classList.contains('aberto')) return;
        clearTimeout(el.painel._fechar);
        el.painel.hidden = false;
        el.painel.classList.remove('fechando');
        requestAnimationFrame(() => el.painel.classList.add('aberto'));
        SomExplorador.tocar('abrir');
    }

    function fecharPainel() {
        if (el.painel.hidden) return;
        el.painel.classList.remove('aberto');
        el.painel.classList.add('fechando');
        el.painel._fechar = setTimeout(
            () => {
                el.painel.hidden = true;
                el.painel.classList.remove('fechando');
            },
            reduzido ? 0 : 520,
        );
    }

    function linhaEdital(e, edital, curso) {
        return {
            edital,
            opcoes: edital?.temOpcoes ? e.opcoesFiltradas : null,
            primeira: edital?.temOpcoes && !curso ? e.primeira : null,
            alocados: e.alocadosFiltrados,
            nota: !curso || e.alocadosFiltrados ? e.menorNota : null,
        };
    }

    function tabelaEditais(universidade) {
        const editais = new Map(estado.destinos.editais.map((e) => [e.slug, e]));
        const curso = Boolean(estado.filtros.curso);
        const linhas = universidade.editais.map((e) => linhaEdital(e, editais.get(e.slug), curso));
        const colunas = [
            ['Edital', (l) => l.edital, true],
            ['Opções', (l) => l.opcoes],
            ['1ª opção', (l) => l.primeira],
            ['Alocados', (l) => l.alocados],
            ['Menor nota', (l) => (curso ? null : l.nota)],
        ].filter(([, valor, fixa]) => fixa || linhas.some((l) => valor(l) !== null && valor(l) !== undefined));
        const tabela = document.createElement('table');
        tabela.className = 'universidade-tabela';
        const cabeca = tabela.createTHead().insertRow();
        for (const [titulo] of colunas) {
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = titulo;
            if (titulo === 'Menor nota') th.title = 'Menor nota entre os alocados';
            cabeca.append(th);
        }
        const corpoTabela = tabela.createTBody();
        for (const l of linhas) {
            const tr = corpoTabela.insertRow();
            for (const [titulo, valor] of colunas) {
                const celula = tr.insertCell();
                const v = valor(l);
                if (titulo === 'Edital') {
                    const a = document.createElement('a');
                    a.href = `/intercambio/${v.slug}/`;
                    a.textContent = tituloCurto(v.titulo);
                    celula.append(a);
                } else {
                    celula.textContent = v === null || v === undefined ? '—' : numero(v);
                    if (v === null && titulo === 'Opções') celula.title = 'Opções não publicadas neste edital';
                }
            }
        }
        return tabela;
    }

    function renderizarPainel(id, universidadeFoco, animar) {
        const base = paisPorId(id);
        const pais = estado.porId.get(id);
        const universidades = (pais?.universidades || [])
            .slice()
            .sort((a, b) => b.opcoes - a.opcoes || b.alocados - a.alocados || a.nome.localeCompare(b.nome, 'pt-BR'));
        $('painelRotulo').textContent = `País · ${base.continente}`;
        if (animar) embaralhar($('painelNome'), base.nome, 600);
        else $('painelNome').textContent = base.nome;
        const numeros = $('painelNumeros');
        numeros.replaceChildren();
        for (const [titulo, valor] of [
            ['Universidades', universidades.length],
            ['Opções', pais?.opcoes ?? 0],
            ['Alocados', pais?.alocados ?? 0],
            ['Editais', pais?.editaisComDestino ?? 0],
        ]) {
            const div = document.createElement('div');
            const dt = document.createElement('dt');
            dt.textContent = titulo;
            const dd = document.createElement('dd');
            dd.textContent = numero(valor);
            div.append(dt, dd);
            numeros.append(div);
        }
        el.lista.replaceChildren();
        if (!universidades.length) {
            const li = document.createElement('li');
            li.className = 'painel-vazio';
            li.textContent = 'Nenhuma universidade deste país corresponde aos filtros.';
            el.lista.append(li);
        }
        universidades.forEach((u, i) => {
            const li = document.createElement('li');
            li.style.setProperty('--i', Math.min(i, 14));
            const botao = document.createElement('button');
            botao.type = 'button';
            botao.className = 'universidade';
            botao.setAttribute('aria-expanded', 'false');
            const detalhesId = `universidade-${i}`;
            botao.setAttribute('aria-controls', detalhesId);
            const chip = document.createElement('span');
            chip.className = 'universidade-chip';
            chip.textContent = plural(u.editais.length, 'edital', 'editais');
            const meta = document.createElement('span');
            meta.className = 'universidade-meta';
            meta.textContent = u.alocados
                ? plural(u.alocados, 'alocado', 'alocados')
                : plural(u.opcoes, 'opção', 'opções');
            const nome = document.createElement('span');
            nome.className = 'universidade-nome';
            nome.textContent = u.nome;
            botao.append(chip, meta, nome);
            const detalhes = document.createElement('div');
            detalhes.id = detalhesId;
            detalhes.className = 'universidade-detalhes';
            detalhes.hidden = true;
            detalhes.append(tabelaEditais(u));
            botao.addEventListener('click', () => alternarUniversidade(li, botao, detalhes));
            li.append(botao, detalhes);
            el.lista.append(li);
            if (universidadeFoco && D.normalizar(u.nome) === D.normalizar(universidadeFoco)) {
                alternarUniversidade(li, botao, detalhes, true);
                setTimeout(() => li.scrollIntoView({ block: 'nearest', behavior: reduzido ? 'auto' : 'smooth' }), 650);
            }
        });
        if (animar) {
            el.rolagem.scrollTop = 0;
            el.painel.classList.remove('entrando');
            void el.painel.offsetWidth;
            el.painel.classList.add('entrando');
            desenharMiniMapa(id);
        }
        abrirPainel();
        atualizarIndicadorRolagem();
    }

    function alternarUniversidade(li, botao, detalhes, abrir = botao.getAttribute('aria-expanded') !== 'true') {
        botao.setAttribute('aria-expanded', String(abrir));
        detalhes.hidden = !abrir;
        li.classList.toggle('aberta', abrir);
        atualizarIndicadorRolagem();
    }

    function atualizarIndicadorRolagem() {
        const r = el.rolagem;
        $('painelRolar').classList.toggle('oculto', r.scrollHeight - r.clientHeight - r.scrollTop < 24);
    }

    function desenharMiniMapa(id) {
        const canvas = $('painelMapa');
        const ctx = canvas.getContext('2d');
        const regiao = D.regiaoPais(estado.mapa, id);
        const dpr = Math.min(devicePixelRatio || 1, 2);
        const lado = canvas.clientWidth || 140;
        canvas.width = canvas.height = Math.round(lado * dpr);
        const [clon, clat] = regiao.centro;
        const fator = Math.cos((clat * Math.PI) / 180);
        const passo = Math.max(1, Math.ceil(regiao.coords.length / 1600));
        const pontos = [];
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < regiao.coords.length; i += passo) {
            const [lon, lat] = regiao.coords[i];
            const x = (((lon - clon + 540) % 360) - 180) * fator;
            const y = -(lat - clat);
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
            pontos.push([x, y, Math.random()]);
        }
        const margem = 8 * dpr;
        const escala = Math.min(
            (canvas.width - 2 * margem) / (maxX - minX || 1),
            (canvas.height - 2 * margem) / (maxY - minY || 1),
        );
        const ox = (canvas.width - (maxX - minX) * escala) / 2;
        const oy = (canvas.height - (maxY - minY) * escala) / 2;
        const sorte = D.aleatorio(indicePais(id) * 97);
        const raio = Math.max(0.9, Math.min(2.2, Math.sqrt((canvas.width * canvas.height) / pontos.length) * 0.16));
        const inicio = performance.now();
        cancelAnimationFrame(canvas._quadro);
        const desenhar = (agora) => {
            const t = reduzido ? 1 : Math.min(1, (agora - inicio) / 1100);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            for (const [x, y, atraso] of pontos) {
                const a = Math.max(0, Math.min(1, (t - atraso * 0.6) / 0.4));
                if (!a) continue;
                const jitter = (sorte() - 0.5) * 0.6 * dpr;
                ctx.fillStyle = `rgba(255, ${Math.round(96 + 50 * atraso)}, ${Math.round(52 + 30 * atraso)}, ${(0.55 + 0.45 * atraso) * a})`;
                ctx.beginPath();
                ctx.arc(
                    ox + (x - minX) * escala + jitter,
                    oy + (y - minY) * escala,
                    raio * dpr * (0.7 + 0.5 * atraso),
                    0,
                    Math.PI * 2,
                );
                ctx.fill();
            }
            if (t < 1) canvas._quadro = requestAnimationFrame(desenhar);
        };
        canvas._quadro = requestAnimationFrame(desenhar);
    }

    // Ponteiro, cursor e teclado ------------------------------------------------
    const ponteiros = new Map();
    let arraste = null;
    let pinca = null;
    let hoverPendente = null;
    let paisHover = 0;

    function sobreCena(e) {
        return e.target === el.canvas || e.target === el.cena || e.target === el.pinos;
    }

    function atualizarCursorArraste(x, y, visivel) {
        if (!ponteiroFino) return;
        const mostrar = visivel && estado.modo !== 'inicio' && !estado.arrastou;
        el.cursorArraste.classList.toggle('visivel', mostrar);
        if (mostrar) el.cursorArraste.style.transform = `translate3d(${x}px, ${y + 34}px, 0)`;
    }

    function atualizarHover() {
        const pendente = hoverPendente;
        hoverPendente = null;
        if (!pendente || !globo) return;
        const { x, y, dentro } = pendente;
        let texto = '';
        let clicavel = false;
        let indice = 0;
        if (dentro && !arraste) {
            const ponto = globo.tocar(x, y);
            if (ponto) {
                indice = D.paisEm(estado.mapa, ponto[0], ponto[1]);
                const info = estado.mapa.paises[indice - 1];
                const pais = info && estado.porId.get(info.id);
                if (pais) {
                    texto = `${pais.nome} · ${plural(pais.universidades.length, 'universidade', 'universidades')}`;
                    clicavel = true;
                } else if (info?.id === 'BRA') {
                    texto = 'Brasil · ponto de partida';
                } else if (info) {
                    texto = info.nome;
                }
            }
            el.cena.classList.toggle('sobre-destino', clicavel);
            el.cena.classList.toggle('sobre-globo', Boolean(ponto));
        }
        if (clicavel && indice !== paisHover) SomExplorador.tocar('hover');
        paisHover = clicavel ? indice : 0;
        el.cursorPais.classList.toggle('visivel', Boolean(texto) && ponteiroFino);
        el.cursorPais.classList.toggle('destino', clicavel);
        if (texto) {
            if (el.cursorPais.textContent !== texto) el.cursorPais.textContent = texto;
            el.cursorPais.style.transform = `translate3d(${x}px, ${y - 44}px, 0)`;
        }
    }

    function ligarPonteiro() {
        el.cena.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.pino') || e.button > 0) return;
            el.cena.setPointerCapture(e.pointerId);
            ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (ponteiros.size === 2) {
                const [a, b] = [...ponteiros.values()];
                pinca = { distancia: Math.hypot(a.x - b.x, a.y - b.y) };
                arraste = null;
                return;
            }
            arraste = {
                x: e.clientX,
                y: e.clientY,
                inicioX: e.clientX,
                inicioY: e.clientY,
                t: performance.now(),
                moveu: false,
                vx: 0,
                vy: 0,
            };
        });
        el.cena.addEventListener('pointermove', (e) => {
            if (ponteiros.has(e.pointerId)) ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pinca && ponteiros.size === 2) {
                const [a, b] = [...ponteiros.values()];
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                if (estado.modo === 'inicio') definirModo('mapa');
                globo.zoom(pinca.distancia / d);
                pinca.distancia = d;
                return;
            }
            if (arraste) {
                const dx = e.clientX - arraste.x;
                const dy = e.clientY - arraste.y;
                if (!arraste.moveu && Math.hypot(e.clientX - arraste.inicioX, e.clientY - arraste.inicioY) > 5) {
                    arraste.moveu = true;
                    corpo.classList.add('arrastando');
                    if (estado.modo === 'inicio') definirModo('mapa', { voar: false });
                    estado.arrastou = true;
                    atualizarCursorArraste(0, 0, false);
                    el.cursorPais.classList.remove('visivel');
                }
                if (arraste.moveu) {
                    const agora = performance.now();
                    const dt = Math.max(1, agora - arraste.t) / 1000;
                    const graus = globo.arrastar(dx, dy);
                    arraste.vx = arraste.vx * 0.6 + ((-dx * graus) / dt) * 0.4;
                    arraste.vy = arraste.vy * 0.6 + ((dy * graus) / dt) * 0.4;
                    arraste.t = agora;
                }
                arraste.x = e.clientX;
                arraste.y = e.clientY;
                return;
            }
            if (estado.modo === 'inicio') {
                globo.definirParallax((e.clientX / innerWidth - 0.5) * 12, (e.clientY / innerHeight - 0.5) * 8);
            }
        });
        const soltar = (e) => {
            ponteiros.delete(e.pointerId);
            if (pinca) {
                if (ponteiros.size < 2) pinca = null;
                return;
            }
            if (!arraste) return;
            const final = arraste;
            arraste = null;
            corpo.classList.remove('arrastando');
            if (final.moveu) {
                const parado = performance.now() - final.t > 90;
                globo.soltar(parado ? 0 : final.vx, parado ? 0 : final.vy);
                return;
            }
            globo.soltar();
            if (e.type !== 'pointerup') return;
            const ponto = globo.tocar(e.clientX, e.clientY);
            if (!ponto) return;
            const info = estado.mapa.paises[D.paisEm(estado.mapa, ponto[0], ponto[1]) - 1];
            if (info && estado.porId.has(info.id)) selecionarPais(info.id);
        };
        el.cena.addEventListener('pointerup', soltar);
        el.cena.addEventListener('pointercancel', soltar);
        el.cena.addEventListener(
            'wheel',
            (e) => {
                e.preventDefault();
                if (estado.modo === 'inicio') {
                    if (e.deltaY > 0) definirModo('mapa');
                    return;
                }
                globo.zoom(Math.exp(e.deltaY * 0.0012));
            },
            { passive: false },
        );
        document.addEventListener('pointermove', (e) => {
            if (e.pointerType !== 'mouse') return;
            const dentro = sobreCena(e);
            atualizarCursorArraste(e.clientX, e.clientY, dentro && !arraste);
            if (!hoverPendente) requestAnimationFrame(atualizarHover);
            hoverPendente = { x: e.clientX, y: e.clientY, dentro };
        });
        document.addEventListener('pointerleave', () => {
            atualizarCursorArraste(0, 0, false);
            el.cursorPais.classList.remove('visivel');
        });
    }

    function ligarTeclado() {
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (document.querySelector('dialog[open]')) return;
                if (!el.painelResultados.hidden) {
                    fecharResultados(true);
                    return;
                }
                if (estado.modo === 'pais') fecharPais();
                else if (estado.modo === 'mapa') definirModo('inicio');
                return;
            }
            const alvo = e.target;
            if (alvo !== document.body && alvo !== el.canvas && !alvo.classList?.contains('pino')) return;
            const passos = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };
            if (passos[e.key]) {
                e.preventDefault();
                if (estado.modo === 'inicio') definirModo('mapa', { voar: false });
                const [lon, lat] = passos[e.key];
                globo.irPara(
                    { lon: globo.camera.lon + lon, lat: Math.max(-70, Math.min(70, globo.camera.lat - lat)) },
                    500,
                );
            } else if (e.key === '+' || e.key === '=') {
                zoom(0.78);
            } else if (e.key === '-') {
                zoom(1 / 0.78);
            }
        });
        el.campo.addEventListener('keydown', (e) => {
            const n = estado.resultados.length;
            if (e.key === 'ArrowDown' && n) {
                e.preventDefault();
                if (el.painelResultados.hidden) atualizarBusca();
                marcarAtivo((estado.ativo + 1) % n);
            } else if (e.key === 'ArrowUp' && n) {
                e.preventDefault();
                marcarAtivo((estado.ativo - 1 + n) % n);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const item = estado.resultados[estado.ativo] || estado.resultados[0];
                if (item) escolher(item);
            }
        });
    }

    function zoom(fator) {
        if (estado.modo === 'inicio') definirModo('mapa');
        globo.zoom(fator);
    }

    // Avisos, som e diálogo --------------------------------------------------------
    function mostrarAvisos() {
        const vistos = AppUnB.ler(CHAVE_AVISOS, {}) || {};
        const avisos = [
            ['avisoMapa', 'fecharAvisoMapa', 'mapa'],
            ['avisoProjeto', 'fecharAvisoProjeto', 'projeto'],
        ];
        for (const [id, botao, chave] of avisos) {
            const aviso = $(id);
            aviso.hidden = Boolean(vistos[chave]);
            $(botao).addEventListener('click', () => {
                vistos[chave] = true;
                try {
                    localStorage.setItem(CHAVE_AVISOS, JSON.stringify(vistos));
                } catch {}
                aviso.classList.add('saindo');
                setTimeout(() => (aviso.hidden = true), reduzido ? 0 : 380);
            });
        }
    }

    function atualizarBotaoSom() {
        const ligado = SomExplorador.ligado || armadoSom;
        $('btnSom').classList.toggle('ligado', ligado);
        $('btnSomTexto').textContent = ligado ? 'Desligar som' : 'Ligar som';
        corpo.classList.toggle('som-ligado', ligado);
    }
    let armadoSom = false;
    function ligarSom() {
        $('btnSom').addEventListener('click', () => {
            const novo = !(SomExplorador.ligado || armadoSom);
            armadoSom = false;
            SomExplorador.definir(novo);
            atualizarBotaoSom();
            anunciar(novo ? 'Som ligado.' : 'Som desligado.');
        });
        if (SomExplorador.preferencia()) {
            armadoSom = true;
            const primeiro = (e) => {
                if (e.target.closest?.('#btnSom')) return;
                document.removeEventListener('pointerdown', primeiro, true);
                document.removeEventListener('keydown', primeiro, true);
                if (!armadoSom) return;
                armadoSom = false;
                SomExplorador.definir(true);
                atualizarBotaoSom();
            };
            document.addEventListener('pointerdown', primeiro, true);
            document.addEventListener('keydown', primeiro, true);
        }
        atualizarBotaoSom();
        let ultimo = null;
        document.addEventListener('pointerover', (e) => {
            const alvo = e.target.closest?.(
                '[data-som-hover], .pino, .resultado, .universidade, .filtro, .botao-pilula',
            );
            if (alvo && alvo !== ultimo) SomExplorador.tocar('hover');
            ultimo = alvo;
        });
        document.addEventListener('click', (e) => {
            if (e.target.closest?.('button, a, .resultado') && !e.target.closest('#btnSom'))
                SomExplorador.tocar('clique');
        });
    }

    function ligarDialogo() {
        const dialogo = $('dialogoInfo');
        $('btnInfo').addEventListener('click', () => dialogo.showModal());
        $('fecharDialogo').addEventListener('click', () => dialogo.close());
        dialogo.addEventListener('click', (e) => {
            if (e.target === dialogo) dialogo.close();
        });
    }

    // Ligações gerais ------------------------------------------------------------
    function ligarInterface() {
        el.campo.addEventListener('input', () => {
            atualizarBusca();
            SomExplorador.tocar('tecla');
        });
        el.campo.addEventListener('focus', () => {
            if (el.campo.value.trim()) atualizarBusca();
        });
        el.campo.addEventListener('blur', () =>
            setTimeout(() => {
                if (document.activeElement !== el.campo) fecharResultados();
            }, 120),
        );
        el.limpar.addEventListener('click', () => {
            fecharResultados(true);
            el.campo.focus();
        });
        $('alternarFiltros').addEventListener('click', () => definirFiltrosAbertos(!estado.filtrosAbertos));
        $('btnExplorar').addEventListener('click', () => definirModo('mapa'));
        $('fecharPainel').addEventListener('click', () => fecharPais());
        $('trilhaMapa').addEventListener('click', () => (estado.modo === 'pais' ? fecharPais() : null));
        $('trilhaInicio').addEventListener('click', (e) => {
            e.preventDefault();
            if (estado.modo === 'pais') history.pushState({}, '', '/');
            definirModo('inicio');
        });
        $('zoomMais').addEventListener('click', () => zoom(0.75));
        $('zoomMenos').addEventListener('click', () => zoom(1 / 0.75));
        el.rolagem.addEventListener('scroll', atualizarIndicadorRolagem, { passive: true });
        addEventListener('popstate', () => {
            const slug = new URLSearchParams(location.search).get('pais');
            if (slug) selecionarPorSlug(slug, false);
            else if (estado.modo === 'pais') {
                SomExplorador.tocar('fechar');
                definirModo('mapa');
            }
        });
        let espera = 0;
        addEventListener('resize', () => {
            clearTimeout(espera);
            espera = setTimeout(() => {
                const alvo =
                    estado.modo === 'inicio'
                        ? cameraInicio()
                        : estado.modo === 'mapa'
                          ? cameraMapa()
                          : cameraPais(D.regiaoPais(estado.mapa, estado.pais));
                Object.assign(globo.alvo, { dist: alvo.dist, dx: alvo.dx, dy: alvo.dy });
            }, 150);
        });
    }

    function revelar() {
        const camera = cameraInicio();
        globo.posicionar({ lon: -28, lat: 16, ...camera });
        globo.intro(reduzido ? 0 : 3000);
        globo.iniciar();
        corpo.classList.add('pronto');
        setTimeout(() => corpo.classList.add('globo-pronto'), reduzido ? 0 : 1900);
        const carregando = $('carregando');
        carregando.classList.add('saindo');
        setTimeout(() => carregando.remove(), reduzido ? 0 : 900);
        setTimeout(atualizarResumo, reduzido ? 0 : 1600);
        mostrarAvisos();
        ciclarPlaceholder();
        const slug = new URLSearchParams(location.search).get('pais');
        if (slug) setTimeout(() => selecionarPorSlug(slug, false), reduzido ? 0 : 1500);
    }

    function falhar(erro) {
        console.error(erro);
        corpo.classList.add('pronto', 'sem-globo');
        $('carregando')?.remove();
        const aviso = document.querySelector('.hero-subtitulo');
        aviso.textContent = 'Não foi possível carregar o globo agora. ';
        const link = document.createElement('a');
        link.href = '/intercambio/';
        link.textContent = 'Consulte os editais de intercâmbio.';
        aviso.append(link);
    }

    async function iniciar() {
        animarCarregamento();
        carregamento.alvo = 8;
        try {
            const [mapa, destinos] = await Promise.all([
                buscarJson('/data/globo/mapa.json', 42),
                buscarJson('/data/editais/destinos.json', 30),
                fontes(),
            ]);
            estado.mapa = D.decodificarMapa(mapa);
            estado.destinos = destinos;
            globo = Globo.criar(el.canvas, { movimentoReduzido: reduzido });
            globo.definirPontos(D.gerarPontos(estado.mapa, quantidadePontos()));
            criarPinos();
            preencherFiltros();
            aplicarFiltros(false);
            ligarInterface();
            ligarPonteiro();
            ligarTeclado();
            ligarSom();
            ligarDialogo();
            definirFiltrosAbertos(!mobile(), false);
            carregamento.alvo = 100;
            await new Promise((resolver) => {
                carregamento.fim = resolver;
                if (carregamento.atual >= 100) resolver();
            });
            revelar();
        } catch (erro) {
            falhar(erro);
        }
    }

    iniciar();
})();
