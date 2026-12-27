import { global } from "../../Sim/main";
import Currency from "../../Utils/currency";
import Variable from "../../Utils/variable";
import { ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import { add, l10, getR9multiplier, toCallables, getLastLevel, getBestResult, sleep } from "../../Utils/helpers";
import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";

type theory = "T7";

const converter: ProgressValueConverterRho = traditionalConverter({
  r9Affected: true,
  multExponent: 0.152
});

const T7: TheoryInterface<theory> = {
  simulate: t7,
  converter
};

export default T7;

async function t7(data: theoryData<theory>): Promise<simResult<theory>> {
  if (data.strat === "T7pacov1") {
    return await simulateT7pacov1(data);
  }
  let res;
  if(data.strat.includes("Coast")) {
    let data2: theoryData<theory> = JSON.parse(JSON.stringify(data));
    data2.strat = data2.strat.replace("Coast", "") as stratType[theory];
    const sim1 = new t7Sim(data2);
    const res1 = await sim1.simulate();
    const lastQ1 = getLastLevel("q1", res1.boughtVars);
    const sim2 = new t7Sim(data);
    sim2.variables[0].setOriginalCap(lastQ1);
    sim2.variables[0].configureCap(13)
    res = await sim2.simulate();
  }
  else {
    const sim = new t7Sim(data);
    res = await sim.simulate();
  }

  return res;
}

class t7Sim extends traditionalTheoryClass<theory> {
  rho2: Currency;
  drho13: number;
  drho23: number;
  c2ratio: number = Infinity;

  getBuyingConditions(): conditionFunction[] {
    const q1CoastCond = () => this.variables[0].shouldBuy;
    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      T7: [true, true, true, true, true, true, true],
      T7Coast: [q1CoastCond, true, true, true, true, true, true],
      T7C12: [true, true, true, false, false, false, false],
      T7C12Coast: [q1CoastCond, true, true, false, false, false, false],
      T7C3: [true, false, false, true, false, false, false],
      T7C3Coast: [q1CoastCond, false, false, true, false, false, false],
      T7noC12: [true, false, false, true, true, true, true],
      T7noC12Coast: [q1CoastCond, false, false, true, true, true, true],
      T7noC123: [true, false, false, false, true, true, true],
      T7noC123Coast: [q1CoastCond, false, false, false, true, true, true],
      T7noC1234: [true, false, false, false, false, true, true],
      T7noC1234Coast: [q1CoastCond, false, false, false, false, true, true],
      T7C12d: [() => this.variables[0].cost + 1 < this.variables[2].cost, () => this.variables[1].cost + l10(8) < this.variables[2].cost, true, false, false, false, false],
      T7C12dCoast: [() => q1CoastCond() && (this.variables[0].cost + 1 < this.variables[2].cost), () => this.variables[1].cost + l10(8) < this.variables[2].cost, true, false, false, false, false],
      T7C3d: [() => this.variables[0].cost + 1 < this.variables[3].cost, false, false, true, false, false, false],
      T7C3dCoast: [() => q1CoastCond() && (this.variables[0].cost + 1 < this.variables[3].cost), false, false, true, false, false, false],
      T7PlaySpqcey: [
        () => this.variables[0].cost + l10(4) < this.variables[6].cost,
        () => this.variables[1].cost + l10(10 + this.variables[2].level) < this.variables[2].cost,
        () => this.variables[2].cost + l10(this.c2ratio) < this.variables[6].cost,
        () => this.variables[3].cost + 1 < this.variables[6].cost,
        () => this.variables[4].cost + 1 < this.variables[6].cost,
        () => this.variables[5].cost + l10(4) < this.variables[6].cost,
        true,
      ],
      T7pacov1: [true, true, true, true, true, true, true],
      T7PlaySpqceyCoast: [
        () => q1CoastCond() && (this.variables[0].cost + l10(4) < this.variables[6].cost),
        () => this.variables[1].cost + l10(10 + this.variables[2].level) < this.variables[2].cost,
        () => this.variables[2].cost + l10(this.c2ratio) < this.variables[6].cost,
        () => this.variables[3].cost + 1 < this.variables[6].cost,
        () => this.variables[4].cost + 1 < this.variables[6].cost,
        () => this.variables[5].cost + l10(4) < this.variables[6].cost,
        true,
      ],
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    return [
      () => true,
      () => true,
      () => true,
      () => this.milestones[1] > 0,
      () => this.milestones[0] > 0,
      () => this.milestones[2] > 0,
      () => this.milestones[3] > 0,
    ];
  }
  getMilestonePriority(): number[] {
    switch (this.strat) {
      case "T7": case "T7Coast": return [1, 0, 2, 3, 4];
      case "T7C12": case "T7C12Coast": return [4];
      case "T7C3": case "T7C3Coast": return [1];
      case "T7noC12": case "T7noC12Coast": return [1, 0, 2, 3];
      case "T7noC123": case "T7noC123Coast": return [0, 2, 3];
      case "T7noC1234": case "T7noC1234Coast": return [0, 2, 3];
      case "T7C12d": case "T7C12dCoast": return [4];
      case "T7C3d": case "T7C3dCoast": return [1];
      case "T7PlaySpqcey": case "T7PlaySpqceyCoast": case "T7pacov1": return [1, 0, 2, 3, 4];
    }
  }
  constructor(data: theoryData<theory>) {
    super(data, converter, {
      pubUnlockRho: 10
    });
    this.rho2 = new Currency;
    this.milestoneUnlockSteps = 25;
    this.milestonesMax = [1, 1, 1, 1, 3];
    //initialize variables
    this.variables = [
      new Variable({ currency: this.rho, name: "q1", cost: new FirstFreeCost(new ExponentialCost(500, 1.51572)), valueScaling: new StepwisePowerSumValue() }),
      new Variable({ currency: this.rho, name: "c1", cost: new ExponentialCost(10, 1.275), valueScaling: new StepwisePowerSumValue(2, 10, 1) }),
      new Variable({ currency: this.rho, name: "c2", cost: new ExponentialCost(40, 8), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c3", cost: new ExponentialCost(1e5, 63), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c4", cost: new ExponentialCost(10, 2.82), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c5", cost: new ExponentialCost(1e8, 60), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c6", cost: new ExponentialCost(1e2, 2.81), valueScaling: new ExponentialValue(2) }),
    ];
    this.drho13 = 0;
    this.drho23 = 0;
    if (this.lastPubRho >= 100) this.c2ratio = 100;
    if (this.lastPubRho >= 175) this.c2ratio = 10;
    if (this.lastPubRho >= 250) this.c2ratio = 20;
    if (this.lastPubRho >= 275) this.c2ratio = 50;
    if (this.lastPubRho >= 300) this.c2ratio = Infinity;
    this.updateMilestones();
  }
  async simulate(): Promise<simResult<theory>> {
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      if (this.lastPubRho < 175) this.updateMilestones();
      this.buyVariables();
      if(this.variables[0].shouldFork) await this.doForkVariable(0);
      this.pubTableCollector.collectData(this);
    }
    this.trimBoughtVars();
    let stratExtra = this.strat.includes("T7PlaySpqcey") && this.c2ratio !== Infinity ? this.c2ratio.toString() : "";
    if(this.strat.includes("Coast")) {
      stratExtra += this.variables[0].prepareExtraForCap(getLastLevel("q1", this.boughtVars));
    }
    return getBestResult(this.createResult(stratExtra), this.bestForkRes);
  }
  tick() {
    const vc1 = this.variables[1].value * (1 + 0.05 * this.milestones[4]);
    const rho = Math.max(this.rho.value, 0);
    const rho2 = Math.max(this.rho2.value, 0);

    const drho11 = vc1 + this.variables[2].value;
    const drho12 = this.milestones[1] > 0 ? l10(1.5) + this.variables[3].value + rho / 2 : 0;
    const drho21 = this.milestones[0] > 0 ? this.variables[4].value : 0;
    const drho22 = this.milestones[2] > 0 ? l10(1.5) + this.variables[5].value + rho2 / 2 : 0;
    this.drho13 = this.milestones[3] > 0 ? Math.min(this.drho13 + 2, Math.min(l10(0.5) + this.variables[6].value + rho2 / 2 - rho / 2, rho + 2)) : 0;
    this.drho23 = this.milestones[3] > 0 ? Math.min(this.drho23 + 2, Math.min(l10(0.5) + this.variables[6].value + rho / 2 - rho2 / 2, rho2 + 2)) : 0;
    const dtq1bonus = l10(this.dt) + this.variables[0].value + this.totMult;

    this.rho.add(dtq1bonus + add(add(drho11, drho12), this.drho13));
    this.rho2.add(dtq1bonus + add(add(drho21, drho22), this.drho23));
  }
  onVariablePurchased(id: number) {
    if(
        id === 0 &&
        this.strat.includes("Coast") &&
        this.variables[id].shouldBuy &&
        this.variables[id].coastingCapReached()
        // (this.variables[id].underOriginalCap() || this.maxRho >= 1000)
    ) {
      this.variables[id].shouldFork = true;
    }
  }

  copy() {
    let copySim = new t7Sim(this.getDataForCopy());
    copySim.copyFrom(this);
    return copySim;
  }
  copyFrom(other: this) {
    super.copyFrom(other);
    this.rho2 = other.rho2.copy();
    this.drho13 = other.drho13;
    this.drho23 = other.drho23;
    this.c2ratio = other.c2ratio;
  }
}

// === T7PACOV1_GENERATED_START (Iter 36) ===
interface T7PAct {
  dp?: number[];
  rawRhoSlope?: number[] | null;
  rawRhoRec?: number[] | null;
  rawRhoPush?: number[] | null;
  fourQ1?: number[] | null;
  fourC3?: number[] | null;
  fourC4?: number[] | null;
  fourC5?: number[] | null;
}
interface T7PState {
  lastPubRho: number;
  totMult: number;
  rho: number;
  rho2: number;
  drho13: number;
  drho23: number;
  maxRho: number;
  pubRho: number;
  maxTauH: number;
  pubT: number;
  t: number;
  dt: number;
  ticks: number;
  l0: number; l1: number; l2: number; l3: number; l4: number; l5: number; l6: number;
  mMask: number;
}
interface T7PRunRes {
  tauH: number;
  pubT: number;
  pubRho: number;
  lastPubRho: number;
  deltaTau: number;
  lastLv: number[] | null;
  snapRing: T7PState[] | null;
  captureSnaps?: (T7PState | null)[] | null;
  captureMulti?: T7PMultiCap | null;
  pilotBuySnaps?: Map<number, T7PState>[] | null;
  stoppedEarly?: boolean;
  endState?: T7PState;
  ticks: number;
  l0: number; l1: number; l2: number; l3: number; l4: number; l5: number; l6: number;
  tag?: string;
  sheetIdx?: number;
  isDyn?: boolean;
  stopCaps?: [number, number, number, number, number] | null;
  boughtVars?: varBuy[];
}

const T7P_L10_2 = Math.log10(2);
const T7P_L10_1P5 = Math.log10(1.5);
const T7P_L10_0P5 = Math.log10(0.5);
const T7P_L10_4 = Math.log10(4);
const T7P_PUB_UNLOCK = 10;
const T7P_CB0 = Math.log10(500);
const T7P_CI0 = Math.log10(1.51572);
const T7P_CB1 = 1;
const T7P_CI1 = Math.log10(1.275);
const T7P_CB2 = Math.log10(40);
const T7P_CI2 = Math.log10(8);
const T7P_CB3 = 5;
const T7P_CI3 = Math.log10(63);
const T7P_CB4 = 1;
const T7P_CI4 = Math.log10(2.82);
const T7P_CB5 = 8;
const T7P_CI5 = Math.log10(60);
const T7P_CB6 = 2;
const T7P_CI6 = Math.log10(2.81);
const T7P_AVG_STEP = T7P_L10_2 / 10;
const T7P_MOD10: readonly number[] = Array.from({ length: 10 }, (_, r) =>
  Math.log10(Math.log10((11 + r) / (10 + r)) / T7P_AVG_STEP)
);
const T7P_LUT_SIZE = 16384;
const T7P_LUT_Q1 = new Float64Array(T7P_LUT_SIZE);
const T7P_LUT_C1 = new Float64Array(T7P_LUT_SIZE);
interface T7PMultiCap {
  mask: boolean[];
  lo: number[];
  hi: number[];
  snaps: ((T7PState | null)[] | null)[];
}

const T7P_LN10 = Math.LN10;
const T7P_ADD2_SCALE = 128;
const T7P_ADD2_N = 17 * T7P_ADD2_SCALE;
const T7P_ADD2_H = 1 / T7P_ADD2_SCALE;
const T7P_ADD2_C = new Float64Array(T7P_ADD2_N * 6);
{
  const h = T7P_ADD2_H, h2 = h * h, h3 = h2 * h, h4 = h3 * h, h5 = h4 * h;
  const l2 = T7P_LN10 * T7P_LN10, l3 = l2 * T7P_LN10, l4 = l3 * T7P_LN10;
  for (let _i = 0; _i < T7P_ADD2_N; _i++) {
    const _d0 = -(_i + 0.5) * h, _e = 10 ** _d0, _p = _e / (1 + _e), _p1 = 1 - _p, _o = _i * 6;
    T7P_ADD2_C[_o] = Math.log10(1 + _e);
    T7P_ADD2_C[_o + 1] = _p * h;
    T7P_ADD2_C[_o + 2] = _p * _p1 * T7P_LN10 * 0.5 * h2;
    T7P_ADD2_C[_o + 3] = _p * _p1 * (1 - 2 * _p) * (l2 / 6) * h3;
    T7P_ADD2_C[_o + 4] = _p * _p1 * (1 - 6 * _p + 6 * _p * _p) * (l3 / 24) * h4;
    T7P_ADD2_C[_o + 5] = _p * _p1 * (1 - 14 * _p + 36 * _p * _p - 24 * _p * _p * _p) * (l4 / 120) * h5;
  }
}
function t7pAdd2(v1: number, v2: number): number {
  const max = v1 > v2 ? v1 : v2;
  const min = v1 > v2 ? v2 : v1;
  if (max === -Infinity) return max;
  const d = min - max;
  if (d < -16.5) return max;
  const x = -d * 128;
  const idx = x | 0;
  const t = idx + 0.5 - x;
  const o = idx * 6;
  const y = T7P_ADD2_C[o] + t * (T7P_ADD2_C[o + 1] + t * (T7P_ADD2_C[o + 2] + t * (T7P_ADD2_C[o + 3] + t * (T7P_ADD2_C[o + 4] + t * T7P_ADD2_C[o + 5]))));
  const lo = max + (y - 6e-16);
  const hi = max + (y + 6e-16);
  return lo === hi ? lo : max + Math.log10(1 + 10 ** d);
}
const T7P_LOG_DT_LUTS = new Map<string, Float64Array>();
const T7P_LOG_DT_LUT_LEN = 262144;
function t7pGetLogDtLut(dt0: number, ddt: number): Float64Array {
  const key = dt0 + "_" + ddt;
  let arr = T7P_LOG_DT_LUTS.get(key);
  if (!arr) {
    arr = new Float64Array(T7P_LOG_DT_LUT_LEN);
    let d = dt0;
    for (let i = 0; i < T7P_LOG_DT_LUT_LEN; i++) { arr[i] = Math.log10(d); d *= ddt; }
    T7P_LOG_DT_LUTS.set(key, arr);
  }
  return arr;
}
function t7pSub2(v1: number, v2: number): number {
  const max = v1 > v2 ? v1 : v2;
  const min = v1 > v2 ? v2 : v1;
  if (max === -Infinity) return max;
  const d = min - max;
  if (d < -16.5) return max;
  return max + Math.log10(1 - 10 ** d);
}
T7P_LUT_Q1[0] = -Infinity;
T7P_LUT_C1[0] = 0;
for (let _lv = 0; _lv < T7P_LUT_SIZE - 1; _lv++) {
  const _inc = T7P_L10_2 * Math.floor(_lv / 10);
  T7P_LUT_Q1[_lv + 1] = t7pAdd2(T7P_LUT_Q1[_lv], _inc);
  T7P_LUT_C1[_lv + 1] = t7pAdd2(T7P_LUT_C1[_lv], _inc);
}
function t7pQ1Val(lv: number): number {
  if (lv < T7P_LUT_SIZE) return T7P_LUT_Q1[lv];
  let v = T7P_LUT_Q1[T7P_LUT_SIZE - 1];
  for (let i = T7P_LUT_SIZE - 1; i < lv; i++) v = t7pAdd2(v, T7P_L10_2 * Math.floor(i / 10));
  return v;
}
function t7pC1Val(lv: number): number {
  if (lv < T7P_LUT_SIZE) return T7P_LUT_C1[lv];
  let v = T7P_LUT_C1[T7P_LUT_SIZE - 1];
  for (let i = T7P_LUT_SIZE - 1; i < lv; i++) v = t7pAdd2(v, T7P_L10_2 * Math.floor(i / 10));
  return v;
}

const T7P_EFF_LO = [-0.40, -0.50, -0.50, -0.50, -1.50, -1.50, -1.50, -1.50, -1.50, -2.00, -2.50, -2.50, -2.50, -0.50, -0.50, -0.50];
const T7P_EFF_HI = [2.20, 4.50, 4.50, 4.00, 2.50, 3.00, 4.00, 4.00, 4.00, 2.50, 3.50, 3.50, 3.50, 2.50, 2.50, 2.50];
const T7P_P0 = [0.6813006706941881, 0.7749505415989217, 1.4440191520724213, 0.30694491996339357, -0.6486462167948599, -0.09293855396262304, -0.23174058962499589, 0.5250662898577643, 1.0369531148160371, -0.1410767649858331, 0.5693224133870549, -0.22953077054547122, 0.7871220584530421, 0.8276665394237911, 1.0158464373551834, 0.6222635658499907];
const T7P_P1 = [0.09336140247405761, 1.0247650831889652, 0.3649736391726218, -0.15324239853160923, 0.043757605574674605, -0.14035954939683135, 0.15807734367492934, -0.263711397226954, -0.2206919781454757, -0.15592719292358587, -0.0544382134084783, 0.21783972559556655, -0.3421856531924128, 0.22855999271475141, 0.34646199064342026, 0.12787486642914964];
const T7P_QLO = [-0.08074109277990202, 0.40402940706126267, -0.09039072129610778, 0.11865082689238769, -0.2560536575850663, -0.37223745983851775, 0.20988181210021864, 0.4056585375478048, 0.07150710291990137, -0.3690364307260848, -0.48564267977958164, 0.2728793514294424, -0.10978253676033152, 0.22274954067048894, 0.5465272684221459, -0.162153263084081];
const T7P_QHI = [0.04303027704755441, -0.08371134787254793, 0.14969599695253444, -0.05325663097636025, -0.10095391234666923, 0.06929568294714153, -0.08205779233379162, -0.27186611719188747, 0.040305251097349754, 0.19244093366230694, 0.12099497117044328, 0.22667336369979957, 0.004739691822395364, 0.09198793218111093, -0.07107726958806851, -0.18461604957549627];
const T7P_GLOBALS = {
  qPubQ1: -0.08850317366429947,
  qPubC5: 0.4177280566015017,
  qPubC4: -0.2812721282327894,
  qPubC3: -0.06687965428630016,
  aGapC3: -2.1329651533233505,
  aGapC4: -1.2290529841867097,
  aGapC5: -0.893221067498425,
  aQ1RemC6: 1.231859476810955,
  aC5RemC6: 0.7301063991337811,
  aC4RemC6: -0.04698542187513501,
  aC3RemC6: 0.3836115105852168,
  aQ1RemC5: 0,
  aC4RemC5: 0,
  aC3RemC5: 0,
  aQ1RemC3: 0,
  wRemC6: 0.5,
  wRemC5: 0.5,
  kQ1PreDec: 0,
  kQ1PreDec8: 0,
  aC5PubShare: 0,
  aC4PubShare: 0,
  aC3PubShare: 0,
  earlyC2MaxRho: 0,
  earlyC2Log: 1.3,
  rawRhoSlope: null as number[] | null,
  rawRhoRec: null as number[] | null,
  rawRhoPush: null as number[] | null,
  fourQ1: null as number[] | null,
  fourC3: null as number[] | null,
  fourC4: null as number[] | null,
  fourC5: null as number[] | null,
  winQ1: 13,
  winC5: 3,
  winC4: 4,
  winC3: 2,
  winC6: 1,
  upQ1: 0,
  coastPasses: 2,
  jointPairCoast: false,
  anchorBaseline: true,
  statK: 15,
  dynK: 4,
  dynSwitchOff: -0.5,
};
const T7P_SHEETS: T7PAct[] = [{"dp":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[-0.05836450151373915,-0.8400457314736314,-0.3118301430444078,-0.1842399031627593,0.14306402787474454,0.024829088491330833,0.5489661075708169,-0.3289698162808146,-0.31223459250679025,0.17865932299692755,0,0,0,0,0,0],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[-0.05336176732965377,-0.09258658179356394,-0.14982623897722833,-0.03684729614243891,0.13941789179139769,-0.15457672436258432,0.08242081224567019,-0.23343002909520008,0.017025367093392876,-0.054930887729534666,0,0,0,0,0,0],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[0.033868041553664296,-0.4135257146442764,-0.6317671351896297,0.008451738715780754,-0.2128393701614887,-0.18644509268018228,0.024466456975889207,-0.2687194150704249,0.003372852489635335,0.020240123869745504,0,0,0,0,0,0],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[-0.04490760901017911,-0.18847956735192248,-0.002593891125376689,0.09043064026161654,0.2885465682436419,0.12025175322439738,0.34335424503736034,-0.09652413683707566,-0.03447428451793552,0.1397440412486249,0,0,0,0,0,0],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[-0.14026572386228708,-0.5724131322266115,0.04133242460641476,-0.33725928135588773,0.3308159529095228,0.23242103160580713,0.2810599809080468,-0.13775825926581617,0.10539151975965769,0.05146138353885753,0,0,0,0,0,0],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[-0.0923657238699655,0.2749510158751978,0.05731007183526618,-0.039911978287578476,-0.036720016841154286,0.0802743927733553,-0.16967249754630434,-0.04238183430740663,-0.1544402864406748,0.007684287935417401,0,0,0,0,0,0],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],"rawRhoSlope":[0.015,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[-0.04490760901017911,-0.18847956735192248,-0.002593891125376689,0.09043064026161654,0.2885465682436419,0.12025175322439738,0.34335424503736034,-0.09652413683707566,-0.03447428451793552,0.1397440412486249,0,0,0,0,0,0],"rawRhoSlope":[0.015,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[-0.0923657238699655,0.2749510158751978,0.05731007183526618,-0.039911978287578476,-0.036720016841154286,0.0802743927733553,-0.16967249754630434,-0.04238183430740663,-0.1544402864406748,0.007684287935417401,0,0,0,0,0,0],"rawRhoSlope":[0.015,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[0.030398905223965017,-0.7599776433419891,-0.6146828627844264,-0.2131025278313215,-0.22588055530577822,-0.12744696380239595,0.05985678506322101,-0.2993501292599987,-0.11973417023613867,0.1300705587521726,0.08398927124022897,0.16386580332794143,0.08967940893487492,-0.17491262150106596,0.07488300705873953,-0.025198237173663107],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0.005636129832330869,0.00866334598453916,-0.006205596207755411,-0.00272384807462112],"rawRhoPush":[0.005587881145334692,0.004654998121922825,-0.0052813285792127525,0.0023742840686159345]},{"dp":[-0.022453804505089554,-0.09423978367596124,-0.0012969455626883446,0.04521532013080827,0.14427328412182094,0.06012587661219869,0.17167712251868017,-0.04826206841853783,-0.01723714225896776,0.06987202062431246,0,0,0,0,0,0],"rawRhoSlope":[0.0075,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[0.044693246476123716,-0.6728646606013803,-0.589672950615749,0.01095279515746123,-0.2880205490861081,-0.041174284493530694,0.11223795206508391,-0.3938041965900404,-0.02029986578767913,0.049234129255835715,-0.10378139958822184,0.22088832244533516,0.02904781112813841,-0.24597599333896833,0.13271617392808502,0.10578272362173999],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[-0.010304675322591848,-0.00021144011938464694,-0.0009982237225975715,-0.007487586864034855],"rawRhoPush":[0.0029089180039123456,-0.01700655353240553,0.019845979904402875,0.018975349707844653]},{"dp":[-0.0686366664400723,0.04323572426163767,0.027358090354944745,0.025259330987019032,0.1259132757012438,0.10026307299887634,0.086840873745528,-0.06945298557224114,-0.09445728547930517,0.07371416459202115,0,0,0,0,0,0],"rawRhoSlope":[0.0075,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]},{"dp":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],"fourQ1":[0.017278008622028888,-0.012312439414228799,0.015418004372317929,-0.03617009569457641,-0.011494116492783457,-0.007947311610453908],"fourC3":[-0.019701413057723383,-0.009220143233305441,-0.03215388223220671,-0.00937361301348302,-0.03297589636764822,0.007747564671895836],"fourC4":[0.0023224707803052684,-0.058353350097177084,0.034567774168434144,-0.012435413052679006,-0.010728986236201415,-0.002243079112851347],"fourC5":[0.053299919359057264,-0.012897065910296317,-0.03835005053814135,0.0030665590797800727,-0.0014002616491893853,0.02887334196454621],"rawRhoSlope":[0,0,0,0],"rawRhoRec":[0,0,0,0],"rawRhoPush":[0,0,0,0]}];
const T7P_ROUTER_W: number[][] | null = [[0.8362681492284435,0.23510688282946393,0.5236517052976857,0.26974882772956926,0.05314245722978513,0.03756811816257495,0.11053932262461029,-0.01786612638392726,0.1843583483590432,-0.04060687486767805,-0.0027721887136657247,-0.031035427705511938,-0.011420775928567427,0.0365761209797923,0.04238890564705276,0.015589338032284033,0.027823880410762582,-0.061185344651865765,0.034518784578022745,-0.03150215931339237,0.1046620534331115,0.012868577260820134],[0.48417887531083736,0.5837426900512641,0.2812832531791119,0.2264249847346906,0.07265196122422446,0.11050468987933423,0.12040923060738674,-0.0007556008665897627,0.10668726718199462,-0.053749296169718644,-0.022641793339326206,-0.031684305570603935,-0.0011984682421514244,-0.030093993247491294,0.09783364657081331,0.03209820720022035,0.07636163089471219,-0.09325174407457418,0.11311642388854802,0.04588787630881798,0.014488427658818599,-0.03586758668060054],[0.6126043192979064,0.2790439849156412,0.503183897064317,0.4563220543454813,0.07536657953375309,0.06348196789610118,0.06866274278133044,-0.011157106162595316,0.13736247596590745,-0.03406564831420931,0.0734747109005771,0.0020851531211884414,-0.031846726149283786,-0.036432274598158794,0.08605415728342881,-0.0043305930633854624,0.04573550654987817,-0.0497506762375538,0.03392304308210091,0.005779166717132606,0.12799349191633302,-0.012774203674134479],[0.17829383907577834,0.3787219620717031,0.44738125579565396,0.2541419878767466,0.024447188037749704,0.018801254382081158,0.055085348280012644,0.04856724004234852,0.16736508388312793,-0.02800439338773193,0.04000231711642393,-0.0275339280905232,0.019447519338291693,-0.003938136173280501,0.05604215340519719,-0.021145932859536667,0.0529548719045664,-0.04480771534014231,0.013184522265208071,0.030996013829817655,0.10111014130870047,0.0290793636353189],[0.8258546549048053,0.35564544200810444,0.35741596604371967,0.1979750459541064,0.06961780517491123,0.04186998628340666,0.13191687114340006,-0.004121097243222604,0.11436174745255025,-0.05172965762708392,0.012379704670129665,-0.024303798279568446,-0.017211221774294252,0.014625746428975937,0.11691228206151011,-0.00956183872394704,0.02133034746985898,-0.027335401796691874,0.03943904729955328,0.01173242902638451,0.13231981600087647,-0.04827296215470909],[0.606217008068526,0.5549353136185775,0.39184379418324283,0.4051330156932621,-0.01906703948579216,0.009468248642968644,0.18984720745954556,0.026557158712481183,0.1491974797390854,-0.026638219588585237,-0.0010670229458431455,-0.029961058776714112,-0.02460241519230612,-0.05905153926118557,0.05957144352333356,0.03000906704210222,0.04650669610720075,-0.05456543543956007,0.06590647517586581,0.042832097633009034,0.12661060072158403,-0.03476293004848766],[0.7893593628280632,0.3029645454829994,0.49350873552203584,0.40015434633282904,0.10504937941624659,0.05385828875497712,0.0969982440577666,-0.014996825022943963,0.18175912302871214,-0.02865574344503213,0.018146109667042786,0.02006548897155499,-0.0189093216295053,-0.022899495361093373,0.08520214349865332,0.007112936458805033,0.05014128926632525,-0.11296718906038188,0.055393149091510406,-0.012805711637654376,0.10137204295739417,-0.03961880245544551],[0.8099978471517195,0.2128957058851246,0.526517178996927,0.2900087766162565,0.026733793767527273,0.03329976910701829,0.10629893056778403,0.0008701955077509844,0.13260852608701848,-0.02613267285852225,0.014045192981015345,-0.026821996200422978,-0.00010066395866831193,0.018758154060195428,0.0830551686819791,0.029560311920581995,0.01053861197106602,-0.08059726669802222,-0.010965193776032217,-0.025962394628450437,0.1202005122909053,-0.018549630789238415],[0.8141428774144487,0.28849363770955827,0.49651405937035115,0.27568909806369574,0.04184150498462962,0.027732412229360487,0.10434954830623233,-0.050259627522224654,0.18810108441000767,0.010257207207775792,0.02179249743848773,0.00022571325655887202,-0.0009434653357764131,0.0332681123182112,0.09537150871839262,0.0014780597010531514,0.07134603063820795,-0.039102207575414355,0.04166401828412685,-0.0072161362388925895,0.09703498541848568,0.021610594578472014],[0.7226740641588787,0.322433889685503,0.5089605554371472,0.4050574804268221,0.05026738904675419,0.043528646776074285,0.11483674139119002,0.0230996305779942,0.15754446650860351,-0.03391186887773602,0.01610200260596034,-0.01786670927647887,-0.007838837879052651,0.015958861264456566,0.08132133607405119,0.02969091868865123,0.02543913155982925,-0.07155907019695382,0.022961188305266805,-0.038048056912478874,0.06688078497920343,-0.009061837593095728],[0.0124250909498297,0.515339576309886,0.45802845211940907,0.19435907521916657,0.03756176484719871,0.05665481565765659,0.06987378106200592,0.01668349916749599,0.17574369241716525,-0.056098220010265966,-0.01617729374695023,-0.0021822814693773004,0.06925761611424874,0.04102165652649543,0.02410655275148377,0.03010461786976398,0.08742295698868734,-0.10072368984526046,0.03324326281329963,0.05060114102673113,0.06925490824012097,0.008402401251392048],[0.8257002238499082,0.2528074616140694,0.5206912403468222,0.2885370288761652,0.03581397049002072,0.05317463346285749,0.11087013050901656,0.027769410225460766,0.1344715250668344,0.009572298081918373,0.011543517014486093,-0.030901336506366565,-0.008093123472135573,0.012475770637096623,0.08495254077804758,0.017191888497282863,0.0394170471927996,-0.11419176101593978,0.03505251681480157,-0.00689316474601207,0.13565006065972862,-0.025909964947799288],[0.07894858314934013,0.4510933403445637,0.5171409802773314,0.13684478581211618,0.0191991975738642,0.05297120176894174,0.07539569622365246,0.018226257746425716,0.1679023694407875,-0.05434025414017789,-0.009569381799439901,-0.06262782465310378,0.014870349114748042,-0.012085813777024229,0.03513284258046961,0.04087580030758119,0.02485971646470963,-0.08827219841980416,0.015740279960385573,-0.007548330027028932,0.045985689715236866,-0.05504915737153218],[0.8379241048565836,0.4277514278595796,0.2850174562009108,0.29765633776735934,0.045941329365887455,0.04840433984205154,0.10758450170459846,-0.017918736988088563,0.12160621940265169,-0.006547916039287701,0.015464280936701503,-0.0005650363060320944,0.012075035579357112,-0.010658668470018966,0.10298045922078676,-0.018846946842608316,0.06962764412965648,-0.04621818336949422,0.11808133016807702,-0.00786087647127127,0.056125077606994575,0.0005027843916166577],[0.8378628255558567,0.2894805693933862,0.46073633655449214,0.30417218092483045,0.05236592660566049,0.0044599851187567124,0.06526997639449704,-0.0513714357237903,0.14660747106995395,0.019848644316131626,0.010496874597334532,-0.016634620721525238,0.00040621020949667766,0.02182952643869659,0.07367624876878262,0.04241286882101633,0.008544840471747818,-0.06478482256947433,0.06248900357573274,-0.023649624235597914,0.11196124392254173,0.04981569500042327]];

function t7pComputeMs(rho: number, lastPubRho: number): number {
  const eff = rho > lastPubRho ? rho : lastPubRho;
  const cnt = Math.floor(eff / 25);
  const m1 = cnt >= 1 ? 1 : 0;
  const m0 = cnt >= 2 ? 1 : 0;
  const m2 = cnt >= 3 ? 1 : 0;
  const m3 = cnt >= 4 ? 1 : 0;
  const m4 = cnt >= 7 ? 3 : cnt >= 6 ? 2 : cnt >= 5 ? 1 : 0;
  return m0 | (m1 << 1) | (m2 << 2) | (m3 << 3) | (m4 << 4);
}
function t7pBaselineC2Log(lp: number): number {
  let c2r = Infinity;
  if (lp >= 100) c2r = 100;
  if (lp >= 175) c2r = 10;
  if (lp >= 250) c2r = 20;
  if (lp >= 275) c2r = 50;
  if (lp >= 300) c2r = Infinity;
  return c2r === Infinity ? Infinity : Math.log10(c2r);
}
function t7pEvalParams(lp: number, act: T7PAct | null): Float64Array {
  const v = (lp - 700) / 300;
  const hLo = -v - 1 / 3 > 0 ? -v - 1 / 3 : 0;
  const hHi = v - 1 / 3 > 0 ? v - 1 / 3 : 0;
  const p = new Float64Array(16);
  const dp = act && act.dp ? act.dp : null;
  for (let i = 0; i < 16; i++) {
    let val = T7P_P0[i] + T7P_P1[i] * v + T7P_QLO[i] * hLo + T7P_QHI[i] * hHi;
    if (dp && dp[i]) val += dp[i];
    if (val < T7P_EFF_LO[i]) val = T7P_EFF_LO[i];
    else if (val > T7P_EFF_HI[i]) val = T7P_EFF_HI[i];
    p[i] = val;
  }
  return p;
}
function t7pRankSheetsAll(rho: number): number[] {
  const K = T7P_SHEETS.length;
  if (!T7P_ROUTER_W || T7P_ROUTER_W.length !== K) {
    return Array.from({ length: K }, (_, i) => i);
  }
  const v = (rho - 700) / 300;
  const hLo = -v - 1 / 3 > 0 ? -v - 1 / 3 : 0;
  const hHi = v - 1 / 3 > 0 ? v - 1 / 3 : 0;
  const TWO_PI = Math.PI * 2;
  const t6 = TWO_PI * ((((rho - T7P_CB6) / T7P_CI6) % 1 + 1) % 1);
  const t5 = TWO_PI * ((((rho - T7P_CB5) / T7P_CI5) % 1 + 1) % 1);
  const t3 = TWO_PI * ((((rho - T7P_CB3) / T7P_CI3) % 1 + 1) % 1);
  const c6 = Math.cos(t6), s6 = Math.sin(t6);
  const c5 = Math.cos(t5), s5 = Math.sin(t5);
  const c3 = Math.cos(t3), s3 = Math.sin(t3);
  const phi = [
    1, v, hLo, hHi,
    c6, s6, Math.cos(2 * t6), Math.sin(2 * t6),
    c5, s5, Math.cos(2 * t5), Math.sin(2 * t5),
    c3, s3, Math.cos(2 * t3), Math.sin(2 * t3),
    c6 * c5, c6 * s5, s6 * c5, c6 * c3, c5 * c3, s5 * s3,
  ];
  const scored: { k: number; s: number }[] = [];
  for (let k = 0; k < K; k++) {
    const w = T7P_ROUTER_W[k];
    let s = 0;
    for (let d = 0; d < phi.length; d++) s += w[d] * phi[d];
    scored.push({ k, s });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.map((x) => x.k);
}

function t7pFourMaxAbs(f: number[] | null): number {
  return f ? Math.hypot(f[0], f[1]) + Math.hypot(f[2], f[3]) + Math.hypot(f[4], f[5]) : 0;
}

function t7pFast(
  init: T7PState,
  p: Float64Array,
  act: T7PAct | null,
  dt0: number,
  ddt: number,
  s0: number, s3: number, s4: number, s5: number, s6: number,
  recLast: boolean,
  recordRing: boolean,
  captureVar: number,
  captureLo: number,
  captureHi: number,
  stopAfterCapture: boolean,
  captureMulti: T7PMultiCap | null
): T7PRunRes {
  const lp = init.lastPubRho;
  const tm = init.totMult;
  const ddtActive = ddt > 1 + 1e-12;
  const ldtArr = ddtActive ? t7pGetLogDtLut(dt0, ddt) : null;
  const ldtLen = ldtArr ? ldtArr.length : 0;
  const logDt0 = Math.log10(init.dt);
  const useLdt = Boolean(ldtArr && init.ticks < ldtLen && ldtArr[init.ticks] === logDt0);
  const inv3600 = 1 / 3600;
  const G = T7P_GLOBALS;
  const p0 = p[0], p1 = p[1], p2 = p[2], p3 = p[3], p4 = p[4];
  const p5 = p[5], p6 = p[6], p7 = p[7], p8 = p[8];
  const p9 = p[9], p10 = p[10], p11 = p[11], p12 = p[12];
  const p13 = p[13], p14 = p[14], p15 = p[15];
  const qQ1 = G.qPubQ1, qC5 = G.qPubC5, qC4 = G.qPubC4, qC3 = G.qPubC3;
  const gC3 = G.aGapC3, gC4 = G.aGapC4, gC5 = G.aGapC5;
  const rQ1 = G.aQ1RemC6, rC5 = G.aC5RemC6, rC4 = G.aC4RemC6, rC3 = G.aC3RemC6;
  const wR6 = G.wRemC6 || 0.5, invWR6 = 1 / wR6;
  const anyRemC6 = rQ1 !== 0 || rC5 !== 0 || rC4 !== 0 || rC3 !== 0;
  const gS = G.rawRhoSlope, aS = act ? act.rawRhoSlope : null;
  const gRec = G.rawRhoRec, aRec = act ? act.rawRhoRec : null;
  const gPsh = G.rawRhoPush, aPsh = act ? act.rawRhoPush : null;
  const rr0 = (gS ? gS[0] : 0) + (aS ? aS[0] : 0);
  const rc0 = (gRec ? gRec[0] : 0) + (aRec ? aRec[0] : 0);
  const rp0 = (gPsh ? gPsh[0] : 0) + (aPsh ? aPsh[0] : 0);
  const hasRR0 = (rr0 || rc0 || rp0) !== 0;
  const fQ1 = (act && act.fourQ1) || G.fourQ1;
  const fC3 = (act && act.fourC3) || G.fourC3;
  const fC4 = (act && act.fourC4) || G.fourC4;
  const fC5 = (act && act.fourC5) || G.fourC5;
  const anyFour = Boolean(fQ1 || fC3 || fC4 || fC5);
  const TWO_PI = Math.PI * 2;
  const mQ1 = -t7pFourMaxAbs(fQ1) - 1e-12;
  const m3R = -t7pFourMaxAbs(fC3) - 1e-12;
  const m4R = -t7pFourMaxAbs(fC4) - 1e-12;
  const m5R = -t7pFourMaxAbs(fC5) - 1e-12;

  const mMask = init.mMask;
  const m0 = mMask & 1, m1 = (mMask >> 1) & 1, m2 = (mMask >> 2) & 1, m3 = (mMask >> 3) & 1;
  const c1Mult = 1 + 0.05 * ((mMask >> 4) & 3);

  let rho = init.rho, rho2 = init.rho2, drho13 = init.drho13, drho23 = init.drho23;
  let maxRho = init.maxRho, pubRho = init.pubRho, maxTauH = init.maxTauH, pubT = init.pubT;
  let t = init.t, dt = init.dt, ticks = init.ticks;
  let l0 = init.l0, l1 = init.l1, l2 = init.l2, l3 = init.l3, l4 = init.l4, l5 = init.l5, l6 = init.l6;
  let c0 = l0 === 0 ? T7P_CB0 : T7P_CB0 + T7P_CI0 * (l0 - 1);
  let c1 = T7P_CB1 + T7P_CI1 * l1, c2 = T7P_CB2 + T7P_CI2 * l2, c3 = T7P_CB3 + T7P_CI3 * l3;
  let c4 = T7P_CB4 + T7P_CI4 * l4, c5 = T7P_CB5 + T7P_CI5 * l5, c6 = T7P_CB6 + T7P_CI6 * l6;
  let v0 = t7pQ1Val(l0), v1 = t7pC1Val(l1);
  let v2 = T7P_L10_2 * l2, v3 = T7P_L10_2 * l3, v4 = T7P_L10_2 * l4, v5 = T7P_L10_2 * l5, v6 = T7P_L10_2 * l6;
  let c1B = c1 + Math.log10(10 + l2) < c2;
  let c0B = p0 + p4 * T7P_MOD10[l0 % 10] + mQ1;

  const bLv0: number[] | null = recLast ? [] : null, bT0: number[] | null = recLast ? [] : null;
  const bLv3: number[] | null = recLast ? [] : null, bT3: number[] | null = recLast ? [] : null;
  const bLv4: number[] | null = recLast ? [] : null, bT4: number[] | null = recLast ? [] : null;
  const bLv5: number[] | null = recLast ? [] : null, bT5: number[] | null = recLast ? [] : null;
  const bLv6: number[] | null = recLast ? [] : null, bT6: number[] | null = recLast ? [] : null;
  const snapRing: T7PState[] | null = recordRing ? [init] : null;
  let nextRingRho = recordRing ? lp - 6.0 : Infinity;

  const capSingle = captureVar >= 0 && captureHi >= captureLo;
  const captureSnaps: (T7PState | null)[] | null = capSingle ? new Array(captureHi - captureLo + 1).fill(null) : null;
  const mDone = captureMulti ? [false, false, false, false, false] : null;
  let multiRem = 0;
  if (captureMulti) {
    for (let j = 0; j < 5; j++) if (captureMulti.mask[j]) multiRem++;
  }
  const needPrev = capSingle || captureMulti !== null;
  const prev: T7PState | null = needPrev ? {
    lastPubRho: lp, totMult: tm, rho, rho2, drho13, drho23, maxRho, pubRho, maxTauH, pubT, t, dt, ticks,
    l0, l1, l2, l3, l4, l5, l6, mMask,
  } : null;

  const AC = T7P_ADD2_C;
  while (!(pubRho >= T7P_PUB_UNLOCK && t > pubT * 2)) {
    if ((ticks & 4095) === 0 && !global.simulating) break;
    const r1 = rho > 0 ? rho : 0;
    const r2 = rho2 > 0 ? rho2 : 0;
    const dr11 = v1 * c1Mult + v2;
    const dr12 = m1 ? T7P_L10_1P5 + v3 + r1 * 0.5 : 0;
    const dr21 = m0 ? v4 : 0;
    const dr22 = m2 ? T7P_L10_1P5 + v5 + r2 * 0.5 : 0;
    if (m3) {
      const a1 = T7P_L10_0P5 + v6 + r2 * 0.5 - r1 * 0.5;
      const b1 = r1 + 2;
      const mn1 = a1 < b1 ? a1 : b1;
      const q1p = drho13 + 2;
      drho13 = q1p < mn1 ? q1p : mn1;
      const a2 = T7P_L10_0P5 + v6 + r1 * 0.5 - r2 * 0.5;
      const b2 = r2 + 2;
      const mn2 = a2 < b2 ? a2 : b2;
      const q2p = drho23 + 2;
      drho23 = q2p < mn2 ? q2p : mn2;
    } else {
      drho13 = 0; drho23 = 0;
    }
    const dtq1 = (ddtActive ? (useLdt && ticks < ldtLen ? ldtArr![ticks] : Math.log10(dt)) : logDt0) + v0 + tm;
    let d1: number;
    if (dr12 - dr11 > 16.5) d1 = dr12;
    else {
      const mx = dr11 > dr12 ? dr11 : dr12, mn = dr11 > dr12 ? dr12 : dr11, d = mn - mx;
      if (d < -16.5) d1 = mx;
      else {
        const x = -d * 128, ix = x | 0, tt = ix + 0.5 - x, o = ix * 6;
        const y = AC[o] + tt * (AC[o + 1] + tt * (AC[o + 2] + tt * (AC[o + 3] + tt * (AC[o + 4] + tt * AC[o + 5]))));
        const lo = mx + (y - 6e-16), hi = mx + (y + 6e-16);
        d1 = lo === hi ? lo : mx + Math.log10(1 + 10 ** d);
      }
    }
    {
      const mx = d1 > drho13 ? d1 : drho13, mn = d1 > drho13 ? drho13 : d1, d = mn - mx;
      if (d >= -16.5) {
        const x = -d * 128, ix = x | 0, tt = ix + 0.5 - x, o = ix * 6;
        const y = AC[o] + tt * (AC[o + 1] + tt * (AC[o + 2] + tt * (AC[o + 3] + tt * (AC[o + 4] + tt * AC[o + 5]))));
        const lo = mx + (y - 6e-16), hi = mx + (y + 6e-16);
        d1 = lo === hi ? lo : mx + Math.log10(1 + 10 ** d);
      } else d1 = mx;
    }
    let d2: number;
    if (dr22 - dr21 > 16.5) d2 = dr22;
    else {
      const mx = dr21 > dr22 ? dr21 : dr22, mn = dr21 > dr22 ? dr22 : dr21, d = mn - mx;
      if (d < -16.5) d2 = mx;
      else {
        const x = -d * 128, ix = x | 0, tt = ix + 0.5 - x, o = ix * 6;
        const y = AC[o] + tt * (AC[o + 1] + tt * (AC[o + 2] + tt * (AC[o + 3] + tt * (AC[o + 4] + tt * AC[o + 5]))));
        const lo = mx + (y - 6e-16), hi = mx + (y + 6e-16);
        d2 = lo === hi ? lo : mx + Math.log10(1 + 10 ** d);
      }
    }
    {
      const mx = d2 > drho23 ? d2 : drho23, mn = d2 > drho23 ? drho23 : d2, d = mn - mx;
      if (d >= -16.5) {
        const x = -d * 128, ix = x | 0, tt = ix + 0.5 - x, o = ix * 6;
        const y = AC[o] + tt * (AC[o + 1] + tt * (AC[o + 2] + tt * (AC[o + 3] + tt * (AC[o + 4] + tt * AC[o + 5]))));
        const lo = mx + (y - 6e-16), hi = mx + (y + 6e-16);
        d2 = lo === hi ? lo : mx + Math.log10(1 + 10 ** d);
      } else d2 = mx;
    }
    {
      const inc = dtq1 + d1, mx = rho > inc ? rho : inc, mn = rho > inc ? inc : rho, d = mn - mx;
      if (d >= -16.5) {
        const x = -d * 128, ix = x | 0, tt = ix + 0.5 - x, o = ix * 6;
        const y = AC[o] + tt * (AC[o + 1] + tt * (AC[o + 2] + tt * (AC[o + 3] + tt * (AC[o + 4] + tt * AC[o + 5]))));
        const lo = mx + (y - 6e-16), hi = mx + (y + 6e-16);
        rho = lo === hi ? lo : mx + Math.log10(1 + 10 ** d);
      } else rho = mx;
    }
    {
      const inc = dtq1 + d2, mx = rho2 > inc ? rho2 : inc, mn = rho2 > inc ? inc : rho2, d = mn - mx;
      if (d >= -16.5) {
        const x = -d * 128, ix = x | 0, tt = ix + 0.5 - x, o = ix * 6;
        const y = AC[o] + tt * (AC[o + 1] + tt * (AC[o + 2] + tt * (AC[o + 3] + tt * (AC[o + 4] + tt * AC[o + 5]))));
        const lo = mx + (y - 6e-16), hi = mx + (y + 6e-16);
        rho2 = lo === hi ? lo : mx + Math.log10(1 + 10 ** d);
      } else rho2 = mx;
    }
    if (rho > maxRho) maxRho = rho;
    t += dt / 1.5;
    if (ddtActive) dt *= ddt;
    const tauH = (maxRho - lp) / (t * inv3600);
    if (maxTauH < tauH || pubRho < T7P_PUB_UNLOCK) { maxTauH = tauH; pubT = t; pubRho = maxRho; }
    ticks++;

    const diff = maxRho - lp;
    let uP = 0, uP2 = 0, uR = 0, rem6 = 0;
    if (diff >= 0) { uP = diff * 0.4; if (uP > 1.5) uP = 1.5; uP2 = uP * uP; }
    else { uR = (-diff) * 0.2; if (uR > 1.0) uR = 1.0; }
    if (anyRemC6 && rho < c6) { const gap = c6 - rho; if (gap < wR6) rem6 = 1 - gap * invWR6; }
    const rPost = rho > 0 ? rho : 0;
    const rg = (rho2 > 0 ? rho2 : 0) - rPost;
    const drPost = hasRR0 ? rPost - lp : 0;
    const dR0 = hasRR0 ? (drPost < 0 ? rr0 + rc0 : rr0 + rp0) * drPost : 0;
    let enter =
      (m3 && l6 < s6 && rho > c6) ||
      (l0 < s0 && rho > c0 && c0 + c0B + p5 * uP + qQ1 * uP2 + p9 * uR + rQ1 * rem6 + dR0 < c6) ||
      (c1B && rho > c1);
    if (!enter) {
      if (m2 && l5 < s5 && rho > c5) {
        const s = d2 - dr22, sh = s > 4 ? 4 : (s > 0 ? s : 0);
        if (c5 + p3 + p6 * uP + qC5 * uP2 + p10 * uR + p14 * sh + gC5 * rg + rC5 * rem6 + m5R < c6) enter = true;
      }
      if (!enter && m0 && l4 < s4 && rho > c4) {
        const s = d2 - dr21, sh = s > 4 ? 4 : (s > 0 ? s : 0);
        if (c4 + p2 + p7 * uP + qC4 * uP2 + p11 * uR + p15 * sh + gC4 * rg + rC4 * rem6 + m4R < c6) enter = true;
      }
      if (!enter && m1 && l3 < s3 && rho > c3) {
        const s = d1 - dr12, sh = s > 4 ? 4 : (s > 0 ? s : 0);
        if (c3 + p1 + p8 * uP + qC3 * uP2 + p12 * uR + p13 * sh + gC3 * rg + rC3 * rem6 + m3R < c6) enter = true;
      }
    }

    const pl0 = l0, pl3 = l3, pl4 = l4, pl5 = l5, pl6 = l6;
    if (enter) {
      let fq1V = 0, fc3V = 0, fc4V = 0, fc5V = 0;
      if (anyFour) {
        const a6 = TWO_PI * ((((rPost - T7P_CB6) / T7P_CI6) % 1 + 1) % 1);
        const a5 = TWO_PI * ((((rPost - T7P_CB5) / T7P_CI5) % 1 + 1) % 1);
        const a3 = TWO_PI * ((((rPost - T7P_CB3) / T7P_CI3) % 1 + 1) % 1);
        const cs6 = Math.cos(a6), sn6 = Math.sin(a6), cs5 = Math.cos(a5), sn5 = Math.sin(a5), cs3 = Math.cos(a3), sn3 = Math.sin(a3);
        if (fQ1) fq1V = fQ1[0]*cs6 + fQ1[1]*sn6 + fQ1[2]*cs5 + fQ1[3]*sn5 + fQ1[4]*cs3 + fQ1[5]*sn3;
        if (fC3) fc3V = fC3[0]*cs6 + fC3[1]*sn6 + fC3[2]*cs5 + fC3[3]*sn5 + fC3[4]*cs3 + fC3[5]*sn3;
        if (fC4) fc4V = fC4[0]*cs6 + fC4[1]*sn6 + fC4[2]*cs5 + fC4[3]*sn5 + fC4[4]*cs3 + fC4[5]*sn3;
        if (fC5) fc5V = fC5[0]*cs6 + fC5[1]*sn6 + fC5[2]*cs5 + fC5[3]*sn5 + fC5[4]*cs3 + fC5[5]*sn3;
      }
      const s12 = d1 - dr12, sh12 = s12 > 4 ? 4 : (s12 > 0 ? s12 : 0);
      const s22 = d2 - dr22, sh22 = s22 > 4 ? 4 : (s22 > 0 ? s22 : 0);
      const s21 = d2 - dr21, sh21 = s21 > 4 ? 4 : (s21 > 0 ? s21 : 0);
      const thr5 = p3 + p6 * uP + qC5 * uP2 + p10 * uR + p14 * sh22 + gC5 * rg + rC5 * rem6 + fc5V;
      const thr3 = p1 + p8 * uP + qC3 * uP2 + p12 * uR + p13 * sh12 + gC3 * rg + rC3 * rem6 + fc3V;
      const thr4 = p2 + p7 * uP + qC4 * uP2 + p11 * uR + p15 * sh21 + gC4 * rg + rC4 * rem6 + fc4V;
      let thr0 = p0 + p4 * T7P_MOD10[l0 % 10] + p5 * uP + qQ1 * uP2 + p9 * uR + rQ1 * rem6 + dR0 + fq1V;
      const rec = recLast && maxRho + 5 > lp;
      while (m3 && l6 < s6 && rho > c6) {
        if (rec) { bLv6!.push(l6 + 1); bT6!.push(t); }
        rho = t7pSub2(rho, c6); l6++; v6 = T7P_L10_2 * l6; c6 = T7P_CB6 + T7P_CI6 * l6;
      }
      while (m2 && l5 < s5 && rho > c5 && c5 + thr5 < c6) {
        if (rec) { bLv5!.push(l5 + 1); bT5!.push(t); }
        rho = t7pSub2(rho, c5); l5++; v5 = T7P_L10_2 * l5; c5 = T7P_CB5 + T7P_CI5 * l5;
      }
      while (m0 && l4 < s4 && rho > c4 && c4 + thr4 < c6) {
        if (rec) { bLv4!.push(l4 + 1); bT4!.push(t); }
        rho = t7pSub2(rho, c4); l4++; v4 = T7P_L10_2 * l4; c4 = T7P_CB4 + T7P_CI4 * l4;
      }
      while (m1 && l3 < s3 && rho > c3 && c3 + thr3 < c6) {
        if (rec) { bLv3!.push(l3 + 1); bT3!.push(t); }
        rho = t7pSub2(rho, c3); l3++; v3 = T7P_L10_2 * l3; c3 = T7P_CB3 + T7P_CI3 * l3;
      }
      if (c1B && rho > c1) {
        while (rho > c1 && c1 + 1 < c2) { rho = t7pSub2(rho, c1); l1++; v1 = t7pC1Val(l1); c1 = T7P_CB1 + T7P_CI1 * l1; }
        c1B = c1 + 1 < c2;
      }
      while (l0 < s0 && rho > c0 && c0 + thr0 < c6) {
        if (rec) { bLv0!.push(l0 + 1); bT0!.push(t); }
        rho = t7pSub2(rho, c0); l0++; v0 = t7pQ1Val(l0); c0 = T7P_CB0 + T7P_CI0 * (l0 - 1);
        if (p4 !== 0 && rho > c0) {
          const rc = anyRemC6 && rho < c6 && c6 - rho < wR6 ? 1 - (c6 - rho) * invWR6 : 0;
          const dr = hasRR0 ? (rho > 0 ? rho : 0) - lp : 0;
          const dr0n = hasRR0 ? (dr < 0 ? rr0 + rc0 : rr0 + rp0) * dr : 0;
          thr0 = p0 + p4 * T7P_MOD10[l0 % 10] + p5 * uP + qQ1 * uP2 + p9 * uR + rQ1 * rc + dr0n + fq1V;
        }
      }
      if (l0 !== pl0) c0B = p0 + p4 * T7P_MOD10[l0 % 10] + mQ1;
    }

    if (prev) {
      if (capSingle) {
        const pLv = captureVar === 0 ? pl0 : captureVar === 1 ? pl3 : captureVar === 2 ? pl4 : captureVar === 3 ? pl5 : pl6;
        const cLv = captureVar === 0 ? l0 : captureVar === 1 ? l3 : captureVar === 2 ? l4 : captureVar === 3 ? l5 : l6;
        if (cLv > pLv) {
          if (cLv > captureLo && pLv <= captureHi) {
            const cp: T7PState = {
              lastPubRho: prev.lastPubRho, totMult: prev.totMult,
              rho: prev.rho, rho2: prev.rho2, drho13: prev.drho13, drho23: prev.drho23,
              maxRho: prev.maxRho, pubRho: prev.pubRho, maxTauH: prev.maxTauH, pubT: prev.pubT,
              t: prev.t, dt: prev.dt, ticks: prev.ticks,
              l0: prev.l0, l1: prev.l1, l2: prev.l2, l3: prev.l3, l4: prev.l4, l5: prev.l5, l6: prev.l6, mMask: prev.mMask,
            };
            const sLo = pLv > captureLo ? pLv : captureLo;
            const sHi = cLv - 1 < captureHi ? cLv - 1 : captureHi;
            for (let lv = sLo; lv <= sHi; lv++) captureSnaps![lv - captureLo] = cp;
          }
          if (stopAfterCapture && cLv > captureHi) {
            return { tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp, lastLv: null, snapRing: null, captureSnaps, stoppedEarly: true, ticks, l0, l1, l2, l3, l4, l5, l6 };
          }
        }
      } else if (captureMulti && (l0 > pl0 || l3 > pl3 || l4 > pl4 || l5 > pl5 || l6 > pl6)) {
        let cp: T7PState | null = null;
        for (let j = 0; j < 5; j++) {
          if (!captureMulti.mask[j] || mDone![j]) continue;
          const pLv = j === 0 ? pl0 : j === 1 ? pl3 : j === 2 ? pl4 : j === 3 ? pl5 : pl6;
          const cLv = j === 0 ? l0 : j === 1 ? l3 : j === 2 ? l4 : j === 3 ? l5 : l6;
          if (cLv > pLv) {
            if (cLv > captureMulti.lo[j] && pLv <= captureMulti.hi[j]) {
              if (!cp) {
                cp = {
                  lastPubRho: prev.lastPubRho, totMult: prev.totMult,
                  rho: prev.rho, rho2: prev.rho2, drho13: prev.drho13, drho23: prev.drho23,
                  maxRho: prev.maxRho, pubRho: prev.pubRho, maxTauH: prev.maxTauH, pubT: prev.pubT,
                  t: prev.t, dt: prev.dt, ticks: prev.ticks,
                  l0: prev.l0, l1: prev.l1, l2: prev.l2, l3: prev.l3, l4: prev.l4, l5: prev.l5, l6: prev.l6, mMask: prev.mMask,
                };
              }
              const sLo = pLv > captureMulti.lo[j] ? pLv : captureMulti.lo[j];
              const sHi = cLv - 1 < captureMulti.hi[j] ? cLv - 1 : captureMulti.hi[j];
              const arr = captureMulti.snaps[j]!;
              for (let lv = sLo; lv <= sHi; lv++) arr[lv - captureMulti.lo[j]] = cp;
            }
            if (cLv > captureMulti.hi[j]) { mDone![j] = true; multiRem--; }
          }
        }
        if (stopAfterCapture && multiRem === 0) {
          return { tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp, lastLv: null, snapRing: null, captureMulti, stoppedEarly: true, ticks, l0, l1, l2, l3, l4, l5, l6 };
        }
      }
      prev.rho = rho; prev.rho2 = rho2; prev.drho13 = drho13; prev.drho23 = drho23;
      prev.maxRho = maxRho; prev.pubRho = pubRho; prev.maxTauH = maxTauH; prev.pubT = pubT;
      prev.t = t; prev.dt = dt; prev.ticks = ticks;
      prev.l0 = l0; prev.l1 = l1; prev.l2 = l2; prev.l3 = l3; prev.l4 = l4; prev.l5 = l5; prev.l6 = l6; prev.mMask = mMask;
    }

    if (snapRing && maxRho >= nextRingRho) {
      snapRing.push({ lastPubRho: lp, totMult: tm, rho, rho2, drho13, drho23, maxRho, pubRho, maxTauH, pubT, t, dt, ticks, l0, l1, l2, l3, l4, l5, l6, mMask });
      nextRingRho = maxRho + 0.25;
    }
  }

  let lastLv: number[] | null = null;
  if (recLast) {
    const pick = (lvs: number[], ts: number[]) => {
      let i = ts.length - 1;
      while (i >= 0 && ts[i] > pubT) i--;
      return i >= 0 ? lvs[i] : 0;
    };
    lastLv = [pick(bLv0!, bT0!), pick(bLv3!, bT3!), pick(bLv4!, bT4!), pick(bLv5!, bT5!), pick(bLv6!, bT6!)];
  }
  return { tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp, lastLv, snapRing, captureSnaps, captureMulti, stoppedEarly: false, ticks, l0, l1, l2, l3, l4, l5, l6 };
}

function t7pForward(
  init: T7PState,
  p: Float64Array,
  act: T7PAct | null,
  c2Log: number,
  capRho: number,
  dt0: number,
  ddt: number,
  isBase: boolean,
  s0: number, s3: number, s4: number, s5: number, s6: number,
  recLast: boolean,
  recordRing: boolean,
  forkW0: number,
  forkQ1Only: boolean,
  bvDelta: number | null,
  dynRec = false,
  stopAtRho = Infinity,
  capW: [number, number, number, number, number] | null = null,
  captureVar = -1,
  captureLo = 0,
  captureHi = -1,
  stopAfterCapture = false,
  capturePilotSnaps = false,
  captureMulti: T7PMultiCap | null = null
): T7PRunRes {
  const lp = init.lastPubRho;
  const tm = init.totMult;
  const updateMs = lp < 175;
  const hasCap = capRho < Infinity;
  const ddtActive = ddt > 1 + 1e-12;
  const hasC2 = c2Log < Infinity;
  const inv3600 = 1 / 3600;
  const G = T7P_GLOBALS;
  if (
    !isBase && !updateMs && !hasCap && !hasC2 &&
    !dynRec && !forkQ1Only && bvDelta === null &&
    stopAtRho === Infinity && !capW && !capturePilotSnaps &&
    !(G.earlyC2MaxRho > 0) && !G.kQ1PreDec && !G.kQ1PreDec8 &&
    !G.aQ1RemC5 && !G.aC4RemC5 && !G.aC3RemC5 && !G.aQ1RemC3 &&
    !G.aC5PubShare && !G.aC4PubShare && !G.aC3PubShare
  ) {
    const _gS = G.rawRhoSlope, _aS = act ? act.rawRhoSlope : null;
    const _gR = G.rawRhoRec, _aR = act ? act.rawRhoRec : null;
    const _gP = G.rawRhoPush, _aP = act ? act.rawRhoPush : null;
    const _hasRR345 =
      ((_gS ? _gS[1] : 0) + (_aS ? _aS[1] : 0) || (_gR ? _gR[1] : 0) + (_aR ? _aR[1] : 0) || (_gP ? _gP[1] : 0) + (_aP ? _aP[1] : 0) ||
       (_gS ? _gS[2] : 0) + (_aS ? _aS[2] : 0) || (_gR ? _gR[2] : 0) + (_aR ? _aR[2] : 0) || (_gP ? _gP[2] : 0) + (_aP ? _aP[2] : 0) ||
       (_gS ? _gS[3] : 0) + (_aS ? _aS[3] : 0) || (_gR ? _gR[3] : 0) + (_aR ? _aR[3] : 0) || (_gP ? _gP[3] : 0) + (_aP ? _aP[3] : 0)) !== 0;
    if (!_hasRR345) {
      return t7pFast(init, p, act, dt0, ddt, s0, s3, s4, s5, s6, recLast, recordRing, captureVar, captureLo, captureHi, stopAfterCapture, captureMulti);
    }
  }
  const { qPubQ1, qPubC5, qPubC4, qPubC3, aGapC3, aGapC4, aGapC5, aQ1RemC6, aC5RemC6, aC4RemC6, aC3RemC6, aQ1RemC5, aC4RemC5, aC3RemC5, aQ1RemC3, wRemC6, wRemC5, kQ1PreDec, kQ1PreDec8, aC5PubShare, aC4PubShare, aC3PubShare, earlyC2MaxRho, earlyC2Log } = G;
  const invWRemC6 = 1 / (wRemC6 || 0.5);
  const invWRemC5 = 1 / (wRemC5 || 0.5);
  const anyRemC6 = aQ1RemC6 !== 0 || aC5RemC6 !== 0 || aC4RemC6 !== 0 || aC3RemC6 !== 0;
  const anyRemC5 = aQ1RemC5 !== 0 || aC4RemC5 !== 0 || aC3RemC5 !== 0;
  const anyRemC3 = aQ1RemC3 !== 0;
  const anyPreDec = kQ1PreDec !== 0 || kQ1PreDec8 !== 0;
  const fQ1 = (act && act.fourQ1) || G.fourQ1;
  const fC3 = (act && act.fourC3) || G.fourC3;
  const fC4 = (act && act.fourC4) || G.fourC4;
  const fC5 = (act && act.fourC5) || G.fourC5;
  const anyFour = Boolean(fQ1 || fC3 || fC4 || fC5);
  const TWO_PI = Math.PI * 2;
  const fMaxQ1 = t7pFourMaxAbs(fQ1);
  const fMax3 = t7pFourMaxAbs(fC3);
  const fMax4 = t7pFourMaxAbs(fC4);
  const fMax5 = t7pFourMaxAbs(fC5);
  const mC5Rem = -fMax5 - 1e-12;
  const mC3Rem = Math.min(0, aC3RemC5) - fMax3 - 1e-12;
  const mC4Rem = Math.min(0, aC4RemC5) - fMax4 - 1e-12;
  const mQ1Rem35 = Math.min(0, aQ1RemC5) + Math.min(0, aQ1RemC3) - fMaxQ1 - 1e-12;

  let lp0 = p[0], lp1 = p[1], lp2 = p[2], lp3 = p[3], lp4 = p[4];
  let lp5 = p[5], lp6 = p[6], lp7 = p[7], lp8 = p[8];
  let lp9 = p[9], lp10 = p[10], lp11 = p[11], lp12 = p[12];
  let lp13 = p[13], lp14 = p[14], lp15 = p[15];

  const gS = G.rawRhoSlope, aS = act ? act.rawRhoSlope : null;
  const gRec = G.rawRhoRec, aRec = act ? act.rawRhoRec : null;
  const gPsh = G.rawRhoPush, aPsh = act ? act.rawRhoPush : null;
  const rr0 = (gS ? gS[0] : 0) + (aS ? aS[0] : 0);
  const rr1 = (gS ? gS[1] : 0) + (aS ? aS[1] : 0);
  const rr2 = (gS ? gS[2] : 0) + (aS ? aS[2] : 0);
  const rr3 = (gS ? gS[3] : 0) + (aS ? aS[3] : 0);
  const rc0 = (gRec ? gRec[0] : 0) + (aRec ? aRec[0] : 0);
  const rc1 = (gRec ? gRec[1] : 0) + (aRec ? aRec[1] : 0);
  const rc2 = (gRec ? gRec[2] : 0) + (aRec ? aRec[2] : 0);
  const rc3 = (gRec ? gRec[3] : 0) + (aRec ? aRec[3] : 0);
  const rp0 = (gPsh ? gPsh[0] : 0) + (aPsh ? aPsh[0] : 0);
  const rp1 = (gPsh ? gPsh[1] : 0) + (aPsh ? aPsh[1] : 0);
  const rp2 = (gPsh ? gPsh[2] : 0) + (aPsh ? aPsh[2] : 0);
  const rp3 = (gPsh ? gPsh[3] : 0) + (aPsh ? aPsh[3] : 0);
  const hasRR0 = (rr0 || rc0 || rp0) !== 0;
  const hasRR3 = (rr1 || rc1 || rp1) !== 0;
  const hasRR4 = (rr2 || rc2 || rp2) !== 0;
  const hasRR5 = (rr3 || rc3 || rp3) !== 0;
  const hasRawRho = hasRR0 || hasRR3 || hasRR4 || hasRR5;

  const dynSwitchRho = dynRec ? lp + G.dynSwitchOff : -Infinity;
  let lastDynCell = NaN;
  let dynP = p;
  let dynIsP = true;

  let rho = init.rho, rho2 = init.rho2, drho13 = init.drho13, drho23 = init.drho23;
  let maxRho = init.maxRho, pubRho = init.pubRho, maxTauH = init.maxTauH, pubT = init.pubT;
  let t = init.t, dt = init.dt, ticks = init.ticks;
  let l0 = init.l0, l1 = init.l1, l2 = init.l2, l3 = init.l3, l4 = init.l4, l5 = init.l5, l6 = init.l6;
  let c0 = l0 === 0 ? T7P_CB0 : T7P_CB0 + T7P_CI0 * (l0 - 1);
  let c1 = T7P_CB1 + T7P_CI1 * l1, c2 = T7P_CB2 + T7P_CI2 * l2, c3 = T7P_CB3 + T7P_CI3 * l3;
  let c4 = T7P_CB4 + T7P_CI4 * l4, c5 = T7P_CB5 + T7P_CI5 * l5, c6 = T7P_CB6 + T7P_CI6 * l6;
  let v0 = t7pQ1Val(l0), v1 = t7pC1Val(l1);
  let v2 = T7P_L10_2 * l2, v3 = T7P_L10_2 * l3, v4 = T7P_L10_2 * l4, v5 = T7P_L10_2 * l5, v6 = T7P_L10_2 * l6;
  let mMask = init.mMask;
  let m0 = mMask & 1, m1 = (mMask >> 1) & 1, m2 = (mMask >> 2) & 1, m3 = (mMask >> 3) & 1, m4 = (mMask >> 4) & 3;
  let c1Mult = 1 + 0.05 * m4;

  let l1Log = Math.log10(10 + l2);
  let c1Buyable = c1 + l1Log < c2;
  let effHasC2 = hasC2 || (earlyC2MaxRho > 0 && maxRho < earlyC2MaxRho);
  const effC2Log = hasC2 ? c2Log : earlyC2Log;
  let c2Buyable = effHasC2 && c2 + effC2Log < c6;
  const d0Init = l0 % 10;
  let c0Base = lp0 + lp4 * T7P_MOD10[d0Init] + (anyPreDec ? (d0Init === 9 ? kQ1PreDec : d0Init === 8 ? kQ1PreDec8 : 0) : 0) + mQ1Rem35;

  const snapRing: T7PState[] | null = recordRing ? [init] : null;
  let nextRingRho = recordRing ? lp - 6.0 : Infinity;
  const captureSnaps: (T7PState | null)[] | null = captureVar >= 0 && captureHi >= captureLo ? new Array(captureHi - captureLo + 1).fill(null) : null;
  const mDone = captureMulti ? [false, false, false, false, false] : null;
  let multiRem = 0;
  if (captureMulti) {
    for (let j = 0; j < 5; j++) if (captureMulti.mask[j]) multiRem++;
  }
  const pilotBuySnaps: Map<number, T7PState>[] | null = capturePilotSnaps ? [new Map(), new Map(), new Map(), new Map(), new Map()] : null;
  const needPrevSnap = Boolean(capW || captureSnaps || captureMulti || pilotBuySnaps);
  let prevSnap: T7PState | null = needPrevSnap ? {
    lastPubRho: lp, totMult: tm, rho, rho2, drho13, drho23, maxRho, pubRho, maxTauH, pubT, t, dt, ticks,
    l0, l1, l2, l3, l4, l5, l6, mMask,
  } : null;
  const ldtArr = ddtActive ? t7pGetLogDtLut(dt0, ddt) : null;
  const ldtLen = ldtArr ? ldtArr.length : 0;
  const logDt0 = Math.log10(dt);
  const useLdt = Boolean(ldtArr && ticks < ldtLen && ldtArr[ticks] === logDt0);
  let bestFork: T7PRunRes | null = null;
  const bLv0: number[] | null = recLast ? [] : null, bT0: number[] | null = recLast ? [] : null;
  const bLv3: number[] | null = recLast ? [] : null, bT3: number[] | null = recLast ? [] : null;
  const bLv4: number[] | null = recLast ? [] : null, bT4: number[] | null = recLast ? [] : null;
  const bLv5: number[] | null = recLast ? [] : null, bT5: number[] | null = recLast ? [] : null;
  const bLv6: number[] | null = recLast ? [] : null, bT6: number[] | null = recLast ? [] : null;
  const bv: varBuy[] | null = bvDelta !== null ? [] : null;

  while (!(pubRho >= T7P_PUB_UNLOCK && ((hasCap && maxRho >= capRho) || t > pubT * 2))) {
    if ((ticks & 4095) === 0 && !global.simulating) break;
    const vc1 = v1 * c1Mult;
    const r1 = rho > 0 ? rho : 0;
    const r2 = rho2 > 0 ? rho2 : 0;
    const drho11 = vc1 + v2;
    const drho12 = m1 ? T7P_L10_1P5 + v3 + r1 * 0.5 : 0;
    const drho21 = m0 ? v4 : 0;
    const drho22 = m2 ? T7P_L10_1P5 + v5 + r2 * 0.5 : 0;
    if (m3) {
      const a1 = T7P_L10_0P5 + v6 + r2 * 0.5 - r1 * 0.5;
      const b1 = r1 + 2;
      const min1 = a1 < b1 ? a1 : b1;
      const p1 = drho13 + 2;
      drho13 = p1 < min1 ? p1 : min1;
      const a2 = T7P_L10_0P5 + v6 + r1 * 0.5 - r2 * 0.5;
      const b2 = r2 + 2;
      const min2 = a2 < b2 ? a2 : b2;
      const p2 = drho23 + 2;
      drho23 = p2 < min2 ? p2 : min2;
    } else {
      drho13 = 0; drho23 = 0;
    }
    const dtq1 = (ddtActive ? (useLdt && ticks < ldtLen ? ldtArr![ticks] : Math.log10(dt)) : logDt0) + v0 + tm;
    const d1a = (drho12 - drho11 > 16.5) ? drho12 : t7pAdd2(drho11, drho12);
    const d1Tot = t7pAdd2(d1a, drho13);
    const d2a = (drho22 - drho21 > 16.5) ? drho22 : t7pAdd2(drho21, drho22);
    const d2Tot = t7pAdd2(d2a, drho23);
    rho = t7pAdd2(rho, dtq1 + d1Tot);
    rho2 = t7pAdd2(rho2, dtq1 + d2Tot);
    const rhoGap = (rho2 > 0 ? rho2 : 0) - (rho > 0 ? rho : 0);

    if (rho > maxRho) maxRho = rho;
    t += dt / 1.5;
    if (ddtActive) dt *= ddt;
    const tauH = (maxRho - lp) / (t * inv3600);
    if (maxTauH < tauH || pubRho < T7P_PUB_UNLOCK || (hasCap && maxRho >= capRho)) {
      maxTauH = tauH; pubT = t; pubRho = maxRho;
    }
    ticks++;
    if (updateMs) {
      mMask = t7pComputeMs(maxRho, lp);
      m0 = mMask & 1; m1 = (mMask >> 1) & 1; m2 = (mMask >> 2) & 1; m3 = (mMask >> 3) & 1; m4 = (mMask >> 4) & 3;
      c1Mult = 1 + 0.05 * m4;
    }
    if (earlyC2MaxRho > 0 && !hasC2) {
      const newEff = maxRho < earlyC2MaxRho;
      if (newEff !== effHasC2) {
        effHasC2 = newEff;
        c2Buyable = effHasC2 && c2 + effC2Log < c6;
      }
    }

    if (dynRec && T7P_ROUTER_W && !isBase) {
      if (maxRho < dynSwitchRho) {
        const cell = Math.floor((maxRho + 0.5) * 2) * 0.5;
        if (cell !== lastDynCell) {
          lastDynCell = cell;
          const bestK = t7pRankSheetsAll(cell)[0];
          dynP = t7pEvalParams(lp, T7P_SHEETS[bestK]);
          dynIsP = false;
          lp0 = dynP[0]; lp1 = dynP[1]; lp2 = dynP[2]; lp3 = dynP[3]; lp4 = dynP[4];
          lp5 = dynP[5]; lp6 = dynP[6]; lp7 = dynP[7]; lp8 = dynP[8]; lp9 = dynP[9];
          lp10 = dynP[10]; lp11 = dynP[11]; lp12 = dynP[12]; lp13 = dynP[13]; lp14 = dynP[14]; lp15 = dynP[15];
          const d0c = l0 % 10;
          c0Base = lp0 + lp4 * T7P_MOD10[d0c] + (anyPreDec ? (d0c === 9 ? kQ1PreDec : d0c === 8 ? kQ1PreDec8 : 0) : 0) + mQ1Rem35;
        }
      } else if (!dynIsP) {
        dynP = p;
        dynIsP = true;
        lp0 = p[0]; lp1 = p[1]; lp2 = p[2]; lp3 = p[3]; lp4 = p[4];
        lp5 = p[5]; lp6 = p[6]; lp7 = p[7]; lp8 = p[8]; lp9 = p[9];
        lp10 = p[10]; lp11 = p[11]; lp12 = p[12]; lp13 = p[13]; lp14 = p[14]; lp15 = p[15];
        const d0c = l0 % 10;
        c0Base = lp0 + lp4 * T7P_MOD10[d0c] + (anyPreDec ? (d0c === 9 ? kQ1PreDec : d0c === 8 ? kQ1PreDec8 : 0) : 0) + mQ1Rem35;
      }
    }

    let uPub = 0, uPub2 = 0, uRec = 0, remC6 = 0;
    let canAfford = false;
    if (isBase) {
      canAfford =
        (m3 && l6 < s6 && rho > c6) ||
        (m2 && l5 < s5 && rho > c5 && c5 + T7P_L10_4 < c6) ||
        (m0 && l4 < s4 && rho > c4 && c4 + 1 < c6) ||
        (m1 && l3 < s3 && rho > c3 && c3 + 1 < c6) ||
        (l0 < s0 && rho > c0 && c0 + T7P_L10_4 < c6) ||
        (c1Buyable && rho > c1) ||
        (c2Buyable && rho > c2);
    } else {
      const diff = maxRho - lp;
      if (diff >= 0) {
        uPub = diff * 0.4; if (uPub > 1.5) uPub = 1.5; uPub2 = uPub * uPub;
      } else {
        uRec = (-diff) * 0.2; if (uRec > 1.0) uRec = 1.0;
      }
      if (anyRemC6 && rho < c6) {
        const gap = c6 - rho; if (gap < wRemC6) remC6 = 1 - gap * invWRemC6;
      }
      const drPost = hasRawRho ? (rho > 0 ? rho : 0) - lp : 0;
      if (m3 && l6 < s6 && rho > c6) canAfford = true;
      else if (l0 < s0 && rho > c0 && (c0 + c0Base + lp5 * uPub + qPubQ1 * uPub2 + lp9 * uRec + aQ1RemC6 * remC6 + (hasRR0 ? (drPost < 0 ? rr0 + rc0 : rr0 + rp0) * drPost : 0) < c6)) canAfford = true;
      else if (c1Buyable && rho > c1) canAfford = true;
      else if (c2Buyable && rho > c2) canAfford = true;
      else {
        if (m2 && l5 < s5 && rho > c5) {
          const s22 = d2Tot - drho22;
          const sh22l = s22 > 4 ? 4 : (s22 > 0 ? s22 : 0);
          if (c5 + lp3 + lp6 * uPub + qPubC5 * uPub2 + lp10 * uRec + lp14 * sh22l + aC5PubShare * uPub * sh22l + aGapC5 * rhoGap + aC5RemC6 * remC6 + (hasRR5 ? (drPost < 0 ? rr3 + rc3 : rr3 + rp3) * drPost : 0) + mC5Rem < c6) canAfford = true;
        }
        if (!canAfford && m0 && l4 < s4 && rho > c4) {
          const s21 = d2Tot - drho21;
          const sh21l = s21 > 4 ? 4 : (s21 > 0 ? s21 : 0);
          if (c4 + lp2 + lp7 * uPub + qPubC4 * uPub2 + lp11 * uRec + lp15 * sh21l + aC4PubShare * uPub * sh21l + aGapC4 * rhoGap + aC4RemC6 * remC6 + (hasRR4 ? (drPost < 0 ? rr2 + rc2 : rr2 + rp2) * drPost : 0) + mC4Rem < c6) canAfford = true;
        }
        if (!canAfford && m1 && l3 < s3 && rho > c3) {
          const s12 = d1Tot - drho12;
          const sh12l = s12 > 4 ? 4 : (s12 > 0 ? s12 : 0);
          if (c3 + lp1 + lp8 * uPub + qPubC3 * uPub2 + lp12 * uRec + lp13 * sh12l + aC3PubShare * uPub * sh12l + aGapC3 * rhoGap + aC3RemC6 * remC6 + (hasRR3 ? (drPost < 0 ? rr1 + rc1 : rr1 + rp1) * drPost : 0) + mC3Rem < c6) canAfford = true;
        }
      }
    }

    const prevL0 = l0, prevL3 = l3, prevL4 = l4, prevL5 = l5, prevL6 = l6;
    if (canAfford) {
      let thrQ1 = T7P_L10_4, thrC3 = 1, thrC4 = 1, thrC5 = T7P_L10_4;
      let remC5 = 0, remC3 = 0, dR0 = 0, q1Mod = 0, fq1V = 0;
      if (!isBase) {
        const s12Neg = d1Tot - drho12;
        const sh12 = s12Neg > 4 ? 4 : (s12Neg > 0 ? s12Neg : 0);
        const s22Neg = d2Tot - drho22;
        const sh22 = s22Neg > 4 ? 4 : (s22Neg > 0 ? s22Neg : 0);
        const s21Neg = d2Tot - drho21;
        const sh21 = s21Neg > 4 ? 4 : (s21Neg > 0 ? s21Neg : 0);
        let dR3 = 0, dR4 = 0, dR5 = 0;
        if (hasRawRho) {
          const dr = (rho > 0 ? rho : 0) - lp;
          if (dr < 0) {
            dR0 = (rr0 + rc0) * dr; dR3 = (rr1 + rc1) * dr; dR4 = (rr2 + rc2) * dr; dR5 = (rr3 + rc3) * dr;
          } else {
            dR0 = (rr0 + rp0) * dr; dR3 = (rr1 + rp1) * dr; dR4 = (rr2 + rp2) * dr; dR5 = (rr3 + rp3) * dr;
          }
        }
        let fc3V = 0, fc4V = 0, fc5V = 0;
        if (anyFour) {
          const rq = rho > 0 ? rho : 0;
          const a6 = TWO_PI * ((((rq - T7P_CB6) / T7P_CI6) % 1 + 1) % 1);
          const a5 = TWO_PI * ((((rq - T7P_CB5) / T7P_CI5) % 1 + 1) % 1);
          const a3 = TWO_PI * ((((rq - T7P_CB3) / T7P_CI3) % 1 + 1) % 1);
          const cs6 = Math.cos(a6), sn6 = Math.sin(a6);
          const cs5 = Math.cos(a5), sn5 = Math.sin(a5);
          const cs3 = Math.cos(a3), sn3 = Math.sin(a3);
          if (fQ1) fq1V = fQ1[0]*cs6 + fQ1[1]*sn6 + fQ1[2]*cs5 + fQ1[3]*sn5 + fQ1[4]*cs3 + fQ1[5]*sn3;
          if (fC3) fc3V = fC3[0]*cs6 + fC3[1]*sn6 + fC3[2]*cs5 + fC3[3]*sn5 + fC3[4]*cs3 + fC3[5]*sn3;
          if (fC4) fc4V = fC4[0]*cs6 + fC4[1]*sn6 + fC4[2]*cs5 + fC4[3]*sn5 + fC4[4]*cs3 + fC4[5]*sn3;
          if (fC5) fc5V = fC5[0]*cs6 + fC5[1]*sn6 + fC5[2]*cs5 + fC5[3]*sn5 + fC5[4]*cs3 + fC5[5]*sn3;
        }
        thrC5 = lp3 + lp6 * uPub + qPubC5 * uPub2 + lp10 * uRec + lp14 * sh22 + aC5PubShare * uPub * sh22 + aGapC5 * rhoGap + aC5RemC6 * remC6 + dR5 + fc5V;
        if (anyRemC5 && rho < c5 && c5 + thrC5 < c6) {
          const gap5 = c5 - rho; if (gap5 < wRemC5) remC5 = 1 - gap5 * invWRemC5;
        }
        thrC3 = lp1 + lp8 * uPub + qPubC3 * uPub2 + lp12 * uRec + lp13 * sh12 + aC3PubShare * uPub * sh12 + aGapC3 * rhoGap + aC3RemC6 * remC6 + aC3RemC5 * remC5 + dR3 + fc3V;
        if (anyRemC3 && rho < c3 && c3 + thrC3 < c6) {
          const gap3 = c3 - rho; if (gap3 < 0.5) remC3 = 1 - gap3 * 2;
        }
        thrC4 = lp2 + lp7 * uPub + qPubC4 * uPub2 + lp11 * uRec + lp15 * sh21 + aC4PubShare * uPub * sh21 + aGapC4 * rhoGap + aC4RemC6 * remC6 + aC4RemC5 * remC5 + dR4 + fc4V;
        if (anyPreDec) {
          const d0 = l0 % 10; q1Mod = d0 === 9 ? kQ1PreDec : d0 === 8 ? kQ1PreDec8 : 0;
        }
        thrQ1 = lp0 + lp4 * T7P_MOD10[l0 % 10] + q1Mod + lp5 * uPub + qPubQ1 * uPub2 + lp9 * uRec + aQ1RemC6 * remC6 + aQ1RemC5 * remC5 + aQ1RemC3 * remC3 + dR0 + fq1V;
      }

      const rec = recLast && maxRho + 5 > lp;
      if (m3 && l6 < s6 && rho > c6) {
        while (rho > c6 && l6 < s6) {
          if (rec) { bLv6!.push(l6 + 1); bT6!.push(t); }
          if (bv && maxRho + bvDelta! > lp) bv.push({ variable: "c6", level: l6 + 1, cost: c6, timeStamp: t, symbol: "rho" });
          rho = t7pSub2(rho, c6); l6++; v6 = T7P_L10_2 * l6; c6 = T7P_CB6 + T7P_CI6 * l6;
        }
        if (effHasC2) c2Buyable = c2 + effC2Log < c6;
      }
      while (rho > c5 && m2 && l5 < s5 && c5 + thrC5 < c6) {
        if (rec) { bLv5!.push(l5 + 1); bT5!.push(t); }
        if (bv && maxRho + bvDelta! > lp) bv.push({ variable: "c5", level: l5 + 1, cost: c5, timeStamp: t, symbol: "rho" });
        rho = t7pSub2(rho, c5); l5++; v5 = T7P_L10_2 * l5; c5 = T7P_CB5 + T7P_CI5 * l5;
      }
      while (rho > c4 && m0 && l4 < s4 && c4 + thrC4 < c6) {
        if (rec) { bLv4!.push(l4 + 1); bT4!.push(t); }
        if (bv && maxRho + bvDelta! > lp) bv.push({ variable: "c4", level: l4 + 1, cost: c4, timeStamp: t, symbol: "rho" });
        rho = t7pSub2(rho, c4); l4++; v4 = T7P_L10_2 * l4; c4 = T7P_CB4 + T7P_CI4 * l4;
      }
      while (rho > c3 && m1 && l3 < s3 && c3 + thrC3 < c6) {
        if (rec) { bLv3!.push(l3 + 1); bT3!.push(t); }
        if (bv && maxRho + bvDelta! > lp) bv.push({ variable: "c3", level: l3 + 1, cost: c3, timeStamp: t, symbol: "rho" });
        rho = t7pSub2(rho, c3); l3++; v3 = T7P_L10_2 * l3; c3 = T7P_CB3 + T7P_CI3 * l3;
      }
      if (c2Buyable && rho > c2) {
        while (c2Buyable && rho > c2) {
          if (bv && maxRho + bvDelta! > lp) bv.push({ variable: "c2", level: l2 + 1, cost: c2, timeStamp: t, symbol: "rho" });
          rho = t7pSub2(rho, c2); l2++; v2 = T7P_L10_2 * l2; c2 = T7P_CB2 + T7P_CI2 * l2;
          c2Buyable = c2 + effC2Log < c6;
        }
        l1Log = Math.log10(10 + l2);
        c1Buyable = c1 + l1Log < c2;
      }
      if (c1Buyable && rho > c1) {
        while (rho > c1 && c1 + l1Log < c2) {
          if (bv && maxRho + bvDelta! > lp) bv.push({ variable: "c1", level: l1 + 1, cost: c1, timeStamp: t, symbol: "rho" });
          rho = t7pSub2(rho, c1); l1++; v1 = t7pC1Val(l1); c1 = T7P_CB1 + T7P_CI1 * l1;
        }
        c1Buyable = c1 + l1Log < c2;
      }
      let fTrig0 = false;
      while (rho > c0 && l0 < s0 && c0 + thrQ1 < c6) {
        if (rec) { bLv0!.push(l0 + 1); bT0!.push(t); }
        if (bv && maxRho + bvDelta! > lp) bv.push({ variable: "q1", level: l0 + 1, cost: c0, timeStamp: t, symbol: "rho" });
        rho = t7pSub2(rho, c0); l0++; v0 = t7pQ1Val(l0); c0 = T7P_CB0 + T7P_CI0 * (l0 - 1);
        if (forkQ1Only && l0 >= forkW0) fTrig0 = true;
        if (!isBase && (dynP[4] !== 0 || anyPreDec) && rho > c0) {
          if (anyRemC6 && rho < c6) {
            const gap = c6 - rho; remC6 = gap < wRemC6 ? 1 - gap * invWRemC6 : 0;
          } else remC6 = 0;
          if (anyRemC5 && rho < c5 && c5 + thrC5 < c6) {
            const gap5 = c5 - rho; remC5 = gap5 < wRemC5 ? 1 - gap5 * invWRemC5 : 0;
          } else remC5 = 0;
          if (anyRemC3 && rho < c3 && c3 + thrC3 < c6) {
            const gap3 = c3 - rho; remC3 = gap3 < 0.5 ? 1 - gap3 * 2 : 0;
          } else remC3 = 0;
          if (hasRawRho) {
            const dr = (rho > 0 ? rho : 0) - lp;
            dR0 = dr < 0 ? (rr0 + rc0) * dr : (rr0 + rp0) * dr;
          }
          if (anyPreDec) {
            const d0 = l0 % 10; q1Mod = d0 === 9 ? kQ1PreDec : d0 === 8 ? kQ1PreDec8 : 0;
          }
          thrQ1 = dynP[0] + dynP[4] * T7P_MOD10[l0 % 10] + q1Mod + dynP[5] * uPub + qPubQ1 * uPub2 + dynP[9] * uRec + aQ1RemC6 * remC6 + aQ1RemC5 * remC5 + aQ1RemC3 * remC3 + dR0 + fq1V;
        }
      }
      if (l0 !== prevL0 && !isBase) {
        const d0u = l0 % 10;
        c0Base = lp0 + lp4 * T7P_MOD10[d0u] + (anyPreDec ? (d0u === 9 ? kQ1PreDec : d0u === 8 ? kQ1PreDec8 : 0) : 0) + mQ1Rem35;
      }
      if (forkQ1Only && fTrig0) {
        const snap: T7PState = { lastPubRho: lp, totMult: tm, rho, rho2, drho13, drho23, maxRho, pubRho, maxTauH, pubT, t, dt, ticks, l0, l1, l2, l3, l4, l5, l6, mMask };
        const fr = t7pForward(snap, p, act, c2Log, capRho, dt0, ddt, isBase, 0, Infinity, Infinity, Infinity, Infinity, false, false, Infinity, false, null);
        if (!bestFork || fr.tauH >= bestFork.tauH) bestFork = fr;
      }
    }

    if (captureSnaps !== null) {
      const prevLv = captureVar === 0 ? prevL0 : captureVar === 1 ? prevL3 : captureVar === 2 ? prevL4 : captureVar === 3 ? prevL5 : prevL6;
      const curLv = captureVar === 0 ? l0 : captureVar === 1 ? l3 : captureVar === 2 ? l4 : captureVar === 3 ? l5 : l6;
      if (curLv > prevLv) {
        if (curLv > captureLo && prevLv <= captureHi) {
          const snapCopy: T7PState = {
            lastPubRho: prevSnap!.lastPubRho, totMult: prevSnap!.totMult,
            rho: prevSnap!.rho, rho2: prevSnap!.rho2, drho13: prevSnap!.drho13, drho23: prevSnap!.drho23,
            maxRho: prevSnap!.maxRho, pubRho: prevSnap!.pubRho, maxTauH: prevSnap!.maxTauH, pubT: prevSnap!.pubT,
            t: prevSnap!.t, dt: prevSnap!.dt, ticks: prevSnap!.ticks,
            l0: prevSnap!.l0, l1: prevSnap!.l1, l2: prevSnap!.l2, l3: prevSnap!.l3,
            l4: prevSnap!.l4, l5: prevSnap!.l5, l6: prevSnap!.l6, mMask: prevSnap!.mMask,
          };
          const sLo = prevLv > captureLo ? prevLv : captureLo;
          const sHi = curLv - 1 < captureHi ? curLv - 1 : captureHi;
          for (let lv = sLo; lv <= sHi; lv++) captureSnaps[lv - captureLo] = snapCopy;
        }
        if (stopAfterCapture && curLv > captureHi) {
          return {
            tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp,
            lastLv: null, snapRing: null, captureSnaps, stoppedEarly: true,
            ticks, l0, l1, l2, l3, l4, l5, l6,
          };
        }
      }
    }
    if (captureMulti && (l0 > prevL0 || l3 > prevL3 || l4 > prevL4 || l5 > prevL5 || l6 > prevL6)) {
      let cp: T7PState | null = null;
      for (let j = 0; j < 5; j++) {
        if (!captureMulti.mask[j] || mDone![j]) continue;
        const pLv = j === 0 ? prevL0 : j === 1 ? prevL3 : j === 2 ? prevL4 : j === 3 ? prevL5 : prevL6;
        const cLv = j === 0 ? l0 : j === 1 ? l3 : j === 2 ? l4 : j === 3 ? l5 : l6;
        if (cLv > pLv) {
          if (cLv > captureMulti.lo[j] && pLv <= captureMulti.hi[j]) {
            if (!cp) {
              cp = {
                lastPubRho: prevSnap!.lastPubRho, totMult: prevSnap!.totMult,
                rho: prevSnap!.rho, rho2: prevSnap!.rho2, drho13: prevSnap!.drho13, drho23: prevSnap!.drho23,
                maxRho: prevSnap!.maxRho, pubRho: prevSnap!.pubRho, maxTauH: prevSnap!.maxTauH, pubT: prevSnap!.pubT,
                t: prevSnap!.t, dt: prevSnap!.dt, ticks: prevSnap!.ticks,
                l0: prevSnap!.l0, l1: prevSnap!.l1, l2: prevSnap!.l2, l3: prevSnap!.l3,
                l4: prevSnap!.l4, l5: prevSnap!.l5, l6: prevSnap!.l6, mMask: prevSnap!.mMask,
              };
            }
            const sLo = pLv > captureMulti.lo[j] ? pLv : captureMulti.lo[j];
            const sHi = cLv - 1 < captureMulti.hi[j] ? cLv - 1 : captureMulti.hi[j];
            const arr = captureMulti.snaps[j]!;
            for (let lv = sLo; lv <= sHi; lv++) arr[lv - captureMulti.lo[j]] = cp;
          }
          if (cLv > captureMulti.hi[j]) { mDone![j] = true; multiRem--; }
        }
      }
      if (stopAfterCapture && multiRem === 0) {
        return {
          tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp,
          lastLv: null, snapRing: null, captureMulti, stoppedEarly: true,
          ticks, l0, l1, l2, l3, l4, l5, l6,
        };
      }
    }
    if (pilotBuySnaps && (maxRho >= lp - 12 || lp < 200)) {
      if (l0 > prevL0 || l3 > prevL3 || l4 > prevL4 || l5 > prevL5 || l6 > prevL6) {
        const snapCopy: T7PState = {
          lastPubRho: prevSnap!.lastPubRho, totMult: prevSnap!.totMult,
          rho: prevSnap!.rho, rho2: prevSnap!.rho2, drho13: prevSnap!.drho13, drho23: prevSnap!.drho23,
          maxRho: prevSnap!.maxRho, pubRho: prevSnap!.pubRho, maxTauH: prevSnap!.maxTauH, pubT: prevSnap!.pubT,
          t: prevSnap!.t, dt: prevSnap!.dt, ticks: prevSnap!.ticks,
          l0: prevSnap!.l0, l1: prevSnap!.l1, l2: prevSnap!.l2, l3: prevSnap!.l3,
          l4: prevSnap!.l4, l5: prevSnap!.l5, l6: prevSnap!.l6, mMask: prevSnap!.mMask,
        };
        for (let lv = prevL0; lv < l0; lv++) pilotBuySnaps[0].set(lv, snapCopy);
        for (let lv = prevL3; lv < l3; lv++) pilotBuySnaps[1].set(lv, snapCopy);
        for (let lv = prevL4; lv < l4; lv++) pilotBuySnaps[2].set(lv, snapCopy);
        for (let lv = prevL5; lv < l5; lv++) pilotBuySnaps[3].set(lv, snapCopy);
        for (let lv = prevL6; lv < l6; lv++) pilotBuySnaps[4].set(lv, snapCopy);
      }
    }

    if (snapRing && maxRho >= nextRingRho) {
      snapRing.push({ lastPubRho: lp, totMult: tm, rho, rho2, drho13, drho23, maxRho, pubRho, maxTauH, pubT, t, dt, ticks, l0, l1, l2, l3, l4, l5, l6, mMask });
      nextRingRho = maxRho + 0.25;
    }
    if (prevSnap) {
      if (capW) {
        const crossed =
          (capW[0] < Infinity && l0 >= capW[0]) ||
          (capW[1] < Infinity && l3 >= capW[1]) ||
          (capW[2] < Infinity && l4 >= capW[2]) ||
          (capW[3] < Infinity && l5 >= capW[3]) ||
          (capW[4] < Infinity && l6 >= capW[4]);
        if (crossed) {
          return {
            tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp,
            lastLv: null, snapRing: null, stoppedEarly: true, endState: prevSnap,
            ticks, l0, l1, l2, l3, l4, l5, l6,
          };
        }
      }
      prevSnap.rho = rho; prevSnap.rho2 = rho2; prevSnap.drho13 = drho13; prevSnap.drho23 = drho23;
      prevSnap.maxRho = maxRho; prevSnap.pubRho = pubRho; prevSnap.maxTauH = maxTauH; prevSnap.pubT = pubT;
      prevSnap.t = t; prevSnap.dt = dt; prevSnap.ticks = ticks;
      prevSnap.l0 = l0; prevSnap.l1 = l1; prevSnap.l2 = l2; prevSnap.l3 = l3;
      prevSnap.l4 = l4; prevSnap.l5 = l5; prevSnap.l6 = l6; prevSnap.mMask = mMask;
    }
    if (maxRho >= stopAtRho) {
      return {
        tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp,
        lastLv: null, snapRing: null, stoppedEarly: true,
        endState: { lastPubRho: lp, totMult: tm, rho, rho2, drho13, drho23, maxRho, pubRho, maxTauH, pubT, t, dt, ticks, l0, l1, l2, l3, l4, l5, l6, mMask },
        ticks, l0, l1, l2, l3, l4, l5, l6,
      };
    }
  }

  let lastLv: number[] | null = null;
  if (recLast) {
    const pick = (lvs: number[], ts: number[]) => {
      let i = ts.length - 1;
      while (i >= 0 && ts[i] > pubT) i--;
      return i >= 0 ? lvs[i] : 0;
    };
    lastLv = [pick(bLv0!, bT0!), pick(bLv3!, bT3!), pick(bLv4!, bT4!), pick(bLv5!, bT5!), pick(bLv6!, bT6!)];
  }
  if (bv) {
    while (bv.length && bv[bv.length - 1].timeStamp > pubT) bv.pop();
  }
  const selfRes: T7PRunRes = {
    tauH: maxTauH, pubT, pubRho, lastPubRho: lp, deltaTau: pubRho - lp,
    lastLv, snapRing, captureSnaps, pilotBuySnaps, stoppedEarly: false,
    ticks, l0, l1, l2, l3, l4, l5, l6, boughtVars: bv ?? undefined,
  };
  if (bestFork) return selfRes.tauH >= bestFork.tauH ? selfRes : bestFork;
  return selfRes;
}

function t7pMakeInit(lp: number, tm: number, dt0: number): T7PState {
  return {
    lastPubRho: lp, totMult: tm, rho: -Infinity, rho2: -Infinity, drho13: 0, drho23: 0,
    maxRho: 0, pubRho: 0, maxTauH: -Infinity, pubT: 0, t: 0, dt: dt0, ticks: 0,
    l0: 1, l1: 0, l2: 0, l3: 0, l4: 0, l5: 0, l6: 0, mMask: t7pComputeMs(0, lp),
  };
}

function t7pRunArm(
  init: T7PState, lp: number, act: T7PAct | null, sheetIdx: number, c2Log: number, capRho: number, dt0: number, ddt: number, isBase: boolean
): T7PRunRes {
  const p = t7pEvalParams(lp, act);
  const w0 = isBase ? 13 : T7P_GLOBALS.winQ1;
  const w3 = isBase ? 0 : T7P_GLOBALS.winC3;
  const w4 = isBase ? 0 : T7P_GLOBALS.winC4;
  const w5 = isBase ? 0 : T7P_GLOBALS.winC5;
  const w6 = isBase ? 0 : T7P_GLOBALS.winC6;

  const armInit = isBase ? { ...init, maxTauH: 0 } : init;
  const pilot = t7pForward(armInit, p, act, c2Log, capRho, dt0, ddt, isBase, Infinity, Infinity, Infinity, Infinity, Infinity, true, true, Infinity, false, null);
  const ll = pilot.lastLv!;
  if (w0 <= 0 && w3 <= 0 && w4 <= 0 && w5 <= 0 && w6 <= 0) {
    pilot.tag = isBase ? "base" : "s" + sheetIdx;
    pilot.sheetIdx = sheetIdx;
    pilot.stopCaps = [Infinity, Infinity, Infinity, Infinity, Infinity];
    return pilot;
  }

  const ring = pilot.snapRing;
  if (isBase) {
    const cap0 = Math.max(1, ll[0] - 13);
    let baseStart = armInit;
    if (ring) {
      for (let i = ring.length - 1; i >= 0; i--) {
        if (ring[i].l0 < cap0) { baseStart = ring[i]; break; }
      }
    }
    const res = t7pForward(baseStart, p, null, c2Log, capRho, dt0, ddt, true, Infinity, Infinity, Infinity, Infinity, Infinity, false, false, cap0, true, null);
    res.tag = "base";
    res.sheetIdx = -1;
    res.stopCaps = null;
    return res;
  }

  const fw = [
    w0 > 0 && ll[0] > 0 ? Math.max(1, ll[0] - w0) : Infinity,
    w3 > 0 && ll[1] > 0 ? Math.max(0, ll[1] - w3) : Infinity,
    w4 > 0 && ll[2] > 0 ? Math.max(0, ll[2] - w4) : Infinity,
    w5 > 0 && ll[3] > 0 ? Math.max(0, ll[3] - w5) : Infinity,
    w6 > 0 && ll[4] > 0 ? Math.max(0, ll[4] - w6) : Infinity,
  ];
  let startState = armInit;
  if (ring) {
    for (let i = ring.length - 1; i >= 0; i--) {
      const s = ring[i];
      if (s.l0 < fw[0] && s.l3 < fw[1] && s.l4 < fw[2] && s.l5 < fw[3] && s.l6 < fw[4]) {
        startState = s;
        break;
      }
    }
  }

  let best: T7PRunRes = pilot;
  const cur: [number, number, number, number, number] = [Infinity, Infinity, Infinity, Infinity, Infinity];
  const order = [3, 1, 2, 4, 0];
  const wins = [w0, w3, w4, w5, w6];
  let lastChangedSlot = -1;
  let sharedSnaps: ((T7PState | null)[] | null)[] | null = null;
  let sharedSpineRes: T7PRunRes | null = null;
  let sharedStartLv: number[] | null = null;
  for (let pass = 0; pass < T7P_GLOBALS.coastPasses; pass++) {
    let improved = false;
    for (let slotIdx = 0; slotIdx < order.length; slotIdx++) {
      if (!global.simulating) break;
      if (pass > 0 && slotIdx === lastChangedSlot) { improved = false; break; }
      const oi = order[slotIdx];
      const winV = wins[oi];
      const lastV = ll[oi];
      if (winV <= 0 || lastV <= 0) continue;
      const lo = Math.max(oi === 0 ? 1 : 0, lastV - winV);
      const hi = lastV + (oi === 0 ? T7P_GLOBALS.upQ1 : 0);

      let captureSnaps: (T7PState | null)[] | null | undefined = null;
      let spineRes: T7PRunRes | null = null;
      let spineStartLv = 0;
      if (cur[oi] === Infinity) {
        if (!sharedSnaps) {
          const mask = [false, false, false, false, false];
          const loArr = [0, 0, 0, 0, 0];
          const hiArr = [-1, -1, -1, -1, -1];
          const snapsArr: ((T7PState | null)[] | null)[] = [null, null, null, null, null];
          const lim = [cur[0], cur[1], cur[2], cur[3], cur[4]];
          for (let j = 0; j < 5; j++) {
            if (wins[j] > 0 && ll[j] > 0 && cur[j] === Infinity) {
              mask[j] = true;
              loArr[j] = Math.max(j === 0 ? 1 : 0, ll[j] - wins[j]);
              hiArr[j] = ll[j] + (j === 0 ? T7P_GLOBALS.upQ1 : 0);
              snapsArr[j] = new Array(hiArr[j] - loArr[j] + 1).fill(null);
              lim[j] = loArr[j];
            }
          }
          let spineStart = armInit;
          if (ring) {
            for (let i = ring.length - 1; i >= 0; i--) {
              const s = ring[i];
              if (s.l0 < lim[0] && s.l3 < lim[1] && s.l4 < lim[2] && s.l5 < lim[3] && s.l6 < lim[4]) {
                spineStart = s;
                break;
              }
            }
          }
          sharedStartLv = [spineStart.l0, spineStart.l3, spineStart.l4, spineStart.l5, spineStart.l6];
          const cm: T7PMultiCap = { mask, lo: loArr, hi: hiArr, snaps: snapsArr };
          sharedSpineRes = t7pForward(spineStart, p, act, c2Log, capRho, dt0, ddt, false, cur[0], cur[1], cur[2], cur[3], cur[4], false, false, Infinity, false, null, false, Infinity, null, -1, 0, -1, true, false, cm);
          sharedSnaps = snapsArr;
        }
        captureSnaps = sharedSnaps[oi];
        spineRes = sharedSpineRes;
        spineStartLv = sharedStartLv![oi];
      } else {
        const lim0 = oi === 0 ? lo : cur[0];
        const lim3 = oi === 1 ? lo : cur[1];
        const lim4 = oi === 2 ? lo : cur[2];
        const lim5 = oi === 3 ? lo : cur[3];
        const lim6 = oi === 4 ? lo : cur[4];
        let spineStart = armInit;
        if (ring) {
          for (let i = ring.length - 1; i >= 0; i--) {
            const s = ring[i];
            if (s.l0 < lim0 && s.l3 < lim3 && s.l4 < lim4 && s.l5 < lim5 && s.l6 < lim6) {
              spineStart = s;
              break;
            }
          }
        }
        spineStartLv = oi === 0 ? spineStart.l0 : oi === 1 ? spineStart.l3 : oi === 2 ? spineStart.l4 : oi === 3 ? spineStart.l5 : spineStart.l6;
        const sInf: [number, number, number, number, number] = [cur[0], cur[1], cur[2], cur[3], cur[4]];
        sInf[oi] = Infinity;
        spineRes = t7pForward(spineStart, p, act, c2Log, capRho, dt0, ddt, false, sInf[0], sInf[1], sInf[2], sInf[3], sInf[4], false, false, Infinity, false, null, false, Infinity, null, oi, lo, hi, true, false);
        captureSnaps = spineRes.captureSnaps;
      }

      let bLv = cur[oi];
      let bTau = best.tauH;
      let changedThisVar = false;
      for (let lv = lo; lv <= hi; lv++) {
        if (lv === cur[oi]) continue;
        const lvSnap = captureSnaps ? captureSnaps[lv - lo] : null;
        let r: T7PRunRes;
        if (lvSnap) {
          const sArr: [number, number, number, number, number] = [cur[0], cur[1], cur[2], cur[3], cur[4]];
          sArr[oi] = lv;
          r = t7pForward(lvSnap, p, act, c2Log, capRho, dt0, ddt, false, sArr[0], sArr[1], sArr[2], sArr[3], sArr[4], false, false, Infinity, false, null);
        } else if (spineRes && !spineRes.stoppedEarly && lv >= spineStartLv) {
          r = spineRes;
        } else {
          const sArr: [number, number, number, number, number] = [cur[0], cur[1], cur[2], cur[3], cur[4]];
          sArr[oi] = lv;
          r = t7pForward(startState, p, act, c2Log, capRho, dt0, ddt, false, sArr[0], sArr[1], sArr[2], sArr[3], sArr[4], false, false, Infinity, false, null);
        }
        if (r.tauH > bTau) { bTau = r.tauH; bLv = lv; best = r; improved = true; changedThisVar = true; }
      }
      if (changedThisVar) {
        cur[oi] = bLv;
        lastChangedSlot = slotIdx;
        sharedSnaps = null;
      }
    }
    if (!improved || !global.simulating) break;
  }
  if (T7P_GLOBALS.jointPairCoast && w4 > 0 && global.simulating) {
    const pairs: [number, number, number, number][] = [];
    if (w5 > 0) pairs.push([3, 2, 1, 1]);
    if (w0 > 0) pairs.push([2, 0, 1, 2]);
    for (const [oiA, oiB, radA, radB] of pairs) {
      const baseA = cur[oiA] < Infinity ? cur[oiA] : ll[oiA];
      const baseB = cur[oiB] < Infinity ? cur[oiB] : ll[oiB];
      for (let da = -radA; da <= radA; da++) {
        const lvA = baseA + da;
        if (lvA < Math.max(oiA === 0 ? 1 : 0, ll[oiA] - wins[oiA]) || lvA > ll[oiA]) continue;
        for (let db = -radB; db <= radB; db++) {
          if (da === 0 && db === 0) continue;
          const lvB = baseB + db;
          if (lvB < Math.max(oiB === 0 ? 1 : 0, ll[oiB] - wins[oiB]) || lvB > ll[oiB] + (oiB === 0 ? T7P_GLOBALS.upQ1 : 0)) continue;
          const sArr: [number, number, number, number, number] = [cur[0], cur[1], cur[2], cur[3], cur[4]];
          sArr[oiA] = lvA; sArr[oiB] = lvB;
          const r = t7pForward(startState, p, act, c2Log, capRho, dt0, ddt, false, sArr[0], sArr[1], sArr[2], sArr[3], sArr[4], false, false, Infinity, false, null);
          if (r.tauH > best.tauH) { best = r; cur[oiA] = lvA; cur[oiB] = lvB; }
        }
      }
    }
  }
  best.tag = "s" + sheetIdx;
  best.sheetIdx = sheetIdx;
  best.stopCaps = [cur[0], cur[1], cur[2], cur[3], cur[4]];
  return best;
}

async function simulateT7pacov1(data: theoryData<theory>): Promise<simResult<theory>> {
  const lp = converter.convertTo(data.input, "rho", data.sigma);
  const capRho = data.cap ? converter.convertTo(data.cap, "rho", data.sigma) : Infinity;
  const dt0 = data.settings.dt;
  const ddt = data.settings.ddt;
  const r9 = getR9multiplier(data.sigma);
  const tm = lp < T7P_PUB_UNLOCK ? r9 : Math.max(0, lp * 0.152 + r9);
  const c2Log = t7pBaselineC2Log(lp);
  const init = t7pMakeInit(lp, tm, dt0);

  let lastYield = performance.now();
  const maybeYield = async (): Promise<boolean> => {
    if (!global.simulating) return false;
    const now = performance.now();
    if (now - lastYield > 50) { await sleep(0); lastYield = performance.now(); }
    return global.simulating;
  };

  let best: T7PRunRes = {
    tauH: -Infinity, pubT: 0, pubRho: 0, lastPubRho: lp, deltaTau: 0,
    lastLv: null, snapRing: null, ticks: 0, l0: 1, l1: 0, l2: 0, l3: 0, l4: 0, l5: 0, l6: 0,
    tag: "none", sheetIdx: -1, stopCaps: null,
  };

  if (T7P_GLOBALS.anchorBaseline) {
    if (!(await maybeYield())) return { theory: "T7", sigma: data.sigma, lastPubTau: converter.convertTo(data.input, "tau", data.sigma), lastPubRho: lp, pubPointTau: 0, pubPointRho: 0, deltaTau: 0, pubMulti: 1, strat: "T7pacov1", tauH: 0, time: 0, boughtVars: [] };
    const anc = t7pRunArm(init, lp, null, -1, c2Log, capRho, dt0, ddt, true);
    if (anc.tauH > best.tauH) best = anc;
  }

  const rankedAll = t7pRankSheetsAll(lp);
  const statOrder = rankedAll.slice(0, Math.min(T7P_SHEETS.length, T7P_GLOBALS.statK));
  for (const sIdx of statOrder) {
    if (!(await maybeYield())) break;
    const r = t7pRunArm(init, lp, T7P_SHEETS[sIdx], sIdx, c2Log, capRho, dt0, ddt, false);
    if (!global.simulating) break;
    if (r.tauH > best.tauH) best = r;
  }

  // Dynamic 0.5-dex Voronoi recovery routing (cd<k>) with sharedDynInit prefix cache
  if (T7P_GLOBALS.dynK > 0 && T7P_ROUTER_W && global.simulating) {
    const swStop = Math.min(lp + T7P_GLOBALS.dynSwitchOff - 0.05, lp - 5.2);
    let sharedInit = init;
    if (swStop > 10) {
      const sh0 = T7P_SHEETS[rankedAll[0]];
      const pre = t7pForward(init, t7pEvalParams(lp, sh0), sh0, c2Log, capRho, dt0, ddt, false, Infinity, Infinity, Infinity, Infinity, Infinity, false, false, Infinity, false, null, true, swStop);
      if (pre.stoppedEarly && pre.endState) sharedInit = pre.endState;
    }
    const dynOrder = rankedAll.slice(0, Math.min(T7P_SHEETS.length, T7P_GLOBALS.dynK));
    for (const sIdx of dynOrder) {
      if (!(await maybeYield())) break;
      const sh = T7P_SHEETS[sIdx];
      const r = t7pForward(sharedInit, t7pEvalParams(lp, sh), sh, c2Log, capRho, dt0, ddt, false, Infinity, Infinity, Infinity, Infinity, Infinity, false, false, Infinity, false, null, true, Infinity);
      if (!global.simulating) break;
      if (r.tauH > best.tauH) { r.tag = "cd" + sIdx; r.sheetIdx = sIdx; r.isDyn = true; best = r; }
    }
  }

  let boughtVars: varBuy[] = [];
  if (global.simulating && best.tauH > -Infinity) {
    const bvDelta = data.settings.boughtVarsDelta ?? 5;
    if (best.sheetIdx === -1) {
      const bp = t7pEvalParams(lp, null);
      const bPilot = t7pForward({ ...init, maxTauH: 0 }, bp, null, c2Log, capRho, dt0, ddt, true, Infinity, Infinity, Infinity, Infinity, Infinity, true, false, Infinity, false, null);
      const bCap0 = Math.max(1, (bPilot.lastLv?.[0] ?? 0) - 13);
      const bRec = t7pForward({ ...init, maxTauH: 0 }, bp, null, c2Log, capRho, dt0, ddt, true, Infinity, Infinity, Infinity, Infinity, Infinity, false, false, bCap0, true, bvDelta);
      boughtVars = bRec.boughtVars ?? [];
    } else if (best.isDyn) {
      const wAct = T7P_SHEETS[best.sheetIdx!];
      const wRec = t7pForward(init, t7pEvalParams(lp, wAct), wAct, c2Log, capRho, dt0, ddt, false, Infinity, Infinity, Infinity, Infinity, Infinity, false, false, Infinity, false, bvDelta, true, Infinity);
      boughtVars = wRec.boughtVars ?? [];
    } else if (best.stopCaps) {
      const wAct = T7P_SHEETS[best.sheetIdx!];
      const sc = best.stopCaps;
      const wRec = t7pForward(init, t7pEvalParams(lp, wAct), wAct, c2Log, capRho, dt0, ddt, false, sc[0], sc[1], sc[2], sc[3], sc[4], false, false, Infinity, false, bvDelta);
      boughtVars = wRec.boughtVars ?? [];
    }
  }

  const startTau = converter.convertTo(data.input, "tau", data.sigma);
  const pubTau = converter.convertTo({ valueType: "rho", value: best.pubRho }, "tau", data.sigma);
  const pubTm = best.pubRho < T7P_PUB_UNLOCK ? r9 : Math.max(0, best.pubRho * 0.152 + r9);
  const extraParts = [`[${best.tag ?? "none"}]`];
  if (best.l0 > 1) extraParts.push(`q1:${best.l0}`);
  if (best.l5 > 0) extraParts.push(`c5:${best.l5}`);
  if (best.l3 > 0) extraParts.push(`c3:${best.l3}`);
  if (best.l4 > 0) extraParts.push(`c4:${best.l4}`);
  if (best.l6 > 0) extraParts.push(`c6:${best.l6}`);
  return {
    theory: "T7",
    sigma: data.sigma,
    lastPubTau: startTau,
    lastPubRho: lp,
    pubPointTau: pubTau,
    pubPointRho: best.pubRho,
    deltaTau: pubTau - startTau,
    pubMulti: 10 ** (pubTm - tm),
    strat: `T7pacov1 ${extraParts.join(" ")}`,
    tauH: best.tauH === -Infinity ? 0 : best.tauH,
    time: best.pubT,
    boughtVars,
  };
}
// === T7PACOV1_GENERATED_END ===
