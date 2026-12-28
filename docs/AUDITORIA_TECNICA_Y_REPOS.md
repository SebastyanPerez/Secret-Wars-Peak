# Auditoría Técnica de Memoria Móvil y Análisis de Repositorios de Referencia

Este documento resume la investigación de ingeniería previa al diseño de nuestra arquitectura para lograr **la máxima fidelidad visual 3D en teléfonos de gama baja (2–4 GB de RAM)** y escritorio.

---

## 1. Diagnóstico de Cuellos de Botella en Mapas 3D de Battleworld en Móviles

Al perfilar la referencia visual [`battleworld.the-full-stack.com`](https://battleworld.the-full-stack.com/) en Chromium (`ego-lite`), detectamos por qué los dispositivos móviles sufren lentitud o cierres inesperados de pestaña:

- **Pico medido al iniciar:** **`1,200.76 MB` (1.20 GB) de JS Heap** durante la construcción inicial en el hilo principal, estabilizándose luego en **`~225 MB` de JS Heap** más **`~240–380 MB` de VRAM**.
- **Comparativa medida:** La demo pre-horneada de [`kritgarb/secret-wars`](https://github.com/kritgarb/secret-wars) consume únicamente **`22.92 MB` de JS Heap** (**52× menos memoria**).

### Las 6 Causas Raíz Identificadas y Nuestras Soluciones

| # | Causa Raíz Detectada | Efecto en Celulares de Gama Baja | Solución en Nuestra Arquitectura |
| :--- | :--- | :--- | :--- |
| **1** | **Construcción de mallas en `Array` dinámicos de JS (`push` + `.map()`) en tiempo de carga** para las 41 placas, monumentos y 42 elencos sin usar `InstancedMesh`. | Pico de **1.20 GB de RAM**; provoca *GC thrashing* severo o cierre por *Out-Of-Memory* en Android/iOS. | **Horneado offline (`shards.bin`)** con vistas `Int16Array`/`Uint8Array` *zero-copy* + `InstancedMesh` para monumentos. **Pico `< 38 MB`**. |
| **2** | **16 `WebGLRenderTarget` en `HalfFloatType` activos en móvil** (`hdr` con **4x MSAA** + `DepthTexture`, `shadow`, `SSAO` + `denoise` bilateral y 11 buffers de `UnrealBloomPass`). | Rompe la optimización *Tile-Based* (TBDR) de GPUs Mali/Adreno y consume cientos de MB de VRAM. | **0 RenderTargets extra en Tier Bajo:** oclusión ambiental (`AO`) pre-horneada en textura + brillo Kintsugi analítico/aditivo en shader. |
| **3** | **Generación al vuelo de 2 `WebGLArrayRenderTarget` de 16 capas** compilando 17 shaders Worley/Perlin al arrancar + mapa de relieve `4096×2048` en RGBA (`33.5 MB VRAM` para leer 1 canal). | Congela el arranque móvil entre 3 y 6 segundos y satura VRAM. | **1 solo Atlas 4×4 pre-horneado (`1024×1024` `.webp`)** + mapa de altura/AO compacto (`~94%` menos VRAM). |
| **4** | **24 lecturas `sampler2DArray` por píxel en tierra** (`triplanar × 4`) y **21 ondas + cáusticas Hessianas por píxel en el mar**. | Satura las ALUs `highp` en GPUs económicas bajando a `< 14 FPS`. | **Shader LOD adaptativo:** micro-detalle activado solo al hacer zoom cercano y agua analítica ligera en gama baja. |
| **5** | **`frustumCulled = false` global y 42 mallas de personajes siempre residentes.** | Procesa cientos de miles de vértices ocultos detrás del planeta en cada fotograma. | *Culling* hemisférico + **`ActorScenePool`** que monta en memoria únicamente la escena de pelea del dominio visitado. |
| **6** | **Bucle `requestAnimationFrame` continuo a 60 FPS en reposo.** | Sobrecalentamiento y drenaje innecesario de batería al leer fichas. | **On-Demand Loop:** `0% GPU/CPU` cuando la cámara y las animaciones están en reposo. |

---

## 2. Qué Aplicamos de Cada Repositorio Analizado

### 1. [`kritgarb/secret-wars`](https://github.com/kritgarb/secret-wars)
- **Pipeline de pre-horneado en Node + `sharp` (`bake.mjs`):** Servir texturas y geografías listas en lugar de calcular ruido procedural pesado al abrir la página en el celular.
- **Recorte de las 41 mini-islas 2.5D (`pieces.mjs`):** Imágenes `.webp` ultraligeras (~15 KB) con borde inferior de roca arrancada para ilustrar el índice y las fichas sin abrir canvases WebGL extra.
- **Agrupación de props en `InstancedMesh` con atributo `domain` (`props.js`):** Miles de edificios, árboles, pirámides, cristales y ruinas dibujados en poquísimos *draw calls* y atenuados por dominio en GPU.
- **Picking matemático instantáneo (`intersectSphere` + textura de IDs) y `camera.setViewOffset`:** Clics en `0.001 ms` y centrado automático del planeta respecto a los paneles abiertos.
- **Modos visuales intercambiables (*Cine* vs *Cómic*):** Sumados a nuestro modo insignia **Kintsugi Imperial**.

### 2. [`Kencredible/battleworld-globe`](https://github.com/Kencredible/battleworld-globe)
- **Detección de fronteras y luces nocturnas temáticas en el fragment shader:** Contornos pulsantes al seleccionar/pasar el cursor y brillo nocturno diferenciado por bioma (esmeralda en *Doomstadt*, cian en *2099/Technopolis*, magma en *Limbo*, rojo máquina en *Perfection*).
- **Navegación rápida por chips de «Territorios Vecinos»**, botón de *Auto-giro* y respeto estricto a `prefers-reduced-motion`.

### 3. [`regq/marvel-spatial-atlas`](https://github.com/regq/marvel-spatial-atlas)
- **Detección proactiva de GPU débil / rasterizador por software y degradación limpia sin `EffectComposer`.**
- **Paleta de Comandos de Escritorio (`Ctrl + K` / `?`)** para saltar en 1 segundo a cualquier dominio, barón, personaje o acción.
- **Director de Recorrido Guiado en 6 Actos (`BriefingDirector`)** narrando el colapso del Multiverso hasta *Battleworld*.
- **Sintetizador de Audio Procedural con `WebAudio` (`0 KB` en archivos MP3)**, Arcos 3D de conexión por facción, control estricto de Spoilers y arquitectura **PWA instalable**.

### 4. [`enriquekalven/marvel-atlas`](https://github.com/enriquekalven/marvel-atlas)
- **Perfiles Oficiales Marvel Handbook (OHOTMU escala 1–7) y Radar Hexagonal en SVG puro** (`0 MB` de costo WebGL) para cada Barón y sus variantes multiversales.
- **Arena «Choque de Dominios 1v1» (*lazy-loaded*)** con rueda táctica de orígenes de poder (*Mutante*, *Tecno*, *Gamma/Bio*, *Místico*, *Cósmico*, *Divino*).
- **Deep-Links compartibles por URL** para abrir directamente un territorio, escena en primer plano o duelo 1v1.
