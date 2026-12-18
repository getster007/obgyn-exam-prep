(() => {
  'use strict';

  /**
   * Clinical Quest — Main Controller, Thai/English Clinical Evaluator,
   * Step-by-Step CTA Simulation Runner, Modes (Learning / Examination / Challenge),
   * and User-Scoped Progress Persistence.
   */

  const THAI_DIGITS = { '๐': '0', '๑': '1', '๒': '2', '๓': '3', '๔': '4', '๕': '5', '๖': '6', '๗': '7', '๘': '8', '๙': '9' };

  const MODE_META = {
    learning: {
      id: 'learning',
      labelTh: 'โหมดฝึกเรียน (Learning)',
      shortTh: 'Learning',
      descTh: 'เฉลยและให้คำอธิบายทันทีหลังตอบทุกข้อ พร้อมแหล่งอ้างอิงจากไฟล์ CTA'
    },
    exam: {
      id: 'exam',
      labelTh: 'โหมดสอบจริง (Examination)',
      shortTh: 'Examination',
      descTh: 'ไม่แสดงเฉลยระหว่างทำ จับเวลาได้ และสรุปผลคะแนนพร้อมเฉลยครบทุกข้อเมื่อทำจบ'
    },
    challenge: {
      id: 'challenge',
      labelTh: 'โหมดท้าทาย (Challenge)',
      shortTh: 'Challenge',
      descTh: 'จับเวลาและคิดคะแนนเข้มงวดขึ้นสำหรับจุดบังคับผ่าน (ตัวหนาสีน้ำเงิน) โดยยึดเนื้อหาตามไฟล์ CTA เท่านั้น'
    }
  };

  const qState = {
    loaded: false,
    data: null, // { departments, missions, disclaimerTh }
    world: null,
    userData: null,

    // UI State
    screen: 'hospital', // 'hospital' | 'simulation' | 'report'
    modal: null,        // null | { type: 'mission_board' | 'department' | 'analytics' | 'customize' | 'exam_hub', departmentId? }
    selectedMode: 'learning',
    examTimerEnabled: true,
    boardFilter: 'ALL', // 'ALL' | 'WEEK1' | departmentId
    boardSearch: '',
    dialogue: {
      speaker: 'พยาบาลต้อนรับ',
      text: 'ยินดีต้อนรับสู่โรงพยาบาล Clinical Quest ค่ะ! เปิดครบทั้ง 21 หัตถการ CTA ทั่วทุกแผนกแล้ว ใช้ WASD / ลูกศร หรือแผนผังด้านขวาเพื่อเดินเข้าแต่ละแผนกได้เลยค่ะ'
    },
    nearbyTarget: null,

    // Active Clinical Mission Session
    sim: null,
    // sim shape:
    // { missionId, mode, timerEnabled, stepIndex, submittedCurrent, currentEval, answers: [], startedAt, elapsedSec, timerHandle, showPrevDrawer }
    lastReport: null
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

  function formatMultiline(str) {
    return esc(str).replace(/\n/g, '<br />');
  }

  function formatSec(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function getProfileId() {
    return (window.OBGYNApp && typeof window.OBGYNApp.getProfileId === 'function')
      ? window.OBGYNApp.getProfileId()
      : 'default';
  }

  function storageKey() {
    return `mdcu_obgyn_quest_${getProfileId()}_v1`;
  }

  function defaultUserData() {
    return {
      schemaVersion: 1,
      userId: getProfileId(),
      playerProfile: {
        name: 'นิสิตแพทย์',
        hairColor: '#4c3830',
        hairStyle: 'ponytail',
        skinTone: '#fce0c8',
        scrubColor: '#6fc2a5',
        lastRoomId: 'lobby'
      },
      audioSettings: {
        muted: false,
        volume: 0.45,
        sfxEnabled: true,
        reducedMotion: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      },
      missionProgress: {}, // { [missionId]: { completed, bestScorePct, attempts, lastMode, lastPassedMdcu, criticalMissCounts: {}, stepMissCounts: {}, lastAttemptAt } }
      pausedSession: null,
      history: [] // [{ missionId, code, titleTh, departmentId, mode, scorePct, passedMdcu, correctCount, partialCount, incorrectCount, criticalMissedCount, elapsedSec, completedAt }]
    };
  }

  function loadUserData() {
    try {
      const raw = localStorage.getItem(storageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = defaultUserData();
        qState.userData = {
          ...def,
          ...parsed,
          playerProfile: { ...def.playerProfile, ...(parsed.playerProfile || {}) },
          audioSettings: { ...def.audioSettings, ...(parsed.audioSettings || {}) },
          missionProgress: parsed.missionProgress || {},
          history: Array.isArray(parsed.history) ? parsed.history : []
        };
        return;
      }
    } catch (e) {
      console.warn('Clinical Quest loadUserData error:', e);
    }
    qState.userData = defaultUserData();
  }

  function saveUserData() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(qState.userData));
    } catch (e) {
      console.warn('Clinical Quest saveUserData error:', e);
    }
  }

  // ==================== THAI / ENGLISH CLINICAL EVALUATOR ====================
  function normalizeText(text) {
    if (!text) return '';
    let out = String(text).toLowerCase();
    out = out.replace(/[๐-๙]/g, d => THAI_DIGITS[d] || d);
    out = out.replace(/[–—−]/g, '-');
    out = out.replace(/[\u200B-\u200D\uFEFF]/g, '');
    out = out.replace(/[.,;:!?()[\]{}"'“”‘’/\\+*_]/g, ' ');
    out = out.replace(/\s+/g, ' ').trim();
    return out;
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let cur = [i];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
    }
    return prev[b.length];
  }

  function matchesPhrase(normAnswer, compactAnswer, rawPattern) {
    const pat = normalizeText(rawPattern);
    if (!pat) return false;
    if (normAnswer.includes(pat)) return true;
    const compactPat = pat.replace(/\s+/g, '');
    if (compactPat.length >= 3 && compactAnswer.includes(compactPat)) return true;

    // Fuzzy tolerance for English medical terms (length >= 6, edit distance <= 1)
    if (/^[a-z0-9\s-]+$/.test(pat) && pat.length >= 6 && !pat.includes(' ')) {
      const words = normAnswer.split(' ');
      for (const w of words) {
        if (Math.abs(w.length - pat.length) <= 1 && levenshtein(w, pat) <= 1) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Transparent Structured Clinical Rubric Evaluator
   * Recognizes Thai, English, and mixed Thai-English medical equivalents,
   * detects vague responses & unsafe clinical traps, and weights critical steps heavily.
   */
  function evaluateWithRubric(userAnswer, step, mode) {
    const norm = normalizeText(userAnswer);
    const compact = norm.replace(/\s+/g, '');
    const rubric = step.rubric || { concepts: [], unsafeTraps: [], vaguePatterns: [] };

    if (!compact || compact.length < 3) {
      return {
        verdict: 'incorrect',
        scoreRatio: 0,
        matchedConcepts: [],
        missingConcepts: (rubric.concepts || []).filter(c => c.required).map(c => c.labelTh),
        triggeredTraps: [],
        explanationNoteTh: 'ยังไม่ได้ระบุขั้นตอนทางคลินิกที่ชัดเจน กรุณาพิมพ์การปฏิบัติที่เป็นรูปธรรมตามเกณฑ์ CTA',
        criticalPassed: !step.isCritical,
        evaluatorType: 'structured_rubric'
      };
    }

    // 1. Check unsafe clinical traps first
    const triggeredTraps = [];
    for (const trap of (rubric.unsafeTraps || [])) {
      const hit = (trap.patterns || []).some(p => matchesPhrase(norm, compact, p));
      if (hit) {
        // Ignore if student explicitly negated it (e.g. "ห้ามดันยอดมดลูก", "ไม่ดันยอดมดลูก", "avoid")
        const negated = /(ห้าม|ไม่ควร|หลีกเลี่ยง|avoid|never|do not|don't)\s*[^.]{0,18}/.test(norm);
        const trapMatchedNegated = (trap.patterns || []).some(p => {
          const np = normalizeText(p);
          const idx = norm.indexOf(np);
          if (idx < 0) return false;
          const prefix = norm.slice(Math.max(0, idx - 18), idx);
          return /(ห้าม|ไม่ควร|ไม่|หลีกเลี่ยง|avoid|never|no )/.test(prefix);
        });
        if (!trapMatchedNegated && !negated) {
          triggeredTraps.push(trap.warningTh);
        }
      }
    }

    // 2. Match weighted clinical concepts
    const concepts = rubric.concepts || [];
    let totalWeight = 0;
    let earnedWeight = 0;
    const matchedConcepts = [];
    const missingRequired = [];
    let requiredTotal = 0;
    let requiredMatched = 0;
    let criticalConceptMissed = false;

    for (const c of concepts) {
      const w = Number(c.weight) || 1;
      totalWeight += w;
      if (c.required) requiredTotal++;

      const hit = (c.synonyms || []).some(syn => matchesPhrase(norm, compact, syn));
      if (hit) {
        earnedWeight += w;
        matchedConcepts.push(c.labelTh);
        if (c.required) requiredMatched++;
      } else if (c.required) {
        missingRequired.push(c.labelTh);
        if ((c.labelTh || '').includes('[CRITICAL]')) {
          criticalConceptMissed = true;
        }
      }
    }

    const ratio = totalWeight > 0 ? (earnedWeight / totalWeight) : 0;

    // 3. Check vague generic response when 0 concepts matched
    const isVagueOnly = matchedConcepts.length === 0 && (rubric.vaguePatterns || []).some(p => matchesPhrase(norm, compact, p));

    // 4. Determine Verdict
    let verdict = 'incorrect';
    let explanationNoteTh = '';

    if (triggeredTraps.length > 0) {
      verdict = 'incorrect';
      explanationNoteTh = 'พบแนวทางปฏิบัติที่อาจเป็นอันตรายต่อผู้ป่วย (Unsafe Clinical Action) กรุณาทบทวนข้อควรระวังด้านความปลอดภัยอย่างเคร่งครัด';
    } else if (isVagueOnly) {
      verdict = 'incorrect';
      explanationNoteTh = 'คำตอบยังกว้างเกินไป ไม่ได้ระบุขั้นตอนหรือรายละเอียดการปฏิบัติทางคลินิกที่จำเป็นตามเกณฑ์ CTA';
    } else {
      const strictThreshold = mode === 'challenge' ? 0.85 : 0.78;
      const allRequiredHit = requiredTotal > 0 && requiredMatched === requiredTotal;

      if ((allRequiredHit || ratio >= strictThreshold) && !criticalConceptMissed) {
        verdict = 'correct';
        explanationNoteTh = missingRequired.length === 0
          ? 'ยอดเยี่ยม! คำตอบครอบคลุมประเด็นสำคัญครบถ้วนตามเกณฑ์ CTA'
          : 'ตอบประเด็นหลักได้ถูกต้องสมบูรณ์ (สามารถเสริมรายละเอียดปลีกย่อยเพิ่มเติมได้ตามเฉลย)';
      } else if (ratio >= 0.34 || requiredMatched >= 1) {
        verdict = 'partial';
        explanationNoteTh = criticalConceptMissed
          ? 'ตอบถูกบางส่วน แต่ยังขาดประเด็นสำคัญระดับบังคับผ่าน (ตัวหนาสีน้ำเงิน) ของขั้นตอนนี้'
          : 'จับใจความหลักได้บางส่วน แต่ยังขาดรายละเอียดสำคัญที่ต้องปฏิบัติให้ครบตามเกณฑ์ CTA';
      } else {
        verdict = 'incorrect';
        explanationNoteTh = 'คำตอบยังไม่ตรงกับขั้นตอนที่กำหนดในเกณฑ์ CTA สำหรับช่วงเวลานี้ กรุณาเปรียบเทียบกับเฉลยด้านล่าง';
      }
    }

    const finalScoreRatio = verdict === 'correct' ? 1 : (verdict === 'partial' ? Math.max(0.4, Math.min(0.75, ratio)) : 0);
    const criticalPassed = step.isCritical ? (verdict === 'correct') : (verdict !== 'incorrect');

    return {
      verdict,
      scoreRatio: finalScoreRatio,
      matchedConcepts,
      missingConcepts: missingRequired,
      triggeredTraps,
      explanationNoteTh,
      criticalPassed,
      evaluatorType: 'structured_rubric'
    };
  }

  async function evaluateAnswer(userAnswer, step, mode) {
    // Optional AI evaluator hook with strict schema validation and automatic transparent fallback
    if (typeof window.OBGYNQuestAIEvaluator === 'function') {
      try {
        const res = await window.OBGYNQuestAIEvaluator({ userAnswer, step, mode });
        if (res && ['correct', 'partial', 'incorrect'].includes(res.verdict) && Array.isArray(res.missingConcepts)) {
          return { ...res, evaluatorType: 'ai_validated' };
        }
      } catch (err) {
        console.warn('AI evaluator unavailable, falling back to structured rubric:', err);
      }
    }
    return evaluateWithRubric(userAnswer, step, mode);
  }

  // ==================== MISSION LOOKUPS ====================
  function getMission(id) {
    return (qState.data?.missions || []).find(m => m.id === id) || null;
  }

  function getDepartment(id) {
    return (qState.data?.departments || []).find(d => d.id === id) || null;
  }

  function getPlayableMissions() {
    return (qState.data?.missions || []).filter(m => m.status === 'playable');
  }

  function getNpcBadge(npc) {
    if (!qState.data) return null;
    if (npc.highlightMission) {
      const prog = qState.userData.missionProgress[npc.highlightMission];
      return prog?.completed ? '✓' : '!';
    }
    if (npc.departmentId) {
      const dept = getDepartment(npc.departmentId);
      if (!dept) return null;
      const ms = (dept.missionIds || []).map(getMission).filter(Boolean);
      const playable = ms.filter(m => m.status === 'playable');
      if (playable.length > 0) {
        const allDone = playable.every(m => qState.userData.missionProgress[m.id]?.completed);
        return allDone ? '✓' : '!';
      }
      if (ms.length > 0) return '…';
      return '🔒';
    }
    if (npc.id === 'npc_reception') {
      const anyUnfinished = getPlayableMissions().some(m => !qState.userData.missionProgress[m.id]?.completed);
      return anyUnfinished ? '!' : '✓';
    }
    return null;
  }

  // ==================== SIMULATION LIFECYCLE ====================
  function stopSimTimer() {
    if (qState.sim && qState.sim.timerHandle) {
      clearInterval(qState.sim.timerHandle);
      qState.sim.timerHandle = null;
    }
  }

  function startSimTimer() {
    stopSimTimer();
    if (!qState.sim) return;
    qState.sim.timerHandle = setInterval(() => {
      if (!qState.sim || qState.screen !== 'simulation') {
        stopSimTimer();
        return;
      }
      qState.sim.elapsedSec = (qState.sim.elapsedSec || 0) + 1;
      const el = document.getElementById('cq-sim-timer');
      if (el) el.textContent = formatSec(qState.sim.elapsedSec);
    }, 1000);
  }

  function startMission(missionId, mode = qState.selectedMode, timerEnabled = qState.examTimerEnabled) {
    const mission = getMission(missionId);
    if (!mission || mission.status !== 'playable') return;

    qState.modal = null;
    qState.screen = 'simulation';
    if (qState.world) qState.world.setPaused(true);

    qState.sim = {
      missionId: mission.id,
      mode: MODE_META[mode] ? mode : 'learning',
      timerEnabled: mode === 'challenge' ? true : Boolean(timerEnabled),
      stepIndex: 0,
      submittedCurrent: false,
      currentEval: null,
      currentUserText: '',
      answers: [],
      startedAt: new Date().toISOString(),
      elapsedSec: 0,
      timerHandle: null,
      showPrevDrawer: false
    };

    if (qState.sim.timerEnabled || mode === 'exam' || mode === 'challenge') {
      startSimTimer();
    }
    if (window.OBGYNQuestAudio) window.OBGYNQuestAudio.playSfx('door');
    renderView();
  }

  function resumePausedMission() {
    const saved = qState.userData.pausedSession;
    if (!saved) return;
    const mission = getMission(saved.missionId);
    if (!mission || mission.status !== 'playable') return;

    qState.modal = null;
    qState.screen = 'simulation';
    if (qState.world) qState.world.setPaused(true);

    qState.sim = {
      ...saved,
      submittedCurrent: false,
      currentEval: null,
      currentUserText: '',
      timerHandle: null,
      showPrevDrawer: false
    };

    if (qState.sim.timerEnabled || qState.sim.mode === 'exam' || qState.sim.mode === 'challenge') {
      startSimTimer();
    }
    renderView();
  }

  function pauseCurrentMission() {
    if (!qState.sim) return;
    stopSimTimer();
    const { timerHandle, submittedCurrent, currentEval, currentUserText, showPrevDrawer, ...serializable } = qState.sim;
    qState.userData.pausedSession = serializable;
    saveUserData();
    qState.sim = null;
    qState.screen = 'hospital';
    if (qState.world) qState.world.setPaused(false);
    qState.dialogue = {
      speaker: 'ระบบบันทึกภารกิจ',
      text: 'บันทึกความคืบหน้าเรียบร้อยแล้ว! คุณสามารถกดปุ่ม "ทำภารกิจต่อจากที่ค้างไว้ (Resume)" ด้านบนเพื่อกลับมาทำต่อจากขั้นตอนเดิมได้ทุกเมื่อ'
    };
    renderView();
  }

  async function handleStepSubmit() {
    if (!qState.sim || qState.sim.submittedCurrent) return;
    const mission = getMission(qState.sim.missionId);
    const step = mission.steps[qState.sim.stepIndex];
    const inputEl = document.getElementById('cq-answer-textarea');
    const userText = inputEl ? inputEl.value.trim() : '';

    if (!userText) {
      if (inputEl) inputEl.focus();
      const warn = document.getElementById('cq-empty-warn');
      if (warn) warn.classList.remove('hidden');
      return;
    }

    const evalRes = await evaluateAnswer(userText, step, qState.sim.mode);
    qState.sim.submittedCurrent = true;
    qState.sim.currentUserText = userText;
    qState.sim.currentEval = evalRes;
    qState.sim.answers[qState.sim.stepIndex] = {
      stepNumber: step.stepNumber,
      phaseTh: step.phaseTh,
      questionTh: step.questionTh,
      isCritical: step.isCritical,
      weight: step.weight,
      userAnswer: userText,
      eval: evalRes
    };

    if (window.OBGYNQuestAudio) {
      if (qState.sim.mode === 'exam') window.OBGYNQuestAudio.playSfx('blip');
      else window.OBGYNQuestAudio.playSfx(evalRes.verdict);
    }

    renderView();
  }

  function handleContinueNextStep() {
    if (!qState.sim || !qState.sim.submittedCurrent) return;
    const mission = getMission(qState.sim.missionId);
    if (qState.sim.stepIndex + 1 < mission.steps.length) {
      qState.sim.stepIndex += 1;
      qState.sim.submittedCurrent = false;
      qState.sim.currentEval = null;
      qState.sim.currentUserText = '';
      renderView();
      const ta = document.getElementById('cq-answer-textarea');
      if (ta) ta.focus();
    } else {
      finalizeMission();
    }
  }

  function finalizeMission() {
    stopSimTimer();
    const sim = qState.sim;
    const mission = getMission(sim.missionId);

    let totalW = 0;
    let earnedW = 0;
    let correctCount = 0;
    let partialCount = 0;
    let incorrectCount = 0;
    const criticalMissed = [];
    const omissions = [];
    const personalMistakes = [];

    mission.steps.forEach((step, idx) => {
      const rec = sim.answers[idx];
      const w = Number(step.weight) || 1;
      const modeMult = (sim.mode === 'challenge' && step.isCritical) ? 1.5 : 1.0;
      const effW = w * modeMult;
      totalW += effW;

      if (!rec || !rec.eval) {
        incorrectCount++;
        if (step.isCritical) criticalMissed.push(step);
        return;
      }

      earnedW += effW * rec.eval.scoreRatio;
      if (rec.eval.verdict === 'correct') correctCount++;
      else if (rec.eval.verdict === 'partial') partialCount++;
      else incorrectCount++;

      if (step.isCritical && !rec.eval.criticalPassed) {
        criticalMissed.push(step);
      }
      if (rec.eval.missingConcepts && rec.eval.missingConcepts.length > 0) {
        omissions.push({
          stepNumber: step.stepNumber,
          phaseTh: step.phaseTh,
          sourceSection: step.sourceSection,
          missing: rec.eval.missingConcepts
        });
      }
      if (rec.eval.verdict !== 'correct') {
        personalMistakes.push({
          step,
          userAnswer: rec.userAnswer,
          eval: rec.eval
        });
      }
    });

    const scorePct = totalW > 0 ? Math.round((earnedW / totalW) * 100) : 0;
    const passedMdcu = criticalMissed.length === 0 && incorrectCount === 0 && scorePct >= 75;

    // Persist progress for this user profile
    const prev = qState.userData.missionProgress[mission.id] || {
      completed: false,
      bestScorePct: 0,
      attempts: 0,
      lastMode: sim.mode,
      lastPassedMdcu: false,
      criticalMissCounts: {},
      stepMissCounts: {},
      lastAttemptAt: null
    };

    prev.completed = true;
    prev.attempts += 1;
    prev.bestScorePct = Math.max(prev.bestScorePct, scorePct);
    prev.lastMode = sim.mode;
    prev.lastPassedMdcu = passedMdcu;
    prev.lastAttemptAt = new Date().toISOString();

    criticalMissed.forEach(st => {
      const key = `ข้อ ${st.stepNumber}: ${st.sourceSection}`;
      prev.criticalMissCounts[key] = (prev.criticalMissCounts[key] || 0) + 1;
    });
    personalMistakes.forEach(pm => {
      const key = `ข้อ ${pm.step.stepNumber}: ${pm.step.phaseTh}`;
      prev.stepMissCounts[key] = (prev.stepMissCounts[key] || 0) + 1;
    });

    qState.userData.missionProgress[mission.id] = prev;
    if (qState.userData.pausedSession && qState.userData.pausedSession.missionId === mission.id) {
      qState.userData.pausedSession = null;
    }

    const historyEntry = {
      missionId: mission.id,
      code: mission.code,
      titleTh: mission.titleTh,
      departmentId: mission.departmentId,
      mode: sim.mode,
      scorePct,
      passedMdcu,
      correctCount,
      partialCount,
      incorrectCount,
      criticalMissedCount: criticalMissed.length,
      elapsedSec: sim.elapsedSec,
      completedAt: new Date().toISOString()
    };
    qState.userData.history.unshift(historyEntry);
    qState.userData.history = qState.userData.history.slice(0, 60);
    saveUserData();

    qState.lastReport = {
      mission,
      mode: sim.mode,
      elapsedSec: sim.elapsedSec,
      scorePct,
      passedMdcu,
      correctCount,
      partialCount,
      incorrectCount,
      criticalMissed,
      omissions,
      personalMistakes,
      answers: sim.answers
    };

    qState.sim = null;
    qState.screen = 'report';
    if (window.OBGYNQuestAudio) window.OBGYNQuestAudio.playSfx('complete');
    renderView();
  }

  function returnToHospital() {
    stopSimTimer();
    qState.sim = null;
    qState.screen = 'hospital';
    qState.modal = null;
    renderView();
    if (qState.world) qState.world.setPaused(false);
  }

  // ==================== INTERACTION HANDLER FROM PIXEL WORLD ====================
  function handleWorldInteract(target) {
    if (!target) return;
    if (target.kind === 'furniture') {
      if (target.obj.interactId === 'mission_board') {
        qState.modal = { type: 'mission_board' };
      } else if (target.obj.interactId === 'customize_avatar') {
        qState.modal = { type: 'customize' };
      } else if (target.obj.interactId === 'open_exam_hub') {
        qState.modal = { type: 'exam_hub' };
      }
      if (qState.world) qState.world.setPaused(true);
      renderModal();
      return;
    }

    if (target.kind === 'npc') {
      const npc = target.obj;
      if (npc.dialogueTh) {
        qState.dialogue = { speaker: npc.nameTh, text: npc.dialogueTh };
        updateDialogueDom();
      }
      if (npc.action === 'open_mission_board') {
        qState.modal = { type: 'mission_board' };
        if (qState.world) qState.world.setPaused(true);
        renderModal();
      } else if (npc.action === 'open_department') {
        qState.modal = { type: 'department', departmentId: npc.departmentId };
        if (qState.world) qState.world.setPaused(true);
        renderModal();
      } else if (npc.action === 'open_analytics') {
        qState.modal = { type: 'analytics' };
        if (qState.world) qState.world.setPaused(true);
        renderModal();
      } else if (npc.action === 'open_exam_hub') {
        qState.modal = { type: 'exam_hub' };
        if (qState.world) qState.world.setPaused(true);
        renderModal();
      }
    }
  }

  function closeModal() {
    qState.modal = null;
    if (qState.world && qState.screen === 'hospital') {
      qState.world.setPaused(false);
    }
    renderModal();
  }

  // ==================== RENDERING: HOSPITAL SHELL ====================
  function renderView() {
    const root = document.getElementById('cq-root');
    if (!root || !qState.loaded) return;

    if (qState.screen === 'simulation') {
      renderSimulation(root);
      return;
    }
    if (qState.screen === 'report') {
      renderReport(root);
      return;
    }
    renderHospitalShell(root);
  }

  function renderHospitalShell(root) {
    const currentRoomId = qState.world ? qState.world.currentRoomId : (qState.userData.playerProfile.lastRoomId || 'lobby');
    const currentDept = getDepartment(currentRoomId) || getDepartment('lobby');
    const paused = qState.userData.pausedSession;
    const pausedMission = paused ? getMission(paused.missionId) : null;
    const audioCfg = qState.userData.audioSettings;
    const playableAll = getPlayableMissions();
    const completedAll = playableAll.filter(m => qState.userData.missionProgress[m.id]?.completed).length;

    root.innerHTML = `
      <div class="cq-shell">
        <div class="cq-topbar">
          <div class="cq-room-pill">
            <span class="cq-room-dot" style="background:${esc(currentDept.accent || '#78be9b')}"></span>
            <div>
              <div class="cq-room-title" id="cq-current-room-title">${esc(currentDept.nameTh)}</div>
              <div class="cq-room-sub" id="cq-current-room-sub">${esc(currentDept.descriptionTh)}</div>
            </div>
          </div>

          <div class="cq-hud-actions">
            <span class="cq-chip" style="background:#edf5ef;border-color:#6fb6a8;color:#2f543b;">🏆 ${completedAll}/${playableAll.length} CTA</span>
            <button class="cq-btn cq-btn-primary" id="cq-open-board-btn">📋 กระดานภารกิจ (21 CTA)</button>
            <button class="cq-btn" id="cq-open-analytics-btn">📊 สถิติการฝึก</button>
            <button class="cq-btn" id="cq-open-customize-btn">🩺 ตัวละคร</button>
            <div class="cq-audio-group" title="เพลงประกอบบรรยากาศโรงพยาบาล">
              <button class="cq-btn cq-btn-sm" id="cq-bgm-toggle">${audioCfg.muted ? '🔇 ปิดเสียง' : '🎵 เพลง BGM'}</button>
              <input type="range" min="0" max="1" step="0.05" value="${audioCfg.volume}" id="cq-bgm-vol" class="cq-vol-slider" aria-label="ระดับเสียงเพลง" />
            </div>
            <button class="cq-btn cq-btn-sm" id="cq-motion-toggle" title="ลดการเคลื่อนไหว">
              ${audioCfg.reducedMotion ? '✨ ลดภาพเคลื่อนไหว: เปิด' : '✨ ภาพเคลื่อนไหว: ปกติ'}
            </button>
          </div>
        </div>

        ${pausedMission ? `
          <div class="cq-resume-banner">
            <div>
              <strong>⏸ มีภารกิจที่พักไว้:</strong> ${esc(pausedMission.code)} ${esc(pausedMission.titleTh)}
              (ขั้นตอนที่ ${paused.stepIndex + 1} / ${pausedMission.steps.length} • ${esc(MODE_META[paused.mode]?.shortTh || paused.mode)})
            </div>
            <div style="display:flex;gap:8px;">
              <button class="cq-btn cq-btn-primary cq-btn-sm" id="cq-resume-btn">▶ ทำต่อจากที่ค้างไว้ (Resume)</button>
              <button class="cq-btn cq-btn-sm" id="cq-discard-pause-btn">ยกเลิก</button>
            </div>
          </div>
        ` : ''}

        <div class="cq-stage-grid">
          <div class="cq-viewport-card">
            <div class="cq-canvas-wrap">
              <canvas id="cq-canvas" aria-label="แผนที่โรงพยาบาลพิกเซล Clinical Quest"></canvas>
            </div>

            <div class="cq-dialogue-box" role="status" aria-live="polite">
              <div class="cq-speaker-tab" id="cq-speaker-tab">${esc(qState.dialogue.speaker)}</div>
              <div class="cq-dialogue-text" id="cq-dialogue-text">${esc(qState.dialogue.text)}</div>
              <div class="cq-dialogue-footer">
                <span class="cq-controls-hint">⌨️ เดินด้วย <strong>WASD / ลูกศร</strong> • กด <strong>E / Space</strong> หรือ <strong>คลิกที่ NPC/ประตู</strong></span>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button class="cq-btn cq-btn-soft cq-btn-sm" id="cq-interact-btn">💬 โต้ตอบ (E)</button>
                  <button class="cq-btn cq-btn-primary cq-btn-sm" id="cq-quick-pilot-btn">🏥 เปิดภารกิจห้องนี้</button>
                </div>
              </div>
            </div>

            <div class="cq-touch-bar" aria-label="ปุ่มควบคุมสำหรับมือถือและแท็บเล็ต">
              <div class="cq-dpad">
                <span></span>
                <button class="cq-dpad-btn" data-dir="up" aria-label="เดินขึ้น">▲</button>
                <span></span>
                <button class="cq-dpad-btn" data-dir="left" aria-label="เดินซ้าย">◀</button>
                <button class="cq-dpad-btn" data-dir="down" aria-label="เดินลง">▼</button>
                <button class="cq-dpad-btn" data-dir="right" aria-label="เดินขวา">▶</button>
              </div>
              <button class="cq-btn cq-btn-primary" id="cq-touch-interact">💬 คุย / เปิด (A)</button>
            </div>
          </div>

          <aside class="cq-side-panel" aria-label="แผนผังแผนกโรงพยาบาล">
            <div class="cq-side-title">
              <span>🗺️ แผนผังโรงพยาบาล (10 แผนก)</span>
              <span class="cq-chip">คลิกเพื่อวาร์ป</span>
            </div>
            <div class="cq-minimap-list" id="cq-minimap-list">
              ${renderMinimapItems(currentRoomId)}
            </div>
            <div class="cq-disclaimer">${esc(qState.data.disclaimerTh)}</div>
          </aside>
        </div>

        <div id="cq-modal-host"></div>
      </div>
    `;

    // Mount or rebind pixel canvas engine
    const canvas = document.getElementById('cq-canvas');
    if (qState.world) {
      qState.world.stop();
    }
    qState.world = new window.OBGYNQuestWorld.HospitalWorld(canvas, {
      onInteract: handleWorldInteract,
      getNpcBadge,
      onRoomChange: (room) => {
        qState.userData.playerProfile.lastRoomId = room.id;
        saveUserData();
        const dept = getDepartment(room.id);
        const titleEl = document.getElementById('cq-current-room-title');
        const subEl = document.getElementById('cq-current-room-sub');
        if (titleEl && dept) titleEl.textContent = dept.nameTh;
        if (subEl && dept) subEl.textContent = dept.descriptionTh;
        const mm = document.getElementById('cq-minimap-list');
        if (mm) {
          mm.innerHTML = renderMinimapItems(room.id);
          bindMinimapEvents();
        }
        qState.dialogue = {
          speaker: dept ? dept.nameTh : room.nameTh,
          text: dept ? `${dept.descriptionTh} — เดินเข้าไปคุยกับ NPC เพื่อเปิดภารกิจ CTA ของแผนกนี้ค่ะ` : ''
        };
        updateDialogueDom();
      },
      onNearbyChange: (found) => {
        qState.nearbyTarget = found;
        const btn = document.getElementById('cq-interact-btn');
        if (btn) {
          btn.textContent = found ? `💬 ${found.label} (E)` : '💬 โต้ตอบ (E)';
        }
      }
    });

    qState.world.currentRoomId = currentRoomId;
    const roomObj = qState.world.rooms[currentRoomId] || qState.world.rooms.lobby;
    qState.world.player.x = roomObj.spawn.x;
    qState.world.player.y = roomObj.spawn.y;
    qState.world.setPlayerCustom(qState.userData.playerProfile);
    qState.world.setReducedMotion(qState.userData.audioSettings.reducedMotion);
    qState.world.setPaused(Boolean(qState.modal));
    qState.world.start();

    bindHospitalEvents();
    renderModal();
  }

  function renderMinimapItems(currentRoomId) {
    return (qState.data.departments || []).map(dept => {
      const ms = (dept.missionIds || []).map(getMission).filter(Boolean);
      const playable = ms.filter(m => m.status === 'playable');
      const donePlayable = playable.filter(m => qState.userData.missionProgress[m.id]?.completed);
      let badgeHtml = '';
      if (dept.id === 'lobby') {
        badgeHtml = '<span class="cq-map-badge cq-badge-done">จุดเริ่มต้น</span>';
      } else if (dept.id === 'nursing_station') {
        badgeHtml = '<span class="cq-map-badge cq-badge-queued">สถิติ</span>';
      } else if (dept.id === 'exam_room') {
        badgeHtml = '<span class="cq-map-badge cq-badge-ready">โหมดสอบ</span>';
      } else if (playable.length > 0) {
        badgeHtml = donePlayable.length === playable.length
          ? `<span class="cq-map-badge cq-badge-done">✓ ${donePlayable.length}/${playable.length}</span>`
          : `<span class="cq-map-badge cq-badge-ready">! พร้อมฝึก (${playable.length})</span>`;
      } else if (ms.length > 0) {
        badgeHtml = `<span class="cq-map-badge cq-badge-queued">${ms.length} CTA (Phase 6)</span>`;
      } else {
        badgeHtml = '<span class="cq-map-badge cq-badge-locked">🔒 รอไฟล์ CTA</span>';
      }

      return `
        <button class="cq-map-item ${dept.id === currentRoomId ? 'current' : ''}" data-goto-room="${esc(dept.id)}">
          <span>${esc(dept.shortLabel)} • ${esc(dept.nameTh.replace(/\s*\([^)]*\)/, ''))}</span>
          ${badgeHtml}
        </button>
      `;
    }).join('');
  }

  function updateDialogueDom() {
    const sp = document.getElementById('cq-speaker-tab');
    const tx = document.getElementById('cq-dialogue-text');
    if (sp) sp.textContent = qState.dialogue.speaker;
    if (tx) tx.textContent = qState.dialogue.text;
  }

  function bindMinimapEvents() {
    document.querySelectorAll('[data-goto-room]').forEach(btn => {
      btn.addEventListener('click', () => {
        ensureAudioStarted();
        if (qState.world) qState.world.teleportToRoom(btn.dataset.gotoRoom);
      });
    });
  }

  function ensureAudioStarted() {
    if (!window.OBGYNQuestAudio) return;
    window.OBGYNQuestAudio.setVolume(qState.userData.audioSettings.volume);
    window.OBGYNQuestAudio.setMuted(qState.userData.audioSettings.muted);
    window.OBGYNQuestAudio.setSfx(qState.userData.audioSettings.sfxEnabled);
    if (!qState.userData.audioSettings.muted && !window.OBGYNQuestAudio.isRunning()) {
      window.OBGYNQuestAudio.startBgm();
    }
  }

  function bindHospitalEvents() {
    bindMinimapEvents();

    const unlockOnce = () => ensureAudioStarted();
    document.getElementById('cq-canvas')?.addEventListener('pointerdown', unlockOnce, { once: true });

    document.getElementById('cq-open-board-btn')?.addEventListener('click', () => {
      ensureAudioStarted();
      qState.modal = { type: 'mission_board' };
      if (qState.world) qState.world.setPaused(true);
      renderModal();
    });

    document.getElementById('cq-open-analytics-btn')?.addEventListener('click', () => {
      ensureAudioStarted();
      qState.modal = { type: 'analytics' };
      if (qState.world) qState.world.setPaused(true);
      renderModal();
    });

    document.getElementById('cq-open-customize-btn')?.addEventListener('click', () => {
      ensureAudioStarted();
      qState.modal = { type: 'customize' };
      if (qState.world) qState.world.setPaused(true);
      renderModal();
    });

    document.getElementById('cq-quick-pilot-btn')?.addEventListener('click', () => {
      ensureAudioStarted();
      const rid = qState.world ? qState.world.currentRoomId : 'lobby';
      if (rid === 'lobby') qState.modal = { type: 'mission_board' };
      else if (rid === 'nursing_station') qState.modal = { type: 'analytics' };
      else if (rid === 'exam_room') qState.modal = { type: 'exam_hub' };
      else qState.modal = { type: 'department', departmentId: rid };
      if (qState.world) qState.world.setPaused(true);
      renderModal();
    });

    document.getElementById('cq-interact-btn')?.addEventListener('click', () => {
      ensureAudioStarted();
      if (qState.world) {
        if (qState.world.nearbyInteract) qState.world.triggerInteract();
        else {
          qState.modal = { type: 'department', departmentId: qState.world.currentRoomId };
          if (qState.world.currentRoomId === 'lobby') qState.modal = { type: 'mission_board' };
          if (qState.world.currentRoomId === 'nursing_station') qState.modal = { type: 'analytics' };
          if (qState.world.currentRoomId === 'exam_room') qState.modal = { type: 'exam_hub' };
          qState.world.setPaused(true);
          renderModal();
        }
      }
    });

    document.getElementById('cq-touch-interact')?.addEventListener('click', () => {
      document.getElementById('cq-interact-btn')?.click();
    });

    document.querySelectorAll('.cq-dpad-btn').forEach(btn => {
      const dir = btn.dataset.dir;
      const startMove = (e) => {
        e.preventDefault();
        ensureAudioStarted();
        if (qState.world) qState.world.setVirtualDir(dir);
      };
      const endMove = () => {
        if (qState.world) qState.world.setVirtualDir(null);
      };
      btn.addEventListener('pointerdown', startMove);
      btn.addEventListener('pointerup', endMove);
      btn.addEventListener('pointerleave', endMove);
      btn.addEventListener('pointercancel', endMove);
    });

    document.getElementById('cq-bgm-toggle')?.addEventListener('click', () => {
      const cfg = qState.userData.audioSettings;
      cfg.muted = !cfg.muted;
      saveUserData();
      if (window.OBGYNQuestAudio) {
        window.OBGYNQuestAudio.setMuted(cfg.muted);
        if (!cfg.muted) window.OBGYNQuestAudio.startBgm();
      }
      const btn = document.getElementById('cq-bgm-toggle');
      if (btn) btn.textContent = cfg.muted ? '🔇 ปิดเสียง' : '🎵 เพลง BGM';
    });

    document.getElementById('cq-bgm-vol')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      qState.userData.audioSettings.volume = v;
      if (v > 0 && qState.userData.audioSettings.muted) {
        qState.userData.audioSettings.muted = false;
        const btn = document.getElementById('cq-bgm-toggle');
        if (btn) btn.textContent = '🎵 เพลง BGM';
      }
      saveUserData();
      if (window.OBGYNQuestAudio) {
        window.OBGYNQuestAudio.setMuted(qState.userData.audioSettings.muted);
        window.OBGYNQuestAudio.setVolume(v);
        if (!qState.userData.audioSettings.muted && !window.OBGYNQuestAudio.isRunning()) {
          window.OBGYNQuestAudio.startBgm();
        }
      }
    });

    document.getElementById('cq-motion-toggle')?.addEventListener('click', () => {
      const cfg = qState.userData.audioSettings;
      cfg.reducedMotion = !cfg.reducedMotion;
      saveUserData();
      if (qState.world) qState.world.setReducedMotion(cfg.reducedMotion);
      const btn = document.getElementById('cq-motion-toggle');
      if (btn) btn.textContent = cfg.reducedMotion ? '✨ ลดภาพเคลื่อนไหว: เปิด' : '✨ ภาพเคลื่อนไหว: ปกติ';
    });

    document.getElementById('cq-resume-btn')?.addEventListener('click', () => {
      ensureAudioStarted();
      resumePausedMission();
    });

    document.getElementById('cq-discard-pause-btn')?.addEventListener('click', () => {
      if (!confirm('ต้องการยกเลิกภารกิจที่พักค้างไว้ใช่หรือไม่?')) return;
      qState.userData.pausedSession = null;
      saveUserData();
      renderView();
    });
  }

  // ==================== MODALS (MISSION BOARD / DEPARTMENT / ANALYTICS / CUSTOMIZE / EXAM HUB) ====================
  function renderModeSelectorHtml() {
    return `
      <div class="cq-fb-block" style="background:#f7f4ec;">
        <div class="cq-fb-label">เลือกโหมดการฝึกสอบ (Examination Mode)</div>
        <div class="cq-mode-pills">
          ${Object.values(MODE_META).map(m => `
            <button class="cq-mode-pill ${qState.selectedMode === m.id ? 'active' : ''}" data-select-mode="${m.id}">
              ${esc(m.labelTh)}
            </button>
          `).join('')}
        </div>
        <div style="margin-top:8px;font-size:12.5px;color:#5a4d42;">
          ${esc(MODE_META[qState.selectedMode].descTh)}
        </div>
        ${qState.selectedMode === 'exam' ? `
          <label style="display:inline-flex;align-items:center;gap:6px;margin-top:8px;font-size:12.5px;font-weight:700;cursor:pointer;">
            <input type="checkbox" id="cq-exam-timer-chk" ${qState.examTimerEnabled ? 'checked' : ''} />
            เปิดจับเวลาขณะทำข้อสอบ (Optional Timer)
          </label>
        ` : ''}
      </div>
    `;
  }

  function renderMissionCardHtml(m) {
    const prog = qState.userData.missionProgress[m.id];
    const isPlayable = m.status === 'playable';
    return `
      <div class="cq-mission-card ${isPlayable ? 'playable' : ''}">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <span class="cq-chip">${esc(m.code)}</span>
            <strong style="font-size:15px;margin-left:6px;color:#2e3740;">${esc(m.titleTh)}</strong>
          </div>
          ${isPlayable
            ? (prog?.completed
              ? `<span class="cq-map-badge cq-badge-done">✓ เคยทำแล้ว • สูงสุด ${prog.bestScorePct}% (${prog.lastPassedMdcu ? 'ผ่าน CTA' : 'ควรทบทวน'})</span>`
              : `<span class="cq-map-badge cq-badge-ready">★ พร้อมฝึก (${m.steps.length} ขั้นตอน)</span>`)
            : `<span class="cq-map-badge cq-badge-queued">📋 มีไฟล์ CTA แล้ว — เตรียมขยายใน Phase 6</span>`
          }
        </div>
        <div style="font-size:12.5px;color:#5e5348;">
          📄 แหล่งอ้างอิง: <strong>${esc(m.sourceDisplayName)}</strong> (${esc(m.sourceEdition || '')}) • ~${m.estimatedMinutes} นาที
        </div>
        ${isPlayable ? `
          <div style="font-size:13px;color:#3d4a44;">${esc(m.scenarioIntroTh)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;">
            <button class="cq-btn cq-btn-primary" data-start-mission="${esc(m.id)}">
              ▶ ${prog?.completed ? 'ฝึกภารกิจนี้อีกครั้ง' : 'เริ่มทำภารกิจ CTA นี้'} (${esc(MODE_META[qState.selectedMode].shortTh)})
            </button>
          </div>
        ` : `
          <div style="font-size:12px;color:#7a6b5d;">
            รอตรวจสอบภารกิจนำร่อง (Normal Labor) ให้เรียบร้อยก่อน จึงจะขยายเนื้อหาครบทั้ง 21 CTA ใน Phase 6
          </div>
        `}
      </div>
    `;
  }

  function renderModal() {
    const host = document.getElementById('cq-modal-host');
    if (!host) return;
    if (!qState.modal) {
      host.innerHTML = '';
      return;
    }

    const { type, departmentId } = qState.modal;
    let title = '';
    let body = '';

    if (type === 'mission_board') {
      const playable = qState.data.missions.filter(m => m.status === 'playable');
      const doneCount = playable.filter(m => qState.userData.missionProgress[m.id]?.completed).length;
      title = `📋 กระดานภารกิจ CTA ทั้งหมด (${doneCount}/${playable.length} ฝึกจบแล้ว)`;

      const searchTerm = (qState.boardSearch || '').trim().toLowerCase();
      const filtered = playable.filter(m => {
        if (qState.boardFilter === 'WEEK1' && !m.code.startsWith('CTA W1')) return false;
        if (qState.boardFilter !== 'ALL' && qState.boardFilter !== 'WEEK1' && m.departmentId !== qState.boardFilter) return false;
        if (searchTerm) {
          const hay = `${m.code} ${m.titleTh} ${m.titleEn} ${m.sourceDisplayName}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      });

      const filterBtns = [
        { id: 'ALL', label: `ทั้งหมด (${playable.length})` },
        { id: 'WEEK1', label: 'Week 1 (4)' },
        { id: 'labour_ward', label: 'ห้องคลอด (5)' },
        { id: 'ob_er', label: 'OB ER (3)' },
        { id: 'gyn_exam', label: 'ตรวจภายใน (5)' },
        { id: 'gyn_clinic', label: 'วางแผนครอบครัว (4)' },
        { id: 'or_theatre', label: 'ห้องผ่าตัด OR (3)' },
        { id: 'anc', label: 'ANC (1)' }
      ];
      const allLocked = qState.data.departments.flatMap(d => (d.lockedMissions || []).map(l => ({ ...l, deptName: d.nameTh })));

      body = `
        ${renderModeSelectorHtml()}
        <div class="cq-fb-block" style="background:#faf7f2;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px;">
            <div class="cq-fb-label" style="margin:0;">กรองตามแผนก / ค้นหาหัตถการ CTA</div>
            <input type="search" id="cq-board-search" value="${esc(qState.boardSearch)}" placeholder="ค้นหา เช่น Leopold, IUD, Vacuum, ไหล่ยาก..."
              style="padding:6px 10px;border:1.5px solid #cbbca6;border-radius:8px;font-family:inherit;font-size:13px;min-width:220px;" />
          </div>
          <div class="cq-mode-pills">
            ${filterBtns.map(fb => `
              <button class="cq-mode-pill ${qState.boardFilter === fb.id ? 'active' : ''}" data-board-filter="${fb.id}">${esc(fb.label)}</button>
            `).join('')}
          </div>
        </div>

        <div class="cq-fb-label" style="margin-top:4px;">✅ ภารกิจ CTA ที่พร้อมฝึก (${filtered.length} รายการ)</div>
        ${filtered.length === 0
          ? '<div class="cq-fb-block muted">ไม่พบภารกิจที่ตรงกับคำค้นหา</div>'
          : filtered.map(renderMissionCardHtml).join('')}

        ${qState.boardFilter === 'ALL' && !searchTerm ? `
          <div class="cq-fb-label" style="margin-top:10px;">🔒 ภารกิจที่ยังไม่เปิดให้บริการ (ยังไม่มีไฟล์ CTA ต้นฉบับ)</div>
          ${allLocked.map(l => `
            <div class="cq-mission-card locked">
              <div><strong>🔒 ${esc(l.titleTh)}</strong> <span class="cq-chip">${esc(l.deptName)}</span></div>
              <div style="font-size:12.5px;color:#6b7280;">${esc(l.reasonTh)}</div>
            </div>
          `).join('')}
        ` : ''}
      `;
    } else if (type === 'department') {
      const dept = getDepartment(departmentId) || getDepartment('lobby');
      title = `🏥 ${dept.nameTh}`;
      const deptMissions = (dept.missionIds || []).map(getMission).filter(Boolean);
      const linkedMissions = (dept.linkedMissionIds || []).map(getMission).filter(Boolean);
      const locked = dept.lockedMissions || [];

      body = `
        <div class="cq-scenario-box">${esc(dept.descriptionTh)}</div>
        ${(deptMissions.some(m => m.status === 'playable') || linkedMissions.some(m => m.status === 'playable')) ? renderModeSelectorHtml() : ''}
        ${deptMissions.map(renderMissionCardHtml).join('')}
        ${linkedMissions.length ? `
          <div class="cq-fb-label">🔗 ทบทวนขั้นตอนหลังคลอดจาก CTA ที่เกี่ยวข้อง</div>
          ${linkedMissions.map(renderMissionCardHtml).join('')}
        ` : ''}
        ${locked.map(l => `
          <div class="cq-mission-card locked">
            <div><strong>🔒 ${esc(l.titleTh)}</strong></div>
            <div style="font-size:12.5px;color:#6b7280;">${esc(l.reasonTh)}</div>
          </div>
        `).join('')}
      `;
    } else if (type === 'exam_hub') {
      title = '🎓 ห้องสอบทักษะทางคลินิก (OSCE / CTA Examination Room)';
      if (qState.selectedMode === 'learning') qState.selectedMode = 'exam';
      const playable = getPlayableMissions();
      body = `
        <div class="cq-scenario-box">
          อาจารย์ผู้คุมสอบ: "ห้องนี้จำลองการสอบ CTA จริง คุณสามารถสุ่มจับฉลาก 1 หัตถการจากทั้งหมด ${playable.length} CTA หรือเลือกสอบเองในโหมด <strong>Examination</strong> (ไม่เฉลยระหว่างทำ + จับเวลา) หรือ <strong>Challenge</strong> ได้เลยครับ"
        </div>
        ${renderModeSelectorHtml()}
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button class="cq-btn cq-btn-accent" id="cq-random-exam-btn">🎲 สุ่มจับฉลากสอบ CTA 1 หัตถการ (${esc(MODE_META[qState.selectedMode].shortTh)})</button>
        </div>
        ${playable.map(renderMissionCardHtml).join('')}
      `;
    } else if (type === 'analytics') {
      title = '📊 เคาน์เตอร์พยาบาล — สถิติการฝึกและความก้าวหน้า';
      body = renderAnalyticsBody();
    } else if (type === 'customize') {
      title = '🩺 ปรับแต่งตัวละครนิสิตแพทย์';
      body = renderCustomizeBody();
    }

    host.innerHTML = `
      <div class="cq-modal-backdrop" id="cq-modal-backdrop">
        <div class="cq-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="cq-modal-header">
            <strong style="font-size:16px;color:#2f433a;">${esc(title)}</strong>
            <button class="cq-btn cq-btn-sm" id="cq-modal-close">✕ ปิด</button>
          </div>
          <div class="cq-modal-body">${body}</div>
        </div>
      </div>
    `;

    document.getElementById('cq-modal-close')?.addEventListener('click', closeModal);
    document.getElementById('cq-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'cq-modal-backdrop') closeModal();
    });

    document.querySelectorAll('[data-select-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        qState.selectedMode = btn.dataset.selectMode;
        renderModal();
      });
    });

    document.getElementById('cq-exam-timer-chk')?.addEventListener('change', (e) => {
      qState.examTimerEnabled = e.target.checked;
    });

    document.querySelectorAll('[data-start-mission]').forEach(btn => {
      btn.addEventListener('click', () => {
        startMission(btn.dataset.startMission, qState.selectedMode, qState.examTimerEnabled);
      });
    });

    document.querySelectorAll('[data-board-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        qState.boardFilter = btn.dataset.boardFilter;
        renderModal();
      });
    });

    const bSearch = document.getElementById('cq-board-search');
    if (bSearch) {
      bSearch.addEventListener('input', (e) => {
        qState.boardSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderModal();
        const nextInput = document.getElementById('cq-board-search');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    document.getElementById('cq-random-exam-btn')?.addEventListener('click', () => {
      const list = getPlayableMissions();
      if (!list.length) return;
      const pick = list[Math.floor(Math.random() * list.length)];
      startMission(pick.id, qState.selectedMode, qState.examTimerEnabled);
    });

    if (type === 'customize') bindCustomizeEvents();
  }

  function renderAnalyticsBody() {
    const history = qState.userData.history || [];
    const progValues = Object.values(qState.userData.missionProgress || {});
    const completedCount = progValues.filter(p => p.completed).length;
    const totalPlayable = getPlayableMissions().length;
    const avgScore = history.length ? Math.round(history.reduce((s, h) => s + h.scorePct, 0) / history.length) : 0;

    // Aggregate critical missed steps & repeated mistakes
    const critMap = {};
    const stepMissMap = {};
    progValues.forEach(p => {
      Object.entries(p.criticalMissCounts || {}).forEach(([k, v]) => { critMap[k] = (critMap[k] || 0) + v; });
      Object.entries(p.stepMissCounts || {}).forEach(([k, v]) => { stepMissMap[k] = (stepMissMap[k] || 0) + v; });
    });
    const topCrit = Object.entries(critMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const topMiss = Object.entries(stepMissMap).sort((a, b) => b[1] - a[1]).slice(0, 6);

    // Department accuracy
    const deptStats = {};
    history.forEach(h => {
      if (!deptStats[h.departmentId]) deptStats[h.departmentId] = { sum: 0, count: 0 };
      deptStats[h.departmentId].sum += h.scorePct;
      deptStats[h.departmentId].count += 1;
    });

    return `
      <div class="cq-report-kpi-grid">
        <div class="cq-report-kpi">
          <div class="cq-report-kpi-val">${completedCount} / ${totalPlayable}</div>
          <div class="cq-report-kpi-lbl">ภารกิจที่ฝึกจบ (พร้อมเล่น)</div>
        </div>
        <div class="cq-report-kpi">
          <div class="cq-report-kpi-val">${history.length}</div>
          <div class="cq-report-kpi-lbl">จำนวนครั้งที่ฝึกทั้งหมด</div>
        </div>
        <div class="cq-report-kpi">
          <div class="cq-report-kpi-val">${history.length ? `${avgScore}%` : '—'}</div>
          <div class="cq-report-kpi-lbl">คะแนนเฉลี่ยรวม</div>
        </div>
        <div class="cq-report-kpi">
          <div class="cq-report-kpi-val">${history.filter(h => h.passedMdcu).length}</div>
          <div class="cq-report-kpi-lbl">ผ่านเกณฑ์ CTA สมบูรณ์</div>
        </div>
      </div>

      <div class="cq-fb-block">
        <div class="cq-fb-label">ความแม่นยำแยกตามแผนก</div>
        ${Object.keys(deptStats).length === 0
          ? '<span class="muted">ยังไม่มีประวัติการฝึก เริ่มทำ CTA Normal Labor ในห้องคลอดเพื่อเก็บสถิติได้เลย</span>'
          : Object.entries(deptStats).map(([did, st]) => {
            const d = getDepartment(did);
            return `<div style="display:flex;justify-content:space-between;padding:4px 0;">
              <span>${esc(d ? d.nameTh : did)}</span>
              <strong>${Math.round(st.sum / st.count)}% (${st.count} ครั้ง)</strong>
            </div>`;
          }).join('')}
      </div>

      <div class="cq-fb-block">
        <div class="cq-fb-label">🚨 หัวข้อตัวหนาสีน้ำเงิน (Critical) ที่พลาดบ่อย</div>
        ${topCrit.length === 0
          ? '<span class="muted">ยังไม่มีประวัติพลาดจุดบังคับผ่าน</span>'
          : `<ul class="cq-omission-list">${topCrit.map(([k, v]) => `<li>${esc(k)} — พลาด ${v} ครั้ง</li>`).join('')}</ul>`}
      </div>

      <div class="cq-fb-block">
        <div class="cq-fb-label">📝 ขั้นตอนที่ควรทบทวนซ้ำ (Repeated Mistakes)</div>
        ${topMiss.length === 0
          ? '<span class="muted">ยังไม่มีข้อมูลข้อผิดพลาดซ้ำ</span>'
          : `<ul class="cq-omission-list" style="color:#7d4a19;">${topMiss.map(([k, v]) => `<li>${esc(k)} — พลาด/ไม่ครบ ${v} ครั้ง</li>`).join('')}</ul>`}
      </div>

      <div class="cq-fb-block">
        <div class="cq-fb-label">🕒 ประวัติการฝึกย้อนหลังและพัฒนาการ</div>
        ${history.length === 0
          ? '<span class="muted">ยังไม่มีประวัติการฝึก</span>'
          : `<table class="cq-checklist-table">
              <thead><tr><th>ภารกิจ</th><th>โหมด</th><th>คะแนน</th><th>ผล CTA</th><th>เวลา</th></tr></thead>
              <tbody>
                ${history.slice(0, 12).map(h => `
                  <tr>
                    <td>${esc(h.code)} ${esc(h.titleTh)}</td>
                    <td>${esc(MODE_META[h.mode]?.shortTh || h.mode)}</td>
                    <td><strong>${h.scorePct}%</strong></td>
                    <td>${h.passedMdcu ? '<span style="color:#2f543b;font-weight:800;">ผ่าน</span>' : '<span style="color:#8c362b;font-weight:800;">ควรทบทวน</span>'}</td>
                    <td>${formatSec(h.elapsedSec)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>`}
      </div>
    `;
  }

  function renderCustomizeBody() {
    const p = qState.userData.playerProfile;
    const hairColors = ['#4c3830', '#7a4c38', '#2d3142', '#b8824c', '#c96d88'];
    const skinTones = ['#fce0c8', '#f5cba7', '#e5b28a', '#c68d65'];
    const scrubColors = ['#6fc2a5', '#7cb3d9', '#e49682', '#a995d4', '#e0b765'];

    return `
      <div class="cq-fb-block">
        <div class="cq-fb-label">ชื่อนิสิตแพทย์</div>
        <input type="text" id="cq-custom-name" value="${esc(p.name)}" maxlength="24"
          style="width:100%;padding:8px 10px;border:1.5px solid #cbbca6;border-radius:8px;font-family:inherit;font-size:14px;" />
      </div>
      <div class="cq-fb-block">
        <div class="cq-fb-label">ทรงผม</div>
        <div class="cq-mode-pills">
          <button class="cq-mode-pill ${p.hairStyle === 'short' ? 'active' : ''}" data-hair-style="short">ผมสั้นเรียบร้อย</button>
          <button class="cq-mode-pill ${p.hairStyle === 'ponytail' ? 'active' : ''}" data-hair-style="ponytail">รวบหางม้า (Ponytail)</button>
        </div>
      </div>
      <div class="cq-fb-block">
        <div class="cq-fb-label">สีผม</div>
        <div class="cq-swatch-row">
          ${hairColors.map(c => `<button class="cq-swatch ${p.hairColor === c ? 'active' : ''}" style="background:${c}" data-hair-color="${c}" aria-label="สีผม ${c}"></button>`).join('')}
        </div>
      </div>
      <div class="cq-fb-block">
        <div class="cq-fb-label">สีผิว</div>
        <div class="cq-swatch-row">
          ${skinTones.map(c => `<button class="cq-swatch ${p.skinTone === c ? 'active' : ''}" style="background:${c}" data-skin-tone="${c}" aria-label="สีผิว ${c}"></button>`).join('')}
        </div>
      </div>
      <div class="cq-fb-block">
        <div class="cq-fb-label">สีชุดสครับใต้เสื้อกาวน์</div>
        <div class="cq-swatch-row">
          ${scrubColors.map(c => `<button class="cq-swatch ${p.scrubColor === c ? 'active' : ''}" style="background:${c}" data-scrub-color="${c}" aria-label="สีสครับ ${c}"></button>`).join('')}
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;">
        <button class="cq-btn cq-btn-primary" id="cq-custom-done">✓ บันทึกและกลับโรงพยาบาล</button>
      </div>
    `;
  }

  function bindCustomizeEvents() {
    const sync = () => {
      saveUserData();
      if (qState.world) qState.world.setPlayerCustom(qState.userData.playerProfile);
    };
    document.getElementById('cq-custom-name')?.addEventListener('input', (e) => {
      qState.userData.playerProfile.name = e.target.value.trim() || 'นิสิตแพทย์';
      sync();
    });
    document.querySelectorAll('[data-hair-style]').forEach(b => b.addEventListener('click', () => {
      qState.userData.playerProfile.hairStyle = b.dataset.hairStyle;
      sync();
      renderModal();
    }));
    document.querySelectorAll('[data-hair-color]').forEach(b => b.addEventListener('click', () => {
      qState.userData.playerProfile.hairColor = b.dataset.hairColor;
      sync();
      renderModal();
    }));
    document.querySelectorAll('[data-skin-tone]').forEach(b => b.addEventListener('click', () => {
      qState.userData.playerProfile.skinTone = b.dataset.skinTone;
      sync();
      renderModal();
    }));
    document.querySelectorAll('[data-scrub-color]').forEach(b => b.addEventListener('click', () => {
      qState.userData.playerProfile.scrubColor = b.dataset.scrubColor;
      sync();
      renderModal();
    }));
    document.getElementById('cq-custom-done')?.addEventListener('click', closeModal);
  }

  // ==================== RENDERING: STEP-BY-STEP CLINICAL SIMULATION ====================
  function renderSimulation(root) {
    const sim = qState.sim;
    const mission = getMission(sim.missionId);
    const step = mission.steps[sim.stepIndex];
    const total = mission.steps.length;
    const pct = Math.round(((sim.stepIndex + (sim.submittedCurrent ? 1 : 0)) / total) * 100);
    const isExamMode = sim.mode === 'exam';
    const isChallengeMode = sim.mode === 'challenge';

    const prevAnswers = sim.answers.slice(0, sim.stepIndex).filter(Boolean);

    let feedbackHtml = '';
    if (sim.submittedCurrent && sim.currentEval) {
      if (isExamMode) {
        feedbackHtml = `
          <div class="cq-feedback-panel" style="background:#f5f2eb;border-color:#cbbca6;">
            <div class="cq-verdict-row">
              <span class="cq-verdict-badge" style="background:#343946;color:#fff;">📝 บันทึกคำตอบเรียบร้อย (โหมดสอบจริง)</span>
              <span class="cq-source-cite">จะแสดงคะแนนและเฉลยครบทุกข้อหลังจบภารกิจ</span>
            </div>
            <div class="cq-fb-block">
              <div class="cq-fb-label">คำตอบที่คุณบันทึกไว้</div>
              <div>${formatMultiline(sim.currentUserText)}</div>
            </div>
            <div style="display:flex;justify-content:flex-end;">
              <button class="cq-btn cq-btn-primary" id="cq-continue-btn">
                ${sim.stepIndex + 1 < total ? 'ไปขั้นตอนถัดไป (Continue) →' : 'ส่งข้อสอบและดูรายงานผล →'}
              </button>
            </div>
          </div>
        `;
      } else {
        const ev = sim.currentEval;
        const vClass = ev.verdict === 'correct' ? 'correct' : (ev.verdict === 'partial' ? 'partial' : 'incorrect');
        const vLabel = ev.verdict === 'correct'
          ? '✓ ถูกต้อง (Correct)'
          : (ev.verdict === 'partial' ? '◐ ถูกต้องบางส่วน (Partially Correct)' : '✕ ไม่ถูกต้อง (Incorrect)');

        feedbackHtml = `
          <div class="cq-feedback-panel cq-feedback-${vClass}">
            <div class="cq-verdict-row">
              <span class="cq-verdict-badge cq-verdict-${vClass}">${vLabel}</span>
              ${step.isCritical ? `<span class="cq-chip cq-chip-critical">${ev.criticalPassed ? '★ ผ่านจุดบังคับผ่าน (ตัวหนาสีน้ำเงิน)' : '⚠ ยังไม่ผ่านจุดบังคับผ่าน (ตัวหนาสีน้ำเงิน)'}</span>` : ''}
            </div>

            ${ev.triggeredTraps.length > 0 ? `
              <div class="cq-fb-trap">🚨 คำเตือนความปลอดภัยร้ายแรง: ${ev.triggeredTraps.map(esc).join(' • ')}</div>
            ` : ''}

            <div style="font-size:13.5px;font-weight:700;color:#3d352e;">${esc(ev.explanationNoteTh)}</div>

            <div class="cq-fb-block">
              <div class="cq-fb-label">1. คำตอบที่คุณพิมพ์</div>
              <div>${formatMultiline(sim.currentUserText)}</div>
            </div>

            <div class="cq-fb-block" style="border-left:4px solid #467454;">
              <div class="cq-fb-label">2. เฉลยขั้นตอนฉบับสมบูรณ์ตามเกณฑ์ CTA</div>
              <div>${formatMultiline(step.idealAnswerTh)}</div>
            </div>

            <div class="cq-fb-block">
              <div class="cq-fb-label">3. เหตุผลทางคลินิก (Why this action is necessary)</div>
              <div>${formatMultiline(step.rationaleTh)}</div>
            </div>

            <div class="cq-fb-block" style="border-left:4px solid #d99b38;">
              <div class="cq-fb-label">4. ข้อควรระวังและความปลอดภัย (Clinical Considerations & Precautions)</div>
              <div>${formatMultiline(step.precautionsTh)}</div>
            </div>

            ${ev.missingConcepts.length > 0 ? `
              <div class="cq-fb-block" style="border-left:4px solid #b54f42;">
                <div class="cq-fb-label">5. ประเด็นสำคัญที่ยังขาด (Essential Actions Omitted)</div>
                <ul class="cq-omission-list">
                  ${ev.missingConcepts.map(mc => `<li>${esc(mc)}</li>`).join('')}
                </ul>
              </div>
            ` : `
              <div class="cq-fb-block" style="border-left:4px solid #5ca674;">
                <div class="cq-fb-label">5. ประเด็นสำคัญที่ยังขาด</div>
                <div style="color:#2f543b;font-weight:700;">ไม่มีประเด็นบังคับที่ตกหล่นในข้อนี้</div>
              </div>
            `}

            ${step.educationalContextTh ? `
              <div class="cq-fb-edu">
                <strong>📚 บริบทเสริมเพื่อการเรียนรู้ (แยกจากเกณฑ์ต้นฉบับ):</strong><br />
                ${formatMultiline(step.educationalContextTh)}
              </div>
            ` : ''}

            <div class="cq-verdict-row" style="margin-top:4px;">
              <span class="cq-source-cite">📄 อ้างอิง: ${esc(mission.sourceDisplayName)} • ${esc(step.sourceSection)} (หน้า ${step.sourcePage})</span>
              <button class="cq-btn cq-btn-primary" id="cq-continue-btn">
                ${sim.stepIndex + 1 < total ? 'ไปขั้นตอนถัดไป (Continue) →' : 'สรุปผลภารกิจ (View Report) →'}
              </button>
            </div>
          </div>
        `;
      }
    }

    root.innerHTML = `
      <div class="cq-shell">
        <div class="cq-sim-card">
          <div class="cq-sim-header">
            <div>
              <div class="cq-sim-title">${esc(mission.code)} — ${esc(mission.titleTh)}</div>
              <div class="cq-sim-meta">
                <span class="cq-chip">ขั้นตอนที่ ${sim.stepIndex + 1} จาก ${total}</span>
                <span class="cq-chip">หมวด: ${esc(step.phaseTh)}</span>
                <span class="cq-chip ${isExamMode ? 'cq-chip-mode-exam' : (isChallengeMode ? 'cq-chip-mode-challenge' : '')}">
                  โหมด: ${esc(MODE_META[sim.mode].shortTh)}
                </span>
                ${(!isExamMode && step.isCritical) ? '<span class="cq-chip cq-chip-critical">★ ตัวหนาสีน้ำเงิน (ต้องถูกต้องสมบูรณ์)</span>' : ''}
                ${(sim.timerEnabled || isExamMode || isChallengeMode) ? `<span class="cq-chip">⏱ <span id="cq-sim-timer">${formatSec(sim.elapsedSec)}</span></span>` : ''}
              </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <button class="cq-btn cq-btn-sm" id="cq-toggle-prev-btn">
                📜 ทบทวนขั้นตอนก่อนหน้า (${prevAnswers.length})
              </button>
              <button class="cq-btn cq-btn-sm" id="cq-pause-btn">⏸ พักและบันทึก (Pause)</button>
            </div>
          </div>

          <div class="cq-progress-track">
            <div class="cq-progress-fill" style="width:${pct}%"></div>
          </div>

          <div class="cq-sim-body">
            <div class="cq-scenario-box">
              <strong>🏥 สถานการณ์ทางคลินิก (Clinical Scenario):</strong> ${esc(mission.scenarioIntroTh)}
              ${isChallengeMode && mission.challengeIntroExtraTh ? `<div style="margin-top:6px;color:#991b1b;font-weight:700;">⚡ ${esc(mission.challengeIntroExtraTh)}</div>` : ''}
            </div>

            ${sim.showPrevDrawer ? `
              <div class="cq-prev-drawer">
                <div class="cq-fb-label">ขั้นตอนที่คุณตอบไปแล้ว (${prevAnswers.length} ข้อ)</div>
                ${prevAnswers.length === 0
                  ? '<div style="font-size:13px;color:#7a6b5d;">นี่คือขั้นตอนแรกของภารกิจ</div>'
                  : prevAnswers.map(pa => `
                    <div class="cq-prev-item">
                      <strong>ข้อ ${pa.stepNumber} (${esc(pa.phaseTh)}):</strong> ${esc(pa.questionTh)}<br />
                      <span style="color:#4b5563;">คำตอบของคุณ: ${esc(pa.userAnswer)}</span>
                      ${!isExamMode ? ` — <strong>${pa.eval.verdict === 'correct' ? '✓ ถูกต้อง' : (pa.eval.verdict === 'partial' ? '◐ บางส่วน' : '✕ ไม่ถูกต้อง')}</strong>` : ''}
                    </div>
                  `).join('')}
              </div>
            ` : ''}

            <div class="cq-update-box">
              <div class="cq-nurse-avatar" aria-hidden="true">👩‍⚕️</div>
              <div>
                <div style="font-size:12px;font-weight:800;color:#2f543b;margin-bottom:2px;">
                  ${esc(mission.npcSpeakerTh || 'พี่พยาบาล')} — สถานการณ์ปัจจุบัน
                </div>
                <div style="font-size:14.5px;color:#2d3440;line-height:1.6;">${esc(step.clinicalUpdateTh)}</div>
              </div>
            </div>

            <div class="cq-question-prompt">
              คำถามที่ ${sim.stepIndex + 1}/${total}: ${esc(step.questionTh)}
            </div>

            ${!sim.submittedCurrent ? `
              <div>
                <textarea id="cq-answer-textarea" class="cq-answer-input"
                  placeholder="พิมพ์ขั้นตอนการปฏิบัติทางคลินิกของคุณเป็นภาษาไทย (สามารถผสมศัพท์แพทย์ภาษาอังกฤษได้ตามปกติ เช่น modified Ritgen maneuver, lithotomy, Brandt-Andrews)..."></textarea>
                <div id="cq-empty-warn" class="hidden" style="color:#b54f42;font-size:13px;font-weight:700;margin-top:6px;">
                  กรุณาพิมพ์คำตอบของคุณก่อนกดส่งคำตอบ
                </div>
              </div>
              <div class="cq-submit-row">
                <span class="cq-controls-hint">💡 กด <strong>Ctrl + Enter</strong> (หรือ ⌘ + Enter) เพื่อส่งคำตอบได้ทันที</span>
                <button class="cq-btn cq-btn-primary" id="cq-submit-answer-btn">ส่งคำตอบเพื่อประเมิน ✓</button>
              </div>
            ` : feedbackHtml}
          </div>
        </div>
      </div>
    `;

    document.getElementById('cq-pause-btn')?.addEventListener('click', pauseCurrentMission);
    document.getElementById('cq-toggle-prev-btn')?.addEventListener('click', () => {
      qState.sim.showPrevDrawer = !qState.sim.showPrevDrawer;
      renderView();
    });
    document.getElementById('cq-submit-answer-btn')?.addEventListener('click', handleStepSubmit);
    document.getElementById('cq-continue-btn')?.addEventListener('click', handleContinueNextStep);

    const ta = document.getElementById('cq-answer-textarea');
    if (ta) {
      ta.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          handleStepSubmit();
        }
      });
    }
  }

  // ==================== RENDERING: END-OF-MISSION REPORT ====================
  function renderReport(root) {
    const rep = qState.lastReport;
    if (!rep) {
      returnToHospital();
      return;
    }
    const { mission } = rep;

    root.innerHTML = `
      <div class="cq-shell">
        <div class="cq-sim-card">
          <div class="cq-sim-header">
            <div>
              <div class="cq-sim-title">🏁 สรุปผลการประเมิน CTA — ${esc(mission.code)} ${esc(mission.titleTh)}</div>
              <div class="cq-sim-meta">
                <span class="cq-chip">โหมด: ${esc(MODE_META[rep.mode]?.labelTh || rep.mode)}</span>
                <span class="cq-chip">⏱ ใช้เวลา ${formatSec(rep.elapsedSec)}</span>
                <span class="cq-chip" style="background:${rep.passedMdcu ? '#def7ec' : '#fde8e8'};color:${rep.passedMdcu ? '#2f543b' : '#9b1c1c'};border-color:${rep.passedMdcu ? '#5ca674' : '#c85c4e'};">
                  ${rep.passedMdcu ? '✓ ผ่านเกณฑ์ประเมิน CTA' : '⚠ ยังไม่ผ่านเกณฑ์สมบูรณ์ (ควรทบทวนจุดที่ขาด)'}
                </span>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="cq-btn cq-btn-primary" id="cq-retry-btn">↻ ฝึกภารกิจนี้อีกครั้ง (Retry)</button>
              <button class="cq-btn" id="cq-return-hosp-btn">🏥 กลับสู่โรงพยาบาล</button>
            </div>
          </div>

          <div class="cq-sim-body">
            <div class="cq-report-kpi-grid">
              <div class="cq-report-kpi">
                <div class="cq-report-kpi-val" style="color:${rep.scorePct >= 80 ? '#2f543b' : (rep.scorePct >= 60 ? '#a46427' : '#b54f42')};">${rep.scorePct}%</div>
                <div class="cq-report-kpi-lbl">คะแนนรวมถ่วงน้ำหนัก</div>
              </div>
              <div class="cq-report-kpi">
                <div class="cq-report-kpi-val" style="color:#467454;">${rep.correctCount}</div>
                <div class="cq-report-kpi-lbl">ถูกต้องสมบูรณ์</div>
              </div>
              <div class="cq-report-kpi">
                <div class="cq-report-kpi-val" style="color:#c27b1a;">${rep.partialCount}</div>
                <div class="cq-report-kpi-lbl">ถูกต้องบางส่วน</div>
              </div>
              <div class="cq-report-kpi">
                <div class="cq-report-kpi-val" style="color:#b54f42;">${rep.incorrectCount}</div>
                <div class="cq-report-kpi-lbl">ไม่ถูกต้อง</div>
              </div>
              <div class="cq-report-kpi">
                <div class="cq-report-kpi-val" style="color:${rep.criticalMissed.length === 0 ? '#2f543b' : '#b54f42'};">${rep.criticalMissed.length}</div>
                <div class="cq-report-kpi-lbl">จุดตัวหนาสีน้ำเงินที่พลาด</div>
              </div>
            </div>

            ${rep.criticalMissed.length > 0 ? `
              <div class="cq-fb-trap">
                🚨 หัวข้อตัวหนาสีน้ำเงิน (Critical Must-Pass) ที่ยังไม่สมบูรณ์ (${rep.criticalMissed.length} ข้อ):
                <ul style="margin:6px 0 0 18px;font-weight:600;">
                  ${rep.criticalMissed.map(st => `<li>ข้อ ${st.stepNumber} (${esc(st.sourceSection)}, หน้า ${st.sourcePage}): ${esc(st.questionTh)}</li>`).join('')}
                </ul>
              </div>
            ` : `
              <div class="cq-fb-block" style="background:#edf5ef;border-color:#6fb6a8;color:#2f543b;font-weight:700;">
                ★ ยอดเยี่ยม! คุณผ่านหัวข้อตัวหนาสีน้ำเงิน (Critical Must-Pass) ครบทุกข้อ!
              </div>
            `}

            ${rep.personalMistakes.length > 0 ? `
              <div class="cq-fb-block" style="border-left:4px solid #c27b1a;">
                <div class="cq-fb-label">📌 สรุปจุดที่ควรปรับปรุงและประเด็นที่ตกหล่น (${rep.personalMistakes.length} ข้อ)</div>
                ${rep.personalMistakes.map(pm => `
                  <div style="border-top:1px dashed #dfd2be;padding:8px 0;">
                    <div><strong>ข้อ ${pm.step.stepNumber} (${esc(pm.step.phaseTh)}):</strong> ${esc(pm.step.questionTh)}</div>
                    <div style="font-size:13px;color:#5e5348;margin-top:2px;">คำตอบของคุณ: ${esc(pm.userAnswer)}</div>
                    ${pm.eval.missingConcepts.length ? `<ul class="cq-omission-list">${pm.eval.missingConcepts.map(m => `<li>ขาด: ${esc(m)}</li>`).join('')}</ul>` : ''}
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <div>
              <div class="cq-fb-label" style="margin-bottom:8px;">📋 เฉลยเช็กลิสต์ CTA ฉบับสมบูรณ์ทุกขั้นตอน (${mission.steps.length} ขั้นตอน)</div>
              <div style="overflow-x:auto;">
                <table class="cq-checklist-table">
                  <thead>
                    <tr>
                      <th style="width:52px;">ข้อ</th>
                      <th style="width:160px;">หมวด / หน้า</th>
                      <th>เฉลยขั้นตอนตามเกณฑ์ CTA</th>
                      <th style="width:120px;">ผลของคุณ</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${mission.steps.map((st, idx) => {
                      const ans = rep.answers[idx];
                      const v = ans?.eval?.verdict || 'incorrect';
                      const vTxt = v === 'correct' ? '✓ ถูกต้อง' : (v === 'partial' ? '◐ บางส่วน' : '✕ ไม่ถูกต้อง');
                      const vCol = v === 'correct' ? '#2f543b' : (v === 'partial' ? '#a46427' : '#b54f42');
                      return `
                        <tr>
                          <td><strong>${st.stepNumber}</strong></td>
                          <td>
                            <div class="${st.isCritical ? 'cq-critical-text' : ''}">${esc(st.phaseTh)}</div>
                            <div style="font-size:11.5px;color:#6b7280;">หน้า ${st.sourcePage}${st.isCritical ? ' • ตัวหนาสีน้ำเงิน' : ''}</div>
                          </td>
                          <td>${formatMultiline(st.idealAnswerTh)}</td>
                          <td style="color:${vCol};font-weight:800;">${vTxt}</td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="cq-fb-block">
              <div class="cq-fb-label">📄 แหล่งอ้างอิง (Source Reference)</div>
              <div><strong>${esc(mission.sourceDisplayName)}</strong> (${esc(mission.sourceEdition)}) — <code>${esc(mission.sourceFile)}</code></div>
              <div style="font-size:12.5px;color:#5e5348;margin-top:4px;">เกณฑ์การผ่าน: ${esc(mission.passRuleTh)}</div>
              ${(mission.sourceFlags || []).map(f => `<div class="cq-fb-edu" style="margin-top:8px;">${esc(f.noteTh)}</div>`).join('')}
            </div>

            <div class="cq-disclaimer">${esc(qState.data.disclaimerTh)}</div>

            <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
              <button class="cq-btn cq-btn-primary" id="cq-retry-btn-bottom">↻ ฝึกภารกิจนี้อีกครั้ง</button>
              <button class="cq-btn" id="cq-return-hosp-btn-bottom">🏥 กลับสู่โรงพยาบาล</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const doRetry = () => startMission(mission.id, rep.mode, qState.examTimerEnabled);
    document.getElementById('cq-retry-btn')?.addEventListener('click', doRetry);
    document.getElementById('cq-retry-btn-bottom')?.addEventListener('click', doRetry);
    document.getElementById('cq-return-hosp-btn')?.addEventListener('click', returnToHospital);
    document.getElementById('cq-return-hosp-btn-bottom')?.addEventListener('click', returnToHospital);
  }

  // ==================== LIFECYCLE HOOKS FOR MAIN APP ====================
  async function ensureLoaded() {
    if (qState.loaded) return;
    loadUserData();
    try {
      const res = await fetch('data/clinical-quest-missions.json');
      qState.data = await res.json();
      qState.loaded = true;
    } catch (err) {
      console.error('Failed to load clinical-quest-missions.json:', err);
      const root = document.getElementById('cq-root');
      if (root) {
        root.innerHTML = `<div class="card"><h2>Unable to load Clinical Quest data</h2><p class="subtitle">Please run the site via a local web server (e.g. <code>python3 -m http.server 8000</code>).</p></div>`;
      }
    }
  }

  async function onViewActive() {
    await ensureLoaded();
    if (!qState.loaded) return;
    renderView();
  }

  function onViewLeave() {
    if (qState.world) qState.world.stop();
    if (window.OBGYNQuestAudio) window.OBGYNQuestAudio.stopBgm();
    stopSimTimer();
  }

  // Expose backup export/import helpers + view lifecycle
  window.OBGYNQuest = {
    onViewActive,
    onViewLeave,
    exportState: () => {
      if (!qState.userData) loadUserData();
      return qState.userData;
    },
    importState: (data) => {
      if (!data || typeof data !== 'object') return;
      qState.userData = { ...defaultUserData(), ...data };
      saveUserData();
    },
    evaluateWithRubric // exposed for testing
  };
})();
