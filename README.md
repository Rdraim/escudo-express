<p align="right">
  <a href="README.md"><img src="assets/support/flag-pt-br.svg" width="36" height="24" alt="Português brasileiro" title="Português brasileiro"></a>
  <a href="README.en-US.md"><img src="assets/support/flag-en-us.svg" width="36" height="24" alt="English (United States)" title="English (United States)"></a>
  <a href="README.es-AR.md"><img src="assets/support/flag-es-ar.svg" width="36" height="24" alt="Español (Argentina)" title="Español (Argentina)"></a>
</p>

# escudo-express

<!-- public-badges:start -->
[![license](assets/support/badge-license.svg)](LICENSE) [![CI](assets/support/badge-ci.svg)](https://github.com/Rdraim/escudo-express/actions) [![release](assets/support/badge-release.svg)](https://github.com/Rdraim/escudo-express/releases) [![Git](assets/support/badge-git.svg)](https://github.com/Rdraim/escudo-express/commits/main)
<!-- public-badges:end -->

## Segurança e compatibilidade

IP sem confiança em header bruto, janela fixa e memória limitada.

Bloqueia ao EXCEDER `maxReq` ou `maxFalhas` (a tentativa N+1); a janela não se prolonga a cada acesso. Falhas 401/403/404/429 são sinais, não prova de ataque. Por padrão usa `req.ip` calculado pelo Express ou IP do socket, nunca `X-Forwarded-For` bruto. Configure proxies confiáveis conforme sua topologia. Loja síncrona em memória, teto de 10000 entradas; esgotamento lança erro sem remover bloqueios ativos. Encaminhe erros para tratamento 503 e monitore capacidade. Não há adaptador Redis, atomicidade distribuída ou proteção entre processos; não passe Promises como loja. Reiniciar limpa limites.

Baixe pelo GitHub; não é necessário instalar um pacote homônimo do npm. Para consumir em outro projeto, use uma revisão Git fixada (tag v1.4.0) ou copie o módulo e preserve a licença. Os exemplos abaixo usam importação local após o clone. Node.js 22 ou superior para os testes.

Limite de taxa **e** detecção de abuso num só middleware para Express/Connect.
Sem dependências.

Duas defesas:

1. **Limite de taxa** — no máximo `maxReq` requisições por janela, por chave (IP
   por padrão). Passou, responde `429` com `Retry-After`.
2. **Detecção de abuso** — muitas respostas de falha (`401/403/404/429`) na janela
   indicam *brute force* ou varredura de caminhos; a chave é bloqueada por um tempo.

O núcleo (`Limitador`) é puro e determinístico (relógio injetável) — fácil de
testar e de portar. A loja é plugável (padrão em memória; a interface atual é síncrona e não aceita Redis assíncrono).

## Instalação

```bash
git clone https://github.com/Rdraim/escudo-express.git
cd escudo-express
npm test
```

## Uso

```js
import express from 'express';
import { escudo } from './src/index.js';

const app = express();
app.use(escudo({
  janelaMs: 60_000,   // janela de 1 min
  maxReq: 100,        // 100 req/min por IP
  maxFalhas: 10,      // mais de 10 falhas 4xx/min → bloqueia
  bloqueioMs: 15 * 60_000,
  aoBloquear: (req, info) => console.warn('bloqueado', req.ip, info.motivo),
}));
```

Atrás de proxy, configure apenas proxies confiáveis conforme sua topologia, ou passe sua
própria função `chave(req)` (ex.: por usuário autenticado).

## Opções

| Opção | Padrão | Uso |
|---|---|---|
| `janelaMs` | `60000` | Duração da janela fixa, em ms. |
| `maxReq` | `100` | Requisições permitidas por chave na janela. |
| `maxFalhas` | `10` | Falhas 401/403/404/429 toleradas na janela. |
| `bloqueioMs` | `900000` | Duração do bloqueio, em ms. |
| `loja` | nova `MemoriaTTL()` | Loja síncrona `{ obter, definir }`. |
| `prefixo` | `''` | Separa instâncias que compartilham a mesma `loja`. Texto sem `:`. |
| `maxTamanhoChave` | `512` | Teto do tamanho da chave; acima dele, grava o começo mais um resumo SHA-256. |
| `agora` | `Date.now` | Relógio injetável (testes). |
| `chave(req)` | `req.ip` | Só no `escudo()`: identidade da origem. |
| `aoBloquear(req, info)`, `aoErro(erro)` | — | Só no `escudo()`: observadores opcionais. |

## Loja compartilhada entre instâncias

Cada `escudo()` ou `Limitador` cria por padrão a própria loja em memória e fica isolado. Se você passar a MESMA `loja` a mais de uma instância (ex.: um limite geral e outro mais apertado só para o login), dê a cada uma um `prefixo` próprio. Sem prefixo, as instâncias somam as contagens e dividem os bloqueios: o limite apertado já chega estourado pelo tráfego do geral, e o bloqueio de uma vale também para a outra.

```js
import { escudo, MemoriaTTL } from './src/index.js';

const loja = new MemoriaTTL({ maxEntradas: 20_000 });
app.use(escudo({ loja, prefixo: 'geral', maxReq: 600 }));
app.post('/login', escudo({ loja, prefixo: 'login', maxReq: 10, maxFalhas: 5 }), entrar);
```

O padrão `''` grava as chaves `r:<chave>` e `b:<chave>` exatamente como nas versões anteriores. Com prefixo, elas viram `<prefixo>|r:<chave>` e `<prefixo>|b:<chave>`; como o prefixo não aceita `:`, dois prefixos diferentes nunca geram a mesma chave. A capacidade `maxEntradas` de uma loja compartilhada é dividida entre todas as instâncias.

## Alvos distintos (password spraying)

O limite por chave conta tentativas da MESMA chave. Quem testa uma senha comum em muitas contas, uma vez em cada, não estoura nenhum limite por conta. `DetectorDistintos` conta quantos alvos diferentes a mesma origem tocou na janela e avisa ao atingir o `teto`:

```js
import { escudo, DetectorDistintos } from './src/index.js';

const spraying = new DetectorDistintos({ teto: 20, janelaMs: 10 * 60_000 });
app.post('/login', escudo({ prefixo: 'login', maxReq: 10, maxFalhas: 5 }), async (req, res) => {
  const conta = String(req.body?.email ?? '').trim().toLowerCase();
  if (await autenticar(conta, req.body?.senha)) return entrar(req, res);
  // Só a tentativa que falhou: muitas pessoas atrás do mesmo NAT entrando nas próprias contas não viram alerta.
  const { alerta } = spraying.registrar(req.ip, conta || '-');
  if (alerta) console.warn('spraying suspeito', req.ip);
  res.status(401).end();
});
```

`registrar(origem, alvo)` devolve `{ distintos, alerta }`; `alerta` é `true` só na chamada que atinge o teto, uma vez por janela. A decisão (bloquear, exigir segundo fator, avisar a equipe) fica com você. Registre só as tentativas que falharam, passe o alvo já normalizado e nunca passe senha como alvo. Origem e alvo precisam ser texto não vazio; o contrário gera `TypeError`. Padrões: `janelaMs` 600000, `teto` 20, `maxOrigens` 10000.

Memória: até `maxOrigens` origens com até `teto` alvos cada. Cheio, saem primeiro as janelas vencidas e depois a origem mais antiga, com custo constante por chamada. No pior caso dos padrões são 200 000 alvos de até 556 caracteres, na casa de 200 MB; para e-mails, `maxTamanhoChave: 254` e um `maxOrigens` do tamanho do seu tráfego reduzem esse teto.

Limite: a detecção é por origem. Quem troca de origem a cada tentativa (muitos IPs, uma faixa IPv6, uma botnet) não acumula alvos numa origem só. Combine com limite por conta e segundo fator.

## Teto do tamanho da chave

`maxTamanhoChave` (padrão 512) limita o tamanho da chave gravada na loja, para um identificador enorme vindo do cliente (ex.: um e-mail de login com megabytes passado em `chave(req)`) não ocupar memória proporcional. Acima do teto, a chave vira os primeiros `maxTamanhoChave` caracteres, `#` e o resumo SHA-256 do texto inteiro (base64url, 43 caracteres). Chaves longas diferentes continuam separadas: ninguém soma tentativas na chave de outra pessoa mandando o mesmo começo. Chaves de até 512 caracteres gravam exatamente como antes.

## Núcleo testável

```js
import { Limitador } from './src/index.js';
const lim = new Limitador({ maxReq: 5, janelaMs: 1000 });
lim.checar('chave');          // { permitido, motivo, restante, retryMs }
lim.registrarFalha('chave');  // contabiliza falha; bloqueia ao exceder
```

> Não é um WAF. É a primeira linha contra força bruta e varredura — ajuste os
> limites ao seu tráfego e combine com autenticação forte e `headers-seguros`.

## Testes

```bash
npm test
```

## Licença

MIT © Rodrigo Rodrigues

## Manutenção e apoio

Código independente inspirado em problemas resolvidos no Nexus, projeto de Rodrigo Rodrigues. Não inclui banco, configuração privada, logs, dados de usuários ou credenciais. Evolução coordenada significa revisar mudanças relacionadas no mesmo ciclo; não há cópia automática de arquivos privados.

[Como contribuir](CONTRIBUTING.md) · [Segurança](SECURITY.md)

Referência oficial: https://expressjs.com/en/guide/behind-proxies/


## Uso prático — 1.4.0

Teto do tamanho da chave com resumo SHA-256 e `DetectorDistintos` para spraying, os dois sem dependência externa e com relógio injetável. O exemplo executável mostra o detector: `node examples/uso.mjs`.

## Uso prático — 1.2.0

Loja que retorna Promise é rejeitada e o middleware responde 503. Falhas em observadores não impedem o bloqueio nem derrubam o evento de conclusão. Loja em memória continua limitada a uma instância.

Exemplo executável com dados sintéticos: `node examples/uso.mjs`.

---

<p align="center">
  <img src="assets/support/banner-pt-br.svg" width="960" alt="Código aberto. Um café faz diferença. Apoie o trabalho de Rodrigo Rodrigues.">
</p>

## ☕ Me pague um café

Este projeto te ajudou a resolver um problema, aprender algo novo ou dar os primeiros passos no desenvolvimento? Se você sentir vontade de apoiar meu trabalho, um café é uma forma carinhosa de agradecer.

Sou **Rodrigo Rodrigues**, criador do **Nexus** e destes projetos de código aberto. Seu apoio me ajuda a dedicar tempo para melhorar o código, escrever exemplos mais claros e continuar compartilhando o que aprendo.

**Contribua com o valor que fizer sentido para você. O apoio é totalmente voluntário — o projeto continua gratuito sob a licença MIT.**

<p>
  <a href="#apoie-com-pix"><img src="assets/support/pix-pt-br.svg" width="190" height="44" alt="Apoiar com Pix"></a>
  <a href="https://github.com/Rdraim/escudo-express/issues/new?title=Coment%C3%A1rio%3A%20este%20projeto%20me%20ajudou"><img src="assets/support/comment-pt-br.svg" width="210" height="44" alt="Deixar um comentário"></a>
</p>

### Apoie com Pix

No aplicativo do seu banco, escaneie o QR Code ou copie a chave Pix abaixo. Escolha o valor e confira os dados do destinatário antes de confirmar.

<p align="center">
  <img src="assets/support/pix-qr.png" width="260" alt="QR Code Pix original fornecido por Rodrigo Rodrigues; a chave em texto abaixo é uma alternativa.">
</p>

**Chave Pix**

```text
8875a24e-44d1-4c91-b6bb-62c9f0070955
```

Você também pode apoiar compartilhando o projeto, relatando um problema, melhorando a documentação ou deixando um comentário.

### Seu comentário também faz diferença

[Conte como o projeto te ajudou](https://github.com/Rdraim/escudo-express/issues/new?title=Coment%C3%A1rio%3A%20este%20projeto%20me%20ajudou). Vou gostar de saber o que você criou, o que aprendeu e o que poderia ficar mais claro para quem está começando.

O comentário é bem-vindo com ou sem doação. Preserve sua privacidade: não publique comprovantes, dados pessoais, credenciais ou informações de usuários nas Issues.

---

**Obrigado por apoiar meu trabalho e me ajudar a continuar criando e compartilhando. ❤️**
