# Battleworld · Atlas Kintsugi 3D (Móvil Ultra-Ligero + Desktop PWA)

Mapa 3D interactivo de **Battleworld** —el planeta fragmentado unido con oro por el **Dios Emperador Doom** en *Secret Wars* (2015) y *Avengers: Doomsday / Secret Wars*— diseñado desde cero para ofrecer **calidad visual Kintsugi completa, transición Globo 3D ↔ Mapa Plano y mini-escenas de combate en tiempo real** consumiendo **menos de `38 MB` de memoria JS Heap** en celulares de gama baja, y escalando automáticamente a **Modo Ultra como Web App instalable (PWA)** en escritorio.

---

## Presupuesto de Rendimiento y Memoria

| Métrica | Referencia WebGL Estándar | Esta Versión (Tier Móvil Bajo) | Mejora |
| :--- | ---: | ---: | ---: |
| **Pico de JS Heap al iniciar** | `1,200.76 MB` | **`< 38 MB`** | **-96.8%** |
| **JS Heap estable navegando** | `~225 MB` | **`~22 – 30 MB`** | **-87.0%** |
| **VRAM estimada (Texturas + Geometría)** | `~240 – 380 MB` | **`~18 – 26 MB`** | **-92.0%** |
| **RenderTargets extra por frame (Gama Baja)** | `16` (MSAA 4x + SSAO + Bloom) | **`0`** (AO horneada + Luz Kintsugi en shader) | **-100%** |
| **Consumo GPU con el planeta quieto** | `60 FPS` continuos | **`0%` (*On-Demand Render Loop*)** | **Ahorro total de batería** |

---

## Documentación de Arquitectura y Planificación

- [**Plan Maestro de Ingeniería y Testing (10 Fases)**](docs/PLAN_MAESTRO.md) — Stack seleccionado, diagrama de arquitectura, hoja de ruta detallada sin omitir funcionalidades y suite de pruebas automatizadas por fase.
- [**Auditoría Técnica de Memoria Móvil y Análisis de Repositorios**](docs/AUDITORIA_TECNICA_Y_REPOS.md) — Diagnóstico de los 6 cuellos de botella de RAM/GPU en móviles y desglose de las técnicas adoptadas de cada repositorio estudiado.

---

## Stack Principal

- **Frontend & PWA:** Vite 6 · TypeScript 5 (`strict`) · Preact + `@preact/signals` (`~5.5 KB`) · Tailwind CSS v4 · `vite-plugin-pwa`
- **Motor 3D:** Three.js (ES Modules) · Shaders GLSL personalizados · `HardwareProfiler` adaptativo (`Low` / `Mid` / `Ultra`)
- **Pre-Horneado Offline:** Node.js · `sharp` · binarios cuantizados (`Int16` / `Uint8`)
- **Pruebas Automatizadas:** Vitest · `@testing-library/preact` · `happy-dom`
- **Despliegue:** Vercel Edge CDN (`vercel.json` con caché inmutable y compresión Brotli)

---

## Comandos Rápidos

```bash
# Instalar dependencias
npm install

# Ejecutar verificación de tipos y suite de tests automatizados
npm run typecheck
npm test

# Iniciar servidor de desarrollo
npm run dev

# Compilar para producción / Vercel
npm run build
```

---

## Créditos, Inspiración y Reconocimientos

Este es un proyecto de fans sin fines comerciales ni afiliación oficial con Marvel o Disney. Todos los personajes, nombres y conceptos del universo Marvel pertenecen a **Marvel Characters, Inc.** (con especial homenaje a *Secret Wars* de **Jonathan Hickman** y **Esad Ribić**).

Agradecemos y damos crédito explícito a los proyectos abiertos y obras web cuya arquitectura, diseño e ideas técnicas estudiadas inspiraron distintas capas de esta implementación:

1. **[`battleworld.the-full-stack.com`](https://battleworld.the-full-stack.com/)** — Inspiración directa de la dirección artística *Kintsugi* (placas de porcelana selladas unidas con oro fundido), calendario de aperturas rumbo a *Secret Wars*, morphing Globo ↔ Plano y mini-dioramas animados por territorio.
2. **[`kritgarb/secret-wars`](https://github.com/kritgarb/secret-wars)** *(por [@kritgarb](https://github.com/kritgarb))* — Inspiración para el pipeline de pre-horneado offline con Node y `sharp`, recortes 2.5D de dominios en `.webp`, agrupación eficiente con `InstancedMesh`, *picking* esférico analítico y dualidad visual *Cine / Cómic*.
3. **[`Kencredible/battleworld-globe`](https://github.com/Kencredible/battleworld-globe)** *(por [@Kencredible](https://github.com/Kencredible))* — Inspiración para el resaltado de fronteras en shader mediante texturas de IDs, iluminación nocturna temática por bioma y navegación ágil entre dominios vecinos.
4. **[`regq/marvel-spatial-atlas`](https://github.com/regq/marvel-spatial-atlas)** *(por [@regq](https://github.com/regq))* — Inspiración para la detección de capacidades GPU, paleta rápida de comandos en escritorio (`Ctrl + K`), director de recorrido narrativo en 6 actos, audio procedural sintetizado con `WebAudio`, arcos 3D y soporte PWA.
5. **[`enriquekalven/marvel-atlas`](https://github.com/enriquekalven/marvel-atlas)** *(por [@enriquekalven](https://github.com/enriquekalven))* — Inspiración para las fichas de variantes multiversales, el radar hexagonal de estadísticas oficiales *Marvel Handbook (OHOTMU 1–7)* en SVG puro, la Arena 1v1 de Barones y enlaces profundos compartibles.
