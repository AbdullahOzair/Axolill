import { json } from "@/lib/api";
import { readCreativeOrbit } from "@/lib/creative-orbit-server";
import { withApiErrors } from "@/lib/http-security";
import { isPublishedCmsUrl, publishedCmsJson } from "@/lib/published-cms";

export const dynamic = "force-dynamic";

export const GET = withApiErrors("GET /api/creative-orbit", async (request: Request) => {
  const data = await readCreativeOrbit();
  return isPublishedCmsUrl(new URL(request.url)) ? publishedCmsJson(data) : json(data);
});
