// Rewrites assets/character-web.glb as standard glTF JSON with its data inside, because the artifact viewer serves .json but may refuse .glb.
import fs from 'node:fs';
const glb = fs.readFileSync(new URL('assets/character-web.glb', import.meta.url)), n = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + n)), bin = glb.subarray(28 + n, 28 + n + gltf.buffers[0].byteLength);
gltf.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
fs.writeFileSync(new URL('web/character.json', import.meta.url), JSON.stringify(gltf));
