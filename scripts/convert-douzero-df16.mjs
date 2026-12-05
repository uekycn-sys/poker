import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(REPO_ROOT, 'public', 'models', 'douzero');

const DF16_MAGIC = 0x36314644; // "DF16" little-endian
const DF16_VERSION = 1;

const VARIANT_ARG = process.argv.find((a) => a.startsWith('--variant='));
const VARIANT = (VARIANT_ARG ? VARIANT_ARG.split('=')[1] : 'adp').toLowerCase();
if (VARIANT !== 'adp' && VARIANT !== 'wp') {
  throw new Error(`Unknown --variant=${VARIANT}; expected 'adp' or 'wp'`);
}
const OBJECTIVE_ID = VARIANT === 'adp' ? 1 : 0;

const ROLES = [
  {
    name: 'landlord',
    roleId: 0,
    xDim: 373,
    wpUrl: 'https://raw.githubusercontent.com/Sanotsu/landlord/main/assets/models/douzero_wp/landlord.onnx',
    adpUrl:
      'https://raw.githubusercontent.com/Netease-Games-AI-Lab-Guangzhou/PerfectDou/main/perfectdou/model/douzero/douzero_ADP/landlord.ckpt',
  },
  {
    name: 'landlord_up',
    roleId: 1,
    xDim: 484,
    wpUrl:
      'https://raw.githubusercontent.com/Sanotsu/landlord/main/assets/models/douzero_wp/landlord_up.onnx',
    adpUrl:
      'https://raw.githubusercontent.com/Netease-Games-AI-Lab-Guangzhou/PerfectDou/main/perfectdou/model/douzero/douzero_ADP/landlord_up.ckpt',
  },
  {
    name: 'landlord_down',
    roleId: 2,
    xDim: 484,
    wpUrl:
      'https://raw.githubusercontent.com/Sanotsu/landlord/main/assets/models/douzero_wp/landlord_down.onnx',
    adpUrl:
      'https://raw.githubusercontent.com/Netease-Games-AI-Lab-Guangzhou/PerfectDou/main/perfectdou/model/douzero/douzero_ADP/landlord_down.ckpt',
  },
];

// --- Minimal Protobuf Wire Parser for ONNX ---

function readVarint(buf, offset) {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  while (true) {
    const byte = buf[pos++];
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7n;
  }
  return [Number(result), pos];
}

function parseFields(buf, start, end) {
  const fields = [];
  let pos = start;
  while (pos < end) {
    let tag;
    [tag, pos] = readVarint(buf, pos);
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (wt === 0) {
      let v;
      [v, pos] = readVarint(buf, pos);
      fields.push({ fn, wt, v });
    } else if (wt === 1) {
      fields.push({ fn, wt, s: pos, e: pos + 8 });
      pos += 8;
    } else if (wt === 2) {
      let len;
      [len, pos] = readVarint(buf, pos);
      fields.push({ fn, wt, s: pos, e: pos + len });
      pos += len;
    } else if (wt === 5) {
      fields.push({ fn, wt, s: pos, e: pos + 4 });
      pos += 4;
    } else {
      throw new Error(`Unsupported protobuf wire type ${wt} at offset ${pos}`);
    }
  }
  return fields;
}

function decodeString(buf, field) {
  return buf.subarray(field.s, field.e).toString('utf8');
}

function parseAttribute(buf, field) {
  const af = parseFields(buf, field.s, field.e);
  const nameF = af.find((x) => x.fn === 1);
  const name = nameF ? decodeString(buf, nameF) : '';
  const typeF = af.find((x) => x.fn === 20);
  const attrType = typeF ? typeF.v : 0;
  const intF = af.find((x) => x.fn === 3);
  return { name, attrType, i: intF ? intF.v : undefined };
}

function parseTensor(buf, field) {
  const tf = parseFields(buf, field.s, field.e);
  const dims = [];
  for (const d of tf.filter((x) => x.fn === 1)) {
    if (d.wt === 0) {
      dims.push(d.v);
    } else {
      let p = d.s;
      while (p < d.e) {
        let v;
        [v, p] = readVarint(buf, p);
        dims.push(v);
      }
    }
  }
  const dataType = tf.find((x) => x.fn === 2)?.v ?? 0;
  if (dataType !== 1) {
    throw new Error(`Expected FLOAT (1) tensor, got dataType=${dataType}`);
  }
  const nameF = tf.find((x) => x.fn === 8);
  const name = nameF ? decodeString(buf, nameF) : '';
  const rawF = tf.find((x) => x.fn === 9);
  const floatF = tf.find((x) => x.fn === 4);

  let data;
  if (rawF) {
    const byteLen = rawF.e - rawF.s;
    const copy = new Uint8Array(byteLen);
    copy.set(buf.subarray(rawF.s, rawF.e));
    data = new Float32Array(copy.buffer);
  } else if (floatF) {
    const byteLen = floatF.e - floatF.s;
    const copy = new Uint8Array(byteLen);
    copy.set(buf.subarray(floatF.s, floatF.e));
    data = new Float32Array(copy.buffer);
  } else {
    throw new Error(`Tensor ${name} has neither raw_data nor float_data`);
  }
  return { name, dims, data };
}

function parseOnnxGraph(buf) {
  const modelFields = parseFields(buf, 0, buf.length);
  const graphField = modelFields.find((f) => f.fn === 7);
  if (!graphField) throw new Error('ONNX ModelProto missing graph field (fn=7)');
  const graphFields = parseFields(buf, graphField.s, graphField.e);

  const initializers = new Map();
  for (const f of graphFields.filter((x) => x.fn === 5)) {
    const t = parseTensor(buf, f);
    initializers.set(t.name, t);
  }

  const nodes = [];
  for (const f of graphFields.filter((x) => x.fn === 1)) {
    const nf = parseFields(buf, f.s, f.e);
    const inputs = nf.filter((x) => x.fn === 1).map((x) => decodeString(buf, x));
    const outputs = nf.filter((x) => x.fn === 2).map((x) => decodeString(buf, x));
    const nameF = nf.find((x) => x.fn === 3);
    const opF = nf.find((x) => x.fn === 4);
    const attrs = {};
    for (const af of nf.filter((x) => x.fn === 5)) {
      const a = parseAttribute(buf, af);
      attrs[a.name] = a;
    }
    nodes.push({
      name: nameF ? decodeString(buf, nameF) : '',
      opType: opF ? decodeString(buf, opF) : '',
      inputs,
      outputs,
      attrs,
    });
  }

  return { nodes, initializers };
}

function extractDouZeroTensors(buf, expectedXDim) {
  const { nodes, initializers } = parseOnnxGraph(buf);

  const lstmNodes = nodes.filter((n) => n.opType === 'LSTM');
  if (lstmNodes.length !== 1) {
    throw new Error(`Expected 1 LSTM node, found ${lstmNodes.length}`);
  }
  const lstmNode = lstmNodes[0];
  const lstmWTensor = initializers.get(lstmNode.inputs[1]);
  const lstmRTensor = initializers.get(lstmNode.inputs[2]);
  const lstmBTensor = initializers.get(lstmNode.inputs[3]);
  if (!lstmWTensor || !lstmRTensor || !lstmBTensor) {
    throw new Error('Missing LSTM initializer tensors from node inputs');
  }

  if (
    lstmWTensor.dims.join(',') !== '1,512,162' ||
    lstmRTensor.dims.join(',') !== '1,512,128' ||
    lstmBTensor.dims.join(',') !== '1,1024'
  ) {
    throw new Error(
      `Unexpected LSTM shapes: W=${lstmWTensor.dims}, R=${lstmRTensor.dims}, B=${lstmBTensor.dims}`,
    );
  }

  // Combine Wb[0..511] + Rb[512..1023] in ONNX [i, o, f, c] gate order
  const lstmB = new Float32Array(512);
  for (let i = 0; i < 512; i++) {
    lstmB[i] = lstmBTensor.data[i] + lstmBTensor.data[512 + i];
  }

  const gemmNodes = nodes.filter((n) => n.opType === 'Gemm');
  if (gemmNodes.length !== 6) {
    throw new Error(`Expected 6 Gemm nodes, found ${gemmNodes.length}`);
  }

  const expectedDenseDims = [
    [512, 128 + expectedXDim],
    [512, 512],
    [512, 512],
    [512, 512],
    [512, 512],
    [1, 512],
  ];

  const denses = gemmNodes.map((g, idx) => {
    const wTensor = initializers.get(g.inputs[1]);
    const bTensor = initializers.get(g.inputs[2]);
    if (!wTensor || !bTensor) {
      throw new Error(`Missing Gemm[${idx}] weight or bias initializer`);
    }
    const transB = g.attrs.transB?.i ?? 0;
    const [expOut, expIn] = expectedDenseDims[idx];
    let weightRowMajor;
    if (transB === 1) {
      if (wTensor.dims[0] !== expOut || wTensor.dims[1] !== expIn) {
        throw new Error(`Gemm[${idx}] (transB=1) expected [${expOut},${expIn}], got [${wTensor.dims}]`);
      }
      weightRowMajor = wTensor.data;
    } else {
      if (wTensor.dims[0] !== expIn || wTensor.dims[1] !== expOut) {
        throw new Error(`Gemm[${idx}] (transB=0) expected [${expIn},${expOut}], got [${wTensor.dims}]`);
      }
      weightRowMajor = new Float32Array(expOut * expIn);
      for (let r = 0; r < expOut; r++) {
        for (let c = 0; c < expIn; c++) {
          weightRowMajor[r * expIn + c] = wTensor.data[c * expOut + r];
        }
      }
    }

    if (bTensor.dims.length !== 1 || bTensor.dims[0] !== expOut) {
      throw new Error(`Gemm[${idx}] bias expected [${expOut}], got [${bTensor.dims}]`);
    }

    return {
      rows: expOut,
      cols: expIn,
      weight: weightRowMajor,
      bias: bTensor.data,
    };
  });

  return {
    lstmW: lstmWTensor.data, // [512, 162]
    lstmR: lstmRTensor.data, // [512, 128]
    lstmB, // [512]
    denses,
  };
}

// --- Pure-Node PyTorch .ckpt (ZIP + Pickle Protocol 2) Extractor ---

function parseZipEntries(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) {
    eocd--;
  }
  if (eocd < 0) {
    throw new Error('Invalid PyTorch ckpt: missing ZIP End-of-Central-Directory');
  }
  const cdOff = buf.readUInt32LE(eocd + 16);
  const cdCount = buf.readUInt16LE(eocd + 10);
  const map = new Map();
  let p = cdOff;

  for (let i = 0; i < cdCount; i++) {
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');

    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    map.set(name, method === 0 ? raw : zlib.inflateRawSync(raw));

    p += 46 + nameLen + extraLen + commentLen;
  }
  return map;
}

function unpickleTorchStateDict(pkl, storages) {
  let pos = 0;
  const stack = [];
  const memo = new Map();
  const MARK = Symbol('MARK');

  const readLine = () => {
    const s = pos;
    while (pkl[pos] !== 0x0a) pos++;
    const line = pkl.subarray(s, pos).toString('utf8');
    pos++;
    return line;
  };

  const popToMark = () => {
    const idx = stack.lastIndexOf(MARK);
    if (idx < 0) throw new Error('Pickle stack underflow looking for MARK');
    const items = stack.slice(idx + 1);
    stack.length = idx;
    return items;
  };

  while (pos < pkl.length) {
    const op = pkl[pos++];
    if (op === 0x80) {
      pos++; // PROTO version
    } else if (op === 0x28) {
      stack.push(MARK);
    } else if (op === 0x7d) {
      stack.push({});
    } else if (op === 0x5d || op === 0x29) {
      stack.push([]);
    } else if (op === 0x4e) {
      stack.push(null);
    } else if (op === 0x88) {
      stack.push(true);
    } else if (op === 0x89) {
      stack.push(false);
    } else if (op === 0x4b) {
      stack.push(pkl[pos++]);
    } else if (op === 0x4d) {
      stack.push(pkl.readUInt16LE(pos));
      pos += 2;
    } else if (op === 0x4a) {
      stack.push(pkl.readInt32LE(pos));
      pos += 4;
    } else if (op === 0x58) {
      const len = pkl.readUInt32LE(pos);
      pos += 4;
      stack.push(pkl.subarray(pos, pos + len).toString('utf8'));
      pos += len;
    } else if (op === 0x8c || op === 0x55) {
      const len = pkl[pos++];
      stack.push(pkl.subarray(pos, pos + len).toString('utf8'));
      pos += len;
    } else if (op === 0x63) {
      stack.push({ __global: `${readLine()}.${readLine()}` });
    } else if (op === 0x71) {
      memo.set(pkl[pos++], stack[stack.length - 1]);
    } else if (op === 0x72) {
      memo.set(pkl.readUInt32LE(pos), stack[stack.length - 1]);
      pos += 4;
    } else if (op === 0x68) {
      stack.push(memo.get(pkl[pos++]));
    } else if (op === 0x6a) {
      stack.push(memo.get(pkl.readUInt32LE(pos)));
      pos += 4;
    } else if (op === 0x85) {
      stack.push([stack.pop()]);
    } else if (op === 0x86) {
      const b = stack.pop();
      const a = stack.pop();
      stack.push([a, b]);
    } else if (op === 0x87) {
      const c = stack.pop();
      const b = stack.pop();
      const a = stack.pop();
      stack.push([a, b, c]);
    } else if (op === 0x74) {
      stack.push(popToMark());
    } else if (op === 0x51) {
      stack.push({ __storage: stack.pop() });
    } else if (op === 0x52) {
      const args = stack.pop();
      const fn = stack.pop();
      if (fn?.__global === 'collections.OrderedDict') {
        stack.push({});
      } else if (fn?.__global === 'torch._utils._rebuild_tensor_v2') {
        const [storageObj, offset, size, stride] = args;
        const storageKey = storageObj.__storage[2];
        const raw = storages.get(storageKey);
        if (!raw) throw new Error(`Missing tensor storage ${storageKey}`);
        const f32 = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
        const total = size.reduce((a, b) => a * b, 1);
        const out = new Float32Array(total);
        if (size.length === 2) {
          const [rows, cols] = size;
          const [sr, sc] = stride;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              out[r * cols + c] = f32[offset + r * sr + c * sc];
            }
          }
        } else if (size.length === 1) {
          const len = size[0];
          const s0 = stride[0] ?? 1;
          for (let k = 0; k < len; k++) {
            out[k] = f32[offset + k * s0];
          }
        } else {
          throw new Error(`Unsupported tensor rank ${size.length}`);
        }
        stack.push({ size, data: out });
      } else {
        stack.push({ __reduced: fn, args });
      }
    } else if (op === 0x73) {
      const val = stack.pop();
      const key = stack.pop();
      stack[stack.length - 1][key] = val;
    } else if (op === 0x75) {
      const items = popToMark();
      const dict = stack[stack.length - 1];
      for (let k = 0; k < items.length; k += 2) {
        dict[items[k]] = items[k + 1];
      }
    } else if (op === 0x62) {
      stack.pop(); // OrderedDict BUILD noop
    } else if (op === 0x2e) {
      break;
    } else {
      throw new Error(`Unsupported pickle opcode 0x${op.toString(16)} at pos ${pos - 1}`);
    }
  }

  return stack[stack.length - 1];
}

function permuteLstmGatesPyTorchToOnnx(src, cols) {
  // PyTorch nn.LSTM stores gates as [i, f, g, o]; ONNX runtime / douzeroModel uses [i, o, f, c]
  const out = new Float32Array(512 * cols);
  const slotMap = [
    [0, 0], // i <- i
    [1, 3], // o <- o
    [2, 1], // f <- f
    [3, 2], // c <- g
  ];
  for (const [onnxSlot, ptSlot] of slotMap) {
    out.set(
      src.subarray(ptSlot * 128 * cols, (ptSlot + 1) * 128 * cols),
      onnxSlot * 128 * cols,
    );
  }
  return out;
}

function extractDouZeroCkptTensors(buf, expectedXDim) {
  const entries = parseZipEntries(buf);
  const pklEntry = [...entries.entries()].find(([k]) => k.endsWith('/data.pkl') || k === 'data.pkl');
  if (!pklEntry) {
    throw new Error('PyTorch ckpt archive missing data.pkl');
  }
  const storages = new Map();
  for (const [k, v] of entries) {
    const m = k.match(/\/data\/(.+)$/);
    if (m) storages.set(m[1], v);
  }

  const sd = unpickleTorchStateDict(pklEntry[1], storages);
  const wIh = sd['lstm.weight_ih_l0'];
  const wHh = sd['lstm.weight_hh_l0'];
  const bIh = sd['lstm.bias_ih_l0'];
  const bHh = sd['lstm.bias_hh_l0'];
  if (!wIh || !wHh || !bIh || !bHh) {
    throw new Error('Missing LSTM state_dict entries in ckpt');
  }
  if (wIh.size.join(',') !== '512,162' || wHh.size.join(',') !== '512,128') {
    throw new Error(`Unexpected ckpt LSTM shapes: ih=${wIh.size}, hh=${wHh.size}`);
  }

  const lstmW = permuteLstmGatesPyTorchToOnnx(wIh.data, 162);
  const lstmR = permuteLstmGatesPyTorchToOnnx(wHh.data, 128);
  const bSum = new Float32Array(512);
  for (let i = 0; i < 512; i++) {
    bSum[i] = bIh.data[i] + bHh.data[i];
  }
  const lstmB = permuteLstmGatesPyTorchToOnnx(bSum, 1);

  const expectedDenseDims = [
    [512, 128 + expectedXDim],
    [512, 512],
    [512, 512],
    [512, 512],
    [512, 512],
    [1, 512],
  ];

  const denses = expectedDenseDims.map(([expOut, expIn], idx) => {
    const layer = idx + 1;
    const w = sd[`dense${layer}.weight`];
    const b = sd[`dense${layer}.bias`];
    if (!w || !b) {
      throw new Error(`Missing dense${layer} weight or bias in ckpt`);
    }
    if (w.size[0] !== expOut || w.size[1] !== expIn) {
      throw new Error(`dense${layer}.weight expected [${expOut},${expIn}], got [${w.size}]`);
    }
    if (b.size.length !== 1 || b.size[0] !== expOut) {
      throw new Error(`dense${layer}.bias expected [${expOut}], got [${b.size}]`);
    }
    return {
      rows: expOut,
      cols: expIn,
      weight: w.data,
      bias: b.data,
    };
  });

  return { lstmW, lstmR, lstmB, denses };
}

// --- IEEE 754 FP16 Conversion (Round-to-Nearest-Even) & Binary Writer ---

const _f32Scratch = new Float32Array(1);
const _u32Scratch = new Uint32Array(_f32Scratch.buffer);

function f32ToF16(val) {
  _f32Scratch[0] = val;
  const x = _u32Scratch[0];
  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  const mant = x & 0x7fffff;

  if (exp === 0xff) {
    // Inf or NaN
    if (mant === 0) return sign | 0x7c00;
    return sign | 0x7e00 | (mant >>> 13);
  }

  const newExp = exp - 127 + 15;
  if (newExp >= 31) {
    return sign | 0x7c00; // Overflow to Inf
  }
  if (newExp <= 0) {
    if (newExp < -10) return sign; // Underflow to signed zero
    const m = mant | 0x800000;
    const shift = 14 - newExp; // 14..24
    const halfMant = m >>> shift;
    const rem = m & ((1 << shift) - 1);
    const halfWay = 1 << (shift - 1);
    if (rem > halfWay || (rem === halfWay && (halfMant & 1) === 1)) {
      return sign | (halfMant + 1);
    }
    return sign | halfMant;
  }

  const halfMant = mant >>> 13;
  const rem = mant & 0x1fff;
  let out = sign | (newExp << 10) | halfMant;
  if (rem > 0x1000 || (rem === 0x1000 && (halfMant & 1) === 1)) {
    out += 1;
  }
  return out;
}

function f16ToF32(h) {
  const sign = (h & 0x8000) << 16;
  const exp = (h >>> 10) & 0x1f;
  const mant = h & 0x03ff;
  let u32;
  if (exp === 0) {
    if (mant === 0) {
      u32 = sign;
    } else {
      // Subnormal
      let m = mant;
      let e = -1;
      do {
        e++;
        m <<= 1;
      } while ((m & 0x0400) === 0);
      m &= 0x03ff;
      u32 = sign | ((127 - 15 - e) << 23) | (m << 13);
    }
  } else if (exp === 31) {
    u32 = sign | 0x7f800000 | (mant << 13);
  } else {
    u32 = sign | ((exp - 15 + 127) << 23) | (mant << 13);
  }
  _u32Scratch[0] = u32;
  return _f32Scratch[0];
}

function encodeFp16Array(f32) {
  const out = new Uint16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    out[i] = f32ToF16(f32[i]);
  }
  return out;
}

function align4(n) {
  return (n + 3) & ~3;
}

function buildDf16Buffer(roleMeta, tensors) {
  const chunks = [];
  let totalBytes = 0;

  const pushAligned = (typedArray) => {
    const bytes = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    chunks.push(bytes);
    totalBytes += bytes.byteLength;
    const pad = align4(totalBytes) - totalBytes;
    if (pad > 0) {
      chunks.push(new Uint8Array(pad));
      totalBytes += pad;
    }
  };

  const header = new Uint32Array([
    DF16_MAGIC,
    DF16_VERSION,
    roleMeta.roleId,
    roleMeta.xDim,
    512,
    162,
    128,
    OBJECTIVE_ID,
  ]);
  pushAligned(header);

  pushAligned(encodeFp16Array(tensors.lstmW));
  pushAligned(encodeFp16Array(tensors.lstmR));
  pushAligned(tensors.lstmB);

  for (let i = 0; i < 5; i++) {
    const d = tensors.denses[i];
    pushAligned(encodeFp16Array(d.weight));
    pushAligned(d.bias);
  }

  // dense6 in FP32
  pushAligned(tensors.denses[5].weight);
  pushAligned(tensors.denses[5].bias);

  const out = new Uint8Array(totalBytes);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

// --- Self-Verification (FP32 vs Parsed .df16) ---

function parseDf16ForVerify(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const roleId = view.getUint32(8, true);
  const xDim = view.getUint32(12, true);
  const hiddenDim = view.getUint32(16, true);
  const lstmIn = view.getUint32(20, true);
  const lstmHidden = view.getUint32(24, true);
  if (magic !== DF16_MAGIC || version !== DF16_VERSION) {
    throw new Error(`Invalid DF16 header: magic=${magic}, version=${version}`);
  }
  let off = 32;

  const readF32 = (count) => {
    const arr = new Float32Array(bytes.buffer, bytes.byteOffset + off, count);
    off = align4(off + count * 4);
    return new Float32Array(arr);
  };

  const readF16AsF32 = (count) => {
    const u16 = new Uint16Array(bytes.buffer, bytes.byteOffset + off, count);
    off = align4(off + count * 2);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = f16ToF32(u16[i]);
    }
    return out;
  };

  const lstmW = readF16AsF32(512 * 162);
  const lstmR = readF16AsF32(512 * 128);
  const lstmB = readF32(512);
  const w1 = readF16AsF32(512 * (128 + xDim));
  const b1 = readF32(512);
  const w2 = readF16AsF32(512 * 512);
  const b2 = readF32(512);
  const w3 = readF16AsF32(512 * 512);
  const b3 = readF32(512);
  const w4 = readF16AsF32(512 * 512);
  const b4 = readF32(512);
  const w5 = readF16AsF32(512 * 512);
  const b5 = readF32(512);
  const w6 = readF32(512);
  const b6 = readF32(1)[0];

  if (off !== bytes.byteLength) {
    throw new Error(`DF16 trailing bytes: parsed ${off} != ${bytes.byteLength}`);
  }

  return {
    roleId,
    xDim,
    hiddenDim,
    lstmIn,
    lstmHidden,
    lstmW,
    lstmR,
    lstmB,
    denses: [
      { rows: 512, cols: 128 + xDim, weight: w1, bias: b1 },
      { rows: 512, cols: 512, weight: w2, bias: b2 },
      { rows: 512, cols: 512, weight: w3, bias: b3 },
      { rows: 512, cols: 512, weight: w4, bias: b4 },
      { rows: 512, cols: 512, weight: w5, bias: b5 },
      { rows: 1, cols: 512, weight: w6, bias: new Float32Array([b6]) },
    ],
  };
}

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}

function forwardSingle(model, z, x) {
  const h = new Float32Array(128);
  const c = new Float32Array(128);
  const gates = new Float32Array(512);

  for (let t = 0; t < 5; t++) {
    const zOff = t * 162;
    for (let g = 0; g < 512; g++) {
      let sum = model.lstmB[g];
      const wBase = g * 162;
      for (let i = 0; i < 162; i++) {
        sum += model.lstmW[wBase + i] * z[zOff + i];
      }
      const rBase = g * 128;
      for (let j = 0; j < 128; j++) {
        sum += model.lstmR[rBase + j] * h[j];
      }
      gates[g] = sum;
    }
    // ONNX LSTM gate order: [i, o, f, c]
    for (let j = 0; j < 128; j++) {
      const ig = sigmoid(gates[j]);
      const og = sigmoid(gates[128 + j]);
      const fg = sigmoid(gates[256 + j]);
      const cg = Math.tanh(gates[384 + j]);
      const nextC = fg * c[j] + ig * cg;
      c[j] = nextC;
      h[j] = og * Math.tanh(nextC);
    }
  }

  const cat = new Float32Array(128 + x.length);
  cat.set(h, 0);
  cat.set(x, 128);

  let cur = cat;
  for (let l = 0; l < 6; l++) {
    const { rows, cols, weight, bias } = model.denses[l];
    const next = new Float32Array(rows);
    const applyRelu = l < 5;
    for (let r = 0; r < rows; r++) {
      let sum = bias[r];
      const base = r * cols;
      for (let col = 0; col < cols; col++) {
        sum += weight[base + col] * cur[col];
      }
      next[r] = applyRelu ? (sum > 0 ? sum : 0) : sum;
    }
    cur = next;
  }
  return cur[0];
}

function makePrng(seedInit) {
  let s = seedInit >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeRealisticInputs(roleId, xDim, rng) {
  const z = new Float32Array(5 * 162);
  const seqSteps = Math.floor(rng() * 16);
  for (let t = 15 - seqSteps; t < 15; t++) {
    if (rng() < 0.7) {
      const nCards = 1 + Math.floor(rng() * 5);
      for (let k = 0; k < nCards; k++) {
        z[t * 54 + Math.floor(rng() * 54)] = 1;
      }
    }
  }
  const stateDim = xDim - 54;
  const xNoAction = new Float32Array(stateDim);
  // myHand (0..53), otherHand (54..107)
  for (let i = 0; i < 14; i++) xNoAction[Math.floor(rng() * 54)] = 1;
  for (let i = 0; i < 24; i++) xNoAction[54 + Math.floor(rng() * 54)] = 1;
  if (roleId === 0) {
    xNoAction[270 + Math.floor(rng() * 17)] = 1;
    xNoAction[287 + Math.floor(rng() * 17)] = 1;
    xNoAction[304 + Math.floor(rng() * 3)] = 1;
  } else {
    xNoAction[378 + Math.floor(rng() * 20)] = 1;
    xNoAction[398 + Math.floor(rng() * 17)] = 1;
    xNoAction[415 + Math.floor(rng() * 3)] = 1;
  }

  const candidates = [];
  for (let c = 0; c < 20; c++) {
    const x = new Float32Array(xDim);
    x.set(xNoAction, 0);
    if (c > 0) {
      const nCards = 1 + Math.floor(rng() * 5);
      for (let k = 0; k < nCards; k++) {
        x[stateDim + Math.floor(rng() * 54)] = 1;
      }
    }
    candidates.push(x);
  }
  return { z, candidates };
}

function verifyConversion(roleMeta, fp32Model, df16Bytes) {
  const qModel = parseDf16ForVerify(df16Bytes);
  const rng = makePrng(20261203 + roleMeta.roleId * 997);

  let maxAbsErr = 0;
  let sumAbsErr = 0;
  let maxRelErr = 0;
  let sumRelErr = 0;
  let maxMag = 0;
  let totalVals = 0;
  let top1Match = 0;
  const numStates = 20;

  for (let s = 0; s < numStates; s++) {
    const { z, candidates } = makeRealisticInputs(roleMeta.roleId, roleMeta.xDim, rng);
    let bestFp = -Infinity;
    let bestFpIdx = 0;
    let bestQ = -Infinity;
    let bestQIdx = 0;

    for (let c = 0; c < candidates.length; c++) {
      const vFp = forwardSingle(fp32Model, z, candidates[c]);
      const vQ = forwardSingle(qModel, z, candidates[c]);
      const err = Math.abs(vFp - vQ);
      const mag = Math.abs(vFp);
      const rel = err / Math.max(1, mag);
      if (err > maxAbsErr) maxAbsErr = err;
      if (rel > maxRelErr) maxRelErr = rel;
      if (mag > maxMag) maxMag = mag;
      sumAbsErr += err;
      sumRelErr += rel;
      totalVals++;
      if (vFp > bestFp) {
        bestFp = vFp;
        bestFpIdx = c;
      }
      if (vQ > bestQ) {
        bestQ = vQ;
        bestQIdx = c;
      }
    }
    if (bestFpIdx === bestQIdx) top1Match++;
  }

  const meanAbsErr = sumAbsErr / totalVals;
  const meanRelErr = sumRelErr / totalVals;
  const top1Agreement = top1Match / numStates;
  console.log(
    `[Verify ${roleMeta.name}] bytes=${df16Bytes.byteLength} (${(df16Bytes.byteLength / 1024 / 1024).toFixed(2)} MiB) | max|Q|=${maxMag.toFixed(2)} | maxAbsErr=${maxAbsErr.toFixed(6)} (maxRel=${maxRelErr.toFixed(6)}) | meanAbsErr=${meanAbsErr.toFixed(6)} (meanRel=${meanRelErr.toFixed(6)}) | top1=${(top1Agreement * 100).toFixed(1)}%`,
  );

  if (VARIANT === 'adp') {
    if (maxRelErr >= 0.05) {
      throw new Error(`${roleMeta.name} maxRelErr ${maxRelErr} >= 0.05`);
    }
    if (meanRelErr >= 0.003) {
      throw new Error(`${roleMeta.name} meanRelErr ${meanRelErr} >= 0.003`);
    }
  } else {
    if (maxAbsErr >= 0.008) {
      throw new Error(`${roleMeta.name} maxAbsErr ${maxAbsErr} >= 0.008`);
    }
    if (meanAbsErr >= 0.002) {
      throw new Error(`${roleMeta.name} meanAbsErr ${meanAbsErr} >= 0.002`);
    }
  }
  if (top1Agreement < 0.99) {
    throw new Error(`${roleMeta.name} top1Agreement ${top1Agreement} < 0.99`);
  }
}

// --- Main ---

function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `douzero-${VARIANT}-`));

  try {
    let totalBytes = 0;
    for (const role of ROLES) {
      const ext = VARIANT === 'adp' ? 'ckpt' : 'onnx';
      const url = VARIANT === 'adp' ? role.adpUrl : role.wpUrl;
      const srcPath = path.join(tmpDir, `${role.name}.${ext}`);
      console.log(`Downloading ${VARIANT.toUpperCase()} ${role.name}.${ext}...`);
      execFileSync('curl.exe', ['-sSL', '-o', srcPath, url], { stdio: 'inherit' });
      const rawBuf = fs.readFileSync(srcPath);
      const tensors =
        VARIANT === 'adp'
          ? extractDouZeroCkptTensors(rawBuf, role.xDim)
          : extractDouZeroTensors(rawBuf, role.xDim);
      const df16Bytes = buildDf16Buffer(role, tensors);
      verifyConversion(role, tensors, df16Bytes);

      const outPath = path.join(OUTPUT_DIR, `${role.name}.df16`);
      fs.writeFileSync(outPath, df16Bytes);
      totalBytes += df16Bytes.byteLength;
    }
    console.log(
      `All 3 DouZero-${VARIANT.toUpperCase()} FP16 (.df16) models written to ${OUTPUT_DIR} (total ${(totalBytes / 1024 / 1024).toFixed(2)} MB).`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
