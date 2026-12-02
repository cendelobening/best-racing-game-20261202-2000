// The Ember Ridge circuit: a closed dirt loop through a volcanic ridge.
// The track is a Catmull-Rom spline through control points, sampled into a
// dense centreline. Everything else (surface tests, checkpoints, boost pads,
// the dirt shortcut, the bridge) is derived from that one centreline, so the
// track the car drives, the minimap and the ghost all agree with each other.

export const TRACK_HALF_WIDTH = 78;
export const BARRIER_MARGIN = 34;
export const TOTAL_LAPS = 3;

// Control points of the loop, clockwise, in world pixels. The loop has a long
// main straight along the bottom, a fast right-hand sweeper, a top straight
// that crosses the Ember River on a wooden bridge, a tight hairpin on the
// left, and an infield kink that leaves a dirt shortcut across the middle.
const CONTROL_POINTS = [
  { x: 988, y: 2356 }, // start / finish, main straight
  { x: 1900, y: 2660 },
  { x: 3040, y: 2698 },
  { x: 3952, y: 2470 },
  { x: 4446, y: 1900 }, // right sweeper
  { x: 4351, y: 1235 },
  { x: 3762, y: 817 },
  { x: 2850, y: 684 }, // top straight, over the river bridge
  { x: 2128, y: 741 },
  { x: 1558, y: 988 }, // hairpin approach
  { x: 1254, y: 1444 }, // hairpin apex, the slowest corner on the lap
  { x: 1634, y: 1824 },
  { x: 2318, y: 1710 },
  { x: 2812, y: 1938 }, // infield kink
  { x: 2242, y: 2204 },
  { x: 1520, y: 2204 },
];

// Boost pads sit on the two straights: one on the main straight (the safe
// line) and one on the top straight, just past the bridge.
const BOOST_CENTRELINE = [0.055, 0.42];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Sample the closed spline into a dense centreline of points with tangents. */
function sampleCentreline() {
  const points = [];
  const count = CONTROL_POINTS.length;
  const stepsPerSpan = 24;
  for (let span = 0; span < count; span += 1) {
    const p0 = CONTROL_POINTS[(span - 1 + count) % count];
    const p1 = CONTROL_POINTS[span];
    const p2 = CONTROL_POINTS[(span + 1) % count];
    const p3 = CONTROL_POINTS[(span + 2) % count];
    for (let step = 0; step < stepsPerSpan; step += 1) {
      points.push(catmullRom(p0, p1, p2, p3, step / stepsPerSpan));
    }
  }
  // Tangent angle at each sample, from its neighbours.
  const total = points.length;
  for (let i = 0; i < total; i += 1) {
    const prev = points[(i - 1 + total) % total];
    const next = points[(i + 1) % total];
    points[i].angle = Math.atan2(next.y - prev.y, next.x - prev.x);
  }
  // Cumulative distance along the loop, for lap progress and ghost timing.
  let distance = 0;
  for (let i = 0; i < total; i += 1) {
    const prev = points[(i - 1 + total) % total];
    distance += Math.hypot(points[i].x - prev.x, points[i].y - prev.y);
    points[i].distance = distance;
  }
  return points;
}

export const CENTRELINE = sampleCentreline();
export const TRACK_LENGTH = CENTRELINE[CENTRELINE.length - 1].distance;

/** The start/finish point and heading, at the head of the main straight. */
export const START_POINT = { x: CENTRELINE[0].x, y: CENTRELINE[0].y, angle: CENTRELINE[0].angle };

/** Boost pads: world position, heading and half-extents along the track. */
export const BOOST_PADS = BOOST_CENTRELINE.map((fraction) => {
  const index = Math.floor(fraction * CENTRELINE.length) % CENTRELINE.length;
  const point = CENTRELINE[index];
  return { x: point.x, y: point.y, angle: point.angle, halfLength: 46, halfWidth: TRACK_HALF_WIDTH - 14 };
});

/**
 * The Ember River crosses the top straight diagonally; the bridge is the
 * short stretch of track that spans it. Stored as a line segment so the
 * renderer can draw water under the track and planks over it.
 */
export const RIVER = { x1: 2964, y1: 0, x2: 4085, y2: 1862 };
export const BRIDGE_FRACTION = 0.40;

/** The dirt shortcut: a chord across the infield that cuts the kink bulge,
 * from just after the hairpin exit to the run back toward the main straight.
 * Shorter than the loop's bulge, but dirt is slow — only worth it with speed. */
export const SHORTCUT = {
  from: { x: 1919, y: 1881 },
  to: { x: 2356, y: 2185 },
  halfWidth: 50,
};

/**
 * Find the centreline sample nearest to a world position, plus how far along
 * the loop that sample sits and how far off the centreline the position is.
 * A coarse stride search followed by a local refine keeps this cheap enough
 * to call every frame for the car, the ghost and the autopilot.
 */
export function nearestOnTrack(x, y) {
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < CENTRELINE.length; i += 8) {
    const dx = CENTRELINE[i].x - x;
    const dy = CENTRELINE[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestDistance) {
      bestDistance = d;
      bestIndex = i;
    }
  }
  for (let offset = -8; offset <= 8; offset += 1) {
    const i = (bestIndex + offset + CENTRELINE.length) % CENTRELINE.length;
    const dx = CENTRELINE[i].x - x;
    const dy = CENTRELINE[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestDistance) {
      bestDistance = d;
      bestIndex = i;
    }
  }
  const point = CENTRELINE[bestIndex];
  return {
    index: bestIndex,
    distanceAlong: point.distance,
    lateral: Math.sqrt(bestDistance),
    angle: point.angle,
    x: point.x,
    y: point.y,
  };
}

/** True when a world position is on the dirt ribbon of the track. */
export function isOnTrack(x, y) {
  return nearestOnTrack(x, y).lateral <= TRACK_HALF_WIDTH;
}

/** True when a world position is on the dirt shortcut chord. */
export function isOnShortcut(x, y) {
  const dx = SHORTCUT.to.x - SHORTCUT.from.x;
  const dy = SHORTCUT.to.y - SHORTCUT.from.y;
  const lengthSquared = dx * dx + dy * dy;
  let t = ((x - SHORTCUT.from.x) * dx + (y - SHORTCUT.from.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  const closestX = SHORTCUT.from.x + dx * t;
  const closestY = SHORTCUT.from.y + dy * t;
  return Math.hypot(x - closestX, y - closestY) <= SHORTCUT.halfWidth;
}

/** True when a world position overlaps a boost pad. */
export function boostPadAt(x, y) {
  for (const pad of BOOST_PADS) {
    const dx = x - pad.x;
    const dy = y - pad.y;
    const along = dx * Math.cos(pad.angle) + dy * Math.sin(pad.angle);
    const across = -dx * Math.sin(pad.angle) + dy * Math.cos(pad.angle);
    if (Math.abs(along) <= pad.halfLength && Math.abs(across) <= pad.halfWidth) return pad;
  }
  return null;
}

/** Centreline point a given fraction around the loop (0..1), for lookahead. */
export function pointAtFraction(fraction) {
  const wrapped = ((fraction % 1) + 1) % 1;
  const index = Math.floor(wrapped * CENTRELINE.length) % CENTRELINE.length;
  return CENTRELINE[index];
}

/** World bounds of the whole circuit, for the minimap and camera clamps. */
export const WORLD_BOUNDS = { minX: 720, minY: 220, maxX: 4870, maxY: 3120 };
