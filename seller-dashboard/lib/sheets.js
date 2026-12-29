'use strict';
// Reads and writes CSV and Excel (.xlsx) files without any external library.
const zlib = require('node:zlib');
const { ApiError } = require('./util');

/* ---------- CSV ---------- */

function decodeText(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1250').decode(buffer); // Czech Excel's "CSV" format
  }
}

function parseCsv(buffer) {
  const text = decodeText(buffer).replace(/^\uFEFF/, '');
  const firstLine = text.slice(0, text.search(/[\r\n]|$/));
  const count = (c) => firstLine.split(c).length;
  const delimiter = [';', ',', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function writeCsv(rows) {
  const cell = (value) => {
    let s = String(value ?? '');
    // Text that Excel would run as a formula is made harmless. Phone numbers (+420 ...) stay as they are.
    if (typeof value !== 'number' && (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-][\d\s()-]*$/.test(s)))) s = "'" + s;
    return /[";\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  };
  return Buffer.from('\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n');
}

/* ---------- Excel ---------- */

function unzip(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new ApiError(400, 'bad_file');
  const files = new Map();
  let pos = buffer.readUInt32LE(end + 16);
  for (let n = buffer.readUInt16LE(end + 10); n > 0; n--) {
    const method = buffer.readUInt16LE(pos + 10);
    const size = buffer.readUInt32LE(pos + 20);
    const nameLength = buffer.readUInt16LE(pos + 28);
    const local = buffer.readUInt32LE(pos + 42);
    const name = buffer.toString('utf8', pos + 46, pos + 46 + nameLength);
    files.set(name, () => {
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + size);
      return (method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: 50e6 }) : data).toString('utf8');
    });
    pos += 46 + nameLength + buffer.readUInt16LE(pos + 30) + buffer.readUInt16LE(pos + 32);
  }
  return files;
}

const unescapeXml = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1));
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e] ?? m;
});
const escapeXml = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const textOf = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
  .map((m) => unescapeXml(m[1])).join('');

const columnIndex = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const columnName = (i) => (i >= 26 ? columnName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

function parseXlsx(buffer) {
  try {
    const files = unzip(buffer);
    const read = (name) => (files.get(name)?.() ?? '').replace(/<(\/?)[a-zA-Z]\w*:/g, '<$1');
    const sheetId = /<sheet\b[^>]*?\w+:id="([^"]+)"/.exec(read('xl/workbook.xml'))?.[1];
    const relation = [...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)]
      .map((m) => m[0]).find((r) => r.includes(`Id="${sheetId}"`));
    const target = /Target="([^"]+)"/.exec(relation ?? '')?.[1] ?? 'worksheets/sheet1.xml';
    const sheet = read(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    if (!sheet) throw new ApiError(400, 'bad_file');
    const shared = [...read('xl/sharedStrings.xml').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
    const rows = [];
    for (const [, body = ''] of sheet.matchAll(/<row\b(?:[^>]*?\/>|[^>]*>([\s\S]*?)<\/row>)/g)) {
      const row = [];
      for (const [, attributes, content = ''] of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /\br="([A-Z]+)\d+"/.exec(attributes)?.[1];
        const index = ref ? columnIndex(ref) : row.length;
        if (index > 200) continue;
        const type = /\bt="(\w+)"/.exec(attributes)?.[1];
        const value = unescapeXml(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(content)?.[1] ?? '');
        if (type === 's') row[index] = shared[+value] ?? '';
        else if (type === 'inlineStr') row[index] = textOf(content);
        else if (type === 'str' || type === 'b' || type === 'e' || value === '') row[index] = value;
        else row[index] = String(Number(value)); // 7.2841563E8 -> 728415630
      }
      rows.push(Array.from(row, (c) => c ?? ''));
    }
    return rows;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, 'bad_file');
  }
}

function zip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const raw = Buffer.from(content), data = zlib.deflateRawSync(raw), nameBuffer = Buffer.from(name);
    const common = Buffer.alloc(26); // Shared by the local and the central header
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x21, 8); // 1 January 1980
    common.writeUInt32LE(zlib.crc32(raw), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(nameBuffer.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    locals.push(Buffer.from('PK\x03\x04', 'latin1'), common, nameBuffer, data);
    centrals.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, nameBuffer);
    offset += 30 + nameBuffer.length + data.length;
  }
  const central = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

function writeXlsx(rows, sheetName) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const cell = (value, r, c) => {
    const ref = columnName(c) + (r + 1), style = r === 0 ? ' s="1"' : '';
    if (typeof value === 'number') return `<c r="${ref}"${style}><v>${value}</v></c>`;
    if (value == null || value === '') return '';
    return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
  };
  const widths = rows[0].map((_, c) => Math.min(45, Math.max(...rows.map((r) => String(r[c] ?? '').length)) + 3));
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ]);
}

function parseSheet(buffer) {
  if (buffer.toString('latin1', 0, 2) === 'PK') return parseXlsx(buffer);
  if (buffer.length > 8 && buffer.readUInt32BE(0) === 0xd0cf11e0) throw new ApiError(400, 'old_excel');
  return parseCsv(buffer);
}

module.exports = { parseSheet, writeCsv, writeXlsx };
