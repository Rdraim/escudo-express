<p align="right">
  <a href="README.md"><img src="assets/support/flag-pt-br.svg" width="36" height="24" alt="Português brasileiro" title="Português brasileiro"></a>
  <a href="README.en-US.md"><img src="assets/support/flag-en-us.svg" width="36" height="24" alt="English (United States)" title="English (United States)"></a>
  <a href="README.es-AR.md"><img src="assets/support/flag-es-ar.svg" width="36" height="24" alt="Español (Argentina)" title="Español (Argentina)"></a>
</p>

# escudo-express

<!-- public-badges:start -->
[![license](assets/support/badge-license.svg)](LICENSE) [![CI](assets/support/badge-ci.svg)](https://github.com/Rdraim/escudo-express/actions) [![release](assets/support/badge-release.svg)](https://github.com/Rdraim/escudo-express/releases) [![Git](assets/support/badge-git.svg)](https://github.com/Rdraim/escudo-express/commits/main)
<!-- public-badges:end -->

A fixed-window rate limiter and response-failure counter for a single Node.js process.

## Start here

Requires Git and Node.js 22+ for tests. No runtime dependencies. Download the actual repository rather than an unverified same-name npm package.

```sh
git clone https://github.com/Rdraim/escudo-express.git
cd escudo-express
npm test
node tools/check-public-content.mjs
```

These imports work from the cloned repository root. To use the module in another project, install a pinned Git tag (v1.4.0) or copy the module while retaining the MIT license. This documentation does not claim an npm registry release.

```js
import { Limitador, escudo } from './src/index.js';
const limiter = new Limitador({ maxReq: 5, janelaMs: 1000 });
console.log(limiter.checar('synthetic-key'));
// app.use(escudo({ maxReq: 100, janelaMs: 60_000 }));
```

## API

`Limitador({ janelaMs, maxReq, maxFalhas, bloqueioMs, loja, agora, prefixo, maxTamanhoChave })`; `checar`, `registrarFalha`, `estaBloqueada`; `MemoriaTTL({ maxEntradas })`; `escudo({ chave, aoBloquear, aoErro, ...opcoes })`; `DetectorDistintos({ janelaMs, teto, maxOrigens, maxTamanhoChave, agora })` with `registrar`, `distintos`, `apagar`.

Public function and option names remain in Portuguese for compatibility.

| Option | Default | Purpose |
|---|---|---|
| `janelaMs` | `60000` | Fixed window length, in ms. |
| `maxReq` | `100` | Requests allowed per key in the window. |
| `maxFalhas` | `10` | 401/403/404/429 failures tolerated in the window. |
| `bloqueioMs` | `900000` | Block duration, in ms. |
| `loja` | new `MemoriaTTL()` | Synchronous `{ obter, definir }` store. |
| `prefixo` | `''` | Separates instances that share the same `loja`. Text without `:`. |
| `maxTamanhoChave` | `512` | Key length cap; above it, the start plus a SHA-256 digest is stored. |
| `agora` | `Date.now` | Injectable clock (tests). |
| `chave(req)` | `req.ip` | `escudo()` only: source identity. |
| `aoBloquear(req, info)`, `aoErro(error)` | — | `escudo()` only: optional observers. |

## Sharing a store between instances

By default every `escudo()` or `Limitador` creates its own memory store and stays isolated. If you pass the SAME store (`loja`) to more than one instance (for example, a general limit and a tighter one just for login), give each one its own `prefixo`. Without a prefix, the instances add up their counts and share their blocks: the tight limit arrives already exhausted by general traffic, and a block from one also applies to the other.

```js
import { escudo, MemoriaTTL } from './src/index.js';

const loja = new MemoriaTTL({ maxEntradas: 20_000 });
app.use(escudo({ loja, prefixo: 'general', maxReq: 600 }));
app.post('/login', escudo({ loja, prefixo: 'login', maxReq: 10, maxFalhas: 5 }), signIn);
```

The `''` default writes the keys `r:<key>` and `b:<key>` exactly as earlier releases did. With a prefix they become `<prefix>|r:<key>` and `<prefix>|b:<key>`; because the prefix rejects `:`, two different prefixes never produce the same key. The `maxEntradas` capacity of a shared store is split among all instances.

## Distinct targets (password spraying)

The per-key limit counts attempts from the SAME key. Someone who tries one common password against many accounts, once each, never exceeds a per-account limit. `DetectorDistintos` counts how many different targets the same source touched in the window and warns when it reaches `teto`:

```js
import { escudo, DetectorDistintos } from './src/index.js';

const spraying = new DetectorDistintos({ teto: 20, janelaMs: 10 * 60_000 });
app.post('/login', escudo({ prefixo: 'login', maxReq: 10, maxFalhas: 5 }), async (req, res) => {
  const account = String(req.body?.email ?? '').trim().toLowerCase();
  if (await autenticar(account, req.body?.senha)) return entrar(req, res);
  // Failed attempts only: many people behind the same NAT signing in to their own accounts must not raise an alert.
  const { alerta } = spraying.registrar(req.ip, account || '-');
  if (alerta) console.warn('possible spraying', req.ip);
  res.status(401).end();
});
```

`registrar(source, target)` returns `{ distintos, alerta }`; `alerta` is `true` only on the call that reaches the cap, once per window. The response (block, require a second factor, notify the team) is yours to choose. Register failed attempts only, pass the target already normalized and never pass a password as the target. Source and target must be non-empty strings; anything else throws `TypeError`. Defaults: `janelaMs` 600000, `teto` 20, `maxOrigens` 10000.

Memory: up to `maxOrigens` sources with up to `teto` targets each. When full, expired windows go first and then the oldest source, at constant cost per call. The worst case with the defaults is 200,000 targets of up to 556 characters, around 200 MB; for e-mails, `maxTamanhoChave: 254` and a `maxOrigens` sized to your traffic lower that ceiling.

Limit: detection is per source. Someone who changes source on every attempt (many IPs, an IPv6 range, a botnet) never piles targets onto one source. Combine it with a per-account limit and a second factor.

## Key length cap

`maxTamanhoChave` (default 512) limits the length of the key written to the store, so a huge client-supplied identifier (for example a multi-megabyte login e-mail passed through `chave(req)`) does not take proportional memory. Above the cap, the key becomes the first `maxTamanhoChave` characters, `#` and the SHA-256 digest of the whole text (base64url, 43 characters). Different long keys stay separate: nobody can add attempts to someone else's key by sending the same prefix. Keys up to 512 characters are written exactly as before.

## Behavior and limits

Blocks when `maxReq` or `maxFalhas` is EXCEEDED (attempt N+1); requests do not extend the window. 401/403/404/429 responses are signals, not proof of an attack. Defaults to Express-computed `req.ip` or socket address; never reads raw `X-Forwarded-For`. Configure trusted proxies for your actual topology. The synchronous memory store holds up to 10000 entries and throws on exhaustion without evicting active blocks. The middleware responds with 503 for check failures and reports through optional `aoErro(error)`; late response-counter errors are caught. Monitor capacity. No Redis adapter, distributed atomicity or cross-process protection is provided; Promise-based stores are unsupported. Restarting clears limits.

## Maintenance

These standalone modules are inspired by work on Nexus, Rodrigo Rodrigues's independent project. They contain no private database, deployment configuration, logs, credentials or user records. Coordinated maintenance means reviewing related changes in the same release cycle, not automatically copying private source files.

## Security and compatibility

No raw proxy-header trust, fixed windows and bounded memory.

[Contributing](CONTRIBUTING.en-US.md) · [Security](SECURITY.en-US.md)

MIT © Rodrigo Rodrigues

Official reference: https://expressjs.com/en/guide/behind-proxies/


## Practical use — 1.4.0

Key length cap with a SHA-256 digest and `DetectorDistintos` for spraying, both without external dependencies and with an injectable clock. The runnable example shows the detector: `node examples/uso.mjs`.

## Practical use — 1.2.0

A store returning a Promise is rejected and the middleware responds with 503. Observer failures do not bypass blocking or crash the completion event. The memory store remains single-instance.

Runnable example with synthetic data: `node examples/uso.mjs`.

---

<p align="center">
  <img src="assets/support/banner-en-us.svg" width="960" alt="Open source. A coffee makes a difference. Support Rodrigo Rodrigues’s work.">
</p>

## ☕ Buy me a coffee

Did this project help you solve a problem, learn something new, or take your first steps in development? If you feel like supporting my work, a coffee is a kind way to say thank you.

I’m **Rodrigo Rodrigues**, creator of **Nexus** and these open source projects. Your support helps me set aside time to improve the code, write clearer examples, and keep sharing what I learn.

**Give any amount that feels right to you. Supporting is completely optional — the project remains free under the MIT license.**

<p>
  <a href="#support-via-pix"><img src="assets/support/pix-en-us.svg" width="190" height="44" alt="Support via Pix"></a>
  <a href="https://github.com/Rdraim/escudo-express/issues/new?title=Feedback%3A%20this%20project%20helped%20me"><img src="assets/support/comment-en-us.svg" width="210" height="44" alt="Leave a comment"></a>
</p>

### Support via Pix

In your banking app, scan the QR code or copy the Pix key below. Choose your amount and check the recipient details before confirming.

<p align="center">
  <img src="assets/support/pix-qr.png" width="260" alt="Original Pix QR code supplied by Rodrigo Rodrigues; the text key below is an alternative.">
</p>

**Pix key**

```text
8875a24e-44d1-4c91-b6bb-62c9f0070955
```

Pix is Brazil’s payment system. If your bank does not support it, you can still help by sharing the project, reporting a bug, improving the documentation, or leaving feedback.

### Your feedback matters, too

[Tell me how the project helped you](https://github.com/Rdraim/escudo-express/issues/new?title=Feedback%3A%20this%20project%20helped%20me). I’d love to hear what you built, what you learned, and what could be clearer for someone just starting out.

A comment is welcome with or without a donation. Please keep payment receipts, personal details, credentials and private user data out of public Issues.

---

**Thank you for supporting my work and helping me keep building and sharing. ❤️**
