// Pooled particles (sparkles, dust, debris), the shield bubble and the
// "coin flies to the counter" animation.
import * as THREE from 'three';
import { rand } from './config.js';

const MAX = 260;

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Effects {
  constructor(scene, camera, layer, target) {
    this.camera = camera;
    this.layer = layer;
    this.target = target;
    this.pos = new Float32Array(MAX * 3).fill(-999);
    this.col = new Float32Array(MAX * 3);
    this.parts = Array.from({ length: MAX }, () => ({ life: 0, vx: 0, vy: 0, vz: 0, g: 0 }));
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.24, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.bubble = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 24, 16),
      new THREE.MeshBasicMaterial({ color: '#58c8ff', transparent: true, opacity: 0.2, depthWrite: false }),
    );
    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.18, 1),
      new THREE.MeshBasicMaterial({ color: '#c9f1ff', wireframe: true, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.bubble.add(shell, wire);
    this.bubble.visible = false;
    scene.add(this.bubble);

    this.flyers = Array.from({ length: 8 }, () => {
      const el = document.createElement('i');
      el.className = 'flyer coin-icon';
      layer.appendChild(el);
      return el;
    });
    this.flyer = 0;
    this.v = new THREE.Vector3();
  }

  burst(x, y, z, colour, count, spread = 2.5, gravity = 6, life = 0.55) {
    const c = new THREE.Color(colour);
    for (let i = 0; i < count; i++) {
      const n = this.next;
      this.next = (this.next + 1) % MAX;
      const p = this.parts[n];
      p.life = life * rand(0.6, 1);
      p.vx = rand(-1, 1) * spread;
      p.vy = rand(-0.2, 1.2) * spread;
      p.vz = rand(-1, 1) * spread;
      p.g = gravity;
      this.pos.set([x, y, z], n * 3);
      c.toArray(this.col, n * 3);
    }
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  coinPickup(c) {
    this.burst(c.x, c.y, c.z, '#ffd637', 7, 2.2, 5, 0.45);
    this.burst(c.x, c.y, c.z, '#fffbe0', 3, 1.4, 2, 0.35);
    const el = this.flyers[this.flyer];
    this.flyer = (this.flyer + 1) % this.flyers.length;
    this.v.set(c.x, c.y, c.z).project(this.camera);
    const box = this.layer.getBoundingClientRect();
    const to = this.target.getBoundingClientRect();
    const k = box.width / this.layer.offsetWidth || 1; // interface zoom, if any
    const x0 = ((this.v.x + 1) / 2) * this.layer.offsetWidth;
    const y0 = ((1 - this.v.y) / 2) * this.layer.offsetHeight;
    const x1 = (to.left - box.left) / k;
    const y1 = (to.top - box.top) / k;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([
      { transform: `translate(${x0 - 13}px, ${y0 - 13}px) scale(1.25)`, opacity: 1 },
      { transform: `translate(${(x0 + x1) / 2 + 20}px, ${(y0 + y1) / 2}px) scale(1.1)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${x1}px, ${y1}px) scale(0.8)`, opacity: 0.2 },
    ], { duration: 420, easing: 'cubic-bezier(.45,.05,.7,1)' });
  }

  update(dt, scroll) {
    for (let i = 0; i < MAX; i++) {
      const p = this.parts[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      const j = i * 3;
      if (p.life <= 0) {
        this.pos[j + 1] = -999;
        continue;
      }
      p.vy -= p.g * dt;
      this.pos[j] += p.vx * dt;
      this.pos[j + 1] += p.vy * dt;
      this.pos[j + 2] += (p.vz + scroll * 0.35) * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  shield(visible, x, y, time) {
    this.bubble.visible = visible;
    if (!visible) return;
    this.bubble.position.set(x, y + 0.9, 0);
    this.bubble.rotation.y = time * 1.8;
    this.bubble.rotation.x = time * 0.7;
    this.bubble.scale.setScalar(1 + Math.sin(time * 9) * 0.035);
  }

  clear() {
    for (const p of this.parts) p.life = 0;
    this.pos.fill(-999);
    this.points.geometry.attributes.position.needsUpdate = true;
    this.bubble.visible = false;
    for (const f of this.flyers) f.getAnimations().forEach((a) => a.cancel());
  }
}
