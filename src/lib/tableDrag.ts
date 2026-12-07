// Geser hanya tabel yang memang meluap; tabel dapat muncul setelah navigasi atau di dialog.
export function installTableDrag(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};

  type Drag = { pointerId: number; scroller: HTMLElement; x: number; y: number; left: number; moved: boolean };
  let drag: Drag | null = null;
  let suppressClick = false;
  let clearClickTimer: number | undefined;
  let hovered: HTMLElement | null = null;
  const interactive = 'a, button, input, select, textarea, label, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [draggable="true"]';

  function scrollerFor(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof win!.Element)) return null;
    const table = target.closest('table');
    if (!table) return null;
    for (let el = table.parentElement; el && el !== doc.body; el = el.parentElement) {
      const overflow = win!.getComputedStyle(el).overflowX;
      if ((overflow === 'auto' || overflow === 'scroll') && el.scrollWidth > el.clientWidth + 1) return el;
    }
    return null;
  }

  function hover(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || drag) return;
    const target = event.target;
    const next = target instanceof win!.Element && !target.closest(interactive) ? scrollerFor(target) : null;
    if (hovered !== next) {
      hovered?.classList.remove('table-drag-ready');
      hovered = next;
      hovered?.classList.add('table-drag-ready');
    }
  }
  function down(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !event.isPrimary) return;
    suppressClick = false;
    win!.clearTimeout(clearClickTimer);
    const target = event.target;
    if (!(target instanceof win!.Element) || target.closest(interactive)) return;
    const scroller = scrollerFor(target);
    if (!scroller) return;
    drag = { pointerId: event.pointerId, scroller, x: event.clientX, y: event.clientY, left: scroller.scrollLeft, moved: false };
  }
  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) <= 6 || Math.abs(dx) <= Math.abs(event.clientY - drag.y)) return;
      drag.moved = true;
      drag.scroller.classList.add('table-drag-active');
      doc.getSelection()?.removeAllRanges();
    }
    event.preventDefault();
    drag.scroller.scrollLeft = drag.left - dx;
  }
  function finish(event?: PointerEvent) {
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    drag.scroller.classList.remove('table-drag-active');
    if (drag.moved && event?.type === 'pointerup') {
      suppressClick = true;
      clearClickTimer = win!.setTimeout(() => { suppressClick = false; }, 0);
    }
    drag = null;
  }
  function click(event: MouseEvent) {
    if (suppressClick && event.detail !== 0) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }
  function nativeDrag(event: DragEvent) {
    if (drag) event.preventDefault();
  }
  function blur() {
    finish();
    hovered?.classList.remove('table-drag-ready');
    hovered = null;
  }

  doc.addEventListener('pointerover', hover);
  doc.addEventListener('pointerdown', down);
  win.addEventListener('pointermove', move, { passive: false });
  win.addEventListener('pointerup', finish);
  win.addEventListener('pointercancel', finish);
  win.addEventListener('blur', blur);
  doc.addEventListener('click', click, true);
  doc.addEventListener('dragstart', nativeDrag);
  return () => {
    blur();
    win.clearTimeout(clearClickTimer);
    doc.removeEventListener('pointerover', hover);
    doc.removeEventListener('pointerdown', down);
    win.removeEventListener('pointermove', move);
    win.removeEventListener('pointerup', finish);
    win.removeEventListener('pointercancel', finish);
    win.removeEventListener('blur', blur);
    doc.removeEventListener('click', click, true);
    doc.removeEventListener('dragstart', nativeDrag);
  };
}
