// Opens the smaller copies made by avatar/pack-phone.py: whole-number steps from one vertex to the next, squeezed. The page gets back an ordinary model.
export const canUnpack = () => { try { return !!new DecompressionStream('deflate-raw'); } catch { return false; } };
const bytes = text => { const raw = atob(text), out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; };
const open = async text => new Uint8Array(await new Response(new Blob([bytes(text)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
// One table of 16-bit numbers. Two bytes a number, low bytes first and then high ones, one column at a time.
function table(flat, at, rows, cols, put) {
  const n = rows * cols;
  for (let c = 0, k = at; c < cols; c++) { let was = 0; for (let j = 0; j < rows; j++, k++) { was = (was + (flat[k] | flat[k + n] << 8)) & 65535; put(j * cols + c, was, c); } }
  return n * 2;
}
export async function unpackMotions(file) {
  const cols = 3 + 3 * file.bones.length, data = new Int16Array(file.rows * cols); table(await open(file.packed), 0, file.rows, cols, (i, x) => { data[i] = x; });
  return { bones: file.bones, clips: file.clips, data };
}
export async function unpack(gltf) {
  const { shapes, pictures, views } = gltf.packed; delete gltf.packed;
  const flat = await open(shapes), art = bytes(pictures);
  let size = 0; gltf.bufferViews.forEach(v => { v.byteOffset = size; size += Math.ceil(v.byteLength / 4) * 4; });
  const out = new Uint8Array(size); let at = 0, art_at = 0;
  gltf.bufferViews.forEach((view, i) => {
    const how = views[i], start = view.byteOffset;
    if (how === 'picture') { out.set(art.subarray(art_at, art_at += view.byteLength), start); return; }
    if (how === 'raw') { out.set(flat.subarray(at, at += view.byteLength), start); return; }
    const { type, count, cols, step } = how, to = new (type === 'f32' ? Float32Array : Uint16Array)(out.buffer, start, count * cols);
    at += table(flat, at, count, cols, type === 'f32' ? (k, x, c) => { to[k] = (x << 16 >> 16) * step[c]; } : (k, x) => { to[k] = x; });
  });
  gltf.buffers = [{ byteLength: size }]; return { gltf, data: out };
}
