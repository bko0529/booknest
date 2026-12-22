import express from "express";
import { errorHandler, notFound } from "./middlewares/error.ts";
import { healthRouter } from "./modules/health/health.routes.ts";

export const app = express();

app.disable("x-powered-by");
app.use(express.json());

app.use("/api/health", healthRouter);

// 아래 두 줄은 항상 마지막에 둔다.
app.use(notFound);
app.use(errorHandler);
