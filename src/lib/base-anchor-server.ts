import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  stringToHex,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base, baseSepolia } from 'viem/chains';
import {
  getActiveAnchorChain,
  getAnchorChainMeta,
  type AnchorChainKey,
} from '@/lib/merkle-anchor';

function getViemChain(chainKey: AnchorChainKey) {
  return chainKey === 'base' ? base : baseSepolia;
}

function getRpcUrl(chainKey: AnchorChainKey): string | undefined {
  if (chainKey === 'base') {
    return process.env.BASE_MAINNET_RPC_URL?.trim() || undefined;
  }
  return process.env.BASE_SEPOLIA_RPC_URL?.trim() || undefined;
}

function normalizePrivateKey(raw?: string): Hex | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;
  const prefixed = cleaned.startsWith('0x') ? cleaned : `0x${cleaned}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(prefixed)) return null;
  return prefixed as Hex;
}

export async function getAnchorWalletInfo(chainKey: AnchorChainKey = getActiveAnchorChain()) {
  const meta = getAnchorChainMeta(chainKey);
  const pk = normalizePrivateKey(process.env.ANCHOR_WALLET_PRIVATE_KEY);
  if (!pk) {
    return {
      configured: false,
      chain: meta.chain,
      chainLabel: meta.chainLabel,
      address: null as string | null,
      balanceEth: null as string | null,
      addressUrl: null as string | null,
    };
  }

  const account = privateKeyToAccount(pk);
  const viemChain = getViemChain(chainKey);
  const publicClient = createPublicClient({
    chain: viemChain,
    transport: http(getRpcUrl(chainKey)),
  });

  let balanceEth: string | null = null;
  try {
    const wei = await publicClient.getBalance({ address: account.address });
    balanceEth = Number(formatEther(wei)).toFixed(6);
  } catch (err) {
    console.error('[Base Anchor] Failed to read wallet balance:', err);
  }

  return {
    configured: true,
    chain: meta.chain,
    chainLabel: meta.chainLabel,
    address: account.address,
    balanceEth,
    addressUrl: meta.addressUrl(account.address),
  };
}

/**
 * 將 Merkle Root 以 UTF-8 可讀文字寫入 Base 公鏈（0 ETH 自轉交易，無需部署合約，Basescan 上直接可見原文）
 */
export async function submitMerkleRootToBase(params: {
  batchId: string;
  merkleRoot: string;
  count: number;
  chainKey?: AnchorChainKey;
}): Promise<{
  txHash: string;
  explorerUrl: string;
  chain: AnchorChainKey;
  chainLabel: string;
  payloadText: string;
}> {
  const chainKey = params.chainKey || getActiveAnchorChain();
  const meta = getAnchorChainMeta(chainKey);
  const pk = normalizePrivateKey(process.env.ANCHOR_WALLET_PRIVATE_KEY);
  if (!pk) {
    throw new Error(
      '尚未設定環境變數 ANCHOR_WALLET_PRIVATE_KEY，請先於環境變數填入 Base 上鏈專用錢包私鑰。'
    );
  }

  const account = privateKeyToAccount(pk);
  const viemChain = getViemChain(chainKey);
  const transport = http(getRpcUrl(chainKey));

  const walletClient = createWalletClient({
    account,
    chain: viemChain,
    transport,
  });

  const payloadText = `PCARDER_ANCHOR_V1|${params.batchId}|${params.merkleRoot}|count=${params.count}`;
  const dataHex = stringToHex(payloadText);

  const txHash = await walletClient.sendTransaction({
    account,
    chain: viemChain,
    to: account.address,
    value: BigInt(0),
    data: dataHex,
  });

  return {
    txHash,
    explorerUrl: meta.txUrl(txHash),
    chain: meta.chain,
    chainLabel: meta.chainLabel,
    payloadText,
  };
}
