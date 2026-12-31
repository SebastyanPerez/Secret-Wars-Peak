# Plan Maestro de Ingeniería y Testing — Battleworld Web App

> **Objetivo central:** Construir el atlas 3D interactivo definitivo de **Battleworld** (*Secret Wars* 2015 / *Avengers: Doomsday*), combinando la estética **Kintsugi de porcelana y oro + mini-dioramas 3D animados** con un presupuesto de memoria extremo para **celulares de gama baja (`< 38 MB` JS Heap / `< 26 MB` VRAM)**, experiencia completa de **Web App de Escritorio (PWA instalable)** y despliegue estático en **Vercel Edge CDN**.

---

## Estado Actual del Desarrollo

- [x] **Fase 1:** Fundación del Proyecto, Perfiles de Hardware (`Low` / `Mid` / `Ultra`), Estado con Signals, PWA y Configuración Vercel (`10/10` tests en verde).
- [x] **Fase 2:** Base de Datos Canónica Completa — 41 Dominios + El Escudo + Knowhere, Perfiles Marvel OHOTMU (1–7), Filtro Anti-Spoilers y Lore Diferido (`7/7` tests en verde).
- [x] **Fase 3:** Pipeline Offline de Pre-Horneado (`field.bin`, Placas Kintsugi `shards.bin`, Atlas de Materiales `.webp` y 42 Mini-Islas 2.5D) (`4/4` tests en verde).
- [x] **Fase 4:** Motor 3D Core — Globo Kintsugi, Morphing Globo 3D ↔ Mapa Plano y 3 Apariencias Visuales (*Kintsugi*, *Cine*, *Cómic*) (`4/4` tests en verde).
- [x] **Fase 5:** Monumentos 3D Instanciados (`InstancedMesh`), El Escudo, Knowhere y Arcos Dorados de Facción (`4/4` tests en verde).
- [x] **Fase 6:** Mini-Escenas Vivas de Combate por Streaming (*Pool* reciclable de 12 huesos bajo demanda) (`4/4` tests en verde).
- [x] **Fase 7:** Interfaz Adaptativa Dual — Cockpit de Escritorio + Bottom Sheet Táctil Móvil + Catálogo de Islas (`4/4` tests en verde).
- [x] **Fase 8:** Dossier con Radar SVG OHOTMU + Arena «Choque de Dominios 1v1» (*Lazy*) + Recorrido Guiado de 6 Actos (*Lazy*) (`3/3` tests en verde).
- [x] **Fase 9:** Paleta de Comandos de Escritorio (`Ctrl + K`), Sintetizador WebAudio Kintsugi (`0 KB` MP3) y Modal de Créditos (`4/4` tests en verde).
- [x] **Fase 10:** Auditoría E2E de Memoria en Vivo (`14.89 MB` arranque / `19.05 MB` escena 3D activa en `ego-lite`), Gate de Presupuesto de Producción (`dist/`) y Configuración Vercel (`4/4` tests en verde).
- [x] **Fase 11 (Pulido UX & Colisiones 3D):** Giro fluido con ratón, Rueda de Zoom amortiguada, Órbita de Perspectiva `360°`, HUD minimalista colapsable y Plazas despejadas con `0` colisiones personaje-estructura en los 42 territorios (`3/3` tests en verde — **`51/51` totales**).

---

## 1. Stack Tecnológico Seleccionado

| Capa | Tecnología | Peso Cliente | Justificación Técnica |
| :--- | :--- | ---: | :--- |
| **Bundler & Tipado** | **Vite 6 + TypeScript 5 (`strict`)** | `0 KB` | *Code-splitting* automático con `import()` dinámico para módulos secundarios y compilación estática óptima para Vercel. |
| **UI Reactiva** | **Preact + `@preact/signals`** | `~5.5 KB` | Ergonomía completa de `.tsx` pesando 30× menos que React/Next.js; actualizaciones directas al DOM sin despertar al *Garbage Collector* durante el render 3D. |
| **Estilos & Layout** | **Tailwind CSS v4 + CSS Custom Properties** | `0 KB JS` | Soporta layout dual (**Cockpit en PC** / **Bottom Sheet en móvil**), reglas *mobile-native* (`100dvh`, `safe-area-inset`, `overscroll-behavior`) y temas **Oscuro Imperial Doom** / **Pergamino Claro**. |
| **Iconos** | **`lucide-preact` + SVG propios** | `~2–4 KB` | *Tree-shaking* completo y nitidez vectorial sin texturas extra. |
| **Motor 3D** | **`three` (ES Modules) + Shaders GLSL** | `~145 KB gz` | Motor imperativo desacoplado de la UI: *zero-allocation loop*, buffers cuantizados (`Int16`/`Uint8`), `InstancedMesh` y *on-demand rendering* (`0% GPU` en reposo). |
| **Pre-Horneado Offline** | **Node.js + `sharp` + `worker_threads`** | `0 KB` (build) | Pre-calcula mallas, campos de distancia, atlas de materiales y recortes 2.5D antes del deploy para eliminar cálculos pesados en el teléfono. |
| **PWA** | **`vite-plugin-pwa` (Workbox)** | `~3 KB` | Instalable como aplicación nativa en Windows, macOS, Android e iOS con caché selectivo offline. |
| **Testing** | **`Vitest` + `@testing-library/preact` + `happy-dom`** | `0 KB` (test) | Cada fase incluye su propia suite automatizada `.test.ts` / `.test.tsx` obligatoria. |

---

## 2. Arquitectura del Sistema

```mermaid
flowchart LR
    subgraph Offline["1. Build Pipeline Offline (Node + Sharp)"]
        S1["bake-geography.mjs (41 dominios + Escudo + mar)"]
        S2["bake-shards.mjs (Malla Kintsugi cuantizada shards.bin)"]
        S3["bake-textures.mjs (Atlas 4x4 WebP + Relief/AO + Luces)"]
        S4["bake-pieces.mjs (42 mini-islas 2.5D WebP)"]
    end

    subgraph Engine["2. Motor 3D Desacoplado (src/engine/)"]
        E1["HardwareProfiler (Tier Low / Mid / Ultra)"]
        E2["BattleworldGlobe (Kintsugi + Morph Globo/Plano + 3 Looks)"]
        E3["InstancedMonuments (<= 10 draw calls para todo el planeta)"]
        E4["ActorScenePool (Streaming de pelea 12-huesos solo en zoom activo)"]
        E5["FactionArcs3D (Arcos luminosos entre dominios)"]
    end

    subgraph UI["3. App Web Reactiva (Preact + Signals)"]
        U1["Shell Adaptativo (Cockpit PC / Bottom Sheet Móvil)"]
        U2["Catálogo 42 Islas + Buscador + Puerta Anti-Spoilers + Calendario"]
        U3["Dossier del Dominio + Radar SVG OHOTMU + Chips Vecinos"]
        U4["Lazy Chunks: Arena 1v1 + Recorrido 6 Actos + Ctrl+K + WebAudio"]
    end

    Offline -->|"Binarios y WebP en public/"| Engine
    Offline -->|"Mini-islas 2.5D"| UI
    Engine <-->|"Signals reactivas"| UI
```

---

## 3. Desglose Detallado de las 10 Fases y sus Pruebas

### Fase 1: Fundación, Perfilador de Hardware y Configuración Vercel + PWA ✅
- **Implementado en:** `src/engine/HardwareProfiler.ts`, `src/state/appState.ts`, `src/styles/app.css`, `vite.config.ts`, `vercel.json`.
- **Cobertura de tests (`tests/phase1-foundation.test.tsx`):** Clasificación automática de GPUs móviles gama baja (`Mali-G52`, `Adreno 610`, `<= 4 GB RAM`, *software rasterizers*) frente a PC Desktop (`Ultra`), monitor adaptativo de FPS, persistencia de sellos Kintsugi y serialización bidireccional de *deep-links*.

### Fase 2: Base de Datos Canónica de los 42 Territorios ✅
- **Implementado en:** `src/data/types.ts`, `src/data/domains.ts`, `src/data/extendedLore.ts`.
- **Cobertura de tests (`tests/phase2-canon-data.test.ts`):** Verificación de los 41 dominios numerados + *Knowhere* (`#42`), simetría del 100% en fronteras vecinas, cobertura exacta de los 13 capítulos del calendario, rangos OHOTMU `1..7`, motor táctico 1v1 y bloqueo estricto de spoilers de *Avengers: Doomsday*.

### Fase 3: Pipeline Offline de Pre-Horneado (`field.bin`, `shards.bin`, Atlas e Islas) ✅
- **Implementado en:** `scripts/bake/bake-geography.mjs`, `scripts/bake/bake-shards.mjs`, `scripts/bake/bake-textures.mjs`, `scripts/bake/bake-pieces.mjs`, `scripts/bake/bake-all.mjs` y `src/engine/GeoFieldLoader.ts`.
- **Cobertura de tests (`tests/phase3-baked-assets.test.ts`):** Validación de integridad binaria sin `NaN` sobre `164,489` vértices cuantizados (`4.24 MB` VBO total), cobertura de los 41 dominios superficiales, *picking* `domainAt(lon, lat)` en `< 0.002 ms` y verificación de presupuesto de peso de texturas e islas `.webp`.

### Fase 4: Motor 3D Core — Globo Kintsugi, Mapa Plano y 3 Apariencias ✅
- **Implementado en:** `src/engine/GlobeProjection.ts`, `src/engine/GlobeCamera.ts`, `src/engine/DomainStateMachine.ts`, `src/engine/KintsugiShaders.ts`, `src/engine/BattleworldEngine.ts` y `src/components/GlobeCanvas.tsx`.
- **Cobertura de tests (`tests/phase4-globe-engine.test.ts`):** Proyección continua esférica ↔ plana ovalada, *picking* analítico O(1) en ambos modos, encuadre óptico `setViewOffset` con `insets`, cocción cerámica escalonada con convergencia exacta a reposo (`0% GPU`) y `BufferGeometry` zero-copy sin atributo `position` redundante.

### Fase 5: Monumentos 3D Instanciados, El Escudo, Knowhere y Arcos de Facción ✅
- **Implementado en:** `src/engine/InstancedMonuments.ts`, `src/engine/KnowhereMoon.ts`, `src/engine/FactionArcs3D.ts`, `src/engine/BattleworldEngine.ts`, `src/components/GlobeCanvas.tsx` y `src/App.tsx`.
- **Cobertura de tests (`tests/phase5-monuments-and-arcs.test.tsx`):** Presupuesto estricto `<= 6` *draw calls* para los 41 dominios superficiales + muralla continua artillada de El Escudo (`#41`), escalado de densidad en perfil móvil `Low`, órbita y proyección Globo ↔ Plano de Knowhere (`#42`) en 1 malla unificada, y arcos Bezier 3D por facción/vecinos con radio `>= 1.02` sin atravesar nunca el planeta.

### Fase 6: Mini-Escenas Vivas de Combate por Streaming ✅
- **Implementado en:** `src/data/domainScenes.ts`, `src/engine/ActorScenePool.ts`, `src/engine/LabelLayout.ts`, `src/components/FloatingLabelsOverlay.tsx`, `src/engine/BattleworldEngine.ts` y `src/App.tsx`.
- **Cobertura de tests (`tests/phase6-actor-scenes.test.tsx`):** Verificación de las 42 escenas canónicas (`1..42`) y sus 7 coreografías (`boss`, `duel`, `horde`, `court`, `talk`, `chase`, `patrol`) + esqueletos especiales (*Devil Dinosaur*, *Zigzag*, *M.O.D.O.K.*), reciclaje de memoria constante (`<= 1` malla activa `< 0.9 MB` + `4.7 KB` de textura `uBones`) tras 15 cambios consecutivos de dominio, reposo `0% GPU` al alejarse y layout 2D AABB de etiquetas flotantes con cero solapamientos.

### Fase 7: Interfaz Adaptativa Dual (Escritorio Cockpit + Móvil Bottom Sheet) ✅
- **Implementado en:** `src/components/WelcomeGateModal.tsx`, `src/components/BottomSheet.tsx`, `src/components/CatalogPanel.tsx`, `src/components/DomainDossierContent.tsx`, `src/components/SecretWarsCalendar.tsx`, `src/components/GlobeTooltip.tsx`, `src/styles/app.css`, `src/state/appState.ts` y `src/App.tsx`.
- **Cobertura de tests (`tests/phase7-adaptive-ui.test.tsx`):** Puerta de bienvenida con bloqueo estricto de spoilers cinematográficos (*Avengers: Doomsday*), catálogo visual de las 42 mini-islas 2.5D (`/pieces/1..42.webp`) con búsqueda sin tildes, salto entre territorios vecinos, adaptación responsiva Cockpit PC (`>= 820px`) ↔ Bottom Sheet táctil 1:1 (`< 820px`), sincronización bidireccional de *deep-links*, switch **Oscuro Imperial ↔ Pergamino Claro**, selector manual de GPU y calendario de 13 capítulos.

### Fase 8: Radar OHOTMU + Arena «Choque de Dominios 1v1» + Recorrido Guiado ✅
- **Implementado en:** `src/components/OhotmuRadar.tsx`, `src/components/lazy/BattleworldArenaModal.tsx`, `src/components/lazy/DoomBriefingDirector.tsx`, `src/components/DomainDossierContent.tsx` y `src/App.tsx`.
- **Cobertura de tests (`tests/phase8-arena-and-briefing.test.tsx`):** Geometría exacta de los 6 ejes hexagonales OHOTMU (`1..7`), cambio de variantes de Barón en el Dossier, carga diferida (`import()`) de la Arena 1v1 con doble polígono superpuesto y URL `#duelo=A-B`, y director de recorrido guiado en 6 actos con controles Play/Pausa/Salto y respeto al Modo Seguro anti-spoilers.

### Fase 9: Paleta de Comandos (`Ctrl+K`), Audio Procedural Kintsugi y Créditos ✅
- **Implementado en:** `src/audio/KintsugiAudio.ts`, `src/components/lazy/CommandPalette.tsx`, `src/components/CreditsModal.tsx`, `src/components/DomainDossierContent.tsx` y `src/App.tsx`.
- **Cobertura de tests (`tests/phase9-command-and-audio.test.tsx`):** Carga diferida de la Paleta de Comandos (`Ctrl+K` / `?`) con navegación `↑↓` + `Enter` sobre macros rápidas y los 42 territorios, atajos globales de escritorio (`WASD`/Flechas, `+/-`, `F` plano, `M` apariencia, `H` Modo Cine limpio, `Esc`), síntesis procedural `WebAudio` (`0 KB` MP3: ruptura cerámica + resonancia dorada, campanilla de selección y barrido orbital) con respeto estricto al botón *Silenciar*, y modal de créditos a los 4 repositorios open-source y `battleworld.the-full-stack.com`.

### Fase 10: Auditoría E2E de Memoria y Presupuesto de Producción Vercel ✅
- **Implementado en:** `tests/phase10-production-budget.test.ts`, `vercel.json`, `vite.config.ts` y auditoría E2E en vivo dentro de `ego-lite` (Chromium WebGL2) sobre `vite preview` (`dist/`).
- **Resultados verificados en vivo (`ego-lite` + `tests/phase10-production-budget.test.ts`):**
  - **Arranque móvil (`360×800`, `Tier Low`, WebGL2 activo):** **`14.89 MB` `usedJSHeapSize`** (`21.10 MB` total heap) frente a `1,200.76 MB` del sitio de referencia (**-98.8% de memoria**).
  - **Escena 3D de 12 huesos activa en móvil + 42 sellos rotos + Bottom Sheet + Radar OHOTMU:** **`19.05 MB` `usedJSHeapSize`** (`0` errores de consola/WebGL).
  - **Cockpit Desktop (`1440×900`) + Mapa Plano + Catálogo 42 Islas + Arena 1v1 diferida:** **`23.40 MB` `usedJSHeapSize`** (`0` errores).
  - **Payload inicial comprimido (`gzip`):** **`222.4 KB` totales** (`index.html` `0.79 KB` + CSS `6.64 KB` + App `93.13 KB` + Three.js `121.85 KB`) + 3 *lazy chunks* independientes (`Arena` `2.32 KB`, `Recorrido` `2.52 KB`, `Ctrl+K` `2.88 KB`).
