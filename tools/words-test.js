// Версия 8: три русские формулировки. На версии 7 падает, на версии 8 проходит. Смотрим на экране, как ученик:
// русский интерфейс с русскими и с английскими заданиями.
// Запуск: node tools/words-test.js [папка с index.html]   (по умолчанию — корень репозитория; нужен Playwright)
const { chromium } = require('playwright');
const path = require('path');
const { pathToFileURL } = require('url');
const PAGE = pathToFileURL(path.join(path.resolve(process.argv[2] || path.join(__dirname, '..')), 'index.html')).href;

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem('mmmr-splash', '1')); // как у прежнего ученика: без входа
  await page.goto(PAGE);
  await page.evaluate(() => { window.__splash.finish(); window.__app.closeSheet(); });
  let fails = 0;
  const ok = (c, what) => { console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };
  for (const task of ['ru', 'en-GB']) {
    // сложный уровень: 10 чисел (чётное количество), две моды, последнее задание
    const r = await page.evaluate((task) => {
      const A = window.__app, tap = (s) => document.querySelector(s).click();
      A.setLang('ru', task);
      tap('.choice[data-v="hard"]'); tap('.choice[data-v="10"]'); tap('#go');
      const all = A.tasks.map((t, i) => { A.goTo(i); tap('#show'); return document.querySelector('#sol').textContent; });
      const tag = document.querySelector('.tag').textContent;
      tap('#next'); tap('#change');
      return { all: all.join('\n'), tag, two: A.tasks.filter((t) => t.st.modes.length === 2).length, even: A.tasks.filter((t) => t.st.n % 2 === 0).length };
    }, task);
    const n = (s) => r.all.split(s).length - 1;
    ok(r.two > 0 && n('и ни одно другое не встречается чаще. Ничья') === r.two && !n('нет никого'), `задания ${task}: две моды — «ни одно другое не встречается чаще» (${r.two})`);
    ok(r.even > 0 && n('Одного числа в середине нет, берём точку') === r.even && !n('Одного среднего числа'), `задания ${task}: чётное количество — «Одного числа в середине нет» (${r.even})`);
    ok(r.tag === 'Задание 10 из 10 · Трудная задача', `задания ${task}: метка «${r.tag}»`);
  }
  await browser.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
