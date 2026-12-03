const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fundo, inicioCena, previa } = require('../public/js/landing-timeline.js');

test('o fundo conserva o nó na abertura, passa pelo portal e desaparece antes de sair da tela', () => {
    assert.deepEqual(fundo(-1), fundo(0));
    assert.equal(fundo(0).portal, 0);
    assert.equal(fundo(0).opacidade, 1);
    assert.ok(fundo(0.45).portal > 0 && fundo(0.45).portal < 1);
    assert.ok(fundo(0.7).opacidade < 1 && fundo(0.7).opacidade > 0);
    assert.equal(fundo(0.9).portal, 1);
    assert.equal(fundo(0.9).opacidade, 0);
    assert.deepEqual(fundo(2), fundo(1));
});

test('a cena espera o centro da tela e só pode recomeçar depois de sair do campo de visão', () => {
    assert.equal(inicioCena(null, 100, 580, 240, 900), null);
    assert.equal(inicioCena(null, 200, 528, 240, 900), 200);
    assert.equal(inicioCena(200, 300, 120, 240, 900), 200);
    assert.equal(inicioCena(200, 400, -240, 240, 900), null);
    assert.equal(inicioCena(null, 500, -160, 240, 900), null);
    assert.equal(inicioCena(null, 600, 160, 240, 900), 600);
});

test('depois do início da animação a prévia entra primeiro e a demonstração avança até o resultado', () => {
    assert.deepEqual(previa(0), { entrada: 0, demonstracao: 0, conclusao: 0 });
    assert.deepEqual(previa(-1), previa(0));
    assert.ok(previa(0.12).entrada > 0 && previa(0.12).entrada < 1);
    assert.equal(previa(0.12).demonstracao, 0);
    assert.ok(previa(0.24).demonstracao > 0);
    assert.equal(previa(0.4).conclusao, 0);
    assert.ok(previa(0.75).conclusao > 0 && previa(0.75).conclusao < 1);
    assert.equal(previa(0.45).entrada, 1);
    assert.deepEqual(previa(1), { entrada: 1, demonstracao: 1, conclusao: 1 });
    assert.deepEqual(previa(2), previa(1));
});

test('as curvas dos efeitos produzem estados estáveis para o mesmo progresso', () => {
    const ida = Array.from({ length: 101 }, (_, passo) => [fundo(passo / 100), previa(passo / 100)]);
    for (let passo = 100; passo >= 0; passo--) {
        assert.deepEqual([fundo(passo / 100), previa(passo / 100)], ida[passo]);
    }
});
