const Globo = (() => {
    const RAD = Math.PI / 180;
    const FOV = 35 * RAD;
    const TAN = Math.tan(FOV / 2);
    const LUZ = normalizar3([0.62, 0.7, -0.18]);
    const LUZ_TELA = normalizar2([0.62, 0.78]);

    function normalizar3([x, y, z]) {
        const r = Math.hypot(x, y, z) || 1;
        return [x / r, y / r, z / r];
    }
    function normalizar2([x, y]) {
        const r = Math.hypot(x, y) || 1;
        return [x / r, y / r];
    }
    function vetor(lon, lat) {
        const l = lon * RAD;
        const f = lat * RAD;
        return [Math.cos(f) * Math.sin(l), Math.sin(f), Math.cos(f) * Math.cos(l)];
    }
    function suavizar(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    }
    function diferencaLon(de, para) {
        return ((((para - de) % 360) + 540) % 360) - 180;
    }

    // R = Rx(lat) · Ry(-lon): leva (lon, lat) ao centro da tela.
    function rotacao(lon, lat) {
        const cl = Math.cos(lon * RAD);
        const sl = Math.sin(lon * RAD);
        const cf = Math.cos(lat * RAD);
        const sf = Math.sin(lat * RAD);
        return [cl, 0, -sl, -sl * sf, cf, -cl * sf, sl * cf, sf, cl * cf];
    }
    function aplicar(r, [x, y, z]) {
        return [r[0] * x + r[1] * y + r[2] * z, r[3] * x + r[4] * y + r[5] * z, r[6] * x + r[7] * y + r[8] * z];
    }
    function inverter(r, [x, y, z]) {
        return [r[0] * x + r[3] * y + r[6] * z, r[1] * x + r[4] * y + r[7] * z, r[2] * x + r[5] * y + r[8] * z];
    }
    function matrizVista(r, distancia) {
        return new Float32Array([r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, 0, 0, -distancia, 1]);
    }
    function perspectiva(aspecto) {
        const f = 1 / TAN;
        const perto = 0.05;
        const longe = 20;
        const nf = 1 / (perto - longe);
        return new Float32Array([
            f / aspecto,
            0,
            0,
            0,
            0,
            f,
            0,
            0,
            0,
            0,
            (longe + perto) * nf,
            -1,
            0,
            0,
            2 * longe * perto * nf,
            0,
        ]);
    }

    function icosfera(niveis) {
        const t = (1 + Math.sqrt(5)) / 2;
        let vertices = [
            [-1, t, 0],
            [1, t, 0],
            [-1, -t, 0],
            [1, -t, 0],
            [0, -1, t],
            [0, 1, t],
            [0, -1, -t],
            [0, 1, -t],
            [t, 0, -1],
            [t, 0, 1],
            [-t, 0, -1],
            [-t, 0, 1],
        ].map(normalizar3);
        let faces = [
            [0, 11, 5],
            [0, 5, 1],
            [0, 1, 7],
            [0, 7, 10],
            [0, 10, 11],
            [1, 5, 9],
            [5, 11, 4],
            [11, 10, 2],
            [10, 7, 6],
            [7, 1, 8],
            [3, 9, 4],
            [3, 4, 2],
            [3, 2, 6],
            [3, 6, 8],
            [3, 8, 9],
            [4, 9, 5],
            [2, 4, 11],
            [6, 2, 10],
            [8, 6, 7],
            [9, 8, 1],
        ];
        for (let n = 0; n < niveis; n++) {
            const meio = new Map();
            const pontoMedio = (a, b) => {
                const chave = a < b ? `${a}_${b}` : `${b}_${a}`;
                if (!meio.has(chave)) {
                    const [x1, y1, z1] = vertices[a];
                    const [x2, y2, z2] = vertices[b];
                    vertices.push(normalizar3([(x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2]));
                    meio.set(chave, vertices.length - 1);
                }
                return meio.get(chave);
            };
            const novas = [];
            for (const [a, b, c] of faces) {
                const ab = pontoMedio(a, b);
                const bc = pontoMedio(b, c);
                const ca = pontoMedio(c, a);
                novas.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
            }
            faces = novas;
        }
        const arestas = new Set();
        for (const [a, b, c] of faces) {
            for (const [p, q] of [
                [a, b],
                [b, c],
                [c, a],
            ]) {
                arestas.add(p < q ? `${p}_${q}` : `${q}_${p}`);
            }
        }
        return {
            vertices: new Float32Array(vertices.flat()),
            faces: new Uint16Array(faces.flat()),
            arestas: new Uint16Array([...arestas].flatMap((a) => a.split('_').map(Number))),
        };
    }

    const SOMBREADORES = {
        tela: `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`,
        fundo: `precision mediump float;
uniform vec2 uRes; uniform float uBrilho;
void main(){
  vec2 p = gl_FragCoord.xy / uRes.y;
  vec2 q = p - vec2(0.42 * uRes.x / uRes.y, -0.05);
  float quente = exp(-dot(q, q) * 4.2) * 0.22;
  vec2 r = p - vec2(0.85 * uRes.x / uRes.y, 1.05);
  float frio = exp(-dot(r, r) * 6.0) * 0.05;
  vec3 cor = vec3(1.0, 0.46, 0.2) * quente + vec3(0.6, 0.7, 1.0) * frio;
  gl_FragColor = vec4(cor * uBrilho, 1.0);
}`,
        corpoV: `attribute vec3 aPos;
uniform mat4 uVista; uniform mat4 uProj; uniform vec2 uDesloc; uniform float uEscala;
varying vec3 vNormal;
void main(){
  vec4 olho = uVista * vec4(aPos * uEscala, 1.0);
  vNormal = (uVista * vec4(aPos, 0.0)).xyz;
  gl_Position = uProj * olho;
  gl_Position.xy += uDesloc * gl_Position.w;
}`,
        corpoF: `precision mediump float;
uniform vec3 uLuz; uniform float uBrilho;
varying vec3 vNormal;
void main(){
  vec3 n = normalize(vNormal);
  float luz = max(dot(n, uLuz), 0.0);
  float borda = pow(1.0 - max(n.z, 0.0), 3.0);
  vec3 cor = vec3(0.012, 0.012, 0.014) + vec3(0.07, 0.055, 0.045) * luz + vec3(0.05, 0.055, 0.07) * borda;
  gl_FragColor = vec4(cor * uBrilho, 1.0);
}`,
        tramaV: `attribute vec3 aPos;
uniform mat4 uVista; uniform mat4 uProj; uniform vec2 uDesloc; uniform float uDist;
varying float vAlfa;
void main(){
  vec3 n = (uVista * vec4(aPos, 0.0)).xyz;
  float frente = (n.z - 1.0 / uDist) / (1.0 - 1.0 / uDist);
  vAlfa = pow(clamp(1.0 - frente, 0.0, 1.0), 5.0) * step(-0.02, frente);
  gl_Position = uProj * (uVista * vec4(aPos * 1.002, 1.0));
  gl_Position.xy += uDesloc * gl_Position.w;
}`,
        tramaF: `precision mediump float;
uniform float uBrilho; varying float vAlfa;
void main(){ gl_FragColor = vec4(vec3(0.75, 0.78, 0.86) * vAlfa * 0.5 * uBrilho, 1.0); }`,
        pontosV: `attribute vec3 aPos; attribute float aEstado; attribute float aEstadoAnt; attribute float aSemente;
uniform mat4 uVista; uniform mat4 uProj; uniform vec2 uDesloc; uniform float uDist;
uniform float uTempo; uniform float uMistura; uniform float uIntro; uniform float uTamanho; uniform float uMaximo;
uniform vec3 uLuz; uniform float uFoco; uniform float uOpacidade; uniform float uPx;
varying vec4 vCor;
vec3 corEstado(float e){
  if (e > 1.5) return vec3(1.0, 0.66, 0.55) * 1.35;
  if (e > 0.5) return vec3(1.0, 0.9, 0.82) * 1.0;
  return vec3(0.78, 0.83, 0.95) * 0.72;
}
void main(){
  float s = aSemente;
  vec3 dir = normalize(vec3(fract(s * 91.7) - 0.5, fract(s * 47.3) - 0.5, fract(s * 13.1) - 0.5) + aPos * 0.4);
  float atraso = fract(s * 7.13) * 0.55;
  float t = clamp((uIntro * 1.55 - atraso), 0.0, 1.0);
  float e = 1.0 - pow(1.0 - t, 4.0);
  vec3 pos = mix(dir * (2.2 + fract(s * 3.7) * 3.0), aPos, e);
  vec4 olho = uVista * vec4(pos, 1.0);
  vec3 n = (uVista * vec4(aPos, 0.0)).xyz;
  float frente = (n.z - 1.0 / uDist) / (1.0 - 1.0 / uDist);
  float luz = 0.5 + 0.65 * smoothstep(-0.45, 0.9, dot(n, uLuz));
  float borda = pow(clamp(1.0 - n.z, 0.0, 1.0), 3.0) * smoothstep(0.0, 0.8, dot(n, uLuz));
  float brilho = pow(0.5 + 0.5 * sin(uTempo * (0.5 + fract(s * 5.3) * 1.8) + s * 91.0), 28.0) * step(0.72, fract(s * 13.7));
  vec3 cor = mix(corEstado(aEstadoAnt), corEstado(aEstado), uMistura);
  float selecionado = mix(step(1.5, aEstadoAnt), step(1.5, aEstado), uMistura);
  cor *= mix(1.0, 0.42, uFoco * (1.0 - selecionado));
  cor = cor * luz + vec3(1.0, 0.62, 0.34) * borda * 0.9 + vec3(1.0) * brilho * 1.1;
  float alfa = smoothstep(-0.03, 0.12, frente) * mix(0.0, 1.0, e) * uOpacidade;
  vCor = vec4(cor, alfa);
  float tamanho = uTamanho * sqrt(uPx / max(-olho.z, 0.05)) * (1.0 + brilho * 1.6) * (1.0 + selecionado * 0.35);
  gl_PointSize = clamp(tamanho, 1.0, uMaximo);
  gl_Position = uProj * olho;
  gl_Position.xy += uDesloc * gl_Position.w;
}`,
        pontosF: `precision mediump float;
varying vec4 vCor;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  gl_FragColor = vec4(vCor.rgb * a * a * vCor.a, 1.0);
}`,
        arcosV: `attribute vec3 aPos; attribute float aT; attribute float aArco;
uniform mat4 uVista; uniform mat4 uProj; uniform vec2 uDesloc; uniform float uTempo; uniform float uSelecionado;
uniform float uIntro; uniform float uPx; uniform float uTamanho; uniform float uFoco;
varying vec4 vCor;
void main(){
  float fase = fract(aArco * 0.6180339);
  float cabeca = fract(uTempo * 0.11 + fase) * 1.6 - 0.2;
  float atras = cabeca - aT;
  float cometa = atras >= 0.0 ? pow(max(0.0, 1.0 - atras / 0.28), 2.0) : 0.0;
  float ativo = abs(aArco - uSelecionado) < 0.5 ? 1.0 : 0.0;
  float base = mix(0.11, 0.025, uFoco) + ativo * 0.3;
  float intensidade = (base + cometa * mix(0.75, 0.25, uFoco) + ativo * cometa * 1.2) * step(aT, uIntro);
  vec4 olho = uVista * vec4(aPos, 1.0);
  vCor = vec4(mix(vec3(1.0, 0.78, 0.52), vec3(1.0, 0.92, 0.85), cometa), intensidade);
  gl_PointSize = clamp(uTamanho * sqrt(uPx / max(-olho.z, 0.05)) * (1.0 + cometa * 0.8 + ativo * 0.5), 1.0, 14.0);
  gl_Position = uProj * olho;
  gl_Position.xy += uDesloc * gl_Position.w;
}`,
        haloF: `precision mediump float;
uniform vec2 uCentro; uniform float uRaio; uniform vec2 uLuz2; uniform float uBrilho;
void main(){
  vec2 p = gl_FragCoord.xy - uCentro;
  float d = length(p) / uRaio;
  vec2 dir = p / max(length(p), 1e-3);
  float lado = dot(dir, uLuz2) * 0.5 + 0.5;
  float fora = d > 1.0 ? exp(-(d - 1.0) * 7.0) : 0.0;
  float dentro = d <= 1.0 ? pow(d, 18.0) : 0.0;
  float flare = pow(max(dot(dir, uLuz2), 0.0), 14.0) * exp(-abs(d - 1.0) * 9.0);
  vec3 cor = vec3(0.75, 0.82, 1.0) * fora * (0.05 + 0.28 * pow(lado, 3.0));
  cor += vec3(0.95, 0.96, 1.0) * dentro * (0.12 + 0.5 * pow(lado, 4.0));
  cor += vec3(1.0, 0.66, 0.38) * flare * 1.25;
  gl_FragColor = vec4(cor * uBrilho, 1.0);
}`,
    };

    function compilar(gl, tipo, fonte) {
        const s = gl.createShader(tipo);
        gl.shaderSource(s, fonte);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
        return s;
    }
    function programa(gl, vertice, fragmento) {
        const p = gl.createProgram();
        gl.attachShader(p, compilar(gl, gl.VERTEX_SHADER, vertice));
        gl.attachShader(p, compilar(gl, gl.FRAGMENT_SHADER, fragmento));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'programa');
        const uniformes = {};
        const atributos = {};
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
            const { name } = gl.getActiveUniform(p, i);
            uniformes[name] = gl.getUniformLocation(p, name);
        }
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) {
            const { name } = gl.getActiveAttrib(p, i);
            atributos[name] = gl.getAttribLocation(p, name);
        }
        return { p, u: uniformes, a: atributos };
    }

    function criar(canvas, opcoes = {}) {
        const decorativo = Boolean(opcoes.decorativo);
        const reduzido = Boolean(opcoes.movimentoReduzido);
        const limiteDpr = opcoes.limiteDpr ?? (decorativo ? 1.5 : 2);
        const gl = opcoes.forcar2d
            ? null
            : canvas.getContext('webgl', {
                  antialias: true,
                  alpha: false,
                  premultipliedAlpha: false,
                  powerPreference: 'high-performance',
              });
        const ctx2d = gl ? null : canvas.getContext('2d');
        const quadros = new Set();
        const camera = { lon: -40, lat: 18, dist: 3.4, dx: 0, dy: 0 };
        const alvo = { dist: 3.4, dx: 0, dy: 0 };
        const parallax = { lon: 0, lat: 0, alvoLon: 0, alvoLat: 0 };
        const velocidade = { lon: 0, lat: 0 };
        let voo = null;
        let giro = reduzido ? 0 : 4;
        let arrastando = false;
        let largura = 1;
        let altura = 1;
        let dpr = 1;
        let tempo = 0;
        let anterior = 0;
        let quadroId = 0;
        let intro = reduzido ? 1 : 0;
        let introInicio = null;
        let introDuracao = 2600;
        let foco = 0;
        let alvoFoco = 0;
        let mistura = 1;
        let misturaInicio = 0;
        let opacidadeDetalhe = 0;
        let arcoSelecionado = -1;
        let brilho = decorativo ? 0.85 : 1;
        let pontosCpu = null;
        let estadosCpu = null;
        let ultimoEstadoPorPais = new Float32Array(256);
        let detalhePaises = null;
        let rodando = false;
        const estado = {
            vista: null,
            proj: null,
            rot: rotacao(camera.lon, camera.lat),
            lon: camera.lon,
            lat: camera.lat,
        };

        let progs = null;
        let buffers = {};
        let malha = null;
        let quantidadePontos = 0;
        let quantidadeDetalhe = 0;
        let quantidadeArcos = 0;
        let chavesArcos = [];

        if (gl) {
            progs = {
                fundo: programa(gl, SOMBREADORES.tela, SOMBREADORES.fundo),
                corpo: programa(gl, SOMBREADORES.corpoV, SOMBREADORES.corpoF),
                trama: programa(gl, SOMBREADORES.tramaV, SOMBREADORES.tramaF),
                pontos: programa(gl, SOMBREADORES.pontosV, SOMBREADORES.pontosF),
                arcos: programa(gl, SOMBREADORES.arcosV, SOMBREADORES.pontosF),
                halo: programa(gl, SOMBREADORES.tela, SOMBREADORES.haloF),
            };
            malha = icosfera(4);
            buffers.tela = buffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
            buffers.esfera = buffer(malha.vertices);
            buffers.faces = buffer(malha.faces, gl.ELEMENT_ARRAY_BUFFER);
            buffers.arestas = buffer(malha.arestas, gl.ELEMENT_ARRAY_BUFFER);
            canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
        }

        function buffer(dados, tipo = gl.ARRAY_BUFFER, uso = gl.STATIC_DRAW) {
            const b = gl.createBuffer();
            gl.bindBuffer(tipo, b);
            gl.bufferData(tipo, dados, uso);
            return b;
        }
        function ligar(prog, nome, b, tamanho) {
            const local = prog.a[nome];
            if (local === undefined || local < 0) return;
            gl.bindBuffer(gl.ARRAY_BUFFER, b);
            gl.enableVertexAttribArray(local);
            gl.vertexAttribPointer(local, tamanho, gl.FLOAT, false, 0, 0);
        }
        function desligarAtributos() {
            for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i);
        }

        function redimensionar() {
            const rect = canvas.getBoundingClientRect();
            dpr = Math.min(window.devicePixelRatio || 1, limiteDpr);
            largura = Math.max(1, rect.width);
            altura = Math.max(1, rect.height);
            canvas.width = Math.round(largura * dpr);
            canvas.height = Math.round(altura * dpr);
        }
        const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(redimensionar) : null;
        observador?.observe(canvas);
        redimensionar();

        function definirPontos({ posicoes, paises, sementes }) {
            quantidadePontos = paises.length;
            pontosCpu = { posicoes, paises, passo: Math.max(1, Math.round(quantidadePontos / 26000)) };
            estadosCpu = new Float32Array(quantidadePontos);
            if (!gl) return;
            buffers.pontos = buffer(posicoes);
            buffers.sementes = buffer(sementes);
            buffers.estado = buffer(new Float32Array(quantidadePontos), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
            buffers.estadoAnt = buffer(new Float32Array(quantidadePontos), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
        }

        function definirEstados(estadoPorPais) {
            ultimoEstadoPorPais = estadoPorPais;
            atualizarEstadosDetalhe();
            if (!pontosCpu) return;
            const novo = new Float32Array(quantidadePontos);
            for (let i = 0; i < quantidadePontos; i++) novo[i] = estadoPorPais[pontosCpu.paises[i]] || 0;
            if (gl) {
                gl.bindBuffer(gl.ARRAY_BUFFER, buffers.estadoAnt);
                gl.bufferData(gl.ARRAY_BUFFER, estadosCpu, gl.DYNAMIC_DRAW);
                gl.bindBuffer(gl.ARRAY_BUFFER, buffers.estado);
                gl.bufferData(gl.ARRAY_BUFFER, novo, gl.DYNAMIC_DRAW);
            }
            estadosCpu = novo;
            mistura = 0;
            misturaInicio = tempo;
        }

        function atualizarEstadosDetalhe() {
            if (!gl || !quantidadeDetalhe || !detalhePaises) return;
            const estados = new Float32Array(quantidadeDetalhe);
            for (let i = 0; i < quantidadeDetalhe; i++) estados[i] = ultimoEstadoPorPais[detalhePaises[i]] || 0;
            gl.bindBuffer(gl.ARRAY_BUFFER, buffers.detalheEstado);
            gl.bufferData(gl.ARRAY_BUFFER, estados, gl.DYNAMIC_DRAW);
        }

        function definirDetalhe(detalhe) {
            quantidadeDetalhe = detalhe ? detalhe.paises.length : 0;
            detalhePaises = detalhe?.paises || null;
            opacidadeDetalhe = 0;
            if (!gl || !quantidadeDetalhe) return;
            buffers.detalhe = buffer(detalhe.posicoes);
            const sementes = new Float32Array(quantidadeDetalhe);
            for (let i = 0; i < quantidadeDetalhe; i++) sementes[i] = (i * 0.618034) % 1;
            buffers.detalheSementes = buffer(sementes);
            buffers.detalheEstado = buffer(new Float32Array(quantidadeDetalhe), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
            atualizarEstadosDetalhe();
        }

        function definirArcos(origem, destinos) {
            chavesArcos = destinos.map((d) => d.chave);
            const a = vetor(origem[0], origem[1]);
            const pos = [];
            const ts = [];
            const idx = [];
            const passos = 150;
            destinos.forEach((d, k) => {
                const b = vetor(d.lon, d.lat);
                const angulo = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
                const seno = Math.sin(angulo) || 1;
                const altura = 0.06 + 0.32 * (angulo / Math.PI);
                for (let i = 0; i <= passos; i++) {
                    const t = i / passos;
                    const wa = Math.sin((1 - t) * angulo) / seno;
                    const wb = Math.sin(t * angulo) / seno;
                    const r = 1 + altura * Math.sin(Math.PI * t);
                    pos.push((wa * a[0] + wb * b[0]) * r, (wa * a[1] + wb * b[1]) * r, (wa * a[2] + wb * b[2]) * r);
                    ts.push(t);
                    idx.push(k);
                }
            });
            quantidadeArcos = ts.length;
            if (!gl) return;
            buffers.arcos = buffer(new Float32Array(pos));
            buffers.arcosT = buffer(new Float32Array(ts));
            buffers.arcosIdx = buffer(new Float32Array(idx));
        }

        function selecionarArco(chave) {
            arcoSelecionado = chave == null ? -1 : chavesArcos.indexOf(chave);
        }

        function raioTelaNdc(distancia) {
            return 1 / (Math.sqrt(Math.max(distancia * distancia - 1, 1e-4)) * TAN);
        }
        function distanciaParaRaio(raioPx) {
            const r = raioPx / (altura / 2);
            return Math.sqrt(1 + (1 / (r * TAN)) ** 2);
        }
        function distanciaParaRegiao(raioGraus, fracao = 0.42) {
            const a = Math.min(raioGraus, 80) * RAD;
            return Math.cos(a) + Math.sin(a) / (fracao * TAN);
        }

        function irPara(destino, duracao = 1800) {
            const de = { lon: camera.lon, lat: camera.lat, dist: camera.dist, dx: camera.dx, dy: camera.dy };
            const para = {
                lon: destino.lon ?? camera.lon,
                lat: destino.lat ?? camera.lat,
                dist: destino.dist ?? alvo.dist,
                dx: destino.dx ?? alvo.dx,
                dy: destino.dy ?? alvo.dy,
            };
            alvo.dist = para.dist;
            alvo.dx = para.dx;
            alvo.dy = para.dy;
            velocidade.lon = 0;
            velocidade.lat = 0;
            const distanciaAng = Math.hypot(diferencaLon(de.lon, para.lon), para.lat - de.lat);
            voo = {
                de,
                para,
                inicio: tempo,
                duracao: reduzido ? Math.min(duracao, 400) / 1000 : duracao / 1000,
                salto: reduzido ? 0 : Math.min(1.4, distanciaAng / 90) * Math.max(0.5, para.dist * 0.45),
            };
            return new Promise((resolver) => (voo.resolver = resolver));
        }

        function atualizarCamera(dt) {
            if (voo) {
                const t = Math.min(1, (tempo - voo.inicio) / voo.duracao);
                const e = suavizar(t);
                camera.lon = voo.de.lon + diferencaLon(voo.de.lon, voo.para.lon) * e;
                camera.lat = voo.de.lat + (voo.para.lat - voo.de.lat) * e;
                camera.dist = voo.de.dist + (voo.para.dist - voo.de.dist) * e + voo.salto * Math.sin(Math.PI * t);
                camera.dx = voo.de.dx + (voo.para.dx - voo.de.dx) * e;
                camera.dy = voo.de.dy + (voo.para.dy - voo.de.dy) * e;
                if (t >= 1) {
                    const fim = voo.resolver;
                    voo = null;
                    fim?.();
                }
            } else {
                if (!arrastando) {
                    camera.lon += velocidade.lon * dt + giro * dt;
                    camera.lat = Math.max(-75, Math.min(75, camera.lat + velocidade.lat * dt));
                    const atrito = Math.exp(-dt * 3.2);
                    velocidade.lon *= atrito;
                    velocidade.lat *= atrito;
                }
                const k = 1 - Math.exp(-dt * 5);
                camera.dist += (alvo.dist - camera.dist) * k;
                camera.dx += (alvo.dx - camera.dx) * k;
                camera.dy += (alvo.dy - camera.dy) * k;
            }
            const kp = 1 - Math.exp(-dt * 2.5);
            parallax.lon += (parallax.alvoLon - parallax.lon) * kp;
            parallax.lat += (parallax.alvoLat - parallax.lat) * kp;
            foco += (alvoFoco - foco) * (1 - Math.exp(-dt * 4));
            mistura = Math.min(1, (tempo - misturaInicio) / 0.7);
            if (quantidadeDetalhe) opacidadeDetalhe = Math.min(1, opacidadeDetalhe + dt / 0.9);
            if (introInicio !== null) intro = Math.min(1, (tempo - introInicio) / (introDuracao / 1000));
            estado.lon = camera.lon + parallax.lon;
            estado.lat = Math.max(-80, Math.min(80, camera.lat + parallax.lat));
            estado.rot = rotacao(estado.lon, estado.lat);
            estado.vista = matrizVista(estado.rot, camera.dist);
            estado.proj = perspectiva(largura / altura);
        }

        function projetar(lon, lat, elevacao = 0) {
            const p = aplicar(estado.rot, vetor(lon, lat));
            const r = 1 + elevacao;
            const ez = p[2] * r - camera.dist;
            const f = 1 / TAN;
            const nx = ((f / (largura / altura)) * (p[0] * r)) / -ez + camera.dx;
            const ny = (f * (p[1] * r)) / -ez + camera.dy;
            const frente = (p[2] - 1 / camera.dist) / (1 - 1 / camera.dist);
            return { x: ((nx + 1) / 2) * largura, y: ((1 - ny) / 2) * altura, frente };
        }

        function centroTela() {
            const raio = raioTelaNdc(camera.dist) * (altura / 2);
            return { x: ((camera.dx + 1) / 2) * largura, y: ((1 - camera.dy) / 2) * altura, raio };
        }

        function tocar(x, y) {
            const nx = (x / largura) * 2 - 1 - camera.dx;
            const ny = 1 - (y / altura) * 2 - camera.dy;
            const dir = normalizar3([nx * TAN * (largura / altura), ny * TAN, -1]);
            const c = -camera.dist;
            const b = dir[2] * c;
            const disc = b * b - (c * c - 1);
            if (disc < 0) return null;
            const t = b - Math.sqrt(disc);
            const ponto = [dir[0] * t, dir[1] * t, dir[2] * t - c];
            const [px, py, pz] = inverter(estado.rot, ponto);
            return [Math.atan2(px, pz) / RAD, Math.asin(Math.max(-1, Math.min(1, py))) / RAD];
        }

        function desenharGl() {
            const W = canvas.width;
            const H = canvas.height;
            gl.viewport(0, 0, W, H);
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.BLEND);
            gl.clearColor(0, 0, 0, 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            const desloc = [camera.dx, camera.dy];
            const brilhoAtual = brilho * (0.25 + 0.75 * Math.min(1, intro * 1.4));

            let p = progs.fundo;
            gl.useProgram(p.p);
            ligar(p, 'aPos', buffers.tela, 2);
            gl.uniform2f(p.u.uRes, W, H);
            gl.uniform1f(p.u.uBrilho, brilho);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            desligarAtributos();

            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.depthMask(true);
            p = progs.corpo;
            gl.useProgram(p.p);
            ligar(p, 'aPos', buffers.esfera, 3);
            gl.uniformMatrix4fv(p.u.uVista, false, estado.vista);
            gl.uniformMatrix4fv(p.u.uProj, false, estado.proj);
            gl.uniform2fv(p.u.uDesloc, desloc);
            gl.uniform1f(p.u.uEscala, 0.994);
            gl.uniform3fv(p.u.uLuz, LUZ);
            gl.uniform1f(p.u.uBrilho, brilhoAtual);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.faces);
            gl.drawElements(gl.TRIANGLES, malha.faces.length, gl.UNSIGNED_SHORT, 0);
            desligarAtributos();

            gl.depthMask(false);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            p = progs.trama;
            gl.useProgram(p.p);
            ligar(p, 'aPos', buffers.esfera, 3);
            gl.uniformMatrix4fv(p.u.uVista, false, estado.vista);
            gl.uniformMatrix4fv(p.u.uProj, false, estado.proj);
            gl.uniform2fv(p.u.uDesloc, desloc);
            gl.uniform1f(p.u.uDist, camera.dist);
            gl.uniform1f(p.u.uBrilho, brilhoAtual * (1 - foco * 0.5));
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.arestas);
            gl.drawElements(gl.LINES, malha.arestas.length, gl.UNSIGNED_SHORT, 0);
            desligarAtributos();

            const px = H / (2 * TAN);
            const tamanhoBase = ((decorativo ? 1.9 : 2.3) * dpr) / Math.sqrt(px / 2.4);
            p = progs.pontos;
            gl.useProgram(p.p);
            gl.uniformMatrix4fv(p.u.uVista, false, estado.vista);
            gl.uniformMatrix4fv(p.u.uProj, false, estado.proj);
            gl.uniform2fv(p.u.uDesloc, desloc);
            gl.uniform1f(p.u.uDist, camera.dist);
            gl.uniform1f(p.u.uTempo, tempo);
            gl.uniform1f(p.u.uMistura, mistura);
            gl.uniform3fv(p.u.uLuz, LUZ);
            gl.uniform1f(p.u.uFoco, foco);
            gl.uniform1f(p.u.uPx, px);
            gl.uniform1f(p.u.uMaximo, 6 * dpr);
            if (quantidadePontos) {
                ligar(p, 'aPos', buffers.pontos, 3);
                ligar(p, 'aSemente', buffers.sementes, 1);
                ligar(p, 'aEstado', buffers.estado, 1);
                ligar(p, 'aEstadoAnt', buffers.estadoAnt, 1);
                gl.uniform1f(p.u.uIntro, intro);
                gl.uniform1f(p.u.uTamanho, tamanhoBase);
                gl.uniform1f(p.u.uOpacidade, 1);
                gl.drawArrays(gl.POINTS, 0, quantidadePontos);
                desligarAtributos();
            }
            if (quantidadeDetalhe && opacidadeDetalhe > 0) {
                ligar(p, 'aPos', buffers.detalhe, 3);
                ligar(p, 'aSemente', buffers.detalheSementes, 1);
                ligar(p, 'aEstado', buffers.detalheEstado, 1);
                ligar(p, 'aEstadoAnt', buffers.detalheEstado, 1);
                gl.uniform1f(p.u.uIntro, 1);
                gl.uniform1f(p.u.uTamanho, tamanhoBase * 0.9);
                gl.uniform1f(p.u.uOpacidade, opacidadeDetalhe * 0.85);
                gl.drawArrays(gl.POINTS, 0, quantidadeDetalhe);
                desligarAtributos();
            }

            if (quantidadeArcos) {
                p = progs.arcos;
                gl.useProgram(p.p);
                ligar(p, 'aPos', buffers.arcos, 3);
                ligar(p, 'aT', buffers.arcosT, 1);
                ligar(p, 'aArco', buffers.arcosIdx, 1);
                gl.uniformMatrix4fv(p.u.uVista, false, estado.vista);
                gl.uniformMatrix4fv(p.u.uProj, false, estado.proj);
                gl.uniform2fv(p.u.uDesloc, desloc);
                gl.uniform1f(p.u.uTempo, reduzido ? 0 : tempo);
                gl.uniform1f(p.u.uSelecionado, arcoSelecionado);
                gl.uniform1f(p.u.uIntro, Math.max(0, intro * 1.6 - 0.6));
                gl.uniform1f(p.u.uPx, px);
                gl.uniform1f(p.u.uTamanho, tamanhoBase * 0.8);
                gl.uniform1f(p.u.uFoco, foco);
                gl.drawArrays(gl.POINTS, 0, quantidadeArcos);
                desligarAtributos();
            }

            gl.disable(gl.DEPTH_TEST);
            p = progs.halo;
            gl.useProgram(p.p);
            ligar(p, 'aPos', buffers.tela, 2);
            const c = centroTela();
            gl.uniform2f(p.u.uCentro, c.x * dpr, (altura - c.y) * dpr);
            gl.uniform1f(p.u.uRaio, c.raio * dpr);
            gl.uniform2fv(p.u.uLuz2, LUZ_TELA);
            gl.uniform1f(p.u.uBrilho, brilhoAtual);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            desligarAtributos();
            gl.disable(gl.BLEND);
            gl.depthMask(true);
        }

        function desenhar2d() {
            const W = canvas.width;
            const H = canvas.height;
            ctx2d.setTransform(1, 0, 0, 1, 0, 0);
            ctx2d.fillStyle = '#000';
            ctx2d.fillRect(0, 0, W, H);
            const c = centroTela();
            const brilhoHalo = ctx2d.createRadialGradient(
                c.x * dpr,
                c.y * dpr,
                c.raio * dpr * 0.9,
                c.x * dpr,
                c.y * dpr,
                c.raio * dpr * 1.25,
            );
            brilhoHalo.addColorStop(0, 'rgba(190,205,255,0.10)');
            brilhoHalo.addColorStop(1, 'rgba(0,0,0,0)');
            ctx2d.fillStyle = brilhoHalo;
            ctx2d.fillRect(0, 0, W, H);
            if (!pontosCpu) return;
            const { posicoes, passo } = pontosCpu;
            const f = 1 / TAN;
            const aspecto = largura / altura;
            const tamanho = Math.max(1, 1.6 * dpr);
            for (let i = 0; i < quantidadePontos; i += passo) {
                const v = aplicar(estado.rot, [posicoes[i * 3], posicoes[i * 3 + 1], posicoes[i * 3 + 2]]);
                if (v[2] < 1 / camera.dist) continue;
                const ez = v[2] - camera.dist;
                const x = (((f / aspecto) * v[0]) / -ez + camera.dx + 1) / 2;
                const y = (1 - ((f * v[1]) / -ez + camera.dy)) / 2;
                const e = estadosCpu[i];
                ctx2d.fillStyle = e > 1.5 ? '#ffb19a' : e > 0.5 ? '#f3e6dc' : foco > 0.5 ? '#5d6270' : '#aeb6c8';
                ctx2d.fillRect(x * W, y * H, tamanho, tamanho);
            }
        }

        function quadro(agora) {
            quadroId = requestAnimationFrame(quadro);
            const t = agora / 1000;
            const dt = anterior ? Math.min(0.05, t - anterior) : 0.016;
            anterior = t;
            tempo += dt;
            atualizarCamera(dt);
            if (gl) desenharGl();
            else desenhar2d();
            for (const fn of quadros) fn(api);
        }

        const api = {
            webgl: Boolean(gl),
            definirPontos,
            definirEstados,
            definirDetalhe,
            definirArcos,
            selecionarArco,
            irPara,
            projetar,
            tocar,
            centroTela,
            distanciaParaRaio,
            distanciaParaRegiao,
            camera,
            alvo,
            get tamanho() {
                return { largura, altura };
            },
            get emVoo() {
                return Boolean(voo);
            },
            iniciar() {
                if (rodando) return;
                rodando = true;
                anterior = 0;
                quadroId = requestAnimationFrame(quadro);
            },
            parar() {
                rodando = false;
                cancelAnimationFrame(quadroId);
            },
            aoQuadro(fn) {
                quadros.add(fn);
                return () => quadros.delete(fn);
            },
            intro(duracao = 2600) {
                introDuracao = duracao;
                introInicio = reduzido ? tempo - 10 : tempo;
            },
            definirGiro(grausPorSegundo) {
                giro = reduzido ? 0 : grausPorSegundo;
            },
            definirFoco(valor) {
                alvoFoco = valor;
            },
            definirBrilho(valor) {
                brilho = valor;
            },
            definirParallax(x, y) {
                parallax.alvoLon = reduzido ? 0 : x;
                parallax.alvoLat = reduzido ? 0 : y;
            },
            posicionar({ lon, lat, dist, dx, dy }) {
                voo = null;
                if (lon !== undefined) camera.lon = lon;
                if (lat !== undefined) camera.lat = lat;
                if (dist !== undefined) camera.dist = alvo.dist = dist;
                if (dx !== undefined) camera.dx = alvo.dx = dx;
                if (dy !== undefined) camera.dy = alvo.dy = dy;
            },
            zoom(fator) {
                alvo.dist = Math.max(1.22, Math.min(6, 1 + (alvo.dist - 1) * fator));
            },
            arrastar(dx, dy) {
                voo = null;
                arrastando = true;
                const graus = (((camera.dist - 1) * 2 * TAN) / Math.max(1, altura)) * (180 / Math.PI);
                camera.lon -= dx * graus;
                camera.lat = Math.max(-75, Math.min(75, camera.lat + dy * graus));
                return graus;
            },
            soltar(vx = 0, vy = 0) {
                arrastando = false;
                velocidade.lon = reduzido ? 0 : vx;
                velocidade.lat = reduzido ? 0 : vy;
            },
            destruir() {
                api.parar();
                observador?.disconnect();
                quadros.clear();
            },
        };
        atualizarCamera(0);
        return api;
    }

    return { criar, vetor };
})();
