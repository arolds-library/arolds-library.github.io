/* Folio — sample data: the demo member, the review pool and the people around the site. */
(function () {
  'use strict';
  const F = window.Folio = window.Folio || {};
  F.data = F.data || {};
  const DAY = 86400000;

  F.data.demo = { id: 'u_demo', username: 'juan.reads', password: 'password', name: 'Juan Dela Cruz', email: 'juan@aroldslibrary.example' };

  /* The circle whose reading shows up as "friends read this". */
  F.data.friends = ['Maria S.', 'Paolo R.', 'Bea T.', 'Andres L.', 'Kiko M.', 'Liza G.', 'Noel C.', 'Ines V.'];

  F.data.reviewers = ['Tomas A.', 'Hana K.', 'Rafael D.', 'Sofia P.', 'Kenji M.', 'Amara O.', 'Luis F.', 'Priya N.', 'Jonas W.', 'Carmen E.',
    'Dae-jung L.', 'Isabel Q.', 'Marco B.', 'Yuki H.', 'Miguel Z.', 'Leila J.', 'Oskar T.', 'Camille R.', 'Diego V.', 'Nadia I.',
    'Felix G.', 'Tala M.', 'Arjun S.', 'Clara U.', 'Emeka A.', 'Rosa Y.', 'Viktor P.', 'Anya C.', 'Gabriel X.', 'Mei L.'];

  /* Short member reviews, grouped by genre. Each book mixes a few of these with its own top review. */
  F.data.reviewPool = {
    'Novel': [
      'Slow to start, then I looked up and it was two in the morning. The characters feel like people I have actually met.',
      'Not much happens and somehow everything happens. I underlined half of it.',
      'I expected homework and got a page-turner. The last third is on another level.',
      'Beautifully written, a little cold. I admired it more than I loved it.'
    ],
    'Gothic': [
      'Read it with the lights on. The atmosphere does more than any jump scare could.',
      'Fog, candlelight, one very bad decision after another. Exactly what I wanted.',
      'Creepier than I remembered, and sadder too. The monster is not who you think.',
      'The middle drags, but the dread builds so well that I forgave it.'
    ],
    'Science Fiction': [
      'Written over a century ago and it still feels like a warning addressed to us.',
      'The ideas are huge and the book is tiny. I finished it on a single train ride.',
      'Half adventure, half thought experiment. The science is dated; the questions are not.',
      'I keep thinking about the ending. Probably the highest compliment I can give.'
    ],
    'Fantasy': [
      'Pure imagination on every page. I read it aloud to my niece and we were both hooked.',
      'Stranger and funnier than the film versions. The logic is nonsense in the best way.',
      'It feels like a dream you half remember. I want to live in the illustrations.',
      'Charming, although a few chapters wander off and never quite come back.'
    ],
    'Romance': [
      'The banter. The letter. I had to put the book down and walk around the room.',
      'Two stubborn people being wrong about each other for three hundred pages. Perfect.',
      'Sharper and funnier than its reputation. The side characters steal every scene.',
      'I rolled my eyes at the first proposal and cried at the second.'
    ],
    'Satire': [
      'Somehow still the funniest thing on my shelf. The targets have not changed at all.',
      'Every chapter lands a punch. I laughed, then felt a little called out.',
      'Absurd on the surface and furious underneath. Shorter than I expected, too.',
      'Clever, though some of the jokes need the footnotes to land.'
    ],
    'Adventure': [
      'Maps, storms, betrayals. I read the last hundred pages without getting up.',
      'This is the book that made me a reader at eleven, and it holds up.',
      'Relentless pace. Every chapter ends on a hook and I fell for all of them.',
      'Great fun, even if the hero gets out of trouble a little too easily.'
    ],
    'Mystery': [
      'I was sure I had it solved. I did not have it solved.',
      'Fair clues, great atmosphere, and a detective who is insufferable in the right way.',
      'Went back and reread the first chapter the moment I finished. It was all there.',
      'The solution is a stretch, but the journey there is a delight.'
    ],
    "Children's": [
      'I reread it as an adult and it hit completely differently. Bring tissues.',
      'Warm without being syrupy. My whole family has a favourite chapter.',
      'The kind of book that makes you want to go outside and build something.',
      'Sweet and a little old-fashioned. A cosy weekend read.'
    ],
    'Drama': [
      'Better read aloud. I did all the voices and regret nothing.',
      'Saw it staged years ago; reading it slowly showed me how much I had missed.',
      'Every other line is a quote you already know. It moves faster than you would think.',
      'The language takes a few pages to settle into, then it sings.'
    ],
    'Any': [
      'Finally got to this after years on my list. It earns its place on the chart.',
      'A friend pressed this into my hands and would not leave until I started. They were right.',
      'Good, not life-changing. I am glad I read it and I will probably not reread it.',
      'Picked it for book club and we argued about it for two hours. Recommended for that alone.',
      'I took my time with this one. Some books you sip.',
      'Came for the cover, stayed for the writing.'
    ]
  };

  /* Builds the demo member relative to "now", so every date on the shelves looks recent. */
  F.data.buildDemo = function (now, hash) {
    const yearStart = new Date(new Date(now).getFullYear(), 0, 1, 9).getTime();
    const noon = new Date(now);
    noon.setHours(12, 0, 0, 0);
    const at = function (days) { return noon.getTime() - days * DAY - (days % 5) * 600000; };
    const thisYear = function (days) { return Math.max(yearStart, at(days)); };
    const books = {};

    const read = function (id, days, rating, review) {
      books[id] = {
        status: 'read', rating: rating, ratedAt: thisYear(days), addedAt: at(days + 30), startedAt: at(days + 11),
        finishedAt: thisYear(days), review: review ? { text: review, at: thisYear(Math.max(0, days - 1)) } : null
      };
    };
    read('pride-and-prejudice', 18, 5, 'Elizabeth Bennet is still the sharpest person in any room. I laughed more than I expected, and the slow thaw between her and Darcy earns every page.');
    read('frankenstein', 40, 4, null);
    read('time-machine', 128, 4, 'A hundred pages and it still out-thinks most modern sci-fi. The Morlocks are properly unsettling; the frame story drags a little.');
    read('jane-eyre', 161, 5, 'Jane refuses to be small for anyone, and I loved her for it. The Thornfield chapters kept me up way past midnight.');
    read('sherlock-holmes', 196, 5, 'Twelve cases, zero duds. Perfect one-per-night reading, and Watson is a better narrator than he gets credit for.');
    read('little-women', 233, 5, null);
    read('jekyll-and-hyde', 284, 4, null);
    read('treasure-island', 311, 4, null);
    read('christmas-carol', 338, 4, 'Read it in one sitting on a rainy night. Shorter and funnier than the films make it seem.');

    books['dorian-gray'] = { status: 'reading', rating: 0, chapter: 16, addedAt: at(30), startedAt: at(9) };
    books['dracula'] = { status: 'reading', rating: 0, chapter: 10, addedAt: at(52), startedAt: at(23) };
    books['moby-dick'] = { status: 'dnf', rating: 2, ratedAt: at(88), chapter: 41, addedAt: at(150), startedAt: at(121), stoppedAt: at(88) };

    const want = ['great-gatsby', 3, 'crime-and-punishment', 8, 'count-of-monte-cristo', 14, 'anna-karenina', 21, 'wuthering-heights', 27,
      'hound-of-the-baskervilles', 35, 'emma', 44, 'secret-garden', 58, 'les-miserables', 66, 'war-of-the-worlds', 79,
      'anne-of-green-gables', 93, 'tale-of-two-cities', 104, 'wizard-of-oz', 117, 'persuasion', 140];
    for (let i = 0; i < want.length; i += 2) books[want[i]] = { status: 'want', rating: 0, addedAt: at(want[i + 1]) };

    const days = {};
    for (let d = 1; d <= 12; d++) {
      const t = new Date(now - d * DAY);
      days[t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0')] = 1;
    }

    const demo = F.data.demo;
    return {
      id: demo.id, username: demo.username, email: demo.email, name: demo.name,
      salt: 'folio-demo', pass: hash('folio-demo:' + demo.password), createdAt: at(420), demo: true,
      goal: 12, books: books, days: days, helpful: {}, prefs: { reduceMotion: null },
      lists: [
        { id: 'l_gothic', name: 'Gothic October', desc: 'Candles, castles and very bad ideas. One a week until Halloween.', createdAt: at(70),
          books: ['dracula', 'frankenstein', 'dorian-gray', 'jekyll-and-hyde', 'carmilla', 'phantom-of-the-opera'] },
        { id: 'l_weekend', name: 'Weekend reads', desc: 'Short enough to finish between Friday night and Sunday coffee.', createdAt: at(41),
          books: ['christmas-carol', 'time-machine', 'metamorphosis', 'call-of-the-wild', 'importance-of-being-earnest'] },
        { id: 'l_mom', name: 'Gifts for Mom', desc: 'Things she would love and has somehow not read yet.', createdAt: at(12),
          books: ['little-women', 'anne-of-green-gables', 'secret-garden', 'emma'] }
      ],
      notes: [
        { id: 'n1', text: 'Maria S. found your review of Pride and Prejudice helpful.', href: '#/book/pride-and-prejudice', at: now - 2 * 3600000, read: false },
        { id: 'n2', text: 'The Great Gatsby climbed 2 spots to #4 on Top Charts.', href: '#/book/great-gatsby', at: now - 26 * 3600000, read: false },
        { id: 'n3', text: 'You are 3 books away from your reading goal. Keep going!', href: '#/profile', at: now - 50 * 3600000, read: false },
        { id: 'n4', text: 'Paolo R. started reading Dracula too.', href: '#/book/dracula', at: now - 6 * DAY, read: true }
      ]
    };
  };

  F.data.blankUser = function (fields, now) {
    return {
      id: fields.id, username: fields.username, email: fields.email, name: fields.name, salt: fields.salt, pass: fields.pass,
      createdAt: now, goal: 12, books: {}, days: {}, helpful: {}, prefs: { reduceMotion: null }, lists: [],
      notes: [{ id: 'n_welcome', text: 'Welcome to Arold’s Library! Rate a few books on Top Charts to get started.', href: '#/charts', at: now, read: false }]
    };
  };
})();
