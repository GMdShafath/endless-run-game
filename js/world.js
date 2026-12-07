import * as THREE from 'three';
import { bake } from './assets.js';
import { rand, pick } from './config.js';

const LOOP = 196;      // metres before the scenery layout repeats (hidden by fog)
const BEHIND = 18;     // how far behind the player scenery is kept
const ROAD_LEN = 210;

function canvasTexture(w, h, draw, repeatX, repeatY) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  return t;
}

function speckle(g, w, h, base, shades, count, size) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    g.fillStyle = pick(shades);
    g.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
}

export class World {
  constructor(scene, assets) {
    this.scene = scene;
    this.scrolling = [];
    this.layers = [];
    this.farLimit = 150;
    this.buildSky();
    this.buildLights();
    this.buildGround();
    this.buildScenery(assets.models);
    this.update(0);
  }

  buildSky() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#2f7fe0');
    grad.addColorStop(0.28, '#7fc0f5');
    grad.addColorStop(0.45, '#d4ecfb');
    grad.addColorStop(1, '#d4ecfb');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 512);
    for (const [x, y, s] of [[40, 70, 1], [190, 40, 0.7], [150, 125, 0.85], [15, 160, 0.55], [225, 150, 0.6]]) {
      g.fillStyle = 'rgba(255,255,255,0.8)';
      for (const [dx, dy, r] of [[0, 0, 15], [17, -7, 18], [35, 0, 13], [17, 5, 15]]) {
        g.beginPath();
        g.ellipse(x + dx * s, y + dy * s, r * s, r * 0.55 * s, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    const sky = new THREE.CanvasTexture(c);
    sky.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog('#cfe8fa', 55, 155);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight('#dcefff', '#6f6252', 1.75));
    const sun = new THREE.DirectionalLight('#fff0d2', 2.1);
    sun.position.set(9, 18, 4);
    sun.target.position.set(0, 0, -9);
    const cam = sun.shadow.camera;
    cam.left = -15;
    cam.right = 15;
    cam.top = 22;
    cam.bottom = -18;
    cam.near = 1;
    cam.far = 55;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.mapSize.set(1024, 1024);
    this.sun = sun;
    this.scene.add(sun, sun.target);
  }

  plane(width, x, y, texture, tileLength) {
    texture.repeat.y = ROAD_LEN / tileLength;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(width, ROAD_LEN),
      new THREE.MeshLambertMaterial({ map: texture }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, BEHIND + 6 - ROAD_LEN / 2);
    m.receiveShadow = true;
    this.scene.add(m);
    this.scrolling.push({ texture, tileLength });
    return m;
  }

  buildGround() {
    const road = canvasTexture(256, 256, (g, w, h) => {
      speckle(g, w, h, '#4a4d57', ['#454852', '#51545e', '#42444d', '#575a63'], 2600, 2);
      g.fillStyle = '#f6c945';
      g.fillRect(9, 0, 6, h);
      g.fillRect(w - 15, 0, 6, h);
      g.fillStyle = '#eef0f4';
      for (const x of [w * (1 / 3) + 2, w * (2 / 3) - 6]) g.fillRect(x, 20, 5, h * 0.48);
    }, 1, 1);
    this.plane(7.4, 0, 0, road, 7);

    const walk = () => canvasTexture(128, 128, (g, w, h) => {
      speckle(g, w, h, '#c9bba6', ['#c2b39d', '#d0c3af', '#bdae98'], 700, 2);
      g.strokeStyle = '#9d907d';
      g.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        g.beginPath();
        g.moveTo(0, i * 32);
        g.lineTo(w, i * 32);
        g.stroke();
        for (let j = 0; j <= 4; j++) {
          const x = j * 32 + (i % 2) * 16;
          g.beginPath();
          g.moveTo(x, i * 32);
          g.lineTo(x, (i + 1) * 32);
          g.stroke();
        }
      }
    }, 2, 1);
    this.plane(3.6, -5.6, 0.01, walk(), 3.6);
    this.plane(3.6, 5.6, 0.01, walk(), 3.6);

    const grass = canvasTexture(128, 128, (g, w, h) => {
      speckle(g, w, h, '#6fb04e', ['#67a647', '#7aba56', '#5f9a42', '#84c25e'], 900, 3);
    }, 14, 1);
    this.plane(90, 0, -0.06, grass, 6.4);

    const curbMat = new THREE.MeshLambertMaterial({ color: '#e8e4da' });
    for (const x of [-3.76, 3.76]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, ROAD_LEN), curbMat);
      curb.position.set(x, 0.05, BEHIND + 6 - ROAD_LEN / 2);
      curb.receiveShadow = true;
      this.scene.add(curb);
    }
  }

  /** One InstancedMesh per model part; `slots` are fixed positions around a looping strip. */
  layer(baked, slots, { castShadow = true, detail = false } = {}) {
    if (!slots.length) return;
    const meshes = baked.parts.map((p) => {
      const m = new THREE.InstancedMesh(p.geometry, p.material, slots.length);
      m.castShadow = castShadow;
      m.receiveShadow = false;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
      return m;
    });
    const dummy = new THREE.Object3D();
    const items = slots.map((s) => {
      dummy.position.set(s.x, s.y || 0, 0);
      dummy.rotation.set(0, s.r || 0, 0);
      dummy.scale.setScalar(s.s || 1);
      dummy.updateMatrix();
      return { z: s.z, matrix: Float32Array.from(dummy.matrix.elements) };
    });
    this.layers.push({ meshes, items, detail });
  }

  buildScenery(models) {
    // Street furniture ------------------------------------------------------
    const lamp = bake(models.streetlight, { scale: 0.92, rotateY: Math.PI / 2 });
    const lampSlots = [];
    for (let z = 0; z < LOOP; z += 19.6) {
      // the lamp arm reaches over the road from both sides
      lampSlots.push({ x: -3.35, z }, { x: 3.35, z: z + 9.8, r: Math.PI });
    }
    this.layer(lamp, lampSlots);

    const trees = ['tree-a', 'tree-b', 'tree-c'].map((n, i) => bake(models[n], { scale: [0.7, 0.72, 1.35][i] }));
    const treeSlots = [[], [], []];
    for (const side of [-1, 1]) {
      for (let z = side < 0 ? 4.9 : 14.7; z < LOOP + 4; z += 9.8) {
        treeSlots[(Math.random() * 3) | 0].push({
          x: side * rand(5.7, 6.5), z: z % LOOP, r: rand(0, 6.3), s: rand(0.85, 1.15),
        });
      }
    }
    trees.forEach((t, i) => this.layer(t, treeSlots[i]));

    const bush = bake(models.bush, { scale: 0.42 });
    const bushSlots = [];
    for (let z = 2; z < LOOP; z += 6.5) {
      bushSlots.push({ x: pick([-1, 1]) * rand(7.2, 7.8), z, r: rand(0, 6.3), s: rand(0.7, 1.2) });
    }
    this.layer(bush, bushSlots, { castShadow: false, detail: true });

    const bench = bake(models.bench, { scale: 2.2, rotateY: Math.PI / 2 });
    this.layer(bench, [16, 74, 133].map((z, i) => ({ x: i % 2 ? 4.7 : -4.7, z, r: i % 2 ? Math.PI : 0 })), { detail: true });
    const hydrant = bake(models.hydrant, { scale: 0.95 });
    this.layer(hydrant, [29, 61, 108, 171].map((z, i) => ({ x: i % 2 ? -4.35 : 4.35, z })), { detail: true });

    // Buildings along both sides -------------------------------------------
    const walls = ['#e9b872', '#d9735a', '#63b3b0', '#f1dfb8', '#8fa9e0', '#c78bc4', '#a8c77a'];
    const roofs = ['#8e4b3b', '#4c5a73', '#37706b', '#a2603f', '#46588a', '#6e4a78', '#56713f'];
    const kinds = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((k, i) => bake(models['building-' + k], {
      scale: 4.3,
      palette: { _defaultMat: walls[i], border: '#f4f1ea', roof: roofs[i], window: '#5fa8e8', trim: '#bfe4ff', door: '#4a3326' },
    }));
    const slots = kinds.map(() => []);
    for (const side of [-1, 1]) {
      let z = 0;
      let last = -1;
      for (;;) {
        let k = (Math.random() * kinds.length) | 0;
        if (k === last) k = (k + 1) % kinds.length;
        last = k;
        const along = kinds[k].size.x;
        if (z + along > LOOP) break;
        slots[k].push({
          x: side * (8.5 + kinds[k].size.z / 2),
          z: z + along / 2,
          r: -side * Math.PI / 2, // front faces the road
        });
        z += along + rand(0.3, 1.8);
      }
    }
    kinds.forEach((b, i) => this.layer(b, slots[i]));

    // Distant skyline -------------------------------------------------------
    const towers = ['d', 'g'].map((k, i) => bake(models['building-' + k], {
      scale: 7.5,
      palette: { _defaultMat: ['#9db7d6', '#b4c3da'][i], border: '#dbe6f2', roof: '#7d93b3', window: '#7fb4e6', trim: '#cfe6fa', door: '#6a7b96' },
    }));
    towers.forEach((t, i) => {
      const s = [];
      for (let z = i * 12; z < LOOP; z += 25) {
        s.push({ x: -rand(22, 30), z, r: Math.PI / 2, s: rand(0.8, 1.2) });
        s.push({ x: rand(22, 30), z: (z + 11) % LOOP, r: -Math.PI / 2, s: rand(0.8, 1.2) });
      }
      this.layer(t, s, { castShadow: false, detail: true });
    });
  }

  setQuality(tier) {
    const shadows = tier > 0;
    this.sun.castShadow = shadows;
    const size = tier >= 2 ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.lowDetail = tier === 0;
    this.farLimit = tier === 0 ? 105 : 150;
    this.scene.fog.near = tier === 0 ? 40 : 55;
    this.scene.fog.far = tier === 0 ? 108 : 155;
  }

  update(dist) {
    for (const s of this.scrolling) s.texture.offset.y = (dist / s.tileLength) % 1;
    for (const layer of this.layers) {
      let n = 0;
      if (!(layer.detail && this.lowDetail)) {
        for (const it of layer.items) {
          const z = ((it.z + dist) % LOOP) - LOOP + BEHIND;
          if (z < -this.farLimit) continue; // lost in the fog: don't draw it
          for (const m of layer.meshes) {
            const a = m.instanceMatrix.array;
            a.set(it.matrix, n * 16);
            a[n * 16 + 14] = z;
          }
          n++;
        }
      }
      for (const m of layer.meshes) {
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
