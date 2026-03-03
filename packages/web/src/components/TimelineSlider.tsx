import { useEffect, useRef, useCallback, useState } from 'react';

/** 三国重要年份刻度 */
const MILESTONES: Record<number, string> = {
  160: '延熹三年',
  168: '建宁元年',
  184: '黄巾起义',
  189: '董卓进京',
  190: '关东联军',
  196: '挟天子',
  200: '官渡之战',
  208: '赤壁之战',
  211: '西凉之战',
  214: '入蜀',
  219: '关羽北伐',
  220: '三国鼎立',
};

interface TimelineSliderProps {
  year: number;
  min?: number;
  max?: number;
  onChange: (year: number) => void;
}

export default function TimelineSlider({
  year,
  min = 160,
  max = 220,
  onChange,
}: TimelineSliderProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const yearRef = useRef(year);
  yearRef.current = year;

  // 清除定时器
  const stopTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  // 播放/暂停切换
  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (prev) {
        // 暂停
        stopTimer();
        return false;
      } else {
        // 播放
        intervalRef.current = setInterval(() => {
          let next = yearRef.current + 1;
          if (next > max) next = min;
          onChange(next);
        }, 1000);
        return true;
      }
    });
  }, [min, max, onChange, stopTimer]);

  // 组件卸载时清理
  useEffect(() => {
    return () => stopTimer();
  }, [stopTimer]);

  // 拖动滑块时暂停播放
  const handleSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (isPlaying) {
        stopTimer();
        setIsPlaying(false);
      }
      onChange(Number(e.target.value));
    },
    [isPlaying, onChange, stopTimer],
  );

  // 计算进度百分比
  const progress = ((year - min) / (max - min)) * 100;

  // 获取当前年份的里程碑文字
  const milestone = MILESTONES[year] || '';

  return (
    <div className="timeline-container">
      {/* 播放按钮 */}
      <button
        className="timeline-play-btn"
        onClick={togglePlay}
        title={isPlaying ? '暂停' : '播放'}
      >
        {isPlaying ? '⏸' : '▶'}
      </button>

      {/* 年份显示 */}
      <div className="timeline-year-display">
        <span className="timeline-year-number">公元 {year} 年</span>
        {milestone && <span className="timeline-milestone">{milestone}</span>}
      </div>

      {/* 滑块区域 */}
      <div className="timeline-track-wrapper">
        {/* 刻度标记 */}
        <div className="timeline-ticks">
          {Object.entries(MILESTONES).map(([y, label]) => {
            const pos = ((Number(y) - min) / (max - min)) * 100;
            const isCurrent = Number(y) === year;
            return (
              <div
                key={y}
                className={`timeline-tick ${isCurrent ? 'active' : ''}`}
                style={{ left: `${pos}%` }}
                onClick={() => {
                  if (isPlaying) { stopTimer(); setIsPlaying(false); }
                  onChange(Number(y));
                }}
                title={`${y}年 — ${label}`}
              >
                <div className="tick-mark" />
                <span className="tick-label">{y}</span>
              </div>
            );
          })}
        </div>

        {/* 进度条底层 */}
        <div className="timeline-track">
          <div
            className="timeline-progress"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* 原生 range input (透明叠加, 保持可拖拽) */}
        <input
          type="range"
          min={min}
          max={max}
          value={year}
          onChange={handleSliderChange}
          className="timeline-range-input"
        />
      </div>
    </div>
  );
}