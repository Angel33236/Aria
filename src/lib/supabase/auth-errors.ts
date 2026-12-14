export function isMissingAuthSession(error: { name: string } | null | undefined) {
  return error?.name === "AuthSessionMissingError";
}
