const SomExplorador = (() => {
    const CHAVE = 'trajetoria-explorador:som';
    let ctx = null;
    let mestre = null;
    let efeitos = null;
    let ligado = false;
    let ultimoHover = 0;

    function preferencia() {
        try {
            return localStorage.getItem(CHAVE) === 'ligado';
        } catch {
            return false;
        }
    }

    function ruido(segundos) {
        const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * segundos), ctx.sampleRate);
        const dados = buffer.getChannelData(0);
        let ultimo = 0;
        for (let i = 0; i < dados.length; i++) {
            ultimo = (ultimo + 0.04 * (Math.random() * 2 - 1)) / 1.04;
            dados[i] = ultimo * 3.2;
        }
        return buffer;
    }

    function preparar() {
        if (ctx) return true;
        const Contexto = window.AudioContext || window.webkitAudioContext;
        if (!Contexto) return false;
        ctx = new Contexto();
        mestre = ctx.createGain();
        mestre.gain.value = 0;
        const compressor = ctx.createDynamicsCompressor();
        mestre.connect(compressor).connect(ctx.destination);
        efeitos = ctx.createGain();
        efeitos.gain.value = 0.9;
        efeitos.connect(mestre);

        const filtro = ctx.createBiquadFilter();
        filtro.type = 'lowpass';
        filtro.frequency.value = 620;
        filtro.Q.value = 0.7;
        const ambiente = ctx.createGain();
        ambiente.gain.value = 0.05;
        filtro.connect(ambiente).connect(mestre);
        for (const [frequencia, detune] of [
            [55, 0],
            [82.41, 4],
            [110, -6],
            [164.81, 3],
        ]) {
            const osc = ctx.createOscillator();
            osc.type = frequencia < 100 ? 'sine' : 'triangle';
            osc.frequency.value = frequencia;
            osc.detune.value = detune;
            const g = ctx.createGain();
            g.gain.value = frequencia < 100 ? 0.5 : 0.16;
            osc.connect(g).connect(filtro);
            osc.start();
        }
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.07;
        const profundidade = ctx.createGain();
        profundidade.gain.value = 260;
        lfo.connect(profundidade).connect(filtro.frequency);
        lfo.start();

        const vento = ctx.createBufferSource();
        vento.buffer = ruido(4);
        vento.loop = true;
        const passaBanda = ctx.createBiquadFilter();
        passaBanda.type = 'bandpass';
        passaBanda.frequency.value = 480;
        passaBanda.Q.value = 0.6;
        const ventoGanho = ctx.createGain();
        ventoGanho.gain.value = 0.035;
        vento.connect(passaBanda).connect(ventoGanho).connect(mestre);
        vento.start();
        return true;
    }

    function definir(valor) {
        if (valor && !preparar()) return false;
        ligado = valor;
        try {
            localStorage.setItem(CHAVE, valor ? 'ligado' : 'desligado');
        } catch {}
        if (!ctx) return ligado;
        if (valor) ctx.resume();
        const agora = ctx.currentTime;
        mestre.gain.cancelScheduledValues(agora);
        mestre.gain.setValueAtTime(mestre.gain.value, agora);
        mestre.gain.linearRampToValueAtTime(valor ? 0.8 : 0, agora + (valor ? 1.2 : 0.4));
        return ligado;
    }

    function tom(frequencia, duracao, { tipo = 'sine', volume = 0.08, ataque = 0.005, ate = null, atraso = 0 } = {}) {
        const inicio = ctx.currentTime + atraso;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = tipo;
        osc.frequency.setValueAtTime(frequencia, inicio);
        if (ate) osc.frequency.exponentialRampToValueAtTime(ate, inicio + duracao);
        g.gain.setValueAtTime(0, inicio);
        g.gain.linearRampToValueAtTime(volume, inicio + ataque);
        g.gain.exponentialRampToValueAtTime(0.0001, inicio + duracao);
        osc.connect(g).connect(efeitos);
        osc.start(inicio);
        osc.stop(inicio + duracao + 0.05);
    }

    function sopro(duracao, de, ate, volume = 0.12) {
        const inicio = ctx.currentTime;
        const fonte = ctx.createBufferSource();
        fonte.buffer = ruido(duracao + 0.1);
        const filtro = ctx.createBiquadFilter();
        filtro.type = 'bandpass';
        filtro.Q.value = 1.4;
        filtro.frequency.setValueAtTime(de, inicio);
        filtro.frequency.exponentialRampToValueAtTime(ate, inicio + duracao * 0.55);
        filtro.frequency.exponentialRampToValueAtTime(de, inicio + duracao);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, inicio);
        g.gain.linearRampToValueAtTime(volume, inicio + duracao * 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, inicio + duracao);
        fonte.connect(filtro).connect(g).connect(efeitos);
        fonte.start(inicio);
        fonte.stop(inicio + duracao + 0.1);
    }

    function tocar(tipo) {
        if (!ligado || !ctx || ctx.state !== 'running') return;
        if (tipo === 'hover') {
            const agora = performance.now();
            if (agora - ultimoHover < 60) return;
            ultimoHover = agora;
            tom(1760, 0.07, { volume: 0.025, ate: 2093 });
        } else if (tipo === 'clique') {
            tom(660, 0.16, { tipo: 'triangle', volume: 0.06 });
            tom(990, 0.22, { volume: 0.035, atraso: 0.02 });
        } else if (tipo === 'tecla') {
            tom(2400 + Math.random() * 400, 0.03, { volume: 0.012 });
        } else if (tipo === 'voo') {
            sopro(1.6, 260, 2600, 0.1);
            tom(98, 1.4, { volume: 0.06, ataque: 0.4, ate: 147 });
        } else if (tipo === 'abrir') {
            tom(1046.5, 0.9, { volume: 0.04 });
            tom(1567.98, 1.1, { volume: 0.03, atraso: 0.09 });
            tom(2093, 1.3, { volume: 0.018, atraso: 0.18 });
        } else if (tipo === 'fechar') {
            tom(784, 0.25, { tipo: 'triangle', volume: 0.04, ate: 523 });
        }
    }

    return {
        preferencia,
        definir,
        tocar,
        get ligado() {
            return ligado;
        },
    };
})();
