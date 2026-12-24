import nextJest from "next/jest.js";

// next/jest compiles TypeScript with SWC and loads .env files like `next dev`.
const createJestConfig = nextJest({ dir: "./" });

export default createJestConfig({
  testEnvironment: "node",
  // Integration tests run a real PostgreSQL (PGlite) in process.
  testTimeout: 30000,
  roots: ["<rootDir>/tests"],
  // tests/be2 is the older node:test suite (node --test), not a Jest suite.
  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/tests/be2/"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  collectCoverageFrom: ["src/lib/**/*.ts", "src/features/**/*.ts", "src/app/api/**/route.ts"],
  coverageReporters: ["text-summary", "html", "lcov"],
});
