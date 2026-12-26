// A model with its normals and colors as floats again, for Quest: the Spatial
// SDK's loader isn't known to read the packed ones that models.py writes
// (KHR_mesh_quantization). Files that aren't packed come back as they are.
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const READ = { 5120: ["readInt8", 1, 127], 5123: ["readUInt16LE", 2, 65535] };

export function inFloats(file) {
  const size = file.readUInt32LE(12);
  const doc = JSON.parse(file.subarray(20, 20 + size).toString());
  if (!doc.extensionsRequired?.includes("KHR_mesh_quantization")) return file;
  const data = file.subarray(28 + size);
  const parts = [];
  let length = 0;
  for (const accessor of doc.accessors) {
    const view = doc.bufferViews[accessor.bufferView];
    let bytes = data.subarray(view.byteOffset, view.byteOffset + view.byteLength);
    if (accessor.normalized) {
      const [get, width, one] = READ[accessor.componentType];
      const values = new Float32Array(accessor.count * 3);
      for (let i = 0; i < values.length; i++)
        values[i] = bytes[get](Math.floor(i / 3) * view.byteStride + (i % 3) * width) / one;
      bytes = Buffer.from(values.buffer);
      accessor.componentType = 5126;
      delete accessor.normalized;
      delete view.byteStride;
    }
    Object.assign(view, { byteOffset: length, byteLength: bytes.length });
    const padded = Buffer.concat([bytes, Buffer.alloc(-bytes.length & 3)]);
    parts.push(padded);
    length += padded.length;
  }
  delete doc.extensionsRequired;
  delete doc.extensionsUsed;
  doc.buffers = [{ byteLength: length }];
  const text = JSON.stringify(doc);
  const head = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4));
  const words = (...n) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([
    file.subarray(0, 8),
    words(28 + head.length + length, head.length, JSON_CHUNK),
    head,
    words(length, BIN_CHUNK),
    ...parts,
  ]);
}
