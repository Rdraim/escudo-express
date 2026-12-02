<p align="right">
  <a href="COMPATIBILITY.md"><img src="assets/support/flag-pt-br.svg" width="36" height="24" alt="Português brasileiro" title="Português brasileiro"></a>
  <a href="COMPATIBILITY.en-US.md"><img src="assets/support/flag-en-us.svg" width="36" height="24" alt="English (United States)" title="English (United States)"></a>
  <a href="COMPATIBILITY.es-AR.md"><img src="assets/support/flag-es-ar.svg" width="36" height="24" alt="Español (Argentina)" title="Español (Argentina)"></a>
</p>

# Compatibility

No runtime dependencies in the core. CI targets Node.js 22 and 24. Install from Git; this project is not published on npm. Review Releases and pin a tag/commit for integration. Dependency updates require license, engine and consumer test review. A CI badge is not a security certification.

Review: 2026-10-07. ESM · MIT · Node.js >=22.

[Node.js releases](https://nodejs.org/en/about/previous-releases) · [GitHub Releases](https://github.com/Rdraim/escudo-express/releases)

Optional packages belong in adapters, not mandatory core dependencies. Verify the pinned version, license and support before integration.

[README](README.en-US.md)

| Package | Release (2026-10-07) | Node engines | License |
|---|---|---|---|
| [express](https://www.npmjs.com/package/express/v/5.2.1) | 5.2.1 | >= 18 | MIT |

Versions queried from the official npm registry; no declared engine does not guarantee compatibility. Optional adapters were not installed or validated against real services. The core is tested separately.

Express consumers must resolve proxy-addr >=2.0.8 within their compatible range; this release fixes GHSA-jqcg-44mw-7w3h. Configure trust proxy for the actual topology and restrict direct connections when trusting a hop count. Never use unvalidated X-Forwarded-For as the rate-limit identity. This core installs neither Express nor proxy-addr.

[proxy-addr 2.0.8](https://github.com/jshttp/proxy-addr/releases/tag/v2.0.8)

## Per-instance prefix (1.3.0, 2026-11-18)

New, optional option. The `''` default writes the same `r:<key>` and `b:<key>` keys as 1.2.x, with no migration: custom stores holding older data remain valid. When you adopt `prefixo` on a store already in use, that instance stops reading the counts and blocks written without a prefix, which then expire by TTL. A prefix that is not text or that contains `:` is rejected with `TypeError` at construction. Instances that share the same store each need their own prefix.

## Key cap and distinct targets (1.4.0, 2026-12-02)

`maxTamanhoChave` defaults to 512. Keys up to 512 characters are written as in 1.3.x, with no migration; a longer key is now written as its start plus a SHA-256 digest, and the old count under the full key expires by TTL. The digest uses Node's built-in `node:crypto`. `DetectorDistintos` is new and optional, keeps state only in process memory and does not use the store.

## Conditional indicators

README badges use local SVGs generated from the official GitHub API. Stars
and Forks appear independently only above zero. Missing releases and pending
or failed CI produce no badge; full results remain in Actions. badges.yml
refreshes after CI, a release, star/fork and every six hours, or manually.
An open page does not change instantly: reload after the automatic commit.
GitHub may delay schedules or disable them after inactivity; check Actions.
Transient API errors stop the update and preserve the last valid block.
The temporary token publishes only README blocks and SVGs, never private data.
