// Проверки полировки версии 4: на версии 3 они падают, на версии 4 проходят.
// Запуск: node tools/polish-test.js [папка с index.html]   (по умолчанию — корень репозитория; нужен Playwright)
//   E1 — Mode с пробелами внутри числа («2 000», неразрывный пробел), два коротких числа через пробел — два mode;
//   1 — компактная шапка во время серии, полный текст подписи — касанием;  2 — прокрутка к решению и подсказке,
//   но не поверх листания ученика;  3 — автофокус только на компьютере;  4 — итоговая таблица влезает;
//   5 — подсказка в поле Mode видна целиком;  6 — зоны касания не меньше 44 px.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DIR = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', png: 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIR, p);
  if (!f.startsWith(DIR) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' });
  res.end(fs.readFileSync(f));
});

let fails = 0;
const ok = (c, what) => { console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const URL = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const phone = (w, h, more) => browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block', ...more });
  const desk = (more) => browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: 'block', ...more });
  const open = async (ctx, q = '') => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => { console.log('  ✗ ошибка JS: ' + e.message); fails++; });
    await p.goto(URL + q);
    await p.evaluate(() => window.__splash && window.__splash.finish());
    await p.waitForTimeout(800);
    return p;
  };
  const start = async (p, level, count) => {
    await p.click(`.choice[data-v="${level}"]`); await p.click(`.choice[data-v="${count}"]`); await p.click('#go'); await p.waitForTimeout(350);
  };
  const skip = async (p, n) => { for (let i = 0; i < n; i++) { await p.click('#show'); await p.click('#next'); await p.waitForTimeout(80); } };
  // ответ mode из решения: значения — как их показывает приложение
  const modesShown = (p) => p.$$eval('.solution .step', (els) => {
    const t = els.map((e) => e.textContent).find((x) => x.startsWith('Mode')) || '';
    const m = t.match(/Mode = ([^.]+?)( Rp| ₽| мин| min| баллов)?\.$/) || t.match(/два значения: (.+?)\.$/);
    return m ? m[1].split(' и ').map((s) => s.trim()) : [];
  });
  const modeVerdict = async (p, text) => {
    await p.fill('#in-mode', text); await p.click('#check'); await p.waitForTimeout(120);
    return p.$eval('#f-mode .msg', (e) => e.textContent);
  };

  console.log('E1. Mode с пробелами внутри числа:');
  {
    const ctx = await desk(), p = await open(ctx);
    await start(p, 'easy', '10'); await skip(p, 5); // 6-е задание лёгкого уровня — цены в Rp, один mode
    await p.click('#show');
    const [m] = await modesShown(p); // например «2 000» (с неразрывным пробелом)
    const plain = m.replace(/[\s\u00a0\u202f]/g, ''), spaced = m.replace(/[\u00a0\u202f]/g, ' ');
    ok(await modeVerdict(p, spaced) === 'Верно', `«${spaced}» засчитывается`);
    ok(await modeVerdict(p, m) === 'Верно', `«${spaced}» с неразрывным пробелом, как в задании, засчитывается`);
    ok(await modeVerdict(p, plain) === 'Верно', `«${plain}» засчитывается`);
    await ctx.close();
  }
  {
    const ctx = await desk(), p = await open(ctx);
    await start(p, 'hard', '10'); await skip(p, 9); // 10-е задание сложного уровня — Rp, два mode
    await p.click('#show');
    const ms = await modesShown(p), sp = ms.map((m) => m.replace(/[\u00a0\u202f]/g, ' ')), pl = ms.map((m) => m.replace(/[\s\u00a0\u202f]/g, ''));
    for (const t of [sp.join(' '), sp.join(', '), pl.join(' '), ms.join(' ')]) ok(await modeVerdict(p, t) === 'Верно', `два mode «${t.replace(/[\u00a0\u202f]/g, '⍽')}» засчитываются`);
    ok(await modeVerdict(p, sp[0]) === 'Пока нет', `только один из двух («${sp[0]}») — не засчитывается`);
    await ctx.close();
  }
  {
    const ctx = await desk(), p = await open(ctx);
    await start(p, 'medium', '10'); await skip(p, 5); // 6-е задание среднего уровня — два mode, числа 1–15
    await p.click('#show');
    const ms = await modesShown(p);
    ok(await modeVerdict(p, ms.join(' ')) === 'Верно', `два коротких числа через пробел «${ms.join(' ')}» — два mode`);
    await ctx.close();
  }
  {
    // двусмысленная запись: решают числа самого задания (правило — в описании PR)
    const ctx = await desk(), p = await open(ctx);
    const parse = await p.evaluate(() => {
      const f = window.__app && window.__app.parseModes;
      if (!f) return null;
      return [f('100 200', [100, 200, 5, 7]), f('100 200', [100200, 5]), f('2 000', [2, 0, 7]), f('2 000', [2000, 3]), f('3 5', [3, 5, 9])];
    });
    ok(!!parse && JSON.stringify(parse) === JSON.stringify([[100, 200], [100200], [2, 0], [2000], [3, 5]]), 'двусмысленная запись — по числам задания: ' + JSON.stringify(parse));
    await ctx.close();
  }

  console.log('1. Компактная шапка во время серии:');
  for (const [w, h] of [[393, 852], [320, 568]]) {
    const ctx = await phone(w, h), p = await open(ctx);
    const startSub = await p.$eval('#sub', (e) => e.textContent);
    await start(p, 'medium', '10');
    const top = await p.$eval('#card', (e) => Math.round(e.getBoundingClientRect().top + scrollY));
    ok(top <= 200, `${w}px: карточка задания начинается не ниже 200 px от верха страницы (${top})`);
    const full = await p.$eval('#sub', (e) => e.textContent);
    await p.click('#sub'); await p.waitForTimeout(100);
    const shown = await p.$eval('#sub', (e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1);
    ok(shown && /Каждое немного сложнее предыдущего\.$/.test(full), `${w}px: полный текст подписи — касанием`);
    await p.click('#show'); await p.click('#next');
    ok(await p.$eval('#sub', (e) => e.textContent) === full, `${w}px: текст подписи прежний`);
    ok(startSub === 'Выберите уровень и количество заданий.', `${w}px: на старте подпись прежняя`);
    await ctx.close();
  }

  console.log('2. Прокрутка к решению и подсказке:');
  // кнопка — у нижнего края экрана, ученик нажимает её пальцем (без прокрутки, которую делает Playwright)
  const tapAtBottom = (p, sel) => p.$eval(sel, (b) => { b.scrollIntoView({ block: 'end' }); b.click(); });
  for (const reduced of [false, true]) {
    const ctx = await phone(393, 659, { reducedMotion: reduced ? 'reduce' : 'no-preference' }), p = await open(ctx);
    await start(p, 'medium', '10');
    await tapAtBottom(p, '#show'); await p.waitForTimeout(reduced ? 80 : 1000);
    const r = await p.$eval('#sol .solution', (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.top), innerHeight]; });
    ok(r[0] >= 0 && r[0] + 200 <= r[1], `${reduced ? 'уменьшение движения' : 'обычно'}: после «Показать решение» видно его начало и первые строки (верх ${r[0]} из ${r[1]})`);
    await ctx.close();
  }
  {
    const ctx = await phone(393, 659), p = await open(ctx);
    await start(p, 'medium', '10');
    await p.fill('#in-mean', '1');
    await tapAtBottom(p, '#check'); await p.waitForTimeout(1000);
    const r = await p.$eval('#feedback', (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), innerHeight]; });
    ok(r[0] >= 0 && r[1] <= r[2], `после неверной проверки подсказка на экране целиком (${r[0]}–${r[1]} из ${r[2]})`);
    // ученик сам листает — не перебиваем
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.mouse.move(200, 300); await p.mouse.wheel(0, 40); await p.waitForTimeout(50);
    const y0 = await p.evaluate(() => Math.round(scrollY));
    await p.$eval('#show', (b) => b.click()); await p.waitForTimeout(1000);
    const y1 = await p.evaluate(() => Math.round(scrollY));
    ok(Math.abs(y1 - y0) < 5, `ученик сам листает — прокрутки поверх нет (${y0} → ${y1})`);
    await ctx.close();
  }

  console.log('3. Автофокус:');
  {
    const ctx = await phone(393, 852), p = await open(ctx);
    await start(p, 'medium', '10');
    ok(await p.evaluate(() => !document.activeElement || !document.activeElement.matches('input')), 'телефон: после «Начать» поле не в фокусе (клавиатура не выскакивает)');
    await p.click('#show'); await p.click('#next'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => !document.activeElement || !document.activeElement.matches('input')), 'телефон: после «Дальше» тоже');
    await ctx.close();
  }
  {
    const ctx = await desk(), p = await open(ctx);
    await start(p, 'medium', '10');
    ok(await p.evaluate(() => document.activeElement && document.activeElement.id === 'in-mean'), 'компьютер: фокус в Mean, как раньше');
    await ctx.close();
  }

  console.log('4. Итоговая таблица:');
  for (const [w, h] of [[320, 568], [393, 852], [834, 1194]]) {
    const ctx = await phone(w, h), p = await open(ctx);
    await start(p, 'medium', '5');
    await p.fill('#in-mean', '1'); await p.click('#check');
    await skip(p, 5); await p.waitForTimeout(400);
    const r = await p.$eval('.tablewrap', (e) => [e.scrollWidth, e.clientWidth]);
    ok(r[0] <= r[1], `${w}px: таблица влезает (${r[0]} ≤ ${r[1]})`);
    const words = await p.$eval('.tablewrap', (e) => e.innerText);
    ok(['Mean', 'Median', 'Mode', 'Range', 'Показано решение'].every((x) => words.includes(x)), `${w}px: подписи на месте`);
    await p.screenshot({ path: path.join(DIR, '.work', `polish-final-${w}.png`), fullPage: true }).catch(() => {});
    await ctx.close();
  }

  console.log('5. Подсказка в поле Mode:');
  for (const [w, h] of [[320, 568], [393, 852], [744, 1133]]) {
    const ctx = await phone(w, h), p = await open(ctx);
    await start(p, 'medium', '10');
    const r = await p.$eval('#in-mode', (e) => {
      const cs = getComputedStyle(e, '::placeholder'), c = document.createElement('canvas').getContext('2d');
      c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const room = e.clientWidth - parseFloat(getComputedStyle(e).paddingLeft) - parseFloat(getComputedStyle(e).paddingRight);
      const fits = c.measureText(e.placeholder).width <= room && cs.color !== 'rgba(0, 0, 0, 0)';
      // не влезла в поле — та же строка под полем, целиком
      const h = e.parentNode.querySelector('.mhint');
      const below = !!h && !!h.offsetParent && h.textContent === e.placeholder && h.scrollWidth <= h.clientWidth && parseFloat(getComputedStyle(h).fontSize) >= 14;
      return { fits, below, w: Math.ceil(c.measureText(e.placeholder).width), room: Math.floor(room) };
    });
    ok(r.fits || r.below, `${w}px: «если два, запишите оба: 3, 7» видна целиком (${r.fits ? 'в поле' : r.below ? 'под полем' : `обрезана: ${r.w} > ${r.room}`})`);
    await ctx.close();
  }

  console.log('6. Зоны касания:');
  {
    const ctx = await phone(320, 568), p = await open(ctx);
    const sh = await p.$eval('details.remind summary', (e) => Math.round(e.getBoundingClientRect().height));
    await start(p, 'medium', '10');
    const nh = await p.$eval('label.nomode', (e) => Math.round(e.getBoundingClientRect().height));
    ok(sh >= 44, `«Напоминание» — ${sh} px`);
    ok(nh >= 44, `«Mode нет» — ${nh} px (касание по всей строке)`);
    await ctx.close();
  }

  await browser.close(); server.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
