import { CanvasTexture, CylinderGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';

// Borrow the sanctuary illustration already decoded by the menu. A small
// defocused copy gives the workbench depth without another scene or pass.
export function studio(scene, landscape) {
  const canvas = new OffscreenCanvas(640, 360),
    ctx = canvas.getContext('2d');
  ctx.filter = 'blur(8px)';
  ctx.drawImage(landscape, -24, -24, 688, 408);
  ctx.filter = 'none';
  const veil = ctx.createLinearGradient(0, 0, 0, 360);
  veil.addColorStop(0, '#1c130eef');
  veil.addColorStop(0.38, '#36190855');
  veil.addColorStop(1, '#190e09dd');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, 640, 360);
  const backdrop = new CanvasTexture(canvas);
  backdrop.colorSpace = SRGBColorSpace;
  scene.background = backdrop;
  return backdrop;
}

// One small repeatable grain map per lab. The control grid stays independent.
export function terrain(scene, radius, y) {
  const tile = new OffscreenCanvas(384, 384),
    ctx = tile.getContext('2d');
  ctx.fillStyle = '#eee2cf';
  ctx.fillRect(0, 0, 384, 384);
  for (let i = 0; i < 13000; i++) {
    const r = i < 120 ? 12 : i < 1000 ? 3 : 1;
    ctx.fillStyle = i % 2 ? '#ffffff65' : r === 12 ? '#845a3210' : '#6e471c3b';
    ctx.beginPath();
    ctx.ellipse(Math.random() * 384, Math.random() * 384, r * Math.random(), r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const grain = new CanvasTexture(tile);
  grain.colorSpace = SRGBColorSpace;
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.repeat.setScalar(radius / 3);
  grain.anisotropy = 4;
  const base = new Mesh(new CylinderGeometry(radius, radius * 0.98, 0.62, 96), [
    new MeshStandardMaterial({ color: 0x703918 }),
    new MeshStandardMaterial({ map: grain, color: 0xdfb57b }),
    new MeshStandardMaterial({ color: 0x3c271c })
  ]);
  base.position.y = y - 0.31;
  base.receiveShadow = true;
  scene.add(base);
  return grain;
}
