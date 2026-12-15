/* Effects: pond ripple, Pour Scroll, React Bits style tilted spotlight cards and scroll-float titles, flashlight. Vanilla, no libraries. */
(() => {
  document.documentElement.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // Turn any CSS colour (oklch included) into [r, g, b].
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
  const PAPER = rgb(css('--color-paper'));
  const BONE = rgb(css('--color-ink'));

  // Run a loop only while its element is on screen.
  const whenVisible = (el, start, stop) => {
    new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()), { rootMargin: '120px' }).observe(el);
  };

  /* ---------------- Watermelon-style hero entrance ---------------- */
  const title = document.querySelector('[data-words]');
  if (title) {
    const words = title.textContent.trim().split(/\s+/);
    title.setAttribute('aria-label', title.textContent.trim());
    title.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true" style="--i:${i}">${w}</span>`).join(' ');
  }

  // Prompt line that types questions about the work.
  const typed = document.querySelector('[data-typed]');
  if (typed && !reduce) {
    const asks = ['how does the BP app work offline?', 'what did you ship to EC2?', 'show me the retina model', 'what does PromoAI cut?'];
    let a = 0, n = asks[0].length, dir = -1;
    const tick = () => {
      const s = asks[a];
      n += dir;
      typed.textContent = s.slice(0, n);
      let wait = dir > 0 ? 55 : 28;
      if (n >= s.length) { dir = -1; wait = 1800; }
      if (n <= 0) { dir = 1; a = (a + 1) % asks.length; wait = 300; }
      setTimeout(tick, wait);
    };
    setTimeout(tick, 2600);
  }

  // 3D parallax: hero layers drift with the pointer at their own depth.
  const par = document.querySelector('[data-parallax]');
  if (par && finePointer && !reduce) {
    const layers = [...par.querySelectorAll('[data-depth]')];
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; if (!raf) raf = requestAnimationFrame(step); });
    const step = () => {
      cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
      par.style.transform = `rotateY(${cx * 8}deg) rotateX(${-cy * 6}deg)`;
      layers.forEach((l) => { const d = +l.dataset.depth; l.style.transform = `translate3d(${cx * d}px, ${cy * d}px, ${d}px)`; });
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.001 ? requestAnimationFrame(step) : 0;
    };
  }

  /* ---------------- Pond ripple (wave equation on a small grid) ---------------- */
  class Pond {
    constructor(canvas, auto) {
      this.c = canvas; this.ctx = canvas.getContext('2d'); this.auto = auto;
      this.off = document.createElement('canvas'); this.octx = this.off.getContext('2d');
      this.scale = 4; this.damp = 0.982; this.on = false; this.t = 0;
      this.resize(); new ResizeObserver(() => this.resize()).observe(canvas);
      const drop = (e, big) => { const r = canvas.getBoundingClientRect(); const x = e.offsetX ?? e.clientX - r.left; const y = e.offsetY ?? e.clientY - r.top; this.drop(x / this.scale * (this.w / (canvas.clientWidth / this.scale)), y / this.scale * (this.h / (canvas.clientHeight / this.scale)), big ? 5 : 2, big ? 900 : 180); };
      let last = 0;
      canvas.addEventListener('pointermove', (e) => { const now = performance.now(); if (now - last > 40) { last = now; drop(e, false); } });
      canvas.addEventListener('pointerdown', (e) => drop(e, true));
      whenVisible(canvas, () => this.start(), () => this.stop());
    }
    resize() {
      const w = Math.max(32, Math.ceil(this.c.clientWidth / this.scale)), h = Math.max(32, Math.ceil(this.c.clientHeight / this.scale));
      if (w === this.w && h === this.h) return;
      this.w = w; this.h = h; this.a = new Float32Array(w * h); this.b = new Float32Array(w * h);
      this.off.width = w; this.off.height = h; this.img = this.octx.createImageData(w, h);
      this.c.width = this.c.clientWidth; this.c.height = this.c.clientHeight;
    }
    drop(x, y, r, s) {
      x |= 0; y |= 0;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const xx = x + i, yy = y + j;
        if (xx < 1 || yy < 1 || xx >= this.w - 1 || yy >= this.h - 1 || i * i + j * j > r * r) continue;
        this.a[yy * this.w + xx] += s * (1 - Math.sqrt(i * i + j * j) / (r + 1));
      }
    }
    step() {
      const { w, h, a, b, damp } = this;
      for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        b[i] = ((a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) * 0.5 - b[i]) * damp;
      }
      this.a = b; this.b = a;
    }
    draw() {
      const { w, h, a } = this, d = this.img.data;
      for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const dx = a[i - 1] - a[i + 1], dy = a[i - w] - a[i + w];
        const light = clamp((dx + dy) * 0.006, -1, 1);
        const glint = light > 0 ? light : 0;
        const k = clamp(0.06 + glint * 0.9 + light * 0.08, 0, 1);
        const p = i * 4;
        d[p] = PAPER[0] + (BONE[0] - PAPER[0]) * k;
        d[p + 1] = PAPER[1] + (BONE[1] - PAPER[1]) * k;
        d[p + 2] = PAPER[2] + (BONE[2] - PAPER[2]) * k;
        d[p + 3] = 255;
      }
      this.octx.putImageData(this.img, 0, 0);
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.drawImage(this.off, 0, 0, this.c.width, this.c.height);
    }
    loop = () => {
      if (!this.on) return;
      this.t++;
      if (this.auto && this.t % 70 === 0) this.drop(Math.random() * this.w, Math.random() * this.h * 0.8 + this.h * 0.1, 3, 500);
      this.step(); this.draw();
      requestAnimationFrame(this.loop);
    };
    start() { if (reduce || this.on) return; this.on = true; requestAnimationFrame(this.loop); }
    stop() { this.on = false; }
  }
  if (!reduce) document.querySelectorAll('[data-pond]').forEach((c) => new Pond(c, c.hasAttribute('data-pond-auto')));
  else document.querySelectorAll('[data-pond]').forEach((c) => { c.style.display = 'none'; });

  /* ---------------- Pour Scroll ---------------- */
  const pour = document.querySelector('[data-pour]');
  if (pour && !reduce) {
    const cv = pour.querySelector('[data-pour-canvas]'), ctx = cv.getContext('2d');
    const lines = [...pour.querySelectorAll('.pour-line')];
    const N = 120; const hs = new Float32Array(N), vs = new Float32Array(N);
    const drops = [], bubbles = [];
    let W = 0, H = 0, dpr = 1, p = 0, lastY = scrollY, vel = 0, on = false, streamX = 0.5, aim = 0.5, t = 0;
    const fit = () => { dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    fit(); new ResizeObserver(fit).observe(cv);
    const ease = (x) => 1 - Math.pow(1 - x, 2.2);
    const progress = () => { const r = pour.getBoundingClientRect(); return clamp(-r.top / (r.height - innerHeight), 0, 1); };
    pour.addEventListener('pointermove', (e) => { aim = clamp(e.clientX / W, 0.15, 0.85); });

    const frame = () => {
      if (!on) return;
      t += 1 / 60;
      p = progress();
      const dy = scrollY - lastY; lastY = scrollY; vel += (dy - vel) * 0.2;
      streamX += (aim - streamX) * 0.02;
      // level: empty until 0.06, full by 0.92
      const fill = ease(clamp((p - 0.06) / 0.86, 0, 1));
      const level = H * (1 - fill) + (fill >= 1 ? -40 : 0);
      const flowing = p > 0.02 && p < 0.95;
      const sx = streamX * W;
      const col = clamp(Math.round(streamX * (N - 1)), 1, N - 2);

      // surface springs (wave spreads sideways, splashes where the stream lands)
      if (flowing) { vs[col] += 1.6 + Math.abs(vel) * 0.05; vs[col - 1] += 0.8; vs[col + 1] += 0.8; }
      const slosh = clamp(vel * 0.04, -3, 3);
      for (let i = 0; i < N; i++) vs[i] += slosh * (i / (N - 1) - 0.5);
      for (let i = 0; i < N; i++) { vs[i] += -0.025 * hs[i] - 0.03 * vs[i]; hs[i] += vs[i]; }
      for (let k = 0; k < 4; k++) for (let i = 0; i < N; i++) {
        if (i > 0) vs[i - 1] += 0.2 * (hs[i] - hs[i - 1]);
        if (i < N - 1) vs[i + 1] += 0.2 * (hs[i] - hs[i + 1]);
      }
      if (flowing && Math.random() < 0.6) drops.push({ x: sx + (Math.random() - 0.5) * 14, y: level - 4, vx: (Math.random() - 0.5) * 5, vy: -2 - Math.random() * 5, r: 1.5 + Math.random() * 3 });
      if (fill > 0.05 && Math.random() < 0.25) bubbles.push({ x: Math.random() * W, y: H + 10, r: 1 + Math.random() * 3, s: 0.6 + Math.random() * 1.4 });

      ctx.clearRect(0, 0, W, H);
      const bone = `rgb(${BONE})`, paper = `rgb(${PAPER})`;
      // stream: a wobbling column from the top edge to the surface
      if (flowing && level > 0) {
        const width = 16 + Math.sin(t * 9) * 2.5;
        ctx.fillStyle = bone; ctx.beginPath();
        ctx.moveTo(sx - width * 0.7, 0);
        for (let y = 0; y <= level; y += 12) ctx.lineTo(sx - width / 2 + Math.sin(y * 0.03 + t * 12) * 1.8, y);
        for (let y = level; y >= 0; y -= 12) ctx.lineTo(sx + width / 2 + Math.sin(y * 0.03 + t * 12 + 1) * 1.8, y);
        ctx.closePath(); ctx.fill();
      }
      // body of liquid
      if (fill > 0) {
        ctx.fillStyle = bone; ctx.beginPath(); ctx.moveTo(0, H);
        for (let i = 0; i < N; i++) {
          const x = (i / (N - 1)) * W;
          const wave = Math.sin(i * 0.22 + t * 2.4) * 3 + Math.sin(i * 0.07 - t * 1.3) * 5;
          ctx.lineTo(x, level + hs[i] + wave * (1 - fill * 0.6));
        }
        ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
        // bubbles rise inside the liquid
        ctx.fillStyle = paper; ctx.globalAlpha = 0.14;
        for (let i = bubbles.length - 1; i >= 0; i--) {
          const b = bubbles[i]; b.y -= b.s; b.x += Math.sin((b.y + i) * 0.05) * 0.4;
          if (b.y < level + 6) { bubbles.splice(i, 1); continue; }
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // splash drops
      ctx.fillStyle = bone;
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i]; d.vy += 0.35; d.x += d.vx; d.y += d.vy;
        if (d.y > level + 8 || drops.length > 140) { drops.splice(i, 1); continue; }
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283); ctx.fill();
      }
      lines.forEach((l) => l.classList.toggle('is-in', p >= +l.dataset.at));
      requestAnimationFrame(frame);
    };
    whenVisible(pour, () => { if (!on) { on = true; lastY = scrollY; requestAnimationFrame(frame); } }, () => { on = false; });
  } else if (pour) {
    pour.querySelectorAll('.pour-line').forEach((l) => l.classList.add('is-in'));
  }

  /* ---------------- Scroll-float titles (letters pour in like liquid) ---------------- */
  const floats = [...document.querySelectorAll('[data-float]')];
  floats.forEach((h) => {
    const text = h.textContent;
    h.setAttribute('aria-label', text);
    h.innerHTML = text.split(' ').map((w) => `<span style="display:inline-block;white-space:nowrap" aria-hidden="true">${[...w].map((c) => `<span class="ch">${c}</span>`).join('')}</span>`).join(' ');
  });
  if (!reduce && floats.length) {
    let ticking = false;
    const update = () => {
      ticking = false;
      floats.forEach((h) => {
        const r = h.getBoundingClientRect();
        if (r.bottom < -100 || r.top > innerHeight + 100) return;
        const k = clamp((innerHeight * 0.92 - r.top) / (innerHeight * 0.45), 0, 1);
        h.querySelectorAll('.ch').forEach((c, i, all) => {
          const local = clamp(k * 1.6 - (i / all.length) * 0.6, 0, 1);
          const e = 1 - Math.pow(1 - local, 3);
          c.style.opacity = e.toFixed(3);
          c.style.transform = `translateY(${((1 - e) * 110).toFixed(1)}%) scaleY(${(1 + (1 - e) * 1.3).toFixed(3)}) scaleX(${(1 - (1 - e) * 0.3).toFixed(3)})`;
        });
      });
    };
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('resize', update); update();
  }

  /* ---------------- Tilted spotlight cards (physical hover) ---------------- */
  document.querySelectorAll('[data-card]').forEach((card) => {
    const body = card.querySelector('.card-body');
    card.querySelectorAll('[data-layer]').forEach((l) => l.style.setProperty('--layer', l.dataset.layer + 'px'));
    if (!finePointer || reduce) return;
    const s = { rx: 0, ry: 0, vx: 0, vy: 0, tx: 0, ty: 0, lift: 0, tl: 0, press: 0, tp: 0, glow: 0, tg: 0 };
    let raf = 0;
    const k = 0.09, damping = 0.72; // spring: stiffness and damping, like React Bits TiltedCard
    const step = () => {
      s.vx = (s.vx + (s.tx - s.rx) * k) * damping; s.rx += s.vx;
      s.vy = (s.vy + (s.ty - s.ry) * k) * damping; s.ry += s.vy;
      s.lift += (s.tl - s.lift) * 0.12; s.press += (s.tp - s.press) * 0.3; s.glow += (s.tg - s.glow) * 0.15;
      const scale = 1 + 0.04 * s.lift - 0.03 * s.press;
      body.style.transform = `translateZ(${(s.lift * 30 - s.press * 20).toFixed(1)}px) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      body.style.setProperty('--shadow-x', `${(-s.ry * 2).toFixed(1)}px`);
      body.style.setProperty('--shadow-y', `${(24 + s.rx * 2 + s.lift * 20 - s.press * 16).toFixed(1)}px`);
      card.style.setProperty('--lift', s.lift.toFixed(3));
      card.style.setProperty('--glow', s.glow.toFixed(3));
      const moving = Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.tl - s.lift) + Math.abs(s.tp - s.press) + Math.abs(s.tg - s.glow) > 0.002;
      raf = moving ? requestAnimationFrame(step) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      s.ty = (px - 0.5) * 22; s.tx = (0.5 - py) * 18; s.tl = 1; s.tg = 1;
      card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`); card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      kick();
    });
    card.addEventListener('pointerleave', () => { s.tx = 0; s.ty = 0; s.tl = 0; s.tp = 0; s.tg = 0; kick(); });
    card.addEventListener('pointerdown', () => { s.tp = 1; kick(); });
    addEventListener('pointerup', () => { s.tp = 0; kick(); });
  });

  /* ---------------- Flashlight ---------------- */
  // Labs: the lit copy of the rows shows only inside the light.
  const lamp = document.querySelector('[data-lamp]');
  if (lamp && !reduce) {
    const dim = lamp.querySelector('.lamp-dim'), lit = lamp.querySelector('[data-lamp-lit]');
    lit.innerHTML = dim.innerHTML; lit.querySelectorAll('[tabindex]').forEach((n) => n.removeAttribute('tabindex'));
    const box = lamp.querySelector('.lamp');
    let lx = 0.3, ly = 0.2, tx = lx, ty = ly, raf = 0;
    const step = () => {
      lx += (tx - lx) * 0.18; ly += (ty - ly) * 0.18;
      const r = box.getBoundingClientRect();
      lamp.style.setProperty('--lx', `${(lx * r.width).toFixed(1)}px`); lamp.style.setProperty('--ly', `${(ly * r.height).toFixed(1)}px`);
      const lr = lamp.getBoundingClientRect();
      lamp.style.setProperty('--px', `${(r.left - lr.left + lx * r.width).toFixed(1)}px`); lamp.style.setProperty('--py', `${(r.top - lr.top + ly * r.height).toFixed(1)}px`);
      raf = Math.abs(tx - lx) + Math.abs(ty - ly) > 0.0005 ? requestAnimationFrame(step) : 0;
    };
    const aimAt = (x, y) => { const r = box.getBoundingClientRect(); tx = (x - r.left) / r.width; ty = (y - r.top) / r.height; if (!raf) raf = requestAnimationFrame(step); };
    lamp.addEventListener('pointermove', (e) => aimAt(e.clientX, e.clientY));
    lamp.addEventListener('focusin', (e) => { const r = e.target.getBoundingClientRect(); aimAt(r.left + Math.min(220, r.width / 2), r.top + r.height / 2); });
    step();
  }

  // Global "Lights off" mode: the page goes dark except around the pointer.
  const toggle = document.querySelector('[data-torch-toggle]'), torch = document.querySelector('[data-torch]');
  if (toggle && torch) {
    const label = toggle.querySelector('[data-torch-label]');
    let tx = innerWidth / 2, ty = innerHeight / 2;
    const place = () => { torch.style.setProperty('--tx', tx + 'px'); torch.style.setProperty('--ty', ty + 'px'); };
    addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; if (document.documentElement.classList.contains('is-torch')) requestAnimationFrame(place); }, { passive: true });
    addEventListener('focusin', (e) => { if (!document.documentElement.classList.contains('is-torch') || e.target === toggle) return; const r = e.target.getBoundingClientRect(); tx = r.left + r.width / 2; ty = r.top + r.height / 2; place(); });
    toggle.addEventListener('click', () => {
      const on = document.documentElement.classList.toggle('is-torch');
      toggle.setAttribute('aria-pressed', String(on)); label.textContent = on ? 'Lights on' : 'Lights off'; place();
    });
  }
})();
