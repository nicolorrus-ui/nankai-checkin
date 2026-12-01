import { useState } from 'react';
import { downloadBlob, downloadRows, exportNames, exportRows } from '../../data/files';
import type { ExportKind } from '../../data/files';
import type { Operation, Repository } from '../../data/repository';
import { requireValue, validateBackup } from '../../domain/validation';
import type { Backup, Snapshot } from '../../domain/model';
import { Confirm, errorMessage, Notice, receiptTime } from '../shared';
import type { Commit } from './People';

const examples: { label: string; description: string; message: string; operation: Operation }[] = [
  { label: '初始化演示数据', description: '替换所有本地数据，载入 200 名虚构校友、20 张圆桌及部分示例签到。', message: '已初始化演示数据。', operation: { type: 'reset', mode: 'example' } },
  { label: '恢复初始状态', description: '替换所有本地数据，恢复 200 名虚构校友及 20 张空桌。', message: '已恢复初始状态。', operation: { type: 'reset', mode: 'initial' } },
  { label: '生成部分已签到记录', description: '在现有演示名单和桌位中生成部分示例签到，要求当前签到记录为空。', message: '已生成示例签到。', operation: { type: 'samples' } },
  { label: '清空签到记录', description: '清除所有签到记录，保留人员名单、桌位布局及操作日志。', message: '已清空签到记录。', operation: { type: 'clear-checkins' } },
  { label: '清空全部本地数据', description: '清除人员、桌位、签到记录及日志。可通过演示初始化或 JSON 备份恢复。', message: '已清空全部本地数据。', operation: { type: 'reset', mode: 'empty' } },
];

export default function DataTools({ data, repo, commit, busy }: { data: Snapshot; repo: Repository; commit: Commit; busy: boolean }) {
  const [kind, setKind] = useState<ExportKind>('roster');
  const [action, setAction] = useState<(typeof examples)[number]>();
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(false);
  async function handle(work: () => Promise<void>, fallback: string) {
    setProgress(true); setError('');
    try { await work(); } catch (reason) { setError(errorMessage(reason, fallback)); }
    finally { setProgress(false); }
  }
  function openBackup(file: File) {
    return handle(async () => {
      requireValue(file.size <= 25 * 1024 * 1024, '备份文件不能超过 25 MB。');
      let backup: unknown;
      try { backup = JSON.parse(await file.text()); } catch { requireValue(false, '备份文件不是有效的 JSON。'); }
      validateBackup(backup);
      setAction({
        label: '恢复 JSON 备份',
        description: '将使用该备份替换全部本地数据，其中有 ' + backup.people.length + ' 人、' + backup.tables.length + ' 张桌、' + backup.checkins.length + ' 条签到记录。',
        message: '已恢复本地备份。',
        operation: { type: 'restore', backup },
      });
    }, '备份读取失败，请检查文件内容。');
  }
  return <>
    <section className="panel">
      <div className="panel-heading"><div><h2>导出与备份</h2><p>表格导出供现场核对，完整 JSON 备份可恢复名单、签到、桌位布局和日志。</p></div></div>
      <div className="toolbar record-filters">
        <label className="field">导出范围<select value={kind} onChange={event => setKind(event.target.value as ExportKind)}>
          {Object.entries(exportNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        {(['xlsx', 'csv'] as const).map(format => <button type="button" className="button secondary" disabled={progress || busy} key={format}
          onClick={() => void handle(async () => downloadRows(exportRows(await repo.getSnapshot(), kind), exportNames[kind], format), '表格导出失败。')}>
          导出 {format === 'xlsx' ? 'Excel' : 'CSV'}</button>)}
      </div>
      <div className="toolbar">
        <button className="button" disabled={progress || busy} onClick={() => void handle(async () => {
          const backup: Backup = { version: 1, ...await repo.getSnapshot() };
          downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }), 'nankai-checkin-backup.json');
        }, '备份下载失败。')}>下载 JSON 备份</button>
        <label className={'button secondary file-button' + (progress || busy ? ' disabled' : '')}>恢复 JSON 备份
          <input type="file" accept=".json,application/json" aria-label="选择 JSON 备份" disabled={progress || busy} onChange={event => {
            const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void openBackup(file);
          }} /></label>
      </div>
      {progress && <p role="status">正在处理文件…</p>}
      {error && <Notice kind="error">{error}</Notice>}
    </section>
    <section className="panel">
      <div className="panel-heading"><div><h2>演示数据</h2><p>批量替换或清空数据需要连续确认两次。</p></div></div>
      <div className="toolbar">{examples.map(example => <button className={'button ' + (example.operation.type === 'reset' && example.operation.mode === 'empty' ? 'danger' : 'secondary')}
        key={example.label} onClick={() => setAction(example)} disabled={busy}>{example.label}</button>)}</div>
    </section>
    <section className="panel">
      <div className="panel-heading"><div><h2>操作记录</h2><p>共 {data.activity.length} 条</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>时间（北京时间）</th><th>操作者</th><th>操作</th><th>详情</th></tr></thead>
        <tbody>{data.activity.map(entry => <tr key={entry.id}>
          <td>{receiptTime(entry.at)}</td><td>{entry.actor}</td><td>{entry.action}</td><td>{entry.detail}</td>
        </tr>)}</tbody>
      </table>{!data.activity.length && <p className="empty-state">暂无操作记录。</p>}</div>
    </section>
    {action && <Confirm key={action.label} title={action.label} description={action.description} busy={busy}
      onClose={() => setAction(undefined)} onConfirm={async () => {
        if (await commit(action.operation, action.message)) setAction(undefined);
      }} />}
  </>;
}
