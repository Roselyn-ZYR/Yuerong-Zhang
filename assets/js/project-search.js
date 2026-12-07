(() => {
  'use strict';
  const normalize = (value) => String(value ?? '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
  const aliases = {
    '女书': ['nushu'], '机器人': ['robot'], '机械臂': ['robot'], robotics: ['robot'],
    '建筑': ['architecture', 'spatial design'], '空间': ['spatial'],
    '绘画': ['painting', 'drawing'], '素描': ['drawing'], '声音': ['sound'],
    '软陶': ['polymer clay'], '饰品': ['accessories'], '陶瓷': ['ceramic', 'porcelain'],
    '玻璃': ['glass'], '灯光': ['light'], '交互': ['interactive', 'interaction'],
    '装置': ['installation'], '镜面': ['mirror'], '木材': ['timber', 'wood'], '3d打印': ['3d printing']
  };
  function text(value) {
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(text).join(' ');
    if (value && typeof value === 'object') return Object.values(value).map(text).join(' ');
    return '';
  }
  function indexProject(project) {
    const values = [project.title, project.headingEn, project.headingZh, project.subtitle,
      project.category, project.year, project.period, project.materials, project.role,
      project.description, project.body, project.interests, project.keywords, project.tags];
    for (const [collection, keys] of [
      ['sections', ['title', 'text']], ['documentationGroups', ['title', 'text']],
      ['credits', ['role', 'name']], ['images', ['alt', 'caption', 'captionZh', 'question', 'questionZh', 'answers']]
    ]) {
      for (const item of project[collection] || []) for (const key of keys) values.push(item[key]);
    }
    return normalize(text(values));
  }
  const queryTerms = (query) => normalize(query).trim().split(/\s+/u).filter(Boolean).map((term) => Object.hasOwn(aliases, term) ? aliases[term] : [term]);
  const matches = (index, terms) => terms.every((alternatives) => alternatives.some((term) => index.includes(term)));
  window.PORTFOLIO_SEARCH = Object.freeze({ indexProject, queryTerms, matches });
})();
