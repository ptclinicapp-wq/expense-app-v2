const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../modern-core.js'),F=require('../finance-core.js');
const at=(day,month='2026-12')=>`${month}-${String(day).padStart(2,'0')}T12:00:00+07:00`;
const exp=(id,amount,paidPao,sharePao,day,extra={})=>F.normalizeTransaction({id,type:'expense',amount,paid:{Pao:paidPao,Tim:amount-paidPao},shares:{Pao:sharePao,Tim:amount-sharePao},category:'อาหาร',datetime:at(day),...extra});
test('Bangkok month boundary follows the accounting timezone',()=>assert.equal(C.monthOf('2026-11-30T18:01:00Z'),'2026-12'));
test('reservation funding and expense do not double count the same money',()=>{
  const s={pockets:[{id:'p',owner:'Pao',projectId:'trip',openingBalance:0}],transactions:[{id:'i',type:'income',amount:10000,owner:'Pao',datetime:at(1)},{id:'s',type:'saving',amount:5000,direction:'in',allocations:[{user:'Pao',amount:5000,pocketId:'p'}],datetime:at(2)},exp('e',2000,2000,2000,3,{projectId:'trip',useProjectFunds:true})]};
  assert.equal(C.reservations(s).balances.p,3000);const t=C.summary(s,'2026-12');assert.equal(t.expense,2000);assert.equal(t.saving,3000);assert.equal(t.available,5000);
});
test('spending previous-month reserves does not reduce the new-month budget twice',()=>{
  const s={pockets:[{id:'p',owner:'Pao',projectId:'trip',openingBalance:0}],transactions:[{id:'s',type:'saving',amount:5000,direction:'in',allocations:[{user:'Pao',amount:5000,pocketId:'p'}],datetime:at(2,'2026-11')},exp('e',2000,2000,2000,3,{projectId:'trip',useProjectFunds:true})]};
  const t=C.summary(s,'2026-12');assert.equal(t.expense,2000);assert.equal(t.saving,-2000);assert.equal(t.available,0);
});
test('each owner uses only their own project reserves and cannot overdraw them',()=>{
  const s={pockets:[{id:'p',owner:'Pao',projectId:'trip',openingBalance:200}],transactions:[exp('e',600,600,300,3,{projectId:'trip',useProjectFunds:true})]};
  const r=C.reservations(s);assert.equal(r.balances.p,0);assert.deepEqual(r.funding.e,[{pocketId:'p',user:'Pao',amount:200}]);assert.equal(C.summary(s,'2026-12').available,-400);
});
test('opposite shared expenses and partial repayment reconcile per original bill',()=>{
  const tx=[exp('a',600,600,300,1),exp('b',160,0,80,2),{id:'s',type:'settlement',amount:100,from:'Tim',to:'Pao',datetime:at(3)}];
  const l=C.debtLedger(tx);assert.equal(l.net,120);const a=l.obligations.find(o=>o.transactionId==='a');assert.equal(a.offset,80);assert.equal(a.paid,100);assert.equal(a.remaining,120);assert.equal(a.amount,a.offset+a.paid+a.remaining);assert.equal(l.net,F.debtFor(tx));
});
test('all outstanding debt survives month changes',()=>{
  const tx=[exp('old',600,600,300,1,{datetime:at(1,'2026-11')})];assert.equal(C.debtLedger(tx).net,300);
});
test('paid perspective changes charts, not available personal money',()=>{
  const s={pockets:[],transactions:[exp('a',600,600,300,1)]};assert.equal(C.summary(s,'2026-12','Pao','paid').expense,600);assert.equal(C.summary(s,'2026-12','Pao','paid').available,-300);
});
test('widget restore ignores unknown or duplicate types but retains visibility and sizing',()=>{
  assert.deepEqual(C.normalizeWidgets([{id:'a',type:'income',span:1,visible:false},{id:'a',type:'debt'},{id:'b',type:'unsafe'}]),[{id:'a',type:'income',span:1,visible:false}]);
});
test('new backups reject dangling project or reserve references',()=>assert.throws(()=>C.validateReferences({projects:[],pockets:[],transactions:[exp('e',10,10,10,1,{projectId:'missing'})]})));
