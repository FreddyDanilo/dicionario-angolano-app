function createMMKV() {
  const store = new Map();
  return {
    set(key, value) {
      store.set(key, value);
    },
    getString(key) {
      const v = store.get(key);
      return typeof v === "string" ? v : undefined;
    },
    getNumber(key) {
      const v = store.get(key);
      return typeof v === "number" ? v : undefined;
    },
    getBoolean(key) {
      const v = store.get(key);
      return typeof v === "boolean" ? v : undefined;
    },
    contains(key) {
      return store.has(key);
    },
    remove(key) {
      return store.delete(key);
    },
    getAllKeys() {
      return Array.from(store.keys());
    },
    clearAll() {
      store.clear();
    },
  };
}

module.exports = { createMMKV };
