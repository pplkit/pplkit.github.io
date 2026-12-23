import type { APIRoute } from "astro";
import sharp from "sharp";

export function getStaticPaths() {
  return [{ params: { ext: "png" } }, { params: { ext: "svg" } }];
}

export const GET: APIRoute = async ({ params }) => {
  const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32"/></svg>`;
  const icon = await sharp("public/avatar.jpg")
    .resize(64, 64)
    .composite([{ input: Buffer.from(mask), blend: "dest-in" }])
    .png()
    .toBuffer();

  // Keep the old favicon URL working for existing bookmarks and direct links.
  if (params.ext === "svg") {
    return new Response(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><image width="64" height="64" href="data:image/png;base64,${icon.toString("base64")}"/></svg>`,
      { headers: { "Content-Type": "image/svg+xml" } }
    );
  }

  return new Response(new Uint8Array(icon), {
    headers: { "Content-Type": "image/png" },
  });
};
