/** Saves text as a file. A CSV gets its byte-order mark back (fetch strips it), so Excel shows Marathi/Hindi names correctly. */
export function saveTextFile(fileName: string, text: string, mime = 'text/csv;charset=utf-8', bom = true): void {
  const body = bom && !text.startsWith('\uFEFF') ? `\uFEFF${text}` : text;
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
