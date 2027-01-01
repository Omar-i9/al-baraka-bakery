/**
 * Al Baraka's ambient music identity.
 * Browsers may block audible autoplay. We attempt on entry, then retry from the
 * first trusted user interaction; the in-header control remains the explicit
 * mute / unmute override.
 */
export function initAmbientAudio() {
  const audio = document.querySelector('#al-baraka-ambience');
  const toggle = document.querySelector('#ambience-toggle');
  if (!audio || !toggle || toggle.dataset.ambienceInitialized === 'true') return;

  toggle.dataset.ambienceInitialized = 'true';
  audio.loop = true;
  audio.preload = 'none';
  audio.volume = 0;

  const STORAGE_KEY = 'al-baraka-ambience-enabled';
  const TARGET_VOLUME = 0.30;
  const STEP = 0.05;
  let enabled = readPreference();
  let fadeTimer = 0;
  let transitionTimer = 0;
  let interactionFallbackBound = false;
  let playRequestPending = false;
  let playbackActive = false;
  let playAttemptId = 0;
  let transitionToken = 0;

  function readPreference() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  }

  function savePreference(value) {
    try { localStorage.setItem(STORAGE_KEY, String(value)); } catch { /* Audio still works for this visit. */ }
  }

  function localizedLabel(playing) {
    const english = document.documentElement.lang === 'en';
    return playing
      ? (english ? 'Turn off Al Baraka music' : 'إيقاف موسيقى البركة')
      : (english ? 'Play Al Baraka music' : 'تشغيل موسيقى البركة');
  }

  function renderState(playing = playbackActive && !audio.ended) {
    toggle.classList.toggle('is-playing', playing);
    toggle.classList.toggle('is-muted', !playing);
    toggle.setAttribute('aria-pressed', String(playing));
    toggle.setAttribute('aria-label', localizedLabel(playing));
    toggle.title = localizedLabel(playing);
    toggle.dataset.state = playing ? 'playing' : 'paused';
  }

  function clearFade() {
    if (fadeTimer) window.clearInterval(fadeTimer);
    fadeTimer = 0;
  }

  function showBreadTransition() {
    const token = ++transitionToken;
    window.clearTimeout(transitionTimer);
    toggle.classList.add('is-transitioning');
    transitionTimer = window.setTimeout(() => {
      if (token === transitionToken) toggle.classList.remove('is-transitioning');
    }, 620);
  }

  function fadeIn() {
    clearFade();
    audio.volume = 0;
    fadeTimer = window.setInterval(() => {
      const next = Math.min(TARGET_VOLUME, audio.volume + STEP);
      audio.volume = Number(next.toFixed(2));
      if (next >= TARGET_VOLUME) clearFade();
    }, 1000);
  }

  function fadeOutAndPause() {
    clearFade();
    if (audio.paused) {
      audio.volume = 0;
      renderState(false);
      return;
    }
    const startingVolume = audio.volume;
    const steps = 6;
    let step = 0;
    fadeTimer = window.setInterval(() => {
      step += 1;
      audio.volume = Math.max(0, Number((startingVolume * (1 - step / steps)).toFixed(3)));
      if (step >= steps) {
        clearFade();
        audio.pause();
        audio.volume = 0;
        renderState(false);
      }
    }, 35);
  }

  function removeInteractionFallback() {
    if (!interactionFallbackBound) return;
    interactionFallbackBound = false;
    window.removeEventListener('pointerdown', onFirstInteraction, true);
    window.removeEventListener('touchstart', onFirstInteraction, true);
    window.removeEventListener('keydown', onFirstInteraction, true);
    window.removeEventListener('wheel', onFirstInteraction, true);
    window.removeEventListener('scroll', onFirstInteraction, true);
  }

  function onFirstInteraction(event) {
    if (!enabled) return;
    if (event.target instanceof Element && event.target.closest('#ambience-toggle')) return;
    attemptPlayback({ fromGesture: true });
  }

  function addInteractionFallback() {
    if (interactionFallbackBound || !enabled) return;
    interactionFallbackBound = true;
    window.addEventListener('pointerdown', onFirstInteraction, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstInteraction, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstInteraction, true);
    window.addEventListener('wheel', onFirstInteraction, { capture: true, passive: true });
    // A scroll event is a best-effort retry; it is not a guaranteed browser user-activation signal.
    window.addEventListener('scroll', onFirstInteraction, { capture: true, passive: true });
  }

  function attemptPlayback({ fromGesture = false, force = false } = {}) {
    if (!enabled || playbackActive || (!audio.paused && !audio.ended) || (playRequestPending && !force)) return;
    const attemptId = ++playAttemptId;
    playRequestPending = true;
    audio.volume = 0;
    let request;
    try {
      // Calling play() synchronously in the trusted event path preserves user activation.
      request = audio.play();
    } catch (error) {
      if (attemptId === playAttemptId) {
        playRequestPending = false;
        if (!fromGesture || error?.name === 'NotAllowedError') addInteractionFallback();
      }
      return;
    }

    Promise.resolve(request).then(() => {
      if (attemptId !== playAttemptId) {
        if (!enabled || (!playbackActive && !playRequestPending)) {
          audio.pause();
          audio.volume = 0;
        }
        return;
      }
      playRequestPending = false;
      if (!enabled) {
        audio.pause();
        audio.volume = 0;
        renderState(false);
        return;
      }
      removeInteractionFallback();
      playbackActive = true;
      showBreadTransition();
      renderState(true);
      fadeIn();
    }).catch(error => {
      if (attemptId !== playAttemptId) return;
      playRequestPending = false;
      playbackActive = false;
      renderState(false);
      if (enabled) addInteractionFallback();
      if (error?.name !== 'NotAllowedError' && error?.name !== 'AbortError') {
        console.warn('Al Baraka ambience could not start:', error);
      }
    });
  }

  toggle.addEventListener('click', () => {
    if (enabled && playbackActive) {
      enabled = false;
      savePreference(false);
      playAttemptId += 1;
      playRequestPending = false;
      showBreadTransition();
      removeInteractionFallback();
      fadeOutAndPause();
      return;
    }
    enabled = true;
    savePreference(true);
    showBreadTransition();
    // Force a fresh play() call in this trusted click path, even if an
    // earlier autoplay attempt has not settled yet.
    attemptPlayback({ fromGesture: true, force: true });
  });

  audio.addEventListener('playing', () => {
    if (!enabled) {
      audio.pause();
      audio.volume = 0;
      playbackActive = false;
      renderState(false);
      return;
    }
    playbackActive = true;
    renderState(true);
  });
  audio.addEventListener('pause', () => {
    playbackActive = false;
    if (audio.volume === 0 || !enabled) renderState(false);
  });
  audio.addEventListener('ended', () => {
    playbackActive = false;
    if (enabled) attemptPlayback();
    else renderState(false);
  });

  const languageObserver = new MutationObserver(() => renderState(!audio.paused && !audio.ended));
  languageObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      playAttemptId += 1;
      playRequestPending = false;
      clearFade();
      audio.volume = 0;
      audio.pause();
      playbackActive = false;
      renderState(false);
    } else if (enabled) {
      attemptPlayback();
    }
  });

  renderState(false);
  if (enabled) {
    attemptPlayback();
    addInteractionFallback();
  }
}
