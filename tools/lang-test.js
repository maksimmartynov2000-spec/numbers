// Версия 7: языки, первый запуск, настройки, установка на экран.
// Запуск: node tools/lang-test.js [папка с index.html] [слова первый смена установка вид обновление]   (без слов — всё сразу; нужен Playwright)
//   слова — все 49 пар: пропущенные строки, чужие буквы, числа, знаки, решение сходится с ответом; словари и правила;
//   первый — язык устройства, первый запуск, переход с версии 6;  смена — язык посреди серии;  установка — по устройствам;
//   обновление — у ученика стоит версия 6 (из истории git), в фоне приходит нынешняя: посреди серии ждёт, потом включается;
//   вид — 7 языков × 320, 393, 744, 1194 px и телефон боком, светлая и тёмная: ничего не обрезано, кнопки не меньше 44 px.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const { execFileSync } = require('child_process');
const path = require('path');

const SECTIONS = ['слова', 'первый', 'смена', 'установка', 'вид', 'обновление'];
const args = process.argv.slice(2), only = args.filter((a) => SECTIONS.includes(a));
const DIR = path.resolve(args.find((a) => !SECTIONS.includes(a)) || path.join(__dirname, '..'));
const SHOTS = path.join(__dirname, '..', '.work', 'lang');
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
const old = new Map(); let useOld = true, down = false; // /upd/ — сначала версия 6, потом нынешняя
const server = http.createServer((q, r) => {
  if (down && q.url.startsWith('/upd/')) { q.socket.destroy(); return; }
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (p.startsWith('/upd/')) {
    p = p.slice(4);
    if (useOld) { const b = old.get(p.slice(1)); r.writeHead(b ? 200 : 404, { 'Content-Type': TYPES[p.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(b); return; }
  }
  const f = path.join(DIR, p);
  if (!f.startsWith(DIR) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});
const IDS = ['ru', 'en-GB', 'en-US', 'de', 'fr', 'es', 'zh'];
let fails = 0;

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const URL = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const section = async (name, fn) => {
    if (only.length && !only.includes(name)) return;
    const out = [], ok = (c, what) => { out.push((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };
    try { await fn(ok); } catch (e) { ok(false, 'проверка оборвалась: ' + e.message.split('\n')[0]); }
    console.log(name[0].toUpperCase() + name.slice(1) + ':\n' + out.join('\n'));
  };
  // languages — как у navigator.languages; store — что лежит в хранилище (ключи целиком)
  const open = async (ok, o = {}) => {
    const c = await browser.newContext({ viewport: { width: o.w || 393, height: o.h || 852 }, isMobile: !!o.touch, hasTouch: !!o.touch, colorScheme: o.scheme || 'light', locale: (o.langs || ['ru'])[0], userAgent: o.ua, deviceScaleFactor: 1, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await c.addInitScript((o) => {
      Object.defineProperty(navigator, 'languages', { get: () => o.langs || ['ru'] });
      if (o.points !== undefined) Object.defineProperty(navigator, 'maxTouchPoints', { get: () => o.points });
      if (o.standalone) Object.defineProperty(navigator, 'standalone', { get: () => true });
      if (!sessionStorage.getItem('__put')) { sessionStorage.setItem('__put', '1'); for (const k in o.store || {}) localStorage.setItem(k, o.store[k]); }
    }, { langs: o.langs, points: o.points, standalone: o.standalone, store: o.store });
    const p = await c.newPage();
    p.on('pageerror', (e) => ok(false, 'ошибка JS: ' + e.message));
    await p.goto(URL + (o.q || ''));
    if (!o.keep) { await p.evaluate(() => window.__splash && window.__splash.finish()); await p.waitForTimeout(100); }
    return p;
  };
  const lang = (ui, task) => ({ 'app--:langUi': JSON.stringify(ui), 'app--:langTask': JSON.stringify(task), 'app--:setup': '"done"' });

  const jobs = [];
  jobs.push(section('слова', async (ok) => {
    const p = await open(ok, { store: lang('ru', 'ru') });
    const dict = await p.evaluate(() => {
      const L = window.L10N, base = Object.keys(L.dict.ru), bad = [];
      const holes = (v) => (typeof v === 'string' ? [v] : Object.values(v)).map((s) => [...new Set((s.match(/\{\w+\}|\[\w+\]|<b>/g) || []))].sort().join());
      for (const id of L.ids) {
        const d = L.dict[id];
        for (const k of base) if (d[k] === undefined || d[k] === '') bad.push(id + ': нет ' + k);
        for (const k in d) {
          if (L.dict.ru[k] === undefined) bad.push(id + ': лишнее ' + k);
          for (const s of typeof d[k] === 'string' ? [d[k]] : Object.values(d[k])) {
            if (id !== 'ru' && /[а-яё]/i.test(s)) bad.push(id + ': русские буквы в ' + k);
            if (id !== 'zh' && /[\u3000-\u9fff\uff00-\uffef]/.test(s)) bad.push(id + ': иероглифы в ' + k);
          }
          // подстановки те же, что в русском (кроме терминов: в «своём» варианте они вписаны в текст)
          const need = new Set(holes(L.dict.ru[k] || '').join().split(',').filter((x) => x && !/^\{(mean|median|mode|range)\}$/i.test(x) && x !== '{noMode}'));
          const got = new Set(holes(d[k]).join().split(','));
          for (const x of need) if (!got.has(x)) bad.push(id + ': в ' + k + ' нет ' + x);
        }
      }
      return { n: base.length, bad };
    });
    ok(!dict.bad.length, `словари: ${dict.n} строк × 7 языков, подстановки на месте` + (dict.bad.length ? ' — ' + dict.bad.slice(0, 8).join('; ') : ''));

    const rules = await p.evaluate(() => {
      const L = window.L10N, n = L.numbers, bad = [], is = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(what + ': ' + JSON.stringify(a)); };
      const D = [[['ru'], 'ru'], [['en-US'], 'en-US'], [['en-AU'], 'en-GB'], [['en'], 'en-GB'], [['de-CH'], 'de'], [['fr-CA'], 'fr'], [['es-AR'], 'es'], [['zh-TW'], 'zh'], [['zh-Hant-HK'], 'zh'], [['id'], 'en-GB'], [['id', 'fr-CA', 'en-US'], 'fr'], [[], 'en-GB']];
      D.forEach(([a, b]) => is(L.detect(a), b, 'язык ' + a));
      ['5 7', '5, 7', '5; 7', '5；7', '5、7', '5，7', '5,7', '5 и 7', '5 and 7', '5 und 7', '5 et 7', '5 y 7', '5和7', '5 与 7', '５、７', '5\u00a07', '5\u202f; 7', '5 & 7'].forEach((s) => is(n(s, [5, 7]), [5, 7], '«' + s + '»'));
      is(n('2 000 3 000', [2000, 3000]), [2000, 3000], '2 000 3 000'); is(n('100 200', [100, 200]), [100, 200], '100 200');
      ['71,5', '71.5', '７１．５', ' 71,50 '].forEach((s) => is(L.number(s), 71.5, '«' + s + '»'));
      const W = { ru: '71,5|3\u00a0600|12\u00a0₽|5; 7', 'en-GB': '71.5|3,600|£12|5, 7', 'en-US': '71.5|3,600|$12|5, 7', de: '71,5|3.600|12\u00a0€|5; 7', fr: '71,5|3\u202f600|12\u00a0€|5\u202f; 7', es: '71,5|3600|12\u00a0€|5; 7', zh: '71.5|3600|12\u00a0元|5、7' };
      for (const id in W) is([L.num(id, 71.5), L.num(id, 3600), L.money(id, 12), L.sepList(id, [5, 7])].join('|'), W[id], 'запись ' + id);
      const S = { ru: ':', 'en-GB': '÷', 'en-US': '÷', de: ':', fr: '÷', es: ':', zh: '÷' };
      for (const id in S) is(L.rules[id].div, S[id], 'деление ' + id);
      const f = (id, v) => L.count(id, v, L.dict[id]['t.points']);
      is([f('ru', 71), f('ru', 72), f('ru', 75), f('ru', 11), f('ru', 71.5)], ['71 балл', '72 балла', '75 баллов', '11 баллов', '71,5 балла'], 'русские формы');
      is([f('fr', 0), f('fr', 1), f('fr', 1.5), f('fr', 2)], ['0 point', '1 point', '1,5 point', '2 points'], 'французские формы');
      is([f('en-GB', 1), f('en-GB', 2), f('en-US', 1), f('de', 1), f('de', 2), f('es', 1), f('es', 2), f('zh', 1), f('zh', 2)], ['1 mark', '2 marks', '1 point', '1 Punkt', '2 Punkte', '1 punto', '2 puntos', '1 分', '2 分'], 'остальные формы');
      return bad;
    });
    ok(!rules.length, 'правила: язык устройства, 18 записей двух мод, точка и запятая, деньги, разряды, деление, формы числа' + (rules.length ? ' — ' + rules.slice(0, 5).join('; ') : ''));

    // деньги: каждая валюта, 200 наборов на задачу
    const money = await p.evaluate((ids) => {
      const A = window.__app, bad = [];
      const R = { ru: { a: [200, 600], b: [20, 280] }, zh: { a: [16, 48], b: [4, 18] } }, dflt = { a: [8, 24], b: [4, 18] };
      ids.forEach((id) => {
        window.LANG.task = id;
        ['easy', 'medium', 'hard'].forEach((lv) => A.plan(lv).forEach((pl, i) => {
          if (pl.ctx !== 'a' && pl.ctx !== 'b') return;
          for (let k = 0; k < 200; k++) {
            const t = A.sample(lv, i), r = (R[id] || dflt)[pl.ctx], s = t.st;
            if (t.data.some((v) => v < r[0] || v > r[1])) bad.push(id + ' цены ' + t.data);
            if (![s.mean, s.median, s.range].every((v) => Number.isInteger(v) && v < 1000)) bad.push(id + ' ответ ' + [s.mean, s.median, s.range]);
            if (t.data.length !== pl.n || s.modes.length !== { uni: 1, none: 0, bi: 2 }[pl.kind]) bad.push(id + ' набор');
          }
        }));
      });
      return bad;
    }, IDS);
    ok(!money.length, 'деньги: цены в пределах, ответы целые и меньше 1000, количество чисел и вид моды прежние' + (money.length ? ' — ' + money.slice(0, 3).join('; ') : ''));

    // все 49 пар: старт, 10 заданий каждого уровня, решение, итог, настройки, установка
    const bad = await p.evaluate(async (ids) => {
      const L = window.L10N, A = window.__app, bad = [], $ = (s) => document.querySelector(s), cyr = /[а-яё]/i, han = /[\u4e00-\u9fff]/;
      // текст без кусков, помеченных другим языком
      const own = (el, l) => { const c = el.cloneNode(true); c.querySelectorAll('[lang]').forEach((x) => { if (x.lang !== l) x.remove(); }); return c.innerText !== undefined ? c.textContent : ''; };
      const text = (el) => el.textContent;
      const parts = [...['iphone', 'ipad', 'android', 'chrome', 'edge', 'mac', 'inapp', 'installed', 'prompt']].map((s) => ({ type: 'phone', steps: s, pre: null })).concat(['openSafari', 'openChrome', 'openChromeEdge'].map((pre) => ({ type: 'phone', steps: 'chrome', pre })));
      for (const ui of ids) for (const task of ids) {
        const pair = ui + '/' + task, hu = L.html(ui), ht = L.html(task), say = (m) => { if (bad.length < 60) bad.push(pair + ': ' + m); };
        const look = (el, where) => {
          const all = text(el), o = own(el, hu);
          if (ui !== 'ru' && cyr.test(o)) say('русские буквы, ' + where + ': ' + o.match(/.{0,20}[а-яё].{0,20}/i)[0]);
          if (task !== 'ru' && ui !== 'ru' && cyr.test(all)) say('русские буквы, ' + where);
          if (ui !== 'zh' && task !== 'zh' && han.test(all)) say('иероглифы, ' + where);
          if (/[{}\[\]]|undefined|NaN|null/.test(all)) say('дыра в тексте, ' + where + ': ' + all.match(/.{0,20}([{}\[\]]|undefined|NaN|null).{0,20}/)[0]);
          if (/Rp|Бали|Чангу|₹/.test(all)) say('рупии, ' + where);
        };
        A.setLang(ui, task);
        if (document.documentElement.lang !== hu) say('html lang');
        if ($('#change')) $('#change').click();
        look($('main'), 'старт');
        for (const lv of ['easy', 'medium', 'hard']) {
          $('.choice[data-v="' + lv + '"]').click(); $('.choice[data-v="10"]').click(); $('#go').click();
          for (let i = 0; i < 10; i++) {
            const t = A.tasks[i], s = t.st, r = L.rules[task], num = (v) => L.num(task, v);
            if (t.ctx && $('.ctx').lang !== ht) say('lang сюжета');
            if ([...document.querySelectorAll('.num')].map((e) => e.textContent).join('|') !== t.data.map(num).join('|')) say('числа');
            // ответы: в этом языке, с точкой и с запятой; моды — в обычной записи языка
            const w = (v, d) => String(v).replace('.', d), alt = i % 2 ? ',' : '.';
            $('#in-mean').value = w(s.mean, alt); $('#in-median').value = w(s.median, r.dec); $('#in-range').value = String(s.range);
            if (s.modes.length) $('#in-mode').value = L.sepList(task, s.modes); else $('#in-nomode').click();
            $('#show').click(); $('#check').click();
            if (!t.solved) say(lv + ' №' + (i + 1) + ': верные ответы не приняты');
            look($('#card'), lv + ' №' + (i + 1));
            // решение сходится с ответом, знаки — языка заданий
            const unit = (v) => (t.ctx ? (t.ctx.kind === 'money' ? L.money(task, v) : L.count(task, v, L.dict[task][t.ctx.kind === 'min' ? 't.min' : 't.points'])) : num(v));
            const st = [...document.querySelectorAll('#sol .step')].slice(1), tx = st.map((e) => e.textContent), bold = st.map((e) => [...e.querySelectorAll('b')].slice(1).map((b) => b.textContent));
            if (st.length !== 4) { say('шагов решения ' + st.length); continue; }
            if (bold[0][0] !== unit(s.mean) || !tx[0].includes(num(s.sum) + ' ' + r.div + ' ' + s.n + ' = ')) say('среднее в решении: ' + tx[0]);
            if (bold[1][0] !== unit(s.median) || (s.n % 2 === 0 && !tx[1].includes(') ' + r.div + ' 2 = '))) say('медиана в решении: ' + tx[1]);
            const wantMode = s.modes.length === 0 ? text($('.nomode span')) : s.modes.length === 1 ? unit(s.modes[0]) : L.join(ui, s.modes.map(num));
            if (bold[2][0] !== wantMode) say('мода в решении: ' + tx[2]);
            if (bold[3][0] !== unit(s.range) || !tx[3].includes(num(s.sorted[s.n - 1]) + ' − ' + num(s.sorted[0]) + ' = ')) say('размах в решении: ' + tx[3]);
            const other = r.div === '÷' ? / : \d/ : /÷/; if (other.test(tx.join(' '))) say('чужой знак деления');
            if (i === 0) { // подсказки: все четыре
              ['hintMedian', 'hintMode', 'hintMean', 'hintRange'].forEach((k) => { const was = [t.solved, t.note]; t.solved = false; t.note = k; A.setLang(ui, task); look($('#feedback'), k); if (!$('#feedback p').textContent) say('пустая подсказка'); [t.solved, t.note] = was; });
              A.setLang(ui, task);
            }
            $('#next').click();
          }
          look($('main'), 'итог');
          $('#change').click();
        }
        const card = (el, where) => { const c = el.cloneNode(true); c.querySelectorAll('.langs').forEach((x) => x.remove()); look(c, where); };
        for (const [v, d] of [['me'], ['settings'], ...['code', 'move', 'copies', 'add', 'install'].map((page) => ['settings', { page }]), ['paste']]) { A.sheet(v, d); card($('#sheet'), v + ' ' + ((d || {}).page || '')); }
        for (const e of [{ step: '', text: '', code: null, list: null, accs: [], name: '' }, { step: '', text: '', code: 'ABCD2345', list: { 1: { n: 12, ok: 9, day: 1 }, 2: { n: 1, ok: 1, day: null }, 3: null }, accs: [1, 2], name: '' }])
          for (const x of ENTRY_STEPS) if (x.id !== 'acc' || e.list) { const d = document.createElement('div'); d.innerHTML = x.view(e); card(d, 'вход, ' + x.id); }
        for (const d of parts) { const e = document.createElement('div'); e.innerHTML = A.installHtml(d); look(e, 'установка ' + d.steps); }
        A.closeSheet();
      }
      L.missing.forEach((m) => bad.push('нет перевода — ' + m));
      return bad;
    }, IDS);
    ok(!bad.length, '49 пар языков: 1470 заданий с решениями, итог, подсказки, настройки, установка — без пропусков, чужих букв и расхождений' + (bad.length ? `\n      ${bad.slice(0, 15).join('\n      ')}` : ''));

    const glyphs = await p.evaluate(async () => {
      // встроенные шрифты знают все латинские буквы словарей (ширина не равна ширине запасного шрифта-заглушки)
      await document.fonts.ready;
      const css = [...document.fonts].map((f) => f.family.replace(/"/g, '') + ' ' + f.weight + ' ' + f.unicodeRange);
      const need = 'äöüßÄÖÜéèêëàâçîïôûùœŒÉñÑ¿¡áíóú£€$×÷·«»„“”’–−';
      const inR = (cp, r) => r.split(',').some((x) => { const [a, b] = x.trim().replace(/U\+/i, '').split('-').map((h) => parseInt(h, 16)); return cp >= a && cp <= (b || a); });
      return [...document.fonts].flatMap((f) => [...need].filter((ch) => !inR(ch.codePointAt(0), f.unicodeRange)).map((ch) => ch + ' в ' + f.family)).concat(css.length < 3 ? ['шрифтов ' + css.length] : []);
    });
    ok(!glyphs.length, 'встроенные шрифты покрывают ä ö ü ß é è ê ç œ ñ ¿ ¡ и знаки' + (glyphs.length ? ' — нет ' + glyphs.join(', ') : ''));
    await p.context().close();
  }));

  jobs.push(section('первый', async (ok) => {
    for (const [langs, want] of [[['ru'], 'ru'], [['en-US'], 'en-US'], [['en-AU'], 'en-GB'], [['de-CH'], 'de'], [['fr-CA'], 'fr'], [['es-AR'], 'es'], [['zh-TW'], 'zh'], [['id'], 'en-GB']]) {
      const p = await open(ok, { langs });
      const on = await p.$$eval('#stage .lang[aria-pressed="true"]', (e) => e.map((x) => x.dataset.which + ':' + x.dataset.lang));
      ok(on.join() === `task:${want},ui:${want}` && (await p.$eval('[data-act="langnext"]', (e) => e.textContent)) === (await p.evaluate((w) => window.L10N.dict[w].goOn, want)), `устройство ${langs}: экран на языке ${want}, оба выбора отмечены`);
      await p.context().close();
    }
    const p = await open(ok, { langs: ['de-DE'], keep: true });
    ok(await p.evaluate(() => { const s = document.getElementById('splash'), h = document.querySelector('.start[data-step="lang"]'); return !!s && !!h && getComputedStyle(s).position === 'fixed'; }), 'сначала заставка, экран языков — под ней');
    ok(await p.evaluate(() => document.getElementById('spHint').textContent === window.L10N.dict.de.splashTap && !/[а-яё]/i.test(document.getElementById('splash').textContent)), 'подпись заставки — на языке устройства');
    ok(await p.evaluate(() => window.appBusy()), 'идёт первый запуск — приложение занято, обновление не включается');
    await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(100);
    await p.click('.lang[data-which="ui"][data-lang="fr"]');
    ok(await p.$eval('[data-act="langnext"]', (e) => e.textContent) === 'Suivant' && await p.evaluate(() => document.documentElement.lang) === 'fr', 'сменили язык интерфейса — экран сразу на нём');
    await p.reload(); await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(100);
    ok(await p.$('[data-act="langnext"]') !== null, 'закрыли, не выбрав, — при следующем запуске экран языков снова (заставка не принята за прежние данные)');
    await p.click('.lang[data-which="ui"][data-lang="fr"]'); await p.click('[data-act="langnext"]');
    ok(await p.$eval('.start h1', (e) => e.textContent) === 'Ajoute Averages à ton écran', 'дальше — установка на экран');
    await p.click('[data-act="installnext"]');
    ok(await p.$('#inLogin') !== null, '«Позже» — личный код');
    await p.click('[data-act="nocode"]'); await p.fill('#inName', 'Проба'); await p.click('[data-act="start"]');
    ok(await p.$eval('#go', (e) => e.textContent) === 'Commencer', '«У меня нет кода» → имя → открылось приложение');
    await p.reload(); await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(100);
    ok(await p.$('#go') !== null && await p.evaluate(() => window.LANG.ui + '/' + window.LANG.task) === 'fr/de', 'второй запуск — сразу приложение, языки запомнились');
    await p.context().close();

    const q = await open(ok, { langs: ['de-DE'], store: { 'mmmr-splash': '3' } });
    ok(await q.$('#go') !== null && await q.evaluate(() => window.LANG.ui + '/' + window.LANG.task) === 'ru/en-GB', 'есть данные версии 6 — экранов первого запуска нет, интерфейс русский, задания English (UK)');
    ok(await q.$eval('#go', (e) => e.textContent) === 'Начать' && (await q.$eval('#lv', (e) => e.textContent)).includes('понятный mode'), 'тексты для них прежние');
    ok(await q.evaluate(() => localStorage.getItem('mmmr-splash')) !== null, 'прежние данные целы');
    await q.context().close();
    const u = await open(ok, { langs: ['de-DE'], q: '?app-v=x' });
    ok(await u.$('#go') !== null && await u.evaluate(() => window.LANG.ui) === 'ru', 'открылось после фонового обновления — тоже прежний ученик');
    await u.context().close();
  }));

  jobs.push(section('смена', async (ok) => {
    const p = await open(ok, { store: lang('ru', 'ru') });
    await p.click('.choice[data-v="hard"]'); await p.click('.choice[data-v="10"]'); await p.click('#go');
    ok(await p.evaluate(() => scrollY) === 0, 'после «Начать» — задание с начала');
    await p.evaluate(() => { window.__app.goTo(5); }); // 6-е сложное: рубли, две моды
    const data = await p.evaluate(() => JSON.stringify(window.__app.tasks.map((t) => t.data)));
    const nums = await p.$$eval('.num', (e) => e.map((x) => x.textContent));
    const m = await p.evaluate(() => window.__app.tasks[5].st.modes);
    await p.fill('#in-mean', '71,5'); await p.fill('#in-median', '12'); await p.fill('#in-mode', m.join('; ')); await p.click('#check'); await p.click('#show');
    const story = await p.$eval('.ctx', (e) => e.textContent);
    await p.evaluate(() => window.scrollTo(0, 300));
    await p.click('#tSet');
    const y0 = await p.evaluate(() => scrollY);
    ok((await p.$eval('#sheet', (e) => e.textContent)).includes('Версия ' + await p.$eval('meta[name="app-version"]', (e) => e.content)), 'настройки открываются посреди серии, внутри номер версии');
    await p.click('.lang[data-which="task"][data-lang="en-US"]');
    await p.click('.lang[data-which="ui"][data-lang="de"]');
    await p.click('[data-act="close"]');
    ok(await p.evaluate(() => JSON.stringify(window.__app.tasks.map((t) => t.data))) === data && (await p.$$eval('.num', (e) => e.map((x) => x.textContent))).join() === nums.join(), 'числа всех заданий те же');
    ok(await p.evaluate(() => window.__app.cur) === 5 && await p.$eval('.tag', (e) => /^Aufgabe 6 von 10/.test(e.textContent)), 'то же задание');
    ok(await p.inputValue('#in-mean') === '71.5' && await p.inputValue('#in-median') === '12' && await p.inputValue('#in-mode') === m.join(', '), 'введённое осталось, запись новая (71,5 → 71.5)');
    ok(await p.$eval('#f-mean .msg', (e) => e.textContent) === 'Noch nicht' && await p.$eval('#f-mode .msg', (e) => e.textContent) === 'Richtig' && await p.evaluate(() => !!document.querySelector('#feedback .banner.no') && !!document.querySelector('#sol .solution')), 'результат проверки и решение на месте, на новом языке');
    const s2 = await p.$eval('.ctx', (e) => e.textContent);
    ok(s2 !== story && /\$/.test(s2) && !/[а-яё]/i.test(s2) && (await p.$eval('#sol', (e) => e.textContent)).includes('$'), `знак и сюжет — под новую валюту: ${s2}`);
    ok(Math.abs(await p.evaluate(() => scrollY) - y0) < 3, 'страница не прыгнула');
    await p.evaluate(() => window.__app.setLang('ru', 'ru'));
    ok(await p.$eval('.ctx', (e) => e.textContent) === story, 'вернули язык — сюжет прежний');
    ok(await p.evaluate(() => window.appBusy()), 'посреди серии приложение занято — фоновое обновление ждёт');
    // пустые поля и «моды нет»
    await p.evaluate(() => window.__app.goTo(1)); await p.click('.nomode');
    await p.evaluate(() => window.__app.setLang('zh', 'zh'));
    ok(await p.evaluate(() => document.getElementById('in-nomode').checked && document.getElementById('in-mode').disabled && document.getElementById('in-mean').value === ''), 'галочка «моды нет» и пустые поля сохраняются');
    await p.context().close();
  }));

  jobs.push(section('установка', async (ok) => {
    const S = 'AppleWebKit/605.1.15 (KHTML, like Gecko)', IP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ' + S, MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ', W = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ', CH = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 ', AN = 'Mozilla/5.0 (Linux; Android 10; K) ';
    const cases = [
      ['iPhone, Safari', { ua: IP + ' Version/26.0 Mobile/15E148 Safari/604.1', touch: 5 }, 'iphone', null], ['iPhone, Chrome', { ua: IP + ' CriOS/143.0 Mobile/15E148 Safari/604.1', touch: 5 }, 'iphone', 'openSafari'],
      ['iPad (выдаёт себя за Mac)', { ua: MAC + S + ' Version/26.0 Safari/605.1.15', touch: 5 }, 'ipad', null], ['Mac, Safari', { ua: MAC + S + ' Version/26.0 Safari/605.1.15', touch: 0 }, 'mac', null],
      ['Mac, Chrome', { ua: MAC + CH + 'Safari/537.36', touch: 0 }, 'chrome', null], ['Android, Chrome', { ua: AN + CH + 'Mobile Safari/537.36', touch: 5 }, 'android', null],
      ['Android, Samsung', { ua: AN + 'AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36', touch: 5 }, 'android', 'openChrome'], ['Android, браузер умеет ставить сам', { ua: AN + CH + 'Mobile Safari/537.36', touch: 5, prompt: true }, 'prompt', null],
      ['Windows, Chrome', { ua: W + CH + 'Safari/537.36', touch: 0 }, 'chrome', null], ['Windows, Edge', { ua: W + CH + 'Safari/537.36 Edg/143.0.0.0', touch: 0 }, 'edge', null], ['Windows, Firefox', { ua: W + 'Gecko/20100101 Firefox/146.0', touch: 0 }, 'chrome', 'openChromeEdge'],
      ['Instagram на iPhone', { ua: IP + ' Mobile/15E148 Instagram 400.0', touch: 5 }, 'inapp', null], ['Telegram на Android', { ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) ' + CH + 'Mobile Safari/537.36 Telegram-Android/12.0', touch: 5 }, 'inapp', null], ['Telegram на iPhone', { ua: IP + ' Version/26.0 Mobile/15E148 Safari/604.1', touch: 5, telegram: true }, 'inapp', null],
      ['WeChat', { ua: IP + ' Mobile/15E148 MicroMessenger/8.0', touch: 5 }, 'inapp', null], ['со значка на iPhone', { ua: IP + ' Mobile/15E148', touch: 5, standalone: true }, 'installed', null],
    ];
    const p = await open(ok, { store: lang('en-GB', 'en-GB') });
    for (const [name, env, steps, pre] of cases) {
      const d = await p.evaluate((e) => window.__app.device(e), env);
      ok(d.steps === steps && d.pre === pre, `${name} → ${d.steps}${d.pre ? ', сначала ' + d.pre : ''}`);
    }
    // кнопка «Установить» по приглашению браузера
    await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__asked = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); window.__prevented = e.defaultPrevented; });
    await p.click('#tSet'); await p.click('[data-act="install"]');
    ok(await p.$eval('[data-act="doinstall"]', (e) => e.textContent) === 'Install', 'браузер предложил установку — настоящая кнопка');
    await p.click('[data-act="doinstall"]'); await p.waitForTimeout(50);
    ok(await p.evaluate(() => window.__asked && window.__prevented) && (await p.$eval('#sheet', (e) => e.textContent)).includes('Already installed'), 'нажали — браузер спросил, дальше «Уже установлено»');
    await p.click('[data-act="setback"]');
    ok(await p.$eval('#sheet h2', (e) => e.textContent) === 'Settings' && await p.$('[data-act="install"]') === null, 'назад — в настройки, вместо кнопки «Уже установлено»');
    await p.context().close();
    const q = await open(ok, { langs: ['ru'], ua: IP + ' Mobile/15E148', touch: true, points: 5, standalone: true });
    await q.click('[data-act="langnext"]');
    ok(await q.$('#inLogin') !== null, 'открыто со значка — после языков шага установки нет, сразу личный код');
    await q.click('#tSet');
    ok((await q.$eval('#sheet', (e) => e.textContent)).includes('Уже установлено'), 'и в настройках «Уже установлено»');
    await q.context().close();
    const man = fs.existsSync(path.join(DIR, 'manifest.webmanifest')) && JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.webmanifest'), 'utf8'));
    const size = (f) => { const b = fs.readFileSync(path.join(DIR, f)); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
    ok(man && man.start_url === './' && man.scope === './' && man.display === 'standalone' && man.icons.every((i) => size(i.src) === i.sizes) && man.icons.some((i) => i.purpose === 'maskable') && ['192x192', '512x512'].every((s) => man.icons.some((i) => i.sizes === s)), 'manifest: адреса относительные, значки 192, 512 и maskable нужного размера');
  }));

  jobs.push(section('обновление', async (ok) => {
    try { for (const f of ['index.html', 'sw.js', 'icon-192.png', 'apple-touch-icon.png']) old.set(f, execFileSync('git', ['show', '14f367f:' + f], { cwd: path.join(__dirname, '..'), maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) { ok(true, 'версии 6 нет в истории git — пропущено'); return; }
    const c = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: 'de-DE', reducedMotion: 'reduce' }), p = await c.newPage();
    p.on('pageerror', (e) => ok(false, 'ошибка JS: ' + e.message));
    const vis = async (s) => { await p.evaluate((s) => { Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, s).catch(() => {}); await p.waitForTimeout(700); };
    const ver = () => p.$eval('meta[name="app-version"]', (e) => e.content);
    await p.goto(URL + 'upd/'); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 });
    await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(100);
    ok(await ver() === '6', 'у ученика версия 6');
    await p.click('.choice[data-v="hard"]'); await p.click('.choice[data-v="5"]'); await p.click('#go'); await p.click('#show');
    useOld = false;
    await p.evaluate(() => window.__upd.check()); await p.waitForFunction(() => window.__upd.found, null, { timeout: 8000 });
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await vis('hidden'); await vis('visible');
    ok(await ver() === '6' && await p.$('#card') !== null, 'новая скачалась посреди серии — серию не прервала');
    for (let i = 0; i < 5; i++) await p.evaluate(() => { document.querySelector('#show').click(); document.querySelector('#next').click(); });
    await vis('hidden'); await p.waitForFunction(() => document.querySelector('meta[name="app-version"]').content !== '6', null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({ v: document.querySelector('meta[name="app-version"]').content, l: window.LANG && window.LANG.ui + '/' + window.LANG.task, sheet: document.getElementById('sheet') && !document.getElementById('sheet').hidden, splash: !!document.getElementById('splash'), on: [...document.querySelectorAll('.choice.on')].map((x) => x.dataset.v).join() }));
    ok(+s.v > 6 && s.l === 'ru/en-GB' && !s.sheet && !s.splash && s.on === 'hard,5', 'серия кончилась — включилась новая: язык прежний, без заставки и первого запуска, выбор уровня на месте: ' + JSON.stringify(s));
    down = true; await c.setOffline(true);
    const q = await c.newPage(); await q.goto(URL + 'upd/').catch(() => {});
    ok(await q.evaluate(() => !!window.LANG && window.LANG.ui === 'ru' && document.querySelector('#start h2').textContent === 'Уровень').catch(() => false), 'без интернета открывается, языки на месте');
    ok(await q.evaluate(() => Promise.all(['manifest.webmanifest', 'icon-512.png', 'icon-maskable-512.png'].map((f) => fetch(f).then((r) => r.ok, () => false)))).then((a) => a.every(Boolean), () => false), 'manifest и новые значки — тоже с устройства');
    await c.setOffline(false); down = false; await c.close();
  }));

  if (jobs.length) await Promise.all(jobs.splice(0)); // «вид» — после остальных: он нагружает процессор
  jobs.push(section('вид', async (ok) => {
    const sizes = [['320', 320, 568], ['393', 393, 852], ['744', 744, 1133], ['1194', 1194, 834], ['боком', 852, 393]];
    await Promise.all(sizes.map(async ([name, w, h]) => {
      const bad = [];
      for (const scheme of ['light', 'dark']) {
        const p = await open(ok, { w, h, scheme, touch: true, points: 5, store: lang('ru', 'ru') });
        const look = async (id, where) => {
          const r = await p.evaluate(() => {
            const out = [], W = document.documentElement.clientWidth, sh = document.getElementById('sheet'), root = sh.hidden ? document.querySelector('main') : sh;
            if (document.documentElement.scrollWidth > W || root.scrollWidth > root.clientWidth + 1) out.push('прокрутка вбок');
            root.querySelectorAll('*').forEach((e) => {
              if (e.closest('svg') || e.closest('thead th:last-child') || e.id === 'sub' || e.closest('#toast') || !e.getClientRects().length) return;
              const b = e.getBoundingClientRect(), what = (e.id || e.className || e.tagName) + ' «' + e.textContent.trim().slice(0, 30) + '»';
              if (b.right > W + 1 || b.left < -1) out.push('за краем: ' + what);
              // шапка и .stats — с намеренным выступом (кнопка настроек, таблица на 8 px шире)
              if (!e.matches('header, .stats') && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline' && !e.matches('input')) out.push('не влезло: ' + what);
              if (e.matches('button, summary, .nomode') && b.height < 44) out.push('ниже 44 px (' + Math.round(b.height) + '): ' + what);
              if (e.matches('button') && e.innerText && b.width < 44) out.push('уже 44 px: ' + what);
            });
            // подписи столбцов не налезают друг на друга
            const th = [...root.querySelectorAll('thead th')].slice(0, 5).map((e) => e.getBoundingClientRect());
            th.forEach((b, i) => { if (i && b.left < th[i - 1].right - 1) out.push('столбцы налезают'); });
            return [...new Set(out)];
          });
          r.forEach((x) => bad.push(`${scheme} ${id} ${where}: ${x}`));
          if (scheme === 'light' || id === 'de') await p.screenshot({ path: path.join(SHOTS, `${name}-${scheme}-${id}-${where}.png`) });
        };
        for (const id of IDS) {
          await p.evaluate((id) => { const A = window.__app; A.closeSheet(); A.setLang(id, id); if (document.getElementById('change')) document.getElementById('change').click(); }, id);
          await look(id, 'старт');
          for (const v of ['me', 'settings', 'code', 'move', 'copies', 'add', 'install']) { await p.evaluate((v) => (v === 'me' || v === 'settings' ? window.__app.sheet(v) : window.__app.sheet('settings', { page: v })), v); await look(id, v); }
          await p.evaluate(() => { window.__app.closeSheet(); const t = (s) => document.querySelector(s).click(); t('.choice[data-v="medium"]'); t('.choice[data-v="10"]'); t('#go'); window.__app.goTo(6); });
          await look(id, 'задача');
          await p.evaluate(() => { document.getElementById('in-mean').value = '1'; document.getElementById('check').click(); document.getElementById('show').click(); });
          await look(id, 'решение');
          await p.evaluate(() => { window.__app.goTo(9); document.getElementById('next').disabled = false; document.getElementById('next').click(); });
          await look(id, 'итог');
        }
        await p.context().close();
      }
      ok(!bad.length, `${name} px, светлая и тёмная, 7 языков, 11 экранов` + (bad.length ? ` — ${bad.length}:\n      ` + bad.slice(0, 12).join('\n      ') : ''));
    }));
  }));

  await Promise.all(jobs);
  await browser.close(); server.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло. Скриншоты — в .work/lang/');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
