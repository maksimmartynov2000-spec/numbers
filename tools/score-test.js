// Версия 6: «Ответы в баллах.» и склонение слова «балл» в решении (русские задания).
// Запуск: node tools/score-test.js [папка с index.html]   (по умолчанию — корень репозитория; нужен Playwright)
const { chromium } = require('playwright');
const path = require('path');
const { pathToFileURL } = require('url');

const PAGE = pathToFileURL(path.join(path.resolve(process.argv[2] || path.join(__dirname, '..')), 'index.html')).href;
// правило записано здесь отдельно от приложения
const want = (n) => (/1[1-4]$/.test(n) ? 'баллов' : /1$/.test(n) ? 'балл' : /[234]$/.test(n) ? 'балла' : 'баллов');
let fails = 0;
const ok = (c, what) => { console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem('mmmr-splash', '1')); // как у прежнего ученика: без входа
  await page.goto(PAGE);
  await page.evaluate(() => { window.__splash.finish(); window.__app.closeSheet(); window.__app.setLang('ru', 'ru'); }); // с версии 7 слова зависят от языка заданий
  await page.waitForTimeout(900);
  for (const [lv, no, name] of [['medium', 10, 'средний №10'], ['hard', 8, 'сложный №8']]) {
    // проходим серии, как ученик, и собираем подпись и решение нужного задания
    const got = await page.evaluate(([lv, no]) => {
      const out = [], tap = (s) => document.querySelector(s).click();
      for (let k = 0; k < 60; k++) {
        tap(`.choice[data-v="${lv}"]`); tap('.choice[data-v="10"]'); tap('#go');
        for (let i = 1; i <= 10; i++) {
          tap('#show');
          if (i === no) out.push([document.querySelector('.ctx').textContent, document.querySelector('#card .unit').textContent, document.querySelector('#sol').textContent]);
          tap('#next');
        }
        tap('#change');
      }
      return out;
    }, [lv, no]);
    ok(got.every(([c]) => /баллы/.test(c)), `${name}: это задача про баллы`);
    ok(got.every(([, u]) => u === 'Ответы в баллах.'), `${name}: подпись «${got[0][1]}»`);
    const pairs = got.flatMap(([, , s]) => [...s.matchAll(/(\d+(?:,\d+)?) (балл[а-я]*)/g)].map((m) => [m[1], m[2]]));
    const bad = pairs.filter(([n, w]) => w !== (n.includes(',') ? 'балла' : want(n)));
    const forms = new Set(pairs.map(([n]) => want(n)));
    ok(pairs.length >= got.length * 3 && forms.size === 3 && !bad.length, `${name}: в решениях слово склоняется, чисел проверено: ${pairs.length}` + (bad.length ? ', неверно: ' + bad.length + ', например ' + bad.slice(0, 3).map((b) => b.join(' ')).join('; ') : ''));
  }
  const list = [[71, '71 балл'], [72, '72 балла'], [74, '74 балла'], [75, '75 баллов'], [70, '70 баллов'], [11, '11 баллов'], [12, '12 баллов'], [14, '14 баллов'], [21, '21 балл'], [0, '0 баллов'], [100, '100 баллов'], [71.5, '71,5 балла']];
  const res = await page.evaluate((l) => (window.__app.score ? l.map(([v]) => window.__app.score(v)) : null), list);
  ok(!!res && list.every(([, w], i) => res[i] === w), 'образцы: ' + (res ? res.join(', ') : 'склонения нет'));
  await browser.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
