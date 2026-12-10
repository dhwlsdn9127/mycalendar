import { useMutation } from "@tanstack/react-query";
import { withdraw } from "../../api/auth";
import { useAuth } from "../auth/useAuth";

/** 탈퇴 성공 시 캐시를 비우고 anonymous로 바꿔 RequireAuth가 SCR-01로 보낸다. */
export function useWithdraw() {
  const { endSession } = useAuth();
  return useMutation({ mutationFn: withdraw, onSuccess: endSession });
}
