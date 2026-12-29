
import { Timestamp } from "firebase/firestore";

export interface UserProfile {
  id: string;
  memberNumber?: number; // 永久遞增會員序號（1, 2, 3...，由後端原子配發，刪帳號亦不變動）
  memberNo?: string; // 全站統一會員編號（如 PC-0001）
  memberCode?: string; // 舊欄位相容別名
  memberNumberAssignedAt?: Timestamp; // 永久會員編號配發時間
  username: string;
  hasChangedUsername?: boolean; // 新增：紀錄是否已修改過會員名稱
  realName?: string; // 新增：出貨用真實姓名
  email: string;
  phone?: string;
  photoURL?: string;
  userLevel: string;
  points: number; // Diamonds
  diamondBalance?: number; // 鑽石餘額別名相容
  bonusPoints: number; // Bonus P-Points (10 P-Points = 1 Diamond)
  totalBonusEarned?: number; // 累積獲取之紅利點數
  totalSpent: number; // 累積消費金額 (Diamonds)，用於升級
  role: 'admin' | 'superadmin' | 'user';
  isAdmin?: boolean;
  permissions?: string[];
  agentId?: string; // 綁定的業務/代理人 ID
  agentName?: string; // 綁定的業務名稱
  tags?: string[];
  createdAt?: Timestamp;
  address?: string;
  freeDrawTickets?: number; // 持有的免費抽卡券數量
  eventPoolTickets?: Record<string, number>; // 各活動卡池專屬抽卡券數量 { [poolId]: count }
  claimedWelcomeTicket?: boolean; // 是否已領取新手首登免費券
  claimedCommunityTicket?: boolean; // 是否已領取加入社群專屬免費券
  claimedFirstDepositBonus?: boolean; // 是否已領取首儲限定免費抽卡券加碼
  claimedPromoCodes?: string[]; // 已領取的兌換碼列表
  inviteCode?: string; // 專屬邀請碼
  invitedBy?: string; // 綁定的邀請人代碼
  referredBy?: string; // 推薦人代碼 (別名相容)
  displayName?: string; // 顯示名稱
  inviteCount?: number; // 成功邀請好友數量
  lastCheckInDate?: string; // 最後每日簽到日期 (yyyy-MM-dd)
  termsAcceptedVersion?: string; // 已同意之服務條款版本號
}
