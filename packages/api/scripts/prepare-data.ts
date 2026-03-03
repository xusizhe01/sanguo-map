/**
 * 三国地图数据预处理脚本
 * 
 * 功能：
 * 1. 拆分 GeoJSON 为郡级、县级、河流、湖泊
 * 2. 解析势力表 Excel，展开为逐年（160-220）键帧映射
 * 3. 用 Turf.js union 合并同州各郡多边形，生成州级边界
 * 4. 生成势力颜色映射表
 * 
 * 输出到 packages/api/data/ 目录
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';
import * as turf from '@turf/turf';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const GEOJSON_PATH = path.resolve(__dirname, '..', '..', '..', 'raw-data', '160-220最终版.geojson');
const EXCEL_PATH = path.resolve(__dirname, '..', '..', '..', 'raw-data', '势力表.xlsx');

// 确保输出目录存在
if (!existsSync(DATA_DIR)) {
  mkdirSync(DATA_DIR, { recursive: true });
}

/* ================================================================
 * 第一部分：GeoJSON 拆分
 * ================================================================ */

interface GeoFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: {
    type: string;
    coordinates: unknown;
  };
}

interface FeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

function loadGeoJSON(): FeatureCollection {
  console.log('📂 加载 GeoJSON...');
  const raw = readFileSync(GEOJSON_PATH, 'utf8');
  return JSON.parse(raw);
}

function getLayer(f: GeoFeature): string {
  return String((f.properties?.layer) ?? '');
}

function getName(f: GeoFeature): string {
  return String((f.properties?.name) ?? '');
}

/** 从 layer 属性中提取州名（去掉郡/县/郡名/小河流等后缀） */
function extractState(layer: string): string | null {
  // 匹配 "XX州郡"、"XX州县"、"XX州郡名"、"XX州小河流"、"XX州中河流" 等
  // 特殊处理：司隶/司州 (必须在通用匹配前)
  if (layer.startsWith('司隶') || layer.startsWith('司州')) return '司隶';
  const match = layer.match(/^(.+?州)/);
  if (match) return match[1];
  return null;
}

/** 判断是否为河流要素 */
function isRiver(f: GeoFeature): boolean {
  const layer = getLayer(f);
  if (/河流|小河流|中河流|长江|黄河|浿水支流/.test(layer)) return true;
  // 无 layer 的河流要素
  if (!layer) {
    const name = getName(f);
    return /河水|浿水|鬱水|长江/.test(name);
  }
  return false;
}

/** 判断是否为湖泊/沼泽 */
function isLake(f: GeoFeature): boolean {
  const layer = getLayer(f);
  return /湖泊|沼泽/.test(layer);
}

/** 判断是否为县级要素 */
function isCounty(f: GeoFeature): boolean {
  const layer = getLayer(f);
  return layer.includes('县');
}

/** 
 * 判断是否为郡级要素 — 使用「郡名」图层！
 * 根因: 原始 GeoJSON 中「郡」图层只有微型标记点(0.005°×0.005°, 21pts)，
 * 真正的行政区划多边形在「郡名」图层(1-7°, 100-400pts)。
 */
function isCommandery(f: GeoFeature): boolean {
  const layer = getLayer(f);
  // ★ 使用"郡名"图层作为真正的行政区边界
  return layer.includes('郡名');
}

/** 判断是否为旧的微型标记点（原「郡」图层，现在仅用于治所点位参考） */
function isCommanderyMarker(f: GeoFeature): boolean {
  const layer = getLayer(f);
  if (layer === '国都郡') return true;
  if (layer.includes('郡') && !layer.includes('郡名') && !layer.includes('县')) return true;
  return false;
}

function splitGeoJSON(geo: FeatureCollection) {
  console.log(`📊 总要素数: ${geo.features.length}`);

  const commanderies: GeoFeature[] = [];
  const counties: GeoFeature[] = [];
  const rivers: GeoFeature[] = [];
  const lakes: GeoFeature[] = [];
  const commanderyLabels: GeoFeature[] = [];
  const unclassified: GeoFeature[] = [];

  for (const f of geo.features) {
    if (isRiver(f)) {
      rivers.push(f);
    } else if (isLake(f)) {
      lakes.push(f);
    } else if (isCounty(f)) {
      counties.push(f);
    } else if (isCommandery(f)) {
      commanderies.push(f);
    } else if (isCommanderyMarker(f)) {
      commanderyLabels.push(f);  // 旧的微型标记点，归入 labels
    } else {
      unclassified.push(f);
    }
  }

  console.log(`  郡级行政区: ${commanderies.length}`);
  console.log(`  县级行政区: ${counties.length}`);
  console.log(`  河流: ${rivers.length}`);
  console.log(`  湖泊/沼泽: ${lakes.length}`);
  console.log(`  郡名标签: ${commanderyLabels.length}`);
  console.log(`  未分类: ${unclassified.length}`);

  return { commanderies, counties, rivers, lakes, commanderyLabels, unclassified };
}

/* ================================================================
 * 第二部分：州级边界生成（Turf.js union）
 * ================================================================ */

/** 从郡级要素中推断所属州 */
function groupByState(commanderies: GeoFeature[]): Map<string, GeoFeature[]> {
  const stateMap = new Map<string, GeoFeature[]>();

  for (const f of commanderies) {
    const layer = getLayer(f);
    const state = extractState(layer);
    if (!state) {
      // 国都郡归入司隶
      if (layer === '国都郡') {
        if (!stateMap.has('司隶')) stateMap.set('司隶', []);
        stateMap.get('司隶')!.push(f);
      }
      continue;
    }
    if (!stateMap.has(state)) stateMap.set(state, []);
    stateMap.get(state)!.push(f);
  }

  return stateMap;
}

function generateStateBoundaries(commanderies: GeoFeature[]): FeatureCollection {
  console.log('\n🗺️  生成州级边界...');
  const stateMap = groupByState(commanderies);
  const stateFeatures: GeoFeature[] = [];

  for (const [stateName, features] of stateMap) {
    console.log(`  ${stateName}: ${features.length} 个郡`);

    try {
      // 将所有郡的多边形合并为一个
      let merged: turf.Feature<turf.Polygon | turf.MultiPolygon> | null = null;

      for (const f of features) {
        const geom = f.geometry;
        if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) continue;

        const current = turf.feature(geom as turf.Polygon | turf.MultiPolygon);

        if (!merged) {
          merged = current;
        } else {
          try {
            const result = turf.union(
              turf.featureCollection([merged, current])
            );
            if (result) merged = result;
          } catch (e) {
            // union 失败时保留已合并的部分
            console.warn(`    ⚠️ ${stateName} union 部分失败，跳过一个郡`);
          }
        }
      }

      if (merged) {
        stateFeatures.push({
          type: 'Feature',
          properties: {
            name: stateName,
            type: 'state',
            commanderyCount: features.length,
          },
          geometry: merged.geometry as GeoFeature['geometry'],
        });
      }
    } catch (e) {
      console.error(`  ❌ ${stateName} 州级边界生成失败:`, e);
    }
  }

  console.log(`  ✅ 生成 ${stateFeatures.length} 个州级边界`);

  return {
    type: 'FeatureCollection',
    features: stateFeatures,
  };
}

/* ================================================================
 * 第三部分：势力表 Excel 解析与逐年展开
 * ================================================================ */

interface TimelineSegment {
  startYear: number;
  endYear: number;
  faction: string;
}

/** 解析时间线字符串，如 "(160-189)朝廷，(189-191)董卓" */
function parseTimeline(text: string): TimelineSegment[] {
  const segments: TimelineSegment[] = [];
  // 匹配 (年份-年份)势力名 或 (单一年份)势力名
  const regex = /\((\d+)(?:-(\d+))?\)([^,，(]+)/g;
  let match;

  while ((match = regex.exec(text)) !== null) {
    const startYear = parseInt(match[1], 10);
    const endYear = match[2] ? parseInt(match[2], 10) : startYear;
    // 清理势力名：取斜杠前部分，去掉括号注释
    let faction = match[3].trim();
    // 去掉尾部的括号注释如 (许都)、(羁縻) 等
    faction = faction.replace(/\([^)]*\)/g, '').trim();
    // 取斜杠前的主势力名
    faction = faction.split('/')[0].trim();

    if (faction) {
      segments.push({ startYear, endYear, faction });
    }
  }

  return segments;
}

/** 从郡名中提取可匹配 GeoJSON name 的核心名称 */
function extractCommanderyCoreName(rawName: string): string[] {
  // 去掉括号注释，如 "河南尹 (洛阳)" → "河南尹"
  let clean = rawName.replace(/\s*\([^)]*\)/g, '').trim();
  // 处理斜杠分隔的多个名称
  const names = clean.split('/').map(n => n.trim()).filter(Boolean);
  return names;
}

function parseExcelFactions(): {
  factionYears: Record<string, Record<string, string>>;
  stateMapping: Record<string, string>;
} {
  console.log('\n📋 解析势力表 Excel...');
  const wb = XLSX.readFile(EXCEL_PATH);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows: (string | null)[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });

  // 逐年映射: { "190": { "河南尹": "董卓", "河内": "王匡", ... }, ... }
  const factionYears: Record<string, Record<string, string>> = {};
  // 郡→州映射
  const stateMapping: Record<string, string> = {};

  let currentState = '';

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length < 3) continue;

    // 更新当前州
    const stateCell = row[0];
    if (stateCell && typeof stateCell === 'string') {
      const stateMatch = stateCell.match(/【(.+?)】/);
      if (stateMatch) {
        currentState = stateMatch[1];
      }
    }

    const commanderyRaw = row[1];
    const timelineRaw = row[2];

    if (!commanderyRaw || !timelineRaw) continue;

    const names = extractCommanderyCoreName(String(commanderyRaw));
    const segments = parseTimeline(String(timelineRaw));

    // 对每个名称建立映射
    for (const name of names) {
      stateMapping[name] = currentState;

      // 展开为逐年
      for (const seg of segments) {
        for (let y = seg.startYear; y <= Math.min(seg.endYear, 220); y++) {
          const yearKey = String(y);
          if (!factionYears[yearKey]) factionYears[yearKey] = {};
          factionYears[yearKey][name] = seg.faction;
        }
      }
    }
  }

  const yearCount = Object.keys(factionYears).length;
  const sampleYear = factionYears['190'];
  const commanderyCount = sampleYear ? Object.keys(sampleYear).length : 0;
  console.log(`  ✅ 展开为 ${yearCount} 个年份，每年约 ${commanderyCount} 条郡级归属`);

  return { factionYears, stateMapping };
}

/* ================================================================
 * 第四部分：势力颜色映射
 * ================================================================ */

function generateFactionColors(factionYears: Record<string, Record<string, string>>): Record<string, string> {
  // 收集所有出现过的势力名
  const allFactions = new Set<string>();
  for (const yearData of Object.values(factionYears)) {
    for (const faction of Object.values(yearData)) {
      allFactions.add(faction);
    }
  }

  console.log(`\n🎨 发现 ${allFactions.size} 个势力:`);

  // 预定义核心势力颜色
  const predefined: Record<string, string> = {
    '朝廷': '#d4a84b',
    '汉': '#d4a84b',
    '曹操': '#4a90d9',
    '袁绍': '#9b59b6',
    '袁术': '#e67e22',
    '刘备': '#e85d5d',
    '孙策': '#5cb85c',
    '孙权': '#5cb85c',
    '刘表': '#8B4513',
    '刘焉': '#CD853F',
    '刘璋': '#CD853F',
    '董卓': '#8B0000',
    '吕布': '#FF6347',
    '公孙瓒': '#00CED1',
    '公孙度': '#008B8B',
    '公孙康': '#008B8B',
    '公孙恭': '#008B8B',
    '张鲁': '#DDA0DD',
    '马腾': '#DAA520',
    '韩遂': '#B8860B',
    '陶谦': '#90EE90',
    '张绣': '#BC8F8F',
    '士燮': '#2E8B57',
    '袁谭': '#8E44AD',
    '袁熙': '#7D3C98',
    '袁尚': '#6C3483',
    '诸葛亮': '#e85d5d',
    '周瑜': '#5cb85c',
  };

  // 灰色系保留给无明确势力的情况
  const neutralColors = [
    '#6c6c6c', '#7f8c8d', '#95a5a6', '#bdc3c7',
    '#a0a0a0', '#808080', '#999999', '#b0b0b0',
  ];

  const colors: Record<string, string> = {};
  let neutralIdx = 0;

  for (const faction of allFactions) {
    if (predefined[faction]) {
      colors[faction] = predefined[faction];
    } else {
      // 对于未知势力分配灰/中性色
      colors[faction] = neutralColors[neutralIdx % neutralColors.length];
      neutralIdx++;
    }
  }

  // 打印势力列表
  for (const [faction, color] of Object.entries(colors)) {
    console.log(`  ${faction}: ${color}`);
  }

  return colors;
}

/* ================================================================
 * 第五部分：GeoJSON 属性增强（给郡级要素添加州名和归一化名称）
 * ================================================================ */

/**
 * GeoJSON 郡名图层 name → 势力表键名 的手工映射表
 * 处理异体字、别名等无法自动匹配的情况
 */
const GEO_NAME_TO_FACTION_KEY: Record<string, string> = {
  // 异体字/别名
  '琅琊国': '琅邪',
  '济南国': '济南',
  '陈留国': '陈留郡',
  '任城国': '任城',
  '东平国': '东郡',     // 东平国在某些年份归入东郡
  '济北国': '济阴',     // 济北国在某些年份归入济阴
  '彭城国': '彭城',
  '中山国': '中山',
  '河间国': '河间',
  '安平国': '安平',
  '淮南': '九江郡',     // 淮南郡 = 九江郡
  '京兆尹': '京兆',
  '左扶风': '右扶风',   // GeoJSON 写作"左扶风"，势力表写"右扶风"
  '益郡': '益州郡',     // 简写
  '谯郡': '沛国',       // 谯郡 = 沛国的后期名称
  // 缺后缀的情况
  '勃海': '勃海郡',
  '平原': '平原郡',
  '太原': '太原郡',
  '上党': '上党郡',
  '南海': '苍梧郡',     // 南海郡在势力表中归入苍梧
  '武陵': '武陵郡',
  '东莱': '东莱郡',
  '河内': '河内郡',
  '弘农': '弘农郡',
  '广陵': '广陵郡',
  '泰山': '泰山郡',
  '汉中': '汉中郡',
  '武都': '汉中郡',     // 武都郡在势力表中可能归入汉中
  '蜀郡属国': '蜀郡',
  '敦煌': '酒泉',       // 敦煌在某些时段归入酒泉
  '南阳': '南阳郡',
  '南郡': '南郡',
  '会稽': '会稽郡',
  '豫章': '豫章郡',
  '庐江': '庐江郡',
  '江夏': '江夏郡',
  '丹阳': '丹阳郡',
  '颍川': '颍川郡',
  '汝南': '汝南郡',
  '河东': '河东郡',
  '苍梧': '苍梧郡',
  '金城': '陇西',       // 金城郡在势力表中归入陇西
  '安定': '右扶风',     // 安定郡在势力表中归入右扶风
  '乐浪': '辽东郡',     // 乐浪归入辽东
  // 交州特殊
  '合浦': '苍梧郡',
  '郁林': '苍梧郡',
  '日南': '九真',
};

/** 去掉郡/国/尹等行政后缀，提取核心名 */
function stripSuffix(name: string): string {
  return name.replace(/(郡|国|尹|属国)$/g, '');
}

function enhanceCommanderies(
  commanderies: GeoFeature[],
  stateMapping: Record<string, string>,
): GeoFeature[] {
  console.log('\n🔗 增强郡级要素属性 (郡名图层 → 势力表键名)...');

  const factionNames = Object.keys(stateMapping);
  // 构建去后缀索引: "勃海" → "勃海郡" (势力表键名)
  const strippedIndex = new Map<string, string>();
  for (const fn of factionNames) {
    strippedIndex.set(stripSuffix(fn), fn);
  }

  const geoNameToFactionName: Record<string, string> = {};
  const unmatchedNames: string[] = [];

  for (const f of commanderies) {
    const geoName = getName(f);
    const layer = getLayer(f);
    const state = extractState(layer) || '';

    let matchedName = '';

    // 1. 手工映射表 (优先级最高)
    if (GEO_NAME_TO_FACTION_KEY[geoName]) {
      matchedName = GEO_NAME_TO_FACTION_KEY[geoName];
    }
    // 2. 直接匹配
    else if (factionNames.includes(geoName)) {
      matchedName = geoName;
    }
    // 3. 去后缀匹配: "勃海" ↔ "勃海郡"
    else {
      const geoCore = stripSuffix(geoName);
      if (strippedIndex.has(geoCore)) {
        matchedName = strippedIndex.get(geoCore)!;
      } else {
        // 4. 反向: 势力表名去后缀后看是否等于 GeoJSON 名
        for (const fn of factionNames) {
          if (stripSuffix(fn) === geoName) {
            matchedName = fn;
            break;
          }
        }
      }
    }

    // 5. 最后的模糊包含匹配
    if (!matchedName) {
      for (const fn of factionNames) {
        if (geoName.length >= 2 && fn.length >= 2) {
          if (fn.startsWith(geoName) || geoName.startsWith(fn)) {
            matchedName = fn;
            break;
          }
        }
      }
    }

    f.properties = {
      ...f.properties,
      state: state,
      factionKey: matchedName || geoName,
    };

    if (matchedName) {
      geoNameToFactionName[geoName] = matchedName;
    } else {
      unmatchedNames.push(`${geoName} (${layer})`);
    }
  }

  const matched = Object.keys(geoNameToFactionName).length;
  console.log(`  ✅ 匹配成功 ${matched}/${commanderies.length} 个郡`);
  if (unmatchedNames.length > 0) {
    console.log(`  ⚠️ 未匹配 ${unmatchedNames.length} 个:`);
    unmatchedNames.forEach(n => console.log(`    - ${n}`));
  }

  // 打印匹配表供调试
  console.log('  📋 匹配明细:');
  for (const [geo, faction] of Object.entries(geoNameToFactionName)) {
    if (geo !== faction) console.log(`    ${geo} → ${faction}`);
  }

  return commanderies;
}

/* ================================================================
 * 主流程
 * ================================================================ */

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('  三国地图数据预处理');
  console.log('═══════════════════════════════════════\n');

  // 1. 加载和拆分 GeoJSON
  const geo = loadGeoJSON();
  const { commanderies, counties, rivers, lakes } = splitGeoJSON(geo);

  // 2. 解析势力表
  const { factionYears, stateMapping } = parseExcelFactions();

  // 3. 增强郡级要素
  const enhancedCommanderies = enhanceCommanderies(commanderies, stateMapping);

  // 4. 生成州级边界
  const states = generateStateBoundaries(enhancedCommanderies);

  // 5. 生成势力颜色
  const factionColors = generateFactionColors(factionYears);

  // 6. 写入文件
  console.log('\n💾 写入数据文件...');

  const outputs = [
    { name: 'commanderies.geojson', data: { type: 'FeatureCollection', features: enhancedCommanderies } },
    { name: 'counties.geojson', data: { type: 'FeatureCollection', features: counties } },
    { name: 'rivers.geojson', data: { type: 'FeatureCollection', features: rivers } },
    { name: 'lakes.geojson', data: { type: 'FeatureCollection', features: lakes } },
    { name: 'states.geojson', data: states },
    { name: 'faction-years.json', data: factionYears },
    { name: 'faction-colors.json', data: factionColors },
  ];

  for (const { name, data } of outputs) {
    const filePath = path.join(DATA_DIR, name);
    writeFileSync(filePath, JSON.stringify(data), 'utf8');
    const sizeKB = (Buffer.byteLength(JSON.stringify(data)) / 1024).toFixed(1);
    console.log(`  ✅ ${name} (${sizeKB} KB)`);
  }

  console.log('\n🎉 数据预处理完成！');
}

main().catch((err) => {
  console.error('❌ 预处理失败:', err);
  process.exit(1);
});
