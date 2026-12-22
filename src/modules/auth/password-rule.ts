import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";

/** The shortest password this installation accepts (PASSWORD_MIN_LENGTH on the server). */
export function usePasswordMin(): number {
  const { data } = useQuery({
    queryKey: ["instance-config"],
    queryFn: () => api.get<{ passwordMinLength: number }>("instance-config"),
  });
  // The server's default, until it answers.
  return data?.passwordMinLength ?? 12;
}
