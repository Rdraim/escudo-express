/* ============================================================================
   escudo-express — limite de taxa + detecção de abuso para Express/Connect.

   Duas defesas num middleware, sem dependência:
     1) LIMITE DE TAXA  — N requisições por janela, por chave (IP por padrão).
     2) DETECÇÃO DE ABUSO — muitas respostas de falha (401/403/404/429) na janela
        indicam brute force ou varredura de caminhos → bloqueia a chave por um tempo.
   E um detector à parte (`DetectorDistintos`) para a origem que tenta uma vez em
   cada uma de muitas contas (password spraying), que o limite por chave não vê.

   Loja plugável (padrão: memória com expiração). Núcleo (`Limitador`) é puro e
   determinístico (relógio injetável), então dá para testar sem servidor.
   ============================================================================ */
import { createHash } from 'node:crypto';

/** Teto do tamanho de chave: além de `max` caracteres, guarda os primeiros `max`
 *  mais um resumo SHA-256 do texto inteiro. Assim um identificador enorme não
 *  vira chave enorme na loja, e dois identificadores longos que só diferem no
 *  fim continuam sendo chaves diferentes (ninguém bloqueia a chave alheia
 *  mandando "chave da vítima + lixo"). */
function cortarChave(valor, max) {
  const s = String(valor);
  if (s.length <= max) return s;
  return `${s.slice(0, max)}#${createHash('sha256').update(s).digest('base64url')}`;
}

/** Loja em memória com expiração por chave. Troque por Redis implementando a
 *  mesma interface SÍNCRONA { obter, definir }. Redis requer outro adaptador
 *  assíncrono/atômico; não passe Promises para este núcleo. */
export class MemoriaTTL {
  constructor({ maxEntradas = 10000 } = {}) {
    if (!Number.isSafeInteger(maxEntradas) || maxEntradas < 1) throw new TypeError('maxEntradas inválido');
    this.m = new Map(); this.maxEntradas = maxEntradas;
  }
  obter(chave, agora) { const e = this.m.get(chave); if (!e) return null; if (e.exp <= agora) { this.m.delete(chave); return null; } return e.valor; }
  definir(chave, valor, ttlMs, agora) {
    if (!this.m.has(chave) && this.m.size >= this.maxEntradas) {
      for (const [k, e] of this.m) if (e.exp <= agora) this.m.delete(k);
      if (this.m.size >= this.maxEntradas) throw new Error('limite da loja de proteção atingido');
    }
    this.m.set(chave, { valor, exp: agora + ttlMs });
  }
  apagar(chave) { this.m.delete(chave); }
}

/** Núcleo puro: decide se a chave passa, e contabiliza falhas. */
function sincrono(valor) {
  if (valor && typeof valor.then === 'function') {
    // Evita rejeição não tratada de uma Promise entregue por loja incompatível.
    Promise.resolve(valor).catch(() => {});
    throw new TypeError('a loja precisa ser síncrona; Promises não são suportadas');
  }
  return valor;
}
/** `prefixo` separa instâncias que compartilham a mesma loja. Vazio (padrão)
 *  mantém as chaves "r:<chave>" e "b:<chave>"; preenchido grava
 *  "<prefixo>|r:<chave>" e "<prefixo>|b:<chave>". Como o prefixo não pode ter
 *  ':', o primeiro ':' da chave gravada fica na posição 1 (sem prefixo) ou logo
 *  depois de "<prefixo>|r" (com prefixo): prefixos distintos nunca geram a
 *  mesma chave, qualquer que seja o texto de `chave`. */
function espacoDe(prefixo) {
  if (typeof prefixo !== 'string' || prefixo.includes(':')) throw new TypeError('prefixo precisa ser texto sem ":"');
  return prefixo ? `${prefixo}|` : '';
}
export class Limitador {
  constructor({ janelaMs = 60000, maxReq = 100, maxFalhas = 10, bloqueioMs = 900000, loja = new MemoriaTTL(), agora = () => Date.now(), prefixo = '', maxTamanhoChave = 512 } = {}) {
    for (const [nome, valor] of Object.entries({ janelaMs, maxReq, maxFalhas, bloqueioMs, maxTamanhoChave })) {
      if (!Number.isSafeInteger(valor) || valor < 1) throw new TypeError(`${nome} precisa ser inteiro positivo`);
    }
    if (typeof agora !== 'function' || typeof loja.obter !== 'function' || typeof loja.definir !== 'function') throw new TypeError('loja/relógio inválidos');
    const espaco = espacoDe(prefixo);
    Object.assign(this, { janelaMs, maxReq, maxFalhas, bloqueioMs, loja, agora, prefixo, maxTamanhoChave, _espaco: espaco });
  }
  _cortar(chave) { return cortarChave(chave, this.maxTamanhoChave); }
  _kr(chave) { return `${this._espaco}r:${this._cortar(chave)}`; }
  _kb(chave) { return `${this._espaco}b:${this._cortar(chave)}`; }
  _reg(chave) { return sincrono(this.loja.obter(this._kr(chave), this.agora())) || { reqs: 0, falhas: 0, exp: this.agora() + this.janelaMs }; }
  _salvar(chave, reg) { sincrono(this.loja.definir(this._kr(chave), reg, Math.max(1, reg.exp - this.agora()), this.agora())); }

  /** Chamar a cada requisição. Devolve { permitido, motivo, restante, retryMs }. */
  checar(chave) {
    const t = this.agora();
    const bloqExp = sincrono(this.loja.obter(this._kb(chave), t));
    if (bloqExp) return { permitido: false, motivo: 'bloqueado', restante: 0, retryMs: bloqExp - t };
    const reg = this._reg(chave);
    reg.reqs += 1;
    this._salvar(chave, reg);
    if (reg.reqs > this.maxReq) { this._bloquear(chave); return { permitido: false, motivo: 'taxa', restante: 0, retryMs: this.bloqueioMs }; }
    return { permitido: true, motivo: '', restante: Math.max(0, this.maxReq - reg.reqs), retryMs: 0 };
  }

  /** Chamar quando a resposta foi uma falha suspeita (401/403/404/429). */
  registrarFalha(chave) {
    const reg = this._reg(chave);
    reg.falhas += 1;
    this._salvar(chave, reg);
    if (reg.falhas > this.maxFalhas) { this._bloquear(chave); return true; }
    return false;
  }
  _bloquear(chave) { sincrono(this.loja.definir(this._kb(chave), this.agora() + this.bloqueioMs, this.bloqueioMs, this.agora())); }
  estaBloqueada(chave) { return !!sincrono(this.loja.obter(this._kb(chave), this.agora())); }
}

/**
 * Detector de alvos distintos por origem (password spraying, enumeração de
 * contas). O limite por chave não vê uma origem que tenta UMA vez em cada uma de
 * muitas contas; este detector conta quantos alvos diferentes a mesma origem
 * tocou na janela e avisa quando chega ao `teto`.
 *
 * `registrar(origem, alvo)` devolve `{ distintos, alerta }`; `alerta` é true só
 * na chamada que atinge o teto, uma vez por janela. Guarde o alvo já
 * normalizado (ex.: e-mail em minúsculas) e nunca passe senha como alvo.
 * Origem e alvo precisam ser texto não vazio (TypeError, senão): uma origem
 * ausente não pode virar um balde único "undefined" para todo mundo.
 * Memória limitada: no máximo `maxOrigens` origens e `teto` alvos por origem.
 * O Map fica em ordem de abertura da janela (janela fixa e relógio crescente),
 * então as expiradas saem pela frente e, cheio, sai a mais antiga: custo
 * amortizado constante por chamada, sem varrer o Map inteiro.
 */
export class DetectorDistintos {
  constructor({ janelaMs = 600000, teto = 20, maxOrigens = 10000, maxTamanhoChave = 512, agora = () => Date.now() } = {}) {
    for (const [nome, valor] of Object.entries({ janelaMs, teto, maxOrigens, maxTamanhoChave })) {
      if (!Number.isSafeInteger(valor) || valor < 1) throw new TypeError(`${nome} precisa ser inteiro positivo`);
    }
    if (typeof agora !== 'function') throw new TypeError('relógio inválido');
    Object.assign(this, { janelaMs, teto, maxOrigens, maxTamanhoChave, agora });
    this.m = new Map();
  }
  _texto(valor, nome) {
    if (typeof valor !== 'string' || valor === '') throw new TypeError(`${nome} precisa ser texto não vazio`);
    return cortarChave(valor, this.maxTamanhoChave);
  }
  _abrir(origem, t) {
    for (const [k, e] of this.m) { if (e.exp > t) break; this.m.delete(k); }
    const atual = this.m.get(origem);
    if (atual && atual.exp > t) return atual;
    if (atual) this.m.delete(origem); // relógio que voltou no tempo
    if (this.m.size >= this.maxOrigens) this.m.delete(this.m.keys().next().value);
    const novo = { alvos: new Set(), alertou: false, exp: t + this.janelaMs };
    this.m.set(origem, novo);
    return novo;
  }
  /** Chamar a cada tentativa da origem contra um alvo (conta, usuário, recurso). */
  registrar(origem, alvo) {
    const t = this.agora();
    const chaveOrigem = this._texto(origem, 'origem');
    const chaveAlvo = this._texto(alvo, 'alvo');
    const reg = this._abrir(chaveOrigem, t);
    if (reg.alvos.size < this.teto) reg.alvos.add(chaveAlvo);
    const distintos = reg.alvos.size;
    const alerta = !reg.alertou && distintos >= this.teto;
    if (alerta) reg.alertou = true;
    return { distintos, alerta };
  }
  /** Quantos alvos distintos a origem tocou na janela atual (até o teto). */
  distintos(origem) {
    const reg = this.m.get(this._texto(origem, 'origem'));
    return reg && reg.exp > this.agora() ? reg.alvos.size : 0;
  }
  /** Esquece a origem (ex.: depois de um login legítimo, se fizer sentido). */
  apagar(origem) { this.m.delete(this._texto(origem, 'origem')); }
}

// req.ip é calculado pelo Express conforme trust proxy; nunca ler XFF bruto.
const ipDe = (req) => String(req.ip || req.socket?.remoteAddress || 'desconhecido').trim();
const FALHAS = new Set([401, 403, 404, 429]);

/**
 * Middleware. Opções do Limitador (inclusive `prefixo`) + `chave(req)`,
 * `aoBloquear(req, info)` e `aoErro(erro)`. Vários escudo() sobre a MESMA loja
 * (ex.: um geral e um de login) precisam, cada um, de um `prefixo` próprio.
 */
export function escudo(opcoes = {}) {
  const { chave = ipDe, aoBloquear, aoErro, ...resto } = opcoes;
  if (typeof chave !== 'function' || [aoBloquear, aoErro].some((f) => f != null && typeof f !== 'function')) throw new TypeError('callbacks inválidos');
  const informarErro = (erro) => {
    try {
      const resultado = aoErro?.(erro);
      if (resultado && typeof resultado.then === 'function') Promise.resolve(resultado).catch(() => {});
    } catch { /* observador não derruba a proteção */ }
  };
  const lim = new Limitador(resto);
  return function escudoMiddleware(req, res, next) {
    let r, k;
    try { k = sincrono(chave(req)); r = lim.checar(k); }
    catch (erro) {
      informarErro(erro);
      res.statusCode = 503;
      return res.end ? res.end('Service Unavailable') : next(erro);
    }
    res.setHeader && res.setHeader('X-RateLimit-Remaining', String(r.restante));
    if (!r.permitido) {
      try {
        const resultado = aoBloquear?.(req, r);
        if (resultado && typeof resultado.then === 'function') Promise.resolve(resultado).catch(informarErro);
      } catch (erro) { informarErro(erro); }
      res.setHeader && res.setHeader('Retry-After', String(Math.ceil(r.retryMs / 1000)));
      res.statusCode = 429;
      return res.end ? res.end('Too Many Requests') : next(new Error('rate-limited'));
    }
    res.on && res.on('finish', () => {
      if (!FALHAS.has(res.statusCode)) return;
      try { lim.registrarFalha(k); } catch (erro) { informarErro(erro); }
    });
    next();
  };
}

export default escudo;
