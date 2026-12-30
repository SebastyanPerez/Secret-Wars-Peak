export interface LabelCandidate {
  key: string;
  kind: 'actor' | 'domain';
  domainId: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  priority: number;
  sealed?: boolean;
  highlighted?: boolean;
}

export interface PlacedLabel extends LabelCandidate {
  left: number;
  top: number;
  box: [number, number, number, number];
}

export function estimateLabelWidthPx(text: string, kind: 'actor' | 'domain'): number {
  const charPx = kind === 'actor' ? 6.6 : 7.2;
  const padPx = kind === 'actor' ? 16 : 22;
  return Math.round(text.length * charPx + padPx);
}

/**
 * Deterministic 2D AABB collision-free label placer for Battleworld territories and 3D scene characters.
 * Guarantees zero overlapping text pills at any zoom level on both 360px mobile phones and desktop monitors.
 */
export function computeFloatingLabelsLayout(
  candidates: readonly LabelCandidate[],
  viewportWidth: number,
  viewportHeight: number,
  padding = 4
): PlacedLabel[] {
  if (viewportWidth <= 0 || viewportHeight <= 0 || candidates.length === 0) {
    return [];
  }

  const sorted = [...candidates].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.domainId !== b.domainId) return a.domainId - b.domainId;
    return a.key.localeCompare(b.key);
  });

  const placed: PlacedLabel[] = [];
  const actorDomainsWithPlacedTags = new Set<number>();

  for (const cand of sorted) {
    // When character nameplates are visible over a zoomed-in domain, hide its redundant territory label
    if (cand.kind === 'domain' && actorDomainsWithPlacedTags.has(cand.domainId)) {
      continue;
    }

    const left = cand.x - cand.width * 0.5;
    const top = cand.kind === 'actor' ? cand.y - cand.height - 6 : cand.y;
    const box: [number, number, number, number] = [
      left - padding,
      top - padding,
      left + cand.width + padding,
      top + cand.height + padding,
    ];

    // Keep strictly inside screen margins
    if (
      box[0] < 2 ||
      box[1] < 2 ||
      box[2] > viewportWidth - 2 ||
      box[3] > viewportHeight - 2
    ) {
      continue;
    }

    let overlaps = false;
    for (let i = 0; i < placed.length; i++) {
      const other = placed[i].box;
      if (box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1]) {
        overlaps = true;
        break;
      }
    }

    if (!overlaps) {
      placed.push({
        ...cand,
        left,
        top,
        box,
      });
      if (cand.kind === 'actor') {
        actorDomainsWithPlacedTags.add(cand.domainId);
      }
    }
  }

  return placed;
}
