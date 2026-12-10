(() => {
    const canvas = document.getElementById('globoIntercambio');
    if (!canvas || typeof Globo === 'undefined' || typeof ExploradorDados === 'undefined') return;
    const D = ExploradorDados;
    const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const BRASILIA = [-47.8828, -15.7939];
    const json = (url) =>
        fetch(url).then((resposta) => {
            if (!resposta.ok) throw new Error(`Falha ao carregar ${url}`);
            return resposta.json();
        });

    Promise.all([json('/data/globo/mapa.json'), json('/data/editais/destinos.json')])
        .then(([dadosMapa, destinos]) => {
            const mapa = D.decodificarMapa(dadosMapa);
            const globo = Globo.criar(canvas, { decorativo: true, movimentoReduzido: reduzido });
            globo.definirPontos(D.gerarPontos(mapa, 160000));
            const estados = new Float32Array(256);
            const arcos = [];
            for (const pais of destinos.paises) {
                const indice = mapa.indicePorId.get(pais.id);
                if (!indice) continue;
                estados[indice] = 1;
                const [lon, lat] = mapa.paises[indice - 1].rotulo;
                arcos.push({ chave: pais.id, lon, lat });
            }
            globo.definirEstados(estados);
            globo.definirArcos(BRASILIA, arcos);
            globo.posicionar({
                lon: -24,
                lat: 18,
                dist: globo.distanciaParaRaio(globo.tamanho.altura * 0.4),
                dx: 0,
                dy: 0,
            });
            globo.definirGiro(5);
            globo.intro(reduzido ? 0 : 2600);
            canvas.classList.add('pronto');
            new IntersectionObserver(([entrada]) => (entrada.isIntersecting ? globo.iniciar() : globo.parar())).observe(
                canvas,
            );
        })
        .catch(() => canvas.remove());
})();
