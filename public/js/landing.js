(() => {
    const botaoInstalar = document.getElementById('btnInstalarApp');
    if (!botaoInstalar) return;
    const statusInstalacao = document.getElementById('statusInstalacao');
    const emModoApp = () =>
        (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
        navigator.standalone === true;
    if (emModoApp()) return;
    const suportaWebInstall = typeof Navigator !== 'undefined' && typeof Navigator.prototype?.install === 'function';
    let eventoInstalacao = null;
    if (suportaWebInstall) {
        botaoInstalar.hidden = false;
    }
    addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        eventoInstalacao = event;
        if (!suportaWebInstall && !emModoApp()) {
            botaoInstalar.hidden = false;
        }
    });
    addEventListener('appinstalled', () => {
        eventoInstalacao = null;
        botaoInstalar.hidden = true;
        if (statusInstalacao) statusInstalacao.textContent = 'Aplicativo instalado.';
    });
    botaoInstalar.addEventListener('click', async () => {
        if (botaoInstalar.getAttribute('aria-disabled') === 'true') return;
        botaoInstalar.setAttribute('aria-disabled', 'true');
        try {
            if (suportaWebInstall) {
                await navigator.install();
                if (statusInstalacao) statusInstalacao.textContent = 'Aplicativo instalado ou aberto.';
                botaoInstalar.hidden = true;
            } else if (eventoInstalacao) {
                const promptEvent = eventoInstalacao;
                eventoInstalacao = null;
                await promptEvent.prompt();
                const { outcome } = await promptEvent.userChoice;
                if (statusInstalacao) {
                    statusInstalacao.textContent =
                        outcome === 'accepted' ? 'Aplicativo instalado.' : 'Instalação cancelada.';
                }
                if (!eventoInstalacao) botaoInstalar.hidden = true;
            }
        } catch (erro) {
            if (erro?.name === 'AbortError') {
                if (statusInstalacao) statusInstalacao.textContent = 'Instalação cancelada.';
            } else if (statusInstalacao) {
                statusInstalacao.textContent = 'Não foi possível iniciar a instalação.';
            }
        } finally {
            botaoInstalar.removeAttribute('aria-disabled');
        }
    });
})();

(() => {
    const canvas = document.getElementById('canvasTrajetoria');
    if (!canvas) return;
    const visual = canvas.parentElement;
    const cenas = [
        ...document.querySelectorAll('.jornada-cena:not(.jornada-hero) > :is(.jornada-texto, .jornada-previa)'),
    ].map((elemento) => ({
        elemento,
        temDemonstracao: elemento.classList.contains('jornada-previa'),
        inicio: null,
        progresso: 1,
    }));
    const DURACAO_CENA = 1100;
    const preferencia = matchMedia('(prefers-reduced-motion: reduce)');
    const mousePermitido = matchMedia('(hover: hover) and (pointer: fine)');
    const mouse = { x: 0, y: 0, alvoX: 0, alvoY: 0 };
    let frame = 0;
    let ultimoQuadro = 0;
    let cenasPendentes = true;
    let fundoVisivel = false;
    let saidaAnterior = -1;
    let canvasLargura = 0;
    let canvasAltura = 0;
    let renderer = null;
    const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
    function atualizarTamanhoCanvas() {
        const rect = canvas.getBoundingClientRect();
        canvasLargura = rect.width;
        canvasAltura = rect.height;
    }
    // A malha é gerada localmente. Nenhum modelo, imagem ou dado do visitante é carregado.
    function criarRenderer() {
        const gl = canvas.getContext('webgl', {
            alpha: true,
            antialias: false,
            depth: false,
            powerPreference: 'low-power',
        });
        if (!gl) return null;
        const vertex = `
            attribute vec2 aCoord;
            uniform float uAspect;
            uniform float uRatio;
            uniform float uMobile;
            uniform vec2 uPointer;
            uniform float uPortal;
            varying float vLuz;
            const float PI = 3.14159265359;
            vec3 forma(vec2 uv) {
                float u = uv.x * 2.0 * PI;
                float v = uv.y * 2.0 * PI;
                    float raio = 0.78 + 0.24*cos(3.0*u);
                    return vec3(raio*cos(2.0*u)+0.16*cos(v), raio*sin(2.0*u)+0.16*sin(v), 0.5*sin(3.0*u)+0.18*cos(v));
            }
            void main() {
                vec3 p = forma(aCoord);
                float portalMix = smoothstep(0.0,.4,uPortal);
                float anguloPortal = aCoord.x*2.0*PI;
                float raioPortal = .82+.035*sin(6.0*anguloPortal+aCoord.y*4.0*PI);
                vec3 anel = vec3(raioPortal*cos(anguloPortal),raioPortal*sin(anguloPortal),-7.2*aCoord.y);
                p = mix(p,anel,portalMix);
                float giro = (.3 + uPointer.x*.35)*(1.0-portalMix);
                float inclinacao = uPointer.y*.22;
                p.yz = mat2(cos(inclinacao),-sin(inclinacao),sin(inclinacao),cos(inclinacao))*p.yz;
                float influencia = exp(-3.0*length(aCoord-vec2(.5)-uPointer*.2));
                p.z += influencia * .16 * (abs(uPointer.x)+abs(uPointer.y));
                p.xz = mat2(cos(giro),-sin(giro),sin(giro),cos(giro))*p.xz;
                p.xy = mat2(cos(-.2),-sin(-.2),sin(-.2),cos(-.2))*p.xy;
                float perspectiva = 2.9/(3.2-p.z);
                float escala = .76;
                vec2 xy = p.xy*perspectiva*escala*exp(log(8.0)*smoothstep(0.0,1.0,uPortal));
                xy.x /= uAspect;
                xy.x += mix(.49,.4,uMobile)*(1.0-portalMix);
                xy.y += mix(.05,.32,uMobile)*(1.0-portalMix);
                gl_Position = vec4(xy,0.0,1.0);
                gl_PointSize = (1.2 + (p.z+1.1)*1.0)*uRatio;
                vLuz = clamp(.4+(p.z+1.0)*.3,.25,1.0);
                vLuz = mix(vLuz,.45+.4*(1.0-aCoord.y),portalMix);

            }`;
        const fragment = `
            precision mediump float;
            varying float vLuz;
            uniform vec3 uColor;
            uniform float uOpacity;
            void main() {
                float d = length(gl_PointCoord-vec2(.5));
                float alpha = (1.0-smoothstep(.2,.5,d))*vLuz*uOpacity;
                gl_FragColor = vec4(uColor,alpha);
            }`;
        const recursos = [];
        function shader(tipo, fonte) {
            const s = gl.createShader(tipo);
            recursos.push(s);
            gl.shaderSource(s, fonte);
            gl.compileShader(s);
            return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
        }
        const vs = shader(gl.VERTEX_SHADER, vertex);
        const fs = shader(gl.FRAGMENT_SHADER, fragment);
        if (!vs || !fs) {
            recursos.forEach((s) => gl.deleteShader(s));
            return null;
        }
        const programa = gl.createProgram();
        gl.attachShader(programa, vs);
        gl.attachShader(programa, fs);
        gl.linkProgram(programa);
        recursos.forEach((s) => gl.deleteShader(s));
        if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
            gl.deleteProgram(programa);
            return null;
        }
        gl.useProgram(programa);
        const pontos = [];
        const colunas = matchMedia('(max-width: 600px)').matches ? 96 : 160;
        const linhas = 38;
        for (let i = 0; i < colunas; i++) for (let j = 0; j < linhas; j++) pontos.push(i / colunas, j / linhas);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pontos), gl.STATIC_DRAW);
        const atributo = gl.getAttribLocation(programa, 'aCoord');
        gl.enableVertexAttribArray(atributo);
        gl.vertexAttribPointer(atributo, 2, gl.FLOAT, false, 0, 0);
        const uniforms = Object.fromEntries(
            ['uAspect', 'uRatio', 'uMobile', 'uColor', 'uOpacity', 'uPointer', 'uPortal'].map((n) => [
                n,
                gl.getUniformLocation(programa, n),
            ]),
        );
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        document.body.classList.add('webgl-pronto');
        return (pointer, portal) => {
            if (!canvasLargura || !canvasAltura) atualizarTamanhoCanvas();
            if (!canvasLargura || !canvasAltura) return;
            const mobile = canvasLargura < 601;
            const ratio = Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.5);
            const w = Math.round(canvasLargura * ratio),
                h = Math.round(canvasAltura * ratio);
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
                gl.viewport(0, 0, w, h);
            }
            const claro = document.documentElement.dataset.tema === 'claro';
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform1f(uniforms.uPortal, portal);
            gl.uniform2f(uniforms.uPointer, pointer.x, pointer.y);
            gl.uniform1f(uniforms.uAspect, canvasLargura / Math.max(1, canvasAltura));
            gl.uniform1f(uniforms.uRatio, ratio);
            gl.uniform1f(uniforms.uMobile, mobile ? 1 : 0);
            gl.uniform3f(uniforms.uColor, claro ? 0.1 : 0.5, claro ? 0.35 : 0.71, claro ? 0.72 : 1);
            gl.uniform1f(uniforms.uOpacity, mobile ? 0.25 : 0.9);
            gl.drawArrays(gl.POINTS, 0, pontos.length / 2);
        };
    }
    function mostrarCenas(tempo) {
        const reduzido = preferencia.matches;
        if (cenasPendentes && !reduzido) {
            for (const cena of cenas) {
                const { elemento } = cena;
                const topo = elemento.parentElement.getBoundingClientRect().top + elemento.offsetTop;
                cena.inicio = LandingTimeline.inicioCena(cena.inicio, tempo, topo, elemento.offsetHeight, innerHeight);
            }
        }
        cenasPendentes = false;
        let animando = false;
        for (const cena of cenas) {
            const decorrido = tempo - (cena.inicio ?? tempo);
            const progresso = reduzido ? 1 : clamp(decorrido / DURACAO_CENA);
            if (cena.inicio !== null && progresso < 1) animando = true;
            if (progresso === cena.progresso) continue;
            cena.progresso = progresso;
            const { entrada, demonstracao, conclusao } = LandingTimeline.previa(progresso);
            cena.elemento.style.setProperty('--entrada', String(entrada));
            if (cena.temDemonstracao) {
                cena.elemento.style.setProperty('--demonstracao', String(demonstracao));
                cena.elemento.style.setProperty('--conclusao', String(conclusao));
            }
        }
        return animando;
    }
    function renderizarFundo(rect, tempo) {
        const reduzido = preferencia.matches;
        const saida = reduzido ? 0 : clamp(-rect.top / rect.height);
        const { portal, opacidade } = LandingTimeline.fundo(saida);
        if (saida !== saidaAnterior) {
            saidaAnterior = saida;
            const escala = Math.exp(Math.log(8) * portal * portal * (3 - 2 * portal));
            visual.style.setProperty('--fundo-opacidade', String(opacidade));
            visual.style.setProperty('--fundo-deslocamento', `${saida * 26}%`);
            visual.style.setProperty('--orbita-escala', String(escala));
        }
        if (opacidade <= 0) return false;
        const delta = ultimoQuadro ? Math.min(64, tempo - ultimoQuadro) : 1000 / 60;
        ultimoQuadro = tempo;
        const seguirMouse = 1 - Math.exp(-delta / 100);
        mouse.x = reduzido ? 0 : mouse.x + (mouse.alvoX - mouse.x) * seguirMouse;
        mouse.y = reduzido ? 0 : mouse.y + (mouse.alvoY - mouse.y) * seguirMouse;
        renderer?.(mouse, portal);
        const movendo = Math.abs(mouse.alvoX - mouse.x) > 0.001 || Math.abs(mouse.alvoY - mouse.y) > 0.001;
        return !reduzido && renderer !== null && movendo;
    }
    function renderizar(tempo) {
        frame = 0;
        if (document.hidden) return;
        const rect = visual.getBoundingClientRect();
        fundoVisivel = rect.bottom > 0 && rect.top < innerHeight;
        const animandoCenas = mostrarCenas(tempo);
        const animandoFundo = fundoVisivel && renderizarFundo(rect, tempo);
        if (animandoCenas || animandoFundo) frame = requestAnimationFrame(renderizar);
    }
    function agendar() {
        if (!frame && !document.hidden) {
            ultimoQuadro = 0;
            frame = requestAnimationFrame(renderizar);
        }
    }
    function atualizarAoRolar() {
        cenasPendentes = true;
        agendar();
    }
    function medir() {
        atualizarTamanhoCanvas();
        atualizarAoRolar();
    }
    const exemplo = { 1: { a: ['', 4, 1], b: ['', 4, 2], c: ['', 2, 3] } };
    const mediaAntes = CalculosUnB.historico(exemplo).ira;
    exemplo[1].c[2] = 2;
    const mediaDepois = CalculosUnB.historico(exemplo).ira;
    const notaExemplo = CalculosUnB.nota(mediaAntes, 65, 4, 0.8, { pesoIra: 1, pesoIpf: 2 }).final;
    document.querySelector('[data-media-antes]').textContent = AppUnB.numero(mediaAntes);
    document.querySelector('[data-media-depois]').textContent = AppUnB.numero(mediaDepois);
    document.querySelector('[data-nota-exemplo]').textContent = AppUnB.numero(notaExemplo);
    try {
        renderer = criarRenderer();
    } catch {
        document.body.classList.remove('webgl-pronto');
    }
    canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        renderer = null;
        document.body.classList.remove('webgl-pronto');
    });
    canvas.addEventListener('webglcontextrestored', () => {
        try {
            renderer = criarRenderer();
            agendar();
        } catch {
            renderer = null;
        }
    });
    preferencia.addEventListener('change', () => {
        mouse.alvoX = 0;
        mouse.alvoY = 0;
        for (const cena of cenas) cena.inicio = null;
        atualizarAoRolar();
    });
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(medir).observe(canvas);
    }
    addEventListener(
        'pointermove',
        (event) => {
            if (preferencia.matches || !mousePermitido.matches || !fundoVisivel || !renderer) return;
            mouse.alvoX = clamp((event.clientX / innerWidth) * 2 - 1, -1, 1);
            mouse.alvoY = clamp(1 - (event.clientY / innerHeight) * 2, -1, 1);
            agendar();
        },
        { passive: true },
    );
    document.documentElement.addEventListener('pointerleave', () => {
        mouse.alvoX = 0;
        mouse.alvoY = 0;
        if (fundoVisivel) agendar();
    });
    addEventListener('scroll', atualizarAoRolar, { passive: true });
    addEventListener('resize', medir, { passive: true });
    addEventListener('pageshow', medir);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            cancelAnimationFrame(frame);
            frame = 0;
        } else medir();
    });
    document.fonts?.ready.then(medir);
    medir();
})();
