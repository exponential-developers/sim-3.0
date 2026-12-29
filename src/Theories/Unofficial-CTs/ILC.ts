import { global } from "../../Sim/main";
import { ptDecodeFormat1 } from "../../Utils/ptDecode";
import Variable from "../../Utils/variable";
import { ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import { l10, toCallables, getLastLevel, getBestResult, getLastLevelCost, add2 } from "../../Utils/helpers";
import { prepareTable } from "../CTs/helpers/prepareTable";
import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";
import { falseFunc } from "../../Utils/functions";
import { node } from "webpack";

let ilcTable: Record<string, string> = {};

type theory = "ILC";

const LAST_COAST_VAR = 5;

const converter: ProgressValueConverterRho = traditionalConverter({
  tauFactor: 2,
  multExponent: 0.39,
  multFactor: -7 * l10(Math.E)
});

const ILC: TheoryInterface<theory> = {
  simulate: ilc,
  converter
};

export default ILC;

async function ilc(data: theoryData<theory>): Promise<simResult<theory>> {
  // const sim = new ilcSim(data);
  if(Object.keys(ilcTable).length === 0) {
    const {default: rawILCTable} = await import("../CTs/helpers/table_ilc_0_01_ilccoast_coded.json");
    ilcTable = prepareTable(await ptDecodeFormat1(rawILCTable), "00");
  }
  if(!data.strat.includes("Coast")) {
    const sim = new ilcSim(data);
    const res = await sim.simulate();
    return res;
  }
  else {
    let data2: theoryData<theory> = JSON.parse(JSON.stringify(data));
    data2.strat = data2.strat.replace("Coast", "").replace("PT", "") as stratType[theory];
    const sim1 = new ilcSim(data2);
    const res1 = await sim1.simulate();
    let vars = ["c1", "c2", "e1", "e2", "e3", "e4"];
    // In testing - coasting up to last 4 levels of e1 seems to work, but lands on a worse pub cycle.
    let caps = [6, 1, 5, 1, 1, 1];
    let sim2 = new ilcSim(data);
    for(let i = 0; i <= LAST_COAST_VAR; i++) {
      let lastVal = getLastLevel(vars[i], res1.boughtVars);
      if(lastVal !== 0) {
        let lastCost =  getLastLevelCost(vars[i], res1.boughtVars);
        sim2.variables[i].setOriginalCap(lastVal);
        if(lastCost < converter.convertTo(data2.input, "rho") - 2) {
          sim2.variables[i].configureCap(0);
        }
        else {
          sim2.variables[i].configureCap(caps[i]);
        }
      }
      else {
        // We are so deep that no purchase receipt exists.
        sim2.variables[i].setOriginalCap(sim1.variables[i].level);
        sim2.variables[i].configureCap(0);
      }
    }
    return await sim2.simulate();
  }
}

class ilcSim extends traditionalTheoryClass<theory> {
  logAttractorPointsConstants = [ // -ln(q), ln(C)
    [0.55958025121547164703, -1.3567399465875839466],
    [0.553346, -1.40365],
    [0.54660087299449209265, -1.4589578628112783156],
    [0.539266, -1.52466],
  ];
  rhodot: number;
  n: number;
  eBundle: { cost: number, sequence: number[], nDiff: number, stop: boolean } = { cost: Infinity, sequence: [], nDiff: 0, stop: false };

  bestRes: simResult | null = null;

  getBuyingConditions(): conditionFunction[] {
    const modStrat = [
      () => this.variables[0].shouldBuy && this.variables[0].cost + (1 + 0.02 * this.milestones[3]) * l10(3 + (this.variables[0].level % 10)) < this.variables[1].cost,
      () => this.variables[1].shouldBuy,
      () => this.variables[2].shouldBuy,
      () => this.variables[3].shouldBuy,
      () => this.variables[4].shouldBuy,
      () => this.variables[5].shouldBuy
    ];
    const modBurstEStrat = [
      () => modStrat[0](),
      modStrat[1],
      falseFunc,
      falseFunc,
      falseFunc,
      falseFunc
    ];

    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      ILC: [
        () => true,
        () => true,
        () => true,
        () => true,
        () => true,
        () => true
      ],
      ILCd: modStrat,
      ILCCoast: [
        () => this.variables[0].shouldBuy,
        () => this.variables[1].shouldBuy,
        () => this.variables[2].shouldBuy,
        () => this.variables[3].shouldBuy,
        () => this.variables[4].shouldBuy,
        () => this.variables[5].shouldBuy
      ],
      ILCPTCoast: [
        () => this.variables[0].shouldBuy,
        () => this.variables[1].shouldBuy,
        () => this.variables[2].shouldBuy,
        () => this.variables[3].shouldBuy,
        () => this.variables[4].shouldBuy,
        () => this.variables[5].shouldBuy
      ],
      ILCdCoast: modStrat,
      ILCdPTCoast: modStrat,
      ILCModBurstE: modBurstEStrat,
      ILCModBurstECoast: modBurstEStrat
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    const conditions: conditionFunction[] = [
      () => true,
      () => true,
      () => true,
      () => true,
      () => this.milestones[0] > 0,
      () => this.milestones[0] > 1
    ];
    return conditions;
  }
  getMilestonePriority(): number[] {
    return [0, 1, 2, 3];
  }
  constructor(data: theoryData<theory>) {
    super(data, converter, {
      pubUnlockRho: 6
    });
    this.rhodot = 0;
    this.milestoneUnlocks = [25, 50, 75, 100, 120, 140, 160, 180, 200, 220];
    this.milestonesMax = [2, 2, 3, 3];
    this.variables = [
      new Variable({ currency: this.rho, name: "c1", cost: new FirstFreeCost(new ExponentialCost(1, 2.37)), valueScaling: new StepwisePowerSumValue() }),
      new Variable({ currency: this.rho, name: "c2", cost: new ExponentialCost(2, 2560), valueScaling: new ExponentialValue() }),
      new Variable({ currency: this.rho, name: "e1", cost: new ExponentialCost(10, 50), valueScaling: new StepwisePowerSumValue(2, 6, 1) }),
      new Variable({ currency: this.rho, name: "e2", cost: new ExponentialCost(25, 150000), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "e3", cost: new ExponentialCost(1e10, 4000000000), valueScaling: new ExponentialValue(3) }),
      new Variable({ currency: this.rho, name: "e4", cost: new ExponentialCost(1e20, 190000000000000), valueScaling: new ExponentialValue(4) })
    ];
    if(data.strat.includes("PT")) {
      let pubSeek = (Math.round(this.lastPubRho * 100) / 100).toFixed(4);
      let table: Record<string, string> = ilcTable
      if(pubSeek in table) {
        let nextRho = parseFloat(table[pubSeek]);
        this.doSimEndConditions = () => false;
        this.pubConditions.push(() => this.maxRho >= nextRho);
      }
    }
    this.updateMilestonesNoMS();
    this.updateRhoDot();
    this.n = 0;
  }
  updateRhoDot() {
    let epsilon = this.variables[2].value + this.variables[3].value;
    if (this.milestones[0] > 0) epsilon += this.variables[4].value;
    if (this.milestones[0] > 1) epsilon += this.variables[5].value;
    this.n = this.calculateN(this.milestones[2], epsilon);

    const nBase = 1.1 + 0.01 * this.milestones[1];
    this.rhodot = this.totMult + this.variables[0].value * (1 + 0.02 * this.milestones[3]) + this.variables[1].value + this.n * l10(nBase);
  }
  updateMilestonesNoMS(): boolean {
    let res = super.updateMilestonesNoMS();
    if(res) {
      this.updateRhoDot();
    }
    return res;
  }

  async simulate(): Promise<simResult<theory>> {
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      this.updateMilestonesNoMS();

      if (this.strat.includes("BurstE") && this.strat.includes("Coast") && !this.eBundle.stop && this.sufficientEBundleCost()) {
        let fork = this.copy();
        fork.eBundle.stop = true;
        fork.eBundle.cost = Infinity;
        fork.eBundle.sequence = [];
        const forkres = await fork.simulate();
        this.bestRes = getBestResult(this.bestRes, forkres);
      }
      this.buyVariables();

      for(let i = 0; i <= LAST_COAST_VAR; i++) {
        if(this.variables[i].shouldFork) await this.doForkVariable(i);
      }
      this.pubTableCollector.collectData(this);
    }
    let stratExtra = '';
    this.trimBoughtVars();
    if(this.strat.includes("Coast")) {
      let vars = ["c1", "c2", "e1", "e2", "e3", "e4"];
      for (let i = 0; i <= LAST_COAST_VAR; i++) {
        stratExtra += this.variables[i].prepareExtraForCap(getLastLevel(vars[i], this.boughtVars));
      }
    }
    this.bestRes = getBestResult(this.createResult(stratExtra), this.bestRes);
    return getBestResult(this.bestRes, this.bestForkRes);
    // return this.createResult();
  }
  calculateN(index: number, epsilon: number): number {
    const constants = this.logAttractorPointsConstants[index];

    return Math.max(Math.ceil((constants[1] + epsilon / Math.LOG10E) / constants[0]), 0);
  }
  tick() {
    this.rho.add(this.rhodot + l10(this.dt));
  }

  sufficientEBundleCost(): boolean {
    return this.eBundle.cost < this.rho.value
        && this.eBundle.cost + l10((1 - (10 + (this.variables[0].level % 10)) / (11 + (this.variables[0].level % 10))) / (1 - 1 / (1.1 + 0.01 * this.milestones[1]))) / (1 + 0.01 * this.milestones[3]) < this.variables[0].cost
        && this.eBundle.cost + l10((1 - 1 / 2) / (1 - 1 / (1.1 + 0.01 * this.milestones[1]))) < this.variables[1].cost;
  }
  buyVariables(): void {
    if (this.strat.includes("BurstE") && !this.eBundle.stop) {
      do {
        if (this.eBundle.cost !== Infinity && this.sufficientEBundleCost()) {
          this.eBundle.sequence.forEach(variableIndex => {
            const variable = this.variables[variableIndex];
            const currency = variable.currency ?? this.rho;
            if (currency.value > variable.cost) {
              this.recordPurchase(variable);
              currency.subtract(variable.cost);
              variable.buy();
              this.onVariablePurchased(variableIndex);
            }
          });
          this.onAnyVariablePurchased();

          this.eBundle.cost = -Infinity;
          this.eBundle.sequence = [];
        } else if (this.eBundle.sequence.length !== 0) {
          break;
        }

        if (this.eBundle.cost === Infinity) {
          this.eBundle.cost = -Infinity;
        }

        const eLevels = this.variables.slice(2).map(variable => variable.level);
        const getERatio = (thisVariableIndex: number, otherVariableIndex: number): number => {
          const baseRatios = [ (6 + (eLevels[0] % 6)) / (7 + (eLevels[0] % 6)), 2, 3, 4 ];

          return l10((1 - 1 / baseRatios[otherVariableIndex - 2]) / (1 - 1 / baseRatios[thisVariableIndex - 2]));
        };
        const getTotalEpsilon = (): number => {
          let result = this.variables[2].valueScaling.recomputeValue(eLevels[0]) + this.variables[3].valueScaling.recomputeValue(eLevels[1]);
          if (this.variableAvailability[4]()) result += this.variables[4].valueScaling.recomputeValue(eLevels[2]);
          if (this.variableAvailability[5]()) result += this.variables[5].valueScaling.recomputeValue(eLevels[3]);
          return result;
        };
        while (this.n >= this.calculateN(this.milestones[2], getTotalEpsilon())) {
          let cheapestIndex = -1;
          for (let i = 2; i <= 5; i++) {
            if (!this.variableAvailability[i]()) continue;
            if (!this.variables[i].shouldBuy) continue;

            if (cheapestIndex === -1) {
              cheapestIndex = i;
            } else if (this.variables[i].data.cost.getCost(eLevels[i - 2]) <= this.variables[cheapestIndex].data.cost.getCost(eLevels[cheapestIndex - 2])) {
              cheapestIndex = i;
            }
          }
          if (cheapestIndex === -1) {
            this.eBundle.stop = true;
            this.eBundle.cost = Infinity;
            this.eBundle.sequence = [];
            break;
          }

          this.eBundle.cost = add2(this.eBundle.cost, this.variables[cheapestIndex].data.cost.getCost(eLevels[cheapestIndex - 2]));
          this.eBundle.sequence.push(cheapestIndex);
          eLevels[cheapestIndex - 2]++;
        }
      } while (this.rho.value >= this.eBundle.cost);
    }

    super.buyVariables();
  }
  onAnyVariablePurchased() {
    this.updateRhoDot();
  }
  onVariablePurchased(id: number) {
    if(
        (id <= LAST_COAST_VAR) &&
        this.strat.includes("Coast") &&
        this.variables[id].shouldBuy &&
        this.variables[id].coastingCapReached()
    ) {
      if(this.variables[id].originalCap === this.variables[id].level) {
        this.variables[id].shouldBuy = false;
      }
      else {
        this.variables[id].shouldFork = true;
      }
    }
  }

  copyFrom(other: this) {
    super.copyFrom(other);
    this.rhodot = other.rhodot;
    this.n = other.n;
    this.eBundle.cost = other.eBundle.cost;
    this.eBundle.sequence = [...other.eBundle.sequence];
    this.eBundle.nDiff = other.eBundle.nDiff;
  }
  copy() {
    let newsim = new ilcSim(super.getDataForCopy());
    newsim.copyFrom(this);
    return newsim;
  }
}
