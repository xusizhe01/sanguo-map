import { useEffect, useRef, useCallback } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { FeatureCollection } from 'geojson';
import type { MapViewProps, CommanderyCollection, StateCollection, RiverCollection, LakeCollection, FactionColors } from '@/types';

/** 地图中心: 中国中部 (约洛阳) */
const DEFAULT_CENTER: [number, number] = [110.5, 33.5];
const DEFAULT_ZOOM = 4.5;

/** 字体 glyph PBF 源 — 使用公开的 CJK 字体服务 */
const GLYPHS_URL = 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf';
/** MapLibre demo 字体中可用的字体名 */
const MAP_FONT = 'Open Sans Semibold';

/** 空白底图样式 (无瓦片, 纯色背景, 配置 glyphs) */
const EMPTY_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  name: 'sanguo-blank',
  glyphs: GLYPHS_URL,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: {
        'background-color': '#1a1510',
      },
    },
  ],
};

interface Props extends MapViewProps {
  commanderies: CommanderyCollection | null;
  states: StateCollection | null;
  counties: FeatureCollection | null;
  rivers: RiverCollection | null;
  lakes: LakeCollection | null;
  factions: Record<string, string> | null; // commandery → faction
  factionColors: FactionColors | null;
}

export default function MapView({
  year,
  commanderies,
  states,
  counties,
  rivers,
  lakes,
  factions,
  factionColors,
  onRegionClick,
  onRegionHover,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const sourcesAdded = useRef(false);

  /** 保存最新的 props 引用，以供 addSources 回调使用 */
  const factionsRef = useRef(factions);
  const factionColorsRef = useRef(factionColors);
  factionsRef.current = factions;
  factionColorsRef.current = factionColors;

  // ---------- 着色核心函数 (可复用) ----------
  const applyFactionColors = useCallback(() => {
    const map = mapRef.current;
    if (!map || !sourcesAdded.current) return;

    const fc = factionsRef.current;
    const colors = factionColorsRef.current;
    if (!fc || !colors) return;

    // ---- 郡级 match 表达式 (用 factionKey 匹配势力数据键) ----
    const pairs: string[] = [];
    for (const [commandery, faction] of Object.entries(fc)) {
      pairs.push(commandery, colors[faction] || '#3a3228');
    }
    if (pairs.length === 0) return;

    const cmdExpr = ['match', ['get', 'factionKey'], ...pairs, '#3a3228'] as unknown as maplibregl.ExpressionSpecification;

    try {
      map.setPaintProperty('commanderies-fill', 'fill-color', cmdExpr);
    } catch { /* 图层可能尚未就绪 */ }

    // ---- 州级着色 (按各州内郡的多数势力) ----
    try {
      // 统计每州的多数势力
      const stateOwners = new Map<string, Map<string, number>>();
      const src = map.getSource('commanderies-src') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        // 从 commanderies GeoJSON 中读 state 字段
        const geoData = (src as any)._data as GeoJSON.FeatureCollection | undefined;
        if (geoData?.features) {
          for (const f of geoData.features) {
            const fKey = (f.properties as any)?.factionKey as string;
            const sName = (f.properties as any)?.state as string;
            if (!fKey || !sName) continue;
            const faction = fc[fKey];
            if (!faction) continue;
            if (!stateOwners.has(sName)) stateOwners.set(sName, new Map());
            const counts = stateOwners.get(sName)!;
            counts.set(faction, (counts.get(faction) || 0) + 1);
          }
        }
      }

      const statePairs: string[] = [];
      for (const [stateName, counts] of stateOwners) {
        let maxFaction = '';
        let maxCount = 0;
        for (const [faction, count] of counts) {
          if (count > maxCount) { maxFaction = faction; maxCount = count; }
        }
        if (maxFaction) statePairs.push(stateName, colors[maxFaction] || '#2a2318');
      }

      if (statePairs.length > 0) {
        const stateExpr = ['match', ['get', 'name'], ...statePairs, '#2a2318'] as unknown as maplibregl.ExpressionSpecification;
        map.setPaintProperty('states-fill', 'fill-color', stateExpr);
      }
    } catch { /* 州级着色非关键 */ }
  }, []);

  // ===== 初始化地图 =====
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: EMPTY_STYLE,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      minZoom: 3,
      maxZoom: 10,
      attributionControl: false,
      antialias: true,
    });

    // 添加导航控件
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      sourcesAdded.current = false;
    };
  }, []);

  // ===== 加载 GeoJSON 数据到地图 =====
  useEffect(() => {
    const map = mapRef.current;
    if (!map || sourcesAdded.current) return;
    if (!commanderies || !states || !rivers || !lakes) return;

    const addSources = () => {
      if (sourcesAdded.current) return;

      // --- 数据源 ---
      map.addSource('states-src', { type: 'geojson', data: states });
      map.addSource('commanderies-src', { type: 'geojson', data: commanderies });
      map.addSource('rivers-src', { type: 'geojson', data: rivers });
      map.addSource('lakes-src', { type: 'geojson', data: lakes });

      // --- 州级填充 (最低层) ---
      map.addLayer({
        id: 'states-fill',
        type: 'fill',
        source: 'states-src',
        paint: {
          'fill-color': '#2a2318',
          'fill-opacity': 0.3,
        },
        maxzoom: 6,
      });

      // 州边界外发光 (更宽更模糊的底层)
      map.addLayer({
        id: 'states-border-glow',
        type: 'line',
        source: 'states-src',
        paint: {
          'line-color': '#c4a35a',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            3, 4,
            6, 8,
          ],
          'line-opacity': 0.15,
          'line-blur': 4,
        },
        maxzoom: 8,
      });

      // 州边界主线 (虚线)
      map.addLayer({
        id: 'states-border',
        type: 'line',
        source: 'states-src',
        paint: {
          'line-color': '#c4a35a',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            3, 1.5,
            6, 2.5,
          ],
          'line-opacity': 0.8,
          'line-dasharray': [4, 2],
        },
        maxzoom: 8,
      });

      map.addLayer({
        id: 'states-label',
        type: 'symbol',
        source: 'states-src',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            3, 12,
            6, 18,
          ],
          'text-font': [MAP_FONT],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#c4a35a',
          'text-halo-color': '#1a1510',
          'text-halo-width': 2,
        },
        maxzoom: 6.5,
      });

      // --- 郡级填充 (主层) ---
      map.addLayer({
        id: 'commanderies-fill',
        type: 'fill',
        source: 'commanderies-src',
        paint: {
          'fill-color': '#3a3228',
          'fill-opacity': [
            'interpolate', ['linear'], ['zoom'],
            3, 0.5,
            5, 0.75,
            7, 0.9,
          ],
        },
      });

      map.addLayer({
        id: 'commanderies-border',
        type: 'line',
        source: 'commanderies-src',
        paint: {
          'line-color': '#8a7a5c',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            3, 0.3,
            5, 0.8,
            8, 1.5,
          ],
          'line-opacity': 0.7,
        },
      });

      map.addLayer({
        id: 'commanderies-label',
        type: 'symbol',
        source: 'commanderies-src',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            5, 8,
            7, 12,
            9, 16,
          ],
          'text-font': [MAP_FONT],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#e8d5b0',
          'text-halo-color': '#1a1510',
          'text-halo-width': 1.5,
        },
        minzoom: 5,
      });

      // --- 县级点位 (高 zoom 才显示) ---
      if (counties) {
        map.addSource('counties-src', { type: 'geojson', data: counties });

        map.addLayer({
          id: 'counties-fill',
          type: 'fill',
          source: 'counties-src',
          paint: {
            'fill-color': '#b8a47c',
            'fill-opacity': 0.4,
          },
          minzoom: 7,
        });

        map.addLayer({
          id: 'counties-border',
          type: 'line',
          source: 'counties-src',
          paint: {
            'line-color': '#8a7a5c',
            'line-width': 0.8,
            'line-opacity': 0.6,
          },
          minzoom: 7,
        });

        map.addLayer({
          id: 'counties-label',
          type: 'symbol',
          source: 'counties-src',
          layout: {
            'text-field': ['get', 'name'],
            'text-size': [
              'interpolate', ['linear'], ['zoom'],
              7, 8,
              9, 11,
            ],
            'text-font': [MAP_FONT],
            'text-allow-overlap': false,
            'text-offset': [0, 1.2],
          },
          paint: {
            'text-color': '#8a7a5c',
            'text-halo-color': '#1a1510',
            'text-halo-width': 1,
          },
          minzoom: 7.5,
        });
      }

      // --- 高亮层 (hover) ---
      map.addLayer({
        id: 'commanderies-highlight',
        type: 'line',
        source: 'commanderies-src',
        paint: {
          'line-color': '#ffd700',
          'line-width': 3,
          'line-opacity': 0.9,
        },
        filter: ['==', 'name', ''],
      });

      // --- 湖泊 ---
      map.addLayer({
        id: 'lakes-fill',
        type: 'fill',
        source: 'lakes-src',
        paint: {
          'fill-color': '#1e3a4a',
          'fill-opacity': 0.6,
        },
      });

      map.addLayer({
        id: 'lakes-border',
        type: 'line',
        source: 'lakes-src',
        paint: {
          'line-color': '#2a6a8a',
          'line-width': 1,
          'line-opacity': 0.5,
        },
      });

      // --- 河流 ---
      map.addLayer({
        id: 'rivers-line',
        type: 'line',
        source: 'rivers-src',
        paint: {
          'line-color': '#2a6a8a',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            3, 1,
            6, 2,
            9, 3,
          ],
          'line-opacity': 0.7,
        },
      });

      sourcesAdded.current = true;

      // ★ 关键: 图层创建完毕后立即着色 (解决首次加载时序问题)
      applyFactionColors();
    };

    if (map.isStyleLoaded()) {
      addSources();
    } else {
      map.on('load', addSources);
    }
  }, [commanderies, states, counties, rivers, lakes, applyFactionColors]);

  // ===== 年份 / 势力变更时重新着色 =====
  useEffect(() => {
    applyFactionColors();
  }, [factions, factionColors, applyFactionColors]);

  // ===== 交互事件 =====
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    let hoveredName: string | null = null;

    const onMouseMove = (e: maplibregl.MapMouseEvent) => {
      if (!sourcesAdded.current) return;
      const features = map.queryRenderedFeatures(e.point, { layers: ['commanderies-fill'] });

      if (features.length > 0) {
        const name = features[0].properties?.name as string;
        const fKey = features[0].properties?.factionKey as string;
        map.getCanvas().style.cursor = 'pointer';

        if (name !== hoveredName) {
          hoveredName = name;
          map.setFilter('commanderies-highlight', ['==', 'name', name]);
          const faction = factions?.[fKey] || null;
          onRegionHover?.(name, faction);
        }
      } else {
        map.getCanvas().style.cursor = '';
        if (hoveredName) {
          hoveredName = null;
          map.setFilter('commanderies-highlight', ['==', 'name', '']);
          onRegionHover?.(null, null);
        }
      }
    };

    const onClick = (e: maplibregl.MapMouseEvent) => {
      if (!sourcesAdded.current) return;
      const features = map.queryRenderedFeatures(e.point, { layers: ['commanderies-fill'] });
      if (features.length > 0) {
        const name = features[0].properties?.name as string;
        const fKey = features[0].properties?.factionKey as string;
        const faction = factions?.[fKey] || '未知';
        onRegionClick?.(name, faction);
      }
    };

    map.on('mousemove', onMouseMove);
    map.on('click', onClick);

    return () => {
      map.off('mousemove', onMouseMove);
      map.off('click', onClick);
    };
  }, [factions, onRegionClick, onRegionHover]);

  return (
    <div
      ref={containerRef}
      className="map-container"
      style={{ width: '100%', height: '100%' }}
    />
  );
}
