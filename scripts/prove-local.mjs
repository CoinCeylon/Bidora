import { text } from "node:stream/consumers";
import { localProof } from "./local-proof.mjs";

const input = JSON.parse(await text(process.stdin));
console.log("BIDORA:" + (await localProof(input)));
