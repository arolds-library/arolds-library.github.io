/* Folio — the data layer. Accounts, shelves, ratings, progress, reviews and lists
   all live behind this one module and are saved to the browser's storage, so
   swapping in a real server later means replacing this file only. */
(function () {
  'use strict';
  const F = window.Folio, U = F.util, B = F.books;
  const S = F.store = {};
  const KEY = 'folio.v1', SKEY = 'folio.session';

  /* ---------- Storage (falls back to memory when the browser blocks it) ---------- */
  function probe(kind) {
    try { const s = window[kind]; s.setItem('folio.probe', '1'); s.removeItem('folio.probe'); return s; }
    catch (e) { return null; }
  }
  const LS = probe('localStorage'), SS = probe('sessionStorage');
  const mem = {};
  function read(s, k) { try { return s ? s.getItem(k) : (k in mem ? mem[k] : null); } catch (e) { return null; } }
  function write(s, k, v) { try { if (s) s.setItem(k, v); else mem[k] = v; } catch (e) { mem[k] = v; } }
  function drop(s, k) { try { if (s) s.removeItem(k); } catch (e) { /* ignore */ } delete mem[k]; }
  S.persistent = !!LS;

  /* ---------- Events ---------- */
  const subs = {};
  S.on = function (type, fn) {
    (subs[type] = subs[type] || []).push(fn);
    return function () { subs[type] = (subs[type] || []).filter(function (f) { return f !== fn; }); };
  };
  function emit(type, detail) {
    (subs[type] || []).slice().forEach(function (fn) {
      try { fn(detail || {}); } catch (e) { console.error(e); }
    });
  }

  /* ---------- Database ---------- */
  let db = null, me = null;
  function fresh() {
    const d = { v: 1, users: {} };
    const demo = F.data.buildDemo(Date.now(), U.sha256);
    d.users[demo.id] = demo;
    return d;
  }
  function save() { write(LS, KEY, JSON.stringify(db)); }
  function load() {
    let d = null;
    try { d = JSON.parse(read(LS, KEY) || 'null'); } catch (e) { d = null; }
    if (!d || d.v !== 1 || !d.users) { d = fresh(); db = d; save(); }
    db = d;
    const sid = read(SS, SKEY) || read(LS, SKEY);
    me = (sid && db.users[sid]) || null;
  }
  function findUser(identifier) {
    const q = String(identifier || '').trim().toLowerCase();
    if (!q) return null;
    for (const id in db.users) {
      const u = db.users[id];
      if (u.username.toLowerCase() === q || (u.email || '').toLowerCase() === q) return u;
    }
    return null;
  }
  function startSession(user, remember) {
    me = user;
    drop(SS, SKEY); drop(LS, SKEY);
    write(remember ? LS : SS, SKEY, user.id);
    emit('auth', { user: user });
  }

  /* ---------- Accounts ---------- */
  S.user = function () { return me; };
  /* What the "Use the demo account" shortcut fills in: the demo member's current username. */
  S.demoHint = function () {
    const d = F.data.demo, u = db.users[d.id];
    return { username: u ? u.username : d.username, password: d.password };
  };
  S.login = function (identifier, password, remember) {
    const u = findUser(identifier);
    if (!u || u.pass !== U.sha256(u.salt + ':' + password)) return { ok: false, error: 'That username and password do not match. Try again.' };
    startSession(u, remember);
    return { ok: true };
  };
  function validate(f, ignoreId) {
    const name = String(f.name || '').trim(), username = String(f.username || '').trim(), email = String(f.email || '').trim();
    if (name.length < 2) return { field: 'name', error: 'Tell us your name (at least 2 characters).' };
    if (!/^[a-z0-9._]{3,20}$/i.test(username)) return { field: 'username', error: 'Usernames are 3 to 20 letters, numbers, dots or underscores.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { field: 'email', error: 'That email address does not look right.' };
    const a = findUser(username), b = findUser(email), d = F.data.demo;
    if (a && a.id !== ignoreId) return { field: 'username', error: 'That username is taken. Try another.' };
    if (b && b.id !== ignoreId) return { field: 'email', error: 'An account already uses that email. Log in instead.' };
    /* The demo member's name and address stay reserved, so the demo can always be brought back. */
    if (ignoreId !== d.id && username.toLowerCase() === d.username) return { field: 'username', error: 'That username is taken. Try another.' };
    if (ignoreId !== d.id && email.toLowerCase() === d.email) return { field: 'email', error: 'An account already uses that email. Log in instead.' };
    return null;
  }
  S.signup = function (f, remember) {
    const bad = validate(f);
    if (bad) return Object.assign({ ok: false }, bad);
    if (String(f.password || '').length < 6) return { ok: false, field: 'password', error: 'Use a password of at least 6 characters.' };
    const salt = U.uid();
    const user = F.data.blankUser({
      id: 'u_' + U.uid(), name: f.name.trim(), username: f.username.trim(), email: f.email.trim(),
      salt: salt, pass: U.sha256(salt + ':' + f.password)
    }, Date.now());
    db.users[user.id] = user;
    save();
    startSession(user, remember);
    return { ok: true };
  };
  S.accountExists = function (identifier) { return !!findUser(identifier); };
  /* The demo shortcut always works: the demo member is recreated if its account was deleted, and
     gets its published password back if that was changed. It is a public account by design. */
  S.ensureDemo = function () {
    const d = F.data.demo, u = db.users[d.id];
    if (!u) {
      if (findUser(d.username) || findUser(d.email)) return;
      db.users[d.id] = F.data.buildDemo(Date.now(), U.sha256);
      save();
      return;
    }
    if (u.pass !== U.sha256(u.salt + ':' + d.password)) {
      u.salt = U.uid(); u.pass = U.sha256(u.salt + ':' + d.password);
      save();
    }
  };
  S.resetPassword = function (identifier, password) {
    const u = findUser(identifier);
    if (!u) return { ok: false, field: 'identifier', error: 'No account uses that username or email.' };
    if (String(password || '').length < 6) return { ok: false, field: 'password', error: 'Use a password of at least 6 characters.' };
    u.salt = U.uid(); u.pass = U.sha256(u.salt + ':' + password);
    save();
    return { ok: true, username: u.username };
  };
  S.logout = function () {
    me = null;
    drop(SS, SKEY); drop(LS, SKEY);
    emit('auth', { user: null });
  };
  S.updateProfile = function (f) {
    const bad = validate(f, me.id);
    if (bad) return Object.assign({ ok: false }, bad);
    me.name = f.name.trim(); me.username = f.username.trim(); me.email = f.email.trim();
    save(); emit('profile');
    return { ok: true };
  };
  S.changePassword = function (current, next) {
    if (me.pass !== U.sha256(me.salt + ':' + current)) return { ok: false, field: 'current', error: 'Your current password is not right.' };
    if (String(next || '').length < 6) return { ok: false, field: 'next', error: 'Use a password of at least 6 characters.' };
    me.salt = U.uid(); me.pass = U.sha256(me.salt + ':' + next);
    save();
    return { ok: true };
  };
  S.setPref = function (key, value) { me.prefs = me.prefs || {}; me.prefs[key] = value; save(); emit('prefs', { key: key }); };
  S.pref = function (key) { return me && me.prefs ? me.prefs[key] : null; };
  /* Puts the demo shelves back the way they shipped. */
  S.resetDemo = function () {
    const demo = F.data.buildDemo(Date.now(), U.sha256);
    const wasMe = me && me.id === demo.id;
    db.users[demo.id] = demo;
    save();
    if (wasMe) { me = demo; emit('auth', { user: me, refresh: true }); }
  };
  S.deleteAccount = function () {
    if (!me) return;
    delete db.users[me.id];
    save();
    S.logout();
  };
  S.exportData = function () {
    const copy = JSON.parse(JSON.stringify(me));
    delete copy.pass; delete copy.salt;
    return JSON.stringify(copy, null, 2);
  };

  /* ---------- Shelves, ratings, progress ---------- */
  const EMPTY = Object.freeze({ status: null, rating: 0, chapter: 0, review: null });
  function entry(id, create) {
    if (!me) return EMPTY;
    let e = me.books[id];
    if (!e && create) e = me.books[id] = { status: null, rating: 0, chapter: 0 };
    return e || EMPTY;
  }
  function dayKey(ts) { return U.dayKey(ts); }
  function logDay(ts) { me.days[dayKey(ts)] = 1; }

  S.entry = function (id) { return entry(id); };
  S.progress = function (id) {
    const b = B.get(id), e = entry(id);
    const ch = e.status === 'read' ? b.chapters : U.clamp(e.chapter || 0, 0, b.chapters);
    return { chapter: ch, total: b.chapters, ratio: ch / b.chapters, pct: Math.round(ch / b.chapters * 100) };
  };
  /* "Chapter 16 of 20 · 80%" */
  S.where = function (id) {
    const b = B.get(id), p = S.progress(id);
    return B.position(b, p.chapter) + ' · ' + (p.chapter <= 1 ? 'just started' : p.pct + '%');
  };
  S.rate = function (id, n) {
    const e = entry(id, true), prev = e.rating || 0;
    e.rating = prev === n ? 0 : n;
    e.ratedAt = e.rating ? Date.now() : null;
    save(); emit('book', { id: id, what: 'rating', prev: prev, value: e.rating });
    return e.rating;
  };
  S.setStatus = function (id, status) {
    const e = entry(id, true), b = B.get(id), prev = e.status || null, now = Date.now();
    if (prev === status) return prev;
    e.status = status || null;
    if (status === 'want') e.addedAt = now;
    if (status === 'reading') {
      e.startedAt = prev === 'dnf' && e.startedAt ? e.startedAt : now;
      if (!(e.chapter >= 1) || e.chapter >= b.chapters) e.chapter = 1;
      e.addedAt = e.addedAt || now;
    }
    if (status === 'read') {
      e.finishedAt = now; e.chapter = b.chapters;
      e.startedAt = e.startedAt || now; e.addedAt = e.addedAt || now;
      logDay(now);
    }
    if (status === 'dnf') { e.stoppedAt = now; e.addedAt = e.addedAt || now; }
    save(); emit('book', { id: id, what: 'status', prev: prev, value: e.status });
    return e.status;
  };
  S.setChapter = function (id, chapter) {
    const e = entry(id, true), b = B.get(id), prev = e.chapter || 0;
    const ch = U.clamp(Math.round(chapter), 1, b.chapters);
    if (ch === prev && e.status === 'reading') return ch;
    e.chapter = ch;
    if (ch > prev) logDay(Date.now());
    if (e.status !== 'reading') { e.status = 'reading'; e.startedAt = e.startedAt || Date.now(); e.addedAt = e.addedAt || Date.now(); }
    save(); emit('book', { id: id, what: 'progress', prev: prev, value: ch });
    return ch;
  };
  S.snapshot = function (id) { return JSON.stringify({ e: (me && me.books[id]) || null, d: me ? me.days : {} }); };
  S.restore = function (id, snap) {
    const v = JSON.parse(snap);
    if (v.e) me.books[id] = v.e; else delete me.books[id];
    me.days = v.d || me.days;
    save(); emit('book', { id: id, what: 'restore' });
  };

  /* ---------- Reviews ---------- */
  S.saveReview = function (id, text) {
    const e = entry(id, true), isNew = !e.review;
    e.review = { text: String(text).trim(), at: Date.now() };
    save(); emit('book', { id: id, what: 'review' });
    return isNew;
  };
  S.deleteReview = function (id) {
    const e = entry(id, true);
    e.review = null;
    save(); emit('book', { id: id, what: 'review' });
  };
  S.isHelpful = function (id, key) { return !!(me && me.helpful[id + ':' + key]); };
  S.toggleHelpful = function (id, key) {
    const k = id + ':' + key;
    if (me.helpful[k]) delete me.helpful[k]; else me.helpful[k] = 1;
    save(); emit('helpful', { id: id, key: key });
    return !!me.helpful[k];
  };

  /* ---------- Derived views ---------- */
  const DATE_OF = { read: 'finishedAt', reading: 'startedAt', want: 'addedAt', dnf: 'stoppedAt' };
  const DATE_WORD = { read: 'Finished', reading: 'Started', want: 'Added', dnf: 'Stopped' };
  S.STATUS = { read: 'Read', reading: 'Reading', want: 'Want to Read', dnf: 'Did Not Finish' };
  S.SHELF_NAME = { read: 'Read', reading: 'Currently Reading', want: 'Want to Read', dnf: 'Did Not Finish' };
  S.dateOf = function (e) { return e.status ? (e[DATE_OF[e.status]] || e.addedAt || 0) : 0; };
  S.dateLabel = function (e) { return e.status ? DATE_WORD[e.status] + ' ' + U.fmtDate(S.dateOf(e)) : ''; };
  S.counts = function () {
    const c = { all: 0, read: 0, reading: 0, want: 0, dnf: 0 };
    if (!me) return c;
    for (const id in me.books) {
      const st = me.books[id].status;
      if (st && B.get(id)) { c[st]++; c.all++; }
    }
    return c;
  };
  /* Books on a shelf ("all" for every shelf): what you are reading first, then newest activity. */
  S.shelf = function (status) {
    const out = [];
    if (!me) return out;
    for (const id in me.books) {
      const e = me.books[id], b = B.get(id);
      if (!b || !e.status) continue;
      if (status && status !== 'all' && e.status !== status) continue;
      out.push({ book: b, entry: e, date: S.dateOf(e) });
    }
    out.sort(function (x, y) {
      const rx = x.entry.status === 'reading' ? 1 : 0, ry = y.entry.status === 'reading' ? 1 : 0;
      return ry - rx || y.date - x.date;
    });
    return out;
  };
  S.streak = function () {
    if (!me) return 0;
    let n = 0, t = Date.now();
    if (!me.days[dayKey(t)]) t -= U.DAY;
    while (me.days[dayKey(t)]) { n++; t -= U.DAY; }
    return n;
  };
  S.stats = function () {
    const year = new Date().getFullYear();
    let readThisYear = 0, sum = 0, rated = 0, reviews = 0;
    if (me) {
      for (const id in me.books) {
        const e = me.books[id];
        if (!B.get(id)) continue;
        if (e.status === 'read' && new Date(e.finishedAt).getFullYear() === year) readThisYear++;
        if (e.rating) { sum += e.rating; rated++; }
        if (e.review) reviews++;
      }
    }
    const goal = me ? me.goal : 12;
    return {
      /* With nothing rated yet the average is a dash, not a made-up zero. */
      year: year, readThisYear: readThisYear, avg: rated ? (sum / rated).toFixed(1) : '–', rated: rated, reviews: reviews,
      streak: S.streak(), goal: goal, goalRatio: U.clamp(readThisYear / goal, 0, 1)
    };
  };
  S.setGoal = function (n) {
    me.goal = U.clamp(Math.round(n), 1, 200);
    save(); emit('goal');
    return me.goal;
  };
  /* What you have been up to, newest first, read straight off the shelves. */
  S.activity = function (limit) {
    const ev = [];
    if (!me) return ev;
    for (const id in me.books) {
      const e = me.books[id], b = B.get(id);
      if (!b) continue;
      if (e.status === 'read' && e.finishedAt) ev.push({ at: e.finishedAt, type: 'finished', book: b });
      if (e.status === 'reading' && e.startedAt) ev.push({ at: e.startedAt, type: 'started', book: b });
      if (e.status === 'want' && e.addedAt) ev.push({ at: e.addedAt, type: 'want', book: b });
      if (e.status === 'dnf' && e.stoppedAt) ev.push({ at: e.stoppedAt, type: 'stopped', book: b });
      if (e.review) ev.push({ at: e.review.at + 1, type: 'reviewed', book: b });
      else if (e.rating && e.ratedAt && e.ratedAt !== e.finishedAt) ev.push({ at: e.ratedAt + 1, type: 'rated', book: b, rating: e.rating });
    }
    ev.sort(function (a, b) { return b.at - a.at; });
    return ev.slice(0, limit || 8);
  };
  S.genreCounts = function () {
    const counts = {};
    if (me) {
      for (const id in me.books) {
        const b = B.get(id);
        if (b && me.books[id].status === 'read') counts[b.genre] = (counts[b.genre] || 0) + 1;
      }
    }
    return Object.keys(counts).map(function (g) { return { genre: g, count: counts[g] }; }).sort(function (a, b) { return b.count - a.count; });
  };

  /* ---------- Lists ---------- */
  S.lists = function () { return me ? me.lists : []; };
  S.list = function (id) { return S.lists().filter(function (l) { return l.id === id; })[0] || null; };
  S.createList = function (name, desc) {
    const l = { id: 'l_' + U.uid(), name: String(name).trim().slice(0, 60), desc: String(desc || '').trim().slice(0, 200), createdAt: Date.now(), books: [] };
    me.lists.unshift(l);
    save(); emit('lists', { id: l.id, what: 'create' });
    return l;
  };
  S.updateList = function (id, f) {
    const l = S.list(id);
    if (!l) return;
    l.name = String(f.name).trim().slice(0, 60); l.desc = String(f.desc || '').trim().slice(0, 200);
    save(); emit('lists', { id: id, what: 'update' });
  };
  S.deleteList = function (id) {
    const i = me.lists.findIndex(function (l) { return l.id === id; });
    if (i < 0) return null;
    const removed = me.lists.splice(i, 1)[0];
    save(); emit('lists', { id: id, what: 'delete' });
    return { list: removed, index: i };
  };
  S.restoreList = function (r) {
    me.lists.splice(Math.min(r.index, me.lists.length), 0, r.list);
    save(); emit('lists', { id: r.list.id, what: 'create' });
  };
  S.inList = function (listId, bookId) { const l = S.list(listId); return !!l && l.books.indexOf(bookId) >= 0; };
  S.toggleInList = function (listId, bookId) {
    const l = S.list(listId);
    if (!l) return false;
    const i = l.books.indexOf(bookId);
    if (i >= 0) l.books.splice(i, 1); else l.books.push(bookId);
    save(); emit('lists', { id: listId, what: 'books', book: bookId });
    return i < 0;
  };

  /* Puts a book back at a given place in a list (used to undo a removal). */
  S.insertInList = function (listId, bookId, index) {
    const l = S.list(listId);
    if (!l || l.books.indexOf(bookId) >= 0) return;
    l.books.splice(U.clamp(index, 0, l.books.length), 0, bookId);
    save(); emit('lists', { id: listId, what: 'books', book: bookId });
  };

  /* ---------- Notifications ---------- */
  S.notes = function () { return me ? me.notes.slice().sort(function (a, b) { return b.at - a.at; }) : []; };
  S.unread = function () { return me ? me.notes.filter(function (n) { return !n.read; }).length : 0; };
  S.readNote = function (id) {
    const n = me.notes.filter(function (x) { return x.id === id; })[0];
    if (n && !n.read) { n.read = true; save(); emit('notes'); }
  };
  S.readAllNotes = function () {
    me.notes.forEach(function (n) { n.read = true; });
    save(); emit('notes');
  };

  load();
})();
