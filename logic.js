/* Касичка — pure logic: no DOM, tested by tests/logic.test.js */
(function (root) {
  'use strict';

  const OUT = [
    ['food', 'Храна', '#1240e0', 'need'], ['bills', 'Комунални услуги', '#c4301c', 'need'],
    ['home', 'Жилище и наем', '#6b3fd4', 'need'], ['fuel', 'Транспорт и гориво', '#0f8a8a', 'need'],
    ['workfuel', 'Служебно гориво', '#334155', 'need'], ['net', 'Интернет услуги', '#0e7490', 'need'],
    ['phone', 'Телефон', '#2a6bd8', 'need'], ['health', 'Здраве', '#0a7a45', 'need'],
    ['loan', 'Кредити и лизинг', '#5a6275', 'need'], ['insur', 'Застраховки', '#3d5a80', 'need'],
    ['kids', 'Деца', '#e0610f', 'need'], ['pocket', 'Джобни', '#d9468b', 'want'],
    ['subs', 'Абонаменти', '#8a3ffc', 'want'], ['clothes', 'Дрехи', '#b02a7a', 'want'],
    ['eat', 'Заведения', '#8a4b12', 'want'], ['fun', 'Развлечения', '#c48a00', 'want'],
    ['other', 'Други', '#3a4256', 'want']
  ];
  const IN = [['salary', 'Заплата', '#0a7a45'], ['bonus', 'Комисиона и бонус', '#0f8a8a'], ['extra', 'Друг доход', '#1240e0']];
  const SAVE = ['save', 'Спестявания', '#1240e0'];
  const CAT = {};
  OUT.concat(IN, [SAVE]).forEach(c => { CAT[c[0]] = { name: c[1], col: c[2], kind: c[3] || 'in' }; });

  const pad = n => String(n).padStart(2, '0');
  const ymOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1);
  const dateStr = d => ymOf(d) + '-' + pad(d.getDate());
  const dim = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return ymOf(d); };
  const dueDate = (ym, day) => ym + '-' + pad(Math.min(day, dim(ym)));
  const r2 = v => Math.round(v * 100) / 100;
  const at = (ds, hour) => { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d, hour, 0, 0).getTime(); };

  function empty() {
    return { v: 1, tx: {}, rec: {}, budgets: {}, goals: {}, posted: {}, seen: {}, notified: {}, seenWeek: {},
      settings: { incomeDay: null, expectedIncome: null, savingsTarget: 20, notifyHour: 9, idleDays: 7 } };
  }
  function normalize(d) {
    const e = empty();
    if (!d || typeof d !== 'object') return e;
    for (const k of Object.keys(e)) if (d[k] && typeof d[k] === 'object') e[k] = d[k];
    e.settings = Object.assign(empty().settings, d.settings || {});
    return e;
  }

  /* Post every default (recurring) expense whose day has come and that is not posted yet. Returns new tx ids. */
  function catchUp(D, now) {
    const cur = ymOf(now), today = now.getDate(), made = [];
    for (const [rid, r] of Object.entries(D.rec)) {
      if (!r.active) continue;
      let ym = r.start || cur, guard = 0;
      while (ym <= cur && guard++ < 36) {
        if (r.freq === 'y' && +ym.slice(5) !== +r.month) { ym = addMonths(ym, 1); continue; }
        const key = rid + '|' + ym;
        const day = Math.min(r.day, dim(ym));
        if (!D.posted[key] && (ym < cur || day <= today)) {
          const ovr = r.ovr && r.ovr[ym];
          if (ovr === 0) { D.posted[key] = 'skip'; }
          else {
            const id = 'a' + rid + ym.replace('-', '');
            D.tx[id] = { type: r.type === 'in' ? 'in' : 'out', amt: r2(ovr != null ? ovr : r.amt), cat: r.cat, date: dueDate(ym, r.day),
              note: r.name, rec: rid, auto: true, pending: true, ts: now.getTime() };
            if (r.type === 'in') D.tx[id].src = r.src || r.name;
            D.posted[key] = id; made.push(id);
          }
          if (r.ovr) delete r.ovr[ym];
        }
        ym = addMonths(ym, 1);
      }
    }
    return made;
  }

  function totals(D, ym) {
    let inc = 0, exp = 0, sav = 0, n = 0; const by = {};
    for (const t of Object.values(D.tx)) {
      if (!t.date || t.date.slice(0, 7) !== ym) continue;
      n++;
      if (t.type === 'in') inc += t.amt;
      else if (t.cat === 'save') sav += t.amt;
      else { exp += t.amt; by[t.cat] = (by[t.cat] || 0) + t.amt; }
    }
    return { inc: r2(inc), exp: r2(exp), sav: r2(sav), by, n };
  }

  /* Averages over up to 3 previous months that have any records. */
  function history(D, ym) {
    const months = [];
    for (let i = 1; i <= 6 && months.length < 3; i++) {
      const m = addMonths(ym, -i), t = totals(D, m);
      if (t.n) months.push(t);
    }
    const avg = { inc: 0, exp: 0, by: {}, months: months.length };
    if (!months.length) return avg;
    for (const t of months) {
      avg.inc += t.inc / months.length; avg.exp += t.exp / months.length;
      for (const [k, v] of Object.entries(t.by)) avg.by[k] = (avg.by[k] || 0) + v / months.length;
    }
    return avg;
  }

  function incomeDay(D, ym) {
    if (D.settings.incomeDay) return +D.settings.incomeDay;
    const days = [];
    for (let i = 1; i <= 6 && days.length < 3; i++) {
      const m = addMonths(ym, -i);
      const ins = Object.values(D.tx).filter(t => t.type === 'in' && t.date && t.date.slice(0, 7) === m).map(t => +t.date.slice(8));
      if (ins.length) days.push(Math.min(...ins));
    }
    if (days.length < 2) return null;
    days.sort((a, b) => a - b);
    return days[Math.floor(days.length / 2)];
  }

  function expectedIncome(D, ym) {
    if (D.settings.expectedIncome) return +D.settings.expectedIncome;
    const h = history(D, ym);
    return h.months >= 2 && h.inc > 0 ? r2(h.inc) : null;
  }

  /* Defaults still to be paid this month (not posted yet). */
  function upcoming(D, now) {
    const ym = ymOf(now), out = [];
    for (const [rid, r] of Object.entries(D.rec)) {
      if (!r.active || r.type === 'in' || (r.start && r.start > ym) || D.posted[rid + '|' + ym]) continue;
      if (r.freq === 'y' && +ym.slice(5) !== +r.month) continue;
      const ovr = r.ovr && r.ovr[ym];
      if (ovr === 0) continue;
      out.push({ rid, name: r.name, cat: r.cat, amt: ovr != null ? ovr : r.amt, date: dueDate(ym, r.day), changed: ovr != null });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  const fmt = v => {
    try { return new Intl.NumberFormat('bg-BG', { style: 'currency', currency: 'EUR' }).format(v || 0); }
    catch (e) { return (v || 0).toFixed(2) + ' €'; }
  };
  const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];
  const monthShort = i => MONTHS[i - 1];
  const monthName = ym => MONTHS[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);

  /* Irregularities for the current month. sev: red (act now), amber (look at it), blue (reminder). */
  function alerts(D, now, env) {
    env = env || {};
    const ym = ymOf(now), day = now.getDate(), T = totals(D, ym), H = history(D, ym), A = [];
    const iDay = incomeDay(D, ym), eInc = expectedIncome(D, ym);
    const up = upcoming(D, now), upSum = r2(up.reduce((s, u) => s + u.amt, 0));

    if (iDay && T.inc === 0 && day >= Math.min(iDay + 2, dim(ym)))
      A.push({ key: 'noinc|' + ym, sev: 'red', title: 'Липсва приход за ' + monthName(ym),
        text: 'Обичайно приходът влиза около ' + iDay + '-о число, а за този месец още няма записан. Ако е постъпил, въведи го; ако не е — провери защо.' });

    if (T.inc > 0 && T.exp + T.sav > T.inc)
      A.push({ key: 'deficit|' + ym, sev: 'red', title: 'Разходите надвишават приходите',
        text: 'Похарчени и заделени ' + fmt(T.exp + T.sav) + ' при приходи ' + fmt(T.inc) + ' — недостиг ' + fmt(T.exp + T.sav - T.inc) + '.' });
    else {
      const base = T.inc > 0 ? T.inc : eInc;
      if (base && upSum > 0 && T.exp + T.sav + upSum > base)
        A.push({ key: 'proj|' + ym, sev: 'amber', title: 'До края на месеца няма да стигнат',
          text: 'Предстоят обичайни плащания за ' + fmt(upSum) + '. При ' + (T.inc > 0 ? 'приходи ' : 'очаквани приходи ') + fmt(base) +
            ' ще липсват около ' + fmt(T.exp + T.sav + upSum - base) + '.' });
    }

    for (const k of WEEKLY) {
      const lim = +D.budgets[k]; if (!lim) continue;
      const w = weekBudget(D, now, k), n = (CAT[k] || {}).name || k;
      if (w.spent > w.limit) A.push({ key: 'wk|' + w.key + '|' + k + '|over', sev: 'red', title: n + ': седмичният бюджет е надвишен',
        text: 'Седмица ' + w.label + ': ' + fmt(w.spent) + ' при бюджет ' + fmt(w.limit) + ' (+' + fmt(w.spent - w.limit) + ').' });
      else if (w.spent >= w.limit * 0.8) A.push({ key: 'wk|' + w.key + '|' + k + '|80', sev: 'blue', title: n + ': остават ' + fmt(w.limit - w.spent) + ' за седмицата',
        text: 'Седмица ' + w.label + ', бюджет ' + fmt(w.limit) + '.' });
    }
    for (const [k, b] of Object.entries(D.budgets)) {
      const v = T.by[k] || 0, lim = +b;
      if (!lim || v < lim * 0.8) continue;
      const n = (CAT[k] || {}).name || k;
      if (v > lim) A.push({ key: 'bud|' + ym + '|' + k + '|over', sev: 'red', title: n + ': лимитът е надвишен',
        text: 'Похарчени ' + fmt(v) + ' при лимит ' + fmt(lim) + ' (+' + fmt(v - lim) + ').' });
      else A.push({ key: 'bud|' + ym + '|' + k + '|80', sev: 'blue', title: n + ': над 80% от лимита',
        text: 'Остават ' + fmt(lim - v) + ' от ' + fmt(lim) + ' за месеца.' });
    }

    for (const [id, t] of Object.entries(D.tx)) {
      if (!t.date || t.date.slice(0, 7) !== ym || t.type !== 'out' || t.cat === 'save') continue;
      if (t.auto && t.rec && D.rec[t.rec]) {
        const base = D.rec[t.rec].amt, dif = t.amt - base;
        if (base > 0 && Math.abs(dif) / base > 0.10)
          A.push({ key: 'dev|' + id + '|' + t.amt, sev: dif > 0 ? 'amber' : 'blue', title: t.note + ': различна сума',
            text: fmt(t.amt) + ' вместо обичайните ' + fmt(base) + ' (' + (dif > 0 ? '+' : '') + Math.round(dif / base * 100) + '%).' });
        continue;
      }
      const avg = H.by[t.cat];
      const big = (H.months >= 2 && avg > 0 && t.amt > 2 * avg && t.amt >= 50) ||
                  (eInc && t.amt >= 0.25 * eInc);
      if (big) A.push({ key: 'big|' + id, sev: 'amber', title: 'Необичаен разход',
        text: fmt(t.amt) + ' за ' + ((CAT[t.cat] || {}).name || t.cat) + (t.note ? ' („' + t.note + '“)' : '') +
          (avg > 0 ? ' — обичайно за цял месец там харчиш около ' + fmt(avg) + '.' : ' — над една четвърт от месечния приход.') });
    }

    const bigCats = new Set(A.filter(a => a.key.startsWith('big|')).map(a => D.tx[a.key.slice(4)].cat));
    if (H.months >= 2) for (const [k, v] of Object.entries(T.by)) {
      const avg = H.by[k] || 0;
      if (bigCats.has(k)) continue;
      if (avg > 0 && v > avg * 1.3 && v - avg >= 50)
        A.push({ key: 'trend|' + ym + '|' + k, sev: 'amber',
          title: ((CAT[k] || {}).name || k) + ': ' + Math.round((v / avg - 1) * 100) + '% над обичайното',
          text: fmt(v) + ' този месец при средно ' + fmt(avg) + ' за последните ' + H.months + ' месеца.' });
    }

    if (day >= 25 && T.inc > 0) {
      const rate = (T.inc - T.exp) / T.inc * 100, tgt = +D.settings.savingsTarget || 20;
      if (rate < tgt) A.push({ key: 'rate|' + ym, sev: 'amber', title: 'Спестяваш под целта',
        text: 'Остават ' + Math.max(0, Math.round(rate)) + '% от приходите при цел ' + tgt + '%. Липсват около ' + fmt(T.inc * tgt / 100 - (T.inc - T.exp)) + '.' });
    }

    const manual = Object.values(D.tx).filter(t => !t.auto).map(t => t.ts || 0);
    const last = manual.length ? Math.max(...manual) : 0;
    const idle = +D.settings.idleDays || 7;
    if (last && now.getTime() - last > idle * 864e5)
      A.push({ key: 'idle|' + dateStr(now), sev: 'blue', title: 'Няколко дни без записи',
        text: 'Последният ти запис е отпреди ' + Math.floor((now.getTime() - last) / 864e5) + ' дни. Имаше ли разходи извън обичайните?' });

    if (env.notifyOff) A.push({ key: 'notif', sev: 'blue', title: 'Известията са изключени', action: 'notify',
      text: 'Без тях няма да получаваш напомняния за плащания и липсващ приход.' });

    const F = forecast(D, now, 45);
    if (F.hasWallet && F.balance < 0)
      A.push({ key: 'wneg|' + dateStr(now), sev: 'red', title: 'Портфейлът е на минус', text: 'Наличност ' + fmt(F.balance) + '. Провери записите или въведи приход.' });
    else if (F.firstNegative)
      A.push({ key: 'wfut|' + F.firstNegative.date, sev: 'red', title: 'Портфейлът ще падне под нула',
        text: 'На ' + F.firstNegative.date.split('-').reverse().join('.') + ' след „' + F.firstNegative.name + '“ наличността ще е ' + fmt(F.firstNegative.bal) + '.' });

    const order = { red: 0, amber: 1, blue: 2 };
    return A.sort((a, b) => order[a.sev] - order[b.sev]);
  }

  /* Notifications to plan on the phone: [{id, at, title, text}]. Rebuilt after every change. */
  function plan(D, now, al) {
    const P = [], hour = +D.settings.notifyHour || 9, nowMs = now.getTime(), ym = ymOf(now);
    const push = (atMs, title, text) => { if (atMs > nowMs) P.push({ id: 0, at: atMs, title, text }); };

    /* Day of every scheduled movement, with the wallet balance after it. */
    const F = forecast(D, now, 62);
    for (const e of F.events) {
      const bal = F.hasWallet ? ' Портфейл след това: ' + fmt(e.bal) + '.' : '';
      if (e.type === 'in') push(at(e.date, hour), 'Влиза днес: ' + e.name + ' +' + fmt(e.amt), 'Записано автоматично по графика.' + bal);
      else push(at(e.date, hour), 'Плаща се днес: ' + e.name + ' −' + fmt(e.amt), 'Записано автоматично по графика. Ако сумата е различна, поправи я в Касичка.' + bal);
      if (e.yearly) { const [y, mo, d] = e.date.split('-').map(Number); push(at(dateStr(new Date(y, mo - 1, d - 7)), hour), 'След 7 дни: ' + e.name, fmt(e.amt) + ' — годишно плащане. Провери дали имаш заделени пари.'); }
    }
    if (F.firstNegative) push(at(F.firstNegative.date, hour) - 2 * 864e5 > nowMs ? at(F.firstNegative.date, hour) - 2 * 864e5 : at(F.firstNegative.date, hour),
      'Портфейлът отива под нула', 'На ' + F.firstNegative.date.split('-').reverse().join('.') + ' след „' + F.firstNegative.name + '“ ще бъде ' + fmt(F.firstNegative.bal) + '.');
    const pend = Object.values(D.tx).filter(t => t.pending).length;
    if (pend) { const t = new Date(now); t.setHours(hour + 9 > 21 ? 21 : hour + 9, 0, 0, 0); if (t.getTime() <= nowMs) t.setDate(t.getDate() + 1);
      push(t.getTime(), pend + (pend === 1 ? ' плащане чака' : ' плащания чакат') + ' потвърждение', 'Отвори Касичка и потвърди дали са минали и с каква сума.'); }
    /* Weekly report on the next two Sundays at 20:00. */
    for (let w = 0, d = new Date(now); w < 2; d.setDate(d.getDate() + 1)) {
      if (d.getDay() !== 0) continue;
      const ds = dateStr(d), past = F.events.filter(e => e.date <= ds), b = F.hasWallet ? (past.length ? past[past.length - 1].bal : F.balance) : null;
      push(at(ds, 20), 'Седмичният отчет е готов', (b != null ? 'Виртуален портфейл: ' + fmt(b) + '. ' : '') + 'Отвори Касичка, сравни с реалните пари и потвърди плащанията.');
      w++;
    }
    for (const m of [ym, addMonths(ym, 1)]) {
      const iDay = incomeDay(D, m);
      if (iDay && totals(D, m).inc === 0) {
        const chk = dueDate(m, Math.min(iDay + 2, dim(m)));
        push(at(chk, hour), 'Няма записан приход', 'Обичайно приходът влиза около ' + iDay + '-о число. Въведи го или провери защо закъснява.');
      }
      push(at(dueDate(m, dim(m)), 19), 'Краят на ' + monthName(m), 'Провери дали всички изключения от обичайните разходи са записани.');
    }

    const important = (al || []).filter(a => a.sev !== 'blue');
    if (important.length) {
      const t = new Date(now); t.setHours(hour, 0, 0, 0); if (t.getTime() <= nowMs) t.setDate(t.getDate() + 1);
      push(t.getTime(), important.length === 1 ? important[0].title : important.length + ' сигнала в Касичка',
        important.slice(0, 3).map(a => a.title).join(' · '));
    }

    const manual = Object.values(D.tx).filter(t => !t.auto).map(t => t.ts || 0);
    if (manual.length) {
      const idle = +D.settings.idleDays || 7, d = new Date(Math.max(...manual) + idle * 864e5);
      d.setHours(hour, 0, 0, 0);
      push(d.getTime(), idle + ' дни без записи', 'Имаше ли разходи извън обичайните? Отвори Касичка и ги добави.');
    }

    P.sort((a, b) => a.at - b.at);
    return P.slice(0, 40).map((p, i) => Object.assign(p, { id: 1000 + i }));
  }

  /* Yearly payments (vignette, insurance, taxes): next due date and how much to set aside each month. */
  function yearly(D, now) {
    const ym = ymOf(now), out = [];
    for (const [rid, r] of Object.entries(D.rec)) {
      if (!r.active || r.freq !== 'y' || r.type === 'in') continue;
      let m = ym.slice(0, 5) + pad(r.month);
      if (m < ym || (D.posted[rid + '|' + m] && m === ym)) m = (+ym.slice(0, 4) + 1) + '-' + pad(r.month);
      const months = (+m.slice(0, 4) - now.getFullYear()) * 12 + (+m.slice(5) - 1 - now.getMonth());
      out.push({ rid, name: r.name, cat: r.cat, amt: r.amt, date: dueDate(m, r.day), months, perMonth: r2(r.amt / 12) });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  /* Money free until month end after expenses, coming defaults, the savings goal and the yearly reserve. */
  function freeToSpend(D, now) {
    const ym = ymOf(now), T = totals(D, ym), base = T.inc > 0 ? T.inc : expectedIncome(D, ym);
    if (!base) return null;
    const up = upcoming(D, now).reduce((s, u) => s + u.amt, 0);
    const goal = Math.max(0, base * (+D.settings.savingsTarget || 0) / 100 - T.sav);
    const reserve = yearly(D, now).reduce((s, y) => s + y.perMonth, 0);
    const free = r2(base - T.exp - T.sav - up - goal - reserve);
    const daysLeft = dim(ym) - now.getDate() + 1;
    return { free, perDay: r2(Math.max(0, free) / daysLeft), daysLeft, base, estimated: T.inc === 0, goal: r2(goal), reserve: r2(reserve), upcoming: r2(up) };
  }

  /* Totals for the last n months, oldest first. */
  function months(D, now, n) {
    const ym = ymOf(now), out = [];
    for (let i = n - 1; i >= 0; i--) { const m = addMonths(ym, -i); out.push(Object.assign({ ym: m }, totals(D, m))); }
    return out;
  }

  /* Food and pocket money: the monthly limit split into 4 periods (1–7, 8–14, 15–21, 22–end). */
  const WEEKLY = ['food', 'pocket'];
  function period(now) {
    const d = now.getDate(), ym = ymOf(now), i = Math.min(3, Math.floor((d - 1) / 7));
    const from = i * 7 + 1, to = i === 3 ? dim(ym) : from + 6;
    return { i, from: ym + '-' + pad(from), to: ym + '-' + pad(to), key: ym + 'w' + (i + 1), label: from + '–' + to + '.' + ym.slice(5), daysLeft: to - d + 1 };
  }
  function weekBudget(D, now, cat) {
    const P = period(now), limit = r2((+D.budgets[cat] || 0) / 4);
    let spent = 0;
    for (const t of Object.values(D.tx)) if (t.type === 'out' && t.cat === cat && t.date >= P.from && t.date <= P.to) spent += t.amt;
    return Object.assign(P, { cat, limit, spent: r2(spent), left: r2(limit - spent) });
  }

  /* Week report, Monday to Sunday, for the week that ends on `sunday` (a date string). */
  function weekReport(D, sunday) {
    const [y, m, d] = sunday.split('-').map(Number), end = new Date(y, m - 1, d), start = new Date(y, m - 1, d - 6);
    const from = dateStr(start), to = sunday, pf = dateStr(new Date(y, m - 1, d - 13)), pt = dateStr(new Date(y, m - 1, d - 7));
    let inc = 0, exp = 0, sav = 0, prev = 0; const by = {}, list = [];
    for (const t of Object.values(D.tx)) {
      if (!t.date) continue;
      if (t.date >= pf && t.date <= pt && t.type === 'out' && t.cat !== 'save') prev += t.amt;
      if (t.date < from || t.date > to) continue;
      if (t.type === 'in') inc += t.amt; else if (t.cat === 'save') sav += t.amt; else { exp += t.amt; by[t.cat] = (by[t.cat] || 0) + t.amt; list.push(t); }
    }
    list.sort((a, b) => b.amt - a.amt);
    const wEnd = walletBalance(D, end), wStart = walletBalance(D, new Date(y, m - 1, d - 7));
    return { from, to, inc: r2(inc), exp: r2(exp), sav: r2(sav), prev: r2(prev), by, top: list.slice(0, 5),
      walletStart: wStart, walletEnd: wEnd, pending: Object.values(D.tx).filter(t => t.pending).length };
  }

  /* The virtual banker: short, data-based nudges toward control and saving. */
  function banker(D, now) {
    const out = [], ym = ymOf(now), T = totals(D, ym), H = history(D, ym), F = freeToSpend(D, now);
    const goals = Object.entries(D.goals || {}), tgt = +D.settings.savingsTarget || 20;
    for (const k of WEEKLY) {
      if (!+D.budgets[k]) continue;
      const w = weekBudget(D, now, k), n = (CAT[k] || {}).name;
      if (w.left > 0) out.push({ tone: 'ok', text: n + ': остават ' + fmt(w.left) + ' за тази седмица (до ' + w.to.slice(8) + '-о) — около ' + fmt(w.left / w.daysLeft) + ' на ден.' });
      else out.push({ tone: 'warn', text: n + ': седмичният бюджет е изчерпан. До ' + w.to.slice(8) + '-о опитай без нови разходи тук.' });
    }
    if (F && F.free > 50 && goals.length) {
      const amt = Math.floor(F.free * 0.25 / 10) * 10;
      if (amt >= 10) out.push({ tone: 'save', text: 'Имаш ' + fmt(F.free) + ' свободни до края на месеца. Задели ' + fmt(amt) + ' към „' + goals[0][1].name + '“ сега — после няма да ти липсват.', action: { goal: goals[0][0], amt } });
    }
    if (!goals.length && (T.inc > 0 || H.inc > 0)) {
      const base = H.exp > 0 ? H.exp : T.exp;
      if (base > 0) out.push({ tone: 'save', text: 'Нямаш резерв. Добрата практика е 3 месеца разходи — за теб около ' + fmt(Math.round(base * 3 / 100) * 100) + '. Създай цел „Резерв“ в План.' });
    }
    if (H.months >= 2) for (const [k, v] of Object.entries(T.by)) {
      const a = H.by[k] || 0;
      if (a > 50 && now.getDate() >= 20 && v < a * 0.85) { out.push({ tone: 'ok', text: 'Браво: ' + (CAT[k] || {}).name + ' е с ' + Math.round((1 - v / a) * 100) + '% под обичайното този месец.' }); break; }
    }
    if (T.inc > 0) {
      const rate = (T.inc - T.exp) / T.inc * 100;
      if (rate >= tgt) out.push({ tone: 'ok', text: 'Спестяваш ' + Math.round(rate) + '% от приходите — над целта от ' + tgt + '%.' });
    }
    const big = Object.values(D.tx).filter(t => t.type === 'out' && !t.auto && t.cat !== 'save' && t.date.slice(0, 7) === ym).sort((a, b) => b.amt - a.amt)[0];
    if (big && (F ? big.amt > F.base * 0.1 : big.amt >= 200)) out.push({ tone: 'tip', text: 'Правило за 24 часа: преди покупка над ' + fmt(Math.round(big.amt / 10) * 10) + ' изчакай един ден. Най-големият ти разход този месец беше „' + (big.note || (CAT[big.cat] || {}).name) + '“.' });
    return out;
  }

  /* Wallet: the amount the user said he has, plus everything recorded after that moment. */
  function walletBalance(D, now) {
    const w = D.settings.wallet;
    if (!w || w.amt == null) return null;
    const today = dateStr(now);
    let b = +w.amt;
    for (const t of Object.values(D.tx)) {
      if (!t.date || t.date > today) continue;
      if (t.date < w.date || (t.date === w.date && (t.ts || 0) <= (w.ts || 0))) continue;
      b += t.type === 'in' ? t.amt : -t.amt;
    }
    return r2(b);
  }

  /* Scheduled movements (income and expenses) after today, within `days`. */
  function events(D, now, days) {
    const out = [], today = dateStr(now), end = dateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
    for (let m = ymOf(now), g = 0; m <= end.slice(0, 7) && g < 14; m = addMonths(m, 1), g++) {
      for (const [rid, r] of Object.entries(D.rec)) {
        if (!r.active || (r.start && r.start > m) || D.posted[rid + '|' + m]) continue;
        if (r.freq === 'y' && +m.slice(5) !== +r.month) continue;
        const ovr = r.ovr && r.ovr[m];
        if (ovr === 0) continue;
        const date = dueDate(m, r.day);
        if (date <= today || date > end) continue;
        out.push({ rid, date, name: r.name, cat: r.cat, type: r.type === 'in' ? 'in' : 'out', amt: r2(ovr != null ? ovr : r.amt), yearly: r.freq === 'y' });
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'in' ? -1 : 1));
  }

  function forecast(D, now, days) {
    const bal = walletBalance(D, now), ev = events(D, now, days || 45);
    let b = bal == null ? 0 : bal, low = b, firstNegative = null;
    for (const e of ev) {
      b = r2(b + (e.type === 'in' ? e.amt : -e.amt)); e.bal = b;
      if (b < low) low = b;
      if (bal != null && b < 0 && !firstNegative) firstNegative = e;
    }
    return { hasWallet: bal != null, balance: bal, events: ev, end: r2(b), low: r2(low), firstNegative };
  }

  root.K = { OUT, IN, SAVE, CAT, pad, ymOf, dateStr, dim, addMonths, dueDate, r2, empty, normalize, catchUp,
    totals, history, incomeDay, expectedIncome, upcoming, alerts, plan, fmt, monthName, monthShort, yearly, walletBalance, WEEKLY, period, weekBudget, weekReport, banker, events, forecast, freeToSpend, months };
  if (typeof module !== 'undefined') module.exports = root.K;
})(typeof window !== 'undefined' ? window : globalThis);
