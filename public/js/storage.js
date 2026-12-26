/* Безопасное хранилище: в ограниченных WebView localStorage может бросать SecurityError. Тогда живём в памяти. */
const memory = new Map();

function ls() {
  try { return window.localStorage; } catch { return null; }
}

export const store = {
  get(key) {
    try {
      const area = ls();
      if (area) {
        const value = area.getItem(key);
        if (value !== null) return value;
      }
    } catch { /* fall through to memory */ }
    return memory.has(key) ? memory.get(key) : null;
  },
  set(key, value) {
    const text = String(value);
    memory.set(key, text);
    try { ls()?.setItem(key, text); } catch { /* memory copy is enough for this session */ }
  },
  remove(key) {
    memory.delete(key);
    try { ls()?.removeItem(key); } catch { /* ignore */ }
  },
};
