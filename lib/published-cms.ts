const publishedPaths = [
  "/api/creative-orbit",
  "/api/portfolio",
  "/api/services",
  "/api/team",
  "/api/technologies",
  "/api/testimonials",
] as const;

export type PublishedCmsPath = (typeof publishedPaths)[number];
export const publishedCmsQuery = "?scope=published";
export const publishedCmsCacheControl = "public, max-age=15, s-maxage=30";

export function isPublishedCmsUrl(url: URL) {
  return url.search === publishedCmsQuery &&
    publishedPaths.some((path) => path === url.pathname);
}

export function publishedCmsJson<T>(data: T) {
  return Response.json(data, { headers: { "Cache-Control": publishedCmsCacheControl } });
}
