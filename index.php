<?php
/*
 * Arold's Library
 *
 * The page for XAMPP, at http://localhost/arolds-library/index.php
 * (or /arolds-library/ where Apache looks for index.php before index.html).
 * The whole app runs in the browser:
 * the page is below, the styles are in css/ and the scripts are in js/.
 * No PHP code or MySQL database is needed.
 *
 * index.html holds the same page for the live copy on GitHub Pages, which
 * does not run PHP. Keep the two the same: tools/check.py compares them.
 */
?>
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#A9CBE0">
<meta name="description" content="Arold’s Library: rate books, fill your shelves, track what you are reading and browse the Top 100.">
<title>Arold’s Library</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect x='7' y='7' width='50' height='50' rx='13' fill='%23fff' stroke='%23092C56' stroke-width='6'/%3E%3Cpath d='M22 20a4 4 0 0 1 4-4h18v30H26a4 4 0 0 0-4 4zM22 46V20M29 25h10' fill='none' stroke='%23092C56' stroke-width='4.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Silkscreen:wght@400;700&family=Space+Grotesk:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="css/folio.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div id="app"></div>
<div id="overlays"></div>
<div id="toasts" aria-live="polite"></div>
<noscript><p style="padding:24px;font:16px system-ui">Arold’s Library needs JavaScript to run. Please turn it on and reload.</p></noscript>

<script defer src="js/util.js"></script>
<script defer src="js/motion.js"></script>
<script defer src="js/data.books.js"></script>
<script defer src="js/data.credits.js"></script>
<script defer src="js/data.seed.js"></script>
<script defer src="js/catalog.js"></script>
<script defer src="js/store.js"></script>
<script defer src="js/ui.js"></script>
<script defer src="js/shell.js"></script>
<script defer src="js/pages/login.js"></script>
<script defer src="js/pages/home.js"></script>
<script defer src="js/pages/charts.js"></script>
<script defer src="js/pages/book.js"></script>
<script defer src="js/pages/shelves.js"></script>
<script defer src="js/pages/lists.js"></script>
<script defer src="js/pages/profile.js"></script>
<script defer src="js/pages/search.js"></script>
<script defer src="js/router.js"></script>
<script defer src="js/app.js"></script>
</body>
</html>
