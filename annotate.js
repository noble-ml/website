// Draws tracked detection boxes over footage and photos. Markup:
//   <span class="av" data-av="port"><video|img><canvas></canvas></span>
// data-poi="door" in place of data-av draws a point of interest and the way to it.
// Tracks and points come from tracks.js; videos only play while they are on screen.
(() => {
  const ACCENT = '#ff5a1f';
  const FONT = '500 11px "Geist Mono", ui-monospace, Menlo, monospace';
  const toggles = [...document.querySelectorAll('[data-av-toggle]')];
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const boxAt = ({ t, b }, now) => {
    if (t.length === 1) return b[0];
    if (now < t[0] || now > t[t.length - 1]) return null;
    let i = 1;
    while (i < t.length - 1 && t[i] < now) i++;
    const k = (now - t[i - 1]) / (t[i] - t[i - 1] || 1);
    return b[i].map((v, n) => b[i - 1][n] + (v - b[i - 1][n]) * k);
  };

  const views = [...document.querySelectorAll('.av')].map((el) => {
    const media = el.querySelector('video, img');
    const canvas = el.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const video = media.tagName === 'VIDEO' ? media : null;
    const counts = {};
    const tracks = (window.TRACKS[el.dataset.av] || []).map((track) => {
      counts[track.l] = (counts[track.l] || 0) + 1;
      return { ...track, name: `${track.l} ${String(counts[track.l]).padStart(2, '0')}` };
    });
    const poi = window.POIS[el.dataset.poi];
    let progress = paused ? 1 : 0;
    const labels = !el.classList.contains('research-bg');
    let onScreen = false;
    let looping = false;

    // The route draws itself towards the point, then the point and its label appear.
    const drawPoi = (p, w) => {
      const line = [p[0]];
      for (let n = 0; n < p.length - 1; n++) {
        const [a, b, c, d] = [p[n - 1] || p[n], p[n], p[n + 1], p[n + 2] || p[n + 1]];
        for (let k = 1; k <= 16; k++) {
          const t = k / 16;
          line.push([0, 1].map((i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3)));
        }
      }
      const route = line.slice(0, Math.max(2, Math.ceil(line.length * progress)));
      ctx.lineCap = ctx.lineJoin = 'round';
      [['rgba(12, 12, 12, 0.55)', 7], ['#fff', 3]].forEach(([color, width]) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        route.forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.stroke();
      });
      if (progress < 1) return;
      const [x, y] = p[p.length - 1];
      const dot = (r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
      dot(13, '#fff');
      dot(10, ACCENT);
      dot(3.5, '#fff');
      const tw = ctx.measureText(poi.name).width + 14;
      const lx = Math.max(6, Math.min(w - tw - 6, x - tw / 2));
      ctx.fillStyle = ACCENT;
      ctx.fillRect(lx, y - 43, tw, 22);
      ctx.fillStyle = '#0c0c0c';
      ctx.fillText(poi.name, lx + 7, y - 31.5);
    };

    const draw = (now) => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const mw = video ? video.videoWidth || 1920 : media.naturalWidth;
      const mh = video ? video.videoHeight || 1080 : media.naturalHeight;
      if (!w || !h || !mw) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // Same maths as object-fit: cover, including object-position
      const scale = Math.max(w / mw, h / mh);
      const [px, py] = getComputedStyle(media).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
      const ox = (w - mw * scale) * px;
      const oy = (h - mh * scale) * py;
      const sx = (mw * scale) / 1e4;
      const sy = (mh * scale) / 1e4;

      ctx.font = FONT;
      ctx.textBaseline = 'middle';
      const taken = [];
      const shown = [];
      tracks.forEach((track) => {
        const b = boxAt(track, now);
        if (!b) return;
        const x = ox + b[0] * sx;
        const y = oy + b[1] * sy;
        const bw = b[2] * sx;
        const bh = b[3] * sy;
        if (x + bw < 0 || x > w || y + bh < 0 || y > h) return;
        shown.push({ track, x, y, bw, bh });
        ctx.globalAlpha = track.t.length > 1 ? Math.min(1, (now - track.t[0]) / 0.25 + (track.t[0] === 0 ? 1 : 0)) : 1;
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = bw < 24 ? 1 : 1.5;
        ctx.strokeRect(x, y, bw, bh);
      });
      ctx.globalAlpha = 1;
      if (poi) drawPoi(poi.path.map(([x, y]) => [ox + x * sx, oy + y * sy]), w);
      if (!labels) return;
      // Biggest boxes get labels first; a label that would cover another is left out
      shown.sort((a, b) => b.bw * b.bh - a.bw * a.bh).forEach(({ track, x, y, bw }) => {
        const tw = ctx.measureText(track.name).width + 10;
        if (bw < 26 || (w < 420 && bw < 46) || taken.length > 11) return;
        const lx = Math.max(0, Math.min(w - tw, x - 0.75));
        const ly = y - 18 < 0 ? Math.max(0, y) : y - 18;
        if (taken.some((r) => lx < r[0] + r[2] + 3 && lx + tw + 3 > r[0] && ly < r[1] + 21 && ly + 21 > r[1])) return;
        taken.push([lx, ly, tw]);
        ctx.fillStyle = ACCENT;
        ctx.fillRect(lx, ly, tw, 18);
        ctx.fillStyle = '#0c0c0c';
        ctx.fillText(track.name, lx + 5, ly + 9.5);
      });
    };

    const redraw = () => draw(video ? video.currentTime : 0);
    const frame = () => {
      if (!looping) return;
      redraw();
      requestAnimationFrame(frame);
    };
    let growing = 0;
    const grow = (from) => {
      progress = Math.min(1, (performance.now() - from) / 900);
      redraw();
      growing = progress < 1 ? requestAnimationFrame(() => grow(from)) : 0;
    };
    let active = false;
    const sync = () => {
      const slide = el.closest('.show-slide');
      const seen = onScreen && (!slide || slide.classList.contains('on'));
      if (poi && seen !== active) {
        active = seen;
        cancelAnimationFrame(growing);
        if (seen && !paused) grow(performance.now());
        else { progress = 1; redraw(); }
      }
      if (!video) return;
      const run = seen && !paused;
      if (run && !looping) {
        looping = true;
        video.play().catch(() => {});
        requestAnimationFrame(frame);
      } else if (!run && looping) {
        looping = false;
        video.pause();
      }
    };

    new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync(); }, { rootMargin: '80px' }).observe(el);
    new ResizeObserver(redraw).observe(el);
    media.addEventListener(video ? 'loadeddata' : 'load', redraw);
    document.fonts.ready.then(redraw);
    return { sync };
  });

  const syncAll = () => {
    views.forEach((view) => view.sync());
    toggles.forEach((button) => {
      button.classList.toggle('paused', paused);
      button.setAttribute('aria-label', paused ? 'Play video' : 'Pause video');
    });
  };
  toggles.forEach((button) => button.addEventListener('click', () => { paused = !paused; syncAll(); }));
  document.addEventListener('av:sync', syncAll);
  syncAll();
})();
