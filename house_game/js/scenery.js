import * as THREE from 'three';
import { rand, lerp } from './util.js';

const C = (h) => new THREE.Color(h);
const PAL = {
  top: [C(0x7fb0dc), C(0x101932)],
  hor: [C(0xe9e0cf), C(0x586589)],
  hemiSky: [C(0xfff4e8), C(0x677eb0)],
  hemiGround: [C(0xab9784), C(0x343957)],
  sun: [C(0xfff0d8), C(0xb4d7ff)],
  snowGround: C(0xc8d0d8),
  bolt: C(0xdfe6ff),
};

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

// Shakkei: continuous overlapping ridges. Their feet dissolve into the same
// haze as the horizon without fogging out the garden foreground.
function mountainRange(scene, sky, radius, base, relief, seed, ink) {
  const pos = [], shades = [], indices = [];
  const n = 1024;
  const height = a => base + relief * (
    0.44 * Math.sin(6 * a + seed) + 0.27 * Math.sin(13 * a - seed) +
    0.17 * Math.sin(27 * a + seed * 3) + 0.08 * Math.cos(53 * a) +
    0.035 * Math.sin(114 * a + seed) + 0.017 * Math.cos(287 * a - seed));
  for (let i = 0; i <= n; i++) {
    const a = i * 2 * Math.PI / n, h = height(a);
    const x = radius * Math.sin(a), z = -radius * Math.cos(a);
    pos.push(x, -36, z, x, h, z);
    shades.push(0, (height(a + 0.012) - h) / relief);
    const k = i * 2;
    if (i) indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('shade', new THREE.Float32BufferAttribute(shades, 1));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...sky.uniforms, uInk: { value: C(ink) }, uHeight: { value: base }, uRelief: { value: relief } },
    vertexShader: `attribute float shade; varying vec3 vPos; varying float vShade;
      void main(){ vPos = position; vShade = shade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 uInk, uHor; uniform float uHeight, uRelief, uNight, uCover, uTime;
      varying vec3 vPos; varying float vShade;
      void main(){
        float wav = sin(vPos.x * 0.075 + uTime * 0.06) + sin(vPos.z * 0.05);
        float f = smoothstep(uHeight - uRelief * 1.6, uHeight + uRelief * 0.65, vPos.y + 1.4 * wav);
        vec3 ink = mix(uInk, uInk * vec3(.066,.095,.19), uNight) * (1.0 + vShade * 0.7);
        vec3 mist = mix(uHor, uHor * 0.68, uNight);
        gl_FragColor = vec4(mix(mist, ink, (.18 + .82 * f) * (1. - uCover * .35)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Mesh(geo, mat));
}

export function createScenery(ctx) {
  const { scene, renderer } = ctx;
  scene.fog = new THREE.Fog(PAL.hor[0].clone(), 80, 320);

  const hemi = new THREE.HemisphereLight(0xfff4e8, 0xab9784, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.8);
  sun.castShadow = true;
  const big = !ctx.lowPower && renderer.capabilities.maxTextureSize >= 8192;
  sun.shadow.mapSize.set(big ? 4096 : 2048, big ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 220 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // Gradient sky with sun / moon disc; colours share the fog palette so the horizon blends.
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
      uNight: { value: 0 }, uCover: { value: 0 }, uTime: ctx.uTime,
      uCloudColor: { value: new THREE.Color() }, uCloud: { value: 0 },
    },
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uTop, uHor, uCloudColor; uniform float uNight, uCover, uCloud, uTime; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(uHor, uTop, smoothstep(-.015, .21, d.y));
        float r = distance(d, normalize(vec3(-.36,.083,-1.)));
        vec3 glow = mix(vec3(1.,.52,.21), vec3(.4,.62,1.), uNight);
        col += glow * .55 * exp(-r * 8.) * (1. - uCover);
        vec3 disk = mix(vec3(2.4,.33,.16), vec3(1.8,2.2,3.),uNight);
        col = mix(col, disk, (1. - smoothstep(.042,.044,r)) * (1. - uCover));
        float x = d.x * 9. - uTime * .027, y = d.y * 90.;
        float cloud = sin(y + sin(x * .77)) + .58 * sin(y * 1.93 + x + d.z * 7.) + .42 * sin(y * 4.3 - x);
        col = mix(col, uCloudColor, smoothstep(.48,1.9, cloud) * uCloud * .4 * (1. - smoothstep(.14,.5,d.y)));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), skyMat));

  // Stars
  const sp = new Float32Array(1600 * 3);
  for (let i = 0; i < 1600; i++) {
    const v = new THREE.Vector3(rand(-1, 1), rand(0.04, 1), rand(-1, 1)).normalize().multiplyScalar(560);
    sp.set([v.x, v.y, v.z], i * 3);
  }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3)),
    new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);

  // Fireflies
  const FN = 90, glow = glowTexture();
  ctx.glow = glow;
  const fpos = new Float32Array(FN * 3), fcol = new Float32Array(FN * 3);
  const flies = Array.from({ length: FN }, () => ({ x: rand(-26, 26), y: rand(0.4, 3), z: rand(-18, 13), ph: rand(0, 20), sp: rand(0.3, 0.8) }));
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  fgeo.setAttribute('color', new THREE.BufferAttribute(fcol, 3));
  const fireflies = new THREE.Points(fgeo, new THREE.PointsMaterial({
    size: 0.35, map: glow, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  mountainRange(scene, skyMat, 305, 26, 27, 2.1, 0x91a6b4);
  mountainRange(scene, skyMat, 210, 15, 17, 5.5, 0x688d9c);
  mountainRange(scene, skyMat, 133, 10, 11, 7.4, 0x417480);
  mountainRange(scene, skyMat, 94, 5, 7, 1.3, 0x3a6564);

  const dir = new THREE.Vector3();
  const dayDir = new THREE.Vector3(-28, 35, 14).normalize();
  const nightDir = new THREE.Vector3(18, 60, -24).normalize();
  ctx.updaters.push((dt, t) => {
    const n = ctx.night, e = ctx.env, fl = ctx.flash || 0;
    const overcast = Math.max(e.rain, e.snowfall * 0.6);
    hemi.intensity = lerp(1.65, 0.85, n) * (1 + overcast * 0.18) + fl * 3;
    hemi.color.lerpColors(...PAL.hemiSky, n);
    hemi.groundColor.lerpColors(...PAL.hemiGround, n).lerp(PAL.snowGround, e.snow * (1 - n));
    sun.intensity = lerp(2.45 * e.sunMul, 0.74 * (1 - overcast * 0.6), n);
    sun.shadow.intensity = 0.83 - overcast * 0.35;
    // strong bumps alias under moonlight; snow fills in the grooves
    const bump = lerp(3, 1.2, n) * (1 - e.snow * 0.75);
    ctx.sand.mesh.material.bumpScale = ctx.sand.editing ? Math.max(2.4, bump) : bump;
    sun.color.lerpColors(e.sun, PAL.sun[1], n);
    dir.lerpVectors(dayDir, nightDir, n).normalize();
    sun.position.copy(dir).multiplyScalar(100);
    skyMat.uniforms.uNight.value = n;
    skyMat.uniforms.uCover.value = overcast;
    skyMat.uniforms.uCloud.value = e.cloud * (1 - 0.96 * n);
    skyMat.uniforms.uCloudColor.value.copy(e.cloudColor);
    skyMat.uniforms.uTop.value.lerpColors(e.top, PAL.top[1], n);
    skyMat.uniforms.uHor.value.lerpColors(e.hor, PAL.hor[1], n);
    if (fl > 0) { skyMat.uniforms.uTop.value.lerp(PAL.bolt, fl * 0.6); skyMat.uniforms.uHor.value.lerp(PAL.bolt, fl * 0.6); }
    scene.fog.color.copy(skyMat.uniforms.uHor.value);
    scene.fog.near = e.fogNear; scene.fog.far = e.fogFar;
    renderer.toneMappingExposure = lerp(1.05, 1.25, n) + fl * 0.6;
    stars.material.opacity = n * (1 - overcast);
    stars.visible = stars.material.opacity > .01;
    stars.rotation.y = t * 0.004;
    const flyOn = n * (1 - e.snow) * (1 - e.rain * 0.7);
    fireflies.visible = flyOn > .01;
    if (!fireflies.visible) return;
    for (let i = 0; i < FN; i++) {
      const f = flies[i], k = t * f.sp + f.ph;
      fpos[i * 3] = f.x + Math.sin(k * 0.7) * 1.5;
      fpos[i * 3 + 1] = f.y + Math.sin(k * 1.3) * 0.4;
      fpos[i * 3 + 2] = f.z + Math.cos(k * 0.5) * 1.5;
      const b = flyOn * Math.max(0, Math.sin(k * 2.2)) ** 3;
      fcol[i * 3] = 0.8 * b; fcol[i * 3 + 1] = 1.0 * b; fcol[i * 3 + 2] = 0.35 * b;
    }
    fgeo.attributes.position.needsUpdate = true;
    fgeo.attributes.color.needsUpdate = true;
  });
}
