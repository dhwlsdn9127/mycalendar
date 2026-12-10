import { Router } from "express";
import { authenticate } from "./middleware/authenticate.ts";
import { authRouter } from "./modules/auth/auth.routes.ts";
import { categoriesRouter } from "./modules/categories/categories.routes.ts";
import { schedulesRouter } from "./modules/schedules/schedules.routes.ts";
import { shareRequestsRouter } from "./modules/shareRequests/shareRequests.routes.ts";

export const v1Router = Router();

// 인증 없는 경로(signup·login·refresh)와 /me·logout은 authRouter가 처리한다.
// 이후 기능 모듈 라우터는 authenticate 뒤에 붙인다.
v1Router.use(authRouter);
v1Router.use(authenticate);
v1Router.use(categoriesRouter);
v1Router.use(shareRequestsRouter);
v1Router.use(schedulesRouter);
