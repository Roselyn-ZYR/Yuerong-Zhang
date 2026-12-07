export const FIELDS = Object.freeze([
  { id: 'media', tier: 0, label: 'Media art', category: 'Media Art', phase: -Math.PI / 2, color: '#7995a3', seed: 11, roughness: 0.83, metalness: 0.04 },
  { id: 'spatial', tier: 2, label: 'Architecture', category: 'Spatial Design', phase: Math.PI, color: '#8f9290', seed: 23, roughness: 0.9, metalness: 0.02 },
  { id: 'drawing', tier: 0, label: 'Drawing', category: 'Painting & Drawing', phase: Math.PI / 6, color: '#b8856d', seed: 37, roughness: 0.9, metalness: 0.02 },
  { id: 'robotic', tier: 1, label: 'Robotic tech', category: 'Robotic Fabrication', phase: 0, color: '#b4a386', seed: 47, roughness: 0.76, metalness: 0.12 },
  { id: 'sound', tier: 0, label: 'Sound', phase: -Math.PI / 6, color: '#667f98', seed: 59, roughness: 0.82, metalness: 0.04 },
  { id: 'percussion', tier: 0, label: 'Percussion', description: 'I have studied percussion since childhood and am proficient in drum kit, marimba, timpani and Chinese paigu drums.', phase: Math.PI / 2, color: '#a6957f', seed: 67, roughness: 0.84, metalness: 0.06 },
  { id: 'crochet', tier: 0, label: 'Crochet', description: 'While studying in Europe, I have found crochet to be a way to quiet my mind and begin a dialogue with myself. It offers an immediate, hands-on way to start from scratch and bring my imaginative ideas to life. Traces of crochet also appear in my artistic work.', phase: Math.PI * 5 / 6, color: '#c4c6bf', seed: 73, roughness: 1, metalness: 0 },
  { id: 'accessories', tier: 0, archive: 'objects', label: 'Accessories', category: 'Object Design', phase: Math.PI * 7 / 6, color: '#a5b7bc', seed: 83, roughness: 0.86, metalness: 0.04 }
]);

export function yearValue(project) {
  const year = String(project.year ?? '');
  if (/ongoing|present/i.test(year)) return Infinity;
  const values = year.match(/\d{4}/g);
  return values ? Math.max(...values.map(Number)) : -Infinity;
}

export function buildFields(projects) {
  return FIELDS.map((field) => {
    const works = projects.filter((project) => field.category ? project.category === field.category : project.interests?.includes(field.id))
      .sort((a, b) => yearValue(b) - yearValue(a));
    return { ...field, works, count: works.length };
  });
}

export function adjacentFieldIndex(fields, currentIndex, direction) {
  if (!fields.length) return -1;
  const turn = Math.PI * 2;
  const phase = (field) => ((field.phase + Math.PI / 2) % turn + turn) % turn;
  const order = fields.map((_, index) => index).sort((a, b) => fields[a].tier - fields[b].tier || phase(fields[a]) - phase(fields[b]));
  const current = order.indexOf(currentIndex);
  if (current < 0) return direction < 0 ? order.at(-1) : order[0];
  return order[(current + (direction < 0 ? -1 : 1) + order.length) % order.length];
}

export function radiusForCount(count, unit = 31) {
  return Math.cbrt(Math.max(0, count)) * unit;
}

export function orbitLayout(width, height) {
  const compact = width < 700;
  return {
    width, height, compact,
    centerX: width * 0.5,
    centerY: height * 0.46,
    orbitX: Math.min(width * (compact ? 0.4 : 0.42), 740),
    orbitY: height * 0.32,
    unit: compact ? Math.min(9.5, width / 36, height / 40) : Math.min(20, width / 54, height / 25),
    moonGap: compact ? 8 : 17,
    moonSize: compact ? 2 : 3.5
  };
}

export function orbitAxes(tier, layout) {
  const scaleX = tier === 2 ? 1 : tier === 1 ? (layout.compact ? 0.88 : 0.8) : (layout.compact ? 0.8 : 0.6);
  const scaleY = tier === 2 ? 1 : tier === 1 ? 0.81 : 0.62;
  return { x: layout.orbitX * scaleX, y: layout.orbitY * scaleY };
}

export function fieldPosition(field, layout, rotation = 0) {
  const angle = field.phase + rotation;
  const axes = orbitAxes(field.tier, layout);
  return {
    x: layout.centerX + Math.cos(angle) * axes.x,
    y: layout.centerY + Math.sin(angle) * axes.y,
    z: Math.sin(angle) * (22 + field.tier * 10)
  };
}

export function overlapArea(a, b, padding = 0) {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width + padding) - Math.max(a.x, b.x - padding))
    * Math.max(0, Math.min(a.y + a.height, b.y + b.height + padding) - Math.max(a.y, b.y - padding));
}

export function placeFieldLabels(nodes, layout, identity, obstacles = nodes) {
  let choices = [{ rectangles: [], cost: 0 }];
  for (const node of nodes) {
    const { x, y, radius: r, labelWidth: w, labelHeight: h } = node;
    const gap = layout.compact ? 11 : 14;
    const candidates = [
      { x: x - w / 2, y: y + r + gap },
      { x: x - w / 2, y: y - r - gap - h },
      { x: x + r + gap, y: y - h / 2 },
      { x: x - r - gap - w, y: y - h / 2 },
      { x: x + r * 0.6 + gap, y: y + r * 0.6 + gap },
      { x: x - r * 0.6 - gap - w, y: y + r * 0.6 + gap },
      { x: x + r * 0.6 + gap, y: y - r * 0.6 - gap - h },
      { x: x - r * 0.6 - gap - w, y: y - r * 0.6 - gap - h },
      { x: 12, y: y + r + gap },
      { x: layout.width - w - 12, y: y + r + gap },
      { x: 12, y: y - r - gap - h },
      { x: layout.width - w - 12, y: y - r - gap - h },
      { x: x - w / 2, y: y + r + h + gap * 3 },
      { x: x - w / 2, y: y - r - h * 2 - gap * 3 }
    ];
    const scored = new Map();
    candidates.forEach((point, index) => {
      const rect = {
        x: Math.max(12, Math.min(layout.width - w - 12, point.x)),
        y: Math.max(50, Math.min(layout.height - h - 58, point.y)),
        width: w, height: h
      };
      let blocked = overlapArea(rect, identity, 2) > 0;
      const sphereCost = obstacles.reduce((sum, sphere) => {
        const nearX = Math.max(rect.x, Math.min(rect.x + w, sphere.x));
        const nearY = Math.max(rect.y, Math.min(rect.y + h, sphere.y));
        const depth = Math.max(0, sphere.radius + 5 - Math.hypot(sphere.x - nearX, sphere.y - nearY));
        if (depth > 3) blocked = true;
        return sum + depth * depth * 5000;
      }, 0);
      const distance = Math.hypot(rect.x + w / 2 - x, rect.y + h / 2 - y);
      const detached = Math.max(0, distance - (r + Math.hypot(w, h) / 2 + gap + 20));
      const cost = overlapArea(rect, identity, 5) * 10000 + sphereCost + detached * detached * 20000
        + distance * 0.2
        + Math.abs(point.x - rect.x) + Math.abs(point.y - rect.y) + index * 3;
      const key = `${rect.x.toFixed(2)},${rect.y.toFixed(2)}`;
      if (!scored.has(key) || scored.get(key).cost > cost) scored.set(key, { rect, cost, blocked });
    });
    const available = [...scored.values()];
    const clear = available.filter((candidate) => !candidate.blocked);
    const placements = clear.length ? clear : available;
    // Keep alternative placements so one label cannot take another's only space.
    choices = choices.flatMap((choice) => placements.map(({ rect, cost }) => ({
      rectangles: [...choice.rectangles, rect],
      cost: choice.cost + cost + choice.rectangles.reduce((sum, other) => sum + overlapArea(rect, other, 4) * 10000, 0)
    }))).sort((a, b) => a.cost - b.cost).slice(0, 48);
  }
  return choices[0]?.rectangles || [];
}
