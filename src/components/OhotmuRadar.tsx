import type { OhotmuStats } from '../data/types';

export const OHOTMU_AXES: ReadonlyArray<{
  key: keyof OhotmuStats;
  shortLabel: string;
  fullLabel: string;
}> = [
  { key: 'intelligence', shortLabel: 'INT', fullLabel: 'Inteligencia' },
  { key: 'strength', shortLabel: 'FUE', fullLabel: 'Fuerza' },
  { key: 'speed', shortLabel: 'VEL', fullLabel: 'Velocidad' },
  { key: 'durability', shortLabel: 'RES', fullLabel: 'Resistencia' },
  { key: 'energy', shortLabel: 'ENE', fullLabel: 'Energía' },
  { key: 'fighting', shortLabel: 'COMB', fullLabel: 'Combate' },
];

export interface RadarVertex {
  x: number;
  y: number;
  value: number;
  shortLabel: string;
}

/**
 * Pure geometry helper computing exact 6-axis hexagonal vertices for Marvel Handbook (OHOTMU 1..7) ratings.
 */
export function computeRadarVertices(
  stats: OhotmuStats,
  cx = 110,
  cy = 110,
  maxRadius = 74
): RadarVertex[] {
  return OHOTMU_AXES.map((axis, idx) => {
    const rawVal = stats[axis.key];
    const clamped = Math.max(1, Math.min(7, rawVal));
    const norm = clamped / 7;
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / 6;
    return {
      x: +(cx + Math.cos(angle) * maxRadius * norm).toFixed(2),
      y: +(cy + Math.sin(angle) * maxRadius * norm).toFixed(2),
      value: clamped,
      shortLabel: axis.shortLabel,
    };
  });
}

export function verticesToSvgPoints(vertices: readonly { x: number; y: number }[]): string {
  return vertices.map((v) => `${v.x},${v.y}`).join(' ');
}

interface OhotmuRadarProps {
  primaryStats: OhotmuStats;
  primaryLabel: string;
  primaryColor?: string;
  secondaryStats?: OhotmuStats;
  secondaryLabel?: string;
  secondaryColor?: string;
  size?: number;
}

export function OhotmuRadar({
  primaryStats,
  primaryLabel,
  primaryColor = '#e2b049',
  secondaryStats,
  secondaryLabel,
  secondaryColor = '#2fd685',
  size = 220,
}: OhotmuRadarProps) {
  const cx = 110;
  const cy = 110;
  const maxR = 72;

  const rings = [2, 4, 6, 7].map((level) => {
    const r = (level / 7) * maxR;
    const pts = OHOTMU_AXES.map((_, idx) => {
      const a = -Math.PI / 2 + (idx * Math.PI * 2) / 6;
      return `${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`;
    }).join(' ');
    return { level, pts };
  });

  const primaryVerts = computeRadarVertices(primaryStats, cx, cy, maxR);
  const secondaryVerts = secondaryStats
    ? computeRadarVertices(secondaryStats, cx, cy, maxR)
    : null;

  return (
    <div class="flex flex-col items-center" data-testid="ohotmu-radar">
      <svg
        viewBox="0 0 220 220"
        width={size}
        height={size}
        role="img"
        aria-label={`Radar de poder OHOTMU (1-7) de ${primaryLabel}${
          secondaryLabel ? ` vs ${secondaryLabel}` : ''
        }`}
        class="overflow-visible select-none"
      >
        <title>
          {primaryLabel}
          {secondaryLabel ? ` vs ${secondaryLabel}` : ''} — Escala Marvel Handbook 1 a 7
        </title>

        {/* Concentric Hexagonal Grid Rings */}
        {rings.map((ring) => (
          <polygon
            key={ring.level}
            points={ring.pts}
            fill="none"
            stroke="currentColor"
            stroke-opacity={ring.level === 7 ? 0.32 : 0.14}
            stroke-width={ring.level === 7 ? 1.25 : 0.85}
            stroke-dasharray={ring.level === 7 ? undefined : '2 2'}
          />
        ))}

        {/* Radial Axis Spokes & Labels */}
        {OHOTMU_AXES.map((axis, idx) => {
          const angle = -Math.PI / 2 + (idx * Math.PI * 2) / 6;
          const xEnd = cx + Math.cos(angle) * maxR;
          const yEnd = cy + Math.sin(angle) * maxR;
          const xLbl = cx + Math.cos(angle) * (maxR + 21);
          const yLbl = cy + Math.sin(angle) * (maxR + 20);
          return (
            <g key={axis.key}>
              <line
                x1={cx}
                y1={cy}
                x2={xEnd.toFixed(2)}
                y2={yEnd.toFixed(2)}
                stroke="currentColor"
                stroke-opacity={0.18}
                stroke-width={0.9}
              />
              <text
                x={xLbl.toFixed(2)}
                y={(yLbl + 3.5).toFixed(2)}
                text-anchor="middle"
                class="fill-[var(--bw-ink-muted)] font-mono text-[9.5px] font-semibold"
              >
                {axis.shortLabel}
              </text>
            </g>
          );
        })}

        {/* Optional Secondary Rival Polygon (Arena 1v1 Dual Overlay) */}
        {secondaryVerts && (
          <g data-testid="radar-polygon-secondary">
            <polygon
              points={verticesToSvgPoints(secondaryVerts)}
              fill={secondaryColor}
              fill-opacity={0.2}
              stroke={secondaryColor}
              stroke-width={2}
              stroke-linejoin="round"
            />
            {secondaryVerts.map((v) => (
              <circle
                key={`sec-${v.shortLabel}`}
                cx={v.x}
                cy={v.y}
                r={3}
                fill={secondaryColor}
              />
            ))}
          </g>
        )}

        {/* Primary Champion Polygon */}
        <g data-testid="radar-polygon-primary">
          <polygon
            points={verticesToSvgPoints(primaryVerts)}
            fill={primaryColor}
            fill-opacity={secondaryVerts ? 0.24 : 0.28}
            stroke={primaryColor}
            stroke-width={2.2}
            stroke-linejoin="round"
          />
          {primaryVerts.map((v) => (
            <circle
              key={`pri-${v.shortLabel}`}
              cx={v.x}
              cy={v.y}
              r={3.3}
              fill={primaryColor}
            />
          ))}
        </g>
      </svg>

      {/* Compact Numeric Grid Summary (1..7) */}
      <div class="w-full grid grid-cols-6 gap-1 text-center pt-1">
        {OHOTMU_AXES.map((axis) => (
          <div
            key={axis.key}
            title={`${axis.fullLabel}: ${primaryStats[axis.key]}/7`}
            class="rounded-lg py-1 bg-[var(--bw-bg-chip)] border border-[var(--bw-border-subtle)]"
          >
            <span class="block font-mono text-[9px] text-[var(--bw-ink-muted)]">{axis.shortLabel}</span>
            <strong class="font-mono text-xs" style={{ color: primaryColor }}>
              {primaryStats[axis.key]}
            </strong>
            {secondaryStats && (
              <span class="font-mono text-[10px] ml-0.5" style={{ color: secondaryColor }}>
                /{secondaryStats[axis.key]}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
