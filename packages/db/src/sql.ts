export type SqlValue = string | bigint | number | null;
export interface SqlStatement {
  readonly sqlite: string;
  readonly postgres: string;
  readonly values: readonly SqlValue[];
}

/** Parameterized values for both drivers. Never interpolate identifier or SQL text from users. */
export function sql(parts: TemplateStringsArray, ...values: SqlValue[]): SqlStatement {
  const sqlite = parts.join('?');
  const postgres = parts.reduce((result, part, index) => result + part + (index < values.length ? '$' + (index+1) : ''), '');
  return { sqlite, postgres, values };
}
