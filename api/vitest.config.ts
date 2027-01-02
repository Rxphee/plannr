import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        tsconfigPaths: true,
        // The file Node.js loads, otherwise specs get another instance of graphql than the libraries
        alias: [{ find: /^graphql$/, replacement: "graphql/index.js" }],
    },
    test: {
        // The dev server compiles spec files into dist, which must not run as tests
        exclude: [...configDefaults.exclude, "dist/**"],
        reporters: ["default", "junit"],
        outputFile: { junit: "./junit.xml" },
    },
});
