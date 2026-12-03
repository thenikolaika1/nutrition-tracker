// In-memory stand-in for window.localStorage (Node has none). Implements
// the parts of the Storage interface the app uses, including key()/length
// so code that enumerates keys can be tested too. Returns the backing Map.
export function installMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  };
  return data;
}
