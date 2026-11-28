/* global importScripts, GradeCalculos */
importScripts('grade-calculos.js?v=2');
self.onmessage = (evento) => {
    try {
        const { tipo, pedidos, candidatos, parcial, turnos, diasBloqueados, ordenar, diversificar } = evento.data;
        self.postMessage({
            resultado:
                tipo === 'compatibilidade'
                    ? GradeCalculos.compatibilidades(pedidos, candidatos, { maxNos: 25000 })
                    : GradeCalculos.gerarGrades(pedidos, {
                          maxResultados: 20,
                          maxNos: 25000,
                          parcial: !!parcial,
                          turnos,
                          diasBloqueados,
                          ordenar,
                          diversificar,
                      }),
        });
    } catch (erro) {
        self.postMessage({ erro: erro.message });
    }
};
