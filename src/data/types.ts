import type { FactionFilter } from '../state/appState';

export type DomainFaction = Exclude<FactionFilter, 'all'>;

export type PowerOrigin = 'Místico' | 'Cósmico' | 'Tecno' | 'Mutante' | 'Gamma/Bio' | 'Divino';

export interface OhotmuStats {
  intelligence: number; // 1..7
  strength: number;     // 1..7
  speed: number;        // 1..7
  durability: number;   // 1..7
  energy: number;       // 1..7
  fighting: number;     // 1..7
}

export interface ChampionProfile {
  id: string;
  name: string;
  title: string;
  earth: string;
  origin: PowerOrigin;
  stats: OhotmuStats;
  signatureMove: string;
  continuityNote: string;
}

export interface CinemaSpoilerNote {
  title: string;
  certainty: 'confirmado' | 'prensa' | 'puente-canon';
  text: string;
  theory?: string;
  sourceLabel?: string;
}

export interface CalendarChapter {
  ym: string;
  monthLabel: string;
  title: string;
  safeTitle: string;
  domainIds: number[];
}

export interface DomainExtendedLore {
  timeline2015: Array<{ title: string; text: string }>;
  places: Array<{ name: string; description: string }>;
  recommendedComics: Array<{ title: string; issues: string; creators: string }>;
  aftermath: string;
}

export interface DomainRecord {
  id: number; // 1..41 + 42 (Knowhere)
  slug: string;
  name: string;
  esName?: string;
  earth?: string;
  basedOn: string;
  baron: string;
  series: string;
  summary: string;
  inhabitants: string[];
  faction: DomainFaction;
  zone: 'core' | 'shield' | 'south' | 'moon';
  lon: number;
  lat: number;
  innerRadius: number;
  outerRadius: number;
  area: number;
  ramp: [string, string, string];
  /** [lowMaterialLayer, highMaterialLayer, lavaEmission, wetness] */
  groundProfile: [number, number, number, number];
  neighbors: number[];
  sceneCaption: string;
  champion: ChampionProfile;
  altChampions?: ChampionProfile[];
  cinema?: CinemaSpoilerNote;
}
