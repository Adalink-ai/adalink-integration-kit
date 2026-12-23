// @vitest-environment happy-dom
import { completeServerLogin } from "@adaflow/sdk";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompleteLogin } from "./complete-login";
import { LoginLink } from "./login-link";
import { NoteForm } from "./note-form";
import { SignOutButton } from "./sign-out-button";
import { ThemeProvider } from "./ui";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@adaflow/sdk", () => ({ completeServerLogin: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
const replace = vi.fn();
const answer = (code: string, status: number) =>
  fetchMock.mockResolvedValueOnce(Response.json({ code, message: `Aviso ${code}`, supportId: "abc" }, { status }));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(window.location, "replace").mockImplementation(replace);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("callback do login", () => {
  it("abre a sessão e segue para o destino", async () => {
    vi.mocked(completeServerLogin).mockResolvedValue({ ok: true, returnTo: "/notas" });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<CompleteLogin />, { wrapper: ThemeProvider });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/notas"));
  });

  it("leva quem não tem acesso para a tela própria", async () => {
    vi.mocked(completeServerLogin).mockResolvedValue({ ok: true, returnTo: "/" });
    answer("ORGANIZATION_NOT_ENABLED", 403);
    render(<CompleteLogin />, { wrapper: ThemeProvider });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/sem-acesso?motivo=ORGANIZATION_NOT_ENABLED"));
  });

  it("explica a falha e oferece tentar de novo", async () => {
    vi.mocked(completeServerLogin).mockResolvedValue({ ok: false, reason: "unavailable" });
    render(<CompleteLogin />, { wrapper: ThemeProvider });
    expect(await screen.findByRole("heading", { name: "Não foi possível entrar" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Tentar de novo" })).toBeDefined();
  });

  it("mostra a mensagem do app quando a sessão não abre", async () => {
    vi.mocked(completeServerLogin).mockResolvedValue({ ok: true, returnTo: "/" });
    answer("SESSION_UNAVAILABLE", 503);
    render(<CompleteLogin />, { wrapper: ThemeProvider });
    expect(await screen.findByText("Aviso SESSION_UNAVAILABLE")).toBeDefined();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("entrar", () => {
  it("codifica o destino no link", () => {
    render(<LoginLink returnTo="/notas?a=1" />, { wrapper: ThemeProvider });
    const link = screen.getByRole("link", { name: "Entrar com o Adaflow" });
    expect(link.getAttribute("href")).toBe("/api/adaflow-auth/login?returnTo=%2Fnotas%3Fa%3D1");
  });
});

describe("sair", () => {
  it("volta para a tela de entrar, e avisa se não conseguiu", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("rede")).mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<SignOutButton />, { wrapper: ThemeProvider });
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    const retry = await screen.findByRole("button", { name: "Sair: tentar de novo" });
    // O rótulo muda um instante antes de o botão voltar a aceitar clique.
    await waitFor(() => expect(retry.getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(retry);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/entrar"));
  });
});

describe("nova nota", () => {
  const fill = (text: string) => {
    render(<NoteForm />, { wrapper: ThemeProvider });
    fireEvent.change(screen.getByRole("textbox", { name: /Nova nota/ }), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));
  };

  it("salva, limpa o campo e atualiza a lista", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ id: "1" }, { status: 201 }));
    fill("Oi");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("");
  });

  it("não envia texto vazio", async () => {
    fill("   ");
    expect(await screen.findByText(/Escreva de 1 a 280/)).toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("mantém o texto e mostra o código de suporte quando falha", async () => {
    answer("INTERNAL", 500);
    fill("Oi");
    expect(await screen.findByText("Aviso INTERNAL")).toBeDefined();
    expect(screen.getByText(/abc/)).toBeDefined();
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Oi");
  });

  it("explica resposta que não é do app", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    fill("Oi");
    expect(await screen.findByText(/Confira a conexão/)).toBeDefined();
  });
});
