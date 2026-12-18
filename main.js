// On the web these pages have clean addresses (/models/ponder-01). Opened straight from a
// folder there is no server to resolve them, so point the links at the files instead.
if (location.protocol === 'file:') {
  document.querySelectorAll('a[href*="models/"]').forEach((a) => {
    a.setAttribute('href', a.getAttribute('href').replace(/models\/$/, 'models/index.html').replace(/models\/ponder-01$/, 'models/ponder-01.html'));
  });
}

// Split headings into words so they can blur in one at a time.
document.querySelectorAll('.split').forEach((el) => {
  const words = el.textContent.trim().split(/\s+/);
  el.setAttribute('aria-label', el.textContent.trim());
  el.innerHTML = words
    .map((word, i) => `<span class="word" aria-hidden="true" style="--i:${i}">${word}</span>`)
    .join(' ');
});

// Split big wordmarks into letters so they can rise one by one.
document.querySelectorAll('.split-chars').forEach((el) => {
  el.innerHTML = [...el.textContent.trim()]
    .map((c, i) => `<span class="char" style="--i:${i}">${c}</span>`)
    .join('');
});

const observer = new IntersectionObserver(
  (entries) =>
    entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting) {
        target.classList.add('in');
        observer.unobserve(target);
      }
    }),
  { threshold: 0.14 }
);
document.querySelectorAll('.reveal, .split, .split-chars').forEach((el) => observer.observe(el));

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const artPanels = document.querySelectorAll('[data-art]');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// --p runs from about 0 (panel centred) towards 1 as it scrolls up and away.
function scrollMotion() {
  artPanels.forEach((panel) => {
    const rect = panel.getBoundingClientRect();
    const p = (innerHeight * 0.5 - (rect.top + rect.height / 2)) / innerHeight;
    panel.style.setProperty('--p', clamp(p, -1, 1).toFixed(3));
  });
  ticking = false;
}

let ticking = false;
if (!reduceMotion) {
  addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        requestAnimationFrame(scrollMotion);
        ticking = true;
      }
    },
    { passive: true }
  );
  scrollMotion();

  // Shapes lean gently toward the pointer.
  if (matchMedia('(pointer: fine)').matches) {
    artPanels.forEach((panel) => {
      panel.addEventListener('pointermove', (e) => {
        const rect = panel.getBoundingClientRect();
        panel.style.setProperty('--mx', (((e.clientX - rect.left) / rect.width) * 2 - 1).toFixed(3));
        panel.style.setProperty('--my', (((e.clientY - rect.top) / rect.height) * 2 - 1).toFixed(3));
      });
      panel.addEventListener('pointerleave', () => {
        panel.style.setProperty('--mx', 0);
        panel.style.setProperty('--my', 0);
      });
    });
  }
}

// ---------- Nav: dropdowns on desktop, full-screen sheet on mobile ----------
const nav = document.querySelector('[data-nav]');
if (nav) {
  const desktop = matchMedia('(min-width: 901px)');
  const items = [...nav.querySelectorAll('.menu-item')].filter((item) => item.querySelector('.menu-panel'));
  const toggle = nav.querySelector('.nav-toggle');
  let lastPointer = '';

  const setOpen = (item, open) => {
    item.classList.toggle('open', open);
    item.querySelector('.menu-trigger').setAttribute('aria-expanded', open);
  };
  const closeAll = (except) => items.forEach((item) => item !== except && setOpen(item, false));

  items.forEach((item) => {
    const trigger = item.querySelector('.menu-trigger');
    let closeTimer;
    trigger.addEventListener('pointerdown', (e) => (lastPointer = e.pointerType));
    trigger.addEventListener('click', () => {
      // A mouse on desktop already opened it on hover, so clicking keeps it open.
      const open = desktop.matches && lastPointer === 'mouse' ? true : !item.classList.contains('open');
      if (desktop.matches) closeAll(item);
      setOpen(item, open);
      lastPointer = '';
    });
    item.addEventListener('pointerenter', (e) => {
      if (!desktop.matches || e.pointerType !== 'mouse') return;
      clearTimeout(closeTimer);
      closeAll(item);
      setOpen(item, true);
    });
    item.addEventListener('pointerleave', (e) => {
      if (!desktop.matches || e.pointerType !== 'mouse') return;
      closeTimer = setTimeout(() => setOpen(item, false), 180);
    });
    item.addEventListener('focusout', (e) => {
      if (desktop.matches && !item.contains(e.relatedTarget)) setOpen(item, false);
    });
  });

  const setSheet = (open) => {
    nav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open);
    document.documentElement.classList.toggle('lock', open);
    if (open) nav.style.setProperty('--sheet-h', `${innerHeight - nav.getBoundingClientRect().bottom}px`);
    else closeAll();
  };
  toggle.addEventListener('click', () => setSheet(!nav.classList.contains('open')));
  desktop.addEventListener('change', () => setSheet(false));
  nav.querySelectorAll('.menu a').forEach((a) => a.addEventListener('click', () => setSheet(false)));

  document.addEventListener('click', (e) => {
    if (desktop.matches && !e.target.closest('.menu-item')) closeAll();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = items.find((item) => item.classList.contains('open'));
    if (nav.classList.contains('open')) {
      setSheet(false);
      toggle.focus();
    } else if (open) {
      closeAll();
      open.querySelector('.menu-trigger').focus();
    }
  });

  const onScroll = () => nav.classList.toggle('scrolled', nav.getBoundingClientRect().top <= 0 && scrollY > 10);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

// ---------- Filter chips (blog categories, career teams) ----------
document.querySelectorAll('[data-filter-group]').forEach((group) => {
  const chips = [...group.querySelectorAll('[data-filter]')];
  const items = [...group.querySelectorAll('[data-filter-items] [data-cat]')];
  const empty = group.querySelector('.empty');

  const apply = (cat, animate) => {
    chips.forEach((chip) => chip.setAttribute('aria-pressed', chip.dataset.filter === cat));
    let n = 0;
    items.forEach((item) => {
      const show = cat === 'all' || item.dataset.cat === cat;
      item.classList.toggle('filtered-out', !show);
      item.classList.remove('pop');
      if (show && animate) {
        item.classList.add('in');
        void item.offsetWidth; // restart the entrance animation
        item.style.setProperty('--n', n++);
        item.classList.add('pop');
      }
    });
    if (empty) empty.hidden = items.some((item) => !item.classList.contains('filtered-out'));
  };

  chips.forEach((chip) =>
    chip.addEventListener('click', () => {
      apply(chip.dataset.filter, !reduceMotion);
      const url = new URL(location.href);
      if (chip.dataset.filter === 'all') url.searchParams.delete('cat');
      else url.searchParams.set('cat', chip.dataset.filter);
      history.replaceState(null, '', url);
    })
  );

  const initial = new URLSearchParams(location.search).get('cat');
  if (initial && chips.some((chip) => chip.dataset.filter === initial)) apply(initial, false);
});

// ---------- Articles: reading progress + copy link ----------
const progress = document.querySelector('[data-progress]');
if (progress) {
  const article = document.querySelector('article');
  const update = () => {
    const rect = article.getBoundingClientRect();
    const read = clamp((innerHeight * 0.4 - rect.top) / (rect.height - innerHeight * 0.6), 0, 1);
    progress.style.setProperty('--read', read.toFixed(4));
  };
  addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  update();
}

document.querySelectorAll('[data-copy]').forEach((button) =>
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = 'Link copied';
    } catch {
      button.textContent = 'Copy failed';
    }
    button.classList.add('done');
    setTimeout(() => {
      button.textContent = 'Copy link';
      button.classList.remove('done');
    }, 1800);
  })
);
