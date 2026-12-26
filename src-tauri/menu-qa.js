// Loaded only by the two desktop QA modes. Drive the same keyboard path as a player.
window.desktopMenuQa = async function () {
  const wait = async (label, condition) => {
    const end = performance.now() + 60000;
    while (!condition()) {
      if (performance.now() > end) throw Error('Menu timeout ' + label);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  const root = () => document.querySelector('#wild-ui[data-screen="home"]');
  await wait('home', root);
  const menu = root();
  const key = name => menu.dispatchEvent(new KeyboardEvent('keydown', {key:name, bubbles:true, cancelable:true}));
  const focus = async (screen, id) => {
    await wait(screen, () => menu.dataset.screen === screen && (screen !== 'continue' || menu.dataset.focus.startsWith('load-')));
    if (menu.dataset.focus === id) return;
    key('Home');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let i=0; i<12 && menu.dataset.focus !== id; i++) {
      const previous = menu.dataset.focus;
      key('Tab');
      await wait(id, () => menu.dataset.focus !== previous);
    }
    if (menu.dataset.focus !== id) throw Error('Missing menu item ' + id);
  };
  const select = async (screen,id) => { await focus(screen,id); key('Enter'); };
  return {
    menu,
    async start(fixture) {
      await select('home','options');
      for (const id of ['sfx','music']) {
        await focus('options', id);
        for (let i=0; i<20; i++) key('ArrowLeft');
      }
      await focus('options','quality');
      for(let i=0; i<4 && JSON.parse(localStorage.getItem('wild-guardians:settings')).quality!=='muy_baja'; i++) key('Enter');
      key('Escape');
      if(fixture) {
        await select('home','continue');
        await select('continue','load-'+fixture.slotId);
      } else {
        await select('home','new');
        await select('biome','gran-canon');
        await select('culture','mapungubwe');
      }
    },
    async prepareExit() {
      await focus('home','exit');
      return ()=>key('Enter');
    }
  };
};

// QA adapter for the real Wild HUD keyboard path, including hidden windows.
window.desktopHudQa = function () {
  const canvas = () => document.querySelector('#wild-hud');
  const wait = async (label, condition) => {
    const deadline = performance.now() + 20000;
    while (!condition()) {
      if (performance.now() > deadline) throw Error('HUD timeout: ' + label);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  const key = name => window.dispatchEvent(new KeyboardEvent('keydown', {key:name, bubbles:true, cancelable:true}));
  const controls = () => {
    const entries = JSON.parse(canvas()?.dataset.controls ?? 'null');
    if (!Array.isArray(entries)) throw Error('HUD controls dataset missing');
    return entries;
  };
  const screen = () => canvas()?.dataset.screen;
  const focus = () => canvas()?.dataset.focus;
  const saved = () => {
    const value = canvas()?.dataset.saved;
    if (!/^\d+$/.test(value ?? '') || !Number.isSafeInteger(Number(value))) throw Error('HUD saved counter missing or invalid');
    return Number(value);
  };
  const activate = async (expected, id) => {
    await wait('screen ' + expected, () => screen() === expected);
    if (!controls().some(item => item[0] === id)) throw Error('HUD control unavailable: ' + id);
    if (focus() !== id) {
      const previous = focus(); key('Home');
      await wait('Home focus', () => focus() !== previous || focus() === controls()[0]?.[0]);
      for (let i=0; i<controls().length && focus() !== id; i++) {
        const before = focus(); key('Tab');
        await wait('Tab focus for ' + id, () => focus() !== before);
      }
    }
    if (focus() !== id) throw Error('HUD focus unavailable: ' + id);
    key('Enter');
  };
  return {
    saved, activate,
    async pause() {
      await wait('game or pause', () => screen() === 'game' || screen() === 'pause');
      if (screen() === 'game') { key('p'); await wait('pause', () => screen() === 'pause'); }
    },
    async resume() { await activate('pause','resume'); await wait('game', () => screen() === 'game'); },
    async waitSavedAfter(previous) { await wait('new save confirmation', () => saved() > previous); return saved(); }
  };
};
