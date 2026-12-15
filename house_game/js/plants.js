import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand, mesh, std, interactive, say } from './util.js';
import { groundHeight } from './garden.js';
import { SAND } from './sand.js';

const UP = new THREE.Vector3(0, 1, 0);

// Wind sway injected into the vertex shader; amplitude grows with world height.
function sway(ctx, mat, strength = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.uTime;
    sh.uniforms.uWind = ctx.uWind;
    sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 wp = modelMatrix * mvPosition;
      float s = max(0.0, wp.y - 1.5); s = s * s * ${(0.004 * strength).toFixed(5)} * uWind;
      wp.x += sin(uTime * 1.3 + wp.z * 0.4 + wp.x * 0.2) * s;
      wp.z += cos(uTime * 1.1 + wp.x * 0.3) * s * 0.5;
      mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => `sway-${strength}`;
  return mat;
}

function branchTree({ depth = 5, len = 2.2, rad = 0.3, bark, spread = 0.7, lift = 0.35 }) {
  const geos = [], tips = [];
  const base = new THREE.CylinderGeometry(0.68, 1, 1, 6);
  base.translate(0, 0.5, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  (function grow(start, dir, l, r, d) {
    q.setFromUnitVectors(UP, dir);
    m4.compose(start, q, s.set(r, l, r));
    geos.push(base.clone().applyMatrix4(m4));
    const end = start.clone().addScaledVector(dir, l);
    if (d === 0) { tips.push(end); return; }
    const n = d === depth ? 4 : d > 2 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      // Send the four main boughs in different directions, then let the tips wander.
      const a = i * Math.PI / 2 + rand(-0.4, 0.4);
      const nd = d === depth ? new THREE.Vector3(Math.cos(a), rand(0.45, 1.1), Math.sin(a)).normalize()
        : dir.clone().add(new THREE.Vector3(rand(-1, 1), rand(-0.2, lift), rand(-1, 1)).multiplyScalar(spread)).normalize();
      grow(end, nd, l * rand(0.66, 0.8), r * 0.66, d - 1);
    }
  })(new THREE.Vector3(), new THREE.Vector3(rand(-0.1, 0.1), 1, rand(-0.1, 0.1)).normalize(), len, rad, depth);
  return { trunk: mesh(mergeGeometries(geos), std(bark, { roughness: 0.95 })), tips };
}

// Foliage clumps at branch tips. `seasonKey` picks the palette/fullness from ctx.season.trees,
// and the clumps recolour and thin out smoothly whenever the season changes.
function foliage(ctx, tips, seasonKey, per = 5, size = [0.28, 0.45]) {
  const mat = sway(ctx, std(0xffffff, { flatShading: true, roughness: 0.8 }), 0.6);
  const n = tips.length * per;
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, n);
  const o = new THREE.Object3D(), c = new THREE.Color();
  const items = [];
  for (const t of tips) for (let i = 0; i < per; i++) {
    items.push({
      p: t.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.3, 0.3), rand(-0.5, 0.5))),
      r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)),
      s: rand(...size), pick: Math.random(), jitter: rand(-0.05, 0.05), keep: Math.random(),
      cur: new THREE.Color(), tgt: new THREE.Color(), scale: 0,
    });
  }
  let shown = null;
  function retarget() {
    const cfg = ctx.season.trees[seasonKey];
    shown = ctx.season;
    for (const it of items) {
      it.tgt.set(cfg.colors[Math.floor(it.pick * cfg.colors.length)]).offsetHSL(0, 0, it.jitter);
      it.tgtScale = it.keep < cfg.full ? it.s * (cfg.full < 0.6 ? 0.75 : 1) : 0;
    }
  }
  retarget();
  items.forEach((it, i) => {
    it.cur.copy(it.tgt); it.scale = it.tgtScale;
    o.position.copy(it.p); o.rotation.copy(it.r); o.scale.setScalar(Math.max(it.scale, 1e-4));
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
    im.setColorAt(i, it.cur);
  });
  let settling = 0;
  ctx.updaters.push((dt) => {
    if (shown !== ctx.season) { retarget(); settling = 3; }
    if (settling <= 0) return;
    settling -= dt;
    const k = settling <= 0 ? 1 : 1 - Math.exp(-dt * 2);
    items.forEach((it, i) => {
      it.cur.lerp(it.tgt, k);
      it.scale += (it.tgtScale - it.scale) * k;
      o.position.copy(it.p); o.rotation.copy(it.r); o.scale.setScalar(Math.max(it.scale, 1e-4));
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, it.cur);
    });
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
  });
  im.castShadow = true;
  return im;
}

function pine(ctx, x, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, groundHeight(x, z), z);
  g.scale.setScalar(scale);
  const bark = std(0x4f3a2c, { roughness: 1 });
  const pad = sway(ctx, std(0x2c4a28, { flatShading: true }), 0.5);
  const geos = [];
  const base = new THREE.CylinderGeometry(0.75, 1, 1, 6);
  base.translate(0, 0.5, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const seg = (p, d, l, r) => { q.setFromUnitVectors(UP, d); m4.compose(p, q, sc.set(r, l, r)); geos.push(base.clone().applyMatrix4(m4)); };
  const addPad = (p, s) => {
    for (let i = 0; i < 3; i++) {
      const b = mesh(new THREE.IcosahedronGeometry(1, 1), pad, p.x + rand(-0.4, 0.4) * s, p.y + rand(0, 0.2), p.z + rand(-0.4, 0.4) * s);
      b.scale.set(s * rand(0.8, 1.1), s * 0.38, s * rand(0.8, 1.1));
      g.add(b);
    }
  };
  let p = new THREE.Vector3(), r = 0.32;
  const ang = rand(0, 6);
  for (let i = 0; i < 5; i++) {
    const d = new THREE.Vector3(Math.cos(ang + i * 1.4) * 0.45, 1, Math.sin(ang + i * 1.4) * 0.45).normalize();
    seg(p, d, 1.1, r);
    p = p.clone().addScaledVector(d, 1.1);
    r *= 0.84;
    if (i >= 1) {
      const a = ang + i * 2.3, L = rand(1.2, 1.9) - i * 0.15;
      const bd = new THREE.Vector3(Math.cos(a), rand(0.05, 0.25), Math.sin(a)).normalize();
      seg(p, bd, L, r * 0.6);
      addPad(p.clone().addScaledVector(bd, L).add(new THREE.Vector3(0, 0.2, 0)), 1.3 - i * 0.12);
    }
  }
  addPad(p.clone().add(new THREE.Vector3(0, 0.2, 0)), 1.0);
  g.add(mesh(mergeGeometries(geos), bark));
  ctx.scene.add(g);
  interactive(ctx, g, {
    name: '庭松', hint: '修剪成云片的黑松',
    onClick: () => { ctx.sfx.noise(0.7, { gain: 0.08, freq: 3000, q: 0.5 }); say(ctx, g, '松 · 千年常青', 6.5); },
  });
}

// Falling petals / leaves shared by all trees.
function fallers(ctx) {
  const N = 450;
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.11),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), N);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false;
  ctx.scene.add(im);
  const P = Array.from({ length: N }, () => ({ on: false, landed: 0, p: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), ph: 0 }));
  const o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < N; i++) { o.scale.setScalar(0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.set(0xffffff)); }
  let next = 0;
  const landY = (x, z) => {
    if (Math.abs(x) < 15 && z > 13.9 && z < 18.1) return 0.73;
    if (Math.abs(x) < SAND.W / 2 && Math.abs(z) < SAND.D / 2) return SAND.Y + 0.02;
    return groundHeight(x, z) + 0.03;
  };
  function spawn(origin, radius, colors, count) {
    for (let k = 0; k < count; k++) {
      const idx = next;
      const q = P[idx]; next = (next + 1) % N;
      q.on = true; q.landed = 0; q.ph = rand(0, 6);
      q.p.set(origin.x + rand(-radius, radius), origin.y + rand(-1, 1), origin.z + rand(-radius, radius));
      q.r.set(rand(0, 6), rand(0, 6), rand(0, 6));
      q.w.set(rand(-3, 3), rand(-3, 3), rand(-3, 3));
      im.setColorAt(idx, c.set(colors[(Math.random() * colors.length) | 0]));
    }
    im.instanceColor.needsUpdate = true;
  }
  ctx.updaters.push((dt, t) => {
    const wind = ctx.uWind.value;
    for (let i = 0; i < N; i++) {
      const q = P[i];
      if (!q.on) continue;
      if (q.landed === 0) {
        q.p.x += (0.5 * wind + Math.sin(t * 2 + q.ph) * 0.35) * dt;
        q.p.z += (0.18 * wind + Math.cos(t * 1.7 + q.ph) * 0.3) * dt;
        q.p.y -= (0.45 + Math.sin(t * 3 + q.ph) * 0.15) * dt;
        q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
        const ly = landY(q.p.x, q.p.z);
        if (q.p.y <= ly) { q.p.y = ly; q.r.x = -Math.PI / 2; q.r.y = 0; q.landed = 0.001; }
      } else q.landed += dt;
      const s = q.landed > 10 ? Math.max(0, 1 - (q.landed - 10)) : 1;
      if (s <= 0) q.on = false;
      o.position.copy(q.p); o.rotation.copy(q.r); o.scale.setScalar(s);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  });
  return spawn;
}

function bamboo(ctx) {
  // Leave a window onto the mountains behind the gate. Each tuft fans out
  // from its own branch rather than floating above an unrelated culm.
  const N = ctx.lowPower ? 72 : 106, fans = 7, blades = 7;
  const stalk = new THREE.CylinderGeometry(0.06, 0.095, 1, 6);
  const culms = new THREE.InstancedMesh(stalk, sway(ctx, std(0xffffff), 0.55), N);
  const sprigs = new THREE.InstancedMesh(stalk, culms.material, N * fans);
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, -0.13, 0.12, 0.4, 0, 0.19, 0.4, 0.13, 0.12, 0.4, 0, -0.12, 1,
  ], 3));
  leafGeo.setIndex([0,1,2, 0,2,3, 1,4,2, 2,4,3]);
  leafGeo.computeVertexNormals();
  const leafMat = sway(ctx, std(0xffffff, { flatShading: true, side: THREE.DoubleSide }), 0.55);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, N * fans * blades);
  const o = new THREE.Object3D(), c = new THREE.Color(), tip = new THREE.Vector3();
  const place = (inst, i, x, y, z, vector, width, color) => {
    o.position.set(x, y, z).addScaledVector(vector, 0.5);
    o.scale.set(width, vector.length(), width);
    o.quaternion.setFromUnitVectors(UP, vector.normalize());
    o.updateMatrix(); inst.setMatrixAt(i, o.matrix); inst.setColorAt(i, c.set(color));
  };
  const greens = [0x508457, 0x638e54, 0x416f55, 0x7b9d58, 0x427456];
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * rand(5, 39), z = rand(-30, -21);
    const h = (6.5 + 2.4 * Math.cos(x * 0.48)) * Math.min(1, Math.abs(x) / 11) + rand(0, 4);
    const dx = rand(-1.1, 1.1), dz = rand(-0.7, 0.7);
    place(culms, i, x, -1, z, tip.set(dx, h + 1, dz), rand(.55, 1), 0x698650);
    for (let j = 0; j < fans; j++) {
      const k = i * fans + j, y = h * (.42 + j * .09), a = i + j * 2.4;
      const px = x + dx * y / h, pz = z + dz * y / h;
      const r = rand(.8, 1.75) * (1 - .08 * j), up = rand(.3, 1);
      const bx = r * Math.cos(a), bz = r * Math.sin(a);
      place(sprigs, k, px, y, pz, tip.set(bx, up, bz), .22, 0x60814b);
      for (let l = 0; l < blades; l++) {
        const t = .58 + .42 * l / blades, index = k * blades + l;
        o.position.set(px + bx * t, y + up * t, pz + bz * t);
        o.rotation.set(rand(-.48,.65), Math.PI / 2 - a + rand(-1.2,1.2), rand(-.5,.5), 'YXZ');
        o.scale.set(rand(.65,1.35), 1, rand(.55,1.45)); o.updateMatrix();
        leaves.setMatrixAt(index, o.matrix);
        leaves.setColorAt(index, c.set(greens[index % greens.length]));
      }
    }
  }
  culms.castShadow = leaves.castShadow = true;
  const grp = new THREE.Group();
  grp.add(culms, sprigs, leaves);
  ctx.scene.add(grp);
  interactive(ctx, grp, {
    name: '竹林', hint: '点击唤起一阵风',
    onClick: () => {
      ctx.windGust = 4;
      ctx.sfx.noise(2.5, { gain: 0.18, freq: 1500, q: 0.3 });
      ctx.toast('风过竹林，沙沙作响');
    },
  });
}

// A subdued treeline beyond the walls also frames the reverse view on an
// orbit. Keep it in a single instanced mesh, separate from pickable trees.
function distantGrove(ctx) {
  const clusters = ctx.lowPower ? 42 : 65;
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    std(0xffffff, { flatShading: true }), clusters * 9);
  const o = new THREE.Object3D(), c = new THREE.Color();
  const palette = [0x5e816b, 0x517265, 0x7f9b74, 0x6c9080, 0x77927c];
  for (let i = 0; i < clusters; i++) {
    const angle = i * Math.PI * 2 / clusters;
    const d = 43 + 5 * Math.sin(angle * 11);
    const x = d * Math.cos(angle), z = d * Math.sin(angle);
    for (let j = 0; j < 9; j++) {
      const px = x + rand(-4, 4), pz = z + rand(-3, 3), r = rand(1.1, 2.5);
      const h = r * rand(.8, 1.9);
      o.position.set(px, groundHeight(px, pz) + h * .35, pz);
      o.scale.set(r, h, r); o.rotation.y = rand(0, 6); o.updateMatrix();
      trees.setMatrixAt(i * 9 + j, o.matrix);
      trees.setColorAt(i * 9 + j, c.set(palette[(i + j) % palette.length]));
    }
  }
  ctx.scene.add(trees);
}

export function createPlants(ctx) {
  const spawn = fallers(ctx);

  // Trees of the same species share both the branch geometry and the live
  // foliage instance attributes. Only their world-space falling tips differ.
  function grove(key, tree, sizes, name, sites) {
    const crown = foliage(ctx, tree.tips, key, ctx.lowPower ? 3 : 4, sizes);
    const tips = [];
    for (const [x, z, width, height, depth, angle] of sites) {
      const group = new THREE.Group();
      group.position.set(x, groundHeight(x, z), z);
      group.scale.set(width, height, depth);
      group.rotation.y = angle;
      const leaves = crown.clone();
      leaves.instanceColor = crown.instanceColor;
      leaves.instanceMatrix = crown.instanceMatrix;
      group.add(tree.trunk.clone(), leaves);
      ctx.scene.add(group);
      const localTips = tree.tips.map(t => group.localToWorld(t.clone()));
      tips.push(...localTips);
      interactive(ctx, group, {
        name, hint: '点击摇动树枝',
        onClick: () => {
          const cfg = ctx.season.trees[key];
          for (let i = 0; i < 10; i++) spawn(localTips[Math.floor(rand(0, localTips.length))], .6, cfg.colors, 7);
          if (key === 'cherry' && ctx.season.id === 'spring') ctx.sfx.chime();
          else ctx.sfx.noise(.8, { gain: .1, freq: 2500, q: .4 });
          say(ctx, group, cfg.say, key === 'cherry' ? 8.5 : 6.5);
        },
      });
    }
    let acc = 0;
    ctx.updaters.push(dt => {
      const cfg = ctx.season.trees[key];
      acc += dt * cfg.fall * sites.length * (1 + ctx.uWind.value);
      while (acc > 1) {
        acc--;
        spawn(tips[Math.floor(rand(0, tips.length))], .4, cfg.colors, 1);
      }
    });
  }
  const cherry = branchTree({ depth: 5, len: 2.35, rad: .39, bark: 0x4a3530, spread: .85, lift: .25 });
  grove('cherry', cherry, [.36, .59], '枝垂樱', [
    [-21.5, -14.5, 1.55, 1.37, 1.32, 0],
    [28.8, -11, 1.25, 1.18, 1.12, 2.1],
    [-5.8, -27, 1.16, 1.26, 1, -1.3],
  ]);
  const maple = branchTree({ depth: 5, len: 1.7, rad: .25, bark: 0x3d2b22, spread: .8, lift: .4 });
  grove('maple', maple, [.3, .45], '枫树', [[9, -15, 1, 1, 1, 0]]);

  pine(ctx, 14.8, -16.6, 1.1);
  pine(ctx, -24, -1.5, 0.95);
  bamboo(ctx);
  distantGrove(ctx);
}
