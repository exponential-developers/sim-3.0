import { global } from "../../Sim/main";
import Variable from "../../Utils/variable";
import { ExponentialValue, StepwisePowerSumValue } from "../../Utils/value";
import { ExponentialCost, FirstFreeCost } from '../../Utils/cost';
import { add, l10, getR9multiplier, toCallables, getLastLevel, getBestResult, logToExp, defaultResult, sleep } from "../../Utils/helpers";
import { traditionalConverter } from "../../Utils/progressConversion";
import traditionalTheoryClass from "../traditionalTheory";

// c4 and c5 costs between e45-e86 for SingleMS0 and SingleMS2
const singleMSPoints = [
  [
    ...Array.from({length: 104-53+1}, (_, lvl) => l10(1e2) + (l10(2) * (1.15 * Math.log2(5)) * (lvl + 53))),
    ...Array.from({length: 86-44+1}, (_, lvl) => l10(1e2) + (l10(2) * (1.15 * Math.log2(7)) * (lvl + 44)))
  ].toSorted((a,b) => a - b),
  Array.from({length: 104-53+1}, (_, lvl) => l10(1e2) + (l10(2) * (1.15 * Math.log2(5))) * (lvl + 53))
];

type theory = "T8";

const converter: ProgressValueConverterRho = traditionalConverter({
  r9Affected: true,
  multExponent: 0.15
});

const T8: TheoryInterface<theory> = {
  simulate: t8,
  converter
};

export default T8;

async function t8(data: theoryData<theory>): Promise<simResult<theory>> {
  async function getResult (
    data: theoryData<theory>,
    singleMSPoint: number = 0
  ): Promise<simResult<theory>> {
    let res;
    if (!data.strat.includes("Coast")) {
      const sim = new t8Sim(data, singleMSPoint);
      res = await sim.simulate();
    }
    else {
      let data2: theoryData<theory> = JSON.parse(JSON.stringify(data));
      if (data2.strat !== "T8PlayCoast") data2.strat = data2.strat.replace("Coast", "") as stratType[theory];
      const sim1 = new t8Sim(data2, singleMSPoint);
      const res1 = await sim1.simulate();
      const lastC1 = getLastLevel("c1", res1.boughtVars);
      const lastC3 = getLastLevel("c3", res1.boughtVars);
      const lastC5 = getLastLevel("c5", res1.boughtVars);
      const sim2 = new t8Sim(data, singleMSPoint);
      sim2.variables[0].setOriginalCap(lastC1)
      sim2.variables[0].configureCap(13);
      sim2.variables[2].setOriginalCap(lastC3)
      sim2.variables[2].configureCap(4);
      sim2.variables[4].setOriginalCap(lastC5)
      sim2.variables[4].configureCap(1);
      res = await sim2.simulate();
    }
    return res;
  }

  if (data.strat === "T8pacov1") {
    return await simT8Pacov1(data);
  }
  let result: simResult<theory> = defaultResult();
  // T8noC3dSingleMS
  if (data.strat.includes("T8noC3dSingleMS")) {
    const singleMSVariant = Number(data.strat.slice(data.strat.indexOf("SingleMS")+8).slice(0, 1));
    const rho = converter.convertTo(data.input, "rho", data.sigma);
    // Only Swap points within e5 of recovery (except M2 before e57)
    for (const singleMSPoint of singleMSPoints[singleMSVariant/2].filter(
      (num) => {
        return (num > rho - 5)
          && (
            (num <= rho)
            || ((rho <= 57) && (singleMSVariant === 2))
          );
      }
    )) {
      result = getBestResult(result, await getResult(data, singleMSPoint));
      if ((result.pubPointRho ?? 0) < singleMSPoint) break;
    }
  }
  else {
    result = await getResult(data);
  }
  return result;
}

class t8Sim extends traditionalTheoryClass<theory> {
  bounds: number[][][];
  defaultStates: number[][];
  dts: number[];
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  msTimer: number;
  singleMSPoint: number;

  getBuyingConditions(): conditionFunction[] {
    const idleStrat = new Array(5).fill(true);
    const idleCoastStrat = [
      () => this.variables[0].shouldBuy,
      true,
      () => this.variables[2].shouldBuy,
      true,
      () => this.variables[4].shouldBuy,
    ];

    const noC3Strat = [true, true, false, true, true];
    const noC3CoastStrat = [
      () => this.variables[0].shouldBuy,
      true,
      false,
      true,
      () => this.variables[4].shouldBuy,
    ];
    const noC5Strat = [true, true, true, true, false];
    const noC5CoastStrat = [
      () => this.variables[0].shouldBuy,
      true,
      () => this.variables[2].shouldBuy,
      true,
      false,
    ];
    const noC35Strat = [true, true, false, true, false];
    const noC35CoastStrat = [
      () => this.variables[0].shouldBuy,
      true,
      false,
      true,
      false,
    ];
    const snaxStrat = [
      () => this.curMult < 1.6,
      true,
      () => this.curMult < 2.3,
      true,
      () => this.curMult < 2.3
    ];
    const noC3dStrat = [() => this.variables[0].cost + 1 < Math.min(this.variables[1].cost, this.variables[3].cost), true, false, true, true];
    const noC3dCoastStrat = [
      () => this.variables[0].shouldBuy && (this.variables[0].cost + 1 < Math.min(this.variables[1].cost, this.variables[3].cost)),
      true,
      false,
      true,
      () => this.variables[4].shouldBuy
    ];
    const noC5dStrat = [() => this.variables[0].cost + 1 < Math.min(this.variables[1].cost, this.variables[3].cost), true, true, true, false];
    const noC5dCoastStrat = [
      () => this.variables[0].shouldBuy && (this.variables[0].cost + 1 < Math.min(this.variables[1].cost, this.variables[3].cost)),
      true,
      () => this.variables[4].shouldBuy,
      true,
      false
    ];
    const noC35dStrat = [() => this.variables[0].cost + 1 < Math.min(this.variables[1].cost, this.variables[3].cost), true, false, true, false];
    const playCoastStrat = [
      () => this.variables[0].shouldBuy && (this.variables[0].cost + l10(5 + 0.5 * (this.variables[0].level % 10)) < Math.min(this.variables[1].cost, this.variables[3].cost)),
      true,
      () => this.variables[2].shouldBuy && (this.variables[2].cost + l10(2.5) < Math.min(this.variables[1].cost, this.variables[3].cost)),
      true,
      () => this.variables[4].shouldBuy && (this.variables[4].cost + l10(4) < Math.min(this.variables[1].cost, this.variables[3].cost)),
    ];
    const playSolarswapStrat = [
      () => this.variables[0].cost + l10(5 + 0.5 * (this.variables[0].level % 10)) < Math.min(this.variables[1].cost, this.variables[3].cost),
      true,
      () => this.variables[2].cost + l10(2.5) < Math.min(this.variables[1].cost, this.variables[3].cost),
      true,
      () => this.variables[4].cost + l10(2.5) < Math.min(this.variables[1].cost, this.variables[3].cost),
    ];
    const playSolarswapCoastStrat = [
      () => this.variables[0].shouldBuy && (this.variables[0].cost + l10(5 + 0.5 * (this.variables[0].level % 10)) < Math.min(this.variables[1].cost, this.variables[3].cost)),
      true,
      () => this.variables[2].shouldBuy && (this.variables[2].cost + l10(2.5) < Math.min(this.variables[1].cost, this.variables[3].cost)),
      true,
      () => this.variables[4].shouldBuy && (this.variables[4].cost + l10(2.5) < Math.min(this.variables[1].cost, this.variables[3].cost)),
    ];

    const conditions: Record<stratType[theory], (boolean | conditionFunction)[]> = {
      T8: idleStrat,
      T8Coast: idleCoastStrat,
      T8noC3: noC3Strat,
      T8noC3Coast: noC3CoastStrat,
      T8noC5: noC5Strat,
      T8noC5Coast: noC5CoastStrat,
      T8noC35: noC35Strat,
      T8noC35Coast: noC35CoastStrat,
      T8Snax: snaxStrat,
      T8noC3d: noC3dStrat,
      T8noC3dCoast: noC3dCoastStrat,
      T8noC3dSingleMS0: noC3dStrat,
      T8noC3dSingleMS2: noC3dStrat,
      T8noC3dSingleMS0Coast: noC3dCoastStrat,
      T8noC3dSingleMS2Coast: noC3dCoastStrat,
      T8noC5d: noC5dStrat,
      T8noC5dCoast: noC5dCoastStrat,
      T8noC35d: noC35dStrat,
      T8noC35dCoast: noC35dStrat,
      T8PlayCoast: playCoastStrat,
      T8PlaySolarswap: playSolarswapStrat,
      T8PlaySolarswapCoast: playSolarswapCoastStrat,
      T8pacov1: playSolarswapCoastStrat
    };
    return toCallables(conditions[this.strat]);
  }
  getVariableAvailability(): conditionFunction[] {
    const conditions: conditionFunction[] = [() => true, () => true, () => true, () => true, () => true];
    return conditions;
  }
  getMilestonePriority(): number[] {
    const milestoneCount = Math.min(11, Math.floor(Math.max(this.lastPubRho, this.maxRho) / 20));
    switch (this.strat) {
      case "T8noC3":
      case "T8noC3Coast":
      case "T8noC3dCoast":
      case "T8noC3d": return Math.max(this.maxRho, this.lastPubRho) < 50 ? [0] : [3, 0, 2];
      case "T8noC3dSingleMS0Coast":
      case "T8noC3dSingleMS0": return this.maxRho < this.singleMSPoint ? [0, 3, 2] : [3, 0, 2];
      case "T8noC3dSingleMS2Coast":
      case "T8noC3dSingleMS2": return this.maxRho < this.singleMSPoint ? [2, 0, 3] : [3, 0, 2];
      case "T8noC5":
      case "T8noC5Coast":
      case "T8noC5dCoast":
      case "T8noC5d": return [0, 2, 1];
      case "T8noC35":
      case "T8noC35Coast":
      case "T8noC35dCoast":
      case "T8noC35d": return [2, 0];
      case "T8PlayCoast": return milestoneCount < 4 ? [0, 3] : [2, 0, 3, 1];
      case "T8PlaySolarswap":
      case "T8PlaySolarswapCoast": return milestoneCount < 4 ? [0, 3] : [0, 2, 3, 1];
    }

    if (milestoneCount < 3) return [0];
    else if (milestoneCount == 3) return [3];
    else return [2, 0, 3, 1];
  }
  updateMilestones(): void {
    const prevAttractor = this.milestones[0];
    super.updateMilestones();
    if (this.milestones[0] != prevAttractor) {
      this.x = this.defaultStates[this.milestones[0]][0];
      this.y = this.defaultStates[this.milestones[0]][1];
      this.z = this.defaultStates[this.milestones[0]][2];
    }
  }
  dn(ix = this.x, iy = this.y, iz = this.z) {
    if (this.milestones[0] === 0) {
      this.dx = 10 * (iy - ix);
      this.dy = ix * (28 - iz) - iy;
      this.dz = ix * iy - (8 * iz) / 3;
    }
    if (this.milestones[0] === 1) {
      this.dx = 10 * (40 * (iy - ix));
      this.dy = 10 * (-12 * ix - ix * iz + 28 * iy);
      this.dz = 10 * (ix * iy - 3 * iz);
    }
    if (this.milestones[0] === 2) {
      this.dx = 500 * (-iy - iz);
      this.dy = 500 * (ix + 0.1 * iy);
      this.dz = 500 * (0.1 + iz * (ix - 14));
    }
  }
  constructor(
    data: theoryData<theory>,
    singleMSPoint: number = 0
  ) {
    super(data, converter, {
      pubUnlockRho: 8
    });
    //attractor stuff
    this.bounds = [
      [
        [0, -20, 20],
        [0, -27, 27],
        [24.5, 1, 48],
      ],
      [
        [0.5, -23, 24],
        [1, -25, 27],
        [20.5, 1, 40],
      ],
      [
        [1, -20, 22],
        [-1.5, -21, 18],
        [8, 0, 37],
      ],
    ];
    this.defaultStates = [
      [-6, -8, 26],
      [-10.6, -4.4, 28.6],
      [-6, 15, 0],
    ];
    this.dts = [0.02, 0.002, 0.00014];
    this.x = this.defaultStates[0][0];
    this.y = this.defaultStates[0][1];
    this.z = this.defaultStates[0][2];
    this.dx = 0;
    this.dy = 0;
    this.dz = 0;
    this.milestoneUnlockSteps = 20;
    this.milestonesMax = [2, 3, 3, 3];
    //initialize variables
    this.variables = [
      new Variable({ currency: this.rho, name: "c1", cost: new FirstFreeCost(new ExponentialCost(10, 1.5172)), valueScaling: new StepwisePowerSumValue() }),
      new Variable({ currency: this.rho, name: "c2", cost: new ExponentialCost(20, 64), valueScaling: new ExponentialValue(2) }),
      new Variable({ currency: this.rho, name: "c3", cost: new ExponentialCost(1e2, 1.15 * Math.log2(3), true), valueScaling: new ExponentialValue(3) }),
      new Variable({ currency: this.rho, name: "c4", cost: new ExponentialCost(1e2, 1.15 * Math.log2(5), true), valueScaling: new ExponentialValue(5) }),
      new Variable({ currency: this.rho, name: "c5", cost: new ExponentialCost(1e2, 1.15 * Math.log2(7), true), valueScaling: new ExponentialValue(7) }),
    ];
    this.msTimer = 0;
    this.singleMSPoint = singleMSPoint;
    this.updateMilestones();
  }
  async simulate(): Promise<simResult<theory>> {
    while (!this.endSimulation()) {
      if (!global.simulating) break;
      this.tick();
      this.updateSimStatus();
      if (this.lastPubRho < 220) this.updateMilestones();
      this.buyVariables();
      if(this.variables[0].shouldFork) await this.doForkVariable(0)
      if(this.variables[2].shouldFork) await this.doForkVariable(2)
      if(this.variables[4].shouldFork) await this.doForkVariable(4)
      this.pubTableCollector.collectData(this);
    }
    let stratExtra = "";
    if (this.strat.includes("SingleMS")) {
      stratExtra += ` ${logToExp(this.singleMSPoint,2)}`;
    }
    if (this.strat.includes("Coast")) {
      stratExtra += this.variables[0].prepareExtraForCap(getLastLevel("c1", this.boughtVars));
      if (!this.strat.includes("noC3") && !this.strat.includes("noC35")) {
        stratExtra += this.variables[2].prepareExtraForCap(getLastLevel("c3", this.boughtVars));
      }
      if (!this.strat.includes("noC5") && !this.strat.includes("noC35")) {
        stratExtra += this.variables[4].prepareExtraForCap(getLastLevel("c5", this.boughtVars));
      }
    }
    this.trimBoughtVars();
    return getBestResult(this.createResult(stratExtra), this.bestForkRes);
  }
  tick() {
    this.dn();

    const midpointx = this.x + this.dx * 0.5 * this.dts[this.milestones[0]];
    const midpointy = this.y + this.dy * 0.5 * this.dts[this.milestones[0]];
    const midpointz = this.z + this.dz * 0.5 * this.dts[this.milestones[0]];

    this.dn(midpointx, midpointy, midpointz);

    this.x += this.dx * this.dts[this.milestones[0]];
    this.y += this.dy * this.dts[this.milestones[0]];
    this.z += this.dz * this.dts[this.milestones[0]];

    this.dn();

    const xlowerBound = (this.bounds[this.milestones[0]][0][1] - this.bounds[this.milestones[0]][0][0]) * 5 + this.bounds[this.milestones[0]][0][0];
    const xupperBound = (this.bounds[this.milestones[0]][0][2] - this.bounds[this.milestones[0]][0][0]) * 5 + this.bounds[this.milestones[0]][0][0];
    const ylowerBound = (this.bounds[this.milestones[0]][1][1] - this.bounds[this.milestones[0]][1][0]) * 5 + this.bounds[this.milestones[0]][1][0];
    const yupperBound = (this.bounds[this.milestones[0]][1][2] - this.bounds[this.milestones[0]][1][0]) * 5 + this.bounds[this.milestones[0]][1][0];
    const zlowerBound = (this.bounds[this.milestones[0]][2][1] - this.bounds[this.milestones[0]][2][0]) * 5 + this.bounds[this.milestones[0]][2][0];
    const zupperBound = (this.bounds[this.milestones[0]][2][2] - this.bounds[this.milestones[0]][2][0]) * 5 + this.bounds[this.milestones[0]][2][0];

    if (this.x < xlowerBound || this.x > xupperBound || this.y < ylowerBound || this.y > yupperBound || this.z < zlowerBound || this.z > zupperBound) {
      this.x = this.defaultStates[this.milestones[0]][0];
      this.y = this.defaultStates[this.milestones[0]][1];
      this.z = this.defaultStates[this.milestones[0]][2];
    }

    this.dn();

    this.msTimer++;
    if (this.msTimer === 335 && this.strat.includes("Solarswap")) {
      this.x = this.defaultStates[this.milestones[0]][0];
      this.y = this.defaultStates[this.milestones[0]][1];
      this.z = this.defaultStates[this.milestones[0]][2];
      this.msTimer = 0;
    }

    const vc3 = this.variables[2].value * (1 + 0.05 * this.milestones[1]);
    const vc4 = this.variables[3].value * (1 + 0.05 * this.milestones[2]);
    const vc5 = this.variables[4].value * (1 + 0.05 * this.milestones[3]);

    const dx2Term = vc3 + l10(this.dx * this.dx);
    const dy2Term = vc4 + l10(this.dy * this.dy);
    const dz2Term = vc5 + l10(this.dz * this.dz);

    const rhodot = l10(this.dt) + this.totMult + this.variables[0].value + this.variables[1].value + add(dx2Term, dy2Term, dz2Term) / 2 - 2;
    this.rho.add(rhodot);
  }
  copyFrom(other: this) {
    super.copyFrom(other);
    this.bounds = other.bounds;
    this.defaultStates = other.defaultStates;
    this.dts = other.dts;
    this.x = other.x;
    this.y = other.y;
    this.z = other.z;
    this.dx = other.dx;
    this.dy = other.dy;
    this.dz = other.dz;
    this.msTimer = other.msTimer;
    this.singleMSPoint = other.singleMSPoint;
  }
  copy() {
    let copySim = new t8Sim(this.getDataForCopy());
    copySim.copyFrom(this);
    return copySim;
  }
  onVariablePurchased(id: number) {
    if(
        [0, 2, 4].includes(id) &&
        this.strat.includes("Coast") &&
        this.variables[id].shouldBuy &&
        this.variables[id].coastingCapReached()
    ) {
      if(this.variables[id].level == this.variables[id].originalCap) {
        //Specific condition for t8 solarswap coast, strat goes crazy w/o this.
        this.variables[id].stopBuying();
      }
      else {
        this.variables[id].shouldFork = true;
      }
    }
  }
}

// === T8PACOV1_GENERATED_START (Iter 27) ===
const T8P_L10_2 = Math.log10(2);
const T8P_L10_3 = Math.log10(3);
const T8P_L10_5 = Math.log10(5);
const T8P_L10_7 = Math.log10(7);
const T8P_L10_2P5 = Math.log10(2.5);
const T8P_CB0 = Math.log10(10);
const T8P_CI0 = Math.log10(1.5172);
const T8P_CB1 = Math.log10(20);
const T8P_CI1 = Math.log10(64);
const T8P_CB2 = Math.log10(1e2);
const T8P_CI2 = Math.log10(2) * 10 ** Math.log10(1.15 * Math.log2(3));
const T8P_CB3 = Math.log10(1e2);
const T8P_CI3 = Math.log10(2) * 10 ** Math.log10(1.15 * Math.log2(5));
const T8P_CB4 = Math.log10(1e2);
const T8P_CI4 = Math.log10(2) * 10 ** Math.log10(1.15 * Math.log2(7));
const T8P_AVG_STEP_C1 = T8P_L10_2 / 10;
const T8P_MOD10: readonly number[] = Array.from({ length: 10 }, (_, r) =>
  Math.log10(Math.log10((11 + r) / (10 + r)) / T8P_AVG_STEP_C1)
);
const T8P_L10_5PH: readonly number[] = Array.from({ length: 10 }, (_, r) => Math.log10(5 + 0.5 * r));
const T8P_LUT_SIZE = 16384;
const T8P_LUT_C1 = new Float64Array(T8P_LUT_SIZE);
T8P_LUT_C1[0] = -Infinity;
for (let _lv = 0; _lv < T8P_LUT_SIZE - 1; _lv++) {
  T8P_LUT_C1[_lv + 1] = add(T8P_LUT_C1[_lv], T8P_L10_2 * Math.floor(_lv / 10));
}

const T8P_BOUNDS = [
  [[0, -20, 20], [0, -27, 27], [24.5, 1, 48]],
  [[0.5, -23, 24], [1, -25, 27], [20.5, 1, 40]],
  [[1, -20, 22], [-1.5, -21, 18], [8, 0, 37]],
];
const T8P_DEF_STATES = [
  [-6, -8, 26],
  [-10.6, -4.4, 28.6],
  [-6, 15, 0],
];
const T8P_DTS = [0.02, 0.002, 0.00014];
const T8P_ROSS_MAX = 8192;
const T8P_ROSS_DX2 = new Float64Array(T8P_ROSS_MAX);
const T8P_ROSS_DY2 = new Float64Array(T8P_ROSS_MAX);
const T8P_ROSS_DZ2 = new Float64Array(T8P_ROSS_MAX);
let T8P_LOG_MEAN_DX2 = 0, T8P_LOG_MEAN_DY2 = 0, T8P_LOG_MEAN_DZ2 = 0;
(function initT8PRoss() {
  const b = T8P_BOUNDS[2];
  const xLo = (b[0][1] - b[0][0]) * 5 + b[0][0], xHi = (b[0][2] - b[0][0]) * 5 + b[0][0];
  const yLo = (b[1][1] - b[1][0]) * 5 + b[1][0], yHi = (b[1][2] - b[1][0]) * 5 + b[1][0];
  const zLo = (b[2][1] - b[2][0]) * 5 + b[2][0], zHi = (b[2][2] - b[2][0]) * 5 + b[2][0];
  const dtA = T8P_DTS[2];
  let x = T8P_DEF_STATES[2][0], y = T8P_DEF_STATES[2][1], z = T8P_DEF_STATES[2][2];
  let sx2 = 0, sy2 = 0, sz2 = 0;
  for (let k = 0; k < T8P_ROSS_MAX; k++) {
    let dx = 500 * (-y - z), dy = 500 * (x + 0.1 * y), dz = 500 * (0.1 + z * (x - 14));
    const mx = x + dx * 0.5 * dtA, my = y + dy * 0.5 * dtA, mz = z + dz * 0.5 * dtA;
    dx = 500 * (-my - mz); dy = 500 * (mx + 0.1 * my); dz = 500 * (0.1 + mz * (mx - 14));
    x += dx * dtA; y += dy * dtA; z += dz * dtA;
    if (x < xLo || x > xHi || y < yLo || y > yHi || z < zLo || z > zHi) {
      x = T8P_DEF_STATES[2][0]; y = T8P_DEF_STATES[2][1]; z = T8P_DEF_STATES[2][2];
    }
    dx = 500 * (-y - z); dy = 500 * (x + 0.1 * y); dz = 500 * (0.1 + z * (x - 14));
    const dx2 = dx * dx, dy2 = dy * dy, dz2 = dz * dz;
    T8P_ROSS_DX2[k] = dx2; T8P_ROSS_DY2[k] = dy2; T8P_ROSS_DZ2[k] = dz2;
    if (k < 335) { sx2 += dx2; sy2 += dy2; sz2 += dz2; }
  }
  T8P_LOG_MEAN_DX2 = Math.log10(sx2 / 335);
  T8P_LOG_MEAN_DY2 = Math.log10(sy2 / 335);
  T8P_LOG_MEAN_DZ2 = Math.log10(sz2 / 335);
})();

const T8P_EFF_LO = [0.20, 0.20, -5.0, -5.0, -0.20, -0.20, -0.20, -5.0, -0.20, -0.20, -5.0, -5.0, -5.0, -5.0, -0.10, -0.10, -0.10, -0.10, 300.0, -0.50];
const T8P_EFF_HI = [1.80, 1.80, 1.50, 1.50, 1.80, 1.50, 1.50, 1.50, 1.50, 1.50, 1.00, 1.00, 1.00, 1.00, 1.50, 1.50, 1.50, 1.00, 380.0, 0.80];
const T8P_P0 = [0.9961656441645219, 0.9312346035960165, -0.13259965346575991, 0.47514619964795024, 0.45413345026889484, 0.6428904163870588, 0.4451388920040598, -0.3736728817226288, 0.6267902393395796, 0.3111333430682948, 0.17180360733941044, -5, -5, -5, 0, 0.06685174187208354, 0.13017072182427614, 0, 335.4098977867976, 0];
const T8P_P1 = [-0.0652200115537997, -0.07107938145234315, 0, 0, 0, 0.01703670914103957, -0.03607298210567461, 0, -0.015477888073197516, -0.005403137175935377, 0.03339489867485558, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const T8P_QLO = [-0.14540910929310266, -0.02305706803676486, 0, 0, -0.11062232060490548, 0.04551238677253255, -0.08325775675436448, 0, -0.011938290233750818, 0.0067384254152430545, -0.03662026762561734, 0, 0, 0, 0, 0, 0, 0, 0.05134360496848597, 0];
const T8P_QHI = [0.09255924820216355, 0.15386727559268046, 0, 0, -0.05676847880705224, 0.14484026924247786, 0.0034909868563634977, 0, -0.006560542674001431, 0.0768019604516266, -0.008054789693843115, 0, 0, 0, 0, 0, 0, 0, -0.04974560442456813, 0];
const T8P_CFG = {
  legacyC1Mod: false,
  aC3Share: 0.3549419383577662,
  aC4Share: -0.4503426952640617,
  aC5Share: 0.04917995124267442,
  aC3Gain: 0.37958289818991925,
  aC5Gain: 0.20718941187465612,
  aC1RemC2: -0.11430193939848501,
  aC3RemC2: -0.26361654358541714,
  aC4RemC2: 0.04544416328154885,
  aC5RemC2: -0.6937650369308354,
  aC1RemC4: -0.19334308918749504,
  aC3RemC4: -0.2452289914668729,
  aC5RemC4: 0.14644726429474766,
  aC1RemC5: 0,
  aC3RemC5: 0,
  remCap: 0.6,
  kC1Pub: 0.14418239007759448,
  kC3Pub: 0.09439057508073276,
  kC4Pub: 0.09947662934847014,
  kC5Pub: -0.23038580511152687,
  qC1Pub: -0.16501001273375251,
  gC1Rec: 0.1197634880296364,
  gC3Rec: 0.17329606553824253,
  gC4Rec: 0,
  gC5Rec: 0.10359929265537403,
  msC5Slope: -0.3830023444089195,
  msRecDelta: 0.48213631987136346,
  msResetRhoOff: 999,
  useRawRhoScale: true,
  kRhoC1Lo: 0.00808,
  kRhoC1Hi: -0.0144,
  kRhoC3Lo: -0.05539,
  kRhoC3Hi: 0.03373,
  kRhoC4Lo: 0.10756,
  kRhoC4Hi: -0.00213,
  kRhoC5Lo: 0.07716,
  kRhoC5Hi: -0.04747,
  kRhoShareLo: 0.03517,
  kRhoShareHi: -0.17222,
  anchorBase: true,
  mpcMode: "mf_3stage",
  capWinC1: 6,
  capWinC3: 3,
  capWinC5: 1,
  capWinC4: 1,
  ddtS0: 1.0025,
  mfTopK: 4,
  t2Mode: "cont_sheets",
  t2TopStat: 3,
  t2TopDyn: 2,
  t2DynRecShift: -0.5,
  t2DynSwitchOff: -0.5,
};

interface T8PAct {
  forceBase?: boolean; legacyC1Mod?: boolean;
  dC1C2?: number; dC1C4?: number; rC1C5?: number; dC1C5?: number; rC1C3?: number; dC1C3?: number; dSM10C1?: number;
  dC3C2?: number; dC3C4?: number; rC3C5?: number; dC3C5?: number;
  dC5C2?: number; dC5C4?: number; rC4C2?: number; dC4C2?: number; rC4C5?: number; dC4C5?: number;
  rC2C4?: number; dC2C4?: number; rC2C5?: number; dC2C5?: number;
  dC1Rho?: number; dC3Rho?: number; dC5Rho?: number; dC4Rho?: number;
  msPeriod?: number; dMsPeriod?: number; dPubOffset?: number;
  aC3Share?: number; dAC3Share?: number; aC4Share?: number; dAC4Share?: number; aC5Share?: number; dAC5Share?: number;
  aC3Gain?: number; dAC3Gain?: number; aC5Gain?: number; dAC5Gain?: number;
  aC1RemC2?: number; aC3RemC2?: number; aC4RemC2?: number; aC5RemC2?: number;
  aC1RemC4?: number; aC3RemC4?: number; aC5RemC4?: number; aC1RemC5?: number; aC3RemC5?: number;
  kC1Pub?: number; kC3Pub?: number; kC4Pub?: number; kC5Pub?: number; qC1Pub?: number;
  gC1Rec?: number; gC3Rec?: number; gC4Rec?: number; gC5Rec?: number;
  msC5Slope?: number; msRecDelta?: number; msResetRhoOff?: number;
  dKRhoC1Lo?: number; dKRhoC1Hi?: number; dKRhoC3Lo?: number; dKRhoC3Hi?: number;
  dKRhoC4Lo?: number; dKRhoC4Hi?: number; dKRhoC5Lo?: number; dKRhoC5Hi?: number;
  dKRhoShareLo?: number; dKRhoShareHi?: number;
  dynCont?: number; recShift?: number; switchOff?: number; recWindow?: number;
}
interface T8PSheet { baseAct: T8PAct; wC3?: readonly number[]; wC1?: readonly number[]; wC5?: readonly number[]; }
const T8P_MENU: readonly T8PAct[] = [{},{"dSM10C1":0.4345,"dC1C2":0.0277,"dC1C4":0.0463,"dC3C2":0.2527,"dC3C4":-0.087,"dC5C2":-0.0443,"dC5C4":0.2034,"dC4C2":0.0277,"dAC3Share":-0.133,"dAC5Share":-0.2576,"dMsPeriod":-0.1296,"aC1RemC2":-0.0943,"aC3RemC2":-0.3396,"kC1Pub":0.0071,"kC3Pub":0.2561,"msC5Slope":1.1818,"msRecDelta":-1.1891},{"msResetRhoOff":0.4,"dC3C2":0.0021,"dC3C4":0.2214,"dC1C2":0.0761,"dC1C4":0.0666,"dSM10C1":0.03,"dC5C2":-0.067,"dC5C4":0.2836,"dC4C2":-0.0234,"dAC3Share":-0.1441,"dAC5Share":0.1354,"dMsPeriod":0.6287,"aC1RemC2":-0.0869,"aC3RemC2":-0.4018,"kC1Pub":0.024,"kC3Pub":0.0715,"msC5Slope":0.1764,"msRecDelta":0.0371},{"dC5C2":0.2206,"dC5C4":0.3608,"dC1C2":0.1568,"dC1C4":0.1111,"dMsPeriod":0.7363,"dSM10C1":0.2231,"dC3C2":-0.0767,"dC3C4":-0.0332,"dC4C2":-0.0805,"dAC3Share":-0.121,"dAC5Share":-0.0337,"aC1RemC2":-0.1436,"aC3RemC2":-0.0954,"kC1Pub":-0.1056,"kC3Pub":-0.0386,"msC5Slope":-0.1008,"msRecDelta":0.348},{"dC5C2":-0.18,"dC5C4":-0.18,"dAC5Share":0.35,"dMsPeriod":1},{"dC3C2":-0.1215,"dC3C4":-0.1727,"dC1C2":-0.033,"dC1C4":-0.1079,"dSM10C1":0.104,"dC5C2":0.0855,"dC5C4":0.0582,"dC4C2":0.0025,"dAC3Share":-0.0045,"dAC5Share":0.033,"dMsPeriod":-0.6155,"aC1RemC2":-0.0463,"aC3RemC2":-0.1415,"kC1Pub":0.0442,"kC3Pub":0.0748,"msC5Slope":-0.0291,"msRecDelta":-0.567},{"dC3C2":0.1348,"dC3C4":-0.0346,"dC4C2":0.0652,"dC1C2":0.1325,"dC1C4":-0.0324,"dSM10C1":0.0514,"dC5C2":-0.0397,"dC5C4":0.1374,"dAC3Share":-0.1139,"dAC5Share":0.3315,"dMsPeriod":-0.676,"aC1RemC2":-0.1597,"aC3RemC2":-0.371,"kC1Pub":0.2081,"kC3Pub":0.0631,"msC5Slope":0.3486,"msRecDelta":-1.6961},{"dMsPeriod":2,"msC5Slope":1.5,"dC5C2":-0.1,"dC5C4":-0.1}];
const T8P_SHEETS: readonly T8PSheet[] = [{"baseAct":{}},{"baseAct":{"dC1C2":-0.002,"dC1C4":0.0555,"dSM10C1":0.3615,"dC3C2":0.1442,"dC3C4":0.0251,"dC5C2":-0.0595,"dC5C4":0.1375,"dC4C2":0.0178,"dAC3Share":-0.199,"dAC5Share":-0.5774,"dMsPeriod":-0.1294,"aC1RemC2":-0.1838,"aC3RemC2":-0.2086,"msC5Slope":1.743,"msRecDelta":-1.6069,"dKRhoC1Lo":-0.0421,"dKRhoC1Hi":-0.018,"dKRhoC3Lo":0.0949,"dKRhoC3Hi":0.0829,"dKRhoC4Lo":-0.033,"dKRhoC4Hi":0.0347,"dKRhoC5Lo":-0.0386,"dKRhoC5Hi":-0.0108}},{"baseAct":{"dC1C2":0.0508,"dC1C4":0.0323,"dSM10C1":-0.0086,"dC3C2":0.1019,"dC3C4":0.167,"dC5C2":0.0571,"dC5C4":0.3378,"dC4C2":-0.0096,"dAC3Share":-0.0017,"dAC5Share":0.0567,"dMsPeriod":0.0333,"aC1RemC2":-0.0846,"aC3RemC2":-0.4643,"msC5Slope":0.3317,"msRecDelta":-0.276,"dKRhoC1Lo":0.0066,"dKRhoC1Hi":0.0215,"dKRhoC3Lo":0.0176,"dKRhoC3Hi":-0.0711,"dKRhoC4Lo":0.0599,"dKRhoC4Hi":0.0462,"dKRhoC5Lo":-0.0224,"dKRhoC5Hi":0.0041}},{"baseAct":{"dC1C2":0.092,"dC1C4":0.1597,"dSM10C1":0.2664,"dC3C2":-0.0415,"dC3C4":-0.086,"dC5C2":-0.0048,"dC5C4":0.2664,"dC4C2":0.0525,"dAC3Share":-0.4244,"dAC5Share":-0.1115,"dMsPeriod":-0.2639,"aC1RemC2":-0.2712,"aC3RemC2":-0.1181,"msC5Slope":1.3413,"msRecDelta":1.3072,"dKRhoC1Lo":0.0905,"dKRhoC1Hi":0.0305,"dKRhoC3Lo":0.1012,"dKRhoC3Hi":0.0207,"dKRhoC4Lo":-0.0189,"dKRhoC4Hi":-0.0564,"dKRhoC5Lo":-0.0152,"dKRhoC5Hi":0.0021}},{"baseAct":{"dC5C2":-0.18,"dC5C4":-0.18,"dAC5Share":0.35,"dMsPeriod":1,"dKRhoC1Lo":0.2166,"dKRhoC1Hi":0.0626,"dKRhoC3Lo":-0.0776,"dKRhoC3Hi":-0.0027,"dKRhoC4Lo":0.0446,"dKRhoC4Hi":0.1536,"dKRhoC5Lo":-0.1053,"dKRhoC5Hi":0.0627}},{"baseAct":{"dC1C2":-0.0955,"dC1C4":-0.1325,"dSM10C1":0.1599,"dC3C2":-0.1473,"dC3C4":-0.1541,"dC5C2":0.101,"dC5C4":0.1256,"dC4C2":-0.0054,"dAC3Share":-0.0014,"dAC5Share":-0.3336,"dMsPeriod":-0.4363,"aC1RemC2":0.0592,"aC3RemC2":-0.2179,"msC5Slope":0.4543,"msRecDelta":-0.8592,"dKRhoC1Lo":-0.0396,"dKRhoC1Hi":-0.0028,"dKRhoC3Lo":0.0313,"dKRhoC3Hi":0.0229,"dKRhoC4Lo":0.0309,"dKRhoC4Hi":-0.014,"dKRhoC5Lo":0.0451,"dKRhoC5Hi":-0.0734}}];
const T8P_ROUTER_W: readonly (readonly number[])[] = [[0.475876,0.426266,0.501137,0.452644,0.410456,0.393032],[-0.113682,-0.147123,-0.176913,-0.014235,0.123481,-0.092914],[-0.469572,-0.264881,-0.854887,-0.686954,-0.328621,-0.569802],[0.559703,0.695625,0.289796,-0.138356,0.1052,0.440288],[-0.206382,-0.123674,-0.115537,-0.031064,-0.019866,0.12638],[-0.016941,0.042181,0.07894,0.025433,0.016245,-0.053306],[0.024401,-0.039415,-0.040746,-0.01297,0.010824,0.015594],[-0.023984,-0.023047,-0.023441,-0.051993,-0.006828,0.044],[-0.298291,-0.246346,-0.322227,-0.18588,0.058723,0.134853],[0.404335,0.166984,0.189446,0.107882,0.028674,-0.217998],[-0.255255,-0.360578,-0.002738,0.025449,-0.198934,-0.198404],[-0.001991,-0.001964,-0.005129,-0.025796,-0.000408,0.046094],[0.046905,0.01833,0.060978,0.038407,0.035885,0.054557],[0.008958,-0.008188,0.021854,0.014621,0.00784,0.008777],[-0.002226,-0.011505,-0.020422,-0.012324,-0.034617,-0.029082],[-0.008284,0.024524,0.047453,0.041708,-0.04015,0.072628],[-0.024927,0.065379,0.007516,-0.033306,-0.008824,-0.067791],[-0.026598,-0.003752,-0.034969,-0.039319,-0.046732,-0.030547],[-0.006592,-0.019582,0.017359,0.033293,0.028455,0.003499],[0.018062,-0.027597,-0.020129,-0.009275,-0.009677,-0.007014],[-0.011566,-0.014566,0.015774,0.013444,0.008853,-0.00952],[-0.027846,0.023708,-0.017741,-0.033312,-0.002509,-0.015886],[0.004565,-0.006738,0.00771,-0.006044,0.023405,0.024822],[0.015838,0.001265,-0.005829,0.052436,0.013209,0.068185],[0.000249,0.006276,0.028284,0.010274,0.050419,-0.002709],[0.049855,0.051348,0.018154,0.038964,0.036652,0.083282],[0.118949,0.096139,0.128205,0.13113,0.138026,0.104135],[-0.002746,0.021862,0.065155,-0.003413,0.03461,0.059251],[0.046279,0.065305,-0.001487,0.00523,0.03111,0.017506],[-0.033499,0.012921,0.000408,-0.043721,-0.015143,-0.009857],[-0.012306,-0.01777,0.054338,0.000709,0.023429,0.021418],[0.046234,-0.076897,-0.0142,-0.035361,0.020056,0.002977],[0.003867,-0.013783,0.021988,-0.000237,0.07575,0.011981],[-0.009447,0.0478,0.042728,0.040413,0.012774,-0.000594],[0.015442,0.014265,0.043397,-0.009981,0.027952,-0.00839],[-0.011392,-0.024537,0.005864,-0.040285,-0.045185,-0.010186],[0.041631,0.007036,-0.002704,0.029703,-0.035982,-0.026824],[0.018981,-0.003844,0.013681,0.020358,0.022567,0.041641],[0.014221,0.014979,-0.022625,0.012827,0.010092,-0.018516],[0.016199,0.009358,0.012056,0.049536,0.015145,0.048627],[-0.011596,-0.000688,0.014567,-0.016041,0.020935,-0.067866],[0.032402,0.014015,0.002313,-0.013184,-0.012937,-0.001722],[0.001851,-0.006312,0.003105,0.036719,0.067049,0.02657],[0.040101,-0.061185,-0.039803,0.038818,-0.008455,0.029893],[-0.004873,-0.037404,-0.046168,-0.065931,0.018326,-0.042821]];
const T8P_ROUTER_MODES: readonly (readonly [number, number, number])[] = [
  [1, 0, 0], [2, 0, 0], [3, 0, 0],
  [0, 1, 0], [0, 2, 0],
  [0, 0, 1], [0, 0, 2],
  [1, -1, 0], [1, 1, 0], [1, -2, 0], [2, -1, 0],
  [1, 0, -1], [1, 0, 1], [0, 1, -1], [0, 1, 1],
  [1, -1, -1], [1, -1, 1],
];

function t8pFAdd2(a: number, b: number): number {
  const mx = a > b ? a : b;
  if (mx === -Infinity) return -Infinity;
  const mn = a > b ? b : a;
  const d = mn - mx;
  if (d < -17) return mx;
  return mx + Math.log10(1 + 10 ** d);
}
function t8pFAdd3(a: number, b: number, c: number): number { return t8pFAdd2(t8pFAdd2(a, b), c); }
function t8pFSub2(a: number, b: number): number {
  const mx = a > b ? a : b;
  if (mx === -Infinity) return -Infinity;
  const mn = a > b ? b : a;
  const d = mn - mx;
  if (d < -17) return mx;
  return mx + Math.log10(1 - 10 ** d);
}
function t8pEvalSpline(lp: number): Float64Array {
  const v = (lp - 600.0) / 300.0;
  const hLo = Math.max(-v - 1.0 / 3.0, 0.0);
  const hHi = Math.max(v - 1.0 / 3.0, 0.0);
  const p = new Float64Array(20);
  for (let i = 0; i < 20; i++) {
    let val = T8P_P0[i] + T8P_P1[i] * v + T8P_QLO[i] * hLo + T8P_QHI[i] * hHi;
    if (val < T8P_EFF_LO[i]) val = T8P_EFF_LO[i];
    if (val > T8P_EFF_HI[i]) val = T8P_EFF_HI[i];
    p[i] = val;
  }
  return p;
}
function t8pRouterBasis(rho: number): number[] {
  const phi2 = ((((rho - T8P_CB1) % T8P_CI1) + T8P_CI1) % T8P_CI1) / T8P_CI1;
  const phi4 = ((((rho - T8P_CB3) % T8P_CI3) + T8P_CI3) % T8P_CI3) / T8P_CI3;
  const phi5 = ((((rho - T8P_CB4) % T8P_CI4) + T8P_CI4) % T8P_CI4) / T8P_CI4;
  const th2 = 2 * Math.PI * phi2, th4 = 2 * Math.PI * phi4, th5 = 2 * Math.PI * phi5;
  const rawV = (rho - 600.0) / 300.0;
  const v = rawV < -1.5 ? -1.5 : rawV > 2.2 ? 2.2 : rawV;
  const hLo = Math.max(-v - 1.0 / 3.0, 0.0);
  const hHi = Math.max(v - 1.0 / 3.0, 0.0);
  const c2 = Math.cos(th2), s2 = Math.sin(th2), c4 = Math.cos(th4), s4 = Math.sin(th4);
  const out = [1.0, v, hLo, hHi, v * c2, v * s2, v * c4, v * s4, hLo * c2, hHi * c2, v * v];
  for (let i = 0; i < T8P_ROUTER_MODES.length; i++) {
    const m = T8P_ROUTER_MODES[i];
    const ang = m[0] * th2 + m[1] * th4 + m[2] * th5;
    out.push(Math.cos(ang), Math.sin(ang));
  }
  return out;
}
function t8pScoreSheets(rho: number): Float64Array {
  const K = T8P_SHEETS.length;
  const basis = t8pRouterBasis(rho);
  const sc = new Float64Array(K);
  for (let i = 0; i < basis.length; i++) {
    const bi = basis[i], wi = T8P_ROUTER_W[i];
    for (let k = 0; k < K; k++) sc[k] += bi * wi[k];
  }
  return sc;
}
function t8pEvalSheetAct(k: number, _rho: number): T8PAct {
  const sh = T8P_SHEETS[k];
  return sh ? (sh.baseAct || {}) : {};
}
function t8pBestRecAct(rho: number): T8PAct {
  const sc = t8pScoreSheets(rho);
  let bestK = -1, bestVal = 0.0;
  for (let k = 0; k < sc.length; k++) if (sc[k] > bestVal) { bestVal = sc[k]; bestK = k; }
  return bestK < 0 ? { forceBase: true } : t8pEvalSheetAct(bestK, rho);
}
function t8pMilestones(rho: number): number[] {
  const mc = Math.min(11, Math.floor(rho / 20));
  const pri = mc < 4 ? [0, 3] : [0, 2, 3, 1];
  const maxM = [2, 3, 3, 3];
  const m = [0, 0, 0, 0];
  let rem = mc;
  for (let i = 0; i < pri.length; i++) {
    const idx = pri[i];
    while (m[idx] < maxM[idx] && rem > 0) { m[idx]++; rem--; }
  }
  return m;
}
interface T8PSlow { m0: number; x: number; y: number; z: number; msTimer: number; msPeriod: number; }
function t8pStepSlow(st: T8PSlow): [number, number, number] {
  const m0 = st.m0, dtA = T8P_DTS[m0];
  const dn = (ix: number, iy: number, iz: number): [number, number, number] => {
    if (m0 === 0) return [10 * (iy - ix), ix * (28 - iz) - iy, ix * iy - (8 * iz) / 3];
    if (m0 === 1) return [10 * (40 * (iy - ix)), 10 * (-12 * ix - ix * iz + 28 * iy), 10 * (ix * iy - 3 * iz)];
    return [500 * (-iy - iz), 500 * (ix + 0.1 * iy), 500 * (0.1 + iz * (ix - 14))];
  };
  let [dx, dy, dz] = dn(st.x, st.y, st.z);
  [dx, dy, dz] = dn(st.x + dx * 0.5 * dtA, st.y + dy * 0.5 * dtA, st.z + dz * 0.5 * dtA);
  st.x += dx * dtA; st.y += dy * dtA; st.z += dz * dtA;
  const b = T8P_BOUNDS[m0];
  if (st.x < (b[0][1] - b[0][0]) * 5 + b[0][0] || st.x > (b[0][2] - b[0][0]) * 5 + b[0][0] ||
      st.y < (b[1][1] - b[1][0]) * 5 + b[1][0] || st.y > (b[1][2] - b[1][0]) * 5 + b[1][0] ||
      st.z < (b[2][1] - b[2][0]) * 5 + b[2][0] || st.z > (b[2][2] - b[2][0]) * 5 + b[2][0]) {
    st.x = T8P_DEF_STATES[m0][0]; st.y = T8P_DEF_STATES[m0][1]; st.z = T8P_DEF_STATES[m0][2];
  }
  [dx, dy, dz] = dn(st.x, st.y, st.z);
  st.msTimer++;
  if (st.msTimer >= st.msPeriod) {
    st.x = T8P_DEF_STATES[m0][0]; st.y = T8P_DEF_STATES[m0][1]; st.z = T8P_DEF_STATES[m0][2];
    st.msTimer = 0;
  }
  return [Math.log10(dx * dx), Math.log10(dy * dy), Math.log10(dz * dz)];
}
interface T8PState {
  lp: number; tm: number; fixedMaxM: boolean; e3: number; e4: number; e5: number; slow: T8PSlow | null;
  rho: number; maxRho: number; dt: number; t: number; ticks: number;
  maxTauH: number; pubT: number; pubRho: number; msTimer: number; phaseResetDone: boolean;
  lv0: number; lv1: number; lv2: number; lv3: number; lv4: number;
  co0: number; co1: number; co2: number; co3: number; co4: number;
  va0: number; va1: number; va2: number; va3: number; va4: number;
}
function t8pBuildPrm(subAct: T8PAct, pEff: Float64Array) {
  const forceBase = Boolean(subAct.forceBase);
  if (forceBase) {
    return {
      forceBase: true, useLegacyC1: true,
      rC1C2: 0, rC1C4: 0, rC1C5: -5, rC1C3: -5, sM10C1: 0,
      rC3C2: T8P_L10_2P5, rC3C4: T8P_L10_2P5, rC3C5: -5,
      rC5C2: T8P_L10_2P5, rC5C4: T8P_L10_2P5,
      rC4C2: -5, rC4C5: -5, rC2C4: -5, rC2C5: -5,
      rC1Rho: 0, rC3Rho: 0, rC5Rho: 0, rC4Rho: 0,
      useC1C5: false, useC1C3: false, useC3C5: false, useC4C2: false, useC4C5: false, useC2C4: false, useC2C5: false,
      msPeriod: 335, msC5Slope: 0, msRecDelta: 0, msResetRhoOff: 999,
      aC3Share: 0, aC4Share: 0, aC5Share: 0, aC3Gain: 0, aC5Gain: 0,
      aC1RemC2: 0, aC3RemC2: 0, aC4RemC2: 0, aC5RemC2: 0,
      aC1RemC4: 0, aC3RemC4: 0, aC5RemC4: 0, aC1RemC5: 0, aC3RemC5: 0, remCap: 0.6,
      kC1Pub: 0, kC3Pub: 0, kC4Pub: 0, kC5Pub: 0, qC1Pub: 0,
      gC1Rec: 0, gC3Rec: 0, gC4Rec: 0, gC5Rec: 0,
      useRRS: false,
      eKC1Lo: 0, eKC1Hi: 0, eKC3Lo: 0, eKC3Hi: 0, eKC4Lo: 0, eKC4Hi: 0, eKC5Lo: 0, eKC5Hi: 0, eKShLo: 0, eKShHi: 0,
      hasDyn: false, pubOffset: 0,
    };
  }
  const useLegacyC1 = subAct.legacyC1Mod !== undefined ? Boolean(subAct.legacyC1Mod) : T8P_CFG.legacyC1Mod;
  const useRRS = T8P_CFG.useRawRhoScale;
  const pBase = useRRS ? T8P_P0 : pEff;
  const rC1C2 = pBase[0] + (subAct.dC1C2 ?? 0);
  const rC1C4 = pBase[1] + (subAct.dC1C4 ?? 0);
  const rC1C5 = (subAct.rC1C5 !== undefined ? subAct.rC1C5 : pBase[2]) + (subAct.dC1C5 ?? 0);
  const rC1C3 = (subAct.rC1C3 !== undefined ? subAct.rC1C3 : pBase[3]) + (subAct.dC1C3 ?? 0);
  const sM10C1 = pBase[4] + (subAct.dSM10C1 ?? 0);
  const rC3C2 = pBase[5] + (subAct.dC3C2 ?? 0);
  const rC3C4 = pBase[6] + (subAct.dC3C4 ?? 0);
  const rC3C5 = (subAct.rC3C5 !== undefined ? subAct.rC3C5 : pBase[7]) + (subAct.dC3C5 ?? 0);
  const rC5C2 = pBase[8] + (subAct.dC5C2 ?? 0);
  const rC5C4 = pBase[9] + (subAct.dC5C4 ?? 0);
  const rC4C2 = (subAct.rC4C2 !== undefined ? subAct.rC4C2 : pBase[10]) + (subAct.dC4C2 ?? 0);
  const rC4C5 = (subAct.rC4C5 !== undefined ? subAct.rC4C5 : pBase[11]) + (subAct.dC4C5 ?? 0);
  const rC2C4 = (subAct.rC2C4 !== undefined ? subAct.rC2C4 : pBase[12]) + (subAct.dC2C4 ?? 0);
  const rC2C5 = (subAct.rC2C5 !== undefined ? subAct.rC2C5 : pBase[13]) + (subAct.dC2C5 ?? 0);
  const rC1Rho = pBase[14] + (subAct.dC1Rho ?? 0);
  const rC3Rho = pBase[15] + (subAct.dC3Rho ?? 0);
  const rC5Rho = pBase[16] + (subAct.dC5Rho ?? 0);
  const rC4Rho = pBase[17] + (subAct.dC4Rho ?? 0);
  const rawP = (subAct.msPeriod !== undefined ? subAct.msPeriod : pBase[18]) + (subAct.dMsPeriod ?? 0);
  const msPeriod = Math.max(1, Math.min(T8P_ROSS_MAX - 1, Math.round(rawP)));
  const pubOffset = pEff[19] + (subAct.dPubOffset ?? 0);
  const aC3Share = (subAct.aC3Share ?? T8P_CFG.aC3Share) + (subAct.dAC3Share ?? 0);
  const aC4Share = (subAct.aC4Share ?? T8P_CFG.aC4Share) + (subAct.dAC4Share ?? 0);
  const aC5Share = (subAct.aC5Share ?? T8P_CFG.aC5Share) + (subAct.dAC5Share ?? 0);
  const aC3Gain = (subAct.aC3Gain ?? T8P_CFG.aC3Gain) + (subAct.dAC3Gain ?? 0);
  const aC5Gain = (subAct.aC5Gain ?? T8P_CFG.aC5Gain) + (subAct.dAC5Gain ?? 0);
  const aC1RemC2 = subAct.aC1RemC2 ?? T8P_CFG.aC1RemC2;
  const aC3RemC2 = subAct.aC3RemC2 ?? T8P_CFG.aC3RemC2;
  const aC4RemC2 = subAct.aC4RemC2 ?? T8P_CFG.aC4RemC2;
  const aC5RemC2 = subAct.aC5RemC2 ?? T8P_CFG.aC5RemC2;
  const aC1RemC4 = subAct.aC1RemC4 ?? T8P_CFG.aC1RemC4;
  const aC3RemC4 = subAct.aC3RemC4 ?? T8P_CFG.aC3RemC4;
  const aC5RemC4 = subAct.aC5RemC4 ?? T8P_CFG.aC5RemC4;
  const aC1RemC5 = subAct.aC1RemC5 ?? T8P_CFG.aC1RemC5;
  const aC3RemC5 = subAct.aC3RemC5 ?? T8P_CFG.aC3RemC5;
  const remCap = T8P_CFG.remCap;
  const kC1Pub = subAct.kC1Pub ?? T8P_CFG.kC1Pub;
  const kC3Pub = subAct.kC3Pub ?? T8P_CFG.kC3Pub;
  const kC4Pub = subAct.kC4Pub ?? T8P_CFG.kC4Pub;
  const kC5Pub = subAct.kC5Pub ?? T8P_CFG.kC5Pub;
  const qC1Pub = subAct.qC1Pub ?? T8P_CFG.qC1Pub;
  const gC1Rec = subAct.gC1Rec ?? T8P_CFG.gC1Rec;
  const gC3Rec = subAct.gC3Rec ?? T8P_CFG.gC3Rec;
  const gC4Rec = subAct.gC4Rec ?? T8P_CFG.gC4Rec;
  const gC5Rec = subAct.gC5Rec ?? T8P_CFG.gC5Rec;
  const msC5Slope = subAct.msC5Slope ?? T8P_CFG.msC5Slope;
  const msRecDelta = subAct.msRecDelta ?? T8P_CFG.msRecDelta;
  const msResetRhoOff = subAct.msResetRhoOff ?? T8P_CFG.msResetRhoOff;
  const eKC1Lo = useRRS ? (T8P_CFG.kRhoC1Lo + (subAct.dKRhoC1Lo ?? 0)) : 0;
  const eKC1Hi = useRRS ? (T8P_CFG.kRhoC1Hi + (subAct.dKRhoC1Hi ?? 0)) : 0;
  const eKC3Lo = useRRS ? (T8P_CFG.kRhoC3Lo + (subAct.dKRhoC3Lo ?? 0)) : 0;
  const eKC3Hi = useRRS ? (T8P_CFG.kRhoC3Hi + (subAct.dKRhoC3Hi ?? 0)) : 0;
  const eKC4Lo = useRRS ? (T8P_CFG.kRhoC4Lo + (subAct.dKRhoC4Lo ?? 0)) : 0;
  const eKC4Hi = useRRS ? (T8P_CFG.kRhoC4Hi + (subAct.dKRhoC4Hi ?? 0)) : 0;
  const eKC5Lo = useRRS ? (T8P_CFG.kRhoC5Lo + (subAct.dKRhoC5Lo ?? 0)) : 0;
  const eKC5Hi = useRRS ? (T8P_CFG.kRhoC5Hi + (subAct.dKRhoC5Hi ?? 0)) : 0;
  const eKShLo = useRRS ? (T8P_CFG.kRhoShareLo + (subAct.dKRhoShareLo ?? 0)) : 0;
  const eKShHi = useRRS ? (T8P_CFG.kRhoShareHi + (subAct.dKRhoShareHi ?? 0)) : 0;
  const hasDyn = (
    aC3Share !== 0 || aC4Share !== 0 || aC5Share !== 0 || aC3Gain !== 0 || aC5Gain !== 0 ||
    aC1RemC2 !== 0 || aC3RemC2 !== 0 || aC4RemC2 !== 0 || aC5RemC2 !== 0 ||
    aC1RemC4 !== 0 || aC3RemC4 !== 0 || aC5RemC4 !== 0 || aC1RemC5 !== 0 || aC3RemC5 !== 0 ||
    kC1Pub !== 0 || kC3Pub !== 0 || kC4Pub !== 0 || kC5Pub !== 0 || qC1Pub !== 0 ||
    gC1Rec !== 0 || gC3Rec !== 0 || gC4Rec !== 0 || gC5Rec !== 0 ||
    (useRRS && (eKC1Lo !== 0 || eKC1Hi !== 0 || eKC3Lo !== 0 || eKC3Hi !== 0 || eKC4Lo !== 0 || eKC4Hi !== 0 || eKC5Lo !== 0 || eKC5Hi !== 0 || eKShLo !== 0 || eKShHi !== 0))
  );
  return {
    forceBase: false, useLegacyC1, rC1C2, rC1C4, rC1C5, rC1C3, sM10C1,
    rC3C2, rC3C4, rC3C5, rC5C2, rC5C4, rC4C2, rC4C5, rC2C4, rC2C5,
    rC1Rho, rC3Rho, rC5Rho, rC4Rho,
    useC1C5: rC1C5 > -4.0, useC1C3: rC1C3 > -4.0, useC3C5: rC3C5 > -4.0,
    useC4C2: rC4C2 > -4.0, useC4C5: rC4C5 > -4.0, useC2C4: rC2C4 > -4.0, useC2C5: rC2C5 > -4.0,
    msPeriod, msC5Slope, msRecDelta, msResetRhoOff,
    aC3Share, aC4Share, aC5Share, aC3Gain, aC5Gain,
    aC1RemC2, aC3RemC2, aC4RemC2, aC5RemC2, aC1RemC4, aC3RemC4, aC5RemC4, aC1RemC5, aC3RemC5, remCap,
    kC1Pub, kC3Pub, kC4Pub, kC5Pub, qC1Pub, gC1Rec, gC3Rec, gC4Rec, gC5Rec,
    useRRS, eKC1Lo, eKC1Hi, eKC3Lo, eKC3Hi, eKC4Lo, eKC4Hi, eKC5Lo, eKC5Hi, eKShLo, eKShHi,
    hasDyn, pubOffset,
  };
}
type T8PPrm = ReturnType<typeof t8pBuildPrm>;

function t8pMakeDynRunner(lp: number, p: Float64Array, act: T8PAct, curMaxRho: number) {
  const recShift = act.recShift ?? T8P_CFG.t2DynRecShift;
  const recWin = act.recWindow ?? 24.0;
  const dynStartRho = Math.max(10.0, lp - recWin);
  const switchRho = lp + (act.switchOff ?? T8P_CFG.t2DynSwitchOff);
  const state = { prm: t8pBuildPrm(act, p), nextSwitchRho: Infinity, sync: (_m: number) => {} };
  state.sync = (mRho: number) => {
    if (mRho >= switchRho) {
      state.prm = t8pBuildPrm(act, p);
      state.nextSwitchRho = Infinity;
    } else if (mRho < dynStartRho) {
      const sub0 = t8pBestRecAct(dynStartRho + recShift);
      const eff0 = Math.min(lp, dynStartRho);
      state.prm = t8pBuildPrm(sub0, eff0 === lp ? p : t8pEvalSpline(eff0));
      state.nextSwitchRho = dynStartRho < switchRho ? dynStartRho : switchRho;
    } else {
      const shifted = mRho + recShift;
      const halfIdx = Math.floor((shifted + 0.25) * 2.0);
      const centerShifted = halfIdx * 0.5;
      const quantRho = centerShifted - recShift;
      const effLp = Math.max(50.0, Math.min(lp, quantRho));
      const sub = t8pBestRecAct(centerShifted);
      state.prm = t8pBuildPrm(sub, effLp === lp ? p : t8pEvalSpline(effLp));
      const nextBnd = ((halfIdx + 1) * 0.5 - 0.25) - recShift + 1e-11;
      state.nextSwitchRho = nextBnd < switchRho ? nextBnd : switchRho;
    }
  };
  state.sync(curMaxRho);
  return state;
}

interface T8PRes { tauH: number; pubRho: number; time: number; c1: number; c3: number; c4: number; c5: number; tag: string; }

interface T8PPowEntry { pow: Float64Array; inv: Float64Array; lnDdt: number; ddtM1: number; }
interface T8PPrefSlot {
  effP: number; w3L: number; w4L: number; w5L: number;
  pref: Float64Array; rad: Float64Array; R: number; lnR: number; pt: T8PPowEntry;
}
interface T8PPrefCtx {
  ddt: number; pt: T8PPowEntry; map: Map<number, T8PPrefSlot>;
  curKey: number; cur: T8PPrefSlot | null; scratch: T8PPrefSlot;
}

const T8P_POW_CACHE = new Map<number, T8PPowEntry>();
let t8pLastYield = 0;
function t8pGetPowTables(ddt: number, maxLen = 512): T8PPowEntry {
  let entry = T8P_POW_CACHE.get(ddt);
  if (!entry || entry.pow.length <= maxLen) {
    const sz = Math.max(512, maxLen + 1);
    const pow = new Float64Array(sz);
    const inv = new Float64Array(sz);
    pow[0] = 1.0; inv[0] = 1.0;
    let p = 1.0;
    for (let i = 1; i < sz; i++) {
      p *= ddt;
      pow[i] = p;
      inv[i] = 1.0 / p;
    }
    entry = { pow, inv, lnDdt: Math.log(ddt), ddtM1: ddt - 1.0 };
    T8P_POW_CACHE.set(ddt, entry);
  }
  return entry;
}

function t8pMakePrefCtx(ddt: number): T8PPrefCtx {
  const pt = t8pGetPowTables(ddt, 512);
  return {
    ddt, pt, map: new Map(), curKey: -1, cur: null,
    scratch: {
      effP: 0, w3L: -1, w4L: -1, w5L: -1,
      pref: new Float64Array(513), rad: new Float64Array(513),
      R: 1.0, lnR: 0.0, pt,
    },
  };
}

function t8pEnsurePref(
  pctx: T8PPrefCtx, effP: number, w3L: number, w4L: number, w5L: number,
  lv2: number, lv3: number, lv4: number, cacheable: boolean
): T8PPrefSlot {
  if (cacheable && lv2 >= 0 && lv2 < 8192 && lv3 < 8192 && lv4 < 8192) {
    const key = ((effP * 8192 + lv2) * 8192 + lv3) * 8192 + lv4;
    if (pctx.curKey === key && pctx.cur !== null) return pctx.cur;
    let slot = pctx.map.get(key);
    if (slot !== undefined) {
      pctx.curKey = key;
      pctx.cur = slot;
      return slot;
    }
    if (effP >= pctx.pt.pow.length) pctx.pt = t8pGetPowTables(pctx.ddt, effP + 16);
    const pow = pctx.pt.pow;
    const pref = new Float64Array(effP + 1);
    const rad = new Float64Array(effP);
    pref[0] = 0.0;
    let acc = 0.0;
    for (let j = 0; j < effP; j++) {
      const rj = Math.sqrt(w3L * T8P_ROSS_DX2[j] + w4L * T8P_ROSS_DY2[j] + w5L * T8P_ROSS_DZ2[j]);
      rad[j] = rj;
      acc += pow[j] * rj;
      pref[j + 1] = acc;
    }
    slot = { effP, w3L, w4L, w5L, pref, rad, R: pow[effP], lnR: effP * pctx.pt.lnDdt, pt: pctx.pt };
    if (pctx.map.size < 256) pctx.map.set(key, slot);
    pctx.curKey = key;
    pctx.cur = slot;
    return slot;
  }
  const sc = pctx.scratch;
  if (sc.effP === effP && sc.w3L === w3L && sc.w4L === w4L && sc.w5L === w5L) return sc;
  if (effP >= pctx.pt.pow.length) pctx.pt = t8pGetPowTables(pctx.ddt, effP + 16);
  if (effP >= sc.pref.length) {
    sc.pref = new Float64Array(effP + 1);
    sc.rad = new Float64Array(effP + 1);
  }
  const pow = pctx.pt.pow;
  const pref = sc.pref;
  const rad = sc.rad;
  pref[0] = 0.0;
  let acc = 0.0;
  for (let j = 0; j < effP; j++) {
    const rj = Math.sqrt(w3L * T8P_ROSS_DX2[j] + w4L * T8P_ROSS_DY2[j] + w5L * T8P_ROSS_DZ2[j]);
    rad[j] = rj;
    acc += pow[j] * rj;
    pref[j + 1] = acc;
  }
  sc.effP = effP; sc.w3L = w3L; sc.w4L = w4L; sc.w5L = w5L;
  sc.R = pow[effP]; sc.lnR = effP * pctx.pt.lnDdt; sc.pt = pctx.pt;
  return sc;
}

function t8pExactSumFactorN(slot: T8PPrefSlot, k0: number, N: number): number {
  const effP = slot.effP, pref = slot.pref, inv = slot.pt.inv, pow = slot.pt.pow;
  const remFirst = effP - k0;
  if (N <= remFirst) return (pref[k0 + N] - pref[k0]) * inv[k0];
  let sum = (pref[effP] - pref[k0]) * inv[k0];
  let rem = N - remFirst;
  let dtScale = pow[remFirst];
  const C = Math.floor(rem / effP);
  if (C > 0) {
    if (slot.pt.ddtM1 <= 1e-12) {
      sum += dtScale * pref[effP] * C;
    } else {
      const R = slot.R;
      const RC = Math.exp(C * slot.lnR);
      sum += dtScale * pref[effP] * ((RC - 1.0) / (R - 1.0));
      dtScale *= RC;
    }
    rem -= C * effP;
  }
  if (rem > 0) sum += dtScale * pref[rem];
  return sum;
}

function t8pFindMaxSafeJump(slot: T8PPrefSlot, k0: number, rho: number, baseRate: number, dt: number, targetRho: number): { N: number; sumFactor: number } {
  if (rho >= targetRho - 1e-11) return { N: 0, sumFactor: 0 };
  const dRho = rho - targetRho;
  const gap1m = dRho < -17 ? 1.0 : (1.0 - 10 ** dRho);
  const budget = (10 ** (targetRho - baseRate) / dt) * gap1m * (1.0 - 1e-11);
  if (!(budget > 0) || !Number.isFinite(budget)) return { N: 0, sumFactor: 0 };
  const effP = slot.effP, pref = slot.pref, inv = slot.pt.inv, pow = slot.pt.pow;
  const bsearchPref = (startIdx: number, endIdx: number, maxScaled: number): number => {
    const baseP = pref[startIdx];
    let lo = 0, hi = endIdx - startIdx;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pref[startIdx + mid] - baseP < maxScaled) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  let totalN = 0, totalSum = 0.0, dtScale = 1.0, remBudget = budget;
  const remFirst = effP - k0;
  const firstFull = (pref[effP] - pref[k0]) * inv[k0];
  if (firstFull >= remBudget) {
    const m = bsearchPref(k0, effP, remBudget * pow[k0]);
    if (m <= 0) return { N: 0, sumFactor: 0 };
    return { N: m, sumFactor: (pref[k0 + m] - pref[k0]) * inv[k0] };
  }
  totalN += remFirst; totalSum += firstFull; remBudget -= firstFull; dtScale = pow[remFirst];
  const cycSum = pref[effP];
  if (slot.pt.ddtM1 <= 1e-12) {
    let C = Math.floor(remBudget / (dtScale * cycSum));
    if (C > 200) C = 200;
    let cSum = dtScale * cycSum * C;
    while (C > 0 && cSum >= remBudget) {
      C--;
      cSum = dtScale * cycSum * C;
    }
    if (C > 0) {
      totalN += C * effP; totalSum += cSum; remBudget -= cSum;
    }
  } else {
    const R = slot.R;
    const arg = 1.0 + (remBudget / (dtScale * cycSum)) * (R - 1.0);
    if (arg > 1.0) {
      let C = Math.floor(Math.log(arg) / slot.lnR);
      if (C > 0) {
        if (C > 200) C = 200;
        let RC = Math.exp(C * slot.lnR);
        let cSum = dtScale * cycSum * ((RC - 1.0) / (R - 1.0));
        while (C > 0 && cSum >= remBudget) {
          C--;
          RC = Math.exp(C * slot.lnR);
          cSum = dtScale * cycSum * ((RC - 1.0) / (R - 1.0));
        }
        if (C > 0) {
          totalN += C * effP; totalSum += cSum; remBudget -= cSum; dtScale *= RC;
        }
      }
    }
  }
  if (remBudget > 0 && totalN < 200 * effP) {
    const m = bsearchPref(0, effP, remBudget / dtScale);
    if (m > 0) { totalN += m; totalSum += dtScale * pref[m]; }
  }
  return { N: totalN, sumFactor: totalSum };
}

function t8pCalcNextBuyRho(
  prm: T8PPrm, forceBase: boolean,
  sb0: boolean, sb2: boolean, sb3: boolean, sb4: boolean,
  lv0: number, co0: number, co1: number, co2: number, co3: number, co4: number,
  vc3: number, vc4: number, vc5: number,
  curRho: number, curMaxRho: number, lp: number
): number {
  if (forceBase) {
    const min24 = co1 < co3 ? co1 : co3;
    let nr = co1;
    if (sb3 && co3 < nr) nr = co3;
    if (sb4 && co4 < nr && co4 + T8P_L10_2P5 < min24) nr = co4;
    if (sb2 && co2 < nr && co2 + T8P_L10_2P5 < min24) nr = co2;
    if (sb0 && co0 < nr && co0 + T8P_L10_5PH[lv0 % 10] < min24) nr = co0;
    return nr;
  }
  const upperRho = co1 < co3 ? co1 : co3;
  const loRho = curRho > -1e9 ? curRho : 0;
  const hiRho = upperRho > loRho ? upperRho : loRho;
  const loMax = curMaxRho > loRho ? curMaxRho : loRho;
  const hiMax = hiRho > loMax ? hiRho : loMax;

  let minSh1 = 0, minSh3 = 0, minSh4 = 0, minSh5 = 0;
  if (prm.hasDyn) {
    let uLoMin = 0, uLoMax = 0, uHiMin = 0, uHiMax = 0;
    if (prm.useRRS) {
      const rLoC = loRho < 220 ? 220 : (loRho > 1200 ? 1200 : loRho);
      const rHiC = hiRho < 220 ? 220 : (hiRho > 1200 ? 1200 : hiRho);
      uLoMax = rLoC < 500 ? (500 - rLoC) / 250 : 0;
      uLoMin = rHiC < 500 ? (500 - rHiC) / 250 : 0;
      uHiMin = rLoC > 700 ? (rLoC - 700) / 300 : 0;
      uHiMax = rHiC > 700 ? (rHiC - 700) / 300 : 0;
      minSh1 += (prm.eKC1Lo < 0 ? prm.eKC1Lo * uLoMax : prm.eKC1Lo * uLoMin) + (prm.eKC1Hi < 0 ? prm.eKC1Hi * uHiMax : prm.eKC1Hi * uHiMin);
      minSh3 += (prm.eKC3Lo < 0 ? prm.eKC3Lo * uLoMax : prm.eKC3Lo * uLoMin) + (prm.eKC3Hi < 0 ? prm.eKC3Hi * uHiMax : prm.eKC3Hi * uHiMin);
      minSh4 += (prm.eKC4Lo < 0 ? prm.eKC4Lo * uLoMax : prm.eKC4Lo * uLoMin) + (prm.eKC4Hi < 0 ? prm.eKC4Hi * uHiMax : prm.eKC4Hi * uHiMin);
      minSh5 += (prm.eKC5Lo < 0 ? prm.eKC5Lo * uLoMax : prm.eKC5Lo * uLoMin) + (prm.eKC5Hi < 0 ? prm.eKC5Hi * uHiMax : prm.eKC5Hi * uHiMin);
    }
    if (prm.aC3Share !== 0 || prm.aC4Share !== 0 || prm.aC5Share !== 0 || prm.aC3Gain !== 0 || prm.aC5Gain !== 0 ||
        (prm.useRRS && (prm.eKShLo !== 0 || prm.eKShHi !== 0))) {
      const t3 = vc3 + T8P_LOG_MEAN_DX2, t4 = vc4 + T8P_LOG_MEAN_DY2, t5 = vc5 + T8P_LOG_MEAN_DZ2;
      const tSum = t8pFAdd3(t3, t4, t5);
      const w3 = 10 ** Math.max(-30, t3 - tSum), w4 = 10 ** Math.max(-30, t4 - tSum), w5 = 10 ** Math.max(-30, t5 - tSum);
      const d3 = 0.33 - w3, d4 = 0.45 - w4, d5 = 0.22 - w5;
      minSh3 += prm.aC3Share * d3;
      minSh4 += prm.aC4Share * d4;
      minSh5 += prm.aC5Share * d5;
      if (prm.useRRS && (prm.eKShLo !== 0 || prm.eKShHi !== 0)) {
        const dShMin = (prm.eKShLo < 0 ? prm.eKShLo * uLoMax : prm.eKShLo * uLoMin) + (prm.eKShHi < 0 ? prm.eKShHi * uHiMax : prm.eKShHi * uHiMin);
        const dShMax = (prm.eKShLo > 0 ? prm.eKShLo * uLoMax : prm.eKShLo * uLoMin) + (prm.eKShHi > 0 ? prm.eKShHi * uHiMax : prm.eKShHi * uHiMin);
        minSh3 += d3 >= 0 ? dShMin * d3 : dShMax * d3;
        minSh5 += d5 >= 0 ? dShMin * d5 : dShMax * d5;
      }
      if (prm.aC3Gain !== 0) minSh3 += prm.aC3Gain * (0.12 - 0.5 * Math.log10(1 + 2.5373 * w3));
      if (prm.aC5Gain !== 0) minSh5 += prm.aC5Gain * (0.18 - 0.5 * Math.log10(1 + 8.3728 * w5));
    }
    const rc = prm.remCap;
    const rem2Max = Math.max(0, Math.min(rc, co1 - loRho)), rem2Min = Math.max(0, Math.min(rc, co1 - hiRho));
    minSh1 += prm.aC1RemC2 < 0 ? prm.aC1RemC2 * rem2Max : prm.aC1RemC2 * rem2Min;
    minSh3 += prm.aC3RemC2 < 0 ? prm.aC3RemC2 * rem2Max : prm.aC3RemC2 * rem2Min;
    minSh4 += prm.aC4RemC2 < 0 ? prm.aC4RemC2 * rem2Max : prm.aC4RemC2 * rem2Min;
    minSh5 += prm.aC5RemC2 < 0 ? prm.aC5RemC2 * rem2Max : prm.aC5RemC2 * rem2Min;
    const rem4Max = Math.max(0, Math.min(rc, co3 - loRho)), rem4Min = Math.max(0, Math.min(rc, co3 - hiRho));
    minSh1 += prm.aC1RemC4 < 0 ? prm.aC1RemC4 * rem4Max : prm.aC1RemC4 * rem4Min;
    minSh3 += prm.aC3RemC4 < 0 ? prm.aC3RemC4 * rem4Max : prm.aC3RemC4 * rem4Min;
    minSh5 += prm.aC5RemC4 < 0 ? prm.aC5RemC4 * rem4Max : prm.aC5RemC4 * rem4Min;
    if (prm.aC1RemC5 !== 0 || prm.aC3RemC5 !== 0) {
      const rem5Max = Math.max(0, Math.min(rc, co4 - loRho)), rem5Min = Math.max(0, Math.min(rc, co4 - hiRho));
      minSh1 += prm.aC1RemC5 < 0 ? prm.aC1RemC5 * rem5Max : prm.aC1RemC5 * rem5Min;
      minSh3 += prm.aC3RemC5 < 0 ? prm.aC3RemC5 * rem5Max : prm.aC3RemC5 * rem5Min;
    }
    if (loMax < lp) {
      const uRecMax = Math.min(1, (lp - loMax) * 0.1), uRecMin = Math.max(0, Math.min(1, (lp - hiMax) * 0.1));
      minSh1 += prm.gC1Rec < 0 ? prm.gC1Rec * uRecMax : prm.gC1Rec * uRecMin;
      minSh3 += prm.gC3Rec < 0 ? prm.gC3Rec * uRecMax : prm.gC3Rec * uRecMin;
      minSh4 += prm.gC4Rec < 0 ? prm.gC4Rec * uRecMax : prm.gC4Rec * uRecMin;
      minSh5 += prm.gC5Rec < 0 ? prm.gC5Rec * uRecMax : prm.gC5Rec * uRecMin;
    }
    if (hiMax > lp) {
      const uPubMin = Math.max(0, Math.min(1, (loMax - lp) / 3.0)), uPubMax = Math.max(0, Math.min(1, (hiMax - lp) / 3.0));
      const f1a = prm.kC1Pub * uPubMin + prm.qC1Pub * uPubMin * uPubMin;
      const f1b = prm.kC1Pub * uPubMax + prm.qC1Pub * uPubMax * uPubMax;
      let f1Min = f1a < f1b ? f1a : f1b;
      if (prm.qC1Pub > 0) {
        const uV = -prm.kC1Pub / (2 * prm.qC1Pub);
        if (uV > uPubMin && uV < uPubMax) {
          const fV = prm.kC1Pub * uV + prm.qC1Pub * uV * uV;
          if (fV < f1Min) f1Min = fV;
        }
      }
      minSh1 += f1Min;
      minSh3 += prm.kC3Pub < 0 ? prm.kC3Pub * uPubMax : prm.kC3Pub * uPubMin;
      minSh4 += prm.kC4Pub < 0 ? prm.kC4Pub * uPubMax : prm.kC4Pub * uPubMin;
      minSh5 += prm.kC5Pub < 0 ? prm.kC5Pub * uPubMax : prm.kC5Pub * uPubMin;
    }
  }

  let nr = Infinity;
  if ((!prm.useC2C4 || co1 + prm.rC2C4 < co3) && (!prm.useC2C5 || co1 + prm.rC2C5 < co4)) nr = co1;
  if (sb3 && (!prm.useC4C2 || co3 + prm.rC4C2 + minSh4 < co1) && (!prm.useC4C5 || co3 + prm.rC4C5 + minSh4 < co4)) {
    const r4 = prm.rC4Rho !== 0 ? Math.max(co3, co3 + prm.rC4Rho + minSh4) : co3;
    if (r4 < nr) nr = r4;
  }
  if (sb4 && co4 + prm.rC5C2 + minSh5 < co1 && co4 + prm.rC5C4 + minSh5 < co3) {
    const r5 = prm.rC5Rho !== 0 ? Math.max(co4, co4 + prm.rC5Rho + minSh5) : co4;
    if (r5 < nr) nr = r5;
  }
  if (sb2 && co2 + prm.rC3C2 + minSh3 < co1 && co2 + prm.rC3C4 + minSh3 < co3 && (!prm.useC3C5 || co2 + prm.rC3C5 + minSh3 < co4)) {
    const r3 = prm.rC3Rho !== 0 ? Math.max(co2, co2 + prm.rC3Rho + minSh3) : co2;
    if (r3 < nr) nr = r3;
  }
  if (sb0) {
    const rMod = lv0 % 10;
    const ok1 = prm.useLegacyC1
      ? (co0 + T8P_L10_5PH[rMod] + (prm.rC1C2 - 0.855) + minSh1 < co1 &&
         co0 + T8P_L10_5PH[rMod] + (prm.rC1C4 - 0.855) + minSh1 < co3 &&
         (!prm.useC1C5 || co0 + T8P_L10_5PH[rMod] + (prm.rC1C5 - 0.855) + minSh1 < co4) &&
         (!prm.useC1C3 || co0 + T8P_L10_5PH[rMod] + (prm.rC1C3 - 0.855) + minSh1 < co2))
      : (() => {
          const msh = prm.sM10C1 * T8P_MOD10[rMod];
          return (
            co0 + prm.rC1C2 - msh + minSh1 < co1 &&
            co0 + prm.rC1C4 - msh + minSh1 < co3 &&
            (!prm.useC1C5 || co0 + prm.rC1C5 - msh + minSh1 < co4) &&
            (!prm.useC1C3 || co0 + prm.rC1C3 - msh + minSh1 < co2)
          );
        })();
    if (ok1) {
      const msh = prm.useLegacyC1 ? 0 : prm.sM10C1 * T8P_MOD10[rMod];
      const r1 = (!prm.useLegacyC1 && prm.rC1Rho !== 0) ? Math.max(co0, co0 + prm.rC1Rho - msh + minSh1) : co0;
      if (r1 < nr) nr = r1;
    }
  }
  return nr;
}

function t8pMakeInitState(lp: number, tm: number, dt0: number): T8PState {
  const fixedMaxM = lp >= 220;
  const nm0 = fixedMaxM ? [2, 3, 3, 3] : t8pMilestones(lp);
  return {
    lp, tm, fixedMaxM,
    e3: 1 + 0.05 * nm0[1], e4: 1 + 0.05 * nm0[2], e5: 1 + 0.05 * nm0[3],
    slow: fixedMaxM ? null : { m0: nm0[0], x: T8P_DEF_STATES[nm0[0]][0], y: T8P_DEF_STATES[nm0[0]][1], z: T8P_DEF_STATES[nm0[0]][2], msTimer: 0, msPeriod: 335 },
    rho: -Infinity, maxRho: 0, dt: dt0, t: 0, ticks: 0,
    maxTauH: 0, pubT: 0, pubRho: 0, msTimer: 0, phaseResetDone: false,
    lv0: 1, lv1: 0, lv2: 0, lv3: 0, lv4: 0,
    co0: T8P_CB0, co1: T8P_CB1, co2: T8P_CB2, co3: T8P_CB3, co4: T8P_CB4,
    va0: 0, va1: 0, va2: 0, va3: 0, va4: 0,
  };
}

function t8pRunUncapped(
  s0: T8PState, p: Float64Array, act: T8PAct, forceBase: boolean,
  ddt: number, capRho: number, stopAtRho: number, pctx: T8PPrefCtx
) {
  const lp = s0.lp, tm = s0.tm, fixedMaxM = s0.fixedMaxM;
  const l10ddt = Math.log10(ddt);
  const inv3600 = 1 / 3600;
  const inv1p5 = 1 / 1.5;
  const ln10SlopeK = Math.LN10 * inv3600 * inv1p5;
  const basePrm = t8pBuildPrm(act, p);
  const dynActive = !forceBase && act.dynCont === 1 && T8P_SHEETS.length > 0 && T8P_ROUTER_W.length === 45;
  const endHardCap = basePrm.pubOffset !== 0 ? Math.min(capRho, lp + Math.max(1.85, 2.75 + basePrm.pubOffset)) : capRho;

  let rho = s0.rho, maxRho = s0.maxRho, dt = s0.dt, t = s0.t, ticks = s0.ticks;
  let maxTauH = s0.maxTauH, pubT = s0.pubT, pubRho = s0.pubRho, msTimer = s0.msTimer, phaseResetDone = s0.phaseResetDone;
  let lv0 = s0.lv0, lv1 = s0.lv1, lv2 = s0.lv2, lv3 = s0.lv3, lv4 = s0.lv4;
  let co0 = s0.co0, co1 = s0.co1, co2 = s0.co2, co3 = s0.co3, co4 = s0.co4;
  let va0 = s0.va0, va1 = s0.va1, va2 = s0.va2, va3 = s0.va3, va4 = s0.va4;
  let e3 = s0.e3, e4 = s0.e4, e5 = s0.e5;
  const slow = s0.slow ? { ...s0.slow } : null;
  let l10dt = Math.log10(dt);
  const dynState = dynActive ? t8pMakeDynRunner(lp, p, act, maxRho) : null;
  let prm: T8PPrm = dynState ? dynState.prm : basePrm;

  const snaps: T8PState[] = [];
  const bv0Lv: number[] = [], bv0T: number[] = [], bv2Lv: number[] = [], bv2T: number[] = [];
  const bv3Lv: number[] = [], bv3T: number[] = [], bv4Lv: number[] = [], bv4T: number[] = [];
  let nextSnapRho = stopAtRho === Infinity ? Math.max(maxRho, Math.max(0, lp - 5.0)) : Infinity;

  let vc3 = va2 * e3, vc4 = va3 * e4, vc5 = va4 * e5;
  let vMax = 0, w3L = 1, w4L = 1, w5L = 1, baseRate = tm - 2, nextBuyRho = co0;
  let prevLv2 = -1, prevLv3 = -1, prevLv4 = -1;
  const calcEffPU = (): number => {
    let ep = prm.msPeriod;
    if (!forceBase) {
      if (prm.msRecDelta !== 0 && maxRho < lp) ep += prm.msRecDelta;
      if (prm.msC5Slope !== 0) {
        const d5 = vc5 - (vc4 > vc3 ? vc4 : vc3);
        ep += prm.msC5Slope * (d5 < -1.0 ? -1.0 : d5 > 1.0 ? 1.0 : d5);
      }
      ep = Math.round(ep);
      if (ep < 1) ep = 1; else if (ep >= T8P_ROSS_MAX) ep = T8P_ROSS_MAX - 1;
    }
    return ep;
  };
  let effP = 335;
  let slot: T8PPrefSlot | null = null;
  let rhoRef = 0, xLin = 0, xMax = 0, xBuy = Infinity, xNeed = Infinity, needSlope = 0;
  let xEndCap = Infinity, xSw = Infinity, xLp = Infinity, xSnap = Infinity, xStopAt = Infinity, rateScale = 0;
  const syncLinU = () => {
    if (!fixedMaxM || rho === -Infinity) { xLin = -1; return; }
    rhoRef = rho; xLin = 1.0;
    const dMax = maxRho - rhoRef; xMax = dMax <= 0 ? 1.0 : (dMax < 300 ? 10 ** dMax : Infinity);
    const dBuy = nextBuyRho - rhoRef; xBuy = dBuy < 300 ? (dBuy < -300 ? 0 : 10 ** dBuy) : Infinity;
    const dCap = endHardCap - rhoRef; xEndCap = dCap < 300 ? (dCap < -300 ? 0 : 10 ** dCap) : Infinity;
    const swR = dynState ? dynState.nextSwitchRho : Infinity;
    const dSw = swR - rhoRef; xSw = dSw < 300 ? (dSw < -300 ? 0 : 10 ** dSw) : Infinity;
    const dLp = lp - rhoRef; xLp = dLp < 300 ? (dLp < -300 ? 0 : 10 ** dLp) : Infinity;
    const dSnap = nextSnapRho - rhoRef; xSnap = dSnap < 300 ? (dSnap < -300 ? 0 : 10 ** dSnap) : Infinity;
    const dStp = stopAtRho - rhoRef; xStopAt = dStp < 300 ? (dStp < -300 ? 0 : 10 ** dStp) : Infinity;
    if (pubRho < 8) { xNeed = 0; needSlope = 0; }
    else {
      const dNeed = (lp + maxTauH * (t * inv3600)) - rhoRef;
      xNeed = dNeed < 300 ? (dNeed < -300 ? 0 : 10 ** dNeed) : Infinity;
      needSlope = maxTauH * ln10SlopeK;
    }
    rateScale = 10 ** (baseRate - rhoRef);
  };
  const refreshU = () => {
    vc3 = va2 * e3; vc4 = va3 * e4; vc5 = va4 * e5;
    if (lv2 !== prevLv2 || lv3 !== prevLv3 || lv4 !== prevLv4) {
      prevLv2 = lv2; prevLv3 = lv3; prevLv4 = lv4;
      vMax = vc3 > vc4 ? (vc3 > vc5 ? vc3 : vc5) : (vc4 > vc5 ? vc4 : vc5);
      w3L = 10 ** (vc3 - vMax); w4L = 10 ** (vc4 - vMax); w5L = 10 ** (vc5 - vMax);
      slot = null;
    }
    baseRate = tm + va0 + va1 + vMax * 0.5 - 2;
    nextBuyRho = t8pCalcNextBuyRho(prm, forceBase, true, true, true, true, lv0, co0, co1, co2, co3, co4, vc3, vc4, vc5, rho, maxRho, lp);
    const newP = calcEffPU();
    if (newP !== effP) { effP = newP; slot = null; }
    syncLinU();
  };
  const getSlotU = (): T8PPrefSlot => {
    if (slot === null) slot = t8pEnsurePref(pctx, effP, w3L, w4L, w5L, lv2, lv3, lv4, maxRho >= lp - 6);
    return slot;
  };
  refreshU();
  let wasBelowLp = maxRho < lp;
  let jumpCheckTick = 0;

  while (maxRho < stopAtRho && !(pubRho >= 8 && (maxRho >= endHardCap || t > pubT * 2))) {
    if (!global.simulating) break;
    if (stopAtRho === Infinity && maxRho >= nextSnapRho) {
      snaps.push({
        lp, tm, fixedMaxM, e3, e4, e5, slow: slow ? { ...slow } : null,
        rho, maxRho, dt, t, ticks, maxTauH, pubT, pubRho, msTimer, phaseResetDone,
        lv0, lv1, lv2, lv3, lv4, co0, co1, co2, co3, co4, va0, va1, va2, va3, va4,
      });
      nextSnapRho = maxRho + 0.15;
      if (xLin > 0) {
        const dSnap = nextSnapRho - rhoRef;
        xSnap = dSnap < 300 ? (dSnap < -300 ? 0 : 10 ** dSnap) : Infinity;
      }
    }

    if (fixedMaxM && msTimer < effP && pubRho >= 8 && maxRho < lp - 0.05) {
      const swRho = dynState ? dynState.nextSwitchRho : Infinity;
      const rstRho = (!forceBase && !phaseResetDone && prm.msResetRhoOff < 100) ? (lp + prm.msResetRhoOff) : Infinity;
      let stopR = lp - 0.05;
      if (nextBuyRho < stopR) stopR = nextBuyRho;
      if (swRho < stopR) stopR = swRho;
      if (rstRho < stopR) stopR = rstRho;
      if (stopAtRho < stopR) stopR = stopAtRho;
      if (nextSnapRho < stopR) stopR = nextSnapRho;
      if (endHardCap < stopR) stopR = endHardCap;
      if (rho < stopR - 1e-6) {
        const sU = slot !== null ? slot : ((stopR - rho > 0.005 || (baseRate + Math.log10(dt) + 4.8 < stopR - 0.5)) ? getSlotU() : null);
        if (sU !== null) {
          const jmp = t8pFindMaxSafeJump(sU, msTimer, rho, baseRate, dt, stopR);
          if (jmp.N >= 4) {
            rho = t8pFAdd2(rho, baseRate + Math.log10(dt * jmp.sumFactor));
            if (rho > maxRho) maxRho = rho;
            if (sU.pt.ddtM1 <= 1e-12) {
              t += (dt * inv1p5) * jmp.N;
            } else {
              const ddtN = Math.exp(jmp.N * sU.pt.lnDdt);
              t += (dt * inv1p5) * ((ddtN - 1.0) / sU.pt.ddtM1);
              dt *= ddtN; l10dt = Math.log10(dt);
            }
            ticks += jmp.N; msTimer = (msTimer + jmp.N) % effP;
            const thJ = (maxRho - lp) / (t * inv3600);
            if (maxTauH < thJ || pubRho < 8) { maxTauH = thJ; pubT = t; pubRho = maxRho; }
            syncLinU();
            continue;
          }
        }
      }
    }

    if (stopAtRho === Infinity && fixedMaxM && msTimer < effP && pubRho >= 8 && maxRho >= lp && ticks >= jumpCheckTick && (!dynState || dynState.nextSwitchRho === Infinity) && (forceBase || phaseResetDone || prm.msResetRhoOff >= 100)) {
      const remSec = 2 * pubT - t;
      if (remSec > 0) {
        const sU = getSlotU();
        const linDdt = sU.pt.ddtM1 <= 1e-12;
        const Nrem = linDdt
          ? Math.ceil((1.5 * remSec) / dt)
          : Math.ceil(Math.log(1.0 + (1.5 * remSec * sU.pt.ddtM1) / dt) / sU.pt.lnDdt);
        if (t > pubT && Nrem >= 1 && Nrem <= 60000) {
          const sfEnd = t8pExactSumFactorN(sU, msTimer, Nrem);
          const rhoEnd = t8pFAdd2(rho, baseRate + Math.log10(dt * sfEnd));
          if (rhoEnd < nextBuyRho - 1e-9 && rhoEnd < endHardCap - 1e-9) {
            const topRho = rhoEnd > maxRho ? rhoEnd : maxRho;
            if ((topRho - lp) / (t * inv3600) <= maxTauH) break;
          }
        }
        let stopR = nextBuyRho < endHardCap ? nextBuyRho : endHardCap;
        if (nextSnapRho < stopR) stopR = nextSnapRho;
        if (rho < stopR - 1e-6) {
          const jmp = t8pFindMaxSafeJump(sU, msTimer, rho, baseRate, dt, stopR);
          const nMaxTime = Nrem > 1 ? Nrem - 1 : 0;
          const nSafe = jmp.N < nMaxTime ? jmp.N : nMaxTime;
          if (nSafe >= 8) {
            const sfSafe = nSafe === jmp.N ? jmp.sumFactor : t8pExactSumFactorN(sU, msTimer, nSafe);
            const rhoSafe = t8pFAdd2(rho, baseRate + Math.log10(dt * sfSafe));
            const topSafe = rhoSafe > maxRho ? rhoSafe : maxRho;
            if (t > pubT && (topSafe - lp) / (t * inv3600) <= maxTauH) {
              rho = rhoSafe; if (rho > maxRho) maxRho = rho;
              if (linDdt) {
                t += (dt * inv1p5) * nSafe;
              } else {
                const ddtN = Math.exp(nSafe * sU.pt.lnDdt);
                t += (dt * inv1p5) * ((ddtN - 1.0) / sU.pt.ddtM1);
                dt *= ddtN; l10dt = Math.log10(dt);
              }
              ticks += nSafe; msTimer = (msTimer + nSafe) % effP;
              jumpCheckTick = ticks; syncLinU(); continue;
            }
          }
        }
      }
      jumpCheckTick = ticks + 64;
    }

    if (fixedMaxM && msTimer < effP && xLin > 0 && (slot !== null || maxRho >= lp - 6) && (forceBase || phaseResetDone || prm.msResetRhoOff >= 100)) {
      const sU = getSlotU();
      let rad = sU.rad;
      let tLimit = (!wasBelowLp && pubRho >= 8) ? pubT * 2 : Infinity;
      let stopTick = !wasBelowLp ? jumpCheckTick : ticks + 4096;
      if (stopTick <= ticks) stopTick = ticks + 64;
      while (ticks < stopTick && t <= tLimit) {
        xLin += dt * rateScale * rad[msTimer];
        msTimer++;
        if (msTimer >= effP) msTimer = 0;
        t += dt * inv1p5;
        if (!wasBelowLp) xNeed *= (1.0 + needSlope * dt);
        dt *= ddt;
        ticks++;
        if (xLin > xMax) {
          xMax = xLin;
          if ((!wasBelowLp && xMax > xNeed) || xMax >= xEndCap || xMax >= xSw || xMax >= xSnap || xMax >= xStopAt || (wasBelowLp && xMax >= xLp)) {
            rho = rhoRef + Math.log10(xLin);
            maxRho = rho;
            if (wasBelowLp && maxRho >= lp) {
              wasBelowLp = false;
              const newP = calcEffPU();
              if (newP !== effP) { effP = newP; slot = t8pEnsurePref(pctx, effP, w3L, w4L, w5L, lv2, lv3, lv4, true); rad = slot.rad; if (msTimer >= effP) break; }
            }
            const th = (maxRho - lp) / (t * inv3600);
            if (maxTauH < th || pubRho < 8 || maxRho >= endHardCap) {
              maxTauH = th; pubT = t; pubRho = maxRho;
              if (!wasBelowLp && pubRho >= 8) {
                xNeed = xLin * (1.0 - 1e-13);
                needSlope = maxTauH * ln10SlopeK;
                tLimit = pubT * 2;
              }
            } else if (!wasBelowLp) {
              const dN = (lp + maxTauH * (t * inv3600)) - rhoRef;
              xNeed = dN < 300 ? (dN < -300 ? 0 : 10 ** dN) : Infinity;
            }
            if (xMax >= xEndCap || xMax >= xSw || xMax >= xSnap || xMax >= xStopAt) break;
          }
        }
        if (xLin > xBuy || xLin > 1e8) break;
      }
      rho = rhoRef + Math.log10(xLin);
      if (rho > maxRho) maxRho = rho;
      if (wasBelowLp) {
        const thE = (maxRho - lp) / (t * inv3600);
        if (maxTauH < thE || pubRho < 8) { maxTauH = thE; pubT = t; pubRho = maxRho; }
      }
      l10dt = Math.log10(dt);
      if (dynState && maxRho >= dynState.nextSwitchRho) { dynState.sync(maxRho); prm = dynState.prm; refreshU(); }
      else if (xLin > 1e8) syncLinU();
    } else {
      if (!forceBase && !phaseResetDone && prm.msResetRhoOff < 100 && maxRho >= lp + prm.msResetRhoOff) {
        phaseResetDone = true; msTimer = 0;
        if (slow) { slow.msTimer = 0; slow.x = T8P_DEF_STATES[slow.m0][0]; slow.y = T8P_DEF_STATES[slow.m0][1]; slow.z = T8P_DEF_STATES[slow.m0][2]; }
      }
      let rhodot: number;
      if (fixedMaxM) {
        const k = msTimer; msTimer++; if (msTimer >= effP) msTimer = 0;
        rhodot = l10dt + baseRate + 0.5 * Math.log10(w3L * T8P_ROSS_DX2[k] + w4L * T8P_ROSS_DY2[k] + w5L * T8P_ROSS_DZ2[k]);
      } else {
        slow!.msPeriod = prm.msPeriod;
        const [ldx2, ldy2, ldz2] = t8pStepSlow(slow!);
        rhodot = l10dt + tm + va0 + va1 + t8pFAdd3(vc3 + ldx2, vc4 + ldy2, vc5 + ldz2) * 0.5 - 2;
      }
      rho = t8pFAdd2(rho, rhodot);
      if (rho > maxRho) {
        maxRho = rho;
        if (wasBelowLp && maxRho >= lp) { wasBelowLp = false; const newP = calcEffPU(); if (newP !== effP) { effP = newP; slot = null; } }
      }
      if (dynState && maxRho >= dynState.nextSwitchRho) { dynState.sync(maxRho); prm = dynState.prm; refreshU(); }
      t += dt * inv1p5; dt *= ddt; ticks++;
      if ((ticks & 511) === 0) l10dt = Math.log10(dt); else l10dt += l10ddt;
      const th = (maxRho - lp) / (t * inv3600);
      if (maxTauH < th || pubRho < 8 || maxRho >= endHardCap) { maxTauH = th; pubT = t; pubRho = maxRho; jumpCheckTick = ticks + 1; }
      if (!fixedMaxM) {
        const nm = t8pMilestones(maxRho > lp ? maxRho : lp);
        if (nm[0] !== slow!.m0) { slow!.m0 = nm[0]; slow!.x = T8P_DEF_STATES[nm[0]][0]; slow!.y = T8P_DEF_STATES[nm[0]][1]; slow!.z = T8P_DEF_STATES[nm[0]][2]; }
        const ne3 = 1 + 0.05 * nm[1], ne4 = 1 + 0.05 * nm[2], ne5 = 1 + 0.05 * nm[3];
        if (ne3 !== e3 || ne4 !== e4 || ne5 !== e5) { e3 = ne3; e4 = ne4; e5 = ne5; prevLv2 = -1; refreshU(); }
      } else if (xLin <= 0 && rho !== -Infinity) {
        syncLinU();
      }
    }

    if (rho > nextBuyRho) {
      let shC1 = 0, shC3 = 0, shC4 = 0, shC5 = 0;
      if (prm.hasDyn) {
        let curAC3Sh = prm.aC3Share, curAC4Sh = prm.aC4Share, curAC5Sh = prm.aC5Share;
        if (prm.useRRS) {
          const rRaw = rho < 220.0 ? 220.0 : (rho > 1200.0 ? 1200.0 : rho);
          const uLo = rRaw < 500.0 ? (500.0 - rRaw) / 250.0 : 0.0;
          const uHi = rRaw > 700.0 ? (rRaw - 700.0) / 300.0 : 0.0;
          shC1 += prm.eKC1Lo * uLo + prm.eKC1Hi * uHi;
          shC3 += prm.eKC3Lo * uLo + prm.eKC3Hi * uHi;
          shC4 += prm.eKC4Lo * uLo + prm.eKC4Hi * uHi;
          shC5 += prm.eKC5Lo * uLo + prm.eKC5Hi * uHi;
          const dSh = prm.eKShLo * uLo + prm.eKShHi * uHi;
          curAC3Sh += dSh; curAC5Sh += dSh;
        }
        if (curAC3Sh !== 0 || curAC4Sh !== 0 || curAC5Sh !== 0 || prm.aC3Gain !== 0 || prm.aC5Gain !== 0) {
          const t3 = vc3 + T8P_LOG_MEAN_DX2, t4 = vc4 + T8P_LOG_MEAN_DY2, t5 = vc5 + T8P_LOG_MEAN_DZ2;
          const tSum = t8pFAdd3(t3, t4, t5);
          const w3 = 10 ** Math.max(-30, t3 - tSum), w4 = 10 ** Math.max(-30, t4 - tSum), w5 = 10 ** Math.max(-30, t5 - tSum);
          if (curAC3Sh !== 0) shC3 += curAC3Sh * (0.33 - w3);
          if (curAC4Sh !== 0) shC4 += curAC4Sh * (0.45 - w4);
          if (curAC5Sh !== 0) shC5 += curAC5Sh * (0.22 - w5);
          if (prm.aC3Gain !== 0) shC3 += prm.aC3Gain * (0.12 - 0.5 * Math.log10(1 + 2.5373 * w3));
          if (prm.aC5Gain !== 0) shC5 += prm.aC5Gain * (0.18 - 0.5 * Math.log10(1 + 8.3728 * w5));
        }
        if (prm.aC1RemC2 !== 0 || prm.aC3RemC2 !== 0 || prm.aC4RemC2 !== 0 || prm.aC5RemC2 !== 0) {
          const r2 = co1 - rho; const rc2 = r2 <= 0 ? 0 : (r2 > prm.remCap ? prm.remCap : r2);
          shC1 += prm.aC1RemC2 * rc2; shC3 += prm.aC3RemC2 * rc2; shC4 += prm.aC4RemC2 * rc2; shC5 += prm.aC5RemC2 * rc2;
        }
        if (prm.aC1RemC4 !== 0 || prm.aC3RemC4 !== 0 || prm.aC5RemC4 !== 0) {
          const r4 = co3 - rho; const rc4 = r4 <= 0 ? 0 : (r4 > prm.remCap ? prm.remCap : r4);
          shC1 += prm.aC1RemC4 * rc4; shC3 += prm.aC3RemC4 * rc4; shC5 += prm.aC5RemC4 * rc4;
        }
        if (prm.aC1RemC5 !== 0 || prm.aC3RemC5 !== 0) {
          const r5 = co4 - rho; const rc5 = r5 <= 0 ? 0 : (r5 > prm.remCap ? prm.remCap : r5);
          shC1 += prm.aC1RemC5 * rc5; shC3 += prm.aC3RemC5 * rc5;
        }
        if (prm.gC1Rec !== 0 || prm.gC3Rec !== 0 || prm.gC4Rec !== 0 || prm.gC5Rec !== 0) {
          const dr = (lp - maxRho) * 0.1; const uRec = dr < 0 ? 0 : (dr > 1 ? 1 : dr);
          shC1 += prm.gC1Rec * uRec; shC3 += prm.gC3Rec * uRec; shC4 += prm.gC4Rec * uRec; shC5 += prm.gC5Rec * uRec;
        }
        if (prm.kC1Pub !== 0 || prm.kC3Pub !== 0 || prm.kC4Pub !== 0 || prm.kC5Pub !== 0 || prm.qC1Pub !== 0) {
          const dp = (maxRho - lp) / 3.0; const uPub = dp < 0 ? 0 : (dp > 1 ? 1 : dp);
          shC1 += prm.kC1Pub * uPub + prm.qC1Pub * uPub * uPub;
          shC3 += prm.kC3Pub * uPub; shC4 += prm.kC4Pub * uPub; shC5 += prm.kC5Pub * uPub;
        }
      }
      const rec = maxRho + 5.0 > lp;
      let anyBought = false;
      while (rho > co4) {
        const ok = forceBase
          ? (co4 + T8P_L10_2P5 < (co1 < co3 ? co1 : co3))
          : (co4 + prm.rC5C2 + shC5 < co1 && co4 + prm.rC5C4 + shC5 < co3 && (prm.rC5Rho === 0 || co4 + prm.rC5Rho + shC5 < rho));
        if (!ok) break;
        if (rec) { bv4Lv.push(lv4 + 1); bv4T.push(t); }
        rho = t8pFSub2(rho, co4); lv4++; va4 = T8P_L10_7 * lv4; co4 = T8P_CB4 + T8P_CI4 * lv4; anyBought = true;
      }
      while (rho > co3) {
        const ok = forceBase
          ? true
          : ((!prm.useC4C2 || co3 + prm.rC4C2 + shC4 < co1) && (!prm.useC4C5 || co3 + prm.rC4C5 + shC4 < co4) && (prm.rC4Rho === 0 || co3 + prm.rC4Rho + shC4 < rho));
        if (!ok) break;
        if (rec) { bv3Lv.push(lv3 + 1); bv3T.push(t); }
        rho = t8pFSub2(rho, co3); lv3++; va3 = T8P_L10_5 * lv3; co3 = T8P_CB3 + T8P_CI3 * lv3; anyBought = true;
      }
      while (rho > co2) {
        const ok = forceBase
          ? (co2 + T8P_L10_2P5 < (co1 < co3 ? co1 : co3))
          : (co2 + prm.rC3C2 + shC3 < co1 && co2 + prm.rC3C4 + shC3 < co3 && (!prm.useC3C5 || co2 + prm.rC3C5 + shC3 < co4) && (prm.rC3Rho === 0 || co2 + prm.rC3Rho + shC3 < rho));
        if (!ok) break;
        if (rec) { bv2Lv.push(lv2 + 1); bv2T.push(t); }
        rho = t8pFSub2(rho, co2); lv2++; va2 = T8P_L10_3 * lv2; co2 = T8P_CB2 + T8P_CI2 * lv2; anyBought = true;
      }
      while (rho > co1) {
        const ok = forceBase ? true : ((!prm.useC2C4 || co1 + prm.rC2C4 < co3) && (!prm.useC2C5 || co1 + prm.rC2C5 < co4));
        if (!ok) break;
        rho = t8pFSub2(rho, co1); lv1++; va1 = T8P_L10_2 * lv1; co1 = T8P_CB1 + T8P_CI1 * lv1; anyBought = true;
      }
      while (rho > co0) {
        const rMod = lv0 % 10;
        const ok = forceBase
          ? (co0 + T8P_L10_5PH[rMod] < (co1 < co3 ? co1 : co3))
          : prm.useLegacyC1
            ? (co0 + T8P_L10_5PH[rMod] + (prm.rC1C2 - 0.855) + shC1 < co1 && co0 + T8P_L10_5PH[rMod] + (prm.rC1C4 - 0.855) + shC1 < co3 &&
               (!prm.useC1C5 || co0 + T8P_L10_5PH[rMod] + (prm.rC1C5 - 0.855) + shC1 < co4) && (!prm.useC1C3 || co0 + T8P_L10_5PH[rMod] + (prm.rC1C3 - 0.855) + shC1 < co2))
            : (() => {
                const msh = prm.sM10C1 * T8P_MOD10[rMod];
                return (co0 + prm.rC1C2 - msh + shC1 < co1 && co0 + prm.rC1C4 - msh + shC1 < co3 &&
                  (!prm.useC1C5 || co0 + prm.rC1C5 - msh + shC1 < co4) && (!prm.useC1C3 || co0 + prm.rC1C3 - msh + shC1 < co2) &&
                  (prm.rC1Rho === 0 || co0 + prm.rC1Rho - msh + shC1 < rho));
              })();
        if (!ok) break;
        if (rec) { bv0Lv.push(lv0 + 1); bv0T.push(t); }
        rho = t8pFSub2(rho, co0);
        va0 = lv0 < T8P_LUT_SIZE - 1 ? T8P_LUT_C1[lv0 + 1] : t8pFAdd2(va0, T8P_L10_2 * Math.floor(lv0 / 10));
        lv0++; co0 = T8P_CB0 + T8P_CI0 * (lv0 - 1); anyBought = true;
      }
      if (anyBought) { refreshU(); jumpCheckTick = ticks; }
      else if (rho > nextBuyRho) {
        nextBuyRho = t8pCalcNextBuyRho(prm, forceBase, true, true, true, true, lv0, co0, co1, co2, co3, co4, vc3, vc4, vc5, rho, maxRho, lp);
        syncLinU();
      }
    }
  }

  const endState: T8PState = {
    lp, tm, fixedMaxM, e3, e4, e5, slow: slow ? { ...slow } : null,
    rho, maxRho, dt, t, ticks, maxTauH, pubT, pubRho, msTimer, phaseResetDone,
    lv0, lv1, lv2, lv3, lv4, co0, co1, co2, co3, co4, va0, va1, va2, va3, va4,
  };
  let uLv0 = lv0, uLv2 = lv2, uLv3 = lv3, uLv4 = lv4;
  for (let i = bv0T.length - 1; i >= 0; i--) if (bv0T[i] <= pubT) { uLv0 = bv0Lv[i]; break; }
  for (let i = bv2T.length - 1; i >= 0; i--) if (bv2T[i] <= pubT) { uLv2 = bv2Lv[i]; break; }
  for (let i = bv3T.length - 1; i >= 0; i--) if (bv3T[i] <= pubT) { uLv3 = bv3Lv[i]; break; }
  for (let i = bv4T.length - 1; i >= 0; i--) if (bv4T[i] <= pubT) { uLv4 = bv4Lv[i]; break; }
  return { tauH: maxTauH, pubRho, time: pubT, uLv0, uLv2, uLv3, uLv4, snaps, endState };
}

function t8pRunArm(
  lp: number, tm: number, p: Float64Array, act: T8PAct, tag: string,
  ddt: number, capRho: number, dt0: number, _floorTauHInit: number,
  initOverride: T8PState | null, sharedPctx: T8PPrefCtx
): T8PRes {
  const s0: T8PState = initOverride
    ? { ...initOverride, slow: initOverride.slow ? { ...initOverride.slow } : null }
    : t8pMakeInitState(lp, tm, dt0);
  const fixedMaxM = s0.fixedMaxM;
  const forceBase = Boolean(act.forceBase);
  const winC1 = forceBase ? 13 : T8P_CFG.capWinC1;
  const winC3 = forceBase ? 4 : T8P_CFG.capWinC3;
  const winC5 = forceBase ? 1 : T8P_CFG.capWinC5;
  const winC4 = forceBase ? 0 : T8P_CFG.capWinC4;
  const l10ddt = Math.log10(ddt);
  const inv3600 = 1 / 3600;
  const inv1p5 = 1 / 1.5;
  const ln10SlopeK = Math.LN10 * inv3600 * inv1p5;
  const basePrm = t8pBuildPrm(act, p);
  const dynActive = !forceBase && act.dynCont === 1 && T8P_SHEETS.length > 0 && T8P_ROUTER_W.length === 45;
  const endHardCap = basePrm.pubOffset !== 0 ? Math.min(capRho, lp + Math.max(1.85, 2.75 + basePrm.pubOffset)) : capRho;

  const unc = t8pRunUncapped(s0, p, act, forceBase, ddt, capRho, Infinity, sharedPctx);
  const origC1 = unc.uLv0, startC1 = winC1 > 0 ? Math.max(1, origC1 - winC1) : 1e9;
  const origC3 = unc.uLv2, startC3 = winC3 > 0 ? Math.max(1, origC3 - winC3) : 1e9;
  const origC5 = unc.uLv4, startC5 = winC5 > 0 ? Math.max(1, origC5 - winC5) : 1e9;
  const origC4 = unc.uLv3, startC4 = winC4 > 0 ? Math.max(1, origC4 - winC4) : 1e9;

  let ckpt = s0;
  for (let i = unc.snaps.length - 1; i >= 0; i--) {
    const st = unc.snaps[i];
    if (st.lv0 < startC1 && st.lv2 < startC3 && st.lv4 < startC5 && (winC4 === 0 || st.lv3 < startC4)) {
      ckpt = st; break;
    }
  }

  let best: T8PRes = { tauH: unc.tauH, pubRho: unc.pubRho, time: unc.time, c1: origC1, c3: origC3, c4: origC4, c5: origC5, tag };

  function runBranch(st: T8PState, sb0: boolean, sb2: boolean, sb4: boolean, sb3: boolean) {
    let rho = st.rho, maxRho = st.maxRho, dt = st.dt, t = st.t, ticks = st.ticks;
    let maxTauH = st.maxTauH, pubT = st.pubT, pubRho = st.pubRho;
    let msTimer = st.msTimer, phaseResetDone = st.phaseResetDone;
    let lv0 = st.lv0, lv1 = st.lv1, lv2 = st.lv2, lv3 = st.lv3, lv4 = st.lv4;
    let co0 = st.co0, co1 = st.co1, co2 = st.co2, co3 = st.co3, co4 = st.co4;
    let va0 = st.va0, va1 = st.va1, va2 = st.va2, va3 = st.va3, va4 = st.va4;
    let e3 = st.e3, e4 = st.e4, e5 = st.e5;
    const slow = st.slow ? { ...st.slow } : null;
    let l10dt = Math.log10(dt);
    const dynState = dynActive ? t8pMakeDynRunner(lp, p, act, maxRho) : null;
    let prm: T8PPrm = dynState ? dynState.prm : basePrm;

    let vc3 = va2 * e3, vc4 = va3 * e4, vc5 = va4 * e5;
    let vMax = 0, w3L = 1, w4L = 1, w5L = 1, baseRate = 0, nextBuyRho = co1;
    let prevLv2 = -1, prevLv3 = -1, prevLv4 = -1;
    const calcEffP = (): number => {
      let ep = prm.msPeriod;
      if (!forceBase) {
        if (prm.msRecDelta !== 0 && maxRho < lp) ep += prm.msRecDelta;
        if (prm.msC5Slope !== 0) {
          const d5 = vc5 - (vc4 > vc3 ? vc4 : vc3);
          ep += prm.msC5Slope * (d5 < -1.0 ? -1.0 : d5 > 1.0 ? 1.0 : d5);
        }
        ep = Math.round(ep);
        if (ep < 1) ep = 1; else if (ep >= T8P_ROSS_MAX) ep = T8P_ROSS_MAX - 1;
      }
      return ep;
    };
    let effP = 335;
    let slot: T8PPrefSlot | null = null;
    let rhoRef = 0, xLin = 0, xMax = 0, xBuy = Infinity, xNeed = Infinity, needSlope = 0;
    let xEndCap = Infinity, xSw = Infinity, xLp = Infinity, rateScale = 0;
    const syncLin = () => {
      if (!fixedMaxM || rho === -Infinity) { xLin = -1; return; }
      rhoRef = rho; xLin = 1.0;
      const dMax = maxRho - rhoRef; xMax = dMax <= 0 ? 1.0 : (dMax < 300 ? 10 ** dMax : Infinity);
      const dBuy = nextBuyRho - rhoRef; xBuy = dBuy < 300 ? (dBuy < -300 ? 0 : 10 ** dBuy) : Infinity;
      const dCap = endHardCap - rhoRef; xEndCap = dCap < 300 ? (dCap < -300 ? 0 : 10 ** dCap) : Infinity;
      const swR = dynState ? dynState.nextSwitchRho : Infinity;
      const dSw = swR - rhoRef; xSw = dSw < 300 ? (dSw < -300 ? 0 : 10 ** dSw) : Infinity;
      const dLp = lp - rhoRef; xLp = dLp < 300 ? (dLp < -300 ? 0 : 10 ** dLp) : Infinity;
      if (pubRho < 8) { xNeed = 0; needSlope = 0; }
      else {
        const dNeed = (lp + maxTauH * (t * inv3600)) - rhoRef;
        xNeed = dNeed < 300 ? (dNeed < -300 ? 0 : 10 ** dNeed) : Infinity;
        needSlope = maxTauH * ln10SlopeK;
      }
      rateScale = 10 ** (baseRate - rhoRef);
    };
    const refreshCache = () => {
      vc3 = va2 * e3; vc4 = va3 * e4; vc5 = va4 * e5;
      if (lv2 !== prevLv2 || lv3 !== prevLv3 || lv4 !== prevLv4) {
        prevLv2 = lv2; prevLv3 = lv3; prevLv4 = lv4;
        vMax = vc3 > vc4 ? (vc3 > vc5 ? vc3 : vc5) : (vc4 > vc5 ? vc4 : vc5);
        w3L = 10 ** (vc3 - vMax); w4L = 10 ** (vc4 - vMax); w5L = 10 ** (vc5 - vMax);
      }
      baseRate = tm + va0 + va1 + vMax * 0.5 - 2;
      nextBuyRho = t8pCalcNextBuyRho(prm, forceBase, sb0, sb2, sb3, sb4, lv0, co0, co1, co2, co3, co4, vc3, vc4, vc5, rho, maxRho, lp);
      effP = calcEffP();
      if (fixedMaxM) slot = t8pEnsurePref(sharedPctx, effP, w3L, w4L, w5L, lv2, lv3, lv4, maxRho >= lp - 6);
      syncLin();
    };
    refreshCache();
    let wasBelowLp = maxRho < lp;
    let jumpCheckTick = 0;

    while (!(pubRho >= 8 && (maxRho >= endHardCap || t > pubT * 2))) {
      if (!global.simulating) break;
      if (fixedMaxM && msTimer < effP && pubRho >= 8 && maxRho < lp - 0.05) {
        const swRho = dynState ? dynState.nextSwitchRho : Infinity;
        const rstRho = (!forceBase && !phaseResetDone && prm.msResetRhoOff < 100) ? (lp + prm.msResetRhoOff) : Infinity;
        let stopRho = lp - 0.05;
        if (nextBuyRho < stopRho) stopRho = nextBuyRho;
        if (swRho < stopRho) stopRho = swRho;
        if (rstRho < stopRho) stopRho = rstRho;
        if (endHardCap < stopRho) stopRho = endHardCap;
        if (rho < stopRho - 1e-6) {
          const jmp = t8pFindMaxSafeJump(slot!, msTimer, rho, baseRate, dt, stopRho);
          if (jmp.N >= 4) {
            rho = t8pFAdd2(rho, baseRate + Math.log10(dt * jmp.sumFactor));
            if (rho > maxRho) maxRho = rho;
            if (slot!.pt.ddtM1 <= 1e-12) {
              t += (dt * inv1p5) * jmp.N;
            } else {
              const ddtN = Math.exp(jmp.N * slot!.pt.lnDdt);
              t += (dt * inv1p5) * ((ddtN - 1.0) / slot!.pt.ddtM1);
              dt *= ddtN; l10dt = Math.log10(dt);
            }
            ticks += jmp.N; msTimer = (msTimer + jmp.N) % effP;
            const thJ = (maxRho - lp) / (t * inv3600);
            if (maxTauH < thJ || pubRho < 8) { maxTauH = thJ; pubT = t; pubRho = maxRho; }
            syncLin(); continue;
          }
        }
      }

      if (fixedMaxM && msTimer < effP && pubRho >= 8 && maxRho >= lp && ticks >= jumpCheckTick && (!dynState || dynState.nextSwitchRho === Infinity) && (forceBase || phaseResetDone || prm.msResetRhoOff >= 100)) {
        if (rho >= nextBuyRho - 1e-6) {
          nextBuyRho = t8pCalcNextBuyRho(prm, forceBase, sb0, sb2, sb3, sb4, lv0, co0, co1, co2, co3, co4, vc3, vc4, vc5, rho, maxRho, lp);
          syncLin();
        }
        const remSec = 2 * pubT - t;
        if (remSec > 0) {
          const sl = slot!;
          const linDdt = sl.pt.ddtM1 <= 1e-12;
          const Nrem = linDdt
            ? Math.ceil((1.5 * remSec) / dt)
            : Math.ceil(Math.log(1.0 + (1.5 * remSec * sl.pt.ddtM1) / dt) / sl.pt.lnDdt);
          if (t > pubT && Nrem >= 1 && Nrem <= 60000) {
            const sfEnd = t8pExactSumFactorN(sl, msTimer, Nrem);
            const rhoEnd = t8pFAdd2(rho, baseRate + Math.log10(dt * sfEnd));
            if (rhoEnd < nextBuyRho - 1e-9 && rhoEnd < endHardCap - 1e-9) {
              const topRho = rhoEnd > maxRho ? rhoEnd : maxRho;
              if ((topRho - lp) / (t * inv3600) <= maxTauH) break;
            }
          }
          const stopR = nextBuyRho < endHardCap ? nextBuyRho : endHardCap;
          if (rho < stopR - 1e-6) {
            const jmp = t8pFindMaxSafeJump(sl, msTimer, rho, baseRate, dt, stopR);
            const nMaxTime = Nrem > 1 ? Nrem - 1 : 0;
            const nSafe = jmp.N < nMaxTime ? jmp.N : nMaxTime;
            if (nSafe >= 8) {
              const sfSafe = nSafe === jmp.N ? jmp.sumFactor : t8pExactSumFactorN(sl, msTimer, nSafe);
              const rhoSafe = t8pFAdd2(rho, baseRate + Math.log10(dt * sfSafe));
              const topSafe = rhoSafe > maxRho ? rhoSafe : maxRho;
              if (t > pubT && (topSafe - lp) / (t * inv3600) <= maxTauH) {
                rho = rhoSafe; if (rho > maxRho) maxRho = rho;
                if (linDdt) {
                  t += (dt * inv1p5) * nSafe;
                } else {
                  const ddtN = Math.exp(nSafe * sl.pt.lnDdt);
                  t += (dt * inv1p5) * ((ddtN - 1.0) / sl.pt.ddtM1);
                  dt *= ddtN; l10dt = Math.log10(dt);
                }
                ticks += nSafe; msTimer = (msTimer + nSafe) % effP;
                jumpCheckTick = ticks; syncLin(); continue;
              }
              if (nSafe >= effP) {
                const tSafe = linDdt
                  ? t + (dt * inv1p5) * nSafe
                  : t + (dt * inv1p5) * ((Math.exp(nSafe * sl.pt.lnDdt) - 1.0) / sl.pt.ddtM1);
                const thSafe = (topSafe - lp) / (tSafe * inv3600);
                const refTauH = thSafe > maxTauH ? thSafe : maxTauH;
                let jumped = false;
                if (nSafe >= 2 * effP) {
                  const nTry = nSafe - effP;
                  const sfTry = t8pExactSumFactorN(sl, msTimer, nTry);
                  const rhoTry = t8pFAdd2(rho, baseRate + Math.log10(dt * sfTry));
                  const topTry = rhoTry > maxRho ? rhoTry : maxRho;
                  if ((topTry - lp) / (t * inv3600) <= refTauH) {
                    rho = rhoTry; if (rho > maxRho) maxRho = rho;
                    if (linDdt) {
                      t += (dt * inv1p5) * nTry;
                    } else {
                      const ddtN = Math.exp(nTry * sl.pt.lnDdt);
                      t += (dt * inv1p5) * ((ddtN - 1.0) / sl.pt.ddtM1);
                      dt *= ddtN; l10dt = Math.log10(dt);
                    }
                    ticks += nTry; msTimer = (msTimer + nTry) % effP;
                    jumpCheckTick = ticks; syncLin(); jumped = true;
                  }
                }
                if (!jumped) {
                  const sfCyc = t8pExactSumFactorN(sl, msTimer, effP);
                  const rhoCyc = t8pFAdd2(rho, baseRate + Math.log10(dt * sfCyc));
                  const topCyc = rhoCyc > maxRho ? rhoCyc : maxRho;
                  if ((topCyc - lp) / (t * inv3600) <= refTauH) {
                    rho = rhoCyc; if (rho > maxRho) maxRho = rho;
                    if (linDdt) {
                      t += (dt * inv1p5) * effP;
                    } else {
                      t += (dt * inv1p5) * ((sl.R - 1.0) / sl.pt.ddtM1);
                      dt *= sl.R; l10dt = Math.log10(dt);
                    }
                    ticks += effP; jumpCheckTick = ticks; syncLin(); jumped = true;
                  }
                }
                if (jumped) continue;
              }
            }
          }
        }
        jumpCheckTick = ticks + 64;
      }

      if (fixedMaxM && msTimer < effP && xLin > 0 && (forceBase || phaseResetDone || prm.msResetRhoOff >= 100)) {
        let rad = slot!.rad;
        let tLimit = (!wasBelowLp && pubRho >= 8) ? pubT * 2 : Infinity;
        let stopTick = !wasBelowLp ? jumpCheckTick : ticks + 4096;
        if (stopTick <= ticks) stopTick = ticks + 64;
        while (ticks < stopTick && t <= tLimit) {
          xLin += dt * rateScale * rad[msTimer];
          msTimer++;
          if (msTimer >= effP) msTimer = 0;
          t += dt * inv1p5;
          if (!wasBelowLp) xNeed *= (1.0 + needSlope * dt);
          dt *= ddt;
          ticks++;
          if (xLin > xMax) {
            xMax = xLin;
            if ((!wasBelowLp && xMax > xNeed) || xMax >= xEndCap || xMax >= xSw || (wasBelowLp && xMax >= xLp)) {
              rho = rhoRef + Math.log10(xLin);
              maxRho = rho;
              if (wasBelowLp && maxRho >= lp) {
                wasBelowLp = false;
                const newP = calcEffP();
                if (newP !== effP) { effP = newP; slot = t8pEnsurePref(sharedPctx, effP, w3L, w4L, w5L, lv2, lv3, lv4, true); rad = slot.rad; if (msTimer >= effP) break; }
              }
              const th = (maxRho - lp) / (t * inv3600);
              if (maxTauH < th || pubRho < 8 || maxRho >= endHardCap) {
                maxTauH = th; pubT = t; pubRho = maxRho;
                if (!wasBelowLp && pubRho >= 8) {
                  xNeed = xLin * (1.0 - 1e-13);
                  needSlope = maxTauH * ln10SlopeK;
                  tLimit = pubT * 2;
                }
              } else if (!wasBelowLp) {
                const dN = (lp + maxTauH * (t * inv3600)) - rhoRef;
                xNeed = dN < 300 ? (dN < -300 ? 0 : 10 ** dN) : Infinity;
              }
              if (xMax >= xEndCap || xMax >= xSw) break;
            }
          }
          if (xLin > xBuy || xLin > 1e8) break;
        }
        rho = rhoRef + Math.log10(xLin);
        if (rho > maxRho) maxRho = rho;
        if (wasBelowLp) {
          const thE = (maxRho - lp) / (t * inv3600);
          if (maxTauH < thE || pubRho < 8) { maxTauH = thE; pubT = t; pubRho = maxRho; }
        }
        l10dt = Math.log10(dt);
        if (dynState && maxRho >= dynState.nextSwitchRho) { dynState.sync(maxRho); prm = dynState.prm; refreshCache(); }
        else if (xLin > 1e8) syncLin();
      } else {
        if (!forceBase && !phaseResetDone && prm.msResetRhoOff < 100 && maxRho >= lp + prm.msResetRhoOff) {
          phaseResetDone = true; msTimer = 0;
          if (slow) { slow.msTimer = 0; slow.x = T8P_DEF_STATES[slow.m0][0]; slow.y = T8P_DEF_STATES[slow.m0][1]; slow.z = T8P_DEF_STATES[slow.m0][2]; }
        }
        let rhodot: number;
        if (fixedMaxM) {
          const k = msTimer; msTimer++; if (msTimer >= effP) msTimer = 0;
          rhodot = l10dt + baseRate + 0.5 * Math.log10(w3L * T8P_ROSS_DX2[k] + w4L * T8P_ROSS_DY2[k] + w5L * T8P_ROSS_DZ2[k]);
        } else {
          slow!.msPeriod = prm.msPeriod;
          const [ldx2, ldy2, ldz2] = t8pStepSlow(slow!);
          rhodot = l10dt + tm + va0 + va1 + t8pFAdd3(vc3 + ldx2, vc4 + ldy2, vc5 + ldz2) * 0.5 - 2;
        }
        rho = t8pFAdd2(rho, rhodot);
        if (rho > maxRho) {
          maxRho = rho;
          if (wasBelowLp && maxRho >= lp) { wasBelowLp = false; effP = calcEffP(); if (fixedMaxM) slot = t8pEnsurePref(sharedPctx, effP, w3L, w4L, w5L, lv2, lv3, lv4, true); }
        }
        if (dynState && maxRho >= dynState.nextSwitchRho) { dynState.sync(maxRho); prm = dynState.prm; refreshCache(); }
        t += dt * inv1p5; dt *= ddt; ticks++;
        if ((ticks & 511) === 0) l10dt = Math.log10(dt); else l10dt += l10ddt;
        const th = (maxRho - lp) / (t * inv3600);
        if (maxTauH < th || pubRho < 8 || maxRho >= endHardCap) { maxTauH = th; pubT = t; pubRho = maxRho; jumpCheckTick = ticks + 1; }
        if (!fixedMaxM) {
          const nm = t8pMilestones(maxRho > lp ? maxRho : lp);
          if (nm[0] !== slow!.m0) { slow!.m0 = nm[0]; slow!.x = T8P_DEF_STATES[nm[0]][0]; slow!.y = T8P_DEF_STATES[nm[0]][1]; slow!.z = T8P_DEF_STATES[nm[0]][2]; }
          const ne3 = 1 + 0.05 * nm[1], ne4 = 1 + 0.05 * nm[2], ne5 = 1 + 0.05 * nm[3];
          if (ne3 !== e3 || ne4 !== e4 || ne5 !== e5) { e3 = ne3; e4 = ne4; e5 = ne5; prevLv2 = -1; refreshCache(); }
        } else if (xLin <= 0 && rho !== -Infinity) {
          syncLin();
        }
      }

      if (rho > nextBuyRho) {
        let shC1 = 0, shC3 = 0, shC4 = 0, shC5 = 0;
        if (prm.hasDyn) {
          let curAC3Sh = prm.aC3Share, curAC4Sh = prm.aC4Share, curAC5Sh = prm.aC5Share;
          if (prm.useRRS) {
            const rRaw = rho < 220.0 ? 220.0 : (rho > 1200.0 ? 1200.0 : rho);
            const uLo = rRaw < 500.0 ? (500.0 - rRaw) / 250.0 : 0.0;
            const uHi = rRaw > 700.0 ? (rRaw - 700.0) / 300.0 : 0.0;
            shC1 += prm.eKC1Lo * uLo + prm.eKC1Hi * uHi;
            shC3 += prm.eKC3Lo * uLo + prm.eKC3Hi * uHi;
            shC4 += prm.eKC4Lo * uLo + prm.eKC4Hi * uHi;
            shC5 += prm.eKC5Lo * uLo + prm.eKC5Hi * uHi;
            const dSh = prm.eKShLo * uLo + prm.eKShHi * uHi;
            curAC3Sh += dSh; curAC5Sh += dSh;
          }
          if (curAC3Sh !== 0 || curAC4Sh !== 0 || curAC5Sh !== 0 || prm.aC3Gain !== 0 || prm.aC5Gain !== 0) {
            const t3 = vc3 + T8P_LOG_MEAN_DX2, t4 = vc4 + T8P_LOG_MEAN_DY2, t5 = vc5 + T8P_LOG_MEAN_DZ2;
            const tSum = t8pFAdd3(t3, t4, t5);
            const w3 = 10 ** Math.max(-30, t3 - tSum), w4 = 10 ** Math.max(-30, t4 - tSum), w5 = 10 ** Math.max(-30, t5 - tSum);
            if (curAC3Sh !== 0) shC3 += curAC3Sh * (0.33 - w3);
            if (curAC4Sh !== 0) shC4 += curAC4Sh * (0.45 - w4);
            if (curAC5Sh !== 0) shC5 += curAC5Sh * (0.22 - w5);
            if (prm.aC3Gain !== 0) shC3 += prm.aC3Gain * (0.12 - 0.5 * Math.log10(1 + 2.5373 * w3));
            if (prm.aC5Gain !== 0) shC5 += prm.aC5Gain * (0.18 - 0.5 * Math.log10(1 + 8.3728 * w5));
          }
          if (prm.aC1RemC2 !== 0 || prm.aC3RemC2 !== 0 || prm.aC4RemC2 !== 0 || prm.aC5RemC2 !== 0) {
            const r2 = co1 - rho; const rc2 = r2 <= 0 ? 0 : (r2 > prm.remCap ? prm.remCap : r2);
            shC1 += prm.aC1RemC2 * rc2; shC3 += prm.aC3RemC2 * rc2; shC4 += prm.aC4RemC2 * rc2; shC5 += prm.aC5RemC2 * rc2;
          }
          if (prm.aC1RemC4 !== 0 || prm.aC3RemC4 !== 0 || prm.aC5RemC4 !== 0) {
            const r4 = co3 - rho; const rc4 = r4 <= 0 ? 0 : (r4 > prm.remCap ? prm.remCap : r4);
            shC1 += prm.aC1RemC4 * rc4; shC3 += prm.aC3RemC4 * rc4; shC5 += prm.aC5RemC4 * rc4;
          }
          if (prm.aC1RemC5 !== 0 || prm.aC3RemC5 !== 0) {
            const r5 = co4 - rho; const rc5 = r5 <= 0 ? 0 : (r5 > prm.remCap ? prm.remCap : r5);
            shC1 += prm.aC1RemC5 * rc5; shC3 += prm.aC3RemC5 * rc5;
          }
          if (prm.gC1Rec !== 0 || prm.gC3Rec !== 0 || prm.gC4Rec !== 0 || prm.gC5Rec !== 0) {
            const dr = (lp - maxRho) * 0.1; const uRec = dr < 0 ? 0 : (dr > 1 ? 1 : dr);
            shC1 += prm.gC1Rec * uRec; shC3 += prm.gC3Rec * uRec; shC4 += prm.gC4Rec * uRec; shC5 += prm.gC5Rec * uRec;
          }
          if (prm.kC1Pub !== 0 || prm.kC3Pub !== 0 || prm.kC4Pub !== 0 || prm.kC5Pub !== 0 || prm.qC1Pub !== 0) {
            const dp = (maxRho - lp) / 3.0; const uPub = dp < 0 ? 0 : (dp > 1 ? 1 : dp);
            shC1 += prm.kC1Pub * uPub + prm.qC1Pub * uPub * uPub;
            shC3 += prm.kC3Pub * uPub; shC4 += prm.kC4Pub * uPub; shC5 += prm.kC5Pub * uPub;
          }
        }
        let sf0 = false, sf2 = false, sf4 = false, sf3 = false, anyBought = false;
        while (sb4 && rho > co4) {
          const ok = forceBase
            ? (co4 + T8P_L10_2P5 < (co1 < co3 ? co1 : co3))
            : (co4 + prm.rC5C2 + shC5 < co1 && co4 + prm.rC5C4 + shC5 < co3 && (prm.rC5Rho === 0 || co4 + prm.rC5Rho + shC5 < rho));
          if (!ok) break;
          rho = t8pFSub2(rho, co4); lv4++; va4 = T8P_L10_7 * lv4; co4 = T8P_CB4 + T8P_CI4 * lv4; anyBought = true;
          if (lv4 >= startC5) { if (lv4 >= origC5) sb4 = false; else sf4 = true; }
        }
        while (sb3 && rho > co3) {
          const ok = forceBase
            ? true
            : ((!prm.useC4C2 || co3 + prm.rC4C2 + shC4 < co1) && (!prm.useC4C5 || co3 + prm.rC4C5 + shC4 < co4) && (prm.rC4Rho === 0 || co3 + prm.rC4Rho + shC4 < rho));
          if (!ok) break;
          rho = t8pFSub2(rho, co3); lv3++; va3 = T8P_L10_5 * lv3; co3 = T8P_CB3 + T8P_CI3 * lv3; anyBought = true;
          if (winC4 > 0 && lv3 >= startC4) { if (lv3 >= origC4) sb3 = false; else sf3 = true; }
        }
        while (sb2 && rho > co2) {
          const ok = forceBase
            ? (co2 + T8P_L10_2P5 < (co1 < co3 ? co1 : co3))
            : (co2 + prm.rC3C2 + shC3 < co1 && co2 + prm.rC3C4 + shC3 < co3 && (!prm.useC3C5 || co2 + prm.rC3C5 + shC3 < co4) && (prm.rC3Rho === 0 || co2 + prm.rC3Rho + shC3 < rho));
          if (!ok) break;
          rho = t8pFSub2(rho, co2); lv2++; va2 = T8P_L10_3 * lv2; co2 = T8P_CB2 + T8P_CI2 * lv2; anyBought = true;
          if (lv2 >= startC3) { if (lv2 >= origC3) sb2 = false; else sf2 = true; }
        }
        while (rho > co1) {
          const ok = forceBase ? true : ((!prm.useC2C4 || co1 + prm.rC2C4 < co3) && (!prm.useC2C5 || co1 + prm.rC2C5 < co4));
          if (!ok) break;
          rho = t8pFSub2(rho, co1); lv1++; va1 = T8P_L10_2 * lv1; co1 = T8P_CB1 + T8P_CI1 * lv1; anyBought = true;
        }
        while (sb0 && rho > co0) {
          const rMod = lv0 % 10;
          const ok = forceBase
            ? (co0 + T8P_L10_5PH[rMod] < (co1 < co3 ? co1 : co3))
            : prm.useLegacyC1
              ? (co0 + T8P_L10_5PH[rMod] + (prm.rC1C2 - 0.855) + shC1 < co1 && co0 + T8P_L10_5PH[rMod] + (prm.rC1C4 - 0.855) + shC1 < co3 &&
                 (!prm.useC1C5 || co0 + T8P_L10_5PH[rMod] + (prm.rC1C5 - 0.855) + shC1 < co4) && (!prm.useC1C3 || co0 + T8P_L10_5PH[rMod] + (prm.rC1C3 - 0.855) + shC1 < co2))
              : (() => {
                  const msh = prm.sM10C1 * T8P_MOD10[rMod];
                  return (co0 + prm.rC1C2 - msh + shC1 < co1 && co0 + prm.rC1C4 - msh + shC1 < co3 &&
                    (!prm.useC1C5 || co0 + prm.rC1C5 - msh + shC1 < co4) && (!prm.useC1C3 || co0 + prm.rC1C3 - msh + shC1 < co2) &&
                    (prm.rC1Rho === 0 || co0 + prm.rC1Rho - msh + shC1 < rho));
                })();
          if (!ok) break;
          rho = t8pFSub2(rho, co0);
          va0 = lv0 < T8P_LUT_SIZE - 1 ? T8P_LUT_C1[lv0 + 1] : t8pFAdd2(va0, T8P_L10_2 * Math.floor(lv0 / 10));
          lv0++; co0 = T8P_CB0 + T8P_CI0 * (lv0 - 1); anyBought = true;
          if (lv0 >= startC1) { if (lv0 >= origC1) sb0 = false; else sf0 = true; }
        }
        if (anyBought) { refreshCache(); jumpCheckTick = ticks; }
        else if (rho > nextBuyRho) {
          nextBuyRho = t8pCalcNextBuyRho(prm, forceBase, sb0, sb2, sb3, sb4, lv0, co0, co1, co2, co3, co4, vc3, vc4, vc5, rho, maxRho, lp);
          syncLin();
        }
        if (sf0 || sf2 || sf4 || sf3) {
          const curSt: T8PState = {
            lp, tm, fixedMaxM, e3, e4, e5, slow: slow ? { ...slow } : null,
            rho, maxRho, dt, t, ticks, maxTauH, pubT, pubRho, msTimer, phaseResetDone,
            lv0, lv1, lv2, lv3, lv4, co0, co1, co2, co3, co4, va0, va1, va2, va3, va4,
          };
          if (sf0) runBranch(curSt, false, sb2, sb4, sb3);
          if (sf2) runBranch(curSt, sb0, false, sb4, sb3);
          if (sf4) runBranch(curSt, sb0, sb2, false, sb3);
          if (sf3) runBranch(curSt, sb0, sb2, sb4, false);
        }
      }
    }
    if (maxTauH > best.tauH) {
      best = { tauH: maxTauH, pubRho, time: pubT, c1: lv0, c3: lv2, c4: lv3, c5: lv4, tag };
    }
  }

  runBranch(ckpt, true, true, true, true);
  return best;
}

function t8pCanonKey(act: T8PAct): string {
  const keys = Object.keys(act).sort();
  if (keys.length === 0) return "{}";
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + JSON.stringify((act as Record<string, unknown>)[k])).join(",") + "}";
}

async function simT8Pacov1(data: theoryData<theory>): Promise<simResult<theory>> {
  const lp = converter.convertTo(data.input, "rho", data.sigma);
  const capRho = data.cap ? converter.convertTo(data.cap, "rho", data.sigma) : Infinity;
  const dt0 = data.settings.dt;
  const ddt = data.settings.ddt;
  const tm = lp < 8 ? getR9multiplier(data.sigma) : converter.convertTo({ valueType: "rho", value: lp }, "multiplier", data.sigma);
  const p = t8pEvalSpline(lp);

  const finalists: { act: T8PAct; tag: string }[] = [];
  const seen = new Set<string>();
  const pushU = (act: T8PAct, tag: string) => {
    const k = t8pCanonKey(act);
    if (!seen.has(k)) { seen.add(k); finalists.push({ act, tag }); }
  };

  if (T8P_CFG.t2Mode === "cont_sheets" && T8P_SHEETS.length > 0 && T8P_ROUTER_W.length === 45) {
    const sc = t8pScoreSheets(lp);
    const order = Array.from({ length: sc.length }, (_, i) => i).sort((a, b) => sc[b] - sc[a]);
    const nStat = Math.min(T8P_CFG.t2TopStat, order.length);
    const nDyn = Math.min(T8P_CFG.t2TopDyn, order.length);
    for (let i = 0; i < nStat; i++) pushU(t8pEvalSheetAct(order[i], lp), `cs${order[i]}`);
    for (let i = 0; i < nDyn; i++) {
      const shAct = t8pEvalSheetAct(order[i], lp);
      pushU({ ...shAct, dynCont: 1, recShift: T8P_CFG.t2DynRecShift, switchOff: T8P_CFG.t2DynSwitchOff }, `cd${order[i]}`);
    }
  } else {
    for (let i = 0; i < Math.min(T8P_CFG.mfTopK, T8P_MENU.length); i++) pushU(T8P_MENU[i], `m${i}`);
  }

  let best: T8PRes = { tauH: -Infinity, pubRho: lp, time: 1, c1: 1, c3: 0, c4: 0, c5: 0, tag: "init" };
  const pubPctx = t8pMakePrefCtx(ddt);
  const maybeYield = async (): Promise<boolean> => {
    if (!global.simulating) return false;
    const now = performance.now();
    if (now - t8pLastYield > 50) {
      t8pLastYield = now;
      await sleep(0);
      if (!global.simulating) return false;
    }
    return true;
  };
  let sharedDynInit: T8PState | null = null;
  const dynFinalists = finalists.filter((f) => f.act.dynCont === 1);
  if (dynFinalists.length >= 2 && lp >= 25) {
    if (!(await maybeYield())) return defaultResult();
    const s0 = t8pMakeInitState(lp, tm, dt0);
    const swStop = Math.min(lp + T8P_CFG.t2DynSwitchOff - 0.05, lp - 5.2);
    if (swStop > 10) {
      sharedDynInit = t8pRunUncapped(s0, p, dynFinalists[0].act, false, ddt, capRho, swStop, pubPctx).endState;
      if (!global.simulating) return defaultResult();
    }
  }

  for (const f of finalists) {
    if (!(await maybeYield())) return defaultResult();
    const initOv = f.act.dynCont === 1 ? sharedDynInit : null;
    const r = t8pRunArm(lp, tm, p, f.act, f.tag, ddt, capRho, dt0, best.tauH, initOv, pubPctx);
    if (!global.simulating) return defaultResult();
    if (r.tauH > best.tauH) best = r;
  }
  if (T8P_CFG.anchorBase) {
    if (!(await maybeYield())) return defaultResult();
    const anc = t8pRunArm(lp, tm, p, { forceBase: true }, "base", ddt, capRho, dt0, best.tauH, null, pubPctx);
    if (!global.simulating) return defaultResult();
    if (anc.tauH > best.tauH) best = anc;
  }

  const startTau = converter.convertTo(data.input, "tau", data.sigma);
  const pubTau = converter.convertTo({ valueType: "rho", value: best.pubRho }, "tau", data.sigma);
  const pubTotMult = best.pubRho < 8 ? getR9multiplier(data.sigma) : converter.convertTo({ valueType: "rho", value: best.pubRho }, "multiplier", data.sigma);
  return {
    theory: "T8",
    sigma: data.sigma,
    lastPubTau: startTau,
    lastPubRho: lp,
    pubPointTau: pubTau,
    pubPointRho: best.pubRho,
    deltaTau: pubTau - startTau,
    pubMulti: 10 ** (pubTotMult - tm),
    strat: `T8pacov1 [${best.tag}] c1:${best.c1} c3:${best.c3} c4:${best.c4} c5:${best.c5}`,
    tauH: best.tauH,
    time: best.time,
    boughtVars: [],
  };
}
// === T8PACOV1_GENERATED_END ===
