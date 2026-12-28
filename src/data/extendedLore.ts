import { DOMAIN_BY_ID } from './domains';
import type { DomainExtendedLore } from './types';

const SPECIFIC_LORE: Partial<Record<number, DomainExtendedLore>> = {
  1: {
    timeline2015: [
      {
        title: 'La misión de Doom',
        text: 'Victor von Doom envía al gladiador Steve Rogers y a Devil Dinosaur a internarse en las estepas gamma para rescatar a Bucky Barnes.',
      },
      {
        title: 'Alianza con Doc Green',
        text: 'Un misterioso Hulk inteligente guía a Rogers a través de pantanos de insectos gamma y tribus salvajes.',
      },
      {
        title: 'Caída del Red King',
        text: 'Tras descubrir que el Red King ejecutó a Bucky, Steve Rogers lo abate en su propia fortaleza dejando Greenland sin tirano.',
      },
    ],
    places: [
      { name: 'Las Tierras de Barro', description: 'Frontera pantanosa repleta de parásitos irradiados.' },
      { name: 'Ciudadela del Red King', description: 'Bastión volcánico en el corazón de la estepa roja.' },
    ],
    recommendedComics: [
      { title: 'Planet Hulk (2015)', issues: '#1–5', creators: 'Sam Humphries & Marc Laming' },
    ],
    aftermath: 'Con el trono vacío, las manadas de Hulks salvajes recuperan el control de la selva.',
  },
  4: {
    timeline2015: [
      {
        title: ' Rebelión en las canteras',
        text: 'Colossus y Shadowcat lideran un motín de trabajadores mutantes contra los capataces licántropos de Khonshu.',
      },
      {
        title: 'La marcha del Profeta',
        text: 'Maximus reúne a los ejércitos sublevados de Egyptia para marchar hacia Doomstadt en el clímax de Secret Wars.',
      },
    ],
    places: [
      { name: 'Gran Pirámide Lunar', description: 'Templo central coronado por el disco brillante de Khonshu.' },
    ],
    recommendedComics: [
      { title: 'Secret Wars Journal (2015)', issues: '#1', creators: 'Prudence Shen & Ramon Bachs' },
      { title: 'Secret Wars (2015)', issues: '#7–8', creators: 'Jonathan Hickman & Esad Ribić' },
    ],
    aftermath: 'Sus legiones se suman al asalto final que distrae a la guardia real de Castillo Doom.',
  },
  5: {
    timeline2015: [
      {
        title: 'El misterio de Spyder-Man',
        text: 'Peter Urich investiga el origen verdadero del virus aéreo y es asesinado antes de revelarlo.',
      },
      {
        title: 'Guerra de los hermanos Stark',
        text: 'El Thor James Rhodes descubre que el propio Barón Tony Stark mantiene viva la infección para perpetuar su monopolio.',
      },
      {
        title: 'Ascenso de Kiri Oshiro',
        text: 'La joven genio Kiri Oshiro despliega sus armaduras gigantes para neutralizar a ambos hermanos y gobernar Technopolis.',
      },
    ],
    places: [
      { name: 'Torre Stark Central', description: 'Núcleo energético que alimenta los trajes de toda la ciudad.' },
      { name: 'Taller de Kiri', description: 'Hangar subterráneo donde nacen las contra-armaduras.' },
    ],
    recommendedComics: [
      { title: 'Armor Wars (2015)', issues: '#1–5', creators: 'James Robinson & Marcio Takara' },
    ],
    aftermath: 'Doom nombra oficialmente a Kiri Oshiro nueva Baronesa de Technopolis.',
  },
  19: {
    timeline2015: [
      {
        title: 'El hallazgo de las balsas',
        text: 'Ocho años después de crear Battleworld, se abren las cápsulas con los sobrevivientes de la Tierra-616 y del Cónclave.',
      },
      {
        title: 'La rebelión del Octavo Día',
        text: 'Black Panther (con el Guantelete del Infinito) y Namor lideran a los muertos contra Castillo Doom mientras Ben Grimm derriba las murallas.',
      },
      {
        title: 'Duelo bajo el Castillo',
        text: 'En la cámara de Molecule Man, Victor von Doom admite ante Reed Richards que Reed habría salvado mejor al multiverso, dando paso al Octavo Cosmos.',
      },
    ],
    places: [
      { name: 'Castillo Doom e Yggdrasil', description: 'Trono imperial esculpido dentro del Árbol del Mundo.' },
      { name: 'El Killiseum', description: 'Coliseo de sangre administrado por Arcade para entretener a las masas.' },
      { name: 'Cámara de Owen Reece', description: 'Bóveda secreta bajo la estatua del Hombre Molécula.' },
    ],
    recommendedComics: [
      { title: 'Secret Wars (2015)', issues: '#1–9', creators: 'Jonathan Hickman & Esad Ribić' },
      { title: 'Runaways (2015)', issues: '#1–4', creators: 'Noelle Stevenson & Sanford Greene' },
    ],
    aftermath: 'Reed, Franklin y Owen Reece reconstruyen el Multiverso mientras Victor despierta en Latveria con el rostro sanado.',
  },
  41: {
    timeline2015: [
      {
        title: 'Vigilia de veinte días',
        text: 'Abigail Brand y sus desterrados cuentan los días restantes antes de que una convergencia de las tres hordas del sur golpee El Escudo.',
      },
      {
        title: 'La revelación de Thanos',
        text: 'Thanos convence a la piedra misma de la muralla —Ben Grimm— de que Doom usurpó la vida de su mejor amigo.',
      },
      {
        title: 'El Muro camina',
        text: 'Ben Grimm despierta convertido en titán de roca, abriendo la frontera sur de par en par rumbo a Doomstadt.',
      },
    ],
    places: [
      { name: 'Puesto de Mando S.W.O.R.D.', description: 'Torreón artillado central de la Comandante Brand.' },
    ],
    recommendedComics: [
      { title: 'Siege (2015)', issues: '#1–4', creators: 'Kieron Gillen & Filipe Andrade' },
    ],
    aftermath: 'Con la caída de El Escudo, las olas de Ultrones y Zombis inundan los reinos del norte.',
  },
};

export async function loadDomainExtendedLore(domainId: number): Promise<DomainExtendedLore> {
  const custom = SPECIFIC_LORE[domainId];
  if (custom) return custom;

  const d = DOMAIN_BY_ID.get(domainId);
  if (!d) {
    return {
      timeline2015: [],
      places: [],
      recommendedComics: [],
      aftermath: '',
    };
  }

  return {
    timeline2015: [
      {
        title: 'Fragmento salvado de la Incursión',
        text: `Doom preservó este territorio a partir de ${d.basedOn}${d.earth ? ` (${d.earth})` : ''}, integrándolo bajo el mandato de ${d.baron}.`,
      },
      {
        title: 'Conflicto en Secret Wars (2015)',
        text: d.sceneCaption,
      },
    ],
    places: [
      {
        name: `Bastión Central de ${d.esName || d.name}`,
        description: `Asiento de poder vigilado por ${d.inhabitants.slice(0, 2).join(' y ') || 'la guardia local'}.`,
      },
    ],
    recommendedComics: [
      {
        title: d.series,
        issues: 'Edición Secret Wars (2015)',
        creators: 'Marvel Comics · Evento Battleworld',
      },
    ],
    aftermath:
      'Tras el duelo final entre Reed Richards y Doom, sus ecos quedaron tejidos en la memoria del renacido Octavo Cosmos.',
  };
}
