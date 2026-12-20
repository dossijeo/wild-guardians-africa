import { grid } from '../controls.js';

export function labPanel(view, { say, title, pages, pageId, hidden, chooser, message, question, status, actions }) {
  const { width: w, height: h, portrait } = view;
  const cx = w / 2,
    cy = h / 2;
  const button = (id, label, action, x, y, w, h, extra) => ({ id: 'lab-' + id, label, action, x, y, w, h, ...extra });
  const text = (label, x, y, w, h, kind = 'caption') => ({ kind, label, x, y, w, h });
  const veil = { kind: 'veil', x: 0, y: 0, w, h };
  const dialog = (items) => ({ items: [veil, ...items] });
  if (question) {
    const n = Math.min(490, w - 32);
    return dialog([
      { kind: 'plate', x: cx - n / 2, y: cy - 90, w: n, h: 180 },
      text(question, cx - n / 2 + 12, cy - 68, n - 24, 60),
      ...grid(
        [
          button('cancel', say('Cancelar', 'Cancel'), () => actions.answer(false)),
          button('approve', say('Confirmar', 'Confirm'), () => actions.answer(true), 0, 0, 0, 0, { danger: true })
        ],
        { x: cx - n / 2 + 18, y: cy + 10, w: n - 36, h: 52 },
        2
      )
    ]);
  }
  if (chooser) {
    const n = Math.min(w - 36, 590),
      cols = portrait ? 1 : 2,
      rows = Math.ceil(pages.length / cols);
    const height = Math.min(rows * 58, h - 144),
      top = cy - height / 2;
    return dialog([
      text(title, cx - n / 2, top - 66, n, 56, 'title'),
      ...grid(
        pages.map((p) => ({
          id: 'tab-' + p.id,
          label: p.label,
          chosen: p.id === pageId,
          action: () => actions.show(p.id)
        })),
        { x: cx - n / 2, y: top, w: n, h: height },
        cols,
        8
      ),
      button('cancel', say('Volver', 'Back'), actions.back, cx - 80, top + height + 13, 160, 46)
    ]);
  }
  const page = pages.find((p) => p.id === pageId) ?? pages[0],
    index = pages.indexOf(page);
  const show = !!page && !hidden;
  const panelW = portrait ? w - 24 : 260,
    ph = portrait ? 222 : 400;
  const px = portrait ? 12 : w - panelW - 16,
    py = portrait ? h - ph - 12 : cy - ph / 2 + 10;
  const right = show && !portrait ? panelW + 25 : 0,
    bottom = show && portrait ? ph + 12 : 0;
  const center = (w - right) / 2;
  const items = [
    button('back', say('Biblioteca', 'Library'), actions.back, 12, 12, portrait ? 134 : 164, 46, { icon: 'back' }),
    button('home', '', actions.home, 12, h - 62, 48, 48, { icon: 'continue', aria: say('Menú principal', 'Main menu') }),
    button('language', say('ES', 'EN'), actions.language, w - 65, 12, 53, 46),
    button('tools', '', actions.tools, w - 123, 12, 48, 46, { icon: 'options', aria: say('Controles', 'Controls') }),
    button('center', say('Centrar', 'Center'), actions.center, w - 228, 12, 95, 46),
    text(title, portrait ? 12 : 184, portrait ? 68 : 9, portrait ? w - 24 : w - 425, 50, 'title')
  ];
  if (portrait) items[1].y -= bottom;
  if (page)
    items.push(
      button('capture', 'PNG', actions.capture, 68, h - 62 - bottom, 65, 48, {
        aria: say('Guardar imagen PNG', 'Save PNG image')
      })
    );
  if (status || message) {
    const n = Math.min(w - right - 36, 560),
      y = status ? cy - 28 : h - bottom - 125;
    items.push(
      { kind: 'plate', x: center - n / 2, y, w: n, h: 54 },
      text(status || message, center - n / 2 + 14, y + 3, n - 28, 48)
    );
  }
  if (show) {
    const step = (i) => actions.show(pages[(index + i + pages.length) % pages.length].id);
    items.push(
      { kind: 'plate', x: px - 5, y: py - 5, w: panelW + 10, h: ph + 10 },
      button('prev', '‹', () => step(-1), px + 5, py + 5, 43, 46),
      button('pages', page.label, actions.choose, px + 54, py + 5, panelW - 108, 46, {
        detail: index + 1 + ' / ' + pages.length
      }),
      button('next', '›', () => step(1), px + panelW - 48, py + 5, 43, 46)
    );
    const cols = portrait ? 2 : 1,
      rows = Math.ceil(page.items.length / cols);
    if (rows)
      items.push(
        ...grid(page.items, { x: px + 5, y: py + 59, w: panelW - 10, h: Math.min(ph - 64, rows * 60 - 6) }, cols, 6)
      );
  }
  return { items, right, bottom };
}
