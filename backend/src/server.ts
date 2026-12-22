import { app } from "./app.ts";
import { config } from "./config.ts";
import { startJobs } from "./jobs/index.ts";

app.listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`서버 실행 중: http://localhost:${config.PORT}/api/health`);
  startJobs();
});
