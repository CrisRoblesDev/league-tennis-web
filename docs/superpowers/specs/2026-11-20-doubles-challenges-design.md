# Diseño: desafíos dobles con aceptaciones escalonadas

## Intento

Permitir que un desafío en dobles tenga sus 4 jugadores (1 compañero y 2 rivales), que cada uno pueda aceptar en distintos horarios, y mostrar el nivel en la tarjeta del desafío. El admin ya puede crear varios desafíos singles y dobles con fechas distintas; eso se conserva.

## Alcance

- Cupo por formato: singles `1vs1`, dobles `2vs2`.
- `acceptJoin` agrega al jugador al equipo con espacio y solo marca `scheduled` cuando ambos equipos están completos.
- Mientras quede un puesto libre, el desafío sigue `open`, aparece en “Partidos abiertos” y admite nuevas solicitudes.
- El botón “Aceptar desafío” sigue disponible para cada invitado pendiente mientras el partido esté abierto.
- La tarjeta muestra el nivel guardado como una insignia visible.

## Approaches

1. **Cupo por formato + estado abierto hasta completar** (elegido): una sola regla cubre singles y dobles, conserva los filtros actuales y permite aceptaciones escalonadas.
2. **Mantener `scheduled` tras la primera aceptación y permitir solo invitados**: más pequeño, pero oculta los desafíos incompletos de “Partidos abiertos” y bloquea nuevas solicitudes.
3. **Estado nuevo `partial`**: más explícito, pero obliga a cambiar textos, iconos, filtros y tests sin aportar función nueva.

## Decisiones de implementación

- Reemplazar `OPEN_SLOTS = 2` por una función de capacidad según `match.format`.
- Calcular el equipo destino por espacio libre, no por comparación simple de longitudes.
- Validar el límite con la capacidad de ese equipo y resultado.
- No alterar la creación: `POST /api/matches` ya persiste creador, compañero y hasta dos rivales.
- No alterar resultados, ranking, chat ni eliminación.

## Verificación

- Test API: dobles con 4 jugadores creados y aceptaciones escalonadas hasta `scheduled`.
- Test API: singles sigue pasando a `scheduled` con su única aceptación.
- Test UI: tarjeta con insignia de nivel y aceptación disponible para invitados pendientes.
- Suite completa y comprobación en navegador.

## Fuera de alcance

- Renombrar estados ni añadir `partial`.
- Cambiar el editor de creación existente.
- Commit o deploy.

Plan de implementación: [2026-11-20-doubles-challenges.md](../plans/2026-11-20-doubles-challenges.md).
