"use strict";
const fs = require("node:fs"), path = require("node:path"), { createRequire } = require("node:module");
const FONT_PATHS = ["assets/2e06c546470eee639d78f49a2192bb167e7efd1a70cf0b1c6c9e1c1bc27c16b9.ttf", "assets/68466b07730b44635898ee56c5bac8d89903b62df2d93ef16e7d4120a00a6638.ttf"];
function sources(root) {
  const publicDir = path.join(root, "public");
  const manifest = (f) => JSON.parse(fs.readFileSync(path.join(publicDir, "content", f), "utf8"));
  const menu = manifest("menu.json"), selector = manifest("selector.json");
  const asset = (p) => {
    const s = String(p).replace(/^\/+/, "");
    if (!s.startsWith("assets/") || s.split(/[\\/]/).includes("..")) throw Error("Invalid asset " + p);
    return path.join(publicDir, s);
  };
  if (selector.biomes?.length !== 6 || selector.cultures?.length !== 5) throw Error("Unexpected selector counts");
  const source = path.join(publicDir,"cinematics/manifest.json");
  const chapters = JSON.parse(fs.readFileSync(source,"utf8")).acts;
  const acts = chapters.map((act, i) => {
    const file = act.scenes[0].layers[0].image;
    if (act.number !== i+1 || !/^layers\/[a-z\d-]+\.webp$/i.test(file)) throw Error("Invalid chapter thumbnail "+file);
    return path.join(publicDir, "cinematics", file);
  });
  if (acts.length !== 10) throw Error("Expected ten chapters");
  const library = ["crops", "walls", "destruction", "cinema"].map(id => ({
    id, file: path.join(__dirname, "art", "library", id + ".png")
  }));
  const hudSource=path.join(root,"src/ui/native-hud.js"), hud=fs.readFileSync(hudSource,"utf8");
  const match=hud.match(/^const ASSETS=(\{[^\r\n]+\});/m);
  if(!match) throw Error("Missing HUD artwork catalogue");
  const hudAssets=JSON.parse(match[1]);
  const names=["frame_center","frame_top","frame_bottom","frame_left","frame_right","frame_tl","frame_tr","frame_bl","frame_br"];
  const loadingFrames=Object.fromEntries(names.map(name=>{if(!hudAssets[name]?.src)throw Error("Missing frame "+name);return [name,asset(hudAssets[name].src)];}));
  const loadingGarden=asset("/assets/ui/loading-ornament-v2.webp");
  return { acts, library, loadingFrames, loadingGarden, fonts: FONT_PATHS.map(asset), logo: asset(menu.logo), biomes: selector.biomes.map((x) => asset(x.src)), cultures: selector.cultures.map((x) => asset(x.src)), manifest: [source, hudSource, path.join(publicDir, "content/menu.json"), path.join(publicDir, "content/selector.json")] };
}
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
function svg(w, h, inner) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`);
}
const defs = '<defs><linearGradient id="wood" x2="0" y2="1"><stop stop-color="#79502b"/><stop offset=".48" stop-color="#3f2518"/><stop offset="1" stop-color="#28140e"/></linearGradient><linearGradient id="green" x2="0" y2="1"><stop stop-color="#77933d"/><stop offset=".5" stop-color="#405a22"/><stop offset="1" stop-color="#1c3215"/></linearGradient><linearGradient id="gold" x2="0" y2="1"><stop stop-color="#fff1b1"/><stop offset=".48" stop-color="#a66027"/><stop offset="1" stop-color="#f9ce79"/></linearGradient></defs>';
const icons = { continue: "M2 11L12 3L22 11M4 10V21H10V15H15V21H20V10", new: "M12 21V12M12 15Q1 14 2 5Q12 5 12 15M12 12Q12 2 22 3Q22 12 12 12", options: "M3 6H21M3 12H21M3 18H21M8 4V8M16 10V14M10 16V20", library: "M2 4Q7 2 12 6Q17 2 22 4V20Q17 18 12 22Q7 18 2 20ZM12 6V21", exit: "M11 3H4V21H11M9 12H22M17 7L22 12L17 17" };
function door(icon) {
  const isNew = icon === "new";
  const fill = isNew ? "green" : "wood";
  const medallion = isNew ? "#29410cbb" : "#2c150bbb";
  const rim = isNew ? "#c6fb77" : "#ffce68";
  return svg(648, 160, `${defs}
  <defs><mask id="cut"><rect width="648" height="160" fill="white"/><circle cx="80" cy="80" r="70" fill="black"/></mask></defs>
  <g mask="url(#cut)">
   <rect x="75" y="18" width="560" height="124" rx="18" fill="#211008"/>
   <rect x="78" y="21" width="554" height="118" rx="15" fill="url(#gold)"/>
   <rect x="82" y="25" width="546" height="110" rx="12" fill="url(#${fill})"/>
  </g>
  <circle cx="80" cy="80" r="70" fill="${medallion}" stroke="#2e1608" stroke-width="6"/>
  <circle cx="80" cy="80" r="65" fill="none" stroke="${rim}" stroke-width="3"/>
  <g transform="translate(40 40) scale(3.333)" fill="none" stroke="#fff0bc" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[icon]}"/></g>
  <path d="M596 70l10 10-10 10-10-10z" fill="${rim}"/><path d="M596 75l5 5-5 5-5-5z" fill="#28130e"/>`);
}
function button(green = false) {
  return svg(480, 120, `${defs}<rect x="1" y="1" width="478" height="118" rx="30" fill="#1c0d0a"/><rect x="4" y="4" width="472" height="112" rx="27" fill="url(#gold)"/><rect x="8" y="8" width="464" height="104" rx="23" fill="url(#${green ? "green" : "wood"})"/>`);
}
function panel() {
  const ornament = Array.from({ length: 12 }, (_, i) => {
    const y = 55 + i * 24;
    return `<path d="M18 ${y}l7 7-7 7 M542 ${y}l-7 7 7 7"/>`;
  }).join("");
  return svg(560, 400, `${defs}
  <defs><radialGradient id="shade"><stop offset=".22" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#080402" stop-opacity=".55"/></radialGradient></defs>
  <rect width="560" height="400" rx="24" fill="#160a06"/>
  <rect x="4" y="4" width="552" height="392" rx="21" fill="url(#gold)"/>
  <rect x="8" y="8" width="544" height="384" rx="17" fill="url(#wood)"/>
  <rect x="8" y="8" width="544" height="384" rx="17" fill="url(#shade)"/>
  <rect x="13" y="13" width="534" height="374" rx="13" fill="none" stroke="#d7ac68" stroke-opacity=".65" stroke-width="1"/>
  <g fill="none" stroke="#d8a75e" stroke-opacity=".42" stroke-width="1.5">${ornament}</g>
  <path d="M29 52v296 M531 52v296" fill="none" stroke="#c29151" stroke-opacity=".3" stroke-width="1"/>`);
}
function focus() {
  return svg(480, 120, '<rect x="4" y="4" width="472" height="112" rx="28" fill="none" stroke="#fff8b6" stroke-width="7"/><rect x="11" y="11" width="458" height="98" rx="22" fill="none" stroke="#f1c15f" stroke-width="2"/>');
}
function help() {
  return svg(112, 112, `${defs}<circle cx="56" cy="56" r="53" fill="#24130b"/><circle cx="56" cy="56" r="49" fill="url(#gold)"/><circle cx="56" cy="56" r="44" fill="url(#wood)"/><path d="M40 43c0-19 31-23 34-3 2 12-12 15-17 22v8M57 83v2" fill="none" stroke="#fff1c6" stroke-width="7" stroke-linecap="round"/>`);
}
function cardFrame() {
  return svg(320, 160, `${defs}<rect x="2" y="2" width="316" height="156" rx="14" fill="none" stroke="#25140b" stroke-width="4"/><rect x="6" y="6" width="308" height="148" rx="10" fill="none" stroke="url(#gold)" stroke-width="4"/><path d="M12 122h296v27H12z" fill="#1d0d06" opacity=".55"/>`);
}
async function loadingArt(src, sharp, raw) {
  // Original loading artwork. The screen places the garden at 3:1;
  // the cancel frame is composed once at four times the 150x56 reference.
  await raw("loading-garden", await sharp(src.loadingGarden).resize(960,320,{fit:"fill"}).png().toBuffer());
  const fw=600,fh=224,cw=168,ch=Math.round(cw*330/400),frameX=cw*.966;
  const frameParts=[
    ["frame_top",frameX,cw*.22,fw-frameX*2,cw*.19],
    ["frame_bottom",frameX,fh-cw*.45,fw-frameX*2,cw*.1975],
    ["frame_left",cw*.245,cw*.79,cw*.19,Math.max(4,fh-cw*1.58)],
    ["frame_right",fw-cw*.4325,cw*.79,cw*.19,Math.max(4,fh-cw*1.58)],
    ["frame_tl",0,0,cw,ch],["frame_tr",fw-cw,0,cw,ch],
    ["frame_bl",0,fh-ch,cw,ch],["frame_br",fw-cw,fh-ch,cw,ch]
  ];
  const overlays=[];
  for(const [id,left,top,width,height] of frameParts) {
    const w=Math.max(1,Math.round(width)),h=Math.max(1,Math.round(height));
    overlays.push({input:await sharp(src.loadingFrames[id]).resize(w,h,{fit:"fill"}).png().toBuffer(),left:Math.round(left),top:Math.round(top)});
  }
  const cancelBase=svg(fw,fh,'<defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="#9b683c"/><stop offset="1" stop-color="#55321c"/></linearGradient></defs><rect x="58" y="52" width="484" height="116" rx="46" fill="url(#b)"/>');
  await raw("loading-frame",await sharp(cancelBase).composite(overlays).png().toBuffer());
}

async function main() {
  let [arg, outArg] = process.argv.slice(2);
  const selftest = arg === "--selftest";
  if (selftest) {
    if (!process.env.WG_BETA_TMP) throw Error("Use launcher CPU for selftest");
    arg = outArg;
    outArg = path.join(process.env.WG_BETA_TMP, "wild-ui.wgu");
  }
  if (!arg) throw Error("Expected repository root and output file, or --inputs <repository-root>");
  const isInputs = arg === "--inputs", root = path.resolve(isInputs ? outArg ?? "." : arg), src = sources(root);
  const dependencyFiles = [__filename, path.join(__dirname, "package.json"), path.join(__dirname, "package-lock.json"), path.join(root, "package.json")];
  const inputs = [require.resolve('./atlas-codec.cjs'),require.resolve('./hud-art.cjs'),...dependencyFiles, ...src.manifest, ...src.fonts, src.logo, src.loadingGarden, ...Object.values(src.loadingFrames), ...src.library.map(item => item.file), ...src.acts, ...src.biomes, ...src.cultures];
  const nativeHud = path.join(root, "src/ui/native-hud.js");
  const thumbnails = path.join(root,"public/content/crop-thumbnails.json");
  const rules = path.join(root,"content/balance/balance_confirmado.json");
  inputs.push(nativeHud, thumbnails, rules);
  const assets = JSON.parse(fs.readFileSync(nativeHud, "utf8").match(/const ASSETS\s*=\s*(\{[^\n]*?\});/)[1]);
  const crops = JSON.parse(fs.readFileSync(thumbnails, "utf8"));
  const hud = [];
  function sprite(id, url, size) {
    const file = path.join(root, "public", url);
    inputs.push(file);
    hud.push({id:"hud-"+id, file, size});
  }
  for (const id of ["clock","days","home_landscape","build_landscape","grow_landscape",
                    "home_portrait","build_portrait","grow_portrait"])
    sprite(id.replace("_","-"), assets[id].src, 384);
  sprite("energy", assets.magic_icon.src, 120);
  sprite("coin",assets.coin.src,80);
  sprite("center",assets.build_icon.src,224);
  // Phase 7: use the same authored UI images and material order as Web.
  sprite("raid",assets.event2.src,128);
  for (const id of ["magic_landscape","magic_portrait"])
    sprite(id.replace("_","-"), assets[id].src, 384);
  const wallFile = path.join(root,"public/content/walls.json");
  const wallCatalog = JSON.parse(fs.readFileSync(wallFile,"utf8"));
  const balance = JSON.parse(fs.readFileSync(rules,"utf8"));
  const expectedWalls = ["zarzas","empalizada","adobe","reforzado","piedra"];
  const expectedSpells = ["shield","growth","multiply","attack"];
  if (balance.walls.map(x=>x.id).join() !== expectedWalls.join() || balance.spells.map(x=>x.id).join() !== expectedSpells.join()) throw Error("Defense order changed");
  inputs.push(wallFile);
  const defenseWalls=expectedWalls.map(id=>{
    const url=wallCatalog.icons?.[id];
    if(typeof url!=="string"||!/^\/assets\/[a-f0-9]+\.webp$/.test(url))throw Error("Missing wall icon "+id);
    const file=path.join(root,"public",url.slice(1));inputs.push(file);return file;
  });
  const defenseSpells=expectedSpells.map((_,i)=>{
    const file=path.join(root,"public/content",`spell-${i}.svg`);inputs.push(file);return file;
  });
  const spellOverlays = ["growth", "multiply", "shield"].map(id => {
    const file = path.join(root, "public/content/game-juice", id + ".webp");
    inputs.push(file);
    return {id, file};
  });
  ["young_man","young_woman","older_man","older_woman"].forEach((key,i) =>
    sprite("portrait"+i,assets["npc_"+key].src,240));
  JSON.parse(fs.readFileSync(rules,"utf8")).crops.forEach(({id},i) => sprite("crop"+i,crops[id],224));
  const microAtlas = path.join(root, 'public/content/microevents/atlas.webp');
  const feedback = ['raid','dawn','nightfall','critical','victory','defeat']
    .map(id => ({name:id==='raid'?'hud-raid-edge':'hud-'+id, file:path.join(root,'public/content/game-juice',id+'.webp')}));
  inputs.push(microAtlas,...feedback.map(item=>item.file));
  for (const file of inputs) if (!fs.statSync(file).isFile()) throw Error("Missing input " + file);
  if (isInputs) {
    console.log(JSON.stringify(inputs));
    return;
  }
  if (!outArg) throw Error("Expected output file");
  const sharp = createRequire(path.join(root, "package.json"))("sharp"), fontkit = require("fontkit");
  const base = fontkit.openSync(src.fonts[0]), axes = base.variationAxes;
  if (!axes?.wght || axes.wght.min > 700 || axes.wght.max < 700) throw Error("Banga weight 700 unavailable");
  const banga = base.getVariation({ wght: 700 }), ga = fontkit.openSync(src.fonts[1]);
  if (!/Banga/i.test(base.familyName) || !/Ga Maamli/i.test(ga.familyName) || !banga.hasGlyphForCodePoint(65) || !ga.hasGlyphForCodePoint(65)) throw Error("Font unavailable or incorrect");
  if (base.glyphForCodePoint(65).path.toSVG() === banga.glyphForCodePoint(65).path.toSVG()) throw Error("Banga Bold variation did not change the outline");
  const chars = [...Array.from({ length: 94 }, (_, i) => String.fromCodePoint(i + 33)), "\xE1", "\xE9", "\xED", "\xF3", "\xFA", "\xC1", "\xC9", "\xCD", "\xD3", "\xDA", "\xFC", "\xDC", "\xF1", "\xD1", "\xBF", "\xA1", "\xB7"];
  const items = [], fallback = [];
  async function raw(name, input, metrics = {}) {
    const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 4 || !info.width || !info.height || info.premultiplied || data.length !== info.width * info.height * 4) throw Error("Invalid RGBA " + name);
    // The original spell borders peak at 26–29/255. Keep the centre clear.
    if (name.startsWith("juice-"))
      for (let k = 3; k < data.length; k += 4) data[k] = Math.min(76, Math.round(data[k] * 2.5));
    items.push({ name, w: info.width, h: info.height, data, advance: metrics.advance ?? 0, bearingX: metrics.bearingX ?? 0, bearingY: metrics.bearingY ?? 0 });
  }
  for (const [prefix, font] of [["b", banga], ["g", ga]]) for (const ch of chars) {
    const cp = ch.codePointAt(0), chosen = font.hasGlyphForCodePoint(cp) ? font : banga;
    if (!chosen.hasGlyphForCodePoint(cp)) throw Error("Missing glyph " + prefix + cp);
    if (chosen !== font) fallback.push(prefix + cp);
    const glyph = chosen.glyphForCodePoint(cp), scale = 64 / chosen.unitsPerEm, box = glyph.bbox, left = Math.floor(box.minX * scale) - 1, top = Math.floor(-box.maxY * scale) - 1, right = Math.ceil(box.maxX * scale) + 1, bottom = Math.ceil(-box.minY * scale) + 1, w = right - left, h = bottom - top;
    if (!(w > 0 && h > 0 && Number.isFinite(glyph.advanceWidth))) throw Error("Invalid glyph " + prefix + cp);
    const image = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${left} ${top} ${w} ${h}"><path d="${xml(glyph.path.toSVG())}" transform="scale(${scale} -${scale})" fill="#fff"/></svg>`);
    await raw(prefix + cp, image, { advance: glyph.advanceWidth * scale, bearingX: left, bearingY: top });
  }
  // Match the source overlays, leaving space for the four ASTC save previews.
  for (const {name,file} of feedback)
    await raw(name,await sharp(file).resize(384,216).png().toBuffer());
  await raw('hud-confirm',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="144" height="72"><ellipse cx="72" cy="36" rx="69" ry="33" stroke="white" stroke-width="4" fill="none"/></svg>'));
  // Keep the original cells separated by the same gutters as the other
  // controls. Filtering a small particle must not sample a neighboring frame.
  const sheet = await sharp(microAtlas).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (sheet.info.width !== 512 || sheet.info.height !== 512 || sheet.info.channels !== 4)
    throw Error('Invalid microevent atlas');
  for (let cell = 0; cell < 64; ++cell) {
    const data = Buffer.alloc(64 * 64 * 4);
    for (let row = 0; row < 64; ++row) {
      const offset = ((Math.floor(cell / 8) * 64 + row) * 512 + (cell % 8) * 64) * 4;
      sheet.data.copy(data, row * 256, offset, offset + 256);
    }
    items.push({ name:'micro'+cell, w:64, h:64, data, advance:0, bearingX:0, bearingY:0 });
  }
  await raw("seed-light", svg(48, 48, `<defs><radialGradient id="spark">
    <stop offset="0" stop-color="#fffad0" stop-opacity=".96"/>
    <stop offset=".28" stop-color="#ffed96" stop-opacity=".82"/>
    <stop offset=".62" stop-color="#ffcd53" stop-opacity=".20"/>
    <stop offset="1" stop-color="#ffb632" stop-opacity="0"/>
  </radialGradient></defs><circle cx="24" cy="24" r="23" fill="url(#spark)"/>`));
  await raw("white", svg(8, 8, '<rect width="8" height="8" fill="#fff"/>'));
  const logo = await sharp(src.logo).resize({ width: 600, height: 240, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  await raw("logo", logo);
  for (const id of Object.keys(icons)) await raw("door-" + id, door(id));
  await raw("button", button());
  await raw("primary", button(true));
  await raw("panel", panel());
  await raw("help", help());
  await raw("focus", focus());
  const art=require('./hud-art.cjs');
  await art.panels(raw);
  for (const {id, file} of spellOverlays) await raw("juice-" + id, file);
  for(const [id,file] of Object.entries(src.loadingFrames))await raw(id,await sharp(file).ensureAlpha().png().toBuffer());
  for (const {id,file,size} of hud) {
    // Keep only the illustrated calendar in the recessed day counter.
    if(id==="hud-days") {
      const mask=svg(376,190,'<path d="M28 34L56 30 55 0 154 1 161 28 142 154 130 162 33 150Z" fill="white"/>');
      const icon=await sharp(file).ensureAlpha().composite([{input:mask,blend:"dest-in"}]).png().toBuffer();
      await raw(id,await sharp(icon).extract({left:28,top:0,width:133,height:164}).png().toBuffer());
    }
    else if(id.startsWith("hud-portrait"))await raw(id,await art.medal(sharp,file,null,1.12));
    else if(id==="hud-center"||id.startsWith("hud-crop"))await raw(id,await sharp(file).resize(224,224,{fit:"contain",background:"#00000000"}).png().toBuffer());
    else await raw(id,await sharp(file).resize(size,size,{fit:"inside",withoutEnlargement:true}).png().toBuffer());
  }
  await raw("energy-fill",Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="324" height="45" viewBox="0 0 108 15">
    <defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#f8cbff"/><stop offset=".45" stop-color="#ba5ad9"/><stop offset="1" stop-color="#7135cc"/></linearGradient></defs>
    <rect width="108" height="15" rx="7" fill="url(#g)"/></svg>`));
  for(let i=0;i<defenseWalls.length;i++)await raw("defense-wall"+i,await art.medal(sharp,defenseWalls[i],null,1.12));
  const runes=[['#599eae','#103e57'],['#77a13a','#234319'],['#9867af','#441f53'],['#e87928','#7a2814']];
  for(let i=0;i<defenseSpells.length;i++)await raw('spell'+i,await art.medal(sharp,defenseSpells[i],runes[i],.8));
  await loadingArt(src, sharp, raw);
  const roundIcon = inner => svg(112,112,defs + '<circle cx="56" cy="56" r="53" fill="#24130b"/><circle cx="56" cy="56" r="49" fill="url(#gold)"/><circle cx="56" cy="56" r="44" fill="url(#wood)"/>' + inner);
  const note = '<path fill="#fff1c6" d="M47 36l32-9v44a11 9 0 1 1-7-8V43l-18 5v30a11 9 0 1 1-7-8Z"/>';
  await raw("sound-on",roundIcon(note));
  await raw("sound-off",roundIcon(note+'<path d="M29 27L85 85" stroke="#35140e" stroke-width="14"/><path d="M29 27L85 85" stroke="#ffc98d" stroke-width="6"/>'));
  await raw("zoom",roundIcon('<g stroke="#fff1c6" stroke-width="6" fill="none" stroke-linecap="round"><circle cx="49" cy="48" r="20"/><path d="M64 64L84 84M49 39V57M40 48H58"/></g>'));
  const cardMask = svg(320, 160, '<rect x="2" y="2" width="316" height="156" rx="14" fill="#fff"/>');
  for (const [prefix, files] of [["biome", src.biomes], ["culture", src.cultures]]) {
    for (let i = 0; i < files.length; i++) {
      const image = await sharp(files[i]).resize(320, 160, { fit: "cover" }).composite([{ input: cardMask, blend: "dest-in" }, { input: cardFrame() }]).png().toBuffer();
      await raw(prefix + i, image);
      // Cards are two to one. The enlarged view preserves the complete 4:3 original.
      await raw("full-" + prefix + i, await sharp(files[i]).resize(720,540,{fit:"contain"}).png().toBuffer());
    }
  }
  for (const [i,file] of src.acts.entries()) {
    await raw("act" + (i+1), await sharp(file).resize(288,162).png().toBuffer());
  }
  // Section covers are independent of the chapter thumbnails and scene order.
  const shelfMask = svg(512, 216, '<rect x="1" y="1" width="510" height="214" rx="13" fill="white"/>');
  for (const { id, file } of src.library) {
    const cover = await sharp(file).resize(512, 216, { fit: "cover" })
      .composite([{ input: shelfMask, blend: "dest-in" }]).png().toBuffer();
    await raw("shelf-" + id, cover);
  }
  const width = 4096, pad = 2;
  items.sort((a, b) => b.h - a.h || b.w - a.w || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  // Lay each sprite in the highest, then leftmost available rectangle.
  // Shelves strand room alongside the 640x360 spell borders. Reserve 576
  // rows for the four 256x144 save previews in the ASTC4 mobile atlas.
  const ceiling = 4096 - 4*144;
  let free = [{x:pad, y:pad, right:width, bottom:ceiling}], height = pad;
  for (const item of items) {
    const w = item.w + pad, h = item.h + pad;
    let slot;
    for (const r of free) {
      if (r.x+w > r.right || r.y+h > r.bottom) continue;
      if (!slot || r.y < slot.y || (r.y === slot.y && r.x < slot.x)) slot = r;
    }
    if (!slot) throw Error("Atlas has no room for " + item.name);
    const {x,y} = slot, right = x+w, bottom = y+h;
    item.x = x;
    item.y = y;
    height = Math.max(height, bottom);
    // Split every available rectangle crossed by the new sprite. Retain
    // overlapping candidates only if neither fully contains the other.
    const next = [];
    for (const r of free) {
      if (r.x >= right || r.y >= bottom || r.right <= x || r.bottom <= y) {
        next.push(r);
        continue;
      }
      if (r.x < x) next.push({...r,right:x});
      if (r.y < y) next.push({...r,bottom:y});
      if (r.right > right) next.push({...r,x:right});
      if (r.bottom > bottom) next.push({...r,y:bottom});
    }
    free = next.filter((a,i)=>!next.some((b,j)=>
      a.x >= b.x && a.y >= b.y && a.right <= b.right && a.bottom <= b.bottom &&
      (j < i || a.x > b.x || a.y > b.y || a.right < b.right || a.bottom < b.bottom)));
  }
  const pixels = Buffer.alloc(width * height * 4);
  for (const item of items) for (let rowIndex = 0; rowIndex < item.h; rowIndex++) item.data.copy(pixels, ((item.y + rowIndex) * width + item.x) * 4, rowIndex * item.w * 4, (rowIndex + 1) * item.w * 4);
  const header = Buffer.alloc(20 + items.length * 64);
  header.write("WGUI", 0, "ascii");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(width, 8);
  header.writeUInt32LE(height, 12);
  header.writeUInt32LE(items.length, 16);
  items.forEach((v, i) => {
    const at = 20 + i * 64;
    if (!/^[\x20-\x7e]{1,35}$/.test(v.name)) throw Error("Invalid name");
    header.write(v.name, at, "ascii");
    [v.x, v.y, v.w, v.h].forEach((value, k) => header.writeUInt32LE(value, at + 36 + k * 4));
    [v.advance, v.bearingX, v.bearingY].forEach((value, k) => {
      if (!Number.isFinite(value)) throw Error("Invalid metrics");
      header.writeFloatLE(value, at + 52 + k * 4);
    });
  });
  fs.mkdirSync(path.dirname(path.resolve(outArg)), { recursive: true });
  const codec = await require('./atlas-codec.cjs').codec(root);
  fs.writeFileSync(outArg, Buffer.concat([header, codec.encode(pixels)]));
  if (selftest) {
    const byName = new Map(items.map((item) => [item.name, item]));
    for (const {id} of spellOverlays) {
      const art = byName.get("juice-" + id);
      if (art?.w !== 640 || art.h !== 360) throw Error("Invalid spell overlay " + id);
    }
    const pixel = (name, x2, y2) => {
      const item = byName.get(name);
      return item.data.subarray((y2 * item.w + x2) * 4, (y2 * item.w + x2) * 4 + 4);
    };
    const medallion = pixel("door-new", 40, 80);
    const plate = pixel("door-new", 300, 80);
    if (!(medallion[3] > 0 && medallion[3] < 255 && plate[1] > plate[0] && plate[3] === 255)) throw Error("New-game door transparency or colour");
    for (const prefix of ["biome", "culture"]) {
      const count = prefix === "biome" ? 6 : 5;
      for (let i = 0; i < count; i++) {
        if (pixel(prefix + i, 0, 0)[3] !== 0 || pixel(prefix + i, 160, 80)[3] !== 255) throw Error("Card mask " + prefix + i);
      }
    }
    if (pixel("panel", 280, 200)[3] !== 255 || pixel("button", 240, 60)[3] !== 255) throw Error("Panel or button must be solid");
    for (const prefix of ["b", "g"]) {
      const capital = byName.get(prefix + "65");
      const accent2 = byName.get(prefix + "225");
      const plain2 = byName.get(prefix + "97");
      if (!(capital.bearingY < 0 && accent2.bearingY < plain2.bearingY)) throw Error("Font baseline or accent " + prefix);
    }
    const atlas = codec.unpack(fs.readFileSync(outArg));
    if (!atlas.subarray(header.length).equals(pixels)) throw Error('UI pixels changed');
    if (atlas.toString("ascii", 0, 4) !== "WGUI" || atlas.length !== 20 + items.length * 64 + width * height * 4) throw Error("Invalid atlas output");
    for (let i = 0; i < items.length; i++) {
      const item = items[i], at = 20 + i * 64, name = atlas.subarray(at, at + 36).toString("ascii").split("\0")[0];
      if (name !== item.name || atlas.readUInt32LE(at + 36) !== item.x || atlas.readUInt32LE(at + 40) !== item.y || atlas.readUInt32LE(at + 44) !== item.w || atlas.readUInt32LE(at + 48) !== item.h || Math.abs(atlas.readFloatLE(at + 52) - item.advance) > 1e-4 || atlas.readFloatLE(at + 56) !== item.bearingX || atlas.readFloatLE(at + 60) !== item.bearingY) throw Error("Table mismatch " + item.name);
      for (const q of items.slice(i + 1)) {
        if (item.x < q.x + q.w + pad && item.x + item.w + pad > q.x && item.y < q.y + q.h + pad && item.y + item.h + pad > q.y) throw Error("Sprites lack padding " + item.name + " " + q.name);
      }
    }
    for (const name of ["white", "logo", ...src.library.map(item => "shelf-" + item.id), "door-continue", "door-new", "door-options", "door-library", "door-exit", "button", "primary", "panel", "help", "focus", ...Array.from({ length: 6 }, (_, i) => "biome" + i), ...Array.from({ length: 5 }, (_, i) => "culture" + i)]) if (!byName.has(name)) throw Error("Missing sprite " + name);
    for (const prefix of ["b", "g"]) for (const ch of chars) if (!byName.has(prefix + ch.codePointAt(0))) throw Error("Missing output glyph");
    for (const item of items.filter((v) => /^[bg][0-9]+$/.test(v.name))) {
      let ink = 0;
      for (let i = 3; i < item.data.length; i += 4) if (item.data[i]) ink++;
      if (!ink) throw Error("Empty glyph " + item.name);
    }
    const A = byName.get("b65"), g = byName.get("b103"), accent = byName.get("b225"), plain = byName.get("b97");
    if (!(A.bearingY < 0 && g.bearingY + g.h > 0 && accent.bearingY < plain.bearingY)) throw Error("Baseline/accent check failed");
    for (const item of items) {
      if (item.x < pad || item.y < pad || item.x + item.w + pad > width || item.y + item.h + pad > height) throw Error("Invalid padding " + item.name);
    }
    console.log("SELFTEST_OK", JSON.stringify({ baseline: { A: A.bearingY, gBottom: g.bearingY + g.h, accent: accent.bearingY, plain: plain.bearingY }, fallback }));
  }
  console.log(JSON.stringify({ version: 2, width, height, count: items.length, bangaWeight: 700, fallback, output: path.resolve(outArg) }));
}
module.exports = {sources, loadingArt};
if (require.main === module) main().catch((e) => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
