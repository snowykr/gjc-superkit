export function loopbackModelCatalog(path: string, modelIds: readonly string[]): Response {
  if (path !== "/v1/models") return new Response(null, { status: 404 });
  return Response.json({ object: "list", data: modelIds.map(id => ({ id, object: "model" })) });
}
