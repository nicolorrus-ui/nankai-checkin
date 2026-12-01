import { memo } from 'react';
import type { CSSProperties } from 'react';
import type { Area, Layout, RoundTable } from '../domain/model';
import { tableTitle } from '../domain/model';
import { Symbol } from './shared';

function zoneStyle(area: Area): CSSProperties {
  return { left: area.x + '%', top: area.y + '%', width: area.width + '%', height: area.height + '%' };
}

export const Hall = memo(function Hall({ tables, layout, occupied, selected, onSelect, compact = false }: {
  tables: RoundTable[]; layout: Layout; occupied?: Map<string, number>; selected?: string;
  onSelect?: (id: string) => void; compact?: boolean;
}) {
  return <div className={'floor-map' + (compact ? ' compact' : '')} aria-label="宴会厅桌位图">
    {layout.aisles.map(aisle => <div key={aisle.id} className="aisle" style={zoneStyle(aisle)}>
      {aisle.width >= 7 && <span>{aisle.label}</span>}</div>)}
    <div className="stage" style={zoneStyle(layout.stage)}>{layout.stage.label}</div>
    {tables.map(table => {
      const used = occupied?.get(table.id) ?? 0;
      const free = table.capacity - used;
      const state = compact || used === 0 ? 'empty' : free === 0 ? 'full' : free <= 2 ? 'low' : 'available';
      const className = 'round-table ' + state + (selected === table.id ? ' selected' : '');
      const style = { left: table.x + '%', top: table.y + '%' };
      const contents = <>
        {!compact && Array.from({ length: table.capacity }, (_, index) => {
          const angle = (index / table.capacity) * 2 * Math.PI - Math.PI / 2;
          return <span key={index} className={'chair ' + (index < used ? 'occupied' : '')}
            style={{ left: 50 + Math.cos(angle) * 46 + '%', top: 50 + Math.sin(angle) * 46 + '%' }} aria-hidden="true" />;
        })}
        <span className="table-center"><strong>{table.label}</strong>
          {!compact && <><span>{used}/{table.capacity}</span><small>{free ? '余 ' + free + ' 席' : '满员'}</small></>}
        </span>
      </>;
      if (!onSelect) return <div className={className} style={style} key={table.id} aria-label={tableTitle(table.label)}
        aria-current={selected === table.id ? 'location' : undefined}>{contents}</div>;
      return <button type="button" className={className} style={style} key={table.id} data-testid={'table-' + table.label}
        aria-label={tableTitle(table.label) + '，已登记 ' + used + '/' + table.capacity + '，' + (free ? '剩余 ' + free + ' 席' : '满员')}
        onClick={() => onSelect(table.id)}>{contents}</button>;
    })}
  </div>;
});

export function Legend() {
  return <ul className="legend" aria-label="桌位状态图例">
    <li><i className="legend-empty" />空桌</li>
    <li><i className="legend-available" />有空位</li>
    <li><i className="legend-low" />仅余 1–2 席</li>
    <li><i className="legend-full" />满员</li>
  </ul>;
}

export function HallHeading() {
  return <><span className="section-icon"><Symbol type="map" /></span><div><h2>宴会厅桌位图</h2><p>点击圆桌，查看名单或办理签到</p></div></>;
}
