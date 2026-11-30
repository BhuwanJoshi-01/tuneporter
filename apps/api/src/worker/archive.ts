import { createWriteStream, statSync } from "node:fs";
import archiver from "archiver";

export interface ArchiveFile {
  path: string;
  name: string;
}

/** Streams a ZIP to disk without buffering whole tracks in memory. */
export function createZip(files: readonly ArchiveFile[], outputPath: string): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const output = createWriteStream(outputPath);
    const archive = archiver("zip", { zlib: { level: 6 } });
    output.once("close", () => resolve(statSync(outputPath).size));
    output.once("error", reject);
    archive.once("error", reject);
    archive.pipe(output);
    for (const file of files) archive.file(file.path, { name: file.name });
    void archive.finalize();
  });
}
