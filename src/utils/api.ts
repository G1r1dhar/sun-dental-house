export async function readApiJson<T>(
  response: Response,
  fallbackMessage: string,
): Promise<T> {
  const text = await response.text();
  let result: Record<string, unknown> = {};
  if (text) {
    try {
      result = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(
        response.ok
          ? "The server returned an unreadable response. Please try again."
          : fallbackMessage,
      );
    }
  }
  if (!response.ok) {
    const message = typeof result.message === "string" ? result.message : fallbackMessage;
    throw new Error(message);
  }
  if (!text) {
    throw new Error("The server returned an empty response. Please try again.");
  }
  return result as T;
}

export function getApiError(error: unknown, fallbackMessage: string) {
  if (error instanceof TypeError) {
    return "The booking service is temporarily unreachable. Please try again or call the clinic.";
  }
  if (error instanceof Error && error.message) return error.message;
  return fallbackMessage;
}
