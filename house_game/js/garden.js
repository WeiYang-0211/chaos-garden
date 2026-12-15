import * as THREE from 'three';
import { rand, mesh, std, makeRockGeometry, rockMaterial, interactive, noise3, clamp, smooth, say } from './util.js';
import { SAND, ISLANDS } from './sand.js';

export const WALL = { x: 27, zBack: -19, zFront: 14, h: 2.6 };
export const TEA_X = -7;
export const PAGODA_POS = new THREE.Vector3(20.5, 0, -15.2);

export function createGarden(ctx) {
  ground(ctx);
  curb(ctx);
  islands(ctx);
  walls(ctx);
  moonGate(ctx);
  borders(ctx);
  veranda(ctx);
  path(ctx);
}

export function groundHeight(x, z) {
  const out = Math.max(Math.abs(x) - 29, z < 0 ? -z - 21 : z - 26, 0);
  // Keep the entire sand bed flat, including an extra terrain grid cell:
  // interpolation from the pagoda mound used to cover its north-east corner.
  const edge = Math.max(Math.abs(x) - SAND.W / 2, Math.abs(z) - SAND.D / 2);
  if (edge < 1.3) return 0;
  const ridge = noise3(x * .06, 1, z * .06);
  let y = smooth(clamp((out - 5) / 13, 0, 1)) * (3 + ridge * 2);
  y -= smooth(clamp((out - 20) / 33, 0, 1)) * 17;
  const dp = (x - PAGODA_POS.x) ** 2 + (z - PAGODA_POS.z) ** 2;
  y += .7 * Math.exp(-dp / 22) * smooth(clamp((edge - 1.3) / 1.8, 0, 1));
  if (out === 0 && z < 13 && Math.abs(x) > 2) y += .12 * (noise3(x * .6, 0, z * .6) + 1);
  return y;
}

function ground(ctx) {
  const size = 168, seg = 140;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const moss = new THREE.Color(0x668353), grass = new THREE.Color(0x74956e), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, groundHeight(x, z));
    const inside = Math.abs(x) < WALL.x && z > WALL.zBack && z < 19;
    c.copy(inside ? moss : grass).multiplyScalar(0.85 + 0.3 * (noise3(x * 0.3, 2, z * 0.3) * 0.5 + 0.5));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 150 + Math.random() * 105 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, Math.random() * 2 + 0.5, 0, 7); g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(54, 54);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 1 }));
  m.castShadow = false;
  ctx.scene.add(m);
}

function curb(ctx) {
  const hx = SAND.W / 2 + 0.22, hz = SAND.D / 2 + 0.22;
  const segs = [];
  for (let x = -hx; x < hx - 0.1; x += 1.1) segs.push([x + 0.55, -hz, 0], [x + 0.55, hz, 0]);
  for (let z = -hz; z < hz - 0.1; z += 1.1) segs.push([-hx, z + 0.55, Math.PI / 2], [hx, z + 0.55, Math.PI / 2]);
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0x8d8a84, { roughness: 0.9 }), segs.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  segs.forEach(([x, z, r], i) => {
    o.position.set(x, 0.12, z);
    o.rotation.set(0, r + rand(-0.03, 0.03), 0);
    o.scale.set(1.05, rand(0.26, 0.34), 0.44);
    o.updateMatrix();
    inst.setMatrixAt(i, o.matrix);
    inst.setColorAt(i, c.setHSL(0.08, 0.04, rand(0.42, 0.55)));
  });
  inst.castShadow = inst.receiveShadow = true;
  ctx.scene.add(inst);
}

const ISLAND_INFO = [
  ['蓬莱山 · 三尊石', '仙人所居之岛'],
  ['龟岛', '长寿之龟，静卧砂海'],
  ['鹤岛', '鹤立千年'],
  ['独立石', '一石一世界'],
];

function islands(ctx) {
  const mossMat = std(0x4b6831, { flatShading: true });
  ISLANDS.forEach((isl, idx) => {
    const grp = new THREE.Group();
    grp.position.set(isl.x, SAND.Y, isl.z);
    ctx.scene.add(grp);

    const mg = new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = mg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n = 1 + noise3(p.getX(i) * 2 + idx, p.getY(i), p.getZ(i) * 2) * 0.08;
      p.setXYZ(i, p.getX(i) * n, p.getY(i), p.getZ(i) * n);
    }
    mg.computeVertexNormals();
    const mound = mesh(mg, mossMat);
    mound.scale.set(isl.r, 0.32, isl.r * 0.92);
    grp.add(mound);

    const m = isl.main, r = isl.r;
    const specs = [
      [-0.1 * r, -0.05 * r, m * 0.75, m * 1.25, m * 0.6],
      [0.5 * r, 0.3 * r, m * 0.5, m * 0.6, m * 0.45],
      [-0.5 * r, -0.4 * r, m * 0.42, m * 0.42, m * 0.4],
      [0.3 * r, -0.5 * r, m * 0.35, m * 0.18, m * 0.3],
    ];
    const rocks = [];
    specs.slice(0, idx < 2 ? 4 : 2).forEach(([x, z, sx, sy, sz], k) => {
      const rock = mesh(makeRockGeometry(idx * 10 + k * 3.7, 0.7), rockMaterial);
      rock.scale.set(sx, sy, sz);
      rock.position.set(x, sy * 0.3 + 0.1, z);
      rock.rotation.set(rand(-0.08, 0.08), rand(0, Math.PI * 2), rand(-0.08, 0.08));
      rock.userData.baseRot = rock.rotation.clone();
      grp.add(rock);
      rocks.push(rock);
    });

    if (idx < 2) grp.add(azalea(-0.55 * r, 0.45 * r));

    interactive(ctx, grp, {
      name: ISLAND_INFO[idx][0],
      hint: '点击轻敲岩石',
      onClick: (pt, obj) => {
        ctx.sfx.tone(180 + idx * 30, 0.25, { type: 'triangle', gain: 0.3 });
        ctx.sfx.pebble();
        say(ctx, grp, ISLAND_INFO[idx][1], m * 1.6 + 1);
        const rock = rocks.includes(obj) ? obj : rocks[0];
        let t = 0;
        ctx.updaters.push((dt) => {
          t += dt;
          const a = Math.sin(t * 28) * 0.05 * Math.exp(-t * 4);
          rock.rotation.x = rock.userData.baseRot.x + a;
          rock.rotation.z = rock.userData.baseRot.z + a * 0.6;
          if (t > 1.5) return false;
        });
      },
    });
  });
}

// Clipped azalea (karikomi) with tiny pink blossoms.
function azalea(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0.25, z);
  const leaf = std(0x2f5a26, { flatShading: true });
  const blobs = [[0, 0, 0, 0.55], [0.45, -0.05, 0.2, 0.42], [-0.35, -0.08, 0.25, 0.38]];
  for (const [bx, by, bz, s] of blobs) {
    const b = mesh(new THREE.IcosahedronGeometry(1, 1), leaf, bx, by + s * 0.5, bz);
    b.scale.set(s, s * 0.7, s);
    g.add(b);
  }
  const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 0), std(0xf28fb1), 40);
  const o = new THREE.Object3D();
  for (let i = 0; i < 40; i++) {
    const [bx, by, bz, s] = blobs[i % 3];
    const d = new THREE.Vector3(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).normalize();
    o.position.set(bx + d.x * s, by + s * 0.5 + d.y * s * 0.7, bz + d.z * s);
    o.updateMatrix();
    fl.setMatrixAt(i, o.matrix);
  }
  g.add(fl);
  return g;
}

function walls(ctx) {
  const stone = std(0x6d6a64), plaster = std(0xe6d7b6, { roughness: 0.95 }), white = std(0xf7efe0);
  const tile = std(0x3b3f45, { roughness: 0.6, metalness: 0.1 });
  const h = WALL.h;
  const seg = (x1, z1, x2, z2) => {
    const L = Math.hypot(x2 - x1, z2 - z1);
    const g = new THREE.Group();
    g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    g.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    g.add(mesh(new THREE.BoxGeometry(L, 0.5, 0.78), stone, 0, 0.25, 0));
    g.add(mesh(new THREE.BoxGeometry(L, h - 0.5, 0.6), plaster, 0, 0.5 + (h - 0.5) / 2, 0));
    for (let k = 0; k < 3; k++) g.add(mesh(new THREE.BoxGeometry(L + 0.01, 0.06, 0.62), white, 0, h - 0.5 - k * 0.3, 0));
    const shape = new THREE.Shape();
    shape.moveTo(-0.78, 0); shape.lineTo(0.78, 0); shape.lineTo(0, 0.5); shape.closePath();
    const rg = new THREE.ExtrudeGeometry(shape, { depth: L + 0.8, bevelEnabled: false });
    rg.translate(0, 0, -(L + 0.8) / 2);
    rg.rotateY(Math.PI / 2);
    g.add(mesh(rg, tile, 0, h, 0));
    g.add(mesh(new THREE.BoxGeometry(L + 0.9, 0.14, 0.22), tile, 0, h + 0.5, 0));
    ctx.scene.add(g);
  };
  seg(-WALL.x, WALL.zBack, -3.5, WALL.zBack);
  seg(3.5, WALL.zBack, WALL.x, WALL.zBack);
  seg(-WALL.x, WALL.zBack, -WALL.x, WALL.zFront);
  seg(WALL.x, WALL.zBack, WALL.x, WALL.zFront);
}

// A moon gate cut all the way through the rear wall. The invisible disc makes
// the opening itself, not just the narrow wooden frame, a usable touch target.
function moonGate(ctx) {
  const gate = new THREE.Group();
  gate.position.z = WALL.zBack;
  ctx.scene.add(gate);
  const plaster = std(0xede2ca), wood = std(0x763d28), tile = std(0x39474b);
  const brass = std(0xd89f51, { metalness: .3 });
  const paper = std(0xd54b31, { emissive: 0xff5320 });
  const haloMat = new THREE.SpriteMaterial({
    map: ctx.glow, color: 0xff8032, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const wall = new THREE.Shape();
  wall.moveTo(-3.5, 0); wall.lineTo(-3.5, 4.65); wall.lineTo(3.5, 4.65); wall.lineTo(3.5, 0);
  const hole = new THREE.Path();
  hole.absarc(0, 2.2, 2.03, 0, 2 * Math.PI);
  wall.holes.push(hole);
  gate.add(mesh(new THREE.ExtrudeGeometry(wall, { depth: .65, bevelEnabled: false }), plaster, 0, 0, -.33));
  gate.add(mesh(new THREE.CylinderGeometry(2.04, 2.04, .82, 48, 1, true).rotateX(Math.PI / 2),
    std(0x633824, { side: THREE.DoubleSide }), 0, 2.2, 0));
  const target = new THREE.Mesh(new THREE.CircleGeometry(2.04, 48),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  target.position.y = 2.2;
  gate.add(target);
  for (const d of [-1, 1]) {
    gate.add(mesh(new THREE.TorusGeometry(2.03, .13, 8, 48), wood, 0, 2.2, d * .36));
    gate.add(mesh(new THREE.BoxGeometry(.28, 4.66, .91), wood, d * 3.41, 2.33, 0));
    const x = d * 2.71;
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(x, 3.55, 1.02);
    halo.scale.setScalar(3.6);
    halo.raycast = () => {};
    gate.add(halo);
    gate.add(mesh(new THREE.SphereGeometry(.39, 12, 8).scale(1, 1.32, 1), paper, x, 3.55, .83));
    for (const y of [3.08, 4.02]) gate.add(mesh(new THREE.CylinderGeometry(.2, .2, .13, 10), brass, x, y, .83));
    gate.add(mesh(new THREE.CylinderGeometry(.025, .025, .53, 5), wood, x, 4.25, .83));
    gate.add(mesh(new THREE.ConeGeometry(.08, .46, 8), paper, x, 2.83, .83));
  }
  gate.add(mesh(new THREE.BoxGeometry(7.85, .23, 1.1), wood, 0, 4.55, 0));
  const roof = new THREE.BoxGeometry(8.74, .19, 2.6, 24, 1, 12);
  const p = roof.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 4.37, z = Math.abs(p.getZ(i)) / 1.3;
    p.setY(i, p.getY(i) + .36 * x ** 4 + .75 * (1 - z) ** 2);
  }
  roof.computeVertexNormals();
  gate.add(mesh(roof, tile, 0, 4.7, 0));
  for (let i = 0; i < 11; i++) {
    const step = mesh(makeRockGeometry(63 + i, 0.1, 0xaba291), rockMaterial, Math.sin(i * 1.2) * .32, .1, 5.71 - i * 1.16);
    step.scale.set(rand(.65,1.05), .1, .54);
    gate.add(step);
  }
  ctx.updaters.push((dt, t) => {
    paper.emissiveIntensity = .12 + ctx.night * 2.1;
    haloMat.opacity = ctx.night * (.55 + .04 * Math.sin(t * 3));
  });
  interactive(ctx, gate, { name: '月洞门', hint: '轻触门环，昼夜交替', onClick: () => ctx.toggleNight() });
}

// Rounded karikomi beds, instanced so the whole planted border costs two draws.
function borders(ctx) {
  const beds = [
    [-24,-14,3.5], [-18,-16.8,3], [-13,-16,2.1], [-7,-16.3,2.7], [-4,-17.2,1.4],
    [5,-17,2.2], [10,-16,2.5], [15,-15,1.8], [24.8,-15.5,2.1], [25.5,-10,1.55],
    [-24.7,-6,2.2], [-24,-1,2.4], [-25,5.5,2.6], [-23,11,2.45], [25.7,5,1.25],
    [-.8,-27,2.3], [2.5,-28,2.5], [4.8,-30,3],
    [-18,15,2.1], [15.5,18,1.7], [-18,19,1.45], [5,-25.5,3.5], [-6,-25,3.5],
  ];
  const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), std(0xffffff, { flatShading: true }), beds.length * 8);
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.064, 0), std(0xffffff), beds.length * 24);
  const o = new THREE.Object3D(), c = new THREE.Color();
  const greens = [0x648137, 0x52723d, 0x789746, 0x375e3e, 0x85a751];
  beds.forEach(([x, z, r], i) => {
    for (let j = 0; j < 8; j++) {
      const a = j * 2.4, d = Math.sqrt(j / 8) * r, k = i * 8 + j;
      const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d * .65;
      const by = groundHeight(bx, bz) + .08, size = (.95 - .063 * j) * Math.sqrt(r);
      o.position.set(bx, by, bz); o.scale.set(size, size * .72, size * .91); o.updateMatrix();
      bushes.setMatrixAt(k, o.matrix); bushes.setColorAt(k, c.set(greens[(i + j) % greens.length]));
      for (let l = 0; l < 3; l++) {
        const b = rand(0, 6.28), h = rand(.23, .92), w = Math.sqrt(1 - h * h);
        o.position.set(bx + Math.sin(b) * size * w, by + size * h * .72, bz + Math.cos(b) * size * w * .91);
        o.scale.setScalar(rand(.7,1.4)); o.updateMatrix();
        flowers.setMatrixAt(k * 3 + l, o.matrix); flowers.setColorAt(k * 3 + l, c.set(i % 2 ? 0xffb4b4 : 0xffefd4));
      }
    }
  });
  bushes.castShadow = bushes.receiveShadow = true;
  ctx.scene.add(bushes, flowers);
  ctx.updaters.push(() => { flowers.visible = ctx.env.snow < .35; });
}

function veranda(ctx) {
  const g = new THREE.Group();
  g.position.set(0, 0, 16);
  ctx.scene.add(g);
  const dark = std(0x4a3020, { roughness: 0.7 });
  const n = 9, depth = 4.2, pw = depth / n;
  for (let i = 0; i < n; i++) {
    g.add(mesh(new THREE.BoxGeometry(30, 0.12, pw * 0.94), std(i % 2 ? 0x9b6b43 : 0x8a5c37, { roughness: 0.55 }),
      0, 0.66, -depth / 2 + pw * (i + 0.5)));
  }
  g.add(mesh(new THREE.BoxGeometry(30.3, 0.26, 0.26), dark, 0, 0.5, -depth / 2));
  for (const x of [-15, -10, -5, 0, 5, 10, 15]) g.add(mesh(new THREE.BoxGeometry(0.28, 0.6, 0.28), dark, x, 0.3, -depth / 2 + 0.1));
  // Kutsunugi-ishi (shoe-removal stone) and cushions
  const step = mesh(makeRockGeometry(42, 0), rockMaterial, 0, 0.12, -depth / 2 - 0.9);
  step.scale.set(1.3, 0.35, 0.7);
  g.add(step);
  for (const x of [TEA_X - .8, TEA_X + .8, 3.6]) {
    const cush = mesh(new THREE.BoxGeometry(1, 0.12, 1), std(0x6b2f3a), x, 0.78, 0.2);
    g.add(cush);
  }
  ctx.veranda = g;
}

function path(ctx) {
  const curve = new THREE.CatmullRomCurve3([
    [16.2, 15], [17.5, 12.8], [21.5, 10.5], [23.4, 5], [23, -1.5], [23.6, -7], [21.5, -11.4],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  ctx.path = curve;
  const L = curve.getLength(), n = Math.floor(L / 1.15);
  const mat = rockMaterial;
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n);
    const s = mesh(makeRockGeometry(i * 1.3 + 5, 0.15, 0x8a867e), mat, p.x + rand(-0.15, 0.15), groundHeight(p.x, p.z) + 0.02, p.z);
    s.scale.set(rand(0.45, 0.6), 0.13, rand(0.4, 0.55));
    s.rotation.y = rand(0, Math.PI);
    ctx.scene.add(s);
  }
}
