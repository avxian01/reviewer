(function () {
  'use strict';
  const PRICE = 75;
  const TIME_FREEZE_BASE = { id: 'timefreeze', name: 'Time Freeze', category: 'consumable', image: 'assets/time-freeze.png', description: 'Pause the Game Mode timer for 5 seconds.', shopPrice: PRICE, sellable: true };
  const TIME_FREEZE = window.RaritySystem ? window.RaritySystem.applyConfig(TIME_FREEZE_BASE, 'items') : TIME_FREEZE_BASE;
  let pendingPurchase = null;
  let pendingSale = null;
  let feedbackTimer = null;
  function isGameMode() { return typeof examMode !== 'undefined' && examMode === 'game'; }
  function setFeedback(message, kind) {
    const node = document.getElementById('shop-feedback');
    if (!node) return;
    if (feedbackTimer) { clearTimeout(feedbackTimer); feedbackTimer = null; }
    node.textContent = message || '';
    node.dataset.kind = kind || '';
    node.classList.remove('is-visible');
    if (message) {
      requestAnimationFrame(() => node.classList.add('is-visible'));
      feedbackTimer = setTimeout(() => {
        node.classList.remove('is-visible');
        feedbackTimer = null;
      }, 3000);
    }
  }
  function applyShopItemRarity() {
    const card = document.querySelector('[data-shop-item="timefreeze"]');
    if (!card) return;
    const info = card.querySelector('.shop-item-info');
    const title = info && info.querySelector('h3');
    if (!info || !title) return;
    const tierClasses = window.RaritySystem ? window.RaritySystem.tiers.map(tier => window.RaritySystem.getClass(tier)).filter(Boolean) : [];
    card.classList.remove('rarity-item', 'rarity-effects-active', ...tierClasses);
    card.removeAttribute('data-rarity');
    const oldBadge = info.querySelector('.rarity-badge');
    if (oldBadge) oldBadge.remove();
    const rarity = window.RaritySystem ? window.RaritySystem.getRarity(TIME_FREEZE) : (TIME_FREEZE.rarity || '');
    if (!rarity || !window.RaritySystem) return;
    card.classList.add('rarity-item', window.RaritySystem.getClass(rarity));
    card.dataset.rarity = rarity;
    title.insertAdjacentHTML('afterend', window.RaritySystem.badgeMarkup(rarity));
  }
  function updateWallet() {
    const balance = typeof window.getAvCoinBalance === 'function' ? Number(window.getAvCoinBalance()) : 0;
    ['shop-avcoins-balance','avcoins-balance'].forEach(id => {
      const node = document.getElementById(id);
      if (node) node.textContent = Math.max(0,balance).toLocaleString();
    });
  }
  function getSellBasePrice(item) {
    if (!item || typeof item !== 'object') return null;
    const normalizeKey = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalizeKey(item.id) === 'timefreeze' || normalizeKey(item.name) === 'timefreeze') return PRICE;
    const candidates = [item.sellBasePrice, item.originalPrice, item.purchasePrice, item.shopPrice, item.price];
    for (const candidate of candidates) {
      if (candidate === null || candidate === undefined || candidate === '') continue;
      const value = Number(candidate);
      if (Number.isFinite(value) && value > 0) return value;
    }
    return null;
  }
  function getUnitSellValue(item) {
    const basePrice = getSellBasePrice(item);
    return Number.isFinite(basePrice) && basePrice > 0 ? Math.floor(basePrice * 0.5) : 0;
  }
  function formatWholeNumber(value) {
    return Math.max(0, Math.floor(Number(value) || 0)).toLocaleString();
  }

  function showShopNotice(message, title) {
    const modal = document.getElementById('shop-notice-modal');
    const titleNode = document.getElementById('shop-notice-title');
    const messageNode = document.getElementById('shop-notice-message');
    if (!modal || !messageNode) { setFeedback(message, 'error'); return; }
    if (titleNode) titleNode.textContent = title || 'NOTICE';
    messageNode.textContent = message;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
  }
  window.closeShopNotice = function () {
    const modal = document.getElementById('shop-notice-modal');
    if (modal) { modal.classList.remove('is-open'); modal.setAttribute('aria-hidden', 'true'); }
  };
  function closeSaleConfirm() {
    const modal = document.getElementById('shop-sale-confirm-modal');
    if (modal) { modal.classList.remove('is-open'); modal.setAttribute('aria-hidden','true'); }
    pendingSale = null;
  }
  window.cancelShopSale = closeSaleConfirm;
  window.confirmShopSale = function () {
    if (!pendingSale) { closeSaleConfirm(); return; }
    const sale = { ...pendingSale };
    closeSaleConfirm();
    const result = sale.type === 'all'
      ? (typeof window.inventorySellAllItems === 'function' ? window.inventorySellAllItems() : { ok:false, message:'Selling is temporarily unavailable.' })
      : (typeof window.inventorySellItem === 'function' ? window.inventorySellItem(sale.sellKey, sale.quantity) : { ok:false, message:'Selling is temporarily unavailable.' });
    if (result.ok) {
      updateWallet(); renderSellItems();
      const label = sale.type === 'all' ? `${formatWholeNumber(result.quantity)} items sold` : `${result.itemName} sold`;
      setFeedback(`${label}! +${formatWholeNumber(result.payout)} AV Coins.`, 'success');
    } else showShopNotice(result.message || 'The sale could not be completed.', 'SALE FAILED');
  };
  function closeConfirm() {
    const modal = document.getElementById('shop-confirm-modal');
    if (modal) { modal.classList.remove('is-open'); modal.setAttribute('aria-hidden','true'); }
    pendingPurchase = null;
  }
  window.openShopPage = function () {
    if (!isGameMode()) return;
    updateWallet(); applyShopItemRarity(); setFeedback('');
    // Never restore the previously selected Shop tab when re-entering the Shop.
    window.setShopCategory('powerups');
    if (typeof showScreen === 'function') showScreen('shop-screen');
  };
  window.setShopCategory = function (category) {
    if (!isGameMode()) return;
    document.querySelectorAll('[data-shop-category]').forEach(button => {
      const active = button.dataset.shopCategory === category;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-shop-panel]').forEach(panel => { panel.hidden = panel.dataset.shopPanel !== category; });
    if(category==='sell') renderSellItems();
  };
  window.buyShopItem = function (itemId) {
    if (!isGameMode() || itemId !== 'timefreeze') return;
    updateWallet(); setFeedback('');
    if (typeof window.getAvCoinBalance !== 'function' || typeof window.spendAvCoins !== 'function' || typeof window.inventoryAddItem !== 'function') {
      setFeedback('Shop is temporarily unavailable. Please try again.', 'error'); return;
    }
    if (Number(window.getAvCoinBalance()) < PRICE) {
      showShopNotice('You do not have enough AV Coins to purchase Time Freeze. You need 75 AV Coins.', 'INSUFFICIENT AV COINS'); return;
    }
    pendingPurchase = itemId;
    const modal = document.getElementById('shop-confirm-modal');
    if (modal) { modal.classList.add('is-open'); modal.setAttribute('aria-hidden','false'); }
  };
  window.cancelShopPurchase = closeConfirm;
  window.confirmShopPurchase = function () {
    if (pendingPurchase !== 'timefreeze' || !isGameMode()) { closeConfirm(); return; }
    // Re-check immediately before charging; the balance may have changed while the dialog was open.
    if (Number(window.getAvCoinBalance()) < PRICE) { closeConfirm(); updateWallet(); showShopNotice('Your AV Coins balance changed. You need 75 AV Coins to purchase Time Freeze.', 'INSUFFICIENT AV COINS'); return; }
    const transactionId = `shop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    if (!window.spendAvCoins(PRICE, {
      id: transactionId,
      source: 'Shop Purchase',
      description: TIME_FREEZE.name,
      itemId: TIME_FREEZE.id,
      itemName: TIME_FREEZE.name,
      quantity: 1
    })) { closeConfirm(); updateWallet(); setFeedback('Unable to complete the purchase. Please try again.', 'error'); return; }
    const added = window.inventoryAddItem({ ...TIME_FREEZE, quantity: 1 });
    if (!added) {
      const refunded = typeof window.refundAvCoins === 'function' && window.refundAvCoins(PRICE, { removeTransactionId: transactionId });
      closeConfirm(); updateWallet();
      if (refunded) {
        setFeedback('Purchase could not be saved. Your 75 AV Coins were refunded.', 'error');
      } else {
        showShopNotice('The item could not be saved and the automatic refund also failed. Please keep this screen open and contact the app administrator before trying again.', 'PURCHASE NEEDS ATTENTION');
      }
      return;
    }
    closeConfirm(); updateWallet();
    setFeedback('Time Freeze purchased! It has been added to your Inventory.', 'success');
  };

  function renderSellItems() {
    const panel = document.querySelector('[data-shop-panel="sell"]');
    if (!panel) return;
    const items = typeof window.inventoryGetSellableItems === 'function'
      ? window.inventoryGetSellableItems()
      : [];

    if (!items.length) {
      panel.innerHTML = '<div class="shop-empty-sell"><img class="shop-empty-sell-merchant" src="assets/merchant.png" alt="Merchant at her market stall"><strong>Your inventory has nothing the merchant wants.</strong><span>No sellable items are currently available.</span></div>';
      panel.onclick = null;
      return;
    }

    const totalCount = items.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.quantity) || 0)), 0);
    const totalPayout = items.reduce((sum, item) => sum + getUnitSellValue(item) * Math.max(0, Math.floor(Number(item.quantity) || 0)), 0);
    panel.innerHTML = '<div class="shop-section-heading"><span></span><h3>SELL ITEMS</h3><span></span></div>' +
      `<div class="shop-sell-all-bar"><div><strong>${formatWholeNumber(totalCount)} sellable item(s)</strong><span>Estimated total: ${formatWholeNumber(totalPayout)} AV Coins</span></div><button type="button" class="shop-sell-all-submit" data-sell-all>SELL ALL</button></div>` +
      items.map(item => {
        const unit = getUnitSellValue(item);
        const id = escapeAttr(item.id);
        const sellKey = String(item.sellKey || `${item.id}::${item.rarity || ''}`);
        const sellKeyAttr = escapeAttr(sellKey);
        const quantity = Math.max(0, Math.floor(Number(item.quantity) || 0));
        const rarity = window.RaritySystem ? window.RaritySystem.getRarity(item) : (item.rarity || '');
        const rarityClass = rarity && window.RaritySystem ? ` rarity-item ${window.RaritySystem.getClass(rarity)}` : '';
        const rarityBadge = rarity && window.RaritySystem ? window.RaritySystem.badgeMarkup(rarity) : '';
        return `<article class="shop-item-card shop-sell-card${rarityClass}"${rarity ? ` data-rarity="${rarity}"` : ''} data-sell-card="${sellKeyAttr}">
          <span class="shop-sell-owned-badge" aria-label="Owned quantity ${quantity}">×${formatWholeNumber(quantity)}</span>
          <div class="shop-item-art"><img src="${escapeAttr(item.image || '')}" alt="${escapeAttr(item.name || 'Item')}"></div>
          <div class="shop-item-info"><h3>${escapeHtml(item.name)}</h3>${rarityBadge}<div class="shop-sell-unit-price"><img src="assets/av-coin-logo.png" alt="" aria-hidden="true"><strong>${formatWholeNumber(unit)}</strong><span>each</span></div></div>
          <div class="shop-sell-controls">
            <div class="shop-sell-quantity"><span class="shop-sell-quantity-label">Quantity</span>
              <div class="shop-sell-stepper"><button type="button" data-sell-step="-1" data-item-key="${sellKeyAttr}" aria-label="Decrease quantity" disabled>−</button><strong data-sell-qty="${sellKeyAttr}">1</strong><button type="button" data-sell-step="1" data-item-key="${sellKeyAttr}" aria-label="Increase quantity" ${quantity <= 1 ? 'disabled' : ''}>+</button></div>
            </div>
            <strong class="shop-sell-total">Total: <span data-sell-total="${sellKeyAttr}">${formatWholeNumber(unit)}</span> AV Coins</strong>
            <button type="button" class="shop-sell-submit" data-sell-item="${sellKeyAttr}">SELL</button>
          </div>
        </article>`;
      }).join('');

    // Delegated handler remains valid after each inventory-driven re-render.
    panel.onclick = event => {
      const sellAll = event.target.closest('button[data-sell-all]');
      if (sellAll) {
        pendingSale = { type:'all', quantity:totalCount, payout:totalPayout };
        const modal = document.getElementById('shop-sale-confirm-modal');
        const message = document.getElementById('shop-sale-confirm-message');
        if (message) message.textContent = `Sell all ${formatWholeNumber(totalCount)} sellable item(s) for ${formatWholeNumber(totalPayout)} AV Coins? This cannot be undone.`;
        if (modal) { modal.classList.add('is-open'); modal.setAttribute('aria-hidden','false'); }
        else showShopNotice('Sale confirmation is unavailable. Please try again.', 'SALE UNAVAILABLE');
        return;
      }

      const step = event.target.closest('button[data-sell-step]');
      if (step) {
        const sellKey = step.dataset.itemKey;
        const item = items.find(entry => String(entry.sellKey || `${entry.id}::${entry.rarity || ''}`) === sellKey);
        const card = step.closest('[data-sell-card]');
        const value = card && card.querySelector(`[data-sell-qty="${CSS.escape(sellKey)}"]`);
        if (!item || !value) return;
        const maxQuantity = Math.max(0, Math.floor(Number(item.quantity) || 0));
        const next = Math.max(1, Math.min(maxQuantity, Number(value.textContent) + Number(step.dataset.sellStep)));
        value.textContent = String(next);
        const unit = getUnitSellValue(item);
        const total = card.querySelector(`[data-sell-total="${CSS.escape(sellKey)}"]`);
        if (total) total.textContent = formatWholeNumber(unit * next);
        const minus = card.querySelector('button[data-sell-step="-1"]');
        const plus = card.querySelector('button[data-sell-step="1"]');
        if (minus) minus.disabled = next <= 1;
        if (plus) plus.disabled = next >= maxQuantity;
        return;
      }

      const sell = event.target.closest('button[data-sell-item]');
      if (!sell) return;
      const sellKey = sell.dataset.sellItem;
      const item = items.find(entry => String(entry.sellKey || `${entry.id}::${entry.rarity || ''}`) === sellKey);
      const card = sell.closest('[data-sell-card]');
      const quantityNode = card && card.querySelector(`[data-sell-qty="${CSS.escape(sellKey)}"]`);
      if (!item || !quantityNode) return;
      const currentOwned = Math.max(0, Math.floor(Number(item.quantity) || 0));
      const quantity = Math.max(1, Math.min(currentOwned, Math.floor(Number(quantityNode.textContent) || 1)));
      const unit = getUnitSellValue(item);
      const payout = unit * quantity;
      if (payout <= 0) { showShopNotice('This item does not have a valid sell value.', 'SALE UNAVAILABLE'); return; }
      pendingSale = { type:'single', sellKey, quantity, itemName:item.name, payout };
      const modal = document.getElementById('shop-sale-confirm-modal');
      const message = document.getElementById('shop-sale-confirm-message');
      if (message) message.textContent = `Sell ${quantity} ${item.name}${quantity > 1 ? ' items' : ''} for ${formatWholeNumber(payout)} AV Coins?`;
      if (modal) { modal.classList.add('is-open'); modal.setAttribute('aria-hidden','false'); }
      else showShopNotice('Sale confirmation is unavailable. Please try again.', 'SALE UNAVAILABLE');
    };
  }

  function escapeHtml(value){return String(value).replace(/[&<>\"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[ch]));}
  function escapeAttr(value){return escapeHtml(value);}
  document.addEventListener('DOMContentLoaded', () => { updateWallet(); applyShopItemRarity(); });
  document.addEventListener('click', event => {
    const card = event.target && event.target.closest ? event.target.closest('.shop-item-card.rarity-item, .shop-sell-card.rarity-item') : null;
    if (card) card.classList.add('rarity-effects-active');
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeConfirm(); closeSaleConfirm(); window.closeShopNotice(); } });
  document.addEventListener('click', event => { if (event.target && event.target.id === 'shop-confirm-modal') closeConfirm(); if (event.target && event.target.id === 'shop-sale-confirm-modal') closeSaleConfirm(); if (event.target && event.target.id === 'shop-notice-modal') window.closeShopNotice(); });
  window.addEventListener('storage', () => { updateWallet(); if (document.querySelector('[data-shop-panel="sell"]:not([hidden])')) renderSellItems(); });
  window.addEventListener('inventory-updated', () => { if (document.querySelector('[data-shop-panel="sell"]:not([hidden])')) renderSellItems(); });
  window.refreshShopSellItems = renderSellItems;
})();
