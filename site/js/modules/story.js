/**
 * Al Baraka introduction video and reveal effects.
 * Playback is started directly from a user click on the central control or frame.
 */
export function initIntroVideo() {
  const hero = document.querySelector('[data-intro-hero]');
  if (!hero || hero.dataset.introVideoInitialized === 'true') return;

  const frame = hero.querySelector('[data-video-frame]');
  const video = hero.querySelector('#al-baraka-intro-video');
  const playButton = hero.querySelector('[data-video-play-toggle]');
  const playLabel = playButton?.querySelector('[data-video-toggle-label]');
  const visiblePlayLabel = playButton?.querySelector('[data-video-visible-label]');
  if (!frame || !video || !playButton) return;

  hero.dataset.introVideoInitialized = 'true';
  video.pause();
  video.muted = true;
  video.defaultMuted = true;
  video.volume = 0;
  video.playsInline = true;
  video.controls = false;
  video.removeAttribute('controls');
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback');
  video.setAttribute('disablepictureinpicture', '');
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  video.preload = 'metadata';

  const currentLanguage = () => document.documentElement.lang === 'en' ? 'en' : 'ar';

  function updatePlaybackControl() {
    const playing = !video.paused && !video.ended;
    const lang = currentLanguage();
    const playText = playLabel?.dataset[lang === 'en' ? 'playEn' : 'playAr'] || (lang === 'en' ? 'Play video' : 'تشغيل الفيديو');
    const pauseText = playLabel?.dataset[lang === 'en' ? 'pauseEn' : 'pauseAr'] || (lang === 'en' ? 'Pause video' : 'إيقاف الفيديو');
    const visibleText = visiblePlayLabel?.dataset[lang === 'en' ? 'playEn' : 'playAr'] || (lang === 'en' ? 'Watch video' : 'شاهد الفيديو');
    if (visiblePlayLabel) visiblePlayLabel.textContent = visibleText;
    playButton.setAttribute('aria-pressed', String(playing));
    playButton.setAttribute('aria-label', playing ? pauseText : playText);
    if (playLabel) playLabel.textContent = playing ? pauseText : playText;
    hero.classList.toggle('is-video-playing', playing);
  }

  function reportPlaybackFailure(error) {
    // pause() during a pending play() is a user action, not a failure.
    if (error?.name === 'AbortError') { updatePlaybackControl(); return; }
    hero.classList.remove('has-video-frame', 'is-video-playing');
    hero.classList.add('is-video-play-failed');
    updatePlaybackControl();
    console.warn('Intro video playback could not start:', error);
  }

  function togglePlayback(event) {
    event.preventDefault();

    if (!video.paused && !video.ended) {
      video.pause();
      updatePlaybackControl();
      return;
    }

    if (video.ended) {
      try { video.currentTime = 0; } catch { /* The browser will seek when metadata is ready. */ }
    }

    // Reveal the video immediately and call play() synchronously inside the trusted click.
    // This preserves the browser's user-activation permission on mobile Safari and Chrome.
    video.muted = true;
    video.defaultMuted = true;
    video.volume = 0;
    video.controls = false;
    video.removeAttribute('controls');
    hero.classList.add('has-video-frame');
    hero.classList.remove('is-video-play-failed', 'is-video-failed');

    let playRequest;
    try {
      playRequest = video.play();
      updatePlaybackControl(); // Hide the button as soon as it is pressed.
    } catch (error) {
      reportPlaybackFailure(error);
      return;
    }

    Promise.resolve(playRequest).then(() => {
      hero.classList.add('has-video-frame');
      hero.classList.remove('is-video-play-failed', 'is-video-failed');
      updatePlaybackControl();
    }).catch(reportPlaybackFailure);
  }

  // Bind directly to the center button. The frame itself is also clickable, but its
  // listener ignores button-originated events to prevent accidental double toggles.
  playButton.addEventListener('click', event => {
    event.stopPropagation();
    togglePlayback(event);
  });
  frame.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('[data-video-play-toggle]')) return;
    togglePlayback(event);
  });
  frame.setAttribute('role', 'group');
  frame.setAttribute('aria-label', currentLanguage() === 'en' ? 'Al Baraka introduction video' : 'فيديو مقدمة مخبز البركة');

  video.addEventListener('loadedmetadata', () => hero.classList.add('is-video-ready'));
  video.addEventListener('canplay', () => hero.classList.add('is-video-ready'));
  video.addEventListener('playing', () => {
    hero.classList.add('has-video-frame', 'is-video-playing');
    hero.classList.remove('is-video-play-failed', 'is-video-failed');
    updatePlaybackControl();
  });
  video.addEventListener('pause', updatePlaybackControl);
  video.addEventListener('ended', updatePlaybackControl);
  video.addEventListener('error', () => {
    hero.classList.remove('has-video-frame', 'is-video-playing');
    hero.classList.add('is-video-failed');
    updatePlaybackControl();
  });

  if ('MutationObserver' in window) {
    const languageObserver = new MutationObserver(updatePlaybackControl);
    languageObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
  updatePlaybackControl();
}

export function initReveal() {
  const targets = [...document.querySelectorAll('.reveal')];
  if (!('IntersectionObserver' in window)) { targets.forEach(el => el.classList.add('is-in')); return; }
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: .12, rootMargin: '0px 0px -45px 0px' });
  targets.forEach(el => observer.observe(el));
}
