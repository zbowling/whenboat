import type { Group } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Loads a file of the map. The build stores them gzipped (astro.config.mjs), because the
 * host sends this type of file as it is. The dev server's copies are plain.
 * Rules: docs/design/studies/bay/README.md, "On iPhone, iPad, Mac and Android".
 */
export async function loadBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${url}: ${String(response.status)}`);
  let file = await response.arrayBuffer();
  const [a, b] = new Uint8Array(file, 0, Math.min(2, file.byteLength));
  if (a === 0x1f && b === 0x8b)
    file = await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return file;
}

export async function loadModel(loader: GLTFLoader, url: string): Promise<Group> {
  return (await loader.parseAsync(await loadBytes(url), "")).scene;
}
