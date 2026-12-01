import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DashboardHeading, DashboardMetrics, dashboardDateRange } from './dashboard.jsx';
import './lead-sheet.css';

const standardColumns = [
  ['name', 'Patient'], ['phone', 'Mobile'], ['specialty', 'Treatment'],
  ['city', 'City'], ['source', 'Source'], ['status', 'Status'],
  ['feedback', 'Patient details'], ['followUpAt', 'Follow-up'],
];
const statuses = ['New', 'Contacted', 'Qualified', 'Closed'];
const palette = ['#fff3b0', '#d6f5dd', '#cfe8ff', '#f7d6e6', '#e6ddff', '#ffdfc2', '#e5e7eb'];
const cellKey = (id, col) => `${id}:${col}`;
const extraColumn = col => col.startsWith('extra');
const cellValue = (row, col) => extraColumn(col) ? row.sheetValues?.[col] : row[col];
const display = (value, col) => col === 'followUpAt' && value ? new Date(value).toLocaleString() : value ?? '';
function fillTextColor(color) {
  if (!color) return undefined;
  const channels = [1, 3, 5].map(index => {
    const channel = parseInt(color.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.179 ? '#000' : '#fff';
}
function inputValue(value, col) {
  if (col !== 'followUpAt' || !value) return value ?? '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function savedValue(value, col) {
  if (col !== 'followUpAt') return value.trim();
  if (!value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Enter a valid follow-up date and time.');
  return date.toISOString();
}
function parseClipboard(text) {
  const result = [];
  let row = [], value = '', quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted && char === '"' && text[index + 1] === '"') {
      value += char;
      index++;
    } else if (char === '"' && (quoted || !value)) {
      quoted = !quoted;
    } else if (!quoted && (char === '\t' || char === '\n' || char === '\r')) {
      row.push(value);
      value = '';
      if (char === '\t') continue;
      if (char === '\r' && text[index + 1] === '\n') index++;
      result.push(row);
      row = [];
    } else {
      value += char;
    }
  }
  if (row.length || value || !result.length) result.push([...row, value]);
  return result;
}

export function LeadSheet({ leads, completeLeads, doctors, appointments, api, onRefresh, children }) {
  const [days, setDays] = useState('30');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState(null);
  const [selection, setSelection] = useState(null);
  const [editor, setEditor] = useState(null);
  const [colors, setColors] = useState(null);
  const [extraColumns, setExtraColumns] = useState([]);
  const [rowCount, setRowCount] = useState('1');
  const [columnCount, setColumnCount] = useState('1');
  const [customColor, setCustomColor] = useState('#fff3b0');
  const [widths, setWidths] = useState({});
  const [history, setHistory] = useState({ past: [], future: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const grid = useRef(null);
  const dragging = useRef(false);
  const draggingRows = useRef(false);
  const saving = useRef(false);
  const lastAttempt = useRef(null);
  const cancelBlur = useRef(false);
  const blurredDraft = useRef(null);

  useEffect(() => {
    let active = true;
    api('/lead-sheet/colors').then(result => { if (active) setColors(result); })
      .catch(error => { if (active) setError(error.message); });
    api('/lead-sheet/columns').then(result => { if (active) setExtraColumns(result); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);

  const columns = useMemo(() => [...standardColumns, ...extraColumns.map((id, index) => [`extra${id}`, `Extra ${index + 1}`])], [extraColumns]);
  const rows = useMemo(() => {
    const search = query.trim().toLowerCase();
    const visible = leads.filter(row => (!filter || row.status === filter) &&
      (!search || columns.some(([col]) => String(display(cellValue(row, col), col)).toLowerCase().includes(search))));
    if (sort) visible.sort((a, b) => String(cellValue(a, sort.col) ?? '').localeCompare(String(cellValue(b, sort.col) ?? ''), undefined, { numeric: true }) * sort.direction);
    return visible;
  }, [leads, query, filter, sort, columns]);

  const anchor = rows.findIndex(row => row.id === selection?.start.id);
  const end = rows.findIndex(row => row.id === selection?.end.id);
  const selectedRowIds = new Set(selection?.ids);
  const selectedRows = rows.filter(row => selectedRowIds.has(row.id));
  const rowSelection = selection?.kind === 'row';
  const range = selection && (selection.kind === 'column' || (rowSelection ? selectedRows.length : anchor >= 0 && end >= 0)) ? {
    top: selection.kind === 'column' ? 0 : rowSelection ? rows.indexOf(selectedRows[0]) : Math.min(anchor, end),
    bottom: selection.kind === 'column' ? rows.length - 1 : rowSelection ? rows.indexOf(selectedRows.at(-1)) : Math.max(anchor, end),
    left: selection.kind === 'row' ? 0 : Math.min(selection.start.col, selection.end.col),
    right: selection.kind === 'row' ? columns.length - 1 : Math.max(selection.start.col, selection.end.col),
  } : null;
  function select(point, extend = false, kind = 'cell') {
    setSelection(previous => ({ kind, start: extend && previous?.kind === kind ? previous.start : point, end: point }));
  }
  function selectRow(row, index, { extend = false, toggle = false } = {}) {
    const point = { id: row.id, col: 0 };
    setSelection(previous => {
      const previousRows = previous?.kind === 'row' ? previous : null;
      const start = extend && previousRows ? previousRows.start : point;
      const startIndex = rows.findIndex(candidate => candidate.id === start.id);
      let ids = [row.id];
      if (extend && startIndex >= 0) {
        ids = rows.slice(Math.min(startIndex, index), Math.max(startIndex, index) + 1).map(candidate => candidate.id);
      } else if (toggle && previousRows) {
        ids = previousRows.ids.includes(row.id) ? previousRows.ids.filter(id => id !== row.id) : [...previousRows.ids, row.id];
      }
      return ids.length ? { kind: 'row', start, end: point, ids } : null;
    });
  }
  function deleteRows() {
    const count = selectedRows.length;
    if (!count || !window.confirm(`Delete ${count} selected ${count === 1 ? 'row' : 'rows'}? This also removes the leads from Admin → Leads.`)) return;
    run(async () => {
      await api('/lead-sheet/rows', { method: 'DELETE', body: JSON.stringify({ ids: selectedRows.map(row => row.id) }) });
      setSelection(null);
      await onRefresh();
      setNotice(`Deleted ${count} ${count === 1 ? 'row' : 'rows'}`);
    });
  }
  function focusCell(row, col) {
    grid.current?.querySelector(`[data-row="${row}"][data-col="${col}"]`)?.focus();
  }
  function move(row, col, extend = false) {
    if (!rows.length) return;
    const nextRow = Math.min(rows.length - 1, Math.max(0, row));
    const nextCol = Math.min(columns.length - 1, Math.max(0, col));
    select({ id: rows[nextRow].id, col: nextCol }, extend);
    focusCell(nextRow, nextCol);
  }
  function startEdit(row, col, value = inputValue(cellValue(row, columns[col][0]), columns[col][0])) {
    if (!saving.current && !editor) setEditor({ id: row.id, col, value });
  }
  async function write(kind, values) {
    if (kind === 'colors') {
      await api('/lead-sheet/colors', { method: 'PATCH', body: JSON.stringify(values) });
      setColors(previous => ({ ...previous, ...values }));
    } else {
      await api('/lead-sheet/rows', { method: 'PATCH', body: JSON.stringify(values) });
    }
  }
  async function run(action) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true); setError(''); setNotice('');
    try { await action(); }
    catch (error) { setError(error.message); }
    finally { saving.current = false; setBusy(false); }
  }
  function addDimensions(event, kind, rawCount) {
    event.preventDefault();
    run(async () => {
      const count = Number(rawCount);
      const result = await api(`/lead-sheet/${kind}`, { method: 'POST', body: JSON.stringify({ count }) });
      if (kind === 'rows') {
        setQuery(''); setFilter(''); setSort(null);
        await onRefresh();
      } else setExtraColumns(result);
      setNotice(`Added ${count} ${count === 1 ? kind.slice(0, -1) : kind}`);
    });
  }
  async function record(kind, before, after) {
    await write(kind, after);
    setHistory(({ past }) => ({ past: [...past.slice(-29), { kind, before, after }], future: [] }));
    if (kind === 'rows') await onRefresh();
    setNotice('Saved');
  }
  function replay(undo) {
    const stack = undo ? history.past : history.future;
    const change = stack.at(-1);
    if (!change) return;
    run(async () => {
      await write(change.kind, undo ? change.before : change.after);
      setHistory(undo ? { past: history.past.slice(0, -1), future: [...history.future, change] } :
        { past: [...history.past, change], future: history.future.slice(0, -1) });
      if (change.kind === 'rows') await onRefresh();
      setNotice(undo ? 'Undone' : 'Redone');
    });
  }
  async function saveCells(items) {
    const before = new Map(), after = new Map();
    for (const { row, col, value } of items) {
      const key = columns[col][0];
      const next = savedValue(value, key);
      const old = cellValue(row, key) ?? (key === 'followUpAt' ? null : '');
      if (next === old) continue;
      if (!before.has(row.id)) {
        before.set(row.id, { id: row.id, changes: {} });
        after.set(row.id, { id: row.id, changes: {} });
      }
      if (extraColumn(key)) {
        (before.get(row.id).changes.sheetValues ??= {})[key] = old;
        (after.get(row.id).changes.sheetValues ??= {})[key] = next;
      } else {
        before.get(row.id).changes[key] = old;
        after.get(row.id).changes[key] = next;
      }
    }
    if (after.size) await record('rows', [...before.values()], [...after.values()]);
  }
  function saveEditor(draft, onSaved) {
    if (!draft || saving.current) return;
    const row = leads.find(row => row.id === draft.id);
    const key = columns[draft.col][0];
    const finish = () => {
      if (blurredDraft.current === draft) {
        blurredDraft.current = null;
        setEditor(current => current === draft ? null : current);
      }
      onSaved?.();
    };
    if (row && draft.value === inputValue(cellValue(row, key), key)) {
      finish();
      return;
    }
    lastAttempt.current = draft;
    run(async () => {
      if (!row) throw new Error('This lead no longer exists.');
      await saveCells([{ row, col: draft.col, value: draft.value }]);
      finish();
    });
  }
  useEffect(() => {
    if (!editor || busy || lastAttempt.current === editor) return;
    const timer = setTimeout(() => saveEditor(editor), 700);
    return () => clearTimeout(timer);
  }, [editor, busy]);
  function finishEdit(event, rowIndex) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelBlur.current = true;
      setEditor(null);
      focusCell(rowIndex, editor.col);
      cancelBlur.current = false;
      return;
    }
    if (event.key !== 'Enter' && event.key !== 'Tab') return;
    if (event.key === 'Enter' && event.shiftKey) return;
    event.preventDefault();
    const { col } = editor;
    saveEditor(editor, () => {
      setEditor(current => current === editor ? null : current);
      move(rowIndex + (event.key === 'Enter' ? 1 : 0), col + (event.key === 'Tab' ? (event.shiftKey ? -1 : 1) : 0));
    });
  }
  function fillColor(color) {
    if (!range || !colors) return;
    const keys = [];
    if (selection.kind === 'column') {
      for (let col = range.left; col <= range.right; col++) keys.push(`column:${columns[col][0]}`);
    } else {
      for (const row of rowSelection ? selectedRows : rows.slice(range.top, range.bottom + 1)) {
        if (selection.kind === 'row') keys.push(`row:${row.id}`);
        else for (let col = range.left; col <= range.right; col++) keys.push(`cell:${cellKey(row.id, columns[col][0])}`);
      }
    }
    const changed = keys.filter(key => (colors[key] ?? null) !== color);
    if (!changed.length) return;
    run(() => record('colors', Object.fromEntries(changed.map(key => [key, colors[key] ?? null])),
      Object.fromEntries(changed.map(key => [key, color]))));
  }
  function copy(event) {
    if (editor || !range) return;
    const quote = value => /["\n\r\t]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
    event.clipboardData.setData('text/plain', (rowSelection ? selectedRows : rows.slice(range.top, range.bottom + 1)).map(row =>
      columns.slice(range.left, range.right + 1).map(([col]) => quote(String(inputValue(cellValue(row, col), col)))).join('\t')).join('\n'));
    event.preventDefault();
  }
  function paste(event) {
    if (editor || !range) return;
    event.preventDefault();
    if (rowSelection && selectedRows.length !== range.bottom - range.top + 1) {
      setError('Select a cell or a continuous range before pasting.');
      return;
    }
    const entries = parseClipboard(event.clipboardData.getData('text/plain'));
    run(async () => {
      if (range.top + entries.length > rows.length || entries.some(entry => range.left + entry.length > columns.length)) {
        throw new Error('The pasted values extend beyond the available rows or columns.');
      }
      await saveCells(entries.flatMap((entry, offset) => entry.map((value, index) =>
        ({ row: rows[range.top + offset], col: range.left + index, value }))));
    });
  }
  function fillDown() {
    if (!range || range.top === range.bottom) return;
    const first = rows[range.top];
    run(() => saveCells((rowSelection ? selectedRows.slice(1) : rows.slice(range.top + 1, range.bottom + 1)).flatMap(row =>
      columns.slice(range.left, range.right + 1).map(([col], index) =>
        ({ row, col: range.left + index, value: inputValue(cellValue(first, col), col) })))));
  }
  function keyboard(event, row, col) {
    if (editor) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); replay(!event.shiftKey); return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault(); replay(false); return;
    }
    const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, event.shiftKey ? -1 : 1] };
    const step = dirs[event.key];
    if (step) {
      if (event.key === 'Tab' && (col + step[1] < 0 || col + step[1] >= columns.length)) return;
      event.preventDefault(); move(row + step[0], col + step[1], event.shiftKey && event.key !== 'Tab'); return;
    }
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault(); startEdit(rows[row], col);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && columns[col][0] !== 'status' && columns[col][0] !== 'followUpAt') {
      event.preventDefault(); startEdit(rows[row], col, event.key);
    }
  }
  function resize(event, col) {
    const start = event.clientX, width = event.currentTarget.parentElement.offsetWidth;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const move = event => setWidths(previous => ({ ...previous, [col]: Math.max(96, width + event.clientX - start) }));
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true });
  }
  const canColor = Boolean(range && colors && !busy);
  return <>
    <DashboardHeading title="Lead Sheet" description="Edit lead records in a spreadsheet view. Changes save automatically." days={days} onDaysChange={setDays} busy={busy || Boolean(editor)} onRefresh={() => run(async () => {
      await onRefresh();
      setNotice('Lead sheet refreshed.');
    })}/>
    <DashboardMetrics leads={dashboardDateRange(completeLeads, days)} doctors={doctors} appointments={dashboardDateRange(appointments, days)}/>
    {children}
    <section className="lead-sheet" aria-labelledby="lead-sheet-title">
    <div className="sheet-tools sheet-filters">
      <h2 id="lead-sheet-title">Lead records</h2>
      <input type="search" aria-label="Search lead sheet" placeholder="Search leads…" value={query} onChange={event => { setQuery(event.target.value); setSelection(null); }}/>
      <select aria-label="Filter lead sheet by status" value={filter} onChange={event => { setFilter(event.target.value); setSelection(null); }}>
        <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
      </select>
    </div>
    <div className="sheet-tools" role="group" aria-label="Sheet editing tools">
      <form className="sheet-dimension" onSubmit={event => addDimensions(event, 'rows', rowCount)}>
        <input aria-label="Number of rows to add" type="number" min="1" max="100" required value={rowCount} onChange={event => setRowCount(event.target.value)}/>
        <button disabled={busy || !!editor}>Add rows</button>
      </form>
      <form className="sheet-dimension" onSubmit={event => addDimensions(event, 'columns', columnCount)}>
        <input aria-label="Number of columns to add" type="number" min="1" max="50" required value={columnCount} onChange={event => setColumnCount(event.target.value)}/>
        <button disabled={busy || !!editor}>Add columns</button>
      </form>
      <button className="secondary" disabled={busy || !selectedRows.length} onClick={deleteRows}>Delete selected rows{selectedRows.length ? ` (${selectedRows.length})` : ''}</button>
      <button className="secondary" disabled={busy || !history.past.length} onClick={() => replay(true)}>Undo</button>
      <button className="secondary" disabled={busy || !history.future.length} onClick={() => replay(false)}>Redo</button>
      <button className="secondary" disabled={busy || !range || range.top === range.bottom} onClick={fillDown}>Fill down</button>
    </div>
    <div className="sheet-tools sheet-colors" role="group" aria-label="Fill color">
      <strong>Fill color</strong>
      {palette.map(color => <button key={color} className="sheet-swatch" style={{ backgroundColor: color }} aria-label={`Fill with ${color}`} disabled={!canColor} onClick={() => fillColor(color)}/>)}
      <input type="color" aria-label="Custom fill color" value={customColor} onChange={event => setCustomColor(event.target.value)}/>
      <button className="secondary" disabled={!canColor} onClick={() => fillColor(customColor)}>Apply custom</button>
      <button className="secondary" disabled={!canColor} onClick={() => fillColor(null)}>Clear fill</button>
    </div>
    <div className="sheet-message">
      {error ? <span role="alert" className="error">{error}</span> : <span role="status">{busy ? 'Saving…' : notice || 'Double-click to edit. Changes save automatically.'}</span>}
    </div>
    <div className="sheet-scroll" role="region" aria-labelledby="lead-sheet-title" tabIndex={0} ref={grid} onCopy={copy} onPaste={paste}
      onPointerUp={() => { dragging.current = false; draggingRows.current = false; }}
      onPointerCancel={() => { dragging.current = false; draggingRows.current = false; }}
      onPointerLeave={() => { dragging.current = false; draggingRows.current = false; }}>
      <table aria-label="Lead sheet">
        <colgroup><col style={{ width: 48 }}/>{columns.map(([key]) => <col key={key} style={{ width: widths[key] ?? (key === 'feedback' || key === 'followUpAt' ? 220 : 150) }}/>)}</colgroup>
        <thead><tr><th scope="col" aria-label="Row number">#</th>{columns.map(([key, label], col) =>
          <th key={key} scope="col" aria-sort={sort?.col === key ? sort.direction === 1 ? 'ascending' : 'descending' : 'none'}>
            <button className="sheet-heading" onClick={event => select({ id: null, col }, event.shiftKey, 'column')}>{label}</button>
            <button className="sheet-sort" aria-label={`Sort by ${label}`} onClick={() => setSort(previous => ({ col: key, direction: previous?.col === key ? -previous.direction : 1 }))}>{sort?.col === key ? sort.direction === 1 ? '↑' : '↓' : '↕'}</button>
            <span className="sheet-resize" onPointerDown={event => resize(event, key)}/>
          </th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.id}>
          <th scope="row" className="sheet-row-header" onPointerEnter={event => {
            if (draggingRows.current && (event.buttons & 1)) selectRow(row, index, { extend: true });
          }}>
            <button className="sheet-heading" aria-label={`Select row ${index + 1}`} aria-pressed={selectedRowIds.has(row.id)}
              onPointerDown={event => {
                if (event.button !== 0) return;
                const toggle = event.ctrlKey || event.metaKey;
                draggingRows.current = event.pointerType === 'mouse' && !toggle;
                selectRow(row, index, { extend: event.shiftKey, toggle });
              }}
              onClick={event => {
                if (event.detail === 0) selectRow(row, index, { extend: event.shiftKey, toggle: event.ctrlKey || event.metaKey });
              }}>{index + 1}</button>
          </th>
          {columns.map(([key, label], col) => {
            const active = editor?.id === row.id && editor.col === col;
            const selected = rowSelection ? selectedRowIds.has(row.id) : range && index >= range.top && index <= range.bottom && col >= range.left && col <= range.right;
            const color = colors?.[`cell:${cellKey(row.id, key)}`] ?? colors?.[`row:${row.id}`] ?? colors?.[`column:${key}`];
            const editProps = {
              'aria-label': label,
              value: editor?.value ?? '',
              onChange: event => setEditor(previous => ({ ...previous, value: event.target.value })),
              onKeyDown: event => finishEdit(event, index),
              onBlur: () => {
                if (cancelBlur.current) return;
                blurredDraft.current = editor;
                saveEditor(editor);
              },
              autoFocus: true,
            };
            return <td key={key} data-row={index} data-col={col} tabIndex={0} className={selected ? 'sheet-selected' : undefined}
              style={{ backgroundColor: color, color: fillTextColor(color) }} onKeyDown={event => keyboard(event, index, col)}
              onDoubleClick={() => startEdit(row, col)} onPointerDown={event => {
                if (event.button !== 0 || editor) return;
                dragging.current = true; select({ id: row.id, col }, event.shiftKey);
              }} onPointerEnter={() => { if (dragging.current) select({ id: row.id, col }, true); }}>
              {active ? key === 'status' ? <select {...editProps}>{statuses.map(status => <option key={status}>{status}</option>)}</select> :
                key === 'feedback' ? <textarea {...editProps} rows={3}/> :
                <input {...editProps} type={key === 'followUpAt' ? 'datetime-local' : key === 'phone' ? 'tel' : 'text'}/> :
                display(cellValue(row, key), key)}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
      {!rows.length && <p className="empty">{query.trim() || filter ? 'No leads match your search or status filter.' : 'No leads yet. Add a row to get started.'}</p>}
    </div>
    </section>
  </>;
}
