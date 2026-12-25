// Версия 9: прогресс по 12 темам, личный код и три аккаунта, вход, окна «Ученик» и «Настройки».
// Запуск: node tools/progress-test.js [блоки ответы вход обрывы устройства переход вид]   (без слов — всё сразу; нужен Playwright)
// Настоящий сервер прогресса не трогаем: запросы к нему перехватывает tools/fake-sync.js. Коды и имена — вымышленные.
// Правила сложения и случайные истории — отдельно, без браузера: node tools/accounts-test.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fakeSync } = require('./fake-sync');

const ROOT = path.join(__dirname, '..'), SHOTS = path.join(ROOT, '.work', 'progress');
fs.mkdirSync(SHOTS, { recursive: true });
const only = process.argv.slice(2);
const V8 = '5c9afd0'; // последняя версия без прогресса — с неё и проверяем переход
const git = (f) => execFileSync('git', ['show', V8 + ':' + f], { cwd: ROOT, maxBuffer: 1 << 26 });
const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CODE = 'ABCD2345', IDS = ['ru', 'en-GB', 'en-US', 'de', 'fr', 'es', 'zh'];
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
let useOld = true, fails = 0; // /upd/ — сначала версия 8, потом нынешняя
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]).slice(1); const upd = p.startsWith('upd/'); if (upd) p = p.slice(4); p = p || 'index.html';
  let b = null; try { b = upd && useOld ? git(p) : fs.readFileSync(path.join(ROOT, p)); } catch (e) { /* нет такого файла */ }
  r.writeHead(b ? 200 : 404, { 'Content-Type': TYPES[p.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(b || '');
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const URL = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch({ args: ['--host-resolver-rules=MAP *.workers.dev 127.0.0.1:9'] }), jobs = [];
  const section = (name, fn) => {
    if (only.length && !only.includes(name)) return;
    const out = [], ok = (c, what) => { out.push((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };
    jobs.push(fn(ok).catch((e) => ok(false, 'проверка оборвалась: ' + e.message.split('\n').slice(0, 4).join(' '))).then(() => console.log(name[0].toUpperCase() + name.slice(1) + ':\n' + out.join('\n'))));
  };
  // устройство: своё хранилище, общий сервер S; net() — 'ok' | 'no' (не дошло) | 'lost' (дошло, ответ потерялся)
  const device = async (ok, S, o = {}) => {
    const c = await browser.newContext({ viewport: { width: o.w || 393, height: o.h || 852 }, locale: 'ru-RU', colorScheme: o.scheme || 'light', reducedMotion: 'reduce', isMobile: !!o.touch, hasTouch: !!o.touch });
    const D = { c, net: () => 'ok', sent: [] };
    await c.route('**/*.workers.dev/**', async (rt) => {
      const q = rt.request(), how = D.net(q.url()); D.sent.push(q.postData());
      if (how === 'no') return rt.abort('failed');
      const x = S.handle(q.postData(), /accounts$/.test(q.url()));
      return how === 'lost' ? rt.abort('failed') : rt.fulfill({ status: x.status, json: x.json, headers: { 'access-control-allow-origin': '*' } });
    });
    if (o.store) await c.addInitScript((s) => { if (!sessionStorage.getItem('__put')) { sessionStorage.setItem('__put', '1'); for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); } }, o.store);
    const p = D.p = await c.newPage(); p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => ok(false, 'ошибка JS: ' + e.message));
    D.open = async (q) => { await p.goto(URL + (o.dir || '') + (q || '')); await p.evaluate(() => window.__splash && window.__splash.finish()); await p.waitForTimeout(80); };
    D.act = (a) => p.click(`[data-act="${a}"]`);
    D.me = () => p.evaluate(() => { const m = __app.me(); return m && { name: m.name, who: m.who, acc: accOf(m), ...totals(m), topics: m.topics }; });
    // решить k наборов: wrong — в какой величине сначала ошибиться, show — сразу показать решение
    D.solve = (k, w = {}) => p.evaluate(([k, w]) => {
      const $ = (s) => document.querySelector(s), A = __app, put = (t, wrong) => { const s = t.st;
        $('#in-mean').value = s.mean + (wrong === 'mean' ? 1 : 0); $('#in-median').value = s.median + (wrong === 'median' ? 1 : 0); $('#in-range').value = s.range + (wrong === 'range' ? 1 : 0);
        const no = !s.modes.length; if ($('#in-nomode').checked !== no) $('#in-nomode').click(); if (!no) $('#in-mode').value = wrong === 'mode' ? '9999' : s.modes.join('; '); };
      if (!$('#check')) $('#go').click();
      for (let i = 0; i < k; i++) {
        const t = A.tasks[A.cur];
        if (w.show) $('#show').click(); else { if (w.wrong) { put(t, w.wrong); $('#check').click(); } put(t); $('#check').click(); }
        if (w.stay) return;
        $('#next').click();
        if ($('#again') && i < k - 1) $('#again').click();
      }
    }, [k, w]);
    D.home = () => p.evaluate(() => go({ view: null }));
    D.link = async (code, acc) => { await p.click('#tMe'); await p.fill('#inCloud', code); await D.act('cloudok'); await p.click(`#sheet [data-act="accpick"][data-acc="${acc}"]`); await p.waitForTimeout(80); if (await p.$('[data-act="accgo"]')) await D.act('accgo'); await p.waitForFunction(() => me().cloud && !me().cloud.dirty); await p.waitForTimeout(80); if (await p.$('#sheet:not([hidden]) [data-act="close"]')) await D.act('close'); };
    D.sync = () => p.evaluate(() => cloudSync(me(), 'force'));
    return D;
  };
  const old = { 'app--:setup': '"done"', 'app--:langUi': '"ru"', 'app--:langTask': '"en-GB"' }; // занимались в версии 7–8
  const N = (S, a) => { const r = S.handle(JSON.stringify({ code: CODE, app: 'avg' }), true).json.acc[a]; return r ? r.n : 0; };

  section('блоки', async (ok) => { // общие файлы — буква в букву как в fraction 9cec2bd (первые 12 знаков sha256)
    const want = { '04-words-shared.js': 'dc5aa3b65260', '04-words-accounts.js': '09789cfe06d4', '35-accounts.js': 'c0aaadca2ef1', '36-cloud.js': 'faa1532ac03a', '41-entry.js': '2674c3f1cae5', '42-setup.js': 'd9279f02afda', '43-link.js': '095097f68756', '44-me.js': '8b25a047caca', '46-settings.js': 'a200f8d69221' };
    const got = {}; for (const m of PAGE.matchAll(/^\/\/ >>> fraction 9cec2bd · src\/js\/(\S+) · общий, не править\n([\s\S]*?)^\/\/ <<<$/gm)) got[m[1]] = crypto.createHash('sha256').update(m[2]).digest('hex').slice(0, 12);
    ok(JSON.stringify(got) === JSON.stringify(want), 'девять общих блоков не правлены' + (JSON.stringify(got) === JSON.stringify(want) ? '' : ': ' + JSON.stringify(got)));
  });

  section('ответы', async (ok) => {
    const S = fakeSync([CODE]), D = await device(ok, S, { store: old }), p = D.p; await D.open();
    const st = (id) => p.evaluate((id) => { const r = me().topics[id]; return r ? [r.n, r.ok, r.st, !!r.m].join() : ''; }, id);
    const all = async (a) => (await Promise.all(a.map(st))).join(' ');
    ok(await p.evaluate(() => TOPICS.map((t) => t.id + LV_KEYS[t.lv - 1][0] + t.m).join()) === '1emean,2emedian,3emode,4erange,5mmean,6mmedian,7mmode,8mrange,9hmean,10hmedian,11hmode,12hrange', '12 тем: 1–4 лёгкий, 5–8 средний, 9–12 сложный');
    await p.click('.choice[data-v="easy"]'); await D.solve(1);
    ok(await all([1, 2, 3, 4]) === '1,1,1,false 1,1,1,false 1,1,1,false 1,1,1,false', 'решён сразу — четыре верных, по одному в тему');
    await D.solve(1, { wrong: 'median' });
    ok(await all([1, 2, 3, 4]) === '2,2,2,false 2,1,0,false 2,2,2,false 2,2,2,false', 'ошибся в медиане и исправил — неверна только медиана');
    await D.solve(1, { show: true });
    ok(await all([1, 2, 3, 4]) === '3,2,0,false 3,1,0,false 3,2,0,false 3,2,0,false', 'показал решение — все четыре неверны');
    await D.solve(1, { wrong: 'mean', stay: true });
    await p.click('#show'); await p.evaluate(() => { document.querySelector('#check').disabled = false; document.querySelector('#check').click(); });
    ok(await st(1) === '4,2,0,false', 'решил, потом посмотрел решение, проверил ещё раз — набор засчитан один раз');
    // по одной величине: пустые поля — не попытка (проверяем отдельным профилем, чтобы не сбить счёт выше)
    const one = await p.evaluate(() => {
      const $ = (s) => document.querySelector(s), A = __app, was = DB.cur, out = {}, q = addProfile('Ещё проба');
      const set = (m, bad) => { const s = A.tasks[A.cur].st; if (m !== 'mode') $('#in-' + m).value = s[m] + (bad ? 1 : 0); else if (bad) $('#in-mode').value = '9999'; else if (s.modes.length) $('#in-mode').value = s.modes.join('; '); else $('#in-nomode').click(); };
      const run = (name, steps) => { q.topics = {}; for (const x of steps) { if (x === 'show') $('#show').click(); else { for (const y of x) set(y.replace('!', ''), y.endsWith('!')); $('#check').click(); } } out[name] = [1, 2, 3, 4].map((id) => (q.topics[id] ? q.topics[id].ok + '/' + q.topics[id].n : '-')).join(' '); out[name + ' итог'] = A.tasks[A.cur].firstTry; };
      const fresh = () => { go({ view: null }); $('#go').click(); };
      fresh(); run('по одной верно', [['mean'], ['median'], ['mode'], ['range']]);
      fresh(); run('ошибка и исправил', [['mean'], ['median!'], ['median'], ['mode', 'range']]);
      fresh(); run('верно, испортил, исправил', [['mean'], ['mean!'], ['mean', 'median', 'mode', 'range']]);
      fresh(); run('две верно и решение', [['mean', 'mode'], ['range!'], 'show']);
      fresh(); run('не решил', [['mean']]);
      go({ view: null }); delete DB.profiles[q.id]; DB.cur = was; saveDb(); $('#go').click(); return out;
    });
    ok(one['по одной верно'] === '1/1 1/1 1/1 1/1' && one['по одной верно итог'] === false, 'вводил по одной величине — все четыре верны; «с первой попытки» в итоге серии — по-прежнему нет');
    ok(one['ошибка и исправил'] === '1/1 0/1 1/1 1/1' && one['верно, испортил, исправил'] === '1/1 1/1 1/1 1/1', 'считается первый проверенный ответ каждой величины');
    ok(one['две верно и решение'] === '1/1 0/1 1/1 0/1', 'показал решение — проверенные верно остаются, ошибка и непроверенное — неверно');
    ok(one['не решил'] === '- - - -', 'проверил одну и ушёл — не считается');
    ok(await p.$eval('#sub', (e) => e.innerText.trim()) === 'Лёгкий' && await p.$eval('#sub', (e) => e.scrollWidth <= e.clientWidth), 'в шапке серии на телефоне — только уровень, не обрезан');
    const n0 = (await D.me()).n; await p.fill('#in-mean', '1'); await p.click('#check'); await D.home();
    ok((await D.me()).n === n0, 'бросил посреди — не считается');
    await p.click('.choice[data-v="hard"]'); await p.click('.choice[data-v="10"]'); await D.solve(6);
    ok(await st(9) === '6,6,6,false', 'шесть подряд — ещё не освоено'); await D.solve(1);
    ok(await all([9, 10, 11, 12]) === '7,7,7,true 7,7,7,true 7,7,7,true 7,7,7,true' && (await D.me()).m === 4, 'седьмой подряд — освоено');
    await D.solve(1, { wrong: 'range' }); await D.home();
    ok(await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return r('#tSet').right <= r('#tMe').left && r('#tMe').right <= innerWidth; }), 'вверху «Настройки», правее человек');
    const mk = await p.$$eval('#lv .choice', (b) => b.map((x) => [...x.querySelectorAll('.mk')].map((m) => m.querySelectorAll('.on').length + (m.classList.contains('done') ? '✓' : '')).join(' ')));
    ok(mk.join(' | ') === '0 1 1 1 | 0 0 0 0 | 7✓ 7✓ 7✓ 7✓', 'отметки на главном: ' + mk.join(' | ') + ' (освоенное не пропадает)');
    const r = await p.evaluate(() => __app.report()), t = await D.me();
    ok(r.includes(t.n + ' ответ') && r.includes('Один набор чисел — четыре ответа') && r.includes('Всего освоено тем: 4 из 12.') && r.includes('размах (сложный) — освоена') && /\nAVG1\.\S+$/.test(r) && r.startsWith('Averages — Ученик'), 'отчёт по-русски, с кодом AVG1');
    ok(await p.evaluate((r) => { const c = unpackCode(r), t = totals(c), m = totals(me()); return c.who === '' && t.n === m.n && t.ok === m.ok && t.m === m.m; }, r), 'код из отчёта читается: счёт тот же, безымянный остался безымянным');
    await p.click('#tMe'); const s = await p.$$eval('#sheet .stat', (e) => e.map((x) => x.textContent).join(' | '));
    ok(s === `${t.n}${await p.evaluate((n) => U('tasksW', { n }), t.n)} | ${Math.round(t.ok / t.n * 100)}%верно | 4из 12 тем освоено` && /ответ/.test(s), 'три числа в «Ученике»: ' + s);
    await D.act('rename'); await p.fill('#inRen', 'Проба'); await D.act('renok'); await D.act('close');
    ok((await D.me()).name === 'Проба', 'имя вписано'); await p.reload(); await p.evaluate(() => window.__splash.finish());
    ok(JSON.stringify(await D.me()) === JSON.stringify({ ...t, name: 'Проба', who: 'Проба' }), 'перезагрузили — прогресс и имя на месте');
    await p.click('#go'); await p.click('#tSet'); await p.click('[data-theme-set="dark"]'); await D.act('close');
    ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark' && await p.$('#card') !== null, 'тема меняется в «Настройках», серия не прерывается');
    await p.goto(URL); ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'и запоминается');
    ok(D.sent.length === 0, 'без личного кода на сервер не уходит ничего');
    await D.c.close();
  });

  section('вход', async (ok) => {
    const S = fakeSync([CODE]), A = await device(ok, S, { store: old }); await A.open(); await A.solve(2); await A.home(); await A.link(CODE, 1);
    ok(N(S, 1) === 8 && await A.p.$eval('#whoNow', (e) => e.textContent).then((x) => /Ученик.*На уроке/.test(x)), 'прежний ученик ввёл код: 8 ответов ушли в «На уроке», аккаунт виден на главном');
    const B = await device(ok, S), p = B.p; await B.open();
    const step = () => p.$eval('.start', (e) => e.dataset.step);
    ok(await step() === 'lang' && await p.$eval('#tSet', (e) => e.hidden), 'новое устройство: сначала языки'); await B.act('langnext');
    ok(await step() === 'install', 'потом установка'); await B.act('installnext');
    ok(await step() === 'code' && !(await p.$eval('#tSet', (e) => e.hidden)), 'потом личный код'); await p.fill('#inLogin', 'abcd 23');
    await p.reload(); await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(80);
    ok(await step() === 'code' && await p.inputValue('#inLogin') === 'abcd 23', 'закрыли — тот же шаг, набранное на месте, сам собой профиль не появился');
    await p.keyboard.press('Tab'); await B.act('login'); ok(/8 букв и цифр/.test(await p.$eval('.fb.no', (e) => e.textContent)), 'код неполный — понятная ошибка');
    await p.fill('#inLogin', 'WXYZ-2345'); await B.act('login'); await p.waitForSelector('.fb.no'); ok(/Такого личного кода нет/.test(await p.$eval('.fb.no', (e) => e.textContent)), 'код чужой — понятная ошибка');
    await p.fill('#inLogin', 'abcd-2345'); await p.press('#inLogin', 'Enter'); await p.waitForSelector('[data-step="acc"]');
    ok(/На уроке8 ответов, верно 100%/.test(await p.$eval('.accs', (e) => e.textContent)), 'аккаунты: сколько ответов в каждом'); await p.click('[data-act="loginacc"][data-acc="1"]');
    ok(await step() === 'name', 'потом имя'); await B.act('start'); ok(await step() === 'name', 'без имени не начать');
    await p.click('#tSet'); await p.click('[data-lang="de"][data-which="ui"]'); ok(await p.$$eval('#sheet [data-page]', (e) => e.length) === 0 && await p.$eval('.start h3', (e) => e.textContent) === 'Wie heißt du?', 'на входе можно сменить язык; «Дополнительно» там нет');
    await p.click('[data-lang="ru"][data-which="ui"]'); await B.act('close'); await p.fill('#inName', 'Проба'); await p.press('#inName', 'Enter');
    await p.waitForFunction(() => me() && totals(me()).n === 8); ok(/Проба.*На уроке/.test(await p.$eval('#whoNow', (e) => e.textContent)), 'открылось приложение, прогресс с первого устройства пришёл');
    ok(A.sent.concat(B.sent).every((x) => !/Проба|Ученик|уроке/.test(x)) && B.sent.every((x) => /"app":"avg"/.test(x)), 'имени и названия аккаунта в запросах нет, приложение — avg');
    // «У меня нет кода»
    const C = await device(ok, S), q = C.p; await C.open(); await C.act('langnext'); await C.act('installnext'); C.net = () => 'no'; await C.act('nocode'); await q.fill('#inName', 'Другая проба'); await C.act('start');
    ok(await q.$('#go') !== null && await q.$('#codeHint') === null && C.sent.length === 0, '«У меня нет кода» работает без сервера, подсказки про код потом нет');
    for (const D of [A, B, C]) await D.c.close();
  });

  section('обрывы', async (ok) => {
    const S = fakeSync([CODE]);
    { const A = await device(ok, S, { store: old }); await A.open(); await A.solve(1); await A.home(); await A.link(CODE, 1); await A.c.close(); }
    for (const how of ['no', 'lost']) {
      const D = await device(ok, S), p = D.p; await D.open(); await D.act('langnext'); await D.act('installnext');
      D.net = () => how; await p.fill('#inLogin', CODE); await D.act('login'); await p.waitForSelector('.fb.no');
      ok(/Нет связи/.test(await p.$eval('.fb.no', (e) => e.textContent)) && await p.inputValue('#inLogin') === CODE, `обрыв на коде (${how}): ошибка, код не стёрт`);
      D.net = () => 'ok'; await D.act('login'); await p.waitForSelector('[data-step="acc"]');
      D.net = () => how; await p.reload(); await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(150);
      ok(await p.$('[data-step="acc"]') !== null, `обрыв и закрыли на аккаунте (${how}): вернулись на выбор`); await p.click('[data-act="loginacc"][data-acc="1"]');
      await p.fill('#inName', 'Проба'); await p.reload(); await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(80);
      ok(await p.inputValue('#inName') === 'Проба', `закрыли на имени (${how}): имя не стёрто`); await D.act('start'); await p.waitForTimeout(300);
      ok(await p.$('#go') !== null && (await D.me()).n === 0, `обрыв на имени (${how}): приложение открылось, прогресс придёт позже`);
      await D.solve(1); await D.home(); const was = N(S, 1); D.net = () => 'ok'; await D.sync(); await D.sync();
      ok((await D.me()).n === was + (how === 'no' ? 4 : N(S, 1) - was) && N(S, 1) === (how === 'no' ? 8 : 12), `связь вернулась (${how}): своё и облачное сложились без повтора — ${N(S, 1)}`);
      await D.c.close();
    }
  });

  section('устройства', async (ok) => {
    const S = fakeSync([CODE]), A = await device(ok, S, { store: old }), B = await device(ok, S, { store: old }); await A.open(); await B.open();
    await A.solve(3); await A.home(); await A.link(CODE, 1); await B.link(CODE, 1);
    ok((await B.me()).n === 12, 'второе устройство получило прогресс первого');
    await B.solve(2); await B.home(); await B.sync(); await A.solve(1); await A.home(); await A.sync(); await B.sync();
    ok((await A.me()).n === 24 && (await B.me()).n === 24 && N(S, 1) === 24, 'два устройства складываются: 12 + 8 + 4 = 24');
    // отключили — порешали — ввели тот же код
    const p = A.p; await p.click('#tSet'); await p.click('[data-page="code"]'); await A.act('codeoffask'); await A.act('codeoff'); await A.act('close');
    await A.solve(2); await A.home(); await B.solve(1); await B.home(); await B.sync();
    ok((await A.me()).n === 32 && N(S, 1) === 28, 'код отключён: новые ответы только на устройстве');
    await p.reload(); await p.evaluate(() => window.__splash.finish()); await p.waitForTimeout(80); await A.link(CODE, 1); await B.sync();
    ok((await A.me()).n === 36 && (await B.me()).n === 36 && N(S, 1) === 36, `ввели код снова: 28 + 8 = 36, не удвоилось (${(await A.me()).n}, ${(await B.me()).n}, ${N(S, 1)})`);
    // три аккаунта
    await p.click('#tMe'); await p.click('[data-act="meacc"][data-acc="2"]'); await p.waitForFunction(() => accOf(me()) === 2);
    ok((await A.me()).n === 0 && /Домашка/.test(await p.$eval('#whoNow', (e) => e.textContent)), '«Домашка» — отдельный прогресс, пока пусто'); await A.solve(1); await A.home(); await A.sync();
    await p.click('#tMe'); ok(/На уроке36 ответов.*Домашка.*сейчас/.test(await p.$eval('#cloud', (e) => e.textContent)), 'в «Ученике» — счёт каждого аккаунта');
    await p.click('[data-act="meacc"][data-acc="1"]'); ok((await A.me()).n === 36 && N(S, 2) === 4 && N(S, 1) === 36, 'вернулись «На уроке»: счета не смешались');
    await A.c.close(); await B.c.close();
  });

  section('переход', async (ok) => { // с настоящей версии 8, в фоне, посреди серии
    const S = fakeSync([CODE]), D = await device(ok, S, { dir: 'upd/', store: { 'app--upd-:setup': '"done"', 'app--upd-:langUi': '"de"', 'app--upd-:langTask': '"fr"', 'mmmr-splash': '2' } }), p = D.p;
    const vis = async (s) => { await p.evaluate((s) => { Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, s).catch(() => {}); await p.waitForTimeout(500); };
    const ver = () => p.$eval('meta[name="app-version"]', (e) => e.content);
    await D.open(); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 });
    await p.click('.choice[data-v="hard"]'); await p.click('.choice[data-v="5"]'); await p.click('#go'); await p.click('#show');
    useOld = false; await p.evaluate(() => window.__upd.check()); await p.waitForFunction(() => window.__upd.found, null, { timeout: 8000 });
    await p.evaluate(() => document.activeElement.blur()); await vis('hidden'); await vis('visible');
    ok(await ver() === '8' && await p.$('#card') !== null, 'версия 8, посреди серии: новая скачалась и ждёт');
    for (let i = 0; i < 5; i++) await p.evaluate(() => { document.querySelector('#show').click(); document.querySelector('#next').click(); });
    await vis('hidden'); await p.waitForFunction(() => document.querySelector('meta[name="app-version"]').content !== '8', null, { timeout: 8000 }); await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({ splash: !!document.getElementById('splash'), l: LANG.ui + '/' + LANG.task, on: [...document.querySelectorAll('.choice.on')].map((e) => e.dataset.v).join(), name: me() && me().name, n: totals(me()).n, start: !!document.querySelector('.start') }));
    ok(!s.splash && !s.start && s.l === 'de/fr' && s.on === 'hard,5', 'серия кончилась — включилась новая: без заставки и входа, языки и выбор на месте');
    ok(s.name === 'Schüler/in' && s.n === 0, 'профиль появился сам, имя — «Ученик» на языке интерфейса');
    ok(await p.evaluate(() => Object.keys(localStorage).filter((k) => /langUi|langTask|setup|mmmr-splash/.test(k)).length) === 4, 'прежние ключи на месте'); await vis('visible');
    // дальше — то же обновление, но уже с версии 9: окно «Ученик» возвращается
    await p.click('#tMe'); ok(await p.evaluate(() => !window.appBusy()), 'окно «Ученик» обновлению не мешает');
    ok(await p.evaluate(() => { const s = window.appScreen.save(); closeSheet(); window.appScreen.restore(JSON.parse(JSON.stringify(s))); return UI.sheet && UI.sheet.kind === 'me'; }), 'и открывается снова на том же месте');
    await p.click('[data-act="close"]'); await p.click('#go'); ok(await p.evaluate(() => window.appBusy()), 'серия идёт — обновление ждёт');
    // открыли заново посреди серии версии 8
    await D.c.close(); useOld = true;
    const E = await device(ok, S, { dir: 'upd/', store: { 'app--upd-:setup': '"done"', 'app--upd-:langUi': '"ru"', 'app--upd-:langTask': '"en-GB"' } }), q = E.p; await E.open(); await q.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 });
    await q.click('#go'); useOld = false; await q.evaluate(() => window.__upd.check()); await q.waitForFunction(() => window.__upd.found, null, { timeout: 8000 }); await E.open();
    ok(await q.$eval('meta[name="app-version"]', (e) => e.content) !== '8' && await q.$('#go') !== null && (await E.me()).name === 'Ученик', 'закрыли посреди серии и открыли — новая версия, сразу выбор уровня'); await E.c.close();
  });

  section('вид', async (ok) => {
    const S = fakeSync([CODE]);
    { const A = await device(ok, S, { store: old }); await A.open(); await A.solve(3); await A.home(); await A.link(CODE, 1); await A.c.close(); }
    await Promise.all([['320', 320, 568], ['393', 393, 852], ['744', 744, 1133], ['1194', 1194, 834]].flatMap(([name, w, h]) => ['light', 'dark'].map(async (scheme) => {
      const bad = [], D = await device(ok, S, { w, h, scheme, touch: true, store: { ...old } }), p = D.p; await D.open(); await D.solve(4); await D.solve(1, { wrong: 'mode' }); await D.home(); await D.link(CODE, 2); await p.evaluate(() => { document.querySelector('#toast').hidden = true; me().name = 'Проба'; });
      const list = (await p.evaluate((c) => cloudAccounts(c), CODE)).list;
      const look = async (id, where) => {
        const r = await p.evaluate(() => {
          const out = [], W = document.documentElement.clientWidth, sh = document.getElementById('sheet'), root = sh.hidden ? document.querySelector('main') : sh;
          if (document.documentElement.scrollWidth > W) out.push('прокрутка вбок');
          root.querySelectorAll('*').forEach((e) => {
            if (e.closest('svg') || !e.getClientRects().length) return;
            const b = e.getBoundingClientRect(), what = (e.id || e.className || e.tagName) + ' «' + e.textContent.trim().slice(0, 30) + '»';
            if (b.right > W + 1 || b.left < -1) out.push('за краем: ' + what);
            if (!e.matches('header, input') && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push('не влезло: ' + what);
            if (e.matches('button, summary') && b.height < 44) out.push('ниже 44 px: ' + what);
          });
          return [...new Set(out)];
        });
        r.forEach((x) => bad.push(`${id} ${where}: ${x}`));
        if (scheme === 'light' || id === 'ru') await p.screenshot({ path: path.join(SHOTS, `${name}-${scheme}-${id}-${where}.png`), fullPage: where === 'главный' });
      };
      for (const id of IDS) {
        await p.evaluate((id) => __app.setLang(id, id), id); await look(id, 'главный');
        await p.evaluate(() => openSheet('me')); await look(id, 'ученик');
        for (const st of ['pick', 'sure', 'more']) { await p.evaluate(([st, list, code]) => openSheet('acc', { pid: me().id, code: 'EFGH6789', list, step: st, acc: 1 }), [st, list, CODE]); await look(id, 'аккаунт-' + st); }
        await p.evaluate(() => { openSheet('settings', { page: 'code', off: true, show: true, other: true }); }); await look(id, 'код');
        await p.evaluate(() => openSheet('paste', { text: 'AVG1.x', prof: Object.assign(newProfile('Ещё проба'), { left: 1 }) })); await look(id, 'вставить');
        await p.evaluate(() => closeSheet());
        for (const st of ['lang', 'install', 'code', 'acc', 'name']) {
          await p.evaluate(([st, list]) => { const cur = DB.cur; DB.cur = null; LANG.first = st === 'lang'; ENTRY = { step: st, text: 'ABCD-2345', code: st === 'acc' || st === 'name' ? 'ABCD2345' : null, list, accs: [1, 2, 3], name: 'Проба' }; entryErr = st === 'code' ? 'enNet' : ''; show(); window.scrollTo(0, 0); DB.cur = cur; LANG.first = false; }, [st, list]);
          await look(id, 'вход-' + st);
        }
        await p.evaluate(() => { ENTRY = null; entryErr = ''; show(); });
      }
      const miss = await p.evaluate(() => window.L10N.missing); miss.forEach((m) => bad.push('нет перевода ' + m));
      ok(!bad.length, `${name} px, ${scheme === 'light' ? 'светлая' : 'тёмная'}: 7 языков × 12 экранов` + (bad.length ? ` — ${bad.length}:\n      ` + bad.slice(0, 10).join('\n      ') : '')); await D.c.close();
    })));
  });

  await Promise.all(jobs); await browser.close(); server.close();
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло. Скриншоты — в .work/progress/');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
