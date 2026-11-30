/**
 * Where the topics sit in the Step 2 box, and how phones share one screen between Step 1 and the box.
 * Pure logic (no DOM), so it is unit-tested in node. Units: px.
 */

/** One place in the list: its top left corner and size. */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The pills' stamp shadow (right and bottom) needs this much room. */
const SHADOW = 4;

/** Phones: two columns of pills. One row takes `row` px with its gap (the box's height in PriorityBox uses it too). */
export const PHONE_LIST = { columns: 2, row: 54, gap: 6, pad: 6 };
/**
 * Phones: Step 1's bubbles. `min`: smaller than this, the longest names no longer fit. `density`: how much of the
 * field they may cover and still move about. `room`: the field's height per bubble at the smallest size.
 */
const PHONE_BUBBLES = { max: 116, min: 68, gap: 5, wall: 10, density: 0.62, room: 22 };

/** Tablets and desktops: pill sizes. Under `min` high, two columns take over if their pills are `minWidth` wide. */
const PILL = { min: 40, max: 62, minWidth: 165, maxWidth: 680 };

/** Places in use: every topic in the box, plus the next free place while any topic is left. */
export const placesFor = (picked: number, total: number) => Math.min(picked + 1, total);

/** Phones: how many rows of pills the box has. */
export const phoneBoxRows = (picked: number, total: number) => Math.max(1, Math.ceil(placesFor(picked, total) / PHONE_LIST.columns));

/** Phones: the least height Step 1's field may have (on a very short screen the page scrolls instead). */
export const phoneFieldMin = (total: number) => Math.max(100, total * PHONE_BUBBLES.room);

/** Phones: the bubble size for all `total` bubbles in Step 1's field. They make room as the box gets more rows. */
export function phoneBubble(width: number, height: number, total: number): number {
  const { max, min, gap, wall, density } = PHONE_BUBBLES;
  const byArea = 2 * (Math.sqrt((width * height * density) / (Math.max(1, total) * Math.PI)) - gap);
  return Math.max(min, Math.min(max, byArea, height - 2 * wall - 1, width / 3 - 31));
}

/** Phones: pills in two columns, read left to right. `width` is the inside of the box. */
export function phoneSpots(width: number, places: number): Spot[] {
  if (width <= 0) return [];
  const { columns, row, gap, pad } = PHONE_LIST;
  const w = (width - pad * 2 - gap * (columns - 1)) / columns - SHADOW;
  return Array.from({ length: places }, (_, i) => ({
    x: pad + (i % columns) * (w + SHADOW + gap),
    y: pad - SHADOW / 2 + Math.floor(i / columns) * row,
    w,
    h: row - gap,
  }));
}

/**
 * Tablets and desktops: one column, top to bottom, sharing the height (or two columns when the box is too short
 * for that). `width` and `height` are the inside of the box.
 */
export function boxSpots(width: number, height: number, places: number): Spot[] {
  if (width <= 0 || height <= 0 || places <= 0) return [];
  const pad = width < 300 || height < 420 ? 12 : 18;
  const gap = Math.max(6, Math.min(14, height * 0.018));
  const cell = (columns: number) => {
    const rows = Math.ceil(places / columns);
    return { columns, rows, h: (height - pad * 2 - SHADOW - gap * (rows - 1)) / rows };
  };
  let { columns, rows, h } = cell(1);
  const gapX = gap + SHADOW;
  const half = (width - pad * 2 - SHADOW - gapX) / 2;
  if (h < PILL.min && half >= PILL.minWidth) ({ columns, rows, h } = cell(2));
  h = Math.min(PILL.max, h);
  const w = Math.min(PILL.maxWidth, (width - pad * 2 - SHADOW - gapX * (columns - 1)) / columns);
  const left = (width - SHADOW - w * columns - gapX * (columns - 1)) / 2;
  // A tall box: the pills spread out a little, then sit in the middle.
  const gapY = rows > 1 ? Math.max(gap, Math.min(26, (height - pad * 2 - SHADOW - h * rows) / (rows - 1))) : gap;
  const top = (height - SHADOW - h * rows - gapY * (rows - 1)) / 2;
  return Array.from({ length: places }, (_, i) => ({
    x: left + (i % columns) * (w + gapX),
    y: top + Math.floor(i / columns) * (h + gapY),
    w,
    h,
  }));
}

/** The place (0-based, among the first `count`) whose middle is closest to a point. */
export function nearestSpot(spots: readonly Spot[], x: number, y: number, count: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < Math.min(count, spots.length); i++) {
    const s = spots[i]!;
    // Inside a pill's width only the height matters, so the whole pill is its own drop area.
    const dx = Math.max(s.x - x, 0, x - (s.x + s.w));
    const distance = Math.hypot(dx, s.y + s.h / 2 - y);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

/** The list with `key` moved to position `to` (0-based, kept in range). The others keep their order. */
export function moveKey(list: readonly string[], key: string, to: number): string[] {
  if (!list.includes(key)) return [...list];
  const rest = list.filter((k) => k !== key);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, key);
  return rest;
}
