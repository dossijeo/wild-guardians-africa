// Loaded only by the two desktop QA modes. Drive the same keyboard path as a player.
window.desktopMenuQa = async function () {
  const wait = async (label, condition) => {
    const end = performance.now() + 60000;
    while (!condition()) {
      if (performance.now() > end) throw Error('Menu timeout ' + label);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  const root = () => document.querySelector('#wild-ui[data-screen="home"],#native-menu');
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
      if (menu.id==='native-menu') {
        const send = data => dispatchEvent(new MessageEvent('message', {origin:location.origin,source:menu.contentWindow,data:{type:'wild-guardians:menu',...data}}));
        send({action:'settings-change',settings:{quality:'muy_baja',sfx:0,music:0}});
        send(fixture ? {action:'load-slot',slotId:fixture.slotId} : {action:'start',biome:'gran-canon',culture:'mapungubwe'});
        return;
      }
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
      if (menu.id==='native-menu') {
        const doc=menu.contentDocument;
        await wait('menu loading',()=>doc.querySelector('#loading')?.style.display==='none'&&doc.querySelector('#hot-exit'));
        doc.querySelector('#hot-exit').click();
        await wait('exit action',()=>doc.querySelector('#exit-action')&&!doc.querySelector('#panelstage').inert);
        return ()=>doc.querySelector('#exit-action').click();
      }
      await focus('home','exit');
      return ()=>key('Enter');
    }
  };
};
