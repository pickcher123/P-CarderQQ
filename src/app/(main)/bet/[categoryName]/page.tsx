import { redirect } from 'next/navigation';

/**
 * 舊版拼卡分類專區已下線，自動導向「許願池」。
 */
export default function RetiredBetCategoryPage() {
  redirect('/wish-pack');
}
