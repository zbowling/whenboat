// The links a result gives the rider, to the board for its route, the Live boats map
// and the apps. Only whenboat.app, and nothing about the rider in a link.
// Rules: docs/platforms/agents.md.

export const BOARD_ORIGIN = "https://whenboat.app";

export const linksOf = (board: string) => ({
  board,
  live: `${board}#live-boats`,
  apps: `${BOARD_ORIGIN}/apps`,
});
