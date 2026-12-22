/* LandSurv.ai plumb-bob boot intro controller.
 *
 * Same-origin, dependency-free, CSP-safe (no inline script). Loaded right after
 * /boot.js in <head> so the per-tab gate and the root attribute are set before
 * the body paints.
 *
 * Rules (mirrored in utils/bootIntro.ts — keep the constants in sync):
 *   - Plays on every load, including refreshes.
 *   - The bob falls for at least 1.25 s and keeps hovering until the app is
 *     ready. Contact is scheduled for max(t0 + 1250, readyAt + 1 ms) and is
 *     painted on the next animation frame.
 *   - Normal intro: wordmark reveal + hold end at max(t0 + 2750, contactAt + 1000).
 *   - Slow loads extend the total; there is no happy-path timeout. Only fail()
 *     (known fatal boot errors) and ready() release the layer.
 *   - Reduced motion (Settings flag or OS preference) shows the finished still
 *     for at least 1 s and until ready.
 */
(function () {
  'use strict';

  var FALL_MIN_MS = 1250;
  var TARGET_THROUGH_HOLD_MS = 2750;
  var CONTACT_LAG_MS = 1;
  var WORDMARK_REVEAL_MS = 550;
  var WORDMARK_MIN_HOLD_MS = 450;
  var POST_CONTACT_MIN_MS = WORDMARK_REVEAL_MS + WORDMARK_MIN_HOLD_MS; // 1000
  var FADE_OUT_MS = 350;
  var REDUCED_STILL_MIN_MS = 1000;
  var REDUCED_FADE_OUT_MS = 180;

  // Motion tuning (not part of the schedule contract).
  var DESCENT_MS = 1100; // fall to the 10-unit hover position
  var GAP_CLOSE_MS = 150; // smooth close of the hover gap before contact
  var HOVER_GAP = 10; // stage units above the monument
  var HOVER_DRIFT_UNITS = 4; // slow cord payout while waiting (never closer than 6)
  var RULE_DRAW_MS = 350;
  var IMPACT_TICKS_MS = 210;
  var SLACK_PEAK_MS = 120;
  var SLACK_PEAK_UNITS = 12;
  var SWAY_START_DEG = 2.0;
  var SWAY_HOVER_DEG = 0.4;
  var SWAY_PERIOD_MS = 1500;
  var SWAY_DECAY_MS = 720;
  var TRACK_WIDTH_PX = 124;

  // Stage geometry (viewBox 0 0 1200 1200).
  var PIVOT_X = 440;
  var PIVOT_Y = -640;
  var GROUND_Y = 715;
  var BOB_HEIGHT = 142;
  var RELEASE_EYE_Y = 40;
  var REST_EYE_Y = GROUND_Y - BOB_HEIGHT; // 573
  var TOP_DISTANCE = -PIVOT_Y; // 640
  var L_START = RELEASE_EYE_Y - PIVOT_Y; // 680
  var L_HOVER = REST_EYE_Y - HOVER_GAP - PIVOT_Y; // 1203
  var L_REST = REST_EYE_Y - PIVOT_Y; // 1213

  var ELEMENT_ID = 'plumb-intro';
  var LOCK_CLASS = 'plumb-boot-locked';
  var ROOT_ATTRIBUTE = 'data-landsurv-intro';

  // ---------------------------------------------------------------------------
  // Gate + pre-paint root state
  // ---------------------------------------------------------------------------

  function isSitemapPath() {
    var path = window.location && window.location.pathname;
    return path === '/sitemap' || path === '/sitemap.xml';
  }

  // The intro plays on every load. Only sitemap/XML paths turn it off.
  var gateMode = isSitemapPath() ? 'off' : 'play';
  var gatePlayed = gateMode === 'play';

  try {
    document.documentElement.setAttribute(ROOT_ATTRIBUTE, gateMode);
  } catch (e) { /* ignore */ }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  var state = {
    mode: gateMode,
    phase: gateMode === 'play' ? 'starting' : 'off',
    played: gatePlayed,
    reduced: false,
    t0: null,
    readyAt: null,
    contactAt: null,
    revealEnd: null,
    endOfHold: null,
    fadeEnd: null
  };

  var initialized = false;
  var released = false;
  var reduced = false;
  var rootEl = null;
  var bobEl = null;
  var cordEls = [];
  var ticksEl = null;
  var wordmarkEl = null;
  var ruleEl = null;
  var tickEl = null;
  var gradeEl = null;
  var gradeLength = 0;
  var strataEl = null;
  var hatchUpperEl = null;
  var hatchLowerEl = null;
  var detailsEl = null;

  var t0 = null;
  var readyAt = null;
  var contactAt = null;
  var revealEnd = null;
  var endOfHold = null;
  var fadeEnd = null;
  var contacted = false;
  var settledAfterContact = false;
  var gradeDone = false;
  var rafId = null;

  function now() {
    if (window.performance && typeof window.performance.now === 'function') {
      return window.performance.now();
    }
    return Date.now();
  }

  function clamp01(value) {
    return value < 0 ? 0 : (value > 1 ? 1 : value);
  }

  function easeInOutCubic(p) {
    return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  }

  function easeOutCubic(p) {
    return 1 - Math.pow(1 - p, 3);
  }

  function prefersReducedMotion() {
    try {
      if (document.documentElement.getAttribute('data-reduced-motion') === 'true') return true;
      if (typeof window.matchMedia === 'function') {
        return !!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }
    } catch (e) { /* treat as no preference */ }
    return false;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  // ---------------------------------------------------------------------------
  // App lock (inert + pointer/scroll fallback)
  // ---------------------------------------------------------------------------

  function lockApp() {
    var root = byId('root');
    if (root) {
      try { root.setAttribute('inert', ''); } catch (e) { /* ignore */ }
      root.setAttribute('aria-busy', 'true');
    }
    document.documentElement.classList.add(LOCK_CLASS);
  }

  function unlockApp() {
    var root = byId('root');
    if (root) {
      root.removeAttribute('inert');
      root.removeAttribute('aria-busy');
    }
    document.documentElement.classList.remove(LOCK_CLASS);
  }

  // ---------------------------------------------------------------------------
  // Drawing helpers
  // ---------------------------------------------------------------------------

  function fmt(n) {
    return n.toFixed(2);
  }

  // Single source of truth for the bob eye. The bob's SVG origin is the eye, and
  // the cord ends at this exact point, so the cord can never separate from the
  // bob at any sway angle.
  function bobGeometry(angleDeg, length) {
    var rad = (angleDeg * Math.PI) / 180;
    var sin = Math.sin(rad);
    var cos = Math.cos(rad);
    return {
      sin: sin,
      eyeX: PIVOT_X - length * sin,
      eyeY: PIVOT_Y + length * cos
    };
  }

  function applyBobAt(geo, angleDeg) {
    if (!bobEl) return;
    // Local (0,0) is the cord eye: translate there first, then rotate around it.
    bobEl.setAttribute(
      'transform',
      'translate(' + fmt(geo.eyeX) + ' ' + fmt(geo.eyeY) + ') rotate(' + angleDeg.toFixed(3) + ')'
    );
  }

  function setCordPath(d) {
    for (var i = 0; i < cordEls.length; i += 1) {
      cordEls[i].setAttribute('d', d);
    }
  }

  function cordTautPath(geo, wobble) {
    var topX = PIVOT_X - (TOP_DISTANCE + 14) * geo.sin;
    var topY = -14;
    var midX = (topX + geo.eyeX) / 2 + wobble;
    var midY = (topY + geo.eyeY) / 2;
    return 'M' + fmt(topX) + ' ' + fmt(topY) + ' Q' + fmt(midX) + ' ' + fmt(midY) + ' ' + fmt(geo.eyeX) + ' ' + fmt(geo.eyeY);
  }

  function cordSlackPath(slackUnits) {
    var restEye = bobGeometry(0, L_REST);
    if (slackUnits < 0.05) {
      return 'M' + PIVOT_X + ' -14 L' + fmt(restEye.eyeX) + ' ' + fmt(restEye.eyeY);
    }
    var c1x = PIVOT_X + slackUnits * 0.55;
    var c2x = PIVOT_X + slackUnits * 1.1;
    return (
      'M' + PIVOT_X + ' -6 C' + fmt(c1x) + ' 190 ' + fmt(c2x) + ' 430 ' +
      fmt(restEye.eyeX) + ' ' + fmt(restEye.eyeY)
    );
  }

  function setTickProgress(progress) {
    if (!tickEl) return;
    tickEl.style.transform = 'translate(' + (clamp01(progress) * TRACK_WIDTH_PX).toFixed(2) + 'px, -50%)';
  }

  function setWordmarkProgress(reveal, rule) {
    if (wordmarkEl) {
      var e = easeOutCubic(clamp01(reveal));
      var clip = 'inset(0 ' + ((1 - e) * 100).toFixed(2) + '% 0 0)';
      wordmarkEl.style.clipPath = clip;
      wordmarkEl.style.webkitClipPath = clip;
      wordmarkEl.style.opacity = String(Math.min(1, clamp01(reveal) * 2.4));
      wordmarkEl.style.transform = 'translate3d(0,' + ((1 - e) * 6).toFixed(2) + 'px,0)';
    }
    if (ruleEl) {
      ruleEl.style.transform = 'scaleX(' + easeOutCubic(clamp01(rule)).toFixed(4) + ')';
    }
  }

  function setWordmarkFinal() {
    if (wordmarkEl) {
      wordmarkEl.style.clipPath = 'inset(0 0% 0 0)';
      wordmarkEl.style.webkitClipPath = 'inset(0 0% 0 0)';
      wordmarkEl.style.opacity = '1';
      wordmarkEl.style.transform = 'translate3d(0,0,0)';
    }
    if (ruleEl) {
      ruleEl.style.transform = 'scaleX(1)';
    }
  }

  function setGroundProgress(elapsed) {
    if (strataEl) strataEl.style.opacity = String(clamp01((elapsed - 250) / 550));
    if (hatchUpperEl) hatchUpperEl.style.opacity = String(clamp01((elapsed - 400) / 550));
    if (hatchLowerEl) hatchLowerEl.style.opacity = String(clamp01((elapsed - 500) / 650));
    if (detailsEl) detailsEl.style.opacity = String(clamp01((elapsed - 650) / 500));
    if (gradeEl && gradeLength > 0 && !gradeDone) {
      var gp = clamp01(elapsed / 700);
      gradeEl.style.strokeDashoffset = String(gradeLength * (1 - gp));
      if (gp >= 1) gradeDone = true;
    }
  }

  function setGroundFinal() {
    if (strataEl) strataEl.style.opacity = '1';
    if (hatchUpperEl) hatchUpperEl.style.opacity = '1';
    if (hatchLowerEl) hatchLowerEl.style.opacity = '1';
    if (detailsEl) detailsEl.style.opacity = '1';
    if (gradeEl) {
      if (gradeLength > 0) {
        gradeEl.style.strokeDasharray = String(gradeLength);
        gradeEl.style.strokeDashoffset = '0';
      }
      gradeEl.style.opacity = '1';
    }
    gradeDone = true;
  }

  function setTicksIdle() {
    if (!ticksEl) return;
    ticksEl.style.opacity = '0';
    ticksEl.removeAttribute('transform');
  }

  function setTicksProgress(tau) {
    if (!ticksEl) return;
    if (tau >= IMPACT_TICKS_MS) {
      if (ticksEl.style.opacity !== '0') ticksEl.style.opacity = '0';
      return;
    }
    var scale = 0.72 + 0.28 * easeOutCubic(clamp01(tau / 180));
    ticksEl.setAttribute(
      'transform',
      'translate(' + PIVOT_X + ' ' + GROUND_Y + ') scale(' + scale.toFixed(3) + ') translate(' + (-PIVOT_X) + ' ' + (-GROUND_Y) + ')'
    );
    var opacity = tau < 40 ? tau / 40 : 1 - (tau - 40) / (IMPACT_TICKS_MS - 40);
    ticksEl.style.opacity = String(clamp01(opacity));
  }

  function renderFall(elapsed, currentTime) {
    var p = clamp01(elapsed / DESCENT_MS);
    var eased = easeInOutCubic(p);
    var gap;
    if (contactAt !== null && contactAt > t0 + DESCENT_MS) {
      // Readiness is known: close the last few units smoothly into contact.
      gap = HOVER_GAP * clamp01((contactAt - currentTime) / GAP_CLOSE_MS);
    } else if (p >= 1 && readyAt === null) {
      // Slow load: the cord keeps paying out very slowly, never touching.
      gap = HOVER_GAP - HOVER_DRIFT_UNITS * (1 - Math.exp(-(elapsed - DESCENT_MS) / 2800));
    } else {
      gap = HOVER_GAP;
    }
    var length = L_START + (L_HOVER - L_START) * eased + (HOVER_GAP - gap);

    var amplitude = Math.max(SWAY_HOVER_DEG, SWAY_START_DEG * Math.exp(-elapsed / SWAY_DECAY_MS));
    var angle = amplitude * Math.sin((2 * Math.PI * elapsed) / SWAY_PERIOD_MS);
    if (p >= 1 && readyAt === null) {
      // Hold a faint sway while hovering so the bob still reads as live.
      angle = Math.max(-1, Math.min(1, angle));
    }

    var geo = bobGeometry(angle, length);
    applyBobAt(geo, angle);
    setCordPath(cordTautPath(geo, Math.sin(elapsed / 190) * 1.1));
    setGroundProgress(elapsed);
    setTicksIdle();
    setWordmarkProgress(0, 0);
    setTickProgress(0.8 * easeInOutCubic(clamp01(elapsed / DESCENT_MS)));
  }

  function renderAfterContact(tau) {
    if (tau < 700 && !settledAfterContact) {
      // Cord slackens slightly for a beat, then settles upright on the point.
      var slack = SLACK_PEAK_UNITS * (tau / SLACK_PEAK_MS) * Math.exp(1 - tau / SLACK_PEAK_MS);
      setCordPath(cordSlackPath(slack));
      setTicksProgress(tau);
      setWordmarkProgress(tau / WORDMARK_REVEAL_MS, tau / RULE_DRAW_MS);
      setTickProgress(0.8 + 0.2 * easeOutCubic(clamp01(tau / (WORDMARK_REVEAL_MS + 150))));
      if (tau >= 700) {
        settledAfterContact = true;
        setCordPath(cordSlackPath(0));
        setTicksIdle();
        setWordmarkFinal();
        setTickProgress(1);
      }
    }
    if (tau >= 700) {
      setCordPath(cordSlackPath(0));
      if (ticksEl && ticksEl.style.opacity !== '0') setTicksIdle();
      if (!settledAfterContact) {
        settledAfterContact = true;
        setWordmarkFinal();
        setTickProgress(1);
      }
    }
  }

  function applyContact() {
    contacted = true;
    state.phase = 'contact';
    applyBobAt(bobGeometry(0, L_REST), 0);
    setCordPath(cordSlackPath(0));
    setGroundFinal();
    setTicksProgress(0);
  }

  function applyInitialFrame() {
    if (reduced) {
      applyBobAt(bobGeometry(0, L_REST), 0);
      setCordPath(cordSlackPath(0));
      setGroundFinal();
      setTicksIdle();
      setWordmarkFinal();
      setTickProgress(1);
      contacted = true;
      settledAfterContact = true;
      return;
    }
    renderFall(0, 0);
  }

  // ---------------------------------------------------------------------------
  // Schedule + lifecycle
  // ---------------------------------------------------------------------------

  function computeSchedule() {
    if (t0 === null) return;
    if (reduced) {
      // Hold the still for at least 1 s after first paint and until ready.
      if (readyAt !== null) {
        endOfHold = Math.max(t0 + REDUCED_STILL_MIN_MS, readyAt);
        fadeEnd = endOfHold + REDUCED_FADE_OUT_MS;
      }
      state.endOfHold = endOfHold;
      state.fadeEnd = fadeEnd;
      return;
    }
    if (readyAt === null) return;
    contactAt = Math.max(t0 + FALL_MIN_MS, readyAt + CONTACT_LAG_MS);
    revealEnd = contactAt + WORDMARK_REVEAL_MS;
    endOfHold = Math.max(t0 + TARGET_THROUGH_HOLD_MS, contactAt + POST_CONTACT_MIN_MS);
    fadeEnd = endOfHold + FADE_OUT_MS;
    state.contactAt = contactAt;
    state.revealEnd = revealEnd;
    state.endOfHold = endOfHold;
    state.fadeEnd = fadeEnd;
  }

  function cleanup() {
    if (rafId !== null) {
      try { window.cancelAnimationFrame(rafId); } catch (e) { /* ignore */ }
      rafId = null;
    }
    if (rootEl && rootEl.parentNode) {
      rootEl.parentNode.removeChild(rootEl);
    }
    rootEl = null; bobEl = null; cordEls = []; ticksEl = null; wordmarkEl = null;
    ruleEl = null; tickEl = null; gradeEl = null; strataEl = null;
    hatchUpperEl = null; hatchLowerEl = null; detailsEl = null;
    try { document.documentElement.removeAttribute(ROOT_ATTRIBUTE); } catch (e) { /* ignore */ }
    unlockApp();
  }

  function finish() {
    if (released) return;
    released = true;
    state.phase = 'done';
    cleanup();
  }

  function release() {
    if (released) return;
    released = true;
    state.phase = 'released';
    cleanup();
  }

  function scheduleFrame() {
    if (rafId !== null || released) return;
    rafId = window.requestAnimationFrame(tick);
  }

  function update(currentTime) {
    if (reduced) {
      if (readyAt !== null && endOfHold === null) computeSchedule();
      if (endOfHold !== null && currentTime >= fadeEnd) {
        finish();
        return;
      }
      if (endOfHold !== null && currentTime >= endOfHold) {
        state.phase = 'fade';
        var rp = clamp01((currentTime - endOfHold) / REDUCED_FADE_OUT_MS);
        rootEl.style.opacity = String(1 - easeOutCubic(rp));
      }
      return;
    }

    if (readyAt !== null && contactAt === null) computeSchedule();

    if (contactAt === null || currentTime < contactAt) {
      renderFall(currentTime - t0, currentTime);
      return;
    }

    if (!contacted) applyContact();
    var tau = currentTime - contactAt;
    renderAfterContact(tau);

    if (currentTime >= fadeEnd) {
      finish();
      return;
    }
    if (currentTime >= endOfHold) {
      state.phase = 'fade';
      var fp = clamp01((currentTime - endOfHold) / FADE_OUT_MS);
      rootEl.style.opacity = String(1 - easeOutCubic(fp));
    }
  }

  function tick() {
    rafId = null;
    if (released) return;
    var currentTime = now();
    if (t0 === null) {
      t0 = currentTime;
      state.t0 = t0;
      if (readyAt !== null) computeSchedule();
    }
    update(currentTime);
    if (!released) scheduleFrame();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  function ready() {
    if (released || readyAt !== null) return;
    readyAt = now();
    state.readyAt = readyAt;
    if (state.mode === 'off') return;
    if (t0 !== null) computeSchedule();
  }

  function fail() {
    if (released) return;
    release();
  }

  function getState() {
    return {
      mode: state.mode,
      phase: state.phase,
      played: state.played,
      reduced: state.reduced,
      t0: state.t0,
      readyAt: state.readyAt,
      contactAt: state.contactAt,
      revealEnd: state.revealEnd,
      endOfHold: state.endOfHold,
      fadeEnd: state.fadeEnd
    };
  }

  window.LandSurvBootIntro = {
    ready: ready,
    fail: fail,
    getState: getState
  };

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------

  function init() {
    if (initialized) return;
    initialized = true;
    state.mode = gateMode;

    if (gateMode === 'off') {
      state.phase = 'off';
      return;
    }

    rootEl = byId(ELEMENT_ID);
    if (!rootEl) {
      state.phase = 'done';
      return;
    }

    rootEl.style.opacity = '1';
    lockApp();

    reduced = prefersReducedMotion();
    state.reduced = reduced;
    state.phase = reduced ? 'still' : 'playing';

    bobEl = byId('plumb-bob');
    cordEls = [];
    var cord = byId('plumb-cord');
    var cordGhost = byId('plumb-cord-ghost');
    if (cord) cordEls.push(cord);
    if (cordGhost) cordEls.push(cordGhost);
    ticksEl = byId('plumb-ticks');
    wordmarkEl = byId('plumb-wordmark');
    ruleEl = byId('plumb-rule');
    tickEl = byId('plumb-tick');
    gradeEl = byId('plumb-grade');
    strataEl = byId('plumb-strata');
    hatchUpperEl = byId('plumb-hatch-upper');
    hatchLowerEl = byId('plumb-hatch-lower');
    detailsEl = byId('plumb-details');

    if (gradeEl && typeof gradeEl.getTotalLength === 'function') {
      try {
        gradeLength = gradeEl.getTotalLength() || 0;
      } catch (e) {
        gradeLength = 0;
      }
      if (gradeLength > 0) {
        gradeEl.style.strokeDasharray = String(gradeLength);
        gradeEl.style.strokeDashoffset = String(gradeLength);
      }
    }

    applyInitialFrame();
    scheduleFrame();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
