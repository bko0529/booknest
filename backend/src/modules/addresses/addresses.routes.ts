import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import {
  deleteAddressById,
  getAddresses,
  getAddressLookups,
  postAddress,
  putAddress,
} from "./addresses.controller.ts";

export const addressesRouter = Router();

addressesRouter.use(requireLogin);
addressesRouter.get("/", getAddresses);
addressesRouter.post("/", postAddress);
addressesRouter.put("/:id", putAddress);
addressesRouter.delete("/:id", deleteAddressById);

// 우편번호와 도로명 주소를 찾는다. 매입 수거지(FR-BB-02)에서도 쓴다.
export const addressLookupsRouter = Router();

addressLookupsRouter.get("/", requireLogin, getAddressLookups);
