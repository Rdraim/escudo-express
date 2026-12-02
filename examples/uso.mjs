// Exemplo sintético / Synthetic example. No production access.
import { Limitador, DetectorDistintos } from '../src/index.js';
const lim = new Limitador({ maxReq: 1 });
console.log(lim.checar('example'));
console.log(lim.checar('example'));

// Tentativas de login que falharam, uma em cada conta / Failed sign-ins, one per account.
const spraying = new DetectorDistintos({ teto: 3 });
for (const alvo of ['ana@example.test', 'bia@example.test', 'caio@example.test']) {
  console.log(spraying.registrar('203.0.113.7', alvo));
}
