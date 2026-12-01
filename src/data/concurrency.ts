import { deleteDB } from 'idb';
import { IndexedDbRepository } from './indexedDb';
import type { Operation } from './repository';
import { DomainError } from '../domain/model';
import { requireValue } from '../domain/validation';

export const scenarios = {
  last: '两台平板争抢最后一席',
  same: '两台平板同时登记同一人',
  move: '两人同时换入仅剩一席的桌',
};
export type Scenario = keyof typeof scenarios;

export async function runScenario(scenario: Scenario) {
  const name = 'nankai-checkin-lab:' + crypto.randomUUID();
  const a = new IndexedDbRepository(name);
  const b = new IndexedDbRepository(name);
  const target = 'table-1';
  const first = 'DEMO-011';
  const second = scenario === 'same' ? first : 'DEMO-012';
  const checkIn = (personId: string, tableId: string): Operation => ({ type: 'check-in', personId, tableId });
  try {
    if (scenario !== 'same') {
      for (let index = 1; index <= 9; index++) {
        await a.execute(checkIn('DEMO-' + String(index).padStart(3, '0'), target), '测试准备');
      }
    }
    if (scenario === 'move') {
      await a.execute(checkIn(first, 'table-2'), '测试准备');
      await b.execute(checkIn(second, 'table-3'), '测试准备');
    }
    const before = await a.getSnapshot();
    await b.getSnapshot();
    const originalA = 'table-2', originalB = 'table-3';
    const calls: [Operation, Operation] = scenario === 'move' ? [
      { type: 'move', personId: first, tableId: target, expectedTableId: originalA },
      { type: 'move', personId: second, tableId: target, expectedTableId: originalB },
    ] : [checkIn(first, target), checkIn(second, scenario === 'same' ? 'table-2' : target)];
    const results = await Promise.allSettled([a.execute(calls[0], '签到平板A'), b.execute(calls[1], '签到平板B')]);
    const after = await b.getSnapshot();
    const winners = results.filter(result => result.status === 'fulfilled');
    const errorCode = scenario === 'same' ? 'already-checked' : 'table-full';
    const expectedFailure = results.some(result =>
      result.status === 'rejected' && result.reason instanceof DomainError && result.reason.code === errorCode);
    requireValue(winners.length === 1 && expectedFailure, '测试失败：事务结果不符合预期。');
    const occupants = after.checkins.filter(record => record.tableId === target).length;
    requireValue(scenario === 'same' ? after.checkins.filter(record => record.personId === first).length === 1 : occupants === 10,
      '测试失败：最终数据库记录不符合预期。');
    const loser = results[0].status === 'rejected' ? first : second;
    const original = results[0].status === 'rejected' ? originalA : originalB;
    if (scenario === 'move') {
      requireValue(after.checkins.find(record => record.personId === loser)?.tableId === original &&
        after.checkins.length === before.checkins.length, '测试失败：换桌失败者的原桌记录有变动。');
    }
    return {
      results: results.map((result, index) => ({
        actor: index === 0 ? '签到平板A' : '签到平板B',
        success: result.status === 'fulfilled',
        message: result.status === 'fulfilled' ? '事务已提交' : (result.reason as Error).message,
      })),
      summary: scenario === 'same' ? '复查结果：该人员仅有 1 条签到记录。' :
        '复查结果：目标桌由 9 人增至 10 人。' + (scenario === 'move' ? '换桌失败者保留原座位。' : ''),
    };
  } finally {
    a.close(); b.close();
    await deleteDB(name);
  }
}
