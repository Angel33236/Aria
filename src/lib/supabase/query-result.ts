import type { PostgrestError } from "@supabase/supabase-js";

type SupabaseQueryResult<T> = {
  data: T | null;
  error: PostgrestError | null;
};

export function unwrapSupabaseResult<T>(
  context: string,
  result: SupabaseQueryResult<T>,
): T | null {
  if (result.error) {
    console.error(context, result.error);
    throw result.error;
  }
  return result.data;
}
