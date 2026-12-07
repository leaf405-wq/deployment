import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "成语接龙" };

const gameHtml = fs.readFileSync(path.join(process.cwd(), "public/chengyu/index.html"), "utf8");

export default function Page() {
  return (
    <iframe
      title="成语接龙"
      srcDoc={gameHtml}
      className="h-[calc(100dvh-9.5rem)] w-full border-0 bg-[#f3efe6]"
    />
  );
}
