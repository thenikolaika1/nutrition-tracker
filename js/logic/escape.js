// The ONE HTML-escaping helper of the app (V64). Every piece of text that
// comes from the user or from storage / an imported file — names, units,
// descriptions, titles, notes, ids, entry values — must pass through it
// before it is put into HTML, both between tags and inside attribute values.
// It escapes the quotes too, so a value can never close an attribute and add
// its own (the V63 copies escaped only < > &). Not for URLs or CSS: values
// used there must be validated instead.
const MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => MAP[ch]);
}
