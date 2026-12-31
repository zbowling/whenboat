// Draws the 3D Bay's land from its tiles, and the map's own land wherever no tile is here yet.
// 3d-tiles-renderer picks the tiles by how large their error is on the screen. Close in, the Bay Bridge's own
// model stands in for the map's.
// Rules: docs/design/studies/bay/tiles/README.md, "On the web".
import {
  Box3,
  Frustum,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  type PerspectiveCamera,
  Vector3,
} from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { TilesRenderer } from "3d-tiles-renderer/three";
import { layers } from "../../../brand/bay/tables.json";
import split from "../../../brand/bay/tiles/split.bin?url";
import table from "../../../brand/bay/tiles/tiles.json";
import { BayBridge } from "./bay-bridge";
import { loadBytes, loadModel } from "./bay-file";
import { readSplit, sorted, urlOf } from "./bay-tiles";
import { BayTree } from "./bay-tree";

/** Nothing is loaded for a view from farther out than this zoom. */
const FROM = 2.1;
const MB = 1024 * 1024;
/** How far out of view the map's own land is still drawn: its shadow may reach in. */
const SHADOW = 0.004;
/** Half a tile and the tallest thing on one, in the table's metres. */
const [HALF, TALL] = [0.01, 0.04];

export class BayLand {
  /** What is drawn over the map's own land. */
  readonly group = new Group();
  private readonly tiles = new TilesRenderer();
  /** How many models stand on each tile. */
  private readonly covered = new Uint8Array(table.tiles.length);
  private readonly squares = table.tiles.map(({ at: [x = 0, z = 0] }) =>
    new Box3(new Vector3(x - HALF, 0, z - HALF), new Vector3(x + HALF, TALL, z + HALF)).expandByScalar(SHADOW),
  );
  private readonly details: { node: ReturnType<Group["getObjectByName"]>; from: number }[];
  private parts: { mesh: Mesh; starts: Uint32Array; boxes: Box3[] }[] = [];
  private bridge: BayBridge | null = null;
  private state: "new" | "loading" | "ready" | "off" = "new";
  private updating = false;

  constructor(
    private readonly loader: GLTFLoader,
    private readonly land: Group,
    private readonly dress: (model: Group) => void,
    /** Something has arrived. */
    private readonly redraw: () => void,
    /** A phone's screen shows less of the detail, and its graphics chip can't keep up with all of it. */
    light: boolean,
  ) {
    loader.setMeshoptDecoder(MeshoptDecoder);
    this.group.name = "tiles";
    this.details = Object.entries(layers).map(([name, from]) => ({ node: land.getObjectByName(name), from }));
    const { tiles } = this;
    tiles.registerPlugin(new BayTree(loader));
    tiles.errorTarget = light ? 6 : 4;
    tiles.lruCache.maxBytesSize = (light ? 140 : 400) * MB;
    tiles.lruCache.minBytesSize = (light ? 100 : 300) * MB;
    for (const type of ["needs-update", "needs-render", "load-model"] as const)
      tiles.addEventListener(type, () => {
        if (!this.updating) redraw();
      });
    tiles.addEventListener("load-model", ({ scene }) => {
      dress(scene as unknown as Group);
    });
    tiles.addEventListener("dispose-model", ({ scene }) => {
      // Where its trees stand is freed apart from their shape.
      scene.traverse((node) => {
        if (node instanceof InstancedMesh) node.dispose();
      });
    });
    tiles.addEventListener("tile-visibility-change", ({ tile, visible }) => {
      for (const i of (tile as unknown as { covers?: number[] }).covers ?? [])
        this.covered[i] = (this.covered[i] ?? 0) + (visible ? 1 : -1);
    });
  }

  /** Shows what the camera needs and is here, and asks for the rest. `pixel` is a CSS pixel's width on the table. */
  update(camera: PerspectiveCamera, zoom: number, pixel: number, [width, height]: [number, number]) {
    for (const { node, from } of this.details) if (node) node.visible = zoom >= from;
    if (zoom >= FROM && this.state === "new") void this.start();
    if (this.state !== "ready") return;
    this.updating = true;
    this.tiles.setCamera(camera);
    this.tiles.setResolution(camera, width, height);
    this.tiles.update();
    this.updating = false;
    this.bridge?.fit(pixel);
    this.draw(camera);
  }

  /** Whether something the last view asked for is still on its way. */
  get loading() {
    return this.state === "loading" || (this.state === "ready" && this.tiles.loadProgress < 1);
  }

  dispose() {
    this.state = "off";
    this.tiles.dispose();
  }

  private async start() {
    this.state = "loading";
    try {
      const file = readSplit(
        await loadBytes(split),
        table.layers.map(([, n]) => Number(n)),
      );
      const parts = table.layers.map(([name], number) => {
        const mesh = this.land.getObjectByName(String(name)) as Mesh | undefined;
        const owners = file.owners[number];
        if (!mesh || !owners) throw Error(`Missing ${String(name)}`);
        const pieces = file.pieces.filter((p) => p.layer === number);
        const all = sorted(mesh.geometry, owners, pieces, table.tiles.length);
        for (const box of all.boxes) if (!box.isEmpty()) box.expandByScalar(SHADOW);
        return { mesh, ...all };
      });
      for (const { mesh, geometry } of parts) {
        mesh.geometry.dispose();
        mesh.geometry = geometry;
        mesh.material = [mesh.material as Material];
      }
      this.parts = parts;
      this.group.add(this.tiles.group);
      this.state = "ready";
      this.redraw();
    } catch (error) {
      // The map as it was.
      console.warn(error);
      this.state = "off";
    }
    // Only now: it takes the old bridge out of the land that was just sorted.
    void this.span();
  }

  /** Puts the Bay Bridge's own model in the place of the map's, which stays when it can't be loaded. */
  private async span() {
    try {
      const model = await loadModel(this.loader, urlOf("bridge") ?? "");
      this.dress(model);
      this.bridge = new BayBridge(model, this.land);
      this.group.add(model);
      this.redraw();
    } catch (error) {
      console.warn(error);
    }
  }

  /** Draws the parts of the map's own land in view that no tile stands on. */
  private draw(camera: PerspectiveCamera) {
    const seen = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const own = this.squares.map((box, i) => !this.covered[i] && seen.intersectsBox(box));
    for (const { mesh, starts, boxes } of this.parts) {
      const show = [...own, ...boxes.map((box) => !box.isEmpty() && seen.intersectsBox(box))];
      mesh.geometry.clearGroups();
      for (let from = 0; from < show.length; from++) {
        if (!show[from]) continue;
        let to = from;
        while (show[to + 1]) to++;
        const [first = 0, last = 0] = [starts[from], starts[to + 1]];
        if (last > first) mesh.geometry.addGroup(first, last - first, 0);
        from = to;
      }
    }
  }
}
