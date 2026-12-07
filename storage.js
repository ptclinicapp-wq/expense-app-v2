/* IndexedDB snapshot + a synchronous recovery journal for the legacy editor.
   A committed revision is never discarded if the next database write fails. */
(function () {
  'use strict';
  const KEY = 'pao_tim_money_mock_v5', META = KEY + '_revision', DB = 'krapao-rao-local';
  let db, queue = Promise.resolve(), revision = 0, pending = 0;
  let writable = false, journal;
  let writeBlock = 'เบราว์เซอร์นี้ยังไม่รองรับการล็อกข้อมูล กรุณาเปิดด้วย Safari หรือ Chrome เวอร์ชันล่าสุด';

  function claimWriter() {
    if (!navigator.locks) return Promise.resolve();
    return new Promise(resolve => {
      navigator.locks.request(DB + '-writer', {ifAvailable:true}, lock => {
        writable = !!lock;
        if (!lock) writeBlock = 'มีแอปเปิดอยู่ในอีกแท็บหรืออีกหน้าต่าง ให้ปิดหน้านั้นแล้วโหลดหน้านี้ใหม่ก่อนบันทึก';
        resolve();
        // The browser releases this lock when the document closes or reloads.
        if (lock) return new Promise(() => {});
      }).catch(() => resolve());
    });
  }

  function assertWritable() {
    if (!writable) throw new Error(writeBlock);
    if (localStorage.getItem(KEY) !== journal) {
      throw new Error('ข้อมูลในเครื่องเปลี่ยนไป กรุณาเก็บข้อมูลที่กำลังกรอกไว้แล้วโหลดหน้าใหม่ก่อนบันทึก');
    }
  }
  function request(p) { return new Promise((resolve,reject) => { p.onsuccess = () => resolve(p.result); p.onerror = () => reject(p.error); }); }
  async function open() {
    if (!window.indexedDB) throw new Error('IndexedDB unavailable');
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('snapshots');
    db = await request(req);
    db.onversionchange = () => { db.close(); db = undefined; };
    return db;
  }
  function read() { return request(db.transaction('snapshots','readonly').objectStore('snapshots').get('current')); }
  function write(snapshot) { return new Promise((resolve,reject) => {
    const tx = db.transaction('snapshots','readwrite');
    tx.objectStore('snapshots').put(snapshot,'current');
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Database transaction aborted'));
  }); }
  function status(error) { window.dispatchEvent(new CustomEvent('kr-storage-status',{detail:{pending,error:error?.message || null}})); }
  async function initialize() {
    try {
      await claimWriter();
      journal = localStorage.getItem(KEY);
      if (!writable) return {durable:false,writeBlock};
      await open();
      const snapshot = await read(), raw = localStorage.getItem(KEY);
      journal = raw;
      const journalRevision = Number(localStorage.getItem(META) || 0);
      revision = Math.max(snapshot?.revision || 0,journalRevision);
      if (snapshot?.data && (!raw || snapshot.revision > journalRevision)) {
        const recovered = JSON.stringify(snapshot.data);
        localStorage.setItem(KEY,recovered); journal = recovered;
        localStorage.setItem(META,String(snapshot.revision));
      } else if (raw) {
        const data = JSON.parse(raw);
        if (!data || !Array.isArray(data.transactions)) throw new Error('Invalid recovery journal');
        await write({revision,data,updatedAt:new Date().toISOString()});
      }
      return {durable:true};
    } catch (error) { return {durable:false,error}; }
  }
  window.KRStorage = {
    ready:initialize(),
    assertWritable,
    commit(data) {
      assertWritable();
      const raw = JSON.stringify(data), copy = JSON.parse(raw), next = revision + 1;
      localStorage.setItem(KEY,raw);
      journal = raw;
      revision = next;
      try { localStorage.setItem(META,String(next)); } catch (error) { status(error); }
      pending++; status();
      queue = queue.catch(()=>{}).then(async () => { if (!db) await open(); await write({revision:next,data:copy,updatedAt:new Date().toISOString()}); })
        .then(() => { pending--; status(); }, error => { pending--; status(error); throw error; });
      queue.catch(()=>{}); return queue;
    },
    flush() { return queue; },
    async persistDevice() { return navigator.storage?.persist ? navigator.storage.persist() : false; }
  };
})();
