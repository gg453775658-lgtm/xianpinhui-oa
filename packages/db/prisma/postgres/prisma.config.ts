import { defineConfig } from "prisma/config";
import { assertMigrationFixtureUrl } from "../../dist/fixture-guard.js";

// The CLI config is fixture-only. No production URL or implicit default is permitted.
const url = assertMigrationFixtureUrl("postgres", process.env);
export default defineConfig({ schema: "schema.prisma", migrations: { path: "migrations" }, datasource: { url } });
