/* Folio — the catalogue: ranks, ratings and everything derived from the book list. */
(function () {
  'use strict';
  const F = window.Folio, U = F.util;
  const B = F.books = {};

  B.GENRES = ['Novel', 'Gothic', 'Science Fiction', 'Fantasy', 'Romance', 'Satire', 'Adventure', 'Mystery', "Children's", 'Drama'];

  const TOP = [4.43, 4.24, 4.14, 4.11, 4.04, 4.01];
  const VOTES = { 'pride-and-prejudice': 31812, 'dorian-gray': 22540, 'frankenstein': 27031, 'great-gatsby': 18204, 'alice': 15633, 'dracula': 20318 };
  const SWATCH = [['#225688', '#FFFFFF'], ['#A9CBE0', '#092C56'], ['#668CA9', '#092C56'], ['#D4E5F0', '#092C56'], ['#FFFFFF', '#092C56'], ['#3E6F99', '#FFFFFF']];
  const PLURAL = { story: 'stories' };

  function norm(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  B.norm = norm;

  function distribution(mean, rnd) {
    const sigma = 1.02 + rnd() * .16;
    let lo = 1, hi = 9, w = [];
    for (let i = 0; i < 32; i++) {
      const mu = (lo + hi) / 2;
      w = [1, 2, 3, 4, 5].map(function (s) { return Math.exp(-Math.pow(s - mu, 2) / (2 * sigma * sigma)); });
      const sum = w.reduce(function (a, b) { return a + b; }, 0);
      const m = w.reduce(function (a, b, j) { return a + b * (j + 1); }, 0) / sum;
      if (m < mean) lo = mu; else hi = mu;
    }
    const total = w.reduce(function (a, b) { return a + b; }, 0);
    const raw = w.map(function (x) { return x / total * 100; });
    const out = raw.map(Math.floor);
    const rest = 100 - out.reduce(function (a, b) { return a + b; }, 0);
    raw.map(function (x, i) { return [x - out[i], i]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, rest).forEach(function (p) { out[p[1]]++; });
    return out.reverse(); /* [5★, 4★, 3★, 2★, 1★] */
  }

  const all = (F.data.books || []).map(function (raw, i) {
    const rank = i + 1;
    const rnd = U.prng(U.hash(raw.id));
    const precise = rank <= TOP.length ? TOP[rank - 1] : 3.99 - (rank - 7) * .0069;
    const gatsby = raw.id === 'great-gatsby';
    const votes = VOTES[raw.id] || Math.round((26000 * Math.pow(1 - rank / 140, 1.5) + 2500) * (.7 + .6 * rnd()));
    const sw = SWATCH[U.hash(raw.id + 'c') % SWATCH.length];
    let delta = 0;
    const roll = rnd();
    if (gatsby) delta = 2;
    else if (rank > 1 && roll > .38) delta = roll > .72 ? -(1 + Math.floor(rnd() * 2)) : 1 + Math.floor(rnd() * 3);
    const friendCount = gatsby ? 4 : Math.floor(rnd() * rnd() * 7.5 * (1.25 - rank / 160));
    const pool = F.data.friends.slice();
    const friendNames = [];
    for (let k = 0; k < friendCount && pool.length; k++) friendNames.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    const unit = raw.unit || 'chapter';
    const b = {
      id: raw.id, title: raw.title, author: raw.author, year: raw.year,
      genres: raw.genres, genre: raw.genres[0], tags: raw.tags || [],
      chapters: raw.chapters, unit: unit, units: PLURAL[unit] || unit + 's',
      synopsis: raw.synopsis, blurb: raw.blurb || raw.synopsis,
      rank: rank, precise: precise, rating: precise.toFixed(1),
      votes: votes, votesLabel: U.fmtCount(votes),
      delta: delta,
      friends: { count: friendNames.length, avg: gatsby ? '4.3' : U.clamp(precise + (rnd() - .4) * .8, 2.6, 5).toFixed(1), names: friendNames },
      dist: gatsby ? [42, 33, 16, 6, 3] : distribution(precise, rnd),
      reviewCount: gatsby ? 2100 : Math.round(votes * (.09 + rnd() * .05)),
      top: { key: 'top', by: raw.review.by, stars: raw.review.stars, text: raw.review.text, helpful: gatsby ? 128 : 30 + Math.floor(rnd() * 190), days: 4 + Math.floor(rnd() * 200) },
      cover: 'assets/covers/l/' + raw.id + '.jpg', thumb: 'assets/covers/s/' + raw.id + '.jpg',
      bg: sw[0], ink: sw[1],
      _t: norm(raw.title), _a: norm(raw.author)
    };
    b._hay = b._t + ' ' + b._a + ' ' + norm(raw.genres.join(' ')) + ' ' + norm((raw.tags || []).join(' ')) + ' ' + raw.year;
    return b;
  });
  const byId = {};
  all.forEach(function (b) { byId[b.id] = b; });

  B.all = all;
  B.get = function (id) { return byId[id] || null; };
  B.top = function (n) { return all.slice(0, n); };
  B.genresInUse = B.GENRES.filter(function (g) { return all.some(function (b) { return b.genres.indexOf(g) >= 0; }); });

  /* "Chapter 16 of 20", "Act 3 of 5", "Story 5 of 12" */
  B.position = function (book, n) {
    return book.unit.charAt(0).toUpperCase() + book.unit.slice(1) + ' ' + n + ' of ' + book.chapters;
  };
  B.lengthLabel = function (book) { return book.chapters + ' ' + (book.chapters === 1 ? book.unit : book.units); };

  /* The handful of reviews shown for a book: its top review plus a deterministic mix from the pool. */
  const reviewCache = {};
  B.reviews = function (book) {
    if (reviewCache[book.id]) return reviewCache[book.id];
    const rnd = U.prng(U.hash(book.id + 'reviews'));
    const texts = (F.data.reviewPool[book.genre] || []).concat(book.genres[1] ? (F.data.reviewPool[book.genres[1]] || []).slice(0, 2) : [], F.data.reviewPool.Any);
    const names = F.data.reviewers.filter(function (n) { return n !== book.top.by; });
    const out = [book.top];
    let helpful = Math.max(8, Math.round(book.top.helpful * .7));
    const count = Math.min(6, texts.length);
    for (let i = 0; i < count; i++) {
      const text = texts.splice(Math.floor(rnd() * texts.length), 1)[0];
      const by = names.splice(Math.floor(rnd() * names.length), 1)[0];
      let pick = rnd() * 100, stars = 5;
      for (let s = 0; s < 5; s++) { pick -= book.dist[s]; if (pick <= 0) { stars = 5 - s; break; } }
      if (/not life-changing|more than I loved|drags|stretch|wander|need the footnotes|too easily|old-fashioned/.test(text)) stars = Math.min(stars, 3 + (rnd() > .5 ? 1 : 0));
      else stars = Math.max(stars, 4);
      helpful = Math.max(1, Math.round(helpful * (.45 + rnd() * .4)));
      out.push({ key: 'r' + i, by: by, stars: stars, text: text, helpful: helpful, days: 6 + Math.floor(rnd() * 380) });
    }
    return (reviewCache[book.id] = out);
  };

  /* ---------- Search ---------- */
  B.search = function (q) {
    const n = norm(q);
    if (!n) return { books: [], authors: [] };
    const terms = n.split(' ');
    const scored = [];
    all.forEach(function (b) {
      let score = 0;
      if (b._t.indexOf(n) === 0) score = 100;
      else if ((' ' + b._t).indexOf(' ' + n) >= 0) score = 85;
      else if (b._t.indexOf(n) >= 0) score = 65;
      else if ((' ' + b._a).indexOf(' ' + n) >= 0) score = 55;
      else if (terms.every(function (t) { return (' ' + b._hay).indexOf(' ' + t) >= 0; })) score = 35;
      else if (n.length > 2 && terms.every(function (t) { return b._hay.indexOf(t) >= 0; })) score = 20;
      if (score) scored.push([score - b.rank / 1000, b]);
    });
    scored.sort(function (a, b) { return b[0] - a[0]; });
    const seen = {}, authors = [];
    all.forEach(function (b) {
      if (seen[b.author]) { seen[b.author].count++; return; }
      if ((' ' + b._a).indexOf(' ' + n) >= 0) { seen[b.author] = { name: b.author, count: 1 }; authors.push(seen[b.author]); }
      else seen[b.author] = { name: b.author, count: 1, skip: true };
    });
    return { books: scored.map(function (s) { return s[1]; }), authors: authors.filter(function (a) { return !a.skip; }) };
  };

  /* Wrap the part of text that matches q in <mark>, ignoring case and accents. */
  B.mark = function (text, q) {
    const n = norm(q);
    if (!n) return U.html`${text}`;
    let flat = '';
    for (let i = 0; i < text.length; i++) {
      const base = text[i].normalize('NFD')[0].toLowerCase();
      flat += /[a-z0-9]/.test(base) ? base : ' ';
    }
    const at = flat.indexOf(n);
    if (at < 0) return U.html`${text}`;
    return U.html`${text.slice(0, at)}<mark>${text.slice(at, at + n.length)}</mark>${text.slice(at + n.length)}`;
  };

  /* ---------- Book of the Week: a curated rotation that turns over every Monday ---------- */
  const PICKS = ['great-gatsby', 'jane-eyre', 'time-machine', 'count-of-monte-cristo', 'anne-of-green-gables', 'hound-of-the-baskervilles',
    'persuasion', 'treasure-island', 'wizard-of-oz', 'metamorphosis', 'secret-garden', 'war-of-the-worlds'];
  const ANCHOR = new Date(2026, 11, 7).getTime();
  B.ofTheWeek = function (now) {
    const w = Math.floor(((now || Date.now()) - ANCHOR) / (7 * U.DAY));
    return byId[PICKS[((w % PICKS.length) + PICKS.length) % PICKS.length]] || all[0];
  };
})();
