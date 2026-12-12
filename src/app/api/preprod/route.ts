import { route } from "@/lib/api";
import { metadata, validateInputs } from "@/lib/preprod";
export const POST = route(async (req) => {
  const { tx, refs } = await req.json();
  if (tx) return { confirmed: !!(await metadata(tx)) };
  return validateInputs(refs);
});
