/* Shared rarity presentation and metadata helpers. All asset assignments are read
   from js/rarity-config.js so every display uses one consistent source. */
(function () {
  'use strict';

  const TIERS = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Divine'];
  const META = {
    Common:    { rank: 0, color: '#f3f5f7', label: 'Common' },
    Uncommon:  { rank: 1, color: '#55d77c', label: 'Uncommon' },
    Rare:      { rank: 2, color: '#4da8ff', label: 'Rare' },
    Epic:      { rank: 3, color: '#b17bff', label: 'Epic' },
    Legendary: { rank: 4, color: '#f4b942', label: 'Legendary' },
    Mythic:    { rank: 5, color: '#ff555d', label: 'Mythic' },
    Divine:    { rank: 6, color: '#ffe78a', label: 'Divine' }
  };

  function getRarity(value) {
    const raw = value && typeof value === 'object' ? value.rarity : value;
    if (raw === null || raw === undefined || String(raw).trim() === '') return '';
    const key = String(raw).trim().toLowerCase();
    return TIERS.find(tier => tier.toLowerCase() === key) || '';
  }
  // Use Common only for rank/math fallbacks, never to create a visible rarity.
  function normalize(value) { return getRarity(value) || 'Common'; }
  function hasRarity(value) { return !!getRarity(value); }
  function getMeta(value) { return META[getRarity(value) || 'Common']; }
  function getClass(value) {
    const rarity = getRarity(value);
    return rarity ? `rarity-${rarity.toLowerCase()}` : '';
  }
  function getRank(value) { return getMeta(value).rank; }
  function upgrade(value, steps = 1) {
    const current = getRank(value);
    const next = Math.max(0, Math.min(TIERS.length - 1, current + Math.max(0, Math.floor(Number(steps) || 0))));
    return TIERS[next];
  }
  function isHigher(candidate, current) { return getRank(candidate) > getRank(current); }
  function upgradeItem(item, steps = 1) {
    if (!item || typeof item !== 'object') return item;
    const current = getRarity(item) || 'Common';
    const base = getRarity(item.baseRarity) || current;
    const next = upgrade(current, steps);
    const rarity = getRank(next) >= getRank(base) ? next : base;
    return { ...item, baseRarity: base, rarity };
  }
  function badgeMarkup(value, extraClass = '') {
    const rarity = getRarity(value);
    if (!rarity) return '';
    const cls = ['rarity-badge', getClass(rarity), extraClass].filter(Boolean).join(' ');
    return `<span class="${cls}" data-rarity="${rarity}">${rarity}</span>`;
  }
  function applyConfig(item, category) {
    if (!item || typeof item !== 'object') return item;
    const config = window.RARITY_CONFIG || {};
    const group = config[category] || {};
    const override = Object.prototype.hasOwnProperty.call(group, item.id) ? group[item.id] : null;
    const hasOverrideRarity = !!override && Object.prototype.hasOwnProperty.call(override, 'rarity');
    const rarity = hasOverrideRarity ? getRarity(override.rarity) : getRarity(item.rarity);
    const hasOverrideBase = !!override && Object.prototype.hasOwnProperty.call(override, 'baseRarity');
    const baseRarity = rarity
      ? (hasOverrideBase ? getRarity(override.baseRarity) || rarity : getRarity(item.baseRarity) || rarity)
      : '';
    const result = { ...item };
    if (rarity) result.rarity = rarity;
    else delete result.rarity;
    if (baseRarity) result.baseRarity = baseRarity;
    else delete result.baseRarity;
    return result;
  }
  window.RaritySystem = Object.freeze({ tiers: TIERS.slice(), meta: META, getRarity, hasRarity, normalize, getMeta, getClass, getRank, upgrade, isHigher, upgradeItem, badgeMarkup, applyConfig });
})();
