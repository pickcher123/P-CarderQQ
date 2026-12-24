import { redirect } from 'next/navigation';

/**
 * 舊版拼卡專區已下線，自動導向「許願池」。
 */
export default function RetiredBetPage() {
  redirect('/wish-pack');
}
