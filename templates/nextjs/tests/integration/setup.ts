import { afterAll } from "vitest";
import { closeDatabase } from "@/kernel/db";

afterAll(closeDatabase);
