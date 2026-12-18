// Ponder 01 hero: a live detection stage. Objects pop in, a scan beam sweeps across and
// Ponder 01 boxes everything it passes. Afterwards objects can be dragged (boxes track them)
// and clicking empty space drops a new object for Ponder 01 to find.
(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const NS = 'http://www.w3.org/2000/svg';
  const W = 1280;
  const H = 640;

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const backOut = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
  const svgEl = (tag, attrs, parent) => {
    const node = document.createElementNS(NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  };

  // ---------- Heading ----------
  const title = document.querySelector('[data-chars]');
  if (title) {
    const text = title.textContent.trim();
    title.setAttribute('aria-label', text);
    title.innerHTML = [...text]
      .map((c, i) => `<span class="char" aria-hidden="true" style="--i:${i}">${c}</span>`)
      .join('');
    requestAnimationFrame(() => requestAnimationFrame(() => title.classList.add('in')));
    setTimeout(() => title.classList.add('settled'), 1600);

    // The word leans into fast pointer movement, then springs back upright.
    if (!reduceMotion && finePointer) {
      const hero = title.closest('section');
      let lastX = null;
      let lean = 0;
      let push = 0;
      let raf = 0;
      const tick = () => {
        push *= 0.85;
        lean += (push - lean) * 0.2;
        title.style.setProperty('--lean', `${lean.toFixed(2)}deg`);
        raf = Math.abs(lean) > 0.05 || Math.abs(push) > 0.05 ? requestAnimationFrame(tick) : 0;
      };
      hero.addEventListener('pointermove', (e) => {
        if (lastX !== null) push = clamp(push - (e.clientX - lastX) * 0.5, -16, 16);
        lastX = e.clientX;
        if (!raf) raf = requestAnimationFrame(tick);
      });
      hero.addEventListener('pointerleave', () => (lastX = null));
    }
  }

  // ---------- Detection stage ----------
  const stage = document.querySelector('[data-stage]');
  if (!stage) return;

  const svg = stage.querySelector('svg');
  const objLayer = svg.querySelector('.objects');
  const boxLayer = svg.querySelector('.boxes');
  const beam = svg.querySelector('.beam');
  const scanned = svg.querySelector('.scanned-rect');
  const cross = {
    v: svg.querySelector('.cv'),
    h: svg.querySelector('.ch'),
    dot: svg.querySelector('.cd'),
    tag: svg.querySelector('.ct'),
    text: svg.querySelector('.ct text'),
  };
  const countEl = stage.querySelector('[data-count]');
  const latencyEl = stage.querySelector('[data-latency]');
  stage.querySelector('[data-hint]').textContent = finePointer
    ? 'Drag an object · click anywhere to add one'
    : 'Drag an object · tap to add one';

  // The two big slate discs; objects on top of them are drawn in mist so they stay visible.
  const discs = [{ x: 280, y: 320, r: 240 }, { x: 1000, y: 320, r: 240 }];
  const onDisc = (x, y) => discs.some((d) => Math.hypot(x - d.x, y - d.y) < d.r);
  const NAMES = { circle: 'orb', tile: 'tile', pill: 'capsule' };

  const objects = [];
  let unitsPerPx = 1;
  let tagScale = 1; // labels shrink a little on small panels
  const view = { x0: 0, y0: 0, x1: W, y1: H }; // the part of the viewBox left after slice-cropping
  const measure = () => {
    const m = svg.getScreenCTM();
    if (!m || !m.a) return;
    const r = svg.getBoundingClientRect();
    unitsPerPx = 1 / m.a;
    tagScale = unitsPerPx * clamp(r.width / 900, 0.72, 1);
    view.x0 = Math.max(0, (r.left - m.e) * unitsPerPx);
    view.x1 = Math.min(W, (r.right - m.e) * unitsPerPx);
    view.y0 = Math.max(0, (r.top - m.f) * unitsPerPx);
    view.y1 = Math.min(H, (r.bottom - m.f) * unitsPerPx);
  };
  const paint = (ob) => (ob.g.style.fill = onDisc(ob.x, ob.y) ? 'var(--mist)' : 'var(--slate)');

  function addObject(o, bornAt) {
    const g = svgEl('g', { class: 'obj' }, objLayer);
    let hw;
    let hh;
    if (o.kind === 'circle') {
      svgEl('circle', { r: o.r }, g);
      hw = hh = o.r;
    } else if (o.kind === 'tile') {
      svgEl('rect', { x: -o.r, y: -o.r, width: o.r * 2, height: o.r * 2, rx: o.r * 0.28, transform: `rotate(${o.rot})` }, g);
      const a = (o.rot * Math.PI) / 180;
      hw = hh = o.r * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) * 0.94;
    } else {
      svgEl('rect', { x: -o.r * 1.5, y: -o.r * 0.75, width: o.r * 3, height: o.r * 1.5, rx: o.r * 0.75 }, g);
      hw = o.r * 1.5;
      hh = o.r * 0.75;
    }
    const ob = {
      ...o,
      g,
      hw,
      hh,
      bornAt,
      ry: o.y,
      ds: 1, // drag scale
      bobK: 1,
      phase: Math.random() * Math.PI * 2,
      amp: o.main ? 10 : 3 + Math.random() * 3,
      box: null,
      detectAt: null,
      dieAt: null,
      jitter: 0,
      jitterAt: 0,
    };
    paint(ob);
    objects.push(ob);
    return ob;
  }

  function detect(ob, now) {
    if (ob.box) return;
    const g = svgEl('g', { class: 'dbox' }, boxLayer);
    const outline = svgEl('rect', { class: 'outline', rx: 4, 'vector-effect': 'non-scaling-stroke' }, g);
    const brackets = svgEl('path', { class: 'brackets', 'vector-effect': 'non-scaling-stroke' }, g);
    const tag = svgEl('g', { class: 'tag' }, g);
    const bg = svgEl('rect', { height: 24, rx: 5 }, tag);
    const text = svgEl('text', { x: 8, y: 16.5 }, tag);
    text.textContent = `${ob.label} ${ob.conf.toFixed(1)}%`;
    const tagW = text.getComputedTextLength() + 16;
    bg.setAttribute('width', tagW);
    ob.box = { g, outline, brackets, tag, text, tagW, at: now, x: ob.x, y: ob.ry, shown: '' };
  }

  function kill(ob, now) {
    if (!ob.dieAt) ob.dieAt = now;
  }

  // ---------- Intro timeline ----------
  const t0 = performance.now();
  const SCAN_START = t0 + 1500;
  const SCAN_LEN = 1300;
  let scanning = !reduceMotion;

  [
    { kind: 'circle', x: 640, y: 320, r: 78, label: 'object', conf: 99.6, main: true },
    { kind: 'circle', x: 250, y: 205, r: 30, label: 'pebble', conf: 97.8 },
    { kind: 'tile', x: 1010, y: 190, r: 30, rot: 18, label: 'tile', conf: 98.1 },
    { kind: 'pill', x: 960, y: 450, r: 32, label: 'capsule', conf: 96.4 },
    { kind: 'circle', x: 540, y: 520, r: 20, label: 'pebble', conf: 95.3 },
  ].forEach((o, i) => {
    const ob = addObject({ ...o, seed: true }, reduceMotion ? t0 : t0 + 650 + [3, 0, 1, 2, 4][i] * 110);
    if (reduceMotion) ob.detectAt = t0;
  });

  if (reduceMotion) {
    scanned.setAttribute('width', W);
    stage.classList.add('stage-live', 'stage-ready');
  } else {
    setTimeout(() => stage.classList.add('stage-live'), 1200);
  }

  // ---------- Render loop ----------
  let lastCount = -1;

  function frame(now) {
    if (scanning && now >= SCAN_START) {
      stage.classList.add('scanning');
      const t = clamp((now - SCAN_START) / SCAN_LEN, 0, 1);
      const bx = -40 + easeInOut(t) * (W + 80);
      beam.setAttribute('transform', `translate(${bx.toFixed(1)} 0)`);
      scanned.setAttribute('width', Math.max(0, bx));
      objects.forEach((ob) => {
        if (!ob.box && bx >= ob.x - ob.hw) detect(ob, now);
      });
      if (t >= 1) {
        scanning = false;
        stage.classList.remove('scanning');
        stage.classList.add('stage-ready');
        scanned.setAttribute('width', W);
      }
    }

    for (let i = objects.length - 1; i >= 0; i--) {
      const ob = objects[i];
      const age = now - ob.bornAt;

      let pop = age <= 0 ? 0 : reduceMotion ? 1 : age < 700 ? backOut(age / 700) : 1;
      if (ob.dieAt) {
        const d = (now - ob.dieAt) / 350;
        if (d >= 1) {
          ob.g.remove();
          if (ob.box) ob.box.g.remove();
          objects.splice(i, 1);
          continue;
        }
        pop *= 1 - easeOut(d);
      }

      ob.ds += ((ob.dragging ? 1.08 : 1) - ob.ds) * 0.25;
      ob.bobK += ((ob.dragging ? 0 : 1) - ob.bobK) * 0.15;
      const bob = reduceMotion ? 0 : Math.sin(now * 0.0012 + ob.phase) * ob.amp * ob.bobK;
      ob.ry = ob.y + bob;
      ob.g.setAttribute('transform', `translate(${ob.x.toFixed(1)} ${ob.ry.toFixed(1)}) scale(${(pop * ob.ds).toFixed(3)})`);

      if (!ob.box && ob.detectAt !== null && now >= ob.detectAt) detect(ob, now);
      if (ob.box) drawBox(ob, now, pop);
    }

    const count = objects.filter((o) => o.box && !o.dieAt).length;
    if (count !== lastCount) {
      countEl.textContent = count;
      if (lastCount >= 0) {
        countEl.classList.add('bump');
        setTimeout(() => countEl.classList.remove('bump'), 220);
      }
      lastCount = count;
    }
  }

  function drawBox(ob, now, pop) {
    const b = ob.box;
    // The box chases the object a little behind, so tracking reads as live.
    const follow = reduceMotion ? 1 : 0.32;
    b.x += (ob.x - b.x) * follow;
    b.y += (ob.ry - b.y) * follow;

    const t = reduceMotion ? 1 : clamp((now - b.at) / 650, 0, 1);
    const spread = (1 - easeOut(t)) * 46;
    const pad = (ob.main ? 30 : 12) + spread;
    const hw = ob.hw * ob.ds + pad;
    const hh = ob.hh * ob.ds + pad;
    const x0 = b.x - hw;
    const x1 = b.x + hw;
    const y0 = b.y - hh;
    const y1 = b.y + hh;
    const L = Math.min(26, hw * 0.55, hh * 0.55);

    b.g.style.opacity = (clamp(t * 2.5, 0, 1) * (ob.dieAt ? pop : 1)).toFixed(3);
    b.g.classList.toggle('hot', !!(ob.hot || ob.dragging));
    b.brackets.setAttribute(
      'd',
      `M${x0} ${y0 + L}V${y0}H${x0 + L}M${x1 - L} ${y0}H${x1}V${y0 + L}` +
        `M${x1} ${y1 - L}V${y1}H${x1 - L}M${x0 + L} ${y1}H${x0}V${y1 - L}`
    );
    b.outline.setAttribute('x', x0);
    b.outline.setAttribute('y', y0);
    b.outline.setAttribute('width', hw * 2);
    b.outline.setAttribute('height', hh * 2);
    b.outline.style.opacity = (clamp((t - 0.3) / 0.7, 0, 1) * 0.6).toFixed(3);

    // Label: pinned above the box (below if there's no room), drawn at a near-constant screen size.
    const u = tagScale;
    const tagW = b.tagW * u;
    let ty = y0 - 32 * u;
    if (ty < view.y0 + 44 * unitsPerPx) ty = y1 + 8 * u; // keep clear of the HUD pills
    const tx = clamp(x0, view.x0 + 6 * u, view.x1 - tagW - 6 * u);
    b.tag.setAttribute('transform', `translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${u.toFixed(3)})`);
    b.tag.style.opacity = clamp((t - 0.25) / 0.3, 0, 1).toFixed(3);

    // Confidence counts up on lock-on and flickers while the object is being moved.
    const ct = reduceMotion ? 1 : clamp((now - b.at - 150) / 700, 0, 1);
    if (ob.dragging && now - ob.jitterAt > 110) {
      ob.jitter = Math.random() * 1.4;
      ob.jitterAt = now;
    } else if (!ob.dragging) {
      ob.jitter *= 0.8;
    }
    const shown = `${ob.label} ${(ob.conf * easeOut(ct) - ob.jitter).toFixed(1)}%`;
    if (shown !== b.shown) b.text.textContent = b.shown = shown;
  }

  let running = false;
  let visible = false;
  const loop = (now) => {
    frame(now);
    if (visible) requestAnimationFrame(loop);
    else running = false;
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !running) {
      running = true;
      measure();
      requestAnimationFrame(loop);
    }
  }).observe(stage);
  addEventListener('resize', measure);

  setInterval(() => {
    if (visible) latencyEl.textContent = (3.4 + Math.random() * 1.1).toFixed(1);
  }, 450);

  // ---------- Interaction ----------
  const toSvg = (e) => {
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  };
  const objectAt = (target) => {
    const g = target.closest && target.closest('.obj');
    return g ? objects.find((o) => o.g === g && !o.dieAt) : null;
  };

  let drag = null;
  let press = null;

  function spawn(p) {
    const kinds = ['circle', 'tile', 'pill'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const now = performance.now();
    const ob = addObject(
      { kind, x: p.x, y: p.y, r: 16 + Math.random() * 22, rot: Math.round(Math.random() * 60 - 30), label: NAMES[kind], conf: 93 + Math.random() * 6.8 },
      now
    );
    ob.detectAt = now + (reduceMotion ? 0 : 260);
    if (!reduceMotion) {
      const ring = svgEl('circle', { class: 'ripple', cx: p.x, cy: p.y, r: 70, 'vector-effect': 'non-scaling-stroke' }, boxLayer);
      ring.addEventListener('animationend', () => ring.remove());
    }
    const extras = objects.filter((o) => !o.seed && !o.dieAt);
    if (extras.length > 10) kill(extras[0], now);
  }

  function aim(p) {
    cross.v.setAttribute('x1', p.x);
    cross.v.setAttribute('x2', p.x);
    cross.h.setAttribute('y1', p.y);
    cross.h.setAttribute('y2', p.y);
    cross.dot.setAttribute('cx', p.x);
    cross.dot.setAttribute('cy', p.y);
    const u = unitsPerPx;
    const tx = p.x + 14 * u + 74 * u > view.x1 ? p.x - (14 + 74) * u : p.x + 14 * u;
    const ty = p.y + 14 * u + 22 * u > view.y1 ? p.y - (14 + 22) * u : p.y + 14 * u;
    cross.tag.setAttribute('transform', `translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${u.toFixed(3)})`);
    cross.text.textContent = `${Math.round(p.x)}, ${Math.round(p.y)}`;
  }

  svg.addEventListener('pointerdown', (e) => {
    measure();
    const p = toSvg(e);
    const ob = objectAt(e.target);
    if (ob) {
      e.preventDefault();
      drag = { ob, dx: ob.x - p.x, dy: ob.y - p.y, id: e.pointerId };
      ob.dragging = true;
      ob.g.classList.add('dragging');
      svg.setPointerCapture(e.pointerId);
      if (!ob.box) detect(ob, performance.now());
      stage.classList.add('touched');
    } else {
      press = { x: e.clientX, y: e.clientY, p };
    }
  });

  svg.addEventListener('pointermove', (e) => {
    const p = toSvg(e);
    if (drag && e.pointerId === drag.id) {
      drag.ob.x = clamp(p.x + drag.dx, 0, W);
      drag.ob.y = clamp(p.y + drag.dy, 0, H);
      paint(drag.ob);
    } else {
      const hovered = objectAt(e.target);
      objects.forEach((o) => (o.hot = o === hovered));
    }
    if (e.pointerType === 'mouse') {
      stage.classList.add('aiming');
      aim(p);
    }
  });

  const release = (e) => {
    if (drag && e.pointerId === drag.id) {
      drag.ob.dragging = false;
      drag.ob.g.classList.remove('dragging');
      drag = null;
    }
  };
  svg.addEventListener('pointerup', (e) => {
    if (!drag && press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) {
      spawn(press.p);
      stage.classList.add('touched');
    }
    press = null;
    release(e);
  });
  svg.addEventListener('pointercancel', (e) => {
    press = null;
    release(e);
  });
  svg.addEventListener('pointerleave', () => {
    stage.classList.remove('aiming');
    if (!drag) objects.forEach((o) => (o.hot = false));
  });
})();
