/* exported desenharGradePng */
function desenharGradePng({ titulo, subtitulo, diasImagem, periodos, itens, textoConflitos, temConflito }) {
    const misturarHex = (baseHex, corHex, proporcao) => {
        const lerRgb = (hex) => {
            const n = parseInt(hex.slice(1), 16);
            return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        };
        const base = lerRgb(baseHex);
        const cor = lerRgb(corHex);
        return (
            '#' +
            base
                .map((v, i) => Math.round(v * (1 - proporcao) + cor[i] * proporcao))
                .map((v) => v.toString(16).padStart(2, '0'))
                .join('')
        );
    };
    const left = 98;
    const right = 42;
    const top = 136;
    const row = 64;
    const larguraCanvas = 1640;
    const larguraQuadro = larguraCanvas - left - right;
    const col = larguraQuadro / diasImagem.length;
    const fimQuadro = top + periodos.length * row;
    const colunasLegenda = itens.length > 4 ? 2 : 1;
    const linhasLegenda = Math.ceil(itens.length / colunasLegenda);
    const alturaLinhaLegenda = 36;
    const alturaRodape = 48 + linhasLegenda * alturaLinhaLegenda + (textoConflitos ? 34 : 0) + 20;
    const canvas = document.createElement('canvas');
    canvas.width = larguraCanvas;
    canvas.height = fimQuadro + alturaRodape;
    const ctx = canvas.getContext('2d');
    const fundoCanvas = '#0d1016';
    const fundoQuadro = '#131720';
    const fundoBaseCard = '#0e1117';
    const medir = (texto) =>
        typeof ctx.measureText === 'function' ? ctx.measureText(texto).width : String(texto).length * 7.5;
    const desenharCaixa = (x, y, w, h, raio, preenchimento, borda, espessuraBorda = 1) => {
        const arredondado = typeof ctx.roundRect === 'function';
        if (preenchimento) {
            ctx.fillStyle = preenchimento;
            if (arredondado && raio > 0 && typeof ctx.fill === 'function') {
                ctx.beginPath();
                ctx.roundRect(x, y, w, h, raio);
                ctx.fill();
            } else {
                ctx.fillRect(x, y, w, h);
            }
        }
        if (borda) {
            ctx.strokeStyle = borda;
            ctx.lineWidth = espessuraBorda;
            ctx.beginPath();
            if (arredondado && raio > 0) {
                ctx.roundRect(x, y, w, h, raio);
            } else {
                ctx.moveTo(x, y);
                ctx.lineTo(x + w, y);
                ctx.lineTo(x + w, y + h);
                ctx.lineTo(x, y + h);
                ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.lineWidth = 1;
        }
    };
    const truncarLinha = (texto, maxLargura) => {
        const bruto = String(texto ?? '').trim();
        if (!bruto || medir(bruto) <= maxLargura) return bruto;
        let fim = bruto.length;
        while (fim > 1 && medir(`${bruto.slice(0, fim).trimEnd()}…`) > maxLargura) fim--;
        return `${bruto.slice(0, fim).trimEnd()}…`;
    };
    const quebrarTexto = (texto, maxLargura, maxLinhas) => {
        const limpo = String(texto ?? '')
            .trim()
            .replace(/\s+/g, ' ');
        if (!limpo || maxLinhas <= 0) return [];
        if (maxLinhas === 1 || medir(limpo) <= maxLargura) return [truncarLinha(limpo, maxLargura)];
        const palavras = limpo.split(' ');
        const linhas = [];
        let atualLinha = '';
        for (let i = 0; i < palavras.length; i++) {
            const palavra = palavras[i];
            const tentativa = atualLinha ? `${atualLinha} ${palavra}` : palavra;
            if (medir(tentativa) <= maxLargura) {
                atualLinha = tentativa;
                continue;
            }
            if (linhas.length + 1 === maxLinhas) {
                const restante = [atualLinha, ...palavras.slice(i)].filter(Boolean).join(' ');
                linhas.push(truncarLinha(restante, maxLargura));
                return linhas;
            }
            if (atualLinha) {
                linhas.push(atualLinha);
                atualLinha = palavra;
                if (medir(atualLinha) > maxLargura) {
                    if (linhas.length + 1 === maxLinhas) {
                        linhas.push(truncarLinha(palavras.slice(i).join(' '), maxLargura));
                        return linhas;
                    }
                    linhas.push(truncarLinha(atualLinha, maxLargura));
                    atualLinha = '';
                }
            } else {
                linhas.push(truncarLinha(palavra, maxLargura));
            }
        }
        if (atualLinha) linhas.push(truncarLinha(atualLinha, maxLargura));
        return linhas.slice(0, maxLinhas);
    };

    ctx.fillStyle = fundoCanvas;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Cabeçalho
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 27px system-ui';
    ctx.fillText(truncarLinha(titulo, larguraCanvas - 56), 28, 44);
    ctx.font = '15.5px system-ui';
    ctx.fillStyle = '#cfd7e6';
    ctx.fillText(truncarLinha(subtitulo, larguraCanvas - 56), 28, 74);

    // Fundo da grade e cabeçalho dos dias
    ctx.fillStyle = fundoQuadro;
    ctx.fillRect(left, top, larguraQuadro, periodos.length * row);
    ctx.fillStyle = '#1d2330';
    ctx.fillRect(left, top - 36, larguraQuadro, 36);
    ctx.font = 'bold 15.5px system-ui';
    ctx.fillStyle = '#ffffff';
    diasImagem.forEach((d, i) => ctx.fillText(d.nome, left + i * col + 14, top - 12));

    // Linhas horizontais e horários
    periodos.forEach((per, i) => {
        const y = top + i * row;
        ctx.fillStyle = '#f0f4fa';
        ctx.font = 'bold 14px system-ui';
        ctx.fillText(per.hora, 28, y + 26);
        ctx.fillStyle = '#b4bfd2';
        ctx.font = '600 12px system-ui';
        ctx.fillText(per.periodo, 28, y + 45);
        ctx.strokeStyle = i === 0 ? '#4a5366' : '#343c4c';
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(left + larguraQuadro, y);
        ctx.stroke();
    });
    ctx.strokeStyle = '#4a5366';
    ctx.beginPath();
    ctx.moveTo(left, fimQuadro);
    ctx.lineTo(left + larguraQuadro, fimQuadro);
    ctx.moveTo(left, top - 36);
    ctx.lineTo(left + larguraQuadro, top - 36);
    ctx.stroke();

    // Divisórias verticais dos dias
    for (let i = 0; i <= diasImagem.length; i++) {
        const x = left + i * col;
        ctx.strokeStyle = i === 0 || i === diasImagem.length ? '#4a5366' : '#2b3240';
        ctx.beginPath();
        ctx.moveTo(x, top - 36);
        ctx.lineTo(x, fimQuadro);
        ctx.stroke();
    }

    // Eventos detalhados por dia (equivalentes à visão de dia detalhado)
    for (const d of diasImagem) {
        const xDia = left + diasImagem.indexOf(d) * col;
        const posicionados = d.faixas;
        for (const { ev: evento, faixa, totalFaixas } of posicionados) {
            const linhas = evento.ultimaLinha - evento.primeiraLinha + 1;
            const y = top + evento.linha * row;
            const larguraUtilDia = col - 8;
            const cardX = xDia + 4 + (faixa * larguraUtilDia) / totalFaixas;
            const cardW = larguraUtilDia / totalFaixas - (totalFaixas > 1 ? 3 : 0);
            const cardY = y + 3;
            const cardH = linhas * row - 6;
            const emConflito = evento.emConflito;
            const corDestaque = emConflito ? '#ff8f85' : evento.cor;
            const fundoCard = emConflito ? '#5c2224' : misturarHex(fundoBaseCard, evento.cor, 0.21);
            const bordaCard = emConflito ? '#ff8f85' : misturarHex(fundoBaseCard, evento.cor, 0.62);

            const usarRecorte =
                typeof ctx.save === 'function' &&
                typeof ctx.restore === 'function' &&
                typeof ctx.clip === 'function' &&
                typeof ctx.roundRect === 'function';
            if (usarRecorte) {
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(cardX, cardY, cardW, cardH, 6);
                ctx.clip();
            }
            ctx.fillStyle = fundoCard;
            ctx.fillRect(cardX, cardY, cardW, cardH);
            ctx.fillStyle = corDestaque;
            ctx.fillRect(cardX, cardY, 6, cardH);
            if (usarRecorte) ctx.restore();
            if (evento.parcial && typeof ctx.setLineDash === 'function') ctx.setLineDash([6, 4]);
            desenharCaixa(
                cardX + 0.5,
                cardY + 0.5,
                cardW - 1,
                cardH - 1,
                6,
                null,
                evento.parcial ? corDestaque : bordaCard,
                evento.parcial ? 1.75 : 1.25,
            );
            if (evento.parcial && typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

            const tx = cardX + 14;
            const maxW = Math.max(40, cardW - 22);
            const { nomeVisivel, nomeProf } = evento;
            const textoTurmaProf = `Turma ${evento.turma.numero} · ${nomeProf}`;
            const textoLocalBase = evento.turma.local || 'Local a definir';
            const textoLocal = evento.rotuloDatas
                ? `${evento.parcial ? 'Somente ' : ''}${evento.rotuloDatas} · ${textoLocalBase}`
                : textoLocalBase;

            if (linhas === 1) {
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 12.5px system-ui';
                ctx.fillText(truncarLinha(nomeVisivel, maxW), tx, cardY + 18);
                ctx.fillStyle = '#e8eef7';
                ctx.font = '11.5px system-ui';
                ctx.fillText(truncarLinha(textoTurmaProf, maxW), tx, cardY + 34);
                ctx.fillStyle = '#cfd8e8';
                ctx.font = '11px system-ui';
                ctx.fillText(truncarLinha(textoLocal, maxW), tx, cardY + 49);
            } else {
                const limiteInferior = cardY + cardH - 12;
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 13.5px system-ui';
                const linhasTitulo = quebrarTexto(nomeVisivel, maxW, linhas >= 3 ? 3 : 2);
                linhasTitulo.forEach((linha, idx) => ctx.fillText(linha, tx, cardY + 21 + idx * 17));

                const baseProf = cardY + 21 + (linhasTitulo.length - 1) * 17 + 20;
                const maxLinhasProf = Math.max(
                    1,
                    Math.min(linhas >= 3 ? 3 : 2, Math.floor((limiteInferior - 19 - baseProf) / 16) + 1),
                );
                ctx.fillStyle = '#e8eef7';
                ctx.font = '12.5px system-ui';
                const linhasProf = quebrarTexto(textoTurmaProf, maxW, maxLinhasProf);
                linhasProf.forEach((linha, idx) => ctx.fillText(linha, tx, baseProf + idx * 16));

                const baseLocal = baseProf + (linhasProf.length - 1) * 16 + 20;
                if (baseLocal <= limiteInferior + 4) {
                    const maxLinhasLocal = Math.max(
                        1,
                        Math.min(linhas >= 3 ? 3 : 2, Math.floor((limiteInferior - baseLocal) / 15) + 1),
                    );
                    ctx.fillStyle = '#cfd8e8';
                    ctx.font = '12px system-ui';
                    const linhasLocal = quebrarTexto(textoLocal, maxW, maxLinhasLocal);
                    linhasLocal.forEach((linha, idx) => ctx.fillText(linha, tx, baseLocal + idx * 15));
                }
            }
        }
    }

    // Legenda de alto contraste no rodapé com amostra grande e selo colorido por disciplina
    ctx.strokeStyle = '#343c4c';
    ctx.beginPath();
    ctx.moveTo(28, fimQuadro + 20);
    ctx.lineTo(larguraCanvas - 28, fimQuadro + 20);
    ctx.stroke();

    const larguraColunaLegenda = colunasLegenda === 2 ? (larguraCanvas - 96) / 2 : larguraCanvas - 56;
    ctx.font = 'bold 13.5px system-ui';
    const larguraSelo = Math.max(84, ...itens.map((s) => Math.ceil(medir(s.codigo)) + 20));
    itens.forEach((s, i) => {
        const colLegenda = Math.floor(i / linhasLegenda);
        const linhaLegenda = i % linhasLegenda;
        const x = 28 + colLegenda * (larguraColunaLegenda + 40);
        const yCentro = fimQuadro + 48 + linhaLegenda * alturaLinhaLegenda;
        const cor = s.cor;
        const fundoSelo = misturarHex(fundoBaseCard, cor, 0.24);
        const bordaSelo = misturarHex(fundoBaseCard, cor, 0.72);

        // Quadrado de cor ampliado (16×16) + selo colorido uniforme com código
        desenharCaixa(x, yCentro - 8, 16, 16, 4, cor, '#ffffff33', 1);
        ctx.font = 'bold 13.5px system-ui';
        desenharCaixa(x + 24, yCentro - 12, larguraSelo, 24, 5, fundoSelo, bordaSelo, 1.25);
        const offsetCodigo = Math.max(8, (larguraSelo - medir(s.codigo)) / 2);
        ctx.fillStyle = cor;
        ctx.fillText(s.codigo, x + 24 + offsetCodigo, yCentro + 5);

        const inicioTexto = x + 24 + larguraSelo + 12;
        const larguraDisponivel = Math.max(80, x + larguraColunaLegenda - inicioTexto);
        ctx.font = '500 14px system-ui';
        ctx.fillStyle = '#f2f5fa';
        ctx.fillText(truncarLinha(s.textoNome, larguraDisponivel), inicioTexto, yCentro + 5);
    });
    if (textoConflitos) {
        ctx.fillStyle = temConflito ? '#ff9c94' : '#b4bfd2';
        ctx.font = '600 13.5px system-ui';
        ctx.fillText(truncarLinha(textoConflitos, larguraCanvas - 56), 28, canvas.height - 20);
    }
    return canvas;
}
