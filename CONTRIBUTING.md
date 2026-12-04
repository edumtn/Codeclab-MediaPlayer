# Cómo trabajar en el repositorio

## Puesta en marcha

```bash
git clone https://github.com/edumtn/Codeclab-MediaPlayer.git
cd Codeclab-MediaPlayer
npm install
npm run dev
```

## Flujo de trabajo

1. Actualiza `main` antes de empezar:
   ```bash
   git switch main
   git pull
   ```
2. Crea una rama por tarea:
   ```bash
   git switch -c medidores-lufs
   ```
3. Haz commits pequeños, cada uno con un único cambio.
4. Antes de subir, comprueba que las pruebas pasan y que el proyecto compila (GitHub Actions lo repite en cada *push*):
   ```bash
   npm test
   npm run build
   ```
5. Sube la rama y abre un *pull request* hacia `main`:
   ```bash
   git push -u origin medidores-lufs
   ```
   El otro miembro del equipo lo revisa antes de fusionarlo.

Para cambios muy pequeños (una errata, un texto) se puede trabajar directamente en `main`, siempre haciendo `git pull` antes.

## Mensajes de commit

- En español, en imperativo y con la primera letra en mayúscula: «Añade el estereómetro», «Corrige el cálculo del GOP».
- La primera línea, de 72 caracteres como máximo. Si hace falta explicar el porqué, se deja una línea en blanco y se escribe debajo.
- Un commit no mezcla cambios que no tienen relación entre sí.

## Estilo de código

- JavaScript con módulos ES, sin framework. Sangría de 2 espacios y comillas simples (ver `.editorconfig`).
- Nombres de variables y funciones en inglés; textos de la interfaz y comentarios en español.
- Cada archivo empieza con un comentario breve que dice qué hace. Dentro, comentarios solo donde el porqué no es evidente.
- Los módulos se comunican a través de `player` (eventos `change`, `update`, `remove`, `render-item`, `render` y `text`). Si un cambio afecta a esa interfaz, avisa al otro miembro.
- Los textos de la interfaz usan frases cortas, en minúscula salvo la inicial, y el botón dice lo que hace («Guardar sin conexión», no «Aceptar»).

## Responsables

| Área | Archivos | Responsable |
|---|---|---|
| Reproductor, biblioteca y vista de música | `src/player/player.js`, `music.js`, `info.js` | Eduardo |
| Sin conexión, guardado y PWA | `src/player/offline.js`, `save.js`, `src/pwa.js` | Eduardo |
| Radiografía y control de calidad (interfaz) | `src/player/xray.js`, `qc.js`, `src/qc/` | Eduardo |
| Metadatos, texto y paleta | `src/media/` | Eduardo |
| Streaming y primera experiencia | `src/stream/`, `src/onboarding.js` | Eduardo |
| Análisis de audio y vídeo | `src/analysis/` | Carlos |
| Audio, sonoridad y medidores | `src/audio/`, `src/viz/` | Carlos |
| ffmpeg.wasm y «Avanzado» | `src/lab/` | Carlos |
| Punto de entrada, estilos y HTML | `src/main.js`, `src/style.css`, `index.html` | Los dos, avisando antes |
