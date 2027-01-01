// Start on the selector's actual input event, before fetching the site.
// Release the decoder on skip or end. Keep only the curtain until the first sky frame.
// A slow or stalled movie gets the connection back before another low-priority file starts.
export function canPreload(video, active) {
  if (video.paused || video.seeking || video.ended || video.readyState < 3) return false;
  const {buffered, currentTime, duration} = video;
  for (let i = 0; i < buffered.length; ++i) {
    if (buffered.start(i) > currentTime || buffered.end(i) <= currentTime) continue;
    const end = buffered.end(i);
    return end >= duration - .1 || end - currentTime >= (active ? 4 : 8);
  }
  return false;
}

export function opening({english, sound, signal, waiting, preload}) {
  const section = document.createElement('div'), video = document.createElement('video');
  const controller = new AbortController(), options = {signal: controller.signal};
  const skip = document.createElement('button'), start = document.createElement('button');
  section.className = 'opening';
  video.playsInline = true;
  video.muted = !sound;
  video.disablePictureInPicture = true;
  video.src = new URL('./intro.mp4', import.meta.url).href;
  skip.id = 'skip';
  skip.textContent = english ? 'Skip' : 'Saltar';
  start.textContent = english ? 'Play' : 'Reproducir';
  start.hidden = true;
  section.append(video, start, skip);
  document.body.append(section);
  let resolve;
  const finished = new Promise(done => {
    resolve = done;
  });
  function release() {
    if (controller.signal.aborted) return;
    controller.abort();
    video.pause();
    video.removeAttribute('src');
    video.load();
    section.replaceChildren();
    resolve();
  }
  function finish() {
    release();
    waiting();
  }
  function close() {
    signal.removeEventListener('abort', close);
    release();
    section.remove();
  }
  function failed(error) {
    if (controller.signal.aborted) return;
    if (error?.name === 'NotAllowedError') {
      start.hidden = false;
      start.focus();
      return;
    }
    console.warn('Opening unavailable', error);
    finish();
  }
  function play() {
    start.hidden = true;
    video.play().catch(failed);
  }
  signal.addEventListener('abort', close, {once: true});
  video.addEventListener('ended', finish, options);
  video.addEventListener('error', () => failed(video.error), options);
  skip.addEventListener('click', finish, options);
  start.addEventListener('click', play, options);
  window.addEventListener('keydown', e => {
    // The confirmation key may still be bubbling from the campaign selector.
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' || (start.hidden && (e.key === 'Enter' || e.key === ' '))) {
      e.preventDefault();
      if (!e.repeat) finish();
    }
  }, options);
  if (preload) {
    let active = false;
    const update = event => {
      active = !document.hidden && event.type !== 'waiting' && canPreload(video, active);
      if (active) preload.start();
      else preload.pause();
    };
    for (const type of ['timeupdate', 'progress', 'playing', 'waiting', 'pause', 'seeking'])
      video.addEventListener(type, update, options);
    document.addEventListener('visibilitychange', update, options);
  }
  play();
  // Do not move focus to a button on keydown: the initiating keyup must not skip the movie.
  return {
    finished,
    close,
    fade(opacity) {
      if (!section.isConnected) return;
      if (opacity <= 0)
        close();
      else
        section.style.opacity = String(opacity);
    }
  };
}
