// Проверки полировки версии 4: на версии 3 они падают, на версии 4 проходят.
// Запуск: node tools/polish-test.js [папка с index.html]   (по умолчанию — корень репозитория; нужен Playwright)
//   E1 — Mode с пробелами внутри числа («2 000», неразрывный пробел), два коротких числа через пробел — два mode;
//   1 — компактная шапка во время серии, полный текст подписи — касанием;  2 — прокрутка к решению и подсказке,
//   но не поверх листания ученика;  3 — автофокус только на компьютере;  4 — итоговая таблица влезает;
//   5 — подсказка в поле Mode видна целиком;  6 — зоны касания не меньше 44 px.
//   Решения Максима от 24.12.2026: E2 — итог учитывает показанные решения; E3 — «мин» вместо «min»;
//   E4 — пример ввода как числа в задании и по валюте; E5 — правдоподобные цены, ответы целые, количество чисел прежнее;
//   E6 — точный ответ принимается только точным, бесконечная дробь — до сотых.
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
  // долистать до нужного задания — сразу, без ожидания анимаций; сами проверки нажимают кнопки по-настоящему
  const skip = async (p, n) => {
    await p.evaluate((n) => { for (let i = 0; i < n; i++) { document.querySelector('#show').click(); document.querySelector('#next').click(); } }, n);
    await p.waitForTimeout(400);
  };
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


  console.log('E2. Итог учитывает показанные решения:');
  {
    const ctx = await desk(), p = await open(ctx);
    await start(p, 'easy', '5'); await skip(p, 5); await p.waitForTimeout(300);
    const txt = await p.$eval('.final', (e) => e.innerText);
    ok(/Решение показано: 5\./.test(txt), 'все решения показаны — «Решение показано: 5»');
    ok(!/Ошибок не было/.test(txt), 'и нет «Ошибок не было»');
    await ctx.close();
  }
  {
    const ctx = await desk(), p = await open(ctx);
    await start(p, 'easy', '5');
    for (let i = 0; i < 5; i++) {
      const a = await p.$$eval('.num', (els) => els.map((e) => Number(e.textContent.replace(/[\s\u00a0\u202f]/g, ''))));
      const s = a.slice().sort((x, y) => x - y), n = s.length, sum = s.reduce((x, y) => x + y, 0), f = {};
      s.forEach((v) => { f[v] = (f[v] || 0) + 1; }); const mx = Math.max(...Object.values(f));
      const modes = mx > 1 ? Object.keys(f).filter((k) => f[k] === mx).map(Number) : [];
      const med = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
      const c = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
      await p.fill('#in-mean', c(sum / n)); await p.fill('#in-median', c(med)); await p.fill('#in-range', String(s[n - 1] - s[0]));
      if (modes.length) await p.fill('#in-mode', modes.join(', ')); else await p.check('#in-nomode');
      await p.click('#check'); await p.click('#next'); await p.waitForTimeout(80);
    }
    await p.waitForTimeout(300);
    const txt = await p.$eval('.final', (e) => e.innerText);
    ok(/Ошибок не было\./.test(txt) && !/Решение показано/.test(txt), 'всё решено без подсказок — «Ошибок не было», как раньше');
    await ctx.close();
  }

  console.log('E3. «мин», а не «min»:');
  {
    const ctx = await desk(); let seen = 0, bad = 0;
    for (let k = 0; k < 14 && seen < 2; k++) {
      const p = await open(ctx);
      await start(p, 'medium', '10'); await skip(p, 8); // 9-е задание среднего уровня — минуты
      const ctxText = await p.$eval('.ctx', (e) => e.textContent);
      if (/Пловец/.test(ctxText)) {
        seen++;
        const unit = await p.$eval('#card .unit', (e) => e.textContent);
        await p.click('#show');
        const sol = await p.$eval('#sol', (e) => e.textContent);
        if (/\bmin\b/.test(unit + sol) || !/мин/.test(unit)) bad++;
      }
      await p.close();
    }
    ok(seen > 0 && bad === 0, `задача про пловца: в подписи и решении «мин» (встретилась ${seen} раз)`);
    await ctx.close();
  }

  const money = async (p) => p.evaluate(() => {
    const out = [];
    if (!window.__app || !window.__app.sample) return null;
    ['easy', 'medium', 'hard'].forEach((lv) => window.__app.plan(lv).forEach((pl, i) => {
      if (pl.ctx !== 'rp' && pl.ctx !== 'rub') return;
      for (let k = 0; k < 300; k++) { const t = window.__app.sample(lv, i); out.push({ lv, i, n: pl.n, ctx: pl.ctx, text: t.ctx.text, ex: t.ctx.ex, data: t.data, st: t.st }); }
    }));
    return out;
  });

  console.log('E4. Пример ввода:');
  {
    const ctx = await desk(), p = await open(ctx);
    let ok4 = true, why = '';
    for (const [lv, n, cnt] of [['easy', 5, '10'], ['easy', 8, '10'], ['medium', 6, '10'], ['medium', 7, '10'], ['hard', 3, '10'], ['hard', 5, '10']]) {
      const q = await open(ctx);
      await start(q, lv, cnt); await skip(q, n);
      const unit = await q.$eval('#card .unit', (e) => e.textContent);
      const nums = await q.$$eval('.num', (els) => els.map((e) => e.textContent));
      const vals = nums.map((s) => Number(s.replace(/[\s\u00a0\u202f]/g, '')));
      const m = unit.match(/Пример: (.+)$/);
      const exTxt = m ? m[1] : '', ex = Number(exTxt.replace(/[\s\u00a0\u202f]/g, ''));
      const sameLook = ex >= 1000 ? /^\d{1,3}[\u00a0\u202f ]\d{3}$/.test(exTxt) && nums.every((s) => /[\u00a0\u202f ]/.test(s)) : /^\d+$/.test(exTxt);
      const near = ex >= Math.min(...vals) / 2 && ex <= Math.max(...vals) * 2;
      if (!sameLook || !near) { ok4 = false; why += ` ${lv} №${n + 1}: «${exTxt}» при числах ${nums.join(', ')};`; }
      await q.close();
    }
    ok(ok4, 'пример записан так же, как числа в задании, и подходит к этим ценам' + why);
    await ctx.close();
  }

  console.log('E5. Цены и ответы:');
  {
    const ctx = await desk(), p = await open(ctx);
    const all = await money(p);
    if (!all) ok(false, 'нет __app.sample — проверить цены нельзя');
    else {
      const wrong = [];
      const v3n = { easy: [5, 5, 5, 6, 5, 6, 7, 6, 6, 7], medium: [5, 5, 7, 6, 7, 8, 6, 7, 8, 9], hard: [8, 9, 8, 9, 10, 8, 10, 9, 10, 10] };
      for (const s of all) {
        const range = s.ctx === 'rp' ? [20000, 60000, 5000] : /тетрад/.test(s.text) ? [20, 90, 10] : [140, 280, 20];
        if (s.data.some((v) => v < range[0] || v > range[1] || (v - range[0]) % range[2])) wrong.push(`${s.lv} №${s.i + 1}: числа ${s.data.join(', ')}`);
        if (!Number.isInteger(s.st.mean) || !Number.isInteger(s.st.median)) wrong.push(`${s.lv} №${s.i + 1}: ответ не целый (${s.st.mean}, ${s.st.median})`);
        if (s.data.length !== v3n[s.lv][s.i]) wrong.push(`${s.lv} №${s.i + 1}: чисел ${s.data.length} вместо ${v3n[s.lv][s.i]}`);
      }
      ok(wrong.length === 0, `Rp 20 000–60 000 (шаг 5 000), тетрадь 20–90 ₽, обед 140–280 ₽; mean и median целые; чисел столько же, сколько в версии 3 (${all.length} наборов)` + (wrong.length ? ' — ' + wrong.slice(0, 3).join('; ') : ''));
      const kinds = await p.evaluate(() => ['easy', 'medium', 'hard'].map((lv) => window.__app.plan(lv).map((pl, i) => { const t = window.__app.sample(lv, i); return [pl.kind, t.st.modes.length]; })));
      ok(kinds.flat().every(([k, m]) => (k === 'uni' ? m === 1 : k === 'none' ? m === 0 : m === 2)), 'вид mode в каждой задаче прежний (один / нет / два)');
    }
    await ctx.close();
  }

  console.log('E6. Точный ответ:');
  {
    const ctx = await desk(), p = await open(ctx);
    const r = await p.evaluate(() => {
      const f = window.__app && window.__app.ansOk;
      if (!f) return null;
      return [f(12.5, 25, 2), f(12.50, 25, 2), f(12.49, 25, 2), f(12.51, 25, 2), f(12.33, 37, 3), f(12.333, 37, 3), f(12.34, 37, 3), f(7, 35, 5), f(7.01, 35, 5)];
    });
    ok(!!r && JSON.stringify(r) === JSON.stringify([true, true, false, false, true, false, false, true, false]), 'точный — только точный (12,5 и 12,50; не 12,49), бесконечная дробь — до сотых (12,33): ' + JSON.stringify(r));
    await start(p, 'medium', '10');
    await p.click('#show');
    const mean = await p.$eval('#sol', (e) => (e.textContent.match(/÷ \d+ = ([\d\s\u00a0,]+?)\./) || [])[1]);
    const exact = Number((mean || '').replace(/[\s\u00a0]/g, '').replace(',', '.'));
    const c = (v) => String(v).replace('.', ',');
    await p.fill('#in-mean', c(Math.round((exact + 0.01) * 100) / 100)); await p.click('#check'); await p.waitForTimeout(100);
    ok(await p.$eval('#f-mean .msg', (e) => e.textContent) === 'Пока нет', `Mean ${c(exact)}: ввод ${c(Math.round((exact + 0.01) * 100) / 100)} не засчитывается`);
    await p.fill('#in-mean', c(exact) + (Number.isInteger(exact) ? ',00' : '0')); await p.click('#check'); await p.waitForTimeout(100);
    ok(await p.$eval('#f-mean .msg', (e) => e.textContent) === 'Верно', `Mean ${c(exact)}: ввод с лишними нулями засчитывается`);
    await ctx.close();
  }

  console.log('E1 с новыми ценами:');
  {
    const ctx = await desk(), p = await open(ctx);
    const all = await money(p);
    const two = all ? all.filter((s) => s.ctx === 'rp' && s.st.modes.length === 2).slice(0, 50) : [];
    const res = two.length ? await p.evaluate((sets) => sets.every((s) => {
      const f = (v) => v.toLocaleString('ru-RU');
      const want = JSON.stringify(s.st.modes);
      return [s.st.modes.map(f).join(' '), s.st.modes.map(f).join(', '), s.st.modes.join(' '), s.st.modes.map((v) => f(v).replace(/\s/g, ' ')).join(' ')]
        .every((txt) => JSON.stringify(window.__app.parseModes(txt, s.data).sort((a, b) => a - b)) === want);
    }), two) : false;
    ok(res, `два mode в рупиях разбираются при любой записи (${two.length} наборов)`);
    await ctx.close();
  }

  await browser.close(); server.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
