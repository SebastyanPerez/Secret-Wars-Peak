import { describe, it, expect } from 'vitest';
import {
  CALENDAR_CHAPTERS,
  computeTacticalMatchup,
  DOMAIN_BY_ID,
  DOMAINS,
  getDomainBySlug,
  getVisibleDomainPayload,
  searchDomains,
} from '../src/data/domains';
import { loadDomainExtendedLore } from '../src/data/extendedLore';

describe('Fase 2: Auditoría Canónica de los 42 Territorios de Battleworld', () => {
  it('contiene exactamente los 41 dominios numerados + Knowhere (#42) con IDs y slugs únicos', () => {
    expect(DOMAINS.length).toBe(42);
    const ids = new Set(DOMAINS.map((d) => d.id));
    const slugs = new Set(DOMAINS.map((d) => d.slug));
    expect(ids.size).toBe(42);
    expect(slugs.size).toBe(42);
    for (let i = 1; i <= 42; i++) {
      expect(ids.has(i)).toBe(true);
    }
  });

  it('mantiene simetría perfecta al 100% en el grafo de territorios vecinos y 0 auto-bucles', () => {
    for (const d of DOMAINS) {
      expect(d.neighbors.includes(d.id)).toBe(false);
      for (const nId of d.neighbors) {
        const neighbor = DOMAIN_BY_ID.get(nId);
        expect(neighbor).toBeDefined();
        expect(neighbor!.neighbors.includes(d.id)).toBe(true);
      }
    }
  });

  it('cubre los 42 territorios exactamente una vez en los 13 capítulos del calendario hacia Secret Wars', () => {
    expect(CALENDAR_CHAPTERS.length).toBe(13);
    const seen = new Set<number>();
    for (const ch of CALENDAR_CHAPTERS) {
      expect(ch.domainIds.length).toBeGreaterThan(0);
      for (const id of ch.domainIds) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }
    expect(seen.size).toBe(42);
  });

  it('valida coordenadas geográficas y estadísticas oficiales Marvel OHOTMU (escala entera 1..7)', () => {
    for (const d of DOMAINS) {
      expect(d.lon).toBeGreaterThanOrEqual(-180);
      expect(d.lon).toBeLessThanOrEqual(180);
      expect(d.lat).toBeGreaterThanOrEqual(-90);
      expect(d.lat).toBeLessThanOrEqual(90);
      expect(d.ramp.length).toBe(3);

      const allChamps = [d.champion, ...(d.altChampions ?? [])];
      for (const c of allChamps) {
        for (const val of Object.values(c.stats)) {
          expect(Number.isInteger(val)).toBe(true);
          expect(val).toBeGreaterThanOrEqual(1);
          expect(val).toBeLessThanOrEqual(7);
        }
      }
    }
  });

  it('aplica frontera estricta anti-spoilers de Avengers: Doomsday cuando includeSpoilers = false', () => {
    const doomstadt = getDomainBySlug('doomstadt')!;
    expect(doomstadt.cinema).toBeDefined();

    const safePayload = getVisibleDomainPayload(doomstadt, false);
    expect(safePayload.cinema).toBeUndefined();

    // "Helios" solo existe en la nota de cine de Doomstadt
    expect(searchDomains('Helios', { includeSpoilers: true }).map((d) => d.id)).toContain(19);
    expect(searchDomains('Helios', { includeSpoilers: false }).length).toBe(0);
  });

  it('busca sin tildes por nombre en español, barón o personaje y respeta dominios sellados', () => {
    expect(searchDomains('tecnopolis').map((d) => d.slug)).toContain('technopolis');
    expect(searchDomains('aracnia').map((d) => d.slug)).toContain('arachnia');
    expect(searchDomains('khonshu').map((d) => d.slug)).toContain('egyptia');

    // Si Egyptia (#4) está sellado, no filtra a Khonshu por búsqueda, pero sí se encuentra por su nombre "Egyptia"
    const onlyDoomstadtOpen = new Set<number>([19]);
    expect(searchDomains('khonshu', { openedIds: onlyDoomstadtOpen }).length).toBe(0);
    expect(searchDomains('egyptia', { openedIds: onlyDoomstadtOpen }).map((d) => d.id)).toContain(4);
  });

  it('calcula duelos tácticos 1v1 OHOTMU + ventaja de origen y carga lore extendido bajo demanda', async () => {
    const doom = DOMAIN_BY_ID.get(19)!.champion;
    const ultron = DOMAIN_BY_ID.get(39)!.champion;
    const verdict = computeTacticalMatchup(doom, ultron);
    expect(verdict.winner).toBe('A');
    expect(verdict.scoreA).toBeGreaterThan(verdict.scoreB);
    expect(verdict.tacticalSummary).toContain('Dios Emperador Doom');

    const lore = await loadDomainExtendedLore(19);
    expect(lore.timeline2015.length).toBeGreaterThanOrEqual(3);
    expect(lore.places.some((p) => p.name.includes('Yggdrasil'))).toBe(true);
  });
});
