// Unpacks the 3D Bay's finer models away from the page, so that the map keeps moving under the hand (bay-unpack.ts).
// Rules: docs/domain/content-packs.md
import { cutModel } from "./bay-unpack";

const page = self as unknown as {
  onmessage: (e: MessageEvent<{ id: number; ask: Parameters<typeof cutModel> }>) => void;
  postMessage: (answer: object, move?: Transferable[]) => void;
};
page.onmessage = ({ data: { id, ask } }) => {
  cutModel(...ask).then(
    (cut) => {
      const { at, normals, colors, indices, walls } = cut.quarter ?? {};
      const arrays = [at, normals, colors, indices, walls?.spots, walls?.facts];
      page.postMessage(
        { id, cut },
        arrays.flatMap((a) => (a ? [a.buffer as ArrayBuffer] : [])),
      );
    },
    (error: unknown) => {
      page.postMessage({ id, error: String(error) });
    },
  );
};
