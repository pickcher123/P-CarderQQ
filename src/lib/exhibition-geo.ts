export type ExhibitionGlobalRegion = 'taiwan' | 'asia' | 'usa';

export interface Exhibition {
  id: string;
  title: string;
  date: { seconds: number };
  endDate?: { seconds: number };
  time?: string;
  location?: string;
  description: string;
  imageUrl?: string;
  officialUrl?: string;
  region?: ExhibitionGlobalRegion;
}

export const detectGlobalRegion = (exh: { region?: string; location?: string; title?: string }): ExhibitionGlobalRegion => {
  if (exh.region === 'taiwan' || exh.region === 'asia' || exh.region === 'usa') {
    return exh.region;
  }
  const text = `${exh.location || ''} ${exh.title || ''}`.toLowerCase();
  if (/美國|usa|u\.s\.|national sports collectors|burbank|dallas|chicago|atlantic city|anaheim|cleveland|orlando|las vegas|texas|california|florida|nscc|mint collective|spectacular|america/.test(text)) {
    return 'usa';
  }
  if (/日本|東京|大阪|名古屋|橫濱|京都|福岡|神戶|札幌|香港|澳門|中國|大陸|深圳|上海|北京|廣州|成都|杭州|重慶|武漢|南京|蘇州|廈門|韓國|首爾|釜山|新加坡|馬來西亞|吉隆坡|泰國|曼谷|菲律賓|馬尼拉|tokyo|osaka|hong kong|hk|macau|china|shanghai|beijing|shenzhen|seoul|singapore|bangkok|manila|japan|korea|asia/.test(text)) {
    return 'asia';
  }
  return 'taiwan';
};

export type TaiwanSubArea = 'all' | 'north' | 'central' | 'south' | 'east';

export const detectTaiwanSubArea = (location?: string): Exclude<TaiwanSubArea, 'all'> | null => {
  if (!location) return null;
  const norm = location.replace(/臺/g, '台');
  if (/台北|新北|基隆|桃園|新竹|宜蘭/.test(norm)) return 'north';
  if (/苗栗|台中|彰化|南投|雲林/.test(norm)) return 'central';
  if (/嘉義|台南|高雄|屏東/.test(norm)) return 'south';
  if (/花蓮|台東/.test(norm)) return 'east';
  return null;
};

export const extractCity = (location?: string): string => {
  if (!location) return '實體卡展';
  const normalized = location.replace(/臺/g, '台');
  const cities = [
    '台北', '新北', '基隆', '桃園', '新竹', '苗栗', '台中', '彰化', '南投', '雲林', '嘉義', '台南', '高雄', '屏東', '宜蘭', '花蓮', '台東',
    '東京', '大阪', '名古屋', '福岡', '京都', '橫濱', '神戶', '札幌',
    '香港', '澳門', '深圳', '上海', '北京', '廣州', '成都', '杭州', '重慶', '武漢', '南京', '蘇州', '廈門',
    '首爾', '釜山', '新加坡', '曼谷', '吉隆坡',
    '洛杉磯', '芝加哥', '達拉斯', '休士頓', '拉斯維加斯', '紐約', '奧蘭多', '克里夫蘭', '亞特蘭大',
    'Chicago', 'Rosemont', 'Burbank', 'Dallas', 'Las Vegas', 'Anaheim', 'New York', 'Los Angeles', 'Houston', 'Orlando', 'Cleveland', 'Atlantic City', 'Miami', 'San Francisco', 'Toronto',
  ];
  for (const city of cities) {
    if (normalized.includes(city)) return city;
  }
  return '實體活動';
};

export const getCityTheme = (city: string) => {
  if (city.includes('台北') || city.includes('新北') || city.includes('基隆')) {
    return { bg: 'from-blue-600/30 to-indigo-900/40', border: 'border-blue-500/30', text: 'text-blue-400', badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30' };
  }
  if (city.includes('桃園') || city.includes('新竹') || city.includes('苗栗')) {
    return { bg: 'from-cyan-600/30 to-teal-900/40', border: 'border-cyan-500/30', text: 'text-cyan-400', badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' };
  }
  if (city.includes('台中') || city.includes('彰化') || city.includes('南投')) {
    return { bg: 'from-amber-600/30 to-orange-900/40', border: 'border-amber-500/30', text: 'text-amber-400', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
  }
  if (city.includes('台南') || city.includes('高雄') || city.includes('屏東')) {
    return { bg: 'from-emerald-600/30 to-green-900/40', border: 'border-emerald-500/30', text: 'text-emerald-400', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  }
  return { bg: 'from-purple-600/30 to-slate-900/40', border: 'border-purple-500/30', text: 'text-purple-400', badge: 'bg-purple-500/15 text-purple-300 border-purple-500/30' };
};
