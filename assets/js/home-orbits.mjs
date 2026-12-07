import { buildFields, adjacentFieldIndex, radiusForCount, orbitLayout, orbitAxes, fieldPosition, placeFieldLabels, overlapArea } from './home-orbit-model.mjs?v=5';

if (document.readyState === 'loading') {
  await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
}

const stage = document.getElementById('interest-orbit');
if (stage) initialize().catch((error) => {
  stage.dataset.orbitReady = 'fallback';
  console.warn('The work index remains available without the 3D view.', error);
});

async function initialize() {
  const THREE = await import('./vendor/three/three.module.min.js');
  const fields = buildFields(window.PORTFOLIO_PROJECTS || []);
  if (!fields.length) return;
  const host = document.getElementById('orbit-canvas');
  const targets = document.getElementById('orbit-targets');
  const fallback = document.getElementById('orbit-fallback');
  const pause = document.getElementById('orbit-pause');
  const panel = document.getElementById('orbit-dialog');
  const previousField = document.getElementById('orbit-field-previous');
  const nextField = document.getElementById('orbit-field-next');
  const peek = document.getElementById('orbit-peek');
  const rocket = document.getElementById('orbit-rocket');
  const rocketHeading = rocket.querySelector('.orbit-rocket-heading');
  const finePointer = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
  camera.position.z = 1000;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.dataset.renderer = 'three';
  host.append(renderer.domElement);

  const ambient = new THREE.HemisphereLight('#ffffff', '#53575a', 1.9);
  const key = new THREE.DirectionalLight('#fffaf2', 3.0);
  key.position.set(-450, 470, 600);
  const fill = new THREE.DirectionalLight('#e1e8ed', 0.8);
  fill.position.set(400, -160, 280);
  scene.add(ambient, key, fill);

  let layout;
  let elapsed = 0;
  let frame = 0;
  let previousTime = 0;
  let lastDraw = 0;
  let visible = true;
  let lost = false;
  let userPaused = media.matches;
  let hoverTarget = null;
  let focusTarget = null;
  let activePeek = null;
  let identityBox;
  let paintedPositions = [];
  let paintedLabels = [];
  let focusedIndex = -1;
  let focusOpen = false;
  let focusMix = 0;
  let orbitalRotation = 0;
  let focusTurn = null;
  let pendingPanelFocus = false;
  let fieldSwitch = null;
  let navigationFocus = null;
  let dwellIndex = -1;
  let dwellStarted = 0;
  let cooldownUntil = 0;
  let returnFocus = null;
  const pointer = { active: false, x: 0, y: 0, rocketX: 0, rocketY: 0, angle: 0, landingField: null, landingAngle: 0 };
  const textures = [];
  const round = (value) => Math.round(value * 100) / 100;
  const url = (project) => `project.html?id=${encodeURIComponent(project.id)}`;
  const sphere = new THREE.SphereGeometry(1, 56, 36);
  const moonSphere = new THREE.SphereGeometry(1, 32, 20);
  const ringGeometry = new THREE.RingGeometry(1.19, 1.49, 96);
  const resources = [];
  const pathMaterial = new THREE.LineBasicMaterial({ color: '#a7afb1', transparent: true, opacity: 0.28 });
  const localRingMaterial = new THREE.LineBasicMaterial({ color: '#a7afb1', transparent: true, opacity: 0.48 });
  const systemPaths = [0, 1, 2].map((tier) => {
    const path = new THREE.LineLoop(new THREE.BufferGeometry(), pathMaterial);
    path.userData.tier = tier;
    scene.add(path);
    return path;
  });
  host.dataset.orbitTiers = '3';

  function makeTexture(field) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const image = context.createImageData(canvas.width, canvas.height);
    const color = new THREE.Color(field.color).convertLinearToSRGB();
    let seed = field.seed;
    const random = () => {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      return (seed >>> 0) / 4294967296;
    };
    // Sample a spherical field so the mineral pattern joins at the UV seam.
    for (let y = 0; y < canvas.height; y++) {
      const phi = y / (canvas.height - 1) * Math.PI;
      for (let x = 0; x < canvas.width; x++) {
        const theta = x / (canvas.width - 1) * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(theta);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(theta);
        let value = 0;
        for (let layer = 0; layer < 5; layer++) {
          const frequency = 3.3 * 2 ** layer;
          value += Math.sin(nx * frequency + Math.sin(nz * frequency * 0.7 + field.seed))
            * Math.cos(ny * frequency * 0.83 + nz * 2) / 2 ** (layer + 1);
        }
        const grain = (random() - 0.5) * 0.1;
        const vein = Math.abs(Math.sin(value * 7 + ny * 8)) < 0.055 ? -0.07 : 0;
        const level = Math.max(0.25, 0.88 + value * 0.17 + grain + vein);
        const i = (y * canvas.width + x) * 4;
        image.data[i] = Math.min(255, color.r * 255 * level);
        image.data[i + 1] = Math.min(255, color.g * 255 * level);
        image.data[i + 2] = Math.min(255, color.b * 255 * level);
        image.data[i + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    textures.push(texture);
    return texture;
  }

  function makeLocalOrbit() {
    const points = Array.from({ length: 128 }, (_, i) => {
      const a = i / 128 * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.46, Math.sin(a) * 0.89);
    });
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    resources.push(geometry);
    return new THREE.LineLoop(geometry, localRingMaterial);
  }

  const systems = fields.map((field) => {
    const group = new THREE.Group();
    const texture = makeTexture(field);
    const material = new THREE.MeshStandardMaterial({
      map: texture, bumpMap: texture, bumpScale: 0.45,
      roughness: field.roughness, metalness: field.metalness, transparent: true
    });
    resources.push(material);
    const planet = new THREE.Mesh(sphere, material);
    planet.rotation.z = -0.2;
    const orbit = makeLocalOrbit();
    group.add(planet, orbit);
    let ring = null;
    if (field.id === 'robotic') {
      const ringMaterial = new THREE.MeshStandardMaterial({ color: '#b5a796', side: THREE.DoubleSide, transparent: true, opacity: 0.57, roughness: 0.8 });
      resources.push(ringMaterial);
      ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.rotation.set(1.13, 0.12, -0.25);
      group.add(ring);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'planet-target';
    button.dataset.field = field.id;
    button.dataset.tier = field.tier;
    button.dataset.count = field.count;
    button.setAttribute('aria-label', field.count ? `${field.label}, ${field.count} ${field.count === 1 ? 'work' : 'works'}` : `${field.label}, personal practice`);
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'false');
    const label = document.createElement('span');
    label.className = 'planet-label';
    const name = document.createElement('strong');
    name.textContent = field.label;
    const count = document.createElement('small');
    count.textContent = field.count ? `${field.count} ${field.count === 1 ? 'work' : 'works'}` : 'Practice';
    label.append(name, count);
    button.append(label);
    button.addEventListener('click', (event) => openField(field, button, event.detail === 0));
    targets.append(button);

    const moons = field.works.map((work, index) => {
      const tone = [0.42, 0.52, 0.62, 0.72, 0.47][index % 5];
      const moonMaterial = material.clone();
      moonMaterial.color.setScalar(tone);
      moonMaterial.bumpScale = 0.2;
      resources.push(moonMaterial);
      const mesh = new THREE.Mesh(moonSphere, moonMaterial);
      const anchor = document.createElement('a');
      anchor.className = 'moon-target';
      anchor.href = url(work);
      anchor.dataset.project = work.id;
      anchor.dataset.field = field.id;
      anchor.dataset.tone = String(tone);
      anchor.setAttribute('aria-label', `${work.title}, ${work.year}`);
      const hidden = document.createElement('span');
      hidden.className = 'orbit-sr';
      hidden.textContent = work.title;
      anchor.append(hidden);
      anchor.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') showPeek(work, anchor); });
      anchor.addEventListener('pointerleave', hidePeek);
      anchor.addEventListener('focus', () => showPeek(work, anchor));
      anchor.addEventListener('blur', hidePeek);
      targets.append(anchor);
      group.add(mesh);
      return { mesh, anchor, work, phase: index / field.count * Math.PI * 2 + field.seed * 0.1 };
    });
    scene.add(group);
    return { field, group, planet, ring, orbit, button, label, moons, scale: 1 };
  });

  function updateTheme() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const color = dark ? '#839093' : '#8c9fac';
    pathMaterial.color.set(color);
    pathMaterial.opacity = dark ? 0.28 : 0.34;
    localRingMaterial.color.set(color);
    localRingMaterial.opacity = dark ? 0.38 : 0.48;
    ambient.intensity = dark ? 1.6 : 1.9;
    key.intensity = dark ? 2.8 : 3.0;
    renderer.toneMappingExposure = dark ? 1.06 : 1.15;
    schedule();
  }

  function resize() {
    pointer.landingField = null;
    layout = orbitLayout(stage.clientWidth, stage.clientHeight);
    camera.left = -layout.width / 2;
    camera.right = layout.width / 2;
    camera.top = layout.height / 2;
    camera.bottom = -layout.height / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(layout.width, layout.height);
    const identity = stage.querySelector('.orbit-identity');
    identityBox = { x: layout.centerX - identity.offsetWidth / 2, y: layout.centerY - identity.offsetHeight / 2, width: identity.offsetWidth, height: identity.offsetHeight };
    const largest = Math.max(1, ...fields.map((field) => field.count));
    const innerAxes = orbitAxes(0, layout);
    const identityClearance = Math.min(...Array.from({ length: 180 }, (_, i) => {
      const a = i / 180 * Math.PI * 2;
      return Math.hypot(Math.max(0, Math.abs(Math.cos(a) * innerAxes.x) - identity.offsetWidth / 2), Math.max(0, Math.abs(Math.sin(a) * innerAxes.y) - identity.offsetHeight / 2));
    })) - 4;
    const radiusLimit = Math.max(8, Math.min(identityClearance, layout.width / 2 - layout.orbitX - 12));
    layout.unit = Math.min(layout.unit, radiusLimit / Math.cbrt(largest));
    if (layout.width <= 360) layout.unit = Math.min(layout.unit, 7.9);
    systemPaths.forEach((path) => {
      const axes = orbitAxes(path.userData.tier, layout);
      const points = Array.from({ length: 180 }, (_, i) => {
        const a = i / 180 * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a) * axes.x, layout.height / 2 - layout.centerY - Math.sin(a) * axes.y, -160);
      });
      path.geometry.dispose();
      path.geometry = new THREE.BufferGeometry().setFromPoints(points);
    });
    systems.forEach((system) => {
      const radius = system.field.count ? radiusForCount(system.field.count, layout.unit) : layout.unit * 0.52;
      system.radius = radius;
      system.button.style.setProperty('--planet-diameter', `${radius * 2}px`);
      system.button.dataset.radius = round(radius);
      const axes = orbitAxes(system.field.tier, layout);
      system.button.dataset.orbitX = round(axes.x);
      system.button.dataset.orbitY = round(axes.y);
      system.labelWidth = system.label.offsetWidth;
      system.labelHeight = system.label.offsetHeight;
      system.orbit.scale.setScalar(radius + layout.moonGap);
      system.ring?.scale.setScalar(radius);
    });
    schedule();
  }

  function place(element, x, y) {
    element.style.left = `${round(x)}px`;
    element.style.top = `${round(y)}px`;
  }

  function paint() {
    const active = hoverTarget || focusTarget;
    const positions = systems.map((system, index) => {
      const point = fieldPosition(system.field, layout, orbitalRotation);
      if (index === focusedIndex) {
        point.x += (layout.centerX - point.x) * focusMix;
        point.y += (layout.height * (layout.width < 960 ? 0.27 : 0.46) - point.y) * focusMix;
        point.z += (100 - point.z) * focusMix;
      }
      return { ...point, radius: system.radius, labelWidth: system.labelWidth, labelHeight: system.labelHeight };
    });
    let activeIndex = -1;
    if (focusedIndex < 0) {
      if (pointer.active) {
        let nearest = 34;
        positions.forEach((point, index) => {
          const distance = Math.hypot(pointer.rocketX - point.x, pointer.rocketY - point.y) - point.radius;
          if (distance < nearest) { nearest = distance; activeIndex = index; }
        });
      } else if (active?.classList.contains('planet-target')) {
        activeIndex = systems.findIndex((system) => system.button === active);
      }
    }
    if (pointer.active && activeIndex >= 0 && performance.now() >= cooldownUntil && focusedIndex < 0) {
      if (dwellIndex !== activeIndex) { dwellIndex = activeIndex; dwellStarted = performance.now(); }
      else if (performance.now() - dwellStarted >= 420) {
        openField(fields[activeIndex], systems[activeIndex].button);
        activeIndex = -1;
      }
    } else { dwellIndex = -1; }
    paintedPositions = positions;
    const caption = activeIndex < 0 ? null : placeFieldLabels([positions[activeIndex]], layout, identityBox, positions)[0];
    paintedLabels = caption ? [caption] : [];
    systems.forEach((system, index) => {
      const point = positions[index];
      system.group.position.set(point.x - layout.width / 2, layout.height / 2 - point.y, point.z);
      place(system.button, point.x, point.y);
      system.button.dataset.caption = String(index === activeIndex);
      if (index === activeIndex && caption) {
        system.label.style.left = `${round(system.radius + caption.x - point.x)}px`;
        system.label.style.top = `${round(system.radius + caption.y - point.y)}px`;
      }
      const highlighted = index === activeIndex || active?.dataset.field === system.field.id;
      const focusRadiusLimit = layout.width < 960
        ? Math.min(60, layout.height * 0.27 - 62)
        : Math.min(116, layout.width * 0.12, layout.height * 0.2);
      const focusRadius = Math.min(focusRadiusLimit, Math.max(system.radius * 2.6, focusRadiusLimit * 0.8));
      const boost = index === focusedIndex ? 1 + focusMix * (focusRadius / system.radius - 1) : 1;
      const opacity = index === focusedIndex ? 1 : 1 - focusMix * 0.9;
      const targetScale = (highlighted && focusedIndex < 0 ? 1.055 : 1) * boost;
      system.scale = focusedIndex >= 0 || media.matches ? targetScale : system.scale + (targetScale - system.scale) * 0.18;
      system.planet.scale.setScalar(system.radius * system.scale);
      system.planet.material.opacity = opacity;
      system.button.dataset.renderRadius = round(system.radius * system.scale);
      system.orbit.scale.setScalar((system.radius + layout.moonGap) * boost);
      system.orbit.visible = focusedIndex < 0 || index === focusedIndex;
      if (system.ring) { system.ring.scale.setScalar(system.radius * boost); system.ring.material.opacity = 0.57 * opacity; }
      system.planet.rotation.y = elapsed * 0.055 + system.field.seed;
      system.moons.forEach((moon) => {
        const angle = moon.phase + elapsed * 0.13;
        const distance = (system.radius + layout.moonGap) * boost;
        const x = Math.cos(angle) * distance;
        const y = Math.sin(angle) * distance * 0.46;
        const z = Math.sin(angle) * distance * 0.89;
        moon.mesh.position.set(x, y, z);
        moon.mesh.rotation.set(moon.phase * 0.4, moon.phase + elapsed * 0.06, 0.12);
        moon.mesh.scale.setScalar(layout.moonSize * boost * (active === moon.anchor ? 1.5 : 1));
        moon.mesh.material.opacity = opacity;
        place(moon.anchor, point.x + x, point.y - y);
        const behindPlanet = z < 0 && x * x + y * y < system.radius ** 2;
        const moonBox = { x: point.x + x - 4, y: point.y - y - 4, width: 8, height: 8 };
        const overText = focusedIndex < 0 && (overlapArea(moonBox, identityBox, 4) > 0 || paintedLabels.some((label) => overlapArea(moonBox, label, 3) > 0));
        const overPlanet = focusedIndex < 0 && positions.some((other, otherIndex) => otherIndex !== index && Math.hypot(point.x + x - other.x, point.y - y - other.y) < other.radius + layout.moonSize + 3);
        const hidden = focusedIndex >= 0 || behindPlanet || overText || overPlanet;
        moon.mesh.visible = focusedIndex >= 0 ? index === focusedIndex : !overText && !overPlanet;
        moon.anchor.style.visibility = hidden ? 'hidden' : 'visible';
        moon.anchor.tabIndex = hidden ? -1 : 0;
        if (hidden) moon.anchor.setAttribute('aria-hidden', 'true');
        else moon.anchor.removeAttribute('aria-hidden');
      });
    });
    pathMaterial.opacity = (document.documentElement.dataset.theme === 'dark' ? 0.28 : 0.34) * (1 - focusMix * 0.8);
    renderer.render(scene, camera);
    if (activePeek) positionPeek(activePeek);
    stage.dataset.orbitTime = round(elapsed);
  }

  function hideRocket() {
    pointer.active = false;
    pointer.landingField = null;
    rocket.hidden = true;
    stage.classList.remove('is-rocket-active');
    delete rocket.dataset.field;
  }

  function moveRocket(event) {
    if (focusedIndex >= 0) { pointer.active = false; stage.classList.remove('is-rocket-active'); return; }
    if (event.pointerType !== 'mouse' || !finePointer.matches || lost
      || event.target.closest('.orbit-topline, .orbit-bottomline') || !rocket.querySelector('svg')) {
      hideRocket();
      return;
    }
    const box = stage.getBoundingClientRect();
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top;
    if (!pointer.active) {
      pointer.rocketX = pointer.x;
      pointer.rocketY = pointer.y;
    }
    pointer.active = true;
    rocket.hidden = false;
    stage.classList.add('is-rocket-active');
    schedule();
  }

  function updateRocket(delta) {
    if (focusedIndex >= 0 && paintedPositions[focusedIndex]) {
      const point = paintedPositions[focusedIndex];
      const system = systems[focusedIndex];
      rocket.hidden = false;
      rocket.dataset.mode = 'landed';
      rocket.dataset.field = system.field.id;
      rocket.style.transform = `translate(${round(point.x)}px, ${round(point.y - system.radius * system.scale - 12)}px)`;
      rocketHeading.style.transform = 'rotate(0deg)';
      return;
    }
    if (!pointer.active || !paintedPositions.length) return;
    let x = pointer.x;
    let y = pointer.y;
    let mode = 'flight';
    let heading;
    const hovered = hoverTarget?.classList.contains('planet-target') ? hoverTarget.dataset.field : null;
    const landingIndex = hovered ? systems.findIndex((system) => system.field.id === hovered) : -1;
    if (landingIndex >= 0) {
      const system = systems[landingIndex];
      const point = paintedPositions[landingIndex];
      const distance = system.radius * system.scale + 12;
      if (pointer.landingField !== system.field.id) {
        const angle = -Math.PI / 2;
        // Keep one clear landing point until the pointer leaves this planet.
        const candidates = [0, -0.55, 0.55, -1, 1, -1.45, 1.45].map((offset) => {
          const a = angle + offset;
          const cx = point.x + Math.cos(a) * distance;
          const cy = point.y + Math.sin(a) * distance;
          const box = { x: cx - 15, y: cy - 15, width: 30, height: 30 };
          const collision = [identityBox, ...paintedLabels].reduce((sum, label) => sum + overlapArea(box, label, 4), 0)
            + paintedPositions.reduce((sum, other, index) => sum + (index === landingIndex ? 0 : Math.max(0, other.radius + 18 - Math.hypot(cx - other.x, cy - other.y)) ** 2), 0);
          return { angle: a, cost: collision * 1000 + Math.abs(offset) };
        }).sort((a, b) => a.cost - b.cost);
        pointer.landingAngle = candidates[0].angle;
        pointer.landingField = system.field.id;
      }
      x = point.x + Math.cos(pointer.landingAngle) * distance;
      y = point.y + Math.sin(pointer.landingAngle) * distance;
      heading = 0;
      mode = 'landed';
      rocket.dataset.field = system.field.id;
    } else {
      pointer.landingField = null;
      delete rocket.dataset.field;
      if (paintedPositions.some((point) => Math.hypot(x - point.x, y - point.y) < point.radius + 34)) mode = 'approach';
    }
    x = Math.max(20, Math.min(layout.width - 20, x));
    y = Math.max(16, Math.min(layout.height - 16, y));
    const dx = x - pointer.rocketX;
    const dy = y - pointer.rocketY;
    const ease = media.matches ? 1 : 1 - Math.exp(-delta * (mode === 'flight' ? 18 : 10));
    pointer.rocketX += dx * ease;
    pointer.rocketY += dy * ease;
    if (heading === undefined) heading = media.matches ? 0 : Math.max(-0.15, Math.min(0.15, dx * 0.006));
    if (heading !== undefined) {
      const turn = Math.atan2(Math.sin(heading - pointer.angle), Math.cos(heading - pointer.angle));
      pointer.angle += turn * (media.matches ? 1 : 1 - Math.exp(-delta * 16));
    }
    rocket.dataset.mode = mode === 'landed' && Math.hypot(dx, dy) > 0.5 ? 'approach' : mode;
    rocket.style.transform = `translate(${round(pointer.rocketX)}px, ${round(pointer.rocketY)}px)`;
    rocketHeading.style.transform = `rotate(${round(pointer.angle * 180 / Math.PI)}deg)`;
  }

  function frozen() {
    return userPaused || !!hoverTarget || !!focusTarget || focusedIndex >= 0 || lost;
  }

  function animate(now) {
    frame = 0;
    if (!visible || document.hidden || lost) { previousTime = 0; return; }
    const delta = previousTime ? Math.min((now - previousTime) / 1000, 0.08) : 0;
    previousTime = now;
    if (focusTurn) {
      const progress = Math.max(0, Math.min(1, (now - focusTurn.started) / focusTurn.duration));
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      orbitalRotation = focusTurn.from + (focusTurn.to - focusTurn.from) * eased;
      if (progress === 1) focusTurn = null;
    }
    const focusSpeed = fieldSwitch || navigationFocus ? 14 : 9;
    focusMix += ((focusOpen && !focusTurn ? 1 : 0) - focusMix) * (media.matches ? 1 : 1 - Math.exp(-delta * focusSpeed));
    stage.dataset.focusProgress = String(round(focusMix));
    stage.dataset.orbitRotation = String(round(orbitalRotation));
    if (focusOpen) stage.dataset.focusState = focusTurn ? 'turning' : focusMix < 0.98 ? 'focusing' : 'focused';
    panel.hidden = !focusOpen || focusMix < 0.72;
    const navigationReady = focusOpen && !focusTurn && focusMix >= 0.98;
    previousField.disabled = !navigationReady;
    nextField.disabled = !navigationReady;
    if (!panel.hidden && pendingPanelFocus && (!navigationFocus || navigationReady)) {
      pendingPanelFocus = false;
      (navigationFocus || panel.querySelector('#orbit-project-list a') || document.getElementById('orbit-dialog-close')).focus({ preventScroll: true });
      navigationFocus = null;
    }
    if (!focusOpen && focusedIndex >= 0 && focusMix < 0.002) {
      focusMix = 0;
      focusedIndex = -1;
      if (fieldSwitch) {
        const destination = fieldSwitch;
        fieldSwitch = null;
        openField(fields[destination.index], systems[destination.index].button, true, true);
        navigationFocus = destination.control;
      } else {
        stage.classList.remove('is-field-focused');
        delete stage.dataset.focused;
        delete stage.dataset.focusState;
        systems.forEach((system) => { system.button.tabIndex = 0; });
        hideRocket();
        returnFocus?.focus({ preventScroll: true });
        returnFocus = null;
      }
    }
    if (!frozen()) { elapsed += delta; orbitalRotation += delta * 0.014; }
    if (now - lastDraw >= (layout.compact ? 1000 / 30 : 1000 / 45)) {
      paint();
      lastDraw = now;
    }
    updateRocket(delta);
    schedule();
  }

  function schedule() {
    if (!frame && visible && !document.hidden && !lost && layout) frame = requestAnimationFrame(animate);
  }

  function updatePause() {
    pause.setAttribute('aria-pressed', String(userPaused));
    const label = userPaused ? 'Resume orbital motion' : 'Pause orbital motion';
    pause.setAttribute('aria-label', label);
    pause.title = label;
    pause.innerHTML = `<i data-lucide="${userPaused ? 'play' : 'pause'}" aria-hidden="true"></i>`;
    window.lucide?.createIcons();
  }

  function positionPeek(anchor) {
    const x = parseFloat(anchor.style.left);
    const y = parseFloat(anchor.style.top);
    const width = peek.offsetWidth;
    const height = peek.offsetHeight;
    const left = Math.max(12, Math.min(layout.width - width - 12, x + 20));
    const top = Math.max(50, Math.min(layout.height - height - 55, y - height - 18));
    peek.style.left = `${left}px`;
    peek.style.top = `${top}px`;
  }

  function showPeek(work, anchor) {
    document.getElementById('orbit-peek-image').src = work.image;
    document.getElementById('orbit-peek-image').alt = work.alt || work.title;
    document.getElementById('orbit-peek-title').textContent = work.title;
    document.getElementById('orbit-peek-meta').textContent = `${work.category} / ${work.year}`;
    activePeek = anchor;
    anchor.setAttribute('aria-describedby', peek.id);
    peek.hidden = false;
    positionPeek(anchor);
  }

  function hidePeek() {
    activePeek?.removeAttribute('aria-describedby');
    activePeek = null;
    peek.hidden = true;
  }

  function openField(field, button, keyboard = false, navigating = false) {
    if (focusOpen) return;
    stage.dataset.orbitEngaged = 'true';
    hidePeek();
    hideRocket();
    focusedIndex = systems.findIndex((system) => system.field.id === field.id);
    focusOpen = true;
    pendingPanelFocus = keyboard;
    navigationFocus = null;
    const fullTurn = Math.PI * 2;
    let rotation = ((Math.PI / 2 - field.phase - orbitalRotation) % fullTurn + fullTurn) % fullTurn;
    if (navigating) { if (rotation > Math.PI) rotation -= fullTurn; }
    else if (rotation < 0.18) rotation += fullTurn;
    const destination = orbitalRotation + rotation;
    focusTurn = media.matches ? null : { from: orbitalRotation, to: destination, started: performance.now(), duration: (navigating ? 420 : 900) + Math.abs(rotation) * 70 };
    if (media.matches) orbitalRotation = destination;
    dwellIndex = -1;
    hoverTarget = null;
    focusTarget = null;
    stage.classList.add('is-field-focused');
    stage.dataset.focused = field.id;
    stage.dataset.focusState = focusTurn ? 'turning' : 'focusing';
    systems.forEach((system) => { system.button.tabIndex = -1; });
    for (const [control, direction] of [[previousField, -1], [nextField, 1]]) {
      const neighbor = fields[adjacentFieldIndex(fields, focusedIndex, direction)];
      const label = `${direction < 0 ? 'Previous' : 'Next'} planet: ${neighbor.label}`;
      control.title = label;
      control.setAttribute('aria-label', label);
    }
    document.getElementById('orbit-dialog-title').textContent = field.label;
    document.getElementById('orbit-dialog-count').textContent = field.count ? `${field.count} ${field.count === 1 ? 'work' : 'works'}` : 'Personal practice';
    const empty = field.works.length === 0;
    panel.dataset.empty = String(empty);
    document.getElementById('orbit-empty-state').hidden = !empty;
    document.getElementById('orbit-empty-state').textContent = field.description || 'No published works yet.';
    panel.querySelector('.orbit-dialog-content').hidden = empty;
    document.getElementById('orbit-archive-link').href = `work.html#${field.archive || field.id}`;
    const list = document.getElementById('orbit-project-list');
    list.replaceChildren();
    field.works.forEach((work) => {
      const anchor = document.createElement('a');
      anchor.href = url(work);
      const image = document.createElement('img');
      image.className = 'orbit-project-thumb';
      image.src = work.image;
      image.alt = '';
      image.width = 64;
      image.height = 48;
      image.loading = 'lazy';
      image.decoding = 'async';
      const title = document.createElement('span');
      title.textContent = work.headingEn || work.title;
      const year = document.createElement('small');
      year.textContent = work.year;
      anchor.append(image, title, year);
      list.append(anchor);
    });
    button.setAttribute('aria-expanded', 'true');
    list.scrollTop = 0;
    panel.scrollTop = 0;
    panel.querySelector('.orbit-dialog-content').scrollTop = 0;
    schedule();
  }

  function closeField(keyboard = false) {
    const cancelingSwitch = !!fieldSwitch;
    fieldSwitch = null;
    navigationFocus = null;
    if (!focusOpen) {
      if (cancelingSwitch && keyboard) returnFocus = systems[focusedIndex]?.button;
      return;
    }
    focusOpen = false;
    focusTurn = null;
    pendingPanelFocus = false;
    panel.hidden = true;
    cooldownUntil = performance.now() + 1000;
    dwellIndex = -1;
    hoverTarget = null;
    focusTarget = null;
    returnFocus = keyboard || panel.contains(document.activeElement) ? systems[focusedIndex]?.button : null;
    stage.dataset.focusState = 'returning';
    systems.forEach((system) => system.button.setAttribute('aria-expanded', 'false'));
    schedule();
  }

  function stepField(direction, control) {
    if (!focusOpen || focusTurn || focusMix < 0.98) return;
    const index = adjacentFieldIndex(fields, focusedIndex, direction);
    closeField();
    fieldSwitch = { index, control };
    returnFocus = null;
    stage.dataset.focusState = 'switching';
  }

  pause.addEventListener('click', () => { userPaused = !userPaused; updatePause(); });
  const dismissDiscovery = () => { stage.dataset.orbitEngaged = 'true'; };
  stage.addEventListener('pointermove', dismissDiscovery, { once: true });
  stage.addEventListener('pointerdown', dismissDiscovery, { once: true });
  targets.addEventListener('focusin', dismissDiscovery, { once: true });
  stage.addEventListener('pointermove', moveRocket);
  stage.addEventListener('pointerleave', hideRocket);
  stage.addEventListener('pointercancel', hideRocket);
  finePointer.addEventListener('change', hideRocket);
  document.addEventListener('keydown', hideRocket);
  window.addEventListener('blur', hideRocket);
  targets.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'touch') hoverTarget = event.target.closest('.planet-target, .moon-target');
  });
  targets.addEventListener('pointerout', (event) => {
    hoverTarget = event.relatedTarget?.closest?.('.planet-target, .moon-target') || null;
  });
  targets.addEventListener('focusin', (event) => { focusTarget = event.target.closest('.planet-target, .moon-target'); });
  targets.addEventListener('focusout', (event) => { focusTarget = event.relatedTarget?.closest?.('.planet-target, .moon-target') || null; });
  document.getElementById('orbit-dialog-close').addEventListener('click', (event) => closeField(event.detail === 0));
  previousField.addEventListener('click', () => stepField(-1, previousField));
  nextField.addEventListener('click', () => stepField(1, nextField));
  document.addEventListener('click', (event) => {
    if ((!focusOpen && !fieldSwitch) || event.defaultPrevented || event.button !== 0
      || event.target.closest('.orbit-focus-panel, a, button, input, select, textarea, [role="button"]')) return;
    if (window.getSelection()?.isCollapsed === false) return;
    const point = paintedPositions[focusedIndex];
    const system = systems[focusedIndex];
    if (point && system) {
      const box = stage.getBoundingClientRect();
      const x = event.clientX - box.left - point.x;
      const y = event.clientY - box.top - point.y;
      if (Math.hypot(x, y) <= system.radius * system.scale + 8) return;
      if (system.moons.some((moon) => Math.hypot(x - moon.mesh.position.x, y + moon.mesh.position.y) <= layout.moonSize * system.scale + 6)) return;
    }
    closeField();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (focusOpen || fieldSwitch)) { event.preventDefault(); closeField(true); return; }
    if (!focusOpen || event.repeat || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || event.target.isContentEditable || event.target.closest('input, textarea, select')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      stepField(direction, direction < 0 ? previousField : nextField);
    }
  });
  media.addEventListener('change', (event) => { if (event.matches) { userPaused = true; updatePause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) hideRocket(); previousTime = 0; schedule(); });
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  const themeObserver = new MutationObserver(updateTheme);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) { hidePeek(); hideRocket(); }
    previousTime = 0;
    schedule();
  });
  visibilityObserver.observe(stage);

  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    fallback.hidden = false;
    targets.hidden = true;
    pause.hidden = true;
    host.style.visibility = 'hidden';
    stage.dataset.orbitReady = 'fallback';
    if (focusOpen || fieldSwitch) closeField();
    focusedIndex = -1;
    focusMix = 0;
    returnFocus = null;
    stage.classList.remove('is-field-focused');
    delete stage.dataset.focused;
    delete stage.dataset.focusState;
    systems.forEach((system) => { system.button.tabIndex = 0; });
    hidePeek();
    hideRocket();
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    lost = false;
    fallback.hidden = true;
    targets.hidden = false;
    pause.hidden = false;
    host.style.visibility = 'visible';
    stage.dataset.orbitReady = 'true';
    previousTime = 0;
    schedule();
  });
  window.addEventListener('pagehide', (event) => {
    hideRocket();
    if (event.persisted) return;
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    themeObserver.disconnect();
    visibilityObserver.disconnect();
    sphere.dispose();
    moonSphere.dispose();
    ringGeometry.dispose();
    systemPaths.forEach((path) => path.geometry.dispose());
    pathMaterial.dispose();
    localRingMaterial.dispose();
    textures.forEach((texture) => texture.dispose());
    resources.forEach((resource) => resource.dispose());
    renderer.dispose();
  });

  resize();
  updateTheme();
  updatePause();
  paint();
  fallback.hidden = true;
  pause.hidden = false;
  stage.dataset.orbitReady = 'true';
}
