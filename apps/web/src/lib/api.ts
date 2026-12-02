import { hc } from "hono/client";
import type { ApiType } from "@toku/api";

export const api = hc<ApiType>("/");
