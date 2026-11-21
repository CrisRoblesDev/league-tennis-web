# Diseño: editor de estilo de jugador más guiado

## Intento

Hacer que “Editar estilo” sea fácil y ordenado: paletas de colores listas para usar, ajuste fino opcional, texturas predefinidas y una frase corta que identifique al jugador. Todo debe verse igual en la tarjeta de Jugadores y en el perfil. Además se conserva la regla recordada por el usuario: un desafío dobles puede crearse con `slots: { A: [], B: [] }` y debe mostrar 4 plazas vacías.

## Alcance

- Nuevos campos del jugador: `cardTexture` y `tagline`.
- `cardTexture`: valor permitido entre `none`, `gradient`, `lines`, `dots`, `mesh`.
- `tagline`: una sola frase de hasta 60 caracteres; no es un bloque de varias frases ni etiquetas múltiples.
- El editor se organiza en secciones: Vista previa, Colores, Textura, Identidad y Cancha/país.
- La vista previa se actualiza al cambiar colores, textura o frase, sin recargar ni redibujar el formulario.

## Approaches

1. **Patrones CSS predefinidos** (elegido): cinco opciones fijas, validadas en servidor y aplicadas como clase. No añade archivos ni subidas.
2. **Imagen propia**: más libertad visual, pero exige almacenamiento, validación de archivos y servido de imágenes; queda fuera de alcance.

## Decisiones de implementación

- [functions/api/players/[id].js](../../../functions/api/players/[id].js) valida `cardTexture` contra la lista permitida, guarda `tagline` con `trim().slice(0, 60)` y rechaza con 400 los valores con salto de línea o más de un terminador de frase entre `.`, `!`, `?` y `…`.
- [public/matches.js](../../../public/matches.js) mantiene `cardColor`, `avatarBorder` y `nameColor`, y añade la clase de textura junto a `profileStyle()` en la tarjeta de Jugadores y en la cabecera del perfil.
- El formulario de estilo muestra cuatro paletas de tres colores que rellenan los inputs existentes; los inputs `type=color` quedan como ajuste fino.
- La frase se muestra con comillas tipográficas en la tarjeta y en el perfil; si está vacía, no se renderiza nada.
- Las texturas se aplican solo a la tarjeta de Jugadores y a la cabecera del perfil, no a las tarjetas de desafíos.
- Los colores y la textura siguen siendo propiedad del jugador; no se copian al crear desafíos.

## Verificación

- Test API: guardar `cardTexture: "lines"` y `tagline`: se persisten; un valor de textura inventado devuelve 400.
- Test UI: el editor ofrece paletas, cinco texturas y el campo de frase; el envío incluye `cardTexture` y `tagline`.
- Test UI: la tarjeta y el perfil renderizan la clase de textura y la frase.
- Test UI: un dobles con `slots: { A: [], B: [] }` muestra 4 plazas vacías.
- Suite completa y comprobación en navegador a 390px y escritorio.

## Fuera de alcance

- Subir imágenes o fondos propios.
- Varias frases o etiquetas múltiples.
- Aplicar el estilo a desafíos, ranking ni torneos.
- Commit o deploy.
