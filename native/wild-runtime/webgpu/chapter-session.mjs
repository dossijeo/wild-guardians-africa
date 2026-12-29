// The worker owns chapter eligibility, hiring and victory. Only one presentation
// may consume a due act. Resize and re-publication never start a second player.
export function chapterSession({play, send, hold, release, fail, english, sound}) {
  const life = new AbortController();
  const {signal} = life;
  let active = false;
  function observe(state) {
    const act = state.music?.act;
    if (active || signal.aborted || !Number.isInteger(act) || act < 1 || act > 10) return;
    if (!state.hiring && state.result !== 'victory' && !state.pauses?.includes('hiring')) return;
    active = true;
    hold();
    void present(act).catch(error => {
      if (!signal.aborted) fail(error);
    });
  }
  async function present(act) {
    let started = false;
    const result = await play({act, language: english ? 'en' : 'es', sound, signal,
      async onReady() {
        signal.throwIfAborted();
        if (started) throw Error('Duplicate chapter start');
        started = true;
        const state = await send({action:'cinematicStart', act});
        signal.throwIfAborted();
        if (state.note || !state.pauses?.includes('campaign-cinematic'))
          throw Error('Chapter start rejected');
      }
    });
    signal.throwIfAborted();
    if (!started || (result !== 'ended' && result !== 'skipped')) throw Error('Incomplete chapter');
    const next = await send({action:'cinematicFinish', act});
    signal.throwIfAborted();
    if (next.note || next.pauses?.includes('campaign-cinematic') || next.music?.act === act)
      throw Error('Chapter finish rejected');
    active = false;
    release(next);
  }
  return {observe, close() { life.abort(); }};
}
