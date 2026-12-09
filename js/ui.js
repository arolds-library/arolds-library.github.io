/* Folio — shared interface pieces: covers, stars, shelf controls, popovers, sheets, toasts.
   Components render to strings; behaviour is attached once, here, through event delegation,
   and every change to a book flows back into the page through UI.syncBook(). */
(function () {
  'use strict';
  const F = window.Folio, U = F.util, M = F.motion, B = F.books, S = F.store;
  const UI = F.ui = {};
  const html = U.html;
  const CHECK = U.raw('<svg class="menu-check" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12l5 5 9-10"></path></svg>');
  const DOT = { read: '#225688', reading: '#668CA9', want: '#A9CBE0', dnf: '#FFFFFF' };
  UI.DOT = DOT;

  function overlays() { return document.getElementById('overlays'); }
  UI.isNarrow = function () { return window.matchMedia('(max-width: 860px)').matches; };

  /* Was the last interaction a key press? Decides whether an opened menu takes focus. */
  let keyboard = false;
  document.addEventListener('keydown', function (e) { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ' || e.key.indexOf('Arrow') === 0) keyboard = true; }, true);
  document.addEventListener('pointerdown', function () { keyboard = false; }, true);

  /* ---------- Covers ---------- */
  const loaded = new Set();
  document.addEventListener('load', function (e) {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.parentNode && img.parentNode.classList.contains('cover')) {
      loaded.add(img.getAttribute('src'));
      img.classList.add('is-loaded');
    }
  }, true);
  document.addEventListener('error', function (e) {
    const img = e.target;
    if (!(img && img.tagName === 'IMG' && img.parentNode && img.parentNode.classList && img.parentNode.classList.contains('cover'))) return;
    /* One more try before settling for the painted cover: a dropped connection should not cost a book its picture. */
    if (!img.dataset.retried) {
      img.dataset.retried = '1';
      const src = img.getAttribute('src');
      setTimeout(function () { if (img.isConnected) img.src = src; }, 700);
      return;
    }
    img.hidden = true;
  }, true);
  UI.cover = function (book, size, o) {
    o = o || {};
    const big = size === 'lg' || size === 'xl' || size === 'tile';
    const src = big ? book.cover : book.thumb;
    return html`<span class="cover cover--${size}" data-cover="${book.id}" style="--c:${book.bg};--i:${book.ink}"><span class="cover-title" aria-hidden="true">${book.title}</span><img class="${loaded.has(src) ? 'is-loaded is-instant' : ''}" src="${src}" alt="${o.alt ? 'Cover of ' + book.title : ''}" ${o.eager ? '' : U.raw('loading="lazy"')} decoding="async" draggable="false">${o.glare ? U.raw('<span class="glare"></span>') : ''}</span>`;
  };

  /* ---------- Stars ---------- */
  UI.stars = function (id, size, label) {
    const r = S.entry(id).rating || 0;
    return html`<span class="stars stars--${size || 24}" role="radiogroup" aria-label="${label || 'Your rating'}" data-stars="${id}">${[1, 2, 3, 4, 5].map(function (n) {
      return html`<button type="button" class="star${n <= r ? ' is-on' : ''}" role="radio" aria-checked="${n === r ? 'true' : 'false'}" aria-label="${n === 1 ? '1 star' : n + ' stars'}" data-star="${n}" tabindex="${(r ? n === r : n === 1) ? '0' : '-1'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${U.STAR}"></path></svg></button>`;
    })}</span>`;
  };
  UI.rateText = function (id) {
    const r = S.entry(id).rating;
    return r ? 'You rated this ' + r + ' / 5' : 'Tap a star to rate';
  };
  function syncStars(id) {
    const r = S.entry(id).rating || 0;
    U.$$('[data-stars="' + id + '"]').forEach(function (g) {
      U.$$('.star', g).forEach(function (s) {
        const n = +s.dataset.star;
        s.classList.toggle('is-on', n <= r);
        s.setAttribute('aria-checked', n === r ? 'true' : 'false');
        s.tabIndex = (r ? n === r : n === 1) ? 0 : -1;
      });
    });
  }
  function rate(group, n) {
    const id = group.dataset.stars;
    if (!UI.requireAuth('rate books')) return;
    const value = S.rate(id, n);
    if (!value) return;
    U.$$('.star', group).forEach(function (s, i) {
      if (+s.dataset.star > value) return;
      setTimeout(function () {
        s.classList.remove('is-burst'); void s.offsetWidth; s.classList.add('is-burst');
        M.bump(s.firstElementChild, 1.35);
        setTimeout(function () { s.classList.remove('is-burst'); }, 650);
      }, i * 38);
    });
  }
  U.on(document, 'click', '.star', function (e, btn) {
    const group = btn.closest('[data-stars]');
    if (group) rate(group, +btn.dataset.star);
  });
  U.on(document, 'keydown', '.star', function (e, btn) {
    const group = btn.closest('[data-stars]');
    if (!group) return;
    const n = +btn.dataset.star;
    let to = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to = Math.min(5, n + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to = Math.max(1, n - 1);
    else return;
    e.preventDefault();
    const next = group.querySelector('[data-star="' + to + '"]');
    if (next) { U.$$('.star', group).forEach(function (s) { s.tabIndex = s === next ? 0 : -1; }); next.focus(); }
  });
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch' || !e.target.closest) return;
    const s = e.target.closest('.star');
    if (!s) return;
    const g = s.parentNode, n = +s.dataset.star;
    g.classList.add('is-previewing');
    U.$$('.star', g).forEach(function (x) { x.classList.toggle('is-preview', +x.dataset.star <= n); });
  });
  document.addEventListener('pointerout', function (e) {
    if (!e.target.closest) return;
    const g = e.target.closest('.stars');
    if (!g || (e.relatedTarget && g.contains(e.relatedTarget))) return;
    g.classList.remove('is-previewing');
  });

  /* ---------- Bars ---------- */
  UI.bar = function (ratio, cls, bookId) {
    return html`<div class="bar ${cls || ''}"><div class="bar-fill${ratio > 0 ? '' : ' is-empty'}" data-p="${ratio.toFixed(4)}" ${bookId ? U.raw('data-bar="' + U.esc(bookId) + '"') : ''} style="--p:0"></div></div>`;
  };
  /* Bars are drawn empty and then fill, unless we are returning to a page. */
  UI.fillBars = function (root, instant) {
    const els = U.$$('[data-p]', root);
    const go = function () { els.forEach(function (el) { el.style.setProperty('--p', el.dataset.p); }); };
    if (instant || M.reduced) go(); else U.nextFrame(go);
  };

  /* ---------- Shelf controls ---------- */
  UI.shelfLabel = function (id) {
    const st = S.entry(id).status;
    if (st === 'read') return '✓ Read';
    if (st === 'reading') return 'Reading · ' + S.progress(id).pct + '%';
    if (st === 'want') return 'Want to Read';
    if (st === 'dnf') return 'Did Not Finish';
    return '+ Add to shelf';
  };
  UI.shelfBtn = function (id) {
    return html`<button type="button" class="shelf-btn" data-action="shelf" data-id="${id}" data-shelf-btn="${id}" data-status="${S.entry(id).status || 'none'}" aria-haspopup="menu" aria-expanded="false"><span data-bind>${UI.shelfLabel(id)}</span></button>`;
  };
  UI.badgeLabel = function (id) {
    const st = S.entry(id).status;
    return st === 'reading' ? 'Reading · ' + S.progress(id).pct + '%' : (S.STATUS[st] || 'Not shelved');
  };
  UI.badge = function (id) {
    return html`<button type="button" class="status" data-action="shelf" data-id="${id}" data-status-badge="${id}" data-status="${S.entry(id).status || 'none'}" aria-haspopup="menu" aria-expanded="false"><span data-bind>${UI.badgeLabel(id)}</span></button>`;
  };
  /* The big "Want to Read" button: one tap shelves the book, after that it opens the shelf menu. */
  UI.wantBtn = function (id, cls) {
    const st = S.entry(id).status;
    return html`<button type="button" class="btn ${cls || ''}${st ? ' is-shelved' : ''}" data-action="want" data-id="${id}" data-want="${id}" aria-haspopup="menu" aria-expanded="false"><span class="want-icon">${U.icon('plus', 18, 3, 'class="i-plus"')}${U.icon('check', 18, 3, 'class="i-check"')}</span><span data-bind>${S.STATUS[st] || 'Want to Read'}</span></button>`;
  };

  const SHELF_NAME = { want: 'Want to Read', reading: 'Currently Reading', dnf: 'Did Not Finish' };
  UI.setStatus = function (id, status, origin) {
    if (!UI.requireAuth('shelve books')) return false;
    const book = B.get(id), prev = S.entry(id).status || null;
    if (prev === (status || null)) return true;
    const snap = S.snapshot(id), before = S.stats();
    S.setStatus(id, status);
    const undo = { label: 'Undo', run: function () { S.restore(id, snap); } };
    if (status === 'read') {
      const after = S.stats();
      M.confetti(origin && origin.isConnected ? origin : null, 42);
      if (before.readThisYear < after.goal && after.readThisYear >= after.goal) {
        setTimeout(function () { M.confetti(null, 90); }, 380);
        UI.toast('Goal reached! ' + after.readThisYear + ' books in ' + after.year + '.', { action: undo });
      } else UI.toast('Finished ' + book.title + '!', { action: undo });
    } else UI.toast(status ? (prev ? 'Moved to ' : 'Added to ') + SHELF_NAME[status] : 'Removed from your shelves', { action: undo });
    return true;
  };
  UI.setChapter = function (id, chapter, origin) {
    if (!UI.requireAuth('track your reading')) return;
    const book = B.get(id);
    if (chapter >= book.chapters) { UI.setStatus(id, 'read', origin); return; }
    S.setChapter(id, chapter);
  };
  UI.shelfMenu = function (anchor, id) {
    if (!UI.requireAuth('shelve books')) return;
    const e = S.entry(id);
    const items = [{ title: e.status ? 'Move to shelf' : 'Add to shelf' }].concat(['want', 'reading', 'read', 'dnf'].map(function (s) {
      return { label: S.STATUS[s], checked: e.status === s, dot: DOT[s], run: function () { UI.setStatus(id, s, anchor); } };
    }));
    items.push({ sep: true });
    if (e.status === 'reading') items.push({ label: 'Update progress…', icon: 'bookLines', run: function () { UI.progressSheet(id); } });
    items.push({ label: 'Add to a list…', icon: 'list', run: function () { setTimeout(function () { UI.listMenu(anchor, id); }, 200); } });
    if (e.status) items.push({ label: 'Remove from shelves', icon: 'x', run: function () { UI.setStatus(id, null, anchor); } });
    UI.menu(anchor, items, { label: 'Shelf for ' + B.get(id).title });
  };
  UI.listMenu = function (anchor, id) {
    if (!UI.requireAuth('make lists')) return;
    const book = B.get(id);
    const body = function () {
      const lists = S.lists();
      return html`<div class="pop-title">Add to a list</div>${lists.map(function (l) {
        return html`<button type="button" class="menu-item" role="menuitemcheckbox" aria-checked="${S.inList(l.id, id) ? 'true' : 'false'}" data-list="${l.id}"><span class="grow">${l.name}</span><small>${l.books.length}</small>${CHECK}</button>`;
      })}${lists.length ? U.raw('<div class="menu-sep"></div>') : ''}<form class="menu-form" novalidate><input class="input" name="name" placeholder="New list name" maxlength="60" aria-label="New list name" autocomplete="off"><button class="btn btn--sm btn--primary" type="submit">Add</button></form>`;
    };
    const p = UI.popover(anchor, body(), { label: 'Add to a list', cls: 'pop--wide' });
    if (!p) return;
    p.el.addEventListener('click', function (e) {
      const b = e.target.closest('[data-list]');
      if (!b) return;
      const l = S.list(b.dataset.list), on = S.toggleInList(l.id, id);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      M.rollText(b.querySelector('small'), String(l.books.length));
      UI.toast((on ? 'Added to ' : 'Removed from ') + l.name, { action: { label: 'Undo', run: function () { S.toggleInList(l.id, id); } } });
    });
    p.el.addEventListener('submit', function (e) {
      e.preventDefault();
      const input = p.el.querySelector('input'), name = input.value.trim();
      if (!name) { M.shake(input); input.focus(); return; }
      const l = S.createList(name, '');
      S.toggleInList(l.id, id);
      p.el.innerHTML = String(body());
      UI.toast('Added ' + book.title + ' to ' + l.name);
    });
  };

  /* ---------- Segmented control ---------- */
  UI.seg = function (o) {
    return html`<div class="seg ${o.cls || ''}" role="${o.tabs ? 'tablist' : 'radiogroup'}" aria-label="${o.label}" data-seg="${o.name}"><span class="seg-thumb" aria-hidden="true"></span>${o.options.map(function (opt) {
      const on = opt.value === o.value;
      return html`<button type="button" class="seg-btn" role="${o.tabs ? 'tab' : 'radio'}" ${U.raw(o.tabs ? 'aria-selected' : 'aria-checked')}="${on ? 'true' : 'false'}" data-value="${opt.value}" tabindex="${on || (o.value == null && opt === o.options[0]) ? '0' : '-1'}"><span>${opt.label}</span>${opt.count != null ? html`<span>·</span><span data-seg-count="${opt.value}">${opt.count}</span>` : ''}</button>`;
    })}</div>`;
  };
  function segAttr(seg) { return seg.getAttribute('role') === 'tablist' ? 'aria-selected' : 'aria-checked'; }
  UI.segValue = function (seg) {
    const on = seg.querySelector('.seg-btn[' + segAttr(seg) + '="true"]');
    return on ? on.dataset.value : null;
  };
  UI.segSet = function (seg, value, instant) {
    const attr = segAttr(seg);
    let on = null;
    const btns = U.$$('.seg-btn', seg);
    btns.forEach(function (b) {
      const hit = value != null && b.dataset.value === String(value);
      b.setAttribute(attr, hit ? 'true' : 'false');
      if (hit) on = b;
    });
    btns.forEach(function (b, i) { b.tabIndex = (on ? b === on : i === 0) ? 0 : -1; });
    M.glide(seg.querySelector('.seg-thumb'), on, instant);
    if (on) UI.reveal(on, instant);
  };
  /* Bring an item of a row that scrolls sideways (shelf tabs and genre chips on a phone) to the middle of it. */
  UI.reveal = function (item, instant) {
    const box = item && item.parentElement;
    if (!box || box.scrollWidth <= box.clientWidth + 1) return;
    const left = Math.max(0, item.offsetLeft - (box.clientWidth - item.offsetWidth) / 2);
    box.scrollTo({ left: left, behavior: instant || M.reduced ? 'auto' : 'smooth' });
  };
  const segWatcher = window.ResizeObserver ? new ResizeObserver(function (entries) {
    entries.forEach(function (en) { if (en.target.isConnected) UI.segSet(en.target, UI.segValue(en.target), true); });
  }) : null;
  UI.segInit = function (root) {
    U.$$('.seg', root).forEach(function (seg) {
      UI.segSet(seg, UI.segValue(seg), true);
      if (segWatcher) segWatcher.observe(seg);
    });
  };
  function segPick(seg, btn) {
    const prev = UI.segValue(seg), value = btn.dataset.value;
    if (prev !== value) UI.segSet(seg, value);
    seg.dispatchEvent(new CustomEvent('seg:change', { bubbles: true, detail: { value: value, prev: prev, same: prev === value, button: btn } }));
  }
  U.on(document, 'click', '.seg-btn', function (e, btn) { segPick(btn.closest('.seg'), btn); });
  U.on(document, 'keydown', '.seg-btn', function (e, btn) {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const seg = btn.closest('.seg'), btns = U.$$('.seg-btn', seg);
    const next = btns[(btns.indexOf(btn) + dir + btns.length) % btns.length];
    next.focus();
    segPick(seg, next);
  });

  /* ---------- Slider (reading progress) ---------- */
  UI.slider = function (id, o) {
    o = o || {};
    const b = B.get(id), ch = o.chapter != null ? o.chapter : Math.max(1, S.progress(id).chapter);
    return html`<div class="slider ${o.cls || ''}" role="slider" tabindex="0" aria-label="Reading progress" aria-valuemin="1" aria-valuemax="${b.chapters}" aria-valuenow="${ch}" aria-valuetext="${B.position(b, ch)}" data-slider="${id}" ${o.commit ? U.raw('data-commit') : ''} style="--p:${(ch / b.chapters).toFixed(4)}"><div class="slider-track"><div class="slider-fill"></div></div><span class="slider-thumb"></span></div>`;
  };
  const sliderSprings = new WeakMap();
  UI.sliderSet = function (el, chapter, animate) {
    const b = B.get(el.dataset.slider), ratio = chapter / b.chapters;
    el.setAttribute('aria-valuenow', chapter);
    el.setAttribute('aria-valuetext', B.position(b, chapter));
    let sp = sliderSprings.get(el);
    if (!sp) {
      sp = M.spring(parseFloat(el.style.getPropertyValue('--p')) || 0, function (v) { el.style.setProperty('--p', U.clamp(v, 0, 1).toFixed(4)); }, .0008);
      sliderSprings.set(el, sp);
    }
    if (animate) sp.to(ratio, 'snappy'); else sp.set(ratio);
  };
  function sliderEmit(el, type, chapter) {
    el.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { chapter: chapter, id: el.dataset.slider } }));
    if (type === 'slider:change' && el.hasAttribute('data-commit')) UI.setChapter(el.dataset.slider, chapter, el);
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.button || !e.target.closest) return;
    const el = e.target.closest('.slider');
    if (!el) return;
    if (el.hasAttribute('data-commit') && !UI.requireAuth('track your reading')) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    const b = B.get(el.dataset.slider), track = el.querySelector('.slider-track').getBoundingClientRect();
    let sp = sliderSprings.get(el);
    if (sp) sp.set(parseFloat(el.style.getPropertyValue('--p')) || 0);
    let chapter = +el.getAttribute('aria-valuenow');
    const at = function (ev) {
      const ratio = U.clamp((ev.clientX - track.left) / track.width, 0, 1);
      el.style.setProperty('--p', ratio.toFixed(4));
      const ch = U.clamp(Math.round(ratio * b.chapters), 1, b.chapters);
      if (ch !== chapter) { chapter = ch; el.setAttribute('aria-valuenow', ch); el.setAttribute('aria-valuetext', B.position(b, ch)); sliderEmit(el, 'slider:input', ch); }
    };
    el.classList.add('is-dragging');
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    at(e);
    const move = function (ev) { at(ev); };
    const up = function () {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.classList.remove('is-dragging');
      UI.sliderSet(el, chapter, true);
      sliderEmit(el, 'slider:change', chapter);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
  U.on(document, 'keydown', '.slider', function (e, el) {
    const b = B.get(el.dataset.slider), now = +el.getAttribute('aria-valuenow'), big = Math.max(1, Math.round(b.chapters / 10));
    const map = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: big, PageDown: -big };
    let to = now;
    if (e.key in map) to = now + map[e.key];
    else if (e.key === 'Home') to = 1;
    else if (e.key === 'End') to = b.chapters;
    else return;
    e.preventDefault();
    to = U.clamp(to, 1, b.chapters);
    if (to === now) return;
    if (el.hasAttribute('data-commit') && !UI.requireAuth('track your reading')) return;
    UI.sliderSet(el, to, true);
    sliderEmit(el, 'slider:input', to);
    sliderEmit(el, 'slider:change', to);
  });

  /* ---------- Keeping the page in step with the data ---------- */
  UI.syncBook = function (id) {
    syncStars(id);
    const e = S.entry(id), st = e.status || 'none', p = S.progress(id);
    U.$$('[data-shelf-btn="' + id + '"]').forEach(function (el) { el.dataset.status = st; M.rollText(el.querySelector('[data-bind]'), UI.shelfLabel(id)); });
    U.$$('[data-status-badge="' + id + '"]').forEach(function (el) { el.dataset.status = st; M.rollText(el.querySelector('[data-bind]'), UI.badgeLabel(id)); });
    U.$$('[data-want="' + id + '"]').forEach(function (el) { el.classList.toggle('is-shelved', !!e.status); M.rollText(el.querySelector('[data-bind]'), S.STATUS[e.status] || 'Want to Read'); });
    U.$$('[data-rate-text="' + id + '"]').forEach(function (el) { M.rollText(el, UI.rateText(id)); });
    U.$$('[data-where="' + id + '"]').forEach(function (el) { M.rollText(el, S.where(id)); });
    U.$$('[data-bar="' + id + '"]').forEach(function (el) { el.dataset.p = p.ratio.toFixed(4); el.style.setProperty('--p', p.ratio.toFixed(4)); el.classList.toggle('is-empty', p.ratio <= 0); });
    U.$$('[data-slider="' + id + '"][data-commit]').forEach(function (el) { if (!el.classList.contains('is-dragging')) UI.sliderSet(el, Math.max(1, p.chapter), true); });
    U.$$('[data-seg="status:' + id + '"]').forEach(function (seg) { UI.segSet(seg, e.status || null); });
    U.$$('[data-reading-only="' + id + '"]').forEach(function (el) {
      /* The slider can finish the book, which closes the row it lives in. Keyboard focus moves to the shelf control instead of being lost. */
      if (e.status !== 'reading' && el.contains(document.activeElement)) {
        const to = el.parentElement && el.parentElement.querySelector('.seg-btn[tabindex="0"]');
        if (to) to.focus({ preventScroll: true });
      }
      UI.collapse(el, e.status === 'reading');
    });
  };
  /* Open or close a .collapse row. Closed rows are inert so Tab skips what is inside. */
  UI.collapse = function (el, open, instant) {
    open = !!open;
    el.inert = !open;
    if (open === el.classList.contains('is-open')) { if (open && instant) el.classList.add('is-settled'); return; }
    el.classList.remove('is-settled');
    el.classList.toggle('is-open', open);
    if (!open) return;
    if (instant || M.reduced) el.classList.add('is-settled');
    else setTimeout(function () { if (el.classList.contains('is-open')) el.classList.add('is-settled'); }, 650);
  };
  S.on('book', function (d) { UI.syncBook(d.id); });

  /* ---------- Popovers and menus ---------- */
  let pop = null;
  UI.closePopover = function (instant) { if (pop) pop.close(instant); };
  UI.popover = function (anchor, content, o) {
    o = o || {};
    if (pop && pop.anchor === anchor) { pop.close(); return null; }
    if (pop) pop.close(true);
    const el = document.createElement('div');
    el.className = 'pop' + (o.cls ? ' ' + o.cls : '');
    el.setAttribute('role', o.role || 'dialog');
    if (o.label) el.setAttribute('aria-label', o.label);
    el.innerHTML = String(content);
    overlays().appendChild(el);
    const vw = window.innerWidth, vh = window.innerHeight, gap = 8, m = 10;
    el.style.maxHeight = (vh - m * 2) + 'px';
    el.style.overflowY = 'auto';
    const a = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    let left = o.align === 'end' ? a.right - w : o.align === 'center' ? a.left + a.width / 2 - w / 2 : a.left;
    left = Math.max(m, Math.min(vw - w - m - 5, left));
    let top = a.bottom + gap, above = false;
    if (top + h > vh - m && a.top - gap - h > m) { top = a.top - gap - h; above = true; }
    top = Math.max(m, Math.min(vh - h - m, top));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.transformOrigin = U.clamp(a.left + a.width / 2 - left, 12, w - 12).toFixed(0) + 'px ' + (above ? '100%' : '0%');
    anchor.setAttribute('aria-expanded', 'true');
    const st = M.style(el);
    st.set({ scale: .86, opacity: 0, y: above ? 8 : -8 });
    st.to({ scale: 1, opacity: 1, y: 0 }, 'bouncy', { presets: { opacity: 'quick' } });
    const viaKeyboard = keyboard;

    const api = pop = { el: el, anchor: anchor, closed: false, close: close };
    const items = function () { return U.$$('.menu-item, .note, input, .linkish', el).filter(function (x) { return !x.disabled; }); };
    function onDown(e) { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); }
    function onScroll(e) { if (e.target === document || !el.contains(e.target)) close(); }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); anchor.focus({ preventScroll: true }); return; }
      if (e.key === 'Tab') { close(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      if (e.target.tagName === 'INPUT' && (e.key === 'Home' || e.key === 'End')) return;
      const list = items();
      if (!list.length) return;
      e.preventDefault();
      const i = list.indexOf(document.activeElement);
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      list[i < 0 ? (e.key === 'ArrowUp' ? list.length - 1 : 0) : to].focus();
    }
    function close(instant) {
      if (api.closed) return;
      api.closed = true;
      if (pop === api) pop = null;
      anchor.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', onKey, true);
      if (el.contains(document.activeElement)) anchor.focus({ preventScroll: true });
      el.style.pointerEvents = 'none';
      if (o.onClose) o.onClose();
      if (instant === true || M.reduced) { st.stop(); el.remove(); return; }
      st.to({ scale: .93, opacity: 0, y: above ? 5 : -5 }, 'quick', { onRest: function () { el.remove(); } });
    }
    setTimeout(function () {
      if (api.closed) return;
      document.addEventListener('pointerdown', onDown, true);
      window.addEventListener('scroll', onScroll, true);
      window.addEventListener('resize', close);
    }, 0);
    document.addEventListener('keydown', onKey, true);
    if (viaKeyboard || o.focus) {
      const first = o.focus ? el.querySelector(o.focus) : (el.querySelector('[aria-checked="true"]') || items()[0]);
      if (first) first.focus({ preventScroll: true });
    }
    return api;
  };
  UI.menu = function (anchor, items, o) {
    const body = items.map(function (it, i) {
      if (it.sep) return U.raw('<div class="menu-sep" role="separator"></div>');
      if (it.title) return html`<div class="pop-title">${it.title}</div>`;
      const radio = it.checked != null;
      return html`<button type="button" class="menu-item" role="${radio ? 'menuitemradio' : 'menuitem'}" ${radio ? U.raw('aria-checked="' + (it.checked ? 'true' : 'false') + '"') : ''} data-i="${i}">${it.dot ? U.raw('<span class="menu-dot" style="background:' + it.dot + '"></span>') : ''}${it.icon ? U.icon(it.icon, 18) : ''}<span class="grow">${it.label}</span>${it.small ? html`<small>${it.small}</small>` : ''}${radio ? CHECK : ''}</button>`;
    });
    const p = UI.popover(anchor, html`${body}`, Object.assign({ role: 'menu' }, o));
    if (!p) return null;
    p.el.addEventListener('click', function (e) {
      const b = e.target.closest('.menu-item');
      if (!b) return;
      const it = items[+b.dataset.i];
      if (it.checked != null) {
        U.$$('[aria-checked]', p.el).forEach(function (x) { x.setAttribute('aria-checked', 'false'); });
        b.setAttribute('aria-checked', 'true');
        setTimeout(function () { p.close(); }, 150);
      } else p.close();
      if (it.run) it.run(b);
    });
    return p;
  };

  /* ---------- Sheets ---------- */
  const sheets = [];
  let locks = 0;
  function lockScroll(on) {
    locks += on ? 1 : -1;
    document.documentElement.style.overflow = locks > 0 ? 'hidden' : '';
  }
  function focusables(el) {
    return U.$$('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])', el).filter(function (x) { return !x.disabled && x.getClientRects().length; });
  }
  document.addEventListener('keydown', function (e) {
    const top = sheets[sheets.length - 1];
    if (!top) return;
    if (e.key === 'Escape') { if (pop) return; e.preventDefault(); top.close(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(top.el);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (!top.el.contains(cur)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  });
  /* The on-screen keyboard covers the bottom of the page without resizing it. While one is showing,
     tell the stylesheet how much it covers (--kb) and how tall the part still in view is (--vvh), so
     a sheet moves up clear of it with its buttons in reach. Nothing is set while no keyboard shows. */
  (function () {
    const vv = window.visualViewport, root = document.documentElement;
    if (!vv) return;
    let kb = -1, seen = -1, frame = 0;
    function keepFieldInView() {
      const a = document.activeElement, body = a && a.closest ? a.closest('.sheet-body') : null;
      if (!body) return;
      const r = a.getBoundingClientRect(), b = body.getBoundingClientRect();
      if (r.bottom > b.bottom - 10) body.scrollTop += r.bottom - b.bottom + 10;
      else if (r.top < b.top + 10) body.scrollTop -= b.top + 10 - r.top;
    }
    function measure() {
      frame = 0;
      /* Pinch zoom shrinks the visual viewport as well; only a loss of height at normal zoom is a keyboard. */
      const lost = vv.scale > 1.01 ? 0 : window.innerHeight - vv.height;
      const k = lost > 80 ? Math.max(0, Math.round(lost - vv.offsetTop)) : 0;
      const h = lost > 80 ? Math.round(vv.height) : 0;
      if (k === kb && h === seen) return;
      kb = k; seen = h;
      if (h) { root.style.setProperty('--kb', k + 'px'); root.style.setProperty('--vvh', h + 'px'); }
      else { root.style.removeProperty('--kb'); root.style.removeProperty('--vvh'); }
      requestAnimationFrame(keepFieldInView);
    }
    function queue() { if (!frame) frame = requestAnimationFrame(measure); }
    vv.addEventListener('resize', queue);
    vv.addEventListener('scroll', queue);
  })();

  UI.sheet = function (o) {
    UI.closePopover(true);
    /* A toast belongs to the page underneath. Left up, it would sit on top of the sheet's buttons. */
    U.$$('#toasts .toast').forEach(function (t) { if (t._dismiss) t._dismiss(); });
    const opener = document.activeElement;
    const back = U.el('<div class="sheet-backdrop"></div>');
    const wrap = U.el(String(html`<div class="sheet-wrap"><section class="sheet${o.size ? ' sheet--' + o.size : ''}" role="dialog" aria-modal="true" aria-label="${o.title}"><header class="sheet-bar"><span>${o.title}</span><button type="button" class="sheet-close" aria-label="Close">${U.icon('x', 16, 3)}</button></header><div class="sheet-body">${o.body}</div>${o.foot ? html`<footer class="sheet-foot">${o.foot}</footer>` : ''}</section></div>`));
    const el = wrap.firstElementChild;
    overlays().appendChild(back);
    overlays().appendChild(wrap);
    lockScroll(true);
    const narrow = UI.isNarrow(), st = M.style(el);
    void back.offsetWidth;
    back.classList.add('is-open');
    if (narrow) { st.set({ y: el.offsetHeight + 40 }); st.to({ y: 0 }, 'gentle'); }
    else { st.set({ y: 26, scale: .92, opacity: 0 }); st.to({ y: 0, scale: 1, opacity: 1 }, 'bouncy', { presets: { opacity: 'quick' } }); }

    let resolve;
    const api = { el: el, body: el.querySelector('.sheet-body'), closed: false, close: close, result: new Promise(function (r) { resolve = r; }) };
    sheets.push(api);
    function close(result, velocity) {
      if (api.closed) return;
      api.closed = true;
      sheets.splice(sheets.indexOf(api), 1);
      back.classList.remove('is-open');
      back.style.opacity = '';
      el.style.pointerEvents = 'none';
      const done = function () { back.remove(); wrap.remove(); lockScroll(false); };
      if (M.reduced) done();
      else if (UI.isNarrow()) { if (velocity) st.velocity('y', velocity); st.to({ y: el.offsetHeight + 60 }, 'smooth', { onRest: done }); }
      else st.to({ y: 14, scale: .95, opacity: 0 }, 'quick', { onRest: done });
      if (opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true });
      if (o.onClose) o.onClose(result);
      resolve(result);
    }
    back.addEventListener('click', function () { close(); });
    el.querySelector('.sheet-close').addEventListener('click', function () { close(); });
    /* A sheet's buttons live in its footer, outside the form, so the browser will not submit a
       form of several fields on Return by itself. Do it here, the same way for every sheet. */
    el.addEventListener('keydown', function (e) {
      const t = e.target;
      if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented || !t || t.tagName !== 'INPUT') return;
      if (/^(checkbox|radio|button|submit|reset|file)$/.test(t.type) || !t.form || t.form.querySelector('[type="submit"]')) return;
      e.preventDefault();
      if (t.form.requestSubmit) t.form.requestSubmit();
      else t.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    /* On phones the sheet can be dragged down by its title bar and flicked away. */
    const bar = el.querySelector('.sheet-bar');
    bar.addEventListener('pointerdown', function (e) {
      if (!UI.isNarrow() || e.button || e.target.closest('.sheet-close')) return;
      const y0 = e.clientY, h = el.offsetHeight, tr = M.tracker();
      let y = 0;
      st.stop();
      try { bar.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const move = function (ev) {
        const dy = ev.clientY - y0;
        y = dy >= 0 ? dy : -M.rubber(-dy, 70);
        tr.add(ev.clientY);
        st.set({ y: y });
        back.style.opacity = String(U.clamp(1 - y / h, .15, 1));
      };
      const up = function () {
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
        const v = tr.velocity();
        back.style.opacity = '';
        if (v > 650 || y > h * .32) close(undefined, v);
        else { st.velocity('y', v); st.to({ y: 0 }, 'snappy'); }
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    });

    if (o.onMount) o.onMount(api);
    UI.segInit(el);
    const auto = el.querySelector('[data-autofocus]') || (keyboard ? focusables(api.body)[0] : null) || el.querySelector('.sheet-close');
    if (auto) auto.focus({ preventScroll: true });
    return api;
  };
  UI.closeSheets = function () { sheets.slice().forEach(function (s) { s.close(); }); };
  UI.confirm = function (o) {
    const s = UI.sheet({
      title: o.title, size: 'narrow',
      body: html`<p>${o.text}</p>`,
      foot: html`<button type="button" class="btn ${o.danger ? 'btn--danger' : 'btn--primary'}" data-yes>${o.confirm || 'Confirm'}</button><button type="button" class="btn" data-no data-autofocus>${o.cancel || 'Cancel'}</button>`,
      onMount: function (api) {
        api.el.querySelector('[data-yes]').addEventListener('click', function () { api.close(true); });
        api.el.querySelector('[data-no]').addEventListener('click', function () { api.close(false); });
      }
    });
    return s.result.then(function (v) { return v === true; });
  };
  UI.requireAuth = function (what) {
    if (S.user()) return true;
    UI.sheet({
      title: 'Log in to Arold’s Library', size: 'narrow',
      body: html`<p>Log in to ${what}. Your ratings, shelves and reviews stay with your account.</p>`,
      foot: html`<a class="btn btn--primary" href="#/login" data-go>Log In</a><button type="button" class="btn" data-no>Not now</button>`,
      onMount: function (api) {
        api.el.querySelector('[data-go]').addEventListener('click', function () { api.close(); });
        api.el.querySelector('[data-no]').addEventListener('click', function () { api.close(); });
      }
    });
    return false;
  };

  /* ---------- Toasts ---------- */
  UI.toast = function (text, o) {
    o = o || {};
    const host = document.getElementById('toasts');
    const el = U.el(String(html`<div class="toast" role="status"><span class="toast-ico"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12l5 5 9-10"></path></svg></span><span>${text}</span>${o.action ? html`<button type="button" class="toast-action">${o.action.label}</button>` : ''}</div>`));
    const others = function () { return Array.prototype.filter.call(host.children, function (x) { return x !== el; }); };
    M.flip(others, function () { host.insertBefore(el, host.firstChild); }, { enter: false });
    const st = M.style(el);
    st.set({ y: 30, scale: .88, opacity: 0 });
    st.to({ y: 0, scale: 1, opacity: 1 }, 'bouncy', { presets: { opacity: 'quick' } });
    let timer = 0, gone = false;
    const dismiss = function () {
      if (gone) return;
      gone = true;
      clearTimeout(timer);
      el.style.pointerEvents = 'none';
      const out = function () { M.flip(others, function () { el.remove(); }, { enter: false }); };
      if (M.reduced) out(); else st.to({ y: 18, scale: .92, opacity: 0 }, 'quick', { onRest: out });
    };
    const arm = function () { clearTimeout(timer); timer = setTimeout(dismiss, o.duration || (o.action ? 5200 : 3200)); };
    el.addEventListener('pointerenter', function () { clearTimeout(timer); });
    el.addEventListener('pointerleave', arm);
    el._dismiss = dismiss;
    if (o.action) el.querySelector('.toast-action').addEventListener('click', function () { dismiss(); o.action.run(); });
    arm();
    Array.prototype.slice.call(host.children, 3).forEach(function (x) { if (x._dismiss) x._dismiss(); });
    return dismiss;
  };

  /* ---------- Sheets for progress and reviews ---------- */
  function sheetBook(book) {
    return html`<div class="sheet-book">${UI.cover(book, 'md')}<div><div class="t">${book.title}</div><div class="a">${book.author} · ${book.year}</div></div></div>`;
  }
  UI.progressSheet = function (id) {
    if (!UI.requireAuth('track your reading')) return;
    const book = B.get(id);
    let ch = Math.max(1, S.progress(id).chapter);
    if (S.entry(id).status === 'read') ch = book.chapters;
    const pct = function () { return Math.round(ch / book.chapters * 100) + '%'; };
    UI.sheet({
      title: 'Update progress',
      body: html`${sheetBook(book)}<div class="big-read"><span class="n" data-n>${ch}</span><span class="of">of ${B.lengthLabel(book)}</span><span class="pct" data-pct>${pct()}</span></div><div class="progress-edit"><button type="button" class="btn btn--sm btn--icon" data-step="-1" aria-label="One ${book.unit} back">${U.icon('minus', 18, 3)}</button>${UI.slider(id, { cls: 'slider--wide slider--always', chapter: ch })}<button type="button" class="btn btn--sm btn--icon" data-step="1" aria-label="One ${book.unit} forward">${U.icon('plus', 18, 3)}</button></div>`,
      foot: html`<button type="button" class="btn btn--primary" data-save>Save progress</button><button type="button" class="btn" data-finish>I finished it</button>`,
      onMount: function (api) {
        const el = api.el, slider = el.querySelector('.slider');
        const show = function () { M.rollText(el.querySelector('[data-n]'), String(ch)); M.rollText(el.querySelector('[data-pct]'), pct()); };
        slider.addEventListener('slider:input', function (e) { ch = e.detail.chapter; show(); });
        U.on(el, 'click', '[data-step]', function (e, b) {
          const to = U.clamp(ch + (+b.dataset.step), 1, book.chapters);
          if (to === ch) { M.shake(slider); return; }
          ch = to; UI.sliderSet(slider, ch, true); show();
        });
        el.querySelector('[data-save]').addEventListener('click', function (e) {
          api.close();
          if (ch >= book.chapters) { UI.setStatus(id, 'read', null); return; }
          S.setChapter(id, ch);
          UI.toast('Progress saved · ' + B.position(book, ch));
        });
        el.querySelector('[data-finish]').addEventListener('click', function () { api.close(); UI.setStatus(id, 'read', null); });
      }
    });
  };
  UI.reviewSheet = function (id) {
    if (!UI.requireAuth('write reviews')) return;
    const book = B.get(id), existing = S.entry(id).review;
    UI.sheet({
      title: existing ? 'Edit your review' : 'Write a review', size: 'wide',
      body: html`${sheetBook(book)}<div class="rate-center">${UI.stars(id, 34)}<span class="rate-text" data-rate-text="${id}">${UI.rateText(id)}</span></div><label class="field">Your review<textarea class="textarea" name="text" maxlength="1200" placeholder="What stayed with you? No spoilers, please." data-autofocus>${existing ? existing.text : ''}</textarea></label><span class="counter"><span data-count>${existing ? existing.text.length : 0}</span> / 1200</span><div class="form-error" role="alert" hidden></div>`,
      foot: html`<button type="button" class="btn btn--primary" data-save>${existing ? 'Save changes' : 'Post review'}</button>${existing ? html`<button type="button" class="btn btn--danger" data-delete>Delete review</button>` : html`<button type="button" class="btn" data-cancel>Cancel</button>`}`,
      onMount: function (api) {
        const el = api.el, ta = el.querySelector('textarea'), err = el.querySelector('.form-error');
        ta.addEventListener('input', function () { el.querySelector('[data-count]').textContent = ta.value.length; err.hidden = true; });
        el.querySelector('[data-save]').addEventListener('click', function () {
          const text = ta.value.trim();
          if (text.length < 10) {
            err.textContent = 'Write at least a sentence so other readers know what you thought.';
            err.hidden = false; M.shake(ta); ta.focus();
            return;
          }
          const isNew = S.saveReview(id, text);
          api.close();
          UI.toast(isNew ? 'Review posted' : 'Review updated');
        });
        const cancel = el.querySelector('[data-cancel]');
        if (cancel) cancel.addEventListener('click', function () { api.close(); });
        const del = el.querySelector('[data-delete]');
        if (del) del.addEventListener('click', function () {
          const snap = S.snapshot(id);
          S.deleteReview(id);
          api.close();
          UI.toast('Review deleted', { action: { label: 'Undo', run: function () { S.restore(id, snap); } } });
        });
      }
    });
  };
  UI.helpfulBtn = function (book, r) {
    const on = S.isHelpful(book.id, r.key);
    return html`<button type="button" class="btn btn--xs btn--flat helpful" data-action="helpful" data-id="${book.id}" data-key="${r.key}" data-base="${r.helpful}" aria-pressed="${on ? 'true' : 'false'}">Helpful · <span data-bind>${r.helpful + (on ? 1 : 0)}</span></button>`;
  };
  UI.reviewItem = function (book, r) {
    return html`<article class="review-item"><div class="reviewer"><span class="mini-avatar">${U.initials(r.by)}</span><span class="reviewer-name">${r.by}</span><span class="star-tag">★ ${r.stars}</span><time>${U.fmtDate(Date.now() - r.days * U.DAY)}</time></div><p class="review-text">${r.text}</p><div class="review-actions">${UI.helpfulBtn(book, r)}</div></article>`;
  };
  UI.reviewsSheet = function (id) {
    const book = B.get(id);
    const mine = function () {
      const e = S.entry(id), u = S.user();
      if (!u || !e.review) return '';
      return html`<article class="review-item is-mine"><div class="reviewer"><span class="mini-avatar">${U.initials(u.name)}</span><span class="reviewer-name">Your review</span>${e.rating ? html`<span class="star-tag">★ ${e.rating}</span>` : ''}<time>${U.fmtDate(e.review.at)}</time></div><p class="review-text">${e.review.text}</p><div class="review-actions"><button type="button" class="btn btn--xs" data-edit>${U.icon('pencil', 14, 2.5)} Edit</button></div></article>`;
    };
    UI.sheet({
      title: 'Reviews · ' + book.title, size: 'wide',
      body: html`<div data-mine>${mine()}</div><div>${B.reviews(book).map(function (r) { return UI.reviewItem(book, r); })}</div><p class="muted" style="font-size:13px">Showing the most helpful of ${U.fmtCount(book.reviewCount)} reviews.</p>`,
      foot: html`<button type="button" class="btn btn--primary" data-write>${S.entry(id).review ? 'Edit your review' : 'Write a review'}</button>`,
      onMount: function (api) {
        const open = function () { api.close(); setTimeout(function () { UI.reviewSheet(id); }, 160); };
        api.el.querySelector('[data-write]').addEventListener('click', open);
        U.on(api.el, 'click', '[data-edit]', open);
      }
    });
  };

  /* ---------- One place for every "do something to this book" click ---------- */
  U.on(document, 'click', '[data-action]', function (e, el) {
    const id = el.dataset.id, action = el.dataset.action;
    if (action === 'shelf') UI.shelfMenu(el, id);
    else if (action === 'want') { if (S.entry(id).status) UI.shelfMenu(el, id); else UI.setStatus(id, 'want', el); }
    else if (action === 'start') UI.setStatus(id, 'reading', el);
    else if (action === 'progress') UI.progressSheet(id);
    else if (action === 'review') UI.reviewSheet(id);
    else if (action === 'reviews') { e.preventDefault(); UI.reviewsSheet(id); }
    else if (action === 'lists') UI.listMenu(el, id);
    else if (action === 'helpful') {
      if (!UI.requireAuth('mark reviews as helpful')) return;
      const on = S.toggleHelpful(id, el.dataset.key);
      U.$$('[data-action="helpful"][data-id="' + id + '"][data-key="' + el.dataset.key + '"]').forEach(function (b) {
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        M.rollText(b.querySelector('[data-bind]'), String(+b.dataset.base + (on ? 1 : 0)));
      });
    }
  });

  /* ---------- Small helpers pages share ---------- */
  /* Keyed reorder: reuse rows that stay, create the new ones, drop the rest. */
  UI.reconcile = function (parent, items, keyOf, make) {
    const old = new Map();
    Array.prototype.forEach.call(parent.children, function (el) { if (el.dataset.key) old.set(el.dataset.key, el); });
    let prev = null;
    items.forEach(function (it) {
      const k = keyOf(it);
      let el = old.get(k);
      if (el) old.delete(k);
      else { el = make(it); el.dataset.key = k; }
      const next = prev ? prev.nextElementSibling : parent.firstElementChild;
      if (el !== next) parent.insertBefore(el, next);
      prev = el;
    });
    old.forEach(function (el) { el.remove(); });
  };
  UI.empty = function (icon, title, text, action) {
    return html`<div class="empty"><span class="empty-art">${U.icon(icon, 30, 2.25)}</span><b>${title}</b><span>${text}</span>${action || ''}</div>`;
  };
  /* Shows a problem under a form and shakes the field that caused it. */
  UI.formError = function (form, res) {
    const box = form.querySelector('.form-error');
    U.$$('.is-invalid', form).forEach(function (x) { x.classList.remove('is-invalid'); });
    if (!res || res.ok) { if (box) box.hidden = true; return; }
    if (box) { box.textContent = res.error; box.hidden = false; }
    const field = res.field && form.querySelector('[name="' + res.field + '"]');
    if (field) { field.classList.add('is-invalid'); field.focus(); M.shake(field); }
  };
})();
