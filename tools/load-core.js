// Достаёт из index.html всё, что не рисует само приложение (языки, хранение, облако, вход, окна), и запускает без браузера.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const PAGE = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const all = [...PAGE.matchAll(/<script>\n([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const code = all.slice(1, all.findIndex((s) => s.includes('var TOTAL = '))).join('\n');
function load(names, _, globals) {
  const el = { setAttribute() {}, dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} } };
  const ctx = vm.createContext(Object.assign({ console, location: { pathname: '/', search: '' }, addEventListener() {}, scrollTo() {}, URL }, globals));
  ctx.window = ctx;
  ctx.document = { documentElement: el, activeElement: null, addEventListener() {}, getElementById: () => null, querySelector: () => null, visibilityState: 'visible' };
  // экрана нет: рисовать нечего
  return vm.runInContext(code + '\nshow = () => {};\n;({' + names.join(',') + '})', ctx);
}
module.exports = { load, PAGE };
