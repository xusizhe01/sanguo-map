import type { FactionColors } from '@/types';

interface InfoPanelProps {
  regionName: string | null;
  factionName: string | null;
  factionColors: FactionColors | null;
  year: number;
  onClose: () => void;
}

export default function InfoPanel({
  regionName,
  factionName,
  factionColors,
  year,
  onClose,
}: InfoPanelProps) {
  if (!regionName) return null;

  const factionColor = factionName && factionColors
    ? factionColors[factionName] || '#6c6c6c'
    : '#6c6c6c';

  return (
    <div className="info-panel">
      <div className="info-panel-header">
        <h3 className="info-panel-title">{regionName}</h3>
        <button className="info-panel-close" onClick={onClose} title="关闭">
          ✕
        </button>
      </div>
      <div className="info-panel-body">
        <div className="info-row">
          <span className="info-label">年份</span>
          <span className="info-value">公元 {year} 年</span>
        </div>
        <div className="info-row">
          <span className="info-label">势力</span>
          <span className="info-value">
            <span
              className="info-faction-dot"
              style={{ backgroundColor: factionColor }}
            />
            {factionName || '未知'}
          </span>
        </div>
      </div>
    </div>
  );
}