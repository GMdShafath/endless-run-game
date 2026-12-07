import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MODELS = [
  'runner', 'tree-a', 'tree-b', 'tree-c', 'building-a', 'building-b', 'building-c', 'building-d',
  'building-e', 'building-f', 'building-g', 'streetlight', 'barrier', 'taxi', 'police', 'truck',
  'cone', 'dumpster', 'hydrant', 'bench', 'bush', 'coin',
];

export const ASSET_COUNT = MODELS.length + 1;

export async function loadAssets(onItem) {
  const loader = new GLTFLoader();
  const models = {};
  await Promise.all(MODELS.map(async (name) => {
    models[name] = await loader.loadAsync(`assets/models/${name}.glb`);
    onItem?.();
  }));
  const res = await fetch('assets/models/runner-extra-anims.json');
  if (!res.ok) throw new Error('Missing character animations');
  const extra = (await res.json()).clips.map((c) => {
    const clip = THREE.AnimationClip.parse(c);
    clip.uuid = THREE.MathUtils.generateUUID(); // AnimationMixer caches actions by this id
    return clip;
  });
  onItem?.();
  return { models, extraClips: extra };
}

/** Copies an attribute into a plain Float32 one (handles quantised/interleaved data). */
function toFloat(attr) {
  const out = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) {
    for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, attr.itemSize);
}

function colourAttribute(count, colour) {
  const a = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.toArray(a, i * 3);
  return new THREE.BufferAttribute(a, 3);
}

/**
 * Flattens a static GLB into as few geometry/material pairs as possible: flat
 * material colours become vertex colours, so most models are a single draw call.
 * The result is centred on x/z with its base at y = 0.
 */
export function bake(gltf, { palette = {}, scale = 1, rotateY = 0 } = {}) {
  gltf.scene.updateMatrixWorld(true);
  const groups = new Map();
  gltf.scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const src = mesh.geometry;
    const mat = mesh.material;
    const map = mat.map || null;
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', toFloat(src.attributes.position));
    if (src.attributes.normal) geo.setAttribute('normal', toFloat(src.attributes.normal));
    if (map) geo.setAttribute('uv', toFloat(src.attributes.uv));
    if (src.index) geo.setIndex(src.index.clone());
    if (geo.index) geo = geo.toNonIndexed();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(mesh.matrixWorld);
    const colour = palette[mat.name] !== undefined ? new THREE.Color(palette[mat.name]) : mat.color;
    geo.setAttribute('color', colourAttribute(geo.attributes.position.count, colour));
    const key = map ? map.uuid : 'flat';
    if (!groups.has(key)) {
      const cutout = map && (mat.transparent || mat.alphaTest > 0);
      groups.set(key, {
        geos: [],
        material: new THREE.MeshLambertMaterial({
          vertexColors: true,
          map,
          alphaTest: cutout ? 0.5 : 0,
          side: cutout ? THREE.DoubleSide : THREE.FrontSide,
        }),
      });
    }
    groups.get(key).geos.push(geo);
  });

  const parts = [...groups.values()].map((g) => ({ geometry: mergeGeometries(g.geos), material: g.material }));
  const box = new THREE.Box3();
  for (const p of parts) {
    p.geometry.rotateY(rotateY);
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox);
  }
  const centre = box.getCenter(new THREE.Vector3());
  for (const p of parts) {
    p.geometry.translate(-centre.x, -box.min.y, -centre.z);
    p.geometry.scale(scale, scale, scale);
    p.geometry.computeBoundingBox();
    p.geometry.computeBoundingSphere();
  }
  const size = box.getSize(new THREE.Vector3()).multiplyScalar(scale);
  return { parts, size };
}

/** A regular (non-instanced) object built from baked parts; shares geometry. */
export function instance(baked, { castShadow = true } = {}) {
  const group = new THREE.Group();
  for (const p of baked.parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = castShadow;
    group.add(m);
  }
  return group;
}

/** Merges the character's separate skinned meshes into one draw call and recolours it. */
export function prepareCharacter(gltf, palette) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const first = meshes[0];
  const sameRig = meshes.every((m) =>
    m.bindMatrix.equals(first.bindMatrix) &&
    m.skeleton.bones.length === first.skeleton.bones.length &&
    m.skeleton.bones.every((b, i) => b === first.skeleton.bones[i]));

  const colourOf = (mat) => (palette[mat.name] !== undefined ? new THREE.Color(palette[mat.name]) : mat.color);

  if (!sameRig) {
    for (const m of meshes) {
      m.material = new THREE.MeshLambertMaterial({ color: colourOf(m.material) });
      m.castShadow = true;
      m.frustumCulled = false;
    }
    return root;
  }

  const geos = meshes.map((m) => {
    const src = m.geometry;
    let geo = new THREE.BufferGeometry();
    for (const n of ['position', 'normal', 'skinWeight']) geo.setAttribute(n, toFloat(src.attributes[n]));
    const si = src.attributes.skinIndex;
    const idx = new Uint16Array(si.count * 4);
    for (let i = 0; i < si.count; i++) for (let c = 0; c < 4; c++) idx[i * 4 + c] = si.getComponent(i, c);
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
    if (src.index) geo.setIndex(src.index.clone());
    if (geo.index) geo = geo.toNonIndexed();
    geo.setAttribute('color', colourAttribute(geo.attributes.position.count, colourOf(m.material)));
    return geo;
  });
  const merged = new THREE.SkinnedMesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
  merged.name = 'runnerMesh';
  merged.castShadow = true;
  merged.frustumCulled = false;
  first.parent.add(merged);
  merged.position.copy(first.position);
  merged.quaternion.copy(first.quaternion);
  merged.scale.copy(first.scale);
  merged.bind(first.skeleton, first.bindMatrix);
  for (const m of meshes) m.removeFromParent();
  return root;
}
