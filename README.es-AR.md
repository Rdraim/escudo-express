<p align="right">
  <a href="README.md"><img src="assets/support/flag-pt-br.svg" width="36" height="24" alt="Português brasileiro" title="Português brasileiro"></a>
  <a href="README.en-US.md"><img src="assets/support/flag-en-us.svg" width="36" height="24" alt="English (United States)" title="English (United States)"></a>
  <a href="README.es-AR.md"><img src="assets/support/flag-es-ar.svg" width="36" height="24" alt="Español (Argentina)" title="Español (Argentina)"></a>
</p>

# escudo-express

<!-- public-badges:start -->
[![license](assets/support/badge-license.svg)](LICENSE) [![CI](assets/support/badge-ci.svg)](https://github.com/Rdraim/escudo-express/actions) [![release](assets/support/badge-release.svg)](https://github.com/Rdraim/escudo-express/releases) [![Git](assets/support/badge-git.svg)](https://github.com/Rdraim/escudo-express/commits/main)
<!-- public-badges:end -->

Limitador de solicitudes por ventana fija y contador de respuestas fallidas para un único proceso de Node.js.

## Empezá acá

Necesitás Git y Node.js 22+ para las pruebas. Sin dependencias de ejecución. Descargá este repositorio; no instales un paquete homónimo sin verificar del registro npm.

```sh
git clone https://github.com/Rdraim/escudo-express.git
cd escudo-express
npm test
node tools/check-public-content.mjs
```

Las importaciones del ejemplo funcionan desde la raíz del repositorio clonado. Para usar el módulo en otro proyecto, fijá una revisión Git (tag v1.4.0) o copiá el módulo conservando la licencia MIT. Esta documentación no afirma que exista una publicación en el registro npm.

```js
import { Limitador, escudo } from './src/index.js';
const limiter = new Limitador({ maxReq: 5, janelaMs: 1000 });
console.log(limiter.checar('clave-sintetica'));
// app.use(escudo({ maxReq: 100, janelaMs: 60_000 }));
```

## API

`Limitador({ janelaMs, maxReq, maxFalhas, bloqueioMs, loja, agora, prefixo, maxTamanhoChave })`; `checar`, `registrarFalha`, `estaBloqueada`; `MemoriaTTL({ maxEntradas })`; `escudo({ chave, aoBloquear, aoErro, ...opcoes })`; `DetectorDistintos({ janelaMs, teto, maxOrigens, maxTamanhoChave, agora })` con `registrar`, `distintos`, `apagar`.

Los nombres públicos de funciones y opciones se mantienen en portugués por compatibilidad.

| Opción | Predeterminado | Uso |
|---|---|---|
| `janelaMs` | `60000` | Duración de la ventana fija, en ms. |
| `maxReq` | `100` | Solicitudes permitidas por clave en la ventana. |
| `maxFalhas` | `10` | Fallos 401/403/404/429 tolerados en la ventana. |
| `bloqueioMs` | `900000` | Duración del bloqueo, en ms. |
| `loja` | nueva `MemoriaTTL()` | Almacén síncrono `{ obter, definir }`. |
| `prefixo` | `''` | Separa instancias que comparten el mismo almacén (`loja`). Texto sin `:`. |
| `maxTamanhoChave` | `512` | Tope del largo de la clave; por encima, guarda el comienzo más un resumen SHA-256. |
| `agora` | `Date.now` | Reloj inyectable (pruebas). |
| `chave(req)` | `req.ip` | Solo en `escudo()`: identidad del origen. |
| `aoBloquear(req, info)`, `aoErro(error)` | — | Solo en `escudo()`: observadores opcionales. |

## Almacén compartido entre instancias

Por defecto, cada `escudo()` o `Limitador` crea su propio almacén en memoria y queda aislado. Si pasás el MISMO almacén (`loja`) a más de una instancia (por ejemplo, un límite general y otro más estricto solo para el login), dale a cada una su propio `prefixo`. Sin prefijo, las instancias suman sus conteos y comparten los bloqueos: el límite estricto llega ya agotado por el tráfico general, y el bloqueo de una también vale para la otra.

```js
import { escudo, MemoriaTTL } from './src/index.js';

const loja = new MemoriaTTL({ maxEntradas: 20_000 });
app.use(escudo({ loja, prefixo: 'general', maxReq: 600 }));
app.post('/login', escudo({ loja, prefixo: 'login', maxReq: 10, maxFalhas: 5 }), ingresar);
```

El valor predeterminado `''` graba las claves `r:<clave>` y `b:<clave>` igual que en las versiones anteriores. Con prefijo pasan a ser `<prefijo>|r:<clave>` y `<prefijo>|b:<clave>`; como el prefijo no admite `:`, dos prefijos distintos nunca generan la misma clave. La capacidad `maxEntradas` de un almacén compartido se reparte entre todas las instancias.

## Destinos distintos (password spraying)

El límite por clave cuenta intentos de la MISMA clave. Quien prueba una contraseña común en muchas cuentas, una vez en cada una, no supera ningún límite por cuenta. `DetectorDistintos` cuenta cuántos destinos diferentes tocó el mismo origen en la ventana y avisa al llegar al `teto`:

```js
import { escudo, DetectorDistintos } from './src/index.js';

const spraying = new DetectorDistintos({ teto: 20, janelaMs: 10 * 60_000 });
app.post('/login', escudo({ prefixo: 'login', maxReq: 10, maxFalhas: 5 }), async (req, res) => {
  const cuenta = String(req.body?.email ?? '').trim().toLowerCase();
  if (await autenticar(cuenta, req.body?.senha)) return entrar(req, res);
  // Solo el intento fallido: muchas personas detrás del mismo NAT entrando a sus propias cuentas no deben generar alerta.
  const { alerta } = spraying.registrar(req.ip, cuenta || '-');
  if (alerta) console.warn('posible spraying', req.ip);
  res.status(401).end();
});
```

`registrar(origen, destino)` devuelve `{ distintos, alerta }`; `alerta` es `true` solo en la llamada que llega al tope, una vez por ventana. La respuesta (bloquear, pedir segundo factor, avisar al equipo) la elegís vos. Registrá solo los intentos fallidos, pasá el destino ya normalizado y nunca pases una contraseña como destino. Origen y destino tienen que ser texto no vacío; si no, se genera `TypeError`. Valores por defecto: `janelaMs` 600000, `teto` 20, `maxOrigens` 10000.

Memoria: hasta `maxOrigens` orígenes con hasta `teto` destinos cada uno. Lleno, salen primero las ventanas vencidas y después el origen más antiguo, con costo constante por llamada. El peor caso con los valores por defecto son 200 000 destinos de hasta 556 caracteres, unos 200 MB; para e-mails, `maxTamanhoChave: 254` y un `maxOrigens` del tamaño de tu tráfico bajan ese tope.

Límite: la detección es por origen. Quien cambia de origen en cada intento (muchas IP, un rango IPv6, una botnet) no acumula destinos en un solo origen. Combinalo con un límite por cuenta y un segundo factor.

## Tope del largo de la clave

`maxTamanhoChave` (por defecto 512) limita el largo de la clave guardada en el almacén, para que un identificador enorme enviado por el cliente (por ejemplo, un e-mail de login de varios megabytes pasado por `chave(req)`) no ocupe memoria proporcional. Por encima del tope, la clave pasa a ser los primeros `maxTamanhoChave` caracteres, `#` y el resumen SHA-256 del texto entero (base64url, 43 caracteres). Las claves largas distintas siguen separadas: nadie suma intentos en la clave de otra persona mandando el mismo comienzo. Las claves de hasta 512 caracteres se guardan exactamente como antes.

## Comportamiento y límites

Bloquea al SUPERAR `maxReq` o `maxFalhas` (intento N+1); las solicitudes no extienden la ventana. Las respuestas 401/403/404/429 son señales, no prueba de un ataque. Usa `req.ip` calculada por Express o la dirección del socket, sin leer directamente `X-Forwarded-For`. Configurá los proxies de confianza según tu topología. La memoria síncrona admite hasta 10000 entradas y genera un error al agotarse, sin eliminar bloqueos activos. El middleware responde 503 si falla la comprobación e informa mediante `aoErro(error)` opcional; también captura errores tardíos del contador de respuestas. Supervisá la capacidad. No incluye adaptador Redis, atomicidad distribuida ni protección entre procesos. No admite almacenes basados en Promises. Reiniciar borra los límites.

## Seguridad y compatibilidad

Sin confianza directa en cabeceras de proxy, con ventanas fijas y memoria limitada.

## Uso práctico — 1.4.0

Tope del largo de la clave con resumen SHA-256 y `DetectorDistintos` para spraying, los dos sin dependencias externas y con reloj inyectable. El ejemplo ejecutable muestra el detector: `node examples/uso.mjs`.

## Uso práctico — 1.2.0

Si un almacén devuelve una Promise, se rechaza y el middleware responde 503. Los fallos de los observadores no omiten bloqueos ni interrumpen el evento de finalización. El almacén de memoria sigue siendo de una sola instancia.

Ejemplo ejecutable con datos sintéticos: `node examples/uso.mjs`.

## Mantenimiento

Estos módulos independientes se inspiran en problemas resueltos en Nexus, proyecto de Rodrigo Rodrigues. No incluyen bases privadas, configuración de despliegue, logs, credenciales ni registros de usuarios. El mantenimiento coordinado consiste en revisar cambios relacionados en el mismo ciclo; no copia automáticamente archivos privados.

[Cómo contribuir](CONTRIBUTING.es-AR.md) · [Seguridad](SECURITY.es-AR.md)

MIT © Rodrigo Rodrigues

Referencia oficial: https://expressjs.com/en/guide/behind-proxies/

---

<p align="center">
  <img src="assets/support/banner-es-ar.svg" width="960" alt="Código abierto. Un café suma. Apoyá el trabajo de Rodrigo Rodrigues.">
</p>

## ☕ Invitame un café

¿Este proyecto te ayudó a resolver un problema, aprender algo nuevo o dar tus primeros pasos en desarrollo? Si querés apoyar mi trabajo, un café es una linda forma de agradecer.

Soy **Rodrigo Rodrigues**, creador de **Nexus** y de estos proyectos de código abierto. Tu aporte me ayuda a dedicar tiempo a mejorar el código, escribir ejemplos más claros y seguir compartiendo lo que aprendo.

**Aportá el monto que tenga sentido para vos. El apoyo es totalmente voluntario; el proyecto sigue siendo gratuito bajo la licencia MIT.**

[Apoyá con Pix](#apoyá-con-pix) · [Dejá un comentario](https://github.com/Rdraim/escudo-express/issues/new?title=Comentario%3A%20este%20proyecto%20me%20ayud%C3%B3)

### Apoyá con Pix

En la app de tu banco, escaneá el QR o copiá la clave Pix de abajo. Elegí el monto y revisá los datos del destinatario antes de confirmar.

<p align="center">
  <img src="assets/support/pix-qr.png" width="260" alt="QR Pix original proporcionado por Rodrigo Rodrigues; también podés usar la clave de texto de abajo.">
</p>

**Clave Pix**

```text
8875a24e-44d1-4c91-b6bb-62c9f0070955
```

Pix es el sistema de pagos de Brasil. Si tu banco no lo admite, también podés ayudar compartiendo el proyecto, reportando un problema, mejorando la documentación o dejando un comentario.

### Tu comentario también suma

[Contame cómo te ayudó el proyecto](https://github.com/Rdraim/escudo-express/issues/new?title=Comentario%3A%20este%20proyecto%20me%20ayud%C3%B3). Me gustaría saber qué creaste, qué aprendiste y qué podría ser más claro para quienes recién empiezan.

Los comentarios son bienvenidos con o sin donación. Cuidá tu privacidad: no publiques comprobantes de pago, datos personales, credenciales ni información privada de usuarios en las Issues.

**Gracias por apoyar mi trabajo y ayudarme a seguir creando y compartiendo. ❤️**
