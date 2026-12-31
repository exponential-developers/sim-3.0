import { global } from "../../Sim/main";
import { ptDecodeFormat2 } from "../../Utils/ptDecode";
import Variable from "../../Utils/variable";
import { LinearValue, ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import { add, l10, subtract, getBestResult, getLastLevel, toCallables } from "../../Utils/helpers";
import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";
import { trueFunc } from "../../Utils/functions";

type theory = "CSR2";
type pubTable = Record<string, number>;

let pubtable: pubTable = {}

const converter: ProgressValueConverterRho = traditionalConverter({
  tauFactor: 0.4,
  multExponent: 0.55075,
  multFactor: -l10(200)
});

const CSR2: TheoryInterface<theory> = {
  simulate: csr2,
  converter
};

export default CSR2;

async function csr2(data: theoryData<theory>): Promise<simResult<theory>> {
  if(Object.keys(pubtable).length === 0) {
    const { default: raw_pubtable } = await import("./helpers/CSR2pubtable_coded.json");
    pubtable = await ptDecodeFormat2(raw_pubtable);
  }
  if (data.strat === "CSR2DoubleCoast" || data.strat === "CSR2DoubleCoastPT") {
    const activeCoastData: theoryData<theory> = { ...data, strat: "CSR2XLPT" };
    const activeCoastSim = new csr2Sim(activeCoastData);
    const activeCoastRes = await activeCoastSim.simulate(activeCoastData);
    const activeLastLevels = [
      getLastLevel(`q1`, activeCoastRes.boughtVars),
      getLastLevel(`q2`, activeCoastRes.boughtVars),
      getLastLevel(`c1`, activeCoastRes.boughtVars),
      getLastLevel(`n`, activeCoastRes.boughtVars),
      getLastLevel(`c2`, activeCoastRes.boughtVars),
    ];
    if (activeLastLevels[3] === 0) activeLastLevels[3] = activeCoastSim.variables[3].level;

    const semiIdleCoastData: theoryData<theory> = { ...data, strat: "CSR2PT" };
    const semiIdleCoastSim = new csr2Sim(semiIdleCoastData);
    const semiIdleCoastRes = await semiIdleCoastSim.simulate(semiIdleCoastData);
    const semiIdleLastLevels = [
      getLastLevel(`q1`, semiIdleCoastRes.boughtVars),
      getLastLevel(`q2`, semiIdleCoastRes.boughtVars),
      getLastLevel(`c1`, semiIdleCoastRes.boughtVars),
      getLastLevel(`n`, semiIdleCoastRes.boughtVars),
      getLastLevel(`c2`, semiIdleCoastRes.boughtVars),
    ];
    if (semiIdleLastLevels[3] === 0) semiIdleLastLevels[3] = semiIdleCoastSim.variables[3].level;

    const sim = new csr2Sim(data);
    sim.haxabCoast = [ ...semiIdleLastLevels, ...activeLastLevels ];
    const res = await sim.simulate(data);
    return res;
  }
  const sim = new csr2Sim(data);
  const res = await sim.simulate(data);
  return res;
}

const lowboundsActive = [0.65, 0.15, 0.85, 0, 0];
const highboundsActive = [1.45, 0.5, 1.8, 1.2, 1.2];

const lowboundsPassive = [1, 0.15, 1.35, 0, 0];
const highboundsPassive = [3.85, 0.5, 3.8, 1.2, 1.2];

class csr2Sim extends traditionalTheoryClass<theory> {
  recursionValue: number[];
  bestCoast: number[];
  q: number;
  updateError_flag: boolean;
  error: number;

  forcedPubRho: number;
  coasting: boolean[];
  bestRes: simResult | null;
  doContinuityFork: boolean;
  lowbounds: number[];
  highbounds: number[];

  haxabCoast: number[] = [];

  getBuyingConditions(): conditionFunction[] {
    const idlestrat = [true, true, true, true, true];
    const activeStrat = [
        () =>
          this.variables[0].cost + l10(7 + (this.variables[0].level % 10)) <
          Math.min(this.variables[1].cost, this.variables[3].cost, this.variables[4].cost),
        true,
        () =>
          this.variables[2].cost + l10(15 + (this.variables[2].level % 10)) <
          Math.min(this.variables[1].cost, this.variables[3].cost, this.variables[4].cost),
        true,
        true,
      ];
    const activeXLstrat = [
        () =>
          this.variables[0].cost + l10(7 + (this.variables[0].level % 10)) <
          Math.min(this.variables[1].cost, this.variables[3].cost, this.variables[4].cost),
        () => this.variables[1].cost + l10(1.8) < this.variables[4].cost,
        () =>
          this.variables[2].cost + l10(15 + (this.variables[2].level % 10)) <
          Math.min(this.variables[1].cost, this.variables[3].cost, this.variables[4].cost),
        () => this.variables[3].cost + l10(1.3) < this.variables[4].cost,
        true,
      ];
    
    const doubleCoastFunc = (varIndex: number): boolean => {
      if (this.variables[0].level >= this.haxabCoast[0] && this.variables[1].level >= this.haxabCoast[1] && this.variables[2].level >= this.haxabCoast[2] && this.variables[3].level >= this.haxabCoast[3] && this.variables[4].level >= this.haxabCoast[4]) {
        return this.variables[varIndex].level < this.haxabCoast[varIndex + 5];
      } else {
        return this.variables[varIndex].level < this.haxabCoast[varIndex];
      }
    };
    const doubleCoastStrat = [
      () => doubleCoastFunc(0),
      () => doubleCoastFunc(1),
      () => doubleCoastFunc(2),
      () => doubleCoastFunc(3),
      () => doubleCoastFunc(4),
    ];

    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      CSR2: idlestrat,
      CSR2PT: idlestrat,
      CSR2d: activeStrat,
      CSR2dPT: activeStrat,
      CSR2XL: activeXLstrat,
      CSR2XLPT: activeXLstrat,
      CSR2DoubleCoast: doubleCoastStrat,
      CSR2DoubleCoastPT: doubleCoastStrat,
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    const conditions: conditionFunction[] = [
      () => true,
      () => true,
      () => true,
      () => true,
      () => this.milestones[1] > 0
    ];
    return conditions;
  }
  getMilestonePriority(): number[] {
    const c2priority = [1, 2, 0];
    const q1priority = [0, 1, 2];

    if (this.lastPubRho < 500 && this.strat === "CSR2XL") {
      let msCond = 0;
      if (this.lastPubRho > 45) msCond = 4;
      if (this.lastPubRho > 80) msCond = 8;
      if (this.lastPubRho > 115) msCond = 20;
      if (this.lastPubRho > 220) msCond = 40;
      if (
        (
          (
            this.rho.value + l10(msCond * 0.5) > this.variables[3].cost
            || (this.rho.value + l10(msCond) > this.variables[4].cost && this.milestones[1] > 0)
            || (this.curMult > 1 && this.rho.value + l10(2) > this.variables[1].cost)
          )
          && this.rho.value < Math.min(this.variables[3].cost, this.variables[4].cost)
        )
        || this.t > this.recursionValue[0]
      ) {
        return q1priority;
      } else return c2priority;
    }

    return c2priority;
  }
  updateError(n: number) {
    const root8 = Math.sqrt(8)
    const root8p3 = root8 + 3;
    this.error = (n%2 == 0 ? subtract(n*l10(root8p3), 0) : add(n*l10(root8p3), 0)) - l10(root8);
  }
  searchCoast(rhodot: number) {
    if (this.curMult > 0.7) {
      let i = getCoastLen(this.lastPubRho);
      const maxMulti = ((this.totMult + l10(4) + l10(200)) / 2.203) * 10;
      const s = () => {
        const endRho = add(
          this.rho.value,
          rhodot +
            this.variables[0].value * (this.maxRho >= 10 ? (this.maxRho >= 45 ? (this.maxRho >= 80 ? 1.15 : 1.1) : 1.05) : 1) +
            l10(i * 1.5)
        );
        const endTauH = (Math.min(maxMulti, endRho) - this.lastPubRho) / ((this.t + i) / 3600);
        if (this.bestCoast[0] < endTauH) {
          this.bestCoast[0] = endTauH;
          this.bestCoast[1] = this.t;
        }
      };
      if (this.lastPubRho < 500) {
        s();
        i = i * 0.8;
        s();
        i = i / 0.8 ** 2;
        s();
      } else {
        rhodot = this.totMult + this.variables[0].value * (1 + 0.05 * this.milestones[0]) + this.variables[1].value + this.q;
        const qdot = this.totMult + this.variables[2].value + this.variables[4].value * 1.15 + this.error;
        const avgQ = add(this.q + l10(2), qdot + l10(i * 1.5)) - l10(2);
        const endRho = add(this.rho.value, rhodot - this.q + avgQ + l10(i * 1.5));
        const endTauH = (endRho - this.lastPubRho) / ((this.t + i) / 3600);
        if (this.bestCoast[0] < endTauH && endRho < maxMulti) {
          this.bestCoast[0] = endTauH;
          this.bestCoast[1] = this.t;
        }
      }
    }
  }
  constructor(data: theoryData<theory>) {
    super(data, converter, {
      pubUnlockRho: 10
    });
    this.q = 0;
    this.updateError_flag = true;
    this.error = 0;
    this.milestoneUnlocks = [10, 45, 80, 115, 220, 500];
    this.milestonesMax = [3, 1, 2];
    this.variables = [
      new Variable({ currency: this.rho, name: "q1", cost: new FirstFreeCost(new ExponentialCost(10, 5)), valueScaling: new StepwisePowerSumValue() }),
      new Variable({ currency: this.rho, name: "q2", cost: new ExponentialCost(15, 128), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c1", cost: new ExponentialCost(1e6, 16), valueScaling: new StepwisePowerSumValue(2, 10, 1) }),
      new Variable({ currency: this.rho, name: "n",  cost: new ExponentialCost(50, 2 ** (Math.log2(256) * 3.346)), valueScaling: new LinearValue(1, 1)}),
      new Variable({ currency: this.rho, name: "c2", cost: new ExponentialCost(1e3, 10 ** 5.65), valueScaling: new ExponentialValue(2) }),
    ];

    this.recursionValue = <number[]>data.recursionValue ?? [Infinity, 0];
    this.bestCoast = [0, 0];

    this.forcedPubRho = Infinity;
    this.coasting = new Array(this.variables.length).fill(false);
    this.bestRes = null;
    this.doContinuityFork = true;
    if(this.strat.includes("XL")) {
        this.lowbounds = lowboundsActive;
        this.highbounds = highboundsActive;
    }
    else {
        this.lowbounds = lowboundsPassive;
        this.highbounds = highboundsPassive;
    }
    if (this.strat.includes("PT") && this.lastPubRho >= 500 && this.lastPubRho < 1499.5) {
      let newpubtable: pubTable = pubtable;
      let pubseek = Math.round(this.lastPubRho * 16);
      this.forcedPubRho = newpubtable[pubseek.toString()] / 16;
      if (this.forcedPubRho === undefined) this.forcedPubRho = Infinity;
    }

    this.doSimEndConditions = () => this.forcedPubRho == Infinity;
    this.updateMilestones();
  }
  copyFrom(other: this) {
    super.copyFrom(other);

    this.milestones = [...other.milestones];
    this.recursionValue = [...other.recursionValue];
    this.bestCoast = [...other.bestCoast];
    this.curMult = other.curMult;
    this.q = other.q;
    this.updateError_flag = other.updateError_flag;
    this.error = other.error;

    this.forcedPubRho = other.forcedPubRho;
    this.coasting = [...other.coasting];
    this.haxabCoast = other.haxabCoast;
  }
  copy(): csr2Sim {
    let newsim = new csr2Sim(super.getDataForCopy());
    newsim.copyFrom(this);
    return newsim;
  }
  async simulate(data: theoryData<theory>): Promise<simResult<theory>> {
    if (this.forcedPubRho != Infinity) {
      this.pubConditions.push(() => this.maxRho >= this.forcedPubRho);
    }
    if (this.lastPubRho >= 10 && (data.recursionValue === null || data.recursionValue === undefined) && this.strat === "CSR2XL") {
      data.recursionValue = [Infinity, 0];
      const sim = new csr2Sim(data);
      await sim.simulate(data);
      this.recursionValue = [sim.bestCoast[1], 1];
    }
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      if (
        (this.recursionValue !== null && this.recursionValue !== undefined && this.t < this.recursionValue[0])
        || this.curMult < 0.7
        || this.recursionValue[1] === 0
      ) await this.buyVariablesFork();
      if (this.lastPubRho < 500) this.updateMilestones();
      if (this.forcedPubRho == 1500 && this.maxRho >= 1497 && this.doContinuityFork) {
        this.doContinuityFork = false;
        const fork = this.copy();
        fork.forcedPubRho = Infinity;
        const res = await fork.simulate(this.getDataForCopy());
        if ((res.pubPointRho ?? 0) > 1500) {
          this.bestRes = getBestResult(this.bestRes, res);
        }
      }
      this.pubTableCollector.collectData(this);
    }
    if (this.recursionValue[1] === 1 || this.strat !== "CSR2XL")
      this.trimBoughtVars();

    let stratExtra = " ";
    if (this.strat === "CSR2XL") {
      let lastBuy = 0;
      for (let i = 0; i < this.variables.length; i++) {
        const costIncs = [5, 128, 16, 2 ** (Math.log2(256) * 3.346), 10 ** 5.65];
        lastBuy = Math.max(lastBuy, this.variables[i].cost - l10(costIncs[i]));
      }
      stratExtra += (10 ** (this.getTotMultFromRho(Math.min(lastBuy, this.pubRho)) - this.totMult)).toFixed(2);
    }
    if (this.strat.includes("PT")) {
      stratExtra += `q1: ${getLastLevel("q1", this.boughtVars)} q2: ${getLastLevel("q2", this.boughtVars)} c1: ${getLastLevel("c1", this.boughtVars)}`;
    }
    const result = this.createResult(stratExtra);
    return getBestResult(result, this.bestRes);
  }
  tick() {
    const vq1 = this.variables[0].value * (1 + 0.05 * this.milestones[0]);
    const vc2 = this.milestones[1] > 0 ? this.variables[4].value * (1 + 0.5 * this.milestones[2]) : 0;

    if (this.updateError_flag) {
      const c2level = this.milestones[1] > 0 ? this.variables[4].level : 0;
      const vn = this.variables[3].value + c2level;
      this.updateError(vn);
      this.updateError_flag = false;
    }

    if (this.lastPubRho < 500) this.searchCoast(this.totMult + this.variables[1].value + this.q);

    const qdot = this.variables[2].value + vc2 + this.error;
    this.q = add(this.q, this.totMult + l10(this.dt) + qdot);
    const rhodot = this.totMult + vq1 + this.variables[1].value + this.q;
    this.rho.add(rhodot + l10(this.dt));
  }
  extraBuyingCondition(id: number): boolean {
    return !this.coasting[id];
  }
  async confirmPurchase(id: number): Promise<boolean> {
    if (this.forcedPubRho !== Infinity) {
      if (this.forcedPubRho - this.variables[id].cost <= this.lowbounds[id]) {
        this.coasting[id] = true;
        return false;
      }
      if (this.forcedPubRho - this.variables[id].cost < this.highbounds[id]) {
        let fork = this.copy();
        fork.coasting[id] = true;
        const forkres = await fork.simulate(super.getDataForCopy());
        this.bestRes = getBestResult(this.bestRes, forkres);
      }
    }
    return true;
  }
  onVariablePurchased(id: number): void {
    if (id > 2) this.updateError_flag = true;
  }
  onAnyVariablePurchased(): void {
    if (this.strat === "CSR2XL") this.searchCoast(this.totMult + this.variables[1].value + this.q);
  }
}

function getCoastLen(r: number) {
  if (r < 45) return r ** 2.1 / 10;
  if (r < 80) return r ** 2.22 / 40;
  if (r < 220) return r ** 2.7 / 3.3e4 + 40;
  if (r < 500) return r ** 2.8 / 9.2e4 + 40;
  return 1.5 ** (r ** 0.8475 / 20) * 5;
}
