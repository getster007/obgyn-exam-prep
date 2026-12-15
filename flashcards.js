(() => {
  'use strict';

  // ==================== FSRS v4.5 SPACED REPETITION ENGINE ====================
  const FSRS_W = [
    0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234,
    1.616, 0.1544, 1.0824, 1.9813, 0.0953, 0.2975, 2.2042, 0.2407,
    2.9466, 0.5034, 0.6567
  ];
  const FSRS_FACTOR = 19 / 81;
  const FSRS_DECAY = -0.5;
  const MS_PER_DAY = 86400000;

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function daysBetween(isoA, isoB) {
    if (!isoA || !isoB) return 0;
    return Math.max(0, (new Date(isoB).getTime() - new Date(isoA).getTime()) / MS_PER_DAY);
  }

  function fsrsRetrievability(elapsedDays, stability) {
    if (!stability || stability <= 0) return 0;
    return Math.pow(1 + FSRS_FACTOR * (elapsedDays / stability), FSRS_DECAY);
  }

  function fsrsInitStability(rating) {
    return Math.max(0.1, FSRS_W[rating - 1]);
  }

  function fsrsInitDifficulty(rating) {
    return clamp(FSRS_W[4] - Math.exp(FSRS_W[5] * (rating - 1)) + 1, 1, 10);
  }

  function fsrsNextDifficulty(d, rating) {
    const nextD = d - FSRS_W[6] * (rating - 3);
    const meanReverted = FSRS_W[7] * fsrsInitDifficulty(4) + (1 - FSRS_W[7]) * nextD;
    return clamp(meanReverted, 1, 10);
  }

  function fsrsNextRecallStability(d, s, r, rating) {
    const hardPenalty = rating === 2 ? FSRS_W[15] : 1;
    const easyBonus = rating === 4 ? FSRS_W[16] : 1;
    const inc = Math.exp(FSRS_W[8]) *
      (11 - d) *
      Math.pow(s, -FSRS_W[9]) *
      (Math.exp((1 - r) * FSRS_W[10]) - 1) *
      hardPenalty *
      easyBonus;
    return Math.max(0.1, s * (1 + inc));
  }

  function fsrsNextForgetStability(d, s, r) {
    const sAfter = FSRS_W[11] *
      Math.pow(d, -FSRS_W[12]) *
      (Math.pow(s + 1, FSRS_W[13]) - 1) *
      Math.exp((1 - r) * FSRS_W[14]);
    return Math.max(0.1, Math.min(s, sAfter));
  }

  function fsrsIntervalDays(stability, desiredRetention = 0.9) {
    const raw = (stability / FSRS_FACTOR) * (Math.pow(desiredRetention, 1 / FSRS_DECAY) - 1);
    return Math.max(1, Math.round(raw));
  }

  function scheduleFsrsCard(prev, rating, now = new Date(), desiredRetention = 0.9) {
    const nowIso = now.toISOString();
    const isNew = !prev || prev.state === 'new' || !prev.reps;

    let stability, difficulty, scheduledDays, nextState, reps, lapses;
    let dueMs;

    if (isNew) {
      stability = fsrsInitStability(rating);
      difficulty = fsrsInitDifficulty(rating);
      reps = 1;
      lapses = rating === 1 ? 1 : 0;

      if (rating === 1) {
        nextState = 'learning';
        scheduledDays = 0;
        dueMs = now.getTime() + 10 * 60 * 1000; // 10 minutes
      } else if (rating === 2) {
        nextState = 'learning';
        scheduledDays = 1;
        dueMs = now.getTime() + 12 * 3600 * 1000; // 12 hours
      } else if (rating === 3) {
        nextState = 'review';
        scheduledDays = Math.max(1, fsrsIntervalDays(stability, desiredRetention));
        dueMs = now.getTime() + scheduledDays * MS_PER_DAY;
      } else {
        nextState = 'review';
        scheduledDays = Math.max(4, fsrsIntervalDays(stability, desiredRetention));
        dueMs = now.getTime() + scheduledDays * MS_PER_DAY;
      }
    } else {
      const elapsed = daysBetween(prev.lastReview, nowIso);
      const r = fsrsRetrievability(elapsed, prev.stability || 1);
      difficulty = fsrsNextDifficulty(prev.difficulty || 5, rating);
      reps = (prev.reps || 0) + 1;
      lapses = prev.lapses || 0;

      if (rating === 1) {
        stability = fsrsNextForgetStability(difficulty, prev.stability || 1, r);
        lapses += 1;
        nextState = 'relearning';
        scheduledDays = 0;
        dueMs = now.getTime() + 10 * 60 * 1000; // 10 minutes
      } else {
        stability = fsrsNextRecallStability(difficulty, prev.stability || 1, r, rating);
        nextState = 'review';
        scheduledDays = fsrsIntervalDays(stability, desiredRetention);
        if (rating === 2) {
          scheduledDays = Math.max(1, Math.round(scheduledDays * 0.8));
        } else if (rating === 4) {
          scheduledDays = Math.max(scheduledDays + 1, Math.round(scheduledDays * 1.3));
        }
        dueMs = now.getTime() + scheduledDays * MS_PER_DAY;
      }
    }

    return {
      ...(prev || {}),
      state: nextState,
      stability: Number(stability.toFixed(3)),
      difficulty: Number(difficulty.toFixed(3)),
      scheduledDays,
      reps,
      lapses,
      lastReview: nowIso,
      dueDate: new Date(dueMs).toISOString()
    };
  }

  function formatIntervalLabel(prev, rating, desiredRetention = 0.9) {
    const sim = scheduleFsrsCard(prev, rating, new Date(), desiredRetention);
    const diffMs = new Date(sim.dueDate).getTime() - Date.now();
    const mins = Math.round(diffMs / 60000);
    if (mins < 60) return `${Math.max(1, mins)}m`;
    const hours = Math.round(diffMs / 3600000);
    if (hours < 24) return `${hours}h`;
    const days = Math.round(diffMs / MS_PER_DAY);
    if (days < 30) return `${days}d`;
    const months = (days / 30).toFixed(1).replace(/\.0$/, '');
    return `${months}mo`;
  }

  // ==================== MODULE STATE ====================
  const fcState = {
    baseCards: [],
    loaded: false,
    subtab: 'study', // 'study' | 'library' | 'generate'
    userData: null,

    // Active study session
    session: {
      active: false,
      modeLabel: 'Daily FSRS Review',
      queue: [],
      index: 0,
      flipped: false,
      reviewedInSession: 0,
      shuffled: false,
      cardShownAt: 0
    },

    // Library filters
    lib: {
      subject: 'ALL',
      topic: 'ALL',
      difficulty: 'ALL',
      status: 'ALL', // ALL | due | new | mastered | bookmarked | personal
      search: ''
    },

    // Personal card editor modal
    editingCardId: null,

    // Quick-Sheet AI-assisted generator state
    generator: {
      selectedChapterId: '',
      candidates: [],
      loading: false,
      statusMsg: ''
    }
  };

  function getProfileId() {
    return (window.OBGYNApp && typeof window.OBGYNApp.getProfileId === 'function')
      ? window.OBGYNApp.getProfileId()
      : 'default';
  }

  function storageKey() {
    return `mdcu_obgyn_fc_${getProfileId()}_v1`;
  }

  function defaultUserData() {
    return {
      schemaVersion: 1,
      userId: getProfileId(),
      settings: {
        dailyNewLimit: 15,
        dailyReviewLimit: 100,
        targetRetention: 0.9
      },
      cardStates: {},
      customCards: [],
      reviewLog: [],
      streak: {
        current: 0,
        lastStudyDate: null
      }
    };
  }

  function loadUserData() {
    try {
      const raw = localStorage.getItem(storageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        fcState.userData = {
          ...defaultUserData(),
          ...parsed,
          settings: { ...defaultUserData().settings, ...(parsed.settings || {}) },
          cardStates: parsed.cardStates || {},
          customCards: Array.isArray(parsed.customCards) ? parsed.customCards : [],
          reviewLog: Array.isArray(parsed.reviewLog) ? parsed.reviewLog : [],
          streak: { ...defaultUserData().streak, ...(parsed.streak || {}) }
        };
        return;
      }
    } catch (e) {
      console.warn('Flashcards load error:', e);
    }
    fcState.userData = defaultUserData();
  }

  function saveUserData() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(fcState.userData));
    } catch (e) {
      console.warn('Flashcards save error:', e);
    }
  }

  function getAllCards() {
    const map = new Map();
    for (const c of fcState.baseCards) map.set(c.id, c);
    for (const c of (fcState.userData?.customCards || [])) map.set(c.id, c);
    return Array.from(map.values());
  }

  function getCardState(cardId) {
    return (fcState.userData?.cardStates && fcState.userData.cardStates[cardId]) || {
      state: 'new',
      stability: 0,
      difficulty: 5,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      dueDate: null,
      lastReview: null,
      bookmarked: false
    };
  }

  function isCardDue(cardId, nowMs = Date.now()) {
    const st = getCardState(cardId);
    if (st.state === 'new' || !st.dueDate) return false;
    return new Date(st.dueDate).getTime() <= nowMs;
  }

  function isCardMastered(cardId) {
    const st = getCardState(cardId);
    return st.state === 'review' && (st.stability || 0) >= 14 && (st.reps || 0) >= 2;
  }

  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ==================== DASHBOARD STATS & QUEUE BUILDING ====================
  function computeStats() {
    const cards = getAllCards();
    const today = todayStr();
    const nowMs = Date.now();
    const logs = fcState.userData.reviewLog || [];

    let dueCount = 0;
    let newCount = 0;
    let masteredCount = 0;
    let bookmarkedCount = 0;

    for (const c of cards) {
      const st = getCardState(c.id);
      if (st.bookmarked) bookmarkedCount++;
      if (st.state === 'new' || !st.reps) {
        newCount++;
      } else if (isCardDue(c.id, nowMs)) {
        dueCount++;
      }
      if (isCardMastered(c.id)) masteredCount++;
    }

    const todayLogs = logs.filter(l => l.date === today);
    const reviewedToday = todayLogs.length;
    const newIntroducedToday = todayLogs.filter(l => l.wasNew).length;

    const totalLogs = logs.length;
    const recallSuccess = logs.filter(l => l.rating >= 3).length;
    const recallAccuracy = totalLogs > 0 ? Math.round((recallSuccess / totalLogs) * 100) : null;

    // 7-day retention trend
    const trend = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * MS_PER_DAY);
      const ds = todayStr(d);
      const dayLogs = logs.filter(l => l.date === ds);
      const ok = dayLogs.filter(l => l.rating >= 3).length;
      trend.push({
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        total: dayLogs.length,
        pct: dayLogs.length > 0 ? Math.round((ok / dayLogs.length) * 100) : null
      });
    }

    // Weakest topics (from logs & high difficulty)
    const topicMap = {};
    for (const l of logs) {
      if (!l.topic) continue;
      if (!topicMap[l.topic]) topicMap[l.topic] = { total: 0, fail: 0 };
      topicMap[l.topic].total++;
      if (l.rating <= 2) topicMap[l.topic].fail++;
    }
    const weakestTopics = Object.entries(topicMap)
      .map(([topic, d]) => ({ topic, total: d.total, accuracy: Math.round(((d.total - d.fail) / d.total) * 100) }))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 4);

    // Streak validity check
    let streak = fcState.userData.streak?.current || 0;
    const lastDate = fcState.userData.streak?.lastStudyDate;
    if (lastDate) {
      const yesterday = todayStr(new Date(Date.now() - MS_PER_DAY));
      if (lastDate !== today && lastDate !== yesterday) {
        streak = 0;
      }
    }

    const remainingNewAllowance = Math.max(0, (fcState.userData.settings.dailyNewLimit || 15) - newIntroducedToday);
    const dueTodayTotal = dueCount + Math.min(newCount, remainingNewAllowance);

    return {
      totalCards: cards.length,
      dueReviews: dueCount,
      dueTodayTotal,
      newCount,
      newRemainingAllowance: remainingNewAllowance,
      reviewedToday,
      masteredCount,
      bookmarkedCount,
      streak,
      recallAccuracy,
      trend,
      weakestTopics
    };
  }

  function buildDailyQueue(opts = {}) {
    const cards = getAllCards();
    const nowMs = Date.now();
    const settings = fcState.userData.settings;
    const today = todayStr();
    const todayLogs = (fcState.userData.reviewLog || []).filter(l => l.date === today);
    const newAlready = todayLogs.filter(l => l.wasNew).length;
    const revAlready = todayLogs.filter(l => !l.wasNew).length;

    let pool = cards.slice();
    if (opts.topic && opts.topic !== 'ALL') pool = pool.filter(c => c.topic === opts.topic);
    if (opts.subject && opts.subject !== 'ALL') pool = pool.filter(c => c.subject === opts.subject);
    if (opts.bookmarkedOnly) pool = pool.filter(c => getCardState(c.id).bookmarked);

    // 1. Overdue & relearning/learning due cards prioritized by urgency & difficulty
    const dueCards = pool.filter(c => isCardDue(c.id, nowMs)).sort((a, b) => {
      const sa = getCardState(a.id);
      const sb = getCardState(b.id);
      const aRelearn = (sa.state === 'relearning' || sa.state === 'learning') ? 1 : 0;
      const bRelearn = (sb.state === 'relearning' || sb.state === 'learning') ? 1 : 0;
      if (aRelearn !== bRelearn) return bRelearn - aRelearn;
      const aDue = new Date(sa.dueDate).getTime();
      const bDue = new Date(sb.dueDate).getTime();
      if (aDue !== bDue) return aDue - bDue;
      return (sb.difficulty || 5) - (sa.difficulty || 5);
    });

    const revLimit = opts.ignoreLimits ? dueCards.length : Math.max(0, (settings.dailyReviewLimit || 100) - revAlready);
    const selectedDue = dueCards.slice(0, revLimit);

    // 2. Gradual new card introduction
    const newCards = pool.filter(c => {
      const st = getCardState(c.id);
      return st.state === 'new' || !st.reps;
    });
    const newLimit = opts.ignoreLimits ? newCards.length : Math.max(0, (settings.dailyNewLimit || 15) - newAlready);
    const selectedNew = newCards.slice(0, newLimit);

    let queue = [...selectedDue, ...selectedNew];
    if (queue.length === 0 && opts.allowAhead) {
      // Study ahead: sort by earliest dueDate
      queue = pool.slice().sort((a, b) => {
        const da = getCardState(a.id).dueDate ? new Date(getCardState(a.id).dueDate).getTime() : 0;
        const db = getCardState(b.id).dueDate ? new Date(getCardState(b.id).dueDate).getTime() : 0;
        return da - db;
      });
    }
    return queue;
  }

  function startSession(queue, modeLabel = 'Daily FSRS Review') {
    fcState.subtab = 'study';
    fcState.session = {
      active: true,
      modeLabel,
      queue: queue.slice(),
      index: 0,
      flipped: false,
      reviewedInSession: 0,
      shuffled: false,
      cardShownAt: Date.now()
    };
    renderAll();
  }

  function rateCurrentCard(rating) {
    const sess = fcState.session;
    const card = sess.queue[sess.index];
    if (!card) return;

    const prev = getCardState(card.id);
    const wasNew = prev.state === 'new' || !prev.reps;
    const nextSt = scheduleFsrsCard(prev, rating, new Date(), fcState.userData.settings.targetRetention || 0.9);
    fcState.userData.cardStates[card.id] = nextSt;

    const today = todayStr();
    fcState.userData.reviewLog.push({
      cardId: card.id,
      rating,
      wasNew,
      topic: card.topic,
      date: today,
      timestamp: new Date().toISOString(),
      elapsedMs: Date.now() - (sess.cardShownAt || Date.now())
    });
    if (fcState.userData.reviewLog.length > 2000) {
      fcState.userData.reviewLog = fcState.userData.reviewLog.slice(-2000);
    }

    // Update streak
    const last = fcState.userData.streak.lastStudyDate;
    const yesterday = todayStr(new Date(Date.now() - MS_PER_DAY));
    if (last !== today) {
      fcState.userData.streak.current = (last === yesterday) ? (fcState.userData.streak.current || 0) + 1 : 1;
      fcState.userData.streak.lastStudyDate = today;
    }

    saveUserData();
    sess.reviewedInSession++;

    // If rated Again (1), re-queue card 2 positions later in current session for immediate reinforcement
    if (rating === 1) {
      const insertAt = Math.min(sess.queue.length, sess.index + 3);
      sess.queue.splice(insertAt, 0, card);
    }

    if (sess.index < sess.queue.length - 1) {
      sess.index++;
      sess.flipped = false;
      sess.cardShownAt = Date.now();
    } else {
      sess.index = sess.queue.length; // completed
      sess.flipped = false;
    }

    renderAll();
  }

  function toggleBookmark(cardId) {
    const prev = getCardState(cardId);
    fcState.userData.cardStates[cardId] = { ...prev, bookmarked: !prev.bookmarked };
    saveUserData();
    renderAll();
  }

  // ==================== QUICK SHEET AI-ASSISTED FLASHCARD GENERATOR ====================
  async function generateFromQuickSheet(chapterId) {
    const chapters = (window.OBGYNApp && window.OBGYNApp.getQuickSheets) ? window.OBGYNApp.getQuickSheets() : [];
    const ch = chapters.find(c => c.id === chapterId);
    if (!ch) return;

    fcState.generator.loading = true;
    fcState.generator.statusMsg = `Extracting high-yield cards from ${ch.title}...`;
    fcState.generator.candidates = [];
    renderGeneratorPanel();

    try {
      const sheetUrl = ch.path || (ch.file ? `OB_GYN_QUICK_SHEETS/${ch.file}` : '');
      const res = await fetch(sheetUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const md = await res.text();
      const candidates = extractCardsFromMarkdown(md, ch);
      fcState.generator.candidates = candidates;
      fcState.generator.statusMsg = candidates.length > 0
        ? `Extracted ${candidates.length} focused candidate cards from ${ch.code || ch.title}. Review, edit, and approve before adding.`
        : 'No structured bullets/criteria detected in this sheet.';
    } catch (e) {
      fcState.generator.statusMsg = `Could not load quick sheet: ${e.message}`;
    } finally {
      fcState.generator.loading = false;
      renderGeneratorPanel();
    }
  }

  function extractCardsFromMarkdown(md, ch) {
    const existingFronts = new Set(getAllCards().map(c => c.front.toLowerCase().trim()));
    const lines = md.split('\n');
    let section = 'Overview';
    const candidates = [];

    const cleanMd = (s) => s.replace(/\*\*/g, '').replace(/`/g, '').trim();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (/^#{2,3}\s+/.test(line)) {
        section = cleanMd(line.replace(/^#{2,3}\s+/, '').replace(/^\d+\.\s*/, ''));
        continue;
      }

      // Extract high-yield bold lead-in bullets: "- **Key term**: explanation..."
      const m = line.match(/^[-*]\s+\*\*([^*]{3,90})\*\*[:\s—–-]+(.{15,})$/);
      if (m) {
        const keyTerm = cleanMd(m[1]);
        const detail = cleanMd(m[2]);
        if (/^(reference|source|note)/i.test(keyTerm)) continue;
        const front = `[${ch.title}] What are the key clinical facts, criteria, or management for: ${keyTerm}?`;
        if (existingFronts.has(front.toLowerCase())) continue;

        candidates.push({
          tempId: `gen-${ch.id}-${candidates.length + 1}`,
          selected: true,
          subject: ch.category === 'Gynecology' ? 'Gynecology' : 'Obstetrics',
          topic: ch.title.replace(/^(OB|GYN)\d+\s*[:—-]\s*/i, ''),
          subtopic: section,
          difficulty: /pearl|trap|management|criteria|threshold/i.test(section) ? 'Intermediate' : 'Basic',
          tags: [ch.id, section.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)],
          front,
          answer: detail,
          explanation: `Extracted from section "${section}" of ${ch.title}.`,
          criteria: /(\d|≥|≤|>|<|mg|mL|cm|mmHg|wks|weeks|%|IU)/i.test(detail) ? detail : '',
          clinicalSignificance: `High-yield concept from MDCU ${ch.category} syllabus (${section}).`,
          examPearl: /pearl|trap/i.test(section) ? detail : 'Verify numerical cutoffs and exceptions against the full Quick Sheet.',
          reference: `${ch.path || ch.file || ch.title} — Section: ${section} (Source-extracted; review before adding)`,
          sourceType: 'quick_sheet_extracted'
        });
        if (candidates.length >= 10) break;
      }
    }
    return candidates;
  }

  // ==================== RENDERING ====================
  function renderAll() {
    const root = document.getElementById('view-flashcards');
    if (!root) return;

    // Update subtab buttons
    root.querySelectorAll('[data-fc-subtab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.fcSubtab === fcState.subtab);
    });

    const studyPanel = document.getElementById('fc-panel-study');
    const libPanel = document.getElementById('fc-panel-library');
    const genPanel = document.getElementById('fc-panel-generate');
    if (studyPanel) studyPanel.classList.toggle('hidden', fcState.subtab !== 'study');
    if (libPanel) libPanel.classList.toggle('hidden', fcState.subtab !== 'library');
    if (genPanel) genPanel.classList.toggle('hidden', fcState.subtab !== 'generate');

    renderDashboardAndStudy();
    if (fcState.subtab === 'library') renderLibrary();
    if (fcState.subtab === 'generate') renderGeneratorPanel();

    // Update sidebar badge
    const stats = computeStats();
    const badge = document.getElementById('sidebar-fc-due');
    if (badge) {
      badge.textContent = stats.dueTodayTotal;
      badge.classList.toggle('zero', stats.dueTodayTotal === 0);
    }
  }

  function renderDashboardAndStudy() {
    const dashEl = document.getElementById('fc-dashboard-summary');
    const stageEl = document.getElementById('fc-study-stage');
    if (!dashEl || !stageEl) return;

    const stats = computeStats();
    const settings = fcState.userData.settings;

    // 7-day retention bars
    const trendHtml = stats.trend.map(t => {
      const h = t.pct === null ? 8 : Math.max(12, t.pct);
      const cls = t.pct === null ? 'empty' : (t.pct >= 80 ? 'good' : (t.pct >= 60 ? 'mid' : 'low'));
      return `
        <div class="fc-trend-col" title="${t.label}: ${t.total} reviews${t.pct !== null ? ` (${t.pct}% recall)` : ''}">
          <div class="fc-trend-bar-wrap">
            <div class="fc-trend-bar ${cls}" style="height:${h}%"></div>
          </div>
          <span class="fc-trend-day">${t.label}</span>
        </div>
      `;
    }).join('');

    const weakHtml = stats.weakestTopics.length > 0
      ? stats.weakestTopics.map(w => `
          <button class="topic-chip fc-weak-chip" data-fc-drill-topic="${esc(w.topic)}">
            ${esc(w.topic)} <strong>${w.accuracy}%</strong>
          </button>
        `).join('')
      : '<span class="muted">Complete reviews to identify your weakest topics automatically.</span>';

    dashEl.innerHTML = `
      <div class="kpi-grid fc-kpi-grid">
        <div class="kpi-card kpi-accent">
          <div class="kpi-label">Due Today</div>
          <div class="kpi-value">${stats.dueTodayTotal}</div>
          <div class="kpi-sub">${stats.dueReviews} review + ${Math.min(stats.newCount, stats.newRemainingAllowance)} new</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">New Cards</div>
          <div class="kpi-value">${stats.newCount}</div>
          <div class="kpi-sub">Limit: ${settings.dailyNewLimit}/day</div>
        </div>
        <div class="kpi-card kpi-success">
          <div class="kpi-label">Reviewed Today</div>
          <div class="kpi-value">${stats.reviewedToday}</div>
          <div class="kpi-sub">Daily cap: ${settings.dailyReviewLimit}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Mastered</div>
          <div class="kpi-value">${stats.masteredCount}</div>
          <div class="kpi-sub">of ${stats.totalCards} total cards</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Review Streak</div>
          <div class="kpi-value">${stats.streak}d</div>
          <div class="kpi-sub">Active recall streak</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Recall Accuracy</div>
          <div class="kpi-value">${stats.recallAccuracy !== null ? `${stats.recallAccuracy}%` : '—'}</div>
          <div class="kpi-sub">Good / Easy rate</div>
        </div>
      </div>

      <div class="fc-dash-row">
        <div class="card fc-dash-card">
          <div class="fc-dash-card-head">
            <h3>Daily FSRS Study Session</h3>
            <span class="badge badge-blue">FSRS v4.5</span>
          </div>
          <p class="muted" style="margin-bottom:14px;">Prioritizes overdue and difficult cards first, then introduces new cards gradually up to your daily limit.</p>
          <div class="fc-action-row">
            <button class="btn btn-primary" id="fc-start-daily-btn">Start Daily Review (${stats.dueTodayTotal})</button>
            <button class="btn btn-secondary btn-sm" id="fc-study-all-btn">Study Ahead / All (${stats.totalCards})</button>
            <button class="btn btn-ghost btn-sm" id="fc-study-bookmarked-btn">Bookmarked (${stats.bookmarkedCount})</button>
          </div>
          <div class="fc-limits-row">
            <label>New/day:
              <input type="number" id="fc-limit-new" min="1" max="100" value="${settings.dailyNewLimit}" />
            </label>
            <label>Reviews/day:
              <input type="number" id="fc-limit-rev" min="10" max="500" value="${settings.dailyReviewLimit}" />
            </label>
            <button class="btn btn-ghost btn-sm" id="fc-save-limits-btn">Save Limits</button>
          </div>
        </div>

        <div class="card fc-dash-card">
          <div class="fc-dash-card-head">
            <h3>7-Day Retention &amp; Weakest Topics</h3>
          </div>
          <div class="fc-trend-chart">${trendHtml}</div>
          <div style="margin-top:12px;">
            <div class="kpi-label" style="margin-bottom:6px;">Weakest Topics (Click to Drill)</div>
            <div class="recent-topics-wrap">${weakHtml}</div>
          </div>
        </div>
      </div>
    `;

    // Bind dashboard buttons
    const startBtn = document.getElementById('fc-start-daily-btn');
    if (startBtn) {
      startBtn.addEventListener('click', () => {
        const q = buildDailyQueue({ allowAhead: false });
        if (q.length === 0) {
          startSession(buildDailyQueue({ allowAhead: true }), 'All Caught Up — Study Ahead');
        } else {
          startSession(q, 'Daily FSRS Review');
        }
      });
    }
    const allBtn = document.getElementById('fc-study-all-btn');
    if (allBtn) {
      allBtn.addEventListener('click', () => {
        startSession(buildDailyQueue({ ignoreLimits: true, allowAhead: true }), 'Full Deck Study');
      });
    }
    const bmBtn = document.getElementById('fc-study-bookmarked-btn');
    if (bmBtn) {
      bmBtn.addEventListener('click', () => {
        const q = getAllCards().filter(c => getCardState(c.id).bookmarked);
        startSession(q, 'Bookmarked Cards');
      });
    }
    const saveLimitsBtn = document.getElementById('fc-save-limits-btn');
    if (saveLimitsBtn) {
      saveLimitsBtn.addEventListener('click', () => {
        const nVal = clamp(parseInt(document.getElementById('fc-limit-new').value, 10) || 15, 1, 100);
        const rVal = clamp(parseInt(document.getElementById('fc-limit-rev').value, 10) || 100, 10, 500);
        fcState.userData.settings.dailyNewLimit = nVal;
        fcState.userData.settings.dailyReviewLimit = rVal;
        saveUserData();
        renderAll();
      });
    }
    dashEl.querySelectorAll('[data-fc-drill-topic]').forEach(btn => {
      btn.addEventListener('click', () => {
        const topic = btn.dataset.fcDrillTopic;
        const q = getAllCards().filter(c => c.topic === topic);
        startSession(q, `Weak Topic Drill: ${topic}`);
      });
    });

    // Render interactive study stage
    renderStudyStage(stageEl);
  }

  function renderStudyStage(stageEl) {
    const sess = fcState.session;
    if (!sess.active) {
      stageEl.innerHTML = '';
      return;
    }

    if (sess.queue.length === 0) {
      stageEl.innerHTML = `
        <div class="card empty-state">
          <h3>No cards in this study set</h3>
          <p class="muted" style="margin-top:6px;">Bookmark cards in the Library or click "Start Daily Review" to begin.</p>
        </div>
      `;
      return;
    }

    if (sess.index >= sess.queue.length) {
      stageEl.innerHTML = `
        <div class="card empty-state">
          <h3>Session Complete!</h3>
          <p class="muted" style="margin-top:6px;">You reviewed <strong>${sess.reviewedInSession}</strong> card(s) in "${esc(sess.modeLabel)}". Your FSRS intervals and review history have been saved.</p>
          <div style="margin-top:16px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button class="btn btn-primary" id="fc-done-close">Back to Overview</button>
            <button class="btn btn-secondary" id="fc-done-restart">Study Ahead</button>
          </div>
        </div>
      `;
      document.getElementById('fc-done-close')?.addEventListener('click', () => {
        fcState.session.active = false;
        renderAll();
      });
      document.getElementById('fc-done-restart')?.addEventListener('click', () => {
        startSession(buildDailyQueue({ ignoreLimits: true, allowAhead: true }), 'Study Ahead');
      });
      return;
    }

    const card = sess.queue[sess.index];
    const st = getCardState(card.id);
    const pct = Math.round(((sess.index + 1) / sess.queue.length) * 100);
    const retention = fcState.userData.settings.targetRetention || 0.9;

    const sourceBadge = card.sourceType === 'personal'
      ? '<span class="badge badge-purple">Personal Card</span>'
      : (card.sourceType === 'quick_sheet_extracted'
        ? '<span class="badge badge-amber">Quick Sheet Extracted</span>'
        : '<span class="badge badge-green">Verified Source Card</span>');

    const dueMeta = st.dueDate
      ? `Next due: ${new Date(st.dueDate).toLocaleDateString()} • S=${st.stability}d • D=${st.difficulty}`
      : 'New card (not yet scheduled)';

    stageEl.innerHTML = `
      <div class="card fc-stage-shell">
        <div class="fc-stage-top">
          <div class="fc-stage-title">
            <strong>${esc(sess.modeLabel)}</strong>
            <span class="muted">• Card ${sess.index + 1} of ${sess.queue.length}</span>
          </div>
          <div class="fc-stage-tools">
            <button class="btn btn-ghost btn-sm" id="fc-shuffle-btn" title="Shuffle remaining cards">${sess.shuffled ? 'Shuffled ✓' : 'Shuffle'}</button>
            <button class="btn btn-ghost btn-sm" id="fc-bookmark-btn" title="Bookmark (B)">${st.bookmarked ? '★ Bookmarked' : '☆ Bookmark'}</button>
            <button class="btn btn-ghost btn-sm" id="fc-exit-session-btn">Close</button>
          </div>
        </div>

        <div class="fc-progress-track">
          <div class="fc-progress-fill" style="width:${pct}%"></div>
        </div>

        <div class="fc-meta-row">
          <span class="badge badge-blue">${esc(card.subject)}</span>
          <span class="badge badge-neutral">${esc(card.topic)}</span>
          ${card.subtopic ? `<span class="badge badge-neutral">${esc(card.subtopic)}</span>` : ''}
          <span class="badge badge-neutral">${esc(card.difficulty || 'Intermediate')}</span>
          ${sourceBadge}
        </div>

        <div class="fc-flip-scene">
          <div class="fc-flip-card ${sess.flipped ? 'is-flipped' : ''}" id="fc-flip-card" role="button" tabindex="0" aria-label="Flip flashcard">
            <div class="fc-face fc-face-front">
              <div class="fc-face-label">QUESTION / RECALL PROMPT</div>
              <div class="fc-front-prompt">${esc(card.front)}</div>
              <div class="fc-front-hint">Click card or press <kbd>Space</kbd> to reveal answer</div>
            </div>
            <div class="fc-face fc-face-back">
              <div class="fc-face-label">ANSWER &amp; CLINICAL RATIONALE</div>
              <div class="fc-back-answer">${esc(card.answer)}</div>
              ${card.explanation ? `<div class="fc-back-block"><strong>Explanation:</strong> ${esc(card.explanation)}</div>` : ''}
              ${card.criteria ? `<div class="fc-back-block fc-criteria-box"><strong>Criteria / Thresholds:</strong> ${esc(card.criteria)}</div>` : ''}
              ${card.clinicalSignificance ? `<div class="fc-back-block"><strong>Clinical Significance:</strong> ${esc(card.clinicalSignificance)}</div>` : ''}
              ${card.examPearl ? `<div class="fc-back-block fc-pearl-box"><strong>Exam Pearl:</strong> ${esc(card.examPearl)}</div>` : ''}
              <div class="fc-back-ref">
                <strong>Source:</strong> ${esc(card.reference || 'MDCU OB/GYN Study Material')}
                <span class="fc-fsrs-meta">• ${esc(dueMeta)}</span>
              </div>
            </div>
          </div>
        </div>

        ${!sess.flipped ? `
          <div class="fc-reveal-row">
            <button class="btn btn-primary" id="fc-flip-btn">Show Answer (Space)</button>
          </div>
        ` : `
          <div class="fc-rating-bar">
            <div class="fc-rating-prompt">How well did you recall this? (FSRS schedules your next review)</div>
            <div class="fc-rating-grid">
              <button class="fc-rate-btn rate-again" data-rate="1">
                <span class="rate-key">1</span>
                <strong>Again</strong>
                <span class="rate-int">${formatIntervalLabel(st, 1, retention)}</span>
              </button>
              <button class="fc-rate-btn rate-hard" data-rate="2">
                <span class="rate-key">2</span>
                <strong>Hard</strong>
                <span class="rate-int">${formatIntervalLabel(st, 2, retention)}</span>
              </button>
              <button class="fc-rate-btn rate-good" data-rate="3">
                <span class="rate-key">3</span>
                <strong>Good</strong>
                <span class="rate-int">${formatIntervalLabel(st, 3, retention)}</span>
              </button>
              <button class="fc-rate-btn rate-easy" data-rate="4">
                <span class="rate-key">4</span>
                <strong>Easy</strong>
                <span class="rate-int">${formatIntervalLabel(st, 4, retention)}</span>
              </button>
            </div>
          </div>
        `}

        <div class="fc-nav-row">
          <button class="btn btn-secondary btn-sm" id="fc-prev-btn" ${sess.index === 0 ? 'disabled' : ''}>← Previous</button>
          <span class="muted" style="font-size:12px;">Shortcuts: <kbd>Space</kbd> Flip • <kbd>1–4</kbd> Rate • <kbd>←/→</kbd> Nav • <kbd>B</kbd> Bookmark</span>
          <button class="btn btn-secondary btn-sm" id="fc-next-btn" ${sess.index >= sess.queue.length - 1 ? 'disabled' : ''}>Next →</button>
        </div>
      </div>
    `;

    const doFlip = () => {
      fcState.session.flipped = !fcState.session.flipped;
      renderStudyStage(stageEl);
    };
    document.getElementById('fc-flip-card')?.addEventListener('click', doFlip);
    document.getElementById('fc-flip-btn')?.addEventListener('click', doFlip);
    document.getElementById('fc-bookmark-btn')?.addEventListener('click', () => toggleBookmark(card.id));
    document.getElementById('fc-exit-session-btn')?.addEventListener('click', () => {
      fcState.session.active = false;
      renderAll();
    });
    document.getElementById('fc-shuffle-btn')?.addEventListener('click', () => {
      const head = sess.queue.slice(0, sess.index);
      const tail = sess.queue.slice(sess.index);
      for (let i = tail.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [tail[i], tail[j]] = [tail[j], tail[i]];
      }
      sess.queue = [...head, ...tail];
      sess.shuffled = true;
      sess.flipped = false;
      renderStudyStage(stageEl);
    });
    document.getElementById('fc-prev-btn')?.addEventListener('click', () => {
      if (sess.index > 0) {
        sess.index--;
        sess.flipped = false;
        sess.cardShownAt = Date.now();
        renderStudyStage(stageEl);
      }
    });
    document.getElementById('fc-next-btn')?.addEventListener('click', () => {
      if (sess.index < sess.queue.length - 1) {
        sess.index++;
        sess.flipped = false;
        sess.cardShownAt = Date.now();
        renderStudyStage(stageEl);
      }
    });
    stageEl.querySelectorAll('[data-rate]').forEach(btn => {
      btn.addEventListener('click', () => rateCurrentCard(parseInt(btn.dataset.rate, 10)));
    });
  }

  function renderLibrary() {
    const listEl = document.getElementById('fc-library-list');
    const topicSel = document.getElementById('fc-lib-topic');
    if (!listEl) return;

    const all = getAllCards();
    if (topicSel) {
      const topics = [...new Set(all.map(c => c.topic).filter(Boolean))].sort();
      const prevVal = fcState.lib.topic;
      topicSel.innerHTML = '<option value="ALL">All Topics</option>' +
        topics.map(t => `<option value="${esc(t)}" ${t === prevVal ? 'selected' : ''}>${esc(t)}</option>`).join('');
    }

    const q = fcState.lib.search.trim().toLowerCase();
    const filtered = all.filter(c => {
      if (fcState.lib.subject !== 'ALL' && c.subject !== fcState.lib.subject) return false;
      if (fcState.lib.topic !== 'ALL' && c.topic !== fcState.lib.topic) return false;
      if (fcState.lib.difficulty !== 'ALL' && c.difficulty !== fcState.lib.difficulty) return false;
      const st = getCardState(c.id);
      if (fcState.lib.status === 'due' && !isCardDue(c.id)) return false;
      if (fcState.lib.status === 'new' && st.state !== 'new' && st.reps > 0) return false;
      if (fcState.lib.status === 'mastered' && !isCardMastered(c.id)) return false;
      if (fcState.lib.status === 'bookmarked' && !st.bookmarked) return false;
      if (fcState.lib.status === 'personal' && c.sourceType !== 'personal' && c.sourceType !== 'quick_sheet_extracted') return false;
      if (q) {
        const hay = `${c.front} ${c.answer} ${c.topic} ${c.subtopic || ''} ${(c.tags || []).join(' ')} ${c.criteria || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const countEl = document.getElementById('fc-lib-count');
    if (countEl) countEl.textContent = `Showing ${filtered.length} of ${all.length} flashcards`;

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="card empty-state"><h3>No matching flashcards</h3><p class="muted">Adjust filters or create a new personal flashcard.</p></div>';
      return;
    }

    listEl.innerHTML = filtered.map(c => {
      const st = getCardState(c.id);
      const isPersonal = (fcState.userData.customCards || []).some(cc => cc.id === c.id);
      const statusBadge = isCardMastered(c.id)
        ? '<span class="badge badge-green">Mastered</span>'
        : (isCardDue(c.id) ? '<span class="badge badge-amber">Due</span>' : (st.reps > 0 ? `<span class="badge badge-blue">Due ${new Date(st.dueDate).toLocaleDateString()}</span>` : '<span class="badge badge-neutral">New</span>'));

      return `
        <article class="card fc-lib-card">
          <div class="fc-lib-head">
            <div class="q-badges">
              <span class="badge badge-blue">${esc(c.subject)}</span>
              <span class="badge badge-neutral">${esc(c.topic)}</span>
              <span class="badge badge-neutral">${esc(c.difficulty || 'Intermediate')}</span>
              ${statusBadge}
              ${isPersonal ? '<span class="badge badge-purple">Personal</span>' : ''}
            </div>
            <div class="fc-lib-actions">
              <button class="btn btn-ghost btn-sm" data-fc-bm="${esc(c.id)}">${st.bookmarked ? '★' : '☆'}</button>
              <button class="btn btn-secondary btn-sm" data-fc-study-one="${esc(c.id)}">Study</button>
              ${isPersonal ? `<button class="btn btn-ghost btn-sm" data-fc-edit="${esc(c.id)}">Edit</button>` : ''}
              ${isPersonal ? `<button class="btn btn-ghost btn-sm" data-fc-del="${esc(c.id)}">Delete</button>` : ''}
            </div>
          </div>
          <div class="fc-lib-front">${esc(c.front)}</div>
          <div class="fc-lib-back"><strong>Answer:</strong> ${esc(c.answer)}</div>
          ${c.reference ? `<div class="muted" style="font-size:12px;margin-top:6px;">Ref: ${esc(c.reference)}</div>` : ''}
        </article>
      `;
    }).join('');

    listEl.querySelectorAll('[data-fc-bm]').forEach(btn => {
      btn.addEventListener('click', () => toggleBookmark(btn.dataset.fcBm));
    });
    listEl.querySelectorAll('[data-fc-study-one]').forEach(btn => {
      btn.addEventListener('click', () => {
        const card = getAllCards().find(c => c.id === btn.dataset.fcStudyOne);
        if (card) startSession([card], `Focused Card: ${card.topic}`);
      });
    });
    listEl.querySelectorAll('[data-fc-edit]').forEach(btn => {
      btn.addEventListener('click', () => openCardEditor(btn.dataset.fcEdit));
    });
    listEl.querySelectorAll('[data-fc-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.fcDel;
        fcState.userData.customCards = fcState.userData.customCards.filter(c => c.id !== id);
        delete fcState.userData.cardStates[id];
        saveUserData();
        renderAll();
      });
    });
  }

  function openCardEditor(cardId = null) {
    const modal = document.getElementById('fc-editor-modal');
    if (!modal) return;
    fcState.editingCardId = cardId;
    const existing = cardId ? (fcState.userData.customCards || []).find(c => c.id === cardId) : null;

    document.getElementById('fc-editor-title').textContent = existing ? 'Edit Personal Flashcard' : 'Create Personal Flashcard';
    document.getElementById('fc-ed-subject').value = existing?.subject || 'Obstetrics';
    document.getElementById('fc-ed-topic').value = existing?.topic || '';
    document.getElementById('fc-ed-subtopic').value = existing?.subtopic || '';
    document.getElementById('fc-ed-difficulty').value = existing?.difficulty || 'Intermediate';
    document.getElementById('fc-ed-tags').value = (existing?.tags || []).join(', ');
    document.getElementById('fc-ed-front').value = existing?.front || '';
    document.getElementById('fc-ed-answer').value = existing?.answer || '';
    document.getElementById('fc-ed-explanation').value = existing?.explanation || '';
    document.getElementById('fc-ed-criteria').value = existing?.criteria || '';
    document.getElementById('fc-ed-pearl').value = existing?.examPearl || '';
    document.getElementById('fc-ed-ref').value = existing?.reference || 'Personal MDCU Study Note';
    modal.classList.remove('hidden');
  }

  function saveEditorCard(e) {
    e.preventDefault();
    const front = document.getElementById('fc-ed-front').value.trim();
    const answer = document.getElementById('fc-ed-answer').value.trim();
    const topic = document.getElementById('fc-ed-topic').value.trim() || 'General OB/GYN';
    if (!front || !answer) return;

    const cardObj = {
      id: fcState.editingCardId || `fc-custom-${Date.now()}`,
      subject: document.getElementById('fc-ed-subject').value,
      topic,
      subtopic: document.getElementById('fc-ed-subtopic').value.trim(),
      difficulty: document.getElementById('fc-ed-difficulty').value,
      tags: document.getElementById('fc-ed-tags').value.split(',').map(s => s.trim()).filter(Boolean),
      front,
      answer,
      explanation: document.getElementById('fc-ed-explanation').value.trim(),
      criteria: document.getElementById('fc-ed-criteria').value.trim(),
      clinicalSignificance: '',
      examPearl: document.getElementById('fc-ed-pearl').value.trim(),
      reference: document.getElementById('fc-ed-ref').value.trim() || 'Personal Study Note',
      sourceType: 'personal'
    };

    const idx = fcState.userData.customCards.findIndex(c => c.id === cardObj.id);
    if (idx >= 0) {
      fcState.userData.customCards[idx] = cardObj;
    } else {
      fcState.userData.customCards.unshift(cardObj);
    }
    saveUserData();
    document.getElementById('fc-editor-modal')?.classList.add('hidden');
    fcState.editingCardId = null;
    renderAll();
  }

  function renderGeneratorPanel() {
    const sel = document.getElementById('fc-gen-chapter');
    const statusEl = document.getElementById('fc-gen-status');
    const listEl = document.getElementById('fc-gen-list');
    const approveBar = document.getElementById('fc-gen-approve-bar');
    if (!sel || !listEl) return;

    const chapters = ((window.OBGYNApp && window.OBGYNApp.getQuickSheets) ? window.OBGYNApp.getQuickSheets() : [])
      .filter(c => c.category === 'Obstetrics' || c.category === 'Gynecology');

    if (sel.options.length <= 1 && chapters.length > 0) {
      sel.innerHTML = chapters.map(c => `<option value="${esc(c.id)}">[${esc(c.category)}] ${esc(c.title)}</option>`).join('');
      if (!fcState.generator.selectedChapterId) fcState.generator.selectedChapterId = chapters[0].id;
    }
    if (fcState.generator.selectedChapterId) sel.value = fcState.generator.selectedChapterId;

    if (statusEl) statusEl.textContent = fcState.generator.statusMsg || 'Select any of the 58 MDCU OB/GYN Quick Sheets to extract focused active-recall flashcards.';

    const cands = fcState.generator.candidates || [];
    if (approveBar) approveBar.classList.toggle('hidden', cands.length === 0);

    if (cands.length === 0) {
      listEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = cands.map((c, idx) => `
      <div class="card fc-gen-card">
        <div class="fc-gen-card-head">
          <label class="toggle-inline">
            <input type="checkbox" data-gen-check="${idx}" ${c.selected ? 'checked' : ''} />
            <strong>Candidate #${idx + 1}</strong>
          </label>
          <span class="badge badge-amber">AI-Assisted Extraction • Review Before Adding</span>
        </div>
        <div class="fc-gen-fields">
          <label>Front (Question)
            <textarea rows="2" data-gen-front="${idx}">${esc(c.front)}</textarea>
          </label>
          <label>Back (Answer)
            <textarea rows="2" data-gen-answer="${idx}">${esc(c.answer)}</textarea>
          </label>
          <div class="muted" style="font-size:12px;">Source: ${esc(c.reference)}</div>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-gen-check]').forEach(cb => {
      cb.addEventListener('change', () => {
        cands[parseInt(cb.dataset.genCheck, 10)].selected = cb.checked;
      });
    });
    listEl.querySelectorAll('[data-gen-front]').forEach(ta => {
      ta.addEventListener('input', () => {
        cands[parseInt(ta.dataset.genFront, 10)].front = ta.value;
      });
    });
    listEl.querySelectorAll('[data-gen-answer]').forEach(ta => {
      ta.addEventListener('input', () => {
        cands[parseInt(ta.dataset.genAnswer, 10)].answer = ta.value;
      });
    });
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    const root = document.getElementById('view-flashcards');
    if (!root) return;

    root.querySelectorAll('[data-fc-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        fcState.subtab = btn.dataset.fcSubtab;
        renderAll();
      });
    });

    // Library filters
    document.getElementById('fc-lib-subject')?.addEventListener('change', e => { fcState.lib.subject = e.target.value; renderLibrary(); });
    document.getElementById('fc-lib-topic')?.addEventListener('change', e => { fcState.lib.topic = e.target.value; renderLibrary(); });
    document.getElementById('fc-lib-difficulty')?.addEventListener('change', e => { fcState.lib.difficulty = e.target.value; renderLibrary(); });
    document.getElementById('fc-lib-status')?.addEventListener('change', e => { fcState.lib.status = e.target.value; renderLibrary(); });
    document.getElementById('fc-lib-search')?.addEventListener('input', e => { fcState.lib.search = e.target.value; renderLibrary(); });

    // Create card button & modal
    document.getElementById('fc-new-card-btn')?.addEventListener('click', () => openCardEditor(null));
    document.getElementById('fc-editor-cancel')?.addEventListener('click', () => {
      document.getElementById('fc-editor-modal')?.classList.add('hidden');
    });
    document.getElementById('fc-editor-form')?.addEventListener('submit', saveEditorCard);

    // Export / Import JSON
    document.getElementById('fc-export-json-btn')?.addEventListener('click', () => {
      const payload = { version: 1, exportedAt: new Date().toISOString(), cards: getAllCards() };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `obgyn-flashcards-${todayStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('fc-import-json-input')?.addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          const arr = Array.isArray(parsed) ? parsed : (parsed.cards || []);
          let added = 0;
          const existingIds = new Set(getAllCards().map(c => c.id));
          for (const item of arr) {
            if (!item || !item.front || !item.answer) continue;
            const id = item.id && !existingIds.has(item.id) ? item.id : `fc-imp-${Date.now()}-${added}`;
            fcState.userData.customCards.push({
              id,
              subject: item.subject || 'Obstetrics',
              topic: item.topic || 'Imported',
              subtopic: item.subtopic || '',
              difficulty: item.difficulty || 'Intermediate',
              tags: Array.isArray(item.tags) ? item.tags : [],
              front: String(item.front),
              answer: String(item.answer),
              explanation: item.explanation || '',
              criteria: item.criteria || '',
              clinicalSignificance: item.clinicalSignificance || '',
              examPearl: item.examPearl || '',
              reference: item.reference || 'Imported JSON',
              sourceType: item.sourceType || 'personal'
            });
            added++;
          }
          saveUserData();
          renderAll();
          const status = document.getElementById('fc-lib-import-msg');
          if (status) {
            status.textContent = `Imported ${added} flashcard(s) into your deck.`;
            status.classList.remove('hidden');
          }
        } catch (err) {
          alert(`Invalid flashcard JSON: ${err.message}`);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Quick-Sheet Generator buttons
    document.getElementById('fc-gen-chapter')?.addEventListener('change', e => {
      fcState.generator.selectedChapterId = e.target.value;
    });
    document.getElementById('fc-gen-run-btn')?.addEventListener('click', () => {
      const id = document.getElementById('fc-gen-chapter')?.value;
      if (id) generateFromQuickSheet(id);
    });
    document.getElementById('fc-gen-approve-btn')?.addEventListener('click', () => {
      const chosen = (fcState.generator.candidates || []).filter(c => c.selected && c.front.trim() && c.answer.trim());
      if (chosen.length === 0) return;
      chosen.forEach((c, i) => {
        fcState.userData.customCards.unshift({
          ...c,
          id: `fc-qs-${Date.now()}-${i}`
        });
      });
      saveUserData();
      fcState.generator.candidates = [];
      fcState.generator.statusMsg = `Added ${chosen.length} reviewed card(s) to your personal FSRS deck!`;
      renderAll();
    });

    // Keyboard shortcuts when Flashcards view is active
    document.addEventListener('keydown', e => {
      const view = document.getElementById('view-flashcards');
      if (!view || !view.classList.contains('active')) return;
      if (!fcState.session.active) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      const sess = fcState.session;
      if (sess.index >= sess.queue.length) return;

      if (e.code === 'Space') {
        e.preventDefault();
        sess.flipped = !sess.flipped;
        renderStudyStage(document.getElementById('fc-study-stage'));
      } else if (sess.flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        rateCurrentCard(parseInt(e.key, 10));
      } else if (e.key === 'ArrowLeft' && sess.index > 0) {
        sess.index--;
        sess.flipped = false;
        renderStudyStage(document.getElementById('fc-study-stage'));
      } else if (e.key === 'ArrowRight' && sess.index < sess.queue.length - 1) {
        sess.index++;
        sess.flipped = false;
        renderStudyStage(document.getElementById('fc-study-stage'));
      } else if (e.key.toLowerCase() === 'b') {
        const card = sess.queue[sess.index];
        if (card) toggleBookmark(card.id);
      }
    });
  }

  async function init() {
    loadUserData();
    bindEvents();
    try {
      const res = await fetch('data/flashcards.json');
      const data = await res.json();
      fcState.baseCards = data.cards || [];
      fcState.loaded = true;
      renderAll();
    } catch (e) {
      console.error('Failed to load flashcards.json:', e);
    }
  }

  // Public API for cross-module integration
  window.OBGYNFlashcards = {
    onViewActive() {
      renderAll();
    },
    onProfileChange() {
      loadUserData();
      fcState.session.active = false;
      renderAll();
    },
    openCardById(cardId) {
      const card = getAllCards().find(c => c.id === cardId);
      if (window.OBGYNApp?.switchView) window.OBGYNApp.switchView('flashcards');
      if (card) {
        startSession([card], `Related Flashcard: ${card.topic}`);
      } else {
        renderAll();
      }
    },
    getSummaryStats() {
      return computeStats();
    }
  };

  document.addEventListener('DOMContentLoaded', init);
})();
