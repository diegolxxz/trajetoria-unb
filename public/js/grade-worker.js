/* global importScripts, GradeCalculos */
importScripts('grade-calculos.js?v=3');
self.onmessage = (evento) => {
    try {
        const { tipo, pedidos, candidatos, turnos, diasBloqueados, ordenar, diversificar } = evento.data;
        self.postMessage({
            resultado:
                tipo === 'compatibilidade'
                    ? GradeCalculos.compatibilidades(pedidos, candidatos, { maxNos: 25000, turnos, diasBloqueados })
                    : GradeCalculos.gerarGrades(pedidos, {
                          maxResultados: 20,
                          maxNos: 25000,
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
