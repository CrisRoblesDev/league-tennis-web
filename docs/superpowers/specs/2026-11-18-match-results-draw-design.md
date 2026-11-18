# Resultados y fechas del MAIN DRAW — diseño

## Intención

Cada partido creado en el MAIN DRAW debe mostrar fecha y resultado, también en la página pública. Al abrirlo como administrador, el editor debe mostrar el resultado real guardado y no reemplazarlo por `0-0`. Todo registro nuevo de resultado debe partir de una tarjeta real del MAIN DRAW, con etapa, jugadores y resultado actual, nunca de `Jugador A`/`Jugador B`.

Decisiones confirmadas por el usuario:

- Resultados solo desde tarjetas reales; se elimina el flujo libre/desafío sin tarjeta.
- El resultado existente se precarga y queda editable.
- Se excluyen tarjetas sin ambos jugadores y tarjetas rápidas con `slot: null`.
- Fecha ausente: texto exacto `no definida`.

## Metas

- Mostrar `Fecha: …` y `Resultado: …` en las tarjetas de fase de grupos y llaves, en vista admin y pública.
- Precargar el marcador detallado en el editor del partido; preservar conteos cuando no haya detalle de juegos.
- Unificar las tres formas de registrar resultados con la misma fuente (`GET /api/tournaments`) y el mismo conjunto de tarjetas que dibuja el MAIN DRAW.
- Agrupar el selector por etapa; cada opción incluye `cardNo`, nombres reales, fecha y resultado actual.
- Al elegir una tarjeta: fijar jugadores, fecha y marcador editable en el formulario.
- Validar en servidor que `tournamentId`/`matchId` existen y que el par de jugadores coincide con la tarjeta.

## No metas

- No reescribir `drawMarkup` ni crear un nuevo renderizador de cuadros.
- No introducir un endpoint nuevo ni cambiar el modelo de almacenamiento.
- No inventar juegos ficticios cuando solo existen conteos `sa/sb`.
- No cambiar el cálculo de ranking ni marcar partidos como completados.

## Enfoques considerados

1. **Extender el cascado existente con funciones puras locales (elegido).** Se añaden ayudantes junto a `setupResultCascade` en `main.js`, se reutiliza `/api/tournaments` y se aplican cambios puntuales en `tournament.js`, el backend y las pruebas. Menos archivos, cero scripts nuevos y el renderizador del MAIN DRAW queda intacto.
2. **Extraer un módulo compartido `result-cards.js`.** Más limpio a largo plazo, pero añade un archivo, otra etiqueta `defer` en dos páginas y otra versión de caché; no aporta comportamiento nuevo para esta solicitud.
3. **Clonar tarjetas del DOM del MAIN DRAW.** Descartado: el DOM público no expone `stageId`, `sa/sb`, `slot` ni id de torneo, y sus estilos están limitados a `.tournament-app`.

## Contrato de datos

Fuente única: `GET /api/tournaments` → `{ tournaments, users }`. Cada torneo aporta `id, name, stages[{id,name,kind}], groups[{id,name}], matches[{id,stageId,groupId,a,b,date,sa,sb,score,slot,cardNo}]`. `a/b` son ids de usuario; `users` permite resolver nombres. `score` es opcional y está en perspectiva ganador-primero.

Tarjetas elegibles para registro: las mismas que dibuja `drawMarkup` — partidos de etapa `groups` por `groupId`, y partidos de llave con `slot !== null` — y además con `a` y `b` no nulos.

## Comportamiento

- Texto en tarjetas: `Fecha: <fecha local o no definida>` y `Resultado: <score detallado o sa-sb o no definida>`.
- Editor del partido: `initialSets` desde `score`, invertido si `sb > sa`; si solo hay `sa/sb`, se muestra la nota de conteo guardado y se conservan esos conteos al guardar con editor vacío.
- Normalización del API: conservar `score` como texto seguro para que el editor siga teniendo detalles tras guardar el cuadro.
- Register forms: el selector se llena al abrir, con `<optgroup>` por etapa. La opción inicial es `Seleccionar tarjeta del main draw`; ambos selects son `required`. Se eliminan los selects manuales de `Jugador A`/`Jugador B` y el botón de desafío redirige al formulario de tarjetas.
- Backend: rechazar resultado sin tarjeta válida, con jugadores que no sean los de la tarjeta, o con otro resultado pendiente para la misma tarjeta.

## Verificación

Pruebas con `node --test`: render admin/público con fecha y resultado, fallback `no definida`, prefill del editor, inversión del marcador cuando gana B, opciones agrupadas por etapa sin etiquetas genéricas, validación server-side y sin regresión de `syncTournamentMatch`. Comprobación final: `npm test`.
