
  function readJsonArray(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function sanitizeHtmlFragment(html) {
    const raw = String(html || '');
    if (!/<[a-z][\s\S]*>/i.test(raw)) return raw;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${raw}</div>`, 'text/html');
      const root = doc.body.firstElementChild;
      if (!root) return raw;
      root.querySelectorAll('script, iframe, object, embed, link, meta, style').forEach(el => el.remove());
      root.querySelectorAll('*').forEach(el => {
        [...el.attributes].forEach(attr => {
          const name = attr.name.toLowerCase();
          const val = String(attr.value || '').trim().toLowerCase();
          if (name.startsWith('on') || ((name === 'href' || name === 'src') && val.startsWith('javascript:'))) {
            el.removeAttribute(attr.name);
          }
        });
      });
      return root.innerHTML;
    } catch (e) {
      return raw.replace(/<script\b[\s\S]*?<\/script>/gi, '');
    }
  }

  function sanitizeQuizQuestionItem(item) {
    if (!item || typeof item !== "object") return null;
    const type = item.type === "note" || item.type === "flashcard" || item.type === "quiz"
      ? item.type
      : (item.correctAnswer ? "quiz" : "note");
    const choices = Array.isArray(item.choices)
      ? item.choices.filter(c => c !== null && c !== undefined && String(c).trim() !== "").map(c => String(c))
      : [];
    return {
      ...item,
      type,
      category: item.category ? String(item.category) : "General",
      subCategory: item.subCategory ? String(item.subCategory) : "General",
      question: item.question !== null && item.question !== undefined ? String(item.question) : "",
      correctAnswer: item.correctAnswer !== null && item.correctAnswer !== undefined ? String(item.correctAnswer) : "",
      choices,
      notes: item.notes !== null && item.notes !== undefined ? String(item.notes) : ""
    };
  }

  function getItemCompositeKey(item) {
    if (!item) return '';
    return `${String(item.category || 'General').trim().toLowerCase()}||${String(item.subCategory || 'General').trim().toLowerCase()}||${String(item.question || '').trim().toLowerCase()}`;
  }

  function typesetMathElements(elements) {
    if (!window.MathJax) return;
    const targets = Array.isArray(elements) ? elements.filter(Boolean) : [elements].filter(Boolean);
    if (!targets.length) return;
    if (window.MathJax.typesetClear) {
      try { window.MathJax.typesetClear(targets); } catch (e) {}
    }
    if (window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise(targets).catch(() => {});
    } else if (window.MathJax.typeset) {
      try { window.MathJax.typeset(targets); } catch (e) {}
    }
  }

  function balanceAndShuffleChoices(items) {
    const positionCounts = [0, 0, 0, 0];
    items.forEach(q => {
      if (!q || !Array.isArray(q.choices) || !q.choices.length || !q.correctAnswer) return;
      const originalChoices = [...q.choices];
      const choices = [...originalChoices];
      const normalizedCorrect = String(q.correctAnswer).trim().toLowerCase();
      const correctIndex = choices.findIndex(c => String(c).trim().toLowerCase() === normalizedCorrect);
      if (correctIndex < 0) return;
      const correct = choices.splice(correctIndex, 1)[0];
      const seenDistractors = new Set();
      const uniqueDistractors = choices.filter(c => {
        const key = String(c).trim().toLowerCase();
        if (!key || key === normalizedCorrect || seenDistractors.has(key)) return false;
        seenDistractors.add(key);
        return true;
      });
      const remaining = shuffleArray(uniqueDistractors);
      const slots = Array.from({ length: remaining.length + 1 }, (_, i) => i)
        .sort((a, b) => (positionCounts[a] || 0) - (positionCounts[b] || 0) || Math.random() - 0.5);
      let target = slots[0] ?? 0;
      // Move the correct answer away from its previous position whenever possible.
      if (remaining.length > 0 && target === correctIndex) {
        target = slots.find(slot => slot !== correctIndex) ?? ((correctIndex + 1) % (remaining.length + 1));
      }
      remaining.splice(target, 0, correct);
      // Final safeguard against an identical option sequence.
      if (remaining.length > 1 && remaining.every((choice, index) => String(choice) === String(originalChoices[index]))) {
        const correctPosition = remaining.findIndex(choice => String(choice).trim().toLowerCase() === normalizedCorrect);
        const swapIndex = correctPosition === 0 ? 1 : 0;
        [remaining[correctPosition], remaining[swapIndex]] = [remaining[swapIndex], remaining[correctPosition]];
      }
      q.choices = remaining;
      positionCounts[target] = (positionCounts[target] || 0) + 1;
    });
    return items;
  }
  const PASSCODE = "123456";

  let audioCtx = null;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  } catch (e) { audioCtx = null; }

  function playSound(type) {
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === 'timer') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.09);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.09);
    } else if (type === 'correct') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(659.25, audioCtx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.25);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(110, audioCtx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.22);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.22);
    }
  }

  function showAlert(msg) {
    document.getElementById('custom-alert-msg').textContent = msg;
    document.getElementById('custom-alert-modal').classList.add('active');
  }

  function closeAlertModal() {
    document.getElementById('custom-alert-modal').classList.remove('active');
  }

  function checkAuthentication() {
    try {
      const isUnlocked = localStorage.getItem('quizReviewerUnlocked');
      if (isUnlocked === 'true') {
        showScreen('home-screen');
        updateCustomSetBadges();
        checkSavedProgress();
      updateAvCoinDisplay();
      } else {
        showScreen('auth-screen');
      }
    } catch(e) {
      showScreen('auth-screen');
    }
  }

  function verifyPasscode() {
    const inputField = document.getElementById('passcode-input');
    const input = inputField.value;
    const errorMsg = document.getElementById('auth-error-msg');

    if (input === PASSCODE) {
      errorMsg.style.display = 'none';
      try { localStorage.setItem('quizReviewerUnlocked', 'true'); } catch(e) {}
      inputField.value = '';
      showScreen('home-screen');
      updateCustomSetBadges();
      checkSavedProgress();
    } else {
      errorMsg.style.display = 'block';
    }
  }

  function lockApp() {
    try { localStorage.removeItem('quizReviewerUnlocked'); } catch(e) {}
    closeSettingsModal();
    showScreen('auth-screen');
  }

  const optionsConfig = {
    category: [{ label: "All Categories", value: "all" }],
    subcategory: [{ label: "All Sub-Categories", value: "all" }],
    'ro-category': [{ label: "All Categories", value: "all" }],
    'ro-subcategory': [{ label: "All Sub-Categories", value: "all" }],
    'cs-category': [{ label: "All Categories", value: "all" }],
    'cs-subcategory': [{ label: "All Sub-Categories", value: "all" }],
    'exam-mode': [
      { label: "Classic", value: "classic" },
      { label: "Exam", value: "exam" },
      { label: "Game", value: "game" }
    ],
    'exam-timer-type': [
      { label: "Per Question", value: "per-question" },
      { label: "Session", value: "session" }
    ],
    'exam-timer': [
      { label: "10 seconds per question", value: "10" },
      { label: "15 seconds per question", value: "15" },
      { label: "20 seconds per question", value: "20" },
      { label: "25 seconds per question", value: "25" },
      { label: "30 seconds per question", value: "30" }
    ],
    order: [
      { label: "Randomized (Shuffled)", value: "random" },
      { label: "In Order (Sequential)", value: "sequential" }
    ],
    'flashcard-category': [{ label: "All Categories", value: "all" }],
    'flashcard-order': [
      { label: "In Order (Sequential)", value: "sequential" },
      { label: "Randomized (Shuffled)", value: "random" }
    ],
    font: [
      { label: "Inter", value: "'Inter', sans-serif" },
      { label: "Roboto", value: "'Roboto', sans-serif" },
      { label: "Arial", value: "Arial, sans-serif" }
    ],
    size: [
      { label: "Extra Small", value: "8px" },
      { label: "Small", value: "10px" },
      { label: "Normal", value: "12px" },
      { label: "Large", value: "14px" },
      { label: "Extra Large", value: "16px" }
    ]
  };

  function initCategories() {
    let cats = new Set();
    if (typeof questionBank !== 'undefined') {
      questionBank.forEach(q => {
        if (q && q.type !== 'flashcard' && q.category) cats.add(q.category);
      });
    }

    optionsConfig.category = [{ label: "All Categories", value: "all" }];
    optionsConfig['ro-category'] = [{ label: "All Categories", value: "all" }];
    optionsConfig['cs-category'] = [{ label: "All Categories", value: "all" }];
    cats.forEach(cat => {
      optionsConfig.category.push({ label: cat, value: cat });
      optionsConfig['ro-category'].push({ label: cat, value: cat });
      optionsConfig['cs-category'].push({ label: cat, value: cat });
    });
  }

  let selections = {
    category: "all",
    subcategory: "all",
    'ro-category': "all",
    'ro-subcategory': "all",
    'cs-category': "all",
    'cs-subcategory': "all",
    order: "sequential",
    font: "'Inter', sans-serif",
    size: "12px"
  };

  let activeQuestions = [];
  let currentQuestionIndex = 0;
  let score = 0;
  let streakEnabled = (() => { try { return localStorage.getItem('reviewStreakEnabled') === 'true'; } catch(e) { return false; } })();
  let currentStreak = 0, highestStreak = 0;
  let streakArchiveExpanded = false;
  let streakArchiveNewestFirst = (() => { try { return localStorage.getItem('reviewStreakArchiveNewestFirst') === 'true'; } catch(e) { return false; } })();
  let streakDashboardReturnScreen = 'home-screen';
  const streakDashboardStorageKey = 'reviewStreakDashboardDataV1';
  let streakDashboardData = loadStreakDashboardData();
  let totalQuizCount = 0;
  let totalNoteCount = 0;
  let incorrectQuestions = [];
  let userAnswersState = {};
  let currentAnswerType = 'mc';
  let isQuizInProgress = false;
  let isRetakeMode = false;
  let isCustomPracticeMode = false;
  let lastSessionWasExam = false;
  let lastSessionWasCustom = false;

  let examMode = 'classic';
  let examTimerChoice = '10';
  let examTimerType = 'per-question';
  let classicOrderPreference = 'sequential';
  let examState = { active:false, mode:null, timerId:null, startedAt:0, questionStartedAt:0, perQuestionLimit:0, sessionLimit:0, timeFreezeUntil:0, timeFreezeRemaining:null, results:[] };
  let lastExamAlertSecond = null;
  let examAdvanceTimeout = null;

  let customPracticeSet = [];

  let flashcardDeck = [];
  let flashcardIndex = 0;
  let flashcardFlipped = false;
  let flashcardCategory = 'all';
  let flashcardOrder = 'sequential';
  let flashcardPointerStart = null;
  let flashcardSuppressClick = false;

  window.onload = function() {
    initCategories();
    document.getElementById('exam-mode-trigger').textContent = 'Classic';
    document.getElementById('exam-timer-group').style.display = 'none';
    document.getElementById('exam-duration-group').style.display = 'none';
    updateSubCategoryOptions('main');
    updateSubCategoryOptions('ro');
    updateSubCategoryOptions('cs');
    loadFontPreferences();
    loadCustomSetFromStorage();
    resetInterruptedDailyGameAttempt();
    syncGameModeTaskVisibility();
    updateAvCoinDisplay();
    checkAuthentication();
    setupFlashcardInteractions();
    loadFlashcardPreferences();
    updateFlashcardsButtonVisibility();
    updateStreakDashboardButton();
    currentStreak = 0; // current streak is session-only and is never restored on app launch
    try { localStorage.removeItem('psychReviewerFlashcardSession'); } catch (e) {}
  };

  function getFlashcardCategories() {
    const cards = (typeof questionBank !== 'undefined' ? questionBank : []).filter(q => q && q.type === 'flashcard');
    return [...new Set(cards.map(q => q.category).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  }

  function updateFlashcardsButtonVisibility() {
    const button = document.getElementById('flashcards-mode-btn');
    if (!button) return;
    const hasFlashcards = typeof questionBank !== 'undefined' &&
      Array.isArray(questionBank) &&
      questionBank.some(q => q && q.type === 'flashcard');
    button.style.display = hasFlashcards && examMode === 'classic' ? '' : 'none';
  }

  // These study tools belong to Classic Mode only. Keep their existing
  // functionality intact, but do not expose them while Exam or Recall is selected.
  function syncHomeStudyButtons() {
    const classicMode = examMode === 'classic';
    const customSetButton = document.getElementById('custom-practice-set-btn');
    const reviewOnlyButton = document.getElementById('review-only-btn');
    if (customSetButton) customSetButton.style.display = classicMode ? '' : 'none';
    if (reviewOnlyButton) reviewOnlyButton.style.display = classicMode ? '' : 'none';
    updateFlashcardsButtonVisibility();
  }

  function enterFlashcardsMode() {
    const hasFlashcards = typeof questionBank !== 'undefined' &&
      Array.isArray(questionBank) &&
      questionBank.some(q => q && q.type === 'flashcard');
    if (!hasFlashcards) {
      updateFlashcardsButtonVisibility();
      return;
    }
    syncFlashcardSetupUI();
    document.getElementById('flashcard-setup-modal').classList.add('active');
  }

  function loadFlashcardPreferences() {
    try {
      flashcardCategory = localStorage.getItem('psychReviewerFlashcardCategory') || 'all';
      flashcardOrder = localStorage.getItem('psychReviewerFlashcardOrder') || 'sequential';
    } catch (e) {}
  }

  function saveFlashcardPreferences() {
    try {
      localStorage.setItem('psychReviewerFlashcardCategory', flashcardCategory);
      localStorage.setItem('psychReviewerFlashcardOrder', flashcardOrder);
    } catch (e) {}
  }

  function syncFlashcardSetupUI() {
    const categories = getFlashcardCategories();
    optionsConfig['flashcard-category'] = [{label:'All Categories', value:'all'}, ...categories.map(c => ({label:c, value:c}))];
    const cat = optionsConfig['flashcard-category'].find(x => x.value === flashcardCategory) || optionsConfig['flashcard-category'][0];
    const ord = optionsConfig['flashcard-order'].find(x => x.value === flashcardOrder) || optionsConfig['flashcard-order'][0];
    const catTrigger = document.getElementById('flashcard-category-trigger');
    const orderTrigger = document.getElementById('flashcard-order-trigger');
    if (catTrigger) catTrigger.textContent = cat.label;
    if (orderTrigger) orderTrigger.textContent = ord.label;
  }

  function closeFlashcardSetup() {
    document.getElementById('flashcard-setup-modal').classList.remove('active');
  }

  function beginFlashcardsFromSetup() {
    saveFlashcardPreferences();
    closeFlashcardSetup();
    startNewFlashcardSession();
  }

  function startNewFlashcardSession() {
    let cards = (typeof questionBank !== 'undefined' ? questionBank : []).filter(q => q && q.type === 'flashcard' && (flashcardCategory === 'all' || q.category === flashcardCategory));
    if (flashcardOrder === 'random') cards = shuffleArray([...cards]);
    else cards = [...cards];
    if (!cards.length) {
      showAlert('No flashcards found. Add entries with type: "flashcard" to questions.js first.');
      showScreen('home-screen');
      return;
    }
    flashcardDeck = cards;
    flashcardIndex = 0;
    flashcardFlipped = false;
    showScreen('flashcards-screen');
    renderFlashcard();
  }

  function renderFlashcardMilestones(container, totalCards, completedCards) {
    if (!container) return;
    const milestoneCount = Math.min(Math.max(1, totalCards), 10);
    container.innerHTML = '';
    for (let i = 0; i < milestoneCount; i++) {
      const completedAt = Math.ceil(((i + 1) / milestoneCount) * totalCards);
      const marker = document.createElement('span');
      marker.className = `flashcard-progress-milestone${completedCards >= completedAt ? ' is-complete' : ''}`;
      marker.style.left = `${((i + 1) / milestoneCount) * 100}%`;
      container.appendChild(marker);
    }
  }

  function renderFlashcard() {
    if (!flashcardDeck.length) return;
    const item = flashcardDeck[flashcardIndex];
    flashcardFlipped = false;
    const card = document.getElementById('flashcard-card');
    card.classList.remove('is-flipped');
    document.getElementById('flashcard-category').textContent = item.category || '';
    const qEl = document.getElementById('flashcard-question');
    const aEl = document.getElementById('flashcard-answer');
    qEl.innerHTML = sanitizeHtmlFragment(cleanMathText(item.question || ''));
    aEl.innerHTML = sanitizeHtmlFragment(cleanMathText(item.answer || ''));
    typesetMathElements([qEl, aEl]);
    const globalSize = (selections && selections.size) ? parseInt(selections.size, 10) : 12;
    const cardFontSize = Math.max(16, Math.min(28, 16 + (globalSize - 12) * 1.1));
    qEl.style.fontSize = `${cardFontSize}px`;
    aEl.style.fontSize = `${cardFontSize}px`;
    document.getElementById('flashcard-counter').textContent = `${flashcardIndex + 1} of ${flashcardDeck.length}`;
    const progressPercent = ((flashcardIndex + 1) / flashcardDeck.length) * 100;
    const progressFill = document.getElementById('flashcard-progress-fill');
    const progressTrack = document.getElementById('flashcard-progress-track');
    const milestones = document.getElementById('flashcard-progress-milestones');
    progressFill.style.width = `${progressPercent}%`;
    progressTrack.setAttribute('aria-valuenow', String(Math.round(progressPercent)));
    renderFlashcardMilestones(milestones, flashcardDeck.length, flashcardIndex + 1);
    aEl.scrollTop = 0;
    qEl.scrollTop = 0;
  }

  function flipFlashcard() {
    if (!flashcardDeck.length || flashcardSuppressClick) return;
    flashcardFlipped = !flashcardFlipped;
    document.getElementById('flashcard-card').classList.toggle('is-flipped', flashcardFlipped);
    document.getElementById('flashcard-card').setAttribute('aria-label', flashcardFlipped ? 'Flashcard answer side. Activate to show question.' : 'Flashcard question side. Activate to show answer.');
  }

  function moveFlashcard(direction) {
    if (!flashcardDeck.length) return;
    const next = flashcardIndex + direction;
    if (next < 0) return;
    if (next >= flashcardDeck.length) {
      showScreen('flashcard-complete-screen');
      return;
    }
    flashcardIndex = next;
    renderFlashcard();
  }

  function restartFlashcards() { startNewFlashcardSession(); }
  function finishFlashcardsToHome() { showScreen('home-screen'); }
  function exitFlashcardsMode() { showScreen('home-screen'); }

  function setupFlashcardInteractions() {
    const card = document.getElementById('flashcard-card');
    card.addEventListener('click', () => flipFlashcard());
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); flipFlashcard(); } });
    card.addEventListener('pointerdown', e => { flashcardPointerStart = {x:e.clientX, y:e.clientY, id:e.pointerId}; flashcardSuppressClick = false; });
    card.addEventListener('pointerup', e => {
      if (!flashcardPointerStart) return;
      const dx = e.clientX - flashcardPointerStart.x;
      const dy = e.clientY - flashcardPointerStart.y;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        flashcardSuppressClick = true;
        moveFlashcard(dx < 0 ? 1 : -1);
        setTimeout(() => { flashcardSuppressClick = false; }, 80);
      } else if (Math.abs(dy) > 12) {
        flashcardSuppressClick = true;
        setTimeout(() => { flashcardSuppressClick = false; }, 80);
      }
      flashcardPointerStart = null;
    });
    card.addEventListener('pointercancel', () => { flashcardPointerStart = null; });
  }

  function loadFontPreferences() {
    try {
      const savedFont = localStorage.getItem('quizReviewerFont');
      const savedSize = localStorage.getItem('quizReviewerSize');

      if (savedFont) {
        const fontItem = optionsConfig.font.find(f => f.value === savedFont);
        if (fontItem) {
          selections.font = fontItem.value;
          if (document.getElementById('font-trigger')) {
            document.getElementById('font-trigger').textContent = fontItem.label;
          }
        }
      }

      if (savedSize) {
        const sizeItem = optionsConfig.size.find(s => s.value === savedSize);
        if (sizeItem) {
          selections.size = sizeItem.value;
          if (document.getElementById('size-trigger')) {
            document.getElementById('size-trigger').textContent = sizeItem.label;
          }
        }
      }
    } catch(e) {}

    applyCustomizations();
  }

  function hasAnsweredInSavedSession(data) {
    if (!data || typeof data !== 'object' || !data.isQuizInProgress || !Array.isArray(data.activeQuestions) || !data.activeQuestions.length) {
      return false;
    }
    const answers = data.userAnswersState;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return false;
    return Object.entries(answers).some(([idx, entry]) => {
      const i = Number(idx);
      return Number.isInteger(i) && i >= 0 && i < data.activeQuestions.length && !!(entry && entry.answered);
    });
  }

  function saveProgressToStorage() {
    if (!isQuizInProgress || isRetakeMode || isCustomPracticeMode || examState.active || examMode !== 'classic') return;
    const hasAnyAnswer = Object.values(userAnswersState || {}).some(entry => !!(entry && entry.answered));
    if (!hasAnyAnswer) return;
    const dataToSave = {
      activeQuestions,
      currentQuestionIndex,
      score,
      incorrectQuestions,
      userAnswersState,
      totalQuizCount,
      totalNoteCount,
      isQuizInProgress
    };
    try {
      localStorage.setItem('quizReviewerSavedSession', JSON.stringify(dataToSave));
    } catch(e) {}
  }

  function syncContinueLockControls(isLocked) {
    const categoryTrigger = document.getElementById('category-trigger');
    const subcategoryTrigger = document.getElementById('subcategory-trigger');
    const orderTrigger = document.getElementById('order-trigger');

    if (categoryTrigger) {
      categoryTrigger.classList.toggle('continue-locked', !!isLocked);
      categoryTrigger.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
      categoryTrigger.setAttribute('tabindex', isLocked ? '-1' : '0');
    }

    if (subcategoryTrigger) {
      const subDisabled = selections.category === 'all' || (Array.isArray(selections.category) && selections.category.length === 0);
      subcategoryTrigger.classList.toggle('continue-locked', !!isLocked && !subDisabled);
      subcategoryTrigger.setAttribute('aria-disabled', (isLocked || subDisabled) ? 'true' : 'false');
      subcategoryTrigger.setAttribute('tabindex', (isLocked || subDisabled) ? '-1' : '0');
    }

    if (orderTrigger) {
      if (examMode === 'exam' || examMode === 'game') {
        orderTrigger.classList.remove('continue-locked');
        orderTrigger.classList.add('exam-locked');
        orderTrigger.setAttribute('aria-disabled', 'true');
      } else {
        orderTrigger.classList.remove('exam-locked');
        orderTrigger.classList.toggle('continue-locked', !!isLocked);
        orderTrigger.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
        orderTrigger.setAttribute('tabindex', isLocked ? '-1' : '0');
      }
    }
  }

  function setStreakToggleLocked(isLocked, reason='') {
    const streakToggle = document.getElementById('streak-setting-toggle');
    const streakRow = document.getElementById('streak-setting-row');
    if (streakToggle) {
      streakToggle.disabled = !!isLocked;
      streakToggle.title = isLocked ? (reason || 'Streak is currently locked.') : '';
      streakToggle.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
    }
    if (streakRow) {
      streakRow.classList.toggle('streak-locked', !!isLocked);
      streakRow.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
      streakRow.style.cursor = isLocked ? 'not-allowed' : '';
    }
  }

  function syncReviewEntryButtons(hasSavedProgress) {
    const startButton = document.getElementById('start-btn');
    const continueWrap = document.getElementById('continue-wrap');
    const continueVisible = !!hasSavedProgress && examMode === 'classic';
    continueWrap.style.display = continueVisible ? 'block' : 'none';
    const streakToggle = document.getElementById('streak-setting-toggle');
    if (streakToggle) streakToggle.checked = examMode === 'classic' && streakEnabled;
    setStreakToggleLocked(continueVisible || examMode !== 'classic', continueVisible ? 'Streak is locked while Continue Review is available.' : 'Streak is available in Classic mode only.');
    startButton.textContent = 'Start Review';
    startButton.style.display = continueVisible ? 'none' : '';
    startButton.disabled = false;
    startButton.classList.remove('is-review-locked');
    startButton.setAttribute('aria-disabled', 'false');
    startButton.title = 'Start a new review';
    syncContinueLockControls(continueVisible);
  }

  function checkSavedProgress() {
    let hasSavedClassicProgress = false;
    try {
      const saved = localStorage.getItem('quizReviewerSavedSession');
      const parsed = saved ? JSON.parse(saved) : null;
      hasSavedClassicProgress = hasAnsweredInSavedSession(parsed);
    } catch(e) {
      hasSavedClassicProgress = false;
    }
    syncReviewEntryButtons(hasSavedClassicProgress);
  }

  function clearSavedProgress() {
    try {
      localStorage.removeItem('quizReviewerSavedSession');
    } catch(e) {}
  }

  function confirmDeleteSavedProgress() {
    document.getElementById('delete-progress-modal').classList.add('active');
  }

  function cancelDeleteSavedProgress() {
    document.getElementById('delete-progress-modal').classList.remove('active');
  }

  function deleteSavedProgressConfirmed() {
    clearSavedProgress();
    try { localStorage.removeItem('quizReviewerAbandoned'); } catch(e) {}
    document.getElementById('delete-progress-modal').classList.remove('active');
    currentQuestionIndex = 0;
    score = 0;
    incorrectQuestions = [];
    userAnswersState = {};
    isQuizInProgress = false;
    syncReviewEntryButtons(false);
  }

  function shuffleArray(array) {
    let arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Always produce a fresh randomized order; avoid repeating the exact same
  // arrangement when there is more than one item to move.
  function shuffleArrayDifferentFromOriginal(array) {
    const original = [...array];
    const shuffled = shuffleArray(original);
    if (original.length > 1 && shuffled.every((item, index) => item === original[index])) {
      const swapIndex = 1 + Math.floor(Math.random() * (original.length - 1));
      [shuffled[0], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[0]];
    }
    return shuffled;
  }

  function updateSubCategoryOptions(mode = 'main') {
    const isRO = (mode === 'ro');
    const isCS = (mode === 'cs');
    let catKey = 'category';
    let subKey = 'subcategory';
    let subTriggerId = 'subcategory-trigger';

    if (isRO) { catKey = 'ro-category'; subKey = 'ro-subcategory'; subTriggerId = 'ro-subcategory-trigger'; }
    if (isCS) { catKey = 'cs-category'; subKey = 'cs-subcategory'; subTriggerId = 'cs-subcategory-trigger'; }

    const subTrigger = document.getElementById(subTriggerId);

    if (selections[catKey] === 'all') {
      // Recall mode alone permits choosing sub-categories across all categories.
      if (!isRO && !isCS && examMode === 'recall') {
        subTrigger.classList.remove('disabled');
        const recallSubCats = new Set();
        if (typeof questionBank !== 'undefined') {
          questionBank.forEach(q => {
            if (q && q.type === 'quiz' && q.subCategory) recallSubCats.add(q.subCategory);
          });
        }
        optionsConfig[subKey] = [{ label: "All Sub-Categories", value: "all" }];
        recallSubCats.forEach(sub => optionsConfig[subKey].push({ label: sub, value: sub }));
        subTrigger.textContent = selections[subKey] === 'all' ? "All Sub-Categories" : selections[subKey];
        return;
      }
      subTrigger.classList.add('disabled');
      optionsConfig[subKey] = [{ label: "All Sub-Categories", value: "all" }];
      selections[subKey] = "all";
      subTrigger.textContent = "All Sub-Categories";
      if (isRO) renderReviewOnlyTerms();
      if (isCS) renderBrowseItemsForCustomSet();
      return;
    }

    subTrigger.classList.remove('disabled');
    let subCats = new Set();
    if (typeof questionBank !== 'undefined') {
      questionBank.forEach(q => {
        if (q && q.type !== 'flashcard' && q.category === selections[catKey] && q.subCategory) {
          subCats.add(q.subCategory);
        }
      });
    }

    optionsConfig[subKey] = [{ label: "All Sub-Categories", value: "all" }];
    subCats.forEach(sub => {
      optionsConfig[subKey].push({ label: sub, value: sub });
    });

    selections[subKey] = "all";
    subTrigger.textContent = "All Sub-Categories";
    if (isRO) renderReviewOnlyTerms();
    if (isCS) renderBrowseItemsForCustomSet();
  }

  function openCustomModal(type) {
    if ((type === 'category' || type === 'subcategory' || type === 'order') &&
        examMode === 'classic' &&
        document.getElementById('continue-wrap')?.style.display !== 'none') {
      return;
    }

    if ((type === 'subcategory' && selections.category === 'all' && examMode !== 'recall') ||
        (type === 'ro-subcategory' && selections['ro-category'] === 'all') ||
        (type === 'cs-subcategory' && selections['cs-category'] === 'all')) return;

    const modalList = document.getElementById('custom-options-list');
    const modalTitle = document.getElementById('modal-card-title');
    modalList.innerHTML = '';

    const titles = {
      category: "Select Category",
      subcategory: "Select Sub-Category",
      'ro-category': "Select Category",
      'ro-subcategory': "Select Sub-Category",
      'cs-category': "Select Category",
      'cs-subcategory': "Select Sub-Category",
      order: "Select Question Order",
      'exam-mode': "Select Mode",
      'exam-timer-type': "Select Timer Type",
      'exam-timer': examMode === 'exam' && examTimerType === 'session' ? "Select Session Time Per Question" : "Select Time Per Question",
      'flashcard-category': "Select Flashcards Category",
      'flashcard-order': "Select Flashcards Order",
      font: "Select Font Style",
      size: "Select Font Size"
    };
    modalTitle.textContent = titles[type] || "Select Option";

    if (type === 'order' && (examMode === 'exam' || examMode === 'game')) return;
    if (type === 'exam-timer') {
      optionsConfig['exam-timer'] = examTimerType === 'session'
        ? [20,30,40,50,60].map(v => ({label:`${v} seconds per question`, value:String(v)}))
        : [10,15,20,25,30].map(v => ({label:`${v} seconds`, value:String(v)}));
    }
    const list = optionsConfig[type];
    const currentValue = type === 'flashcard-category' ? flashcardCategory : (type === 'flashcard-order' ? flashcardOrder : (type === 'exam-mode' ? examMode : (type === 'exam-timer' ? examTimerChoice : (type === 'exam-timer-type' ? examTimerType : selections[type]))));

    list.forEach(item => {
      const optionDiv = document.createElement('div');
      optionDiv.className = `modal-option ${item.value === currentValue ? 'selected' : ''}`;
      optionDiv.setAttribute('role', 'radio');
      optionDiv.setAttribute('tabindex', '0');
      optionDiv.setAttribute('aria-checked', item.value === currentValue ? 'true' : 'false');

      const labelSpan = document.createElement('span');
      labelSpan.textContent = item.label;

      if (type === 'font') {
        labelSpan.style.setProperty('font-family', item.value, 'important');
      }

      const radio = document.createElement('div');
      radio.className = 'radio-circle';
      optionDiv.append(labelSpan, radio);
      optionDiv.onclick = (e) => {
        e.stopPropagation();
        modalList.querySelectorAll('.modal-option').forEach(option => option.setAttribute('aria-checked', 'false'));
        optionDiv.setAttribute('aria-checked', 'true');
        selectOption(type, item);
      };
      modalList.appendChild(optionDiv);
    });

    document.getElementById('custom-select-modal').classList.add('active');
  }

  function openSettingsModal() {
    const streakToggle = document.getElementById('streak-setting-toggle');
    streakToggle.checked = examMode === 'classic' && streakEnabled;
    const continueWrap = document.getElementById('continue-wrap');
    const continueLocked = !!continueWrap && continueWrap.style.display !== 'none' && examMode === 'classic';
    const modeLocked = examMode !== 'classic';
    setStreakToggleLocked(continueLocked || modeLocked, continueLocked ? 'Streak is locked while Continue Review is available.' : 'Streak is available in Classic mode only.');
    document.getElementById('settings-modal').classList.add('active');
  }

  function closeSettingsModal() {
    document.getElementById('settings-modal').classList.remove('active');
  }

  function closeModal(e, modalId) {
    document.getElementById(modalId).classList.remove('active');
  }

  function selectOption(type, item) {
    if (type === 'exam-mode') {
      const prevMode = examMode;
      examMode = item.value;
      if (examMode === 'game' && prevMode !== 'game') registerDailyRewardEligibility();
      syncHomeStudyButtons();
      document.getElementById('exam-mode-trigger').textContent = item.label;

      // Reset exam timer settings to defaults whenever switching modes
      examTimerType = 'per-question';
      examTimerChoice = examMode === 'game' ? '15' : '10';
      document.getElementById('exam-timer-type-trigger').textContent = 'Per Question';
      document.getElementById('exam-timer-trigger').textContent = `${examTimerChoice} seconds`;

      const gameMode = examMode === 'game';
      syncGameModeTaskVisibility();
      const timerControlsVisible = examMode === 'exam';
      document.getElementById('exam-timer-group').style.display = timerControlsVisible ? 'block' : 'none';
      document.getElementById('exam-duration-group').style.display = timerControlsVisible ? 'block' : 'none';

      // Streak belongs to Classic Mode. Game Mode has its own future streak system,
      // so its existing Classic streak controls are completely hidden there.
      const streakToggle = document.getElementById('streak-setting-toggle');
      if (streakToggle) streakToggle.checked = examMode === 'classic' && streakEnabled;
      updateStreakDashboardButton();
      updateStreakUI();

      // Game Mode hides only the specified setup controls. Restore their normal
      // visibility when returning to Classic or Exam.
      ['subcategory-trigger','order-trigger'].forEach(id => {
        const el = document.getElementById(id);
        const group = el && el.closest('.form-group');
        if (group) group.style.display = gameMode ? 'none' : '';
      });
      const reviewFeatureLabel = document.getElementById('review-features-label');
      const streakSetting = document.getElementById('streak-setting-toggle');
      const streakRow = document.getElementById('streak-setting-row');
      const streakDashboardLink = document.getElementById('streak-dashboard-link');
      if (reviewFeatureLabel) reviewFeatureLabel.style.display = gameMode ? 'none' : '';
      if (streakRow) streakRow.style.display = gameMode ? 'none' : '';
      if (streakDashboardLink) streakDashboardLink.style.display = gameMode ? 'none' : '';
      if (streakSetting) { streakSetting.checked = !gameMode && examMode === 'classic' && streakEnabled; streakSetting.disabled = gameMode; }

      const orderTrigger = document.getElementById('order-trigger');
      if (examMode === 'exam' || gameMode) {
        syncReviewEntryButtons(false);
        if (prevMode !== 'exam' && prevMode !== 'game' && !orderTrigger.classList.contains('exam-locked')) {
          classicOrderPreference = selections.order;
        }
        selections.order = 'random';
        orderTrigger.textContent = 'Randomized (Shuffled) • Locked';
        orderTrigger.classList.remove('continue-locked');
        orderTrigger.classList.add('exam-locked');
        orderTrigger.setAttribute('aria-disabled','true');
      } else {
        orderTrigger.classList.remove('exam-locked');
        orderTrigger.setAttribute('aria-disabled','false');
        selections.order = classicOrderPreference;
        const selectedOrder = optionsConfig.order.find(x => x.value === selections.order) || optionsConfig.order[0];
        orderTrigger.textContent = selectedOrder.label;
      }
      document.getElementById('exam-timer-label').textContent = examTimerType === 'session' ? 'Seconds per Question' : 'Time Limit';
      document.getElementById('custom-select-modal').classList.remove('active');
      if (examMode === 'classic') {
        try { localStorage.removeItem('quizReviewerAbandoned'); } catch(e) {}
        checkSavedProgress();
      }
      return;
    }
    if (type === 'exam-timer-type') {
      examTimerType = item.value;
      document.getElementById('exam-timer-type-trigger').textContent = item.label;
      document.getElementById('exam-timer-label').textContent = examTimerType === 'session' ? 'Seconds per Question' : 'Time Limit';
      const defaultValue = examTimerType === 'session' ? '20' : '10';
      examTimerChoice = defaultValue;
      document.getElementById('exam-timer-trigger').textContent = `${defaultValue} seconds${examTimerType === 'session' ? ' per question' : ''}`;
      document.getElementById('custom-select-modal').classList.remove('active');
      return;
    }
    if (type === 'exam-timer') {
      examTimerChoice = item.value;
      document.getElementById('exam-timer-trigger').textContent = `${item.value} seconds${examTimerType === 'session' ? ' per question' : ''}`;
      document.getElementById('custom-select-modal').classList.remove('active');
      return;
    }
    selections[type] = item.value;
    if (document.getElementById(`${type}-trigger`)) {
      document.getElementById(`${type}-trigger`).textContent = item.label;
    }
    if (type === 'category') updateSubCategoryOptions('main');
    if (type === 'ro-category') updateSubCategoryOptions('ro');
    if (type === 'ro-subcategory') renderReviewOnlyTerms();
    if (type === 'cs-category') updateSubCategoryOptions('cs');
    if (type === 'cs-subcategory') renderBrowseItemsForCustomSet();
    if (type === 'flashcard-category') { flashcardCategory = item.value; syncFlashcardSetupUI(); }
    if (type === 'flashcard-order') { flashcardOrder = item.value; syncFlashcardSetupUI(); }
    if (type === 'flashcard-category' || type === 'flashcard-order') saveFlashcardPreferences();

    if (type === 'font' || type === 'size') {
      applyCustomizations();
      try {
        if (type === 'font') localStorage.setItem('quizReviewerFont', item.value);
        if (type === 'size') localStorage.setItem('quizReviewerSize', item.value);
      } catch(e) {}
    }

    document.getElementById('custom-select-modal').classList.remove('active');
  }

  function applyCustomizations() {
    document.documentElement.style.setProperty('--quiz-font', selections.font);
    document.documentElement.style.setProperty('--base-font-size', selections.size);
  }

  function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(screenId).classList.add('active');
  }

  function openReviewOnlyMode() {
    showScreen('review-only-screen');
    renderReviewOnlyTerms();
  }

  function cleanMathText(text) {
    if (!text) return "";
    return String(text)
      .replace(/\[span_\d+\]\((?:start_span|end_span)\)/g, '')
      .replace(/\[span_\d+\]\s*\((?:start_span|end_span)\)/g, '')
      .replace(/\\+\$/g, '$');
  }

  // Search UX helpers: preserve the existing filter logic and render through safe text nodes.
  function updateReviewerSearchClearButton(inputId) {
    const input = document.getElementById(inputId);
    const clearButton = input && input.parentElement
      ? input.parentElement.querySelector('.reviewer-search-clear') : null;
    if (clearButton) clearButton.hidden = !input.value.trim();
  }

  function clearReviewerSearch(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.value = '';
    updateReviewerSearchClearButton(inputId);
    if (inputId === 'ro-search') renderReviewOnlyTerms();
    else if (inputId === 'custom-answer-search') renderBrowseItemsForCustomSet();
    input.focus();
  }

  function appendReviewerSearchHighlight(element, text, searchTerm) {
    const value = String(text == null ? '' : text);
    const needle = String(searchTerm == null ? '' : searchTerm).trim();
    if (!needle) {
      element.textContent = value;
      return;
    }

    const fragment = document.createDocumentFragment();
    const lowerValue = value.toLowerCase();
    const lowerNeedle = needle.toLowerCase();
    let cursor = 0;
    let matchAt = lowerValue.indexOf(lowerNeedle, cursor);

    while (matchAt !== -1) {
      if (matchAt > cursor) fragment.appendChild(document.createTextNode(value.slice(cursor, matchAt)));
      const highlight = document.createElement('mark');
      highlight.textContent = value.slice(matchAt, matchAt + needle.length);
      fragment.appendChild(highlight);
      cursor = matchAt + needle.length;
      matchAt = lowerValue.indexOf(lowerNeedle, cursor);
    }

    if (cursor < value.length) fragment.appendChild(document.createTextNode(value.slice(cursor)));
    element.replaceChildren(fragment);
  }

  function renderReviewerEmptyState(container, title, description, inputId) {
    const state = document.createElement('div');
    state.className = 'reviewer-search-empty';
    state.setAttribute('role', 'status');

    const heading = document.createElement('strong');
    heading.textContent = title;
    const detail = document.createElement('p');
    detail.textContent = description;
    state.append(heading, detail);

    const input = inputId ? document.getElementById(inputId) : null;
    if (input && input.value.trim()) {
      const clearButton = document.createElement('button');
      clearButton.type = 'button';
      clearButton.className = 'reviewer-search-empty-clear';
      clearButton.textContent = 'Clear search';
      clearButton.addEventListener('click', () => clearReviewerSearch(inputId));
      state.appendChild(clearButton);
    }

    container.replaceChildren(state);
  }

  function renderReviewOnlyTerms() {
    const listContainer = document.getElementById('terms-list-container');
    listContainer.innerHTML = '';

    if (typeof questionBank === 'undefined') return;

    const searchInput = document.getElementById('ro-search');
    updateReviewerSearchClearButton('ro-search');
    const searchTerm = searchInput ? searchInput.value.trim().toLowerCase() : '';

    const filtered = questionBank.filter(q => {
      if (!q || q.type === 'flashcard') return false;
      const matchCat = (selections['ro-category'] === 'all' || q.category === selections['ro-category']);
      const matchSub = (selections['ro-subcategory'] === 'all' || q.subCategory === selections['ro-subcategory']);
      const title = cleanMathText((q.type === 'note') ? q.question : (q.correctAnswer || q.question));
      const searchableText = [title, q.question, q.correctAnswer, q.category, q.subCategory, q.notes]
        .filter(Boolean).join(' ').toLowerCase();
      const matchSearch = !searchTerm || searchableText.includes(searchTerm);
      return matchCat && matchSub && matchSearch;
    });

    document.getElementById('ro-count').textContent = filtered.length;

    if (filtered.length === 0) {
      const hasSearch = !!searchTerm;
      const entered = searchInput ? searchInput.value.trim() : '';
      renderReviewerEmptyState(
        listContainer,
        hasSearch ? `No results for “${entered}”` : 'No notes or terms in this selection',
        hasSearch ? 'Try another keyword or adjust the category filters.' : 'Try choosing a different category or sub-category.',
        'ro-search'
      );
      return;
    }

    filtered.forEach(q => {
      const card = document.createElement('div');
      card.className = 'term-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const titleSpan = document.createElement('span');
      titleSpan.className = 'term-card-title';
      appendReviewerSearchHighlight(
        titleSpan,
        cleanMathText((q.type === 'note') ? q.question : (q.correctAnswer || q.question)),
        searchTerm
      );

      const badgeSpan = document.createElement('span');
      badgeSpan.className = 'term-card-badge';
      badgeSpan.textContent = q.subCategory || q.category;

      card.append(titleSpan, badgeSpan);
      card.onclick = () => {
        openTermDetailScreen(q);
      };

      listContainer.appendChild(card);
    });
  }

  function openTermDetailScreen(q) {
    const titleText = cleanMathText((q.type === 'note') ? q.question : (q.correctAnswer || q.question));
    document.getElementById('term-detail-title').textContent = titleText;
    document.getElementById('term-detail-category-badge').textContent = `${q.category} • ${q.subCategory || 'General'}`;

    renderNotesContent(document.getElementById('term-detail-text'), q.notes || "No notes available.");
    showScreen('term-detail-screen');
  }

  function loadCustomSetFromStorage() {
    customPracticeSet = readJsonArray('quizReviewerCustomPracticeSet')
      .map(sanitizeQuizQuestionItem)
      .filter(Boolean);
    updateCustomSetBadges();
  }

  function saveCustomSetToStorage() {
    try {
      localStorage.setItem('quizReviewerCustomPracticeSet', JSON.stringify(customPracticeSet));
    } catch(e) {}
    updateCustomSetBadges();
  }

  function updateCustomSetBadges() {
    const count = customPracticeSet.length;
    if (document.getElementById('home-custom-count')) document.getElementById('home-custom-count').textContent = count;
    if (document.getElementById('custom-set-count')) document.getElementById('custom-set-count').textContent = count;
  }

  function openCustomSetScreen() {
    showScreen('custom-set-screen');
    renderCustomSelectedItems();
  }

  function renderCustomSelectedItems() {
    const container = document.getElementById('custom-items-container');
    container.innerHTML = '';

    if (customPracticeSet.length === 0) {
      container.innerHTML = `<p style="text-align:center; color: var(--text-muted); padding: 30px 10px;">No items selected yet.<br>Use the Add Items control above to choose questions or notes!</p>`;
      return;
    }

    customPracticeSet.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'term-card';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'term-card-title';
      titleSpan.textContent = cleanMathText(q.question || q.correctAnswer);

      const removeBtn = document.createElement('button');
      removeBtn.className = 'custom-item-action-btn remove-btn';
      removeBtn.innerHTML = '✖';
      removeBtn.title = 'Remove item';
      removeBtn.onclick = (e) => {
        e.stopPropagation();
        removeCustomSetItem(idx);
      };

      card.append(titleSpan, removeBtn);
      container.appendChild(card);
    });
  }

  function removeCustomSetItem(index) {
    customPracticeSet.splice(index, 1);
    saveCustomSetToStorage();
    renderCustomSelectedItems();
    updateQuizBookmarkButton();
  }

  function clearCustomSet() {
    if (customPracticeSet.length === 0) return;
    document.getElementById('confirm-clear-custom-modal').classList.add('active');
  }

  function confirmClearCustomSet() {
    document.getElementById('confirm-clear-custom-modal').classList.remove('active');
    customPracticeSet = [];
    saveCustomSetToStorage();
    renderCustomSelectedItems();
    updateQuizBookmarkButton();
  }

  function openAddItemsModal() {
    const searchInput = document.getElementById('custom-answer-search');
    if (searchInput) searchInput.value = '';
    document.getElementById('add-items-modal').classList.add('active');
    renderBrowseItemsForCustomSet();
  }

  function renderBrowseItemsForCustomSet() {
    const container = document.getElementById('browse-items-list');
    container.innerHTML = '';

    if (typeof questionBank === 'undefined') return;

    const searchInput = document.getElementById('custom-answer-search');
    updateReviewerSearchClearButton('custom-answer-search');
    const searchTerm = searchInput ? searchInput.value.trim().toLowerCase() : '';
    const filtered = questionBank.filter(q => {
      if (!q || q.type === 'flashcard') return false;
      const matchCat = (selections['cs-category'] === 'all' || q.category === selections['cs-category']);
      const matchSub = (selections['cs-subcategory'] === 'all' || q.subCategory === selections['cs-subcategory']);
      const answerText = (q.type === 'note') ? (q.question || '') : (q.correctAnswer || q.question || '');
      const searchable = [answerText, q.question, q.correctAnswer, q.category, q.subCategory]
        .filter(Boolean).join(' ').toLowerCase();
      const matchSearch = !searchTerm || searchable.includes(searchTerm);
      return matchCat && matchSub && matchSearch;
    });

    if (filtered.length === 0) {
      const hasSearch = !!searchTerm;
      const entered = searchInput ? searchInput.value.trim() : '';
      renderReviewerEmptyState(
        container,
        hasSearch ? `No matches for “${entered}”` : 'No items in this selection',
        hasSearch ? 'Try a different keyword or change the category filters.' : 'Try selecting a different category or sub-category.',
        'custom-answer-search'
      );
      return;
    }

    filtered.forEach(q => {
      const targetKey = getItemCompositeKey(q);
      const isAlreadyAdded = customPracticeSet.some(item => getItemCompositeKey(item) === targetKey);
      const card = document.createElement('div');
      card.className = 'term-card';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'term-card-title';
      appendReviewerSearchHighlight(
        titleSpan,
        cleanMathText((q.type === 'note') ? q.question : (q.correctAnswer || q.question)),
        searchTerm
      );

      const addBtn = document.createElement('button');
      addBtn.className = `custom-item-action-btn ${isAlreadyAdded ? 'remove-btn' : 'add-btn'}`;
      addBtn.innerHTML = isAlreadyAdded ? '✓' : `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
      addBtn.title = isAlreadyAdded ? 'Remove from set' : 'Add to set';
      addBtn.setAttribute('aria-label', addBtn.title);
      addBtn.onclick = (e) => {
        e.stopPropagation();
        toggleItemInCustomSet(q);
        renderBrowseItemsForCustomSet();
      };

      card.append(titleSpan, addBtn);
      container.appendChild(card);
    });
  }

  function toggleItemInCustomSet(q) {
    const targetKey = getItemCompositeKey(q);
    const existingIndex = customPracticeSet.findIndex(item => getItemCompositeKey(item) === targetKey);
    if (existingIndex >= 0) {
      customPracticeSet.splice(existingIndex, 1);
    } else {
      const sanitized = sanitizeQuizQuestionItem(q);
      if (sanitized) customPracticeSet.push(sanitized);
    }
    saveCustomSetToStorage();
    renderCustomSelectedItems();
    updateQuizBookmarkButton();
  }

  function toggleCurrentItemInCustomSet() {
    const currentItem = activeQuestions[currentQuestionIndex];
    if (!currentItem) return;
    toggleItemInCustomSet(currentItem);
  }

  function updateQuizBookmarkButton() {
    const btn = document.getElementById('add-current-custom-btn');
    if (!btn) return;

    const currentItem = activeQuestions[currentQuestionIndex];
    if (!currentItem) {
      btn.style.display = 'none';
      return;
    }

    btn.style.display = examState.active ? 'none' : 'inline-flex';
    if (examState.active) return;
    const currentKey = getItemCompositeKey(currentItem);
    const isAdded = customPracticeSet.some(item => getItemCompositeKey(item) === currentKey);

    if (isAdded) {
      btn.classList.add('added');
      btn.innerHTML = '✔ Added';
    } else {
      btn.classList.remove('added');
      btn.innerHTML = `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Custom</span>`;
    }
  }

  function startCustomQuiz() {
    if (customPracticeSet.length === 0) {
      showAlert("Please select at least 1 item for your Custom Practice Set!");
      return;
    }

    stopExamTimer();
    examState.active = false;
    examState.results = [];
    lastSessionWasExam = false;
    lastSessionWasCustom = true;
    isCustomPracticeMode = true;
    isRetakeMode = false;
    isQuizInProgress = false;

    activeQuestions = customPracticeSet
      .map(sanitizeQuizQuestionItem)
      .filter(Boolean)
      .map(q => ({
        ...q,
        choices: q.choices ? [...q.choices] : []
      }));

    if (selections.order === 'random' || selections.order === 'shuffle-all') {
      activeQuestions = shuffleArrayDifferentFromOriginal(activeQuestions);
      balanceAndShuffleChoices(activeQuestions);
    }

    totalQuizCount = activeQuestions.filter(q => q.type === 'quiz').length;
    totalNoteCount = activeQuestions.filter(q => q.type === 'note').length;
    currentQuestionIndex = 0;
    score = 0; currentStreak = 0; highestStreak = 0;
    incorrectQuestions = [];
    userAnswersState = {};
    updateStreakUI();

    showScreen('quiz-screen');
    loadItem();
  }

  function startQuiz(retake = false) {
    if (!retake && examMode === 'game') {
      const dailyState = avStateToday();
      // A pending or already-claimed reward must never lock Start Review.
      // Only prevent a duplicate start while a Game Mode review is active.
      if (dailyState.status === 'in-progress') {
        showAlert('A Game Mode review is already in progress.');
        return;
      }
    }
    if (!retake && examMode === 'classic') {
      const startButton = document.getElementById('start-btn');
      if (startButton && startButton.disabled && document.getElementById('continue-wrap').style.display !== 'none') return;
    }
    stopExamTimer();
    isCustomPracticeMode = false;
    isRetakeMode = retake;
    const startingExam = !retake && (examMode === 'exam' || examMode === 'game');
    // Unlock the browser audio context from the user's Start Exam click so the
    // low-time warning beeps can play later when the countdown is running.
    if (startingExam && audioCtx && audioCtx.state === 'suspended') {
      try {
        const audioUnlock = audioCtx.resume();
        if (audioUnlock && typeof audioUnlock.catch === 'function') audioUnlock.catch(() => {});
      } catch (e) {}
    }
    if (!startingExam) lastSessionWasExam = false;
    if (!retake) lastSessionWasCustom = false;
    if (startingExam) {
      selections.order = 'random';
      if (examMode === 'game') { examTimerType = 'per-question'; examTimerChoice = '15'; }
      const activeExamTimerMode = examMode === 'game'
        ? 'per-question'
        : (examTimerType === 'session' ? 'session' : 'per-question');
      examState = { active:true, mode:activeExamTimerMode, timerId:null, startedAt:Date.now(), questionStartedAt:0, perQuestionLimit:0, sessionLimit:0, timeFreezeUntil:0, timeFreezeRemaining:null, results:[] };
    } else {
      examState.active = false;
      examState.results = [];
    }

    if (!isRetakeMode && typeof questionBank !== 'undefined') {
      activeQuestions = questionBank.filter(q => {
        if (!q || q.type === 'flashcard' || (startingExam && q.type !== 'quiz')) return false;
        const categorySelection = selections.category;
        const subcategorySelection = selections.subcategory;
        const matchCat = categorySelection === 'all' ||
          (Array.isArray(categorySelection)
            ? categorySelection.includes(q.category)
            : q.category === categorySelection);
        const matchSub = subcategorySelection === 'all' ||
          (Array.isArray(subcategorySelection)
            ? subcategorySelection.includes(q.subCategory)
            : q.subCategory === subcategorySelection);
        return matchCat && matchSub;
      }).map(sanitizeQuizQuestionItem).filter(Boolean);
    }

    if (activeQuestions.length === 0) {
      examState.active = false;
      showAlert(startingExam ? "No quiz questions found for the selected category/sub-category." : "No questions found for selected options!");
      return;
    }

    activeQuestions = activeQuestions.map(q => ({
      ...q,
      choices: q.choices ? [...q.choices] : []
    }));

    if ((selections.order === 'random' || selections.order === 'shuffle-all') && !isRetakeMode) {
      activeQuestions = shuffleArrayDifferentFromOriginal(activeQuestions);
      balanceAndShuffleChoices(activeQuestions);
    }

    totalQuizCount = activeQuestions.filter(q => q.type === 'quiz').length;
    totalNoteCount = activeQuestions.filter(q => q.type === 'note').length;
    if (!retake && examMode === 'game' && typeof window.beginGameItemSession === 'function') {
      if (!window.beginGameItemSession()) {
        examState.active = false;
        showAlert('Unable to prepare activated items. Please try again.');
        showScreen('home-screen');
        return;
      }
    }
    if (!retake && examMode === 'game' && !beginDailyGameAttempt()) {
      if (typeof window.finishGameItemSession === 'function') window.finishGameItemSession();
      examState.active = false;
      showScreen('home-screen');
      return;
    }
    if (startingExam) {
      const seconds = Number(examTimerChoice);
      if (examState.mode === 'per-question') examState.perQuestionLimit = seconds * 1000;
      else examState.sessionLimit = activeQuestions.length * seconds * 1000;
    }

    currentQuestionIndex = 0;
    score = 0; currentStreak = 0; highestStreak = 0;
    incorrectQuestions = [];
    userAnswersState = {};
    isQuizInProgress = !isRetakeMode && !startingExam;
    // Recall mode hides this counter with an inline style; clear that state
    // before starting a new quiz so the streak toggle controls visibility again.
    const streakCounter = document.getElementById('current-streak-counter');
    if (streakCounter) streakCounter.style.display = '';
    updateStreakUI();

    showScreen('quiz-screen');
    loadItem();
    if (startingExam) startExamTimerForCurrentQuestion();
  }

  function continueQuiz() {
    try {
      const saved = localStorage.getItem('quizReviewerSavedSession');
      if (saved) {
        const data = JSON.parse(saved);
        if (hasAnsweredInSavedSession(data)) {
          const sanitizedQuestions = data.activeQuestions.map(sanitizeQuizQuestionItem).filter(Boolean);
          if (!sanitizedQuestions.length) {
            clearSavedProgress();
            syncReviewEntryButtons(false);
            return;
          }
          activeQuestions = sanitizedQuestions;
          const maxIdx = Math.max(0, activeQuestions.length - 1);
          const rawIdx = Number.isInteger(data.currentQuestionIndex) ? data.currentQuestionIndex : 0;
          currentQuestionIndex = Math.min(Math.max(0, rawIdx), maxIdx);
          userAnswersState = {};
          let recomputedScore = 0;
          const recomputedIncorrect = [];
          activeQuestions.forEach((qItem, idx) => {
            const ans = data.userAnswersState[idx];
            if (ans && typeof ans === 'object' && ans.answered) {
              const isCor = Boolean(ans.isCorrect);
              userAnswersState[idx] = {
                answered: true,
                isCorrect: isCor,
                selectedChoice: ans.selectedChoice !== undefined ? ans.selectedChoice : null,
                type: 'mc'
              };
              if (qItem.type === 'quiz') {
                if (isCor) recomputedScore++;
                else recomputedIncorrect.push(qItem);
              }
            }
          });
          score = recomputedScore;
          incorrectQuestions = recomputedIncorrect;
          totalQuizCount = activeQuestions.filter(q => q.type === 'quiz').length;
          totalNoteCount = activeQuestions.filter(q => q.type === 'note').length;
          isQuizInProgress = true;
          isRetakeMode = false;
          isCustomPracticeMode = false;
          examState.active = false;
          examState.results = [];
          lastSessionWasExam = false;
          syncReviewEntryButtons(true);

          showScreen('quiz-screen');
          loadItem();
          return;
        }
      }
    } catch(e) {}

    if (isQuizInProgress && Object.values(userAnswersState || {}).some(entry => !!(entry && entry.answered))) {
      examState.active = false;
      examState.results = [];
      lastSessionWasExam = false;
      syncReviewEntryButtons(true);
      showScreen('quiz-screen');
      loadItem();
    } else {
      isQuizInProgress = false;
      clearSavedProgress();
      syncReviewEntryButtons(false);
    }
  }

  function goToHome() {
    if (examState.active) return;
    isQuizInProgress = false;
    isCustomPracticeMode = false;
    isRetakeMode = false;
    showScreen('home-screen');
    checkSavedProgress();
    updateCustomSetBadges();
  }

  function setStreakEnabled(value) {
    const streakToggle = document.getElementById('streak-setting-toggle');
    if (examMode !== 'classic' || document.getElementById('continue-wrap')?.style.display !== 'none') {
      if (streakToggle) streakToggle.checked = examMode === 'classic' && streakEnabled;
      return;
    }
    streakEnabled = !!value;
    try { localStorage.setItem('reviewStreakEnabled', String(streakEnabled)); } catch(e) {}
    updateStreakUI();
    updateStreakDashboardButton();
  }
  function loadStreakDashboardData() {
    try { const raw = localStorage.getItem(streakDashboardStorageKey); if (raw) return JSON.parse(raw); } catch(e) {}
    return { highest:0, totalRuns:0, weeks:{} };
  }
  function saveStreakDashboardData() { try { localStorage.setItem(streakDashboardStorageKey, JSON.stringify(streakDashboardData)); } catch(e) {} }
  function dateKey(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
  function mondayForDate(d) { const x=new Date(d.getFullYear(),d.getMonth(),d.getDate()); x.setDate(x.getDate()-((x.getDay()+6)%7)); return x; }
  function weekKeyForDate(d) { return dateKey(mondayForDate(d)); }
  function weekDatesFromKey(key) { const start=new Date(`${key}T00:00:00`); const arr=[]; for(let i=0;i<7;i++){const d=new Date(start);d.setDate(d.getDate()+i);arr.push(d);}return arr; }
  function dateRangeLabel(key) { const dates=weekDatesFromKey(key); const opts={month:'short',day:'numeric'}; return `${dates[0].toLocaleDateString(undefined,opts)}–${dates[6].toLocaleDateString(undefined,opts)}`; }
  function ensureCurrentWeek() { const key=weekKeyForDate(new Date()); if(!streakDashboardData.weeks[key]) streakDashboardData.weeks[key]={days:{},runs:0,highest:0}; saveStreakDashboardData(); return key; }
  function recordCompletedStreakQuiz() {
    if(!streakEnabled || examMode!=='classic' || isRetakeMode || isCustomPracticeMode || !totalQuizCount) return;
    const peak=Math.max(0,highestStreak);
    if(peak<2) return;
    const now=new Date(), key=ensureCurrentWeek(), day=dateKey(now);
    const week=streakDashboardData.weeks[key];
    week.days[day]=Math.max(Number(week.days[day]||0),peak);
    week.runs=Number(week.runs||0)+1;
    week.highest=Math.max(Number(week.highest||0),peak);
    streakDashboardData.highest=Math.max(Number(streakDashboardData.highest||0),peak);
    streakDashboardData.totalRuns=Number(streakDashboardData.totalRuns||0)+1;
    saveStreakDashboardData();
  }
  function updateStreakDashboardButton() { const b=document.getElementById('streak-dashboard-link'); if(b) b.classList.toggle('visible',!!streakEnabled && examMode==='classic'); }
  function openStreakDashboard(returnScreen='home-screen') { if(!streakEnabled || examMode!=='classic') return; streakDashboardReturnScreen=returnScreen; streakArchiveExpanded=false; closeSettingsModal(); renderStreakDashboard(); showScreen('streak-dashboard-screen'); }
  function closeStreakDashboard() { showScreen(streakDashboardReturnScreen || 'home-screen'); }
  function backToStreakDashboard() { renderStreakDashboard(); showScreen('streak-dashboard-screen'); }
  function toggleStreakArchive() { streakArchiveExpanded=!streakArchiveExpanded; renderStreakDashboard(); }
  function toggleStreakArchiveSort() { streakArchiveNewestFirst=!streakArchiveNewestFirst; try { localStorage.setItem('reviewStreakArchiveNewestFirst',String(streakArchiveNewestFirst)); } catch(e) {} renderStreakDashboard(); }
  function renderStreakDashboard() {
    if(!streakEnabled) return;
    const key=ensureCurrentWeek(), week=streakDashboardData.weeks[key];
    // Keep the best run reached in this review visible after a later incorrect answer resets the live streak.
    document.getElementById('dashboard-current-streak').textContent=Math.max(0, Number(currentStreak) || 0, Number(highestStreak) || 0);
    document.getElementById('dashboard-highest-streak').textContent=Number(streakDashboardData.highest||0);
    document.getElementById('dashboard-total-streaks').textContent=Number(streakDashboardData.totalRuns||0);
    document.getElementById('dashboard-week-range').textContent=dateRangeLabel(key);
    const dates=weekDatesFromKey(key), labels=['M','T','W','T','F','S','S'];
    document.getElementById('dashboard-week-grid').innerHTML=dates.map((d,i)=>{const val=Number(week.days[dateKey(d)]||0);return `<div class="streak-week-day"><div class="streak-week-day-label">${labels[i]}</div><div class="streak-week-day-value ${val===0?'empty':''}">${val||'—'}</div></div>`;}).join('');
    const list=document.getElementById('streak-archive-list'); list.classList.toggle('open',streakArchiveExpanded);
    document.getElementById('streak-archive-chevron').innerHTML=streakArchiveExpanded?'<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>':'<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
    const sortButton=document.getElementById('streak-archive-sort'); if(sortButton){sortButton.style.display=streakArchiveExpanded?'inline-flex':'none';sortButton.setAttribute('aria-label',streakArchiveNewestFirst?'Sort oldest first':'Sort newest first');sortButton.title=streakArchiveNewestFirst?'Oldest to newest':'Newest to oldest';}
    if(streakArchiveExpanded){const keys=Object.keys(streakDashboardData.weeks).filter(k=>k!==key).sort((a,b)=>a.localeCompare(b));const ordered=streakArchiveNewestFirst?keys.slice().reverse():keys;list.innerHTML=ordered.map(k=>`<button class="streak-archive-week" onclick="openStreakArchiveWeek('${k}')"><span><strong>${ordinalWeekLabel(keys.indexOf(k)+1)}</strong><small>${dateRangeLabel(k)}</small></span><svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button>`).join('')||'<div style="color:var(--text-muted);font-size:.82rem;padding:8px 0;">No archived weeks yet.</div>'; }
    else list.innerHTML='';
  }
  function ordinalWeekLabel(n) { return `Week-${n}`; }
  function openStreakArchiveWeek(key) { const week=streakDashboardData.weeks[key]||{days:{}}; document.getElementById('streak-archive-detail-title').textContent=archiveLabelForKey(key);document.getElementById('streak-archive-detail-range').textContent=dateRangeLabel(key);const dates=weekDatesFromKey(key),labels=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];document.getElementById('streak-archive-detail-grid').innerHTML=dates.map((d,i)=>{const v=Number(week.days[dateKey(d)]||0);return `<div class="streak-dashboard-stat"><span>${labels[i]}</span><strong style="margin-top:6px;">${v||'—'}</strong><span>Highest Streak</span></div>`;}).join('');showScreen('streak-archive-detail-screen'); }
  function archiveLabelForKey(key) { const keys=Object.keys(streakDashboardData.weeks).filter(k=>k!==weekKeyForDate(new Date())).sort((a,b)=>a.localeCompare(b));const idx=keys.indexOf(key);return idx>=0?ordinalWeekLabel(idx+1):'Archived Week'; }

  function updateStreakUI(pop=false) {
    const counter = document.getElementById('current-streak-counter');
    const num = document.getElementById('current-streak-number');
    if (!counter || !num) return;
    const active = streakEnabled && examMode === 'classic' && !examState.active && !isRetakeMode && !isCustomPracticeMode;
    if (active && currentStreak >= 2) {
      counter.classList.add('visible'); num.textContent = currentStreak;
      if (pop && currentStreak >= 3) { num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop'); }
    } else counter.classList.remove('visible');
  }

  function canToggleCurrentQuestionCategories() {
    return examMode === 'classic' && !examState.active && !isRetakeMode && !isCustomPracticeMode;
  }

  function syncCurrentQuestionCategoryVisibility() {
    const tracker = document.getElementById('question-tracker');
    const badge = document.getElementById('category-badge');
    if (!tracker || !badge || !badge.parentElement) return;

    const canToggle = canToggleCurrentQuestionCategories();
    const examModeSelected = examMode === 'exam' || examMode === 'game';

    // Exam and Game Modes must not show category details at all, including their review screens.
    badge.parentElement.style.display = examModeSelected ? 'none' : '';
    badge.style.display = (examModeSelected || canToggle) ? 'none' : '';

    tracker.classList.toggle('category-toggle-enabled', canToggle);
    if (canToggle) {
      tracker.setAttribute('role', 'button');
      tracker.setAttribute('tabindex', '0');
      tracker.setAttribute('aria-controls', 'category-badge');
      tracker.setAttribute('aria-expanded', 'false');
      tracker.setAttribute('aria-label', 'Show Category and Sub-Category');
    } else {
      tracker.setAttribute('role', 'status');
      tracker.removeAttribute('tabindex');
      tracker.removeAttribute('aria-controls');
      tracker.removeAttribute('aria-expanded');
      tracker.removeAttribute('aria-label');
    }
  }

  function toggleCurrentQuestionCategories() {
    const tracker = document.getElementById('question-tracker');
    const badge = document.getElementById('category-badge');
    if (!tracker || !badge || !tracker.classList.contains('category-toggle-enabled') || !canToggleCurrentQuestionCategories()) return;

    const showDetails = badge.style.display === 'none';
    badge.style.display = showDetails ? 'inline-block' : 'none';
    tracker.setAttribute('aria-expanded', String(showDetails));
    tracker.setAttribute('aria-label', showDetails ? 'Hide Category and Sub-Category' : 'Show Category and Sub-Category');
  }

  // The existing question counter is the only control for showing/hiding category details.
  const questionCategoryTracker = document.getElementById('question-tracker');
  if (questionCategoryTracker && !questionCategoryTracker.dataset.categoryToggleBound) {
    questionCategoryTracker.dataset.categoryToggleBound = 'true';
    questionCategoryTracker.addEventListener('click', toggleCurrentQuestionCategories);
    questionCategoryTracker.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleCurrentQuestionCategories();
      }
    });
  }

  function loadItem() {
    if (typeof window.refreshGameActivatedItemsIndicator === 'function') window.refreshGameActivatedItemsIndicator();
    const currentItem = activeQuestions[currentQuestionIndex];

    document.getElementById('feedback-message').textContent = '';
    document.getElementById('feedback-message').className = 'feedback-msg';
    document.getElementById('answer-explanation').classList.remove('visible');
    document.getElementById('answer-explanation-text').textContent = '';

    if (currentItem.type === 'note') {
      let currentNoteNum = 0;
      for (let i = 0; i <= currentQuestionIndex; i++) {
        if (activeQuestions[i].type === 'note') currentNoteNum++;
      }
      document.getElementById('question-tracker').textContent = `Note ${currentNoteNum}/${totalNoteCount}`;
    } else {
      let currentQuizNum = 0;
      for (let i = 0; i <= currentQuestionIndex; i++) {
        if (activeQuestions[i].type === 'quiz') currentQuizNum++;
      }
      document.getElementById('question-tracker').textContent = `Quiz ${currentQuizNum}/${totalQuizCount}`;
    }

    document.getElementById('category-badge').textContent = `${currentItem.category} • ${currentItem.subCategory || 'General'}`;
    syncCurrentQuestionCategoryVisibility();

    const qTextContainer = document.getElementById('question-text');
    const cleanedQText = cleanMathText(currentItem.question);

    const hasRichHtml = /<(table|thead|tbody|tr|th|td|ul|ol|li|p|h[1-6]|strong|b|em|i|br)\b/i.test(cleanedQText);
    if (hasRichHtml) {
      qTextContainer.innerHTML = sanitizeHtmlFragment(cleanedQText);
    } else {
      qTextContainer.textContent = cleanedQText;
    }

    const progressPercent = ((currentQuestionIndex) / activeQuestions.length) * 100;
    document.getElementById('progress-bar').style.width = `${progressPercent}%`;
    document.getElementById('progress-bar').setAttribute('aria-valuenow', String(Math.round(progressPercent)));

    if (examState.active) {
      if (examState.mode === 'session') examState.questionStartedAt = Date.now();
      document.getElementById('session-title').textContent = examState.mode === 'session' ? 'Session Exam' : 'Timed Exam';
      document.getElementById('prev-btn').style.display = 'none';
      document.getElementById('view-notes-btn').style.display = 'none';
      document.getElementById('add-current-custom-btn').style.display = 'none';
      document.querySelector('#quiz-screen .home-btn').style.display = 'none';
      document.getElementById('exam-timer-panel').style.display = 'flex';
      document.getElementById('exam-timer-caption').textContent = examState.mode === 'session' ? 'SESSION TIME REMAINING' : 'QUESTION TIME REMAINING';
      document.getElementById('next-btn').style.display = 'none';
      if (examState.mode === 'session') updateExamTimerDisplay(Math.max(0, examState.sessionLimit - (Date.now() - examState.startedAt)));
    } else {
      document.getElementById('exam-timer-panel').style.display = 'none';
      document.getElementById('add-current-custom-btn').style.display = '';
      document.querySelector('#quiz-screen .home-btn').style.display = '';
    }

    if (currentItem.type === 'note') {
      document.getElementById('session-title').textContent = isCustomPracticeMode ? 'Custom Practice (Notes)' : (isRetakeMode ? 'Retake: Review & Notes' : 'Review & Notes');
      document.getElementById('mode-selector-box').style.display = 'none';
      document.getElementById('options-container').style.display = 'none';
      document.getElementById('view-notes-btn').style.display = 'none';

      const notesBox = document.getElementById('notes-only-container');
      const notesText = document.getElementById('notes-only-text');
      notesBox.style.display = 'block';
      renderNotesContent(notesText, currentItem.notes || "No notes available.");

      document.getElementById('prev-btn').style.display = (currentQuestionIndex > 0) ? 'inline-block' : 'none';
      document.getElementById('next-btn').style.display = 'inline-block';
    } else {
      document.getElementById('session-title').textContent = isCustomPracticeMode ? 'Custom Practice Session' : (isRetakeMode ? 'Retake Incorrect Questions' : 'Review Session');
      document.getElementById('mode-selector-box').style.display = 'none';
      document.getElementById('notes-only-container').style.display = 'none';

      renderChoices(currentItem);
      setAnswerType('mc');

      document.getElementById('prev-btn').style.display = examState.active ? 'none' : ((currentQuestionIndex > 0) ? 'inline-block' : 'none');

      if (examState.active) {
        document.getElementById('feedback-message').textContent = '';
        document.getElementById('next-btn').style.display = 'none';
      } else if (userAnswersState[currentQuestionIndex]) {
        const savedState = userAnswersState[currentQuestionIndex];
        if (savedState.answered) {
          applySavedState(savedState);
        } else if (savedState.switchedToMc) {
          setAnswerType('mc');
        }
      } else {
        document.getElementById('view-notes-btn').style.display = 'none';
        document.getElementById('next-btn').style.display = 'none';
      }
    }

    typesetMathElements([qTextContainer]);

    updateStreakUI();
    updateQuizBookmarkButton();
  }

  function setAnswerType(type) {
    currentAnswerType = 'mc';
    document.getElementById('options-container').style.display = 'flex';
  }

  function renderChoices(currentItem) {
    const container = document.getElementById('options-container');
    container.innerHTML = '';
    if (!currentItem.choices) return;

    currentItem.choices.forEach(choice => {
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      const cleanedChoice = cleanMathText(choice);
      btn.textContent = cleanedChoice;
      btn.onclick = () => checkAnswer(choice, btn);
      container.appendChild(btn);
    });

    typesetMathElements([container]);
  }

  function checkAnswer(selectedChoice, element) {
    if (userAnswersState[currentQuestionIndex]?.answered) return;

    const currentItem = activeQuestions[currentQuestionIndex];
    if (examState.active) {
      const isCorrectExam = cleanMathText(selectedChoice).trim().toLowerCase() === cleanMathText(currentItem.correctAnswer || '').trim().toLowerCase();
      const spent = Math.max(0, Date.now() - examState.questionStartedAt);
      examState.results[currentQuestionIndex] = { item:currentItem, selectedChoice, isCorrect:isCorrectExam, unanswered:false, timeSpent:spent };
      userAnswersState[currentQuestionIndex] = { answered:true, isCorrect:isCorrectExam, selectedChoice, type:'mc' };
      if (isCorrectExam) score++;
      else incorrectQuestions.push(currentItem);
      document.querySelectorAll('.option-btn').forEach(btn => btn.disabled = true);
      if (examState.mode === 'per-question') stopCurrentQuestionCountdown();
      if (examAdvanceTimeout) clearTimeout(examAdvanceTimeout);
      examAdvanceTimeout = setTimeout(() => {
        examAdvanceTimeout = null;
        if (!examState.active) return;
        currentQuestionIndex++;
        if (currentQuestionIndex < activeQuestions.length) {
          loadItem();
          if (examState.mode === 'per-question') startExamTimerForCurrentQuestion();
        } else {
          finishExam(false);
        }
      }, 180);
      return;
    }
    const normalizedSelected = cleanMathText(selectedChoice || '').trim().toLowerCase();
    const normalizedCorrect = cleanMathText(currentItem.correctAnswer || '').trim().toLowerCase();
    const isCorrect = normalizedCorrect !== '' && (normalizedSelected === normalizedCorrect);
    if (isCorrect) {
      score++;
      if (streakEnabled && examMode === 'classic' && !isRetakeMode && !isCustomPracticeMode) { currentStreak++; highestStreak = Math.max(highestStreak, currentStreak); }
      showFeedback(true, isCustomPracticeMode ? '(Custom Set Practice)' : (isRetakeMode ? '(Retake Mode)' : 'Correct!'));
      playSound('correct');
    } else {
      if (streakEnabled && examMode === 'classic' && !isRetakeMode && !isCustomPracticeMode) currentStreak = 0;
      const displayCorrect = currentItem.correctAnswer ? cleanMathText(currentItem.correctAnswer) : 'Not specified';
      showFeedback(false, isCustomPracticeMode || isRetakeMode
        ? `Incorrect! Correct answer: ${displayCorrect}`
        : 'Incorrect!');
      const currentKey = getItemCompositeKey(currentItem);
      const alreadyRecorded = incorrectQuestions.some(q => q === currentItem || getItemCompositeKey(q) === currentKey);
      if (!alreadyRecorded) incorrectQuestions.push(currentItem);
      if (element) element.classList.add('incorrect');
      playSound('incorrect');
    }

    userAnswersState[currentQuestionIndex] = {
      answered: true,
      isCorrect: isCorrect,
      selectedChoice: selectedChoice,
      type: 'mc'
    };

    lockInputs(currentItem);
    updateStreakUI(isCorrect);
    enablePostAnswerActions();
    saveProgressToStorage();
  }

  function lockInputs(currentItem) {
    const buttons = document.querySelectorAll('.option-btn');
    const normalizedCorrect = cleanMathText(currentItem.correctAnswer || '').trim().toLowerCase();
    buttons.forEach(btn => {
      btn.disabled = true;
      if (cleanMathText(btn.textContent).trim().toLowerCase() === normalizedCorrect) {
        btn.classList.add('correct');
      }
    });
  }

  function applySavedState(state) {
    const currentItem = activeQuestions[currentQuestionIndex];
    lockInputs(currentItem);

    if (state.selectedChoice) {
      const savedChoiceNorm = cleanMathText(state.selectedChoice).trim().toLowerCase();
      const buttons = document.querySelectorAll('.option-btn');
      buttons.forEach(btn => {
        if (cleanMathText(btn.textContent).trim().toLowerCase() === savedChoiceNorm && !state.isCorrect) {
          btn.classList.add('incorrect');
        }
      });
    }

    if (state.isCorrect) {
      showFeedback(true, 'Correct!');
    } else {
      showFeedback(false, `Correct answer: ${cleanMathText(currentItem.correctAnswer)}`);
    }

    enablePostAnswerActions();
  }

  function enablePostAnswerActions() {
    const currentItem = activeQuestions[currentQuestionIndex];
    if (currentItem.notes) {
      document.getElementById('view-notes-btn').style.display = 'inline-block';
    }
    document.getElementById('next-btn').style.display = 'inline-block';
  }

  function renderNotesContent(container, notes) {
    let value = cleanMathText(notes);

    const hasRichHtml = /<(table|thead|tbody|tr|th|td|ul|ol|li|p|h[1-6]|strong|b|em|i|br)\b/i.test(value);

    if (hasRichHtml) {
      container.style.whiteSpace = 'normal';
      container.innerHTML = sanitizeHtmlFragment(value.trim());
    } else {
      container.textContent = value;
      container.style.whiteSpace = 'pre-wrap';
    }

    typesetMathElements([container]);
  }

  function openNotesModal() {
    const currentItem = activeQuestions[currentQuestionIndex];
    renderNotesContent(document.getElementById('modal-notes-text'), currentItem.notes || "No notes available.");
    document.getElementById('notes-modal').classList.add('active');
  }

  function closeNotesModal() {
    document.getElementById('notes-modal').classList.remove('active');
  }

  function showFeedback(isCorrect, extraText = '') {
    const feedbackEl = document.getElementById('feedback-message');
    const explanation = document.getElementById('answer-explanation');
    const explanationText = document.getElementById('answer-explanation-text');

    explanation.classList.remove('visible');
    explanationText.textContent = '';

    if (isCorrect) {
      feedbackEl.textContent = `${extraText}`;
      feedbackEl.className = 'feedback-msg correct';
    } else {
      feedbackEl.textContent = `${extraText}`;
      feedbackEl.className = 'feedback-msg incorrect';
    }
  }

  function prevQuestion() {
    if (examState.active) return;
    if (currentQuestionIndex > 0) {
      currentQuestionIndex--;
      saveProgressToStorage();
      loadItem();
    }
  }

  function nextQuestion() {
    if (examState.active) {
      if (examState.mode === 'per-question') {
        if (!userAnswersState[currentQuestionIndex]?.answered) return;
        stopCurrentQuestionCountdown();
      } else if (!examState.results[currentQuestionIndex]) {
        examState.results[currentQuestionIndex] = { item:activeQuestions[currentQuestionIndex], selectedChoice:null, isCorrect:false, unanswered:true, timeSpent:Math.max(0,Date.now() - (examState.questionStartedAt || examState.startedAt)) };
      }
      // Time Freeze is scoped to the question where it was used; clear it before advancing.
      if (examMode === 'game') { examState.timeFreezeUntil = 0; examState.timeFreezeRemaining = null; examState.timeFreezeItem = null; }
      currentQuestionIndex++;
      if (currentQuestionIndex < activeQuestions.length) {
        loadItem();
        if (examState.mode === 'per-question') startExamTimerForCurrentQuestion();
      } else {
        finishExam(false);
      }
      return;
    }
    currentQuestionIndex++;
    if (currentQuestionIndex < activeQuestions.length) {
      saveProgressToStorage();
      loadItem();
    } else {
      const wasStandardClassic = isQuizInProgress && !isRetakeMode && !isCustomPracticeMode && !lastSessionWasCustom;
      isQuizInProgress = false;
      if (wasStandardClassic) clearSavedProgress();
      checkSavedProgress();

      if (totalQuizCount === 0) {
        document.getElementById('notes-completed-modal').classList.add('active');
      } else {
        finishQuiz();
      }
    }
  }

  function stopExamTimer() {
    if (examState.timerId) clearInterval(examState.timerId);
    examState.timerId = null;
  }

  function stopCurrentQuestionCountdown() {
    if (examState.mode === 'per-question' && examState.timerId) {
      clearInterval(examState.timerId);
      examState.timerId = null;
    }
  }

  function updateExamTimerDisplay(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    const display = document.getElementById('exam-timer-display');
    const panel = document.getElementById('exam-timer-panel');
    if (!display || !panel) return;
    display.textContent = `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;

    const isSession = examState.mode === 'session';
    const warningThreshold = isSession ? 10 : 5;
    panel.classList.toggle('is-low', seconds <= warningThreshold);
    if (seconds <= warningThreshold && seconds >= 0 && seconds !== lastExamAlertSecond) {
      lastExamAlertSecond = seconds;
      if (navigator.vibrate) {
        try { navigator.vibrate(180); } catch(e) {}
      }
      if ((isSession && seconds <= 5) || (!isSession && examState.mode === 'per-question')) {
        playSound('timer');
      }
    }
    if (seconds > warningThreshold) lastExamAlertSecond = null;
  }

  function startExamTimerForCurrentQuestion() {
    if (!examState.active) return;
    if (examState.mode === 'session') {
      if (!examState.timerId) {
        examState.timerId = setInterval(() => {
          const remaining = examState.sessionLimit - (Date.now() - examState.startedAt);
          updateExamTimerDisplay(remaining);
          if (remaining <= 0) finishExam(true);
        }, 150);
      }
      return;
    }
    const now = Date.now();
    if (examMode === 'game' && examState.timeFreezeUntil > now) {
      examState.questionStartedAt = examState.timeFreezeUntil;
      examState.timeFreezeRemaining = examState.perQuestionLimit;
    } else {
      examState.timeFreezeUntil = 0;
      examState.timeFreezeRemaining = null;
      examState.questionStartedAt = now;
    }
    lastExamAlertSecond = null;
    updateExamTimerDisplay(examState.perQuestionLimit);
    stopCurrentQuestionCountdown();
    examState.timerId = setInterval(() => {
      const now = Date.now();
      if (examMode === 'game' && examState.timeFreezeUntil && now < examState.timeFreezeUntil) {
        const countdown = document.querySelector('#game-session-items .game-session-item-freeze-countdown');
        if (countdown) countdown.textContent = `${Math.ceil((examState.timeFreezeUntil - now) / 1000)}s`;
        updateExamTimerDisplay(examState.timeFreezeRemaining == null ? examState.perQuestionLimit : examState.timeFreezeRemaining);
        return;
      }
      if (examMode === 'game' && examState.timeFreezeUntil && now >= examState.timeFreezeUntil) {
        examState.timeFreezeUntil = 0;
        examState.timeFreezeRemaining = null;
        examState.timeFreezeItem = null;
        if (typeof window.refreshGameActivatedItemsIndicator === 'function') window.refreshGameActivatedItemsIndicator();
      }
      const remaining = examState.perQuestionLimit - (now - examState.questionStartedAt);
      updateExamTimerDisplay(remaining);
      if (remaining <= 0) {
        stopCurrentQuestionCountdown();
        if (!userAnswersState[currentQuestionIndex]?.answered) {
          examState.results[currentQuestionIndex] = { item:activeQuestions[currentQuestionIndex], selectedChoice:null, isCorrect:false, unanswered:true, timedOut:true, timeSpent:examState.perQuestionLimit };
          userAnswersState[currentQuestionIndex] = { answered:true, isCorrect:false, selectedChoice:null, unanswered:true, timedOut:true };
          incorrectQuestions.push(activeQuestions[currentQuestionIndex]);
          nextQuestion();
        }
      }
    }, 100);
  }

  function finishExam(timedOut) {
    if (!examState.active) return;
    if (examState.mode === 'session') {
      for (let i = 0; i < activeQuestions.length; i++) {
        if (!examState.results[i]) {
          const spent = timedOut && i === currentQuestionIndex
            ? Math.max(0, Date.now() - (examState.questionStartedAt || examState.startedAt))
            : 0;
          examState.results[i] = { item:activeQuestions[i], selectedChoice:null, isCorrect:false, unanswered:true, timedOut:!!timedOut, timeSpent:spent };
        }
      }
    }
    stopExamTimer();
    const elapsed = Math.max(0, Date.now() - examState.startedAt);
    const results = activeQuestions.map((item, i) => examState.results[i] || ({ item, selectedChoice:null, isCorrect:false, unanswered:true, timeSpent:0 }));
    const correct = results.filter(r => r.isCorrect).length;
    const unanswered = results.filter(r => r.unanswered).length;
    const incorrect = results.length - correct - unanswered;
    const totalTimeSpent = results.reduce((sum, r) => sum + (r.timeSpent || 0), 0);
    const average = results.length ? totalTimeSpent / results.length : 0;
    examState.results = results;
    examState.active = false;
    if (examMode === 'game' && typeof window.finishGameItemSession === 'function') {
      window.finishGameItemSession();
    }
    if (typeof window.refreshGameActivatedItemsIndicator === 'function') window.refreshGameActivatedItemsIndicator();
    lastSessionWasExam = true;
    isQuizInProgress = false;
    document.getElementById('continue-wrap').style.display = 'none';
    setStreakToggleLocked(examMode !== 'classic' || document.getElementById('continue-wrap')?.style.display !== 'none', 'Streak is available in Classic mode only.');
    const streakToggle = document.getElementById('streak-setting-toggle'); if (streakToggle) streakToggle.checked = examMode === 'classic' && streakEnabled;
    document.getElementById('start-btn').textContent = 'Start Review';
    document.getElementById('progress-bar').style.width = '100%';
    document.getElementById('progress-bar').setAttribute('aria-valuenow','100');
    showScreen('result-screen');
    const percentage = results.length ? Math.round(correct / results.length * 100) : 0;
    if (examMode === 'game') completeDailyGameAttempt(percentage, correct, results.length);
    document.getElementById('score-display').textContent = `${correct} / ${results.length}`;
    document.getElementById('percentage-display').textContent = `Exam Score: ${percentage}%`;
    document.getElementById('result-correct').textContent = correct;
    document.getElementById('result-wrong').textContent = incorrect;
    document.getElementById('result-total').textContent = results.length;
    document.getElementById('highest-streak-card').style.display = 'none';
    const resultStats = document.querySelector('#result-screen .review-stats');
    resultStats.classList.remove('classic-stats', 'classic-stats-no-streak');
    document.getElementById('result-unanswered').textContent = unanswered;
    document.getElementById('result-unanswered-card').style.display = 'block';
    resultStats.classList.add('exam-stats');
    // Responsive column count is handled by CSS breakpoints, not an inline 4-column override.
    const extra = document.getElementById('exam-result-extra');
    const fmt = ms => { const sec=Math.round(ms/1000); return `${Math.floor(sec/60)}m ${sec%60}s`; };
    extra.style.display = 'block';
    extra.innerHTML = examState.mode === 'per-question'
      ? `Average time per question: <strong>${(average/1000).toFixed(1)} seconds</strong>`
      : `Total exam time: <strong>${fmt(Math.min(elapsed, examState.sessionLimit || elapsed))}</strong>`;
    document.getElementById('exam-review-btn').textContent = 'Try Again';
    document.getElementById('exam-review-btn').style.display = examMode === 'game' ? 'none' : 'flex';
    document.getElementById('retake-wrong-btn').style.display = 'none';
    document.getElementById('quiz-screen').querySelector('.home-btn').style.display = '';
  }

  let examReviewFilter = 'all';
  function openExamReviewFiltered(kind='all') {
    if (!Array.isArray(examState.results) || !examState.results.length) return;
    examReviewFilter = kind;
    const list = document.getElementById('exam-review-list');
    const detail = document.getElementById('exam-review-detail');
    const retryButton = document.getElementById('exam-review-retry-btn');
    list.replaceChildren();
    detail.style.display = 'none';
    list.style.display = 'grid';
    document.getElementById('exam-review-back').style.display = 'none';
    document.getElementById('exam-review-custom-btn').style.display = 'none';
    document.getElementById('exam-review-title').textContent = kind === 'correct' ? 'Correct' : kind === 'incorrect' ? 'Incorrect' : kind === 'unanswered' ? 'Unanswered' : 'Questions';

    const indices = examState.results.map((r, i) => ({ r, i })).filter(({ r }) =>
      kind === 'all' || kind === 'questions' ||
      (kind === 'correct' && !r.unanswered && r.isCorrect) ||
      (kind === 'incorrect' && !r.unanswered && !r.isCorrect) ||
      (kind === 'unanswered' && r.unanswered)
    );
    indices.forEach(({ r, i }) => {
      const btn = document.createElement('button');
      const status = r.unanswered ? 'unanswered' : r.isCorrect ? 'correct' : 'incorrect';
      btn.type = 'button';
      btn.className = `exam-review-item ${status}`;
      const secs = ((r.timeSpent || 0) / 1000).toFixed(1);
      btn.textContent = `${i + 1}. ${cleanMathText(r.item.question).replace(/<[^>]*>/g, ' ').slice(0, 110)} — ${r.unanswered ? 'Unanswered' : r.isCorrect ? 'Correct' : 'Incorrect'} · ${secs}s`;
      btn.onclick = () => showExamReviewDetail(i);
      list.appendChild(btn);
    });
    if (!indices.length) {
      const empty = document.createElement('p');
      empty.style.cssText = 'text-align:center;color:var(--text-muted);padding:22px;';
      empty.textContent = 'No questions in this category.';
      list.appendChild(empty);
    }
    retryButton.style.display = examMode !== 'game' && kind === 'incorrect' && indices.length ? 'block' : 'none';
    document.getElementById('exam-review-modal').classList.add('active');
  }

  function retryExamSubset(kind='all') {
    if (!lastSessionWasExam || !examState.results?.length) return;
    const source=examState.results;
    const picked=kind==='incorrect' ? source.filter(r=>!r.unanswered&&!r.isCorrect) : kind==='correct' ? source.filter(r=>!r.unanswered&&r.isCorrect) : kind==='unanswered' ? source.filter(r=>r.unanswered) : source;
    if(!picked.length) { document.getElementById('exam-review-modal').classList.remove('active'); showAlert('No questions in this category.'); return; }

    // Shuffle the selected questions for every retry, including the main Try Again
    // and the Incorrect-only retry. Preserve the question/result data itself.
    const shuffledPicked = shuffleArrayDifferentFromOriginal(picked);
    const retryItems=shuffledPicked.map(r=>({...r.item,choices:r.item.choices?[...r.item.choices]:[]}));
    balanceAndShuffleChoices(retryItems);
    document.getElementById('exam-review-modal').classList.remove('active');
    stopExamTimer(); if(examAdvanceTimeout){clearTimeout(examAdvanceTimeout);examAdvanceTimeout=null;}
    activeQuestions=retryItems; totalQuizCount=activeQuestions.filter(q=>q.type==='quiz').length; totalNoteCount=0;
    score=0;currentStreak=0;highestStreak=0;incorrectQuestions=[];userAnswersState={};isQuizInProgress=false;isRetakeMode=false;isCustomPracticeMode=false;lastSessionWasExam=true;
    examState={active:true,mode:examState.mode,timerId:null,startedAt:0,questionStartedAt:0,perQuestionLimit:examState.perQuestionLimit,sessionLimit:0,timeFreezeUntil:0,timeFreezeRemaining:null,results:[]};
    if(examState.mode==='session') examState.sessionLimit=activeQuestions.length*Math.max(1,Number(examTimerChoice))*1000;
    currentQuestionIndex=0;
    runExamRetryCountdown();
  }

  function runExamRetryCountdown() {
    let overlay=document.getElementById('exam-retry-countdown');
    if(!overlay){overlay=document.createElement('div');overlay.id='exam-retry-countdown';overlay.style.cssText='position:fixed;inset:0;z-index:99999;background:var(--bg,#fff);color:var(--navy);display:flex;align-items:center;justify-content:center;font-size:min(30vw,120px);font-weight:800;';document.body.appendChild(overlay);}
    const sequence=['1','2','3','GO!']; let ix=0;
    const show=()=>{overlay.textContent=sequence[ix];playSound(ix===3?'correct':'timer');if(ix===3){setTimeout(()=>{overlay.remove();examState.startedAt=Date.now();examState.results=[];showScreen('quiz-screen');loadItem();startExamTimerForCurrentQuestion();},550);return;}ix++;setTimeout(show,750);}; show();
  }

  function openExamReview() {
    const list = document.getElementById('exam-review-list');
    const detail = document.getElementById('exam-review-detail');
    list.innerHTML = '';
    detail.style.display = 'none';
    list.style.display = 'grid';
    document.getElementById('exam-review-back').style.display = 'none';
    document.getElementById('exam-review-custom-btn').style.display = 'none';
    document.getElementById('exam-review-retry-btn').style.display = 'none';
    document.getElementById('exam-review-title').textContent = examTimerType === 'session' ? 'Review List' : 'Time per Question';
    examState.results.forEach((r, i) => {
      const btn = document.createElement('button');
      const status = r.unanswered ? 'unanswered' : (r.isCorrect ? 'correct' : 'incorrect');
      btn.className = `exam-review-item ${status}`;
      const secs = ((r.timeSpent || 0) / 1000).toFixed(1);
      btn.textContent = `${i+1}. ${cleanMathText(r.item.question).replace(/<[^>]*>/g,' ').slice(0,110)} — ${r.unanswered ? 'Unanswered' : (r.isCorrect ? 'Correct' : 'Incorrect')} · ${secs}s`;
      btn.onclick = () => showExamReviewDetail(i);
      list.appendChild(btn);
    });
    document.getElementById('exam-review-custom-btn').style.display = 'none';
    document.getElementById('exam-review-modal').classList.add('active');
  }

  function showExamReviewDetail(index) {
    const r = examState.results[index];
    const list = document.getElementById('exam-review-list');
    const detail = document.getElementById('exam-review-detail');
    const status = r.unanswered ? 'unanswered' : (r.isCorrect ? 'correct' : 'incorrect');
    list.style.display = 'none';
    detail.style.display = 'block';
    document.getElementById('exam-review-retry-btn').style.display = 'none';
    document.getElementById('exam-review-back').style.display = 'block';
    const customButton = document.getElementById('exam-review-custom-btn');
    customButton.style.display = 'inline-flex';
    customButton.dataset.questionIndex = String(index);
    const targetKey = getItemCompositeKey(r.item);
    const alreadyInCustom = customPracticeSet.some(item => getItemCompositeKey(item) === targetKey);
    customButton.classList.toggle('added', alreadyInCustom);
    customButton.innerHTML = alreadyInCustom
      ? '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 9.5 17 19 7.5"/></svg><span>Added</span>'
      : '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Custom</span>';
    customButton.setAttribute('aria-label', alreadyInCustom ? 'Remove from Custom Practice Set' : 'Add to Custom Practice Set');
    customButton.title = alreadyInCustom ? 'Remove from Custom Practice Set' : 'Add to Custom Practice Set';
    const timeText = `${((r.timeSpent || 0)/1000).toFixed(1)} seconds`;
    const yourAnswerLine = (!r.unanswered) ? `<br><strong>Your answer:</strong> ${cleanMathText(r.selectedChoice || '—')}` : '';
    const correctAnswerLine = (!r.isCorrect) ? `<br><strong>Correct answer:</strong> ${cleanMathText(r.item.correctAnswer || '—')}` : '';
    detail.innerHTML = `<div style="font-weight:800;color:var(--navy);margin-bottom:10px;">Question ${index+1}</div><div>${sanitizeHtmlFragment(cleanMathText(r.item.question || ''))}</div><div class="review-answer ${status}"><strong>Status:</strong> ${r.unanswered ? 'Unanswered' : (r.isCorrect ? 'Correct' : 'Incorrect')}${yourAnswerLine}${correctAnswerLine}<br><strong>Time spent:</strong> ${timeText}</div>`;
    typesetMathElements([detail]);
  }

  function toggleExamReviewItemInCustomSet() {
    const customButton = document.getElementById('exam-review-custom-btn');
    const index = Number(customButton.dataset.questionIndex);
    const result = examState.results[index];
    if (!result || !result.item) return;
    toggleItemInCustomSet(result.item);
    showExamReviewDetail(index);
  }

  function backToExamReviewList() {
    document.getElementById('exam-review-detail').style.display = 'none';
    document.getElementById('exam-review-list').style.display = 'grid';
    document.getElementById('exam-review-retry-btn').style.display = examMode !== 'game' && examReviewFilter === 'incorrect' && examState.results.some(r => !r.unanswered && !r.isCorrect) ? 'block' : 'none';
    document.getElementById('exam-review-back').style.display = 'none';
    document.getElementById('exam-review-custom-btn').style.display = 'none';
  }

  function openClassicResultList(kind) {
    if (lastSessionWasExam && examState.results && examState.results.length) {
      openExamReviewFiltered(kind);
      return;
    }
    const quizItems = activeQuestions.filter(item => item && item.type === 'quiz');
    const entries = quizItems.map((item) => {
      const originalIndex = activeQuestions.indexOf(item);
      const answer = userAnswersState[originalIndex] || {};
      const status = !answer.answered ? 'Unanswered' : (answer.isCorrect ? 'Correct' : 'Incorrect');
      return { item, answer, originalIndex, status };
    });
    let filtered = entries;
    if (kind === 'correct') filtered = entries.filter(entry => entry.answer.answered && entry.answer.isCorrect);
    else if (kind === 'incorrect') filtered = entries.filter(entry => entry.answer.answered && !entry.answer.isCorrect);

    const title = kind === 'correct' ? 'Correct Questions' : (kind === 'incorrect' ? 'Incorrect Questions' : 'All Questions');
    const container = document.getElementById('classic-result-list-container');
    document.getElementById('classic-result-list-title').textContent = title;
    document.getElementById('classic-result-list-count').textContent = `${filtered.length} ${filtered.length === 1 ? 'question' : 'questions'}`;
    container.innerHTML = '';
    if (!filtered.length) {
      container.innerHTML = '<p style="text-align:center;color:var(--text-muted);padding:22px;">No questions in this category.</p>';
    } else {
      filtered.forEach((entry, index) => {
        const card = document.createElement('article');
        card.className = 'classic-result-question-card';
        const heading = document.createElement('div');
        heading.style.cssText = 'font-weight:800;color:var(--navy);margin-bottom:8px;';
        heading.textContent = `Question ${index + 1} • ${entry.status}`;
        const question = document.createElement('div');
        question.innerHTML = sanitizeHtmlFragment(cleanMathText(entry.item.question || ''));
        card.append(heading, question);
        if (kind === 'incorrect' || (kind === 'questions' && (!entry.answer.answered || !entry.answer.isCorrect))) {
          const your = document.createElement('div');
          your.className = 'result-field your-answer';
          const yourLabel = document.createElement('strong'); yourLabel.textContent = 'Your answer: ';
          your.append(yourLabel, document.createTextNode(entry.answer.answered ? cleanMathText(entry.answer.selectedChoice || '—') : 'Unanswered'));
          card.appendChild(your);
        }
        const correct = document.createElement('div');
        correct.className = 'result-field correct-answer';
        const correctLabel = document.createElement('strong'); correctLabel.textContent = 'Correct answer: ';
        correct.append(correctLabel, document.createTextNode(cleanMathText(entry.item.correctAnswer || '—')));
        card.appendChild(correct);
        if (entry.item.notes) {
          const notes = document.createElement('div');
          notes.className = 'result-field';
          const notesLabel = document.createElement('strong'); notesLabel.textContent = 'Notes: ';
          const notesBody = document.createElement('div'); notesBody.innerHTML = sanitizeHtmlFragment(cleanMathText(entry.item.notes));
          notes.append(notesLabel, notesBody);
          card.appendChild(notes);
        }
        container.appendChild(card);
      });
    }
    showScreen('classic-result-list-screen');
    typesetMathElements([container]);
  }

  function backToClassicResult() {
    showScreen('result-screen');
  }


  // AV Coins and Daily Tasks are available in Game Mode only.
  const avCoinStateKey = 'avCoinsDailyChallengeV1';
  const avCoinTiers = [
    { min: 0, max: 19, label: '0–19%', all: 3, specific: 1 },
    { min: 20, max: 39, label: '20–39%', all: 6, specific: 2 },
    { min: 40, max: 59, label: '40–59%', all: 9, specific: 5 },
    { min: 60, max: 79, label: '60–79%', all: 12, specific: 7 },
    { min: 80, max: 99, label: '80–99%', all: 15, specific: 10 },
    { min: 100, max: 100, label: '100%', all: 5, specific: 5 }
  ];

  // Daily Reward calendar is fixed to Philippines Time (UTC+8).
  function getPhtDateParts(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
  }

  // Keep the existing Daily Challenge on its original device-local date logic.
  function avToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function dailyRewardToday() {
    const d = getPhtDateParts();
    return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
  }

  function getPhtWeekStart(dateKey = dailyRewardToday()) {
    const [year, month, day] = dateKey.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    const weekday = date.getUTCDay();
    date.setUTCDate(date.getUTCDate() - ((weekday + 6) % 7));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }

  function addCalendarDays(dateKey, amount) {
    const [year, month, day] = dateKey.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + amount));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }

  function readAvCoinState() {
    try {
      const raw = JSON.parse(localStorage.getItem(avCoinStateKey) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (e) {
      return {};
    }
  }

  function writeAvCoinState(state) {
    try {
      localStorage.setItem(avCoinStateKey, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  let avCoinTransactionSequence = 0;
  function makeAvCoinTransactionId() {
    avCoinTransactionSequence += 1;
    return `avc-${Date.now().toString(36)}-${avCoinTransactionSequence.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function appendAvCoinTransaction(state, details) {
    if (!state || typeof state !== 'object') return null;
    const entry = details && typeof details === 'object' ? details : {};
    const type = entry.type === 'spent' ? 'spent' : 'earned';
    const amount = Math.max(0, Math.floor(Number(entry.amount) || 0));
    if (!amount) return null;
    const transaction = {
      id: String(entry.id || makeAvCoinTransactionId()),
      type,
      source: String(entry.source || (type === 'spent' ? 'Purchase' : 'Reward')).slice(0, 80),
      description: String(entry.description || entry.source || (type === 'spent' ? 'AV Coins spent' : 'AV Coins earned')).slice(0, 160),
      amount,
      timestamp: Number.isFinite(Number(entry.timestamp)) ? Number(entry.timestamp) : Date.now()
    };
    if (entry.itemId != null) transaction.itemId = String(entry.itemId).slice(0, 80);
    if (entry.itemName != null) transaction.itemName = String(entry.itemName).slice(0, 100);
    if (entry.quantity != null) transaction.quantity = Math.max(1, Math.floor(Number(entry.quantity) || 1));
    state.transactions = Array.isArray(state.transactions) ? state.transactions : [];
    state.transactions.push(transaction);
    if (type === 'earned') state.totalEarned = Math.max(0, Number(state.totalEarned) || 0) + amount;
    else state.totalSpent = Math.max(0, Number(state.totalSpent) || 0) + amount;
    if (state.transactions.length > 500) state.transactions = state.transactions.slice(-500);
    return transaction.id;
  }

  function avStateToday() {
    const saved = readAvCoinState();
    const balance = Number.isFinite(Number(saved.balance)) ? Math.max(0, Number(saved.balance)) : 0;
    const today = avToday();
    const dailyReward = saved.dailyReward && typeof saved.dailyReward === 'object'
      ? saved.dailyReward : { weeks: {}, unopenedBoxes: { fixed: 0, random: 0, select: 0 } };
    dailyReward.weeks = dailyReward.weeks && typeof dailyReward.weeks === 'object' ? dailyReward.weeks : {};
    dailyReward.unopenedBoxes = dailyReward.unopenedBoxes && typeof dailyReward.unopenedBoxes === 'object'
      ? dailyReward.unopenedBoxes : { fixed: 0, random: 0, select: 0 };
    ['fixed', 'random', 'select'].forEach(type => {
      dailyReward.unopenedBoxes[type] = Math.max(0, Number(dailyReward.unopenedBoxes[type]) || 0);
    });

    // Preserve the current wallet and Daily Challenge fields during v2 -> v3 migration.
    const state = saved.version === 2 || saved.version === 3 ? { ...saved } : {
      day: today, status: 'available'
    };
    state.version = 3;
    state.balance = balance;
    const validSavedTransactions = Array.isArray(saved.transactions)
      ? saved.transactions.filter(entry => entry && typeof entry === 'object' && (entry.type === 'earned' || entry.type === 'spent') && Number(entry.amount) > 0)
      : [];
    state.totalEarned = Math.max(0, Number(saved.totalEarned) || validSavedTransactions.filter(entry => entry.type === 'earned').reduce((sum, entry) => sum + Math.max(0, Number(entry.amount) || 0), 0));
    state.totalSpent = Math.max(0, Number(saved.totalSpent) || validSavedTransactions.filter(entry => entry.type === 'spent').reduce((sum, entry) => sum + Math.max(0, Number(entry.amount) || 0), 0));
    state.transactions = validSavedTransactions
          .slice(-500).map(entry => ({
            id: String(entry.id || makeAvCoinTransactionId()),
            type: entry.type,
            source: String(entry.source || (entry.type === 'spent' ? 'Purchase' : 'Reward')).slice(0, 80),
            description: String(entry.description || entry.source || 'AV Coin transaction').slice(0, 160),
            amount: Math.max(0, Math.floor(Number(entry.amount) || 0)),
            timestamp: Number.isFinite(Number(entry.timestamp)) ? Number(entry.timestamp) : Date.now(),
            ...(entry.itemId != null ? { itemId: String(entry.itemId).slice(0, 80) } : {}),
            ...(entry.itemName != null ? { itemName: String(entry.itemName).slice(0, 100) } : {}),
            ...(entry.quantity != null ? { quantity: Math.max(1, Math.floor(Number(entry.quantity) || 1)) } : {})
          }));
    state.dailyReward = dailyReward;
    if (state.day !== today) {
      state.day = today;
      state.status = 'available';
      delete state.startedAt;
      delete state.sourceMode;
      delete state.categoryMode;
      delete state.percent;
      delete state.correct;
      delete state.total;
      delete state.breakdown;
      delete state.reward;
      delete state.itemReward;
      delete state.rewardNormalizationVersion;
    }

    // Repair rewards saved by older builds that multiplied the cumulative
    // Daily Task Challenge total. The displayed All Category tiers are
    // cumulative: at 80%, 3 + 6 + 9 + 12 + 15 = 45 AV Coins.
    if ((state.status === 'pending' || state.status === 'claimed') &&
        Number.isFinite(Number(state.percent)) && state.rewardNormalizationVersion !== 1) {
      const expectedBreakdown = getDailyRewardBreakdown(state.percent, state.categoryMode === 'all');
      const expectedReward = expectedBreakdown.reduce((sum, item) => sum + item.coins, 0);
      // Never debit an existing wallet during reward normalization. Older builds
      // may have stored an inflated reward (for example 900 instead of 45), but
      // subtracting that historical amount can erase unrelated wallet funds.
      state.breakdown = expectedBreakdown;
      state.reward = expectedReward;
      state.itemReward = state.categoryMode === 'all' && Number(state.percent) === 100 ? 1 : 0;
      state.rewardNormalizationVersion = 1;

      // One-time user-authorized recovery: restore the combined expected wallet
      // total for the reported 80% / All Categories challenge plus Sunday reward.
      // Keep claim flags intact so neither reward can be claimed twice.
      if (state.status === 'claimed' && Number(state.percent) === 80 && state.categoryMode === 'all' &&
          state.walletRecovery95Version !== 1) {
        state.balance = 95;
        state.walletRecovery95Version = 1;
      }
    }

    // One-time recovery for the previously distributed build, which may already
    // have marked reward normalization complete while incorrectly zeroing balance.
    // This is intentionally outside the normalization-version check so it also
    // repairs users who already opened that faulty build. Claim flags are preserved.
    if (state.status === 'claimed' && Number(state.percent) === 80 && state.categoryMode === 'all' &&
        state.walletRecovery95Version !== 1) {
      state.balance = 95;
      state.walletRecovery95Version = 1;
    }

    const weekKey = getPhtWeekStart(today);
    if (!dailyReward.weeks[weekKey]) {
      dailyReward.weeks[weekKey] = { eligibleDays: [], claimedDays: [] };
    }
    if (!dailyReward.weeks[weekKey] || typeof dailyReward.weeks[weekKey] !== 'object') {
      dailyReward.weeks[weekKey] = { eligibleDays: [], claimedDays: [] };
    }
    const week = dailyReward.weeks[weekKey];
    week.eligibleDays = Array.isArray(week.eligibleDays) ? [...new Set(week.eligibleDays)] : [];
    week.claimedDays = Array.isArray(week.claimedDays) ? [...new Set(week.claimedDays)] : [];
    writeAvCoinState(state);
    return state;
  }

  const weeklyDailyRewards = [
    { day: 'Monday', coins: 10, boxType: 'fixed', boxes: 1 },
    { day: 'Tuesday', coins: 15, boxType: 'fixed', boxes: 1 },
    { day: 'Wednesday', coins: 10, boxType: 'random', boxes: 2 },
    { day: 'Thursday', coins: 50, boxType: null, boxes: 0 },
    { day: 'Friday', coins: 25, boxType: 'fixed', boxes: 1 },
    { day: 'Saturday', coins: 30, boxType: 'select', boxes: 1 },
    { day: 'Sunday', coins: 50, boxType: 'select', boxes: 2 }
  ];

  function registerDailyRewardEligibility() {
    const state = avStateToday();
    const today = dailyRewardToday();
    const week = state.dailyReward.weeks[getPhtWeekStart(today)];
    if (!week.eligibleDays.includes(today)) {
      week.eligibleDays.push(today);
      if (!writeAvCoinState(state)) showAlert('Unable to save Daily Reward eligibility. Please check your browser storage.');
    }
  }

  function getDailyRewardDayStatus(dateKey, week) {
    if (week.claimedDays.includes(dateKey)) return 'claimed';
    // Eligibility is only valid on the calendar day it was earned; missed days cannot be recovered.
    if (dateKey < dailyRewardToday()) return 'missed';
    if (dateKey === dailyRewardToday() && week.eligibleDays.includes(dateKey)) return 'available';
    return 'upcoming';
  }

  function renderDailyRewardPage() {
    if (examMode !== 'game') return;
    const state = avStateToday();
    const today = dailyRewardToday();
    const weekKey = getPhtWeekStart(today);
    const week = state.dailyReward.weeks[weekKey];
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const rows = weeklyDailyRewards.map((reward, index) => {
      const dateKey = addCalendarDays(weekKey, index);
      const status = getDailyRewardDayStatus(dateKey, week);
      const isToday = dateKey === today;
      const canClaim = isToday && status === 'available';
      const boxText = reward.boxes ? `${reward.boxes} ${reward.boxType[0].toUpperCase() + reward.boxType.slice(1)} Item Box${reward.boxes > 1 ? 'es' : ''}` : '';
      const statusText = status === 'available' ? 'AVAILABLE' : status === 'claimed' ? 'CLAIMED' : status === 'missed' ? 'MISSED' : 'UPCOMING';
      const chestImage = reward.boxType && reward.boxes
        ? `assets/${status === 'claimed' ? 'open-' : ''}${reward.boxType}-chest.png` : '';
      const chestMarkup = chestImage ? `<span class="daily-reward-box"><img class="daily-reward-chest-icon" src="${chestImage}" alt="${status === 'claimed' ? 'Claimed' : 'Unclaimed'} ${reward.boxType} item chest"><span>${boxText}</span></span>` : '';
      return `<button type="button" class="daily-reward-day ${status}${isToday ? ' is-today' : ''}" onclick="claimWeeklyDailyReward()" ${canClaim ? '' : 'disabled'} aria-label="${days[index]}: ${reward.coins} AV Coins${boxText ? ` and ${boxText}` : ''}. ${statusText}">
        <span class="daily-reward-day-name">${days[index]}</span>
        <span class="daily-reward-values"><span class="daily-reward-coin"><img src="assets/av-coin-logo.png" alt="" aria-hidden="true"><strong>${reward.coins}</strong></span>${chestMarkup}</span>
        <span class="daily-reward-status">${statusText}</span>
      </button>`;
    }).join('');
    const content = document.getElementById('daily-reward-content');
    if (!content) return;
    content.innerHTML = `<div class="daily-reward-week-list">${rows}</div>`;
  }

  function openDailyReward() {
    if (examMode !== 'game') return;
    renderDailyRewardPage();
    showScreen('daily-reward-screen');
  }

  function claimWeeklyDailyReward() {
    if (examMode !== 'game') return;
    const state = avStateToday();
    const today = dailyRewardToday();
    const week = state.dailyReward.weeks[getPhtWeekStart(today)];
    if (!week || !week.eligibleDays.includes(today) || week.claimedDays.includes(today)) return;
    const index = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const reward = weeklyDailyRewards[index];
    const previous = readAvCoinState();
    const next = { ...state, balance: state.balance + reward.coins, transactions: [...(state.transactions || [])] };
    appendAvCoinTransaction(next, {
      type: 'earned',
      source: 'Daily Reward',
      description: `Weekly login reward — ${reward.day}`,
      amount: reward.coins
    });
    const nextWeek = { ...week, eligibleDays: [...week.eligibleDays], claimedDays: [...week.claimedDays, today] };
    next.dailyReward = {
      ...state.dailyReward,
      weeks: { ...state.dailyReward.weeks, [getPhtWeekStart(today)]: nextWeek },
      unopenedBoxes: { ...state.dailyReward.unopenedBoxes }
    };
    if (reward.boxType && reward.boxes) {
      next.dailyReward.unopenedBoxes[reward.boxType] = (Number(next.dailyReward.unopenedBoxes[reward.boxType]) || 0) + reward.boxes;
    }
    if (!writeAvCoinState(next)) {
      // Restore in-memory UI from persisted data; no success is shown on save failure.
      writeAvCoinState(previous);
      showAlert('Unable to save your Daily Reward. Please try again.');
      return;
    }
    updateAvCoinDisplay();
    renderDailyRewardPage();
  }

  function isAllCategorySelected() {
    const selected = selections.category;
    return selected === 'all' || selected === undefined || selected === null ||
      (Array.isArray(selected) && selected.length === 0);
  }

  function getDailyRewardBreakdown(percent, isAllCategory) {
    const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
    return avCoinTiers
      .filter(tier => safePercent >= tier.min)
      .map(tier => ({
        label: tier.label,
        coins: isAllCategory ? tier.all : tier.specific,
        reached: true
      }));
  }

  function getDailyRewardTable(isAllCategory) {
    return avCoinTiers.map(tier => ({
      label: tier.label,
      coins: isAllCategory ? tier.all : tier.specific,
      item: isAllCategory && tier.min === 100
    }));
  }

  function updateAvCoinDisplay() {
    const state = avStateToday();
    const coinBalance = Number(state.balance || 0).toLocaleString();
    ['avcoins-balance', 'task-avcoins-balance', 'wallet-avcoins-balance'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = coinBalance;
    });
    const status = document.getElementById('daily-challenge-status');
    if (status) {
      status.textContent = state.status === 'claimed' ? 'Claimed' :
        state.status === 'pending' ? 'Claim Reward' :
        state.status === 'in-progress' ? 'In Progress' : 'Available';
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('av-coins-updated'));
  }

  function syncGameModeTaskVisibility() {
    const enabled = examMode === 'game';
    const homePanel = document.getElementById('game-mode-home-panel');
    if (homePanel) homePanel.hidden = !enabled;
    const homeScreen = document.getElementById('home-screen');
    if (homeScreen) homeScreen.classList.toggle('game-mode-active', enabled);
    const coinIndicator = document.getElementById('avcoins-indicator');
    const taskButton = document.getElementById('game-task-btn');
    const shopButton = document.getElementById('game-shop-btn');
    if (coinIndicator) coinIndicator.hidden = !enabled;
    if (taskButton) taskButton.hidden = !enabled;
    if (shopButton) shopButton.hidden = !enabled;
    syncGameModeIdentityVisibility();

    if (!enabled) {
      const gameModeScreens = [
        'task-screen', 'daily-reward-screen', 'daily-challenge-screen', 'shop-screen',
        'av-wallet-screen', 'av-wallet-history-screen', 'inventory-screen', 'game-player-identity-screen'
      ];
      if (gameModeScreens.some(id => document.getElementById(id)?.classList.contains('active'))) {
        showScreen('home-screen');
      }
    }
    updateAvCoinDisplay();
  }
  // Shared mode transition hook used by Recall Mode and other mode controllers.
  window.syncGameModeHomeVisibility = syncGameModeTaskVisibility;

  // GAME MODE ONLY — Player Identity, Avatar, and one-time Player Name.
  // State is stored independently from every existing reviewer mode.
  const gameModeAvatarCatalog = [
    { id: 'male-villager', name: 'Male Villager', image: 'assets/male-villager.png', description: 'The standard villager avatar.', available: true },
    { id: 'female-villager', name: 'Female Villager', image: 'assets/female-villager.png', description: 'The alternate villager avatar.', available: true }
  ].map(item => window.RaritySystem ? window.RaritySystem.applyConfig(item, 'avatars') : item);
  const gameModeIdentityStorageKey = 'gameModePlayerIdentity_v1';
  let gameModeIdentityState = loadGameModeIdentityState();
  let gameModePendingAvatarId = null;
  let gameModePendingPlayerName = '';
  let gameModeToastTimeout = null;

  function loadGameModeIdentityState() {
    const defaults = {
      avatarId: 'male-villager',
      playerName: '',
      playerNameLocked: false
    };
    try {
      const stored = JSON.parse(localStorage.getItem(gameModeIdentityStorageKey) || 'null');
      if (!stored || typeof stored !== 'object') return defaults;
      const validAvatar = gameModeAvatarCatalog.some(item => item.id === stored.avatarId && item.available === true);
      const playerName = typeof stored.playerName === 'string' ? stored.playerName.trim().slice(0, 16) : '';
      const state = {
        avatarId: validAvatar ? stored.avatarId : defaults.avatarId,
        playerName,
        // Existing saved names are always treated as locked, even if an older
        // saved object does not contain the explicit lock flag.
        playerNameLocked: !!stored.playerNameLocked || !!playerName
      };

      // Normalize older identity records to the fields this version supports.
      // This also drops obsolete fields while preserving the saved avatar/name.
      const stateKeys = Object.keys(state);
      const storedNeedsNormalization = Object.keys(stored).length !== stateKeys.length ||
        stateKeys.some(key => stored[key] !== state[key]);
      if (storedNeedsNormalization) {
        try {
          localStorage.setItem(gameModeIdentityStorageKey, JSON.stringify(state));
        } catch (storageError) {
          // The in-memory state remains usable when storage is unavailable.
        }
      }
      return state;
    } catch (e) {
      return defaults;
    }
  }

  function persistGameModeIdentityState(nextState) {
    try {
      localStorage.setItem(gameModeIdentityStorageKey, JSON.stringify(nextState));
      gameModeIdentityState = { ...nextState };
      return true;
    } catch (e) {
      showGameModeToast('Unable to save Player Identity on this device.');
      return false;
    }
  }

  function getGameModeAvatar(avatarId) {
    return gameModeAvatarCatalog.find(item => item.id === avatarId && item.available === true) || gameModeAvatarCatalog.find(item => item.available === true) || gameModeAvatarCatalog[0];
  }

  function createGameModePortrait(avatarId, sizeClass) {
    const avatar = getGameModeAvatar(avatarId);
    const portrait = document.createElement('div');
    portrait.className = `game-avatar-portrait ${sizeClass || ''}`.trim();
    portrait.setAttribute('aria-label', avatar.name);

    if (avatar.image) {
      const image = document.createElement('img');
      const avatarRarity = window.RaritySystem ? window.RaritySystem.getRarity(avatar) : '';
      image.className = `game-avatar-art${avatarRarity && window.RaritySystem ? ` rarity-artwork ${window.RaritySystem.getClass(avatarRarity)}` : ''}`;
      if (avatarRarity) image.dataset.rarity = avatarRarity;

      // Divine's dedicated effect stack sits behind the original PNG. It is
      // created only for Divine avatars and does not modify the avatar asset.
      if (avatarRarity === 'Divine') {
        portrait.classList.add('rarity-divine');
        const effects = document.createElement('span');
        effects.className = 'rarity-divine-avatar-effects';
        effects.setAttribute('aria-hidden', 'true');
        ['radiant-bloom', 'celestial-arc', 'light-convergence'].forEach(layerName => {
          const layer = document.createElement('span');
          layer.className = `rarity-divine-layer rarity-divine-${layerName}`;
          effects.appendChild(layer);
        });
        ['sparkle-one', 'sparkle-two', 'sparkle-three', 'sparkle-four'].forEach(sparkleName => {
          const sparkle = document.createElement('span');
          sparkle.className = `rarity-divine-sparkle ${sparkleName}`;
          effects.appendChild(sparkle);
        });
        ['shard-a','shard-b','shard-c','shard-d'].forEach(name => { const el=document.createElement('span'); el.className=`rarity-divine-shard ${name}`; effects.appendChild(el); });
        ['mote-a','mote-b','mote-c','mote-d','mote-e','mote-f'].forEach(name => { const el=document.createElement('span'); el.className=`rarity-divine-mote ${name}`; effects.appendChild(el); });
        portrait.appendChild(effects);
      }

      image.src = avatar.image;
      image.alt = avatar.name;
      image.draggable = false;
      image.loading = 'lazy';
      portrait.appendChild(image);
    } else {
      const silhouette = document.createElement('span');
      silhouette.className = 'game-avatar-silhouette';
      silhouette.setAttribute('aria-hidden', 'true');
      silhouette.textContent = '✦';
      portrait.appendChild(silhouette);
    }
    return portrait;
  }

  function setGameModeAvatarPreviewRarity(item) {
    const description = document.getElementById('game-avatar-preview-description');
    const rarityNode = document.getElementById('game-avatar-preview-rarity');
    const rarity = item && window.RaritySystem ? window.RaritySystem.getRarity(item) : '';
    if (description) description.textContent = item && item.description ? item.description : '';
    if (rarityNode) rarityNode.innerHTML = rarity && window.RaritySystem ? window.RaritySystem.badgeMarkup(rarity) : '';
  }

  function renderGameModeIdentity() {
    const avatar = getGameModeAvatar(gameModeIdentityState.avatarId);
    const homePortrait = document.getElementById('game-home-portrait');
    const identityPortrait = document.getElementById('game-identity-portrait');
    const homeName = document.getElementById('game-home-player-name');
    const identityName = document.getElementById('game-identity-player-name');
    const setNameButton = document.getElementById('game-set-player-name');

    if (homePortrait) {
      homePortrait.replaceChildren(createGameModePortrait(gameModeIdentityState.avatarId, 'game-home-avatar'));
    }
    if (identityPortrait) {
      identityPortrait.replaceChildren(createGameModePortrait(gameModeIdentityState.avatarId, 'game-identity-avatar'));
    }
    const nameText = gameModeIdentityState.playerName || 'Set Player Name';
    if (homeName) homeName.textContent = nameText;
    if (identityName) {
      identityName.textContent = gameModeIdentityState.playerName || '';
      identityName.hidden = !gameModeIdentityState.playerName;
    }
    if (setNameButton) setNameButton.hidden = gameModeIdentityState.playerNameLocked;

    const avatarPreview = document.getElementById('game-avatar-preview-portrait');
    if (avatarPreview && gameModePendingAvatarId) {
      avatarPreview.replaceChildren(createGameModePortrait(gameModePendingAvatarId, 'game-preview-avatar'));
      setGameModeAvatarPreviewRarity(getGameModeAvatar(gameModePendingAvatarId));
    }
    // `avatar` is intentionally resolved above to validate the equipped id.
    return avatar;
  }

  function syncGameModeIdentityVisibility() {
    const entry = document.getElementById('game-player-entry');
    const enabled = examMode === 'game';
    if (entry) entry.hidden = !enabled;
    if (enabled) renderGameModeIdentity();
  }

  function showGameModeToast(message) {
    let toast = document.getElementById('game-mode-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'game-mode-toast';
      toast.className = 'game-mode-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (gameModeToastTimeout) clearTimeout(gameModeToastTimeout);
    gameModeToastTimeout = setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  function showGameModeCatalogToast(screenId, message) {
    const toast = document.getElementById(screenId);
    if (!toast) {
      showGameModeToast(message);
      return;
    }
    toast.textContent = message;
    toast.hidden = false;
    if (toast._gameModeTimeout) clearTimeout(toast._gameModeTimeout);
    toast._gameModeTimeout = setTimeout(() => { toast.hidden = true; }, 2200);
  }

  function openGamePlayerIdentity() {
    if (examMode !== 'game') return;
    renderGameModeIdentity();
    showScreen('game-player-identity-screen');
  }

  function backToGameHome() {
    if (examMode !== 'game') return;
    renderGameModeIdentity();
    showScreen('home-screen');
  }

  function backToGamePlayerIdentity() {
    if (examMode !== 'game') return;
    renderGameModeIdentity();
    showScreen('game-player-identity-screen');
  }

  function renderGameAvatarCatalog() {
    const grid = document.getElementById('game-avatar-catalog-grid');
    if (!grid) return;
    grid.replaceChildren();
    gameModeAvatarCatalog.filter(avatar => avatar.available === true && !!avatar.image).forEach(avatar => {
      const card = document.createElement('button');
      card.type = 'button';
      const rarity = window.RaritySystem ? window.RaritySystem.getRarity(avatar) : '';
      card.className = `game-catalog-card game-avatar-card${rarity && window.RaritySystem ? ` rarity-item ${window.RaritySystem.getClass(rarity)}` : ''}${avatar.locked ? ' is-locked' : ''}${avatar.id === gameModeIdentityState.avatarId ? ' is-equipped' : ''}`;
      if (rarity) card.dataset.rarity = rarity;
      card.setAttribute('aria-label', avatar.locked ? `${avatar.name}, locked` : `${avatar.name}${avatar.id === gameModeIdentityState.avatarId ? ', equipped' : ''}`);
      if (avatar.locked) {
        const placeholder = document.createElement('span');
        placeholder.className = 'game-avatar-locked-art';
        placeholder.setAttribute('aria-hidden', 'true');
        placeholder.textContent = '✦';
        card.appendChild(placeholder);
        const lock = document.createElement('span');
        lock.className = 'game-catalog-lock';
        lock.setAttribute('aria-hidden', 'true');
        lock.textContent = '🔒';
        card.appendChild(lock);
      } else {
        card.appendChild(createGameModePortrait(avatar.id, 'game-catalog-avatar'));
      }
      const name = document.createElement('span');
      name.className = 'game-catalog-card-name';
      name.textContent = avatar.name;
      card.appendChild(name);
      if (rarity && window.RaritySystem) card.insertAdjacentHTML('beforeend', window.RaritySystem.badgeMarkup(rarity));
      if (!avatar.locked && avatar.id === gameModeIdentityState.avatarId) {
        const equipped = document.createElement('span');
        equipped.className = 'game-equipped-mark';
        equipped.textContent = 'EQUIPPED';
        card.appendChild(equipped);
      }
      card.addEventListener('click', () => {
        if (avatar.locked) {
          showGameModeCatalogToast('game-avatar-catalog-toast', `${avatar.name} is locked.`);
          return;
        }
        gameModePendingAvatarId = avatar.id;
        const title = document.getElementById('game-avatar-preview-name');
        if (title) title.textContent = avatar.name;
        const description = document.getElementById('game-avatar-preview-description');
        if (description) description.textContent = avatar.description || '';
        setGameModeAvatarPreviewRarity(avatar);
        renderGameModeIdentity();
        showScreen('game-avatar-preview-screen');
      });
      grid.appendChild(card);
    });
  }

  function openGameAvatarCatalog() {
    if (examMode !== 'game') return;
    renderGameAvatarCatalog();
    showScreen('game-avatar-catalog-screen');
  }

  function cancelGameAvatarPreview() {
    if (examMode !== 'game') return;
    gameModePendingAvatarId = null;
    renderGameAvatarCatalog();
    showScreen('game-avatar-catalog-screen');
  }

  function confirmGameAvatarPreview() {
    if (examMode !== 'game' || !gameModePendingAvatarId) return;
    const nextState = { ...gameModeIdentityState, avatarId: gameModePendingAvatarId };
    if (!persistGameModeIdentityState(nextState)) return;
    gameModePendingAvatarId = null;
    renderGameModeIdentity();
    renderGameAvatarCatalog();
    showScreen('home-screen');
  }

  function openGamePlayerNameCatalog() {
    if (examMode !== 'game') return;
    if (gameModeIdentityState.playerNameLocked) return;
    const input = document.getElementById('game-player-name-input');
    const confirmPanel = document.getElementById('game-name-confirm-panel');
    const error = document.getElementById('game-player-name-error');
    if (input) input.value = '';
    if (confirmPanel) confirmPanel.hidden = true;
    if (error) error.hidden = true;
    const suggestionGrid = document.getElementById('game-player-name-suggestions');
    if (suggestionGrid && !suggestionGrid.dataset.bound) {
      suggestionGrid.dataset.bound = 'true';
      suggestionGrid.addEventListener('click', event => {
        const choice = event.target.closest('button[data-game-name]');
        if (!choice) return;
        const nameInput = document.getElementById('game-player-name-input');
        if (nameInput) nameInput.value = choice.dataset.gameName || '';
        suggestionGrid.querySelectorAll('button').forEach(button => button.classList.toggle('is-selected', button === choice));
        const nameError = document.getElementById('game-player-name-error');
        if (nameError) nameError.hidden = true;
      });
    }
    showScreen('game-player-name-screen');
  }

  function prepareGamePlayerNameConfirmation() {
    if (examMode !== 'game' || gameModeIdentityState.playerNameLocked) return;
    const input = document.getElementById('game-player-name-input');
    const error = document.getElementById('game-player-name-error');
    const confirmPanel = document.getElementById('game-name-confirm-panel');
    const continueButton = document.getElementById('game-player-name-continue');
    const rawName = input ? input.value : '';
    const cleanName = rawName.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!cleanName) {
      if (error) { error.textContent = 'Enter or select a Player Name first.'; error.hidden = false; }
      return;
    }
    gameModePendingPlayerName = cleanName;
    const confirmValue = document.getElementById('game-name-confirm-value');
    if (confirmValue) confirmValue.textContent = cleanName;
    if (error) error.hidden = true;
    if (confirmPanel) confirmPanel.hidden = false;
    if (continueButton) continueButton.hidden = true;
  }

  function cancelGamePlayerNameConfirmation() {
    if (examMode !== 'game') return;
    gameModePendingPlayerName = '';
    const panel = document.getElementById('game-name-confirm-panel');
    const continueButton = document.getElementById('game-player-name-continue');
    if (panel) panel.hidden = true;
    if (continueButton) continueButton.hidden = false;
  }

  function confirmGamePlayerName() {
    if (examMode !== 'game' || gameModeIdentityState.playerNameLocked || !gameModePendingPlayerName) return;
    const nextState = {
      ...gameModeIdentityState,
      playerName: gameModePendingPlayerName,
      playerNameLocked: true
    };
    if (!persistGameModeIdentityState(nextState)) return;
    gameModePendingPlayerName = '';
    renderGameModeIdentity();
    showScreen('game-player-identity-screen');
  }

  function resetInterruptedDailyGameAttempt() {
    const state = avStateToday();
    if (state.status === 'in-progress') {
      state.status = 'available';
      delete state.startedAt;
      writeAvCoinState(state);
    }
    // Remove the legacy marker created by the previous Classic-only build.
    try { localStorage.removeItem('avCoinsChallengeAttemptToday'); } catch (e) {}
  }

  function beginDailyGameAttempt() {
    const state = avStateToday();

    // Daily limits apply to claiming the challenge reward, not to starting
    // another Game Mode review. Preserve a pending or claimed reward while
    // allowing normal reviews to continue throughout the day.
    if (state.status === 'pending' || state.status === 'claimed') return true;

    if (state.status === 'in-progress') {
      showAlert('A Game Mode review is already in progress.');
      return false;
    }

    if (state.status !== 'available') return false;
    state.version = 3;
    state.sourceMode = 'game';
    state.status = 'in-progress';
    state.categoryMode = isAllCategorySelected() ? 'all' : 'specific';
    state.startedAt = Date.now();
    writeAvCoinState(state);
    updateAvCoinDisplay();
    return true;
  }

  function completeDailyGameAttempt(percent, correct, total) {
    const state = avStateToday();
    if (state.status !== 'in-progress') return;
    const isAllCategory = state.categoryMode === 'all';
    const breakdown = getDailyRewardBreakdown(percent, isAllCategory);
    state.version = 3;
    state.sourceMode = 'game';
    state.percent = Math.max(0, Math.min(100, Number(percent) || 0));
    state.correct = Math.max(0, Number(correct) || 0);
    state.total = Math.max(0, Number(total) || 0);
    state.breakdown = breakdown;
    state.reward = breakdown.reduce((sum, item) => sum + item.coins, 0);
    state.itemReward = isAllCategory && state.percent === 100 ? 1 : 0;
    state.status = 'pending';
    delete state.startedAt;
    writeAvCoinState(state);
    updateAvCoinDisplay();
  }

  function renderDailyChallengePage() {
    const state = avStateToday();
    const content = document.getElementById('daily-challenge-content');
    if (!content) return;
    const isAllCategory = state.status === 'available'
      ? isAllCategorySelected()
      : state.categoryMode === 'all';
    const modeLabel = isAllCategory ? 'All Category Rewards' : 'Specific Category Rewards';
    const rows = getDailyRewardTable(isAllCategory);
    const coinMark = '<img class="task-av-coin-mark" src="assets/av-coin-logo.png" alt="" aria-hidden="true">';
    const walletMark = '<img class="task-av-coin-mark task-wallet-mark" src="assets/av-wallet-logo.png" alt="" aria-hidden="true">';
    const rewardRows = rows.map(row => `
      <div class="task-reward-row">
        <span>${row.label}</span>
        <strong>${coinMark}<span>${row.coins}</span>${row.item ? '<em>+ 1 item (TBA)</em>' : ''}</strong>
      </div>`).join('');

    const rewardSummary = (heading, score, amount, itemCount = 0) => `
      <section class="task-challenge-summary">
        <h3>${heading}</h3>
        <p class="task-result-score">${Number(score || 0)}% Score</p>
        <div class="task-result-total">${walletMark}<strong>+${Number(amount || 0).toLocaleString()}</strong>${itemCount ? '<span class="task-summary-item">+ 1 item (TBA)</span>' : ''}</div>
      </section>`;

    if (state.status === 'claimed') {
      content.innerHTML = `${rewardSummary('Reward Claimed', state.percent, state.reward, state.itemReward)}
        <section class="task-reward-panel"><h3>${modeLabel}</h3>${rewardRows}</section>`;
      return;
    }

    if (state.status === 'pending') {
      const earnedRows = (Array.isArray(state.breakdown) ? state.breakdown : [])
        .map(item => `<div class="task-reward-row is-earned"><span>${item.label}</span><strong>${coinMark}<span>+${Number(item.coins || 0)}</span></strong></div>`).join('');
      content.innerHTML = `${rewardSummary('Challenge Completed', state.percent, state.reward, state.itemReward)}
        <section class="task-earned-panel"><div class="task-earned-list">${earnedRows}</div>
          <button class="btn task-claim-button" type="button" onclick="claimDailyChallenge()">Claim</button>
        </section>
        <section class="task-reward-panel"><h3>${modeLabel}</h3>${rewardRows}</section>`;
      return;
    }

    const inProgress = state.status === 'in-progress';
    content.innerHTML = `
      <section class="task-challenge-summary task-challenge-intro">
        <h3>${inProgress ? 'Challenge In Progress' : 'Earn AV Coins'}</h3>
        <p>Complete a Game Mode review to earn rewards.</p>
      </section>
      <section class="task-reward-panel"><h3>${modeLabel}</h3>${rewardRows}</section>`;
  }

  function openTaskPage() {
    if (examMode !== 'game') return;
    updateAvCoinDisplay();
    showScreen('task-screen');
  }

  function openDailyChallenge() {
    if (examMode !== 'game') return;
    renderDailyChallengePage();
    showScreen('daily-challenge-screen');
  }

  function claimDailyChallenge() {
    if (examMode !== 'game') return;
    const state = avStateToday();
    if (state.status !== 'pending') return;
    const rewardAmount = Math.max(0, Number(state.reward) || 0);
    state.balance = Math.max(0, Number(state.balance) || 0) + rewardAmount;
    appendAvCoinTransaction(state, {
      type: 'earned',
      source: 'Daily Task Challenge',
      description: `Daily Task Challenge — ${Math.max(0, Number(state.percent) || 0)}% score`,
      amount: rewardAmount
    });
    state.status = 'claimed';
    if (!writeAvCoinState(state)) {
      showAlert('Unable to save your Daily Task Challenge reward. Please try again.');
      return;
    }
    updateAvCoinDisplay();
    renderDailyChallengePage();
  }

  window.openTaskPage = openTaskPage;
  window.openDailyChallenge = openDailyChallenge;
  window.claimDailyChallenge = claimDailyChallenge;
  window.openDailyReward = openDailyReward;
  window.claimWeeklyDailyReward = claimWeeklyDailyReward;

  function finishQuiz() {
    if (examState.active) { finishExam(false); return; }
    document.getElementById('result-unanswered-card').style.display = 'none';
    document.querySelector('#result-screen .review-stats').classList.remove('exam-stats');
    document.querySelector('#result-screen .review-stats').style.gridTemplateColumns = '';
    document.getElementById('exam-result-extra').style.display = 'none';
    document.getElementById('exam-review-btn').style.display = 'none';
    document.getElementById('progress-bar').style.width = '100%';
    document.getElementById('progress-bar').setAttribute('aria-valuenow', '100');
    showScreen('result-screen');
    recordCompletedStreakQuiz();

    const totalQuiz = totalQuizCount > 0 ? totalQuizCount : 1;
    const percentage = Math.round((score / totalQuiz) * 100);
    document.getElementById('score-display').textContent = `${score} / ${totalQuiz}`;
    document.getElementById('percentage-display').textContent = `Percentage: ${percentage}%`;

    document.getElementById('result-correct').textContent = score;
    document.getElementById('result-wrong').textContent = Math.max(0, totalQuiz - score);
    document.getElementById('result-total').textContent = totalQuiz;
    const streakTile = document.getElementById('highest-streak-card');
    const showStreakCard = streakEnabled && !isRetakeMode && !isCustomPracticeMode;
    streakTile.style.display = showStreakCard ? 'block' : 'none';
    document.getElementById('result-highest-streak').textContent = Math.max(0, highestStreak) >= 2 ? highestStreak : 0;
    const resultStats = document.querySelector('#result-screen .review-stats');
    resultStats.classList.remove('classic-stats', 'classic-stats-no-streak');
    resultStats.classList.add(showStreakCard ? 'classic-stats' : 'classic-stats-no-streak');

    const retakeWrongBtn = document.getElementById('retake-wrong-btn');
    if (isRetakeMode || isCustomPracticeMode) {
      document.getElementById('highest-streak-card').style.display = 'none';
      retakeWrongBtn.style.display = 'none';
    } else {
      // The retake action depends only on incorrect answers, never on streak settings.
      retakeWrongBtn.style.display = (incorrectQuestions.length === 0) ? 'none' : 'flex';
    }
    // Keep the primary result action available regardless of streak visibility.
    document.getElementById('result-home-btn').style.display = 'flex';
  }

  function retakeIncorrect() {
    activeQuestions = incorrectQuestions.map(q => ({...q, choices: q.choices ? [...q.choices] : []}));
    balanceAndShuffleChoices(activeQuestions);
    startQuiz(true);
  }

  function resetToHome() {
    stopExamTimer();
    examState.active = false;
    const shouldClearClassicProgress = !lastSessionWasExam && !lastSessionWasCustom && !isCustomPracticeMode && !isRetakeMode && isQuizInProgress;
    isQuizInProgress = false;
    isRetakeMode = false;
    isCustomPracticeMode = false;
    if (shouldClearClassicProgress) clearSavedProgress();
    try { localStorage.removeItem('quizReviewerAbandoned'); } catch(e) {}
    lastSessionWasExam = false;
    lastSessionWasCustom = false;
    goToHome();
    checkSavedProgress();
  }

  function abandonActiveExam() {
    if (!examState.active) return;
    stopExamTimer();
    if (examAdvanceTimeout) { clearTimeout(examAdvanceTimeout); examAdvanceTimeout = null; }
    if (examMode === 'game') {
      const dailyState = avStateToday();
      if (dailyState.status === 'in-progress') {
        dailyState.status = 'available';
        delete dailyState.startedAt;
        writeAvCoinState(dailyState);
      }
    }
    examState.active = false;
    try { localStorage.setItem('quizReviewerAbandoned', 'true'); } catch(e) {}
  }

  window.addEventListener('pagehide', abandonActiveExam);
  window.addEventListener('beforeunload', abandonActiveExam);

  document.addEventListener('keydown', function(e) {
    const activeEl = document.activeElement;
    if (e.key === 'Escape' && activeEl && (activeEl.id === 'ro-search' || activeEl.id === 'custom-answer-search') && activeEl.value) {
      e.preventDefault();
      e.stopPropagation();
      activeEl.value = '';
      if (activeEl.id === 'ro-search') renderReviewOnlyTerms();
      else renderBrowseItemsForCustomSet();
      return;
    }
    const modalOpen = document.querySelector('.modal-overlay.active');
    if (modalOpen) {
      if (e.key === 'Escape') modalOpen.classList.remove('active');
      return;
    }
    if (document.getElementById('auth-screen').classList.contains('active')) {
      if (e.key === 'Enter') verifyPasscode();
      return;
    }
    if (document.getElementById('flashcards-screen').classList.contains('active')) {
      if (e.key === ' ' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) { e.preventDefault(); flipFlashcard(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); moveFlashcard(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); moveFlashcard(-1); }
      else if (e.key === 'Escape') { exitFlashcardsMode(); }
      return;
    }
    if (!document.getElementById('quiz-screen').classList.contains('active')) return;
    if (e.key >= '1' && e.key <= '4' && currentAnswerType === 'mc') {
      const buttons = [...document.querySelectorAll('.option-btn')];
      if (buttons[Number(e.key) - 1] && !buttons[Number(e.key) - 1].disabled) buttons[Number(e.key) - 1].click();
    } else if (e.key === 'ArrowRight' && !examState.active && !examAdvanceTimeout && document.getElementById('next-btn').style.display !== 'none') {
      nextQuestion();
    } else if (e.key === 'ArrowLeft' && !examState.active && currentQuestionIndex > 0) {
      prevQuestion();
    }
  });

  /* ACCESSIBILITY ENHANCEMENTS (A-D) */
  (function initAccessibilityEnhancements() {
    const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const modalFocusReturn = new Map();
    let lastActiveModal = null;

    function getActiveModals() {
      return [...document.querySelectorAll('.modal-overlay.active')];
    }

    function getTopModal() {
      const active = getActiveModals();
      return active.sort((a, b) => {
        const za = Number.parseInt(getComputedStyle(a).zIndex, 10) || 0;
        const zb = Number.parseInt(getComputedStyle(b).zIndex, 10) || 0;
        return za - zb;
      }).at(-1) || null;
    }

    function prepareModal(modal) {
      const panel = modal.firstElementChild;
      if (!panel) return;
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
      const heading = panel.querySelector('h1, h2, h3, h4, [id="modal-card-title"]');
      if (heading) {
        if (!heading.id) heading.id = `${modal.id || 'modal'}-accessible-title`;
        panel.setAttribute('aria-labelledby', heading.id);
      } else if (!panel.hasAttribute('aria-label')) {
        panel.setAttribute('aria-label', 'Dialog');
      }
    }

    function focusModal(modal) {
      if (!modal) return;
      prepareModal(modal);
      const panel = modal.firstElementChild;
      const first = panel && panel.querySelector(focusableSelector);
      (first || panel || modal).focus({ preventScroll: true });
    }

    function syncModalFocus() {
      const top = getTopModal();
      if (top && top !== lastActiveModal) {
        if (!modalFocusReturn.has(top)) modalFocusReturn.set(top, document.activeElement);
        lastActiveModal = top;
        requestAnimationFrame(() => focusModal(top));
      } else if (!top && lastActiveModal) {
        const previous = modalFocusReturn.get(lastActiveModal);
        modalFocusReturn.delete(lastActiveModal);
        lastActiveModal = null;
        if (previous && previous.isConnected && typeof previous.focus === 'function') {
          requestAnimationFrame(() => previous.focus({ preventScroll: true }));
        }
      } else if (top) {
        prepareModal(top);
      }
    }

    document.querySelectorAll('.custom-select-trigger').forEach(trigger => {
      trigger.setAttribute('role', 'button');
      trigger.setAttribute('tabindex', trigger.classList.contains('disabled') ? '-1' : '0');
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.addEventListener('keydown', event => {
        if (trigger.classList.contains('disabled')) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          trigger.click();
        }
      });
    });

    const termsList = document.getElementById('terms-list-container');
    if (termsList) {
      termsList.addEventListener('keydown', event => {
        const card = event.target.closest('.term-card[role="button"]');
        if (!card || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        card.click();
      });
    }

    const optionsList = document.getElementById('custom-options-list');
    if (optionsList) {
      optionsList.setAttribute('role', 'radiogroup');
      optionsList.addEventListener('keydown', event => {
        const option = event.target.closest('.modal-option');
        if (!option) return;
        const options = [...optionsList.querySelectorAll('.modal-option')];
        const index = options.indexOf(option);
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          option.click();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
          event.preventDefault();
          const delta = (event.key === 'ArrowDown' || event.key === 'ArrowRight') ? 1 : -1;
          options[(index + delta + options.length) % options.length]?.focus();
        }
      });
    }

    document.querySelectorAll('.modal-overlay').forEach(prepareModal);
    const modalObserver = new MutationObserver(syncModalFocus);
    document.querySelectorAll('.modal-overlay').forEach(modal => {
      modalObserver.observe(modal, { attributes: true, attributeFilter: ['class'] });
    });

    document.addEventListener('keydown', event => {
      const activeEl = document.activeElement;
      if (event.key === 'Escape' && activeEl && activeEl.id === 'custom-answer-search' && activeEl.value) {
        event.preventDefault();
        event.stopPropagation();
        activeEl.value = '';
        renderBrowseItemsForCustomSet();
        return;
      }
      const modal = getTopModal();
      if (!modal) return;
      const panel = modal.firstElementChild;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (typeof closeModal === 'function' && modal.id) {
          closeModal(event, modal.id);
        } else {
          modal.classList.remove('active');
        }
        syncModalFocus();
        return;
      }
      if (event.key === 'Tab' && panel) {
        const focusables = [...panel.querySelectorAll(focusableSelector)].filter(el => el.getClientRects().length > 0);
        if (!focusables.length) {
          event.preventDefault();
          panel.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
          event.preventDefault(); first.focus();
        }
      }
    }, true);

    const triggerObserver = new MutationObserver(records => {
      records.forEach(record => {
        const trigger = record.target;
        const disabled = trigger.classList.contains('disabled') || trigger.classList.contains('continue-locked');
        trigger.setAttribute('tabindex', disabled ? '-1' : '0');
        trigger.setAttribute('aria-disabled', disabled ? 'true' : 'false');
      });
    });
    document.querySelectorAll('.custom-select-trigger').forEach(trigger => {
      const label = trigger.parentElement && trigger.parentElement.querySelector('label');
      if (label) {
        if (!label.id) label.id = `${trigger.id || 'selector'}-label`;
        trigger.setAttribute('aria-labelledby', label.id);
      }
      trigger.setAttribute('aria-disabled', trigger.classList.contains('disabled') ? 'true' : 'false');
      triggerObserver.observe(trigger, { attributes: true, attributeFilter: ['class'] });
    });

    const customModal = document.getElementById('custom-select-modal');
    if (customModal) {
      const customObserver = new MutationObserver(() => {
        const expanded = customModal.classList.contains('active');
        document.querySelectorAll('.custom-select-trigger').forEach(trigger => {
          if (expanded && trigger === document.activeElement) trigger.setAttribute('aria-expanded', 'true');
          else if (!expanded) trigger.setAttribute('aria-expanded', 'false');
        });
      });
      customObserver.observe(customModal, { attributes: true, attributeFilter: ['class'] });
    }
  })();

  /* MULTI-SELECT CATEGORY & SUB-CATEGORY FOR HOME QUIZ SETUP (ISOLATED PER MODE) */
  (function initMultiCategoryQuizSetup() {
    const STORAGE_KEYS = {
      classic: {
        cat: 'quizReviewerClassicCategories',
        sub: 'quizReviewerClassicSubCategories'
      }
    };

    const modeStates = {
      classic: { cats: [], subs: [] },
      exam: { cats: [], subs: [] }
    };

    let pendingMultiList = [];
    let pendingMultiType = null;

    function getActiveModeKey() {
      return (examMode === 'exam' || examMode === 'game') ? 'exam' : 'classic';
    }

    function getActiveModeState() {
      return modeStates[getActiveModeKey()];
    }

    function saveModeState(modeKey) {
      // Only persist Classic mode selections; Exam mode always resets
      if (modeKey !== 'classic') return;
      const keys = STORAGE_KEYS[modeKey];
      const state = modeStates[modeKey];
      if (!keys || !state) return;
      try {
        localStorage.setItem(keys.cat, JSON.stringify(state.cats || []));
        localStorage.setItem(keys.sub, JSON.stringify(state.subs || []));
      } catch (e) {}
    }

    function loadAllModeStates() {
      // Classic and Recall category selections are session-only. A fresh app launch
      // always returns both modes to their default All Categories / All Sub-Categories.
      // Recall shares the Classic setup state, so clearing this state covers both modes.
      modeStates.classic = { cats: [], subs: [] };
      modeStates.exam = { cats: [], subs: [] };
      try {
        [
          STORAGE_KEYS.classic.cat,
          STORAGE_KEYS.classic.sub,
          'quizReviewerMultiCategories',
          'quizReviewerMultiSubCategories',
          'quizReviewerExamCategories',
          'quizReviewerExamSubCategories'
        ].forEach(key => localStorage.removeItem(key));
      } catch (e) {}
      selections.category = 'all';
      selections.subcategory = 'all';
    }

    function isMultiSelectionActive() {
      const state = getActiveModeState();
      return state.cats.length > 1 || state.subs.length > 1;
    }

    function formatCategoryTriggerLabel() {
      const { cats } = getActiveModeState();
      if (!cats.length) return 'All Categories';
      if (cats.length === 1) return cats[0];
      return `${cats.length} Categories Selected`;
    }

    function formatSubCategoryTriggerLabel() {
      const { cats, subs } = getActiveModeState();
      if (!cats.length) return 'All Sub-Categories';
      if (!subs.length) return 'All Sub-Categories';
      if (subs.length === 1) return subs[0];
      return `${subs.length} Sub-Categories Selected`;
    }

    function getAvailableSubCategoriesForSelectedCategories() {
      const { cats } = getActiveModeState();
      if (!cats.length || typeof questionBank === 'undefined') return [];
      const subSet = new Set();
      questionBank.forEach(q => {
        if (q && q.type !== 'flashcard' && cats.includes(q.category) && q.subCategory) {
          subSet.add(q.subCategory);
        }
      });
      return [...subSet];
    }

    function syncOrderOptionsByMultiSelection() {
      const baseOrder = [
        { label: 'In Order (Sequential)', value: 'sequential' },
        { label: 'Randomized (Shuffled)', value: 'random' }
      ];
      if (isMultiSelectionActive()) {
        baseOrder.push({ label: 'Shuffle All', value: 'shuffle-all' });
      }
      optionsConfig.order = baseOrder;

      if (examMode === 'exam' || examMode === 'game') return;

      if (selections.order === 'shuffle-all' && !isMultiSelectionActive()) {
        selections.order = 'random';
      }

      const orderTrigger = document.getElementById('order-trigger');
      const matched = optionsConfig.order.find(o => o.value === selections.order) || optionsConfig.order[0];
      selections.order = matched.value;
      if (orderTrigger) {
        orderTrigger.textContent = matched.label;
      }
    }

    function syncMainTriggersFromState() {
      const modeKey = getActiveModeKey();
      const state = modeStates[modeKey];
      const catTrigger = document.getElementById('category-trigger');
      const subTrigger = document.getElementById('subcategory-trigger');

      selections.category = state.cats.length === 1
        ? state.cats[0]
        : (state.cats.length > 1 ? [...state.cats] : 'all');

      if (catTrigger) {
        catTrigger.textContent = formatCategoryTriggerLabel();
      }

      if (!subTrigger) return;

      if (!state.cats.length) {
        subTrigger.classList.add('disabled');
        subTrigger.textContent = 'All Sub-Categories';
        state.subs = [];
        selections.subcategory = 'all';
      } else {
        subTrigger.classList.remove('disabled');
        const validSubs = getAvailableSubCategoriesForSelectedCategories();
        state.subs = state.subs.filter(s => validSubs.includes(s));
        selections.subcategory = state.subs.length === 1
          ? state.subs[0]
          : (state.subs.length > 1 ? [...state.subs] : 'all');
        subTrigger.textContent = formatSubCategoryTriggerLabel();
      }

      syncOrderOptionsByMultiSelection();
      saveModeState(modeKey);
    }

    function renderMultiSelectModal(type) {
      const modalList = document.getElementById('custom-options-list');
      const modalTitle = document.getElementById('modal-card-title');
      const card = modalList.closest('.custom-modal-card');
      if (!modalList || !modalTitle || !card) return;

      pendingMultiType = type;
      const isCat = type === 'category';
      modalTitle.textContent = isCat ? 'Select Categories' : 'Select Sub-Categories';

      const sourceList = isCat
        ? (optionsConfig.category || []).filter(o => o.value !== 'all').map(o => o.value)
        : getAvailableSubCategoriesForSelectedCategories();

      modalList.innerHTML = '';

      const allRow = document.createElement('div');
      const allSelected = pendingMultiList.length === 0;
      allRow.className = `modal-option ${allSelected ? 'selected' : ''}`;
      const allLabel = document.createElement('span');
      allLabel.textContent = isCat ? 'All Categories' : 'All Sub-Categories';
      const allBox = document.createElement('div');
      allBox.className = 'checkbox-square';
      allBox.textContent = allSelected ? '✓' : '';
      allRow.append(allLabel, allBox);
      allRow.onclick = (e) => {
        e.stopPropagation();
        pendingMultiList = [];
        renderMultiSelectModal(type);
      };
      modalList.appendChild(allRow);

      sourceList.forEach(val => {
        const checked = pendingMultiList.includes(val);
        const row = document.createElement('div');
        row.className = `modal-option ${checked ? 'selected' : ''}`;
        const lbl = document.createElement('span');
        lbl.textContent = val;
        const box = document.createElement('div');
        box.className = 'checkbox-square';
        box.textContent = checked ? '✓' : '';
        row.append(lbl, box);
        row.onclick = (e) => {
          e.stopPropagation();
          if (pendingMultiList.includes(val)) {
            pendingMultiList = pendingMultiList.filter(x => x !== val);
          } else {
            pendingMultiList = [...pendingMultiList, val];
          }
          renderMultiSelectModal(type);
        };
        modalList.appendChild(row);
      });

      let actionsBar = card.querySelector('.multi-select-actions');
      if (!actionsBar) {
        actionsBar = document.createElement('div');
        actionsBar.className = 'multi-select-actions';
        card.appendChild(actionsBar);
      }
      actionsBar.innerHTML = '';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-secondary';
      clearBtn.textContent = 'Reset All';
      clearBtn.onclick = (e) => {
        e.stopPropagation();
        pendingMultiList = [];
        renderMultiSelectModal(type);
      };

      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'btn';
      applyBtn.textContent = 'Apply';
      applyBtn.onclick = (e) => {
        e.stopPropagation();
        const activeState = getActiveModeState();
        if (pendingMultiType === 'category') {
          activeState.cats = [...pendingMultiList];
          activeState.subs = [];
        } else if (pendingMultiType === 'subcategory') {
          activeState.subs = [...pendingMultiList];
        }
        actionsBar.remove();
        syncMainTriggersFromState();
        document.getElementById('custom-select-modal').classList.remove('active');
      };

      actionsBar.append(clearBtn, applyBtn);
      document.getElementById('custom-select-modal').classList.add('active');
    }

    function arrangeQuestionsByMode(items, orderMode) {
      const list = [...items];
      const { cats: selectedCategories, subs: selectedSubCategories } = getActiveModeState();
      if (orderMode === 'shuffle-all') {
        return shuffleArrayDifferentFromOriginal(list);
      }

      const catOrder = selectedCategories.length
        ? selectedCategories
        : [...new Set(list.map(q => q.category).filter(Boolean))];

      const subOrder = selectedSubCategories.length
        ? selectedSubCategories
        : null;

      const arranged = [];

      catOrder.forEach(cat => {
        const catItems = list.filter(q => q.category === cat);
        if (!catItems.length) return;

        if (orderMode === 'random') {
          const subGroups = [...new Set(catItems.map(q => q.subCategory || 'General'))];
          const shuffledSubs = shuffleArrayDifferentFromOriginal(subGroups);
          shuffledSubs.forEach(sub => {
            const groupItems = catItems.filter(q => (q.subCategory || 'General') === sub);
            arranged.push(...shuffleArrayDifferentFromOriginal(groupItems));
          });
        } else {
          if (subOrder && subOrder.length) {
            subOrder.forEach(sub => {
              arranged.push(...catItems.filter(q => q.subCategory === sub));
            });
            const remaining = catItems.filter(q => !subOrder.includes(q.subCategory));
            arranged.push(...remaining);
          } else {
            arranged.push(...catItems);
          }
        }
      });

      const uncategorized = list.filter(q => !catOrder.includes(q.category));
      if (uncategorized.length) {
        arranged.push(...(orderMode === 'random' ? shuffleArrayDifferentFromOriginal(uncategorized) : uncategorized));
      }

      return arranged;
    }

    window.syncCurrentModeCategoryState = syncMainTriggersFromState;

    const origOpenCustomModal = window.openCustomModal;
    window.openCustomModal = function(type) {
      if (type === 'category' || type === 'subcategory') {
        if (examMode === 'classic' && document.getElementById('continue-wrap')?.style.display !== 'none') {
          return;
        }
        const activeState = getActiveModeState();
        if (type === 'subcategory' && !activeState.cats.length) return;
        pendingMultiList = type === 'category' ? [...activeState.cats] : [...activeState.subs];
        renderMultiSelectModal(type);
        return;
      }
      return origOpenCustomModal.apply(this, arguments);
    };

    const origSelectOption = window.selectOption;
    window.selectOption = function(type, item) {
      if (type === 'exam-mode') {
        // Always reset Exam Mode category & sub-category whenever switching modes
        modeStates.exam = { cats: [], subs: [] };
      }
      const result = origSelectOption.apply(this, arguments);
      if (type === 'exam-mode') {
        syncMainTriggersFromState();
        if (examMode === 'classic') {
          checkSavedProgress();
        }
      }
      return result;
    };

    const origCloseModal = window.closeModal;
    window.closeModal = function(e, modalId) {
      if (modalId === 'custom-select-modal') {
        const bar = document.querySelector('#custom-select-modal .multi-select-actions');
        if (bar) bar.remove();
      }
      return origCloseModal.apply(this, arguments);
    };

    const origStartQuiz = window.startQuiz;
    window.startQuiz = function(retake = false) {
      if (!retake && !isCustomPracticeMode && typeof questionBank !== 'undefined') {
        const startingExam = examMode === 'exam' || examMode === 'game';
        const { cats: selectedCategories, subs: selectedSubCategories } = getActiveModeState();
        if (startingExam && (selectedCategories.length > 0 || selectedSubCategories.length > 0)) {
          selections.category = selectedCategories.length === 1
            ? selectedCategories[0]
            : (selectedCategories.length > 1 ? [...selectedCategories] : 'all');
          selections.subcategory = selectedSubCategories.length === 1
            ? selectedSubCategories[0]
            : (selectedSubCategories.length > 1 ? [...selectedSubCategories] : 'all');
        }
        if (!startingExam && (selectedCategories.length > 0 || selectedSubCategories.length > 0)) {
          const filtered = questionBank.filter(q => {
            if (!q || q.type === 'flashcard') return false;
            const matchCat = !selectedCategories.length || selectedCategories.includes(q.category);
            const matchSub = !selectedSubCategories.length || selectedSubCategories.includes(q.subCategory);
            return matchCat && matchSub;
          }).map(sanitizeQuizQuestionItem).filter(Boolean);

          if (!filtered.length) {
            showAlert('No questions found for selected options!');
            return;
          }

          const cloned = filtered.map(q => ({ ...q, choices: q.choices ? [...q.choices] : [] }));
          activeQuestions = arrangeQuestionsByMode(cloned, selections.order);
          if (selections.order === 'random' || selections.order === 'shuffle-all') {
            balanceAndShuffleChoices(activeQuestions);
          }

          const prevOrder = selections.order;
          selections.order = 'sequential';
          const res = origStartQuiz.call(this, true);
          isRetakeMode = false;
          isQuizInProgress = true;
          selections.order = prevOrder;
          // The temporary retake flag is only used to start the already-filtered
          // question list. Re-render the first item with the actual Classic state.
          loadItem();
          return res;
        }
      }
      return origStartQuiz.apply(this, arguments);
    };

    const origOnload = window.onload;
    window.onload = function() {
      if (typeof origOnload === 'function') origOnload.apply(this, arguments);
      loadAllModeStates();
      syncMainTriggersFromState();
      checkSavedProgress();
    };
  })();

// Time Freeze: a Game Mode-only consumable effect. The timer's start timestamp is
// shifted by five seconds, preserving the exact remaining time without changing scoring.
window.activateGameTimeFreeze = function(itemId) {
  if (examMode !== 'game' || !examState || !examState.active || examState.mode !== 'per-question') return false;
  const now = Date.now();
  if (examState.timeFreezeUntil > now) return false;
  const items = typeof window.getActivatedGameItems === 'function' ? window.getActivatedGameItems() : [];
  const target = items.find(item => {
    const id = String(item.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const name = String(item.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return (itemId ? String(item.id) === String(itemId) : false) || id === 'timefreeze' || name === 'timefreeze';
  });
  if (!target || !target.quantity || typeof window.consumeActivatedGameItem !== 'function') return false;
  const remaining = Math.max(0, examState.perQuestionLimit - (now - examState.questionStartedAt));
  if (remaining <= 0 || !window.consumeActivatedGameItem(target.id, 1)) return false;
  examState.timeFreezeItem = { ...target, quantity: Number(target.quantity) || 1 };
  examState.timeFreezeUntil = now + 5000;
  examState.timeFreezeRemaining = remaining;
  if (examState.questionStartedAt > 0) examState.questionStartedAt += 5000;
  else examState.questionStartedAt = examState.timeFreezeUntil;
  if (typeof window.refreshGameActivatedItemsIndicator === 'function') window.refreshGameActivatedItemsIndicator();
  return true;
};

// Inline Game Mode session consumables, rendered beneath the timer.
window.refreshGameActivatedItemsIndicator = function() {
  const wrap = document.getElementById('game-session-items-wrap');
  const list = document.getElementById('game-session-items');
  if (!wrap || !list) return;
  const isGameSession = examMode === 'game' && !!(examState && examState.active);
  const items = typeof window.getActivatedGameItems === 'function' ? window.getActivatedGameItems() : [];
  const freezeActive = !!(examState && examState.timeFreezeUntil > Date.now());
  const freezeSnapshot = freezeActive && examState.timeFreezeItem ? { ...examState.timeFreezeItem, quantity: 0 } : null;
  const timeFreezeInInventory = items.some(item => String(item.id || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'timefreeze' || String(item.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'timefreeze');
  if (freezeSnapshot && !timeFreezeInInventory) items.push(freezeSnapshot);
  list.replaceChildren();
  if (isGameSession) items.forEach(item => {
    const normalizedId = String(item.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedName = String(item.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalizedId !== 'timefreeze' && normalizedName !== 'timefreeze') return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'game-session-item-button';
    button.title = `Use ${item.name || 'item'}`;
    button.setAttribute('aria-label', `Use ${item.name || 'item'}`);
    const art = document.createElement('span'); art.className = 'game-session-item-art';
    if (item.image) { const img = document.createElement('img'); img.src = item.image; img.alt = ''; art.appendChild(img); }
    const label = document.createElement('span'); label.className = 'game-session-item-label'; label.textContent = item.name || 'Item';
    button.append(art);
    if (Number(item.quantity) > 1) { const count = document.createElement('span'); count.className = 'game-session-item-count'; count.textContent = `×${item.quantity}`; button.appendChild(count); }
    button.append(label);
    const freezeCountdown = document.createElement('span');
    freezeCountdown.className = 'game-session-item-freeze-countdown';
    const freezeActive = examState.timeFreezeUntil > Date.now() && (String(item.id || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'timefreeze' || String(item.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'timefreeze');
    if (freezeActive) freezeCountdown.textContent = `${Math.ceil((examState.timeFreezeUntil - Date.now()) / 1000)}s`;
    art.append(freezeCountdown);
    button.disabled = freezeActive || Number(item.quantity) <= 0;
    if (freezeActive) button.classList.add('is-active');
    button.addEventListener('click', () => { if (!freezeActive && Number(item.quantity) > 0) window.activateGameTimeFreeze(item.id); });
    list.appendChild(button);
  });
  wrap.hidden = !isGameSession || list.children.length === 0;
};

// Legacy modal functions are retained as harmless compatibility shims for old callers.
window.openGameActivatedItems = function() { window.refreshGameActivatedItemsIndicator(); };
window.closeGameActivatedItems = function() {};
window.addEventListener('game-activated-items-changed', () => window.refreshGameActivatedItemsIndicator());
window.addEventListener('keydown', event => { if (event.key === 'Escape') window.closeGameActivatedItems(); });


// Narrow wallet bridge for Game Mode only. Balance and ledger are saved together.
window.getAvCoinBalance = function() { return Math.max(0, Number(avStateToday().balance) || 0); };
window.getAvCoinWalletSnapshot = function() {
  const state = avStateToday();
  return {
    balance: Math.max(0, Number(state.balance) || 0),
    totalEarned: Math.max(0, Number(state.totalEarned) || 0),
    totalSpent: Math.max(0, Number(state.totalSpent) || 0),
    transactions: Array.isArray(state.transactions) ? state.transactions.map(entry => ({ ...entry })) : []
  };
};
window.spendAvCoins = function(amount, details) {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  const state = avStateToday();
  if (!cost || Number(state.balance || 0) < cost) return false;
  state.balance = Number(state.balance || 0) - cost;
  appendAvCoinTransaction(state, {
    ...(details && typeof details === 'object' ? details : {}),
    type: 'spent',
    amount: cost
  });
  if (!writeAvCoinState(state)) return false;
  updateAvCoinDisplay();
  return true;
};
window.refundAvCoins = function(amount, options) {
  const refund = Math.max(0, Math.floor(Number(amount) || 0));
  if (!refund) return false;
  const state = avStateToday();
  state.balance = Math.max(0, Number(state.balance || 0)) + refund;
  const removeId = options && typeof options === 'object' ? String(options.removeTransactionId || '') : '';
  if (removeId) {
    const transactions = Array.isArray(state.transactions) ? state.transactions : [];
    const rolledBack = transactions.find(entry => String(entry.id) === removeId);
    if (rolledBack && rolledBack.type === 'spent') state.totalSpent = Math.max(0, Number(state.totalSpent || 0) - Number(rolledBack.amount || 0));
    state.transactions = transactions.filter(entry => String(entry.id) !== removeId);
  }
  if (!writeAvCoinState(state)) return false;
  updateAvCoinDisplay();
  return true;
};
window.creditAvCoins = function(amount, details) {
  const credit = Math.max(0, Math.floor(Number(amount) || 0));
  if (!credit) return false;
  const state = avStateToday();
  state.balance = Math.max(0, Number(state.balance || 0)) + credit;
  appendAvCoinTransaction(state, {
    ...(details && typeof details === 'object' ? details : {}),
    type: 'earned',
    source: details && details.source ? details.source : 'Item Sale',
    description: details && details.description ? details.description : 'Item Sale',
    amount: credit
  });
  if (!writeAvCoinState(state)) return false;
  updateAvCoinDisplay();
  return true;
};
