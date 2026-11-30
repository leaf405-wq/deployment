import { defineConfig } from "vite";
import { questions } from "./src/data/questions";
import { assertQuestionBank } from "./src/data/validate";

assertQuestionBank(questions);

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
  },
});
