import { execFileSync } from "node:child_process";

/** Runs scripts/e2e-reset.ts (see there) through tsx. */
export function resetTestState() {
  execFileSync(process.execPath, ["--import", "tsx", "scripts/e2e-reset.ts"], { stdio: "inherit" });
}

export default resetTestState;
