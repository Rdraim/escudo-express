<p align="right">
  <a href="CHANGELOG.md"><img src="assets/support/flag-pt-br.svg" width="36" height="24" alt="Português brasileiro" title="Português brasileiro"></a>
  <a href="CHANGELOG.en-US.md"><img src="assets/support/flag-en-us.svg" width="36" height="24" alt="English (United States)" title="English (United States)"></a>
  <a href="CHANGELOG.es-AR.md"><img src="assets/support/flag-es-ar.svg" width="36" height="24" alt="Español (Argentina)" title="Español (Argentina)"></a>
</p>

# 1.4.0 — 2026-12-02

New `maxTamanhoChave` option (default 512) in `Limitador` and `escudo()`: above the cap, the key written to the store becomes its start plus the SHA-256 digest of the whole text. A huge client-supplied identifier does not take proportional memory, and different long keys stay separate. Keys up to 512 characters are written exactly as before. New `DetectorDistintos`, separate from the middleware: `registrar(source, target)` counts how many distinct targets the same source touched in the window and returns `alerta: true` once per window when it reaches `teto`, for the password spraying the per-key limit cannot see. Source and target must be non-empty strings. Memory is bounded in sources and in targets per source, with constant-cost eviction. Invalid values throw `TypeError`. No change to the synchronous store interface.

# 1.3.0 — 2026-11-18

New `prefixo` option on `Limitador` and `escudo()` for instances that share the same store. Without it, a general limit and a tighter one (for example, login) mounted on the same store added up their counts and shared their blocks, so the tighter one arrived already exhausted. With a prefix, keys become `<prefix>|r:<key>` and `<prefix>|b:<key>`; the prefix rejects `:` and an invalid prefix throws `TypeError`. The `''` default keeps the `r:<key>` and `b:<key>` keys and the 1.2.x behavior. When sharing a store between instances, give each one its own prefix. No new persistence and no change to the synchronous store interface.

# 1.2.0 — 2026-10-07

## 1.2.2 — 2026-10-07

Express consumers must resolve proxy-addr >=2.0.8 within their compatible range; this release fixes GHSA-jqcg-44mw-7w3h. Configure trust proxy for the actual topology and restrict direct connections when trusting a hop count. Never use unvalidated X-Forwarded-For as the rate-limit identity. This core installs neither Express nor proxy-addr.

## 1.2.1 — 2026-10-07

Rdraim identity, visual presentation, compatibility review and more efficient history guard. Runtime API preserved.

A store returning a Promise is rejected and the middleware responds with 503. Observer failures do not bypass blocking or crash the completion event. The memory store remains single-instance.

# 1.1.0 — 2026-10-07

No raw proxy-header trust, fixed windows and bounded memory.

PT-BR/EN-US documentation, optional support with no payment channel, and publication checks.
