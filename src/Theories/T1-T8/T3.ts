import { global } from "../../Sim/main";
import Currency from "../../Utils/currency";
import Variable from "../../Utils/variable";
import { ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import { add, l10, getR9multiplier, toCallables, getLastLevel, getBestResult } from "../../Utils/helpers";
import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";

type theory = "T3";

const AVG_STEP_GAIN = Math.log10(2) / 10;
const MOD10_SHIFT: readonly number[] = Array.from({ length: 10 }, (_, r) =>
  Math.log10(Math.log10((11 + r) / (10 + r)) / AVG_STEP_GAIN)
);

interface T3HyperRhoParams {
  gapB1: number;
  gapC31: number;
  dB1C31: number;
  cmP1: number;
  dC12P1: number;
  dB2P1: number;
  dB2P2: number;
  cmB2Free: number;
  dC22P1: number;
  dC22P2: number;
  dC32P2: number;
  cmC32Stop: number;
  dB3P1: number;
  cmB3Free: number;
  dC33P1: number;
  cmC33Stop: number;
  cmC22Stop: number;
  cmC23Stop: number;
  cmB2Stop: number;
  cmB3Stop: number;
  cmC12Stop: number;
  sMod10B2: number;
  sMod10B3: number;
}

function evalT3HyperRhoParams(lastPubRho: number): T3HyperRhoParams {
  const v = (lastPubRho - 700.0) / 300.0;
  const hLo = Math.max(-v - 1.0 / 3.0, 0.0);
  const hHi = Math.max(v - 1.0 / 3.0, 0.0);
  const minGap = Math.max(0.0, Math.min(1.0, (lastPubRho - 500.0) / 100.0));
  return {
    gapB1: Math.max(minGap, Math.max(-0.50, Math.min(25.00, 0.19895 + 1.04768 * v + 0.35515 * hLo + 1.04779 * hHi))),
    gapC31: Math.max(minGap, Math.max(-0.50, Math.min(35.00, 0.45332 + 2.22353 * v + 1.10111 * hLo - 0.17598 * hHi))),
    dB1C31: Math.max(0.15, Math.min(2.20, 0.88004 + 0.04277 * v - 0.15179 * hLo + 0.08478 * hHi)),
    cmP1: Math.max(0.65, Math.min(2.35, 1.16710 + 0.13582 * v + 0.16871 * hLo - 0.15940 * hHi)),
    dC12P1: Math.max(0.40, Math.min(5.00, 2.59843 + 0.12903 * v - 1.20000 * hLo - 0.00260 * hHi)),
    dB2P1: Math.max(0.15, Math.min(1.80, 0.80052 - 0.04672 * v - 0.04784 * hLo + 0.00369 * hHi)),
    dB2P2: Math.max(0.15, Math.min(1.80, 0.82191 + 0.01133 * v + 0.11014 * hLo + 0.03651 * hHi)),
    cmB2Free: 2.55921,
    dC22P1: Math.max(-0.25, Math.min(1.60, 0.30752 + 0.11053 * v - 0.28307 * hLo + 0.10721 * hHi)),
    dC22P2: 0.82063,
    dC32P2: Math.max(0.10, Math.min(2.40, 0.94947 - 0.13539 * v + 0.36181 * hLo + 0.38135 * hHi)),
    cmC32Stop: Math.max(1.20, Math.min(5.00, 2.93597 - 0.06253 * v - 0.27520 * hLo - 0.42397 * hHi)),
    dB3P1: 0.77584,
    cmB3Free: 2.53740,
    dC33P1: Math.max(0.00, Math.min(2.40, 0.70971 - 0.37524 * v - 0.25390 * hLo - 0.29208 * hHi)),
    cmC33Stop: Math.max(0.45, Math.min(2.80, 1.03231 + 0.01253 * v + 0.15721 * hLo + 0.05532 * hHi)),
    cmC22Stop: Math.max(1.45, Math.min(5.00, 2.34428 + 0.03031 * v + 0.06834 * hLo - 0.26871 * hHi)),
    cmC23Stop: Math.max(1.85, Math.min(5.00, 2.94895 + 0.08342 * v + 0.57431 * hLo - 0.30096 * hHi)),
    cmB2Stop: Math.max(2.05, Math.min(5.00, 3.69805 - 0.02933 * v - 0.18558 * hLo - 0.23045 * hHi)),
    cmB3Stop: Math.max(1.85, Math.min(5.00, 2.61475 - 0.05152 * v - 0.02826 * hLo + 0.07732 * hHi)),
    cmC12Stop: 4.52373,
    sMod10B2: Math.max(0.00, Math.min(1.40, 0.57198 - 0.12426 * v - 0.04728 * hLo + 0.21167 * hHi)),
    sMod10B3: Math.max(0.00, Math.min(1.40, 0.68463 - 0.05609 * v + 0.06510 * hLo + 0.17106 * hHi)),
  };
}

const converter: ProgressValueConverterRho = traditionalConverter({
  r9Affected: true,
  multExponent: 0.147,
  multFactor: l10(3)
})

const T3: TheoryInterface<theory> = {
  simulate: t3,
  converter
}

export default T3;

async function t3(data: theoryData<theory>): Promise<simResult<theory>> {
  let res;
  if(!data.strat.includes("Coast")) {
    const sim = new t3Sim(data);
    res = await sim.simulate();
  }
  else {
    let data2: theoryData<theory> = JSON.parse(JSON.stringify(data));
    data2.strat = data2.strat.replace("Coast", "") as stratType[theory];
    const sim1 = new t3Sim(data2);
    const res1 = await sim1.simulate();
    const lastB2 = getLastLevel("b2", res1.boughtVars);
    const lastB3 = getLastLevel("b3", res1.boughtVars);
    let sim2 = new t3Sim(data);
    sim2.variables[1].setOriginalCap(lastB2);
    sim2.variables[1].configureCap(9);
    sim2.variables[2].setOriginalCap(lastB3);
    sim2.variables[2].configureCap(9);
    res = await sim2.simulate();
  }
  return res;
}

class t3Sim extends traditionalTheoryClass<theory> {
  rho2: Currency;
  rho3: Currency;
  hyperParams: T3HyperRhoParams;
  mpcCmP1: number;
  mpcDone: boolean;
  mpcChosenCm: number | null;

  getBuyingConditions(): conditionFunction[] {
    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      T3pacov1: [
        () => this.lastPubRho - this.maxRho > this.hyperParams.gapB1 && this.variables[0].cost + this.hyperParams.dB1C31 < this.variables[9].cost,
        () => {
          const p = this.hyperParams;
          const sh = p.sMod10B2 * MOD10_SHIFT[this.variables[1].level % 10];
          const c = this.curMult < this.mpcCmP1
            ? this.variables[1].cost + p.dB2P1 - sh < this.variables[10].cost
            : this.variables[1].cost + p.dB2P2 - sh < this.variables[4].cost;
          return (c || this.curMult >= p.cmB2Free) && this.curMult < p.cmB2Stop;
        },
        () => {
          const p = this.hyperParams;
          const sh = p.sMod10B3 * MOD10_SHIFT[this.variables[2].level % 10];
          const c = this.curMult < p.cmB3Free
            ? this.variables[2].cost + p.dB3P1 - sh < this.variables[8].cost
            : true;
          return c && this.curMult < p.cmB3Stop;
        },
        false,
        () => (this.curMult < this.mpcCmP1 ? this.variables[4].cost + this.hyperParams.dC12P1 < this.variables[10].cost : true) && this.curMult < this.hyperParams.cmC12Stop,
        false,
        false,
        () => (this.curMult < this.mpcCmP1 ? this.variables[7].cost + this.hyperParams.dC22P1 < this.variables[10].cost : this.variables[7].cost + this.hyperParams.dC22P2 < this.variables[4].cost) && this.curMult < this.hyperParams.cmC22Stop,
        () => this.curMult < this.hyperParams.cmC23Stop,
        () => this.lastPubRho - this.maxRho > this.hyperParams.gapC31,
        () => (this.curMult < this.mpcCmP1 ? true : this.variables[10].cost + this.hyperParams.dC32P2 < this.variables[4].cost) && this.curMult < this.hyperParams.cmC32Stop,
        () => this.curMult < this.hyperParams.cmC33Stop && this.variables[11].cost + this.hyperParams.dC33P1 < this.variables[8].cost,
      ],
      T3Play2: [
        () => (this.lastPubRho - this.maxRho > 1 ? this.variables[0].cost + l10(8) < this.variables[9].cost : false),
        () => (this.curMult < 1.2 ? this.variables[1].cost + l10(5) < this.variables[10].cost : this.variables[1].cost + l10(8) < this.variables[4].cost) || this.curMult > 2.4,
        () => (this.curMult < 2.4 ? this.variables[2].cost + l10(8) < this.variables[8].cost : true),
        false,
        () => (this.curMult < 1.2 ? this.variables[4].cost + 2 < this.variables[10].cost : true),
        false,
        false,
        () => (this.curMult < 1.2 ? this.variables[7].cost + l10(1 / (2 / 5)) < this.variables[10].cost : this.variables[7].cost + l10(8) < this.variables[4].cost),
        true,
        () => this.lastPubRho - this.maxRho > 1,
        () => (this.curMult < 1.2 ? true : this.curMult < 2.4 ? this.variables[10].cost + l10(8) < this.variables[4].cost : false),
        () => (this.curMult < 1.2 ? this.variables[11].cost + l10(10) < this.variables[8].cost : false),
      ],
      T3Play: [
        () => (this.curMult < 2 ? this.variables[0].cost + l10(8) < this.variables[9].cost : false),
        () => this.curMult < 2
          ? this.variables[1].cost + l10(4) < Math.min(this.variables[4].cost, this.variables[10].cost)
            && this.variables[1].cost + l10(2) < this.variables[7].cost
          : true,
        () => this.variables[2].cost + l10(8) < this.variables[8].cost && this.variables[2].cost + l10(2) < this.variables[11].cost,
        false,
        true,
        false,
        false,
        () => (this.curMult < 2 ? this.variables[7].cost + l10(2) < Math.min(this.variables[4].cost, this.variables[10].cost) : true),
        true,
        () => this.curMult < 2,
        true,
        () => this.variables[11].cost + l10(4) < this.variables[8].cost,
      ],
      T3SnaxCoast: [
        () => this.curMult < 1,
        () => this.variables[1].shouldBuy,
        () => this.variables[2].shouldBuy,
        false,
        true,
        false,
        false,
        true,
        true,
        () => this.curMult < 1,
        () => this.curMult < 1,
        () => this.curMult < 1,
      ],
      T3Snax: [
        () => this.curMult < 1,
        true,
        true,
        false,
        true,
        false,
        false,
        true,
        true,
        () => this.curMult < 1,
        () => this.curMult < 1,
        () => this.curMult < 1,
      ],
      T3SnaxdC12: [
        () => this.curMult < 1,
        true,
        true,
        false,
        () => (this.curMult < 1 ? this.variables[4].cost + 2 < this.variables[10].cost : true),
        false,
        false,
        true,
        true,
        () => this.curMult < 1,
        () => this.curMult < 1,
        () => this.curMult < 1,
      ],
      T3Snax2: [
        () => (this.curMult < 1 ? this.variables[0].cost + 1 < this.rho.value : false),
        () => this.variables[1].cost + l10(3) < this.rho2.value,
        () => this.variables[2].cost + l10(5) < this.rho3.value,
        false,
        () => (this.curMult < 1 ? this.variables[4].cost + 2 < this.rho.value : true),
        false,
        false,
        () => (this.curMult < 1 ? true : this.variables[7].cost + l10(8) < this.rho2.value),
        true,
        () => this.curMult < 1,
        () => this.curMult < 1,
        () => (this.curMult < 1 ? this.variables[11].cost + 1 < this.rho3.value : false),
      ],
      T3P2C23d: [
        false,
        () => this.variables[1].cost + l10(3) < Math.min(this.variables[4].cost, this.variables[7].cost, this.variables[10].cost),
        () => this.variables[2].cost + l10(9) < this.variables[8].cost,
        false,
        true,
        false,
        false,
        true,
        true,
        false,
        true,
        false,
      ],
      T3P2C23C33d: [
        false,
        () => this.variables[1].cost + l10(3) < Math.min(this.variables[4].cost, this.variables[7].cost, this.variables[10].cost),
        () => this.variables[2].cost + l10(9) < this.variables[8].cost,
        false,
        true,
        false,
        false,
        true,
        true,
        false,
        true,
        true,
      ],
      T3P2C23: [false, true, true, false, true, false, false, true, true, false, true, false],
      T3P2C23C33: [false, true, true, false, true, false, false, true, true, false, true, true],
      T3P2C23C33Coast: [
        false,
        () => this.variables[1].shouldBuy,
        () => this.variables[2].shouldBuy,
        false, true, false, false, true, true, false, true, true
      ],
      T3noC11C13C21C33d: [
        () => this.variables[0].cost + l10(8) < this.variables[9].cost,
        () => this.variables[1].cost + l10(5) < Math.min(this.variables[4].cost, this.variables[7].cost, this.variables[10].cost),
        () => this.variables[2].cost + l10(8) < this.variables[8].cost,
        false,
        true,
        false,
        false,
        true,
        true,
        true,
        true,
        false,
      ],
      T3noC11C13C21C33: [true, true, true, false, true, false, false, true, true, true, true, false],
      T3noC13C33d: [
        () => this.variables[0].cost + l10(10) < Math.min(this.variables[3].cost, this.variables[6].cost, this.variables[9].cost),
        () => this.variables[1].cost + l10(4) < Math.min(this.variables[4].cost, this.variables[7].cost, this.variables[10].cost),
        () => this.variables[2].cost + l10(10) < this.variables[8].cost,
        true,
        true,
        false,
        true,
        true,
        true,
        true,
        true,
        false,
      ],
      T3noC13C33: [true, true, true, true, true, false, true, true, true, true, true, false],
      T3noC11C13C33d: [
        () => this.variables[0].cost + l10(10) < Math.min(this.variables[6].cost, this.variables[9].cost),
        () => this.variables[1].cost + l10(4) < Math.min(this.variables[4].cost, this.variables[7].cost, this.variables[10].cost),
        () => this.variables[2].cost + l10(10) < this.variables[8].cost,
        false,
        true,
        false,
        true,
        true,
        true,
        true,
        true,
        false,
      ],
      T3noC11C13C33: [
        true,
        true,
        true,
        false,
        true,
        false,
        true,
        true,
        true,
        true,
        true,
        false,
      ],
      T3noC13C32C33d: [
        () => this.variables[0].cost + l10(8) < Math.min(this.variables[3].cost, this.variables[6].cost, this.variables[9].cost),
        () => this.variables[1].cost + l10(5) < Math.min(this.variables[4].cost, this.variables[7].cost),
        () => this.variables[2].cost + l10(8) < this.variables[8].cost,
        true,
        true,
        false,
        true,
        true,
        true,
        true,
        false,
        false,
      ],
      T3noC13C32C33: [true, true, true, true, true, false, true, true, true, true, false, false],
      T3C11C12C21d: [
        () => this.variables[0].cost + l10(7) < Math.min(this.variables[3].cost, this.variables[6].cost),
        () => this.variables[1].cost + l10(7) < this.variables[4].cost,
        false,
        true,
        true,
        false,
        true,
        false,
        false,
        false,
        false,
        false,
      ],
      T3C11C12C21: [true, true, false, true, true, false, true, false, false, false, false, false],
      T3: new Array(12).fill(true), //t3
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    const conditions: conditionFunction[] = [
      () => true,
      () => true,
      () => this.milestones[0] > 0,
      () => true,
      () => true,
      () => this.milestones[0] > 0,
      () => true,
      () => true,
      () => this.milestones[0] > 0,
      () => this.milestones[0] > 0,
      () => this.milestones[0] > 0,
      () => this.milestones[0] > 0,
    ];
    return conditions;
  }
  getMilestonePriority(): number[] {
    return [1, 2, 0, 3];
  }
  constructor(data: theoryData<theory>) {
    super(data, converter, {
      pubUnlockRho: 9
    });
    this.hyperParams = evalT3HyperRhoParams(this.lastPubRho);
    this.mpcCmP1 = this.hyperParams.cmP1;
    this.mpcDone = false;
    this.mpcChosenCm = null;
    this.rho.symbol = "rho_1";
    this.rho2 = new Currency("rho_2");
    this.rho3 = new Currency("rho_3");
    this.milestoneUnlockSteps = 25;
    //milestones  [dimensions, b1exp, b2exp, b3exp]
    this.milestonesMax = [1, 2, 2, 2];
    this.variables = [
      new Variable({ name: "b1",  currency: this.rho,  cost: new FirstFreeCost(new ExponentialCost(10, 1.18099)), valueScaling: new StepwisePowerSumValue() }), //b1
      new Variable({ name: "b2",  currency: this.rho2, cost: new ExponentialCost(10, 1.308), valueScaling: new StepwisePowerSumValue() }), //b2
      new Variable({ name: "b3",  currency: this.rho3, cost: new ExponentialCost(3000, 1.675), valueScaling: new StepwisePowerSumValue() }), //b3
      new Variable({ name: "c11", currency: this.rho,  cost: new ExponentialCost(20, 6.3496), valueScaling: new ExponentialValue(2) }), //c11
      new Variable({ name: "c12", currency: this.rho2, cost: new ExponentialCost(10, 2.74), valueScaling: new ExponentialValue(2) }), //c12
      new Variable({ name: "c13", currency: this.rho3, cost: new ExponentialCost(1000, 1.965), valueScaling: new ExponentialValue(2) }), //c13
      new Variable({ name: "c21", currency: this.rho,  cost: new ExponentialCost(500, 18.8343), valueScaling: new ExponentialValue(2) }), //c21
      new Variable({ name: "c22", currency: this.rho2, cost: new ExponentialCost(1e5, 3.65), valueScaling: new ExponentialValue(2) }), //c22
      new Variable({ name: "c23", currency: this.rho3, cost: new ExponentialCost(1e5, 2.27), valueScaling: new ExponentialValue(2) }), //c23
      new Variable({ name: "c31", currency: this.rho,  cost: new ExponentialCost(1e4, 1248.27), valueScaling: new ExponentialValue(2) }), //c31
      new Variable({ name: "c32", currency: this.rho2, cost: new ExponentialCost(1e3, 6.81744), valueScaling: new ExponentialValue(2) }), //c32
      new Variable({ name: "c33", currency: this.rho3, cost: new ExponentialCost(1e5, 2.98), valueScaling: new ExponentialValue(2) }), //c33
    ];

    this.updateMilestones();
  }
  async simulate(): Promise<simResult<theory>> {
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      if (this.strat === "T3pacov1" && !this.mpcDone && this.curMult >= 0.72) {
        this.mpcDone = true;
        const baseCm = this.hyperParams.cmP1;
        const tried = new Set<number>();
        let bestRes: simResult<theory> | null = null;
        let bestCm = baseCm;

        const coarseDeltas = [-0.30, -0.20, -0.10, 0.0, 0.10, 0.20, 0.30, 0.42];
        for (const dm of coarseDeltas) {
          if (!global.simulating) break;
          const candCm = Math.round(Math.max(0.73, Math.min(2.40, baseCm + dm)) * 1e4) / 1e4;
          if (tried.has(candCm)) continue;
          tried.add(candCm);
          const branch = this.copy();
          branch.mpcCmP1 = candCm;
          branch.mpcDone = true;
          branch.mpcChosenCm = candCm;
          const res = await branch.simulate();
          if (bestRes === null || res.tauH > bestRes.tauH) {
            bestRes = res;
            bestCm = candCm;
          }
        }

        const fineDeltas = [-0.05, 0.05];
        for (const dm of fineDeltas) {
          if (!global.simulating) break;
          const candCm = Math.round(Math.max(0.73, Math.min(2.40, bestCm + dm)) * 1e4) / 1e4;
          if (tried.has(candCm)) continue;
          tried.add(candCm);
          const branch = this.copy();
          branch.mpcCmP1 = candCm;
          branch.mpcDone = true;
          branch.mpcChosenCm = candCm;
          const res = await branch.simulate();
          if (bestRes === null || res.tauH > bestRes.tauH) {
            bestRes = res;
            bestCm = candCm;
          }
        }

        if (bestRes !== null) {
          return bestRes;
        }
      }
      if (this.lastPubRho < 175) this.updateMilestones();
      this.buyVariables();
      if(this.variables[1].shouldFork) await this.doForkVariable(1);
      if(this.variables[2].shouldFork) await this.doForkVariable(2);
      this.pubTableCollector.collectData(this);
    }
    this.trimBoughtVars();
    let stratExtra = "";
    if(this.strat.includes("Coast")) {
      stratExtra += this.variables[1].prepareExtraForCap(getLastLevel("b2", this.boughtVars)) +
          this.variables[2].prepareExtraForCap(getLastLevel("b3", this.boughtVars));
    }
    if (this.strat === "T3pacov1" && this.mpcChosenCm !== null) {
      stratExtra += ` (cm=${this.mpcChosenCm.toFixed(2)})`;
    }
    return getBestResult(this.createResult(stratExtra), this.bestForkRes);
  }
  tick() {
    const vb1 = this.variables[0].value * (1 + 0.05 * this.milestones[1]);
    const vb2 = this.variables[1].value * (1 + 0.05 * this.milestones[2]);
    const vb3 = this.variables[2].value * (1 + 0.05 * this.milestones[3]);
    const l10dt = l10(this.dt);

    const rhodot = add(this.variables[3].value + vb1, this.variables[4].value + vb2, this.variables[5].value + vb3);
    this.rho.add(l10dt + this.totMult + rhodot);

    const rho2dot = add(this.variables[6].value + vb1, this.variables[7].value + vb2, this.variables[8].value + vb3);
    this.rho2.add(l10dt + this.totMult + rho2dot);

    const rho3dot = add(this.variables[9].value + vb1, this.variables[10].value + vb2, this.variables[11].value + vb3);
    if (this.milestones[0] > 0) this.rho3.add(l10dt + this.totMult + rho3dot);
  }
  copyFrom(other: this) {
    super.copyFrom(other);
    this.rho2 = other.rho2.copy();
    this.rho3 = other.rho3.copy();
    this.hyperParams = other.hyperParams;
    this.mpcCmP1 = other.mpcCmP1;
    this.mpcDone = other.mpcDone;
    this.mpcChosenCm = other.mpcChosenCm;
    for(let varIndex of [1, 4, 7, 10]) {
      this.variables[varIndex].currency = this.rho2;
    }
    for(let varIndex of [2, 5, 8, 11]) {
      this.variables[varIndex].currency = this.rho3;
    }
  }
  copy() {
    let sim = new t3Sim(this.getDataForCopy());
    sim.copyFrom(this);
    return sim;
  }
  onVariablePurchased(id: number) {
    if(
        [1, 2].includes(id) &&
        this.strat.includes("Coast") &&
        this.variables[id].shouldBuy &&
        this.variables[id].coastingCapReached() &&
        // For this strat, there is no sense to test levels above cap:
        !this.variables[id].aboveOriginalCap()
    ) {
      this.variables[id].shouldFork = true;
    }
  }
}
