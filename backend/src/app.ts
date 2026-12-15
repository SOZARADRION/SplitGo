import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyServerOptions } from "fastify";
import { z, ZodError } from "zod";
import authPlugin from "./auth/plugin.js";
import type { AppConfig } from "./config.js";
import type { Db } from "./db/client.js";
import { AppError } from "./errors.js";
import { authRoutes } from "./routes/auth.js";
import { groupRoutes } from "./routes/groups.js";
import { receiptRoutes } from "./routes/receipts.js";
import { createReceiptParser, type ReceiptParser } from "./receipts/index.js";

export interface AppDeps {
  /** Permite trocar o leitor de recibos (ex.: um falso nos testes). */
  receiptParser?: ReceiptParser;
}

z.config(z.locales.ptBR()); // mensagens de validação em português

export async function buildApp(
  db: Db,
  config: AppConfig,
  opts: FastifyServerOptions = {},
  deps: AppDeps = {},
) {
  const app = Fastify({
    bodyLimit: 64 * 1024, // 64 KB por requisição
    // Confia só nos N saltos mais próximos: o IP do cliente é o último que o
    // nosso proxy acrescentou ao X-Forwarded-For (não dá para forjar).
    ...(config.trustProxyHops > 0
      ? { trustProxy: (_addr: string, hop: number) => hop < config.trustProxyHops }
      : {}),
    ...opts,
  });

  await app.register(cors, { origin: config.corsOrigins });
  // global: false → o limite vale só nas rotas que pedem (login/cadastro).
  await app.register(rateLimit, { global: false });
  await app.register(authPlugin, { db, config });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Dados inválidos",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ error: err.code, message: err.message });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 429) {
      return reply.code(429).send({
        error: "TOO_MANY_REQUESTS",
        message: "Muitas tentativas. Aguarde um minuto e tente novamente.",
      });
    }
    if (status === 413) {
      return reply.code(413).send({ error: "PAYLOAD_TOO_LARGE", message: "Requisição grande demais" });
    }
    if (status && status >= 400 && status < 500) {
      // Erros do próprio Fastify (JSON malformado, corpo grande demais, etc.)
      return reply.code(status).send({ error: "BAD_REQUEST", message: (err as Error).message });
    }
    req.log.error(err);
    return reply.code(500).send({ error: "INTERNAL_ERROR", message: "Erro interno" });
  });

  app.get("/health", async () => ({ service: "SplitGo API", status: "ok" }));

  // TEMPORÁRIO (diagnóstico de proxy): devolve a quem chama apenas os próprios
  // dados de rede vistos pela API, para descobrir como o IP real chega atrás da
  // Cloudflare + Render. Remover depois de configurar o TRUST_PROXY.
  app.get("/health/ip", async (req) => {
    const h = (name: string) => req.headers[name] ?? null;
    return {
      ip: req.ip,
      ips: req.ips ?? null,
      socket: req.socket.remoteAddress ?? null,
      "x-forwarded-for": h("x-forwarded-for"),
      "cf-connecting-ip": h("cf-connecting-ip"),
      "true-client-ip": h("true-client-ip"),
      "x-real-ip": h("x-real-ip"),
    };
  });

  await app.register(
    async (api) => {
      await api.register(authRoutes, { db, config });
      await api.register(groupRoutes, { db });
      await api.register(receiptRoutes, {
        config,
        parser: deps.receiptParser ?? createReceiptParser(config),
      });
    },
    { prefix: "/api" },
  );

  return app;
}
