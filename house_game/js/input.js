import * as THREE from 'three';

// Canvas gestures and the rake palette share the same pointer lifecycle. A
// cancelled gesture or a pinch must never turn into a tap on the scene.
export function createInput(ctx, view, album) {
  const { camera, sand, sfx } = ctx;
  const el = ctx.renderer.domElement;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  ray.params.Line.threshold = .05;
  const tooltip = document.getElementById('tooltip');
  const undo = document.getElementById('btn-undo');
  const brushes = document.querySelectorAll('[data-brush]');
  let down = null, stroke = null, brush = 'wide', hover = null, lastHover = 0, lastSound = 0;

  function aim(x, y) {
    ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
    ray.setFromCamera(ndc, camera);
  }
  function pick(x, y) {
    aim(x, y);
    const point = sand.pick(ray);
    const distance = point ? point.distanceTo(camera.position) : Infinity;
    for (const hit of ray.intersectObjects(ctx.interactives, true)) {
      if (hit.distance > distance + .05) break;
      let o = hit.object;
      while (o && !o.userData.interactive) o = o.parent;
      const info = o?.userData.interactive;
      if (o?.visible && info && !info.disabled) return { info, hit };
    }
    return point && !sand.onIsland(point) ? { point } : null;
  }

  function hideHover() {
    hover = null;
    tooltip.style.opacity = 0;
    el.style.cursor = '';
  }
  function updateHover() {
    if (!hover || down || sand.editing) return;
    const now = performance.now();
    if (now - lastHover < 65) return;
    lastHover = now;
    const { x, y } = hover;
    const hit = pick(x, y);
    el.style.cursor = hit ? 'pointer' : '';
    if (!hit) { tooltip.style.opacity = 0; return; }
    const name = hit.info?.name || '白砂';
    if (tooltip.dataset.name !== name) {
      tooltip.dataset.name = name;
      const hint = document.createElement('small');
      hint.textContent = hit.info?.hint || '轻点投下石子';
      tooltip.replaceChildren(name, hint);
    }
    tooltip.style.opacity = 1;
    tooltip.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - tooltip.offsetWidth - 8))}px`;
    tooltip.style.top = `${y + tooltip.offsetHeight + 20 < innerHeight ? y + 14 : y - tooltip.offsetHeight - 10}px`;
  }

  function stop() {
    const id = down?.id;
    down = stroke = null;
    if (id !== undefined && el.hasPointerCapture(id)) el.releasePointerCapture(id);
    undo.disabled = !sand.canUndo;
    hideHover();
  }
  function draw(e) {
    aim(e.clientX, e.clientY);
    const p = sand.pick(ray);
    if (!p || sand.onIsland(p)) { stroke.pts.length = 0; return; }
    if (stroke.add(p.x, p.z)) {
      if (undo.disabled) undo.disabled = false;
      album.discover('白砂');
      if (e.timeStamp - lastSound > 130) { sfx.rake(); lastSound = e.timeStamp; }
    }
  }
  el.addEventListener('pointerdown', e => {
    hideHover();
    if (!e.isPrimary || e.button !== 0) { down = stroke = null; return; }
    sfx.init();
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, t: performance.now(), moved: false };
    if (!sand.editing) return;
    view.settle();
    el.setPointerCapture(e.pointerId);
    stroke = new sand.Stroke(brush, true);
    draw(e);
  }, { capture: true });
  el.addEventListener('pointermove', e => {
    if (!down) {
      if (!e.buttons && e.pointerType === 'mouse') hover = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.pointerId !== down.id) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
    if (!stroke) return;
    const samples = e.getCoalescedEvents?.();
    if (samples?.length) samples.forEach(draw); else draw(e);
  });
  el.addEventListener('pointerleave', hideHover);
  window.addEventListener('pointerup', e => {
    if (down?.id !== e.pointerId) return;
    const tap = !stroke && !down.moved && e.target === el && performance.now() - down.t < 500;
    if (stroke) draw(e);
    stop();
    if (!tap) return;
    const hit = pick(e.clientX, e.clientY);
    if (hit?.info) {
      hit.info.onClick(hit.hit.point, hit.hit.object);
      album.discover(hit.info.name);
    } else if (hit?.point) {
      sand.ripple(hit.point.x, hit.point.z);
      sfx.pebble();
      album.discover('白砂');
    }
  });
  for (const event of ['pointercancel', 'lostpointercapture']) {
    el.addEventListener(event, e => { if (e.pointerId === down?.id) stop(); });
  }
  window.addEventListener('blur', stop);
  brushes.forEach(button => button.addEventListener('click', () => {
    stop();
    brush = button.dataset.brush;
    brushes.forEach(b => b.setAttribute('aria-pressed', b === button));
  }));
  document.getElementById('btn-reset').addEventListener('click', () => {
    stop();
    sand.reset();
    undo.disabled = false;
    sfx.rake();
    ctx.toast('已重铺砂纹 · 可撤销');
  });
  undo.addEventListener('click', () => {
    stop();
    sand.undo();
    undo.disabled = !sand.canUndo;
    ctx.toast('已撤销上一步');
  });
  return { updateHover, stop };
}
