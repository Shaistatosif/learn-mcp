export function authErrorResponse(): Response {
  return new Response(
    JSON.stringify({ error: "Authentication error or unauthorized request" }),
    {
      status: 401,
      headers: { "content-type": "application/json" },
    }
  );
}
