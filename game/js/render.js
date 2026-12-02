// Rendering for Ember Ridge Rally: the dusk world, the dirt circuit, the
// cars, the particles, and every screen (title, countdown, race HUD, finish).
// All art is drawn shapes on one canvas; there are no image assets.

import {
  BOOST_PADS,
  BRIDGE_FRACTION,
  CENTRELINE,
  RIVER,
  SHORTCUT,
  START_POINT,
  TOTAL_LAPS,
  TRACK_HALF_WIDTH,
  TRACK_LENGTH,
  WORLD_BOUNDS,
  pointAtFraction,
} from './track.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_FINISH = 'finish';
export const SCREEN_PAUSED = 'paused';

const VIEW_WIDTH = 1280;
const VIEW_HEIGHT = 800;
const CAMERA_ZOOM = 0.72;

/** A camera that follows the car and converts screen points to world points. */
export function createCamera() {
  return {
    x: START_POINT.x,
    y: START_POINT.y,
    zoom: CAMERA_ZOOM,
    shake: 0,
    shakeX: 0,
    shakeY: 0,
  };
}

export function cameraScreenToWorld(camera, screenX, screenY) {
  const centreX = VIEW_WIDTH / 2;
  const centreY = VIEW_HEIGHT / 2;
  return {
    x: camera.x + (screenX - centreX) / camera.zoom,
    y: camera.y + (screenY - centreY) / camera.zoom,
  };
}

export function cameraFollow(camera, targetX, targetY, dt) {
  const follow = 1 - Math.pow(0.001, dt);
  camera.x += (targetX - camera.x) * follow;
  camera.y += (targetY - camera.y) * follow;
  if (camera.shake > 0) {
    camera.shake = Math.max(0, camera.shake - dt * 2.2);
    camera.shakeX = (Math.random() * 2 - 1) * camera.shake * 14;
    camera.shakeY = (Math.random() * 2 - 1) * camera.shake * 14;
  } else {
    camera.shakeX = 0;
    camera.shakeY = 0;
  }
}

/** Dust, skid marks, embers and the boost flash live here. */
export function createEffects() {
  return {
    skids: [],
    dust: [],
    embers: [],
    flash: 0,
    flashColor: 'rgba(120, 220, 255, 1)',
  };
}

export function addSkidMark(effects, x, y, angle) {
  effects.skids.push({ x, y, angle, alpha: 0.55 });
  if (effects.skids.length > 700) effects.skids.splice(0, effects.skids.length - 700);
}

export function addDust(effects, x, y, velocityX, velocityY, count) {
  for (let i = 0; i < count; i += 1) {
    effects.dust.push({
      x: x + (Math.random() * 2 - 1) * 12,
      y: y + (Math.random() * 2 - 1) * 12,
      velocityX: velocityX * 0.12 + (Math.random() * 2 - 1) * 26,
      velocityY: velocityY * 0.12 + (Math.random() * 2 - 1) * 26,
      radius: 4 + Math.random() * 7,
      life: 0.7 + Math.random() * 0.5,
      maxLife: 1.2,
    });
  }
  if (effects.dust.length > 420) effects.dust.splice(0, effects.dust.length - 420);
}

export function updateEffects(effects, dt, random) {
  for (const particle of effects.dust) {
    particle.x += particle.velocityX * dt;
    particle.y += particle.velocityY * dt;
    particle.life -= dt;
    particle.radius += 14 * dt;
  }
  effects.dust = effects.dust.filter((particle) => particle.life > 0);
  for (const skid of effects.skids) skid.alpha = Math.max(0.12, skid.alpha - dt * 0.02);
  if (effects.flash > 0) effects.flash = Math.max(0, effects.flash - dt * 3);
  // Glowing embers drift up across the whole ridge, respawning at the bottom.
  while (effects.embers.length < 46) {
    effects.embers.push({
      x: random() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) + WORLD_BOUNDS.minX,
      y: random() * (WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY) + WORLD_BOUNDS.minY,
      speed: 12 + random() * 26,
      size: 1.5 + random() * 2.5,
      phase: random() * Math.PI * 2,
    });
  }
  for (const ember of effects.embers) {
    ember.y -= ember.speed * dt;
    ember.phase += dt * 2;
    if (ember.y < WORLD_BOUNDS.minY) {
      ember.y = WORLD_BOUNDS.maxY;
      ember.x = random() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) + WORLD_BOUNDS.minX;
    }
  }
}

/** Format seconds as M:SS.cc for the HUD. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.--';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(2).padStart(5, '0')}`;
}

/** Rank from total race time: S is a genuinely quick run, C is a finish.
 * The reference autopilot runs about 2:02, so S needs a near-perfect run
 * with the boost pads and the shortcut; a steady first finish lands B. */
export function rankForTime(totalSeconds) {
  if (totalSeconds <= 125) return 'S';
  if (totalSeconds <= 150) return 'A';
  if (totalSeconds <= 185) return 'B';
  return 'C';
}

const RANK_COLORS = { S: '#ffd94a', A: '#7ee787', B: '#6ec3ff', C: '#d8b4fe' };

function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function drawSky(context, camera) {
  const gradient = context.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  gradient.addColorStop(0, '#1b1033');
  gradient.addColorStop(0.45, '#4a1e3f');
  gradient.addColorStop(0.75, '#8a2f2a');
  gradient.addColorStop(1, '#c65a2e');
  context.fillStyle = gradient;
  context.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  // A low sun sinking behind the ridge, drawn in screen space.
  const sunX = VIEW_WIDTH * 0.78;
  const sunY = VIEW_HEIGHT * 0.30;
  const glow = context.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.95)');
  glow.addColorStop(0.35, 'rgba(255, 120, 50, 0.55)');
  glow.addColorStop(1, 'rgba(255, 90, 40, 0)');
  context.fillStyle = glow;
  context.fillRect(sunX - 200, sunY - 200, 400, 400);
  context.fillStyle = '#ffd27a';
  context.beginPath();
  context.arc(sunX, sunY, 34, 0, Math.PI * 2);
  context.fill();
  // Distant volcano silhouettes, parallaxed a little against the camera.
  context.fillStyle = '#241534';
  const offsetX = (camera.x - 1450) * 0.04;
  const offsetY = (camera.y - 850) * 0.03;
  context.beginPath();
  context.moveTo(-40 - offsetX, VIEW_HEIGHT);
  context.lineTo(180 - offsetX, 430 - offsetY);
  context.lineTo(300 - offsetX, 560 - offsetY);
  context.lineTo(430 - offsetX, VIEW_HEIGHT);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(980 - offsetX, VIEW_HEIGHT);
  context.lineTo(1150 - offsetX, 400 - offsetY);
  context.lineTo(1290 - offsetX, 540 - offsetY);
  context.lineTo(1420 - offsetX, VIEW_HEIGHT);
  context.closePath();
  context.fill();
  // The volcano's glowing crater.
  context.fillStyle = '#ff7a2a';
  context.beginPath();
  context.moveTo(1128 - offsetX, 452 - offsetY);
  context.lineTo(1150 - offsetX, 400 - offsetY);
  context.lineTo(1172 - offsetX, 452 - offsetY);
  context.closePath();
  context.fill();
}

function drawGround(context, camera) {
  context.save();
  context.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
  context.scale(camera.zoom, camera.zoom);
  context.translate(-camera.x + camera.shakeX, -camera.y + camera.shakeY);
  // Scrub ground: dark olive-brown with a few rocky patches. The rect is
  // far wider than the circuit so the camera never sees past its edge.
  context.fillStyle = '#3a2f22';
  context.fillRect(WORLD_BOUNDS.minX - 2200, WORLD_BOUNDS.minY - 2200, WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX + 4400, WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY + 4400);
  context.fillStyle = '#41351f';
  for (let i = 0; i < 40; i += 1) {
    const px = WORLD_BOUNDS.minX + ((i * 613) % (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX));
    const py = WORLD_BOUNDS.minY + ((i * 347) % (WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY));
    context.beginPath();
    context.ellipse(px, py, 60 + (i % 5) * 22, 34 + (i % 3) * 14, (i % 7) * 0.4, 0, Math.PI * 2);
    context.fill();
  }
  // The Ember River, a dark blue band the top straight crosses on a bridge.
  context.strokeStyle = '#1d4e6b';
  context.lineWidth = 64;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(RIVER.x1, RIVER.y1);
  context.lineTo(RIVER.x2, RIVER.y2);
  context.stroke();
  context.strokeStyle = '#2f7ea6';
  context.lineWidth = 46;
  context.beginPath();
  context.moveTo(RIVER.x1, RIVER.y1);
  context.lineTo(RIVER.x2, RIVER.y2);
  context.stroke();
  context.restore();
}

function trackOutlinePath(context, offset) {
  context.beginPath();
  for (let i = 0; i < CENTRELINE.length; i += 1) {
    const point = CENTRELINE[i];
    const nx = -Math.sin(point.angle);
    const ny = Math.cos(point.angle);
    const x = point.x + nx * offset;
    const y = point.y + ny * offset;
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
}

function drawTrack(context, camera, effects) {
  context.save();
  context.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
  context.scale(camera.zoom, camera.zoom);
  context.translate(-camera.x + camera.shakeX, -camera.y + camera.shakeY);

  // The dirt shortcut chord, drawn under the track as packed dirt.
  context.strokeStyle = '#6b4a26';
  context.lineWidth = SHORTCUT.halfWidth * 2;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(SHORTCUT.from.x, SHORTCUT.from.y);
  context.lineTo(SHORTCUT.to.x, SHORTCUT.to.y);
  context.stroke();
  context.strokeStyle = '#8a6234';
  context.lineWidth = SHORTCUT.halfWidth * 2 - 14;
  context.beginPath();
  context.moveTo(SHORTCUT.from.x, SHORTCUT.from.y);
  context.lineTo(SHORTCUT.to.x, SHORTCUT.to.y);
  context.stroke();
  context.fillStyle = '#e8c25a';
  context.font = 'bold 26px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillText('DIRT SHORTCUT', (SHORTCUT.from.x + SHORTCUT.to.x) / 2, (SHORTCUT.from.y + SHORTCUT.to.y) / 2 - 52);

  // The ribbon: dark edge, packed-dirt body, lighter centre wear.
  trackOutlinePath(context, TRACK_HALF_WIDTH + 10);
  context.fillStyle = '#241708';
  context.fill();
  trackOutlinePath(context, TRACK_HALF_WIDTH);
  context.fillStyle = '#7a5230';
  context.fill();
  trackOutlinePath(context, TRACK_HALF_WIDTH - 16);
  context.fillStyle = '#8d6338';
  context.fill();

  // Centre dashed line, following the spline.
  context.strokeStyle = 'rgba(240, 210, 140, 0.55)';
  context.lineWidth = 4;
  context.setLineDash([26, 34]);
  context.beginPath();
  for (let i = 0; i < CENTRELINE.length; i += 1) {
    if (i === 0) context.moveTo(CENTRELINE[i].x, CENTRELINE[i].y);
    else context.lineTo(CENTRELINE[i].x, CENTRELINE[i].y);
  }
  context.closePath();
  context.stroke();
  context.setLineDash([]);

  // Boost pads: glowing cyan chevrons on the two straights.
  for (const pad of BOOST_PADS) {
    context.save();
    context.translate(pad.x, pad.y);
    context.rotate(pad.angle);
    context.fillStyle = 'rgba(60, 220, 255, 0.30)';
    context.fillRect(-pad.halfLength, -pad.halfWidth, pad.halfLength * 2, pad.halfWidth * 2);
    context.fillStyle = '#5ee6ff';
    for (let i = -1; i <= 1; i += 1) {
      const cx = i * 28;
      context.beginPath();
      context.moveTo(cx - 12, -pad.halfWidth + 10);
      context.lineTo(cx + 12, 0);
      context.lineTo(cx - 12, pad.halfWidth - 10);
      context.lineTo(cx - 2, 0);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  // The bridge: wooden planks laid over the track where it spans the river.
  const bridgePoint = pointAtFraction(BRIDGE_FRACTION);
  context.save();
  context.translate(bridgePoint.x, bridgePoint.y);
  context.rotate(bridgePoint.angle);
  context.fillStyle = '#5d3a1a';
  context.fillRect(-70, -TRACK_HALF_WIDTH - 4, 140, (TRACK_HALF_WIDTH + 4) * 2);
  context.strokeStyle = '#3d2410';
  context.lineWidth = 3;
  for (let i = -6; i <= 6; i += 1) {
    context.beginPath();
    context.moveTo(i * 11, -TRACK_HALF_WIDTH - 4);
    context.lineTo(i * 11, TRACK_HALF_WIDTH + 4);
    context.stroke();
  }
  context.restore();

  // Start / finish: a checkered line across the track at the start point.
  context.save();
  context.translate(START_POINT.x, START_POINT.y);
  context.rotate(START_POINT.angle);
  const square = 13;
  for (let row = -6; row < 6; row += 1) {
    for (let col = -1; col < 1; col += 1) {
      context.fillStyle = (row + col) % 2 === 0 ? '#f5f0e6' : '#14100c';
      context.fillRect(col * square, row * square, square, square);
    }
  }
  context.restore();

  // Skid marks that persist where cars have drifted.
  for (const skid of effects.skids) {
    context.save();
    context.translate(skid.x, skid.y);
    context.rotate(skid.angle);
    context.fillStyle = `rgba(20, 12, 6, ${skid.alpha})`;
    context.fillRect(-16, -3, 32, 6);
    context.restore();
  }

  // Dust puffs.
  for (const particle of effects.dust) {
    context.fillStyle = `rgba(190, 160, 110, ${Math.max(0, particle.life / particle.maxLife) * 0.45})`;
    context.beginPath();
    context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
    context.fill();
  }

  // Glowing embers drifting over the ridge.
  for (const ember of effects.embers) {
    const glow = 0.5 + 0.5 * Math.sin(ember.phase);
    context.fillStyle = `rgba(255, ${120 + Math.floor(60 * glow)}, 40, ${0.35 + 0.5 * glow})`;
    context.beginPath();
    context.arc(ember.x, ember.y, ember.size, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawCarShape(context, car, color, ghost) {
  context.save();
  context.translate(car.x, car.y);
  context.rotate(car.angle);
  context.globalAlpha = ghost ? 0.55 : 1;
  // Shadow.
  context.fillStyle = 'rgba(0, 0, 0, 0.35)';
  context.beginPath();
  context.ellipse(3, 5, CAR_LENGTH / 2 + 3, CAR_WIDTH / 2 + 3, 0, 0, Math.PI * 2);
  context.fill();
  // Body: a rally coupe silhouette with a spoiler and a roof stripe.
  context.fillStyle = color;
  roundRect(context, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 8);
  context.fill();
  context.fillStyle = 'rgba(255, 255, 255, 0.25)';
  roundRect(context, -CAR_LENGTH / 2 + 6, -CAR_WIDTH / 2 + 3, CAR_LENGTH - 22, 6, 3);
  context.fill();
  context.fillStyle = '#101826';
  roundRect(context, -6, -CAR_WIDTH / 2 + 4, 16, CAR_WIDTH - 8, 4);
  context.fill();
  context.fillStyle = '#1c1c1c';
  context.fillRect(CAR_LENGTH / 2 - 10, -CAR_WIDTH / 2 - 3, 6, CAR_WIDTH + 6);
  // Headlights.
  context.fillStyle = '#ffe9a8';
  context.fillRect(CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 + 3, 3, 5);
  context.fillRect(CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 8, 3, 5);
  // Wheels.
  context.fillStyle = '#0c0c0c';
  for (const [wx, wy] of [[-14, -CAR_WIDTH / 2 - 2], [14, -CAR_WIDTH / 2 - 2], [-14, CAR_WIDTH / 2 - 2], [14, CAR_WIDTH / 2 - 2]]) {
    context.fillRect(wx - 7, wy, 14, 5);
  }
  context.restore();
}

function drawCars(context, camera, car, ghostCar) {
  context.save();
  context.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
  context.scale(camera.zoom, camera.zoom);
  context.translate(-camera.x + camera.shakeX, -camera.y + camera.shakeY);
  if (ghostCar) drawCarShape(context, ghostCar, '#8a5cff', true);
  drawCarShape(context, car, '#ff4a3d', false);
  context.restore();
}

function drawSpeedLines(context, speedKmh) {
  if (speedKmh < 150) return;
  const strength = Math.min(0.5, (speedKmh - 150) / 400);
  context.save();
  context.strokeStyle = `rgba(255, 255, 255, ${strength})`;
  context.lineWidth = 2;
  for (let i = 0; i < 14; i += 1) {
    const angle = (i / 14) * Math.PI * 2;
    const x1 = VIEW_WIDTH / 2 + Math.cos(angle) * 430;
    const y1 = VIEW_HEIGHT / 2 + Math.sin(angle) * 300;
    const x2 = VIEW_WIDTH / 2 + Math.cos(angle) * 560;
    const y2 = VIEW_HEIGHT / 2 + Math.sin(angle) * 390;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }
  context.restore();
}

function drawMinimap(context, car, ghostCar, raceProgress) {
  const mapWidth = 230;
  const mapHeight = 150;
  const mapX = VIEW_WIDTH - mapWidth - 18;
  const mapY = VIEW_HEIGHT - mapHeight - 18;
  const scaleX = mapWidth / (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX);
  const scaleY = mapHeight / (WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY);
  const toMap = (x, y) => ({ x: mapX + (x - WORLD_BOUNDS.minX) * scaleX, y: mapY + (y - WORLD_BOUNDS.minY) * scaleY });
  context.save();
  context.fillStyle = 'rgba(12, 8, 18, 0.72)';
  roundRect(context, mapX - 8, mapY - 8, mapWidth + 16, mapHeight + 16, 10);
  context.fill();
  context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  context.lineWidth = 1;
  roundRect(context, mapX - 8, mapY - 8, mapWidth + 16, mapHeight + 16, 10);
  context.stroke();
  // Track outline.
  context.strokeStyle = '#c9a06a';
  context.lineWidth = 5;
  context.lineJoin = 'round';
  context.beginPath();
  for (let i = 0; i < CENTRELINE.length; i += 1) {
    const p = toMap(CENTRELINE[i].x, CENTRELINE[i].y);
    if (i === 0) context.moveTo(p.x, p.y);
    else context.lineTo(p.x, p.y);
  }
  context.closePath();
  context.stroke();
  // Start line tick.
  const start = toMap(START_POINT.x, START_POINT.y);
  context.fillStyle = '#ffffff';
  context.fillRect(start.x - 3, start.y - 3, 6, 6);
  // Ghost dot, then the player dot on top.
  if (ghostCar) {
    const g = toMap(ghostCar.x, ghostCar.y);
    context.fillStyle = '#b79cff';
    context.beginPath();
    context.arc(g.x, g.y, 4, 0, Math.PI * 2);
    context.fill();
  }
  const p = toMap(car.x, car.y);
  context.fillStyle = '#ff4a3d';
  context.beginPath();
  context.arc(p.x, p.y, 5, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = '#ffffff';
  context.lineWidth = 1.5;
  context.beginPath();
  context.arc(p.x, p.y, 5, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = '#ffffff';
  context.font = 'bold 13px system-ui, sans-serif';
  context.textAlign = 'left';
  context.fillText('EMBER RIDGE', mapX, mapY - 14);
  context.restore();
}

function drawHud(context, state) {
  const { lap, raceTime, bestLap, speed, ghostDelta, screen } = state;
  context.save();
  context.textBaseline = 'alphabetic';
  // Lap, top left, big enough to read at thumbnail size.
  context.fillStyle = 'rgba(12, 8, 18, 0.66)';
  roundRect(context, 16, 14, 250, 108, 12);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = 'bold 15px system-ui, sans-serif';
  context.textAlign = 'left';
  context.fillText('LAP', 32, 38);
  context.font = 'bold 52px system-ui, sans-serif';
  context.fillText(`${Math.min(lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 32, 92);
  context.font = 'bold 16px system-ui, sans-serif';
  context.fillStyle = '#ffd27a';
  context.fillText(`TIME ${formatTime(raceTime)}`, 32, 114);
  // Speed, top right, the biggest number on the screen.
  context.fillStyle = 'rgba(12, 8, 18, 0.66)';
  roundRect(context, VIEW_WIDTH - 266, 14, 250, 108, 12);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = 'bold 15px system-ui, sans-serif';
  context.textAlign = 'right';
  context.fillText('SPEED', VIEW_WIDTH - 32, 38);
  context.font = 'bold 52px system-ui, sans-serif';
  context.fillText(`${speed}`, VIEW_WIDTH - 32, 92);
  context.font = 'bold 16px system-ui, sans-serif';
  context.fillStyle = '#ffd27a';
  context.fillText('km/h', VIEW_WIDTH - 32, 114);
  // Best lap + ghost gap, top centre.
  context.fillStyle = 'rgba(12, 8, 18, 0.66)';
  roundRect(context, VIEW_WIDTH / 2 - 150, 14, 300, 62, 12);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = 'bold 15px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillText(`BEST LAP  ${formatTime(bestLap)}`, VIEW_WIDTH / 2, 38);
  if (ghostDelta !== null && ghostDelta !== undefined && screen === SCREEN_RACE) {
    context.fillStyle = ghostDelta <= 0 ? '#7ee787' : '#ff8a7a';
    context.font = 'bold 17px system-ui, sans-serif';
    context.fillText(ghostDelta <= 0 ? `GHOST  ${ghostDelta.toFixed(2)}s AHEAD` : `GHOST  +${ghostDelta.toFixed(2)}s`, VIEW_WIDTH / 2, 62);
  } else {
    context.fillStyle = '#b79cff';
    context.font = 'bold 15px system-ui, sans-serif';
    context.fillText('GHOST: YOUR BEST LAP', VIEW_WIDTH / 2, 62);
  }
  // Controls hint, bottom left.
  context.fillStyle = 'rgba(12, 8, 18, 0.55)';
  roundRect(context, 16, VIEW_HEIGHT - 46, 470, 30, 8);
  context.fill();
  context.fillStyle = '#e8e0d0';
  context.font = '13px system-ui, sans-serif';
  context.textAlign = 'left';
  context.fillText('Arrows / WASD drive · R reset to track (+3s) · P pause · M mute', 28, VIEW_HEIGHT - 26);
  context.restore();
}

function drawCountdown(context, countText) {
  context.save();
  context.textAlign = 'center';
  context.fillStyle = countText === 'GO!' ? '#7ee787' : '#ffffff';
  context.font = 'bold 120px system-ui, sans-serif';
  context.shadowColor = 'rgba(0, 0, 0, 0.6)';
  context.shadowBlur = 24;
  context.fillText(countText, VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 40);
  context.restore();
}

function drawTitleScreen(context, state) {
  context.save();
  context.fillStyle = 'rgba(10, 6, 20, 0.55)';
  context.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  context.textAlign = 'center';
  context.fillStyle = '#ffd27a';
  context.font = 'bold 26px system-ui, sans-serif';
  context.fillText('A DIRT-TRACK RALLY AT DUSK', VIEW_WIDTH / 2, 130);
  context.fillStyle = '#ffffff';
  context.font = 'bold 84px system-ui, sans-serif';
  context.shadowColor = 'rgba(255, 90, 40, 0.55)';
  context.shadowBlur = 30;
  context.fillText('EMBER RIDGE', VIEW_WIDTH / 2, 225);
  context.fillText('RALLY', VIEW_WIDTH / 2, 310);
  context.shadowBlur = 0;
  context.fillStyle = '#e8e0d0';
  context.font = '20px system-ui, sans-serif';
  context.fillText('3 laps around a volcanic ridge. Beat your ghost. Mind the hairpin.', VIEW_WIDTH / 2, 350);
  // How-to panel.
  context.fillStyle = 'rgba(12, 8, 18, 0.78)';
  roundRect(context, VIEW_WIDTH / 2 - 330, 380, 660, 168, 14);
  context.fill();
  context.strokeStyle = 'rgba(255, 210, 122, 0.5)';
  context.lineWidth = 2;
  roundRect(context, VIEW_WIDTH / 2 - 330, 380, 660, 168, 14);
  context.stroke();
  context.fillStyle = '#ffffff';
  context.font = 'bold 17px system-ui, sans-serif';
  context.textAlign = 'left';
  const lines = [
    'DRIVE  Arrows or WASD — steer early, brake late into the hairpin.',
    'BOOST  Cyan pads launch you past 240 km/h — the top-straight pad is the fast line.',
    'SHORTCUT  The dirt chord cuts the kink, but dirt is slow — only take it with speed.',
    'GHOST  The purple car is your best lap. Beat it and it learns your new line.',
    'RESET  R puts you back on the track and costs 3 seconds.',
  ];
  lines.forEach((line, i) => {
    context.fillText(line, VIEW_WIDTH / 2 - 308, 412 + i * 26);
  });
  // Start button.
  context.fillStyle = '#ff4a3d';
  roundRect(context, VIEW_WIDTH / 2 - 130, 580, 260, 64, 12);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = 'bold 28px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillText('START RACE', VIEW_WIDTH / 2, 622);
  context.fillStyle = '#b8a888';
  context.font = '15px system-ui, sans-serif';
  context.fillText('or press Enter / Space', VIEW_WIDTH / 2, 672);
  if (state.bestLap) {
    context.fillStyle = '#ffd27a';
    context.font = 'bold 18px system-ui, sans-serif';
    context.fillText(`Best lap so far: ${formatTime(state.bestLap)}`, VIEW_WIDTH / 2, 706);
  }
  context.restore();
}

function drawFinishScreen(context, state) {
  context.save();
  context.fillStyle = 'rgba(10, 6, 20, 0.62)';
  context.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  context.textAlign = 'center';
  context.fillStyle = '#7ee787';
  context.font = 'bold 72px system-ui, sans-serif';
  context.fillText('FINISH!', VIEW_WIDTH / 2, 170);
  context.fillStyle = '#ffffff';
  context.font = 'bold 26px system-ui, sans-serif';
  context.fillText('3 laps of Ember Ridge complete', VIEW_WIDTH / 2, 214);
  // Result card.
  context.fillStyle = 'rgba(12, 8, 18, 0.82)';
  roundRect(context, VIEW_WIDTH / 2 - 300, 250, 600, 230, 14);
  context.fill();
  context.strokeStyle = 'rgba(255, 210, 122, 0.5)';
  context.lineWidth = 2;
  roundRect(context, VIEW_WIDTH / 2 - 300, 250, 600, 230, 14);
  context.stroke();
  context.fillStyle = '#ffffff';
  context.font = 'bold 20px system-ui, sans-serif';
  context.textAlign = 'left';
  context.fillText('TOTAL TIME', VIEW_WIDTH / 2 - 268, 300);
  context.fillText('BEST LAP', VIEW_WIDTH / 2 - 268, 352);
  context.fillText('RANK', VIEW_WIDTH / 2 - 268, 404);
  context.textAlign = 'right';
  context.font = 'bold 34px system-ui, sans-serif';
  context.fillText(formatTime(state.totalTime), VIEW_WIDTH / 2 + 268, 302);
  context.fillText(formatTime(state.bestLap), VIEW_WIDTH / 2 + 268, 354);
  const rank = rankForTime(state.totalTime);
  context.fillStyle = RANK_COLORS[rank];
  context.font = 'bold 44px system-ui, sans-serif';
  context.fillText(rank, VIEW_WIDTH / 2 + 268, 410);
  context.fillStyle = '#b8a888';
  context.font = '15px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillText(rank === 'S' ? 'S — a ridge-master run. The ghost never stood a chance.' : rank === 'A' ? 'A — quick and clean. The hairpin is yours now.' : rank === 'B' ? 'B — solid. Brake later, trust the drift.' : 'C — you finished! Now chase the ghost.', VIEW_WIDTH / 2, 452);
  // Restart button.
  context.fillStyle = '#ff4a3d';
  roundRect(context, VIEW_WIDTH / 2 - 130, 520, 260, 64, 12);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = 'bold 28px system-ui, sans-serif';
  context.fillText('RACE AGAIN', VIEW_WIDTH / 2, 562);
  context.fillStyle = '#b8a888';
  context.font = '15px system-ui, sans-serif';
  context.fillText('or press R', VIEW_WIDTH / 2, 612);
  context.restore();
}

function drawPausedScreen(context) {
  context.save();
  context.fillStyle = 'rgba(10, 6, 20, 0.6)';
  context.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  context.fillStyle = '#ffffff';
  context.font = 'bold 56px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillText('PAUSED', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 10);
  context.font = '20px system-ui, sans-serif';
  context.fillStyle = '#e8e0d0';
  context.fillText('Press P to keep racing', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 30);
  context.restore();
}

/** The clickable buttons on the title and finish screens (canvas pixels). */
export function screenButtons(screen) {
  if (screen === SCREEN_TITLE) return { start: { x: VIEW_WIDTH / 2 - 130, y: 580, width: 260, height: 64 } };
  if (screen === SCREEN_FINISH) return { restart: { x: VIEW_WIDTH / 2 - 130, y: 520, width: 260, height: 64 } };
  return {};
}

export function pointInButton(button, x, y) {
  return x >= button.x && x <= button.x + button.width && y >= button.y && y <= button.y + button.height;
}

/**
 * Draw one frame. `state` carries the car, ghost, effects, camera, HUD
 * numbers and the current screen; the world is always drawn underneath so
 * the title and finish screens sit on top of the live circuit.
 */
export function renderFrame(context, state) {
  context.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawSky(context, state.camera);
  drawGround(context, state.camera);
  drawTrack(context, state.camera, state.effects);
  drawCars(context, state.camera, state.car, state.ghostCar);
  if (state.screen === SCREEN_RACE || state.screen === SCREEN_COUNTDOWN) {
    drawSpeedLines(context, state.speed);
  }
  if (state.screen === SCREEN_RACE || state.screen === SCREEN_COUNTDOWN || state.screen === SCREEN_PAUSED) {
    drawHud(context, state);
    drawMinimap(context, state.car, state.ghostCar, state.raceProgress);
  }
  if (state.screen === SCREEN_COUNTDOWN) drawCountdown(context, state.countdownText);
  if (state.screen === SCREEN_TITLE) {
    drawHud(context, { ...state, lap: 1, raceTime: 0, speed: 0, ghostDelta: null });
    drawTitleScreen(context, state);
  }
  if (state.screen === SCREEN_FINISH) drawFinishScreen(context, state);
  if (state.screen === SCREEN_PAUSED) drawPausedScreen(context);
  // Boost flash over everything.
  if (state.effects.flash > 0) {
    context.save();
    context.fillStyle = `rgba(120, 220, 255, ${state.effects.flash * 0.28})`;
    context.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    context.restore();
  }
}
