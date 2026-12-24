// Версия 5: подпись к числам в денежных сюжетах. На версии 4 падает, на версии 5 проходит.
// Запуск: node tools/labels-test.js [папка с index.html]   (по умолчанию — корень репозитория; нужен Playwright)
// Сюжет выбирается случайно, поэтому открываем серии, пока не встретятся все пять.
const { chromium } = require('playwright');
const path = require('path');
const { pathToFileURL } = require('url');

const PAGE = pathToFileURL(path.join(path.resolve(process.argv[2] || path.join(__dirname, '..')), 'index.html')).href;
const WANT = [
  [/наси горенг/, 'Цены в Rp:'], [/карманных денег/, 'Суммы в Rp:'], [/кофе/, 'Цены в Rp:'],
  [/тетради/, 'Цены в ₽:'], [/обеда/, 'Цены в ₽:'],
];

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  const seen = new Map();
  await page.goto(PAGE);
  await page.evaluate(() => window.__splash.finish());
  await page.waitForTimeout(900);
  for (let k = 0; k < 60 && seen.size < WANT.length; k++) {
    // серия из 10 лёгких: задание 6 — рупии, 9 — рубли
    const texts = await page.evaluate(() => {
      const out = [], tap = (s) => document.querySelector(s).click();
      tap('.choice[data-v="easy"]'); tap('.choice[data-v="10"]'); tap('#go');
      for (let i = 0; i < 10; i++) {
        const c = document.querySelector('.ctx');
        if (c) out.push(c.textContent);
        tap('#show'); tap('#next');
      }
      tap('#change');
      return out;
    });
    for (const t of texts) WANT.forEach(([rx], i) => { if (rx.test(t)) seen.set(i, t); });
  }
  let fails = 0;
  WANT.forEach(([, want], i) => {
    const t = seen.get(i), good = !!t && t.endsWith(' ' + want);
    if (!good) fails++;
    console.log(`  ${good ? '✓' : '✗'} ждём «${want}» — ${t || 'сюжет не встретился'}`);
  });
  await browser.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
