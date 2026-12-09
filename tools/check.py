#!/usr/bin/env python3
"""End-to-end check of Folio: drives the real app in headless Chrome and reports what passed.

    python3 tools/check.py              run every check
    python3 tools/check.py --shots DIR  also save screenshots of the main screens into DIR

It signs in with the demo account, visits every page at desktop, phone and tablet sizes,
rates, shelves, moves the progress slider, writes a review, searches, uses touch on the
phone layout, and opens the app straight from disk. It starts its own copy of serve.py on
a spare port and its own throwaway browser profile, so it never touches your own data.

Needs Google Chrome (or Chromium or Edge) and nothing else: it speaks the DevTools
protocol directly, over a small WebSocket client written below.
"""
import base64
import json
import os
import pathlib
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BROWSERS = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'msedge',
]


def find_browser():
    for b in BROWSERS:
        path = b if os.path.isabs(b) else shutil.which(b)
        if path and os.path.exists(path):
            return path
    return None


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


class WS:
    """Just enough of a WebSocket client for the DevTools protocol."""

    def __init__(self, url):
        hostport, path = url[len('ws://'):].split('/', 1)
        host, port = hostport.split(':')
        self.s = socket.create_connection((host, int(port)))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                        'Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n' % (path, hostport, key)).encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            chunk = self.s.recv(4096)
            if not chunk:
                raise RuntimeError('handshake closed')
            buf += chunk
        head, rest = buf.split(b'\r\n\r\n', 1)
        if b' 101 ' not in head.split(b'\r\n')[0]:
            raise RuntimeError(head.decode(errors='replace'))
        self.buf = rest

    def _frame(self, op, data):
        n = len(data)
        head = bytearray([0x80 | op])
        if n < 126:
            head.append(0x80 | n)
        elif n < 65536:
            head.append(0x80 | 126)
            head += struct.pack('>H', n)
        else:
            head.append(0x80 | 127)
            head += struct.pack('>Q', n)
        mask = os.urandom(4)
        head += mask
        self.s.sendall(bytes(head) + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def send(self, text):
        self._frame(1, text.encode())

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.s.recv(1 << 16)
            if not chunk:
                raise RuntimeError('socket closed')
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def recv(self):
        parts = []
        while True:
            b1, b2 = self._read(2)
            fin, op, n = b1 & 0x80, b1 & 0x0f, b2 & 0x7f
            if n == 126:
                n = struct.unpack('>H', self._read(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self._read(8))[0]
            if b2 & 0x80:
                self._read(4)
            data = self._read(n)
            if op == 8:
                raise RuntimeError('closed by peer')
            if op == 9:
                self._frame(10, data)
                continue
            if op == 10:
                continue
            parts.append(data)
            if fin:
                return b''.join(parts).decode('utf-8')


class Page:
    def __init__(self, ws):
        self.ws, self.id, self.events = ws, 0, []

    def call(self, method, **params):
        self.id += 1
        mid = self.id
        self.ws.send(json.dumps({'id': mid, 'method': method, 'params': params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get('id') == mid:
                if 'error' in msg:
                    raise RuntimeError('%s: %s' % (method, msg['error']))
                return msg.get('result', {})
            self.events.append(msg)

    def eval(self, expr):
        r = self.call('Runtime.evaluate', expression=expr, awaitPromise=True, returnByValue=True, userGesture=True)
        if 'exceptionDetails' in r:
            raise RuntimeError('JS: ' + json.dumps(r['exceptionDetails'])[:900])
        return r['result'].get('value')


RESULTS = []


def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok), detail))
    print('%s  %s%s' % ('PASS' if ok else 'FAIL', name, ('  — ' + str(detail)) if detail != '' else ''), flush=True)


def step(name):
    """Run a block as one named step: an exception becomes a failed check instead of ending the run."""
    def deco(fn):
        try:
            fn()
        except Exception as err:  # noqa: BLE001
            check(name, False, '%s: %s' % (type(err).__name__, str(err)[:400]))
    return deco


def q(sel):
    return 'document.querySelector(%s)' % json.dumps(sel)


def wait(page, expr, timeout=8.0, what=None):
    t0 = time.time()
    while time.time() - t0 < timeout:
        v = page.eval(expr)
        if v:
            return v
        time.sleep(0.1)
    raise AssertionError('timed out waiting for: ' + (what or expr))


def settle(page, extra=0.6):
    stable, t0 = 0, time.time()
    while time.time() - t0 < 8:
        busy = page.eval("!!document.documentElement.dataset.nav || document.readyState !== 'complete'")
        stable = 0 if busy else stable + 1
        if stable >= 2:
            break
        time.sleep(0.1)
    time.sleep(extra)


def go(page, route):
    page.eval('location.hash = %s' % json.dumps(route))
    settle(page)


def center(page, sel, scroll=True):
    r = page.eval("""(() => { const el = %s; if (!el) return null;
        %s
        const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.left, r.top, r.width, r.height]; })()"""
                  % (q(sel), "el.scrollIntoView({ block: 'center', inline: 'nearest' });" if scroll else ''))
    if not r:
        raise AssertionError('no element for ' + sel)
    if scroll:
        time.sleep(0.25)
        r = page.eval("(() => { const r = %s.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.left, r.top, r.width, r.height]; })()" % q(sel))
    return r


def click(page, sel, scroll=True):
    x, y = center(page, sel, scroll)[:2]
    page.call('Input.dispatchMouseEvent', type='mouseMoved', x=x, y=y)
    page.call('Input.dispatchMouseEvent', type='mousePressed', x=x, y=y, button='left', clickCount=1)
    page.call('Input.dispatchMouseEvent', type='mouseReleased', x=x, y=y, button='left', clickCount=1)


def tap(page, sel, scroll=True):
    x, y = center(page, sel, scroll)[:2]
    page.call('Input.dispatchTouchEvent', type='touchStart', touchPoints=[{'x': x, 'y': y}])
    time.sleep(0.05)
    page.call('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])


def touch_drag(page, x0, y0, x1, y1, steps=10, pause=0.03):
    page.call('Input.dispatchTouchEvent', type='touchStart', touchPoints=[{'x': x0, 'y': y0}])
    for i in range(1, steps + 1):
        time.sleep(pause)
        t = i / steps
        page.call('Input.dispatchTouchEvent', type='touchMove', touchPoints=[{'x': x0 + (x1 - x0) * t, 'y': y0 + (y1 - y0) * t}])
    time.sleep(pause)
    page.call('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])


def key(page, k, code, vk):
    page.call('Input.dispatchKeyEvent', type='rawKeyDown', key=k, code=code, windowsVirtualKeyCode=vk)
    page.call('Input.dispatchKeyEvent', type='keyUp', key=k, code=code, windowsVirtualKeyCode=vk)


def shot(page, out, name):
    if not out:
        return None
    data = page.call('Page.captureScreenshot', format='png')['data']
    path = os.path.join(out, name + '.png')
    with open(path, 'wb') as f:
        f.write(base64.b64decode(data))
    return path


PROBE = """(() => {
  const de = document.documentElement, imgs = Array.from(document.images);
  const vis = imgs.filter(i => { const r = i.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; });
  const pg = document.querySelector('.page') || document.querySelector('.login');
  return { hash: location.hash, title: document.title, overflow: de.scrollWidth - de.clientWidth, imgs: imgs.length,
    broken: imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')),
    pending: vis.filter(i => !i.complete).length,
    h1: ((document.querySelector('h1') || {}).textContent || '').trim().slice(0, 60),
    page: pg ? pg.className : '', text: pg ? pg.textContent.trim().length : 0 };
})()"""

ROUTES = ['#/', '#/charts', '#/book/dracula', '#/book/great-gatsby', '#/shelves', '#/shelves/reading', '#/shelves/want',
          '#/lists', '#/lists/l_gothic', '#/profile', '#/search/gothic', '#/search/zzzzqq', '#/nope', '#/book/nope']


def sweep(page, label, out, shots=()):
    for route in ROUTES:
        go(page, route)
        time.sleep(0.2)
        p = page.eval(PROBE)
        t0 = time.time()
        while p['pending'] and time.time() - t0 < 5:
            time.sleep(0.2)
            p = page.eval(PROBE)
        ok = p['overflow'] <= 0 and not p['broken'] and not p['pending'] and p['text'] > 20 and p['hash'] == route
        check('%s %s' % (label, route), ok, 'title=%r overflow=%s imgs=%s broken=%s pending=%s' % (p['title'], p['overflow'], p['imgs'], p['broken'][:3], p['pending']))
        if route in shots:
            shot(page, out, '%s%s' % (label, route.replace('#', '').replace('/', '_')))


def sign_in_demo(page):
    go(page, '#/login')
    wait(page, '!!%s' % q('[data-demo]'), 8, 'demo shortcut')
    click(page, '[data-demo]')
    time.sleep(0.3)
    click(page, '.login form [type="submit"]')
    wait(page, '!!(window.Folio && Folio.store.user())', 8, 'signed in')
    settle(page, 0.9)


def stop(proc):
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except Exception:  # noqa: BLE001
        proc.kill()


def main():
    out = None
    if '--shots' in sys.argv:
        out = os.path.abspath(sys.argv[sys.argv.index('--shots') + 1])
        os.makedirs(out, exist_ok=True)
    browser = find_browser()
    if not browser:
        print('This check needs Google Chrome, Chromium or Edge, and none was found.')
        sys.exit(2)

    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    tmp = tempfile.mkdtemp(prefix='folio-check-')
    web, debug = free_port(), free_port()
    server = subprocess.Popen([sys.executable, os.path.join(ROOT, 'serve.py'), str(web)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    chrome = subprocess.Popen([browser, '--headless=new', '--remote-debugging-port=%d' % debug, '--user-data-dir=' + os.path.join(tmp, 'profile'),
                               '--no-first-run', '--no-default-browser-check', '--window-size=1400,1000', 'about:blank'],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        base = 'http://localhost:%d/index.html' % web
        ws_url = None
        for _ in range(200):
            try:
                with opener.open('http://127.0.0.1:%d/index.html' % web, timeout=1) as r:
                    r.read(1)
                with opener.open('http://127.0.0.1:%d/json/list' % debug, timeout=1) as r:
                    pages = [t for t in json.loads(r.read().decode()) if t.get('type') == 'page']
                if pages:
                    ws_url = pages[0]['webSocketDebuggerUrl']
                    break
            except Exception:  # noqa: BLE001
                pass
            time.sleep(0.1)
        if not ws_url:
            raise RuntimeError('the browser or the local server did not start')
        page = Page(WS(ws_url))
        for d in ('Page', 'Runtime', 'Log'):
            page.call(d + '.enable')
        run(page, base, os.path.join(ROOT, 'index.html'), out)
    finally:
        stop(chrome)
        stop(server)
        shutil.rmtree(tmp, ignore_errors=True)

    with open(os.path.join(ROOT, 'index.html'), encoding='utf-8') as f:
        html = f.read()
    with open(os.path.join(ROOT, 'index.php'), encoding='utf-8') as f:
        php = f.read()
    head, sep, body = php.partition('?>\n')
    check('xampp: index.php is a PHP comment followed by the same page as index.html',
          head.startswith('<?php') and sep and body == html)

    bad = [r for r in RESULTS if not r[1]]
    print('\n%d checks, %d failed' % (len(RESULTS), len(bad)))
    if out:
        print('Screenshots are in ' + out)
    sys.exit(1 if bad else 0)


def run(page, base, disk, out):
    # ------------------------------------------------------------------ desktop, mouse and keyboard
    page.call('Emulation.setDeviceMetricsOverride', width=1400, height=1000, deviceScaleFactor=1, mobile=False)
    page.call('Page.navigate', url=base)
    wait(page, "document.readyState === 'complete' && !!window.Folio && location.hash.length > 1", 15, 'app start')
    settle(page)
    env = page.eval("({ hash: location.hash, hover: matchMedia('(hover: hover)').matches, reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, vt: !!document.startViewTransition, hidden: document.hidden, fonts: document.fonts.check('16px \"Space Grotesk\"') })")
    check('desktop: app starts', True, env)

    @step('desktop: demo sign-in')
    def _():
        sign_in_demo(page)
        u = page.eval('({ hash: location.hash, counts: Folio.store.counts() })')
        check('desktop: demo sign-in', u['hash'] == '#/', u)

    sweep(page, 'desktop', out, shots=('#/', '#/book/dracula'))

    @step('desktop: every book has both cover sizes')
    def _():
        r = page.eval("""(async () => { const ids = Folio.books.all.map(b => b.id);
          const load = src => new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth > 20 && i.naturalHeight > 20); i.onerror = () => res(false); i.src = src; });
          const bad = []; for (const id of ids) for (const s of ['l', 's']) if (!(await load('assets/covers/' + s + '/' + id + '.jpg'))) bad.push(s + '/' + id);
          return { books: ids.length, unique: new Set(ids).size, bad }; })()""")
        check('desktop: every book has both cover sizes', r['books'] == r['unique'] and r['books'] >= 100 and not r['bad'], r)

    tb = page.eval("Folio.books.all.filter(b => !Folio.store.entry(b.id).status && !Folio.store.entry(b.id).rating && !Folio.store.entry(b.id).review).slice(0, 3).map(b => ({ id: b.id, chapters: b.chapters }))")
    b1, b2 = tb[0], tb[1]
    entry = lambda bid: page.eval('Folio.store.entry(%s)' % json.dumps(bid))  # noqa: E731

    @step('desktop: rate, shelve, progress, review')
    def _():
        go(page, '#/book/' + b1['id'])
        click(page, '.book-main [data-stars="%s"] [data-star="4"]' % b1['id'])
        time.sleep(0.4)
        check('desktop: click a star rates the book', entry(b1['id']).get('rating') == 4, entry(b1['id']))

        click(page, '[data-seg="status:%s"] .seg-btn[data-value="reading"]' % b1['id'])
        time.sleep(0.9)
        row = page.eval("(() => { const el = %s; return { open: el.classList.contains('is-open'), inert: el.hasAttribute('inert'), h: el.getBoundingClientRect().height }; })()" % q('[data-reading-only="%s"]' % b1['id']))
        check('desktop: shelving as Currently Reading opens the progress row', entry(b1['id']).get('status') == 'reading' and row['open'] and not row['inert'] and row['h'] > 20, row)

        cx, cy, left, top, w, h = center(page, '.book-main [data-slider="%s"]' % b1['id'])
        page.call('Input.dispatchMouseEvent', type='mouseMoved', x=left + w * .1, y=cy)
        page.call('Input.dispatchMouseEvent', type='mousePressed', x=left + w * .1, y=cy, button='left', clickCount=1)
        for i in range(1, 11):
            page.call('Input.dispatchMouseEvent', type='mouseMoved', x=left + w * (.1 + .05 * i), y=cy, button='left', buttons=1)
            time.sleep(0.02)
        page.call('Input.dispatchMouseEvent', type='mouseReleased', x=left + w * .6, y=cy, button='left', clickCount=1)
        time.sleep(0.5)
        ch = entry(b1['id']).get('chapter')
        check('desktop: dragging the slider sets the chapter', ch and abs(ch / b1['chapters'] - .6) < .12, 'chapter %s of %s' % (ch, b1['chapters']))

        page.eval('%s.focus()' % q('.book-main [data-slider="%s"]' % b1['id']))
        key(page, 'ArrowRight', 'ArrowRight', 39)
        time.sleep(0.4)
        ch2 = entry(b1['id']).get('chapter')
        check('desktop: arrow key moves the slider one chapter', ch2 == ch + 1, '%s -> %s' % (ch, ch2))

        click(page, '[data-action="review"][data-id="%s"]' % b1['id'])
        wait(page, '!!%s' % q('.sheet textarea'), 5, 'review sheet')
        time.sleep(0.7)
        geo = page.eval("(() => { const r = %s.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, w: r.width, focus: document.activeElement.tagName }; })()" % q('.sheet'))
        check('desktop: review sheet opens centred with the text box focused', geo['focus'] == 'TEXTAREA' and 0 < geo['top'] and geo['bottom'] < 1000, geo)
        page.call('Input.insertText', text='A fresh check of the review box, written by the end to end run.')
        click(page, '.sheet [data-save]', scroll=False)
        time.sleep(0.9)
        e = entry(b1['id'])
        mine = page.eval("(() => { const m = %s; return m ? m.textContent : ''; })()" % q('.mine .review-text'))
        check('desktop: review is saved and shown', bool(e.get('review')) and 'end to end run' in e['review']['text'] and 'end to end run' in mine and not page.eval('!!%s' % q('.sheet')), mine[:60])

        click(page, '[data-seg="status:%s"] .seg-btn[data-value="reading"]' % b1['id'])
        time.sleep(0.5)
        off = entry(b1['id']).get('status')
        toast = page.eval("(() => { const t = %s; return t ? t.textContent.trim() : ''; })()" % q('#toasts .toast'))
        click(page, '#toasts .toast-action', scroll=False)
        time.sleep(0.6)
        check('desktop: tapping the current shelf removes it, Undo puts it back', not off and entry(b1['id']).get('status') == 'reading', 'toast=%r' % toast)

    @step('desktop: search with the keyboard')
    def _():
        go(page, '#/')
        page.eval('document.activeElement && document.activeElement.blur()')
        key(page, '/', 'Slash', 191)
        wait(page, "!!document.querySelector('.spotlight input, .search input:focus')", 4, 'search field')
        time.sleep(0.4)
        page.call('Input.insertText', text='drac')
        time.sleep(0.6)
        res = page.eval("Array.from(document.querySelectorAll('.search-item .t')).map(e => e.textContent.trim()).slice(0, 4)")
        key(page, 'Enter', 'Enter', 13)
        settle(page)
        h = page.eval('location.hash')
        check('desktop: "/" opens search, typing finds Dracula, Return opens it', any('Dracula' in t for t in res) and (h == '#/book/dracula' or h.startswith('#/search/')), 'results=%s -> %s' % (res, h))

    @step('desktop: download your data')
    def _():
        go(page, '#/profile')
        # Catch the file the page offers instead of letting the browser save it.
        page.eval("""(() => { window.__file = null;
          const make = URL.createObjectURL; URL.createObjectURL = b => { window.__file = { blob: b }; return make.call(URL, b); };
          const press = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download && window.__file) { window.__file.name = this.download; return; } return press.call(this); };
          return true; })()""")
        click(page, '[data-export]')
        time.sleep(0.5)
        r = page.eval("""(async () => { const f = window.__file; if (!f || !f.blob) return null; const text = await f.blob.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* not JSON */ }
          return { name: f.name || '', bytes: text.length, json: !!j, books: j && j.books ? Object.keys(j.books).length : 0, lists: j && j.lists ? j.lists.length : 0, secrets: !!(j && (j.pass || j.salt)) }; })()""")
        toast = page.eval("(() => { const t = %s; return t ? t.textContent.trim() : ''; })()" % q('#toasts .toast'))
        ok = bool(r) and r['name'].startswith('arolds-library-') and r['name'].endswith('.json') and r['json'] and r['books'] >= 20 and r['lists'] >= 3 and not r['secrets']
        if r:
            r['name'] = 'arolds-library-….json' if ok else r['name']
        check('desktop: Profile offers your data as a JSON file, without the password', ok, '%s toast=%r' % (r, toast))

    # ------------------------------------------------------------------ phone, touch
    page.call('Emulation.setDeviceMetricsOverride', width=375, height=812, deviceScaleFactor=2, mobile=True)
    page.call('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
    page.call('Page.reload')
    wait(page, "document.readyState === 'complete' && !!window.Folio && !!Folio.store.user()", 15, 'reload on phone')
    settle(page)
    env = page.eval("({ w: innerWidth, h: innerHeight, hoverNone: matchMedia('(hover: none)').matches, coarse: matchMedia('(pointer: coarse)').matches, bar: (() => { const s = document.querySelector('.sidebar'); if (!s) return null; const r = s.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), getComputedStyle(s).position]; })() })")
    check('phone: tab bar sits at the bottom of the screen', env['w'] == 375 and env['bar'] and env['bar'][2] == 'fixed' and env['bar'][0] > 700, env)
    sweep(page, 'phone', out, shots=('#/charts', '#/shelves'))

    @step('phone: touch on the book page')
    def _():
        go(page, '#/book/' + b2['id'])
        page.eval("window.__pc = 0; document.addEventListener('pointercancel', () => window.__pc++, true); window.__types = new Set(); document.addEventListener('pointerdown', e => window.__types.add(e.pointerType), true); true")
        tap(page, '.book-main [data-stars="%s"] [data-star="5"]' % b2['id'])
        time.sleep(0.5)
        types = page.eval('Array.from(window.__types)')
        check('phone: tapping a star rates the book', entry(b2['id']).get('rating') == 5 and types == ['touch'], 'pointer types seen: %s' % types)

        tap(page, '[data-seg="status:%s"] .seg-btn[data-value="reading"]' % b2['id'])
        time.sleep(1.0)
        seg = page.eval("(() => { const s = %s, t = s.querySelector('.seg-thumb').getBoundingClientRect(), b = s.querySelector('.seg-btn[aria-checked=\\\"true\\\"]').getBoundingClientRect(); return { cols: getComputedStyle(s).display, dx: Math.round(t.left - b.left), dy: Math.round(t.top - b.top), dw: Math.round(t.width - b.width) }; })()" % q('[data-seg="status:%s"]' % b2['id']))
        check('phone: tapping a shelf moves the book and the selection pill', entry(b2['id']).get('status') == 'reading' and abs(seg['dx']) <= 4 and abs(seg['dy']) <= 4, seg)

        cx, cy, left, top, w, h = center(page, '.book-main [data-slider="%s"]' % b2['id'])
        y_before = page.eval('scrollY')
        touch_drag(page, left + w * .1, cy, left + w * .8, cy + 70, steps=14)
        time.sleep(0.6)
        ch = entry(b2['id']).get('chapter')
        st = page.eval('({ scrolled: scrollY - %s, cancels: window.__pc })' % y_before)
        check('phone: dragging the slider with a finger sets the chapter without scrolling the page', ch and abs(ch / b2['chapters'] - .8) < .15 and st['scrolled'] == 0 and st['cancels'] == 0, 'chapter %s of %s, %s' % (ch, b2['chapters'], st))

    @step('phone: review sheet and the on-screen keyboard')
    def _():
        tap(page, '[data-action="review"][data-id="%s"]' % b2['id'])
        wait(page, '!!%s' % q('.sheet textarea'), 5, 'review sheet')
        time.sleep(1.0)
        geo_js = """(() => { const s = document.querySelector('.sheet'); if (!s) return null;
          const r = s.getBoundingClientRect(), save = s.querySelector('[data-save]').getBoundingClientRect(), ta = s.querySelector('textarea').getBoundingClientRect(), body = s.querySelector('.sheet-body').getBoundingClientRect(), cs = getComputedStyle(document.documentElement);
          const R = Math.round; return { top: R(r.top), bottom: R(r.bottom), height: R(r.height), saveBottom: R(save.bottom), taTop: R(ta.top), taBottom: R(ta.bottom), bodyTop: R(body.top), bodyBottom: R(body.bottom), kb: cs.getPropertyValue('--kb').trim(), vvh: cs.getPropertyValue('--vvh').trim(), focus: document.activeElement.tagName }; })()"""
        g0 = page.eval(geo_js)
        toasts = page.eval("document.querySelectorAll('#toasts .toast').length")
        check('phone: review opens as a bottom sheet, and the earlier toast gets out of its way', g0['bottom'] == 812 and g0['top'] >= 60 and g0['kb'] == '' and toasts == 0, '%s toasts=%s' % (g0, toasts))
        shot(page, out, 'phone_sheet')

        page.eval("""(() => { const vv = window.visualViewport; window.__kb = (h, top) => {
            if (h == null) { delete vv.height; delete vv.offsetTop; }
            else { Object.defineProperty(vv, 'height', { get: () => h, configurable: true }); Object.defineProperty(vv, 'offsetTop', { get: () => top || 0, configurable: true }); }
            vv.dispatchEvent(new Event('resize')); }; return true; })()""")
        page.eval('%s.focus(); true' % q('.sheet textarea'))
        page.eval('window.__kb(812 - 336, 0); true')
        time.sleep(0.8)
        g1 = page.eval(geo_js)
        ok = (g1['kb'] == '336px' and g1['vvh'] == '476px' and g1['bottom'] == 476 and g1['top'] >= 0 and g1['saveBottom'] <= 476
              and g1['taTop'] >= g1['bodyTop'] - 1 and g1['taBottom'] <= g1['bodyBottom'] + 1)
        check('phone: with the keyboard up the sheet sits above it, Post button and text box in view', ok, g1)
        shot(page, out, 'phone_sheet_keyboard')

        page.eval('window.__kb(812 - 336, 120); true')
        time.sleep(0.8)
        g2 = page.eval(geo_js)
        check('phone: when the browser has already scrolled the page up, the sheet only makes up the difference', g2['kb'] == '216px' and g2['bottom'] == 812 - 216 and g2['top'] >= 120 - 1, g2)

        page.eval('window.__kb(null); true')
        time.sleep(0.8)
        g3 = page.eval(geo_js)
        check('phone: sheet returns when the keyboard goes away', g3['kb'] == '' and g3['bottom'] == 812 and g3['height'] == g0['height'], g3)

        page.call('Input.insertText', text='Typed on the phone layout by the end to end run, to check posting.')
        tap(page, '.sheet [data-save]', scroll=False)
        time.sleep(1.0)
        e = entry(b2['id'])
        toast = page.eval("(() => { const t = %s; if (!t) return null; const r = t.getBoundingClientRect(); return { text: t.textContent.trim(), bottom: Math.round(r.bottom) }; })()" % q('#toasts .toast'))
        bar_top = page.eval("Math.round(%s.getBoundingClientRect().top)" % q('.sidebar'))
        check('phone: review posts, toast shows above the tab bar', bool(e.get('review')) and toast and toast['bottom'] <= bar_top, 'toast=%s tabBarTop=%s' % (toast, bar_top))

    @step('phone: dragging a sheet')
    def _():
        time.sleep(0.6)
        tap(page, '[data-action="review"][data-id="%s"]' % b2['id'])
        wait(page, '!!%s' % q('.sheet textarea'), 5, 'review sheet again')
        time.sleep(1.0)
        cx, cy, left, top, w, h = center(page, '.sheet .sheet-bar', scroll=False)
        x = left + w * .35
        touch_drag(page, x, cy, x, cy + 60, steps=12, pause=0.05)
        time.sleep(0.9)
        g = page.eval("(() => { const s = document.querySelector('.sheet'); return s ? Math.round(s.getBoundingClientRect().bottom) : null; })()")
        check('phone: a short slow drag on the title bar springs back', g == 812, 'sheet bottom %s' % g)
        cx, cy, left, top, w, h = center(page, '.sheet .sheet-bar', scroll=False)
        touch_drag(page, x, cy, x, cy + 260, steps=5, pause=0.016)
        time.sleep(1.2)
        check('phone: a quick flick down closes the sheet', not page.eval('!!document.querySelector(".sheet")'))

    @step('phone: chips, tabs and the tab bar by touch')
    def _():
        go(page, '#/charts')
        n0 = page.eval("document.querySelectorAll('.chart-row').length")
        chip = page.eval("(() => { const c = Array.from(document.querySelectorAll('.chip')).filter(c => c.getAttribute('aria-pressed') !== 'true'); const pick = c[Math.min(5, c.length - 1)]; pick.setAttribute('data-e2e-chip', ''); return pick.textContent.trim(); })()")
        page.eval("(() => { const c = document.querySelector('[data-e2e-chip]'); c.parentElement.scrollLeft = c.offsetLeft - 40; scrollTo(0, 0); return true; })()")
        time.sleep(0.4)
        tap(page, '[data-e2e-chip]', scroll=False)
        time.sleep(1.0)
        st = page.eval("(() => { const c = document.querySelector('[data-e2e-chip]'), r = c.getBoundingClientRect(); return { pressed: c.getAttribute('aria-pressed'), mid: Math.round(r.left + r.width / 2), rows: document.querySelectorAll('.chart-row').length, wrap: getComputedStyle(c.parentElement).flexWrap, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()")
        check('phone: tapping a genre chip filters the chart; chips stay on one row', st['pressed'] == 'true' and st['wrap'] == 'nowrap' and 0 < st['rows'] <= n0 and st['overflow'] <= 0, 'chip=%r %s (rows before %s)' % (chip, st, n0))

        tap(page, '.sidebar .nav-item[href="#/shelves"]', scroll=False)
        settle(page)
        h1 = page.eval('location.hash')
        tabs = page.eval("(() => { const row = document.querySelector('.seg--tabs'); return { values: Array.from(row.querySelectorAll('.seg-btn')).map(b => b.dataset.value), scrolls: row.scrollWidth > row.clientWidth, wrap: getComputedStyle(row).flexWrap }; })()")
        page.eval("(() => { %s.scrollIntoView({ inline: 'center', block: 'nearest' }); return true; })()" % q('.seg--tabs .seg-btn[data-value="want"]'))
        time.sleep(0.5)
        tap(page, '.seg--tabs .seg-btn[data-value="want"]', scroll=False)
        settle(page)
        h2 = page.eval('location.hash')
        thumb = page.eval("(() => { const s = document.querySelector('.seg--tabs'), t = s.querySelector('.seg-thumb').getBoundingClientRect(), b = s.querySelector('.seg-btn[aria-selected=\\\"true\\\"]').getBoundingClientRect(); return { on: s.querySelector('.seg-btn[aria-selected=\\\"true\\\"]').dataset.value, dx: Math.round(t.left - b.left), mid: Math.round(b.left + b.width / 2) }; })()")
        check('phone: tab bar and shelf tabs respond to touch', h1.startswith('#/shelves') and h2 == '#/shelves/want' and thumb['on'] == 'want' and abs(thumb['dx']) <= 4, '%s -> %s %s %s' % (h1, h2, tabs, thumb))

    # ------------------------------------------------------------------ tablet
    page.call('Emulation.setDeviceMetricsOverride', width=768, height=1024, deviceScaleFactor=2, mobile=True)
    page.call('Page.reload')
    wait(page, "document.readyState === 'complete' && !!window.Folio && !!Folio.store.user()", 15, 'reload on tablet')
    settle(page)
    sweep(page, 'tablet', out, shots=('#/charts',))

    # ------------------------------------------------------------------ covers that fail to load
    @step('covers: retry and fallback')
    def _():
        ids = page.eval("Folio.books.all.slice(40, 42).map(b => ({ id: b.id, title: b.title }))")
        img = '.book-stage .cover img'
        page.call('Network.enable')
        page.call('Network.setBlockedURLs', urls=['*assets/covers/l/%s.jpg' % ids[0]['id'], '*assets/covers/l/%s.jpg' % ids[1]['id']])
        page.call('Page.reload')
        wait(page, "document.readyState === 'complete' && !!window.Folio && !!Folio.store.user()", 15, 'reload before cover test')
        settle(page)
        page.eval('location.hash = %s' % json.dumps('#/book/' + ids[0]['id']))
        wait(page, "(() => { const i = %s; return !!i && i.dataset.retried === '1'; })()" % q(img), 6, 'first failure of the cover')
        page.call('Network.setBlockedURLs', urls=['*assets/covers/l/%s.jpg' % ids[1]['id']])
        time.sleep(1.8)
        st = page.eval("(() => { const i = %s; return { hidden: i.hidden, loaded: i.classList.contains('is-loaded'), w: i.naturalWidth }; })()" % q(img))
        check('covers: a dropped image request is tried again and the cover appears', not st['hidden'] and st['loaded'] and st['w'] > 0, '%s %s' % (ids[0]['id'], st))

        go(page, '#/book/' + ids[1]['id'])
        time.sleep(2.4)
        st = page.eval("(() => { const i = %s, t = %s; return { hidden: i.hidden, retried: i.dataset.retried, title: t ? t.textContent : '', titleShown: !!t && getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().height > 0 }; })()" % (q(img), q('.book-stage .cover .cover-title')))
        check('covers: an image that stays missing gives way to the painted cover with the title', st['hidden'] and st['titleShown'] and ids[1]['title'] in st['title'], '%s %s' % (ids[1]['id'], st))
        shot(page, out, 'tablet_cover_fallback')
        page.call('Network.setBlockedURLs', urls=[])

    # ------------------------------------------------------------------ opened straight from disk
    page.call('Emulation.setTouchEmulationEnabled', enabled=False)
    page.call('Emulation.setDeviceMetricsOverride', width=1400, height=1000, deviceScaleFactor=1, mobile=False)
    page.call('Page.navigate', url=pathlib.Path(disk).as_uri())

    @step('from disk: app starts, signs in and shows pages')
    def _():
        wait(page, "document.readyState === 'complete' && !!window.Folio && location.hash.length > 1", 15, 'app start from disk')
        settle(page)
        check('from disk: app starts', page.eval("location.protocol === 'file:' && Folio.store.persistent"), page.eval('location.hash'))
        sign_in_demo(page)
        for route in ('#/', '#/charts', '#/book/dracula', '#/shelves', '#/lists/l_gothic', '#/profile'):
            go(page, route)
            time.sleep(0.4)
            p = page.eval(PROBE)
            check('from disk %s' % route, p['overflow'] <= 0 and not p['broken'] and not p['pending'] and p['text'] > 20 and p['hash'] == route, 'title=%r imgs=%s broken=%s' % (p['title'], p['imgs'], p['broken'][:3]))
        go(page, '#/book/dracula')
        click(page, '.book-main [data-stars="dracula"] [data-star="3"]')
        time.sleep(0.4)
        page.call('Page.reload')
        wait(page, "document.readyState === 'complete' && !!window.Folio", 15, 'reload from disk')
        settle(page)
        check('from disk: a rating survives a reload', page.eval("Folio.store.user() && Folio.store.entry('dracula').rating") == 3, page.eval('location.hash'))

    # ------------------------------------------------------------------ anything the pages complained about
    errs = []
    for ev in page.events:
        m, p = ev.get('method'), ev.get('params', {})
        if m == 'Runtime.exceptionThrown':
            d = p.get('exceptionDetails', {})
            errs.append('exception: %s %s' % (d.get('text'), (d.get('exception') or {}).get('description', '')[:300]))
        elif m == 'Runtime.consoleAPICalled' and p.get('type') in ('error', 'assert'):
            errs.append('console.%s: %s' % (p['type'], ' '.join(str(a.get('value', a.get('description', ''))) for a in p.get('args', []))[:300]))
        elif m == 'Log.entryAdded' and p.get('entry', {}).get('level') == 'error' and 'ERR_BLOCKED_BY_CLIENT' not in p['entry'].get('text', ''):
            errs.append('log: %s %s' % (p['entry'].get('text', '')[:200], p['entry'].get('url', '')[:120]))
    check('no errors or exceptions were logged by any page', not errs, errs[:8])


if __name__ == '__main__':
    main()
