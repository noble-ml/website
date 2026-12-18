// Homepage showcase: three tabs, three items each. It steps forward on its own while on
// screen, waits while hovered or focused, and stops for good once someone picks something.
(() => {
  const root = document.querySelector('[data-show]');
  if (!root) return;

  const STEP = 5000;
  const tabs = [...root.querySelectorAll('.show-tab')];
  const groups = [...root.querySelectorAll('.show-panel')].map((panel) => ({
    panel,
    items: [...panel.querySelectorAll('.show-item')],
    slides: [...panel.querySelectorAll('.show-slide')],
  }));

  let group = 0;
  let item = 0;
  let elapsed = 0;
  let last = 0;
  let raf = 0;
  let auto = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = false;
  let hovered = false;
  let focused = false;

  const fill = (part) => tabs[group].style.setProperty('--fill-p', ((item + part) / groups[group].items.length).toFixed(4));

  const show = (g, i) => {
    group = g;
    item = i;
    elapsed = 0;
    tabs.forEach((tab, n) => {
      tab.setAttribute('aria-selected', n === g);
      tab.tabIndex = n === g ? 0 : -1;
      groups[n].panel.hidden = n !== g;
    });
    groups[g].items.forEach((el, n) => {
      el.classList.toggle('on', n === i);
      el.querySelector('button').setAttribute('aria-expanded', n === i);
      groups[g].slides[n].classList.toggle('on', n === i);
    });
    fill(auto ? 0 : 1);
    document.dispatchEvent(new Event('av:sync'));
  };

  const tick = (now) => {
    elapsed += now - last;
    last = now;
    if (elapsed >= STEP) {
      if (item + 1 < groups[group].items.length) show(group, item + 1);
      else show((group + 1) % groups.length, 0);
    } else fill(elapsed / STEP);
    raf = requestAnimationFrame(tick);
  };

  const sync = () => {
    const run = auto && visible && !hovered && !focused;
    if (run && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const pick = (g, i) => {
    auto = false;
    sync();
    show(g, i);
  };

  tabs.forEach((tab, g) => {
    tab.addEventListener('click', () => pick(g, 0));
    tab.addEventListener('keydown', (e) => {
      const to = { ArrowRight: g + 1, ArrowLeft: g - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = (to + tabs.length) % tabs.length;
      pick(next, 0);
      tabs[next].focus();
    });
  });
  groups.forEach(({ items }, g) => items.forEach((el, i) => el.querySelector('button').addEventListener('click', () => pick(g, i))));

  root.addEventListener('pointerenter', (e) => { hovered = e.pointerType === 'mouse'; sync(); });
  root.addEventListener('pointerleave', () => { hovered = false; sync(); });
  root.addEventListener('focusin', () => { focused = true; sync(); });
  root.addEventListener('focusout', (e) => { focused = root.contains(e.relatedTarget); sync(); });
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }, { threshold: 0.3 }).observe(root);

  show(0, 0);
})();
