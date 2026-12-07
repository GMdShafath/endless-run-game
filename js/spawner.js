// Obstacles, coins and power-ups. Everything is pooled and addressed by the
// distance along the road, so pausing and reviving keep the layout intact.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bake, instance } from './assets.js';
import {
  LANES, PLAYER_HALF_W, PLAYER_HALF_L, POWER_COLOR, GRAVITY, JUMP_VELOCITY,
  speedAt, difficultyAt, clamp, rand, pick,
} from './config.js';

const MAX_COINS = 420;
const VIEW_AHEAD = 140;
const COIN_GAP = 1.5;

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffd21f';
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#1d1f27';
  for (let x = -128; x < 256; x += 56) {
    g.beginPath();
    g.moveTo(x, 128);
    g.lineTo(x + 28, 128);
    g.lineTo(x + 156, 0);
    g.lineTo(x + 128, 0);
    g.fill();
  }
  g.fillStyle = '#e8352f';
  g.beginPath();
  g.roundRect(54, 22, 148, 84, 14);
  g.fill();
  // downward chevrons: "slide under me"
  g.strokeStyle = '#fff';
  g.lineWidth = 12;
  g.lineJoin = g.lineCap = 'round';
  for (const y of [40, 68]) {
    g.beginPath();
    g.moveTo(98, y);
    g.lineTo(128, y + 21);
    g.lineTo(158, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Overhead sign gantry the runner must slide under. */
function makeGate(shared) {
  const g = new THREE.Group();
  const board = new THREE.Mesh(shared.boardGeo, shared.boardMats);
  board.position.y = 1.72;
  g.add(board);
  for (const x of [-1.02, 1.02]) {
    const post = new THREE.Mesh(shared.postGeo, shared.postMat);
    post.position.set(x, 1.22, 0);
    const foot = new THREE.Mesh(shared.footGeo, shared.postMat);
    foot.position.set(x, 0.07, 0);
    const lamp = new THREE.Mesh(shared.beaconGeo, shared.beaconMat);
    lamp.position.set(x, 2.52, 0);
    g.add(post, foot, lamp);
  }
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

function makePowerIcon(type) {
  const g = new THREE.Group();
  const colour = new THREE.Color(POWER_COLOR[type]);
  const mat = new THREE.MeshLambertMaterial({ color: colour, emissive: colour.clone().multiplyScalar(0.45) });
  const white = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#666666' });
  const extrude = (shape) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 1 });
    geo.center();
    return geo;
  };
  const poly = (pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  if (type === 'magnet') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.1, 8, 18, Math.PI), mat);
    arc.rotation.z = Math.PI;
    g.add(arc);
    for (const x of [-0.24, 0.24]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 10), mat);
      leg.position.set(x, 0.09, 0);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.103, 0.103, 0.14, 10), white);
      tip.position.set(x, 0.25, 0);
      g.add(leg, tip);
    }
  } else if (type === 'shield') {
    const s = new THREE.Shape();
    s.moveTo(0, 0.34);
    s.quadraticCurveTo(0.18, 0.25, 0.31, 0.25);
    s.quadraticCurveTo(0.31, -0.18, 0, -0.36);
    s.quadraticCurveTo(-0.31, -0.18, -0.31, 0.25);
    s.quadraticCurveTo(-0.18, 0.25, 0, 0.34);
    g.add(new THREE.Mesh(extrude(s), mat));
    const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), white);
    boss.position.z = 0.1;
    g.add(boss);
  } else if (type === 'double') {
    const cross = [[-0.3, 0.17], [-0.2, 0.17], [-0.14, 0.07], [-0.08, 0.17], [0.02, 0.17], [-0.09, 0], [0.02, -0.17],
      [-0.08, -0.17], [-0.14, -0.07], [-0.2, -0.17], [-0.3, -0.17], [-0.19, 0]];
    const two = [[0.08, 0.2], [0.34, 0.2], [0.34, -0.03], [0.18, -0.03], [0.18, -0.1], [0.34, -0.1], [0.34, -0.2],
      [0.08, -0.2], [0.08, 0.05], [0.24, 0.05], [0.24, 0.11], [0.08, 0.11]];
    const geo = new THREE.ExtrudeGeometry([poly(cross), poly(two)], { depth: 0.14, bevelEnabled: false });
    geo.center();
    g.add(new THREE.Mesh(geo, mat));
  } else {
    const bolt = [[0.06, 0.38], [-0.24, -0.04], [-0.04, -0.04], [-0.1, -0.38], [0.24, 0.08], [0.04, 0.08], [0.18, 0.38]];
    g.add(new THREE.Mesh(extrude(poly(bolt)), mat));
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 6, 32), mat);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 14, 10),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  g.add(ring, glow);
  return g;
}

export class Spawner {
  constructor(scene, assets) {
    this.scene = scene;
    const m = assets.models;

    const cone = bake(m.cone, { scale: 1.05 });
    const coneRow = {
      parts: cone.parts.map((p) => ({
        material: p.material,
        geometry: mergeGeometries([-0.62, 0, 0.62].map((x) => p.geometry.clone().translate(x, 0, 0))),
      })),
    };
    const barrier = bake(m.barrier, { scale: 1.2 });
    const taxi = bake(m.taxi, { scale: 1.08 });
    const police = bake(m.police, { scale: 1.1 });
    const truck = bake(m.truck, { scale: 0.76 });
    const dumpster = bake(m.dumpster, { scale: 0.78 });
    const gateShared = {
      boardGeo: new THREE.BoxGeometry(2.04, 1.1, 0.18),
      postGeo: new THREE.BoxGeometry(0.12, 2.45, 0.12),
      footGeo: new THREE.BoxGeometry(0.22, 0.14, 0.7),
      beaconGeo: new THREE.SphereGeometry(0.1, 10, 8),
      postMat: new THREE.MeshLambertMaterial({ color: '#6b7383' }),
      beaconMat: new THREE.MeshBasicMaterial({ color: '#ff8a1f' }),
    };
    const stripes = new THREE.MeshLambertMaterial({ map: stripeTexture(), emissive: '#2a2208' });
    const edge = new THREE.MeshLambertMaterial({ color: '#2b2e38' });
    gateShared.boardMats = [edge, edge, edge, edge, stripes, stripes];

    // kind: low = jump over, high = slide under, block = change lane
    const def = (kind, size, y0, y1, make) => ({ kind, halfW: size[0] / 2, halfL: size[1] / 2, y0, y1, make });
    this.types = {
      barrier: def('low', [1.8, 0.55], 0, 0.9, () => instance(barrier)),
      cones: def('low', [1.9, 0.55], 0, 0.66, () => instance(coneRow)),
      gate: def('high', [2.1, 0.35], 1.12, 2.5, () => makeGate(gateShared)),
      taxi: def('block', [1.8, taxi.size.z - 0.35], 0, 1.75, () => instance(taxi)),
      police: def('block', [1.8, police.size.z - 0.35], 0, 1.75, () => instance(police)),
      truck: def('block', [1.9, truck.size.z - 0.3], 0, 2.4, () => instance(truck)),
      dumpster: def('block', [1.75, 0.9], 0, 1.65, () => instance(dumpster)),
    };
    this.pools = new Map();
    this.obstacles = [];

    // Coins: one instanced draw call -----------------------------------------
    const coin = bake(m.coin, { scale: 0.82 });
    const geo = coin.parts[0].geometry;
    geo.center();
    const col = geo.attributes.color;
    for (let i = 0; i < col.count; i++) {
      const light = col.getX(i) > 0.4;
      col.setXYZ(i, 1.0, light ? 0.7 : 0.43, light ? 0.06 : 0.0);
    }
    this.coinMesh = new THREE.InstancedMesh(
      geo,
      new THREE.MeshPhongMaterial({ vertexColors: true, emissive: '#7a4a00', specular: '#fff1b0', shininess: 70, flatShading: true }),
      MAX_COINS,
    );
    this.coinMesh.frustumCulled = false;
    this.coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.coinMesh);
    this.coins = Array.from({ length: MAX_COINS }, () => ({ active: false, d: 0, x: 0, y: 0, pulled: false }));
    this.dummy = new THREE.Object3D();

    // Power-ups --------------------------------------------------------------
    this.powerPool = {};
    for (const type of ['magnet', 'shield', 'double', 'sneakers']) {
      const mesh = makePowerIcon(type);
      mesh.visible = false;
      scene.add(mesh);
      this.powerPool[type] = { type, mesh, active: false, d: 0, lane: 1 };
    }
    this.reset();
  }

  reset() {
    for (const o of [...this.obstacles]) this.release(o);
    this.obstacles.length = 0;
    for (const c of this.coins) c.active = false;
    this.coinCursor = 0;
    for (const p of Object.values(this.powerPool)) {
      p.active = false;
      p.mesh.visible = false;
    }
    this.safeLane = 1;
    this.end = 0;
    this.lastRow = [null, null, null];
    this.nextBonus = 260;
    this.nextPower = 110;
    this.time = 0;
    // opening formation so coins in all three lanes are visible immediately
    for (let lane = 0; lane < 3; lane++) {
      const from = 12 + (lane === 1 ? 0 : 5);
      this.line(from, from + 15, lane, 0.75);
    }
    this.end = 38;
    this.generate(0);
    this.drawCoins(0);
  }

  // ---------------------------------------------------------------- creation
  obtain(name) {
    let pool = this.pools.get(name);
    if (!pool) this.pools.set(name, (pool = []));
    let mesh = pool.pop();
    if (!mesh) {
      mesh = this.types[name].make();
      this.scene.add(mesh);
    }
    mesh.visible = true;
    return mesh;
  }

  addObstacle(name, lane, front) {
    const t = this.types[name];
    const o = {
      name, lane, kind: t.kind, x: LANES[lane], d: front + t.halfL,
      halfW: t.halfW, halfL: t.halfL, y0: t.y0, y1: t.y1, speed: 0, warned: false, mesh: this.obtain(name),
    };
    o.mesh.position.set(o.x, 0, -9999);
    this.obstacles.push(o);
    return o;
  }

  release(o) {
    o.mesh.visible = false;
    this.pools.get(o.name).push(o.mesh);
  }

  remove(o) {
    const i = this.obstacles.indexOf(o);
    if (i >= 0) this.obstacles.splice(i, 1);
    this.release(o);
  }

  coin(d, x, y = 0.75) {
    for (let n = 0; n < MAX_COINS; n++) {
      const c = this.coins[(this.coinCursor + n) % MAX_COINS];
      if (c.active) continue;
      this.coinCursor = (this.coinCursor + n + 1) % MAX_COINS;
      Object.assign(c, { active: true, pulled: false, d, x, y });
      return;
    }
  }

  line(from, to, lane, y = 0.75) {
    for (let d = from; d <= to; d += COIN_GAP) this.coin(d, LANES[lane], y);
  }

  /** Smooth S-curve of coins from one lane to another. */
  curve(from, to, a, b) {
    for (let d = from; d <= to; d += COIN_GAP) {
      const u = to > from ? (d - from) / (to - from) : 1;
      const s = u * u * (3 - 2 * u);
      this.coin(d, LANES[a] + (LANES[b] - LANES[a]) * s);
    }
  }

  /** Coins following the shape of a jump, centred over a low obstacle. */
  arc(centre, lane, speed) {
    const air = (2 * JUMP_VELOCITY) / GRAVITY;
    for (let i = 0; i <= 8; i++) {
      const t = air * (0.1 + 0.1 * i);
      const y = JUMP_VELOCITY * t - 0.5 * GRAVITY * t * t;
      this.coin(centre + (t - air / 2) * speed, LANES[lane], 0.65 + y);
    }
  }

  formation(from, to) {
    const len = to - from;
    const kind = pick(['triple', 'wave', 'zigzag', 'diamond', 'chevron']);
    if (kind === 'triple') {
      for (let lane = 0; lane < 3; lane++) this.line(from, to, lane);
    } else if (kind === 'wave') {
      for (let d = from; d <= to; d += COIN_GAP * 0.85) this.coin(d, Math.sin(((d - from) / 14) * Math.PI * 2) * 2.2);
    } else if (kind === 'zigzag') {
      const order = pick([[0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [1, 0, 1, 2, 1]]);
      const step = len / order.length;
      order.forEach((lane, i) => this.line(from + i * step, from + (i + 0.72) * step, lane));
    } else if (kind === 'diamond') {
      for (let base = from; base + 9 <= to; base += 13) {
        this.coin(base, 0);
        for (const [dd, w] of [[2.2, 1.1], [4.4, 2.2], [6.6, 1.1]]) {
          this.coin(base + dd, -w);
          this.coin(base + dd, w);
          this.coin(base + dd, 0, 0.75 + (dd === 4.4 ? 0.2 : 0));
        }
        this.coin(base + 8.8, 0);
      }
    } else {
      for (let base = from; base + 6 <= to; base += 8) {
        for (let k = 0; k < 4; k++) {
          const w = (k / 3) * 2.2;
          this.coin(base + k * 1.5, -w);
          if (k) this.coin(base + k * 1.5, w);
        }
      }
    }
  }

  generate(dist) {
    while (this.end < dist + VIEW_AHEAD) {
      if (this.end >= this.nextBonus) this.bonusRun();
      else this.row();
    }
  }

  /** Obstacle-free stretch packed with coins; gets longer and more frequent with distance. */
  bonusRun() {
    const diff = difficultyAt(this.end);
    const from = this.end + 12;
    const to = from + 30 + diff * 22;
    this.formation(from, to);
    this.end = to + 3;
    this.nextBonus = this.end + 330 - diff * 130;
    this.lastRow = [null, null, null];
  }

  row() {
    const diff = difficultyAt(this.end);
    const speed = speedAt(this.end);
    const gap = Math.max(14, speed * 0.92) + rand(0, 4) + (1 - diff) * 5;
    const front = this.end + gap;
    const prevSafe = this.safeLane;
    // the guaranteed route moves at most one lane between rows
    const safe = clamp(prevSafe + pick([-1, 0, 0, 1]), 0, 2);
    const row = [null, null, null];
    const blockers = ['taxi', 'police', 'truck', 'dumpster'];

    for (let lane = 0; lane < 3; lane++) {
      if (lane === safe) continue;
      if (Math.random() < 0.34 + diff * 0.42) {
        row[lane] = Math.random() < 0.62 ? pick(blockers) : pick(['barrier', 'cones', 'gate']);
      }
    }
    const empty = row.every((v) => !v);
    if (empty || Math.random() < 0.28 + diff * 0.3) row[safe] = pick(['barrier', 'cones', 'gate']);

    const made = row.map((name, lane) => (name ? this.addObstacle(name, lane, front) : null));
    const length = Math.max(1, ...made.map((o) => (o ? o.halfL * 2 : 0)));

    // some oncoming traffic later on, never in a lane the safe route needs
    if (diff > 0.3) {
      for (const o of made) {
        if (o && (o.name === 'taxi' || o.name === 'police') && o.lane !== prevSafe && o.lane !== safe &&
            !this.lastRow[o.lane] && Math.random() < diff * 0.55) o.speed = 5 + diff * 3;
      }
    }

    // coins ------------------------------------------------------------------
    const mid = made[safe];
    const from = this.end + 2.5;
    const arcReach = mid?.kind === 'low' ? speed * 0.4 : mid ? 4.5 : 1.5;
    const to = front - arcReach - 1;
    let power = null;
    if (this.end >= this.nextPower && to - from > 4) {
      power = pick(Object.values(this.powerPool).filter((p) => !p.active));
      this.nextPower = this.end + rand(210, 330);
    }
    if (Math.random() < 0.82 + diff * 0.18 && to - from > 3) {
      if (safe !== prevSafe) {
        this.curve(from, to, prevSafe, safe);
      } else {
        this.line(from, to, safe);
      }
      // extra side lines appear more often the further you get
      for (let lane = 0; lane < 3; lane++) {
        if (lane === safe || lane === prevSafe) continue;
        if (Math.random() < 0.3 + diff * 0.5) this.line(from + 1.5, from + 1.5 + (to - from) * rand(0.45, 0.75), lane);
      }
    }
    if (mid?.kind === 'low') this.arc(mid.d, safe, speed);
    else if (mid?.kind === 'high') for (let k = -2; k <= 2; k++) this.coin(mid.d + k * COIN_GAP, LANES[safe], 0.45);

    if (power) {
      const d = (from + to) / 2;
      const x = safe === prevSafe ? LANES[safe] : (LANES[safe] + LANES[prevSafe]) / 2;
      const lane = x < -1.5 ? 0 : x > 1.5 ? 2 : Math.abs(x) < 0.5 ? 1 : safe;
      // clear coins around the pickup so it stands out
      for (const c of this.coins) if (c.active && Math.abs(c.d - d) < 1.6 && Math.abs(c.x - LANES[lane]) < 1.2) c.active = false;
      Object.assign(power, { active: true, d, lane });
      power.mesh.visible = true;
      power.mesh.position.z = -9999;
    }

    this.safeLane = safe;
    this.lastRow = row;
    this.end = front + length;
  }

  // ----------------------------------------------------------------- update
  drawCoins(dist) {
    let n = 0;
    const dm = this.dummy;
    for (const c of this.coins) {
      if (!c.active) continue;
      const ahead = c.d - dist;
      if (ahead > 125) continue;
      dm.position.set(c.x, c.y + Math.sin(this.time * 4 + c.d * 0.7) * 0.09, -ahead);
      dm.rotation.set(0, this.time * 3.6 + c.d * 0.35, 0);
      dm.updateMatrix();
      this.coinMesh.setMatrixAt(n++, dm.matrix);
    }
    this.coinMesh.count = n;
    this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Advances the course by one step and reports what the player touched.
   * `speed` is the running speed, used for warning timing.
   */
  update(dt, dist, speed, player, magnet) {
    this.time += dt;
    this.generate(dist);
    const out = { coins: [], power: null, hit: null, warn: null };
    const py = player.y;
    const ph = player.height;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.speed && o.d - dist < 60) o.d -= o.speed * dt;
      const ahead = o.d - dist;
      if (ahead < -14) {
        this.obstacles.splice(i, 1);
        this.release(o);
        continue;
      }
      o.mesh.position.z = -ahead;
      o.mesh.visible = ahead < 130;

      const closing = speed + o.speed;
      if (!o.warned && ahead > 2 && (ahead - o.halfL) / closing < (o.speed ? 1.5 : 0.95) &&
          (o.speed || (o.kind === 'block' && o.lane === player.lane))) {
        o.warned = true;
        out.warn = o;
      }
      if (!out.hit && Math.abs(ahead) < o.halfL + PLAYER_HALF_L && Math.abs(player.x - o.x) < o.halfW + PLAYER_HALF_W - 0.12 &&
          py < o.y1 - 0.12 && py + ph > o.y0 + 0.05) out.hit = o;
    }

    for (const c of this.coins) {
      if (!c.active) continue;
      let ahead = c.d - dist;
      if (ahead < -8) {
        c.active = false;
        continue;
      }
      if (magnet && !c.pulled && ahead < 11 && ahead > -1) c.pulled = true;
      if (c.pulled) {
        const k = Math.min(1, dt * 11);
        c.x += (player.x - c.x) * k;
        c.y += (py + 0.9 - c.y) * k;
        c.d += (dist - c.d) * k;
        ahead = c.d - dist;
      }
      if (Math.abs(ahead) < 0.75 && Math.abs(c.x - player.x) < 0.8 && c.y > py - 0.45 && c.y < py + ph + 0.35) {
        c.active = false; // deactivated before it is counted: it can never be collected twice
        out.coins.push({ x: c.x, y: c.y, z: -ahead });
      }
    }

    for (const p of Object.values(this.powerPool)) {
      if (!p.active) continue;
      const ahead = p.d - dist;
      const y = 1.05 + Math.sin(this.time * 3) * 0.12;
      p.mesh.position.set(LANES[p.lane], y, -ahead);
      p.mesh.rotation.y = this.time * 2.4;
      p.mesh.visible = ahead < 125;
      if (ahead < -8) {
        p.active = false;
        p.mesh.visible = false;
      } else if (Math.abs(ahead) < 0.9 && Math.abs(LANES[p.lane] - player.x) < 0.95 && py < 2.2) {
        p.active = false;
        p.mesh.visible = false;
        out.power = p.type;
      }
    }

    this.drawCoins(dist);
    return out;
  }

  overlapping(dist, player) {
    return this.obstacles.filter((o) => Math.abs(o.d - dist) < o.halfL + 0.9 && Math.abs(player.x - o.x) < o.halfW + 0.4);
  }

  /** Revive: empties the road around the crash site so the runner restarts safely. */
  clearAround(dist, behind = 8, ahead = 34) {
    let removed = 0;
    for (const o of [...this.obstacles]) {
      const rel = o.d - dist;
      // oncoming cars that would arrive during the protection window go too
      const reach = o.speed ? ahead + 30 : ahead;
      if (rel > -behind - o.halfL && rel - o.halfL < reach) {
        this.remove(o);
        removed++;
      }
    }
    return removed;
  }
}
