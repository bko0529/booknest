import express from "express";
import { errorHandler, notFound } from "./middlewares/error.ts";
import { healthRouter } from "./modules/health/health.routes.ts";
import { authRouter } from "./modules/users/auth.routes.ts";
import { identityRouter } from "./modules/users/identity.routes.ts";
import { termsRouter } from "./modules/users/terms.routes.ts";
import { usersRouter } from "./modules/users/users.routes.ts";

export const app = express();

app.disable("x-powered-by");
app.use(express.json());

app.use("/api/health", healthRouter);
app.use("/api/terms", termsRouter);
app.use("/api/identity-verifications", identityRouter);
app.use("/api/users", usersRouter);
app.use("/api/auth", authRouter);

// 아래 두 줄은 항상 마지막에 둔다.
app.use(notFound);
app.use(errorHandler);
