export function delimited(raw) {
  const sep = raw.includes('\t') ? '\t' : raw.split(/\r?\n/)[0].includes(';') ? ';' : ',';
  const rows = [];
  let quoted = false, line = [], cell = '';
  for (let i=0; i<=raw.length; i++) {
    const ch = raw[i];
    if (ch==='"' && quoted && raw[i+1]==='"') { cell+='"'; i++; }
    else if (ch==='"') quoted=!quoted;
    else if (!quoted && (ch===sep || ch==='\n' || ch==='\r' || ch===undefined)) {
      line.push(cell.trim());
      cell='';
      if (ch!==sep) { if (line.some(Boolean)) rows.push(line); line=[]; }
    } else cell+=ch;
  }
  if (quoted) throw new Error('Check The Quotation Marks In Your List.');
  return rows;
}

// Only the name column leaves the browser. Extra contact fields are ignored.
export function importNames(input, current=[]) {
  if (typeof input==='string' && input.length>512000) throw new Error('Use A Smaller File.');
  const rows = typeof input==='string' ? delimited(input) : input;
  const headers = (rows[0] || []).map(c=>String(c || '').toLowerCase().trim());
  const full = headers.findIndex(x=>['player','name','full name','display name','player name'].includes(x));
  const first = headers.indexOf('first name');
  const last = headers.indexOf('last name');
  const names=[], seen=new Set(current.filter(p=>p.guest).map(p=>p.name.toLowerCase().trim()));
  const accounts=new Set(current.filter(p=>!p.guest).map(p=>p.name.toLowerCase().trim()));
  let duplicates=0, rejected=0, overlaps=0;
  for (const row of rows.slice(full>=0 || first>=0 ? 1 : 0)) {
    const value=full>=0 ? row[full] : first>=0 ? [row[first],row[last]].filter(Boolean).join(' ') : row[0];
    const name=String(value || '').trim().replace(/\s+/gu,' ');
    if (!name || name.length>120 || !/\p{L}/u.test(name) || /@|^[=+\-]|\d{6}/.test(name)) { rejected++; continue; }
    const k=name.toLowerCase();
    if (seen.has(k)) { duplicates++; continue; }
    seen.add(k);
    if (accounts.has(k)) overlaps++;
    names.push({name});
  }
  return { names, duplicates, rejected, overlaps };
}

export async function rosterCall(client,groupId,action,extra={}) {
  const {data,error}=await client.rpc('hg_roster',{p_group_id:groupId,p_action:action,p_data:extra});
  if (error || !data) {
    const msg = {
      'Claim unavailable':'This Link Expired, Was Replaced Or Has Already Been Used.',
      'Guest still seated':'Release The Guest’s Active Seat First.',
      'Invalid details':'Use Up To 12 Tags Of 40 Characters Each.',
      'Too many combined notes or tags':'Shorten The Combined Notes Or Tags Before Linking.',
      'Join first':'Join This Game And Wait For Approval First.',
    }[error?.message];
    throw new Error(msg || 'Could Not Confirm This Request. Refresh And Check Your Access.');
  }
  return data;
}

// A small, inert spreadsheet reader. Extract only cell data, never relationships,
// macros, formulas or remote content. A preview always precedes any write.
export async function readRosterFile(file) {
  const invalid = new Error('Use A Small CSV Or XLSX File With Plain Names On Sheet 1.');
  if (!file || file.size>512000) throw invalid;
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return file.text();
  if (!/\.xlsx$/i.test(file.name)) throw invalid;
  try {
    const {unzipSync}=await import('fflate');
    const sheet='xl/worksheets/sheet1.xml', shared='xl/sharedStrings.xml';
    let bytes=0, files=0;
    const seen=new Set();
    const parts=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
      if (++files>256) throw invalid;
      if (![sheet,shared].includes(entry.name)) return false;
      bytes+=entry.originalSize;
      if (!Number.isSafeInteger(bytes) || bytes>1500000 || seen.has(entry.name)) throw invalid;
      seen.add(entry.name);
      return true;
    }});
    function xml(name) {
      if (!parts[name] || parts[name].length>1500000) throw invalid;
      const str=new TextDecoder('utf-8',{fatal:true}).decode(parts[name]);
      if (/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)|<hyperlink/i.test(str)) throw invalid;
      const doc=new DOMParser().parseFromString(str,'application/xml');
      if (doc.querySelector('parsererror, f, hyperlink')) throw invalid;
      return doc;
    }
    const values=node=>Array.from(node.querySelectorAll('t'),t=>t.textContent).join('');
    const strings=parts[shared] ? Array.from(xml(shared).querySelectorAll('si'),values) : [];
    const rows=[];
    for (const row of xml(sheet).querySelectorAll('sheetData > row')) {
      if (row.getAttribute('hidden')==='1') continue;
      const cols=[];
      for (const cell of row.querySelectorAll('c')) {
        const ref=cell.getAttribute('r');
        if (!/^[A-Z]\d+$/.test(ref)) continue;
        const value=cell.querySelector('v')?.textContent;
        cols[ref.charCodeAt(0)-65]=cell.getAttribute('t')==='s' ? strings[Number(value)] : values(cell) || value;
      }
      if (cols.some(Boolean)) rows.push(cols);
      if (rows.length>1000) throw invalid;
    }
    return rows;
  } catch { throw invalid; }
}
