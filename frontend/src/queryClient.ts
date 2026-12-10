import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api/client";

/** 4xx는 다시 해도 같으므로 재시도하지 않고, 네트워크·5xx만 1회 재시도한다. */
export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) =>
          count < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  });
