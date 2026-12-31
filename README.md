# Imágenes por MCP

Conector para que un asistente de IA genere imágenes sin salirse de la guía de marca ni del límite diario. Cada imagen se guarda con la instrucción que la produjo.

**[Abrir la demo](https://gonzalezulises.github.io/imagenes-mcp/)** · El servidor corre dentro de la página, con un dibujo de prueba en lugar de Gemini.

![Imágenes por MCP](public/og.png)

## Herramientas

- **`revisar_pedido`**: muestra la instrucción final, si la imagen ya existe y cuántas quedan hoy. No gasta.
- **`generar_imagen`**: genera la imagen, la guarda y la devuelve a la conversación.
- **`listar_imagenes`**: muestra las últimas, con su idea, modelo y fecha.

## Qué controla el conector

1. **Guía de marca:** el estilo, los colores y lo que se evita se agregan a cada pedido. El asistente no puede quitarlos.
2. **Palabras que detienen el pedido:** se comprueban antes de llamar a la API.
3. **Repetidos:** la misma instrucción, proporción y tamaño devuelven la imagen guardada, sin pagar otra vez.
4. **Límite diario:** cada intento se anota antes de la llamada y cuenta aunque falle.
5. **Archivos:** el nombre sale de una huella del pedido. El asistente no elige la ruta.

## Instalarlo

Necesita Node 24 y una clave de la API de Gemini en `GEMINI_API_KEY`.

```bash
npm ci
claude mcp add imagenes -e GEMINI_API_KEY="$GEMINI_API_KEY" -- node "$PWD/src/cli.ts" "$PWD/ejemplos/guia.json" "$PWD/imagenes"
```

Ese comando guarda la clave en la configuración de Claude Code. Copia `ejemplos/guia.json` y cámbialo por la guía de tu marca. En otros clientes MCP se usa el mismo comando `node` con sus dos argumentos.

## Límites

- La guía orienta al modelo de imagen, pero no garantiza el resultado. Revisa cada imagen antes de publicarla.
- La lista de palabras reconoce el singular y el plural, no los sinónimos.
- El límite se comparte entre pedidos de un mismo servidor. Dos servidores sobre la misma carpeta, al mismo tiempo, podrían superarlo.
- La llamada a Gemini se probó con respuestas simuladas, no con la API real.

## Desarrollo

```bash
npm run dev      # abre la demo en local
npm run check    # pruebas, tipos y compilación
```

Para usar otro generador, implementa `Painter` (`src/engine.ts`) como en `src/gemini.ts`.

## Licencia

MIT. Las tipografías de `public/fonts` conservan su licencia OFL.
