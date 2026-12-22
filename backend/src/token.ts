import { createHash, randomBytes } from "node:crypto";

// 추측할 수 없는 토큰. 원문은 사용자에게만 주고 DB에는 해시를 저장한다.
export const createToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
