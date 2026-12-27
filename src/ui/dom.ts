/** Small helpers that only touch the page where something really changed. */

export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

export function setAttr(el: Element, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

const mounted = new WeakMap<Element, { html: string; el: Element }[]>();

/**
 * Shows a list of fragments (one root element each) inside a container. Elements
 * whose fragment is unchanged stay in place; only the others are created.
 */
export function reconcile(container: Element, fragments: string[]): void {
  const before = mounted.get(container) ?? [];
  if (before.length === fragments.length && before.every((b, i) => b.html === fragments[i])) return;
  const pool = new Map<string, Element[]>();
  for (const { html, el } of before) {
    const same = pool.get(html);
    if (same) same.push(el);
    else pool.set(html, [el]);
  }
  const kept = fragments.map((html) => pool.get(html)?.shift() ?? null);
  for (const unused of pool.values()) unused.forEach((el) => el.remove());

  // Parsing all the new fragments at once is much faster than one by one.
  const parser = container.cloneNode(false) as Element;
  parser.innerHTML = fragments.filter((_, i) => !kept[i]).join('');
  const created = [...parser.children];
  let next = 0;
  let cursor = container.firstElementChild;
  const after = fragments.map((html, i) => {
    const el = kept[i] ?? created[next++];
    if (el === cursor) cursor = cursor.nextElementSibling;
    else container.insertBefore(el, cursor);
    return { html, el };
  });
  mounted.set(container, after);
}
