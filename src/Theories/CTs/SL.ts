import { global } from "../../Sim/main";
import Variable from "../../Utils/variable";
import { ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import { add, l10, subtract, l2, toCallables, getBestResult, getLastLevel } from "../../Utils/helpers";
import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";

type theory = "SL";

const converter: ProgressValueConverterRho = traditionalConverter({
  tauFactor: 0.4,
  multExponent: 0.375
});

const SL: TheoryInterface<theory> = {
  simulate: sl,
  converter
};

export default SL;

async function sl(data: theoryData<theory>): Promise<simResult<theory>> {
  let res;
  if(!data.strat.includes("Coast")) {
    const sim = new slSim(data);
    res = await sim.simulate();
  }
  else {
    let data2: theoryData<theory> = JSON.parse(JSON.stringify(data));
    if(data2.strat == "SLCoast") {
      data2.strat = "SLStopA";
    }
    else if(data.strat == "SLModCoast") {
      data2.strat = "SLStopAd";
    }
    const sim1 = new slSim(data2);
    const res1 = await sim1.simulate();
    const lastA1 = getLastLevel("a1", res1.boughtVars);
    const lastA2 = getLastLevel("a2", res1.boughtVars);
    const lastB1 = getLastLevel("b1", res1.boughtVars);
    const lastB2 = getLastLevel("b2", res1.boughtVars);
    const sim2 = new slSim(data);

    sim2.variables[0].setOriginalCap(lastA1);
    sim2.variables[1].setOriginalCap(lastA2);
    sim2.variables[2].setOriginalCap(lastB1);
    sim2.variables[3].setOriginalCap(lastB2);

    const rho = converter.convertTo(data.input, "rho");

    if(data.strat == "SLCoast") {
      // These are based on sim results:
      if (rho <= 10) {
        sim2.variables[0].configureCap(5);
      } else if (rho <= 110) {
        sim2.variables[0].configureCap(4);
      } else if (rho <= 200) {
        sim2.variables[0].configureCap(3);
      } else {
        sim2.variables[0].configureCap(2);
      }

      sim2.variables[1].configureCap(1);

      if (rho <= 50) {
        sim2.variables[2].configureCap(3);
      } else if (rho <= 100) {
        sim2.variables[2].configureCap(2);
      } else {
        sim2.variables[2].configureCap(1);
      }

      if (rho <= 150 || rho >= 1400) {
        sim2.variables[3].configureCap(1);
      } else {
        sim2.variables[3].configureCap(0);
      }
    }
    else if(data.strat == "SLModCoast") {
      if (rho <= 110) {
        sim2.variables[0].configureCap(4);
      } else if (rho <= 220) {
        sim2.variables[0].configureCap(3);
      } else {
        sim2.variables[0].configureCap(2);
      }
      sim2.variables[1].configureCap(1);

      if (rho <= 50) {
        sim2.variables[2].configureCap(3);
      } else if (rho <= 120) {
        sim2.variables[2].configureCap(2);
      } else {
        sim2.variables[2].configureCap(1);
      }

      if (rho <= 120 || rho >= 1450) {
        sim2.variables[3].configureCap(1);
      } else {
        sim2.variables[3].configureCap(0);
      }
    }
    res = await sim2.simulate();
  }
  return res;
}

class slSim extends traditionalTheoryClass<theory> {
  rho2: number;
  rho3: number;
  inverseE_Gamma: number;

  getBuyingConditions(): conditionFunction[] {
    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      SL: [true, true, true, true],
      SLStopA: [
        () => this.curMult < 4.5,
        () => this.curMult < 4.5,
        () => this.curMult < 6,
        () => this.curMult < 6
      ],
      SLCoast: [
        () => this.variables[0].shouldBuy,
        () => this.variables[1].shouldBuy,
        () => this.variables[2].shouldBuy,
        () => this.variables[3].shouldBuy
      ],
      SLStopAd: [
        () => this.curMult < 4.5 && this.variables[0].cost + l10(2 * (this.variables[0].level % 3) + 1) < this.variables[1].cost,
        () => this.curMult < 4.5,
        () => this.curMult < 6 && this.variables[2].cost + l10(1 + this.variables[2].level % 4) < this.variables[3].cost,
        () => this.curMult < 6,
      ],
      SLModCoast: [
        () => this.variables[0].shouldBuy && this.variables[0].cost + l10(2 * (this.variables[0].level % 3) + 1) < this.variables[1].cost,
        () => this.variables[1].shouldBuy,
        () => this.variables[2].shouldBuy && this.variables[2].cost + l10(1 + this.variables[2].level % 4) < this.variables[3].cost,
        () => this.variables[3].shouldBuy,
      ],
      SLMSMC: [
        () => this.curMult < 4,
        () => this.curMult < 4,
        () => this.curMult < 7.5,
        () => this.curMult < 7.5
      ],
      SLMSModMC: [
        () => this.curMult < 4 && this.variables[0].cost + l10(2 * (this.variables[0].level % 3) + 1) < this.variables[1].cost,
        () => this.curMult < 4,
        () => this.curMult < 7.5 && this.variables[2].cost + l10(1 + this.variables[2].level % 4) < this.variables[3].cost,
        () => this.curMult < 7.5,
      ],
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    const conditions: conditionFunction[] = [() => true, () => true, () => true, () => true];
    return conditions;
  }
  getMilestonePriority(): number[] {
    const maxVal = Math.max(this.lastPubRho, this.maxRho);
    if ((this.strat.includes("MS")) && maxVal >= 25 && maxVal <= 300) {
      //when to swap to a3exp (increasing rho2dot) before b1b2
      let emg_Before_b1b2 = 5;
      //when to swap to rho2 exp before b1b2
      let r2exp_Before_b1b2 = 4;
      if (maxVal < 50) {
        emg_Before_b1b2 = 5;
        r2exp_Before_b1b2 = 4;
      } else if (maxVal < 75) {
        emg_Before_b1b2 = 7;
        r2exp_Before_b1b2 = 6;
      } else if (maxVal < 100) {
        emg_Before_b1b2 = 12;
        r2exp_Before_b1b2 = 10;
      } else if (maxVal < 150) {
        emg_Before_b1b2 = 20;
        r2exp_Before_b1b2 = 15;
      } else if (maxVal < 175) {
        emg_Before_b1b2 = 8;
        r2exp_Before_b1b2 = 6;
      } else if (maxVal < 200) {
        emg_Before_b1b2 = 1.5;
        r2exp_Before_b1b2 = 1;
      } else if (maxVal < 275) {
        emg_Before_b1b2 = 3;
        r2exp_Before_b1b2 = 3;
      } else if (maxVal < 300) {
        emg_Before_b1b2 = 2;
        r2exp_Before_b1b2 = 2;
      }
      const minCost = Math.min(this.variables[2].cost, this.variables[3].cost);
      if (this.rho.value + l10(emg_Before_b1b2) < minCost) {
        //b12 exp
        return [3, 2, 0, 1];
      } else if (this.curMult > 4.5 || this.rho.value + l10(r2exp_Before_b1b2) > minCost) {
        //rho2 exp
        return [0, 1, 3, 2];
      } else if (this.rho.value + l10(emg_Before_b1b2) > minCost && this.rho.value + l10(r2exp_Before_b1b2) < minCost) {
        //a3 boost
        return [1, 0, 3, 2];
      }
    }
    return [3, 2, 0, 1];
  }
  updateInverseE_Gamma(x: number) {
    const y = l10(l10(2) / Math.LOG10E + x / Math.LOG10E + l10(Math.PI) / Math.LOG10E) - (l10(2) + x);
    this.inverseE_Gamma = 0 - Math.LOG10E - add(subtract(y, y + y - l10(2)), y + y + y + l10(6));
  };
  constructor(data: theoryData<theory>) {
    super(data, converter, {
      pubUnlockRho: 10
    });
    this.rho2 = 0;
    this.rho3 = 0;
    this.milestoneUnlockSteps = 25;
    this.milestonesMax = [3, 5, 2, 2];
    this.variables = [
      new Variable({ currency: this.rho, name: "a1", cost: new FirstFreeCost(new ExponentialCost(1, 0.369 * l2(10), true)), valueScaling: new StepwisePowerSumValue(3.5, 3)}),
      new Variable({ currency: this.rho, name: "a2", cost: new ExponentialCost(175, 10), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "b1", cost: new ExponentialCost(500, 0.649 * l2(10), true), valueScaling: new StepwisePowerSumValue(6.5, 4) }),
      new Variable({ currency: this.rho, name: "b2", cost: new ExponentialCost(1000, 0.926 * l2(10), true), valueScaling: new ExponentialValue(2) }),
    ];
    this.inverseE_Gamma = 0;
    this.simEndConditions.push(() => this.curMult > 15);
    this.updateMilestones();
  }
  async simulate(): Promise<simResult<theory>> {
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      if (this.lastPubRho < 300) this.updateMilestones();
      this.buyVariables();
      for(let varIndex = 0; varIndex < this.variables.length; varIndex++) {
        if(this.variables[varIndex].shouldFork) await this.doForkVariable(varIndex);
      }
      this.pubTableCollector.collectData(this);
    }
    this.trimBoughtVars();
    let extra = '';
    if(this.strat.includes("Coast")) {
      extra += this.variables[0].prepareExtraForCap(getLastLevel("a1", this.boughtVars))
      extra += this.variables[1].prepareExtraForCap(getLastLevel("a2", this.boughtVars))
      extra += this.variables[2].prepareExtraForCap(getLastLevel("b1", this.boughtVars))
      extra += this.variables[3].prepareExtraForCap(getLastLevel("b2", this.boughtVars))
    }
    return getBestResult(this.createResult(extra), this.bestForkRes);
  }
  tick() {
    const rho3dot = this.variables[2].value * (1 + 0.02 * this.milestones[2]) + this.variables[3].value * (1 + 0.02 * this.milestones[3]);
    this.rho3 = add(this.rho3, rho3dot + l10(this.dt));
    this.updateInverseE_Gamma(Math.max(1, this.rho3));

    const rho2dot =
      Math.LOG10E *
      (this.variables[0].value / Math.LOG10E +
        this.variables[1].value / Math.LOG10E -
        Math.log(2 - 0.008 * this.milestones[1]) * (Math.max(1, this.rho3) / Math.LOG10E));

    this.rho2 = add(this.rho2, Math.max(0, rho2dot) + l10(this.dt));

    const rhodot = this.rho2 * (1 + this.milestones[0] * 0.02) * 0.5 + this.inverseE_Gamma;
    this.rho.add(rhodot + this.totMult + l10(this.dt));
  }
  copyFrom(other: this) {
    super.copyFrom(other);
    this.rho2 = other.rho2;
    this.rho3 = other.rho3;
    this.inverseE_Gamma = other.inverseE_Gamma;
  }
  copy() {
    let sim = new slSim(this.getDataForCopy());
    sim.copyFrom(this);
    return sim;
  }
  onVariablePurchased(id: number) {
    if(
        this.strat.includes("Coast") &&
        this.variables[id].shouldBuy &&
        this.variables[id].coastingCapReached()
    ) {
      if(this.strat == "SLCoast") {
        if(this.variables[id].level < this.variables[id].originalCap + (id === 0 ? 4 : 2)) {
          this.variables[id].shouldFork = true;
        }
        else {
          this.variables[id].stopBuying();
        }
      }
      else {
        if(this.variables[id].level < this.variables[id].originalCap + (id === 0 ? 3 : 2)) {
          this.variables[id].shouldFork = true;
        }
        else {
          this.variables[id].stopBuying();
        }
      }
    }
  }
}
