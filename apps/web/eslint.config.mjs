import { config } from "@toku/eslint-config/react";

/** @type {import("eslint").Linter.Config[]} */
export default [...config, { ignores: ["dist/**"] }];
