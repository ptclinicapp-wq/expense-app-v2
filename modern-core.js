(function (root, factory) {
  const core = typeof module === 'object' && module.exports ? require('./finance-core.js') : root.FinanceCore;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KrapaoCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (F) {
  'use strict';
  const cents = F.toCents, baht = F.fromCents;
  const chronological = rows => rows.map((tx, order) => ({tx, order})).sort((a, b) => new Date(a.tx.datetime) - new Date(b.tx.datetime) || a.order - b.order).map(x => x.tx);
  const monthFormat = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Bangkok', year:'numeric', month:'2-digit'});
  function monthOf(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const parts = monthFormat.formatToParts(date);
    return parts.find(part => part.type === 'year').value + '-' + parts.find(part => part.type === 'month').value;
  }
  const expenseCategory = tx => tx.category || 'อื่น ๆ';
  function expenseMinor(tx, person, basis) {
    const amounts = basis === 'paid' ? F.expensePaid(tx) : F.expenseShares(tx);
    return person === 'all' ? cents(amounts.Pao) + cents(amounts.Tim) : cents(amounts[person]);
  }

  // Spending from a project releases previously reserved money. The expense
  // remains one transaction; reservations and their release are derived.
  function reservations(data) {
    const balances = {}, funding = {}, changes = {};
    for (const pocket of data.pockets || []) balances[pocket.id] = cents(pocket.openingBalance || 0);
    for (const tx of chronological(data.transactions || [])) {
      const delta = {Pao:0, Tim:0};
      if (tx.type === 'saving') {
        const sign = tx.direction === 'out' ? -1 : 1;
        for (const allocation of F.savingAllocations(tx)) {
          if (!allocation.pocketId) continue;
          const amount = sign * cents(allocation.amount);
          balances[allocation.pocketId] = (balances[allocation.pocketId] || 0) + amount;
          delta[allocation.user] += amount;
        }
      } else if (tx.type === 'expense' && tx.useProjectFunds && tx.projectId) {
        funding[tx.id] = [];
        const shares = F.expenseShares(tx);
        for (const user of F.USERS) {
          let remaining = cents(shares[user]);
          for (const pocket of (data.pockets || []).filter(p => p.projectId === tx.projectId && p.owner === user)) {
            const taken = Math.min(remaining, Math.max(0, balances[pocket.id] || 0));
            if (!taken) continue;
            balances[pocket.id] -= taken; remaining -= taken; delta[user] -= taken;
            funding[tx.id].push({pocketId:pocket.id, user, amount:baht(taken)});
          }
        }
      }
      changes[tx.id] = {Pao:baht(delta.Pao), Tim:baht(delta.Tim)};
    }
    return {balances:Object.fromEntries(Object.entries(balances).map(([k,v]) => [k,baht(v)])), funding, changes};
  }

  function summary(data, month, person = 'all', basis = 'shares') {
    const r = reservations(data), result = {income:0, expense:0, saving:0, investment:0, available:0, categories:{}, people:{Pao:0,Tim:0}};
    const users = person === 'all' ? F.USERS : [person];
    const sum = pair => users.reduce((n,u) => n + cents(pair[u]), 0);
    for (const tx of data.transactions || []) {
      if (monthOf(tx.datetime) !== month) continue;
      if (tx.type === 'income') result.income += sum(F.incomeShares(tx));
      if (tx.type === 'expense') {
        const amount = expenseMinor(tx,person,basis), category = expenseCategory(tx);
        result.expense += amount;
        result.categories[category] = (result.categories[category] || 0) + amount;
        for (const u of F.USERS) result.people[u] += expenseMinor(tx,u,basis);
      }
      result.saving += sum(r.changes[tx.id] || {Pao:0,Tim:0});
    }
    // Available money always follows economic responsibility, independent of
    // the optional "who paid" chart perspective.
    let economicExpense = 0;
    for (const tx of data.transactions || []) if (tx.type === 'expense' && monthOf(tx.datetime) === month) economicExpense += sum(F.expenseShares(tx));
    result.available = result.income - economicExpense - result.saving;
    for (const k of ['income','expense','saving','investment','available']) result[k] = baht(result[k]);
    result.categories = Object.fromEntries(Object.entries(result.categories).map(([k,v]) => [k,baht(v)]));
    result.people = Object.fromEntries(Object.entries(result.people).map(([k,v]) => [k,baht(v)]));
    return result;
  }

  // Apply opposite expenses and actual repayments FIFO. Keep both kinds of
  // application so "paid", "offset" and "still owed" reconcile per expense.
  function debtLedger(transactions) {
    const obligations = [], applications = [];
    for (const tx of chronological(transactions || [])) {
      const delta = cents(F.debtDeltaPao(tx));
      if (!delta) continue;
      const entry = {transactionId:tx.id, direction:Math.sign(delta), amount:Math.abs(delta), remaining:Math.abs(delta), paid:0, offset:0, type:tx.type};
      for (const prior of obligations) {
        if (prior.direction === entry.direction || !prior.remaining || !entry.remaining) continue;
        const applied = Math.min(prior.remaining, entry.remaining);
        prior.remaining -= applied; entry.remaining -= applied;
        const payment = entry.type === 'settlement' || prior.type === 'settlement';
        if (payment) { prior.paid += applied; entry.paid += applied; }
        else { prior.offset += applied; entry.offset += applied; }
        applications.push({sourceId:entry.transactionId, targetId:prior.transactionId, type:payment ? 'payment' : 'offset', amountMinor:applied});
      }
      obligations.push(entry);
    }
    return {net:baht(obligations.reduce((s,o) => s + o.direction * o.remaining, 0)),
      obligations:obligations.map(o => ({...o, amount:baht(o.amount), remaining:baht(o.remaining), paid:baht(o.paid), offset:baht(o.offset)})), applications};
  }

  function normalizeWidgets(input) {
    const defaults = [
      {id:'available',type:'available',span:2,visible:true},
      {id:'income',type:'income',span:1,visible:true},
      {id:'debt',type:'debt',span:1,visible:true},
      {id:'categories',type:'categories',span:2,visible:true},
      {id:'goals',type:'goals',span:2,visible:true},
      {id:'recent',type:'recent',span:2,visible:true}
    ];
    const supported = new Set([...defaults.map(x=>x.type),'trend']);
    const seen = new Set();
    const rows = Array.isArray(input) ? input : defaults;
    return rows.filter(x => x && typeof x.id === 'string' && !seen.has(x.id) && supported.has(x.type) && seen.add(x.id)).map(x => ({id:x.id,type:x.type,span:x.span === 1 ? 1 : 2,visible:x.visible !== false}));
  }

  function validateReferences(data) {
    const projects = new Set((data.projects || []).map(p=>p.id)), pockets = new Set((data.pockets || []).map(p=>p.id));
    for (const tx of data.transactions || []) {
      if (!Number.isSafeInteger(cents(tx.amount)) || cents(tx.amount) <= 0) throw new Error('จำนวนเงินในไฟล์ไม่ถูกต้อง');
      if (tx.projectId && !projects.has(tx.projectId)) throw new Error('ไฟล์อ้างถึงกระเป๋าเฉพาะกิจที่ไม่มีอยู่');
      if (tx.type === 'saving') for (const a of F.savingAllocations(tx)) if (a.pocketId && !pockets.has(a.pocketId)) throw new Error('ไฟล์อ้างถึงกระเป๋าเงินเก็บที่ไม่มีอยู่');
    }
    return data;
  }
  return {chronological, monthOf, expenseCategory, expenseMinor, reservations, summary, debtLedger, normalizeWidgets, validateReferences};
});
