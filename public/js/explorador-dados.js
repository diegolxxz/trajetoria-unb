const ExploradorDados = (() => {
    const RAD = Math.PI / 180;
    const OURO = Math.PI * (3 - Math.sqrt(5));

    function normalizar(texto) {
        return String(texto ?? '')
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
    }

    function slug(texto) {
        return normalizar(texto)
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    }

    function aleatorio(semente) {
        let a = semente >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function decodificarMapa(dados) {
        const binario = atob(dados.mapa);
        const celulas = new Uint8Array(dados.largura * dados.altura);
        let posicao = 0;
        for (let i = 0; i < binario.length;) {
            const valor = binario.charCodeAt(i++);
            let tamanho = 0;
            for (let deslocamento = 0; ; deslocamento += 7) {
                const byte = binario.charCodeAt(i++);
                tamanho += (byte & 0x7f) * 2 ** deslocamento;
                if (byte < 0x80) break;
            }
            celulas.fill(valor, posicao, posicao + tamanho);
            posicao += tamanho;
        }
        if (posicao !== celulas.length) throw new Error('Mapa do globo incompleto.');
        const indicePorId = new Map(dados.paises.map((p, i) => [p.id, i + 1]));
        return {
            largura: dados.largura,
            altura: dados.altura,
            celulas,
            paises: dados.paises,
            indicePorId,
            cache: new Map(),
        };
    }

    function celula(mapa, lon, lat) {
        const x = Math.min(mapa.largura - 1, Math.max(0, Math.floor(((lon + 180) / 360) * mapa.largura)));
        const y = Math.min(mapa.altura - 1, Math.max(0, Math.floor(((90 - lat) / 180) * mapa.altura)));
        return y * mapa.largura + x;
    }

    function paisEm(mapa, lon, lat) {
        return mapa.celulas[celula(mapa, lon, lat)];
    }

    function vetor(lon, lat) {
        const l = lon * RAD;
        const f = lat * RAD;
        return [Math.cos(f) * Math.sin(l), Math.sin(f), Math.cos(f) * Math.cos(l)];
    }

    function coordenadas(x, y, z) {
        const r = Math.hypot(x, y, z) || 1;
        return [Math.atan2(x, z) / RAD, Math.asin(Math.max(-1, Math.min(1, y / r))) / RAD];
    }

    function distanciaAngular(a, b) {
        const [x1, y1, z1] = vetor(a[0], a[1]);
        const [x2, y2, z2] = vetor(b[0], b[1]);
        return Math.acos(Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2))) / RAD;
    }

    // Esfera de Fibonacci com leve variação: evita a espiral visível e mantém densidade uniforme.
    function gerarPontos(mapa, quantidade, semente = 7) {
        const sorte = aleatorio(semente);
        const passo = Math.sqrt((4 * Math.PI) / quantidade);
        const posicoes = [];
        const paises = [];
        const sementes = [];
        for (let i = 0; i < quantidade; i++) {
            const y = 1 - (2 * (i + 0.5)) / quantidade + (sorte() - 0.5) * passo * 0.6;
            const raio = Math.sqrt(Math.max(0, 1 - y * y));
            const theta = OURO * i + (sorte() - 0.5) * passo * 1.2;
            const x = raio * Math.sin(theta);
            const z = raio * Math.cos(theta);
            const [lon, lat] = coordenadas(x, y, z);
            const pais = paisEm(mapa, lon, lat);
            if (!pais) continue;
            const r = Math.hypot(x, y, z);
            posicoes.push(x / r, y / r, z / r);
            paises.push(pais);
            sementes.push(sorte());
        }
        return {
            posicoes: new Float32Array(posicoes),
            paises: new Float32Array(paises),
            sementes: new Float32Array(sementes),
        };
    }

    function centroCelula(mapa, indice) {
        const x = indice % mapa.largura;
        const y = Math.floor(indice / mapa.largura);
        return [((x + 0.5) / mapa.largura) * 360 - 180, 90 - ((y + 0.5) / mapa.altura) * 180];
    }

    function media(lista) {
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (const [lon, lat] of lista) {
            const [x, y, z] = vetor(lon, lat);
            sx += x;
            sy += y;
            sz += z;
        }
        return coordenadas(sx, sy, sz);
    }

    // Região principal: ignora territórios distantes (como a Guiana Francesa) no zoom e no minimapa.
    function regiaoPais(mapa, id) {
        if (mapa.cache.has(id)) return mapa.cache.get(id);
        const indice = mapa.indicePorId.get(id);
        const { largura, altura, celulas } = mapa;
        const visitado = new Uint8Array(celulas.length);
        const componentes = [];
        for (let inicio = 0; inicio < celulas.length; inicio++) {
            if (celulas[inicio] !== indice || visitado[inicio]) continue;
            const fila = [inicio];
            visitado[inicio] = 1;
            for (let k = 0; k < fila.length; k++) {
                const atual = fila[k];
                const x = atual % largura;
                const y = (atual - x) / largura;
                for (let dy = -1; dy <= 1; dy++) {
                    const ny = y + dy;
                    if (ny < 0 || ny >= altura) continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const vizinho = ny * largura + ((x + dx + largura) % largura);
                        if (celulas[vizinho] === indice && !visitado[vizinho]) {
                            visitado[vizinho] = 1;
                            fila.push(vizinho);
                        }
                    }
                }
            }
            const coords = fila.map((c) => centroCelula(mapa, c));
            componentes.push({ celulas: fila, coords, centro: media(coords) });
        }
        componentes.sort((a, b) => b.celulas.length - a.celulas.length);
        const maior = componentes[0];
        if (!maior) {
            const vazio = { celulas: [], coords: [], centro: [0, 0], raio: 1 };
            mapa.cache.set(id, vazio);
            return vazio;
        }
        const raioMaior = Math.max(...maior.coords.map((c) => distanciaAngular(c, maior.centro)), 0.5);
        const limite = Math.max(4, Math.min(2.5 * raioMaior, 15));
        const escolhidos = componentes.filter((c) => distanciaAngular(c.centro, maior.centro) <= limite);
        const coords = escolhidos.flatMap((c) => c.coords);
        const centro = media(coords);
        const raio = Math.max(...coords.map((c) => distanciaAngular(c, centro)), 0.5);
        const regiao = { celulas: escolhidos.flatMap((c) => c.celulas), coords, centro, raio };
        mapa.cache.set(id, regiao);
        return regiao;
    }

    function areaRegiao(mapa, regiao) {
        const celula = (360 / mapa.largura) * RAD * ((180 / mapa.altura) * RAD);
        let area = 0;
        for (const [, lat] of regiao.coords) area += Math.cos(lat * RAD) * celula;
        return area;
    }

    // Amostra terra numa calota com borda suave, para adensar a vista aproximada.
    function pontosNaCalota(mapa, centro, raioGraus, quantidade, semente = 13) {
        const sorte = aleatorio(semente);
        const [cx, cy, cz] = vetor(centro[0], centro[1]);
        const auxiliar = Math.abs(cy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        let ux = auxiliar[1] * cz - auxiliar[2] * cy;
        let uy = auxiliar[2] * cx - auxiliar[0] * cz;
        let uz = auxiliar[0] * cy - auxiliar[1] * cx;
        const nu = Math.hypot(ux, uy, uz);
        ux /= nu;
        uy /= nu;
        uz /= nu;
        const wx = cy * uz - cz * uy;
        const wy = cz * ux - cx * uz;
        const wz = cx * uy - cy * ux;
        const raio = raioGraus * RAD;
        const cosMin = Math.cos(raio);
        const posicoes = [];
        const paises = [];
        for (let i = 0; i < quantidade; i++) {
            const cosT = 1 - sorte() * (1 - cosMin);
            const t = Math.acos(cosT);
            if (sorte() < Math.max(0, (t / raio - 0.5) / 0.5) ** 1.5) continue;
            const sinT = Math.sqrt(1 - cosT * cosT);
            const f = sorte() * Math.PI * 2;
            const a = Math.cos(f) * sinT;
            const b = Math.sin(f) * sinT;
            const x = cx * cosT + ux * a + wx * b;
            const y = cy * cosT + uy * a + wy * b;
            const z = cz * cosT + uz * a + wz * b;
            const [lon, lat] = coordenadas(x, y, z);
            const pais = paisEm(mapa, lon, lat);
            if (!pais) continue;
            posicoes.push(x, y, z);
            paises.push(pais);
        }
        return { posicoes: new Float32Array(posicoes), paises: new Float32Array(paises) };
    }

    function totaisUniversidade(universidade, filtros, indiceCurso) {
        const editais = [];
        let opcoes = 0;
        let primeira = 0;
        let alocados = 0;
        for (const e of universidade.editais) {
            if (filtros.edital && e.slug !== filtros.edital) continue;
            let o = e.opcoes;
            let a = e.alocados;
            if (indiceCurso !== null) {
                const linha = e.cursos.find((c) => c[0] === indiceCurso);
                if (!linha) continue;
                [, o, a] = linha;
            }
            if (!o && !a) continue;
            editais.push({ ...e, opcoesFiltradas: o, alocadosFiltrados: a });
            opcoes += o;
            primeira += indiceCurso === null ? e.primeira : 0;
            alocados += a;
        }
        return { editais, opcoes, primeira, alocados };
    }

    const PROCURA = {
        alta: (o) => o >= 100,
        media: (o) => o >= 30 && o < 100,
        baixa: (o) => o < 30,
    };

    function filtrar(destinos, filtros = {}) {
        const indiceCurso = filtros.curso ? destinos.cursos.indexOf(filtros.curso) : null;
        const paises = [];
        for (const pais of destinos.paises) {
            if (filtros.continente && pais.continente !== filtros.continente) continue;
            const universidades = [];
            for (const u of pais.universidades) {
                const totais = totaisUniversidade(u, filtros, indiceCurso === -1 ? -2 : indiceCurso);
                if (!totais.editais.length) continue;
                if (filtros.procura && !PROCURA[filtros.procura]?.(totais.opcoes)) continue;
                if (filtros.alocacao === 'com' && !totais.alocados) continue;
                if (filtros.alocacao === 'sem' && totais.alocados) continue;
                universidades.push({ ...u, ...totais });
            }
            if (!universidades.length) continue;
            paises.push({
                ...pais,
                universidades,
                opcoes: universidades.reduce((s, u) => s + u.opcoes, 0),
                alocados: universidades.reduce((s, u) => s + u.alocados, 0),
                editaisComDestino: new Set(universidades.flatMap((u) => u.editais.map((e) => e.slug))).size,
            });
        }
        return paises;
    }

    function resumo(paises) {
        const editais = new Set();
        let universidades = 0;
        let opcoes = 0;
        let alocados = 0;
        for (const p of paises) {
            universidades += p.universidades.length;
            opcoes += p.opcoes;
            alocados += p.alocados;
            for (const u of p.universidades) for (const e of u.editais) editais.add(e.slug);
        }
        return { editais: editais.size, paises: paises.length, universidades, opcoes, alocados };
    }

    function indiceBusca(paises) {
        const itens = [];
        for (const p of paises) {
            itens.push({ tipo: 'pais', nome: p.nome, pais: p.nome, id: p.id, chave: normalizar(p.nome), detalhe: p });
            for (const u of p.universidades) {
                itens.push({
                    tipo: 'universidade',
                    nome: u.nome,
                    pais: p.nome,
                    id: p.id,
                    chave: normalizar(u.nome),
                    detalhe: u,
                });
            }
        }
        return itens;
    }

    function buscar(itens, termo, limite = 12) {
        const alvo = normalizar(termo);
        if (!alvo) return [];
        const compacto = alvo.replace(/[^a-z0-9]/g, '');
        const termos = alvo.split(/[^a-z0-9]+/).filter(Boolean);
        const pontuados = [];
        for (const item of itens) {
            const partes = item.chave.split(/[^a-z0-9]+/);
            let nota = -1;
            if (item.chave === alvo) nota = 0;
            else if (item.chave.startsWith(alvo)) nota = 1;
            else if (partes.some((p) => p.startsWith(alvo))) nota = 2;
            else if (termos.length > 1 && termos.every((t) => partes.some((p) => p.startsWith(t)))) nota = 3;
            else if (item.chave.includes(alvo)) nota = 3;
            else if (compacto.length > 2 && item.chave.replace(/[^a-z0-9]/g, '').includes(compacto)) nota = 4;
            else if (item.tipo === 'universidade' && normalizar(item.pais).startsWith(alvo)) nota = 5;
            if (nota >= 0) pontuados.push([nota, item]);
        }
        return pontuados
            .sort(
                ([a, x], [b, y]) =>
                    a - b ||
                    (x.tipo === y.tipo ? 0 : x.tipo === 'pais' ? -1 : 1) ||
                    x.nome.localeCompare(y.nome, 'pt-BR'),
            )
            .slice(0, limite)
            .map(([, item]) => item);
    }

    return {
        normalizar,
        slug,
        aleatorio,
        decodificarMapa,
        paisEm,
        vetor,
        coordenadas,
        distanciaAngular,
        gerarPontos,
        regiaoPais,
        areaRegiao,
        pontosNaCalota,
        filtrar,
        resumo,
        indiceBusca,
        buscar,
    };
})();
if (typeof module !== 'undefined') module.exports = ExploradorDados;
