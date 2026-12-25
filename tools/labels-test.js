// Подписи к числам и сюжеты в денежных задачах: слово подходит к тому, что считают («Суммы» — карманные деньги,
// «Цены» — остальное), знак — валюты языка заданий. Обновлено для версии 7 (семь языков, рупий нет).
// Запуск: node tools/labels-test.js [папка с index.html]   (по умолчанию — корень репозитория; нужен Playwright)
const { chromium } = require('playwright');
const path = require('path');
const { pathToFileURL } = require('url');
const PAGE = pathToFileURL(path.join(path.resolve(process.argv[2] || path.join(__dirname, '..')), 'index.html')).href;
const POCKET = { ru: /карманных денег/, 'en-GB': /pocket money/, 'en-US': /allowance/, de: /Taschengeld/, fr: /argent de poche/, es: /paga/, zh: /零花钱/ };
const SUMS = { ru: 'Суммы в рублях:', 'en-GB': 'Amounts in £:', 'en-US': 'Amounts in $:', de: 'Beträge in €:', fr: 'Montants en €\u00a0:', es: 'Cantidades en €:', zh: '金额（元）：' };
const PRICES = { ru: 'Цены в рублях:', 'en-GB': 'Prices in £:', 'en-US': 'Prices in $:', de: 'Preise in €:', fr: 'Prix en €\u00a0:', es: 'Precios en €:', zh: '价格（元）：' };

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem('mmmr-splash', '1')); // как у прежнего ученика: без входа
  await page.goto(PAGE);
  await page.evaluate(() => { window.__splash.finish(); window.__app.closeSheet(); });
  let fails = 0;
  for (const id of Object.keys(SUMS)) {
    const texts = await page.evaluate((id) => {
      const A = window.__app, out = new Set(), tap = (s) => document.querySelector(s).click();
      A.setLang(id, id);
      for (let k = 0; k < 40; k++) {
        tap('.choice[data-v="easy"]'); tap('.choice[data-v="10"]'); tap('#go');
        [5, 8].forEach((i) => { A.goTo(i); out.add(document.querySelector('.ctx').textContent); });
        A.goTo(9); tap('#show'); tap('#next'); tap('#change');
      }
      return [...out];
    }, id);
    const bad = texts.filter((t) => !t.endsWith(POCKET[id].test(t) ? SUMS[id] : PRICES[id]));
    const good = texts.length === 5 && texts.filter((t) => POCKET[id].test(t)).length === 1 && !bad.length;
    if (!good) fails++;
    console.log(`  ${good ? '✓' : '✗'} ${id}: сюжетов ${texts.length}, «${SUMS[id]}» — только карманные деньги` + (bad.length ? ' — ' + bad[0] : ''));
  }
  await browser.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
