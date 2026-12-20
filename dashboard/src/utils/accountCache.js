// Synchronous reads for existing charts, backed by the signed-in user's MongoDB cache.
import { accountRequest } from './accountApi';
let current = {};
let pending = Promise.resolve();
export function loadCache(state) {
  current = { scope:state?.scope, data:{...state?.cache} };
}
export function flushCache() { return pending; }
export function accountCache(kind) {
  const target = current;
  return {
    getItem: () => target.data?.[kind] || null,
    setItem: (_,data) => {
      if (target !== current || !target.data) return;
      target.data[kind] = data;
      if (!target.scope) return;
      pending = pending.then(() => accountRequest('cache',{kind,data},target.scope)).catch(() => {
        if (current === target) window.dispatchEvent(new Event('exitlytics-cache-error'));
      });
    }
  };
}
