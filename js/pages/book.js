/* Folio — a book's page: rate it, shelve it, track progress, read and write reviews. */
(function () {
  'use strict';
  const F = window.Folio, U = F.util, M = F.motion, B = F.books, S = F.store, UI = F.ui;
  const html = U.html;
  F.pages = F.pages || {};

  const STATUSES = [
    { value: 'want', label: 'Want to Read' },
    { value: 'reading', label: 'Reading' },
    { value: 'read', label: 'Read' },
    { value: 'dnf', label: 'Did Not Finish' }
  ];

  function deltaTag(b) {
    if (b.delta > 0) return html`<span class="delta">▲ ${b.delta} this week</span>`;
    if (b.delta < 0) return html`<span class="delta">▼ ${-b.delta} this week</span>`;
    return html`<span class="delta">Holding steady</span>`;
  }
  function friends(b) {
    if (!S.user()) return html`<span class="friends-line"><a href="#/login">Log in</a> to see which of your friends have read this.</span>`;
    const f = b.friends;
    if (!f.count) return html`<span class="friends-line">None of your friends have read this yet. You could be the first.</span>`;
    return html`<span class="friends-line"><b>${U.plural(f.count, 'friend')}</b> read this · avg ★ ${f.avg}</span><span class="friends-faces" aria-label="${f.names.join(', ')}">${f.names.map(function (n) { return html`<span class="mini-avatar" title="${n}">${U.initials(n)}</span>`; })}</span>`;
  }
  function credit(b) {
    const c = (F.data.credits || {})[b.id];
    if (!c) return '';
    const who = c[1] || 'Wikimedia Commons';
    return html`<p class="cover-credit">Cover image: <a href="${c[2]}" target="_blank" rel="noopener noreferrer">${who}</a> · ${c[3] ? html`<a href="${c[3]}" target="_blank" rel="noopener noreferrer">${c[0]}</a>` : c[0]}</p>`;
  }
  function mine(b) {
    const e = S.entry(b.id);
    if (!S.user() || !e.review) return '';
    return html`<div class="mine"><div class="mine-head"><span>Your review</span>${e.rating ? html`<span class="star-tag">★ ${e.rating}</span>` : ''}<time>${U.fmtDate(e.review.at)}</time></div><p class="review-text">${e.review.text}</p></div>`;
  }
  function reviewLabel(b) { return S.entry(b.id).review ? 'Edit your review' : 'Write a review'; }

  function missing() {
    return html`<div class="page page--book notfound">${UI.empty('book', 'We could not find that book', 'It may have been moved, or the link is not quite right.', html`<a class="btn btn--primary btn--md" href="#/charts">Browse the Top Charts</a>`)}</div>`;
  }

  F.pages.book = {
    title: function (p) { const b = B.get(p.id); return b ? b.title : 'Book not found'; },
    nav: 'charts',
    render: function (p) {
      const b = B.get(p.id);
      if (!b) return missing();
      const e = S.entry(b.id), reading = e.status === 'reading';
      return html`<div class="page page--book">
        <nav class="crumbs" aria-label="Breadcrumb" data-enter><a href="#/charts">${U.icon('chevLeft', 16, 3)}Top Charts</a><span aria-hidden="true">/</span><a href="#/charts" data-genre="${b.genre}" data-fresh>${b.genre}</a><span aria-hidden="true">/</span><span aria-current="page">${b.title}</span></nav>
        <div class="book-layout">
          <aside class="book-side">
            <div class="book-stage tilt" data-rotate="-3">${UI.cover(b, 'xl', { alt: true, eager: true, glare: true })}</div>
            <section class="card friends" data-enter><span class="eyebrow">Your friends</span>${friends(b)}</section>
            ${credit(b)}
          </aside>
          <div class="book-main">
            <div class="tags" data-enter><a class="pill pill--lapis" href="#/charts">#${b.rank} Top Charts</a>${b.genres.map(function (g) { return html`<a class="pill pill--tint" href="#/charts" data-genre="${g}" data-fresh>${g}</a>`; })}${b.tags.map(function (t, i) { return html`<span class="pill${i === 0 ? ' pill--glacier' : ''}">${t}</span>`; })}</div>
            <div class="book-title" data-enter><h1>${b.title}</h1><span>${b.author} · ${b.year} · ${B.lengthLabel(b)}</span></div>
            <div class="stat-grid" data-enter>
              <div class="card stat"><span class="eyebrow">Library rating</span><div class="stat-line">${U.starSvg(26)}<span class="score-num">${b.rating}</span><span class="score-meta"><b>/ 5</b><span>${b.votesLabel} ratings</span></span></div></div>
              <div class="card card--glacier stat"><span class="eyebrow">Your rating</span><div class="stat-line">${UI.stars(b.id, 26)}</div><span class="rate-text" data-rate-text="${b.id}">${UI.rateText(b.id)}</span></div>
              <div class="card stat"><span class="eyebrow">Popularity</span><div class="stat-line stat-line--gap"><span class="score-num">#${b.rank}</span>${deltaTag(b)}</div></div>
            </div>
            <div class="book-shelf" data-enter>
              <span class="eyebrow">On your shelf</span>
              <div class="book-shelf-row">${UI.seg({ name: 'status:' + b.id, cls: 'seg--status', label: 'Shelf for ' + b.title, options: STATUSES, value: e.status || null })}<button type="button" class="btn btn--tall" data-action="lists" data-id="${b.id}" aria-haspopup="dialog" aria-expanded="false">${U.icon('plus', 18, 3)}Add to list</button></div>
              <div class="collapse${reading ? ' is-open is-settled' : ''}" data-reading-only="${b.id}" style="--gap:8px" ${reading ? '' : U.raw('inert')}><div><div class="progress-inline">${UI.slider(b.id, { commit: true })}<span class="where" data-where="${b.id}">${S.where(b.id)}</span></div></div></div>
            </div>
            <p class="book-synopsis" data-enter>${b.synopsis}</p>
            <div class="book-bottom" data-enter>
              <section class="card breakdown"><h2>Rating breakdown</h2>${b.dist.map(function (pct, i) {
                return html`<div class="dist-row" style="--n:${i}"><span class="l">${5 - i}★</span>${UI.bar(pct / 100)}<span class="v">${pct}%</span></div>`;
              })}</section>
              <section class="card review">
                <div class="review-head"><h2>Top review</h2><a href="#/book/${b.id}" data-action="reviews" data-id="${b.id}">All ${U.fmtCount(b.reviewCount)} reviews</a></div>
                <div data-mine>${mine(b)}</div>
                <div class="reviewer"><span class="mini-avatar">${U.initials(b.top.by)}</span><span class="reviewer-name">${b.top.by}</span><span class="star-tag">★ ${b.top.stars}</span></div>
                <p class="review-text">${b.top.text}</p>
                <div class="review-actions"><button type="button" class="btn btn--xs btn--glacier" data-action="review" data-id="${b.id}"><span data-review-label>${reviewLabel(b)}</span></button>${UI.helpfulBtn(b, b.top)}</div>
              </section>
            </div>
          </div>
        </div>
      </div>`;
    },
    mount: function (root, p) {
      const b = B.get(p.id);
      if (!b) return null;
      const offTilt = M.tilt(U.$('.book-stage', root));
      const seg = U.$('[data-seg]', root), mineBox = U.$('[data-mine]', root);

      seg.addEventListener('seg:change', function (e) {
        /* Tapping the shelf it is already on takes the book off your shelves. */
        const ok = UI.setStatus(b.id, e.detail.same ? null : e.detail.value, e.detail.button);
        if (!ok) UI.segSet(seg, S.entry(b.id).status || null);
      });
      U.on(root, 'click', '[data-genre]', function (e, a) { F.pages.charts.filter(a.dataset.genre); });

      let had = !!S.entry(b.id).review;
      const off = S.on('book', function (d) {
        if (d.id !== b.id) return;
        const has = !!S.entry(b.id).review;
        mineBox.innerHTML = String(mine(b));
        if (has && !had && mineBox.firstElementChild) M.expandIn(mineBox.firstElementChild);
        had = has;
        M.rollText(U.$('[data-review-label]', root), reviewLabel(b));
      });
      return function () { off(); offTilt(); };
    }
  };
})();
