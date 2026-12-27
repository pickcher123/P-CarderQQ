/**
 * 公鏈存證共用工具（前後端皆可用）
 * - 使用標準 Web Crypto / Node Crypto SHA-256 建構與驗證 Merkle Tree
 * - 支援 Base Sepolia（測試網）與 Base（主網）切換
 */

export type AnchorChainKey = 'base-sepolia' | 'base';

export interface MerkleProofStep {
  position: 'left' | 'right';
  hash: string;
}

export interface FairnessAnchorRecord {
  chain: AnchorChainKey;
  chainLabel: string;
  txHash: string;
  explorerUrl: string;
  batchId: string;
  merkleRoot: string;
  leafHash: string;
  merkleProof: MerkleProofStep[];
  anchoredAt: string;
  batchCount: number;
}

export function getActiveAnchorChain(): AnchorChainKey {
  const envVal = (
    process.env.NEXT_PUBLIC_ANCHOR_CHAIN ||
    process.env.ANCHOR_CHAIN ||
    'base'
  )
    .trim()
    .toLowerCase();
  return envVal === 'base-sepolia' || envVal === 'sepolia' || envVal === 'testnet'
    ? 'base-sepolia'
    : 'base';
}

export function getAnchorChainMeta(chain: AnchorChainKey = getActiveAnchorChain()) {
  if (chain === 'base') {
    return {
      chain: 'base' as const,
      chainLabel: 'Base 主網',
      explorerBaseUrl: 'https://basescan.org',
      txUrl: (txHash: string) => `https://basescan.org/tx/${txHash}`,
      addressUrl: (address: string) => `https://basescan.org/address/${address}`,
    };
  }
  return {
    chain: 'base-sepolia' as const,
    chainLabel: 'Base Sepolia 測試網',
    explorerBaseUrl: 'https://sepolia.basescan.org',
    txUrl: (txHash: string) => `https://sepolia.basescan.org/tx/${txHash}`,
    addressUrl: (address: string) => `https://sepolia.basescan.org/address/${address}`,
  };
}

/**
 * 跨瀏覽器與 Node.js 的 SHA-256 Hex 計算
 */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * 產生單筆開獎交易的標準葉節點雜湊（Leaf Hash）
 */
export async function computeDrawLeafHash(params: {
  txId: string;
  serverSeedHash?: string;
  clientSeed?: string;
  nonce?: number | string;
}): Promise<string> {
  const canonical = [
    'PCARDER_DRAW_V1',
    String(params.txId || ''),
    String(params.serverSeedHash || ''),
    String(params.clientSeed || ''),
    String(params.nonce ?? ''),
  ].join('|');
  return sha256Hex(canonical);
}

/**
 * 建構 Merkle Tree，回傳 merkleRoot 與每個葉節點的 merkleProof
 */
export async function buildMerkleTree(leafHashes: string[]): Promise<{
  merkleRoot: string;
  proofs: MerkleProofStep[][];
}> {
  if (leafHashes.length === 0) {
    throw new Error('Cannot build Merkle tree with 0 leaves');
  }

  const layers: string[][] = [leafHashes.slice()];
  while (layers[layers.length - 1].length > 1) {
    const prev = layers[layers.length - 1];
    const next: string[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      const left = prev[i];
      const right = prev[i + 1] ?? prev[i];
      next.push(await sha256Hex(`${left}:${right}`));
    }
    layers.push(next);
  }

  const merkleRoot = layers[layers.length - 1][0];
  const proofs: MerkleProofStep[][] = leafHashes.map((_, leafIndex) => {
    const proof: MerkleProofStep[] = [];
    let idx = leafIndex;
    for (let level = 0; level < layers.length - 1; level++) {
      const layer = layers[level];
      const isRight = idx % 2 === 1;
      const siblingIdx = isRight ? idx - 1 : idx + 1;
      const siblingHash = layer[siblingIdx] ?? layer[idx];
      proof.push({
        position: isRight ? 'left' : 'right',
        hash: siblingHash,
      });
      idx = Math.floor(idx / 2);
    }
    return proof;
  });

  return { merkleRoot, proofs };
}

/**
 * 前端／後端皆可獨立驗證：確認某筆開獎葉節點雜湊確實包含於公鏈上的 merkleRoot
 */
export async function verifyMerkleProof(
  leafHash: string,
  proof: MerkleProofStep[],
  expectedRoot: string
): Promise<boolean> {
  let current = leafHash;
  for (const step of proof) {
    current =
      step.position === 'left'
        ? await sha256Hex(`${step.hash}:${current}`)
        : await sha256Hex(`${current}:${step.hash}`);
  }
  return current.toLowerCase() === expectedRoot.toLowerCase();
}
