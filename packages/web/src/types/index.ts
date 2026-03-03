// ===== GeoJSON 类型 =====
import type { FeatureCollection, Feature, Polygon, MultiPolygon, LineString, MultiLineString, Point } from 'geojson';

export interface CommanderyProperties {
  name: string;
  layer?: string;
  /** 所属州 */
  state?: string;
}

export interface StateProperties {
  name: string;
  commanderyCount: number;
  commanderies: string[];
}

export interface RiverProperties {
  name: string;
  type?: string;
}

export interface LabelProperties {
  name: string;
  type?: string;
}

export type CommanderyFeature = Feature<Polygon | MultiPolygon, CommanderyProperties>;
export type StateFeature = Feature<Polygon | MultiPolygon, StateProperties>;
export type RiverFeature = Feature<LineString | MultiLineString, RiverProperties>;
export type LakeFeature = Feature<Polygon | MultiPolygon, { name: string }>;
export type LabelFeature = Feature<Point, LabelProperties>;

export type CommanderyCollection = FeatureCollection<Polygon | MultiPolygon, CommanderyProperties>;
export type StateCollection = FeatureCollection<Polygon | MultiPolygon, StateProperties>;
export type RiverCollection = FeatureCollection<LineString | MultiLineString, RiverProperties>;
export type LakeCollection = FeatureCollection<Polygon | MultiPolygon, { name: string }>;

// ===== 势力数据类型 =====
export interface FactionYearData {
  year: number;
  factions: Record<string, string>; // commandery name → faction name
}

export interface FactionColors {
  [factionName: string]: string; // faction name → hex color
}

export interface FactionYearsInfo {
  years: number[];
  min: number;
  max: number;
}

// ===== 组件 Props =====
export interface MapViewProps {
  year: number;
  onRegionClick?: (name: string, faction: string) => void;
  onRegionHover?: (name: string | null, faction: string | null) => void;
}

export interface TimelineSliderProps {
  year: number;
  min: number;
  max: number;
  onChange: (year: number) => void;
  isPlaying: boolean;
  onPlayToggle: () => void;
}

export interface InfoPanelProps {
  regionName: string | null;
  factionName: string | null;
  year: number;
}

export interface LegendProps {
  factionColors: FactionColors;
  year: number;
}
