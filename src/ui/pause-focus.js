// Keep keyboard focus within the in-game pause/settings dialog.
export function createPauseFocus(doc) {
  let previous = null;
  const modal = () => doc.getElementById('modal');
  const controls = () => [...(modal()?.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? [])].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  return {
    capture() {
      const active = doc.activeElement;
      if (!modal()?.contains(active)) previous = active && active !== doc.body ? active : doc.getElementById('menuButton');
    },
    focus() { controls()[0]?.focus({preventScroll:true}); },
    trap(event) {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const items = controls();
      if (!items.length) { event.preventDefault(); return; }
      const index = items.indexOf(doc.activeElement);
      if (index < 0 || (!event.shiftKey && index === items.length - 1) || (event.shiftKey && index === 0)) {
        event.preventDefault();
        items[event.shiftKey ? items.length - 1 : 0].focus();
      }
    },
    restore() { const target = previous; previous = null; if (target?.isConnected && !target.disabled) target.focus({preventScroll:true}); }
  };
}
