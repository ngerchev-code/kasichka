// Checks of the app's money logic. Run: node tests/logic.test.js (also runs on every build in GitHub).
const assert = require('assert');
const K = require('../app/src/main/assets/www/logic.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const base = () => {
  const D = K.empty();
  D.rec.r1 = { name: 'Наем', cat: 'home', amt: 400, day: 5, active: true, start: '2026-10' };
  D.rec.r2 = { name: 'Ток', cat: 'bills', amt: 100, day: 20, active: true, start: '2026-10' };
  return D;
};
const inc = (D, id, date, amt) => { D.tx[id] = { type: 'in', amt, cat: 'salary', date, ts: new Date(date + 'T10:00').getTime() }; };
const out = (D, id, date, amt, cat, note) => { D.tx[id] = { type: 'out', amt, cat, date, note, ts: new Date(date + 'T10:00').getTime() }; };

test('defaults are posted for past months and for due days only', () => {
  const D = base();
  const made = K.catchUp(D, new Date(2026, 11, 10, 12));
  assert.strictEqual(made.length, 5); // Oct: 2, Nov: 2, Dec: rent only (day 5 <= 10)
  assert.ok(D.posted['r1|2026-12'] && !D.posted['r2|2026-12']);
  assert.strictEqual(K.catchUp(D, new Date(2026, 11, 10, 12)).length, 0, 'no double posting');
});

test('a deleted default stays skipped; a one-month override is used once', () => {
  const D = base();
  K.catchUp(D, new Date(2026, 9, 25));
  delete D.tx[D.posted['r1|2026-10']];
  D.rec.r2.ovr = { '2026-11': 160 };
  D.rec.r1.ovr = { '2026-11': 0 };
  K.catchUp(D, new Date(2026, 10, 25));
  assert.ok(!Object.values(D.tx).some(t => t.rec === 'r1' && t.date.startsWith('2026-10')));
  assert.strictEqual(D.posted['r1|2026-11'], 'skip');
  assert.strictEqual(D.tx[D.posted['r2|2026-11']].amt, 160);
  K.catchUp(D, new Date(2026, 11, 25));
  assert.strictEqual(D.tx[D.posted['r2|2026-12']].amt, 100);
});

test('day 31 falls on the last day of shorter months', () => {
  assert.strictEqual(K.dueDate('2027-02', 31), '2027-02-28');
});

test('missing income is flagged two days after the usual income day', () => {
  const D = base();
  inc(D, 'i1', '2026-10-10', 2000); inc(D, 'i2', '2026-11-10', 2000);
  K.catchUp(D, new Date(2026, 11, 12));
  assert.strictEqual(K.incomeDay(D, '2026-12'), 10);
  assert.ok(K.alerts(D, new Date(2026, 11, 12)).some(a => a.key === 'noinc|2026-12'));
  assert.ok(!K.alerts(D, new Date(2026, 11, 11)).some(a => a.key === 'noinc|2026-12'));
});

test('deficit and end-of-month shortfall', () => {
  const D = base();
  inc(D, 'i', '2026-12-01', 450);
  K.catchUp(D, new Date(2026, 11, 10));
  let A = K.alerts(D, new Date(2026, 11, 10));
  assert.ok(A.some(a => a.key === 'proj|2026-12'), 'rent 400 + coming power 100 > 450');
  out(D, 'x', '2026-12-10', 80, 'food');
  A = K.alerts(D, new Date(2026, 11, 10));
  assert.ok(A.some(a => a.key === 'deficit|2026-12' && a.sev === 'red'));
});

test('changed default amount and unusual one-off expense', () => {
  const D = base();
  for (const m of ['10', '11']) { inc(D, 'i' + m, '2026-' + m + '-10', 2000); out(D, 'f' + m, '2026-' + m + '-12', 100, 'fuel'); }
  K.catchUp(D, new Date(2026, 11, 21));
  D.tx[D.posted['r2|2026-12']].amt = 145;
  out(D, 'big', '2026-12-15', 260, 'fuel', 'гуми');
  inc(D, 'i12', '2026-12-10', 2000);
  const A = K.alerts(D, new Date(2026, 11, 21));
  assert.ok(A.some(a => a.title === 'Ток: различна сума' && a.text.includes('+45%')));
  assert.ok(A.some(a => a.key === 'big|big'));
  assert.ok(A.some(a => a.key === 'big|big'));
});

test('budgets at 80% and over', () => {
  const D = K.empty(); D.budgets.food = 300;
  out(D, 'a', '2026-12-02', 250, 'food');
  assert.ok(K.alerts(D, new Date(2026, 11, 5)).some(a => a.key === 'bud|2026-12|food|80'));
  out(D, 'b', '2026-12-03', 60, 'food');
  assert.ok(K.alerts(D, new Date(2026, 11, 5)).some(a => a.key === 'bud|2026-12|food|over' && a.sev === 'red'));
});

test('notifications: reminders the day before, income check, all in the future', () => {
  const D = base();
  inc(D, 'i1', '2026-10-10', 2000); inc(D, 'i2', '2026-11-10', 2000);
  const now = new Date(2026, 11, 3, 12);
  K.catchUp(D, now);
  const P = K.plan(D, now, K.alerts(D, now));
  assert.ok(P.every(p => p.at > now.getTime()));
  assert.ok(P.some(p => p.title.startsWith('Плаща се днес: Ток') && new Date(p.at).getDate() === 20 && new Date(p.at).getHours() === 9));
  assert.ok(P.some(p => p.title.startsWith('Плаща се днес: Наем') && new Date(p.at).getMonth() === 0 && new Date(p.at).getDate() === 5));
  assert.ok(P.some(p => p.title === 'Няма записан приход' && new Date(p.at).getDate() === 12));
  assert.strictEqual(new Set(P.map(p => p.id)).size, P.length);
});

test('empty data gives no alerts and no errors', () => {
  const D = K.normalize(null);
  assert.deepStrictEqual(K.alerts(D, new Date()), []);
  assert.ok(Array.isArray(K.plan(D, new Date(), [])));
});

test('yearly payment posts only in its month and is set aside monthly', () => {
  const D = K.empty();
  D.rec.v = { name: 'Винетка', cat: 'fuel', amt: 120, day: 10, active: true, start: '2026-10', freq: 'y', month: 3 };
  K.catchUp(D, new Date(2026, 11, 20));
  assert.strictEqual(Object.keys(D.tx).length, 0);
  const y = K.yearly(D, new Date(2026, 11, 20));
  assert.strictEqual(y[0].date, '2027-03-10'); assert.strictEqual(y[0].perMonth, 10);
  const P = K.plan(D, new Date(2027, 1, 20, 12), []);
  assert.ok(P.some(p => p.title === 'След 7 дни: Винетка' && new Date(p.at).getDate() === 3));
  K.catchUp(D, new Date(2027, 2, 10));
  assert.strictEqual(Object.values(D.tx).length, 1);
});

test('free to spend per day', () => {
  const D = base(); D.settings.savingsTarget = 10;
  inc(D, 'i', '2026-12-01', 2000);
  K.catchUp(D, new Date(2026, 11, 21));
  const f = K.freeToSpend(D, new Date(2026, 11, 21));
  // 2000 - 500 posted (rent+power) - 0 upcoming - 200 goal = 1300 over 11 days
  assert.strictEqual(f.free, 1300); assert.strictEqual(f.daysLeft, 11); assert.strictEqual(f.perDay, 118.18);
  assert.strictEqual(K.freeToSpend(K.empty(), new Date()), null);
});

test('virtual wallet: scheduled income and expenses move the balance', () => {
  const D = base();
  D.rec.s = { name: 'Заплата', cat: 'salary', amt: 2000, day: 10, active: true, start: '2026-12', type: 'in', src: 'Екосол' };
  D.settings.wallet = { amt: 300, date: '2026-12-01', ts: new Date(2026, 11, 1, 8).getTime() };
  K.catchUp(D, new Date(2026, 11, 12, 12));
  // Dec: rent 400 (5th), salary +2000 (10th) posted; power 100 on 20th still ahead
  assert.strictEqual(K.walletBalance(D, new Date(2026, 11, 12, 12)), 1900);
  const sal = Object.values(D.tx).find(t => t.rec === 's');
  assert.strictEqual(sal.type, 'in'); assert.strictEqual(sal.src, 'Екосол');
  const F = K.forecast(D, new Date(2026, 11, 12, 12), 40);
  assert.deepStrictEqual(F.events.map(e => e.name + e.bal), ['Ток1800', 'Наем1400', 'Заплата3400', 'Ток3300']);
  assert.ok(!K.upcoming(D, new Date(2026, 11, 12)).some(u => u.rid === 's'), 'income is not an upcoming expense');
  const P = K.plan(D, new Date(2026, 11, 12, 12), []);
  assert.ok(P.some(p => p.title.startsWith('Влиза днес: Заплата +2000') && p.text.includes('3400')));
});

test('wallet going below zero is flagged ahead of time', () => {
  const D = base();
  D.settings.wallet = { amt: 450, date: '2026-12-01', ts: 0 };
  K.catchUp(D, new Date(2026, 11, 6));
  const A = K.alerts(D, new Date(2026, 11, 6));
  assert.ok(A.some(a => a.key === 'wfut|2026-12-20' && a.sev === 'red'));
});

test('food and pocket money: monthly limit split into 4 weeks', () => {
  const D = K.empty(); D.budgets.food = 400; D.budgets.pocket = 120;
  out(D, 'a', '2026-12-08', 70, 'food'); out(D, 'b', '2026-12-10', 45, 'food'); out(D, 'c', '2026-12-03', 90, 'food');
  const w = K.weekBudget(D, new Date(2026, 11, 12), 'food');
  assert.strictEqual(w.limit, 100); assert.strictEqual(w.spent, 115); assert.strictEqual(w.label, '8–14.12');
  assert.ok(K.alerts(D, new Date(2026, 11, 12)).some(a => a.key === 'wk|2026-12w2|food|over' && a.sev === 'red'));
  assert.strictEqual(K.period(new Date(2026, 11, 30)).from, '2026-12-22');
  assert.strictEqual(K.weekBudget(D, new Date(2026, 11, 12), 'pocket').left, 30);
});

test('new scheduled movements wait for confirmation; weekly report and Sunday 20:00 notification', () => {
  const D = base(); D.rec.r1.start = D.rec.r2.start = '2026-12'; D.settings.wallet = { amt: 1000, date: '2026-12-01', ts: 0 };
  K.catchUp(D, new Date(2026, 11, 6));
  const rent = D.tx[D.posted['r1|2026-12']];
  assert.strictEqual(rent.pending, true);
  out(D, 'f', '2026-12-09', 60, 'food');
  const R = K.weekReport(D, '2026-12-13');
  assert.strictEqual(R.exp, 60); assert.strictEqual(R.walletStart, 600); assert.strictEqual(R.walletEnd, 540); assert.strictEqual(R.pending, 1);
  const P = K.plan(D, new Date(2026, 11, 9, 12), []);
  assert.ok(P.some(p => p.title === 'Седмичният отчет е готов' && new Date(p.at).getDay() === 0 && new Date(p.at).getHours() === 20));
  assert.ok(P.some(p => p.title.includes('чака потвърждение')));
});

test('banker gives concrete, data-based nudges', () => {
  const D = base(); D.budgets.food = 400; D.goals.g = { name: 'Резерв', target: 3000, saved: 0 };
  inc(D, 'i', '2026-12-01', 2000);
  K.catchUp(D, new Date(2026, 11, 9));
  const B = K.banker(D, new Date(2026, 11, 9));
  assert.ok(B.some(b => b.text.startsWith('Храна: остават 100')));
  assert.ok(B.some(b => b.action && b.action.goal === 'g' && b.action.amt > 0));
});

console.log(n + ' checks passed');
