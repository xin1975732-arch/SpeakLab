/* SpeakLab — IndexedDB 持久化层
 * 成绩（reviews）、自评修正（ratingFixes）与审计日志只允许 add（主键已存在会失败），从数据库层面保证历史记录不被覆盖。 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});

  const STORES = {
    vocab: { keyPath: 'id' },
    batches: { keyPath: 'id' },
    reviews: { keyPath: 'id' },
    checkins: { keyPath: 'date' },
    speaking: { keyPath: 'id' },
    expressions: { keyPath: 'id' },
    ratingFixes: { keyPath: 'id' }, // 自评修正记录（只增），原始成绩不动
    meta: { keyPath: 'key' },
    audit: { keyPath: 'seq', autoIncrement: true },
    snapshots: { keyPath: 'seq', autoIncrement: true },
  };
  const VERSION = 3; // v2：新增 expressions（实战表达）；v3：新增 ratingFixes（自评修正）

  function req(r) {
    return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }

  const db = {
    handle: null,
    name: null,

    async open(name) {
      if (!global.indexedDB) throw new Error('当前浏览器不支持 IndexedDB，无法保存数据。请使用最新版 Edge 或 Chrome。');
      db.name = name;
      db.handle = await new Promise((res, rej) => {
        const r = global.indexedDB.open(name, VERSION);
        r.onupgradeneeded = () => {
          const d = r.result;
          for (const s in STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, STORES[s]);
          const rv = r.transaction.objectStore('reviews');
          if (!rv.indexNames.contains('vocabId')) rv.createIndex('vocabId', 'vocabId');
          if (!rv.indexNames.contains('date')) rv.createIndex('date', 'date');
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
        r.onblocked = () => rej(new Error('数据库被其他标签页占用，请关闭其他 SpeakLab 标签页后刷新。'));
      });
      db.handle.onversionchange = () => { db.handle.close(); alertOnce('SpeakLab 在另一个标签页升级了数据库，请刷新本页。'); };
      return db.handle;
    },

    async getAll(store) {
      const t = db.handle.transaction(store, 'readonly');
      return req(t.objectStore(store).getAll());
    },

    async get(store, key) {
      const t = db.handle.transaction(store, 'readonly');
      return req(t.objectStore(store).get(key));
    },

    /**
     * 原子事务。ops: [{store, op:'add'|'put'|'delete', value|key}]
     * 任何一步失败，整个事务回滚。
     */
    async tx(ops) {
      const stores = [...new Set(ops.map((o) => o.store))];
      return new Promise((res, rej) => {
        const t = db.handle.transaction(stores, 'readwrite');
        t.oncomplete = () => res(true);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error || new Error('事务已中止'));
        try {
          for (const o of ops) {
            const s = t.objectStore(o.store);
            if (o.op === 'add') s.add(o.value);
            else if (o.op === 'put') {
              if (o.store === 'reviews' || o.store === 'audit' || o.store === 'ratingFixes') throw new Error('成绩与审计日志禁止覆盖写入');
              s.put(o.value);
            } else if (o.op === 'delete') {
              if (o.store !== 'snapshots') throw new Error('除旧快照外，禁止删除任何记录');
              s.delete(o.key);
            }
          }
        } catch (e) { try { t.abort(); } catch (_) { /* ignore */ } rej(e); }
      });
    },

    async keys(store) {
      const t = db.handle.transaction(store, 'readonly');
      return req(t.objectStore(store).getAllKeys());
    },
  };

  let alerted = false;
  function alertOnce(msg) { if (!alerted) { alerted = true; if (global.SL && SL.ui) SL.ui.toast(msg, 'warn', 10000); } }

  SL.db = db;
})(typeof window !== 'undefined' ? window : globalThis);
