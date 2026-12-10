import { QueryClientProvider } from "@tanstack/react-query";
import { Fragment, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { AuthProvider } from "./features/auth/AuthProvider";
import { useLang } from "./i18n";
import { createQueryClient } from "./queryClient";
import { createAppRouter } from "./router";
import "./styles/global.css";

const queryClient = createQueryClient();
const router = createAppRouter();

// t()는 일반 함수라, 언어가 바뀌면 트리를 새로 마운트해 모든 문구를 다시 계산한다.
function LangRoot() {
  return (
    <Fragment key={useLang()}>
      <RouterProvider router={router} />
    </Fragment>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <LangRoot />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
