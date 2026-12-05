export type DouZeroRole = 'landlord' | 'landlord_up' | 'landlord_down';
export type DouZeroObjective = 'WP' | 'ADP';

export const DF16_MAGIC = 0x36314644; // "DF16" little-endian
export const DF16_VERSION = 1;

const ROLE_BY_ID: Record<number, DouZeroRole> = {
  0: 'landlord',
  1: 'landlord_up',
  2: 'landlord_down',
};

const OBJECTIVE_BY_ID: Record<number, DouZeroObjective> = {
  0: 'WP',
  1: 'ADP',
};

const HIDDEN_DIM = 512;
const LSTM_IN = 162;
const LSTM_HIDDEN = 128;
const ACTION_DIM = 54;

export interface DouZeroModel {
  role: DouZeroRole;
  objective: DouZeroObjective;
  xDim: number;
  stateDim: number;
  lstmW: Float32Array; // [512 * 162]
  lstmR: Float32Array; // [512 * 128]
  lstmB: Float32Array; // [512]
  w1State: Float32Array; // [512 * (128 + stateDim)] row-major
  w1ActionT: Float32Array; // [54 * 512] input-major
  b1: Float32Array; // [512]
  w2T: Float32Array; // [512 * 512] input-major
  b2: Float32Array; // [512]
  w3T: Float32Array; // [512 * 512] input-major
  b3: Float32Array; // [512]
  w4T: Float32Array; // [512 * 512] input-major
  b4: Float32Array; // [512]
  w5T: Float32Array; // [512 * 512] input-major
  b5: Float32Array; // [512]
  w6: Float32Array; // [512]
  b6: number;
}

/** Wide-clip raw Q for candidate ranking without destroying ADP bomb-multiplier scale. */
export function normalizeDouZeroRankingQ(rawQ: number, objective: DouZeroObjective): number {
  return objective === 'ADP'
    ? Math.max(-16, Math.min(16, rawQ))
    : Math.max(-1, Math.min(1, rawQ));
}

/** Map raw DouZero Q into calibrated win-advantage value in [-1, 1] for saturation gating & win-rate display. */
export function douZeroQToWinValue(
  rawQ: number,
  objective: DouZeroObjective,
  currentBombs = 0,
): number {
  if (objective === 'WP') {
    return Math.max(-1, Math.min(1, rawQ));
  }
  const mult = Math.pow(2, Math.max(0, Math.min(8, currentBombs)));
  return Math.tanh((1.4 * rawQ) / mult);
}

/** Map raw DouZero Q into calibrated win probability in [0.01, 0.99]. */
export function douZeroQToWinProb(
  rawQ: number,
  objective: DouZeroObjective,
  currentBombs = 0,
): number {
  const winVal = douZeroQToWinValue(rawQ, objective, currentBombs);
  return Math.max(0.01, Math.min(0.99, (winVal + 1) / 2));
}

const IS_LITTLE_ENDIAN = (() => {
  const buf = new ArrayBuffer(2);
  new DataView(buf).setUint16(0, 0x0102, true);
  return new Uint8Array(buf)[0] === 0x02;
})();

let fp16Lut: Float32Array | null = null;

function getFp16Lut(): Float32Array {
  if (fp16Lut) return fp16Lut;
  const lut = new Float32Array(65536);
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  for (let h = 0; h < 65536; h++) {
    const sign = (h & 0x8000) << 16;
    const exp = (h >>> 10) & 0x1f;
    const mant = h & 0x03ff;
    let bits: number;
    if (exp === 0) {
      if (mant === 0) {
        bits = sign;
      } else {
        let m = mant;
        let e = -1;
        do {
          e++;
          m <<= 1;
        } while ((m & 0x0400) === 0);
        m &= 0x03ff;
        bits = sign | ((127 - 15 - e) << 23) | (m << 13);
      }
    } else if (exp === 31) {
      bits = sign | 0x7f800000 | (mant << 13);
    } else {
      bits = sign | ((exp - 15 + 127) << 23) | (mant << 13);
    }
    u32[0] = bits;
    lut[h] = f32[0];
  }
  fp16Lut = lut;
  return lut;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

function transposeSquare512(srcRowMajor: Float32Array): Float32Array {
  const out = new Float32Array(HIDDEN_DIM * HIDDEN_DIM);
  for (let r = 0; r < HIDDEN_DIM; r++) {
    const srcBase = r * HIDDEN_DIM;
    for (let c = 0; c < HIDDEN_DIM; c++) {
      out[c * HIDDEN_DIM + r] = srcRowMajor[srcBase + c];
    }
  }
  return out;
}

/**
 * Parse a `.df16` binary buffer into an optimized, ready-to-run DouZeroModel.
 */
export function parseDouZeroModel(buffer: ArrayBuffer | Uint8Array): DouZeroModel {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 32) {
    throw new Error(`Invalid DF16 buffer: too short (${bytes.byteLength} bytes)`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const roleId = view.getUint32(8, true);
  const xDim = view.getUint32(12, true);
  const hiddenDim = view.getUint32(16, true);
  const lstmIn = view.getUint32(20, true);
  const lstmHidden = view.getUint32(24, true);
  const objectiveId = view.getUint32(28, true);

  if (magic !== DF16_MAGIC) {
    throw new Error(`Invalid DF16 magic: 0x${magic.toString(16)}`);
  }
  if (version !== DF16_VERSION) {
    throw new Error(`Unsupported DF16 version: ${version}`);
  }
  const role = ROLE_BY_ID[roleId];
  if (!role) {
    throw new Error(`Unknown DF16 roleId: ${roleId}`);
  }
  const objective = OBJECTIVE_BY_ID[objectiveId];
  if (!objective) {
    throw new Error(`Unknown DF16 objectiveId: ${objectiveId}`);
  }
  if (hiddenDim !== HIDDEN_DIM || lstmIn !== LSTM_IN || lstmHidden !== LSTM_HIDDEN) {
    throw new Error(`Unexpected DF16 dims: hidden=${hiddenDim}, lstmIn=${lstmIn}, lstmHidden=${lstmHidden}`);
  }
  const expectedXDim = role === 'landlord' ? 373 : 484;
  if (xDim !== expectedXDim) {
    throw new Error(`Unexpected xDim=${xDim} for role=${role}`);
  }

  const lut = getFp16Lut();
  let off = 32;

  const readF32 = (count: number): Float32Array => {
    const byteLen = count * 4;
    if (off + byteLen > bytes.byteLength) {
      throw new Error(`Unexpected EOF reading Float32[${count}] at offset ${off}`);
    }
    const out = new Float32Array(count);
    const absOff = bytes.byteOffset + off;
    if (IS_LITTLE_ENDIAN && (absOff & 3) === 0) {
      out.set(new Float32Array(bytes.buffer, absOff, count));
    } else {
      for (let i = 0; i < count; i++) {
        out[i] = view.getFloat32(off + i * 4, true);
      }
    }
    off = align4(off + byteLen);
    return out;
  };

  const readF16 = (count: number): Float32Array => {
    const byteLen = count * 2;
    if (off + byteLen > bytes.byteLength) {
      throw new Error(`Unexpected EOF reading Float16[${count}] at offset ${off}`);
    }
    const out = new Float32Array(count);
    const absOff = bytes.byteOffset + off;
    if (IS_LITTLE_ENDIAN && (absOff & 1) === 0) {
      const src = new Uint16Array(bytes.buffer, absOff, count);
      for (let i = 0; i < count; i++) {
        out[i] = lut[src[i]];
      }
    } else {
      for (let i = 0; i < count; i++) {
        out[i] = lut[view.getUint16(off + i * 2, true)];
      }
    }
    off = align4(off + byteLen);
    return out;
  };

  const lstmW = readF16(HIDDEN_DIM * LSTM_IN);
  const lstmR = readF16(HIDDEN_DIM * LSTM_HIDDEN);
  const lstmB = readF32(HIDDEN_DIM);

  const d1Cols = LSTM_HIDDEN + xDim;
  const w1Raw = readF16(HIDDEN_DIM * d1Cols);
  const b1 = readF32(HIDDEN_DIM);

  const w2Raw = readF16(HIDDEN_DIM * HIDDEN_DIM);
  const b2 = readF32(HIDDEN_DIM);

  const w3Raw = readF16(HIDDEN_DIM * HIDDEN_DIM);
  const b3 = readF32(HIDDEN_DIM);

  const w4Raw = readF16(HIDDEN_DIM * HIDDEN_DIM);
  const b4 = readF32(HIDDEN_DIM);

  const w5Raw = readF16(HIDDEN_DIM * HIDDEN_DIM);
  const b5 = readF32(HIDDEN_DIM);

  const w6 = readF32(HIDDEN_DIM);
  const b6 = readF32(1)[0];

  if (off !== bytes.byteLength) {
    throw new Error(`Unexpected trailing bytes in DF16: parsed ${off} != ${bytes.byteLength}`);
  }

  // Split dense1 into state prefix [512, 128 + stateDim] and transposed action suffix [54, 512]
  const stateDim = xDim - ACTION_DIM;
  const stateTotalCols = LSTM_HIDDEN + stateDim;
  const w1State = new Float32Array(HIDDEN_DIM * stateTotalCols);
  const w1ActionT = new Float32Array(ACTION_DIM * HIDDEN_DIM);

  for (let o = 0; o < HIDDEN_DIM; o++) {
    const srcRow = o * d1Cols;
    const dstStateRow = o * stateTotalCols;
    for (let c = 0; c < stateTotalCols; c++) {
      w1State[dstStateRow + c] = w1Raw[srcRow + c];
    }
    for (let k = 0; k < ACTION_DIM; k++) {
      w1ActionT[k * HIDDEN_DIM + o] = w1Raw[srcRow + stateTotalCols + k];
    }
  }

  return {
    role,
    objective,
    xDim,
    stateDim,
    lstmW,
    lstmR,
    lstmB,
    w1State,
    w1ActionT,
    b1,
    w2T: transposeSquare512(w2Raw),
    b2,
    w3T: transposeSquare512(w3Raw),
    b3,
    w4T: transposeSquare512(w4Raw),
    b4,
    w5T: transposeSquare512(w5Raw),
    b5,
    w6,
    b6,
  };
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

// Reusable scratch buffers for single-threaded worker / main-thread execution
const scratchH = new Float32Array(LSTM_HIDDEN);
const scratchC = new Float32Array(LSTM_HIDDEN);
const scratchGates = new Float32Array(HIDDEN_DIM);
const scratchStateVec = new Float32Array(LSTM_HIDDEN + 430);
const scratchActiveZ = new Uint16Array(LSTM_IN);
const scratchActiveStateIdx = new Uint16Array(LSTM_HIDDEN + 430);
const scratchBase1 = new Float32Array(HIDDEN_DIM);
const scratchBufA = new Float32Array(HIDDEN_DIM);
const scratchBufB = new Float32Array(HIDDEN_DIM);

/**
 * Run DouZero's 5-step LSTM encoder on `z` (length 810 = 5 * 162).
 * Uses ONNX gate order [i, o, f, c].
 */
export function runDouZeroLSTM(model: DouZeroModel, z: Float32Array): Float32Array {
  const { lstmW, lstmR, lstmB } = model;
  scratchH.fill(0);
  scratchC.fill(0);

  for (let t = 0; t < 5; t++) {
    const zOff = t * LSTM_IN;
    // Collect active non-zero indices in z[t] to skip ~95% of multiplications
    let activeZCount = 0;
    for (let i = 0; i < LSTM_IN; i++) {
      if (z[zOff + i] !== 0) {
        scratchActiveZ[activeZCount++] = i;
      }
    }

    for (let g = 0; g < HIDDEN_DIM; g++) {
      let sum = lstmB[g];
      if (activeZCount > 0) {
        const wBase = g * LSTM_IN;
        for (let k = 0; k < activeZCount; k++) {
          const i = scratchActiveZ[k];
          sum += lstmW[wBase + i] * z[zOff + i];
        }
      }
      const rBase = g * LSTM_HIDDEN;
      for (let j = 0; j < LSTM_HIDDEN; j++) {
        sum += lstmR[rBase + j] * scratchH[j];
      }
      scratchGates[g] = sum;
    }

    for (let j = 0; j < LSTM_HIDDEN; j++) {
      const ig = sigmoid(scratchGates[j]);
      const og = sigmoid(scratchGates[128 + j]);
      const fg = sigmoid(scratchGates[256 + j]);
      const cg = Math.tanh(scratchGates[384 + j]);
      const nextC = fg * scratchC[j] + ig * cg;
      scratchC[j] = nextC;
      scratchH[j] = og * Math.tanh(nextC);
    }
  }

  return scratchH;
}

function sparseReluMatVec(
  input: Float32Array,
  weightT: Float32Array,
  bias: Float32Array,
  output: Float32Array,
): void {
  output.set(bias);
  for (let i = 0; i < HIDDEN_DIM; i++) {
    const xi = input[i];
    if (xi === 0) continue;
    const rowOff = i * HIDDEN_DIM;
    for (let o = 0; o < HIDDEN_DIM; o += 4) {
      output[o] += xi * weightT[rowOff + o];
      output[o + 1] += xi * weightT[rowOff + o + 1];
      output[o + 2] += xi * weightT[rowOff + o + 2];
      output[o + 3] += xi * weightT[rowOff + o + 3];
    }
  }
  for (let o = 0; o < HIDDEN_DIM; o++) {
    if (output[o] < 0) output[o] = 0;
  }
}

/**
 * Evaluate all candidate actions in a single shared-state forward pass.
 * Computes LSTM + state-prefix dense1 once, then scores each candidate via sparse ReLU passes.
 */
export function evaluateDouZeroCandidates(
  model: DouZeroModel,
  z: Float32Array,
  xNoAction: Float32Array,
  actionActiveBits: number[][],
): Float32Array {
  const n = actionActiveBits.length;
  const qValues = new Float32Array(n);
  if (n === 0) return qValues;

  const h = runDouZeroLSTM(model, z);
  const stateDim = model.stateDim;
  const stateTotalCols = LSTM_HIDDEN + stateDim;

  scratchStateVec.set(h, 0);
  scratchStateVec.set(xNoAction, LSTM_HIDDEN);

  // Compute state prefix of dense1 once using only non-zero state entries
  const { w1State, w1ActionT, b1, w2T, b2, w3T, b3, w4T, b4, w5T, b5, w6, b6 } = model;
  let activeStateCount = 0;
  for (let c = 0; c < stateTotalCols; c++) {
    if (scratchStateVec[c] !== 0) {
      scratchActiveStateIdx[activeStateCount++] = c;
    }
  }
  for (let o = 0; o < HIDDEN_DIM; o++) {
    let sum = b1[o];
    const rowOff = o * stateTotalCols;
    for (let k = 0; k < activeStateCount; k++) {
      const c = scratchActiveStateIdx[k];
      sum += w1State[rowOff + c] * scratchStateVec[c];
    }
    scratchBase1[o] = sum;
  }

  for (let idx = 0; idx < n; idx++) {
    scratchBufA.set(scratchBase1);
    const bits = actionActiveBits[idx];
    for (let b = 0; b < bits.length; b++) {
      const kOff = bits[b] * HIDDEN_DIM;
      for (let o = 0; o < HIDDEN_DIM; o += 4) {
        scratchBufA[o] += w1ActionT[kOff + o];
        scratchBufA[o + 1] += w1ActionT[kOff + o + 1];
        scratchBufA[o + 2] += w1ActionT[kOff + o + 2];
        scratchBufA[o + 3] += w1ActionT[kOff + o + 3];
      }
    }
    for (let o = 0; o < HIDDEN_DIM; o++) {
      if (scratchBufA[o] < 0) scratchBufA[o] = 0;
    }

    sparseReluMatVec(scratchBufA, w2T, b2, scratchBufB);
    sparseReluMatVec(scratchBufB, w3T, b3, scratchBufA);
    sparseReluMatVec(scratchBufA, w4T, b4, scratchBufB);
    sparseReluMatVec(scratchBufB, w5T, b5, scratchBufA);

    let out = b6;
    for (let o = 0; o < HIDDEN_DIM; o++) {
      out += scratchBufA[o] * w6[o];
    }
    qValues[idx] = out;
  }

  return qValues;
}
