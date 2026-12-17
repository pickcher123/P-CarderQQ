export interface NewsItem {
  id: string;
  title: string;
  content: string;
  category: string;
  type: 'text' | 'image';
  imageUrl?: string;
  createdAt?: { seconds: number };
  isPinned?: boolean;
  isMarquee?: boolean;
  isDeleted?: boolean;
  websiteUrl?: string;
  eventUrl?: string;
}

/**
 * 所有最新消息統一由後台管理（Firestore `news` 集合），
 * 不再保留硬編碼預設消息，避免出現「後台看不到卻在前台顯示」的幽靈消息。
 */
export const OFFICIAL_NEWS_LIST: NewsItem[] = [];
