// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
import {
  ensureSlideRules,
  SLIDE_RULES_ID,
} from "../../../node_modules/@astryxdesign/core/dist/Layer/layerSlideRules.js";
import { LayerStyles } from "./layer-styles";

afterEach(cleanup);

describe("estilo das camadas suspensas", () => {
  it("vem do servidor com o nonce, e o Astryx não injeta outro no navegador", () => {
    render(<LayerStyles nonce="abc" />);
    const served = document.getElementById(SLIDE_RULES_ID);
    expect(served?.getAttribute("nonce")).toBe("abc");
    expect(served?.textContent).toContain("@position-try");

    const before = document.querySelectorAll("style").length;
    ensureSlideRules(document);
    expect(document.querySelectorAll("style")).toHaveLength(before);
  });

  it("o nonce entregue à página é o mesmo da política, sem unsafe-inline nos estilos", () => {
    const response = proxy(new NextRequest("http://localhost/"));
    const policy = response.headers.get("content-security-policy") ?? "";
    const nonce = response.headers.get("x-middleware-request-x-nonce");
    expect(nonce).toBeTruthy();
    const styleSrc = policy.split("; ").find((rule) => rule.startsWith("style-src "));
    expect(styleSrc).toContain(`'nonce-${nonce}'`);
    expect(styleSrc).not.toContain("unsafe-inline");
  });
});
