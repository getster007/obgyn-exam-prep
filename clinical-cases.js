(() => {
  'use strict';

  const FORMAT_LABELS = {
    single_best_answer: 'Single-Best-Answer',
    short_answer: 'Short-Answer',
    next_best_step: 'Next-Best-Step',
    progressive_case: 'Progressive Case',
    investigation_interpretation: 'Investigation Interpretation'
  };

  const DIFF_ORDER = { Basic: 1, Intermediate: 2, Advanced: 3 };

  const ccState = {
    cases: [],
    loaded: false,
    userData: null,

    filters: {
      subject: 'ALL',
      category: 'ALL',
      format: 'ALL',
      difficulty: 'ALL',
      status: 'ALL'
    },

    // Active runner state
    activeCaseId: null,
    queue: [],
    queueIdx: 0,
    startedAt: 0,
    timerInterval: null,
    confidence: 'Medium', // Low | Medium | High

    // Per-case interactive working state
    selectedChoice: null,
    shortAnswerText: '',
    shortAnswerEval: null,
    submitted: false,
    isCorrect: false,

    // Progressive case state
    stageIdx: 0,
    stageSelections: {}, // { [stageIdx]: choiceKey }
    stageSubmitted: {}   // { [stageIdx]: boolean }
  };

  function getProfileId() {
    return (window.OBGYNApp && typeof window.OBGYNApp.getProfileId === 'function')
      ? window.OBGYNApp.getProfileId()
      : 'default';
  }

  function storageKey() {
    return `mdcu_obgyn_cases_${getProfileId()}_v1`;
  }

  function defaultUserData() {
    return {
      schemaVersion: 1,
      userId: getProfileId(),
      attempts: [],
      caseStats: {}
    };
  }

  function loadUserData() {
    try {
      const raw = localStorage.getItem(storageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        ccState.userData = {
          ...defaultUserData(),
          ...parsed,
          attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
          caseStats: parsed.caseStats || {}
        };
        return;
      }
    } catch (e) {
      console.warn('Clinical cases load error:', e);
    }
    ccState.userData = defaultUserData();
  }

  function saveUserData() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(ccState.userData));
    } catch (e) {
      console.warn('Clinical cases save error:', e);
    }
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

  // ==================== ANALYTICS & ADAPTIVE ENGINE ====================
  function computeAnalytics() {
    const attempts = ccState.userData.attempts || [];
    const statsMap = ccState.userData.caseStats || {};
    const totalCases = ccState.cases.length;
    const attemptedCaseIds = Object.keys(statsMap);
    const totalAttempts = attempts.length;
    const correctAttempts = attempts.filter(a => a.isCorrect).length;
    const accuracy = totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : null;

    const avgSec = totalAttempts > 0
      ? Math.round(attempts.reduce((acc, a) => acc + (a.elapsedSec || 0), 0) / totalAttempts)
      : null;

    // Topic weakness
    const topicPerf = {};
    for (const a of attempts) {
      if (!topicPerf[a.topic]) topicPerf[a.topic] = { total: 0, correct: 0 };
      topicPerf[a.topic].total++;
      if (a.isCorrect) topicPerf[a.topic].correct++;
    }
    const weakTopics = Object.entries(topicPerf)
      .map(([topic, d]) => ({ topic, total: d.total, accuracy: Math.round((d.correct / d.total) * 100) }))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 4);

    // Repeated mistakes (cases missed >= 1 time with latest wrong, or wrong >= 2)
    const repeatedMistakeIds = Object.entries(statsMap)
      .filter(([, s]) => (s.wrong || 0) >= 2 || (s.wrong >= 1 && !s.lastResult))
      .map(([id]) => id);

    // Overconfident misses
    const highConfAttempts = attempts.filter(a => a.confidence === 'High');
    const highConfAcc = highConfAttempts.length > 0
      ? Math.round((highConfAttempts.filter(a => a.isCorrect).length / highConfAttempts.length) * 100)
      : null;

    return {
      totalCases,
      attemptedCount: attemptedCaseIds.length,
      totalAttempts,
      accuracy,
      avgSec,
      weakTopics,
      repeatedMistakeIds,
      highConfAcc
    };
  }

  function findAdaptiveFollowUp(currentCase) {
    const candidates = ccState.cases.filter(c => c.id !== currentCase.id);
    // 1. Prefer same topic with lower difficulty
    const curDiff = DIFF_ORDER[currentCase.difficulty] || 2;
    const simplerSameTopic = candidates.find(c => c.topic === currentCase.topic && (DIFF_ORDER[c.difficulty] || 2) < curDiff);
    if (simplerSameTopic) return { caseObj: simplerSameTopic, reason: `Simpler ${currentCase.topic} Case (${simplerSameTopic.difficulty})` };

    // 2. Any other case in same topic
    const sameTopic = candidates.find(c => c.topic === currentCase.topic);
    if (sameTopic) return { caseObj: sameTopic, reason: `Another ${currentCase.topic} Case` };

    // 3. Simpler case in same subject
    const simplerSameSubject = candidates.find(c => c.subject === currentCase.subject && (DIFF_ORDER[c.difficulty] || 2) < curDiff);
    if (simplerSameSubject) return { caseObj: simplerSameSubject, reason: `Simpler ${currentCase.subject} Case (${simplerSameSubject.difficulty})` };

    // 4. Unattempted case in same subject
    const unattempted = candidates.find(c => c.subject === currentCase.subject && !ccState.userData.caseStats[c.id]);
    if (unattempted) return { caseObj: unattempted, reason: `Next ${currentCase.subject} Case` };

    return candidates[0] ? { caseObj: candidates[0], reason: 'Try Related Clinical Case' } : null;
  }

  function getFilteredCases() {
    return ccState.cases.filter(c => {
      if (ccState.filters.subject !== 'ALL' && c.subject !== ccState.filters.subject) return false;
      if (ccState.filters.category !== 'ALL' && c.category !== ccState.filters.category) return false;
      if (ccState.filters.format !== 'ALL' && c.format !== ccState.filters.format) return false;
      if (ccState.filters.difficulty !== 'ALL' && c.difficulty !== ccState.filters.difficulty) return false;
      const st = ccState.userData.caseStats[c.id];
      if (ccState.filters.status === 'unattempted' && st) return false;
      if (ccState.filters.status === 'missed' && (!st || st.lastResult)) return false;
      return true;
    });
  }

  // ==================== CASE RUNNER ====================
  function openCase(caseId, customQueue = null) {
    const c = ccState.cases.find(x => x.id === caseId);
    if (!c) return;

    if (customQueue) {
      ccState.queue = customQueue.map(x => x.id);
    } else if (!ccState.queue.includes(caseId)) {
      ccState.queue = getFilteredCases().map(x => x.id);
      if (!ccState.queue.includes(caseId)) ccState.queue = [caseId];
    }
    ccState.queueIdx = Math.max(0, ccState.queue.indexOf(caseId));
    ccState.activeCaseId = caseId;
    ccState.startedAt = Date.now();
    ccState.confidence = 'Medium';
    ccState.selectedChoice = null;
    ccState.shortAnswerText = '';
    ccState.shortAnswerEval = null;
    ccState.submitted = false;
    ccState.isCorrect = false;
    ccState.stageIdx = 0;
    ccState.stageSelections = {};
    ccState.stageSubmitted = {};

    startTimer();
    renderAll();
  }

  function closeCaseRunner() {
    stopTimer();
    ccState.activeCaseId = null;
    renderAll();
  }

  function startTimer() {
    stopTimer();
    ccState.timerInterval = setInterval(() => {
      const el = document.getElementById('cc-live-timer');
      if (!el || ccState.submitted) return;
      const sec = Math.floor((Date.now() - ccState.startedAt) / 1000);
      const m = Math.floor(sec / 60);
      const s = String(sec % 60).padStart(2, '0');
      el.textContent = `${m}:${s}`;
    }, 1000);
  }

  function stopTimer() {
    if (ccState.timerInterval) {
      clearInterval(ccState.timerInterval);
      ccState.timerInterval = null;
    }
  }

  function recordAttempt(c, isCorrect) {
    stopTimer();
    const elapsedSec = Math.max(1, Math.round((Date.now() - ccState.startedAt) / 1000));
    ccState.submitted = true;
    ccState.isCorrect = isCorrect;

    ccState.userData.attempts.push({
      caseId: c.id,
      topic: c.topic,
      category: c.category,
      difficulty: c.difficulty,
      format: c.format,
      isCorrect,
      confidence: ccState.confidence,
      elapsedSec,
      timestamp: new Date().toISOString()
    });
    if (ccState.userData.attempts.length > 1000) {
      ccState.userData.attempts = ccState.userData.attempts.slice(-1000);
    }

    const prev = ccState.userData.caseStats[c.id] || { attempts: 0, correct: 0, wrong: 0 };
    ccState.userData.caseStats[c.id] = {
      attempts: prev.attempts + 1,
      correct: prev.correct + (isCorrect ? 1 : 0),
      wrong: prev.wrong + (isCorrect ? 0 : 1),
      lastResult: isCorrect,
      lastTimeSec: elapsedSec,
      lastConfidence: ccState.confidence
    };

    saveUserData();
    renderAll();
  }

  function evaluateShortAnswer(c, rawText) {
    const norm = rawText.toLowerCase().trim();
    const keywords = c.acceptedKeywords || [];
    const matchedKeywords = keywords.filter(kw => norm.includes(kw.toLowerCase()));
    const elements = c.expectedElements || [];

    // Map each expected element to whether user's text covers key words in it
    const elementChecks = elements.map(el => {
      const tokens = el.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4);
      const hit = tokens.some(tok => norm.includes(tok));
      return { text: el, covered: hit };
    });

    const hitCount = elementChecks.filter(e => e.covered).length;
    const isCorrect = matchedKeywords.length >= 2 || (elements.length > 0 && hitCount >= Math.ceil(elements.length * 0.6));

    return {
      isCorrect,
      matchedKeywords,
      elementChecks
    };
  }

  // ==================== RENDERING ====================
  function renderAll() {
    renderDashboard();
    renderFilters();
    if (ccState.activeCaseId) {
      document.getElementById('cc-browser-wrap')?.classList.add('hidden');
      document.getElementById('cc-runner-wrap')?.classList.remove('hidden');
      renderCaseRunner();
    } else {
      document.getElementById('cc-browser-wrap')?.classList.remove('hidden');
      document.getElementById('cc-runner-wrap')?.classList.add('hidden');
      renderCaseList();
    }
  }

  function renderDashboard() {
    const el = document.getElementById('cc-dashboard-summary');
    if (!el) return;
    const a = computeAnalytics();

    const weakHtml = a.weakTopics.length > 0
      ? a.weakTopics.map(w => `
          <button class="topic-chip fc-weak-chip" data-cc-drill-topic="${esc(w.topic)}">
            ${esc(w.topic)} <strong>${w.accuracy}%</strong>
          </button>
        `).join('')
      : '<span class="muted">Complete clinical cases to track weak topics and calibration.</span>';

    el.innerHTML = `
      <div class="kpi-grid fc-kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Cases Available</div>
          <div class="kpi-value">${a.totalCases}</div>
          <div class="kpi-sub">All 10 categories • 5 formats</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Completed</div>
          <div class="kpi-value">${a.attemptedCount}</div>
          <div class="kpi-sub">${a.totalAttempts} total attempts</div>
        </div>
        <div class="kpi-card kpi-accent">
          <div class="kpi-label">Case Accuracy</div>
          <div class="kpi-value">${a.accuracy !== null ? `${a.accuracy}%` : '—'}</div>
          <div class="kpi-sub">Clinical reasoning score</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Avg Time / Case</div>
          <div class="kpi-value">${a.avgSec !== null ? `${a.avgSec}s` : '—'}</div>
          <div class="kpi-sub">Decision speed</div>
        </div>
        <div class="kpi-card kpi-success">
          <div class="kpi-label">High-Conf Acc</div>
          <div class="kpi-value">${a.highConfAcc !== null ? `${a.highConfAcc}%` : '—'}</div>
          <div class="kpi-sub">Confidence calibration</div>
        </div>
        <div class="kpi-card kpi-danger">
          <div class="kpi-label">Needs Review</div>
          <div class="kpi-value">${a.repeatedMistakeIds.length}</div>
          <div class="kpi-sub">Missed / repeated cases</div>
        </div>
      </div>

      <div class="card cc-adaptive-banner">
        <div class="cc-adaptive-left">
          <div class="kpi-label">Adaptive Clinical Reasoning Recommendation</div>
          <div class="recent-topics-wrap" style="margin-top:6px;">${weakHtml}</div>
        </div>
        <div class="cc-adaptive-actions">
          <button class="btn btn-primary btn-sm" id="cc-start-adaptive-btn">Start Adaptive Drill</button>
        </div>
      </div>
    `;

    document.getElementById('cc-start-adaptive-btn')?.addEventListener('click', () => {
      // Prioritize missed/weak topics, then unattempted, never duplicating
      const weakSet = new Set(a.weakTopics.filter(w => w.accuracy < 80).map(w => w.topic));
      const ranked = ccState.cases.slice().sort((x, y) => {
        const sx = ccState.userData.caseStats[x.id];
        const sy = ccState.userData.caseStats[y.id];
        const xScore = (!sx ? 2 : (!sx.lastResult ? 3 : 0)) + (weakSet.has(x.topic) ? 2 : 0);
        const yScore = (!sy ? 2 : (!sy.lastResult ? 3 : 0)) + (weakSet.has(y.topic) ? 2 : 0);
        return yScore - xScore;
      });
      if (ranked.length > 0) openCase(ranked[0].id, ranked);
    });

    el.querySelectorAll('[data-cc-drill-topic]').forEach(btn => {
      btn.addEventListener('click', () => {
        const topic = btn.dataset.ccDrillTopic;
        const list = ccState.cases.filter(c => c.topic === topic);
        if (list.length > 0) openCase(list[0].id, list);
      });
    });
  }

  function renderFilters() {
    const catSel = document.getElementById('cc-filter-category');
    if (catSel && catSel.options.length <= 1 && ccState.cases.length > 0) {
      const cats = [...new Set(ccState.cases.map(c => c.category))].sort();
      catSel.innerHTML = '<option value="ALL">All 10 Categories</option>' +
        cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    }
  }

  function renderCaseList() {
    const listEl = document.getElementById('cc-case-list');
    const countEl = document.getElementById('cc-count-label');
    if (!listEl) return;

    const list = getFilteredCases();
    if (countEl) countEl.textContent = `Showing ${list.length} of ${ccState.cases.length} clinical cases`;

    if (list.length === 0) {
      listEl.innerHTML = '<div class="card empty-state"><h3>No matching clinical cases</h3><p class="muted">Reset filters to see all available OB/GYN cases.</p></div>';
      return;
    }

    listEl.innerHTML = list.map(c => {
      const st = ccState.userData.caseStats[c.id];
      const statusBadge = !st
        ? '<span class="badge badge-neutral">Unattempted</span>'
        : (st.lastResult
          ? `<span class="badge badge-green">Solved (${st.lastTimeSec}s)</span>`
          : `<span class="badge badge-amber">Missed (${st.wrong}x)</span>`);
      const diffClass = c.difficulty === 'Advanced' ? 'badge-purple' : (c.difficulty === 'Basic' ? 'badge-green' : 'badge-amber');

      return `
        <article class="card cc-list-card">
          <div class="cc-list-top">
            <div class="q-badges">
              <span class="badge badge-blue">${esc(c.subject)}</span>
              <span class="badge badge-neutral">${esc(FORMAT_LABELS[c.format] || c.format)}</span>
              <span class="badge ${diffClass}">${esc(c.difficulty)}</span>
              <span class="badge badge-neutral">${esc(c.category)}</span>
              ${statusBadge}
            </div>
            <button class="btn btn-primary btn-sm" data-cc-open="${esc(c.id)}">${st ? 'Retry Case' : 'Start Case →'}</button>
          </div>
          <h3 class="cc-list-title">${esc(c.title)}</h3>
          <p class="muted cc-list-preview">${esc(c.vignette.slice(0, 170))}${c.vignette.length > 170 ? '…' : ''}</p>
        </article>
      `;
    }).join('');

    listEl.querySelectorAll('[data-cc-open]').forEach(btn => {
      btn.addEventListener('click', () => openCase(btn.dataset.ccOpen, list));
    });
  }

  function renderCaseRunner() {
    const wrap = document.getElementById('cc-runner-wrap');
    if (!wrap) return;
    const c = ccState.cases.find(x => x.id === ccState.activeCaseId);
    if (!c) return;

    const st = ccState.userData.caseStats[c.id];
    const diffClass = c.difficulty === 'Advanced' ? 'badge-purple' : (c.difficulty === 'Basic' ? 'badge-green' : 'badge-amber');

    let bodyHtml = '';
    if (c.format === 'progressive_case') {
      bodyHtml = renderProgressiveBody(c);
    } else if (c.format === 'short_answer') {
      bodyHtml = renderShortAnswerBody(c);
    } else {
      bodyHtml = renderChoiceBody(c);
    }

    const explanationHtml = ccState.submitted ? renderStructuredExplanation(c) : '';
    const remediationHtml = (ccState.submitted && !ccState.isCorrect) ? renderAdaptiveRemediation(c) : '';

    wrap.innerHTML = `
      <div class="card cc-runner-card">
        <div class="cc-runner-top">
          <button class="btn btn-ghost btn-sm" id="cc-back-list">← All Clinical Cases</button>
          <div class="cc-runner-meta">
            <span class="badge badge-neutral">Case ${ccState.queueIdx + 1} / ${ccState.queue.length}</span>
            <span class="badge badge-blue" id="cc-live-timer">${ccState.submitted && st ? `${st.lastTimeSec}s` : '0:00'}</span>
          </div>
        </div>

        <div class="q-badges" style="margin-bottom:10px;">
          <span class="badge badge-blue">${esc(c.subject)}</span>
          <span class="badge badge-neutral">${esc(c.topic)}</span>
          <span class="badge badge-neutral">${esc(c.category)}</span>
          <span class="badge ${diffClass}">${esc(c.difficulty)}</span>
          <span class="badge badge-purple">${esc(FORMAT_LABELS[c.format] || c.format)}</span>
        </div>

        <h2 class="cc-case-title">${esc(c.title)}</h2>
        <div class="cc-vignette-box">
          <div class="cc-section-kicker">CLINICAL VIGNETTE</div>
          <p>${esc(c.vignette)}</p>
        </div>

        ${c.investigationData ? renderInvestigationTable(c.investigationData) : ''}

        ${bodyHtml}

        ${remediationHtml}
        ${explanationHtml}

        <div class="cc-runner-footer">
          <button class="btn btn-secondary btn-sm" id="cc-prev-case" ${ccState.queueIdx <= 0 ? 'disabled' : ''}>← Previous Case</button>
          <span class="muted" style="font-size:11.5px;">Educational training case (original content) — not for direct clinical decision-making.</span>
          <button class="btn btn-primary btn-sm" id="cc-next-case" ${ccState.queueIdx >= ccState.queue.length - 1 ? 'disabled' : ''}>Next Case →</button>
        </div>
      </div>
    `;

    bindRunnerEvents(wrap, c);
  }

  function renderInvestigationTable(rows) {
    return `
      <div class="cc-inv-box">
        <div class="cc-section-kicker">INVESTIGATION / DIAGNOSTIC DATA</div>
        <table class="cc-inv-table">
          <thead><tr><th>Parameter</th><th>Result / Finding</th></tr></thead>
          <tbody>
            ${rows.map(r => `<tr><td><strong>${esc(r.label)}</strong></td><td>${esc(r.value)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderConfidencePicker() {
    if (ccState.submitted) return '';
    return `
      <div class="cc-conf-row">
        <span class="muted" style="font-size:12.5px;font-weight:700;">Confidence Rating:</span>
        ${['Low', 'Medium', 'High'].map(lvl => `
          <button type="button" class="cc-conf-pill ${ccState.confidence === lvl ? 'active' : ''}" data-cc-conf="${lvl}">${lvl}</button>
        `).join('')}
      </div>
    `;
  }

  function renderChoiceBody(c) {
    const entries = Object.entries(c.choices || {});
    return `
      <div class="cc-question-prompt">${esc(c.question)}</div>
      <div class="choices-list">
        ${entries.map(([key, text]) => {
          let cls = 'choice-btn';
          if (ccState.submitted) {
            if (key === c.correctAnswer) cls += ' correct';
            else if (key === ccState.selectedChoice) cls += ' wrong';
          } else if (key === ccState.selectedChoice) {
            cls += ' selected';
          }
          return `
            <button type="button" class="${cls}" data-cc-choice="${key}" ${ccState.submitted ? 'disabled' : ''}>
              <span class="choice-key">${key}</span>
              <span class="choice-text">${esc(text)}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${renderConfidencePicker()}
      ${!ccState.submitted ? `
        <div class="cc-submit-row">
          <button class="btn btn-primary" id="cc-submit-choice" ${!ccState.selectedChoice ? 'disabled' : ''}>Submit Answer</button>
        </div>
      ` : ''}
    `;
  }

  function renderShortAnswerBody(c) {
    const ev = ccState.shortAnswerEval;
    return `
      <div class="cc-question-prompt">${esc(c.question)}</div>
      <div class="cc-sa-wrap">
        <textarea id="cc-sa-input" rows="4" placeholder="Type your clinical answer (diagnosis, contraindicated drug, mechanism, or management plan)..." ${ccState.submitted ? 'disabled' : ''}>${esc(ccState.shortAnswerText)}</textarea>
      </div>
      ${renderConfidencePicker()}
      ${!ccState.submitted ? `
        <div class="cc-submit-row">
          <button class="btn btn-primary" id="cc-submit-sa">Evaluate My Answer</button>
        </div>
      ` : `
        <div class="cc-sa-feedback ${ccState.isCorrect ? 'ok' : 'miss'}">
          <strong>${ccState.isCorrect ? 'Clinically Equivalent Answer — Good Work!' : 'Some Key Clinical Elements Were Missing'}</strong>
          <div style="margin-top:8px;">
            <div class="kpi-label" style="margin-bottom:4px;">Expected Key Elements Checklist</div>
            <ul class="cc-elem-list">
              ${(ev?.elementChecks || []).map(e => `
                <li class="${e.covered ? 'hit' : 'missing'}">${e.covered ? '✓' : '✗'} ${esc(e.text)}</li>
              `).join('')}
            </ul>
          </div>
        </div>
      `}
    `;
  }

  function renderProgressiveBody(c) {
    const stages = c.stages || [];
    const maxVisible = Math.min(stages.length - 1, ccState.stageIdx);
    let html = `<div class="cc-prog-stepper">`;

    for (let i = 0; i <= maxVisible; i++) {
      const st = stages[i];
      const sub = !!ccState.stageSubmitted[i];
      const sel = ccState.stageSelections[i];
      const isRight = sel === st.correctAnswer;

      html += `
        <div class="cc-stage-card ${i === ccState.stageIdx ? 'current' : 'past'}">
          <div class="cc-stage-head">
            <span class="badge badge-blue">Stage ${i + 1} of ${stages.length}</span>
            <strong>${esc(st.stageTitle)}</strong>
          </div>
          <p class="cc-stage-update">${esc(st.update)}</p>
          <div class="cc-question-prompt" style="margin-top:10px;">${esc(st.question)}</div>
          <div class="choices-list">
            ${Object.entries(st.choices || {}).map(([k, txt]) => {
              let cls = 'choice-btn';
              if (sub) {
                if (k === st.correctAnswer) cls += ' correct';
                else if (k === sel) cls += ' wrong';
              } else if (k === sel) {
                cls += ' selected';
              }
              return `
                <button type="button" class="${cls}" data-prog-stage="${i}" data-prog-choice="${k}" ${sub ? 'disabled' : ''}>
                  <span class="choice-key">${k}</span>
                  <span class="choice-text">${esc(txt)}</span>
                </button>
              `;
            }).join('')}
          </div>
          ${!sub ? `
            ${i === 0 ? renderConfidencePicker() : ''}
            <div class="cc-submit-row">
              <button class="btn btn-primary btn-sm" data-prog-commit="${i}" ${!sel ? 'disabled' : ''}>Commit Stage ${i + 1} Decision</button>
            </div>
          ` : `
            <div class="cc-stage-fb ${isRight ? 'ok' : 'miss'}">
              <strong>${isRight ? '✓ Stage Correct:' : `✗ Best Answer was ${st.correctAnswer}:`}</strong> ${esc(st.stageFeedback)}
            </div>
            ${i === ccState.stageIdx && i < stages.length - 1 ? `
              <div class="cc-submit-row">
                <button class="btn btn-primary btn-sm" id="cc-prog-next-stage">Reveal Stage ${i + 2} Findings →</button>
              </div>
            ` : ''}
          `}
        </div>
      `;
    }

    html += `</div>`;
    return html;
  }

  function renderAdaptiveRemediation(c) {
    const followUp = findAdaptiveFollowUp(c);
    const st = ccState.userData.caseStats[c.id];
    const repeated = st && st.wrong >= 2;
    return `
      <div class="cc-remediation-card">
        <div class="cc-remediation-head">
          <strong>${repeated ? 'Repeated Miss Detected — Targeted Remediation' : 'Adaptive Learning Coach'}</strong>
          <span class="badge badge-amber">${esc(c.topic)}</span>
        </div>
        <div class="cc-concept-box">
          <strong>Short Concept Review:</strong> ${esc(c.conceptReview)}
        </div>
        <div class="cc-remediation-actions">
          ${c.relatedFlashcardId ? `<button class="btn btn-secondary btn-sm" id="cc-jump-flashcard" data-fc-id="${esc(c.relatedFlashcardId)}">Review Related Flashcard →</button>` : ''}
          ${followUp ? `<button class="btn btn-primary btn-sm" id="cc-jump-followup" data-case-id="${esc(followUp.caseObj.id)}">${esc(followUp.reason)} →</button>` : ''}
        </div>
      </div>
    `;
  }

  function renderStructuredExplanation(c) {
    const ex = c.explanation || {};
    const wrongEntries = Object.entries(ex.whyOthersWrong || {});
    const pearls = Array.isArray(ex.examPearls) ? ex.examPearls : (ex.examPearls ? [ex.examPearls] : []);

    return `
      <div class="cc-explanation-card">
        <div class="cc-exp-banner ${ccState.isCorrect ? 'ok' : 'miss'}">
          <strong>${ccState.isCorrect ? '✓ Correct Clinical Reasoning' : '✗ Review the Clinical Reasoning Below'}</strong>
        </div>

        <div class="cc-exp-grid">
          <div class="cc-exp-block">
            <h4>1. Correct Answer</h4>
            <p>${esc(ex.correctAnswer || c.correctAnswer)}</p>
          </div>
          <div class="cc-exp-block">
            <h4>2. Why It Is Correct</h4>
            <p>${esc(ex.whyCorrect)}</p>
          </div>
          <div class="cc-exp-block">
            <h4>3. Pathophysiology Behind Presentation</h4>
            <p>${esc(ex.pathophysiology)}</p>
          </div>
          <div class="cc-exp-block">
            <h4>4. Important Clinical Clues</h4>
            <p>${esc(ex.clinicalClues)}</p>
          </div>
          ${wrongEntries.length > 0 ? `
            <div class="cc-exp-block">
              <h4>5. Why Alternative Answers Are Incorrect</h4>
              <ul class="cc-wrong-list">
                ${wrongEntries.map(([k, reason]) => `<li><strong>${esc(k)}:</strong> ${esc(reason)}</li>`).join('')}
              </ul>
            </div>
          ` : ''}
          <div class="cc-exp-block">
            <h4>6. Recommended Clinical Approach</h4>
            <p>${esc(ex.clinicalApproach)}</p>
          </div>
          <div class="cc-exp-block cc-criteria-hl">
            <h4>7. Diagnostic Criteria &amp; Management Thresholds</h4>
            <p>${esc(ex.criteriaThresholds)}</p>
          </div>
          <div class="cc-exp-block cc-pearl-hl">
            <h4>8. High-Yield Examination Pearls</h4>
            <ul class="cc-pearl-list">
              ${pearls.map(p => `<li>${esc(p)}</li>`).join('')}
            </ul>
          </div>
          <div class="cc-exp-block">
            <h4>9. Source References</h4>
            <p class="muted">${esc(ex.references)}</p>
          </div>
        </div>
      </div>
    `;
  }

  function bindRunnerEvents(wrap, c) {
    wrap.querySelector('#cc-back-list')?.addEventListener('click', closeCaseRunner);
    wrap.querySelector('#cc-prev-case')?.addEventListener('click', () => {
      if (ccState.queueIdx > 0) openCase(ccState.queue[ccState.queueIdx - 1]);
    });
    wrap.querySelector('#cc-next-case')?.addEventListener('click', () => {
      if (ccState.queueIdx < ccState.queue.length - 1) openCase(ccState.queue[ccState.queueIdx + 1]);
    });

    wrap.querySelectorAll('[data-cc-conf]').forEach(btn => {
      btn.addEventListener('click', () => {
        ccState.confidence = btn.dataset.ccConf;
        wrap.querySelectorAll('[data-cc-conf]').forEach(b => b.classList.toggle('active', b === btn));
      });
    });

    // SBA / Next-best-step / Investigation interpretation
    wrap.querySelectorAll('[data-cc-choice]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (ccState.submitted) return;
        ccState.selectedChoice = btn.dataset.ccChoice;
        renderCaseRunner();
      });
    });
    wrap.querySelector('#cc-submit-choice')?.addEventListener('click', () => {
      if (!ccState.selectedChoice) return;
      recordAttempt(c, ccState.selectedChoice === c.correctAnswer);
    });

    // Short answer
    wrap.querySelector('#cc-sa-input')?.addEventListener('input', e => {
      ccState.shortAnswerText = e.target.value;
    });
    wrap.querySelector('#cc-submit-sa')?.addEventListener('click', () => {
      const txt = (wrap.querySelector('#cc-sa-input')?.value || '').trim();
      if (!txt) return;
      ccState.shortAnswerText = txt;
      const ev = evaluateShortAnswer(c, txt);
      ccState.shortAnswerEval = ev;
      recordAttempt(c, ev.isCorrect);
    });

    // Progressive stages
    wrap.querySelectorAll('[data-prog-choice]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sIdx = parseInt(btn.dataset.progStage, 10);
        if (ccState.stageSubmitted[sIdx]) return;
        ccState.stageSelections[sIdx] = btn.dataset.progChoice;
        renderCaseRunner();
      });
    });
    wrap.querySelectorAll('[data-prog-commit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sIdx = parseInt(btn.dataset.progCommit, 10);
        if (!ccState.stageSelections[sIdx]) return;
        ccState.stageSubmitted[sIdx] = true;
        if (sIdx === c.stages.length - 1) {
          // Final stage committed -> score overall case (all stages correct, or >= 2/3)
          const correctCount = c.stages.filter((st, idx) => ccState.stageSelections[idx] === st.correctAnswer).length;
          recordAttempt(c, correctCount === c.stages.length);
        } else {
          renderCaseRunner();
        }
      });
    });
    wrap.querySelector('#cc-prog-next-stage')?.addEventListener('click', () => {
      ccState.stageIdx = Math.min(c.stages.length - 1, ccState.stageIdx + 1);
      renderCaseRunner();
    });

    // Adaptive remediation buttons
    wrap.querySelector('#cc-jump-flashcard')?.addEventListener('click', e => {
      const fcId = e.currentTarget.dataset.fcId;
      if (window.OBGYNFlashcards?.openCardById) {
        window.OBGYNFlashcards.openCardById(fcId);
      }
    });
    wrap.querySelector('#cc-jump-followup')?.addEventListener('click', e => {
      const nextId = e.currentTarget.dataset.caseId;
      if (nextId) openCase(nextId);
    });
  }

  function bindFilterEvents() {
    document.getElementById('cc-filter-subject')?.addEventListener('change', e => { ccState.filters.subject = e.target.value; renderCaseList(); });
    document.getElementById('cc-filter-category')?.addEventListener('change', e => { ccState.filters.category = e.target.value; renderCaseList(); });
    document.getElementById('cc-filter-format')?.addEventListener('change', e => { ccState.filters.format = e.target.value; renderCaseList(); });
    document.getElementById('cc-filter-difficulty')?.addEventListener('change', e => { ccState.filters.difficulty = e.target.value; renderCaseList(); });
    document.getElementById('cc-filter-status')?.addEventListener('change', e => { ccState.filters.status = e.target.value; renderCaseList(); });
  }

  async function init() {
    loadUserData();
    bindFilterEvents();
    try {
      const res = await fetch('data/clinical-cases.json');
      const data = await res.json();
      ccState.cases = data.cases || [];
      ccState.loaded = true;
      renderAll();
    } catch (e) {
      console.error('Failed to load clinical-cases.json:', e);
    }
  }

  window.OBGYNCases = {
    onViewActive() {
      renderAll();
    },
    onProfileChange() {
      stopTimer();
      loadUserData();
      ccState.activeCaseId = null;
      renderAll();
    },
    getSummaryStats() {
      return computeAnalytics();
    }
  };

  document.addEventListener('DOMContentLoaded', init);
})();
