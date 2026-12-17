export function authErrorResponse(): Response {
  return new Response(
    JSON.stringify({
      error: "server_error",
      error_description: "Internal authentication error",
    }),
    {
      status: 500,
      headers: { "content-type": "application/json" },
    }
  );
}
