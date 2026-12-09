# Arold’s Library

Arold’s Library is a working build of the Folio design handoff: rate books, shelve them, track what you are reading, write reviews, keep lists, and browse a ranked Top 100 of classics.

## Run it

Open `index.html` in a browser. There is nothing to install or build.

If you would rather have a localhost address:

```bash
python3 serve.py
```

That serves the app at http://localhost:4173 (pass another port as the first argument).

### In XAMPP

The app is plain HTML, CSS and JavaScript. `index.php` holds the page with a short PHP comment on top, and loads the styles from `css/` and the scripts from `js/`. MySQL is not used and does not need to be running.

1. Copy this whole folder into XAMPP's `htdocs` folder. The folder's name becomes the address, so name it `arolds-library`:
   - Windows: `C:\xampp\htdocs\arolds-library`
   - Mac: `/Applications/XAMPP/htdocs/arolds-library`
2. Open the XAMPP Control Panel and start **Apache**.
3. Go to http://localhost/arolds-library/index.php

http://localhost/arolds-library/ opens the same page: Apache picks `index.php` or `index.html`, whichever its settings list first (XAMPP on Mac lists `index.html` first).

To read or change the code, open the `arolds-library` folder in Visual Studio Code. Copy the whole folder, not just `index.php`: the page needs `css/`, `js/` and `assets/` beside it.

`index.html` is the same page for the live copy, because GitHub Pages does not run PHP. If you change one, make the same change in the other; `python3 tools/check.py` reports when they differ.

The live copy is at https://arolds-library.github.io and the source is at https://github.com/arolds-library/arolds-library.github.io.

On the login page, **Use the demo account** signs you in as a member whose shelves are already filled. You can also sign up, or browse the Top Charts and book pages without an account.

## What is where

| Path | What it holds |
| --- | --- |
| `index.html` | The page and the order scripts load in |
| `index.php` | The same page with a PHP comment on top, for XAMPP |
| `css/folio.css` | The design system and every style, including phone and tablet layouts |
| `js/util.js` | Small helpers: safe HTML templates, DOM, formatting, hashing |
| `js/motion.js` | Springs, page transitions, gestures, confetti, Reduce Motion |
| `js/data.books.js`, `js/data.credits.js`, `js/data.seed.js` | The 100 books, their cover credits, and the demo member |
| `js/catalog.js` | Rankings, genres, search |
| `js/store.js` | Accounts and everything a member saves. The only file that touches storage |
| `js/ui.js` | Shared pieces: stars, shelf button, menus, sheets, toasts, sliders |
| `js/shell.js` | Sidebar (tab bar on phones), search, notifications, account menu |
| `js/pages/*.js` | One file per screen |
| `js/router.js`, `js/app.js` | Routes and start-up |
| `assets/covers/` | Cover images (`l/` 500 px wide, `s/` 120 px wide) and `CREDITS.md` |
| `tools/check.py` | An end-to-end check that drives the app in a real browser |

## Check that it still works

```bash
python3 tools/check.py
```

This drives the app in headless Chrome. It signs in with the demo account, visits every page at desktop, phone and tablet sizes, rates and shelves a book, moves the progress slider, writes a review, searches, uses touch on the phone layout, and opens the app straight from disk. It runs on a spare port with a throwaway browser profile, so your own shelves are not touched. It needs Google Chrome and takes a minute or two. Add `--shots some-folder` to keep screenshots of the main screens.

## Your data

Accounts, shelves, ratings, progress, reviews and lists are saved in this browser's local storage (key `folio.v1`). There is no server, so nothing leaves the machine and nothing syncs between browsers.

Signing in keeps one member's shelves apart from another's on the same browser. It is not security: anyone who can open this browser's storage can read it. To put this online for real, replace `js/store.js` with calls to a server; every page goes through that one file.

**Profile → Your data** downloads a copy. **Profile → Demo data** puts the demo account back the way it started.

## Motion

Movement runs on spring physics, so it can be interrupted and picks up from wherever it is. Covers travel between a list and the book page, selection pills glide, sheets can be dragged down and flicked away on a phone, and numbers roll when they change. Page transitions use the View Transitions API; browsers without it change pages without the slide.

Reduce Motion is respected, from the system setting or from **Profile → Reduce motion**: movement goes away and pages cross-fade.

## Shortcuts

`⌘K` (or `Ctrl K`) and `/` open search. Arrow keys work in the search results, star ratings, shelf controls and the progress slider.

## Covers and fonts

The covers are early-edition scans, original illustrations and period posters, nearly all from Wikimedia Commons. Sources and licences are listed in `assets/covers/CREDITS.md`, and each book page credits its own cover.

Space Grotesk and Silkscreen load from Google Fonts. Offline, the app still works and falls back to system fonts.
