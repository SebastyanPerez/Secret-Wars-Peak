<div align="center">

<img src="docs/readme-assets/hero-banner.svg" alt="Battleworld: Atlas Kintsugi 3D — Móvil Ultra-Ligero y Desktop PWA" width="100%" />

<br />

[![TypeScript 5](https://img.shields.io/badge/TypeScript_5-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](tsconfig.json)
[![Vite 6](https://img.shields.io/badge/Vite_6-ES2022-646CFF?style=for-the-badge&logo=vite&logoColor=white)](vite.config.ts)
[![Preact + Signals](https://img.shields.io/badge/Preact_+_Signals-~5.5_KB-673AB8?style=for-the-badge&logo=preact&logoColor=white)](package.json)
[![Three.js WebGL2](https://img.shields.io/badge/Three.js-WebGL2_GLSL-049EF4?style=for-the-badge&logo=threedotjs&logoColor=white)](package.json)
[![Vitest](https://img.shields.io/badge/Tests-48%2F48_Passing-2FD685?style=for-the-badge&logo=vitest&logoColor=050a08)](tests/)
[![Vercel Edge](https://img.shields.io/badge/Deploy-Vercel_Edge_PWA-000000?style=for-the-badge&logo=vercel&logoColor=white)](vercel.json)

<p align="center">
  <a href="#-benchmark-de-memoria-móvil"><strong>Benchmark Móvil</strong></a> ·
  <a href="#-design-system-kintsugi-imperial-de-doom"><strong>Design System</strong></a> ·
  <a href="#-ejemplos-de-vistas-y-modos-interactivos"><strong>Ejemplos de Vistas</strong></a> ·
  <a href="#-hoja-de-ruta-en-10-fases-con-tests"><strong>Plan Maestro (10 Fases)</strong></a> ·
  <a href="#-créditos-inspiración-y-reconocimientos"><strong>Créditos</strong></a>
</p>

</div>

---

## ⚡ Benchmark de Memoria Móvil

> **¿Por qué nace esta versión?** Los mapas 3D convencionales de *Battleworld* construyen cientos de miles de vértices en arreglos dinámicos de JavaScript al cargar la página y levantan hasta 16 *RenderTargets* `HalfFloat`, alcanzando un pico de **`1,200.76 MB` (1.20 GB) de RAM** que congela o cierra el navegador en celulares de 2 a 4 GB. Nuestra arquitectura pre-hornea la geometría Kintsugi cuantizada en build-time (`shards.bin`) y adapta los shaders según el hardware para lograr **exactamente la misma calidad visual consumiendo `< 38 MB`**.

<p align="center">
  <img src="docs/readme-assets/memory-benchmark.svg" alt="Comparativa animada de consumo de memoria RAM en celulares" width="100%" />
</p>

| Métrica Medida en Chromium (`ego-lite`) | WebGL Estándar | Nuestra Arquitectura (`Tier Low` Medido) | Reducción |
| :--- | ---: | ---: | ---: |
| **Pico de JS Heap al iniciar (`360×800`)** | `1,200.76 MB` | **`14.89 MB`** *(presupuesto `< 38 MB`)* | **-98.8%** |
| **JS Heap con 42 sellos rotos + escena 3D activa** | `224.65 MB` | **`19.05 MB`** *(Cockpit PC: `23.40 MB`)* | **-91.5%** |
| **VRAM (Texturas + Buffers cuantizados + RTs)** | `~240 – 380 MB` | **`~18 – 24 MB`** | **-93.0%** |
| **RenderTargets extra por fotograma** | `16` (`4x MSAA` + `SSAO` + `Bloom`) | **`0`** (`AO` horneada + Oro analítico) | **-100%** |
| **Uso de GPU con el planeta en reposo** | `60 FPS` continuos | **`0%` (*On-Demand Loop*)** | **Ahorro total** |

---

## 🎨 Design System: «Kintsugi Imperial de Doom»

El sistema visual combina la metáfora del **Kintsugi** (*cerámica rota reparada con laca de oro por Victor von Doom*) con dos temas intercambiables en caliente (**Oscuro Imperial** para pantallas OLED y **Pergamino Real** de estética editorial) más tres perfiles de iluminación 3D.

<p align="center">
  <img src="docs/readme-assets/design-system.svg" alt="Design System Kintsugi Imperial de Doom" width="100%" />
</p>

### Tokens Fundamentales de Interfaz y Shaders

| Categoría | Token / Regla | Valor Oscuro Imperial | Valor Pergamino Real | Propósito en UI / 3D |
| :--- | :--- | :--- | :--- | :--- |
| **Superficie Base** | `--bw-bg` | `#050A08` *(Abismo)* | `#EFE6D5` *(Arcilla)* | Fondo espacial / lienzo principal sin fatiga visual |
| **Paneles Flotantes** | `--bw-bg-card` | `rgba(16, 33, 26, 0.92)` | `rgba(238, 228, 208, 0.96)` | *Cockpit* de escritorio y *Bottom Sheet* móvil |
| **Acento Primario** | `--bw-gold` | `#E2B049` *(Oro Fundido)* | `#9A6C18` *(Oro Bruñido)* | Costuras Kintsugi, bordes activos, focos de teclado |
| **Energía Latveria** | `--bw-emerald` | `#2FD685` *(Fuego Doom)* | `#136F46` *(Celadón)* | Selección activa, radar OHOTMU, indicadores de estado |
| **Alerta / Ruptura** | `--bw-danger` | `#EF5A4A` *(Magma)* | `#B8372A` *(Lacre)* | Frente incandescente al romper sellos de porcelana |
| **Tipografía Display** | `.font-display` | `Cinzel` (`600–800`) | `Cinzel` (`600–800`) | Encabezados imperiales de los 42 territorios y actos |
| **Tipografía UI** | `body / input` | `Plus Jakarta Sans` (`>=16px`) | `Plus Jakarta Sans` (`>=16px`) | Lectura nítida y prevención nativa de auto-zoom en iOS |
| **Curva de Motion** | `--ease-out-quart` | `cubic-bezier(0.22, 1, 0.36, 1)` | `cubic-bezier(0.22, 1, 0.36, 1)` | Respuesta táctil inmediata (`120ms`, `:active scale(0.965)`) |

<details>
<summary><strong>📱 Reglas Mobile-Native integradas desde la base (clic para desplegar)</strong></summary>

- **Viewport sin cortes en Notch / Dynamic Island:** `viewport-fit=cover` + `interactive-widget=resizes-content` + `100dvh` real con `env(safe-area-inset-*)`.
- **Cero destello gris al tocar y cero retraso de 300ms:** `-webkit-tap-highlight-color: transparent` + `touch-action: manipulation` en controles.
- **Hover protegido por capacidad real:** Todas las reglas `:hover` viven dentro de `@media (hover: hover) and (pointer: fine)` para nunca quedarse «pegadas» tras un toque en pantalla táctil.
- **Scroll aislado sin *pull-to-refresh* accidental:** `overscroll-behavior: none` en raíz y `overscroll-behavior: contain` en las fichas deslizables.

</details>

---

## 🖥️ Ejemplos de Vistas y Modos Interactivos

La aplicación adapta automáticamente tanto su interfaz como su presupuesto gráfico (`HardwareProfiler`: `Low` → `Mid` → `Ultra`) para comportarse como una **App Nativa Táctil en teléfonos sencillos** y como una **Estación Estratégica (PWA instalable) en PC/Mac**:

<p align="center">
  <img src="docs/readme-assets/views-showcase.svg" alt="Ejemplos de vistas en Escritorio PWA, Celular de Gama Baja, Mapa Plano y Arena 1v1" width="100%" />
</p>

### Desglose de las 5 Experiencias Visuales

1. **Vista 01 — Desktop PWA Cockpit (`>= 820px`, Modo Ultra):**
   - Ventana independiente instalable desde Chrome/Edge sin pestañas del navegador.
   - **Panel izquierdo acoplable** con buscador instantáneo sin tildes y las **42 mini-islas 2.5D recortadas** (`.webp` de ~15 KB).
   - **Dossier derecho** con historia de 2015, notas opcionales de *Avengers: Doomsday* (protegidas por filtro anti-spoilers), **Radar Hexagonal Marvel OHOTMU (1–7)** en SVG puro y paleta rápida **`Ctrl + K`**.
2. **Vista 02 — Celular Gama Baja (`< 820px`, Bottom Sheet Táctil 1:1):**
   - Tarjeta inferior arrastrable con el pulgar (`compacta` / `expandida` / `cerrada`).
   - Desplazamiento óptico automático de la cámara (`camera.setViewOffset`) para que el dominio elegido nunca quede tapado por la ficha.
3. **Vista 03 — Primer Plano «Acércate a la Escena» (Dioramas 3D Vivos):**
   - Al hacer zoom sobre un reino abierto, el `ActorScenePool` monta en `< 2 MB` el elenco articulado de **12 huesos en GPU** peleando o patrullando en tiempo real (*Steve Rogers + Devil Dinosaur + Doc Green vs Red King* en Greenland, *Corte de Doom* en Doomstadt, *Caballeros de Khonshu* en Egyptia, *Ultrones* en Perfection, *Zombis* en Deadlands).
4. **Vista 04 — Morphing Continuo Globo 3D ↔ Mapa Plano Ovalado (`[F]`):**
   - Interpolación matemática directa en el *vertex shader* (`uFlat: 0 → 1`) hacia la proyección oval clásica del mapa oficial de *Secret Wars (2015)* sin recargar geometría.
5. **Vista 05 — Arena «Choque de Dominios 1v1» & Recorrido Guiado de 6 Actos (*Lazy Chunks*):**
   - Módulos cargados con `import()` dinámico (**0 KB** en el arranque móvil): enfrenta a cualquier par de Barones comparando radares OHOTMU + ventaja de origen (*Cósmico / Místico / Tecno / Mutante / Gamma / Divino*), o activa el vuelo narrado automático por la historia de Battleworld.

---

## 🗺️ Hoja de Ruta en 10 Fases (Con Tests por Funcionalidad)

> Documentación técnica completa disponible en:
> - 📐 [**Plan Maestro de Ingeniería y Testing (`docs/PLAN_MAESTRO.md`)**](docs/PLAN_MAESTRO.md)
> - 🔬 [**Auditoría de Memoria Móvil y Análisis de Repos (`docs/AUDITORIA_TECNICA_Y_REPOS.md`)**](docs/AUDITORIA_TECNICA_Y_REPOS.md)

```mermaid
flowchart LR
    P1["✅ Fase 1\nBase + Hardware + PWA"] --> P2["✅ Fase 2\nCanon 42 Reinos + OHOTMU"]
    P2 --> P3["✅ Fase 3\nHorneado Offline (.bin/WebP)"]
    P3 --> P4["✅ Fase 4\nGlobo Kintsugi + Plano"]
    P4 --> P5["⏳ Fase 5\nMonumentos Instanciados"]
    P5 --> P6["Fase 6\nPeleas 12-Huesos Pool"]
    P6 --> P7["Fase 7\nUI Cockpit + Bottom Sheet"]
    P7 --> P8["Fase 8\nRadar + Arena 1v1 + Tour"]
    P8 --> P9["Fase 9\nCtrl+K + WebAudio"]
    P9 --> P10["Fase 10\nAuditoría RAM + Vercel"]
```

| Fase | Módulo / Entregable | Suite de Tests Automatizados (`Vitest`) | Estado |
| :---: | :--- | :--- | :---: |
| **01** | Fundación Vite 6 + Preact Signals + `HardwareProfiler` + PWA + `vercel.json` | [`tests/phase1-foundation.test.tsx`](tests/phase1-foundation.test.tsx) (`10/10`) | ✅ Lista |
| **02** | Base Canónica (41 Dominios + Knowhere + OHOTMU 1–7 + Filtro Anti-Spoilers) | [`tests/phase2-canon-data.test.ts`](tests/phase2-canon-data.test.ts) (`7/7`) | ✅ Lista |
| **03** | Pipeline Offline Node + `sharp` (`field.bin`, `shards.bin`, Atlas e Islas 2.5D) | [`tests/phase3-baked-assets.test.ts`](tests/phase3-baked-assets.test.ts) (`4/4`) | ✅ Lista |
| **04** | Motor 3D Kintsugi + Morph Globo/Plano + 3 Looks + *On-Demand Loop* | [`tests/phase4-globe-engine.test.ts`](tests/phase4-globe-engine.test.ts) (`4/4`) | ✅ Lista |
| **05** | Monumentos `InstancedMesh` (`<= 6` draw calls), El Escudo, Knowhere y Arcos | [`tests/phase5-monuments-and-arcs.test.tsx`](tests/phase5-monuments-and-arcs.test.tsx) (`4/4`) | ✅ Lista |
| **06** | `ActorScenePool` — Streaming de escenas de combate de 12 huesos (`< 0.9 MB`) | [`tests/phase6-actor-scenes.test.tsx`](tests/phase6-actor-scenes.test.tsx) (`4/4`) | ✅ Lista |
| **07** | UI Adaptativa Dual: Cockpit PC + Bottom Sheet Móvil + Catálogo 42 Islas | [`tests/phase7-adaptive-ui.test.tsx`](tests/phase7-adaptive-ui.test.tsx) (`4/4`) | ✅ Lista |
| **08** | Radar SVG OHOTMU + Arena 1v1 de Barones (*Lazy*) + Recorrido 6 Actos (*Lazy*) | [`tests/phase8-arena-and-briefing.test.tsx`](tests/phase8-arena-and-briefing.test.tsx) (`3/3`) | ✅ Lista |
| **09** | Paleta de Comandos `Ctrl + K` (*Lazy*) + Audio Procedural `WebAudio` (`0 KB`) | [`tests/phase9-command-and-audio.test.tsx`](tests/phase9-command-and-audio.test.tsx) (`4/4`) | ✅ Lista |
| **10** | Gate de Presupuesto `dist/` + Auditoría E2E `14.89–19.05 MB` RAM + Vercel | [`tests/phase10-production-budget.test.ts`](tests/phase10-production-budget.test.ts) (`4/4`) | ✅ Lista |

---

## 🚀 Comandos Rápidos y Despliegue en Vercel

```bash
# 1. Instalar dependencias
npm install

# 2. Verificar tipado estricto y ejecutar suites de pruebas (Vitest)
npm run typecheck
npm test

# 3. Levantar entorno de desarrollo interactivo
npm run dev

# 4. Pre-hornear binarios/texturas y compilar producción lista para Vercel
npm run build
```

El archivo [`vercel.json`](vercel.json) ya incluye cabeceras `Cache-Control: public, max-age=31536000, immutable` para los binarios `.bin`, texturas `.webp` e islas recortadas, aprovechando compresión **Brotli** automática en el Edge CDN de Vercel.

---

## 🙏 Créditos, Inspiración y Reconocimientos

Proyecto de fans sin fines comerciales ni relación oficial con Marvel o Disney. Todos los personajes, territorios y emblemas pertenecen a **Marvel Characters, Inc.**, en homenaje directo a *Secret Wars* (2015) de **Jonathan Hickman** y **Esad Ribić**.

Damos reconocimiento y agradecimiento explícito a las obras y repositorios de código abierto analizados cuyas ideas técnicas inspiraron partes clave de esta arquitectura:

| Proyecto / Repositorio | Aporte e Inspiración Adoptada |
| :--- | :--- |
| **[`battleworld.the-full-stack.com`](https://battleworld.the-full-stack.com/)** | Dirección estética *Kintsugi* de placas de porcelana selladas con oro, calendario rumbo a *Secret Wars*, morphing Globo ↔ Plano y escenas 3D en primer plano. |
| **[`kritgarb/secret-wars`](https://github.com/kritgarb/secret-wars)** | Estrategia de pre-horneado offline con Node.js y `sharp`, recortes 2.5D de territorios en `.webp`, uso intensivo de `InstancedMesh`, *picking* analítico y modos *Cine / Cómic*. |
| **[`Kencredible/battleworld-globe`](https://github.com/Kencredible/battleworld-globe)** | Detección de fronteras en shader mediante mapa de IDs, luces nocturnas temáticas por bioma y navegación fluida entre territorios vecinos. |
| **[`regq/marvel-spatial-atlas`](https://github.com/regq/marvel-spatial-atlas)** | Detección de capacidades GPU, paleta rápida `Ctrl + K` en escritorio, director de recorrido guiado en 6 actos, síntesis `WebAudio` sin MP3, arcos 3D y arquitectura PWA. |
| **[`enriquekalven/marvel-atlas`](https://github.com/enriquekalven/marvel-atlas)** | Perfiles oficiales *Marvel Handbook (OHOTMU 1–7)* en radares SVG puros, variantes multiversales, Arena táctica 1v1 de Barones y *deep-links* compartibles. |
