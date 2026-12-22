import path from "node:path";
import { fileURLToPath } from "node:url";

export function packageRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
}

export function defaultTablesDir(): string {
  return path.join(packageRoot(), "data", "tables");
}

export function defaultScenariosDir(): string {
  return path.join(packageRoot(), "data", "scenarios");
}
