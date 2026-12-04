import { describe, expect, it } from "vitest";

import { parseCsvRecordStream, parseCsvRecords } from "./csv";

function csvStream(...chunks: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();

      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }

      controller.close();
    },
  });
}

async function readRecords(stream: ReadableStream<Uint8Array>) {
  const records = [];

  for await (const record of parseCsvRecordStream(stream)) {
    records.push(record);
  }

  return records;
}

describe("parseCsvRecords", () => {
  it("parses CSV rows with quoted commas and escaped quotes", () => {
    expect(parseCsvRecords('id,label\n1,"hello, world"\n2,"a ""quote"""')).toEqual([
      { id: "1", label: "hello, world" },
      { id: "2", label: 'a "quote"' },
    ]);
  });

  it("returns no records for empty CSV content", () => {
    expect(parseCsvRecords("")).toEqual([]);
  });

  it("streams CSV rows without buffering the full file", async () => {
    await expect(readRecords(csvStream("id,label\r\n1,\"hello", ", world\"\r\n2,\"a \"\"quote\"\"\""))).resolves.toEqual([
      { id: "1", label: "hello, world" },
      { id: "2", label: 'a "quote"' },
    ]);
  });

  it("fails on unterminated quoted fields", async () => {
    await expect(readRecords(csvStream('id,label\n1,"broken'))).rejects.toThrow("unterminated quoted field");
  });

  it("preserves Unicode, escaped quotes and line breaks across byte boundaries", async () => {
    const bytes = new TextEncoder().encode('id,label,empty\r\n1,"Énergie ⚡, ""été""\r\nseconde ligne",\r\n2,fin,');
    let index = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index === bytes.length) controller.close();
        else controller.enqueue(bytes.subarray(index, ++index));
      },
    });

    await expect(readRecords(stream)).resolves.toEqual([
      { id: "1", label: 'Énergie ⚡, "été"\r\nseconde ligne', empty: "" },
      { id: "2", label: "fin", empty: "" },
    ]);
  });

  it("preserves large tariff association fields spanning many chunks", async () => {
    const links = JSON.stringify(Array.from({ length: 10_000 }, (_, index) => `FR*TEST*E${index}`));
    const csv = `id,id_pdc_itinerance\n1,"${links.replaceAll('"', '""')}"`;
    const chunks = [];
    for (let index = 0; index < csv.length; index += 1024) chunks.push(csv.slice(index, index + 1024));

    await expect(readRecords(csvStream(...chunks))).resolves.toEqual([
      { id: "1", id_pdc_itinerance: links },
    ]);
  });
});
