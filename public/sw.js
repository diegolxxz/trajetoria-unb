const PREFIXO_CACHE = 'trajetoria-';
const VERSAO = 'v1';
const CACHE_PAGINAS = `${PREFIXO_CACHE}paginas-${VERSAO}`;
const CACHE_ESTATICOS = `${PREFIXO_CACHE}estaticos-${VERSAO}`;
const CACHE_DADOS = `${PREFIXO_CACHE}dados-${VERSAO}`;
const CACHES_ATIVOS = new Set([CACHE_PAGINAS, CACHE_ESTATICOS, CACHE_DADOS]);
const ASSET_IMUTAVEL = /^\/(?:css\/bootstrap-[^/]+\.min\.css|(?:css|js)\/[^/]+\.[0-9a-f]{8}\.(?:css|js))$/;

const LIMITES = {
    [CACHE_PAGINAS]: 30,
    [CACHE_ESTATICOS]: 80,
    [CACHE_DADOS]: 30,
};

async function limitarCache(nome) {
    const maximo = LIMITES[nome];
    if (!maximo) return;
    const cache = await caches.open(nome);
    const chaves = await cache.keys();
    if (chaves.length <= maximo) return;
    await Promise.all(chaves.slice(0, chaves.length - maximo).map((chave) => cache.delete(chave)));
}

async function lerDoCache(nome, request) {
    try {
        const cache = await caches.open(nome);
        return (await cache.match(request)) || null;
    } catch {
        return null;
    }
}

async function salvarNoCache(nome, request, resposta) {
    if (!resposta || !resposta.ok || resposta.type !== 'basic') return;
    const cache = await caches.open(nome);
    await cache.put(request, resposta);
    await limitarCache(nome);
}

function guardarEmSegundoPlano(event, nome, request, resposta) {
    if (!resposta || !resposta.ok || resposta.type !== 'basic') return;
    event.waitUntil(salvarNoCache(nome, request, resposta.clone()).catch(() => {}));
}

async function networkFirst(request, nomeCache, event) {
    try {
        const resposta = await fetch(request);
        guardarEmSegundoPlano(event, nomeCache, request, resposta);
        return resposta;
    } catch {
        const emCache = await lerDoCache(nomeCache, request);
        if (emCache) return emCache;
        throw new Error('Recurso indisponível offline.');
    }
}

async function cacheFirst(request, nomeCache, event) {
    const emCache = await lerDoCache(nomeCache, request);
    if (emCache) return emCache;
    const resposta = await fetch(request);
    guardarEmSegundoPlano(event, nomeCache, request, resposta);
    return resposta;
}

async function staleWhileRevalidate(request, nomeCache, event) {
    const emCache = await lerDoCache(nomeCache, request);
    const atualizacao = fetch(request)
        .then((resposta) => {
            guardarEmSegundoPlano(event, nomeCache, request, resposta);
            return resposta;
        })
        .catch(() => null);
    if (emCache) {
        event.waitUntil(atualizacao);
        return emCache;
    }
    const daRede = await atualizacao;
    if (daRede) return daRede;
    throw new Error('Recurso indisponível offline.');
}

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((chaves) =>
                Promise.all(
                    chaves
                        .filter((chave) => chave.startsWith(PREFIXO_CACHE) && !CACHES_ATIVOS.has(chave))
                        .map((chave) => caches.delete(chave)),
                ),
            )
            .catch(() => {})
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname === '/load' || url.pathname === '/save' || url.pathname === '/sw.js') return;

    if (request.mode === 'navigate') {
        event.respondWith(networkFirst(request, CACHE_PAGINAS, event));
        return;
    }

    if (url.pathname.startsWith('/data/')) {
        event.respondWith(networkFirst(request, CACHE_DADOS, event));
        return;
    }

    if (ASSET_IMUTAVEL.test(url.pathname)) {
        event.respondWith(cacheFirst(request, CACHE_ESTATICOS, event));
        return;
    }

    if (url.pathname.startsWith('/css/') || url.pathname.startsWith('/js/')) {
        event.respondWith(networkFirst(request, CACHE_ESTATICOS, event));
        return;
    }

    if (/\.(?:ico|svg|png|webmanifest)$/.test(url.pathname)) {
        event.respondWith(staleWhileRevalidate(request, CACHE_ESTATICOS, event));
    }
});
