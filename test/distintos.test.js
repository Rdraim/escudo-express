import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escudo, Limitador, MemoriaTTL, DetectorDistintos } from '../src/index.js';

const resposta = (statusCode = 200) => ({ statusCode, headers: {}, setHeader(k, v) { this.headers[k] = v; }, on(_, fn) { this.finish = fn; }, end() { this.ended = true; } });

test('teto da chave: chave enorme vira começo + resumo SHA-256, de tamanho fixo', () => {
  const loja = new MemoriaTTL();
  const lim = new Limitador({ loja, agora: () => 0, maxTamanhoChave: 8 });
  lim.checar('x'.repeat(100_000));
  const [chave] = [...loja.m.keys()];
  assert.match(chave, /^r:x{8}#[A-Za-z0-9_-]{43}$/);
  lim.checar('x'.repeat(100_000));
  assert.equal(loja.m.size, 1, 'mesma chave longa cai no mesmo contador');
});

test('teto da chave: chaves longas que só diferem no fim continuam separadas', () => {
  const lim = new Limitador({ maxReq: 1, agora: () => 0, maxTamanhoChave: 4 });
  assert.equal(lim.checar('abcd-vitima').permitido, true);
  assert.equal(lim.checar('abcd-lixo').permitido, true, 'ataque com o mesmo começo não soma na vítima');
  assert.equal(lim.checar('abcd-lixo').permitido, false);
  assert.equal(lim.estaBloqueada('abcd-lixo'), true);
  assert.equal(lim.estaBloqueada('abcd-vitima'), false, 'a vítima não é bloqueada pelo vizinho');
});

test('teto da chave: padrão 512 mantém as chaves curtas como antes', () => {
  const loja = new MemoriaTTL();
  const lim = new Limitador({ loja, agora: () => 0 });
  assert.equal(lim.maxTamanhoChave, 512);
  lim.checar('fixture');
  assert.deepEqual([...loja.m.keys()], ['r:fixture']);
  lim.checar('y'.repeat(512));
  assert.ok([...loja.m.keys()].includes(`r:${'y'.repeat(512)}`), '512 exatos ficam inteiros');
  lim.checar('y'.repeat(600));
  assert.ok([...loja.m.keys()].some((k) => k.startsWith(`r:${'y'.repeat(512)}#`)));
});

test('teto da chave: valor inválido gera TypeError, no Limitador e no escudo()', () => {
  for (const maxTamanhoChave of [0, -1, 1.5, '512', null]) {
    assert.throws(() => new Limitador({ maxTamanhoChave }), TypeError);
    assert.throws(() => escudo({ maxTamanhoChave }), TypeError);
  }
});

test('teto da chave: escudo() repassa a opção ao limitador', () => {
  const loja = new MemoriaTTL();
  const mw = escudo({ loja, maxReq: 1, maxTamanhoChave: 3, chave: (req) => req.usuario, agora: () => 0 });
  mw({ usuario: 'abc1' }, resposta(), () => {});
  assert.match([...loja.m.keys()][0], /^r:abc#/);
  const r2 = resposta(); mw({ usuario: 'abc1' }, r2, () => {});
  assert.equal(r2.statusCode, 429);
});

test('distintos: alerta uma vez ao atingir o teto na janela', () => {
  let t = 0;
  const d = new DetectorDistintos({ teto: 3, janelaMs: 1000, agora: () => t });
  assert.deepEqual(d.registrar('ip-1', 'ana'), { distintos: 1, alerta: false });
  assert.deepEqual(d.registrar('ip-1', 'ana'), { distintos: 1, alerta: false }, 'repetir o mesmo alvo não soma');
  assert.deepEqual(d.registrar('ip-1', 'bia'), { distintos: 2, alerta: false });
  assert.deepEqual(d.registrar('ip-1', 'caio'), { distintos: 3, alerta: true });
  assert.deepEqual(d.registrar('ip-1', 'davi'), { distintos: 3, alerta: false }, 'não repete o alerta na mesma janela');
  assert.equal(d.distintos('ip-1'), 3);
  assert.equal(d.distintos('ip-2'), 0);
});

test('distintos: janela nova zera a contagem e pode alertar de novo', () => {
  let t = 0;
  const d = new DetectorDistintos({ teto: 2, janelaMs: 1000, agora: () => t });
  d.registrar('ip-1', 'a');
  assert.equal(d.registrar('ip-1', 'b').alerta, true);
  t = 1000;
  assert.equal(d.distintos('ip-1'), 0);
  assert.deepEqual(d.registrar('ip-1', 'c'), { distintos: 1, alerta: false });
  assert.equal(d.registrar('ip-1', 'd').alerta, true);
});

test('distintos: origens separadas não se misturam; apagar esquece a origem', () => {
  const d = new DetectorDistintos({ teto: 2, agora: () => 0 });
  d.registrar('ip-1', 'a');
  assert.equal(d.registrar('ip-2', 'b').alerta, false);
  d.apagar('ip-1');
  assert.equal(d.distintos('ip-1'), 0);
  assert.equal(d.distintos('ip-2'), 1);
});

test('distintos: memória limitada em origens e em alvos por origem', () => {
  let t = 0;
  const d = new DetectorDistintos({ teto: 2, maxOrigens: 2, janelaMs: 100, agora: () => t });
  for (let i = 0; i < 50; i += 1) d.registrar('ip-1', `alvo-${i}`);
  assert.equal(d.m.get('ip-1').alvos.size, 2, 'não guarda além do teto');
  d.registrar('ip-2', 'a');
  d.registrar('ip-3', 'a');
  assert.equal(d.m.size, 2, 'cheio: descarta a origem mais antiga');
  assert.equal(d.m.has('ip-1'), false);
  t = 100;
  d.registrar('ip-4', 'a');
  assert.deepEqual([...d.m.keys()], ['ip-4'], 'expiradas saem pela frente');
});

test('distintos: origem e alvo enormes viram começo + resumo, sem colidir', () => {
  const d = new DetectorDistintos({ teto: 5, maxTamanhoChave: 4, agora: () => 0 });
  d.registrar('o'.repeat(10_000), 'a'.repeat(10_000));
  d.registrar('o'.repeat(10_000), `${'a'.repeat(9_999)}b`);
  const [[origem, reg]] = [...d.m];
  assert.match(origem, /^oooo#[A-Za-z0-9_-]{43}$/);
  assert.equal(reg.alvos.size, 2, 'alvos longos diferentes contam separados');
  for (const alvo of reg.alvos) assert.ok(alvo.length <= 4 + 1 + 43);
});

test('distintos: origem ou alvo ausente gera TypeError, sem balde "undefined"', () => {
  const d = new DetectorDistintos({ agora: () => 0 });
  for (const [origem, alvo] of [[undefined, 'a'], ['', 'a'], [null, 'a'], ['ip', undefined], ['ip', ''], ['ip', 7]]) {
    assert.throws(() => d.registrar(origem, alvo), TypeError);
  }
  assert.equal(d.m.size, 0);
});

test('distintos: opções inválidas geram TypeError', () => {
  for (const opcoes of [{ teto: 0 }, { janelaMs: -1 }, { maxOrigens: 1.5 }, { maxTamanhoChave: '9' }, { agora: 1 }]) {
    assert.throws(() => new DetectorDistintos(opcoes), TypeError);
  }
});
