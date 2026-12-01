
(function initRecallMode() {
  'use strict';

  const RECALL_PROGRESS_KEY = 'quizReviewerRecallSavedSession';
  const RECALL_RESULTS_KEY = 'quizReviewerRecallResults';
  let recallSession = null;
  let recallDisplayIndex = 0;
  let recallTransitionTimer = null;
  let currentRecallResult = null;
  let recallReviewItems = [];
  let recallReviewIndex = 0;
  let recallReviewTitle = 'Knew It Review';

  function safeReadJSON(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (e) { return fallback; }
  }

  function readRecallResults() {
    const value = safeReadJSON(RECALL_RESULTS_KEY, []);
    return Array.isArray(value) ? value : [];
  }

  function safeWriteJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  function hasSavedRecallProgress() {
    const saved = safeReadJSON(RECALL_PROGRESS_KEY, null);
    return !!(saved && Array.isArray(saved.questions) && saved.questions.length && Array.isArray(saved.ratings));
  }

  function syncRecallEntryButtons() {
    const startButton = document.getElementById('start-btn');
    const continueWrap = document.getElementById('continue-recall-wrap');
    if (!startButton || !continueWrap) return;
    const isRecall = examMode === 'recall';
    const hasSaved = isRecall && hasSavedRecallProgress();
    continueWrap.style.display = hasSaved ? 'block' : 'none';
    if (isRecall) {
      startButton.textContent = 'Start Recall';
      startButton.style.display = hasSaved ? 'none' : '';
    }
  }

  function snapshotRecallQuestion(item) {
    return {
      type: 'quiz',
      question: String(item.question || ''),
      correctAnswer: String(item.correctAnswer || ''),
      category: String(item.category || 'General'),
      subCategory: String(item.subCategory || 'General'),
      explanation: String(item.explanation || item.answerExplanation || ''),
      notes: String(item.notes || '')
    };
  }

  function selectionArray(value) {
    if (value === 'all' || value === null || value === undefined || value === '') return [];
    return Array.isArray(value) ? value.filter(Boolean) : [value];
  }

  function orderRecallQuestions(items) {
    const list = [...items];
    const orderMode = selections.order || 'random';
    if (orderMode === 'shuffle-all') return shuffleArrayDifferentFromOriginal(list);

    const selectedCategories = selectionArray(selections.category);
    const selectedSubCategories = selectionArray(selections.subcategory);
    const categoryOrder = selectedCategories.length
      ? selectedCategories
      : [...new Set(list.map(q => q.category).filter(Boolean))];
    const arranged = [];

    categoryOrder.forEach(category => {
      const categoryItems = list.filter(q => q.category === category);
      if (!categoryItems.length) return;
      if (orderMode === 'random') {
        const groups = [...new Set(categoryItems.map(q => q.subCategory || 'General'))];
        shuffleArrayDifferentFromOriginal(groups).forEach(subCategory => {
          const groupItems = categoryItems.filter(q => (q.subCategory || 'General') === subCategory);
          arranged.push(...shuffleArrayDifferentFromOriginal(groupItems));
        });
      } else if (selectedSubCategories.length) {
        selectedSubCategories.forEach(subCategory => {
          arranged.push(...categoryItems.filter(q => q.subCategory === subCategory));
        });
        arranged.push(...categoryItems.filter(q => !selectedSubCategories.includes(q.subCategory)));
      } else {
        arranged.push(...categoryItems);
      }
    });

    const included = new Set(arranged);
    const leftovers = list.filter(q => !included.has(q));
    if (leftovers.length) arranged.push(...(orderMode === 'random' ? shuffleArrayDifferentFromOriginal(leftovers) : leftovers));
    return arranged;
  }

  function buildRecallQuestions() {
    if (typeof questionBank === 'undefined' || !Array.isArray(questionBank)) return [];
    const categories = selectionArray(selections.category);
    const subCategories = selectionArray(selections.subcategory);
    const filtered = questionBank.filter(item => {
      if (!item || item.type !== 'quiz') return false;
      if (categories.length && !categories.includes(item.category)) return false;
      if (subCategories.length && !subCategories.includes(item.subCategory)) return false;
      return true;
    }).map(sanitizeQuizQuestionItem).filter(Boolean).map(snapshotRecallQuestion);
    return orderRecallQuestions(filtered);
  }

  function createRecallSession(questions, retryOf = null) {
    if (recallTransitionTimer) { clearTimeout(recallTransitionTimer); recallTransitionTimer = null; }
    recallSession = {
      sessionId: `recall-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      questions: questions.map(snapshotRecallQuestion),
      currentIndex: 0,
      ratings: questions.map(() => null),
      revealed: false,
      retryOf,
      startedAt: Date.now()
    };
    recallDisplayIndex = 0;
    saveRecallProgress();
    enterRecallQuestionScreen();
  }

  function startRecall() {
    if (hasSavedRecallProgress()) {
      showAlert('You have saved Recall progress. Choose Continue Recall to resume it.');
      syncRecallEntryButtons();
      return;
    }
    const questions = buildRecallQuestions();
    if (!questions.length) {
      showAlert('No quiz questions found for the selected category/sub-category.');
      return;
    }
    createRecallSession(questions, null);
  }

  function continueRecall() {
    const saved = safeReadJSON(RECALL_PROGRESS_KEY, null);
    if (!saved || !Array.isArray(saved.questions) || !saved.questions.length || !Array.isArray(saved.ratings)) {
      syncRecallEntryButtons();
      showAlert('No saved Recall progress was found.');
      return;
    }
    const questions = saved.questions.map(sanitizeQuizQuestionItem).filter(Boolean).map(snapshotRecallQuestion);
    if (!questions.length) {
      localStorage.removeItem(RECALL_PROGRESS_KEY);
      syncRecallEntryButtons();
      showAlert('The saved Recall session could not be restored. Please start a new Recall session.');
      return;
    }
    const ratings = questions.map((q, index) => ['knew', 'review'].includes(saved.ratings[index]) ? saved.ratings[index] : null);
    let currentIndex = Math.max(0, Math.min(Number(saved.currentIndex) || 0, questions.length));
    while (currentIndex < questions.length && ratings[currentIndex]) currentIndex++;
    recallSession = {
      sessionId: String(saved.sessionId || `recall-${Date.now()}`),
      questions,
      currentIndex,
      ratings,
      revealed: !!saved.revealed && currentIndex < questions.length,
      retryOf: saved.retryOf || null,
      startedAt: Number(saved.startedAt) || Date.now()
    };
    if (currentIndex >= questions.length && ratings.every(Boolean)) {
      completeRecallSession();
      return;
    }
    recallDisplayIndex = currentIndex;
    enterRecallQuestionScreen();
  }

  function saveRecallProgress() {
    if (!recallSession || !Array.isArray(recallSession.questions) || !recallSession.questions.length) return;
    safeWriteJSON(RECALL_PROGRESS_KEY, {
      sessionId: recallSession.sessionId,
      questions: recallSession.questions,
      currentIndex: recallSession.currentIndex,
      ratings: recallSession.ratings,
      revealed: !!recallSession.revealed,
      retryOf: recallSession.retryOf,
      startedAt: recallSession.startedAt,
      updatedAt: Date.now()
    });
    syncRecallEntryButtons();
  }

  function ensureRecallPanel() {
    let panel = document.getElementById('recall-panel');
    if (panel) return panel;
    const questionText = document.getElementById('question-text');
    if (!questionText) return null;
    panel = document.createElement('div');
    panel.id = 'recall-panel';
    panel.innerHTML = `
      <button type="button" id="recall-reveal-btn" class="btn">Reveal Answer</button>
      <div id="recall-answer-card" class="recall-answer-card">
        <span class="recall-answer-label">Correct Answer</span>
        <div id="recall-answer-text" class="recall-answer-text"></div>
        <div id="recall-explanation" class="recall-explanation" style="display:none;"><strong>Explanation</strong><div id="recall-explanation-text"></div></div>
      </div>
      <div id="recall-rating-wrap" style="display:none;gap:9px;">
        <div class="recall-rating-prompt">How well did you recall it?</div>
        <div class="recall-rating-row visible">
          <button type="button" class="recall-rating-btn knew" id="recall-knew-btn">Knew It</button>
          <button type="button" class="recall-rating-btn review" id="recall-review-btn">Need to Review</button>
        </div>
      </div>
      <div id="recall-recorded-rating" class="recall-recorded-rating"></div>
      <div class="recall-navigation">
        <button type="button" id="recall-prev-btn" class="btn btn-secondary" style="display:none;">Previous</button>
        <button type="button" id="recall-next-btn" class="btn" style="display:none;">Next</button>
      </div>`;
    questionText.insertAdjacentElement('afterend', panel);
    document.getElementById('recall-reveal-btn').addEventListener('click', revealRecallAnswer);
    document.getElementById('recall-knew-btn').addEventListener('click', () => rateRecall('knew'));
    document.getElementById('recall-review-btn').addEventListener('click', () => rateRecall('review'));
    return panel;
  }

  function setRichRecallContent(element, value) {
    const cleaned = cleanMathText(String(value || ''));
    if (/<(table|thead|tbody|tr|th|td|ul|ol|li|p|h[1-6]|strong|b|em|i|br)\b/i.test(cleaned)) {
      element.innerHTML = sanitizeHtmlFragment(cleaned);
    } else {
      element.textContent = cleaned;
    }
    typesetMathElements([element]);
  }

  function recallExplanationFor(item) {
    return item.explanation || item.answerExplanation || item.notes || '';
  }

  function enterRecallQuestionScreen() {
    if (!recallSession) return;
    const quizScreen = document.getElementById('quiz-screen');
    quizScreen.classList.add('recall-mode-active');
    const panel = ensureRecallPanel();
    if (!panel) return;
    showScreen('quiz-screen');
    renderRecallQuestion();
  }

  function renderRecallQuestion() {
    if (!recallSession) return;
    const total = recallSession.questions.length;
    if (recallDisplayIndex >= total) {
      completeRecallSession();
      return;
    }
    const index = Math.max(0, Math.min(recallDisplayIndex, total - 1));
    const item = recallSession.questions[index];
    const rating = recallSession.ratings[index];
    const isHistorical = !!rating;
    const isCurrent = index === recallSession.currentIndex && !isHistorical;
    const revealed = isHistorical || (isCurrent && recallSession.revealed);
    const quizScreen = document.getElementById('quiz-screen');
    quizScreen.classList.add('recall-mode-active');
    document.getElementById('session-title').textContent = 'Recall Mode';
    document.getElementById('question-tracker').textContent = `${isHistorical ? 'Reviewing' : 'Recall'} ${index + 1} / ${total}`;
    const progress = Math.round(((index + 1) / total) * 100);
    document.getElementById('progress-bar').style.width = `${progress}%`;
    document.getElementById('progress-bar').setAttribute('aria-valuenow', String(progress));
    const questionElement = document.getElementById('question-text');
    setRichRecallContent(questionElement, item.question);
    document.getElementById('category-badge').style.display = 'none';
    document.getElementById('options-container').style.display = 'none';
    document.getElementById('options-container').replaceChildren();
    document.getElementById('notes-only-container').style.display = 'none';
    document.getElementById('feedback-message').style.display = 'none';
    document.getElementById('answer-explanation').classList.remove('visible');
    document.getElementById('mode-selector-box').style.display = 'none';
    document.getElementById('current-streak-counter').style.display = 'none';
    document.getElementById('add-current-custom-btn').style.display = 'none';
    document.getElementById('view-notes-btn').style.display = 'none';
    document.getElementById('exam-timer-panel').style.display = 'none';
    document.getElementById('quiz-screen').querySelector('.home-btn').style.display = '';

    const panel = ensureRecallPanel();
    const answerCard = document.getElementById('recall-answer-card');
    const answerText = document.getElementById('recall-answer-text');
    const explanationBlock = document.getElementById('recall-explanation');
    const explanationText = document.getElementById('recall-explanation-text');
    const revealButton = document.getElementById('recall-reveal-btn');
    const ratingWrap = document.getElementById('recall-rating-wrap');
    const recorded = document.getElementById('recall-recorded-rating');

    panel.classList.remove('recall-transition-out');
    questionElement.classList.remove('recall-transition-out');
    answerCard.classList.toggle('visible', revealed);
    revealButton.style.display = revealed ? 'none' : 'block';
    ratingWrap.style.display = isCurrent && revealed ? 'grid' : 'none';
    recorded.className = 'recall-recorded-rating';
    recorded.style.display = isHistorical ? 'block' : 'none';
    if (isHistorical) {
      recorded.classList.add('visible', rating);
      recorded.textContent = rating === 'knew' ? 'Previously rated: Knew It' : 'Previously rated: Need to Review';
    }

    panel.style.display = 'grid';
    setRichRecallContent(answerText, item.correctAnswer || 'Answer not provided in this question.');
    const explanation = recallExplanationFor(item);
    explanationBlock.style.display = revealed && explanation ? 'block' : 'none';
    if (explanation) setRichRecallContent(explanationText, explanation);
    document.getElementById('recall-knew-btn').disabled = !isCurrent || !revealed;
    document.getElementById('recall-review-btn').disabled = !isCurrent || !revealed;
    document.getElementById('recall-prev-btn').style.display = index > 0 ? 'inline-flex' : 'none';
    document.getElementById('recall-next-btn').style.display = isHistorical ? 'inline-flex' : 'none';
    document.getElementById('recall-next-btn').textContent = index + 1 === recallSession.currentIndex ? 'Return to Current' : 'Next';
    typesetMathElements([questionElement, answerText, explanationText]);
  }

  function revealRecallAnswer() {
    if (!recallSession || recallDisplayIndex !== recallSession.currentIndex || recallSession.ratings[recallDisplayIndex]) return;
    recallSession.revealed = true;
    saveRecallProgress();
    renderRecallQuestion();
  }

  function rateRecall(rating) {
    if (!recallSession || !['knew', 'review'].includes(rating)) return;
    const index = recallSession.currentIndex;
    if (recallDisplayIndex !== index || recallSession.ratings[index] || !recallSession.revealed) return;
    recallSession.ratings[index] = rating;
    recallSession.currentIndex = index + 1;
    recallSession.revealed = false;
    recallDisplayIndex = Math.min(recallSession.currentIndex, recallSession.questions.length - 1);
    const panel = document.getElementById('recall-panel');
    const questionElement = document.getElementById('question-text');
    panel.classList.add('recall-transition-out');
    questionElement.classList.add('recall-transition-out');
    saveRecallProgress();
    if (recallTransitionTimer) clearTimeout(recallTransitionTimer);
    recallTransitionTimer = setTimeout(() => {
      recallTransitionTimer = null;
      if (!recallSession) return;
      if (recallSession.currentIndex >= recallSession.questions.length) completeRecallSession();
      else renderRecallQuestion();
    }, 250);
  }

  function recallPrevious() {
    if (!recallSession || recallDisplayIndex <= 0) return;
    recallDisplayIndex--;
    renderRecallQuestion();
  }

  function recallNext() {
    if (!recallSession) return;
    if (recallDisplayIndex < recallSession.currentIndex) {
      recallDisplayIndex++;
      renderRecallQuestion();
    }
  }

  function completeRecallSession() {
    if (!recallSession) return;
    if (recallTransitionTimer) { clearTimeout(recallTransitionTimer); recallTransitionTimer = null; }
    const items = recallSession.questions.map((question, index) => ({ question: snapshotRecallQuestion(question), rating: recallSession.ratings[index] }))
      .filter(entry => entry.rating === 'knew' || entry.rating === 'review');
    const knewIt = items.filter(entry => entry.rating === 'knew').length;
    const needReview = items.filter(entry => entry.rating === 'review').length;
    const result = {
      id: recallSession.sessionId,
      completedAt: Date.now(),
      retryOf: recallSession.retryOf || null,
      items,
      totalReviewed: items.length,
      knewIt,
      needReview,
      recallRate: items.length ? Math.round((knewIt / items.length) * 100) : 0
    };
    const history = readRecallResults();
    if (!history.some(entry => entry && entry.id === result.id)) {
      history.push(result);
      safeWriteJSON(RECALL_RESULTS_KEY, history);
    }
    currentRecallResult = result;
    recallSession = null;
    recallDisplayIndex = 0;
    try { localStorage.removeItem(RECALL_PROGRESS_KEY); } catch(e) {}
    document.getElementById('quiz-screen').classList.remove('recall-mode-active');
    renderRecallResults(result);
  }

  function ensureRecallScreens() {
    const container = document.querySelector('.container') || document.body;
    if (!document.getElementById('recall-results-screen')) {
      const results = document.createElement('div');
      results.id = 'recall-results-screen';
      results.className = 'screen';
      results.innerHTML = `
        <div class="recall-screen-heading"><h2>Recall Results</h2><p id="recall-results-subtitle">Session Completed</p></div>
        <div class="recall-result-grid">
          <button type="button" class="recall-result-tile knew" id="recall-knew-tile"><span class="tile-label">Knew It</span><strong id="recall-knew-count">0</strong><small>Tap to review</small></button>
          <button type="button" class="recall-result-tile review" id="recall-need-review-tile"><span class="tile-label">Need to Review</span><strong id="recall-need-review-count">0</strong><small>Tap to review</small></button>
          <div class="recall-result-tile"><span class="tile-label">Total Reviewed</span><strong id="recall-total-count">0</strong><small>Questions</small></div>
          <div class="recall-result-tile"><span class="tile-label">Recall Rate</span><strong id="recall-rate-count">0%</strong><small id="recall-rate-caption">Knew It / Total Reviewed</small></div>
        </div>
        <div class="recall-result-actions">
          <button type="button" class="btn recall-retry-btn" id="recall-retry-btn">Retry Need to Review</button>
          <button type="button" class="btn" id="recall-finish-btn">Finish Recall</button>
        </div>`;
      container.appendChild(results);
      document.getElementById('recall-knew-tile').addEventListener('click', () => openRecallFilteredReview('knew'));
      document.getElementById('recall-need-review-tile').addEventListener('click', () => openRecallFilteredReview('review'));
      document.getElementById('recall-retry-btn').addEventListener('click', retryRecallNeedReview);
      document.getElementById('recall-finish-btn').addEventListener('click', finishRecall);
    }
    if (!document.getElementById('recall-review-screen')) {
      const review = document.createElement('div');
      review.id = 'recall-review-screen';
      review.className = 'screen';
      review.innerHTML = `
        <div class="header-box"><h3 id="recall-review-heading">Knew It Review</h3></div>
        <div class="recall-review-topline"><span id="recall-review-counter">1 / 1</span></div>
        <div class="recall-review-progress"><span id="recall-review-progress-fill" style="width:100%"></span></div>
        <div id="recall-review-question" class="recall-review-question"></div>
        <div id="recall-review-answer" class="recall-review-answer"><span class="answer-label">Correct Answer</span><div id="recall-review-answer-text"></div><div id="recall-review-explanation" class="recall-review-explanation" style="display:none;"><strong>Explanation</strong><div id="recall-review-explanation-text"></div></div></div>
        <div id="recall-review-rating" class="recall-review-rating knew">Previously rated: Knew It</div>
        <div class="recall-review-nav"><button type="button" class="btn btn-secondary" id="recall-review-prev">Previous</button><button type="button" class="btn" id="recall-review-next">Next</button></div>
        <button type="button" class="btn btn-outline" id="recall-back-results">Back to Results</button>`;
      container.appendChild(review);
      document.getElementById('recall-review-prev').addEventListener('click', () => moveRecallFilteredReview(-1));
      document.getElementById('recall-review-next').addEventListener('click', () => moveRecallFilteredReview(1));
      document.getElementById('recall-back-results').addEventListener('click', backToRecallResults);
    }
  }

  function renderRecallResults(result) {
    ensureRecallScreens();
    currentRecallResult = result;
    document.getElementById('recall-results-subtitle').textContent = result.retryOf ? 'Retry Session Completed' : 'Session Completed';
    document.getElementById('recall-knew-count').textContent = result.knewIt;
    document.getElementById('recall-need-review-count').textContent = result.needReview;
    document.getElementById('recall-total-count').textContent = result.totalReviewed;
    document.getElementById('recall-rate-count').textContent = `${result.recallRate}%`;
    document.getElementById('recall-rate-caption').textContent = `${result.knewIt} / ${result.totalReviewed} Knew It`;
    const retry = document.getElementById('recall-retry-btn');
    retry.style.display = result.needReview > 0 ? 'block' : 'none';
    showScreen('recall-results-screen');
  }

  function openRecallFilteredReview(kind) {
    if (!currentRecallResult) return;
    recallReviewItems = currentRecallResult.items.filter(entry => entry.rating === kind);
    recallReviewTitle = kind === 'knew' ? 'Knew It Review' : 'Need to Review';
    recallReviewIndex = 0;
    ensureRecallScreens();
    renderRecallFilteredReview();
    showScreen('recall-review-screen');
  }

  function renderRecallFilteredReview() {
    const total = recallReviewItems.length;
    const title = recallReviewTitle;
    document.getElementById('recall-review-heading').textContent = title;
    if (!total) {
      document.getElementById('recall-review-counter').textContent = '0 / 0';
      document.getElementById('recall-review-question').textContent = 'No questions in this group.';
      document.getElementById('recall-review-answer-text').textContent = '';
      document.getElementById('recall-review-explanation').style.display = 'none';
      document.getElementById('recall-review-rating').style.display = 'none';
      document.getElementById('recall-review-progress-fill').style.width = '0%';
      document.getElementById('recall-review-prev').style.display = 'none';
      document.getElementById('recall-review-next').style.display = 'none';
      const emptyNav = document.querySelector('#recall-review-screen .recall-review-nav');
      if (emptyNav) { emptyNav.style.display = 'none'; emptyNav.classList.remove('single-nav'); }
      return;
    }
    recallReviewIndex = Math.max(0, Math.min(recallReviewIndex, total - 1));
    const entry = recallReviewItems[recallReviewIndex];
    const item = entry.question;
    document.getElementById('recall-review-counter').textContent = `${recallReviewIndex + 1} / ${total}`;
    document.getElementById('recall-review-progress-fill').style.width = `${Math.round(((recallReviewIndex + 1) / total) * 100)}%`;
    setRichRecallContent(document.getElementById('recall-review-question'), item.question);
    setRichRecallContent(document.getElementById('recall-review-answer-text'), item.correctAnswer || 'Answer not provided in this question.');
    const explanation = recallExplanationFor(item);
    document.getElementById('recall-review-explanation').style.display = explanation ? 'block' : 'none';
    if (explanation) setRichRecallContent(document.getElementById('recall-review-explanation-text'), explanation);
    const rating = document.getElementById('recall-review-rating');
    rating.style.display = 'block';
    rating.className = `recall-review-rating ${entry.rating}`;
    rating.textContent = entry.rating === 'knew' ? 'Previously rated: Knew It' : 'Previously rated: Need to Review';
    const reviewPrev = document.getElementById('recall-review-prev');
    const reviewNext = document.getElementById('recall-review-next');
    const reviewNav = document.querySelector('#recall-review-screen .recall-review-nav');
    const hasPrevious = recallReviewIndex > 0;
    const hasNext = recallReviewIndex < total - 1;
    const visibleNavCount = Number(hasPrevious) + Number(hasNext);
    reviewPrev.style.display = hasPrevious ? 'flex' : 'none';
    reviewNext.style.display = hasNext ? 'flex' : 'none';
    if (reviewNav) {
      reviewNav.style.display = visibleNavCount ? 'grid' : 'none';
      reviewNav.classList.toggle('single-nav', visibleNavCount === 1);
    }
    reviewPrev.classList.toggle('btn-outline', visibleNavCount === 1 && hasPrevious);
    reviewNext.classList.toggle('btn-outline', visibleNavCount === 1 && hasNext);
  }

  function moveRecallFilteredReview(delta) {
    const next = recallReviewIndex + delta;
    if (next < 0 || next >= recallReviewItems.length) return;
    recallReviewIndex = next;
    renderRecallFilteredReview();
  }

  function backToRecallResults() {
    if (currentRecallResult) renderRecallResults(currentRecallResult);
  }

  function retryRecallNeedReview() {
    if (!currentRecallResult) return;
    const questions = currentRecallResult.items.filter(entry => entry.rating === 'review').map(entry => entry.question);
    if (!questions.length) return;
    createRecallSession(questions, currentRecallResult.id);
  }

  function finishRecall() {
    if (recallTransitionTimer) { clearTimeout(recallTransitionTimer); recallTransitionTimer = null; }
    recallSession = null;
    recallDisplayIndex = 0;
    try { localStorage.removeItem(RECALL_PROGRESS_KEY); } catch(e) {}
    document.getElementById('quiz-screen').classList.remove('recall-mode-active');
    showScreen('home-screen');
    if (typeof checkSavedProgress === 'function') checkSavedProgress();
    syncRecallEntryButtons();
    updateCustomSetBadges();
  }

  function activateRecallModeFromSelector() {
    const previousMode = examMode;
    if (previousMode === 'recall') {
      document.getElementById('custom-select-modal').classList.remove('active');
      syncRecallEntryButtons();
      return;
    }
    if (previousMode === 'exam') {
      selections.order = classicOrderPreference;
      const selectedOrder = optionsConfig.order.find(option => option.value === selections.order) || optionsConfig.order[0];
      document.getElementById('order-trigger').textContent = selectedOrder.label;
    } else {
      classicOrderPreference = selections.order;
    }
    examMode = 'recall';
    // Recall must restore the Sub-Category control hidden by Game Mode.
    // This is Recall-only; Game Mode retains its intentional hidden state.
    const recallSubcategoryTrigger = document.getElementById('subcategory-trigger');
    const recallSubcategoryGroup = recallSubcategoryTrigger && recallSubcategoryTrigger.closest('.form-group');
    if (recallSubcategoryGroup) recallSubcategoryGroup.style.display = '';
    if (recallSubcategoryTrigger) {
      recallSubcategoryTrigger.style.display = '';
      recallSubcategoryTrigger.classList.remove('disabled');
    }
    // Explicitly clear Game Mode home widgets on Recall transition.
    if (typeof window.syncGameModeHomeVisibility === 'function') window.syncGameModeHomeVisibility();
    syncHomeStudyButtons();
    document.getElementById('exam-mode-trigger').textContent = 'Recall';
    document.getElementById('exam-timer-group').style.display = 'none';
    document.getElementById('exam-duration-group').style.display = 'none';
    const orderTrigger = document.getElementById('order-trigger');
    orderTrigger.classList.remove('exam-locked');
    orderTrigger.setAttribute('aria-disabled', 'false');
    orderTrigger.setAttribute('tabindex', '0');
    if (typeof syncCurrentModeCategoryState === 'function') syncCurrentModeCategoryState();
    if (typeof syncContinueLockControls === 'function') syncContinueLockControls(false);
    if (typeof syncReviewEntryButtons === 'function') syncReviewEntryButtons(false);
    const streakToggle = document.getElementById('streak-setting-toggle');
    if (streakToggle) streakToggle.checked = false;
    setStreakToggleLocked(true, 'Streak is unavailable in Recall Mode.');
    updateStreakDashboardButton();
    updateStreakUI();
    document.getElementById('custom-select-modal').classList.remove('active');
    syncRecallEntryButtons();
  }

  function exitRecallPresentation() {
    const quizScreen = document.getElementById('quiz-screen');
    if (quizScreen) quizScreen.classList.remove('recall-mode-active');
    const panel = document.getElementById('recall-panel');
    if (panel) panel.style.display = 'none';
    const categoryBadge = document.getElementById('category-badge');
    if (categoryBadge) categoryBadge.style.display = '';
    const feedback = document.getElementById('feedback-message');
    if (feedback) feedback.style.display = '';
    const streakCounter = document.getElementById('current-streak-counter');
    if (streakCounter) streakCounter.style.display = '';
    const questionElement = document.getElementById('question-text');
    if (questionElement) questionElement.classList.remove('recall-transition-out');
    if (panel) panel.classList.remove('recall-transition-out');
  }

  // Add the Recall option to the existing mode selector, without replacing its UI.
  if (!optionsConfig['exam-mode'].some(option => option.value === 'recall')) {
    optionsConfig['exam-mode'].push({ label: 'Recall', value: 'recall' });
  }

  // Add a parallel Continue Recall action with the same icon and delete control as Classic.
  const continueWrap = document.getElementById('continue-wrap');
  if (continueWrap && !document.getElementById('continue-recall-wrap')) {
    const recallWrap = document.createElement('div');
    recallWrap.id = 'continue-recall-wrap';
    recallWrap.className = 'continue-wrap';
    recallWrap.style.display = 'none';
    recallWrap.innerHTML = `
      <button id="continue-recall-btn" type="button" class="btn btn-warning" onclick="continueRecall()">Continue Recall <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6M3 12h12"/></svg></button>
      <button id="delete-continue-recall-btn" class="continue-delete-btn" type="button" aria-label="Delete saved Recall progress" title="Delete saved Recall progress">×</button>`;
    continueWrap.insertAdjacentElement('afterend', recallWrap);
  }

  // Keep Recall deletion separate from Classic saved progress.
  if (!document.getElementById('delete-recall-progress-modal')) {
    const recallDeleteModal = document.createElement('div');
    recallDeleteModal.id = 'delete-recall-progress-modal';
    recallDeleteModal.className = 'modal-overlay';
    recallDeleteModal.setAttribute('role', 'dialog');
    recallDeleteModal.setAttribute('aria-modal', 'true');
    recallDeleteModal.setAttribute('aria-labelledby', 'delete-recall-progress-title');
    recallDeleteModal.innerHTML = `
      <div class="custom-modal-card" style="padding:22px;">
        <h3 id="delete-recall-progress-title" style="margin-bottom:10px;color:var(--navy);">Delete saved Recall progress?</h3>
        <p style="line-height:1.55;color:var(--text-muted);margin-bottom:18px;">Your saved Recall session will be removed. You can start a new Recall session afterward.</p>
        <div style="display:flex;gap:10px;">
          <button type="button" class="btn btn-secondary" id="cancel-delete-recall-progress" style="flex:1;">Cancel</button>
          <button type="button" class="btn btn-danger" id="confirm-delete-recall-progress" style="flex:1;">Delete</button>
        </div>
      </div>`;
    (document.querySelector('.container') || document.body).appendChild(recallDeleteModal);

    recallDeleteModal.addEventListener('click', event => {
      if (event.target === recallDeleteModal) recallDeleteModal.classList.remove('active');
    });
    document.getElementById('delete-continue-recall-btn')?.addEventListener('click', () => {
      recallDeleteModal.classList.add('active');
    });
    document.getElementById('cancel-delete-recall-progress').addEventListener('click', () => {
      recallDeleteModal.classList.remove('active');
    });
    document.getElementById('confirm-delete-recall-progress').addEventListener('click', () => {
      if (recallTransitionTimer) { clearTimeout(recallTransitionTimer); recallTransitionTimer = null; }
      try { localStorage.removeItem(RECALL_PROGRESS_KEY); } catch (e) {}
      recallSession = null;
      recallDisplayIndex = 0;
      recallDeleteModal.classList.remove('active');
      syncRecallEntryButtons();
    });
  }

  ensureRecallScreens();
  ensureRecallPanel();
  document.getElementById('recall-panel').style.display = 'none';
  document.getElementById('recall-prev-btn')?.addEventListener('click', recallPrevious);
  document.getElementById('recall-next-btn')?.addEventListener('click', recallNext);

  const originalSelectOption = window.selectOption;
  window.selectOption = function(type, item) {
    if (type === 'exam-mode' && item && item.value === 'recall') {
      activateRecallModeFromSelector();
      return;
    }
    const result = originalSelectOption.apply(this, arguments);
    if (type === 'order' && examMode === 'recall') classicOrderPreference = item.value;
    if (type === 'exam-mode') syncRecallEntryButtons();
    return result;
  };

  const originalStartQuiz = window.startQuiz;
  window.startQuiz = function(retake = false) {
    if (!retake && examMode === 'recall' && !isCustomPracticeMode) {
      startRecall();
      return;
    }
    exitRecallPresentation();
    return originalStartQuiz.apply(this, arguments);
  };

  const originalContinueQuiz = window.continueQuiz;
  window.continueQuiz = function() {
    exitRecallPresentation();
    return originalContinueQuiz.apply(this, arguments);
  };

  const originalGoToHome = window.goToHome;
  window.goToHome = function() {
    if (examMode === 'recall' && recallSession) {
      if (recallTransitionTimer) { clearTimeout(recallTransitionTimer); recallTransitionTimer = null; }
      saveRecallProgress();
      recallDisplayIndex = recallSession.currentIndex;
    }
    exitRecallPresentation();
    const result = originalGoToHome.apply(this, arguments);
    syncRecallEntryButtons();
    return result;
  };

  const originalPrevQuestion = window.prevQuestion;
  window.prevQuestion = function() {
    if (examMode === 'recall' && recallSession) return recallPrevious();
    return originalPrevQuestion.apply(this, arguments);
  };

  const originalNextQuestion = window.nextQuestion;
  window.nextQuestion = function() {
    if (examMode === 'recall' && recallSession) return recallNext();
    return originalNextQuestion.apply(this, arguments);
  };

  const originalStartCustomQuiz = window.startCustomQuiz;
  if (typeof originalStartCustomQuiz === 'function') {
    window.startCustomQuiz = function() {
      exitRecallPresentation();
      return originalStartCustomQuiz.apply(this, arguments);
    };
  }

  const originalOnload = window.onload;
  window.onload = function(event) {
    if (typeof originalOnload === 'function') originalOnload.call(this, event);
    syncHomeStudyButtons();
    syncRecallEntryButtons();
  };

  window.addEventListener('pagehide', saveRecallProgress);
  window.addEventListener('beforeunload', saveRecallProgress);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveRecallProgress();
  });

  window.startRecall = startRecall;
  window.continueRecall = continueRecall;
  window.recallPrevious = recallPrevious;
  window.recallNext = recallNext;
  window.finishRecall = finishRecall;
  window.openRecallFilteredReview = openRecallFilteredReview;
  window.backToRecallResults = backToRecallResults;
  window.retryRecallNeedReview = retryRecallNeedReview;
  window.syncRecallEntryButtons = syncRecallEntryButtons;
})();
