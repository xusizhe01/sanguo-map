import { useState, useEffect, useRef, useCallback } from 'react';
import { fetchJSON } from '@/lib/api';
import type { FeatureCollection } from 'geojson';
import type {
  CommanderyCollection,
  StateCollection,
  RiverCollection,
  LakeCollection,
  FactionYearData,
  FactionColors,
} from '@/types';

// ===== 全局缓存 (跨 Hook 共享) =====
const factionCache = new Map<number, FactionYearData>();

// ===== 静态地理数据 (只加载一次) =====

interface GeoData {
  commanderies: CommanderyCollection | null;
  states: StateCollection | null;
  counties: FeatureCollection | null;
  rivers: RiverCollection | null;
  lakes: LakeCollection | null;
  loading: boolean;
  error: string | null;
}

export function useGeoData(): GeoData {
  const [data, setData] = useState<GeoData>({
    commanderies: null,
    states: null,
    counties: null,
    rivers: null,
    lakes: null,
    loading: true,
    error: null,
  });
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;

    Promise.all([
      fetchJSON<CommanderyCollection>('/geo/commanderies'),
      fetchJSON<StateCollection>('/geo/states'),
      fetchJSON<FeatureCollection>('/geo/counties'),
      fetchJSON<RiverCollection>('/geo/rivers'),
      fetchJSON<LakeCollection>('/geo/lakes'),
    ])
      .then(([commanderies, states, counties, rivers, lakes]) => {
        setData({
          commanderies,
          states,
          counties,
          rivers,
          lakes,
          loading: false,
          error: null,
        });
      })
      .catch((err) => {
        setData((prev) => ({
          ...prev,
          loading: false,
          error: err instanceof Error ? err.message : '加载地理数据失败',
        }));
      });
  }, []);

  return data;
}

// ===== 势力颜色 (只加载一次) =====

export function useFactionColors(): FactionColors | null {
  const [colors, setColors] = useState<FactionColors | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;

    fetchJSON<FactionColors>('/factions/colors').then(setColors).catch(console.error);
  }, []);

  return colors;
}

// ===== 年份势力数据 (年份变化时重新加载, 使用全局缓存) =====

interface FactionData {
  data: FactionYearData | null;
  loading: boolean;
}

export function useFactionData(year: number): FactionData {
  const [state, setState] = useState<FactionData>({ data: null, loading: true });

  const loadYear = useCallback(async (y: number) => {
    // 优先从全局缓存获取
    if (factionCache.has(y)) {
      setState({ data: factionCache.get(y)!, loading: false });
      return;
    }

    setState((prev) => ({ ...prev, loading: true }));

    try {
      const result = await fetchJSON<FactionYearData>(`/factions?year=${y}`);
      factionCache.set(y, result);
      setState({ data: result, loading: false });
    } catch {
      setState((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    loadYear(year);
  }, [year, loadYear]);

  return state;
}

// ===== 预加载所有年份 (后台, 写入全局缓存) =====
export function usePreloadAllYears() {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    // 延迟 2 秒后开始后台预加载
    const timer = setTimeout(async () => {
      for (let y = 160; y <= 220; y++) {
        if (factionCache.has(y)) continue; // 已缓存则跳过
        try {
          const result = await fetchJSON<FactionYearData>(`/factions?year=${y}`);
          factionCache.set(y, result);
        } catch {
          // 忽略预加载错误
        }
        // 每个请求间隔 50ms 避免过载
        await new Promise((r) => setTimeout(r, 50));
      }
    }, 2000);

    return () => clearTimeout(timer);
  }, []);
}