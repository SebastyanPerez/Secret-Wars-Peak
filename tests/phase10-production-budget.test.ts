import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const DIST = resolve(ROOT, 'dist');
const ASSETS = resolve(DIST, 'assets');

function gzipSizeKB(filePath: string): number {
  const raw = readFileSync(filePath);
  return gzipSync(raw).byteLength / 1024;
}

describe('Fase 10 — Gate de Presupuesto de Producción (dist/), Code-Splitting, PWA y Vercel', () => {
  it('emite todos los artefactos PWA, binarios cuantizados, texturas WebP y las 42 islas 2.5D en dist/', () => {
    expect(existsSync(resolve(DIST, 'index.html'))).toBe(true);
    expect(existsSync(resolve(DIST, 'manifest.webmanifest'))).toBe(true);
    expect(existsSync(resolve(DIST, 'sw.js'))).toBe(true);

    expect(existsSync(resolve(DIST, 'geo/field.bin'))).toBe(true);
    expect(existsSync(resolve(DIST, 'geo/shards.bin'))).toBe(true);
    expect(existsSync(resolve(DIST, 'textures/materials-atlas.webp'))).toBe(true);
    expect(existsSync(resolve(DIST, 'textures/relief-ao.webp'))).toBe(true);
    expect(existsSync(resolve(DIST, 'textures/night-lights.webp'))).toBe(true);

    for (let id = 1; id <= 42; id++) {
      const piecePath = resolve(DIST, `pieces/${id}.webp`);
      expect(existsSync(piecePath)).toBe(true);
      expect(statSync(piecePath).size).toBeLessThan(20 * 1024);
    }

    const manifest = JSON.parse(readFileSync(resolve(DIST, 'manifest.webmanifest'), 'utf8'));
    expect(manifest.short_name).toBe('Battleworld');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
  });

  it('separa Arena 1v1, Recorrido de 6 Actos y Paleta Ctrl+K en 3 lazy chunks diferidos (0 KB en arranque inicial)', () => {
    const assetFiles = readdirSync(ASSETS);

    const arenaChunk = assetFiles.find((f) => f.startsWith('BattleworldArenaModal-') && f.endsWith('.js'));
    const briefingChunk = assetFiles.find((f) => f.startsWith('DoomBriefingDirector-') && f.endsWith('.js'));
    const paletteChunk = assetFiles.find((f) => f.startsWith('CommandPalette-') && f.endsWith('.js'));

    expect(arenaChunk).toBeDefined();
    expect(briefingChunk).toBeDefined();
    expect(paletteChunk).toBeDefined();

    for (const chunk of [arenaChunk!, briefingChunk!, paletteChunk!]) {
      const gzKB = gzipSizeKB(resolve(ASSETS, chunk));
      expect(gzKB).toBeLessThan(10);
    }
  });

  it('cumple el presupuesto extremo de carga inicial móvil (< 260 KB gzip total JS + CSS + HTML) y 0 archivos MP3', () => {
    const assetFiles = readdirSync(ASSETS);
    const entryJs = assetFiles.find((f) => f.startsWith('index-') && f.endsWith('.js'));
    const threeJs = assetFiles.find((f) => f.startsWith('three-') && f.endsWith('.js'));
    const entryCss = assetFiles.find((f) => f.startsWith('index-') && f.endsWith('.css'));

    expect(entryJs).toBeDefined();
    expect(threeJs).toBeDefined();
    expect(entryCss).toBeDefined();

    const htmlGz = gzipSizeKB(resolve(DIST, 'index.html'));
    const cssGz = gzipSizeKB(resolve(ASSETS, entryCss!));
    const appGz = gzipSizeKB(resolve(ASSETS, entryJs!));
    const threeGz = gzipSizeKB(resolve(ASSETS, threeJs!));
    const totalBootGz = htmlGz + cssGz + appGz + threeGz;

    expect(cssGz).toBeLessThan(15);
    expect(appGz).toBeLessThan(120);
    expect(threeGz).toBeLessThan(145);
    expect(totalBootGz).toBeLessThan(260);

    // Zero external audio files (100% procedural WebAudio)
    const allAudioFiles = assetFiles.filter((f) => /\.(mp3|wav|ogg|m4a)$/i.test(f));
    expect(allAudioFiles).toHaveLength(0);
  });

  it('valida la configuración de despliegue estático e inmutabilidad CDN en vercel.json', () => {
    const vercelCfg = JSON.parse(readFileSync(resolve(ROOT, 'vercel.json'), 'utf8'));
    expect(vercelCfg.framework).toBe('vite');
    expect(vercelCfg.buildCommand).toBe('npm run build');
    expect(vercelCfg.outputDirectory).toBe('dist');

    const sources = (vercelCfg.headers as Array<{ source: string }>).map((h) => h.source);
    expect(sources).toContain('/assets/(.*)');
    expect(sources).toContain('/(geo|textures|pieces)/(.*)');
  });
});
