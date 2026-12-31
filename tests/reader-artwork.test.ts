import { afterEach, describe,expect,it,vi } from "vitest";
import { mkdtemp,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
vi.mock("server-only",()=>({}));
import { loadReaderArtwork, READER_ARTWORK_V1_BYTES } from "@/lib/certificates/reader-artwork";
describe("Reader artwork binding",()=>{
  afterEach(()=>vi.unstubAllEnvs());
  it("rejects a same-sized synthetic impostor even with correct magic and dimensions",async()=>{
    const dir=await mkdtemp(join(tmpdir(),"reader-art-test-"));
    try {
      const bytes=Buffer.alloc(READER_ARTWORK_V1_BYTES);
      Buffer.from([137,80,78,71,13,10,26,10]).copy(bytes);
      bytes.writeUInt32BE(2000,16);bytes.writeUInt32BE(1415,20);
      const path=join(dir,"fake.png");await writeFile(path,bytes);vi.stubEnv("READER_V1_PATH",path);
      expect(await loadReaderArtwork()).toBeNull();
      expect(await loadReaderArtwork(1)).toBeNull();
      expect(await loadReaderArtwork(2)).toBeNull();
      expect(await loadReaderArtwork(99)).toBeNull();
      await writeFile(path,bytes.toString("base64"));
      expect(await loadReaderArtwork()).toBeNull();
    } finally {await rm(dir,{recursive:true,force:true});}
  });
});
