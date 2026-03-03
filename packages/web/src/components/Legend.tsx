import { useMemo } from 'react';
import type { FactionColors } from '@/types';

interface LegendProps {
  factions: Record<string, string> | null; // commandery → faction
  factionColors: FactionColors | null;
  year: number;
}

/** 势力排序权重 (核心势力优先显示) */
const FACTION_ORDER: Record<string, number> = {
  '朝廷': 0, '汉': 0,
  '曹操': 1, '刘备': 2, '孙权': 3, '孙策': 3,
  '袁绍': 4, '袁术': 5, '刘表': 6, '吕布': 7,
  '董卓': 8, '公孙瓒': 9, '马腾': 10, '张鲁': 11,
};

export default function Legend({ factions, factionColors, year }: LegendProps) {
  // 统计当前年份各势力控制的郡数
  const factionStats = useMemo(() => {
    if (!factions || !factionColors) return [];

    const counts = new Map<string, number>();
    for (const faction of Object.values(factions)) {
      counts.set(faction, (counts.get(faction) || 0) + 1);
    }

    return Array.from(counts.entries())
      .map(([name, count]) => ({
        name,
        count,
        color: factionColors[name] || '#6c6c6c',
        order: FACTION_ORDER[name] ?? 99,
      }))
      .sort((a, b) => {
        // 先按预定义权重排, 权重相同按郡数多的排前
        if (a.order !== b.order) return a.order - b.order;
        return b.count - a.count;
      });
  }, [factions, factionColors]);

  if (factionStats.length === 0) return null;

  return (
    <div className="legend-panel">
      <div className="legend-header">
        <span className="legend-title">势力</span>
        <span className="legend-year">{year}年</span>
      </div>
      <div className="legend-list">
        {factionStats.map(({ name, count, color }) => (
          <div key={name} className="legend-item">
            <span
              className="legend-color-dot"
              style={{ backgroundColor: color }}
            />
            <span className="legend-faction-name">{name}</span>
            <span className="legend-count">{count}郡</span>
          </div>
        ))}
      </div>
    </div>
  );
}