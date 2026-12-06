import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

export const authStatePath = path.join(projectRoot, ".auth", "company.json");
export const hasCompanyCredentials = Boolean(
  process.env.E2E_EMAIL && process.env.E2E_PASSWORD,
);
