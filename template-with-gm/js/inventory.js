/* CODED REVIEWER Inventory System
   Uses a separate versioned storage key. Existing Daily Reward / AV Coin data is preserved
   and legacy unopened chest counts are migrated exactly once. */
(function () {
  'use strict';

  const STORAGE_KEY = 'avInventoryV1';
  const AV_STATE_KEY = 'avCoinsDailyChallengeV1';
  const SLOT_COUNT = 10;
  const ACTIVATED_KEY = 'avGameActivatedItemsV1';
  let activationDraft = null;
  let activatedState = loadActivatedState();
  const RARITY = window.RaritySystem;
  const getItemRarity = item => RARITY ? RARITY.getRarity(item) : (item && item.rarity ? String(item.rarity) : '');
  const itemStackKey = item => `${String(item && item.id || '')}::${getItemRarity(item && item.baseRarity)}::${getItemRarity(item)}`;
  const CHEST_DEFINITIONS = {
    fixed:  { id: 'chest-fixed',  name: 'Fixed Chest',  image: 'assets/fixed-chest.png',  description: 'A chest containing a fixed reward. Reward contents are not configured yet.' },
    random: { id: 'chest-random', name: 'Random Chest', image: 'assets/random-chest.png', description: 'A chest containing a random reward. Reward contents are not configured yet.' },
    select: { id: 'chest-select', name: 'Select Chest', image: 'assets/select-chest.png', description: 'A chest that will allow a reward selection. Reward contents are not configured yet.' }
  };
  const CHESTS = Object.fromEntries(Object.entries(CHEST_DEFINITIONS).map(([type, item]) => [type, RARITY ? RARITY.applyConfig(item, 'chests') : item]));

  let state = loadState();
  let activeTab = 'all';
  let selectedSlot = null;
  let draggedSlot = null;
  let draggedViewIndex = null;
  // Filtered category arrangements are view-only. They never rewrite the saved All slots.
  const filteredOrder = { chests: null, consumables: null };

  let sortOpen = false;
  let pendingClaim = null;
  let previousScreen = 'home-screen';
  let touchHoldTimer = null;
  let touchDragArmed = false;
  let touchDropTarget = null;
  let dragGhost = null;
  let dragPointerPosition = { x: 0, y: 0 };
  let suppressNextClick = false;

  function loadActivatedState() {
    try {
      const raw = JSON.parse(localStorage.getItem(ACTIVATED_KEY) || 'null');
      if (!raw || typeof raw !== 'object' || !raw.items || typeof raw.items !== 'object') return { items: {}, sessionActive: false };
      const items = {};
      Object.keys(raw.items).forEach(id => {
        const entry = raw.items[id];
        const item = normalizeItem(entry && entry.item);
        const quantity = Math.max(0, Math.floor(Number(entry && entry.quantity) || 0));
        if (item && item.category === 'consumable' && quantity) items[id] = { item, quantity };
      });
      return { items, sessionActive: raw.sessionActive === true };
    } catch (_) { return { items: {}, sessionActive: false }; }
  }
  function saveActivatedState() {
    try { localStorage.setItem(ACTIVATED_KEY, JSON.stringify(activatedState)); return true; }
    catch (_) { toast('Unable to save activated items.'); return false; }
  }
  function blankState() {
    return { version: 1, slots: Array(SLOT_COUNT).fill(null), mailbox: [], unreadMailbox: 0, nextMailId: 1, legacyChestsMigrated: false, pendingChestClaims: [] };
  }
  function isTimeFreezeItem(item) {
    if (!item || typeof item !== 'object') return false;
    const normalizeKey = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return normalizeKey(item.id) === 'timefreeze' || normalizeKey(item.name) === 'timefreeze';
  }
  function getSellBasePrice(item) {
    if (!item || typeof item !== 'object') return null;
    // Time Freeze has one canonical Shop price. This also repairs older saved stacks
    // whose legacy price fields were missing, fractional, or incorrectly migrated to 0.
    if (isTimeFreezeItem(item)) return 75;
    const priceCandidates = [item.sellBasePrice, item.originalPrice, item.purchasePrice, item.shopPrice, item.price];
    for (const candidate of priceCandidates) {
      if (candidate === null || candidate === undefined || candidate === '') continue;
      const value = Number(candidate);
      if (Number.isFinite(value) && value > 0) return value;
    }
    return null;
  }
  function normalizeItem(item) {
    if (!item || typeof item !== 'object') return null;
    const id = String(item.id || '');
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
    if (!id) return null;
    const chestType = Object.keys(CHESTS).find(type => CHESTS[type].id === id);
    const isTimeFreeze = isTimeFreezeItem(item);
    const knownImage = isTimeFreeze ? 'assets/time-freeze.png' : '';
    const knownName = isTimeFreeze ? 'Time Freeze' : 'Item';
    const knownDescription = isTimeFreeze ? 'Pause the Game Mode timer for 5 seconds.' : '';
    // Preserve the original price (including decimals); only the 50% sale value is rounded down.
    const sellBasePrice = getSellBasePrice(item);
    const sellable = item.sellable === true || (item.sellable == null && isTimeFreeze);
    const normalized = {
      id,
      name: chestType ? CHESTS[chestType].name : String(item.name || knownName),
      category: chestType ? 'chest' : String(item.category || 'consumable'),
      image: chestType ? CHESTS[chestType].image : String(item.image || knownImage),
      description: chestType ? CHESTS[chestType].description : String(item.description || knownDescription),
      shopPrice: sellBasePrice,
      sellBasePrice,
      sellable,
      quantity
    };
    if (item.rarity !== undefined) normalized.rarity = item.rarity;
    if (item.baseRarity !== undefined) normalized.baseRarity = item.baseRarity;
    return RARITY ? RARITY.applyConfig(normalized, chestType ? 'chests' : 'items') : normalized;
  }
  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return blankState();
      const next = blankState();
      next.version = 1;
      next.slots = Array.from({ length: SLOT_COUNT }, (_, i) => normalizeItem(raw.slots && raw.slots[i]));
      next.mailbox = Array.isArray(raw.mailbox) ? raw.mailbox.map(entry => {
        const item = normalizeItem(entry && entry.item ? entry.item : entry);
        return item ? { id: String(entry.id || `mail-${next.nextMailId++}`), item } : null;
      }).filter(Boolean) : [];
      next.unreadMailbox = Math.min(next.mailbox.length, Math.max(0, Math.floor(Number(raw.unreadMailbox) || 0)));
      next.nextMailId = Math.max(next.nextMailId, Math.floor(Number(raw.nextMailId) || 1));
      next.legacyChestsMigrated = raw.legacyChestsMigrated === true;
      next.pendingChestClaims = Array.isArray(raw.pendingChestClaims) ? raw.pendingChestClaims.map(entry => ({ type: String(entry.type || ''), quantity: Math.max(1, Math.floor(Number(entry.quantity) || 1)) })).filter(entry => CHESTS[entry.type]) : [];
      return next;
    } catch (e) { return blankState(); }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
    catch (e) { toast('Unable to save Inventory. Check your browser storage.'); return false; }
  }
  function readAvState() {
    try { return JSON.parse(localStorage.getItem(AV_STATE_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function writeAvState(data) {
    try { localStorage.setItem(AV_STATE_KEY, JSON.stringify(data)); return true; }
    catch (e) { return false; }
  }
  function migrateLegacyChests() {
    const av = readAvState();
    const counts = av.dailyReward && av.dailyReward.unopenedBoxes;
    if (!state.legacyChestsMigrated) {
      // Save the migration marker and imported inventory first. If interrupted before the
      // legacy counter is cleared, the marker prevents duplicate imports on the next visit.
      ['fixed', 'random', 'select'].forEach(type => {
        const qty = Math.max(0, Math.floor(Number(counts && counts[type]) || 0));
        if (qty) addItemToState({ id: CHESTS[type].id, quantity: qty }, true);
      });
      state.legacyChestsMigrated = true;
      if (!saveState()) { state.legacyChestsMigrated = false; return; }
    }
    if (counts && ['fixed', 'random', 'select'].some(type => Number(counts[type]) > 0)) {
      av.dailyReward.unopenedBoxes = { fixed: 0, random: 0, select: 0 };
      writeAvState(av);
    }
  }
  function addItemToState(rawItem, silent) {
    const item = normalizeItem(rawItem);
    if (!item) return false;
    const stack = state.slots.find(slot => slot && itemStackKey(slot) === itemStackKey(item));
    if (stack) {
      stack.quantity += item.quantity;
      if (item.sellable) stack.sellable = true;
      if (item.sellBasePrice) { stack.sellBasePrice = item.sellBasePrice; stack.shopPrice = item.sellBasePrice; }
      return true;
    }
    const emptyIndex = state.slots.findIndex(slot => !slot);
    if (emptyIndex >= 0) { state.slots[emptyIndex] = item; return true; }
    state.mailbox.push({ id: `mail-${state.nextMailId++}`, item: { ...item } });
    state.unreadMailbox++;
    if (!silent) toast('Inventory is full. Overflow item(s) sent to Mailbox.');
    return true;
  }
  function toast(message) {
    let node = document.getElementById('inventory-toast');
    if (!node) { node = document.createElement('div'); node.id = 'inventory-toast'; node.className = 'inventory-toast'; document.body.appendChild(node); }
    node.textContent = message;
    node.classList.add('is-visible');
    clearTimeout(node._hideTimer);
    node._hideTimer = setTimeout(() => node.classList.remove('is-visible'), 2300);
  }
  function iconMarkup(item) {
    if (item.image) return `<img src="${escapeAttr(item.image)}" alt="">`;
    return '<span class="inventory-item-fallback">?</span>';
  }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
  function escapeAttr(value) { return escapeHtml(value); }
  function getFilteredDisplayEntries(tab = activeTab) {
    if (tab === 'all') return state.slots.map((item, index) => ({ item, index }));
    const category = tab === 'chests' ? 'chest' : 'consumable';
    const source = state.slots.map((item, index) => ({ item, index }))
      .filter(entry => entry.item && entry.item.category === category);
    const savedOrder = Array.isArray(filteredOrder[tab]) ? filteredOrder[tab] : null;
    if (!savedOrder) return source;

    const byId = new Map(source.map(entry => [itemStackKey(entry.item), entry]));
    const arranged = [];
    savedOrder.forEach(id => {
      const entry = byId.get(id);
      if (entry) { arranged.push(entry); byId.delete(id); }
    });
    // Newly acquired items are appended without disturbing the saved filtered order.
    source.forEach(entry => {
      if (byId.has(itemStackKey(entry.item))) { arranged.push(entry); byId.delete(itemStackKey(entry.item)); }
    });
    return arranged;
  }
  function clearDragFeedback() {
    document.querySelectorAll('.inventory-slot.is-drag-source,.inventory-slot.is-drop-valid,.inventory-slot.is-drop-invalid')
      .forEach(node => node.classList.remove('is-drag-source','is-drop-valid','is-drop-invalid'));
    if (dragGhost) { dragGhost.remove(); dragGhost = null; }
  }
  function createDragGhost(index, x, y) {
    clearDragFeedback();
    const slot = document.querySelector(`.inventory-slot[data-slot="${index}"]`);
    if (!slot) return;
    slot.classList.add('is-drag-source');
    const art = slot.querySelector('.inventory-slot-art');
    dragGhost = document.createElement('div');
    dragGhost.className = 'inventory-drag-ghost';
    dragGhost.style.pointerEvents = 'none';
    if (art) dragGhost.innerHTML = art.innerHTML;
    document.body.appendChild(dragGhost);
    moveDragGhost(x, y);
  }
  function moveDragGhost(x, y) {
    if (!dragGhost) return;
    dragPointerPosition = { x, y };
    touchDropTarget = null;
    dragGhost.style.left = `${x}px`;
    dragGhost.style.top = `${y}px`;
    const under = document.elementFromPoint(x, y);
    const target = under && under.closest ? under.closest('.inventory-slot[data-slot]') : null;
    document.querySelectorAll('.inventory-slot.is-drop-valid,.inventory-slot.is-drop-invalid')
      .forEach(node => node.classList.remove('is-drop-valid','is-drop-invalid'));
    let valid = false;
    if (target && draggedSlot !== null) {
      const targetIndex = Number(target.dataset.slot);
      valid = Number.isInteger(targetIndex) && targetIndex !== (activeTab === 'all' ? draggedSlot : draggedViewIndex);
      target.classList.add(valid ? 'is-drop-valid' : 'is-drop-invalid');
    }
    dragGhost.classList.toggle('is-invalid', !valid);
    if (target && valid) touchDropTarget = Number(target.dataset.slot);
  }
  function finishDragVisuals() {
    clearDragFeedback();
    touchDropTarget = null;
  }
  function renderSlots() {
    const grid = document.getElementById('inventory-grid');
    if (!grid) return;
    const entries = activeTab === 'all'
      ? state.slots.map((item, index) => ({ item, index }))
      : getFilteredDisplayEntries(activeTab);
    const visible = Array.from({ length: SLOT_COUNT }, (_, viewIndex) => {
      const entry = entries[viewIndex] || null;
      return { item: entry ? entry.item : null, sourceIndex: entry ? entry.index : -1, viewIndex };
    });
    grid.innerHTML = visible.map(({ item, sourceIndex, viewIndex }) => {
      const canDrag = !!item;
      const rarity = item ? getItemRarity(item) : '';
      const rarityClass = rarity && RARITY ? ` rarity-item ${RARITY.getClass(rarity)}` : '';
      const rarityLabel = rarity ? `, ${rarity}` : '';
      return `<button type="button" class="inventory-slot${item ? ' has-item' : ''}${rarityClass}${selectedSlot === sourceIndex && sourceIndex >= 0 ? ' is-selected' : ''}" data-rarity="${rarity}" data-slot="${viewIndex}" data-source-slot="${sourceIndex}" onclick="inventorySelectSlot(${sourceIndex})" onpointerdown="inventoryPointerDown(event,${viewIndex})" onpointermove="inventoryPointerMove(event)" onpointerup="inventoryPointerUp(event,${viewIndex})" onpointercancel="inventoryPointerCancel()" ondragover="inventoryDragOver(event)" ondrop="inventoryDrop(event,${viewIndex})" draggable="${canDrag}" ondragstart="inventoryDragStart(event,${viewIndex})" ondragend="inventoryDragEnd()" aria-label="${item ? escapeAttr(item.name + rarityLabel + ', quantity ' + item.quantity) : 'Empty slot ' + (viewIndex + 1)}">
        ${item ? `<span class="inventory-slot-art">${iconMarkup(item)}</span>${item.quantity >= 2 ? `<span class="inventory-quantity">${item.quantity}</span>` : ''}` : '<span class="inventory-empty-mark">+</span>'}
      </button>`;
    }).join('');
    document.getElementById('inventory-slot-count').textContent = `${state.slots.filter(Boolean).length} / ${SLOT_COUNT} slots used`;
  }
  function renderDetails() {
    const panel = document.getElementById('inventory-details');
    const item = selectedSlot === null ? null : state.slots[selectedSlot];
    if (!panel) return;
    if (!item) { panel.classList.remove('is-open', 'rarity-effects-active'); panel.removeAttribute('data-rarity'); panel.setAttribute('aria-hidden', 'true'); panel.innerHTML = ''; return; }
    const rarity = getItemRarity(item);
    const rarityClass = rarity && RARITY ? ` ${RARITY.getClass(rarity)}` : '';
    const rarityBadge = rarity && RARITY ? RARITY.badgeMarkup(rarity) : '';
    panel.className = `inventory-details is-open${rarity ? ` rarity-effects-active${rarityClass}` : ''}`;
    if (rarity) panel.dataset.rarity = rarity; else panel.removeAttribute('data-rarity');
    panel.innerHTML = `<div class="inventory-details-inner"><div class="inventory-detail-image">${iconMarkup(item)}</div><div class="inventory-detail-copy"><h3>${escapeHtml(item.name)}</h3>${rarityBadge}<p>${escapeHtml(item.description || 'No description available.')}</p><span class="inventory-detail-quantity">Quantity: ${item.quantity}</span><div class="inventory-detail-actions">${item.category === 'chest' ? `<button class="inventory-action-btn" type="button" onclick="inventoryOpenChest()">OPEN</button>` : `<button class="inventory-action-btn" type="button" onclick="inventoryActivateSelected()">USE</button>`}</div></div></div>`;
    panel.setAttribute('aria-hidden', 'false');
  }

  function openActivationQuantity() {
    const item = selectedSlot === null ? null : state.slots[selectedSlot];
    if (!item || item.category !== 'consumable') return;
    activationDraft = { slot: selectedSlot, id: item.id, max: item.quantity };
    const modal = document.getElementById('inventory-activate-modal');
    const input = document.getElementById('inventory-activate-quantity');
    const quantityWrap = document.getElementById('inventory-activate-quantity-wrap');
    const isSingleItem = item.quantity === 1;
    document.getElementById('inventory-activate-title').textContent = `Activate ${item.name}`;
    document.getElementById('inventory-activate-description').textContent = isSingleItem
      ? 'Activate this item for your next Game Mode.'
      : `Available in Inventory: ${item.quantity}. Choose how many to reserve for your next Game Mode.`;
    if (quantityWrap) quantityWrap.hidden = isSingleItem;
    input.textContent = '1';
    updateActivationStepperControls();
    modal.classList.add('is-open');

  }
  function adjustActivationQuantity(delta) {
    if (!activationDraft) return;
    const input = document.getElementById('inventory-activate-quantity');
    if (!input) return;
    const current = Math.floor(Number(input.textContent) || 1);
    const next = Math.max(1, Math.min(activationDraft.max, current + Number(delta || 0)));
    input.textContent = String(next);
    updateActivationStepperControls();
  }
  function updateActivationStepperControls() {
    if (!activationDraft) return;
    const current = Math.floor(Number(document.getElementById('inventory-activate-quantity')?.textContent) || 1);
    const buttons = document.querySelectorAll('.inventory-quantity-step');
    if (buttons.length >= 2) {
      buttons[0].disabled = current <= 1;
      buttons[1].disabled = current >= activationDraft.max;
      buttons[0].setAttribute('aria-disabled', String(buttons[0].disabled));
      buttons[1].setAttribute('aria-disabled', String(buttons[1].disabled));
    }
  }
  function cancelActivation() {
    activationDraft = null;
    const modal = document.getElementById('inventory-activate-modal');
    if (modal) modal.classList.remove('is-open');
  }
  function confirmActivation() {
    if (!activationDraft) return;
    const quantity = Math.floor(Number(document.getElementById('inventory-activate-quantity').textContent));
    const item = state.slots[activationDraft.slot];
    if (!item || item.id !== activationDraft.id || !Number.isInteger(quantity) || quantity < 1 || quantity > item.quantity) {
      toast('Please enter a valid quantity.'); return;
    }
    const oldInventory = JSON.stringify(state);
    const oldActivated = JSON.stringify(activatedState);
    const existing = activatedState.items[item.id];
    if (existing) existing.quantity += quantity;
    else activatedState.items[item.id] = { item: { ...item, quantity: 1 }, quantity };
    item.quantity -= quantity;
    if (item.quantity <= 0) state.slots[activationDraft.slot] = null;
    if (!saveState() || !saveActivatedState()) {
      state = JSON.parse(oldInventory); activatedState = JSON.parse(oldActivated);
      try { localStorage.setItem(STORAGE_KEY, oldInventory); localStorage.setItem(ACTIVATED_KEY, oldActivated); } catch (_) {}
      renderInventory(); return;
    }
    cancelActivation();
    selectedSlot = null; renderInventory();
    // Keep any Shop Sell Items view synchronized with the reduced Inventory.
    window.dispatchEvent(new Event('inventory-updated'));
    toast(`${quantity} ${item.name}${quantity > 1 ? 's' : ''} activated for the next Game Mode.`);
  }
  function getActivatedItems() {
    return Object.values(activatedState.items).map(entry => ({ ...entry.item, quantity: entry.quantity }));
  }
  function notifyActivatedItemsChanged() {
    try { window.dispatchEvent(new CustomEvent('game-activated-items-changed')); } catch (_) {}
  }
  function beginGameItemSession() {
    activatedState.sessionActive = true;
    const saved = saveActivatedState();
    if (saved) notifyActivatedItemsChanged();
    return saved;
  }
  function consumeActivatedItem(id, quantity = 1) {
    const entry = activatedState.items[String(id)];
    const amount = Math.max(1, Math.floor(Number(quantity) || 1));
    if (!activatedState.sessionActive || !entry || entry.quantity < amount) return false;
    entry.quantity -= amount;
    if (entry.quantity <= 0) delete activatedState.items[String(id)];
    const saved = saveActivatedState();
    if (saved) notifyActivatedItemsChanged();
    return saved;
  }
  function finishGameItemSession() {
    // Activated consumables are session-held, not temporary loans from Inventory.
    // Keep unused quantities in this persistent pool between Game Mode sessions;
    // only explicit consumption removes them. Ending a session merely unlocks the pool.
    if (!activatedState.sessionActive) return true;
    const oldActivated = JSON.stringify(activatedState);
    activatedState.sessionActive = false;
    if (!saveActivatedState()) {
      activatedState = JSON.parse(oldActivated);
      try { localStorage.setItem(ACTIVATED_KEY, oldActivated); } catch (_) {}
      return false;
    }
    notifyActivatedItemsChanged();
    return true;
  }
  function renderMailbox() {
    const list = document.getElementById('mailbox-grid');
    if (!list) return;
    const badge = document.getElementById('mailbox-badge');
    const homeBadge = document.getElementById('inventory-home-badge');
    [badge, homeBadge].filter(Boolean).forEach(node => { node.textContent = String(state.unreadMailbox); node.hidden = state.unreadMailbox <= 0; });
    document.getElementById('mailbox-count').textContent = `${state.mailbox.length} ${state.mailbox.length === 1 ? 'entry' : 'entries'}`;
    if (!state.mailbox.length) { list.innerHTML = '<div class="mailbox-empty">Your mailbox is empty.</div>'; return; }
    list.innerHTML = state.mailbox.map(entry => { const rarity = getItemRarity(entry.item); const rarityClass = rarity && RARITY ? ` rarity-item ${RARITY.getClass(rarity)}` : ''; const rarityBadge = rarity && RARITY ? RARITY.badgeMarkup(rarity) : ''; return `<article class="mailbox-entry${rarityClass}"${rarity ? ` data-rarity="${rarity}"` : ''}><div class="mailbox-entry-art">${iconMarkup(entry.item)}</div><div class="mailbox-entry-copy"><strong>${escapeHtml(entry.item.name)}</strong>${rarityBadge}<span>Quantity: ${entry.item.quantity}</span></div><button type="button" class="mailbox-claim-btn" onclick="inventoryClaimMail('${escapeAttr(entry.id)}')">CLAIM</button></article>`; }).join('');
  }
  function renderInventory() {
    renderSlots(); renderDetails(); renderMailbox();
    const menu = document.getElementById('inventory-sort-menu');
    if (menu) menu.hidden = !sortOpen;
    document.querySelectorAll('[data-inventory-tab]').forEach(btn => {
      const selected = btn.dataset.inventoryTab === activeTab;
      btn.classList.toggle('is-active', selected); btn.setAttribute('aria-pressed', String(selected));
    });
  }
  function openInventory() {
    migrateLegacyChests();
    const active = document.querySelector('.screen.active');
    previousScreen = active && active.id !== 'inventory-screen' ? active.id : 'home-screen';
    selectedSlot = null; sortOpen = false;
    renderInventory();
    if (typeof window.showScreen === 'function') window.showScreen('inventory-screen');
    else { document.querySelectorAll('.screen').forEach(s => s.classList.remove('active')); document.getElementById('inventory-screen').classList.add('active'); }
  }
  function closeInventory() {
    selectedSlot = null; renderDetails();
    const target = document.getElementById(previousScreen || 'home-screen');
    if (target) { document.querySelectorAll('.screen').forEach(s => s.classList.remove('active')); target.classList.add('active'); }
  }
  function selectSlot(index) {
    if (suppressNextClick) { suppressNextClick = false; return; }
    if (!Number.isInteger(index) || index < 0 || !state.slots[index]) {
      selectedSlot = null;
      renderDetails(); renderSlots();
      return;
    }
    selectedSlot = selectedSlot === index ? null : index;
    renderDetails(); renderSlots();
  }
  function setTab(tab) {
    if (!['all', 'chests', 'consumables'].includes(tab)) return;
    activeTab = tab;
    selectedSlot = null;
    draggedSlot = null;
    draggedViewIndex = null;
    renderInventory();
  }
  function sortItems(method) {
    if (!['type', 'quantity', 'name'].includes(method)) return;
    if (activeTab === 'all') {
      const filled = state.slots.filter(Boolean);
      if (method === 'type') filled.sort((a,b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
      if (method === 'quantity') filled.sort((a,b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
      if (method === 'name') filled.sort((a,b) => a.name.localeCompare(b.name));
      state.slots = [...filled, ...Array(SLOT_COUNT - filled.length).fill(null)];
      // A new All ordering becomes the source order for category views until they are manually sorted.
      filteredOrder.chests = null;
      filteredOrder.consumables = null;
      saveState();
    } else {
      const entries = getFilteredDisplayEntries(activeTab);
      if (method === 'type') entries.sort((a,b) => a.item.category.localeCompare(b.item.category) || a.item.name.localeCompare(b.item.name));
      if (method === 'quantity') entries.sort((a,b) => b.item.quantity - a.item.quantity || a.item.name.localeCompare(b.item.name));
      if (method === 'name') entries.sort((a,b) => a.item.name.localeCompare(b.item.name));
      filteredOrder[activeTab] = entries.map(entry => itemStackKey(entry.item));
    }
    selectedSlot = null; sortOpen = false; renderInventory();
  }
  function dragStart(event, index) {
    const isAllView = activeTab === 'all';
    const viewEntries = isAllView ? null : getFilteredDisplayEntries(activeTab);
    const entry = isAllView ? { item: state.slots[index], index } : viewEntries[index];
    if (!entry || !entry.item) { event.preventDefault(); return; }
    draggedSlot = entry.index;
    draggedViewIndex = index;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
    const slot = document.querySelector(`.inventory-slot[data-slot="${index}"]`);
    if (slot) {
      slot.classList.add('is-drag-source');
      const art = slot.querySelector('.inventory-slot-art');
      if (art) {
        const ghost = document.createElement('div');
        ghost.className = 'inventory-drag-ghost';
        ghost.style.position = 'absolute';
        ghost.style.left = '-1000px';
        ghost.style.top = '0';
        ghost.innerHTML = art.innerHTML;
        ghost.style.pointerEvents = 'none';
        document.body.appendChild(ghost);
        try { event.dataTransfer.setDragImage(ghost, 33, 33); } catch (_) {}
        setTimeout(() => ghost.remove(), 0);
      }
    }
  }
  function dragOver(event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const target = event.target && event.target.closest ? event.target.closest('.inventory-slot[data-slot]') : null;
    document.querySelectorAll('.inventory-slot.is-drop-valid,.inventory-slot.is-drop-invalid')
      .forEach(node => node.classList.remove('is-drop-valid','is-drop-invalid'));
    if (target && draggedSlot !== null) {
      const valid = Number(target.dataset.slot) !== (activeTab === 'all' ? draggedSlot : draggedViewIndex);
      target.classList.add(valid ? 'is-drop-valid' : 'is-drop-invalid');
    }
  }
  function performDrop(source, target) {
    if (!Number.isInteger(source) || source < 0 || source >= SLOT_COUNT || !Number.isInteger(target) || target < 0 || target >= SLOT_COUNT || source === target) return false;
    const a = state.slots[source], b = state.slots[target];
    if (!a) return false;
    if (b && itemStackKey(a) === itemStackKey(b)) { b.quantity += a.quantity; state.slots[source] = null; }
    else { state.slots[target] = a; state.slots[source] = b || null; }
    selectedSlot = null; draggedSlot = null; saveState(); renderInventory();
    const landed = document.querySelector(`.inventory-slot[data-slot="${target}"]`);
    if (landed) {
      landed.classList.add('is-drop-landed');
      setTimeout(() => landed.classList.remove('is-drop-landed'), 420);
    }
    return true;
  }
  function animateDragReturn(source) {
    const original = document.querySelector(`.inventory-slot[data-slot="${source}"]`);
    if (!original) return;
    original.classList.add('is-drop-return');
    setTimeout(() => original.classList.remove('is-drop-return'), 360);
  }
  function performFilteredDrop(sourceViewIndex, targetViewIndex) {
    if (activeTab === 'all') return false;
    const entries = getFilteredDisplayEntries(activeTab);
    if (!Number.isInteger(sourceViewIndex) || sourceViewIndex < 0 || sourceViewIndex >= entries.length) return false;
    if (!Number.isInteger(targetViewIndex) || targetViewIndex < 0 || targetViewIndex >= SLOT_COUNT || sourceViewIndex === targetViewIndex) return false;
    const order = entries.map(entry => itemStackKey(entry.item));
    const moved = order.splice(sourceViewIndex, 1)[0];
    const insertAt = Math.min(targetViewIndex, order.length);
    order.splice(insertAt, 0, moved);
    filteredOrder[activeTab] = order;
    selectedSlot = null;
    draggedSlot = null;
    draggedViewIndex = null;
    renderInventory();
    const landed = document.querySelector(`.inventory-slot[data-slot="${Math.min(insertAt, SLOT_COUNT - 1)}"]`);
    if (landed) {
      landed.classList.add('is-drop-landed');
      setTimeout(() => landed.classList.remove('is-drop-landed'), 420);
    }
    return true;
  }
  function drop(event, target) {
    event.preventDefault();
    const dataIndex = Number(event.dataTransfer.getData('text/plain'));
    const sourceViewIndex = draggedViewIndex !== null ? draggedViewIndex : dataIndex;
    const sourceSlot = draggedSlot !== null ? draggedSlot : dataIndex;
    const placed = activeTab === 'all'
      ? performDrop(sourceSlot, target)
      : performFilteredDrop(sourceViewIndex, target);
    finishDragVisuals();
    if (!placed && activeTab === 'all') animateDragReturn(sourceSlot);
    draggedSlot = null;
    draggedViewIndex = null;
  }
  function pointerDown(event, index) {
    if (event.pointerType !== 'touch') return;
    const entry = activeTab === 'all'
      ? { item: state.slots[index], index }
      : getFilteredDisplayEntries(activeTab)[index];
    if (!entry || !entry.item) return;
    clearTimeout(touchHoldTimer);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch (_) {}
    const startX = event.clientX, startY = event.clientY;
    touchHoldTimer = setTimeout(() => {
      draggedSlot = entry.index;
      draggedViewIndex = index;
      touchDragArmed = true;
      createDragGhost(index, startX, startY);
    }, 380);
  }
  function pointerMove(event) {
    if (!touchDragArmed) return;
    moveDragGhost(event.clientX, event.clientY);
  }
  function pointerUp(event, fallbackTarget) {
    clearTimeout(touchHoldTimer);
    if (!touchDragArmed || draggedSlot === null) return;
    const source = draggedSlot;
    const sourceViewIndex = draggedViewIndex;
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const slot = under && under.closest ? under.closest('.inventory-slot[data-slot]') : null;
    const target = slot ? Number(slot.dataset.slot) : (Number.isInteger(touchDropTarget) ? touchDropTarget : fallbackTarget);
    touchDragArmed = false;
    const placed = activeTab === 'all'
      ? (source !== target ? performDrop(source, target) : false)
      : (sourceViewIndex !== target ? performFilteredDrop(sourceViewIndex, target) : false);
    draggedSlot = null;
    draggedViewIndex = null;
    finishDragVisuals();
    suppressNextClick = true;
    if (!placed && activeTab === 'all') animateDragReturn(source);
  }
  function pointerCancel() {
    clearTimeout(touchHoldTimer);
    touchDragArmed = false;
    touchDropTarget = null;
    draggedSlot = null;
    draggedViewIndex = null;
    finishDragVisuals();
  }
  function claimMail(id) {
    const index = state.mailbox.findIndex(entry => entry.id === id);
    if (index < 0) return;
    const entry = state.mailbox[index];
    const item = normalizeItem(entry.item);
    const stack = state.slots.find(slot => slot && itemStackKey(slot) === itemStackKey(item));
    const empty = state.slots.findIndex(slot => !slot);
    if (!stack && empty < 0) { toast('Inventory is full. This reward will remain in Mailbox.'); return; }
    if (stack) stack.quantity += item.quantity; else state.slots[empty] = item;
    state.mailbox.splice(index, 1);
    state.unreadMailbox = Math.min(state.unreadMailbox, state.mailbox.length);
    saveState(); renderInventory();
  }
  function claimAllMail() {
    let claimed = 0;
    for (let i = 0; i < state.mailbox.length;) {
      const item = normalizeItem(state.mailbox[i].item);
      const stack = state.slots.find(slot => slot && itemStackKey(slot) === itemStackKey(item));
      const empty = state.slots.findIndex(slot => !slot);
      if (stack) { stack.quantity += item.quantity; state.mailbox.splice(i,1); claimed++; }
      else if (empty >= 0) { state.slots[empty] = item; state.mailbox.splice(i,1); claimed++; }
      else i++;
    }
    state.unreadMailbox = Math.min(state.unreadMailbox, state.mailbox.length);
    saveState(); renderInventory();
    toast(claimed ? `${claimed} mailbox item(s) claimed. Remaining items stay in Mailbox.` : 'No mailbox items fit in Inventory.');
  }
  function openMailbox() {
    // Notification-clearing behavior remains undecided; opening Mailbox does not clear the badge yet.
    document.getElementById('mailbox-panel').classList.add('is-open');
    renderMailbox();
  }
  function closeMailbox() { document.getElementById('mailbox-panel').classList.remove('is-open'); }
  function openChest() {
    const item = selectedSlot === null ? null : state.slots[selectedSlot];
    if (!item || item.category !== 'chest') return;
    const rarity = getItemRarity(item);
    toast(`${item.name}${rarity ? ` (${rarity})` : ''}. Reward contents are not configured yet, so the chest remains safely in Inventory.`);
  }
  function showChestClaim(type, quantity) {
    pendingClaim = { type, quantity };
    const meta = CHESTS[type];
    if (!meta) return;
    document.getElementById('chest-claim-image').src = meta.image;
    document.getElementById('chest-claim-title').textContent = meta.name;
    const rarity = getItemRarity(meta);
    document.getElementById('chest-claim-quantity').textContent = `Quantity: ${quantity}`;
    const rarityNode = document.getElementById('chest-claim-rarity');
    if (rarityNode) rarityNode.innerHTML = rarity && RARITY ? RARITY.badgeMarkup(rarity) : '';
    const claimCard = document.getElementById('chest-claim-card');
    if (claimCard) {
      claimCard.className = `inventory-modal-card${rarity && RARITY ? ` rarity-item rarity-effects-active ${RARITY.getClass(rarity)}` : ''}`;
      if (rarity) claimCard.dataset.rarity = rarity; else claimCard.removeAttribute('data-rarity');
    }
    document.getElementById('chest-claim-modal').classList.add('is-open');
  }
  function storePendingChest() {
    pendingClaim = state.pendingChestClaims[0] || pendingClaim;
    if (!pendingClaim) return;
    const snapshot = JSON.stringify(state);
    addItemToState({ id: CHESTS[pendingClaim.type].id, quantity: pendingClaim.quantity });
    state.pendingChestClaims.shift();
    if (!saveState()) { state = JSON.parse(snapshot); return; }
    pendingClaim = state.pendingChestClaims[0] || null;
    if (pendingClaim) showChestClaim(pendingClaim.type, pendingClaim.quantity);
    else document.getElementById('chest-claim-modal').classList.remove('is-open');
    renderInventory();
  }
  function openPendingChest() { const meta = pendingClaim && CHESTS[pendingClaim.type]; const rarity = getItemRarity(meta); toast(meta ? `${meta.name}${rarity ? ` (${rarity})` : ''} has no configured reward pool yet. Store it safely in Inventory.` : 'Chest reward contents are not configured yet.'); }

  // Integrate existing Daily Reward chest awards without changing the existing reward schedule.
  function installDailyRewardBridge() {
    if (typeof window.claimWeeklyDailyReward !== 'function' || window.claimWeeklyDailyReward._inventoryWrapped) return;
    const original = window.claimWeeklyDailyReward;
    const wrapped = function () {
      const before = readAvState();
      const beforeCounts = { ...(before.dailyReward && before.dailyReward.unopenedBoxes || {}) };
      original();
      const after = readAvState();
      const afterCounts = after.dailyReward && after.dailyReward.unopenedBoxes || {};
      const added = Object.keys(CHESTS).map(type => ({ type, quantity: Math.max(0, (Number(afterCounts[type]) || 0) - (Number(beforeCounts[type]) || 0)) })).filter(x => x.quantity);
      if (!added.length) return;
      // Persist the pending choice before clearing legacy counters, so a reload cannot lose a chest.
      const previousInventory = JSON.stringify(state);
      state.pendingChestClaims.push(...added);
      if (!saveState()) { state = JSON.parse(previousInventory); toast('Chest remains in the existing reward storage. Open Inventory to recover it.'); return; }
      added.forEach(({type, quantity}) => { after.dailyReward.unopenedBoxes[type] = Math.max(0, (Number(afterCounts[type]) || 0) - quantity); });
      if (!writeAvState(after)) { toast('Your chest choice is saved. Please reopen Inventory to continue.'); }
      pendingClaim = state.pendingChestClaims[0] || null;
      if (pendingClaim) showChestClaim(pendingClaim.type, pendingClaim.quantity);
    };
    wrapped._inventoryWrapped = true;
    window.claimWeeklyDailyReward = wrapped;
  }

  window.inventoryGetSellableItems = function() {
    // Items in the Mailbox are still owned. Keep different rarity variants separate.
    const merged = new Map();
    const addOwned = rawItem => {
      const item = rawItem && rawItem.item ? rawItem.item : rawItem;
      const basePrice = getSellBasePrice(item);
      if (!item || item.sellable !== true || Number(item.quantity) <= 0 || !(Number(basePrice) > 0)) return;
      const id = String(item.id || '');
      if (!id) return;
      const rarity = getItemRarity(item);
      const sellKey = `${id}::${rarity}`;
      const existing = merged.get(sellKey);
      if (existing) existing.quantity += Math.floor(Number(item.quantity) || 0);
      else merged.set(sellKey, { ...item, id, rarity, sellKey, sellBasePrice: basePrice, shopPrice: basePrice, quantity: Math.floor(Number(item.quantity) || 0) });
    };
    state.slots.forEach(addOwned);
    state.mailbox.forEach(addOwned);
    return Array.from(merged.values());
  };

  window.inventorySellItem = function(itemKey, quantity) {
    const [id, rarity = ''] = String(itemKey).split('::');
    const normalizedRarity = rarity || '';
    const matches = item => item && String(item.id) === id && getItemRarity(item) === normalizedRarity;
    const slotEntries = state.slots.map((item, index) => ({ item, index }))
      .filter(entry => matches(entry.item) && entry.item.sellable === true && Number(getSellBasePrice(entry.item)) > 0);
    const mailEntries = state.mailbox.map((entry, index) => ({ entry, index, item: entry && entry.item }))
      .filter(row => matches(row.item) && row.item.sellable === true && Number(getSellBasePrice(row.item)) > 0);
    const sample = slotEntries[0]?.item || mailEntries[0]?.item;
    const totalOwned = [...slotEntries.map(row => row.item.quantity), ...mailEntries.map(row => row.item.quantity)]
      .reduce((sum, value) => sum + Math.max(0, Math.floor(Number(value) || 0)), 0);
    if (!sample || totalOwned <= 0) return { ok:false, message:'This item is not sellable or is no longer owned.' };
    const qty = Math.max(1, Math.min(totalOwned, Math.floor(Number(quantity) || 1)));
    const basePrice = Number(getSellBasePrice(sample));
    const unit = Number.isFinite(basePrice) && basePrice > 0 ? Math.floor(basePrice * 0.5) : 0;
    const payout = unit * qty;
    if (payout <= 0 || typeof window.creditAvCoins !== 'function') return {ok:false,message:'Selling is temporarily unavailable.'};

    const old = JSON.stringify(state);
    let remaining = qty;
    // Consume ordinary Inventory slots first, then any owned overflow stack in Mailbox.
    slotEntries.forEach(({ item, index }) => {
      if (remaining <= 0) return;
      const take = Math.min(item.quantity, remaining);
      item.quantity -= take;
      remaining -= take;
      if (item.quantity <= 0) state.slots[index] = null;
    });
    for (let i = state.mailbox.length - 1; i >= 0 && remaining > 0; i--) {
      const entry = state.mailbox[i];
      const item = entry && entry.item;
      if (!matches(item) || item.sellable !== true) continue;
      const take = Math.min(item.quantity, remaining);
      item.quantity -= take;
      remaining -= take;
      if (item.quantity <= 0) state.mailbox.splice(i, 1);
    }
    state.unreadMailbox = Math.min(state.unreadMailbox, state.mailbox.length);
    if (!saveState()) { state = JSON.parse(old); return {ok:false,message:'Unable to save sale.'}; }
    if (!window.creditAvCoins(payout, {
      source: 'Item Sale',
      description: `${sample.name}${qty > 1 ? ` ×${qty}` : ''}`,
      itemId: id,
      itemName: sample.name,
      quantity: qty
    })) {
      state = JSON.parse(old);
      try { localStorage.setItem(STORAGE_KEY, old); } catch(_) {}
      return {ok:false,message:'Sale could not be completed.'};
    }
    renderInventory();
    window.dispatchEvent(new Event('inventory-updated'));
    return {ok:true, itemName:sample.name, quantity:qty, payout};
  };

  window.inventorySellAllItems = function() {
    const sellable = window.inventoryGetSellableItems();
    if (!sellable.length) return { ok:false, message:'There are no sellable items.' };
    const quantity = sellable.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.quantity) || 0)), 0);
    const payout = sellable.reduce((sum, item) => sum + Math.floor((Number(getSellBasePrice(item)) || 0) * 0.5) * Math.max(0, Math.floor(Number(item.quantity) || 0)), 0);
    if (quantity <= 0 || payout <= 0 || typeof window.creditAvCoins !== 'function') return { ok:false, message:'Selling is temporarily unavailable.' };
    const old = JSON.stringify(state);
    state.slots = state.slots.map(item => item && item.sellable === true && Number(getSellBasePrice(item)) > 0 ? null : item);
    state.mailbox = state.mailbox.filter(entry => !(entry && entry.item && entry.item.sellable === true && Number(getSellBasePrice(entry.item)) > 0));
    state.unreadMailbox = Math.min(state.unreadMailbox, state.mailbox.length);
    if (!saveState()) { state = JSON.parse(old); return { ok:false, message:'Unable to save sale.' }; }
    if (!window.creditAvCoins(payout, { source:'Item Sale', description:`Sell All — ${quantity} item(s)`, quantity })) {
      state = JSON.parse(old);
      try { localStorage.setItem(STORAGE_KEY, old); } catch (_) {}
      return { ok:false, message:'Sale could not be completed.' };
    }
    selectedSlot = null;
    renderInventory();
    window.dispatchEvent(new Event('inventory-updated'));
    return { ok:true, quantity, payout };
  };

  window.inventoryAddItem = function(rawItem) {
    const previous = JSON.stringify(state);
    if (!addItemToState(rawItem, true)) return false;
    if (!saveState()) { state = JSON.parse(previous); return false; }
    renderInventory();
    window.dispatchEvent(new Event('inventory-updated'));
    return true;
  };

  window.openInventory = openInventory;
  window.closeInventory = closeInventory;
  window.inventorySelectSlot = selectSlot;
  window.inventorySetTab = setTab;
  window.inventoryToggleSort = () => { sortOpen = !sortOpen; renderInventory(); };
  window.inventorySort = sortItems;
  window.inventoryDragStart = dragStart;
  window.inventoryDragOver = dragOver;
  window.inventoryDrop = drop;
  window.inventoryDragEnd = () => { draggedSlot = null; draggedViewIndex = null; finishDragVisuals(); };
  window.inventoryPointerDown = pointerDown;
  window.inventoryPointerMove = pointerMove;
  window.inventoryPointerUp = pointerUp;
  window.inventoryPointerCancel = pointerCancel;
  window.inventoryClaimMail = claimMail;
  window.inventoryClaimAllMail = claimAllMail;
  window.inventoryOpenMailbox = openMailbox;
  window.inventoryCloseMailbox = closeMailbox;
  window.inventoryOpenChest = openChest;
  window.inventoryActivateSelected = openActivationQuantity;
  window.inventoryActivationQuantityAdjust = adjustActivationQuantity;
  window.inventoryConfirmActivation = confirmActivation;
  window.inventoryCancelActivation = cancelActivation;
  window.getActivatedGameItems = getActivatedItems;
  window.beginGameItemSession = beginGameItemSession;
  window.consumeActivatedGameItem = consumeActivatedItem;
  window.finishGameItemSession = finishGameItemSession;
  window.inventoryStorePendingChest = storePendingChest;
  window.inventoryOpenPendingChest = openPendingChest;

  // Initial migration and bridge installation after the existing app script has registered its APIs.
  migrateLegacyChests();
  installDailyRewardBridge();
  const oldOnload = window.onload;
  window.onload = function (event) {
    if (typeof oldOnload === 'function') oldOnload.call(this, event);
    migrateLegacyChests();
    installDailyRewardBridge();
    renderMailbox();
    pendingClaim = state.pendingChestClaims[0] || null;
    if (pendingClaim) showChestClaim(pendingClaim.type, pendingClaim.quantity);
  };
})();
