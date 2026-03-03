import { useState, useCallback } from 'react';
import MapView from '@/components/MapView';
import TimelineSlider from '@/components/TimelineSlider';
import Legend from '@/components/Legend';
import InfoPanel from '@/components/InfoPanel';
import { useGeoData, useFactionColors, useFactionData, usePreloadAllYears } from '@/hooks/useMapData';

function App() {
  const [year, setYear] = useState(190);
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [hoveredFaction, setHoveredFaction] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedFaction, setSelectedFaction] = useState<string | null>(null);

  // 数据加载
  const geoData = useGeoData();
  const factionColors = useFactionColors();
  const factionData = useFactionData(year);

  // 后台预加载所有年份
  usePreloadAllYears();

  const handleRegionHover = useCallback((name: string | null, faction: string | null) => {
    setHoveredRegion(name);
    setHoveredFaction(faction);
  }, []);

  const handleRegionClick = useCallback((name: string, faction: string) => {
    setSelectedRegion(name);
    setSelectedFaction(faction);
  }, []);

  const handleCloseInfoPanel = useCallback(() => {
    setSelectedRegion(null);
    setSelectedFaction(null);
  }, []);

  // 当前势力数据
  const currentFactions = factionData.data?.factions ?? null;

  // 获取 hover 势力颜色
  const hoveredColor = hoveredFaction && factionColors
    ? factionColors[hoveredFaction] || '#6c6c6c'
    : null;

  return (
    <div className="app-container">
      <header className="app-header">
        <h1>三国势力地图</h1>
      </header>

      <main className="app-main">
        {geoData.loading ? (
          <div className="loading-overlay">
            <div className="loading-spinner" />
            <p>正在加载地图数据…</p>
          </div>
        ) : geoData.error ? (
          <div className="error-overlay">
            <p>⚠ 数据加载失败</p>
            <p className="error-detail">{geoData.error}</p>
          </div>
        ) : (
          <MapView
            year={year}
            commanderies={geoData.commanderies}
            states={geoData.states}
            counties={geoData.counties}
            rivers={geoData.rivers}
            lakes={geoData.lakes}
            factions={currentFactions}
            factionColors={factionColors}
            onRegionHover={handleRegionHover}
            onRegionClick={handleRegionClick}
          />
        )}

        {/* 势力图例 */}
        <Legend
          factions={currentFactions}
          factionColors={factionColors}
          year={year}
        />

        {/* 信息面板 (点击郡时显示) */}
        <InfoPanel
          regionName={selectedRegion}
          factionName={selectedFaction}
          factionColors={factionColors}
          year={year}
          onClose={handleCloseInfoPanel}
        />

        {/* 悬浮信息提示 (增强: 带颜色圆点) */}
        {hoveredRegion && (
          <div className="hover-tooltip">
            {hoveredColor && (
              <span
                className="tooltip-color-dot"
                style={{ backgroundColor: hoveredColor }}
              />
            )}
            <span className="tooltip-name">{hoveredRegion}</span>
            {hoveredFaction && (
              <span className="tooltip-faction">{hoveredFaction}</span>
            )}
          </div>
        )}
      </main>

      <footer className="app-footer">
        <TimelineSlider year={year} onChange={setYear} />
      </footer>
    </div>
  );
}

export default App;