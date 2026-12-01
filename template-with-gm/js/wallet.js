/* GAME MODE ONLY — Royal Treasury and AV Coin transaction history. */
(function () {
  'use strict';

  let historyFilter = 'all';
  const numberFormat = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 });
  const dateFormat = new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Manila'
  });

  function isGameMode() {
    return typeof examMode !== 'undefined' && examMode === 'game';
  }

  function getSnapshot() {
    if (typeof window.getAvCoinWalletSnapshot !== 'function') {
      return { balance: 0, transactions: [] };
    }
    const snapshot = window.getAvCoinWalletSnapshot();
    return {
      balance: Math.max(0, Number(snapshot && snapshot.balance) || 0),
      totalEarned: Math.max(0, Number(snapshot && snapshot.totalEarned) || 0),
      totalSpent: Math.max(0, Number(snapshot && snapshot.totalSpent) || 0),
      transactions: Array.isArray(snapshot && snapshot.transactions) ? snapshot.transactions : []
    };
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function formatAmount(value) {
    return numberFormat.format(Math.max(0, Math.floor(Number(value) || 0)));
  }

  function formatDate(value) {
    const timestamp = Number(value);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return 'Date unavailable';
    try { return dateFormat.format(new Date(timestamp)); }
    catch (error) { return 'Date unavailable'; }
  }

  function getSortedTransactions(transactions) {
    return transactions
      .filter(entry => entry && typeof entry === 'object' && (entry.type === 'earned' || entry.type === 'spent') && Number(entry.amount) > 0)
      .slice()
      .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
  }

  function transactionMarkup(entry) {
    const earned = entry.type === 'earned';
    const amount = formatAmount(entry.amount);
    const source = escapeHtml(entry.source || (earned ? 'Earned' : 'Spent'));
    const description = escapeHtml(entry.description || source);
    const sign = earned ? '+' : '−';
    const typeLabel = earned ? 'EARNED' : 'SPENT';
    let isoTimestamp = '';
    try { if (Number(entry.timestamp) > 0) isoTimestamp = new Date(Number(entry.timestamp)).toISOString(); } catch (error) { isoTimestamp = ''; }
    return `<article class="treasury-transaction ${earned ? 'is-earned' : 'is-spent'}">
      <span class="treasury-transaction-emblem" aria-hidden="true">${earned ? '＋' : '−'}</span>
      <div class="treasury-transaction-copy">
        <strong>${description}</strong>
        <span class="treasury-transaction-source">${source} · ${typeLabel}</span>
        <time datetime="${isoTimestamp}">${escapeHtml(formatDate(entry.timestamp))}</time>
      </div>
      <strong class="treasury-transaction-amount ${earned ? 'is-earned' : 'is-spent'}">${sign}${amount}</strong>
    </article>`;
  }

  function renderEmptyState(message) {
    return `<div class="treasury-empty-state"><span aria-hidden="true">◈</span><strong>No transactions yet</strong><p>${escapeHtml(message)}</p></div>`;
  }

  function renderTreasury() {
    if (!isGameMode()) return;
    const snapshot = getSnapshot();
    const transactions = getSortedTransactions(snapshot.transactions);
    const earned = snapshot.totalEarned || transactions.filter(entry => entry.type === 'earned').reduce((sum, entry) => sum + Math.max(0, Number(entry.amount) || 0), 0);
    const spent = snapshot.totalSpent || transactions.filter(entry => entry.type === 'spent').reduce((sum, entry) => sum + Math.max(0, Number(entry.amount) || 0), 0);

    const balanceNode = document.getElementById('wallet-avcoins-balance');
    const earnedNode = document.getElementById('wallet-total-earned');
    const spentNode = document.getElementById('wallet-total-spent');
    const recentNode = document.getElementById('wallet-recent-transactions');
    if (balanceNode) balanceNode.textContent = formatAmount(snapshot.balance);
    if (earnedNode) earnedNode.textContent = formatAmount(earned);
    if (spentNode) spentNode.textContent = formatAmount(spent);
    if (recentNode) {
      recentNode.innerHTML = transactions.length
        ? transactions.slice(0, 5).map(transactionMarkup).join('')
        : renderEmptyState('New rewards, purchases, and item sales will appear here.');
    }
    renderHistory(transactions);
  }

  function renderHistory(sortedTransactions) {
    const list = document.getElementById('wallet-history-list');
    if (!list) return;
    const transactions = sortedTransactions || getSortedTransactions(getSnapshot().transactions);
    const filtered = historyFilter === 'all'
      ? transactions
      : transactions.filter(entry => entry.type === historyFilter);
    list.innerHTML = filtered.length
      ? filtered.map(transactionMarkup).join('')
      : renderEmptyState(historyFilter === 'earned'
        ? 'No earned AV Coin transactions have been recorded yet.'
        : historyFilter === 'spent'
          ? 'No spent AV Coin transactions have been recorded yet.'
          : 'New rewards, purchases, and item sales will appear here.');
  }

  window.openWalletPage = function () {
    if (!isGameMode()) return;
    renderTreasury();
    if (typeof showScreen === 'function') showScreen('av-wallet-screen');
  };

  window.closeWalletPage = function () {
    if (!isGameMode()) return;
    if (typeof showScreen === 'function') showScreen('home-screen');
  };

  window.openWalletHistoryPage = function () {
    if (!isGameMode()) return;
    historyFilter = 'all';
    renderTreasury();
    if (typeof showScreen === 'function') showScreen('av-wallet-history-screen');
  };

  window.backToWalletPage = function () {
    if (!isGameMode()) return;
    renderTreasury();
    if (typeof showScreen === 'function') showScreen('av-wallet-screen');
  };

  window.setWalletHistoryFilter = function (filter) {
    if (!isGameMode() || !['all', 'earned', 'spent'].includes(filter)) return;
    historyFilter = filter;
    document.querySelectorAll('[data-wallet-filter]').forEach(button => {
      const active = button.dataset.walletFilter === historyFilter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    renderHistory();
  };

  window.addEventListener('av-coins-updated', () => {
    const treasury = document.getElementById('av-wallet-screen');
    const history = document.getElementById('av-wallet-history-screen');
    if (treasury && treasury.classList.contains('active')) renderTreasury();
    else if (history && history.classList.contains('active')) renderTreasury();
  });

  window.addEventListener('storage', event => {
    if (!event || !event.key || event.key === 'avCoinsDailyChallengeV1') {
      const treasury = document.getElementById('av-wallet-screen');
      const history = document.getElementById('av-wallet-history-screen');
      if (treasury && treasury.classList.contains('active')) renderTreasury();
      else if (history && history.classList.contains('active')) renderTreasury();
    }
  });
})();
