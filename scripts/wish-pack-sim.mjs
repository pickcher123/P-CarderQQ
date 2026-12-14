// 許願抽卡（Wish Pack）數值驗證模擬
// 用法：node scripts/wish-pack-sim.mjs
// 純計算原型，不連資料庫、不影響正式站台。

const A_BUDGET = 0.4; // A 賞總預算占單抽金額比例（= 隨機部分 λ + 能量充能率 a）
const SHARE = { B: 0.12, C: 0.1, D: 0.08 }; // B/C/D 預算占比，合計還元率 = 0.40 + 0.30 = 0.70
const AVG_B_MULT = 4; // B 賞均價 ≈ 4 倍單抽
const AVG_C_MULT = 1.25; // C 賞均價 ≈ 1.25 倍單抽
const PA_MIN = 1 / 300; // A 賞整體機率下限（等效 300 抽）
const PA_MAX = 0.25; // A 賞整體機率上限
const P_MIN = 99;
const P_MAX = 10000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 越貴越難中：池內抽中機率與價值成反比
function aPoolStats(values) {
  const inv = values.map((v) => 1 / v);
  const s = inv.reduce((x, y) => x + y, 0);
  return { w: inv.map((x) => x / s), E: values.length / s };
}

function design(values, P, a) {
  const lambda = A_BUDGET - a;
  const { w, E } = aPoolStats(values);
  const pA = (lambda * P) / E;
  const pB = (SHARE.B * P) / (AVG_B_MULT * P);
  const pC = (SHARE.C * P) / (AVG_C_MULT * P);
  const pD = 1 - pA - pB - pC;
  const vD = (SHARE.D * P) / pD;
  const pMin = Math.max(P_MIN, (E * PA_MIN) / lambda);
  const pMax = Math.min(P_MAX, (E * PA_MAX) / lambda);
  return { lambda, w, E, pA, pB, pC, pD, vD, pMin, pMax, valid: P >= pMin - 1e-9 && P <= pMax + 1e-9 && pD > 0 };
}

function drawOnce(state, P, a, params, rand, replace) {
  const rem = state.remaining;
  let pA = 0;
  let w = null;
  if (rem.length > 0) {
    const st = aPoolStats(rem.map((i) => state.values[i]));
    pA = Math.min(0.5, (params.lambda * P) / st.E);
    w = st.w;
  }
  const u = rand();
  let payout;
  let won = null;
  if (u < pA) {
    let r = rand();
    let acc = 0;
    let pick = rem.length - 1;
    for (let k = 0; k < rem.length; k++) {
      acc += w[k];
      if (r < acc) {
        pick = k;
        break;
      }
    }
    const idx = rem[pick];
    payout = state.values[idx];
    won = idx;
    if (!replace) rem.splice(pick, 1);
  } else if (u < pA + params.pB) {
    payout = P * (3 + 2 * rand()); // B: 3~5 倍
  } else if (u < pA + params.pB + params.pC) {
    payout = P * (1 + 0.5 * rand()); // C: 1~1.5 倍
  } else {
    payout = params.vD;
  }
  state.energy += a * P;
  return { payout, won };
}

// 玩家鎖定一張目標卡：中到或能量足夠兌換就停
function chase(values, P, a, targetIdx, maxDraws, rand) {
  const params = design(values, P, a);
  const state = { values, remaining: values.map((_, i) => i), energy: 0 };
  let spend = 0;
  let payout = 0;
  for (let n = 1; n <= maxDraws; n++) {
    spend += P;
    const r = drawOnce(state, P, a, params, rand, false);
    payout += r.payout;
    if (r.won === targetIdx) return { spend, payout, viaLuck: true, ok: true };
    if (state.energy >= values[targetIdx]) {
      payout += values[targetIdx];
      return { spend, payout, viaLuck: false, ok: true };
    }
  }
  return { spend, payout, viaLuck: false, ok: false };
}

// 玩家固定抽 N 抽，最後把能量貪心兌換
function budgetPlay(values, P, a, N, rand) {
  const params = design(values, P, a);
  const state = { values, remaining: values.map((_, i) => i), energy: 0 };
  let payout = 0;
  let aHits = 0;
  for (let n = 0; n < N; n++) {
    const r = drawOnce(state, P, a, params, rand, false);
    payout += r.payout;
    if (r.won !== null) aHits++;
  }
  const left = [...state.remaining].sort((x, y) => values[y] - values[x]);
  for (const i of left) {
    if (state.energy >= values[i]) {
      payout += values[i];
      state.energy -= values[i];
    }
  }
  return { spend: N * P, payout, aHits };
}

const pct = (arr, q) => {
  const s = [...arr].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const mean = (arr) => arr.reduce((x, y) => x + y, 0) / arr.length;
const f = (x, d = 2) => Number(x).toFixed(d);
const pc = (x, d = 2) => `${(x * 100).toFixed(d)}%`;

const SCENARIOS = [
  { name: 'S1 一張10萬+九張5千', values: [100000, ...Array(9).fill(5000)], P: 1000, N: 100 },
  { name: 'S2 十張1.5萬', values: Array(10).fill(15000), P: 1000, N: 100 },
  { name: 'S3 三張4萬', values: [40000, 40000, 40000], P: 2000, N: 100 },
  { name: 'S4 十張600元（單抽99）', values: Array(10).fill(600), P: 99, N: 100 },
  { name: 'S5 單張15萬（單抽1萬）', values: [150000], P: 10000, N: 30 },
];

console.log('==== 檢查1：單抽期望還元率（含放回、無能量兌換），模擬 vs 公式 ====');
for (const a of [0.1, 0.2, 0.25, 0.3]) {
  const sc = SCENARIOS[1];
  const rand = mulberry32(1000 + Math.round(a * 100));
  const params = design(sc.values, sc.P, a);
  const state = { values: sc.values, remaining: sc.values.map((_, i) => i), energy: 0 };
  let tot = 0;
  let sq = 0;
  const M = 4_000_000;
  for (let i = 0; i < M; i++) {
    const x = drawOnce(state, sc.P, a, params, rand, true).payout / sc.P;
    tot += x;
    sq += x * x;
  }
  const emp = tot / M;
  const se = Math.sqrt((sq / M - emp * emp) / M);
  const theory = params.lambda + SHARE.B + SHARE.C + SHARE.D;
  console.log(`a=${a}  理論(隨機部分)=${pc(theory)}  模擬=${pc(emp)}  差=${pc(emp - theory, 3)}  標準誤=±${pc(se, 3)}  ${Math.abs(emp - theory) <= 2 * se ? '落在2倍標準誤內' : '超出誤差'}`);
}

console.log('\n==== 檢查2：各情境的機率設計（a=0.25）====');
for (const sc of SCENARIOS) {
  const d = design(sc.values, sc.P, 0.25);
  const prices = [...new Set(sc.values)].sort((x, y) => y - x);
  console.log(`\n${sc.name}  單抽=${sc.P}  池總值=${sc.values.reduce((x, y) => x + y, 0)}`);
  console.log(`  A賞整體=${pc(d.pA)}  B=${pc(d.pB)}  C=${pc(d.pC)}  D=${pc(d.pD)}  D單張價值≈${f(d.vD, 1)}`);
  console.log(`  池內均價E=${f(d.E, 0)}  合法單抽區間=${Math.ceil(d.pMin)}~${Math.floor(d.pMax)}  目前${d.valid ? '合法' : '不合法'}`);
  for (const v of prices) {
    const idx = sc.values.indexOf(v);
    console.log(`  ${v} 元卡：池內佔比 ${pc(d.w[idx], 3)}，每抽中 ${pc(d.pA * d.w[idx], 4)}（約 ${f(1 / (d.pA * d.w[idx]), 0)} 抽一次）`);
  }
}

console.log('\n==== 檢查3：鎖定最貴卡的玩家（隨機＋能量兌換），5000 位玩家 ====');
console.log('毛利以「總收入與總支出的比值」計（不是每人比例的平均，後者會被少數早中大獎者扭曲）');
for (const a of [0.1, 0.2, 0.25, 0.3]) {
  console.log(`\n--- a=${a}  保底花費≈${f(1 / a, 1)}倍卡價  λ=${f(0.4 - a, 2)} ---`);
  for (const sc of SCENARIOS) {
    const rand = mulberry32(42);
    const ti = sc.values.indexOf(Math.max(...sc.values));
    const target = sc.values[ti];
    const d = design(sc.values, sc.P, a);
    if (!d.valid) {
      console.log(`${sc.name}: 單抽 ${sc.P} 不在合法區間 ${Math.ceil(d.pMin)}~${Math.floor(d.pMax)}，略過`);
      continue;
    }
    const runs = [];
    for (let i = 0; i < 20000; i++) runs.push(chase(sc.values, sc.P, a, ti, 50000, rand));
    const sumSpend = runs.reduce((x, r) => x + r.spend, 0);
    const sumPay = runs.reduce((x, r) => x + r.payout, 0);
    const mult = runs.map((r) => r.spend / target);
    const luck = runs.filter((r) => r.viaLuck).length / runs.length;
    const netPos = runs.filter((r) => r.payout > r.spend).length / runs.length;
    const maxLoss = Math.max(...runs.map((r) => (r.payout - r.spend) / target));
    const fail = runs.filter((r) => !r.ok).length;
    console.log(
      `${sc.name}: 花費倍數 p50=${f(pct(mult, 0.5), 2)} p90=${f(pct(mult, 0.9), 2)} max=${f(Math.max(...mult), 2)} | 靠運氣中=${pc(luck, 1)} | 平台總毛利=${pc(1 - sumPay / sumSpend, 1)} | 玩家淨賺比例=${pc(netPos, 1)} | 單一玩家最大平台虧損=${f(maxLoss, 2)}倍卡價 | 未達成=${fail}`
    );
  }
}

console.log('\n==== 檢查4：固定抽 N 抽的玩家，平台損益（每情境 20000 人）====');
for (const a of [0.2, 0.25]) {
  console.log(`\n--- a=${a} ---`);
  for (const sc of SCENARIOS) {
    const d = design(sc.values, sc.P, a);
    if (!d.valid) continue;
    const rand = mulberry32(99);
    const runs = [];
    for (let i = 0; i < 20000; i++) runs.push(budgetPlay(sc.values, sc.P, a, sc.N, rand));
    const rtp = runs.map((r) => r.payout / r.spend);
    const noA = runs.filter((r) => r.aHits === 0).length / runs.length;
    const over = runs.filter((r) => r.payout > r.spend).length / runs.length;
    console.log(
      `${sc.name} N=${sc.N}: 平均還元率=${pc(mean(rtp), 1)} p5=${pc(pct(rtp, 0.05), 0)} p95=${pc(pct(rtp, 0.95), 0)} | 玩家賺錢比例=${pc(over, 1)} | 全程沒靠運氣中A賞=${pc(noA, 1)}`
    );
  }
}
