// A bounded, strict UTF-8 CSV reader for offline example preflight. No Excel, network or database IO.
export type CsvRow = { readonly row: number; readonly cells: readonly string[] };
export function readExampleCsv(bytes: Uint8Array): CsvRow[] {
  if (bytes.byteLength === 0 || bytes.byteLength > 256 * 1024) throw new Error('FILE_SIZE');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Error('UTF8'); }
  for(let i=0;i<text.length;i++){
    const c=text.charCodeAt(i);
    if(c<=0x08||c===0x0b||c===0x0c||(c>=0x0e&&c<=0x1f)||c===0x7f)throw new Error('CONTROL_CHARACTER');
  }
  const rows: CsvRow[] = [];
  let cells: string[] = [], field = '', mode: 'open'|'quoted'|'closed' = 'open';
  let line = 1, firstLine = 1, hasInput = false;
  function finishCell() {
    if (new TextEncoder().encode(field).byteLength > 2048 || cells.length >= 32) throw new Error('CELL_LIMIT');
    cells.push(field); field = ''; mode = 'open';
  }
  function finishRow() {
    finishCell();
    if (rows.length >= 2001) throw new Error('ROW_LIMIT');
    rows.push({ row: firstLine, cells }); cells = []; hasInput = false;
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      if (mode === 'quoted') field += '\n';
      else { finishRow(); firstLine = line + 1; }
      line++; continue;
    }
    hasInput = true;
    if (mode === 'quoted') {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else mode = 'closed';
    } else if (c === ',') finishCell();
    else if (mode === 'closed') throw new Error('TRAILING_QUOTE_DATA');
    else if (c === '"' && field === '') mode = 'quoted';
    else if (c === '"') throw new Error('MISPLACED_QUOTE');
    else field += c;
  }
  if (mode === 'quoted') throw new Error('UNCLOSED_QUOTE');
  if (hasInput || cells.length || field.length) finishRow();
  if (rows.length < 2) throw new Error('EMPTY_DATA');
  return rows;
}
