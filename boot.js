(async function () {
  'use strict';
  const load = src => new Promise((resolve,reject) => { const s=document.createElement('script'); s.src=src; s.onload=resolve; s.onerror=reject; document.body.append(s); });
  try {
    const storage = await KRStorage.ready;
    await load('./finance-core.js'); await load('./modern-core.js'); await load('./app.js'); await load('./modern.js');
    if (storage.writeBlock) window.KR?.storageWarning(storage.writeBlock);
    else if (!storage.durable) window.KR?.storageWarning('ยังเชื่อมฐานข้อมูลในเครื่องไม่ได้ ข้อมูลยังบันทึกในสำเนากู้คืน กรุณาสำรอง JSON ไว้ด้วย');
    const localDev=['localhost','127.0.0.1'].includes(location.hostname);
    if ('serviceWorker' in navigator && location.protocol !== 'file:' && (!localDev || new URLSearchParams(location.search).has('offline'))) {
      navigator.serviceWorker.register('./sw.js').then(reg => {
        const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) window.KR?.offerUpdate(reg); };
        offer(); reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',offer));
      }).catch(error=>console.warn('Offline registration:',error.message));
    }
    document.getElementById('krBoot')?.remove();
  } catch (error) {
    console.error(error);
    document.getElementById('krBoot').innerHTML = '<h1>เปิดกระเป๋าเราไม่สำเร็จ</h1><p>ลองรีเฟรชอีกครั้ง ข้อมูลในเครื่องยังไม่ถูกลบ</p><button onclick="location.reload()">ลองใหม่</button>';
  }
})();
