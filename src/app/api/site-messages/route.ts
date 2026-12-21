import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdminRequest, verifyUserRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

function serializeTs(ts: any): number {
  if (!ts) return Date.now();
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export async function GET(req: Request) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒' }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const scope = searchParams.get('scope');

    // 管理員取得全部站內信（含會員來信與已發送紀錄）
    if (scope === 'admin') {
      const adminAuth = await verifyAdminRequest(req);
      if (!adminAuth.ok) return adminAuth.response;

      const snap = await db
        .collection('siteMessages')
        .orderBy('createdAt', 'desc')
        .limit(150)
        .get();

      const messages = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          direction: data.direction || 'admin_to_user',
          recipientId: data.recipientId || 'ALL',
          recipientName: data.recipientName || '',
          senderId: data.senderId || 'ADMIN',
          senderName: data.senderName || 'P+Carder 官方團隊',
          senderEmail: data.senderEmail || '',
          subject: data.subject || '',
          content: data.content || '',
          category: data.category || '系統通知',
          isRead: Boolean(data.isRead),
          createdAtMs: serializeTs(data.createdAt),
        };
      });

      return NextResponse.json({ success: true, messages });
    }

    // 一般會員取得自己的收件匣與寄件紀錄
    const userAuth = await verifyUserRequest(req);
    if (!userAuth.ok) return userAuth.response;
    const uid = userAuth.user.uid;

    const [directSnap, allSnap, sentSnap] = await Promise.all([
      db.collection('siteMessages').where('recipientId', '==', uid).limit(60).get(),
      db.collection('siteMessages').where('recipientId', '==', 'ALL').limit(30).get(),
      db.collection('siteMessages').where('senderId', '==', uid).limit(40).get(),
    ]);

    const map = new Map<string, any>();
    for (const snap of [directSnap, allSnap, sentSnap]) {
      for (const d of snap.docs) {
        if (map.has(d.id)) continue;
        const data = d.data() || {};
        const readBy: string[] = Array.isArray(data.readBy) ? data.readBy : [];
        const isRead =
          data.direction === 'user_to_admin'
            ? true
            : data.recipientId === 'ALL'
              ? readBy.includes(uid)
              : Boolean(data.isRead);

        map.set(d.id, {
          id: d.id,
          direction: data.direction || 'admin_to_user',
          recipientId: data.recipientId || 'ALL',
          recipientName: data.recipientName || '',
          senderId: data.senderId || 'ADMIN',
          senderName: data.senderName || 'P+Carder 官方團隊',
          subject: data.subject || '',
          content: data.content || '',
          category: data.category || '系統通知',
          isRead,
          createdAtMs: serializeTs(data.createdAt),
        });
      }
    }

    const messages = Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
    return NextResponse.json({ success: true, messages });
  } catch (error: any) {
    console.error('[API /api/site-messages GET] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '讀取站內信失敗' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒' }, { status: 503 });
    }

    const body = await req.json();
    const action = String(body.action || '');

    // 1. 管理員發送站內信（全體或指定單一／多位會員）
    if (action === 'admin_send') {
      const adminAuth = await verifyAdminRequest(req);
      if (!adminAuth.ok) return adminAuth.response;

      const subject = String(body.subject || '').trim();
      const content = String(body.content || '').trim();
      const category = String(body.category || '客服回覆').trim();
      const targetType = String(body.targetType || 'selected'); // 'all' | 'selected'

      if (!subject || !content) {
        return NextResponse.json({ success: false, error: '請填寫站內信主旨與內容' }, { status: 400 });
      }

      if (targetType === 'all') {
        await db.collection('siteMessages').add({
          direction: 'admin_to_user',
          recipientId: 'ALL',
          recipientName: '全體會員',
          senderId: adminAuth.user.uid,
          senderName: 'P+Carder 官方團隊',
          subject,
          content,
          category,
          isRead: false,
          readBy: [],
          createdAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ success: true, sentCount: 1, message: '已發送全體會員站內信' });
      }

      const recipients: Array<{ uid: string; name?: string }> = Array.isArray(body.recipients)
        ? body.recipients.filter((r: any) => r && typeof r.uid === 'string' && r.uid.trim())
        : [];

      if (recipients.length === 0) {
        return NextResponse.json({ success: false, error: '請至少選擇一位收件會員' }, { status: 400 });
      }

      const batch = db.batch();
      for (const r of recipients.slice(0, 200)) {
        const ref = db.collection('siteMessages').doc();
        batch.set(ref, {
          direction: 'admin_to_user',
          recipientId: r.uid.trim(),
          recipientName: String(r.name || r.uid).trim(),
          senderId: adminAuth.user.uid,
          senderName: 'P+Carder 官方團隊',
          subject,
          content,
          category,
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();

      return NextResponse.json({
        success: true,
        sentCount: recipients.length,
        message: `已成功發送站內信給 ${recipients.length} 位會員`,
      });
    }

    // 2. 會員寫站內信給客服／管理員
    if (action === 'user_send') {
      const userAuth = await verifyUserRequest(req);
      if (!userAuth.ok) return userAuth.response;
      const uid = userAuth.user.uid;

      const subject = String(body.subject || '').trim();
      const content = String(body.content || '').trim();
      if (!subject || !content) {
        return NextResponse.json({ success: false, error: '請填寫主旨與訊息內容' }, { status: 400 });
      }
      if (subject.length > 120 || content.length > 2000) {
        return NextResponse.json({ success: false, error: '字數超過上限（主旨 120 字、內容 2000 字）' }, { status: 400 });
      }

      const userSnap = await db.collection('users').doc(uid).get();
      const userData = userSnap.data() || {};
      const senderName = String(userData.username || userData.realName || userAuth.user.email || '會員');
      const senderEmail = String(userData.email || userAuth.user.email || '');

      await db.collection('siteMessages').add({
        direction: 'user_to_admin',
        recipientId: 'ADMIN',
        recipientName: 'P+Carder 客服團隊',
        senderId: uid,
        senderName,
        senderEmail,
        subject,
        content,
        category: '會員來信',
        isRead: false,
        createdAt: FieldValue.serverTimestamp(),
      });

      return NextResponse.json({ success: true, message: '已送出站內信給客服團隊，我們將盡快回覆您！' });
    }

    // 3. 標記已讀
    if (action === 'mark_read') {
      const userAuth = await verifyUserRequest(req);
      if (!userAuth.ok) return userAuth.response;
      const uid = userAuth.user.uid;
      const messageId = String(body.messageId || '').trim();
      if (!messageId) {
        return NextResponse.json({ success: false, error: '缺少訊息編號' }, { status: 400 });
      }

      const ref = db.collection('siteMessages').doc(messageId);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ success: true });
      }
      const data = snap.data() || {};
      if (data.recipientId === 'ALL') {
        await ref.update({ readBy: FieldValue.arrayUnion(uid) });
      } else if (data.recipientId === uid) {
        await ref.update({ isRead: true });
      } else if (data.direction === 'user_to_admin') {
        const adminAuth = await verifyAdminRequest(req);
        if (!adminAuth.ok) return adminAuth.response;
        await ref.update({ isRead: true });
      } else {
        return NextResponse.json({ success: false, error: '無權操作此訊息' }, { status: 403 });
      }
      return NextResponse.json({ success: true });
    }

    // 4. 管理員刪除站內信
    if (action === 'delete') {
      const adminAuth = await verifyAdminRequest(req);
      if (!adminAuth.ok) return adminAuth.response;
      const messageId = String(body.messageId || '').trim();
      if (!messageId) {
        return NextResponse.json({ success: false, error: '缺少訊息編號' }, { status: 400 });
      }
      await db.collection('siteMessages').doc(messageId).delete();
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: '不支援的操作類型' }, { status: 400 });
  } catch (error: any) {
    console.error('[API /api/site-messages POST] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '操作失敗' },
      { status: 500 }
    );
  }
}
