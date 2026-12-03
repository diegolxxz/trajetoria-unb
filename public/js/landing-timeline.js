const LandingTimeline = (() => {
    const limitar = (valor) => Math.min(1, Math.max(0, valor));
    const suave = (a, b, valor) => {
        const t = limitar((valor - a) / (b - a));
        return t * t * (3 - 2 * t);
    };
    function fundo(saida) {
        return {
            portal: limitar((saida - 0.12) / 0.63),
            opacidade: 1 - suave(0.48, 0.86, saida),
        };
    }
    function inicioCena(inicio, tempo, topo, altura, alturaTela) {
        if (topo >= alturaTela || topo + altura <= 0) return null;
        const centro = topo + Math.min(altura, alturaTela) / 2;
        if (centro >= alturaTela * 0.3 && centro <= alturaTela * 0.74) return inicio ?? tempo;
        return inicio;
    }
    function previa(progresso) {
        const demonstracao = suave(0.18, 1, progresso);
        return {
            entrada: suave(0, 0.42, progresso),
            demonstracao,
            conclusao: limitar((demonstracao - 0.4) / 0.6),
        };
    }
    return { fundo, inicioCena, previa };
})();
if (typeof module !== 'undefined') module.exports = LandingTimeline;
