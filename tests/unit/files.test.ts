import { describe, expect, it } from 'vitest';
import { exportRows, parseCsv, rosterHeaders, toCsv, validateRows } from '../../src/data/files';
import { publicQueryUrl } from '../../src/data/queryUrl';
import { initialData } from '../../src/domain/demo';

describe('文件与链接', () => {
  it('CSV 支持 BOM、跨行引号、引号转义及 Excel 注入防护', () => {
    const rows = [rosterHeaders, ['001', '同,名', '2001', '甲"院', '=1+1']];
    const csv = toCsv(rows);
    expect(csv).toContain("\"'=1+1\"");
    expect(parseCsv('"跨\r\n行","甲""院"\r\n')).toEqual([['跨\r\n行', '甲"院']]);
    const preview = validateRows(parseCsv(csv), true);
    expect(preview.issues).toEqual([]);
    expect(preview.people).toEqual([{ id: '001', name: '同,名', year: '2001', department: '甲"院', note: '=1+1' }]);
    expect(() => parseCsv('"无效')).toThrow('结束引号');
  });
  it('预览区分重名、重复 ID、缺失字段及异常值', () => {
    const preview = validateRows([rosterHeaders, ['01', '同名'], ['02', '同名'], ['01', '重复'], ['', '缺 ID'], ['03', '非法值', true]]);
    expect(preview.people).toHaveLength(2);
    expect(preview.issues).toHaveLength(3);
    expect(() => validateRows([['姓名'], ['王明']])).toThrow('表头缺少');
  });
  it('多种签到导出保持完整名单字段与时间', () => {
    const data = initialData('example');
    expect(exportRows(data, 'roster')).toHaveLength(201);
    expect(exportRows(data, 'checked')).toHaveLength(data.checkins.length + 1);
    expect(exportRows(data, 'pending')).toHaveLength(201 - data.checkins.length);
    expect(exportRows(data, 'by-table')[1][0]).toBe('01 号桌');
    expect(exportRows(data, 'activity')[0]).toContain('操作者');
  });
  it('子路径查询链接丢弃原查询与 hash，拒绝本地地址', () => {
    expect(publicQueryUrl('https://user.github.io/repo/?person=demo#/admin')).toBe('https://user.github.io/repo/query.html');
    expect(publicQueryUrl('https://user.github.io/repo')).toBe('https://user.github.io/repo/query.html');
    expect(publicQueryUrl('https://user.github.io/repo/index.html#/admin')).toBe('https://user.github.io/repo/query.html');
    expect(publicQueryUrl('https://user.github.io/repo/query.html#/admin')).toBe('https://user.github.io/repo/query.html');
    expect(publicQueryUrl('http://localhost:5173')).toBe('');
    expect(publicQueryUrl('https://192.168.1.2/')).toBe('');
  });
});
