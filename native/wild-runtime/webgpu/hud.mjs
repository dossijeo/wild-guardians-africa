import {uploadProps} from './prop-stream.mjs';
import {placementStream} from './placement-stream.mjs';
import {guideAudio} from './guide-audio.mjs';
import {actorStream} from './actor-stream.mjs';
// The presenter accepts confirmed state. It owns no simulation clock.
export async function createHud(module, bgra, url = new URL('./hud.wgu', import.meta.url)) {
  const request = await fetch(url);
  if (!request.ok) throw Error('HUD atlas HTTP ' + request.status);
  const bytes = new Uint8Array(await request.arrayBuffer());
  const ptr = module._wildReserve(bytes.length);
  if (!ptr) throw Error('Invalid HUD atlas size or duplicate session');
  module.HEAPU8.set(bytes, ptr);
  if (!module._wildOpen(bgra)) throw Error('HUD initialization failed');
  let closed = false, pending = 0, submitted = 0, noticeTimer, fieldDraw;
  let primed;
  let day, time, money, width, height, english, cancelReveal;
  let fx = -.47, fy = .20, fz = -.86;
  let loading = false, skyReady = false, terrainRequested = false, terrainIndex = -1, propsRequested = false;
  let replacing = false, placement = placementStream(module, refresh);
  // Only one query can be outstanding. Keep the latest pointer position,
  // never accumulate stale moves behind a campaign tick.
  let wallSource, nextWall, wallBusy = false;
  async function checkWall() {
    if (wallBusy || !wallSource) return;
    wallBusy = true;
    try {
      while (nextWall && !closed) {
        const probe = nextWall;
        nextWall = null;
        const edge = await wallSource(probe);
        if (!closed && module._wildWallReply(probe.revision, edge)) refresh();
      }
    } finally { wallBusy = false; }
  }
  let cameraSource, centersCamera, mapsCamera, cameraBusy = false, advancing = false, failedWindow;
  let waterLoad, wetWindow;
  function waterImages() {
    if (mapsCamera) return mapsCamera;
    if (waterLoad) return waterLoad;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    waterLoad = fetchWater(controller.signal).finally(() => {
      clearTimeout(timer);
      waterLoad = undefined;
    });
    return waterLoad;
  }
  async function fetchWater(signal) {
    const maps = [];
    for (const [name, bytes] of [
             ['water-slope', 262144], ['environment-day', 131072], ['environment-night', 131072]]) {
      const response = await fetch(new URL('./' + name + '.rgba', import.meta.url), {signal});
      if (!response.ok) throw Error('Water HTTP ' + response.status);
      const pixels = await response.arrayBuffer();
      if (pixels.byteLength !== bytes) throw Error('Invalid ' + name);
      maps.push(new Uint8Array(pixels));
    }
    return mapsCamera = maps;
  }
  function cameraTarget() {
    if (!cameraSource || closed || replacing || !centersCamera) return;
    const p = module._wildCameraRequest?.();
    if (p) return Array.from(new Int32Array(module.HEAPU8.buffer, p, 3));
  }
  async function wakeAfterWater(load) {
    try {
      await load;
    } catch (error) {
      if (wetWindow?.load !== load) return;
      if (wetWindow.key === cameraTarget()?.join()) {
        failedWindow = wetWindow.key;
        console.warn('Current landscape retained', error);
      }
      wetWindow = undefined;
    }
    refresh();
  }
  async function requestWindow([x,z,serial], key, cached) {
    cameraBusy = true;
    try {
      const result = cached ?? await cameraSource(x, z);
      if (cameraTarget()?.join() !== key) return;
      if (!result) throw Error('No camera terrain');
      const {tiles, masks, props, waterData} = result;
      if (!(tiles instanceof Float32Array) || tiles.length !== 25*9606 ||
          !(masks instanceof Uint8Array) || masks.length !== 25*35*35*4 ||
          !(props instanceof Float32Array) || props.length%7 || props.length > 65536*7 ||
          !(waterData instanceof Float32Array) || waterData.length > 4*1024*1024)
        throw Error('Invalid visual terrain');
      // Only the latest wet visit waits for maps. Release the worker slot
      // now so dry terrain can still be visited while HTTP is pending.
      if (waterData.length && !mapsCamera) {
        const loading = waterLoad;
        wetWindow = {key, result, load: waterImages()};
        if (!loading) void wakeAfterWater(wetWindow.load);
        return;
      }
      const maps = waterData.length ? mapsCamera : [];
      const parts = [tiles, masks, centersCamera, ...maps, waterData, props];
      let offset = module._wildReserve(parts.reduce((n, p) => n + p.byteLength, 0));
      if (!offset) throw Error('Camera staging unavailable');
      for (const part of parts) {
        module.HEAPU8.set(new Uint8Array(part.buffer, part.byteOffset, part.byteLength), offset);
        offset += part.byteLength;
      }
      const resultCode = module._wildCameraStage(x,z,serial,centersCamera.length/2,waterData.length,props.length/7);
      if (resultCode < 0) throw Error('Camera staging failed');
      advancing = resultCode === 1;
    } catch (error) {
      failedWindow = key;
      console.warn('Current landscape retained', error);
    } finally {
      cameraBusy = false;
      refresh();
    }
  }
  function followCamera() {
    if (advancing) {
      const status = module._wildCameraStep();
      advancing = status === 1;
      if (status < 0) {
        failedWindow = cameraTarget()?.join();
        console.warn('Camera build failed, current landscape retained');
      }
      refresh();
      return;
    }
    if (cameraBusy) return;
    const target = cameraTarget();
    const key = target?.join();
    if (wetWindow && wetWindow.key !== key) wetWindow = undefined;
    if (!target) { failedWindow = undefined; return; }
    if (wetWindow && !mapsCamera) return;
    const cached = wetWindow?.result;
    wetWindow = undefined;
    if (key !== failedWindow) requestWindow(target, key, cached);
  }
  const actors = actorStream(module, refresh);
  const guide = guideAudio(module,refresh);
  function refresh() {
    if (!closed && !replacing && width && !pending) pending = requestAnimationFrame(paint);
  }
  function density(w, h) {
    return Math.min(w / (globalThis.innerWidth || w),
                    h / (globalThis.innerHeight || h));
  }
  function paint() {
    pending = 0;
    if (replacing) return;
    placement.present();
    actors.present();
    if (!module._wildDraw(width, height, day, time, money, english, fx, fy, fz, guide.tick(), density(width, height)))
      throw Error('HUD draw failed');
    ++submitted;
    followCamera();
    // Match ActionHud::draw. A smaller canvas only renders the header.
    if (fieldDraw && width >= 320 && height >= 240) {
      const notify = fieldDraw;
      fieldDraw = undefined;
      notify();
    }
    // Finish presentation motion even when the campaign clock is paused.
    if (module._wildGuideVisible() || module._wildRaidMoving() || module._wildFeedbackMoving?.()) refresh();
  }
  return {
    wallSource(provider) { wallSource = provider; },
    cameraSource(provider) { cameraSource = provider; },
    cameraStats() {
      const p = !closed && module._wildCameraStats?.();
      if (!p) return;
      const [x,z,arrived,returned,tiles,batches,activeBytes,peakBytes,draft] =
          new Float64Array(module.HEAPU8.buffer,p,9);
      return {x,z,arrived,returned,tiles,batches,activeBytes,peakBytes,draft,waiting:cameraBusy || !!wetWindow};
    },
    // Freeze the world in this input turn before issuing the save command.
    // The WebGPU pass calls back between the scene and HUD submissions.
    capture(canvas) {
      if (closed || replacing || !width || !height || !module._wildCapture) return;
      let photo;
      module.wildPhoto = (x, y, w, h, tw, th) => {
        photo = new Promise(resolve => {
          const image = canvas.ownerDocument.createElement('canvas');
          image.width = tw;
          image.height = th;
          image.getContext('2d', {alpha: false}).drawImage(canvas, x, y, w, h, 0, 0, tw, th);
          image.toBlob(resolve, 'image/png');
        }).catch(() => null);
      };
      module._wildCapture(1);
      try {
        if (pending) cancelAnimationFrame(pending);
        paint();
        return photo;
      } finally {
        module._wildCapture(0);
        delete module.wildPhoto;
      }
    },
    // The test may start or rotate the view before the panoramas arrive.
    // Upload once and request a repaint without requesting a campaign tick.
    async loadSky() {
      if (closed || loading) throw Error('Sky already requested or HUD closed');
      loading = true;
      const size = 2048 * 1024 * 4;
      const base = module._wildReserve(2 * size);
      if (!base) throw Error('Cannot reserve panorama staging');
      const names = ['sky-day.rgba', 'sky-night.rgba'];
      for (let i = 0; i < names.length; ++i) {
        const response = await fetch(new URL(names[i], import.meta.url));
        if (!response.ok) throw Error('Sky HTTP ' + response.status);
        const data = await response.arrayBuffer();
        if (closed) return false;
        if (data.byteLength !== size) throw Error('Invalid panorama size');
        module.HEAPU8.set(new Uint8Array(data), base + i * size);
      }
      if (!module._wildSky()) throw Error('Sky initialization failed');
      skyReady = true;
      refresh();
      return true;
    },
    async replaceLandscape(ground, view) {
      if (closed || replacing || terrainIndex !== ground.biome || !propsRequested)
        throw Error('Invalid settlement refresh');
      // Don't draw a mixture of two landscapes. An outstanding placement page
      // must finish before reusing its staging buffer for the new surface.
      replacing = true;
      wetWindow = undefined;
      advancing = false;
      await placement.settle();
      if (closed) return false;
      placement.close();
      placement = placementStream(module, refresh);
      terrainRequested = propsRequested = false;
      if (!await this.loadTerrain(ground) || !await this.loadProps(ground) ||
          !await this.loadPlacement(ground, view)) return false;
      this.lightScene();
      replacing = false;
      refresh();
      return true;
    },
    async loadTerrain({tiles, masks, x, z, biome, waterData, seed, villages}) {
      if (closed || !skyReady || terrainRequested || !Number.isInteger(biome) || biome < 0 || biome >= 6 ||
          !(tiles instanceof Float32Array) || !tiles.length || tiles.length % 9606 ||
          tiles.length > 25 * 9606 || !Number.isFinite(x) || !Number.isFinite(z))
        throw Error('Invalid terrain publication or session');
      if (!(masks instanceof Uint8Array) || masks.length !== tiles.length / 9606 * 35 * 35 * 4 ||
          !Array.isArray(villages) || !villages.length)
        throw Error('Invalid terrain layout');
      let pairs = 1;
      for (const village of villages) pairs += village.buildings.length;
      if (pairs > 4097) throw Error('Too many village buildings');
      const centers = new Float32Array(pairs * 2);
      centers[0] = villages[0].x;
      centers[1] = villages[0].z;
      let at = 2;
      for (const village of villages) {
        for (const building of village.buildings) {
          centers[at++] = building.x;
          centers[at++] = building.z;
        }
      }
      terrainRequested = true;
      const response = await fetch(new URL('./ground' + biome + '.wgl', import.meta.url));
      if (!response.ok) throw Error('Ground HTTP ' + response.status);
      const data = await response.arrayBuffer();
      if (closed) return false;
      if (data.byteLength < 4194304 || data.byteLength > 5 * 1024 * 1024) throw Error('Invalid ground texture');
      if (!(waterData instanceof Float32Array) || waterData.length > 4 * 1024 * 1024 ||
          !Number.isInteger(seed))
        throw Error('Invalid water data');
      const maps = waterData.length ? await waterImages() : [];
      if (closed) return false;
      centersCamera = centers;
      const base = module._wildReserve(
          data.byteLength + tiles.byteLength + masks.byteLength + centers.byteLength +
          waterData.byteLength + maps.reduce((n, m) => n + m.length, 0));
      if (!base) throw Error('Terrain upload staging unavailable');
      module.HEAPU8.set(new Uint8Array(data), base);
      module.HEAPU8.set(
          new Uint8Array(tiles.buffer, tiles.byteOffset, tiles.byteLength), base + data.byteLength);
      let offset = base + data.byteLength + tiles.byteLength;
      module.HEAPU8.set(masks, offset);
      offset += masks.byteLength;
      module.HEAPU8.set(new Uint8Array(centers.buffer), offset);
      offset += centers.byteLength;
      for (const image of maps) {
        module.HEAPU8.set(image, offset);
        offset += image.length;
      }
      module.HEAPU8.set(new Uint8Array(waterData.buffer, waterData.byteOffset, waterData.byteLength), offset);
      const install = replacing ? module._wildRefreshTerrain : module._wildTerrain;
      if (!install(biome, x, z, seed, waterData.length, pairs))
        throw Error('Terrain initialization failed');
      terrainIndex = biome;
      refresh();
      return true;
    },
    async loadProps({biome, props}) {
      if (closed || terrainIndex < 0 || terrainIndex !== biome || propsRequested ||
          !(props instanceof Float32Array) || props.length % 7 || props.length > 65536 * 7)
        throw Error('Invalid object publication or session');
      propsRequested = true;
      if (!props.length) return true;
      const response = await fetch(new URL('./props' + biome + '.wgl', import.meta.url));
      if (!await uploadProps(response, module, biome, props, () => closed)) return false;
      refresh();
      return true;
    },
    loadPlacement(ground, view, onPage) {
      if (closed || !propsRequested) throw Error('Invalid placement session');
      return placement.load(ground, view, onPage);
    },
    // Only the prepared terrain is visible. The campaign clock and input are not installed yet.
    reveal(state, canvas, reduced, fade) {
      if (closed || width || cancelReveal) throw Error('Invalid world entry');
      return new Promise((resolve, reject) => {
        let frame, last;
        cancelReveal = () => {
          cancelAnimationFrame(frame);
          reject(new DOMException('World closed', 'AbortError'));
        };
        function draw(now) {
          try {
            const start = last === undefined;
            const opacity = module._wildReveal(start ? (reduced ? 2 : 1) : 0, start ? 0 : (now - last) / 1000);
            last = now;
            if (opacity === -1) {
              cancelReveal = undefined;
              resolve();
              return;
            }
            if (!(opacity >= 0) || !module._wildDraw(canvas.width, canvas.height, state.day, state.time,
                Math.trunc(state.money), 0, fx, fy, fz, -1, density(canvas.width, canvas.height))) throw Error('World reveal failed');
            fade(opacity);
            frame = requestAnimationFrame(draw);
          } catch (error) {
            cancelReveal = undefined;
            reject(error);
          }
        }
        frame = requestAnimationFrame(draw);
      });
    },
    settlePlacement: () => placement.settle(),
    prepareSpeech: guide.prepareSpeech,
    startActors: actors.start,
    async prepareActors(state, binary, en, models, onModel) {
      actors.publish(state, binary, en, models);
      await actors.settle(onModel);
      if (!closed) primed = state;
    },
    enableGuide: guide.enable,
    mix: guide.mix,
    acceptMusic: guide.acceptMusic,
    acceptEffects: guide.acceptEffects,
    clearEffects() {
      if (!closed) module._wildFeedback?.(0);
      guide.clearEffects();
    },
    acceptFeedback(facts) {
      if (closed) return;
      const bytes = new TextEncoder().encode(JSON.stringify(facts));
      const ptr = module._wildPlacementBuffer(bytes.length);
      if (!ptr) throw Error('HUD feedback staging unavailable');
      module.HEAPU8.set(bytes, ptr);
      if (!module._wildFeedback(bytes.length)) throw Error('Invalid HUD feedback');
      refresh();
    },
    acceptField: guide.acceptField,
    pauseField: guide.pauseField,
    onGuideEnd: guide.onEnd,
    guideVoice: guide.observe,
    guideSpeaking: () => !!module._wildGuideSpeaking(),
    interruptGuide: guide.interrupt,
    hireLeaving: () => !closed && !!module._wildHireLeaving(),
    hireInput(id) {
      if (closed) return;
      const submit = module._wildHireInput(id);
      refresh();
      if (submit === -1) return 'back';
      if (submit === 1) return [0,1,2,3].map(i=>module._wildHireCount(i));
    },
    seedPicker(command) {
      if (closed) return 0;
      // A pointed Cultivate may have dismissed the voice in this same frame.
      if (command === 1) actors.present();
      const result = module._wildSeeds(command);
      refresh();
      return result;
    },
    placement(tool, active, suggested, rejected) {
      if (closed) return;
      module._wildPlacementControls(tool === 'center' ? 1 : tool === 'plant' ? 2 : 0,
                                    +active, +suggested, +rejected);
      refresh();
    },
    groundPick(x, y, w, h) {
      if (closed || width !== w || height !== h) return;
      const ptr = module._wildGroundPick(x, y, w, h);
      if (!ptr) return;
      const view = new Float32Array(module.HEAPU8.buffer, ptr, 2);
      return {x: view[0], z: view[1]};
    },
    wallRejected([reason = 0, cost = 0, available = 0] = []) {
      if (closed) return;
      module._wildWallIssue(reason, cost, available);
      this.saveNotice(false, true);
    },
    saveNotice(success, wall = false) {
      if (closed) return;
      clearTimeout(noticeTimer);
      module._wildSaveNotice(wall ? -2 : success ? 1 : -1);
      refresh();
      noticeTimer = setTimeout(() => {
        if (closed) return;
        module._wildSaveNotice(0);
        refresh();
      }, 3500);
    },
    player(enabled, paused, speed) {
      if (closed) return;
      module._wildPlayer(+enabled, +paused, speed);
      refresh();
    },
    wallMode: () => !closed && !!module._wildWallMode?.(),
    targeting: () => !closed && !!module._wildPanelTargeting(),
    aim(x, y) {
      if (!closed && module._wildPanelAim(x, y)) refresh();
    },
    fieldConfirm(down) { return !closed && !!module._wildFieldConfirm?.(+down); },
    fieldPointer(phase,x,y) {
      if (closed) return;
      module._wildFieldPointer(phase,x,y);
      if (module._wildFieldChoice?.()) window.dispatchEvent(new Event('wild-field-hold'));
    },
    panelOpen: () => !closed && !!module._wildPanelOpen(),
    raidHold(held) {
      if (!closed) module._wildRaidHold(+held);
    },
    panelHold(id) {
      if (closed) return;
      module._wildPanelHold(id);
      refresh();
    },
    panelKey(key) {
      if (closed) return -1;
      const id = module._wildPanelKey(key);
      if (id === -2) refresh();
      return id;
    },
    panelInput(id, x = 0, y = 0) {
      if (closed) return;
      const ptr = module._wildPanelInput(id, x, y);
      if (((id >= 120 && id < 125) || id === 300) && module._wildWallMode?.())
        placement.warmWalls();
      refresh();
      const value = ptr ? JSON.parse(module.UTF8ToString(ptr)) : null;
      if (id === 302 || id === 303 || id === 300) nextWall = null;
      if (value?.wallProbe) {
        nextWall = value.wallProbe;
        void checkWall();
        return null;
      }
      return value;
    },
    extraAccepted() {
      if (!closed) {
        module._wildExtraAccepted();
        refresh();
      }
    },
    guideHit: (x,y) => closed ? 0 : module._wildGuideHit(x,y),
    guideVisible: () => !!module._wildGuideVisible(),
    guideFlight: () => module._wildGuideFlight(),
    nextGuidePage() {
      if (closed || !module._wildGuidePage()) return false;
      refresh();
      return true;
    },
    settleActors: actors.settle,
    ageActors: () => module._wildAgeActors(),
    actorDraws: () => module._wildActorDraws(),
    liveDraws: () => module._wildLiveDraws(),
    expression: visible => module._wildExpression(+visible),
    facialTargets: () => module._wildFacialTargets(),
    beamVertices: () => module._wildBeamVertices(),
    guardianDraws: () => module._wildGuardianDraws(),
    vortex: visible => module._wildVortex(+visible),
    defenseVertices: () => module._wildDefenseVertices(),
    motionStats: () => ({
      sampled: module._wildMotionStat(0), starts: module._wildMotionStat(1),
      blends: module._wildMotionStat(2), failures: module._wildMotionStat(3), ends: module._wildMotionStat(4),
      linked: !!module._wildMotionStat(5)
    }),
    frameSubject(on) {
      if (!module._wildFrameSubject(+on)) throw Error('Cannot frame actor');
      refresh();
    },
    placementStats() {
      const stat = module._wildPlacementStat;
      return {count: stat(0), pages: stat(1), uploads: stat(2), suns: stat(3)};
    },
    lightScene() {
      if (closed || !module._wildShadows()) throw Error('Sun pass initialization failed');
      refresh();
    },
    camera(action, dx = 0, dy = 0, oldX = 0, oldY = 0, otherX = 0, otherY = 0) {
      if (closed || !module._wildCameraInput(action, dx, dy, oldX, oldY, otherX, otherY)) return false;
      refresh();
      return true;
    },
    view(x, y, z) {
      if (closed || !Number.isFinite(Math.hypot(x, y, z)) || Math.hypot(x, z) < 1e-5)
        throw Error('Invalid camera direction');
      module._wildCameraInput(0, 0, 0, 0, 0, 0, 0);
      fx = x;
      fy = y;
      fz = z;
      refresh();
    },
    afterNextFieldDraw(callback) {
      fieldDraw = callback;
    },
    get submitted() {
      return submitted;
    },
    publish(state, w, h, en = false, binary) {
      if (closed) throw Error('HUD closed');
      if (!Number.isInteger(state.day) || state.day < 1 || state.day > 2147483647 ||
          !Number.isFinite(state.time) || !Number.isFinite(state.money) ||
          Math.abs(state.money) > 2147483647 || !Number.isInteger(w) || w < 128 || w > 8192 ||
          !Number.isInteger(h) || h < 64 || h > 8192)
        throw Error('Invalid HUD view');
      // Keep only the latest state. Never queue command buffers or retain pose payloads here.
      if (!replacing) placement.publish(state.placed);
      // Deliver initial poses and one-shot events exactly once.
      if (state !== primed) actors.publish(state, binary, en);
      primed = undefined;
      guide.publish(state, !!en);
      day = state.day;
      time = state.time;
      money = Math.trunc(state.money);
      width = w;
      height = h;
      english = !!en;
      refresh();
    },
    close() {
      if (closed) return;
      closed = true;
      wetWindow = undefined;
      fieldDraw = undefined;
      cancelReveal?.();
      clearTimeout(noticeTimer);
      guide.close();
      actors.close();
      placement.close();
      if (pending) cancelAnimationFrame(pending);
      module._wildClose();
    }
  };
}
