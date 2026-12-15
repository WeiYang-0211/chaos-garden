import * as THREE from 'three';
import { smooth, clamp } from './util.js';
import { SAND } from './sand.js';

// One owner of the camera at a time. Ordinary orbiting can interrupt a return
// to the garden; drawing always starts from a stable, bed-aligned viewpoint.
export function createView(ctx) {
  const { camera, controls } = ctx;
  const modes = ['home', 'rake', 'rotate', 'follow'];
  const pos = new THREE.Vector3(), target = new THREE.Vector3();
  const from = new THREE.Vector3(), fromTarget = new THREE.Vector3();
  const goal = new THREE.Vector3(), look = new THREE.Vector3();
  let mode = 'home', progress = 1, atHome = true;

  function frameGarden() {
    const portrait = clamp((1.36 - camera.aspect) / .88, 0, 1);
    pos.set(5 - 17 * portrait, 13.5 + 6 * portrait, 37 + 8 * portrait);
    target.set(3 * portrait, 4.2 - 1.5 * portrait, -3 - 2 * portrait);
  }

  function frameSand() {
    // Turn the long axis vertically on phones. Reserve actual UI heights,
    // including the second tool row and device safe areas, before fitting.
    const vertical = camera.aspect < 1;
    const top = document.getElementById('seasons').getBoundingClientRect().bottom + 12;
    const bottom = innerHeight - document.getElementById('dock').getBoundingClientRect().top + 12;
    const halfWidth = (vertical ? SAND.D : SAND.W) / 2 + 1.2;
    const halfHeight = (vertical ? SAND.W : SAND.D) / 2 + 1;
    const usable = Math.max(.38, 1 - (top + bottom) / innerHeight);
    const span = Math.max(halfHeight / usable, halfWidth / camera.aspect);
    const distance = span / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const axis = vertical ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    target.copy(axis).multiplyScalar(span * (bottom - top) / innerHeight);
    pos.copy(target).addScaledVector(axis, distance * .06);
    pos.y = distance;
  }

  function settle() {
    if (progress >= 1) return;
    progress = 1;
    camera.position.copy(pos);
    controls.target.copy(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function frame(instant) {
    if (mode === 'rake') frameSand(); else frameGarden();
    from.copy(camera.position);
    fromTarget.copy(controls.target);
    progress = 0;
    if (instant || ctx.reducedMotion) settle();
  }

  function select(next) {
    const previous = mode;
    mode = next === mode ? 'home' : next;
    const rake = mode === 'rake', follow = mode === 'follow';
    // Flush residual orbit damping so an interrupted fling cannot pull the
    // camera off centre on the first frame after a transition.
    controls.autoRotate = false;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = !ctx.reducedMotion;
    controls.enabled = !rake && !follow;
    controls.autoRotate = mode === 'rotate';
    ctx.sand.setEditing(rake);
    document.body.classList.toggle('raking', rake);
    document.body.classList.toggle('following', follow);
    document.getElementById('rake-tools').hidden = !rake;
    for (const id of modes) document.getElementById(`btn-${id}`).setAttribute('aria-pressed', id === mode);
    atHome = mode === 'home';
    progress = 1;
    if (follow) return;
    // Stop auto-rotation in place, rather than snapping back to its start.
    if (next === 'rotate' && previous === 'rotate') { atHome = false; return; }
    if (mode === 'rotate' && previous === 'home') return;
    frame(false);
  }

  controls.addEventListener('start', () => { progress = 1; });
  controls.addEventListener('change', () => {
    if (mode === 'home' && progress === 1 && camera.position.distanceToSquared(pos) > .001) atHome = false;
  });
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = 45 + 12 * clamp((1.22 - camera.aspect) / .76, 0, 1);
    camera.updateProjectionMatrix();
    if (atHome || mode === 'rake' || progress < 1) frame(true);
  }
  resize();

  function update(dt) {
    if (mode === 'follow') {
      const d = ctx.dragon;
      goal.copy(d.headPos).addScaledVector(d.forward, -10);
      goal.y = Math.max(goal.y + 4, 3);
      camera.position.lerp(goal, 1 - Math.exp(-dt * 2.5));
      look.copy(d.headPos).addScaledVector(d.forward, 4);
      controls.target.lerp(look, 1 - Math.exp(-dt * 4));
      camera.lookAt(controls.target);
    } else if (progress < 1) {
      progress = Math.min(1, progress + dt / .78);
      const k = smooth(progress);
      camera.position.lerpVectors(from, pos, k);
      controls.target.lerpVectors(fromTarget, target, k);
      // Rise gently above the garden if returning from its opposite side.
      camera.position.y += 4 * k * (1 - k) * Math.max(0, from.distanceTo(pos) - 35) * .3;
      camera.lookAt(controls.target);
    } else if (controls.enabled) controls.update(dt);
  }
  return { select, resize, update, settle, get mode() { return mode; } };
}
