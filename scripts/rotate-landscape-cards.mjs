import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';
import sharp from 'sharp';

// 讀取 .env.local
function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'studio-8439816843-ca6d5';
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

if (!clientEmail || !privateKey) {
  console.error('缺少 FIREBASE_CLIENT_EMAIL 或 FIREBASE_PRIVATE_KEY');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
  projectId,
});

const db = admin.firestore();

async function rotateIfLandscape(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('data:image/')) {
    return null;
  }
  const match = rawUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;

  const inputBuf = Buffer.from(match[2], 'base64');
  const meta = await sharp(inputBuf).rotate().metadata();
  if (!meta.width || !meta.height) return null;

  // 只處理橫向卡（寬 > 高）
  if (meta.width <= meta.height) return null;

  const outBuf = await sharp(inputBuf)
    .rotate(90)
    .resize({ width: 720, height: 1000, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  const nextDataUri = `data:image/webp;base64,${outBuf.toString('base64')}`;
  return {
    nextDataUri,
    beforeKb: Math.round(inputBuf.length / 1024),
    afterKb: Math.round(outBuf.length / 1024),
    beforeDim: `${meta.width}x${meta.height}`,
  };
}

async function main() {
  console.log('開始掃描 allCards 卡片總管中的橫向卡片...');
  const snap = await db.collection('allCards').get();
  console.log(`共讀取 ${snap.size} 張卡片`);

  let rotatedCards = 0;
  let rotatedImages = 0;
  let totalBeforeKb = 0;
  let totalAfterKb = 0;

  for (const doc of snap.docs) {
    const d = doc.data() || {};
    const updates = {};
    let changed = false;

    try {
      const frontRes = await rotateIfLandscape(d.imageUrl);
      if (frontRes) {
        updates.imageUrl = frontRes.nextDataUri;
        changed = true;
        rotatedImages++;
        totalBeforeKb += frontRes.beforeKb;
        totalAfterKb += frontRes.afterKb;
        console.log(
          `[正面旋轉] ${d.name || doc.id} (${frontRes.beforeDim}) ${frontRes.beforeKb}KB -> ${frontRes.afterKb}KB`
        );
      }

      const backRes = await rotateIfLandscape(d.backImageUrl);
      if (backRes) {
        updates.backImageUrl = backRes.nextDataUri;
        changed = true;
        rotatedImages++;
        totalBeforeKb += backRes.beforeKb;
        totalAfterKb += backRes.afterKb;
      }

      if (changed) {
        updates.updatedAt = admin.firestore.FieldValue.serverTimestamp();
        await doc.ref.update(updates);
        rotatedCards++;
      }
    } catch (err) {
      console.warn(`[略過] ${doc.id}: ${err?.message || err}`);
    }
  }

  console.log('----------------------------------------');
  console.log(`處理完成！共旋轉 ${rotatedCards} 張卡片（${rotatedImages} 張圖片）`);
  console.log(`圖片體積：${totalBeforeKb} KB -> ${totalAfterKb} KB（節省 ${Math.max(0, totalBeforeKb - totalAfterKb)} KB）`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
