// Presentation only: never mutates state or sends simulation commands.
export function tutorialVoice(options = {}) {
  const fetcher = options.fetch ?? globalThis.fetch?.bind(globalThis);
  const makeContext =
      options.createContext ?? (() => new (globalThis.AudioContext ?? globalThis.webkitAudioContext)());
  const warn = options.warn ?? (message => console.warn(message));
  const indexURL = new URL('./tutorial/index.json', import.meta.url);
  let context = null, enabled = false, closed = false, generation = 0;
  let current = null, handled = null, pending = Promise.resolve(), controller = null, active = null,
      index = null;
  function warning(error) {
    try {
      warn('Tutorial voice unavailable: ' + String(error?.message ?? error));
    } catch {
    }
  }
  function stop() {
    ++generation;
    if (controller) controller.abort();
    controller = null;
    if (active) {
      const source = active.source;
      active = null;
      try {
        source.stop();
      } catch {
      }
      try {
        source.disconnect();
      } catch {
      }
    }
  }
  function recordFor(message, en) {
    if (!message || message.narrate === false || typeof message.id !== 'string' || typeof message.text !== 'string' ||
        (message.variant != null && typeof message.variant !== 'string'))
      return null;
    const variant = message.variant || 'default', language = en ? 'en' : 'es';
    return {
      id: message.id,
      variant,
      language,
      text: message.text,
      key: JSON.stringify([message.id, variant, language, message.text])
    };
  }
  async function response(url, signal) {
    const r = await fetcher(url, {signal});
    if (!r?.ok) throw Error('HTTP ' + (r?.status ?? 'failure'));
    return r;
  }
  function launch() {
    if (closed || !enabled || !context || !current || current.key === handled) return;
    const wanted = current;
    handled = wanted.key;
    const token = ++generation, abort = new AbortController();
    controller = abort;
    const valid = () =>
        !closed && enabled && generation === token && current?.key === wanted.key && !abort.signal.aborted;
    pending = (async () => {
      try {
        if (!fetcher) throw Error('fetch unavailable');
        if (!index) {
          const parsed = await (await response(indexURL, abort.signal)).json();
          if (!valid()) return;
          if (parsed?.version !== 1 || !Array.isArray(parsed.records)) throw Error('invalid index');
          index = parsed;
        }
        const found = index.records.filter(
            r => r?.id === wanted.id && r.variant === wanted.variant && r.language === wanted.language &&
                r.text === wanted.text);
        if (found.length !== 1) throw Error('voice record missing or ambiguous');
        const item = found[0];
        if (typeof item.voiceId !== 'string' || !item.voiceId || typeof item.path !== 'string' ||
            !/^[a-zA-Z0-9._-]+\.opus$/.test(item.path))
          throw Error('invalid voice record');
        const bytes = await (await response(new URL(item.path, indexURL), abort.signal)).arrayBuffer();
        if (!valid()) return;
        const buffer = await context.decodeAudioData(bytes);
        if (valid() && options.beforeStart) await options.beforeStart(abort.signal);
        if (!valid()) return;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(options.destination?.() ?? context.destination);
        const startedAt = context.currentTime;
        active = {source, startedAt, voiceId: item.voiceId, language: wanted.language, token};
        source.onended = () => {
          const natural = active?.source === source && generation === token && !closed;
          if (natural) active = null;
          try {
            source.disconnect();
          } catch {
          }
          if (natural) options.onEnded?.(wanted.id, wanted.variant, wanted.text);
        };
        try {
          source.start();
        } catch (e) {
          active = null;
          try {
            source.disconnect();
          } catch {
          }
          throw e;
        }
      } catch (error) {
        if (valid()) warning(error);
      } finally {
        if (controller === abort) controller = null;
      }
    })();
  }
  return {
    async enable() {
      if (closed) return false;
      try {
        context ??= makeContext();
        await context.resume();
        if (closed) return false;
        if (context.state && context.state !== 'running') throw Error('audio context not running');
        enabled = true;
        options.onEnabled?.(context);
        launch();
        return true;
      } catch (error) {
        warning(error);
        return false;
      }
    },
    publish(state, en = false) {
      if (closed) return;
      const message = state?.hiring ? state?.tutorial?.hiringNarration : state?.tutorial?.presentation;
      const next = recordFor(message, en === true);
      if (next?.key === current?.key) return;
      stop();
      current = next;
      handled = null;
      launch();
    },
    interrupt() {
      if (closed) return;
      stop();
      if (current) handled = current.key;
    },
    observe() {
      if (!active || !context || context.state !== 'running') return null;
      return {
        voiceId: active.voiceId,
        language: active.language,
        seconds: Math.max(0, context.currentTime - active.startedAt)
      };
    },
    async settle() {
      for (;;) {
        const job = pending;
        await job;
        if (job === pending) return;
      }
    },
    async close() {
      if (closed) return;
      closed = true;
      enabled = false;
      stop();
      current = null;
      if (context) {
        try {
          await context.close();
        } catch (error) {
          warning(error);
        }
      }
    }
  };
}
