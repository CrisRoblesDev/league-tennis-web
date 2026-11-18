# Lesiones por torneo y marcador completo — diseño

## Intención y por qué

Un jugador puede lesionarse a mitad de un torneo. Hoy el administrador no tiene cómo
dejarlo anotado: o lo retira (y desaparece del cuadro) o no dice nada. Se necesita una
tercera opción: sigue inscrito, pero sus partidos avisan que está lesionado.

Aparte, la página pública muestra el resultado como conteo de sets (`2 – 0`) en
«Calendario y resultados», mientras que las tarjetas del MAIN DRAW ya muestran el
marcador completo (`6-4, 2-6, 7-5`). Las dos vistas deben coincidir.

## Decisiones tomadas

- **«Lesionado» es solo un aviso.** No genera W.O., no altera resultados, no cambia
  tablas de posiciones. Decidido por el usuario.
- **El estado es por torneo**, no por cuenta. El mismo jugador puede estar lesionado en
  un torneo y activo en otro.
- **El aviso aparece solo en partidos sin resultado.** Un partido ya jugado conserva su
  marcador; la lesión es información de partidos pendientes.

## Alcance

Dentro:
- Marcar y desmarcar la lesión desde «Participantes e inscripciones» (admin).
- Distintivo `Lesionado` en la lista de participantes (visible para todos).
- Aviso `Jugador lesionado · <nombre>` en el partido, en «Partidos» y en el MAIN DRAW.
- Marcador completo con ganador en «Calendario y resultados».

Fuera:
- W.O. automático, ajustes de ranking, notificaciones por correo.
- Historial de lesiones o fechas de recuperación.
- Excluir al jugador de la generación de cuadros o de nuevos partidos.

## Enfoques considerados

**A. Botón de alternancia en la fila del participante** (`Lesionar` / `Quitar lesión`).
Un clic. No toca el modal «Editar participante», que hoy solo reordena la siembra.

**B. Selector de estado dentro del modal «Editar participante».**
Agrupa siembra y estado en un solo lugar, pero cuesta dos clics y mezcla dos
responsabilidades (orden de cuadro vs. disponibilidad).

**C. Reutilizar «Retirar».**
No sirve: borra al jugador del torneo y de sus partidos, que es justo lo contrario de lo
que se quiere representar.

Elegido: **A**. Es el más directo y no cambia un flujo existente.

## Cómo queda

### Datos

`tournament.injured` es un arreglo de IDs de usuario, por torneo. El API lo normaliza:
solo acepta IDs que estén en `participants`, sin duplicados. Al retirar a un jugador, el
ID deja de ser participante y el normalizador lo descarta solo.

### Servidor — `functions/api/tournaments/index.js`

`normalizeTournament` hoy tiene lista blanca de campos; cualquier campo nuevo se pierde al
guardar. Se añade `injured` al objeto devuelto, filtrado contra `participantSet`.

### Participantes — `public/tournament.js`

En cada fila: distintivo `Lesionado` cuando corresponde, y para el admin un botón
`Lesionar` / `Quitar lesión`. El botón muta `tournament.injured` y guarda con el
`refresh()` que ya usa el resto de acciones.

### Aviso en el partido

En las tres superficies donde se dibuja un partido (listado «Partidos», tarjeta de grupo y
tarjeta de cuadro):

```
Jugador lesionado · Joao figiwara
```

Se dibuja como `<p class="injury-note"><span>Jugador lesionado</span> · <strong>nombre</strong></p>`
— el texto traducible queda en su propio nodo, porque el traductor del sitio compara nodos
de texto completos y una cadena concatenada no coincidiría con el diccionario.

### Marcador público

«Calendario y resultados» pasa de `${sa} – ${sb}` a `match.score` (con respaldo a
`sa-sb` cuando no hay cadena de marcador), conservando `· Ganador: <nombre>`.

### Estilos — `public/styles.css`

`.pill.injury` (ámbar suave) y `.injury-note` (línea pequeña, 11–12px, acento ámbar,
sin iconos de alarma). Discreto, no alarmante.

### Traducciones — `public/i18n.js`

Cadenas nuevas en es→en/ru/he: `Jugador lesionado`, `Lesionado`, `Lesionar`,
`Quitar lesión`.

## Restos para el plan

- Tests: normalizador del API (preserva `injured` y descarta IDs ajenos), render del aviso,
  marcador completo y textos de traducción.
- Subir la versión de caché de `tournament.js`, `styles.css` e `i18n.js`.
