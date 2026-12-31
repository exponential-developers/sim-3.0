import { global } from "../../Sim/main";
import theoryClass from "../theory";
import Variable from "../../Utils/variable";
import { ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import { add, l10, logToExp, getR9multiplier, toCallables, getLastLevel, getBestResult } from "../../Utils/helpers";
import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";
import { collectorCache } from "../../Utils/pubTableCollector";

type theory = "T1";

const converter = traditionalConverter({
  r9Affected: true,
  multExponent: 0.164,
  multFactor: -l10(3)
})

const T1: TheoryInterface<theory> = {
  simulate: t1,
  converter
}

export default T1;

async function t1(data: theoryData<theory>): Promise<simResult<theory>> {
  if (data.strat === "T1pacov1") return simulateT1Pacov(data);
  let res;
  if (["T1ModRatio", "T1C34Coast", "T1C4Coast"].includes(data.strat)) {
    const initialData: theoryData<theory> = {...data};
    const initialSim = new t1Sim(initialData);
    initialSim.doCoasting = false;
    const initialRes = await initialSim.simulate();
    const lastQ1 = getLastLevel("q1", initialRes.boughtVars);
    const lastQ2 = getLastLevel("q2", initialRes.boughtVars);
    const lastC3 = getLastLevel("c3", initialRes.boughtVars);

    const sim = new t1Sim(data);
    sim.doCoasting = true;
    sim.variables[0].setOriginalCap(lastQ1);
    sim.variables[1].setOriginalCap(lastQ2);
    sim.variables[4].setOriginalCap(lastC3);
    if (data.strat === "T1ModRatio") {
      sim.variables[0].configureCap(5);
    }
    else {
      sim.variables[0].configureCap(18);
    }
    sim.variables[1].configureCap(1);
    sim.variables[4].configureCap(3);

    res = await sim.simulate();
  }
  else if (data.strat.includes("Coast")) {
    let data2: theoryData<theory> = JSON.parse(JSON.stringify(data));
    data2.strat = data2.strat.replace("Coast", "") as stratType[theory];
    const sim1 = new t1Sim(data2);
    const res1 = await sim1.simulate();
    const lastQ1 = getLastLevel("q1", res1.boughtVars);
    const lastC3 = getLastLevel("c3", res1.boughtVars);
    let sim = new t1Sim(data);
    if(data.strat === "T1Coast") {
      // We actually force-skip 2 levels due to better pub cycle.
      sim.variables[0].setOriginalCap(lastQ1 - 2);
    }
    else {
      // For active strats, we do no such thing.
      sim.variables[0].setOriginalCap(lastQ1);
    }
    sim.variables[0].configureCap(18);
    sim.variables[4].setOriginalCap(lastC3);
    sim.variables[4].configureCap(3);
    res = await sim.simulate();
  }
  else {
    const sim = new t1Sim(data);
    res = await sim.simulate();
  }
  return res;
}

class t1Sim extends traditionalTheoryClass<theory> {
  term1: number;
  term2: number;
  term3: number;
  termRatio: number;
  c3Ratio: number;
  doCoasting: boolean;
  /** This is exclusivery used by T1SolarXLII and T1SolarXLIICoast for legacy purposes */
  coast: number;

  getBuyingConditions(): conditionFunction[] {
    const q1CoastCond = () => this.variables[0].shouldBuy;
    const q2CoastCond = () => this.variables[1].shouldBuy;
    const c3CoastCond = () => this.variables[4].shouldBuy;
    const T1ModRatio = [
      () => // q1
        this.variables[0].cost + l10(5) <= this.rho.value &&
        this.variables[0].cost + l10(6 + (this.variables[0].level % 10)) <= this.variables[1].cost &&
        this.variables[0].cost + l10(15 + (this.variables[0].level % 10)) < (this.milestones[3] > 0 ? this.variables[5].cost : 1000),
      () => this.variables[1].cost + l10(1.11) < this.rho.value,
      () => this.variables[2].cost + this.termRatio + 1 <= this.rho.value,
      () => this.variables[3].cost + this.termRatio <= this.rho.value,
      () => this.variables[4].cost + l10(this.c3Ratio) < this.rho.value,
      true,
    ];
    const T1ModRatioCoast = [
      () => // q1
          q1CoastCond() && (this.variables[0].cost + l10(5) <= this.rho.value &&
          this.variables[0].cost + l10(6 + (this.variables[0].level % 10)) <= this.variables[1].cost &&
          this.variables[0].cost + l10(15 + (this.variables[0].level % 10)) < (this.milestones[3] > 0 ? this.variables[5].cost : 1000)),
      () => q2CoastCond() && this.variables[1].cost + l10(1.11) < this.rho.value,
      () => this.variables[2].cost + this.termRatio + 1 <= this.rho.value,
      () => (this.variables[3].cost + this.termRatio <= this.rho.value),
      () => c3CoastCond() && (this.variables[4].cost + l10(this.c3Ratio) < this.rho.value),
      true,
    ];
    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      T1: new Array(6).fill(true),
      T1Coast: [q1CoastCond, true, true, true, c3CoastCond, true],
      T1C34: [true, true, false, false, true, true],
      T1C34Coast: [q1CoastCond, q2CoastCond, false, false, c3CoastCond, true],
      T1C4: [true, true, false, false, false, true],
      T1C4Coast: [q1CoastCond, q2CoastCond, false, false, false, true],
      T1Ratio: [
        () => this.variables[0].cost + 1 < this.rho.value, // q1
        () => this.variables[1].cost + l10(1.11) < this.rho.value,
        () => this.variables[2].cost + this.termRatio + 1 <= this.rho.value,
        () => this.variables[3].cost + this.termRatio <= this.rho.value,
        () => this.variables[4].cost + l10(this.c3Ratio) < this.rho.value,
        true,
      ],
      T1RatioCoast: [
        () => q1CoastCond() && (this.variables[0].cost + 1 < this.rho.value), // q1
        () => this.variables[1].cost + l10(1.11) < this.rho.value,
        () => this.variables[2].cost + this.termRatio + 1 <= this.rho.value,
        () => this.variables[3].cost + this.termRatio <= this.rho.value,
        () => c3CoastCond() && (this.variables[4].cost + l10(this.c3Ratio) < this.rho.value),
        true,
      ],
      T1pacov1: T1ModRatioCoast,
      T1ModRatio: T1ModRatioCoast,
      T1OldModRatio: T1ModRatio,
      T1OldModRatioCoast: T1ModRatioCoast
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    return [
      () => true,
      () => true,
      () => true,
      () => true,
      () => this.milestones[2] > 0,
      () => this.milestones[3] > 0
    ];
  }
  getMilestonePriority(): number[] {
    return [2, 3, 0, 1];
  }
  constructor(data: theoryData<theory>) {
    super(data, converter, {
      pubUnlockRho: 10
    });
    this.milestoneUnlockSteps = 25;
    //milestones  [logterm, c1exp, c3term, c4term]
    this.milestonesMax = [1, 3, 1, 1];
    this.variables = [
      new Variable({ currency: this.rho, name: "q1", cost: new FirstFreeCost(new ExponentialCost(5, 2)), valueScaling: new StepwisePowerSumValue() }),
      new Variable({ currency: this.rho, name: "q2", cost: new ExponentialCost(100, 10), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c1", cost: new ExponentialCost(15, 2), valueScaling: new StepwisePowerSumValue(2, 10, 1) }),
      new Variable({ currency: this.rho, name: "c2", cost: new ExponentialCost(3000, 10), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c3", cost: new ExponentialCost(1e4, 4.5 * Math.log2(10), true), valueScaling: new ExponentialValue(10) }),
      new Variable({ currency: this.rho, name: "c4", cost: new ExponentialCost(1e10, 8 * Math.log2(10), true), valueScaling: new ExponentialValue(10) }),
    ];
    this.coast = Infinity;
    this.doCoasting = this.strat.includes("Coast");
    //values of the different terms, so they are accesible for variable buying conditions
    this.term1 = 0;
    this.term2 = 0;
    this.term3 = 0;
    this.termRatio = 0;
    this.c3Ratio = this.lastPubRho < 300 ? 1 : this.lastPubRho < 450 ? 1.1 : this.lastPubRho < 550 ? 2 : this.lastPubRho < 655 ? 5 : 10;

    this.updateMilestones();
  }
  async simulate(): Promise<simResult<theory>> {
    const nextc4 = Math.ceil((this.lastPubRho - 10) / 8) * 8 + 10;
    // Old pub cycle
    if (this.strat.includes("Old")) {
      const pub =
          nextc4 - this.lastPubRho < 3 ? nextc4 + 2
        : nextc4 - this.lastPubRho < 5 ? nextc4 - 2 + l10(1.5)
        : nextc4 - 4 + l10(1.4);
      this.coast = (nextc4 - this.lastPubRho < 3 ? nextc4 : Math.floor(this.lastPubRho)) + l10(30);
      this.coast = Math.max(8 + l10(30), this.coast + Math.floor(pub - this.coast));
      this.doSimEndConditions = () => false;
      this.pubConditions.push(() => this.maxRho >= pub);
    }
    // New pub cycle
    if (["T1ModRatio", "T1C34Coast", "T1C4Coast"].includes(this.strat))
    {
      const c4dist = nextc4 - this.lastPubRho;
      let prevPoint = 0;
      let nextPoint = 0;
      if (this.strat === "T1ModRatio") {
        if (c4dist > 7.5) {
          prevPoint = nextc4 - 10 + l10(5.5);
          nextPoint = nextc4 - 6 + l10(1.5);
        }
        else if (c4dist > 4.5) {
          prevPoint = nextc4 - 6 + l10(1.5);
          nextPoint = nextc4 - 4 + l10(5.5);
        }
        else if (c4dist > 2.25) {
          prevPoint = nextc4 - 4 + l10(5.5);
          nextPoint = nextc4 - 2 + l10(5.5);
        }
        else {
          prevPoint = nextc4 - 2 + l10(5.5);
          nextPoint = nextc4 + 2 + l10(1.5);
        }
      }
      else {
        if (c4dist > 7.5) {
          prevPoint = nextc4 - 10 + l10(6.5);
          nextPoint = nextc4 - 6;
        }
        else if (c4dist > 4.5) {
          prevPoint = nextc4 - 6;
          nextPoint = nextc4 - 4 + l10(6.5);
        }
        else if (c4dist > 2.25) {
          prevPoint = nextc4 - 4 + l10(6.5);
          nextPoint = nextc4 - 2 + l10(6.5);
        }
        else {
          prevPoint = nextc4 - 2 + l10(6.5);
          nextPoint = nextc4 + 2;
        }
      }
      let misalignment = this.lastPubRho - prevPoint;
      if (Math.abs(misalignment) < l10(2)) misalignment = 0;
      const pub = nextPoint + misalignment * 0.5;
      this.doSimEndConditions = () => false;
      this.pubConditions.push(() => this.maxRho >= pub);
    }
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      if (this.lastPubRho < 176) this.updateMilestones();
      if (!(this.strat.includes("Old")) || this.rho.value < this.coast) this.buyVariables();
      if (this.variables[0].shouldFork) await this.doForkVariable(0);
      if (this.variables[1].shouldFork) await this.doForkVariable(1);
      if (this.variables[4].shouldFork) await this.doForkVariable(4);
      this.pubTableCollector.collectData(this);
    }
    this.trimBoughtVars();
    let stratExtra = "";
    if (this.strat.includes("Old")) {
      stratExtra += ` ${this.lastPubRho < 50 ? "" : logToExp(Math.min(this.pubRho, this.coast), 2)}`;
    }
    if(this.doCoasting) {
      stratExtra += this.variables[0].prepareExtraForCap(getLastLevel("q1", this.boughtVars));
      stratExtra += this.variables[1].prepareExtraForCap(getLastLevel("q2", this.boughtVars));
      if(this.variables[4].level !== 0) {
        stratExtra += this.variables[4].prepareExtraForCap(getLastLevel("c3", this.boughtVars));
      }
    }
    return getBestResult(this.createResult(stratExtra), this.bestForkRes);
  }
  tick() {
    this.term1 = this.variables[2].value * (1 + 0.05 * this.milestones[1])
      + this.variables[3].value
      + (this.milestones[0] > 0 ? l10(1 + Math.max(this.rho.value, 0) / Math.LOG10E / 100) : 0);
    this.term2 = add(this.variables[4].value + this.rho.value * 0.2, this.variables[5].value + this.rho.value * 0.3);
    this.term3 = this.variables[0].value + this.variables[1].value;

    const rhodot = add(this.term1, this.term2) + this.term3 + this.totMult + l10(this.dt);
    this.rho.add(rhodot);
  }
  onAnyVariablePurchased(): void {
    this.termRatio = this.lastPubRho < 350 ? Math.max(l10(5), (this.term2 - this.term1) * Number(this.milestones[3] > 0)) : Infinity;
  }

  copyFrom(other: this) {
    super.copyFrom(other);
    this.term1 = other.term1;
    this.term2 = other.term2;
    this.term3 = other.term3;
    this.termRatio = other.termRatio;
    this.c3Ratio = other.c3Ratio;
    this.doCoasting = other.doCoasting;
    this.coast = other.coast;
  }
  copy() {
    let sim = new t1Sim(this.getDataForCopy());
    sim.copyFrom(this);
    return sim;
  }
  onVariablePurchased(id: number) {
    if (
        [0, 1, 4].includes(id) &&
        this.doCoasting &&
        this.variables[id].shouldBuy &&
        this.variables[id].coastingCapReached() &&
        // For this theory, we don't want to go above original cap:
        !this.variables[id].aboveOriginalCap()
    ) {
      this.variables[id].shouldFork = true;
    }
  }
}


// === T1PACOV1_GENERATED_START (Iter 108 (Unified Single-Toolkit T^2 + Raw-Rho)) ===
const T1P_L10_2 = Math.log10(2);
const T1P_L10_5 = Math.log10(5);
const T1P_LOG10E = Math.LOG10E;
const T1P_AVG_STEP = T1P_L10_2 / 10;
const T1P_MOD10: readonly number[] = Array.from({ length: 10 }, (_, r) =>
  Math.log10(Math.log10((11 + r) / (10 + r)) / T1P_AVG_STEP)
);
const T1P_L10_6P: readonly number[] = Array.from({ length: 10 }, (_, r) => Math.log10(6 + r));
const T1P_L10_15P: readonly number[] = Array.from({ length: 10 }, (_, r) => Math.log10(15 + r));
const T1P_LUT_SIZE = 16384;
const T1P_LUT_0 = new Float64Array(T1P_LUT_SIZE);
const T1P_LUT_1 = new Float64Array(T1P_LUT_SIZE);
T1P_LUT_0[0] = -Infinity;
T1P_LUT_1[0] = 0;
for (let _lv = 0; _lv < T1P_LUT_SIZE - 1; _lv++) {
  const _toAdd = T1P_L10_2 * Math.floor(_lv / 10);
  T1P_LUT_0[_lv + 1] = add(T1P_LUT_0[_lv], _toAdd);
  T1P_LUT_1[_lv + 1] = add(T1P_LUT_1[_lv], _toAdd);
}
const T1P_CB = [Math.log10(5), Math.log10(100), Math.log10(15), Math.log10(3000), Math.log10(1e4), Math.log10(1e10)];
const T1P_CI = [
  Math.log10(2),
  Math.log10(10),
  Math.log10(2),
  Math.log10(10),
  Math.log10(2) * 10 ** Math.log10(4.5 * Math.log2(10)),
  Math.log10(2) * 10 ** Math.log10(8 * Math.log2(10)),
];
const T1P_LO = [-0.10, 0.20, 0.40, 0.00, 0.00, 0.00, -0.05, -5.00, -0.10, -5.00, -0.50, -5.00, -5.00, -0.05, 0.00, -0.50, 200.0, 1.50, 4.10, 6.10];
const T1P_HI = [2.20, 2.20, 2.50, 1.80, 1.80, 1.80, 0.80, 2.00, 2.20, 2.00, 1.50, 2.00, 2.00, 0.80, 2.50, 1.50, 500.0, 2.80, 5.40, 7.40];
const T1P_P0 = [0.6989700043360189, 1.02119, 1.29003, 0, 0.55, 0.25, 0.04532297878665747, -5, 1, -5, 0, -5, -5, 0, 1, 0, 350, 2.1760912590556813, 4.740362689494244, 6.740362689494244];
const T1P_P1 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const T1P_QLO = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const T1P_QHI = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const T1P_CFG = {
  legacyQ1Mod: true,
  legacyC3Step: false,
  kMis: 0.5,
  misDeadband: 0.3010299956639812,
  c4DistTh0: 7.5,
  c4DistTh1: 4.5,
  c4DistTh2: 2.25,
  aQ1RemC4: 0,
  aQ2RemC4: 0,
  aC3RemC4: 0,
  aQ1RemQ2: 0,
  remC4Cap: 0.5,
  remQ2Cap: 0.5,
  kQ1Pub: 0,
  kQ2Pub: 0,
  kC3Pub: 0,
  qQ1Pub: 0,
  gQ1Rec: 0,
  gQ2Rec: 0,
  gC3Rec: 0,
  preC4CoastDist: 0,
  preC4StopQ1: false,
  preC4StopQ2: false,
  preC4StopC3: false,
  useVarRhoDrop: false,
  varRhoDropGain: 0,
  aC3Gain: 0.7,
  kC3PubGain: 0,
  aQ1RemC3: 0,
  aQ2RemC3: 0,
  remC3Cap: 0.5,
  kQ1Beta: -2,
  kQ2Beta: 0,
  kC3Beta: 0,
  kQ1C3Dom: 0,
  kQ2C3Dom: 0,
  e72C3Cos: 0,
  e72C3Sin: 0,
  e72Q1Cos: 0,
  e72Q1Sin: 0,
  e8C3Cos: 0,
  e8C3Sin: 0,
  e72Wp0Cos: 0,
  e72Wp0Sin: 0,
  e72Wp1Cos: 0,
  e72Wp1Sin: 0,
  e72Wp2Cos: 0,
  e72Wp2Sin: 0,
  e72MenuMode: "off",
  t2Mode: "cont_sheets",
  t2TopStat: 4,
  t2TopDyn: 2,
  t2DynRecShift: -0.5,
  t2DynSwitchOff: -0.5,
  useRawRhoScale: true,
  kRhoC3Lo1: -0.37912,
  kRhoC3Lo2: -0.52545,
  kRhoC3Hi1: 0.86886,
  kRhoC3Hi2: 0.21075,
  kRhoDomLo: 0.04383,
  kRhoDomHi: 0.02812,
  kRhoGainLo: -0.06821,
  kRhoGainHi: -0.36731,
  kRhoQ1RhoLo: -0.0118,
  kRhoQ1RhoHi: -0.0042,
  kRhoQ1Q2Lo: -0.02303,
  kRhoQ1Q2Hi: -0.01295,
  kRhoQ1C4Lo: -0.01156,
  kRhoQ1C4Hi: -0.01585,
  kRhoBetaLo: 0.22818,
  kRhoBetaHi: 1.12633,
  anchorSolar: true,
  mpcMode: "mf_3stage",
  capWinQ1: 5,
  capWinQ2: 1,
  capWinC3: 3,
  capUpQ1: 0,
  ckptMargin: 3.5,
  ddtS0: 1.003,
  mfTopK: 0,
  mfStage1Eps: 0,
  mfStage1TopK: 0,
};
interface T1pacov1Act {
  forceSolar?: boolean; base?: string; legacyQ1Mod?: boolean; legacyC3Step?: boolean;
  dQ1Rho?: number; dQ1Q2?: number; dQ1C4?: number;
  dQ2Rho?: number; dC3Rho?: number; dQ2C4?: number; dC3C4?: number;
  rQ2C4?: number; rC3C4?: number;
  dSM10Q1Rho?: number; dSM10Q1Q2?: number; dSM10Q1C4?: number;
  dAC3Dom?: number; aC3Gain?: number; dAC3Gain?: number; kC3PubGain?: number; dPub?: number;
  aQ1RemC4?: number; aQ2RemC4?: number; aC3RemC4?: number; aQ1RemQ2?: number;
  kQ1Pub?: number; kQ2Pub?: number; kC3Pub?: number; qQ1Pub?: number;
  gQ1Rec?: number; gQ2Rec?: number; gC3Rec?: number;
  aQ1RemC3?: number; aQ2RemC3?: number; kQ1Beta?: number; kQ2Beta?: number; kC3Beta?: number;
  kQ1C3Dom?: number; kQ2C3Dom?: number;
  preC4CoastDist?: number; preC4StopQ1?: boolean; preC4StopQ2?: boolean; preC4StopC3?: boolean;
  varRhoDropGain?: number;
  dynCont?: number; recShift?: number; switchOff?: number; recWindow?: number; recUPubOne?: boolean;
  dKRhoC3Lo1?: number; dKRhoC3Lo2?: number; dKRhoC3Hi1?: number; dKRhoC3Hi2?: number;
  dKRhoDomLo?: number; dKRhoDomHi?: number; dKRhoGainLo?: number; dKRhoGainHi?: number;
  dKRhoQ1RhoLo?: number; dKRhoQ1RhoHi?: number; dKRhoQ1Q2Lo?: number; dKRhoQ1Q2Hi?: number;
  dKRhoQ1C4Lo?: number; dKRhoQ1C4Hi?: number; dKRhoBetaLo?: number; dKRhoBetaHi?: number;
}
interface T1PT2Sheet {
  baseAct: T1pacov1Act;
  extraKey?: string | null;
  wC3?: readonly number[];
  wQ1Q2?: readonly number[];
  wExtra?: readonly number[];
}
const T1P_MENU: readonly T1pacov1Act[] = [{}];
const T1P_E72_MENU: readonly (readonly T1pacov1Act[])[] = [];
const T1P_T2_SHEETS: readonly T1PT2Sheet[] = [{"baseAct":{"dKRhoC3Lo1":-0.11646,"dKRhoC3Lo2":0.20331,"dKRhoC3Hi1":0.29026,"dKRhoC3Hi2":0.52512,"dKRhoDomLo":-0.05993,"dKRhoDomHi":-0.00835,"dKRhoQ1Q2Lo":-0.02354,"dKRhoQ1Q2Hi":0.02525,"dKRhoQ1C4Lo":0.06914,"dKRhoQ1C4Hi":-0.00199},"extraKey":"dAC3Gain","wC3":[0,0,0,0,0,0,0,0,0,0],"wQ1Q2":[0,0,0,0,0,0,0,0,0,0],"wExtra":[0,0,0,0,0,0,0,0,0,0]},{"baseAct":{"dC3Rho":-0.49013,"dQ1Rho":-0.0003,"dQ1Q2":0.00607,"dQ1C4":0.02121,"kC3Pub":-0.01131,"dAC3Gain":-0.02689,"dAC3Dom":0.03049,"kQ1Beta":-0.89665,"kC3Beta":0.73664,"aQ1RemC3":-0.12464,"aQ2RemC3":-0.04739,"dKRhoC3Lo1":-0.21032,"dKRhoC3Lo2":0.15274,"dKRhoC3Hi1":0.29644,"dKRhoC3Hi2":-0.0347,"dKRhoDomLo":0.08546,"dKRhoDomHi":0.00821,"dKRhoGainLo":-0.55,"dKRhoQ1Q2Lo":-0.00998,"dKRhoQ1Q2Hi":0.04936,"dKRhoQ1C4Lo":-0.0346,"dKRhoQ1C4Hi":0.01284,"dKRhoBetaLo":1.55},"extraKey":"kC3Pub","wC3":[0,0,0,0,0,0,0,0,0,0],"wQ1Q2":[0,0,0,0,0,0,0,0,0,0],"wExtra":[0,0,0,0,0,0,0,0,0,0]},{"baseAct":{"dC3Rho":-0.36845,"dQ1Rho":-0.05063,"dQ1Q2":-0.12177,"dQ1C4":0.00566,"kC3Pub":-0.02465,"dAC3Gain":1.70872,"dAC3Dom":-0.03006,"kQ1Beta":1.67185,"kC3Beta":-0.42248,"aQ1RemC3":-0.02822,"aQ2RemC3":-0.05055,"dKRhoC3Lo1":0.03556,"dKRhoC3Lo2":-0.17071,"dKRhoC3Hi1":-0.28388,"dKRhoC3Hi2":-0.07963,"dKRhoDomLo":0.04364,"dKRhoDomHi":-0.01194,"dKRhoGainLo":0.04235,"dKRhoGainHi":-0.14884,"dKRhoQ1Q2Lo":0.02588,"dKRhoQ1Q2Hi":-0.0018,"dKRhoQ1C4Lo":-0.10714,"dKRhoQ1C4Hi":-0.0722,"dKRhoBetaLo":0.13644,"dKRhoBetaHi":0.08001},"extraKey":"dAC3Gain","wC3":[0,0,0,0,0,0,0,0,0,0],"wQ1Q2":[0,0,0,0,0,0,0,0,0,0],"wExtra":[0,0,0,0,0,0,0,0,0,0]},{"baseAct":{"dQ1Q2":-0.15,"dKRhoC3Lo1":0.24166,"dKRhoC3Lo2":-0.22776,"dKRhoC3Hi1":-0.17065,"dKRhoC3Hi2":0.08543,"dKRhoDomLo":-0.02025,"dKRhoDomHi":-0.06034,"dKRhoGainLo":-0.07341,"dKRhoGainHi":0.13858,"dKRhoQ1Q2Lo":-0.01305,"dKRhoQ1Q2Hi":0.04617,"dKRhoQ1C4Lo":-0.16633,"dKRhoQ1C4Hi":0.05508,"dKRhoBetaLo":0.07918,"dKRhoBetaHi":-0.2748},"extraKey":"kC3Pub","wC3":[0,0,0,0,0,0,0,0,0,0],"wQ1Q2":[0,0,0,0,0,0,0,0,0,0],"wExtra":[0,0,0,0,0,0,0,0,0,0]},{"baseAct":{"dC3Rho":-0.25284,"dQ1Rho":-0.02169,"dQ1Q2":0.02331,"dQ1C4":0.06386,"kC3Pub":0.06287,"dAC3Gain":1.53566,"dAC3Dom":0.03957,"kQ1Beta":-0.82737,"kC3Beta":-1.80141,"aQ1RemC3":-0.35144,"aQ2RemC3":0.0166,"dKRhoC3Lo1":-0.16424,"dKRhoC3Lo2":0.08983,"dKRhoC3Hi1":-0.07912,"dKRhoC3Hi2":-0.11769,"dKRhoDomLo":-0.00258,"dKRhoDomHi":-0.07172,"dKRhoGainLo":-0.09067,"dKRhoGainHi":0.12194,"dKRhoQ1Q2Lo":0.09745,"dKRhoQ1Q2Hi":0.03272,"dKRhoQ1C4Lo":-0.01775,"dKRhoQ1C4Hi":-0.02485,"dKRhoBetaLo":-0.23267,"dKRhoBetaHi":0.47627},"extraKey":"dQ1C4","wC3":[0,0,0,0,0,0,0,0,0,0],"wQ1Q2":[0,0,0,0,0,0,0,0,0,0],"wExtra":[0,0,0,0,0,0,0,0,0,0]},{"baseAct":{"dC3Rho":0.05101,"dQ1Rho":0.01364,"dQ1Q2":-0.02706,"dQ1C4":0.02582,"kC3Pub":-0.43149,"dAC3Gain":0.06652,"dAC3Dom":0.02929,"kQ1Beta":-1.18678,"kC3Beta":-0.36668,"aQ1RemC3":-0.03006,"aQ2RemC3":-0.03853,"dKRhoC3Lo1":-0.09799,"dKRhoC3Lo2":0.10706,"dKRhoC3Hi1":0.00478,"dKRhoC3Hi2":0.04235,"dKRhoDomLo":0.01276,"dKRhoDomHi":-0.02972,"dKRhoGainLo":-0.51081,"dKRhoGainHi":-0.00007,"dKRhoQ1Q2Lo":0.05717,"dKRhoQ1Q2Hi":0.01227,"dKRhoQ1C4Lo":-0.02744,"dKRhoQ1C4Hi":-0.03608,"dKRhoBetaLo":1.79609,"dKRhoBetaHi":-0.12817},"extraKey":"kC3Pub","wC3":[0.0101,0.06549,-0.07416,0.02612,-0.07307,-0.09214,0.00205,-0.0234,-0.07571,0],"wQ1Q2":[-0.00392,0.0176,0.00055,-0.01396,-0.01545,-0.01659,0.00344,0.01165,-0.01344,0],"wExtra":[-0.03057,-0.01257,-0.02476,0.03652,0.01439,0.11916,-0.00278,0.08691,-0.01416,0]}];
const T1P_T2_ROUTER_W: readonly (readonly number[])[] = [[0.220463,0.182755,0.235853,0.046073,0.318794,0.288512],[0.212211,-0.043639,0.043719,0.076589,0.170815,0.043522],[0.016322,0.150767,0.153679,-0.021625,0.107073,0.048719],[-0.008071,0.075627,0.038455,-0.008891,0.040905,0.196271],[-0.019442,-0.035131,-0.012427,0.048243,-0.00912,0.012001],[0.038242,-0.021532,-0.058883,0.030997,0.034761,-0.09291],[-0.012916,-0.002539,-0.005617,-0.009274,-0.039519,-0.030758],[0.588955,0.295648,-0.695985,0.945122,0.443963,-0.051426],[0.523157,0.562289,-0.926269,0.738436,0.0626,-0.312277],[-0.14255,0.011676,0.27583,-0.537321,-0.277306,0.044996],[-0.346933,-0.087841,0.456818,-0.550944,0.017506,-0.049821],[-0.047885,0.046155,0.172593,-0.176081,0.207732,-0.191231],[0.27971,0.00653,-0.366599,0.371711,-0.002436,-0.038721],[0.143692,0.067065,-0.021578,-0.031339,0.540142,-0.427949],[0.182265,0.599998,0.294989,-0.036412,0.428554,0.125932],[0.407238,0.488176,-0.42792,0.503266,-0.023157,0.14525],[0.163804,0.027959,-0.670942,0.41125,-0.121975,-0.266296],[0.494513,0.248191,0.112444,0.055968,0.791073,-0.275437],[0.347695,0.656464,0.493879,0.050206,0.490178,0.322564],[-0.333111,0.054826,0.365757,-0.547051,-0.160664,-0.094258],[-0.089149,-0.04968,0.276672,-0.361981,-0.114206,0.177975],[-0.410071,0.155139,0.215096,-0.071566,-0.798758,0.687286],[-0.322173,-0.741089,-0.268417,0.06813,-0.580793,-0.021805],[-0.025129,0.049215,0.045586,-0.01334,-0.027317,0.119684],[0.043388,-0.095344,-0.077569,0.039511,0.011284,0.043468],[0.029768,-0.011708,-0.011623,-0.002183,0.030717,0.027603],[0.003888,-0.022885,-0.018137,-0.004586,0.014395,0.035839],[-0.005116,0.001752,-0.020533,-0.015759,0.017234,-0.016097],[-0.001199,0.001996,0.008081,-0.004795,0.014021,-0.001927],[-0.003585,0.017553,0.019355,-0.00614,-0.000498,-0.015652],[-0.028671,0.0078,-0.007015,-0.016894,-0.043563,-0.002371],[0.017262,-0.019104,-0.036208,0.035039,0.037263,0.011345],[-0.002538,0.019099,-0.008358,-0.027242,0.01136,-0.07438],[-0.012855,0.019312,0.022612,-0.006647,-0.001255,0.000108],[-0.014922,-0.000891,0.003489,-0.002749,-0.00045,-0.019456],[0.009883,-0.01356,-0.019313,0.015176,-0.009741,-0.01042],[-0.026395,0.01057,0.004506,-0.012283,0.000273,-0.017439],[0.154003,-0.184829,-0.155885,0.162334,0.161277,-0.153758],[-0.013186,0.006929,-0.082691,-0.070661,0.074362,-0.113472],[0.046106,-0.041467,-0.044197,-0.00129,-0.00795,-0.039501],[-0.090997,0.07491,0.080733,-0.064875,-0.030208,-0.051975],[0.221972,-0.149591,-0.142085,0.098309,0.110053,-0.03851],[-0.054076,-0.053514,-0.019053,-0.009601,-0.033016,0.232296],[-0.093972,-0.012641,-0.016438,-0.039305,-0.059793,0.015539],[-0.021297,0.016171,0.026807,0.049565,0.032675,-0.058966],[0.006111,0.008085,-0.013856,0.018482,0.014022,0.021514],[0.010293,0.003959,0.008044,-0.014727,-0.005978,0.048785],[0.019585,-0.010398,-0.005724,0.007122,0.012204,0.021796],[0.021856,0.005088,-0.005205,0.012958,0.002929,0.005703]];
const T1P_T2_ROUTER_MODES: readonly (readonly [number, number])[] = [
  [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 0], [2, 0], [3, 0],
  [-1, 2], [-2, 4], [-1, 1], [-2, 3], [1, 1], [1, 2],
];

function t1pSheetBasis(rho: number): readonly number[] {
  const phi3 = (((rho - 4.0) % 4.5) + 4.5) % 4.5;
  const phi4 = (((rho - 10.0) % 8.0) + 8.0) % 8.0;
  const pub = t1pSolarPubTarget(rho);
  const psi3 = (((pub - 4.0) % 4.5) + 4.5) % 4.5;
  const th3 = (2.0 * Math.PI * phi3) / 4.5;
  const th4 = (2.0 * Math.PI * phi4) / 8.0;
  const thDiag = 2.0 * th4 - th3;
  const thPsi = (2.0 * Math.PI * psi3) / 4.5;
  const rawV = (rho - 700.0) / 300.0;
  const v = rawV < -1.5 ? -1.5 : rawV > 2.0 ? 2.0 : rawV;
  return [
    1.0,
    Math.cos(th3), Math.sin(th3),
    Math.cos(th4), Math.sin(th4),
    Math.cos(thDiag), Math.sin(thDiag),
    Math.cos(thPsi), Math.sin(thPsi),
    v,
  ];
}
function t1pEvalSheetAct(k: number, rho: number): T1pacov1Act {
  const sh = T1P_T2_SHEETS[k];
  if (!sh) return {};
  const base = sh.baseAct ?? {};
  const wC3 = sh.wC3;
  const wQ12 = sh.wQ1Q2;
  const wEx = sh.wExtra;
  const hasC3 = Array.isArray(wC3) && wC3.length === 10;
  const hasQ12 = Array.isArray(wQ12) && wQ12.length === 10;
  const hasEx = Boolean(sh.extraKey) && Array.isArray(wEx) && wEx.length === 10;
  if (!hasC3 && !hasQ12 && !hasEx) return base;
  const basis = t1pSheetBasis(rho);
  let ddC3 = 0, ddQ12 = 0, ddEx = 0;
  for (let i = 0; i < 10; i++) {
    const bi = basis[i];
    if (hasC3) ddC3 += bi * wC3![i];
    if (hasQ12) ddQ12 += bi * wQ12![i];
    if (hasEx) ddEx += bi * wEx![i];
  }
  if (ddC3 < -0.30) ddC3 = -0.30; else if (ddC3 > 0.30) ddC3 = 0.30;
  if (ddQ12 < -0.10) ddQ12 = -0.10; else if (ddQ12 > 0.10) ddQ12 = 0.10;
  if (ddEx < -0.20) ddEx = -0.20; else if (ddEx > 0.20) ddEx = 0.20;
  if (ddC3 === 0 && ddQ12 === 0 && ddEx === 0) return base;
  const out: T1pacov1Act = { ...base };
  if (ddC3 !== 0) out.dC3Rho = (base.dC3Rho ?? 0) + ddC3;
  if (ddQ12 !== 0) out.dQ1Q2 = (base.dQ1Q2 ?? 0) + ddQ12;
  if (hasEx && ddEx !== 0) {
    const ek = sh.extraKey!;
    (out as Record<string, unknown>)[ek] = (((base as Record<string, unknown>)[ek] as number | undefined) ?? 0) + ddEx;
  }
  return out;
}
function t1pRouterBasis(rho: number): number[] {
  const phi3 = (((rho - 4.0) % 4.5) + 4.5) % 4.5;
  const phi4 = (((rho - 10.0) % 8.0) + 8.0) % 8.0;
  const pub = t1pSolarPubTarget(rho);
  const psi3 = (((pub - 4.0) % 4.5) + 4.5) % 4.5;
  const c4dist = phi4 === 0.0 ? 8.0 : 8.0 - phi4;
  const bC = (c4dist > 7.5 || c4dist <= 2.25) ? 1.0 : 0.0;
  const bA = (bC === 0.0 && c4dist > 4.5) ? 1.0 : 0.0;
  const bB = (bC === 0.0 && bA === 0.0) ? 1.0 : 0.0;
  const th3 = (2.0 * Math.PI * phi3) / 4.5;
  const th4 = (2.0 * Math.PI * phi4) / 8.0;
  const thDiag = 2.0 * th4 - th3;
  const thPsi = (2.0 * Math.PI * psi3) / 4.5;
  const q2c = Math.cos(2.0 * Math.PI * (((rho % 1.0) + 1.0) % 1.0));
  const rawV = (rho - 700.0) / 300.0;
  const v = rawV < -1.5 ? -1.5 : rawV > 2.0 ? 2.0 : rawV;
  const hLo = Math.max(-v - 1.0 / 3.0, 0.0);
  const hHi = Math.max(v - 1.0 / 3.0, 0.0);
  const cDiag = Math.cos(thDiag);
  const sDiag = Math.sin(thDiag);
  const out = [
    1.0, bA, bB, bC,
    Math.cos(thPsi), Math.sin(thPsi),
    q2c, v, hLo, hHi,
    v * bC, hLo * bC, hHi * bC,
    v * cDiag, v * sDiag,
    hLo * bA, hLo * bB, hLo * cDiag, hLo * sDiag,
    hHi * bA, hHi * bB, hHi * cDiag, hHi * sDiag,
  ];
  for (let mIdx = 0; mIdx < T1P_T2_ROUTER_MODES.length; mIdx++) {
    const mode = T1P_T2_ROUTER_MODES[mIdx];
    const ang = mode[0] * th3 + mode[1] * th4;
    out.push(Math.cos(ang), Math.sin(ang));
  }
  return out;
}
function t1pScoreSheets(rho: number): Float64Array {
  const K = T1P_T2_SHEETS.length;
  const basis = t1pRouterBasis(rho);
  const sc = new Float64Array(K);
  for (let i = 0; i < 49; i++) {
    const bi = basis[i];
    const wi = T1P_T2_ROUTER_W[i];
    for (let k = 0; k < K; k++) sc[k] += bi * wi[k];
  }
  return sc;
}
function t1pBestContRecAct(rho: number): T1pacov1Act {
  const sc = t1pScoreSheets(rho);
  let bestK = -1, bestVal = 0.0;
  for (let k = 0; k < sc.length; k++) {
    if (sc[k] > bestVal) { bestVal = sc[k]; bestK = k; }
  }
  if (bestK < 0) return { forceSolar: true };
  return t1pEvalSheetAct(bestK, rho);
}

function t1pE72Phase(lp: number): { wpIdx: number; c4Phase9: number; bin27: number; phiC3C4: number; phiC4: number } {
  const nextc4 = Math.ceil((lp - 10) / 8) * 8 + 10;
  const c4dist = nextc4 - lp;
  const wpIdx = (c4dist > T1P_CFG.c4DistTh0 || c4dist <= T1P_CFG.c4DistTh2) ? 0 : (c4dist > T1P_CFG.c4DistTh1 ? 1 : 2);
  const c4Idx = Math.round((nextc4 - 10) / 8);
  const c4Phase9 = ((c4Idx % 9) + 9) % 9;
  const bin27 = c4Phase9 * 3 + wpIdx;
  const phiC3C4 = ((((nextc4 - 4) % 4.5) + 4.5) % 4.5) / 4.5;
  const phiC4 = (((c4dist % 8) + 8) % 8) / 8;
  return { wpIdx, c4Phase9, bin27, phiC3C4, phiC4 };
}

function t1pAdd(a: number, b: number): number {
  const mx = a > b ? a : b;
  if (mx === -Infinity) return -Infinity;
  const mn = a > b ? b : a;
  const d = mn - mx;
  if (d < -17) return mx;
  return mx + Math.log10(1 + 10 ** d);
}
function t1pSub(a: number, b: number): number {
  const mx = a > b ? a : b;
  if (mx === -Infinity) return -Infinity;
  const mn = a > b ? b : a;
  const d = mn - mx;
  if (d >= 0) return -Infinity;
  if (d < -17) return mx;
  return mx + Math.log10(1 - 10 ** d);
}
function t1pVarVal(i: number, lvl: number): number {
  if (i === 0) {
    if (lvl < T1P_LUT_SIZE) return T1P_LUT_0[lvl];
    const q = Math.floor(lvl / 10), r = lvl - q * 10;
    return t1pSub(Math.log10(10 + r) + T1P_L10_2 * q, 1);
  }
  if (i === 2) {
    if (lvl < T1P_LUT_SIZE) return T1P_LUT_1[lvl];
    const q = Math.floor(lvl / 10), r = lvl - q * 10;
    return add(0, t1pSub(Math.log10(10 + r) + T1P_L10_2 * q, 1));
  }
  if (i === 1 || i === 3) return T1P_L10_2 * lvl;
  return lvl;
}
function t1pEvalSpline(lp: number): Float64Array {
  const v = (lp - 700.0) / 300.0;
  const hLo = Math.max(-v - 1.0 / 3.0, 0.0);
  const hHi = Math.max(v - 1.0 / 3.0, 0.0);
  const p = new Float64Array(20);
  for (let i = 0; i < 20; i++) {
    let val = T1P_P0[i] + T1P_P1[i] * v + T1P_QLO[i] * hLo + T1P_QHI[i] * hHi;
    if (val < T1P_LO[i]) val = T1P_LO[i];
    if (val > T1P_HI[i]) val = T1P_HI[i];
    p[i] = val;
  }
  return p;
}
function t1pSolarPubTarget(lp: number): number {
  const nextc4 = Math.ceil((lp - 10) / 8) * 8 + 10;
  const c4dist = nextc4 - lp;
  let prevPoint: number, nextPoint: number;
  if (c4dist > 7.5) { prevPoint = nextc4 - 10 + Math.log10(5.5); nextPoint = nextc4 - 6 + Math.log10(1.5); }
  else if (c4dist > 4.5) { prevPoint = nextc4 - 6 + Math.log10(1.5); nextPoint = nextc4 - 4 + Math.log10(5.5); }
  else if (c4dist > 2.25) { prevPoint = nextc4 - 4 + Math.log10(5.5); nextPoint = nextc4 - 2 + Math.log10(5.5); }
  else { prevPoint = nextc4 - 2 + Math.log10(5.5); nextPoint = nextc4 + 2 + Math.log10(1.5); }
  let mis = lp - prevPoint;
  if (Math.abs(mis) < T1P_L10_2) mis = 0;
  return nextPoint + mis * 0.5;
}
function t1pPubTarget(lp: number, p: Float64Array): number {
  const nextc4 = Math.ceil((lp - 10) / 8) * 8 + 10;
  const c4dist = nextc4 - lp;
  let wP0 = p[17], wP1 = p[18], wP2 = p[19];
  if (T1P_CFG.e72Wp0Cos !== 0 || T1P_CFG.e72Wp0Sin !== 0 || T1P_CFG.e72Wp1Cos !== 0 || T1P_CFG.e72Wp1Sin !== 0 || T1P_CFG.e72Wp2Cos !== 0 || T1P_CFG.e72Wp2Sin !== 0) {
    const phiC3C4 = ((((nextc4 - 4) % 4.5) + 4.5) % 4.5) / 4.5;
    const ang = 2 * Math.PI * phiC3C4;
    const c72 = Math.cos(ang), s72 = Math.sin(ang);
    const cl = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
    wP0 = cl(wP0 + cl(T1P_CFG.e72Wp0Cos * c72 + T1P_CFG.e72Wp0Sin * s72, -0.35, 0.35), 1.50, 2.80);
    wP1 = cl(wP1 + cl(T1P_CFG.e72Wp1Cos * c72 + T1P_CFG.e72Wp1Sin * s72, -0.35, 0.35), 4.10, 5.40);
    wP2 = cl(wP2 + cl(T1P_CFG.e72Wp2Cos * c72 + T1P_CFG.e72Wp2Sin * s72, -0.35, 0.35), 6.10, 7.40);
  }
  let prevPoint: number, nextPoint: number;
  if (c4dist > T1P_CFG.c4DistTh0) { prevPoint = nextc4 - 8 + wP2 - 8; nextPoint = nextc4 - 8 + wP0; }
  else if (c4dist > T1P_CFG.c4DistTh1) { prevPoint = nextc4 - 8 + wP0; nextPoint = nextc4 - 8 + wP1; }
  else if (c4dist > T1P_CFG.c4DistTh2) { prevPoint = nextc4 - 8 + wP1; nextPoint = nextc4 - 8 + wP2; }
  else { prevPoint = nextc4 - 8 + wP2; nextPoint = nextc4 + wP0; }
  let mis = lp - prevPoint;
  if (Math.abs(mis) < T1P_CFG.misDeadband) mis = 0;
  return nextPoint + mis * T1P_CFG.kMis;
}
interface T1PState {
  lp: number; tm: number; m0: number; m1: number; m2: number; m3: number; c1Exp: number;
  rho: number; maxRho: number; dt: number; t: number; ticks: number;
  maxTauH: number; pubT: number; pubRho: number; termRatio: number;
  lv0: number; lv1: number; lv2: number; lv3: number; lv4: number; lv5: number;
  co0: number; co1: number; co2: number; co3: number; co4: number; co5: number;
  va0: number; va1: number; va2: number; va3: number; va4: number; va5: number;
  lastQ1: number; lastQ2: number; lastC3: number;
}
function t1pMakeState(lp: number, tm: number, dt0: number): T1PState {
  const m0 = lp >= 75 ? 1 : 0;
  const m1 = lp >= 150 ? 3 : lp >= 125 ? 2 : lp >= 100 ? 1 : 0;
  const m2 = lp >= 25 ? 1 : 0;
  const m3 = lp >= 50 ? 1 : 0;
  return {
    lp, tm, m0, m1, m2, m3, c1Exp: 1 + 0.05 * m1,
    rho: -Infinity, maxRho: 0, dt: dt0, t: 0, ticks: 0,
    maxTauH: 0, pubT: 0, pubRho: 0, termRatio: 0,
    lv0: 1, lv1: 0, lv2: 0, lv3: 0, lv4: 0, lv5: 0,
    co0: T1P_CB[0], co1: T1P_CB[1], co2: T1P_CB[2], co3: T1P_CB[3], co4: T1P_CB[4], co5: T1P_CB[5],
    va0: 0, va1: 0, va2: 0, va3: 0, va4: 0, va5: 0,
    lastQ1: 1, lastQ2: 0, lastC3: 0,
  };
}
interface T1PSnapOpts {
  wantC3: boolean; wantQ2: boolean; wantQ1: boolean;
  minC3Rho: number; minQ2Rho: number; minQ1Rho: number; minAnyRho: number;
  c3Snaps: Map<number, T1PState> | null;
  q2Snaps: Map<number, T1PState> | null;
  q1Snaps: Map<number, T1PState> | null;
}
function t1pCanonKey(act: T1pacov1Act): string {
  const keys = Object.keys(act).sort();
  if (keys.length === 0) return "{}";
  let s = "{";
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (i > 0) s += ",";
    s += JSON.stringify(k) + ":" + JSON.stringify((act as Record<string, unknown>)[k]);
  }
  return s + "}";
}
function t1pMakeSnapOpts(pubTarget: number, winQ1: number, winQ2: number, winC3: number, wantC3: boolean, wantQ2: boolean, wantQ1: boolean): T1PSnapOpts {
  const minC3Rho = wantC3 ? Math.max(0, pubTarget - (winC3 * 4.8 + 14.0)) : Infinity;
  const minQ2Rho = wantQ2 ? Math.max(0, pubTarget - (winQ2 * 1.5 + 8.0)) : Infinity;
  const minQ1Rho = wantQ1 ? Math.max(0, pubTarget - (winQ1 * 0.45 + 6.0)) : Infinity;
  return {
    wantC3, wantQ2, wantQ1, minC3Rho, minQ2Rho, minQ1Rho,
    minAnyRho: Math.min(minC3Rho, minQ2Rho, minQ1Rho),
    c3Snaps: wantC3 ? new Map<number, T1PState>() : null,
    q2Snaps: wantQ2 ? new Map<number, T1PState>() : null,
    q1Snaps: wantQ1 ? new Map<number, T1PState>() : null,
  };
}
function t1pRunLoop(
  s: T1PState, p: Float64Array, pubTarget: number, rhoCap: number,
  capQ1: number, capQ2: number, capC3: number, ddt: number,
  act: T1pacov1Act, stopAtRho: number, trackLast: boolean,
  snapOpts: T1PSnapOpts | null = null,
  boughtVars: varBuy[] | null = null,
  boughtVarsDelta = 5,
  pubCollector: { collectData: (theory: any) => void } | null = null,
): T1PState {
  const lp = s.lp, tm = s.tm, m0 = s.m0, m2 = s.m2, m3 = s.m3, c1Exp = s.c1Exp;
  let forceSolar = false, solarBase = false, useLegacyQ1 = true, useLegacyC3 = true;
  let dQ1Rho = 0, dQ1Q2 = 0, dQ1C4 = 0, dQ2Rho = 0, dC3Rho = 0, dQ2C4 = 0, dC3C4 = 0;
  let dSM10Q1Rho = 0, dSM10Q1Q2 = 0, dSM10Q1C4 = 0;
  let e72C3Off = 0, e72Q1Off = 0;
  let rQ1RhoBase = 0, rQ1Q2Base = 0, rQ1C4Base = 0;
  let sM10Q1Rho = 0, sM10Q1Q2 = 0, sM10Q1C4 = 0;
  let rQ2RhoBase = 0, rQ2C4Base = -5.0, useQ2C4 = false;
  let rC3RhoBase = 0, rC3C4Base = -5.0, useC3C4 = false;
  let aC3Dom = 0, rQ1C3Base = -5.0, useQ1C3 = false, rQ2C3Base = -5.0, useQ2C3 = false;
  let rC4RhoBase = 0, rC1Off = 1.0, rC2Off = 0.0, useC12 = false;
  let aQ1RemC4 = 0, aQ2RemC4 = 0, aC3RemC4 = 0, aQ1RemQ2 = 0;
  let kQ1Pub = 0, kQ2Pub = 0, kC3Pub = 0, qQ1Pub = 0;
  let gQ1Rec = 0, gQ2Rec = 0, gC3Rec = 0;
  let preC4CoastDist = 0, preC4StopQ1 = false, preC4StopQ2 = false, preC4StopC3 = false;
  let varRhoDropGain = 0, useVarRhoDrop = false;
  let effAC3Gain = 0, kC3PubGain = 0, aQ1RemC3 = 0, aQ2RemC3 = 0;
  let kQ1Beta = 0, kQ2Beta = 0, kC3Beta = 0, kQ1C3Dom = 0, kQ2C3Dom = 0;
  let effKRhoC3Lo1 = 0, effKRhoC3Lo2 = 0, effKRhoC3Hi1 = 0, effKRhoC3Hi2 = 0;
  let effKRhoDomLo = 0, effKRhoDomHi = 0, effKRhoGainLo = 0, effKRhoGainHi = 0;
  let effKRhoQ1RhoLo = 0, effKRhoQ1RhoHi = 0, effKRhoQ1Q2Lo = 0, effKRhoQ1Q2Hi = 0;
  let effKRhoQ1C4Lo = 0, effKRhoQ1C4Hi = 0, effKRhoBetaLo = 0, effKRhoBetaHi = 0;
  let hasRhoScale = false, minRhoQ1Q2Shift = 0.0, minRhoQ1C4Shift = 0.0;
  let hasDyn = false;
  let rho = s.rho, maxRho = s.maxRho, dt = s.dt, t = s.t, ticks = s.ticks;
  let maxTauH = s.maxTauH, pubT = s.pubT, pubRho = s.pubRho, termRatio = s.termRatio;
  let lv0 = s.lv0, lv1 = s.lv1, lv2 = s.lv2, lv3 = s.lv3, lv4 = s.lv4, lv5 = s.lv5;
  let co0 = s.co0, co1 = s.co1, co2 = s.co2, co3 = s.co3, co4 = s.co4, co5 = s.co5;
  let va0 = s.va0, va1 = s.va1, va2 = s.va2, va3 = s.va3, va4 = s.va4, va5 = s.va5;
  let lastQ1 = s.lastQ1, lastQ2 = s.lastQ2, lastC3 = s.lastC3;
  const endCap = Math.min(pubTarget, rhoCap);
  const l10ddt = Math.log10(ddt);
  let l10dt = Math.log10(dt);
  let term1Base = va2 * c1Exp + va3;
  const inv100Log10E = 1 / (T1P_LOG10E * 100);
  const inv3600 = 1 / 3600;
  let c3StaticOk = false;
  let q2StaticOk = false;
  let c4cCached = 1000;
  let q1StaticOk = false;
  const refreshStaticFlags = () => {
    c3StaticOk = m2 > 0 && lv4 < capC3 && (!useC3C4 || co4 + rC3C4Base < co5);
    q2StaticOk = lv1 < capQ2 && (!useQ2C4 || co1 + rQ2C4Base < co5) && (!useQ2C3 || m2 === 0 || co1 + rQ2C3Base < co4);
    c4cCached = m3 > 0 ? co5 : 1000;
    const modR0 = lv0 % 10;
    const msh0 = T1P_MOD10[modR0];
    const okQ2_0 = forceSolar
      ? (co0 + T1P_L10_6P[modR0] <= co1)
      : useLegacyQ1
        ? (co0 + (T1P_L10_6P[modR0] + dQ1Q2 + minRhoQ1Q2Shift) <= co1)
        : (co0 + (rQ1Q2Base + minRhoQ1Q2Shift - sM10Q1Q2 * msh0) <= co1);
    const okC4_0 = forceSolar
      ? (co0 + T1P_L10_15P[modR0] < c4cCached)
      : useLegacyQ1
        ? (co0 + (T1P_L10_15P[modR0] + dQ1C4 + minRhoQ1C4Shift) < c4cCached)
        : (co0 + (rQ1C4Base + minRhoQ1C4Shift - sM10Q1C4 * msh0) < c4cCached);
    q1StaticOk = lv0 < capQ1 && okQ2_0 && okC4_0 && (!useQ1C3 || m2 === 0 || co0 + rQ1C3Base < co4);
  };
  const applyActParams = (subAct: T1pacov1Act, effLp: number, pEff: Float64Array) => {
    forceSolar = Boolean(subAct.forceSolar);
    solarBase = forceSolar || subAct.base === "solar";
    useLegacyQ1 = forceSolar ? true : (subAct.legacyQ1Mod !== undefined ? Boolean(subAct.legacyQ1Mod) : (solarBase ? true : T1P_CFG.legacyQ1Mod));
    useLegacyC3 = forceSolar ? true : (subAct.legacyC3Step !== undefined ? Boolean(subAct.legacyC3Step) : (solarBase ? true : T1P_CFG.legacyC3Step));
    const legacyC3R = Math.log10(effLp < 300 ? 1 : effLp < 450 ? 1.1 : effLp < 550 ? 2 : effLp < 655 ? 5 : 10);
    const solarSmoothC3 = Math.max(-0.10, Math.min(2.20, 1.0 - 0.75 * Math.max(-((effLp - 700.0) / 300.0) - 1.0 / 3.0, 0.0)));
    dQ1Rho = forceSolar ? 0 : (subAct.dQ1Rho ?? 0);
    dQ1Q2 = forceSolar ? 0 : (subAct.dQ1Q2 ?? 0);
    dQ1C4 = forceSolar ? 0 : (subAct.dQ1C4 ?? 0);
    dQ2Rho = forceSolar ? 0 : (subAct.dQ2Rho ?? 0);
    dC3Rho = forceSolar ? 0 : (subAct.dC3Rho ?? 0);
    dQ2C4 = forceSolar ? 0 : (subAct.dQ2C4 ?? 0);
    dC3C4 = forceSolar ? 0 : (subAct.dC3C4 ?? 0);
    dSM10Q1Rho = forceSolar ? 0 : (subAct.dSM10Q1Rho ?? 0);
    dSM10Q1Q2 = forceSolar ? 0 : (subAct.dSM10Q1Q2 ?? 0);
    dSM10Q1C4 = forceSolar ? 0 : (subAct.dSM10Q1C4 ?? 0);
    e72C3Off = 0; e72Q1Off = 0;
    if (!solarBase && (T1P_CFG.e72C3Cos !== 0 || T1P_CFG.e72C3Sin !== 0 || T1P_CFG.e72Q1Cos !== 0 || T1P_CFG.e72Q1Sin !== 0 || T1P_CFG.e8C3Cos !== 0 || T1P_CFG.e8C3Sin !== 0)) {
      const ph = t1pE72Phase(effLp);
      const a72 = 2 * Math.PI * ph.phiC3C4; const c72 = Math.cos(a72), s72 = Math.sin(a72);
      const a8 = 2 * Math.PI * ph.phiC4; const c8 = Math.cos(a8), s8 = Math.sin(a8);
      e72C3Off = T1P_CFG.e72C3Cos * c72 + T1P_CFG.e72C3Sin * s72 + T1P_CFG.e8C3Cos * c8 + T1P_CFG.e8C3Sin * s8;
      e72Q1Off = T1P_CFG.e72Q1Cos * c72 + T1P_CFG.e72Q1Sin * s72;
    }
    rQ1RhoBase = (solarBase ? T1P_L10_5 : pEff[0]) + dQ1Rho + e72Q1Off;
    rQ1Q2Base = (solarBase ? 1.02119 : pEff[1]) + dQ1Q2;
    rQ1C4Base = (solarBase ? 1.29003 : pEff[2]) + dQ1C4;
    sM10Q1Rho = (solarBase ? 0.0 : pEff[3]) + dSM10Q1Rho;
    sM10Q1Q2 = (solarBase ? 0.55 : pEff[4]) + dSM10Q1Q2;
    sM10Q1C4 = (solarBase ? 0.25 : pEff[5]) + dSM10Q1C4;
    rQ2RhoBase = (solarBase ? Math.log10(1.11) : pEff[6]) + dQ2Rho;
    rQ2C4Base = forceSolar ? -5.0 : (subAct.rQ2C4 !== undefined ? subAct.rQ2C4 : ((solarBase ? -5.0 : pEff[7]) + dQ2C4));
    useQ2C4 = !forceSolar && rQ2C4Base > -4.0;
    const useRRS = !forceSolar && Boolean(T1P_CFG.useRawRhoScale);
    rC3RhoBase = (useRRS ? (solarBase ? 1.0 : T1P_P0[8]) : (useLegacyC3 ? legacyC3R : (solarBase ? solarSmoothC3 : pEff[8]))) + dC3Rho + e72C3Off;
    rC3C4Base = forceSolar ? -5.0 : (subAct.rC3C4 !== undefined ? subAct.rC3C4 : ((solarBase ? -5.0 : pEff[9]) + dC3C4));
    useC3C4 = !forceSolar && rC3C4Base > -4.0;
    aC3Dom = forceSolar ? 0 : (solarBase ? (subAct.dAC3Dom ?? 0) : (pEff[10] + (subAct.dAC3Dom ?? 0)));
    rQ1C3Base = solarBase ? -5.0 : pEff[11]; useQ1C3 = !solarBase && pEff[11] > -4.0;
    rQ2C3Base = solarBase ? -5.0 : pEff[12]; useQ2C3 = !solarBase && pEff[12] > -4.0;
    rC4RhoBase = solarBase ? 0.0 : pEff[13];
    rC1Off = solarBase ? 1.0 : pEff[14];
    rC2Off = solarBase ? 0.0 : pEff[15];
    useC12 = effLp < (solarBase ? 350.0 : pEff[16]);
    aQ1RemC4 = forceSolar ? 0 : (subAct.aQ1RemC4 !== undefined ? subAct.aQ1RemC4 : (solarBase ? 0 : T1P_CFG.aQ1RemC4));
    aQ2RemC4 = forceSolar ? 0 : (subAct.aQ2RemC4 !== undefined ? subAct.aQ2RemC4 : (solarBase ? 0 : T1P_CFG.aQ2RemC4));
    aC3RemC4 = forceSolar ? 0 : (subAct.aC3RemC4 !== undefined ? subAct.aC3RemC4 : (solarBase ? 0 : T1P_CFG.aC3RemC4));
    aQ1RemQ2 = forceSolar ? 0 : (subAct.aQ1RemQ2 !== undefined ? subAct.aQ1RemQ2 : (solarBase ? 0 : T1P_CFG.aQ1RemQ2));
    kQ1Pub = forceSolar ? 0 : (subAct.kQ1Pub !== undefined ? subAct.kQ1Pub : (solarBase ? 0 : T1P_CFG.kQ1Pub));
    kQ2Pub = forceSolar ? 0 : (subAct.kQ2Pub !== undefined ? subAct.kQ2Pub : (solarBase ? 0 : T1P_CFG.kQ2Pub));
    kC3Pub = forceSolar ? 0 : (subAct.kC3Pub !== undefined ? subAct.kC3Pub : (solarBase ? 0 : T1P_CFG.kC3Pub));
    qQ1Pub = forceSolar ? 0 : (subAct.qQ1Pub !== undefined ? subAct.qQ1Pub : (solarBase ? 0 : T1P_CFG.qQ1Pub));
    gQ1Rec = forceSolar ? 0 : (subAct.gQ1Rec !== undefined ? subAct.gQ1Rec : (solarBase ? 0 : T1P_CFG.gQ1Rec));
    gQ2Rec = forceSolar ? 0 : (subAct.gQ2Rec !== undefined ? subAct.gQ2Rec : (solarBase ? 0 : T1P_CFG.gQ2Rec));
    gC3Rec = forceSolar ? 0 : (subAct.gC3Rec !== undefined ? subAct.gC3Rec : (solarBase ? 0 : T1P_CFG.gC3Rec));
    preC4CoastDist = forceSolar ? 0 : (subAct.preC4CoastDist !== undefined ? subAct.preC4CoastDist : (solarBase ? 0 : T1P_CFG.preC4CoastDist));
    preC4StopQ1 = forceSolar ? false : (subAct.preC4StopQ1 !== undefined ? Boolean(subAct.preC4StopQ1) : (solarBase ? false : T1P_CFG.preC4StopQ1));
    preC4StopQ2 = forceSolar ? false : (subAct.preC4StopQ2 !== undefined ? Boolean(subAct.preC4StopQ2) : (solarBase ? false : T1P_CFG.preC4StopQ2));
    preC4StopC3 = forceSolar ? false : (subAct.preC4StopC3 !== undefined ? Boolean(subAct.preC4StopC3) : (solarBase ? false : T1P_CFG.preC4StopC3));
    varRhoDropGain = forceSolar ? 0 : (subAct.varRhoDropGain !== undefined ? subAct.varRhoDropGain : (solarBase ? 0 : T1P_CFG.varRhoDropGain));
    useVarRhoDrop = forceSolar ? false : (subAct.varRhoDropGain !== undefined ? varRhoDropGain !== 0 : (solarBase ? false : T1P_CFG.useVarRhoDrop));
    effAC3Gain = forceSolar ? 0 : (subAct.aC3Gain !== undefined ? subAct.aC3Gain : ((solarBase ? 0 : T1P_CFG.aC3Gain) + (subAct.dAC3Gain ?? 0)));
    kC3PubGain = forceSolar ? 0 : (subAct.kC3PubGain !== undefined ? subAct.kC3PubGain : (solarBase ? 0 : T1P_CFG.kC3PubGain));
    aQ1RemC3 = forceSolar ? 0 : (subAct.aQ1RemC3 !== undefined ? subAct.aQ1RemC3 : (solarBase ? 0 : T1P_CFG.aQ1RemC3));
    aQ2RemC3 = forceSolar ? 0 : (subAct.aQ2RemC3 !== undefined ? subAct.aQ2RemC3 : (solarBase ? 0 : T1P_CFG.aQ2RemC3));
    kQ1Beta = forceSolar ? 0 : (subAct.kQ1Beta !== undefined ? subAct.kQ1Beta : (solarBase ? 0 : T1P_CFG.kQ1Beta));
    kQ2Beta = forceSolar ? 0 : (subAct.kQ2Beta !== undefined ? subAct.kQ2Beta : (solarBase ? 0 : T1P_CFG.kQ2Beta));
    kC3Beta = forceSolar ? 0 : (subAct.kC3Beta !== undefined ? subAct.kC3Beta : (solarBase ? 0 : T1P_CFG.kC3Beta));
    kQ1C3Dom = forceSolar ? 0 : (subAct.kQ1C3Dom !== undefined ? subAct.kQ1C3Dom : (solarBase ? 0 : T1P_CFG.kQ1C3Dom));
    kQ2C3Dom = forceSolar ? 0 : (subAct.kQ2C3Dom !== undefined ? subAct.kQ2C3Dom : (solarBase ? 0 : T1P_CFG.kQ2C3Dom));
    effKRhoC3Lo1 = useRRS ? (T1P_CFG.kRhoC3Lo1 + (subAct.dKRhoC3Lo1 ?? 0)) : 0;
    effKRhoC3Lo2 = useRRS ? (T1P_CFG.kRhoC3Lo2 + (subAct.dKRhoC3Lo2 ?? 0)) : 0;
    effKRhoC3Hi1 = useRRS ? (T1P_CFG.kRhoC3Hi1 + (subAct.dKRhoC3Hi1 ?? 0)) : 0;
    effKRhoC3Hi2 = useRRS ? (T1P_CFG.kRhoC3Hi2 + (subAct.dKRhoC3Hi2 ?? 0)) : 0;
    effKRhoDomLo = useRRS ? (T1P_CFG.kRhoDomLo + (subAct.dKRhoDomLo ?? 0)) : 0;
    effKRhoDomHi = useRRS ? (T1P_CFG.kRhoDomHi + (subAct.dKRhoDomHi ?? 0)) : 0;
    effKRhoGainLo = useRRS ? (T1P_CFG.kRhoGainLo + (subAct.dKRhoGainLo ?? 0)) : 0;
    effKRhoGainHi = useRRS ? (T1P_CFG.kRhoGainHi + (subAct.dKRhoGainHi ?? 0)) : 0;
    effKRhoQ1RhoLo = useRRS ? (T1P_CFG.kRhoQ1RhoLo + (subAct.dKRhoQ1RhoLo ?? 0)) : 0;
    effKRhoQ1RhoHi = useRRS ? (T1P_CFG.kRhoQ1RhoHi + (subAct.dKRhoQ1RhoHi ?? 0)) : 0;
    effKRhoQ1Q2Lo = useRRS ? (T1P_CFG.kRhoQ1Q2Lo + (subAct.dKRhoQ1Q2Lo ?? 0)) : 0;
    effKRhoQ1Q2Hi = useRRS ? (T1P_CFG.kRhoQ1Q2Hi + (subAct.dKRhoQ1Q2Hi ?? 0)) : 0;
    effKRhoQ1C4Lo = useRRS ? (T1P_CFG.kRhoQ1C4Lo + (subAct.dKRhoQ1C4Lo ?? 0)) : 0;
    effKRhoQ1C4Hi = useRRS ? (T1P_CFG.kRhoQ1C4Hi + (subAct.dKRhoQ1C4Hi ?? 0)) : 0;
    effKRhoBetaLo = useRRS ? (T1P_CFG.kRhoBetaLo + (subAct.dKRhoBetaLo ?? 0)) : 0;
    effKRhoBetaHi = useRRS ? (T1P_CFG.kRhoBetaHi + (subAct.dKRhoBetaHi ?? 0)) : 0;
    hasRhoScale = useRRS && (
      effKRhoC3Lo1 !== 0 || effKRhoC3Lo2 !== 0 || effKRhoC3Hi1 !== 0 || effKRhoC3Hi2 !== 0 ||
      effKRhoDomLo !== 0 || effKRhoDomHi !== 0 || effKRhoGainLo !== 0 || effKRhoGainHi !== 0 ||
      effKRhoQ1RhoLo !== 0 || effKRhoQ1RhoHi !== 0 || effKRhoQ1Q2Lo !== 0 || effKRhoQ1Q2Hi !== 0 ||
      effKRhoQ1C4Lo !== 0 || effKRhoQ1C4Hi !== 0 || effKRhoBetaLo !== 0 || effKRhoBetaHi !== 0
    );
    if (hasRhoScale) {
      const maxWLo = 2.10;
      const rCap = endCap < 720.0 ? 720.0 : (endCap > 1400.0 ? 1400.0 : endCap);
      const maxWHi = (rCap > 720.0 ? (rCap >= 1020.0 ? 1.0 : (rCap - 720.0) / 300.0) : 0.0) +
                     (rCap > 1020.0 ? 0.5 * (rCap - 1020.0) / 300.0 : 0.0);
      minRhoQ1Q2Shift = Math.min(0.0, effKRhoQ1Q2Lo * maxWLo, effKRhoQ1Q2Hi * maxWHi);
      minRhoQ1C4Shift = Math.min(0.0, effKRhoQ1C4Lo * maxWLo, effKRhoQ1C4Hi * maxWHi);
    } else {
      minRhoQ1Q2Shift = 0.0;
      minRhoQ1C4Shift = 0.0;
    }
    hasDyn = !forceSolar && (
      aQ1RemC4 !== 0 || aQ2RemC4 !== 0 || aC3RemC4 !== 0 || aQ1RemQ2 !== 0 ||
      kQ1Pub !== 0 || kQ2Pub !== 0 || kC3Pub !== 0 || qQ1Pub !== 0 ||
      gQ1Rec !== 0 || gQ2Rec !== 0 || gC3Rec !== 0 ||
      preC4CoastDist > 0 || (useVarRhoDrop && varRhoDropGain !== 0) || aC3Dom !== 0 || effAC3Gain !== 0 || kC3PubGain !== 0 ||
      aQ1RemC3 !== 0 || aQ2RemC3 !== 0 || kQ1Beta !== 0 || kQ2Beta !== 0 || kC3Beta !== 0 ||
      kQ1C3Dom !== 0 || kQ2C3Dom !== 0 || hasRhoScale
    );
    refreshStaticFlags();
  };
  const dynActive = !act.forceSolar && act.dynCont === 1 && T1P_T2_SHEETS.length > 0 && T1P_T2_ROUTER_W.length === 49;
  const recShift = dynActive ? (act.recShift ?? -0.5) : 0;
  const recWin = dynActive ? (act.recWindow ?? 28.0) : 0;
  const dynStartRho = dynActive ? Math.max(10.0, lp - recWin) : Infinity;
  const switchRho = dynActive ? (lp + (act.switchOff ?? -0.5)) : -Infinity;
  const actRecUPubOne = dynActive && Boolean(act.recUPubOne);
  let nextSwitchRho = Infinity;
  let inRecDyn = false;
  const syncDynPhase = (curMaxRho: number) => {
    if (curMaxRho >= switchRho) {
      inRecDyn = false;
      applyActParams(act, lp, p);
      nextSwitchRho = Infinity;
    } else if (curMaxRho < dynStartRho) {
      inRecDyn = true;
      const sub0 = t1pBestContRecAct(dynStartRho + recShift);
      const eff0 = Math.min(lp, dynStartRho);
      applyActParams(sub0, eff0, eff0 === lp ? p : t1pEvalSpline(eff0));
      nextSwitchRho = dynStartRho < switchRho ? dynStartRho : switchRho;
    } else {
      inRecDyn = true;
      const shifted = curMaxRho + recShift;
      const halfIdx = Math.floor((shifted + 0.25) * 2.0);
      const centerShifted = halfIdx * 0.5;
      const quantRho = centerShifted - recShift;
      const effLp = Math.max(50.0, Math.min(lp, quantRho));
      const sub = t1pBestContRecAct(centerShifted);
      applyActParams(sub, effLp, effLp === lp ? p : t1pEvalSpline(effLp));
      const nextBnd = ((halfIdx + 1) * 0.5 - 0.25) - recShift + 1e-11;
      nextSwitchRho = nextBnd < switchRho ? nextBnd : switchRho;
    }
  };
  if (dynActive) syncDynPhase(maxRho);
  else applyActParams(act, lp, p);
  const doSnap = snapOpts !== null;
  const wantC3 = doSnap && snapOpts!.wantC3;
  const wantQ2 = doSnap && snapOpts!.wantQ2;
  const wantQ1 = doSnap && snapOpts!.wantQ1;
  const minC3Rho = doSnap ? snapOpts!.minC3Rho : Infinity;
  const minQ2Rho = doSnap ? snapOpts!.minQ2Rho : Infinity;
  const minQ1Rho = doSnap ? snapOpts!.minQ1Rho : Infinity;
  const minAnyRho = doSnap ? snapOpts!.minAnyRho : Infinity;
  while (!(pubRho >= 10 && maxRho >= endCap)) {
    let snapArmed = false;
    let pRho = 0, pMaxRho = 0, pDt = 0, pT = 0, pTicks = 0, pMaxTauH = 0, pPubT = 0, pPubRho = 0, pTermRatio = 0;
    let pLv0 = 0, pLv1 = 0, pLv2 = 0, pLv3 = 0, pLv4 = 0, pLv5 = 0;
    let pCo0 = 0, pCo1 = 0, pCo2 = 0, pCo3 = 0, pCo4 = 0, pCo5 = 0;
    let pVa0 = 0, pVa1 = 0, pVa2 = 0, pVa3 = 0, pVa4 = 0, pVa5 = 0;
    let pLastQ1 = 0, pLastQ2 = 0, pLastC3 = 0;
    if (doSnap && maxRho >= minAnyRho) {
      const snapLax = dynActive && inRecDyn;
      if ((wantC3 && (snapLax ? (m2 > 0 && lv4 < capC3) : c3StaticOk) && maxRho >= minC3Rho && rho + 4.0 > co4) ||
          (wantQ2 && (snapLax ? (lv1 < capQ2) : q2StaticOk) && maxRho >= minQ2Rho && rho + 4.0 > co1) ||
          (wantQ1 && (snapLax ? (lv0 < capQ1) : q1StaticOk) && maxRho >= minQ1Rho && rho + 4.0 > co0)) {
        snapArmed = true;
        pRho = rho; pMaxRho = maxRho; pDt = dt; pT = t; pTicks = ticks;
        pMaxTauH = maxTauH; pPubT = pubT; pPubRho = pubRho; pTermRatio = termRatio;
        pLv0 = lv0; pLv1 = lv1; pLv2 = lv2; pLv3 = lv3; pLv4 = lv4; pLv5 = lv5;
        pCo0 = co0; pCo1 = co1; pCo2 = co2; pCo3 = co3; pCo4 = co4; pCo5 = co5;
        pVa0 = va0; pVa1 = va1; pVa2 = va2; pVa3 = va3; pVa4 = va4; pVa5 = va5;
        pLastQ1 = lastQ1; pLastQ2 = lastQ2; pLastC3 = lastC3;
      }
    }
    const t2a = va4 + rho * 0.2;
    const t2b = va5 + rho * 0.3;
    const term2 = t1pAdd(t2a, t2b);
    let term1 = -Infinity;
    let term12 = term2;
    if (termRatio < 1e9 || term1Base + 4.0 > term2 - 17.5) {
      term1 = term1Base + (m0 > 0 ? l10(1 + (rho > 0 ? rho : 0) * inv100Log10E) : 0);
      term12 = t1pAdd(term1, term2);
    }
    rho = t1pAdd(rho, term12 + va0 + va1 + tm + l10dt);
    if (rho > maxRho) maxRho = rho;
    if (dynActive && maxRho >= nextSwitchRho) syncDynPhase(maxRho);
    t += dt / 1.5;
    dt *= ddt;
    ticks++;
    if ((ticks & 511) === 0) l10dt = Math.log10(dt);
    else l10dt += l10ddt;
    const th = (maxRho - lp) / (t * inv3600);
    if (maxTauH < th || pubRho < 10 || maxRho >= endCap) { maxTauH = th; pubT = t; pubRho = maxRho; }
    const canBuy =
      (m3 > 0 && rho > co5) ||
      (c3StaticOk && rho > co4) ||
      (termRatio < 1e9 && (rho > co3 || rho > co2)) ||
      (q2StaticOk && rho > co1) ||
      (q1StaticOk && rho > co0);
    if (canBuy) {
      let uPub = 0, uRec = 0, remC4 = 0, remQ2 = 0, remC3 = 0, preC4Hold = false;
      let betaShift = 0, q1BetaShift = 0, q2BetaShift = 0, c3BetaShift = 0;
      let c3DomShift = 0, c3GainShift = 0, dTerm2C3 = 0, q1C3DomShift = 0, q2C3DomShift = 0;
      let rhoC3Shift = 0, rhoQ1RhoShift = 0, rhoQ1Q2Shift = 0, rhoQ1C4Shift = 0;
      if (hasDyn) {
        let curAC3Dom = aC3Dom;
        let curAC3Gain = effAC3Gain;
        let curKQ1Beta = kQ1Beta;
        if (hasRhoScale) {
          const rRaw = rho < 150.0 ? 150.0 : (rho > 1400.0 ? 1400.0 : rho);
          const uLo1 = rRaw < 680.0 ? (rRaw <= 500.0 ? 1.0 : (680.0 - rRaw) / 180.0) : 0.0;
          const uLo2 = rRaw < 500.0 ? (500.0 - rRaw) / 200.0 : 0.0;
          const uHi1 = rRaw > 720.0 ? (rRaw >= 1020.0 ? 1.0 : (rRaw - 720.0) / 300.0) : 0.0;
          const uHi2 = rRaw > 1020.0 ? (rRaw - 1020.0) / 300.0 : 0.0;
          const wLo = 0.35 * uLo1 + uLo2;
          const wHi = uHi1 + 0.5 * uHi2;
          rhoC3Shift = effKRhoC3Lo1 * uLo1 + effKRhoC3Lo2 * uLo2 + effKRhoC3Hi1 * uHi1 + effKRhoC3Hi2 * uHi2;
          curAC3Dom += effKRhoDomLo * wLo + effKRhoDomHi * wHi;
          curAC3Gain += effKRhoGainLo * wLo + effKRhoGainHi * wHi;
          if (curAC3Gain < 0.0 && effAC3Gain >= 0.0) curAC3Gain = 0.0;
          curKQ1Beta += effKRhoBetaLo * wLo + effKRhoBetaHi * wHi;
          rhoQ1RhoShift = effKRhoQ1RhoLo * wLo + effKRhoQ1RhoHi * wHi;
          rhoQ1Q2Shift = effKRhoQ1Q2Lo * wLo + effKRhoQ1Q2Hi * wHi;
          rhoQ1C4Shift = effKRhoQ1C4Lo * wLo + effKRhoQ1C4Hi * wHi;
        }
        if (kQ1Pub !== 0 || kQ2Pub !== 0 || kC3Pub !== 0 || qQ1Pub !== 0 || kC3PubGain !== 0) {
          const dp = (pubTarget - maxRho) * 0.25; uPub = (inRecDyn && actRecUPubOne) ? 1.0 : (dp < 0 ? 0 : dp > 1 ? 1 : dp);
        }
        if (gQ1Rec !== 0 || gQ2Rec !== 0 || gC3Rec !== 0) {
          const dr = (lp - maxRho) * 0.1; uRec = dr < 0 ? 0 : dr > 1 ? 1 : dr;
        }
        if (aQ1RemC4 !== 0 || aQ2RemC4 !== 0 || aC3RemC4 !== 0) {
          const rc = co5 - rho; remC4 = rc <= 0 ? 0 : rc > T1P_CFG.remC4Cap ? T1P_CFG.remC4Cap : rc;
        }
        if (aQ1RemQ2 !== 0) {
          const rq = co1 - rho; remQ2 = rq <= 0 ? 0 : rq > T1P_CFG.remQ2Cap ? T1P_CFG.remQ2Cap : rq;
        }
        if ((aQ1RemC3 !== 0 || aQ2RemC3 !== 0) && m2 > 0) {
          const r3 = co4 - rho; remC3 = r3 <= 0 ? 0 : r3 > T1P_CFG.remC3Cap ? T1P_CFG.remC3Cap : r3;
        }
        if (preC4CoastDist > 0 && m3 > 0 && co5 < pubTarget - 0.1) {
          const d5 = co5 - rho; if (d5 > 0 && d5 < preC4CoastDist) preC4Hold = true;
        }
        if (curAC3Dom !== 0 && m3 > 0) {
          const dg = t2b - t2a; c3DomShift = dg > 0 ? curAC3Dom * (dg > 3.0 ? 3.0 : dg) : 0;
        }
        if ((kQ1C3Dom !== 0 || kQ2C3Dom !== 0) && m3 > 0) {
          const sg = t2b - t2a; const cg = sg < -2.5 ? -2.5 : sg > 2.5 ? 2.5 : sg;
          q1C3DomShift = kQ1C3Dom * cg; q2C3DomShift = kQ2C3Dom * cg;
        }
        if ((curAC3Gain !== 0 || aQ1RemC3 !== 0 || aQ2RemC3 !== 0 || kC3PubGain !== 0) && m2 > 0) {
          dTerm2C3 = t1pAdd(t2a + 1.0, t2b) - term2;
          if (curAC3Gain !== 0 && m3 > 0) {
            let sG = curAC3Gain * (0.10 - dTerm2C3);
            if (sG < -1.2) sG = -1.2; else if (sG > 2.0) sG = 2.0;
            c3GainShift = sG;
          }
          if (kC3PubGain !== 0 && m3 > 0) {
            let sPG = kC3PubGain * (1.0 - uPub) * (0.12 - dTerm2C3);
            if (sPG < -1.5) sPG = -1.5; else if (sPG > 2.0) sPG = 2.0;
            c3GainShift += sPG;
          }
        }
        if ((useVarRhoDrop && varRhoDropGain !== 0) || curKQ1Beta !== 0 || kQ2Beta !== 0 || kC3Beta !== 0) {
          const w4 = 10 ** Math.max(-30, t2b - term2);
          const dBeta = 0.2 * (1 - w4) + 0.3 * w4 - 0.28;
          if (useVarRhoDrop && varRhoDropGain !== 0) betaShift = varRhoDropGain * dBeta;
          q1BetaShift = curKQ1Beta * dBeta; q2BetaShift = kQ2Beta * dBeta; c3BetaShift = kC3Beta * dBeta;
        }
      }
      let bought = false;
      let boughtC12 = false;
      if (m3 > 0) {
        while (rho > co5 && (rC4RhoBase === 0 || co5 + rC4RhoBase < rho)) {
          if (boughtVars !== null && maxRho + boughtVarsDelta > lp) {
            boughtVars.push({ variable: "c4", level: lv5 + 1, cost: co5, timeStamp: t, symbol: "rho" });
          }
          rho = t1pSub(rho, co5); lv5++; va5 = lv5; co5 = T1P_CB[5] + lv5 * T1P_CI[5]; bought = true;
        }
      }
      if (m2 > 0 && lv4 < capC3 && !(preC4Hold && preC4StopC3)) {
        let baseC3 = rC3RhoBase + rhoC3Shift;
        if (hasRhoScale) {
          if (baseC3 < -0.10) baseC3 = -0.10;
          else if (baseC3 > 2.35) baseC3 = 2.35;
        }
        const thrC3 = baseC3 + kC3Pub * uPub + gC3Rec * uRec + aC3RemC4 * remC4 + c3DomShift + c3GainShift + betaShift + c3BetaShift;
        while (lv4 < capC3 && rho > co4 && co4 + thrC3 < rho) {
          if (useC3C4 && !(co4 + rC3C4Base < co5)) break;
          if (boughtVars !== null && maxRho + boughtVarsDelta > lp) {
            boughtVars.push({ variable: "c3", level: lv4 + 1, cost: co4, timeStamp: t, symbol: "rho" });
          }
          rho = t1pSub(rho, co4); lv4++; va4 = lv4; co4 = T1P_CB[4] + lv4 * T1P_CI[4];
          if (trackLast) lastC3 = lv4;
          bought = true;
        }
      }
      if (termRatio < 1e9) {
        while (rho > co3 && co3 + termRatio + rC2Off <= rho) {
          if (boughtVars !== null && maxRho + boughtVarsDelta > lp) {
            boughtVars.push({ variable: "c2", level: lv3 + 1, cost: co3, timeStamp: t, symbol: "rho" });
          }
          rho = t1pSub(rho, co3); lv3++; va3 = T1P_L10_2 * lv3; co3 = T1P_CB[3] + lv3 * T1P_CI[3]; bought = true; boughtC12 = true;
        }
        while (rho > co2 && co2 + termRatio + rC1Off <= rho) {
          if (boughtVars !== null && maxRho + boughtVarsDelta > lp) {
            boughtVars.push({ variable: "c1", level: lv2 + 1, cost: co2, timeStamp: t, symbol: "rho" });
          }
          rho = t1pSub(rho, co2); lv2++; va2 = lv2 < T1P_LUT_SIZE ? T1P_LUT_1[lv2] : t1pVarVal(2, lv2);
          co2 = T1P_CB[2] + lv2 * T1P_CI[2]; bought = true; boughtC12 = true;
        }
      }
      if (lv1 < capQ2 && !(preC4Hold && preC4StopQ2)) {
        const thrQ2 = rQ2RhoBase + kQ2Pub * uPub + gQ2Rec * uRec + aQ2RemC4 * remC4 + aQ2RemC3 * remC3 * dTerm2C3 + betaShift + q2BetaShift + q2C3DomShift;
        while (lv1 < capQ2 && rho > co1 && co1 + thrQ2 < rho) {
          if (useQ2C4 && !(co1 + rQ2C4Base < co5)) break;
          if (useQ2C3 && m2 > 0 && !(co1 + rQ2C3Base < co4)) break;
          if (boughtVars !== null && maxRho + boughtVarsDelta > lp) {
            boughtVars.push({ variable: "q2", level: lv1 + 1, cost: co1, timeStamp: t, symbol: "rho" });
          }
          rho = t1pSub(rho, co1); lv1++; va1 = T1P_L10_2 * lv1; co1 = T1P_CB[1] + lv1 * T1P_CI[1];
          if (trackLast) lastQ2 = lv1;
          bought = true;
        }
      }
      if (lv0 < capQ1 && !(preC4Hold && preC4StopQ1)) {
        const q1PubMod = kQ1Pub * uPub + qQ1Pub * uPub * uPub + gQ1Rec * uRec + aQ1RemC3 * remC3 * dTerm2C3 + betaShift + q1BetaShift + q1C3DomShift + rhoQ1RhoShift;
        const c4c = m3 > 0 ? co5 : 1000;
        while (lv0 < capQ1 && rho > co0) {
          const modR = lv0 % 10;
          const msh = T1P_MOD10[modR];
          const okRho = forceSolar
            ? (co0 + T1P_L10_5 <= rho)
            : useLegacyQ1
              ? (co0 + (T1P_L10_5 + dQ1Rho + e72Q1Off + q1PubMod + aQ1RemC4 * remC4 + aQ1RemQ2 * remQ2) <= rho)
              : (co0 + (rQ1RhoBase - sM10Q1Rho * msh + q1PubMod + aQ1RemC4 * remC4 + aQ1RemQ2 * remQ2) <= rho);
          if (!okRho) break;
          const okQ2 = forceSolar
            ? (co0 + T1P_L10_6P[modR] <= co1)
            : useLegacyQ1
              ? (co0 + (T1P_L10_6P[modR] + dQ1Q2 + rhoQ1Q2Shift) <= co1)
              : (co0 + (rQ1Q2Base + rhoQ1Q2Shift - sM10Q1Q2 * msh) <= co1);
          const okC4 = forceSolar
            ? (co0 + T1P_L10_15P[modR] < c4c)
            : useLegacyQ1
              ? (co0 + (T1P_L10_15P[modR] + dQ1C4 + rhoQ1C4Shift) < c4c)
              : (co0 + (rQ1C4Base + rhoQ1C4Shift - sM10Q1C4 * msh) < c4c);
          if (!okQ2 || !okC4) break;
          if (useQ1C3 && m2 > 0 && !(co0 + rQ1C3Base < co4)) break;
          if (boughtVars !== null && maxRho + boughtVarsDelta > lp) {
            boughtVars.push({ variable: "q1", level: lv0 + 1, cost: co0, timeStamp: t, symbol: "rho" });
          }
          rho = t1pSub(rho, co0); lv0++; va0 = lv0 < T1P_LUT_SIZE ? T1P_LUT_0[lv0] : t1pVarVal(0, lv0);
          co0 = T1P_CB[0] + (lv0 <= 1 ? 0 : (lv0 - 1) * T1P_CI[0]);
          if (trackLast) lastQ1 = lv0;
          bought = true;
        }
      }
      if (bought) {
        if (boughtC12) term1Base = va2 * c1Exp + va3;
        termRatio = useC12 ? Math.max(T1P_L10_5, (term2 - term1) * m3) : Infinity;
        refreshStaticFlags();
        if (snapArmed) {
          const cap3 = wantC3 && lv4 > pLv4;
          const cap2 = wantQ2 && lv1 > pLv1;
          const cap1 = wantQ1 && lv0 > pLv0;
          if (cap3 || cap2 || cap1) {
            const preSnap: T1PState = {
              lp, tm, m0, m1: s.m1, m2, m3, c1Exp,
              rho: pRho, maxRho: pMaxRho, dt: pDt, t: pT, ticks: pTicks,
              maxTauH: pMaxTauH, pubT: pPubT, pubRho: pPubRho, termRatio: pTermRatio,
              lv0: pLv0, lv1: pLv1, lv2: pLv2, lv3: pLv3, lv4: pLv4, lv5: pLv5,
              co0: pCo0, co1: pCo1, co2: pCo2, co3: pCo3, co4: pCo4, co5: pCo5,
              va0: pVa0, va1: pVa1, va2: pVa2, va3: pVa3, va4: pVa4, va5: pVa5,
              lastQ1: pLastQ1, lastQ2: pLastQ2, lastC3: pLastC3,
            };
            if (cap3) for (let k = pLv4; k < lv4; k++) if (!snapOpts!.c3Snaps!.has(k)) snapOpts!.c3Snaps!.set(k, preSnap);
            if (cap2) for (let k = pLv1; k < lv1; k++) if (!snapOpts!.q2Snaps!.has(k)) snapOpts!.q2Snaps!.set(k, preSnap);
            if (cap1) for (let k = pLv0; k < lv0; k++) if (!snapOpts!.q1Snaps!.has(k)) snapOpts!.q1Snaps!.set(k, preSnap);
          }
        }
      }
    }
    if (pubCollector !== null) pubCollector.collectData({ maxRho, t, pubUnlockRho: 10 });
    if (maxRho >= stopAtRho) break;
  }
  s.rho = rho; s.maxRho = maxRho; s.dt = dt; s.t = t; s.ticks = ticks;
  s.maxTauH = maxTauH; s.pubT = pubT; s.pubRho = pubRho; s.termRatio = termRatio;
  s.lv0 = lv0; s.lv1 = lv1; s.lv2 = lv2; s.lv3 = lv3; s.lv4 = lv4; s.lv5 = lv5;
  s.co0 = co0; s.co1 = co1; s.co2 = co2; s.co3 = co3; s.co4 = co4; s.co5 = co5;
  s.va0 = va0; s.va1 = va1; s.va2 = va2; s.va3 = va3; s.va4 = va4; s.va5 = va5;
  s.lastQ1 = lastQ1; s.lastQ2 = lastQ2; s.lastC3 = lastC3;
  return s;
}
function simulateT1Pacov(data: theoryData<theory>): simResult<theory> {
  const lp = converter.convertTo(data.input, "rho", data.sigma);
  const rhoCap = converter.convertTo(data.cap ?? { valueType: "tau", value: Infinity }, "rho", data.sigma);
  const r9 = getR9multiplier(data.sigma);
  const tm = lp < 10 ? r9 : Math.max(0, lp * 0.164 - l10(3) + r9);
  const dt0 = data.settings.dt;
  const ddt = data.settings.ddt;
  const p = t1pEvalSpline(lp);
  const pubTarget = t1pPubTarget(lp, p);
  const ddtS0 = Math.max(ddt, T1P_CFG.ddtS0);

  const isCoreSolar = !T1P_CFG.useRawRhoScale && T1P_CFG.legacyQ1Mod && T1P_CFG.legacyC3Step && T1P_CFG.aC3Gain === 0 && T1P_CFG.kC3PubGain === 0 &&
    T1P_CFG.aQ1RemC3 === 0 && T1P_CFG.aQ2RemC3 === 0 &&
    T1P_CFG.kQ1Beta === 0 && T1P_CFG.kQ2Beta === 0 && T1P_CFG.kC3Beta === 0 &&
    T1P_CFG.kQ1C3Dom === 0 && T1P_CFG.kQ2C3Dom === 0 &&
    T1P_CFG.e72C3Cos === 0 && T1P_CFG.e72C3Sin === 0 && T1P_CFG.e72Q1Cos === 0 && T1P_CFG.e72Q1Sin === 0 && T1P_CFG.e8C3Cos === 0 && T1P_CFG.e8C3Sin === 0 &&
    T1P_CFG.e72Wp0Cos === 0 && T1P_CFG.e72Wp0Sin === 0 && T1P_CFG.e72Wp1Cos === 0 && T1P_CFG.e72Wp1Sin === 0 && T1P_CFG.e72Wp2Cos === 0 && T1P_CFG.e72Wp2Sin === 0 &&
    T1P_CFG.aQ1RemC4 === 0 && T1P_CFG.aQ2RemC4 === 0 && T1P_CFG.aC3RemC4 === 0 && T1P_CFG.aQ1RemQ2 === 0 &&
    T1P_CFG.kQ1Pub === 0 && T1P_CFG.kQ2Pub === 0 && T1P_CFG.kC3Pub === 0 && T1P_CFG.qQ1Pub === 0 &&
    T1P_CFG.gQ1Rec === 0 && T1P_CFG.gQ2Rec === 0 && T1P_CFG.gC3Rec === 0 && T1P_CFG.preC4CoastDist <= 0 &&
    !(T1P_CFG.useVarRhoDrop && T1P_CFG.varRhoDropGain !== 0) &&
    Math.abs(T1P_CFG.kMis - 0.5) < 1e-12 && Math.abs(T1P_CFG.misDeadband - T1P_L10_2) < 1e-12 &&
    T1P_CFG.c4DistTh0 === 7.5 && T1P_CFG.c4DistTh1 === 4.5 && T1P_CFG.c4DistTh2 === 2.25 &&
    T1P_P0[7] <= -4 && T1P_P0[9] <= -4 && T1P_P0[10] === 0 && T1P_P0[11] <= -4 && T1P_P0[12] <= -4 && T1P_P0[13] === 0 &&
    Math.abs(T1P_P0[6] - Math.log10(1.11)) < 1e-12 && Math.abs(T1P_P0[0] - T1P_L10_5) < 1e-12 &&
    Math.abs(T1P_P0[14] - 1.0) < 1e-12 && Math.abs(T1P_P0[15]) < 1e-12 && Math.abs(T1P_P0[16] - 350.0) < 1e-12 &&
    Math.abs(T1P_P0[17] - (2 + Math.log10(1.5))) < 1e-12 && Math.abs(T1P_P0[18] - (4 + Math.log10(5.5))) < 1e-12 && Math.abs(T1P_P0[19] - (6 + Math.log10(5.5))) < 1e-12 &&
    T1P_P1.every((x) => x === 0) && T1P_QHI.every((x) => x === 0) &&
    T1P_QLO.every((x, i) => i === 8 || x === 0);
  const finalists: { idx: number; act: T1pacov1Act; bin?: number }[] = [];
  if (T1P_CFG.anchorSolar) finalists.push({ idx: -1, act: { forceSolar: true } });
  let e72Bin = -1;
  const useContSheets = T1P_CFG.t2Mode === "cont_sheets" && T1P_T2_SHEETS.length > 0 && T1P_T2_ROUTER_W.length === 49;
  if (useContSheets) {
    const sc = t1pScoreSheets(lp);
    const order = Array.from({ length: sc.length }, (_, k) => k).sort((a, b) => sc[b] - sc[a]);
    const topStat = Math.min(order.length, T1P_CFG.t2TopStat);
    const topDyn = Math.min(order.length, T1P_CFG.t2TopDyn);
    for (let j = 0; j < topStat; j++) {
      const k = order[j];
      finalists.push({ idx: 300 + k, act: t1pEvalSheetAct(k, lp) });
    }
    for (let j = 0; j < topDyn; j++) {
      const k = order[j];
      finalists.push({
        idx: 400 + k,
        act: { ...t1pEvalSheetAct(k, lp), dynCont: 1, recShift: T1P_CFG.t2DynRecShift, switchOff: T1P_CFG.t2DynSwitchOff },
      });
    }
  } else {
    const m0Empty = !T1P_MENU[0] || Object.keys(T1P_MENU[0]).length === 0;
    if (!(T1P_CFG.anchorSolar && m0Empty && isCoreSolar)) finalists.push({ idx: 0, act: T1P_MENU[0] ?? {} });
    if (T1P_CFG.mpcMode === "mf_3stage" && T1P_MENU.length > 1) {
      const scored: { idx: number; act: T1pacov1Act; tauH: number }[] = [];
      for (let m = 1; m < T1P_MENU.length; m++) {
        const bm = t1pRunLoop(t1pMakeState(lp, tm, dt0), p, pubTarget + (T1P_MENU[m].dPub ?? 0), rhoCap, Infinity, Infinity, Infinity, ddtS0, T1P_MENU[m], Infinity, false);
        scored.push({ idx: m, act: T1P_MENU[m], tauH: bm.maxTauH });
      }
      scored.sort((a, b) => b.tauH - a.tauH);
      for (let k = 0; k < Math.min(T1P_CFG.mfTopK, scored.length); k++) finalists.push({ idx: scored[k].idx, act: scored[k].act });
    }
    if ((T1P_CFG.e72MenuMode === "bin9" && T1P_E72_MENU.length === 9) ||
        (T1P_CFG.e72MenuMode === "bin27" && T1P_E72_MENU.length === 27)) {
      const ph = t1pE72Phase(lp);
      e72Bin = T1P_CFG.e72MenuMode === "bin9" ? ph.c4Phase9 : ph.bin27;
      const binArms = T1P_E72_MENU[e72Bin];
      if (Array.isArray(binArms)) {
        for (let j = 0; j < binArms.length; j++) {
          if (binArms[j]) finalists.push({ idx: 100 + j, act: binArms[j], bin: e72Bin });
        }
      }
    }
  }

  const seenKeys = new Set<string>();
  const dedupFinalists: { idx: number; act: T1pacov1Act; bin?: number }[] = [];
  for (const f of finalists) {
    const key = t1pCanonKey(f.act);
    if (!seenKeys.has(key)) { seenKeys.add(key); dedupFinalists.push(f); }
  }
  const runTree = (f: { idx: number; act: T1pacov1Act }, armPub: number, base: T1PState, baseSnaps: T1PSnapOpts) => {
    let bTau = base.maxTauH, bRes = base, bQ1 = Infinity, bQ2 = Infinity, bC3 = Infinity;
    const lq1 = base.lastQ1, lq2 = base.lastQ2, lc3 = base.lastC3;
    const minC3 = Math.max(0, lc3 - T1P_CFG.capWinC3);
    const minQ2Glob = Math.max(1, lq2 - T1P_CFG.capWinQ2);
    const minQ1Glob = Math.max(1, lq1 - T1P_CFG.capWinQ1);
    for (let cc3 = minC3; cc3 <= lc3; cc3++) {
      let lv1Res = base;
      let lv1Snaps = baseSnaps;
      let s3: T1PState | null = null;
      if (cc3 !== lc3) {
        s3 = baseSnaps.c3Snaps!.get(cc3) ?? (base.lv4 > cc3 ? t1pMakeState(lp, tm, dt0) : null);
        if (s3 === null) continue;
        lv1Snaps = t1pMakeSnapOpts(armPub, T1P_CFG.capWinQ1, T1P_CFG.capWinQ2, T1P_CFG.capWinC3, false, true, true);
        lv1Res = t1pRunLoop({ ...s3 }, p, armPub, rhoCap, Infinity, Infinity, cc3, ddt, f.act, Infinity, false, lv1Snaps);
        if (lv1Res.maxTauH > bTau) { bTau = lv1Res.maxTauH; bQ1 = Infinity; bQ2 = Infinity; bC3 = cc3; bRes = lv1Res; }
      }
      for (let cq2 = minQ2Glob; cq2 <= lq2; cq2++) {
        let lv2Res = lv1Res;
        let lv2Snaps = lv1Snaps;
        let s2: T1PState | null = null;
        if (cq2 !== lq2) {
          if (cq2 >= lv1Res.lv1) continue;
          s2 = lv1Snaps.q2Snaps!.get(cq2)
            ?? ((s3 && s3.lv1 > cq2) ? baseSnaps.q2Snaps!.get(cq2) : null)
            ?? ((s3 && s3.lv1 <= cq2) ? s3 : null)
            ?? t1pMakeState(lp, tm, dt0);
          lv2Snaps = t1pMakeSnapOpts(armPub, T1P_CFG.capWinQ1, T1P_CFG.capWinQ2, T1P_CFG.capWinC3, false, false, true);
          lv2Res = t1pRunLoop({ ...s2 }, p, armPub, rhoCap, Infinity, cq2, cc3, ddt, f.act, Infinity, false, lv2Snaps);
          if (lv2Res.maxTauH > bTau) { bTau = lv2Res.maxTauH; bQ1 = Infinity; bQ2 = cq2; bC3 = cc3; bRes = lv2Res; }
        }
        const q1Hi = Math.min(lq1 + T1P_CFG.capUpQ1, lv2Res.lv0 - 1);
        for (let cq1 = minQ1Glob; cq1 <= q1Hi; cq1++) {
          if (cq1 === lq1 && cq2 === lq2 && cc3 === lc3) continue;
          let s1: T1PState | null = lv2Snaps.q1Snaps!.get(cq1) ?? null;
          if (s1 === null && s2 && s2.lv0 > cq1) {
            s1 = lv1Snaps.q1Snaps!.get(cq1) ?? null;
          }
          if (s1 === null && s3 && s3.lv0 > cq1 && (!s2 || s2.lv0 > cq1)) {
            s1 = baseSnaps.q1Snaps!.get(cq1) ?? null;
          }
          if (s1 === null) {
            if (s2 && s2.lv0 <= cq1) s1 = s2;
            else if (s3 && s3.lv0 <= cq1 && (!s2 || s2.lv0 <= cq1)) s1 = s3;
            else s1 = t1pMakeState(lp, tm, dt0);
          }
          const b = t1pRunLoop({ ...s1 }, p, armPub, rhoCap, cq1, cq2, cc3, ddt, f.act, Infinity, false, null);
          if (b.maxTauH > bTau) { bTau = b.maxTauH; bQ1 = cq1; bQ2 = cq2; bC3 = cc3; bRes = b; }
        }
      }
    }
    return { bTau, bRes, bQ1, bQ2, bC3 };
  };

  let winTau = -Infinity;
  let winRes: T1PState | null = null;
  let winIdx = 0, winQ1 = Infinity, winQ2 = Infinity, winC3 = Infinity;
  let winAct: T1pacov1Act = dedupFinalists[0].act;
  let winArmPub = dedupFinalists[0].act.forceSolar ? t1pSolarPubTarget(lp) : (pubTarget + (dedupFinalists[0].act.dPub ?? 0));
  const s1Eps = T1P_CFG.mfStage1Eps;
  const s1TopK = T1P_CFG.mfStage1TopK;
  if (s1Eps > 0 || s1TopK > 0) {
    const baseEntries: { f: { idx: number; act: T1pacov1Act; bin?: number }; armPub: number; base: T1PState; baseSnaps: T1PSnapOpts }[] = [];
    let bestBaseTau = -Infinity;
    for (const f of dedupFinalists) {
      const armPub = f.act.forceSolar ? t1pSolarPubTarget(lp) : (pubTarget + (f.act.dPub ?? 0));
      const baseSnaps = t1pMakeSnapOpts(armPub, T1P_CFG.capWinQ1, T1P_CFG.capWinQ2, T1P_CFG.capWinC3, true, true, true);
      const base = t1pRunLoop(t1pMakeState(lp, tm, dt0), p, armPub, rhoCap, Infinity, Infinity, Infinity, ddt, f.act, Infinity, true, baseSnaps);
      if (base.maxTauH > bestBaseTau) bestBaseTau = base.maxTauH;
      baseEntries.push({ f, armPub, base, baseSnaps });
    }
    const order = baseEntries.map((e, i) => ({ i, tau: e.base.maxTauH })).sort((a, b) => b.tau - a.tau);
    const keep = new Set<number>();
    if (s1TopK > 0) { for (let k = 0; k < Math.min(s1TopK, order.length); k++) keep.add(order[k].i); }
    for (let i = 0; i < baseEntries.length; i++) {
      const e = baseEntries[i];
      const byAnchor = Boolean(e.f.act.forceSolar);
      const byEps = s1Eps > 0 && e.base.maxTauH >= bestBaseTau * (1 - s1Eps);
      if (byAnchor || byEps || keep.has(i)) {
        const r = runTree(e.f, e.armPub, e.base, e.baseSnaps);
        if (r.bTau > winTau + 1e-14) { winTau = r.bTau; winRes = r.bRes; winIdx = e.f.idx; winQ1 = r.bQ1; winQ2 = r.bQ2; winC3 = r.bC3; winAct = e.f.act; winArmPub = e.armPub; }
      } else if (e.base.maxTauH > winTau + 1e-14) {
        winTau = e.base.maxTauH; winRes = e.base; winIdx = e.f.idx; winQ1 = Infinity; winQ2 = Infinity; winC3 = Infinity; winAct = e.f.act; winArmPub = e.armPub;
      }
    }
  } else {
    for (const f of dedupFinalists) {
      const armPub = f.act.forceSolar ? t1pSolarPubTarget(lp) : (pubTarget + (f.act.dPub ?? 0));
      const baseSnaps = t1pMakeSnapOpts(armPub, T1P_CFG.capWinQ1, T1P_CFG.capWinQ2, T1P_CFG.capWinC3, true, true, true);
      const base = t1pRunLoop(t1pMakeState(lp, tm, dt0), p, armPub, rhoCap, Infinity, Infinity, Infinity, ddt, f.act, Infinity, true, baseSnaps);
      const r = runTree(f, armPub, base, baseSnaps);
      if (r.bTau > winTau + 1e-14) { winTau = r.bTau; winRes = r.bRes; winIdx = f.idx; winQ1 = r.bQ1; winQ2 = r.bQ2; winC3 = r.bC3; winAct = f.act; winArmPub = armPub; }
    }
  }
  const boughtVars: varBuy[] = [];
  const res = t1pRunLoop(
    t1pMakeState(lp, tm, dt0), p, winArmPub, rhoCap,
    winQ1, winQ2, winC3, ddt, winAct, Infinity, false, null,
    boughtVars, data.settings.boughtVarsDelta ?? 5, collectorCache.currentCollector,
  );
  while (boughtVars.length && boughtVars[boughtVars.length - 1].timeStamp > res.pubT) {
    boughtVars.pop();
  }
  const startTau = converter.convertTo(data.input, "tau", data.sigma);
  const pubTau = converter.convertTo({ valueType: "rho", value: res.pubRho }, "tau");
  const pubTm = res.pubRho < 10 ? r9 : Math.max(0, res.pubRho * 0.164 - l10(3) + r9);
  let stratExtra = "";
  if (winIdx === -1) stratExtra += " anc";
  else if (winIdx >= 400) stratExtra += ` cd${winIdx - 400}`;
  else if (winIdx >= 300) stratExtra += ` cs${winIdx - 300}`;
  else if (winIdx >= 100) stratExtra += ` p${e72Bin}_${winIdx - 100}`;
  else if (winIdx > 0) stratExtra += ` r${winIdx}`;
  stratExtra += ` q1: ${winQ1 === Infinity ? res.lv0 : winQ1} q2: ${winQ2 === Infinity ? res.lv1 : winQ2} c3: ${winC3 === Infinity ? res.lv4 : winC3}`;
  return {
    theory: "T1",
    sigma: data.sigma,
    lastPubTau: startTau,
    lastPubRho: lp,
    pubPointTau: pubTau,
    pubPointRho: res.pubRho,
    deltaTau: pubTau - startTau,
    pubMulti: 10 ** (pubTm - tm),
    strat: "T1pacov1" + stratExtra,
    tauH: res.maxTauH,
    time: res.pubT,
    boughtVars,
  };
}
// === T1PACOV1_GENERATED_END ===
