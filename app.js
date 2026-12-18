(() => {
  'use strict';

  const LEGACY_STORAGE_KEY = 'mdcu_obgyn_prep_v1';
  const IMPORTED_KEY = 'mdcu_obgyn_imported_qs_v1';

  function getProgressStorageKey() {
    return LEGACY_STORAGE_KEY;
  }

  const state = {
    baseQuestions: [],
    aiQuestions: [],
    importedQuestions: [],
    allQuestions: [],
    kbTopics: [],
    quickSheetChapters: [],
    meqOsceItems: [],
    activeView: 'dashboard',

    // Persisted user progress
    progress: {
      answers: {},       // { [qId]: { selected, isCorrect, attempts, lastAnsweredAt } }
      mistakes: {},      // { [qId]: { wrongChoice, addedAt, reviewed: boolean } }
      bookmarks: {},     // { [qId]: true }
      aiTimeSpentSec: 0, // Total seconds spent on AI-generated MCQs
      meqOsceStatus: {}, // { [itemId]: 'mastered' | 'review' }
      recentTopics: []   // [ topicName, ... ] most recent first (max 8)
    },

    // Active MCQ Practice session
    mcq: {
      source: 'ALL',     // 'ALL' | 'official' | 'ai'
      status: 'unanswered', // 'unanswered' | 'all' | 'incorrect' | 'bookmarked'
      subject: 'ALL',
      topic: 'ALL',
      difficulty: 'ALL',
      competency: 'ALL',
      year: 'ALL',
      count: 'ALL',
      mode: 'study', // 'study' | 'exam'
      onlyIds: null, // optional Set/Array of question IDs (e.g. from Mistake Notebook or Exam Bank)
      queue: [],
      index: 0,
      sessionAnswers: {}, // { [qId]: { selected, submitted } }
      examRevealed: false,
      questionShownAt: Date.now()
    },

    // Exam Bank filters
    bank: {
      year: 'ALL',
      subject: 'ALL',
      topic: 'ALL',
      search: '',
      expandAll: false
    },

    // Knowledge Base filters
    kb: {
      mode: 'quicksheets', // 'quicksheets' | 'sheets'
      masterCat: 'ALL',
      masterSearch: '',
      selectedChapterId: 'ob01',
      category: 'ALL',
      search: ''
    },

    // MEQ & OSCE filters
    mo: {
      type: 'ALL',
      year: 'ALL',
      subject: 'ALL',
      status: 'ALL',
      search: '',
      expandAll: false
    },

    // Mistake Notebook filter & inline retry state
    mistakesView: {
      filter: 'unreviewed', // 'unreviewed' | 'reviewed' | 'all'
      retryingId: null,
      retrySelected: null,
      retrySubmitted: false
    }
  };

  // ==================== UTILITIES ====================
  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadStorage() {
    try {
      const raw = localStorage.getItem(getProgressStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          state.progress.answers = parsed.answers || {};
          state.progress.mistakes = parsed.mistakes || {};
          state.progress.bookmarks = parsed.bookmarks || {};
          state.progress.aiTimeSpentSec = Number(parsed.aiTimeSpentSec) || 0;
          state.progress.meqOsceStatus = parsed.meqOsceStatus || {};
          state.progress.recentTopics = Array.isArray(parsed.recentTopics) ? parsed.recentTopics : [];
        }
      }
      const rawImp = localStorage.getItem(IMPORTED_KEY);
      if (rawImp) {
        const parsedImp = JSON.parse(rawImp);
        if (Array.isArray(parsedImp)) {
          state.importedQuestions = parsedImp;
        }
      }
    } catch (e) {
      console.warn('Could not load localStorage:', e);
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(getProgressStorageKey(), JSON.stringify(state.progress));
    } catch (e) {
      console.warn('Could not save progress:', e);
    }
  }

  function saveImported() {
    try {
      localStorage.setItem(IMPORTED_KEY, JSON.stringify(state.importedQuestions));
    } catch (e) {
      console.warn('Could not save imported questions:', e);
    }
  }

  function mergeAllQuestions() {
    const map = new Map();
    for (const q of state.baseQuestions) map.set(q.id, q);
    for (const q of state.aiQuestions) map.set(q.id, q);
    for (const q of state.importedQuestions) map.set(q.id, q);
    state.allQuestions = Array.from(map.values());
    const clearBtn = document.getElementById('clear-imported-btn');
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', state.importedQuestions.length === 0);
    }
  }

  function answerSourceBadge(source) {
    if (source === 'ai_generated') {
      return '<span class="badge badge-ai-gen">AI-GENERATED QUESTION</span>';
    }
    if (source === 'official_key') {
      return '<span class="badge badge-green">Official Answer Key</span>';
    }
    if (source === 'senior_key') {
      return '<span class="badge badge-purple">Senior Solution Key (Verified)</span>';
    }
    return '<span class="badge badge-amber">AI Textbook / Guideline Answer</span>';
  }

  function recordRecentTopic(topic) {
    if (!topic) return;
    state.progress.recentTopics = [
      topic,
      ...state.progress.recentTopics.filter(t => t !== topic)
    ].slice(0, 8);
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ==================== NAVIGATION ====================
  function switchView(viewName) {
    const prevView = state.activeView;
    if (prevView === 'quest' && viewName !== 'quest' && window.OBGYNQuest?.onViewLeave) {
      window.OBGYNQuest.onViewLeave();
    }
    state.activeView = viewName;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-item, .mnav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    if (viewName === 'dashboard') renderDashboard();
    if (viewName === 'mcq') renderMcq();
    if (viewName === 'exambank') renderExamBank();
    if (viewName === 'meqosce') renderMeqOsce();
    if (viewName === 'knowledge') renderKnowledgeBase();
    if (viewName === 'mistakes') renderMistakes();
    if (viewName === 'flashcards' && window.OBGYNFlashcards?.onViewActive) window.OBGYNFlashcards.onViewActive();
    if (viewName === 'cases' && window.OBGYNCases?.onViewActive) window.OBGYNCases.onViewActive();
    if (viewName === 'quest' && window.OBGYNQuest?.onViewActive) window.OBGYNQuest.onViewActive();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ==================== POPULATE FILTER DROPDOWNS ====================
  function populateFilterDropdowns() {
    const topics = Array.from(new Set(state.allQuestions.map(q => q.topic))).sort();
    const officialOnly = state.allQuestions.filter(q => !q.isAIGenerated);
    const officialTopics = Array.from(new Set(officialOnly.map(q => q.topic))).sort();
    const years = Array.from(new Set(officialOnly.map(q => q.year))).sort().reverse();
    const competencies = Array.from(new Set(state.allQuestions.map(q => q.competency).filter(Boolean))).sort();

    const fillSelect = (id, items, defaultLabel, currentVal) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      sel.innerHTML = `<option value="ALL">${defaultLabel}</option>` +
        items.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
      if (items.includes(currentVal)) sel.value = currentVal;
      else sel.value = 'ALL';
    };

    fillSelect('mcq-filter-topic', topics, 'All Topics', state.mcq.topic);
    fillSelect('mcq-filter-year', years, 'All Years', state.mcq.year);
    fillSelect('mcq-filter-competency', competencies, 'All Competencies', state.mcq.competency);
    fillSelect('bank-filter-topic', officialTopics, 'All Topics', state.bank.topic);
    fillSelect('bank-filter-year', years, 'All Years', state.bank.year);

    const moYears = Array.from(new Set(state.meqOsceItems.map(x => x.year))).sort().reverse();
    fillSelect('mo-filter-year', moYears, 'All Years (69–78)', state.mo.year);
  }

  // ==================== GLOBAL BADGES / SIDEBAR ====================
  function updateGlobalBadges() {
    const total = state.allQuestions.length;
    const validIds = new Set(state.allQuestions.map(q => q.id));
    const answeredEntries = Object.entries(state.progress.answers).filter(([id]) => validIds.has(id));
    const completed = answeredEntries.length;
    const correct = answeredEntries.filter(([, v]) => v.isCorrect).length;
    const pct = total ? Math.round((completed / total) * 100) : 0;
    const acc = completed ? Math.round((correct / completed) * 100) : 0;

    const unreviewedMistakes = Object.entries(state.progress.mistakes)
      .filter(([id, m]) => validIds.has(id) && !m.reviewed).length;

    const sBadge = document.getElementById('sidebar-mistake-count');
    const mBadge = document.getElementById('mobile-mistake-count');
    if (sBadge) sBadge.textContent = unreviewedMistakes;
    if (mBadge) {
      mBadge.textContent = unreviewedMistakes;
      mBadge.style.display = unreviewedMistakes > 0 ? 'inline-block' : 'none';
    }

    const fill = document.getElementById('sidebar-progress-fill');
    const txt = document.getElementById('sidebar-progress-text');
    const mAcc = document.getElementById('mobile-accuracy-pill');
    if (fill) fill.style.width = `${pct}%`;
    if (txt) txt.textContent = `${completed} / ${total} completed`;
    if (mAcc) mAcc.textContent = completed ? `${acc}% Acc` : '0% Acc';
  }

  // ==================== VIEW 1: DASHBOARD ====================
  function renderDashboard() {
    updateGlobalBadges();
    const total = state.allQuestions.length;
    const validIds = new Set(state.allQuestions.map(q => q.id));
    const answeredEntries = Object.entries(state.progress.answers).filter(([id]) => validIds.has(id));
    const completed = answeredEntries.length;
    const correct = answeredEntries.filter(([, v]) => v.isCorrect).length;
    const incorrect = answeredEntries.filter(([, v]) => !v.isCorrect).length;
    const remaining = Math.max(0, total - completed);
    const acc = completed ? `${Math.round((correct / completed) * 100)}%` : '—';

    document.getElementById('kpi-total').textContent = total;
    document.getElementById('kpi-completed').textContent = completed;
    document.getElementById('kpi-remaining-sub').textContent = `${remaining} remaining`;
    document.getElementById('kpi-correct').textContent = correct;
    document.getElementById('kpi-incorrect').textContent = incorrect;
    document.getElementById('kpi-accuracy').textContent = acc;
    document.getElementById('kpi-accuracy-sub').textContent = completed ? `${correct} of ${completed} correct` : 'Answer MCQs to track';
    document.getElementById('kpi-remaining').textContent = remaining;

    const contBtn = document.getElementById('dash-continue-remaining');
    if (contBtn) {
      contBtn.textContent = remaining > 0 ? `Continue Remaining (${remaining} left)` : 'All Done! Review Again';
    }

    const years = Array.from(new Set(state.allQuestions.map(q => q.year))).sort().reverse();
    document.getElementById('kpi-source-breakdown').textContent = `${years[years.length - 1] || ''} – ${years[0] || ''}`;

    // Cozy time-of-day greeting & today's study progress (computed from existing timestamps)
    const hr = new Date().getHours();
    const greeting = hr < 12 ? 'Good morning, Doctor!' : hr < 18 ? 'Good afternoon, Doctor!' : 'Good evening, Doctor!';
    const greetEl = document.getElementById('dash-welcome-greeting');
    if (greetEl) greetEl.textContent = greeting;

    const todayStr = new Date().toISOString().slice(0, 10);
    const answeredToday = answeredEntries.filter(([, v]) => (v.lastAnsweredAt || '').startsWith(todayStr)).length;
    const dailyGoal = 20;
    const dailyPct = Math.min(100, Math.round((answeredToday / dailyGoal) * 100));
    const dailyLabel = document.getElementById('dash-daily-label');
    const dailyFill = document.getElementById('dash-daily-fill');
    if (dailyLabel) dailyLabel.textContent = `${answeredToday} / ${dailyGoal} questions today`;
    if (dailyFill) dailyFill.style.width = `${dailyPct}%`;

    // Subject progress
    const subjects = ['Obstetrics', 'Gynecology'];
    const spContainer = document.getElementById('dash-subject-progress');
    spContainer.innerHTML = subjects.map(subj => {
      const qs = state.allQuestions.filter(q => q.subject === subj);
      const done = qs.filter(q => state.progress.answers[q.id]).length;
      const corr = qs.filter(q => state.progress.answers[q.id]?.isCorrect).length;
      const pct = qs.length ? Math.round((done / qs.length) * 100) : 0;
      const sAcc = done ? `${Math.round((corr / done) * 100)}% acc` : 'Not started';
      return `
        <div class="subject-progress-item">
          <div class="sp-header">
            <span>${esc(subj)} (${done}/${qs.length})</span>
            <span class="muted">${sAcc}</span>
          </div>
          <div class="sp-bar"><div class="sp-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join('');

    // Recent topics
    const rtWrap = document.getElementById('dash-recent-topics');
    if (state.progress.recentTopics.length === 0) {
      rtWrap.innerHTML = '<p class="muted">No topics studied yet. Answer a question in MCQ Practice to track recent topics.</p>';
    } else {
      rtWrap.innerHTML = state.progress.recentTopics.map(t =>
        `<button class="topic-chip" data-practice-topic="${esc(t)}">${esc(t)}</button>`
      ).join('');
      rtWrap.querySelectorAll('.topic-chip').forEach(btn => {
        btn.addEventListener('click', () => {
          state.mcq.subject = 'ALL';
          state.mcq.topic = btn.dataset.practiceTopic;
          state.mcq.year = 'ALL';
          state.mcq.onlyIds = null;
          document.getElementById('mcq-filter-subject').value = 'ALL';
          document.getElementById('mcq-filter-topic').value = state.mcq.topic;
          document.getElementById('mcq-filter-year').value = 'ALL';
          rebuildMcqQueue(false);
          switchView('mcq');
        });
      });
    }

    renderAiAnalytics();
  }

  function renderAiAnalytics() {
    const wrap = document.getElementById('dash-ai-analytics');
    if (!wrap) return;
    const aiQs = state.aiQuestions || [];
    if (aiQs.length === 0) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');

    let completed = 0, correct = 0, incorrect = 0;
    const diffStats = {
      Basic: { total: 0, done: 0, correct: 0 },
      Intermediate: { total: 0, done: 0, correct: 0 },
      Advanced: { total: 0, done: 0, correct: 0 }
    };
    const topicStats = {};

    for (const q of aiQs) {
      const d = diffStats[q.difficulty] || diffStats.Intermediate;
      d.total++;
      const ans = state.progress.answers[q.id];
      if (ans) {
        completed++;
        d.done++;
        if (ans.isCorrect) { correct++; d.correct++; }
        else incorrect++;
        if (!topicStats[q.topic]) topicStats[q.topic] = { done: 0, correct: 0 };
        topicStats[q.topic].done++;
        if (ans.isCorrect) topicStats[q.topic].correct++;
      }
    }

    const remaining = aiQs.length - completed;
    const compPct = Math.round((completed / aiQs.length) * 100);
    const accPct = completed > 0 ? Math.round((correct / completed) * 100) : null;
    const mins = Math.floor((state.progress.aiTimeSpentSec || 0) / 60);
    const secs = (state.progress.aiTimeSpentSec || 0) % 60;
    const timeStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

    const weakest = Object.entries(topicStats)
      .map(([topic, s]) => ({ topic, done: s.done, acc: Math.round((s.correct / s.done) * 100) }))
      .sort((a, b) => a.acc - b.acc)
      .slice(0, 4);

    const diffHtml = ['Basic', 'Intermediate', 'Advanced'].map(lvl => {
      const s = diffStats[lvl];
      const a = s.done > 0 ? `${Math.round((s.correct / s.done) * 100)}%` : '—';
      return `<div class="ai-diff-pill"><span>${lvl}</span><strong>${a}</strong><small>${s.done}/${s.total}</small></div>`;
    }).join('');

    const weakHtml = weakest.length > 0
      ? weakest.map(w => `<button class="topic-chip fc-weak-chip" data-ai-drill-topic="${esc(w.topic)}">${esc(w.topic)} <strong>${w.acc}%</strong></button>`).join('')
      : '<span class="muted">Answer AI-Generated MCQs to identify your weakest topics across all 58 OB/GYN chapters.</span>';

    wrap.innerHTML = `
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <div>
          <span class="badge badge-ai-gen" style="margin-bottom:4px;">AI-GENERATED QUESTION BANK • SEPARATE TRACKER</span>
          <h2 style="margin-top:2px;">USMLE / AMBOSS-Style Practice (${aiQs.length} Questions • 58 Topics)</h2>
        </div>
        <button class="btn btn-primary btn-sm" id="dash-start-ai-btn">Practice AI Questions (${remaining} left)</button>
      </div>
      <div class="ai-stats-strip">
        <div><span class="kpi-label">Completed</span><strong>${completed} / ${aiQs.length} (${compPct}%)</strong></div>
        <div><span class="kpi-label">Accuracy</span><strong>${accPct !== null ? accPct + '%' : '—'}</strong></div>
        <div><span class="kpi-label">Correct / Wrong</span><strong>${correct} / ${incorrect}</strong></div>
        <div><span class="kpi-label">Remaining</span><strong>${remaining}</strong></div>
        <div><span class="kpi-label">Time Spent</span><strong>${timeStr}</strong></div>
      </div>
      <div class="ai-diff-grid">${diffHtml}</div>
      <div style="margin-top:12px;">
        <div class="kpi-label" style="margin-bottom:6px;">Weakest AI Topics (Recommended Practice)</div>
        <div class="recent-topics-wrap">${weakHtml}</div>
      </div>
    `;

    document.getElementById('dash-start-ai-btn')?.addEventListener('click', () => {
      state.mcq.source = 'ai';
      state.mcq.status = 'unanswered';
      state.mcq.subject = 'ALL';
      state.mcq.topic = 'ALL';
      state.mcq.difficulty = 'ALL';
      state.mcq.competency = 'ALL';
      state.mcq.year = 'ALL';
      state.mcq.count = 'ALL';
      state.mcq.onlyIds = null;
      syncMcqFilterDropdowns();
      rebuildMcqQueue(false);
      switchView('mcq');
    });
    wrap.querySelectorAll('[data-ai-drill-topic]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mcq.source = 'ai';
        state.mcq.status = 'all';
        state.mcq.subject = 'ALL';
        state.mcq.topic = btn.dataset.aiDrillTopic;
        state.mcq.difficulty = 'ALL';
        state.mcq.competency = 'ALL';
        state.mcq.year = 'ALL';
        state.mcq.count = 'ALL';
        state.mcq.onlyIds = null;
        syncMcqFilterDropdowns();
        rebuildMcqQueue(false);
        switchView('mcq');
      });
    });
  }

  function syncMcqFilterDropdowns() {
    const map = {
      'mcq-filter-source': state.mcq.source,
      'mcq-filter-status': state.mcq.status,
      'mcq-filter-subject': state.mcq.subject,
      'mcq-filter-topic': state.mcq.topic,
      'mcq-filter-difficulty': state.mcq.difficulty,
      'mcq-filter-competency': state.mcq.competency,
      'mcq-filter-year': state.mcq.year,
      'mcq-filter-count': state.mcq.count
    };
    Object.entries(map).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    });
  }

  // ==================== VIEW 2: MCQ PRACTICE ====================
  function rebuildMcqQueue(shuffle = false) {
    let filtered = state.allQuestions.filter(q => {
      if (state.mcq.onlyIds) {
        return state.mcq.onlyIds.includes(q.id);
      }
      if (state.mcq.source === 'official' && q.isAIGenerated) return false;
      if (state.mcq.source === 'ai' && !q.isAIGenerated) return false;
      if (state.mcq.status === 'unanswered' && state.progress.answers[q.id]) return false;
      if (state.mcq.status === 'incorrect' && (!state.progress.answers[q.id] || state.progress.answers[q.id].isCorrect)) return false;
      if (state.mcq.status === 'bookmarked' && !state.progress.bookmarks[q.id]) return false;
      if (state.mcq.subject !== 'ALL' && q.subject !== state.mcq.subject) return false;
      if (state.mcq.topic !== 'ALL' && q.topic !== state.mcq.topic) return false;
      if (state.mcq.difficulty !== 'ALL' && (q.difficulty || '') !== state.mcq.difficulty) return false;
      if (state.mcq.competency !== 'ALL' && (q.competency || '') !== state.mcq.competency) return false;
      if (state.mcq.year !== 'ALL' && q.year !== state.mcq.year) return false;
      return true;
    });
    if (shuffle) filtered = shuffleArray(filtered);
    if (!state.mcq.onlyIds && state.mcq.count !== 'ALL') {
      const limit = parseInt(state.mcq.count, 10);
      if (limit > 0) filtered = filtered.slice(0, limit);
    }
    state.mcq.queue = filtered;
    state.mcq.index = 0;
    state.mcq.examRevealed = false;
    state.mcq.questionShownAt = Date.now();
  }

  function updateSessionScoreUI() {
    const entries = Object.entries(state.mcq.sessionAnswers).filter(([, v]) => v.submitted);
    const total = entries.length;
    const correct = entries.filter(([id, v]) => {
      const q = state.allQuestions.find(item => item.id === id);
      return q && v.selected === q.correctAnswer;
    }).length;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const el = document.getElementById('mcq-session-score');
    if (state.mcq.mode === 'exam' && !state.mcq.examRevealed) {
      el.innerHTML = `Exam Mode: <strong>${total} answered</strong> (hidden)`;
    } else {
      el.innerHTML = `Score: <strong>${correct} / ${total}</strong> (${pct}%)`;
    }
  }

  function renderMcq() {
    updateSessionScoreUI();
    const stage = document.getElementById('mcq-stage');
    const navBar = document.getElementById('mcq-nav-bar');
    const finishBtn = document.getElementById('mcq-finish-exam-btn');

    finishBtn.classList.toggle('hidden', state.mcq.mode !== 'exam' || state.mcq.examRevealed);

    if (state.mcq.queue.length === 0) {
      const isAllDone = !state.mcq.onlyIds && state.mcq.status === 'unanswered';
      stage.innerHTML = `
        <div class="card empty-state">
          <h3>${isAllDone ? 'You have completed all matching questions!' : 'No questions match your current filters.'}</h3>
          <p class="muted" style="margin-top:6px;">
            ${isAllDone
              ? 'Switch "Questions" to "All Questions (Start Over)" below to practice again from the beginning.'
              : 'Try selecting "All Questions", "All Subjects", "All Topics", or "All Years".'}
          </p>
          ${isAllDone ? '<button class="btn btn-primary btn-sm" id="mcq-empty-start-over" style="margin-top:14px;">Start Over (All Questions)</button>' : ''}
        </div>
      `;
      const soBtn = document.getElementById('mcq-empty-start-over');
      if (soBtn) {
        soBtn.addEventListener('click', () => {
          state.mcq.status = 'all';
          document.getElementById('mcq-filter-status').value = 'all';
          rebuildMcqQueue(false);
          renderMcq();
        });
      }
      navBar.classList.add('hidden');
      return;
    }

    navBar.classList.remove('hidden');
    if (state.mcq.index >= state.mcq.queue.length) state.mcq.index = 0;
    const q = state.mcq.queue[state.mcq.index];
    const sess = state.mcq.sessionAnswers[q.id] || { selected: null, submitted: false };

    const showFeedback = (state.mcq.mode === 'study' && sess.submitted) ||
                         (state.mcq.mode === 'exam' && state.mcq.examRevealed && sess.submitted);

    const isCorrect = sess.selected === q.correctAnswer;

    const customSetNotice = state.mcq.onlyIds
      ? `<div class="custom-set-banner">
           <span>Practicing a custom filtered set (${state.mcq.queue.length} questions)</span>
           <button class="btn btn-ghost btn-sm" id="clear-custom-set">Show All Questions</button>
         </div>`
      : '';

    const choicesHtml = Object.entries(q.choices).map(([letter, text]) => {
      let cls = 'choice-btn';
      if (showFeedback) {
        if (letter === q.correctAnswer) cls += ' correct';
        else if (letter === sess.selected && !isCorrect) cls += ' incorrect';
      } else if (letter === sess.selected) {
        cls += ' selected';
      }
      const disabled = (state.mcq.mode === 'study' && sess.submitted) || state.mcq.examRevealed ? 'disabled' : '';
      return `
        <button class="${cls}" data-choice="${esc(letter)}" ${disabled}>
          <span class="choice-letter">${esc(letter)}</span>
          <span>${esc(text)}</span>
        </button>
      `;
    }).join('');

    let feedbackHtml = '';
    if (showFeedback) {
      const wrongList = Object.entries(q.incorrectExplanations || {})
        .filter(([k]) => k !== q.correctAnswer)
        .map(([k, reason]) => `<li><strong>${esc(k)} (${esc(q.choices[k] || '')}):</strong> ${esc(reason)}</li>`)
        .join('');

      const isAiStructured = !!(q.isAIGenerated && (q.clinicalReasoning || q.highYieldKnowledge || q.examPearl));
      feedbackHtml = `
        <div class="feedback-banner ${isCorrect ? 'correct' : 'incorrect'}">
          ${isCorrect
            ? `✓ Correct! Answer: ${esc(q.correctAnswer)} (${esc(q.choices[q.correctAnswer] || '')})`
            : `✕ Incorrect. You selected ${esc(sess.selected)} — Correct answer is ${esc(q.correctAnswer)} (${esc(q.choices[q.correctAnswer] || '')}). (Saved to Mistake Notebook)`}
        </div>
        <div class="explanation-box">
          ${isAiStructured ? `
            <h4>Correct Answer</h4>
            <p class="explanation-text"><strong>${esc(q.correctAnswer)}.</strong> ${esc(q.choices[q.correctAnswer] || '')}</p>
            <h4>Clinical Reasoning</h4>
            <p class="explanation-text">${esc(q.clinicalReasoning)}</p>
            <h4>Why This Answer Is Correct</h4>
            <p class="explanation-text">${esc(q.explanation)}</p>
            <h4>Why the Other Options Are Incorrect</h4>
            <ul class="wrong-options-list">${wrongList}</ul>
            ${q.highYieldKnowledge ? `<div class="mcq-exp-hy"><strong>High-Yield Knowledge:</strong> ${esc(q.highYieldKnowledge)}</div>` : ''}
            ${q.examPearl ? `<div class="mcq-exp-pearl"><strong>Exam Pearl:</strong> ${esc(q.examPearl)}</div>` : ''}
            <div class="reference-line"><strong>References:</strong> ${esc(q.reference)}</div>
          ` : `
            <h4>Clinical Explanation</h4>
            <p class="explanation-text">${esc(q.explanation)}</p>
            <h4>Why Other Options Are Incorrect</h4>
            <ul class="wrong-options-list">${wrongList}</ul>
            <div class="reference-line"><strong>Reference:</strong> ${esc(q.reference)} &nbsp;|&nbsp; <strong>Source:</strong> ${esc(q.sourceFile)} (Q${esc(q.sourceQuestionNumber)})</div>
          `}
        </div>
      `;
    } else if (state.mcq.mode === 'exam' && sess.submitted && !state.mcq.examRevealed) {
      feedbackHtml = `
        <div class="feedback-banner info">
          Answer saved (${esc(sess.selected)}). Continue to the next question or click "Finish &amp; Reveal All" to grade your exam.
        </div>
      `;
    }

    const originalRecallHtml = q.isReconstructed
      ? `<details class="original-recall-details">
           <summary>View Original Unmodified Recall Text (AI completed missing choices)</summary>
           <div class="original-recall-body">
             <p><strong>Note:</strong> ${esc(q.reconstructionNote)}</p>
             <p style="margin-top:6px;"><strong>Original Stem:</strong> ${esc(q.originalStem)}</p>
             <p style="margin-top:6px;"><strong>Original Choices:</strong> ${Object.entries(q.originalChoices || {}).map(([k, v]) => `${esc(k)}. ${esc(v)}`).join(' | ')}</p>
           </div>
         </details>`
      : '';

    const isBookmarked = !!state.progress.bookmarks[q.id];
    const headerBadges = q.isAIGenerated
      ? `
          <span class="badge badge-ai-gen">AI-GENERATED QUESTION</span>
          <span class="badge badge-navy">${esc(q.subject.toUpperCase())}</span>
          <span class="badge badge-purple">${esc((q.difficulty || 'Intermediate').toUpperCase())}</span>
          <span class="badge badge-blue">${esc(q.topic)}</span>
          ${q.competency ? `<span class="badge badge-neutral">${esc(q.competency)}</span>` : ''}
        `
      : `
          <span class="badge badge-green">OFFICIAL PAST EXAM</span>
          <span class="badge badge-navy">${esc(q.subject)}</span>
          <span class="badge badge-blue">${esc(q.topic)}</span>
          <span class="badge badge-navy">${esc(q.year)} • ${esc(q.rotation)}</span>
          ${answerSourceBadge(q.answerSource)}
          ${q.isReconstructed ? '<span class="badge badge-amber">AI-Completed Choices</span>' : ''}
        `;

    stage.innerHTML = `
      ${customSetNotice}
      <div class="card question-card">
        <div class="mcq-card-top">
          <div class="badge-row">${headerBadges}</div>
          <button type="button" class="btn btn-ghost btn-sm mcq-bookmark-btn ${isBookmarked ? 'active' : ''}" id="mcq-bookmark-btn" title="Bookmark question">
            ${isBookmarked ? '★ Bookmarked' : '☆ Bookmark'}
          </button>
        </div>

        <div class="question-stem">${esc(q.stem)}</div>

        <div class="choices-list">${choicesHtml}</div>

        <div class="mcq-submit-row">
          <button class="btn btn-primary" id="mcq-submit-btn" ${(!sess.selected || (state.mcq.mode === 'study' && sess.submitted) || state.mcq.examRevealed) ? 'disabled' : ''}>
            ${state.mcq.mode === 'exam' ? (sess.submitted ? 'Answer Recorded' : 'Save Answer') : (sess.submitted ? 'Submitted' : 'Submit Answer')}
          </button>
          <span class="muted">Source: ${esc(q.sourceFile)} (${esc(q.sourceQuestionNumber)})</span>
        </div>

        ${feedbackHtml}
        ${originalRecallHtml}
      </div>
    `;

    const bmBtn = document.getElementById('mcq-bookmark-btn');
    if (bmBtn) {
      bmBtn.addEventListener('click', () => {
        if (state.progress.bookmarks[q.id]) delete state.progress.bookmarks[q.id];
        else state.progress.bookmarks[q.id] = true;
        saveProgress();
        renderMcq();
      });
    }

    // Bind events
    const clearCustom = document.getElementById('clear-custom-set');
    if (clearCustom) {
      clearCustom.addEventListener('click', () => {
        state.mcq.onlyIds = null;
        rebuildMcqQueue(false);
        renderMcq();
      });
    }

    stage.querySelectorAll('.choice-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if ((state.mcq.mode === 'study' && sess.submitted) || state.mcq.examRevealed) return;
        state.mcq.sessionAnswers[q.id] = { selected: btn.dataset.choice, submitted: false };
        renderMcq();
      });
    });

    const submitBtn = document.getElementById('mcq-submit-btn');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => submitCurrentMcq(q));
    }

    // Update Prev / Next
    document.getElementById('mcq-counter').textContent = `Question ${state.mcq.index + 1} of ${state.mcq.queue.length}`;
    document.getElementById('mcq-prev-btn').disabled = state.mcq.index === 0;
    document.getElementById('mcq-next-btn').disabled = state.mcq.index >= state.mcq.queue.length - 1;
  }

  function recordAnswerToProgress(q, selected) {
    const isCorrect = selected === q.correctAnswer;
    const prev = state.progress.answers[q.id];
    state.progress.answers[q.id] = {
      selected,
      isCorrect,
      attempts: (prev?.attempts || 0) + 1,
      lastAnsweredAt: new Date().toISOString()
    };
    if (!isCorrect) {
      state.progress.mistakes[q.id] = {
        wrongChoice: selected,
        addedAt: new Date().toISOString(),
        reviewed: false
      };
    }
    if (q.isAIGenerated && state.mcq.questionShownAt) {
      const elapsed = Math.min(600, Math.max(1, Math.round((Date.now() - state.mcq.questionShownAt) / 1000)));
      state.progress.aiTimeSpentSec = (state.progress.aiTimeSpentSec || 0) + elapsed;
      state.mcq.questionShownAt = Date.now();
    }
    recordRecentTopic(q.topic);
    saveProgress();
    updateGlobalBadges();
  }

  function submitCurrentMcq(q) {
    const sess = state.mcq.sessionAnswers[q.id];
    if (!sess || !sess.selected) return;
    sess.submitted = true;
    if (state.mcq.mode === 'study') {
      recordAnswerToProgress(q, sess.selected);
    }
    renderMcq();
  }

  function finishExamMode() {
    state.mcq.examRevealed = true;
    for (const q of state.mcq.queue) {
      const sess = state.mcq.sessionAnswers[q.id];
      if (sess && sess.selected) {
        sess.submitted = true;
        recordAnswerToProgress(q, sess.selected);
      }
    }
    renderMcq();
  }

  // ==================== VIEW 3: PREVIOUS EXAM BANK ====================
  function getFilteredBankQuestions() {
    const search = state.bank.search.trim().toLowerCase();
    return state.allQuestions.filter(q => {
      if (q.isAIGenerated) return false; // Keep Official Previous Exam Bank strictly separate from AI-generated MCQs
      if (state.bank.year !== 'ALL' && q.year !== state.bank.year) return false;
      if (state.bank.subject !== 'ALL' && q.subject !== state.bank.subject) return false;
      if (state.bank.topic !== 'ALL' && q.topic !== state.bank.topic) return false;
      if (search) {
        const hay = `${q.stem} ${q.originalStem} ${q.topic} ${q.sourceFile} ${q.explanation} ${Object.values(q.choices).join(' ')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
  }

  function renderExamBank() {
    const officialTotal = state.allQuestions.filter(q => !q.isAIGenerated).length;
    const list = getFilteredBankQuestions();
    document.getElementById('bank-count-label').textContent = `Showing ${list.length} of ${officialTotal} official past exam questions`;

    const container = document.getElementById('exambank-list');
    if (list.length === 0) {
      container.innerHTML = '<div class="card empty-state"><h3>No past exam questions match your filters.</h3></div>';
      return;
    }

    container.innerHTML = list.map((q, idx) => {
      const choicesHtml = Object.entries(q.choices).map(([k, v]) => {
        const isCorr = state.bank.expandAll && k === q.correctAnswer;
        return `<li class="${isCorr ? 'is-correct-choice' : ''}"><strong>${esc(k)}.</strong> ${esc(v)}</li>`;
      }).join('');

      const wrongList = Object.entries(q.incorrectExplanations || {})
        .filter(([k]) => k !== q.correctAnswer)
        .map(([k, reason]) => `<li><strong>${esc(k)}:</strong> ${esc(reason)}</li>`)
        .join('');

      const originalBlock = `
        <div class="bank-original-box">
          <div class="bank-original-label">Original Exam Recall (${esc(q.sourceFile)} • Q${esc(q.sourceQuestionNumber)})</div>
          <div>${esc(q.originalStem)}</div>
          <div class="muted" style="margin-top:4px;">Original Choices: ${Object.entries(q.originalChoices || {}).map(([k, v]) => `${esc(k)}. ${esc(v)}`).join(' | ')}</div>
        </div>
      `;

      return `
        <article class="card bank-item">
          <div class="badge-row">
            <span class="badge badge-navy">#${idx + 1}</span>
            <span class="badge badge-navy">${esc(q.year)} • ${esc(q.rotation)}</span>
            <span class="badge badge-blue">${esc(q.subject)} — ${esc(q.topic)}</span>
            ${answerSourceBadge(q.answerSource)}
            ${q.isReconstructed ? '<span class="badge badge-amber">AI-Completed 5 Choices</span>' : '<span class="badge badge-green">Original Complete</span>'}
          </div>

          ${originalBlock}

          <div class="question-stem" style="margin-bottom:8px;">${esc(q.stem)}</div>
          <ul class="bank-choices-grid">${choicesHtml}</ul>

          <details ${state.bank.expandAll ? 'open' : ''}>
            <summary style="cursor:pointer;font-weight:600;color:var(--accent);font-size:13.5px;">Show Answer &amp; Detailed Explanation</summary>
            <div class="explanation-box">
              <h4>Answer: ${esc(q.correctAnswer)} (${esc(q.choices[q.correctAnswer] || '')})</h4>
              <p class="explanation-text">${esc(q.explanation)}</p>
              <h4>Why Other Options Are Wrong</h4>
              <ul class="wrong-options-list">${wrongList}</ul>
              <div class="reference-line"><strong>Reference:</strong> ${esc(q.reference)}</div>
            </div>
          </details>
        </article>
      `;
    }).join('');
  }

  // ==================== JSON IMPORT & TEMPLATE ====================
  function handleJsonImport(file) {
    const statusEl = document.getElementById('import-status-msg');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.questions) ? parsed.questions : null);
        if (!arr || arr.length === 0) {
          throw new Error('JSON must be an array of questions or an object with a "questions" array.');
        }

        const valid = [];
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i];
          if (!item.stem || !item.choices || !item.correctAnswer) {
            throw new Error(`Item #${i + 1} is missing required fields (stem, choices, correctAnswer).`);
          }
          valid.push({
            id: item.id || `imported-${Date.now()}-${i}`,
            year: item.year || 'Imported',
            rotation: item.rotation || 'Custom',
            subject: item.subject === 'Gynecology' ? 'Gynecology' : 'Obstetrics',
            topic: item.topic || 'General OB/GYN',
            sourceFile: item.sourceFile || file.name,
            sourceQuestionNumber: String(item.sourceQuestionNumber || i + 1),
            isReconstructed: Boolean(item.isReconstructed),
            reconstructionNote: item.reconstructionNote || '',
            originalStem: item.originalStem || item.stem,
            originalChoices: item.originalChoices || item.choices,
            stem: item.stem,
            choices: item.choices,
            correctAnswer: String(item.correctAnswer).toUpperCase(),
            answerSource: item.answerSource || 'ai_guideline',
            explanation: item.explanation || 'No explanation provided.',
            incorrectExplanations: item.incorrectExplanations || {},
            reference: item.reference || 'User-imported question'
          });
        }

        state.importedQuestions = [...state.importedQuestions, ...valid];
        saveImported();
        mergeAllQuestions();
        populateFilterDropdowns();
        rebuildMcqQueue(false);
        renderExamBank();
        updateGlobalBadges();

        statusEl.textContent = `✓ Successfully imported ${valid.length} question(s) from "${file.name}". Total bank: ${state.allQuestions.length} questions.`;
        statusEl.className = 'import-status is-success';
      } catch (err) {
        statusEl.textContent = `✕ Import failed: ${err.message}`;
        statusEl.className = 'import-status is-error';
      }
    };
    reader.readAsText(file);
  }

  function downloadJsonTemplate() {
    const template = {
      version: '1.0',
      questions: [
        {
          id: 'custom-q-01',
          year: 'MDCU 78',
          rotation: 'Rotate A',
          subject: 'Obstetrics',
          topic: 'Hypertensive Disorders in Pregnancy',
          sourceFile: 'My Custom Past Exam.pdf',
          sourceQuestionNumber: '1',
          isReconstructed: false,
          originalStem: 'Original exam wording here...',
          originalChoices: { A: 'Option A', B: 'Option B', C: 'Option C', D: 'Option D', E: 'Option E' },
          stem: 'A 30-year-old G1P0 at 35 weeks presents with BP 165/112 mmHg and severe headache. What is the drug of choice for seizure prophylaxis?',
          choices: {
            A: 'Diazepam',
            B: 'Phenytoin',
            C: 'Magnesium sulfate',
            D: 'Levetiracetam',
            E: 'Labetalol'
          },
          correctAnswer: 'C',
          answerSource: 'official_key',
          explanation: 'Magnesium sulfate is the drug of choice for eclampsia prophylaxis in preeclampsia with severe features.',
          incorrectExplanations: {
            A: 'Diazepam is inferior to MgSO4 and causes neonatal depression.',
            B: 'Phenytoin is inferior to MgSO4.',
            D: 'Not first-line for eclampsia prophylaxis.',
            E: 'Labetalol lowers blood pressure but does not prevent eclamptic seizures.'
          },
          reference: 'ACOG PB No. 222; MDCU L14'
        }
      ]
    };
    const blob = new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'obgyn-questions-template.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function formatRichText(str) {
    return esc(str).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  // ==================== VIEW 3B: MEQ & OSCE BANK ====================
  function renderMeqOsce() {
    const all = state.meqOsceItems;
    const meqCount = all.filter(x => x.examType === 'MEQ').length;
    const osceCount = all.filter(x => x.examType === 'OSCE').length;
    const masteredCount = all.filter(x => state.progress.meqOsceStatus[x.id] === 'mastered').length;

    document.getElementById('mo-count-all').textContent = all.length;
    document.getElementById('mo-count-meq').textContent = meqCount;
    document.getElementById('mo-count-osce').textContent = osceCount;
    document.getElementById('meqosce-progress-pill').innerHTML = `Mastered: <strong>${masteredCount} / ${all.length}</strong>`;

    const qStr = state.mo.search.trim().toLowerCase();
    const filtered = all.filter(item => {
      if (state.mo.type !== 'ALL' && item.examType !== state.mo.type) return false;
      if (state.mo.year !== 'ALL' && item.year !== state.mo.year) return false;
      if (state.mo.subject !== 'ALL' && item.subject !== state.mo.subject) return false;
      const st = state.progress.meqOsceStatus[item.id] || 'none';
      if (state.mo.status === 'mastered' && st !== 'mastered') return false;
      if (state.mo.status === 'review' && st !== 'review') return false;
      if (state.mo.status === 'unmastered' && st === 'mastered') return false;
      if (qStr) {
        const hay = [
          item.title, item.year, item.examType, item.stationType, item.subject, item.topic,
          item.originalPrompt, item.pitfalls, ...(item.parts || []), ...(item.modelAnswer || [])
        ].join(' ').toLowerCase();
        if (!hay.includes(qStr)) return false;
      }
      return true;
    });

    const container = document.getElementById('meqosce-list');
    if (filtered.length === 0) {
      container.innerHTML = '<div class="card empty-state"><h3>No MEQ or OSCE stations match your filters.</h3></div>';
      return;
    }

    container.innerHTML = filtered.map(item => {
      const st = state.progress.meqOsceStatus[item.id] || 'none';
      const statusBadge = st === 'mastered'
        ? '<span class="badge badge-green">✓ Mastered</span>'
        : st === 'review'
          ? '<span class="badge badge-amber">Flagged for Review</span>'
          : '';

      const partsHtml = (item.parts || []).map(p => `<li>${formatRichText(p)}</li>`).join('');
      const ansHtml = (item.modelAnswer || []).map(a => `<li>${formatRichText(a)}</li>`).join('');

      return `
        <article class="card kb-card">
          <div class="badge-row">
            <span class="badge ${item.examType === 'MEQ' ? 'badge-blue' : 'badge-purple'}">${esc(item.examType)} • ${esc(item.stationType)}</span>
            <span class="badge badge-navy">${esc(item.year)} • ${esc(item.rotation)}</span>
            <span class="badge badge-navy">${esc(item.subject)} — ${esc(item.topic)}</span>
            ${statusBadge}
          </div>

          <h2 class="kb-title" style="margin-top:4px;margin-bottom:10px;">${esc(item.title)}</h2>

          <div class="bank-original-box">
            <div class="bank-original-label">Original MDCU Exam Recall (${esc(item.sourceFile)})</div>
            <div>${esc(item.originalPrompt)}</div>
          </div>

          <div class="kb-section-title">Tasks / Questions (Think Before Revealing)</div>
          <ul class="kb-bullets" style="margin-bottom:14px;">${partsHtml}</ul>

          <details ${state.mo.expandAll ? 'open' : ''}>
            <summary style="cursor:pointer;font-weight:600;color:var(--accent);font-size:14px;">Reveal Model Answer, Checklist &amp; Exam Pitfalls</summary>
            <div class="explanation-box">
              <h4>Model Answer / Grading Rubric</h4>
              <ul class="kb-bullets" style="margin-bottom:12px;">${ansHtml}</ul>
              ${item.pitfalls ? `<div class="conflict-callout" style="margin-bottom:10px;"><strong>MDCU Exam Pitfall:</strong> ${esc(item.pitfalls)}</div>` : ''}
              <div class="reference-line"><strong>Reference:</strong> ${esc(item.reference)}</div>
            </div>
          </details>

          <div class="mistake-card-actions">
            <button class="btn ${st === 'mastered' ? 'btn-success' : 'btn-secondary'} btn-sm mo-status-btn" data-id="${esc(item.id)}" data-status="mastered">
              ${st === 'mastered' ? '✓ Mastered' : 'Mark Mastered'}
            </button>
            <button class="btn ${st === 'review' ? 'btn-primary' : 'btn-ghost'} btn-sm mo-status-btn" data-id="${esc(item.id)}" data-status="review">
              ${st === 'review' ? 'Flagged for Review' : 'Flag for Review'}
            </button>
          </div>
        </article>
      `;
    }).join('');

    container.querySelectorAll('.mo-status-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const target = btn.dataset.status;
        if (state.progress.meqOsceStatus[id] === target) {
          delete state.progress.meqOsceStatus[id];
        } else {
          state.progress.meqOsceStatus[id] = target;
        }
        saveProgress();
        renderMeqOsce();
      });
    });
  }

  // ==================== VIEW 4: KNOWLEDGE BASE ====================
  function renderSimpleMarkdown(md) {
    const lines = md.replace(/\r\n/g, '\n').split('\n');
    let html = '';
    let inList = false;
    let inTable = false;
    let inCode = false;
    let tableRows = [];

    const inlineFmt = (s) => esc(s)
      .replace(/\$([^$]+)\$/g, (_, m) => m
        .replace(/\\text\{([^}]+)\}/g, '$1')
        .replace(/\\ge\b/g, '≥').replace(/\\le\b/g, '≤').replace(/\\pm\b/g, '±')
        .replace(/\\times\b/g, '×').replace(/\\mu\b/g, 'µ').replace(/\\alpha\b/g, 'α').replace(/\\beta\b/g, 'β')
        .replace(/\\rightarrow\b|\\to\b/g, '→')
        .replace(/_\{([^}]+)\}/g, '<sub>$1</sub>').replace(/_([0-9a-zA-Z])/g, '<sub>$1</sub>')
        .replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>').replace(/\^([0-9+\-])/g, '<sup>$1</sup>'))
      .replace(/`([^`]+)`/g, '<code style="background:var(--surface-subtle);padding:1px 5px;border-radius:4px;font-size:0.9em;">$1</code>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/&lt;br&gt;/gi, '<br>');

    const flushList = () => { if (inList) { html += '</ul>'; inList = false; } };
    const flushTable = () => {
      if (!inTable) return;
      if (tableRows.length >= 2) {
        const headers = tableRows[0];
        const body = tableRows.slice(2);
        html += `<div class="kb-table-wrap"><table class="kb-table"><thead><tr>${headers.map(h => `<th>${inlineFmt(h)}</th>`).join('')}</tr></thead><tbody>` +
          body.map(r => `<tr>${r.map(c => `<td>${inlineFmt(c)}</td>`).join('')}</tr>`).join('') +
          '</tbody></table></div>';
      }
      tableRows = [];
      inTable = false;
    };

    for (const raw of lines) {
      const line = raw.trimEnd();
      if (line.trim().startsWith('```')) {
        flushList();
        flushTable();
        if (!inCode) {
          inCode = true;
          html += '<pre style="background:var(--surface-subtle);border:1px solid var(--border);border-radius:8px;padding:12px 14px;overflow-x:auto;font-size:12.5px;line-height:1.5;margin:10px 0;"><code>';
        } else {
          inCode = false;
          html += '</code></pre>';
        }
        continue;
      }
      if (inCode) {
        html += esc(raw) + '\n';
        continue;
      }
      if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
        flushList();
        inTable = true;
        const cells = line.trim().slice(1, -1).split('|').map(c => c.trim());
        tableRows.push(cells);
        continue;
      } else {
        flushTable();
      }

      if (!line.trim()) {
        flushList();
        continue;
      }
      if (/^---+$/.test(line.trim())) {
        flushList();
        html += '<hr style="border:none;border-top:1px solid var(--border);margin:18px 0;">';
        continue;
      }
      if (line.startsWith('### ')) {
        flushList();
        html += `<h3 style="margin:16px 0 8px;color:var(--accent);">${inlineFmt(line.slice(4))}</h3>`;
      } else if (line.startsWith('## ')) {
        flushList();
        html += `<h2 style="margin:22px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--border);">${inlineFmt(line.slice(3))}</h2>`;
      } else if (line.startsWith('# ')) {
        flushList();
        html += `<h1 style="margin:0 0 12px;">${inlineFmt(line.slice(2))}</h1>`;
      } else if (line.startsWith('> ')) {
        flushList();
        html += `<div class="conflict-callout">${inlineFmt(line.slice(2))}</div>`;
      } else if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
        if (!inList) { html += '<ul class="kb-bullets" style="margin:8px 0 12px;">'; inList = true; }
        const content = line.replace(/^\s*([-*]|\d+\.)\s+/, '');
        html += `<li>${inlineFmt(content)}</li>`;
      } else {
        flushList();
        html += `<p style="margin:8px 0;line-height:1.68;">${inlineFmt(line)}</p>`;
      }
    }
    flushList();
    flushTable();
    return html;
  }

  function getActiveMdLibrary() {
    return state.quickSheetChapters;
  }

  async function loadMasterChapter(chapterId) {
    const reader = document.getElementById('kb-master-reader');
    const lib = getActiveMdLibrary();
    const ch = lib.find(c => c.id === chapterId) || lib[0];
    if (!ch || !reader) return;
    state.kb.selectedChapterId = ch.id;
    const sel = document.getElementById('kb-chapter-select');
    if (sel) sel.value = ch.id;
    reader.innerHTML = '<p class="muted">Loading sheet...</p>';
    try {
      const res = await fetch(ch.path);
      const md = await res.text();
      reader.innerHTML = renderSimpleMarkdown(md);
    } catch (err) {
      reader.innerHTML = `<p class="muted">Could not load sheet: ${esc(err.message)}</p>`;
    }
  }

  function getFilteredMasterChapters() {
    const q = (state.kb.masterSearch || '').trim().toLowerCase();
    return getActiveMdLibrary().filter(c => {
      if (state.kb.masterCat !== 'ALL' && c.category !== state.kb.masterCat) return false;
      if (q && !`${c.code} ${c.title} ${c.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function populateMasterSelect() {
    const sel = document.getElementById('kb-chapter-select');
    if (!sel) return;
    const list = getFilteredMasterChapters();
    if (list.length === 0) {
      sel.innerHTML = '<option value="">No matching topics</option>';
      document.getElementById('kb-master-reader').innerHTML = '<p class="muted">No topics match your filter.</p>';
      return;
    }
    sel.innerHTML = list.map(c =>
      `<option value="${esc(c.id)}">[${esc(c.code)}] ${esc(c.title)}</option>`
    ).join('');
    const exists = list.some(c => c.id === state.kb.selectedChapterId);
    const targetId = exists ? state.kb.selectedChapterId : list[0].id;
    sel.value = targetId;
    loadMasterChapter(targetId);
  }

  function renderKnowledgeBase() {
    const masterPanel = document.getElementById('kb-master-panel');
    const sheetsPanel = document.getElementById('kb-sheets-panel');
    const isMdMode = state.kb.mode === 'quicksheets';
    if (masterPanel && sheetsPanel) {
      masterPanel.classList.toggle('hidden', !isMdMode);
      sheetsPanel.classList.toggle('hidden', isMdMode);
    }
    if (isMdMode) {
      populateMasterSelect();
      return;
    }
    const qStr = state.kb.search.trim().toLowerCase();
    const filtered = state.kbTopics.filter(t => {
      if (state.kb.category !== 'ALL' && t.category !== state.kb.category) return false;
      if (qStr) {
        const hay = [
          t.title, t.category, t.sourceDoc, t.conflictFlag || '',
          ...(t.keywords || []),
          ...(t.summaryPoints || []),
          ...(t.algorithm || []),
          ...(t.table?.rows ? t.table.rows.flat() : [])
        ].join(' ').toLowerCase();
        if (!hay.includes(qStr)) return false;
      }
      return true;
    });

    const container = document.getElementById('kb-list');
    if (filtered.length === 0) {
      container.innerHTML = '<div class="card empty-state"><h3>No matching high-yield sheets found.</h3><p class="muted">Try another keyword like MgSO4, NDDG, PALM-COEIN, ectopic, or CRL.</p></div>';
      return;
    }

    container.innerHTML = filtered.map(t => {
      const conflictHtml = t.conflictFlag
        ? `<div class="conflict-callout"><strong>Guideline / Conflict Note:</strong> ${esc(t.conflictFlag)}</div>`
        : '';

      const bulletsHtml = (t.summaryPoints || []).map(p => `<li>${esc(p)}</li>`).join('');

      const tableHtml = t.table
        ? `<div class="kb-section-title">High-Yield Diagnostic / Management Table</div>
           <div class="kb-table-wrap">
             <table class="kb-table">
               <thead><tr>${t.table.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
               <tbody>${t.table.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
             </table>
           </div>`
        : '';

      const algoHtml = (t.algorithm && t.algorithm.length)
        ? `<div class="kb-section-title">Clinical Algorithm / Next-Step Flow</div>
           <ol class="kb-algo">${t.algorithm.map((step, i) => `<li><span class="algo-step-num">Step ${i + 1}.</span><span>${esc(step)}</span></li>`).join('')}</ol>`
        : '';

      return `
        <article class="card kb-card">
          <div class="kb-card-head">
            <div>
              <span class="badge ${t.category === 'Obstetrics' ? 'badge-blue' : 'badge-purple'}">${esc(t.category)}</span>
              <h2 class="kb-title">${esc(t.title)}</h2>
              <div class="kb-source"><strong>Source:</strong> ${esc(t.sourceDoc)} &nbsp;|&nbsp; <strong>Pages:</strong> ${esc(t.pages)}</div>
            </div>
            <button class="btn btn-secondary btn-sm kb-drill-btn" data-kb-subject="${esc(t.category)}">Practice ${esc(t.category)} MCQs</button>
          </div>
          ${conflictHtml}
          <div class="kb-section-title">Exam-Critical Pearls &amp; Criteria</div>
          <ul class="kb-bullets">${bulletsHtml}</ul>
          ${tableHtml}
          ${algoHtml}
        </article>
      `;
    }).join('');

    container.querySelectorAll('.kb-drill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mcq.subject = btn.dataset.kbSubject;
        state.mcq.topic = 'ALL';
        state.mcq.year = 'ALL';
        state.mcq.onlyIds = null;
        document.getElementById('mcq-filter-subject').value = state.mcq.subject;
        document.getElementById('mcq-filter-topic').value = 'ALL';
        document.getElementById('mcq-filter-year').value = 'ALL';
        rebuildMcqQueue(false);
        switchView('mcq');
      });
    });
  }

  // ==================== VIEW 5: MISTAKE NOTEBOOK ====================
  function renderMistakes() {
    updateGlobalBadges();
    const validIds = new Set(state.allQuestions.map(q => q.id));
    const entries = Object.entries(state.progress.mistakes).filter(([id]) => validIds.has(id));
    const unreviewed = entries.filter(([, m]) => !m.reviewed);
    const reviewed = entries.filter(([, m]) => m.reviewed);

    document.getElementById('mistake-count-unreviewed').textContent = unreviewed.length;
    document.getElementById('mistake-count-reviewed').textContent = reviewed.length;
    document.getElementById('mistake-count-all').textContent = entries.length;

    const retryAllBtn = document.getElementById('mistakes-retry-all-btn');
    retryAllBtn.disabled = unreviewed.length === 0;

    let shown = entries;
    if (state.mistakesView.filter === 'unreviewed') shown = unreviewed;
    else if (state.mistakesView.filter === 'reviewed') shown = reviewed;

    const container = document.getElementById('mistakes-list');
    if (shown.length === 0) {
      container.innerHTML = `
        <div class="card empty-state">
          <h3>${entries.length === 0 ? 'No mistakes recorded yet!' : 'No questions in this tab.'}</h3>
          <p class="muted" style="margin-top:6px;">
            ${entries.length === 0 ? 'Questions you miss in MCQ Practice are automatically added here so you can retry and master them.' : 'Switch tabs to view your other saved mistakes.'}
          </p>
        </div>
      `;
      return;
    }

    container.innerHTML = shown.map(([qId, meta]) => {
      const q = state.allQuestions.find(item => item.id === qId);
      if (!q) return '';
      const isRetrying = state.mistakesView.retryingId === qId;

      let retryHtml = '';
      if (isRetrying) {
        const sel = state.mistakesView.retrySelected;
        const sub = state.mistakesView.retrySubmitted;
        const corr = sel === q.correctAnswer;
        retryHtml = `
          <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border);">
            <div class="choices-list">
              ${Object.entries(q.choices).map(([k, v]) => {
                let cls = 'choice-btn';
                if (sub) {
                  if (k === q.correctAnswer) cls += ' correct';
                  else if (k === sel && !corr) cls += ' incorrect';
                } else if (k === sel) cls += ' selected';
                return `<button class="${cls} mistake-choice-btn" data-choice="${esc(k)}" ${sub ? 'disabled' : ''}>
                  <span class="choice-letter">${esc(k)}</span><span>${esc(v)}</span>
                </button>`;
              }).join('')}
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" id="mistake-submit-retry" ${(!sel || sub) ? 'disabled' : ''}>Check Answer</button>
              <button class="btn btn-ghost btn-sm" id="mistake-cancel-retry">Close Retry</button>
            </div>
            ${sub ? `
              <div class="feedback-banner ${corr ? 'correct' : 'incorrect'}">
                ${corr ? `✓ Correct on retry! Answer: ${esc(q.correctAnswer)}` : `✕ Still incorrect. Correct answer is ${esc(q.correctAnswer)}.`}
              </div>
              <div class="explanation-box">
                <h4>Explanation</h4>
                <p class="explanation-text">${esc(q.explanation)}</p>
              </div>
            ` : ''}
          </div>
        `;
      }

      return `
        <article class="card">
          <div class="badge-row">
            <span class="badge ${meta.reviewed ? 'badge-green' : 'badge-amber'}">${meta.reviewed ? '✓ Reviewed' : 'Needs Review'}</span>
            <span class="badge badge-navy">${esc(q.subject)} — ${esc(q.topic)}</span>
            <span class="badge badge-navy">${esc(q.year)} • ${esc(q.rotation)}</span>
            ${answerSourceBadge(q.answerSource)}
          </div>
          <div class="question-stem" style="margin-bottom:8px;">${esc(q.stem)}</div>
          <div class="muted">Previously missed (selected <strong>${esc(meta.wrongChoice)}</strong>) • Source: ${esc(q.sourceFile)}</div>

          ${retryHtml}

          <div class="mistake-card-actions">
            <button class="btn btn-primary btn-sm mistake-retry-btn" data-id="${esc(qId)}">${isRetrying ? 'Retrying...' : 'Retry Question'}</button>
            <button class="btn btn-secondary btn-sm mistake-toggle-review-btn" data-id="${esc(qId)}">
              ${meta.reviewed ? 'Mark as Unreviewed' : 'Mark as Reviewed'}
            </button>
            <button class="btn btn-danger-outline btn-sm mistake-remove-btn" data-id="${esc(qId)}">Remove</button>
          </div>
        </article>
      `;
    }).join('');

    container.querySelectorAll('.mistake-retry-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mistakesView.retryingId = btn.dataset.id;
        state.mistakesView.retrySelected = null;
        state.mistakesView.retrySubmitted = false;
        renderMistakes();
      });
    });

    container.querySelectorAll('.mistake-choice-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mistakesView.retrySelected = btn.dataset.choice;
        renderMistakes();
      });
    });

    const subRetry = document.getElementById('mistake-submit-retry');
    if (subRetry) {
      subRetry.addEventListener('click', () => {
        state.mistakesView.retrySubmitted = true;
        const q = state.allQuestions.find(item => item.id === state.mistakesView.retryingId);
        if (q && state.mistakesView.retrySelected === q.correctAnswer) {
          state.progress.answers[q.id] = {
            selected: state.mistakesView.retrySelected,
            isCorrect: true,
            attempts: (state.progress.answers[q.id]?.attempts || 0) + 1,
            lastAnsweredAt: new Date().toISOString()
          };
          saveProgress();
        }
        renderMistakes();
      });
    }

    const cancelRetry = document.getElementById('mistake-cancel-retry');
    if (cancelRetry) {
      cancelRetry.addEventListener('click', () => {
        state.mistakesView.retryingId = null;
        renderMistakes();
      });
    }

    container.querySelectorAll('.mistake-toggle-review-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        if (state.progress.mistakes[id]) {
          state.progress.mistakes[id].reviewed = !state.progress.mistakes[id].reviewed;
          saveProgress();
          renderMistakes();
        }
      });
    });

    container.querySelectorAll('.mistake-remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        delete state.progress.mistakes[btn.dataset.id];
        if (state.mistakesView.retryingId === btn.dataset.id) state.mistakesView.retryingId = null;
        saveProgress();
        renderMistakes();
      });
    });
  }

  // ==================== WIRE STATIC EVENTS ====================
  function bindEvents() {
    // Sidebar + Mobile nav
    document.querySelectorAll('.nav-item, .mnav-item').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Dashboard actions
    document.getElementById('dash-continue-remaining').addEventListener('click', () => {
      state.mcq.onlyIds = null;
      state.mcq.subject = 'ALL';
      state.mcq.topic = 'ALL';
      state.mcq.year = 'ALL';
      const remainingCount = state.allQuestions.filter(q => !state.progress.answers[q.id]).length;
      state.mcq.status = remainingCount > 0 ? 'unanswered' : 'all';
      document.getElementById('mcq-filter-status').value = state.mcq.status;
      document.getElementById('mcq-filter-subject').value = 'ALL';
      document.getElementById('mcq-filter-topic').value = 'ALL';
      document.getElementById('mcq-filter-year').value = 'ALL';
      rebuildMcqQueue(false);
      switchView('mcq');
    });

    document.getElementById('dash-start-over').addEventListener('click', () => {
      state.mcq.onlyIds = null;
      state.mcq.status = 'all';
      state.mcq.subject = 'ALL';
      state.mcq.topic = 'ALL';
      state.mcq.year = 'ALL';
      state.mcq.sessionAnswers = {};
      state.mcq.examRevealed = false;
      document.getElementById('mcq-filter-status').value = 'all';
      document.getElementById('mcq-filter-subject').value = 'ALL';
      document.getElementById('mcq-filter-topic').value = 'ALL';
      document.getElementById('mcq-filter-year').value = 'ALL';
      rebuildMcqQueue(false);
      switchView('mcq');
    });

    document.getElementById('dash-export-progress').addEventListener('click', () => {
      const backup = {
        exportedAt: new Date().toISOString(),
        progress: state.progress,
        importedQuestions: state.importedQuestions,
        clinicalQuest: window.OBGYNQuest?.exportState ? window.OBGYNQuest.exportState() : null
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `obgyn-progress-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      const st = document.getElementById('dash-backup-status');
      st.textContent = '✓ Progress backup downloaded! Keep this file to restore on another device.';
      st.style.color = 'var(--success-text)';
      st.classList.remove('hidden');
    });

    document.getElementById('dash-import-progress').addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const st = document.getElementById('dash-backup-status');
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || !parsed.progress || typeof parsed.progress !== 'object') {
            throw new Error('Invalid progress backup file.');
          }
          state.progress = {
            answers: parsed.progress.answers || {},
            mistakes: parsed.progress.mistakes || {},
            meqOsceStatus: parsed.progress.meqOsceStatus || {},
            recentTopics: Array.isArray(parsed.progress.recentTopics) ? parsed.progress.recentTopics : []
          };
          if (Array.isArray(parsed.importedQuestions)) {
            state.importedQuestions = parsed.importedQuestions;
            saveImported();
            mergeAllQuestions();
            populateFilterDropdowns();
          }
          if (parsed.clinicalQuest && window.OBGYNQuest?.importState) {
            window.OBGYNQuest.importState(parsed.clinicalQuest);
          }
          saveProgress();
          rebuildMcqQueue(false);
          renderDashboard();
          st.textContent = `✓ Restored progress (${Object.keys(state.progress.answers).length} completed questions).`;
          st.style.color = 'var(--success-text)';
          st.classList.remove('hidden');
        } catch (err) {
          st.textContent = `✕ Restore failed: ${err.message}`;
          st.style.color = 'var(--danger-text)';
          st.classList.remove('hidden');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('dash-reset-progress').addEventListener('click', () => {
      if (!confirm('Reset all study progress, scores, and Mistake Notebook? (Imported questions will be kept.)')) return;
      state.progress = { answers: {}, mistakes: {}, meqOsceStatus: {}, recentTopics: [] };
      state.mcq.sessionAnswers = {};
      state.mcq.examRevealed = false;
      saveProgress();
      renderDashboard();
    });

    document.querySelectorAll('.quick-action').forEach(btn => {
      btn.addEventListener('click', () => {
        const goto = btn.dataset.goto;
        const subj = btn.dataset.filterSubject;
        if (goto === 'mcq' && subj) {
          state.mcq.subject = subj;
          state.mcq.topic = 'ALL';
          state.mcq.year = 'ALL';
          state.mcq.onlyIds = null;
          document.getElementById('mcq-filter-subject').value = subj;
          document.getElementById('mcq-filter-topic').value = 'ALL';
          document.getElementById('mcq-filter-year').value = 'ALL';
          rebuildMcqQueue(false);
        }
        switchView(goto);
      });
    });

    // MCQ Controls
    document.getElementById('mcq-filter-status').addEventListener('change', e => {
      state.mcq.status = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('mcq-filter-subject').addEventListener('change', e => {
      state.mcq.subject = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('mcq-filter-topic').addEventListener('change', e => {
      state.mcq.topic = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('dash-qa-ai-mcqs')?.addEventListener('click', () => {
      state.mcq.source = 'ai';
      state.mcq.status = 'unanswered';
      state.mcq.subject = 'ALL';
      state.mcq.topic = 'ALL';
      state.mcq.difficulty = 'ALL';
      state.mcq.competency = 'ALL';
      state.mcq.year = 'ALL';
      state.mcq.count = 'ALL';
      state.mcq.onlyIds = null;
      syncMcqFilterDropdowns();
      rebuildMcqQueue(false);
      switchView('mcq');
    });

    document.getElementById('mcq-filter-source')?.addEventListener('change', e => {
      state.mcq.source = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('mcq-filter-difficulty')?.addEventListener('change', e => {
      state.mcq.difficulty = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('mcq-filter-competency')?.addEventListener('change', e => {
      state.mcq.competency = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('mcq-filter-count')?.addEventListener('change', e => {
      state.mcq.count = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('mcq-filter-year').addEventListener('change', e => {
      state.mcq.year = e.target.value;
      state.mcq.onlyIds = null;
      rebuildMcqQueue(false);
      renderMcq();
    });
    document.getElementById('mcq-mode').addEventListener('change', e => {
      state.mcq.mode = e.target.value;
      state.mcq.examRevealed = false;
      renderMcq();
    });
    document.getElementById('mcq-shuffle-btn').addEventListener('click', () => {
      state.mcq.queue = shuffleArray(state.mcq.queue);
      state.mcq.index = 0;
      renderMcq();
    });
    document.getElementById('mcq-reset-session-btn').addEventListener('click', () => {
      state.mcq.sessionAnswers = {};
      state.mcq.examRevealed = false;
      state.mcq.index = 0;
      renderMcq();
    });
    document.getElementById('mcq-finish-exam-btn').addEventListener('click', finishExamMode);
    document.getElementById('mcq-prev-btn').addEventListener('click', () => {
      if (state.mcq.index > 0) {
        state.mcq.index--;
        state.mcq.questionShownAt = Date.now();
        renderMcq();
      }
    });
    document.getElementById('mcq-next-btn').addEventListener('click', () => {
      if (state.mcq.index < state.mcq.queue.length - 1) {
        state.mcq.index++;
        state.mcq.questionShownAt = Date.now();
        renderMcq();
      }
    });

    // Exam Bank Controls
    document.getElementById('bank-filter-year').addEventListener('change', e => {
      state.bank.year = e.target.value;
      renderExamBank();
    });
    document.getElementById('bank-filter-subject').addEventListener('change', e => {
      state.bank.subject = e.target.value;
      renderExamBank();
    });
    document.getElementById('bank-filter-topic').addEventListener('change', e => {
      state.bank.topic = e.target.value;
      renderExamBank();
    });
    document.getElementById('bank-search').addEventListener('input', e => {
      state.bank.search = e.target.value;
      renderExamBank();
    });
    document.getElementById('bank-show-answers').addEventListener('change', e => {
      state.bank.expandAll = e.target.checked;
      renderExamBank();
    });
    document.getElementById('exambank-practice-filtered').addEventListener('click', () => {
      const ids = getFilteredBankQuestions().map(q => q.id);
      if (ids.length === 0) return;
      state.mcq.subject = 'ALL';
      state.mcq.topic = 'ALL';
      state.mcq.year = 'ALL';
      state.mcq.onlyIds = ids;
      document.getElementById('mcq-filter-subject').value = 'ALL';
      document.getElementById('mcq-filter-topic').value = 'ALL';
      document.getElementById('mcq-filter-year').value = 'ALL';
      rebuildMcqQueue(false);
      switchView('mcq');
    });

    // JSON Import & Template
    document.getElementById('json-import-input').addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (file) handleJsonImport(file);
      e.target.value = '';
    });
    document.getElementById('download-json-template').addEventListener('click', downloadJsonTemplate);
    document.getElementById('clear-imported-btn').addEventListener('click', () => {
      if (!confirm('Remove all custom imported JSON questions?')) return;
      state.importedQuestions = [];
      saveImported();
      mergeAllQuestions();
      populateFilterDropdowns();
      rebuildMcqQueue(false);
      renderExamBank();
      updateGlobalBadges();
      document.getElementById('import-status-msg').classList.add('hidden');
    });

    // MEQ & OSCE Controls
    document.querySelectorAll('[data-mo-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mo.type = btn.dataset.moType;
        document.querySelectorAll('[data-mo-type]').forEach(b => b.classList.toggle('active', b === btn));
        renderMeqOsce();
      });
    });
    document.getElementById('mo-filter-year').addEventListener('change', e => {
      state.mo.year = e.target.value;
      renderMeqOsce();
    });
    document.getElementById('mo-filter-subject').addEventListener('change', e => {
      state.mo.subject = e.target.value;
      renderMeqOsce();
    });
    document.getElementById('mo-filter-status').addEventListener('change', e => {
      state.mo.status = e.target.value;
      renderMeqOsce();
    });
    document.getElementById('mo-search').addEventListener('input', e => {
      state.mo.search = e.target.value;
      renderMeqOsce();
    });
    document.getElementById('mo-expand-all').addEventListener('change', e => {
      state.mo.expandAll = e.target.checked;
      renderMeqOsce();
    });

    // Knowledge Base Controls
    document.querySelectorAll('[data-kb-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.kb.mode = btn.dataset.kbMode;
        document.querySelectorAll('[data-kb-mode]').forEach(b => b.classList.toggle('active', b === btn));
        renderKnowledgeBase();
      });
    });
    const kbSel = document.getElementById('kb-chapter-select');
    if (kbSel) {
      kbSel.addEventListener('change', e => loadMasterChapter(e.target.value));
    }
    document.querySelectorAll('[data-master-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.kb.masterCat = btn.dataset.masterCat;
        document.querySelectorAll('[data-master-cat]').forEach(b => b.classList.toggle('active', b === btn));
        populateMasterSelect();
      });
    });
    const mSearch = document.getElementById('kb-master-search');
    if (mSearch) {
      mSearch.addEventListener('input', e => {
        state.kb.masterSearch = e.target.value;
        populateMasterSelect();
      });
    }
    const prevCh = document.getElementById('kb-prev-ch');
    const nextCh = document.getElementById('kb-next-ch');
    if (prevCh) {
      prevCh.addEventListener('click', () => {
        const list = getFilteredMasterChapters();
        const idx = list.findIndex(c => c.id === state.kb.selectedChapterId);
        if (idx > 0) loadMasterChapter(list[idx - 1].id);
      });
    }
    if (nextCh) {
      nextCh.addEventListener('click', () => {
        const list = getFilteredMasterChapters();
        const idx = list.findIndex(c => c.id === state.kb.selectedChapterId);
        if (idx >= 0 && idx < list.length - 1) loadMasterChapter(list[idx + 1].id);
      });
    }
    document.querySelectorAll('[data-kb-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.kb.category = btn.dataset.kbCat;
        document.querySelectorAll('[data-kb-cat]').forEach(b => b.classList.toggle('active', b === btn));
        renderKnowledgeBase();
      });
    });
    document.getElementById('kb-search').addEventListener('input', e => {
      state.kb.search = e.target.value;
      renderKnowledgeBase();
    });

    // Mistake Notebook Controls
    document.querySelectorAll('[data-mistake-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mistakesView.filter = btn.dataset.mistakeFilter;
        document.querySelectorAll('[data-mistake-filter]').forEach(b => b.classList.toggle('active', b === btn));
        renderMistakes();
      });
    });
    document.getElementById('mistakes-retry-all-btn').addEventListener('click', () => {
      const ids = Object.entries(state.progress.mistakes)
        .filter(([, m]) => !m.reviewed)
        .map(([id]) => id);
      if (ids.length === 0) return;
      state.mcq.subject = 'ALL';
      state.mcq.topic = 'ALL';
      state.mcq.year = 'ALL';
      state.mcq.onlyIds = ids;
      state.mcq.sessionAnswers = {};
      state.mcq.examRevealed = false;
      rebuildMcqQueue(false);
      switchView('mcq');
    });
  }

  // Expose lightweight bridge for Flashcards & Clinical Cases modules
  window.OBGYNApp = {
    getProfileId: () => 'default',
    switchView,
    getQuickSheets: () => state.quickSheetChapters
  };

  // ==================== BOOTSTRAP ====================
  async function init() {
    loadStorage();
    bindEvents();
    try {
      const [qRes, aiRes, kbRes, moRes, qsRes] = await Promise.all([
        fetch('data/questions.json'),
        fetch('data/ai-questions.json'),
        fetch('data/knowledge-base.json'),
        fetch('data/meq-osce.json'),
        fetch('OB_GYN_QUICK_SHEETS/manifest.json')
      ]);
      const qData = await qRes.json();
      const aiData = aiRes.ok ? await aiRes.json() : { questions: [] };
      const kbData = kbRes.ok ? await kbRes.json() : { topics: [] };
      const moData = moRes.ok ? await moRes.json() : { items: [] };
      const qsData = qsRes.ok ? await qsRes.json() : { chapters: [] };
      state.baseQuestions = qData.questions || [];
      state.aiQuestions = aiData.questions || [];
      state.kbTopics = kbData.topics || [];
      state.meqOsceItems = moData.items || [];
      state.quickSheetChapters = qsData.chapters || [];
      mergeAllQuestions();
      populateFilterDropdowns();
      rebuildMcqQueue(false);
      renderDashboard();
    } catch (err) {
      console.error('Failed to load initial data:', err);
      document.getElementById('view-dashboard').innerHTML = `
        <div class="card">
          <h2>Unable to load local JSON files</h2>
          <p class="subtitle" style="margin-top:8px;">Please start the app using a local web server (e.g., <code>python3 -m http.server 8000</code>) and open <code>http://localhost:8000</code>.</p>
        </div>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
