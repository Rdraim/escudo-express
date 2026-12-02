<p align="right">
  <a href="COMPATIBILITY.md"><img src="assets/support/flag-pt-br.svg" width="36" height="24" alt="Português brasileiro" title="Português brasileiro"></a>
  <a href="COMPATIBILITY.en-US.md"><img src="assets/support/flag-en-us.svg" width="36" height="24" alt="English (United States)" title="English (United States)"></a>
  <a href="COMPATIBILITY.es-AR.md"><img src="assets/support/flag-es-ar.svg" width="36" height="24" alt="Español (Argentina)" title="Español (Argentina)"></a>
</p>

# Compatibilidad

Núcleo sin dependencias de ejecución. CI con Node.js 22 y 24. Instalación desde Git; este proyecto no está publicado en npm. Revisá Releases y fijá una tag/commit al integrar. Actualizaciones requieren revisar licencia, engines y pruebas del consumidor. Un badge de CI no certifica seguridad.

Revisión: 2026-10-07. ESM · MIT · Node.js >=22.

[Node.js releases](https://nodejs.org/en/about/previous-releases) · [GitHub Releases](https://github.com/Rdraim/escudo-express/releases)

Los paquetes opcionales pertenecen a adaptadores, no al núcleo obligatorio. Verificá versión fijada, licencia y soporte antes de integrar.

[README](README.es-AR.md)

| Paquete | Versión (2026-10-07) | Requisito Node | Licencia |
|---|---|---|---|
| [express](https://www.npmjs.com/package/express/v/5.2.1) | 5.2.1 | >= 18 | MIT |

Versiones consultadas en el registro oficial npm; sin engines declarado no hay garantía de compatibilidad. Adaptadores opcionales no instalados ni validados con servicios reales. Núcleo probado por separado.

El consumidor Express debe resolver proxy-addr >=2.0.8 dentro de su rango compatible; corrige GHSA-jqcg-44mw-7w3h. Configurá trust proxy según la topología real y restringí conexiones directas cuando confiás en un número de saltos. Nunca uses X-Forwarded-For sin validar como identidad del limitador. El núcleo no instala Express ni proxy-addr.

[proxy-addr 2.0.8](https://github.com/jshttp/proxy-addr/releases/tag/v2.0.8)

## Prefijo por instancia (1.3.0, 2026-11-18)

Opción nueva y opcional. El valor predeterminado `''` graba las mismas claves `r:<clave>` y `b:<clave>` de la 1.2.x, sin migración: los almacenes propios con datos anteriores siguen siendo válidos. Al adoptar `prefixo` en un almacén ya en uso, esa instancia deja de leer los conteos y bloqueos grabados sin prefijo, que vencen por TTL. Un prefijo que no sea texto o que contenga `:` se rechaza con `TypeError` al construir. Las instancias que comparten el mismo almacén necesitan, cada una, su propio prefijo.

## Tope de clave y destinos distintos (1.4.0, 2026-12-02)

`maxTamanhoChave` vale 512 por defecto. Las claves de hasta 512 caracteres se guardan como en la 1.3.x, sin migración; una clave más larga pasa a guardarse como comienzo más resumen SHA-256, y el conteo anterior con la clave entera vence por TTL. El resumen usa `node:crypto`, incluido en Node. `DetectorDistintos` es nuevo y opcional, guarda estado solo en la memoria del proceso y no usa el almacén.

## Indicadores condicionales

Los badges usan SVG locales generados desde la API oficial de GitHub. Stars
y Forks aparecen de forma independiente solo por encima de cero. Una release
ausente o CI pendiente/fallido no genera badge; los resultados siguen en Actions.
badges.yml actualiza tras CI, release, estrella/fork y cada seis horas, o a mano.
La página abierta no cambia al instante: recargar tras el commit automático.
GitHub puede demorar la agenda o desactivarla por inactividad; revisar Actions.
Errores transitorios de API frenan la actualización y conservan el último bloque
válido. El token temporal publica solo README y SVG, nunca datos privados.
