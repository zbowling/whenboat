// The `whenboat` command's first file: runs the CLI on the words after the command and exits with its code.
// Rules: docs/platforms/agents.md.
import { main } from "./cli";

process.exitCode = await main(process.argv.slice(2));
