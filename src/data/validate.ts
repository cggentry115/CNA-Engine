export class SchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchemaError";
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function expectRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new SchemaError(`${path} must be an object`);
  }
  return value;
}

export function expectString(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new SchemaError(`${path} must be a non-empty string`);
  }
  return value;
}

export function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new SchemaError(`${path} must be a boolean`);
  }
  return value;
}

export function expectNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new SchemaError(`${path} must be a finite number`);
  }
  return value;
}

export function expectArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new SchemaError(`${path} must be an array`);
  }
  return value;
}

export function expectTableMeta(value: unknown, path: string): {
  id: string;
  verified: boolean;
  sourceNote: string;
} {
  const rec = expectRecord(value, path);
  return {
    id: expectString(rec.id, `${path}.id`),
    verified: expectBoolean(rec.verified, `${path}.verified`),
    sourceNote: expectString(rec.sourceNote, `${path}.sourceNote`),
  };
}

export interface SchemaCheck {
  ok: boolean;
  errors: string[];
}

export class SchemaCollector {
  readonly errors: string[] = [];

  fail(path: string, message: string): void {
    this.errors.push(`${path} ${message}`);
  }

  result(): SchemaCheck {
    return { ok: this.errors.length === 0, errors: this.errors };
  }
}

export function formatSchemaErrors(errors: string[]): string {
  if (errors.length === 0) return "Schema is valid";
  if (errors.length === 1) return errors[0] ?? "Schema error";
  return `${errors.length} schema errors:\n- ${errors.join("\n- ")}`;
}

export function throwIfInvalid(check: SchemaCheck, label: string): void {
  if (!check.ok) {
    throw new SchemaError(`${label}: ${formatSchemaErrors(check.errors)}`);
  }
}
