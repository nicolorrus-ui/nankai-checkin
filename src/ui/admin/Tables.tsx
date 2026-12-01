import { useState } from 'react';
import type { FormEvent } from 'react';
import { defaultLayout, defaultTables } from '../../domain/demo';
import { statistics, tableTitle } from '../../domain/model';
import type { Area, Layout, RoundTable, Snapshot } from '../../domain/model';
import { tableLabelKey } from '../../domain/validation';
import { Hall } from '../Hall';
import { Confirm, Dialog, Notice } from '../shared';
import type { Commit } from './People';

const geometry = [['x', '横向中心'], ['y', '纵向中心']] as const;
const areaFields = [...geometry, ['width', '宽度'], ['height', '高度']] as const;

function AreaEditor({ area, onChange, onDelete }: { area: Area; onChange: (next: Area) => void; onDelete?: () => void }) {
  return <fieldset className="area-fields"><legend>{onDelete ? '通道' : '舞台'}</legend>
    <label className="field">名称<input required maxLength={32} value={area.label} onChange={event => onChange({ ...area, label: event.target.value })} /></label>
    {areaFields.map(([key, label]) => <label key={key} className="field">{label} %
      <input type="number" required min={key === 'width' || key === 'height' ? 1 : 0} max={100} step="any" value={area[key]}
        onChange={event => onChange({ ...area, [key]: Number(event.target.value) })} /></label>)}
    {onDelete && <button type="button" className="text-button destructive" onClick={onDelete}>移除此通道</button>}
  </fieldset>;
}

export default function Tables({ data, commit, busy }: { data: Snapshot; commit: Commit; busy: boolean }) {
  const [tableDraft, setTableDraft] = useState<{ table: RoundTable; create: boolean }>();
  const [remove, setRemove] = useState<RoundTable>();
  const [layout, setLayout] = useState<Layout>();
  const [restore, setRestore] = useState(false);
  const { occupied } = statistics(data);

  function add() {
    let number = 1;
    const used = new Set(data.tables.map(table => tableLabelKey(table.label)));
    while (used.has(String(number))) number++;
    const candidate = defaultTables().find(position => !data.tables.some(table =>
      Math.abs(position.x - table.x) < 7 && Math.abs(position.y - table.y) < 8));
    setTableDraft({ create: true, table: {
      id: crypto.randomUUID(), label: String(number).padStart(2, '0'),
      capacity: 10, x: candidate?.x ?? 50, y: candidate?.y ?? 55,
    } });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!tableDraft) return;
    const table = { ...tableDraft.table, label: tableDraft.table.label.trim() };
    if (await commit({ type: 'save-table', table, create: tableDraft.create }, '圆桌已保存。')) setTableDraft(undefined);
  }

  return <section className="panel">
    <div className="panel-heading"><div><h2>桌位与布局</h2><p>位置按宴会厅宽高的百分比设置，从左上角起算。点击预览中的圆桌可编辑。</p></div></div>
    <div className="toolbar">
      <button className="button" onClick={add}>新增圆桌</button>
      <button className="button secondary" onClick={() => setLayout(structuredClone(data.layout))}>编辑舞台及通道</button>
      <button className="button secondary" onClick={() => setRestore(true)}>恢复默认布局</button>
    </div>
    <Hall tables={data.tables} layout={layout ?? data.layout} occupied={occupied} selected={tableDraft?.table.id}
      onSelect={id => { const table = data.tables.find(item => item.id === id); if (table) setTableDraft({ table, create: false }); }} />
    <div className="table-scroll layout-table"><table><thead><tr><th>桌号</th><th>已登记 / 容量</th><th>横向 / 纵向位置</th><th>操作</th></tr></thead>
      <tbody>{data.tables.map(table => <tr key={table.id}><td>{tableTitle(table.label)}</td>
        <td>{occupied.get(table.id) ?? 0} / {table.capacity}</td><td>{table.x}% / {table.y}%</td>
        <td><div className="row-actions"><button className="text-button" onClick={() => setTableDraft({ table, create: false })}
          aria-label={'编辑 ' + tableTitle(table.label)}>编辑</button>
          <button className="text-button destructive" disabled={!!occupied.get(table.id)}
            onClick={() => setRemove(table)} aria-label={'删除 ' + tableTitle(table.label)}>删除</button></div></td>
      </tr>)}</tbody>
    </table>{!data.tables.length && <p className="empty-state">当前没有圆桌，可点击「新增圆桌」。</p>}</div>
    {tableDraft && <Dialog title={tableDraft.create ? '新增圆桌' : '编辑圆桌'} onClose={() => setTableDraft(undefined)} busy={busy}>
      <form onSubmit={save}>
        <label className="field">桌号<input required maxLength={16} value={tableDraft.table.label}
          onChange={event => setTableDraft({ ...tableDraft, table: { ...tableDraft.table, label: event.target.value } })} /></label>
        <label className="field">每桌容量<input required type="number" min={Math.max(1, occupied.get(tableDraft.table.id) ?? 0)} max={10}
          value={tableDraft.table.capacity} onChange={event => setTableDraft({ ...tableDraft, table: { ...tableDraft.table, capacity: Number(event.target.value) } })} /></label>
        <div className="field-pair">{geometry.map(([key, label]) => <label className="field" key={key}>{label} %
          <input required type="number" min={key === 'x' ? 7 : 13} max={key === 'x' ? 93 : 91} step="any" value={tableDraft.table[key]}
            onChange={event => setTableDraft({ ...tableDraft, table: { ...tableDraft.table, [key]: Number(event.target.value) } })} />
        </label>)}</div>
        <div className="form-actions"><button className="button" type="submit" disabled={busy}>保存圆桌</button></div>
      </form>
    </Dialog>}
    {remove && <Confirm title="删除圆桌" description={'将从布局中移除' + tableTitle(remove.label) + '。'} busy={busy}
      onClose={() => setRemove(undefined)} onConfirm={async () => {
        if (await commit({ type: 'delete-table', tableId: remove.id }, '圆桌已移除。')) setRemove(undefined);
      }} />}
    {restore && <Confirm title="恢复默认布局" description="恢复默认舞台、通道以及前 20 张圆桌的位置。保留桌号、容量和签到记录。"
      busy={busy} onClose={() => setRestore(false)} onConfirm={async () => {
        const defaults = defaultTables();
        const positions = data.tables.slice(0, defaults.length).map((table, index) =>
          ({ id: table.id, x: defaults[index].x, y: defaults[index].y }));
        if (await commit({ type: 'save-layout', layout: defaultLayout(), positions }, '默认布局已恢复。')) setRestore(false);
      }} />}
    {layout && <Dialog title="编辑舞台及通道" onClose={() => setLayout(undefined)} busy={busy}>
      <form onSubmit={async event => {
        event.preventDefault();
        if (await commit({ type: 'save-layout', layout }, '宴会厅布局已保存。')) setLayout(undefined);
      }}>
        <Notice>坐标为区域中心。整个舞台或通道应位于厅内。</Notice>
        <AreaEditor area={layout.stage} onChange={stage => setLayout({ ...layout, stage })} />
        {layout.aisles.map(aisle => <AreaEditor key={aisle.id} area={aisle}
          onChange={next => setLayout({ ...layout, aisles: layout.aisles.map(area => area.id === next.id ? next : area) })}
          onDelete={() => setLayout({ ...layout, aisles: layout.aisles.filter(area => area.id !== aisle.id) })} />)}
        <div className="form-actions"><button type="button" className="button secondary" disabled={busy}
          onClick={() => setLayout({ ...layout, aisles: [...layout.aisles, {
            id: crypto.randomUUID(), label: '通道', x: 50, y: 55, width: 20, height: 3,
          }] })}>新增通道</button>
          <button type="submit" className="button" disabled={busy}>保存布局</button></div>
      </form>
    </Dialog>}
  </section>;
}
