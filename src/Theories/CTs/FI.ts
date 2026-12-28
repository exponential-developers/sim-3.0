import { global } from "../../Sim/main";
import { ptDecodeFormat1 } from "../../Utils/ptDecode";
import Variable from "../../Utils/variable";
import { ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import {
  add,
  binaryInsertionSearch,
  getBestResult,
  getLastLevel,
  l10,
  subtract,
  toCallables,
  getFactorial
} from "../../Utils/helpers";
import { prepareTable } from "./helpers/prepareTable";

import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";

let activePubTable: Record<string, string> = {}
let passivePubTable: Record<string, string> = {};

type theory = "FI";

const converter: ProgressValueConverterRho = traditionalConverter({
  tauFactor: 0.4,
  multExponent: 0.1625
});

const FI: TheoryInterface<theory> = {
  simulate: fi,
  converter
};

export default FI;

async function fi(data: theoryData<theory>): Promise<simResult<theory>> {
  if(Object.keys(activePubTable).length === 0) {
    const {default: rawActivePubTable } = await import("./helpers/table_fi_0_1_passive_coast_coded.json");
    activePubTable = prepareTable(await ptDecodeFormat1(rawActivePubTable), "000");
  }
  if(Object.keys(passivePubTable).length === 0) {
    const {default: rawPassivePubTable } = await import("./helpers/table_fi_0_1_passive_coast_coded.json");
    passivePubTable = prepareTable(await ptDecodeFormat1(rawPassivePubTable), "000");
  }
  let res = null;
  let ptContinuityRes = null;

  const rho = converter.convertTo(data.input, "rho");

  if (data.strat.includes("PT") && rho < 1499) {
    let pubSeek = (Math.round(rho * 10) / 10).toFixed(4);
    let table: Record<string, string> =
        data.strat.includes("FIMod") ? activePubTable : passivePubTable;
    const nextRho = parseFloat(table[pubSeek]);
    if (nextRho == 1500) {
      ptContinuityRes = await fi({
        ...data,
        strat: data.strat.replace("PT", "") as stratType[theory]
      });
      if ((ptContinuityRes.pubPointRho ?? 0) < 1500) ptContinuityRes = null;
    }
  }

  if(data.strat.includes("Coast")) {
    let data2: theoryData<theory> = JSON.parse(JSON.stringify(data));
    data2.strat = data2.strat.replace("Coast", "").replace("PT", "") as stratType[theory];
    const sim1 = new fiSim(data2);
    const res1 = await sim1.simulate();
    const lastQ1 = getLastLevel("q1", res1.boughtVars);
    let sim = new fiSim(data);
    sim.variables[1].setOriginalCap(lastQ1);
    // Maximum seen in the wild is 4, we test 5 and 6 to be safe.
    sim.variables[1].configureCap(6);
    res = await sim.simulate();
  }
  else {
    const sim = new fiSim(data);
    res = await sim.simulate();
  }
  return getBestResult(res, ptContinuityRes);
}

class fiSim extends traditionalTheoryClass<theory> {
  q: number;
  r: number;
  tval: number;

  maxFx: number;
  maxLambda: number;

  msstate: number;
  msq: number;

  getBuyingConditions(): conditionFunction[] {
    const idleStrat = new Array(6).fill(true);
    const idleCoastStrat = new Array(6).fill(true);
    idleCoastStrat[1] = () => this.variables[1].shouldBuy;
    const activeStrat2 = [
      true, //tdot - 0
      //q1 mod 23
      () => this.variables[1].cost + l10((this.variables[1].level % 23) + 1) < Math.min(this.variables[2].cost, this.variables[3].cost), //q1 - 1
      true, //q2 - 2
      true, //k - 3
      true, //m - 4
      //n mod 11 - 5
      () => this.variables[5].cost + l10((this.variables[5].level % 11) + 1) < Math.min(this.variables[2].cost, this.variables[3].cost, this.variables[4].cost) //n - 5
    ]
    const activeCoastStrat2 = [
      true, //tdot - 0
      //q1 mod 23
      () => this.variables[1].shouldBuy && (this.variables[1].cost + l10((this.variables[1].level % 23) + 1) < Math.min(this.variables[2].cost, this.variables[3].cost)), //q1 - 1
      true, //q2 - 2
      true, //k - 3
      true, //m - 4
      //n mod 11 - 5
      () => this.variables[5].cost + l10((this.variables[5].level % 11) + 1) < Math.min(this.variables[2].cost, this.variables[3].cost, this.variables[4].cost) //n - 5
    ]
    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      FI: idleStrat,
      FICoast: idleCoastStrat,
      FIPTCoast: idleCoastStrat,
      FIMod: activeStrat2,
      FIModCoast: activeCoastStrat2,
      FISingleMS: idleStrat,
      FISingleMSCoast: idleCoastStrat,
      FISingleMSPTCoast: idleCoastStrat,
      FIModSingleMS: activeStrat2,
      FIModSingleMSCoast: activeCoastStrat2,
      FIMS: idleStrat,
      FIMSCoast: idleCoastStrat,
      FIMSPTCoast: idleCoastStrat,
      FIMSMod: activeStrat2,
      FIMSModCoast: activeCoastStrat2,
      FIMSSingleMS: idleStrat,
      FIMSSingleMSCoast: idleCoastStrat,
      FIMSModSingleMS: activeStrat2,
      FIMSModSingleMSCoast: activeCoastStrat2
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    return [
      () => this.variables[0].level < 4,
      () => true,
      () => true,
      () => this.milestones[1] > 0,
      () => this.milestones[3] > 0,
      () => this.milestones[4] > 0,
    ];
  }
  getMilestonePriority(): number[] {
    const rho = Math.max(this.maxRho, this.lastPubRho);
    const total_points = binaryInsertionSearch(this.milestoneUnlocks, rho);

    let available_fx = binaryInsertionSearch([100, 450, 1050], rho);
    const avaliable_lambda = binaryInsertionSearch([350, 750], rho);
    const use_fx_level3 = this.strat.includes("SingleMS") ? this.maxRho >= 1076 : rho >= 1150;
    if (!use_fx_level3) available_fx = Math.min(available_fx, 2);
    this.milestonesMax = [1, 1, 3, 1, 1, available_fx, avaliable_lambda];

    const q1mn_points = total_points - (2 + available_fx + avaliable_lambda);
    const q1m23 = this.variables[1].level % 23;
    const qf = q1m23 < 5 ? 4 : q1m23 < 10 ? 3 : q1m23 < 20 ? 2.5 : 2;
    const qpriority = [0, 1, 5, 6, 2, 3, 4];
    const rhopriority = [0, 1, 5, 6, 3, 4, 2];
    if (this.strat.includes("FIMS") && q1mn_points > 0 && q1mn_points < 5 && this.msstate > 0) {
      if (this.msstate == 1) // start q build
      {
        this.msstate = 2;
        this.msq = this.q;
        return qpriority;
      }
      else if (this.msstate == 2 && this.msq + l10(qf) < this.q) // end q build
      {
        this.msstate = 0;
        return rhopriority;
      }
      else { // continue q build
        return qpriority;
      }
    }
    return rhopriority;
  }
  updateMilestones(): void {
    super.updateMilestones();
    const fx = this.milestones[5];
    const lambda = this.milestones[6];
    if (fx > this.maxFx) {
      if (fx === 1) {
        this.variables[2].data.cost = new ExponentialCost(1e7, 3e3);
        this.variables[2].reset();
        this.q = 0;
      } else if (fx === 2) {
        this.variables[2].data.cost = new ExponentialCost(1e-10, 2.27e3);
        this.variables[2].reset();
        this.q = 0;
      } else if (fx === 3) {
        this.variables[2].data.cost = new ExponentialCost(1e95, 1.08e3);
        this.variables[2].reset();
        this.q = 0;
        this.msq = 0;
      }
      this.maxFx = fx;
    }
    if (lambda > this.maxLambda) {
      if (lambda === 1) {
        this.variables[3].data.cost = new ExponentialCost(1e-5, 37);
        this.variables[3].reset();
      } else if (lambda === 2) {
        this.variables[3].data.cost = new ExponentialCost(1e-10, 95);
        this.variables[3].reset();
      }
      this.maxLambda = lambda;
    }
  }

  norm_int(limit: number): number {
    switch (this.milestones[5]) {
      case 0:
        return this.approxCos(limit);
      case 1:
        return this.approxSin(limit);
      case 2:
        return this.approxL10(limit);
      case 3:
        return this.approxEX(limit);
      default:
        throw "Error in norm_int().";
    }
  }

  approx(k_v: number, base: number): number {
    return -this.norm_int(l10(Math.PI)) - 1 / (Math.E + 1.519) + k_v * l10(base);
  }

  approxEX(limit: number): number {
    return add(
        limit * 6 - getFactorial(6), limit * 5 - getFactorial(5), limit * 4 - getFactorial(4), limit * 3 - getFactorial(3),
        limit * 2 - getFactorial(2), limit
    );
  }

  approxSin(limit: number): number {
    let positives = add(limit * 2 - getFactorial(2), limit * 6 - getFactorial(6));
    let negatives = limit * 4 - getFactorial(4);
    return subtract(positives, negatives);
  }

  approxCos(limit: number): number {
    let positives = add(limit, limit * 5 - getFactorial(5));
    let negatives = limit * 3 - getFactorial(3);
    return subtract(positives, negatives);
  }

  approxL10(limit: number): number {
    let positives = add(limit * 2 - l10(2), limit * 4 - l10(12), limit * 6 - l10(30));
    let negatives = add(limit * 3 - l10(6), limit * 5 - l10(20));
    return subtract(positives, negatives) - l10(Math.log(10));
  }

  constructor(data: theoryData<theory>) {
    super(data, converter, {
      pubUnlockRho: 8
    });
    this.q = 0;
    this.r = 0;
    this.tval = 0;
    this.milestoneUnlocks = [10, 20, 30, 70, 210, 300, 425, 530, 700, 800, 950, 1150];
    this.variables = [
      new Variable({ currency: this.rho, name: "tdot", cost: new ExponentialCost(1e25, 1e50), valueScaling: new ExponentialValue(10) }),
      new Variable({ currency: this.rho, name: "q1",   cost: new FirstFreeCost(new ExponentialCost(5, 14.6)), valueScaling: new StepwisePowerSumValue(50, 23) }),
      new Variable({ currency: this.rho, name: "q2",   cost: new ExponentialCost(1e7, 5e3), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "K",    cost: new ExponentialCost(1e2, 10), valueScaling: new ExponentialValue(10) }),
      new Variable({ currency: this.rho, name: "m",    cost: new ExponentialCost(1e4, 4.44), valueScaling: new ExponentialValue(1.5) }),
      new Variable({ currency: this.rho, name: "n",    cost: new ExponentialCost(1e69, 11), valueScaling: new StepwisePowerSumValue(3, 11) }),
    ];
    this.variables[5].buy();

    this.maxFx = 0;
    this.maxLambda = 0;
    this.msstate = 0;
    this.msq = 0;

    if(this.strat.includes("PT")) {
      if (this.lastPubRho < 1499)
      {
        let pubSeek = (Math.round(this.lastPubRho * 10) / 10).toFixed(4);
        let table: Record<string, string> =
            this.strat.includes("FIMod") ? activePubTable : passivePubTable;
        let nextRho = parseFloat(table[pubSeek]);
        this.doSimEndConditions = () => false;
        this.pubConditions.push(() => this.maxRho >= nextRho);
      }
    }

    this.updateMilestones();
  }
  async simulate(): Promise<simResult<theory>> {
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      this.updateMilestones();
      this.buyVariables();
      if(this.variables[1].shouldFork) await this.doForkVariable(1);
      this.pubTableCollector.collectData(this);
    }
    this.trimBoughtVars();
    let stratExtra = "";
    if (this.strat.includes("Coast")) {
      stratExtra += this.variables[1].prepareExtraForCap(getLastLevel("q1", this.boughtVars));
    }
    return getBestResult(this.createResult(stratExtra), this.bestForkRes);
  }
  tick() {
    let vq1 = this.variables[1].value * (1 + 0.01 * this.milestones[2]);
    let vden = this.approx(this.variables[3].value, 2 + this.milestones[6]);

    this.tval += ((this.variables[0].value + 1) / 5) * this.dt;
    this.q = add(this.q, vq1 + this.variables[2].value + l10(this.dt));
    this.r = add(this.r, vden + l10(this.dt));

    const integral = (this.milestones[0]
      ? this.norm_int(this.q - (this.milestones[5] < 3 ? l10(Math.PI) : 0))
      : this.q - l10(Math.PI))
      * (1 / Math.PI);
    const vm = this.milestones[3] ? this.variables[4].value : 0;
    const vn = this.milestones[4] ? this.variables[5].value : 0;

    let rhodot = l10(this.tval) + integral + this.r + vm + vn;

    this.rho.add(this.totMult + rhodot + l10(this.dt));
  }
  onVariablePurchased(id: number): void {
    if (id == 2 && this.msstate == 0) this.msstate = 1;
    if(
        id === 1 &&
        this.strat.includes("Coast") &&
        this.variables[id].shouldBuy &&
        this.variables[id].coastingCapReached()
    ) {
      this.variables[id].shouldFork = true;
    }
  }
  copyFrom(other: this) {
    super.copyFrom(other);
    this.q = other.q;
    this.r = other.r;
    this.tval = other.tval;
    this.maxFx = other.maxFx;
    this.maxLambda = other.maxLambda;
    this.msstate = other.msstate;
    this.msq = other.msq;
  }
  copy() {
    let sim = new fiSim(this.getDataForCopy());
    sim.copyFrom(this);
    return sim;
  }
}
