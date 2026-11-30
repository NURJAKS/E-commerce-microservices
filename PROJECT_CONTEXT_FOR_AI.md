# NovaShop — Complete Project Context & Architecture Reference (For AI Assistants & Engineers)

> **Purpose of this file:** Self-contained, exhaustive technical reference for the **NovaShop Event-Driven E-Commerce Microservices Monorepo**. Give this file to any AI coding assistant (ChatGPT, Claude, Gemini, Cursor, Windsurf, Copilot) so it immediately understands the full architecture, codebase layout, database schemas, event flows, security model, tests, benchmarks, CI/CD, and live production server setup without needing to guess or re-discover anything.

---

## 1. Project Identity & Live Environments

- **Project Name:** NovaShop (`shop-monorepo`)
- **Local Workspace Path:** `/home/nurjaks/Dev/E-commerce architecture`
- **GitHub Repository:** `https://github.com/NURJAKS/E-commerce-microservices.git` (default branch: `main`)
- **Live Production Server (`oracle-main`):**
  - **Public URL:** `http://92.5.154.45`
  - **SSH Alias:** `ssh server` (`ubuntu@92.5.154.45`, Oracle Cloud Ampere ARM64 `aarch64`, Ubuntu 24.04 LTS, 4 vCPUs, 24 GB RAM)
  - **Server Path:** `/home/ubuntu/apps/E-commerce-microservices`
  - **Reverse Proxy Architecture on Server:** Internet (`:80`) → `shared-caddy` (`~/infra/Caddyfile`, external Docker network `proxy_net`) → `shop-nginx:80` → `shop-api-gateway:3000` / `shop-client:80` / `shop-notification-service:3005` / `shop-minio:9000`
  - **Auxiliary UIs on Server:** Mailpit Web UI at `http://92.5.154.45:8000`, RabbitMQ Management UI at `http://92.5.154.45:8080`
- **Default Seeded Admin Account (Local Dev & Server Demo):**
  - **Email:** `admin@shop.local`
  - **Password:** `AdminPass123!`
  - *(Gated in production by `SEED_DEFAULT_ADMIN=true`; disabled by default in `docker-compose.prod.yml`)*

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| **Monorepo & Build** | Node.js 20, TypeScript 5.5, NPM Workspaces / Nx-style path aliases (`@shop/contracts`, `@shop/common`, `@shop/rmq`), custom `scripts/link-paths.js` linker |
| **Backend Framework** | NestJS 10 (`@nestjs/microservices` TCP RPC, `@nestjs/platform-express`, `@nestjs/platform-socket.io`, `@nestjs/terminus`, `@nestjs/schedule`, `@nestjs/swagger`) |
| **Frontend SPA** | Vue 3.5 (Composition API, `<script setup>`), Pinia 2, Vue Router 4, Axios (with automatic 401 Refresh Token rotation queue), Socket.IO Client 4.8, Tailwind CSS 3.4, Lucide Icons, Vite 5 |
| **Databases (Database-per-Service)** | PostgreSQL 16 (`auth_db`, `catalog_db`, `order_db`, `payment_db` initialized via `docker/postgres/init-multi-db.sql`) + Prisma ORM 5.22 (4 separate generated clients: `@prisma/auth-client`, `@prisma/catalog-client`, `@prisma/order-client`, `@prisma/payment-client`) + `pg_trgm` extension |
| **In-Memory Cache, Cart & Security Store** | Redis 7 (`ioredis` 5.4) — Catalog Cache-Aside with TTL Jitter, Redis Cart, Sorted Sets (Popular Searches & Recently Viewed), JWT `jti` Blacklist, Atomic `SET NX EX` Idempotency Locks, WAF Sliding Rate Limiter |
| **Message Broker (Event-Driven Saga)** | RabbitMQ 3 (`amqplib` 0.10) — Durable topic exchange `shop.events`, Dead-Letter Exchange `shop.dlx` + `shop.dlq`, automatic reconnect, exponential backoff retry (`x-retry-count`, max 3 retries), Correlation `X-Trace-Id` & `messageId` (`eventId`) propagation |
| **Object Storage** | MinIO (`alpine/minio:latest-release`, AWS S3 SDK v3 `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`) — Public bucket `products-media` (60s Presigned PUT uploads) & Private bucket `invoices-private` (60s Presigned GET PDF receipts) |
| **Payments & PDF & Email** | Stripe SDK v17 (Checkout Sessions + HMAC-SHA256 `Stripe-Signature` raw-body webhook verification + deterministic Mock PSP fallback), `pdfkit` (async PDF invoice generation), `nodemailer` + Mailpit / production SMTP |
| **Authentication & Cryptography** | Argon2id password hashing, JWT (`jti`) + HttpOnly `SameSite=Strict` Refresh Token Rotation with `familyId` Reuse Detection, RFC 6238 TOTP 2FA (`qrcode`, secret encrypted at rest with AES-256-GCM `enc:v1:...`), Google OAuth 2.0 |
| **Edge / Reverse Proxy** | Nginx 1.27 Alpine (HTTP/1.1 upstream `keepalive 128` connection pooling, gzip, WebSocket upgrade, MinIO `/products-media/` & `/invoices-private/` proxy, SPA fallback) |
| **Testing & QA** | Vitest 2.1 (`@vitest/coverage-v8` with `>=80%` coverage gate), Supertest 7, Real PostgreSQL concurrency & Inbox integration suite (`vitest.integration.config.ts`), Grafana k6 load & flash-sale concurrency suites |
| **CI/CD & Container Security** | Multi-stage non-root Dockerfiles (`docker/backend.Dockerfile`, `USER node`), GitHub Actions (`.github/workflows/ci.yml` & `cd-deploy.yml`), Gitleaks secret scanning, Trivy image scanning, GitHub Container Registry (`ghcr.io`) |

---

## 3. Monorepo Directory Structure

```text
/home/nurjaks/Dev/E-commerce architecture/
├── .env.example                          # Local development env template
├── .env.prod.example                     # Production VPS env template (Gitleaks-safe)
├── .gitleaks.toml                        # Gitleaks secret scanner rules
├── .github/workflows/
│   ├── ci.yml                            # 5-stage CI + GHCR Docker Matrix Publish
│   └── cd-deploy.yml                     # Automated / manual SSH CD rollout + readiness probe
├── docker/
│   ├── backend.Dockerfile                # Hardened 3-stage Dockerfile for all 6 NestJS apps (non-root USER node)
│   └── postgres/init-multi-db.sql        # Creates auth_db, catalog_db (+ pg_trgm), order_db, payment_db
├── docker-compose.yml                    # Local 13-container full-stack orchestration
├── docker-compose.prod.yml               # Multi-replica production Compose pulling immutable GHCR images
├── nginx/default.conf                    # Reverse proxy (/api, /socket.io, /products-media, /invoices-private, /)
├── load-tests/
│   ├── catalog-and-cart.k6.js            # 500-VU high-RPS catalog cache & Redis cart benchmark
│   └── flash-sale-checkout.k6.js         # 10-parallel-buyers vs. 1-stock item Saga concurrency test
├── libs/
│   ├── common/src/index.ts               # @CurrentUser, @Roles, @Public, HttpExceptionFilter, AllRpcExceptionFilter,
│   │                                     # LoggingInterceptor (quiet in prod), withInternalHeaders,
│   │                                     # isPrismaUniqueConstraintError, resolveJwtAccessSecret, DependencyHealthIndicator
│   ├── contracts/src/index.ts            # All DTOs, enums, interfaces, TCP patterns, Saga event payloads
│   └── rmq/src/index.ts                  # RabbitMQModule & RabbitMQService (topic exchange, DLQ, retry, graceful drain)
└── apps/
    ├── api-gateway/                      # HTTP port 3000 (Swagger /api/docs, Health /api/health/live & /ready)
    │   └── src/
    │       ├── main.ts                   # rawBody: true, trust proxy (TRUST_PROXY_HOPS), Helmet, CORS, ValidationPipe
    │       ├── gateway.module.ts         # TCP Clients registration, global guards, health controller
    │       ├── minio.service.ts          # S3v4 60s Presigned PUT URLs + legacy multipart upload to products-media
    │       ├── security-redis.service.ts # JWT Blacklist, Atomic SET NX EX Idempotency locks, WAF rate counters
    │       ├── guards/
    │       │   ├── waf-throttler.guard.ts# 300 req/min global, 5 req/min on POST /api/auth/login
    │       │   ├── jwt-auth.guard.ts     # Verifies Bearer JWT + checks Redis jwt_blacklist:<jti>
    │       │   └── roles.guard.ts        # Enforces @Roles(UserRole.ADMIN)
    │       ├── interceptors/
    │       │   └── idempotency.interceptor.ts # 24h Redis response caching & 409 Conflict for in-flight duplicates
    │       └── controllers/
    │           ├── auth.controller.ts    # /api/auth/* (register, login, refresh, logout, me, sessions, 2fa, google)
    │           ├── catalog.controller.ts # /api/catalog/* (categories, products, search, autocomplete, reviews, alerts, discounts, presign)
    │           └── order.controller.ts   # /api/cart/*, /api/orders/* (checkout, list, detail, payment, invoice, refund), /api/payments/webhook/stripe
    ├── auth-service/                     # TCP port 3001, Health HTTP port 3101, PostgreSQL `auth_db`
    │   ├── prisma/schema.prisma          # User, RefreshToken
    │   └── src/
    │       ├── auth.service.ts           # Argon2id, JWT+jti, Refresh Rotation + Reuse Detection, Device Sessions, 2FA, Google OAuth
    │       ├── totp.util.ts              # RFC 6238 TOTP generator/verifier, AES-256-GCM secret encryption, UA parser
    │       ├── auth.controller.ts        # TCP @MessagePattern handlers
    │       └── health.controller.ts      # /health/live, /health/ready (checks Prisma + RabbitMQ)
    ├── catalog-service/                  # TCP port 3002, Health HTTP port 3102, PostgreSQL `catalog_db` + Redis
    │   ├── prisma/schema.prisma          # Category, Product, VerifiedPurchase, Review, StockAlertSubscription, StockMovement, Discount, DiscountRedemption, ProcessedEvent
    │   └── src/
    │       ├── catalog.service.ts        # Cache-aside + jitter, FTS + pg_trgm search & autocomplete, Popular/Recently Viewed,
    │       │                             # Serializable + Optimistic Locking stock reservation, stock rollback, Refund restore,
    │       │                             # Verified Purchase projection, Back-in-Stock restock detection, Authoritative price quotes
    │       ├── catalog.controller.ts     # TCP @MessagePattern handlers
    │       └── health.controller.ts      # /health/live, /health/ready (checks Prisma + Redis + RabbitMQ)
    ├── order-service/                    # TCP port 3003, Health HTTP port 3103, PostgreSQL `order_db` + Redis + MinIO
    │   ├── prisma/schema.prisma          # Order, OrderItem, Outbox, ProcessedEvent
    │   └── src/
    │       ├── cart.service.ts           # Redis Cart `cart:{userId}` (7-day TTL)
    │       ├── order.service.ts          # Authoritative checkout pricing, Promo calculation, Transactional Outbox +
    │       │                             # FOR UPDATE SKIP LOCKED relay, Refund Saga initiation, Inbox event handlers
    │       ├── invoice-storage.service.ts# 60s S3v4 Presigned GET URL for private PDF invoices + fallback PDF generator
    │       ├── order.controller.ts       # TCP @MessagePattern handlers
    │       └── health.controller.ts      # /health/live, /health/ready (checks Prisma + Redis + RabbitMQ)
    ├── payment-service/                  # TCP port 3004, Health HTTP port 3104, PostgreSQL `payment_db`
    │   ├── prisma/schema.prisma          # Payment, ProcessedEvent
    │   └── src/
    │       ├── payment.service.ts        # Stripe Checkout Sessions + raw-body HMAC webhook verification + Mock PSP fallback,
    │       │                             # Idempotent Refund Saga execution, IDOR-protected payment lookup
    │       ├── payment.controller.ts     # TCP @MessagePattern handlers
    │       └── health.controller.ts      # /health/live, /health/ready (checks Prisma + RabbitMQ)
    ├── notification-service/             # HTTP/WebSocket port 3005 (Stateless: RabbitMQ + Socket.IO + SMTP + MinIO)
    │   └── src/
    │       ├── notification.gateway.ts   # Socket.IO server (`user:{userId}` rooms + ADMIN-only `saga:monitor` room)
    │       ├── notification.service.ts   # Consumes Saga events, sends HTML emails + PDF attachments, fans out Back-in-Stock alerts
    │       └── invoice-pdf.service.ts    # Renders PDF invoices with `pdfkit`, uploads to `invoices-private`, emits `invoice.generated`
    └── client/                           # Vue 3 SPA (Vite dev port 5173, production Nginx container port 80)
        └── src/
            ├── api/http.ts               # Axios `/api` client with 401 Refresh Token rotation queue & `X-Viewer-Id`
            ├── services/socket.ts        # Socket.IO `/socket.io` client + BroadcastChannel cross-tab Saga telemetry
            ├── stores/                   # Pinia stores: auth.store.ts, catalog.store.ts, cart.store.ts, order.store.ts, toast.store.ts
            └── views/
                ├── CatalogView.vue       # FTS/fuzzy search, instant autocomplete dropdown, popular searches, filters, recently viewed
                ├── ProductDetailView.vue # Gallery, stock badge, Back-in-Stock alert subscription, Verified Purchase reviews
                ├── CartView.vue          # Slide-over / page Redis cart editor
                ├── CheckoutView.vue      # Promo code application, Idempotency-Key checkout, live WebSocket Saga progress,
                │                         # Stripe Checkout redirect, 1-click PDF Invoice download, 1-click Refund request
                ├── LoginView.vue         # Email/password login, dynamic 6-digit 2FA TOTP challenge step, Google OAuth button
                ├── RegisterView.vue      # Customer signup + Google OAuth button
                ├── SecurityView.vue      # Active Device Sessions manager (revoke single / revoke all) + Google Authenticator 2FA QR setup
                ├── AdminCatalogView.vue  # Admin Studio: direct MinIO Presigned PUT drag-and-drop upload, product CRUD, promo usage limits
                └── SagaMonitorView.vue   # Real-time distributed Saga event visualizer
```

---

## 4. Microservices Ports & Transport Matrix

| Service | Container Name | Main Port / Protocol | Health Port / Endpoint | Backing Stores |
|---|---|---|---|---|
| **Nginx Reverse Proxy** | `shop-nginx` | `80` (HTTP/WS) | — | Routes `/api/*`, `/socket.io/*`, `/products-media/*`, `/invoices-private/*`, `/*` |
| **API Gateway** | `shop-api-gateway` | `3000` (HTTP REST) | `3000` (`/api/health/live`, `/api/health/ready`) | Redis (`jwt_blacklist`, `idempotency`, `ratelimit`), MinIO (`products-media`) |
| **Auth Service** | `shop-auth-service` | `3001` (NestJS TCP) | `3101` (`/health/live`, `/health/ready`) | PostgreSQL (`auth_db`), RabbitMQ |
| **Catalog Service** | `shop-catalog-service` | `3002` (NestJS TCP) | `3102` (`/health/live`, `/health/ready`) | PostgreSQL (`catalog_db` + `pg_trgm`), Redis (`catalog:*`), RabbitMQ |
| **Order Service** | `shop-order-service` | `3003` (NestJS TCP) | `3103` (`/health/live`, `/health/ready`) | PostgreSQL (`order_db`), Redis (`cart:*`), RabbitMQ, MinIO (`invoices-private`) |
| **Payment Service** | `shop-payment-service` | `3004` (NestJS TCP) | `3104` (`/health/live`, `/health/ready`) | PostgreSQL (`payment_db`), RabbitMQ, Stripe API |
| **Notification Service** | `shop-notification-service` | `3005` (HTTP + Socket.IO) | `3005` (`/health/live`, `/health/ready`) | RabbitMQ, SMTP (Mailpit / prod SMTP), MinIO (`invoices-private`) |
| **Vue 3 Client** | `shop-client` | `80` (Internal Nginx) | — | Static SPA assets served behind `shop-nginx` |

---

## 5. Database-per-Service Schemas (PostgreSQL 16 + Prisma)

A single PostgreSQL 16 instance hosts **4 isolated databases** (no cross-database foreign keys or joins; cross-service data is synchronized strictly via RabbitMQ events or TCP RPC):

1. **`auth_db` (`apps/auth-service/prisma/schema.prisma`)**
   - `User`: `id` (UUID PK), `email` (unique), `passwordHash` (nullable for Google OAuth users), `role` (`CUSTOMER` | `ADMIN`), `authProvider` (`LOCAL` | `GOOGLE` | `HYBRID`), `googleId`, `avatarUrl`, `totpSecret` (AES-256-GCM encrypted `enc:v1:<iv>:<tag>:<cipher>`), `totpEnabled`, `createdAt`, `updatedAt`.
   - `RefreshToken`: `id` (UUID PK), `tokenHash` (SHA-256 hex, unique), `familyId` (UUID for Refresh Token Rotation & Reuse Detection), `lastAccessJti` (tracks active JWT `jti` for instant Redis blacklisting on theft/revocation), `userId`, `deviceName`, `userAgent`, `ipAddress`, `expiresAt`, `revoked`, `lastUsedAt`, `createdAt`.
2. **`catalog_db` (`apps/catalog-service/prisma/schema.prisma`)**
   - PostgreSQL extension: `pg_trgm` enabled.
   - `Category`: `id`, `name`, `slug` (unique), `parentId` (self-referencing hierarchy).
   - `Product`: `id`, `title`, `description`, `price` (`Decimal(12,2)`), `stock` (`Int`), `images` (`String[]`), `categoryId`, `isActive`, `version` (`Int`, default 1 — used for Optimistic Locking CAS), `avgRating` (`Decimal(3,2)`), `reviewsCount` (`Int`), `createdAt`, `updatedAt`.
   - `VerifiedPurchase`: `id`, `userId`, `productId`, `orderId`, `purchasedAt` (`@@unique([userId, productId])` — projected asynchronously from `payment.succeeded`).
   - `Review`: `id`, `productId`, `userId`, `userEmail`, `rating` (1–5), `comment`, `createdAt`, `updatedAt` (`@@unique([userId, productId])`).
   - `StockAlertSubscription`: `id`, `productId`, `userId`, `email`, `notifiedAt`, `createdAt` (`@@unique([productId, email])`).
   - `StockMovement`: Immutable inventory audit ledger (`id`, `productId`, `orderId`, `delta`, `type` in `ORDER_RESERVED` | `PAYMENT_FAILED_RESTORE` | `REFUND_RESTORE` | `ADMIN_ADJUSTMENT`, `reason`, `createdAt`).
   - `Discount`: `id`, `code` (unique), `percentage`, `fixedAmount`, `validFrom`, `validUntil`, `maxUses`, `maxUsesPerUser`, `usedCount`, `isActive`.
   - `DiscountRedemption`: `id`, `discountId`, `userId`, `orderId` (unique), `redeemedAt`.
   - `ProcessedEvent`: `eventId` (PK), `eventType`, `processedAt` (Inbox Pattern deduplication table).
3. **`order_db` (`apps/order-service/prisma/schema.prisma`)**
   - `Order`: `id`, `userId`, `status` (`PENDING` | `PAID` | `FAILED` | `CANCELLED` | `REFUNDING` | `REFUNDED`), `totalAmount`, `discountCode`, `invoiceKey` (MinIO key in `invoices-private`), `createdAt`.
   - `OrderItem`: `id`, `orderId`, `productId`, `productTitle`, `quantity`, `unitPrice`.
   - `Outbox`: `id` (UUID PK — also sent as AMQP `messageId` / `eventId`), `aggregateId`, `eventType`, `payload` (JSON), `traceId`, `published`, `attempts`, `createdAt`, `publishedAt`.
   - `ProcessedEvent`: `eventId` (PK), `eventType`, `processedAt`.
4. **`payment_db` (`apps/payment-service/prisma/schema.prisma`)**
   - `Payment`: `id`, `orderId`, `userId`, `userEmail`, `amount`, `status` (`PENDING` | `SUCCESS` | `FAILED` | `REFUNDED`), `provider` (`MOCK` | `STRIPE`), `transactionId`, `stripeSessionId`, `stripePaymentIntentId`, `checkoutUrl`, `itemsPayload` (JSON), `refundTransactionId`, `refundedAt`, `createdAt`.
   - `ProcessedEvent`: `eventId` (PK), `eventType`, `processedAt`.

---

## 6. Event-Driven Choreography Sagas & Distributed Patterns

### A. RabbitMQ Topology (`libs/rmq/src/index.ts`)
- **Primary Exchange:** `shop.events` (`topic`, durable)
- **Dead-Letter Exchange & Queue:** `shop.dlx` (`direct`, durable) → `shop.dlq`
- **Retry Policy:** Failed messages are republished with incremented `x-retry-count` header and exponential backoff up to `MAX_RETRIES = 3`, then routed to `shop.dlq`.
- **Headers Propagated on Every Event:** `x-trace-id` (correlation ID) and AMQP `messageId` / `x-event-id` (deterministic or Outbox UUID for Inbox deduplication).
- **Graceful Shutdown:** All services call `app.enableShutdownHooks()`; on `SIGTERM`, `RabbitMQService.onModuleDestroy()` cancels active consumer tags (`channel.cancel(tag)`) and drains in-flight handlers before closing the AMQP channel.

### B. Checkout Choreography Saga (Happy Path & Compensation Path)
1. **Checkout Request (`POST /api/orders/checkout`):**
   - Protected by `IdempotencyInterceptor` (`X-Idempotency-Key` header using atomic Redis `SET idempotency:<userId>:<key> EX 60 NX`).
   - `OrderService.checkout()` calls `CatalogService.checkStock` via TCP RPC, which returns **authoritative `quotedItems`** (`productId`, `productTitle`, `unitPrice`) directly from `catalog_db` (client-supplied cart prices are never trusted).
   - Validates optional promo code via `CatalogService.validateDiscount` (checking `isActive`, date window, `maxUses`, and `maxUsesPerUser`).
   - Inside a single ACID transaction on `order_db`, creates the `Order` (`PENDING`) + `OrderItem`s and inserts an `order.created` row into `Outbox`.
   - Clears the user's Redis cart (`cart:{userId}`) and triggers `processOutboxBatch()`.
2. **Multi-Replica Outbox Relay (`OrderService.processOutboxBatch`):**
   - Runs eagerly after checkout/refund and every `1500ms` via `@Interval(1500)`.
   - Claims unpublished rows using PostgreSQL `SELECT "id", "eventType", "payload", "traceId" FROM "Outbox" WHERE "published" = false ORDER BY "createdAt" ASC LIMIT 25 FOR UPDATE SKIP LOCKED` inside a transaction so multiple horizontal `order-service` replicas never relay the same row twice.
   - Publishes `order.created` to RabbitMQ with `eventId = outbox.id`.
3. **Stock Reservation (`CatalogService.handleOrderCreated`):**
   - Runs a PostgreSQL `IsolationLevel.Serializable` transaction:
     - Inserts `ProcessedEvent(eventId)` (Inbox Pattern: if `P2002` duplicate, skips immediately).
     - For each item, executes an atomic Compare-And-Swap raw SQL update:
       `UPDATE "Product" SET "stock" = "stock" - qty, "version" = "version" + 1 WHERE "id" = productId AND "version" = current.version AND "stock" >= qty AND "isActive" = true`.
     - Writes an `ORDER_RESERVED` row to `StockMovement`.
     - If `discountCode` is present, atomically increments `Discount.usedCount` (enforcing `maxUses` and `maxUsesPerUser`) and inserts `DiscountRedemption`.
   - **On success:** Invalidates product cache and publishes `catalog.stock.reserved`.
   - **On failure (out of stock / CAS conflict / promo limit):** Publishes `catalog.stock.failed` → `OrderService.handleStockFailed` marks order `CANCELLED` and emits `order.cancelled`.
4. **Payment Processing (`PaymentService.handleStockReserved`):**
   - **Mock PSP Mode (default when `STRIPE_SECRET_KEY` is empty):** Creates `Payment` (`PENDING`), simulates 250ms PSP latency. If `discountCode === 'FAIL_PAYMENT'` or `totalAmount > 999999`, marks payment `FAILED` and publishes `payment.failed`; otherwise marks payment `SUCCESS` (`tx_<hex>`) and publishes `payment.succeeded`.
   - **Stripe Mode (when `STRIPE_SECRET_KEY` is set):** Creates an idempotent Stripe Checkout Session (`checkout.sessions.create`), stores `stripeSessionId` and `checkoutUrl` on `Payment` (`PENDING`), and waits for `POST /api/payments/webhook/stripe` (which verifies `Stripe-Signature` HMAC-SHA256 against `req.rawBody`, deduplicates `stripe:<event.id>` in `ProcessedEvent`, and publishes `payment.succeeded` or `payment.failed`).
5. **Saga Settlement or Compensation:**
   - **If `payment.succeeded`:**
     - `OrderService.handlePaymentSucceeded` (Inbox-protected) marks `Order` as `PAID`.
     - `CatalogService.handlePaymentSucceeded` (Inbox-protected) upserts `VerifiedPurchase` rows so the buyer can review the purchased items.
     - `NotificationService.handlePaymentSucceeded` generates a PDF invoice via `InvoicePdfService` (`pdfkit`), uploads it to private MinIO bucket `invoices-private`, emits `invoice.generated` (which `OrderService.handleInvoiceGenerated` saves to `Order.invoiceKey`), emails the HTML receipt + PDF attachment, and pushes `notification:order_status_updated` (`PAID`) over Socket.IO.
   - **If `payment.failed`:**
     - `CatalogService.handlePaymentFailed` (Inbox-protected) restores product stock (`stock + qty`, `version + 1`), records `PAYMENT_FAILED_RESTORE` in `StockMovement`, deletes `DiscountRedemption` & decrements `Discount.usedCount`, and if any product transitioned `0 -> >0` stock, triggers `emitRestockedAlerts()` (`catalog.product.restocked`).
     - `OrderService.handlePaymentFailed` (Inbox-protected) marks `Order` as `FAILED` and emits `order.cancelled`.

### C. Refund Choreography Saga (`PAID → REFUNDING → REFUNDED`)
1. Customer (owner) or `ADMIN` calls `POST /api/orders/:id/refund` (protected by `IdempotencyInterceptor` + IDOR ownership check).
2. `OrderService.requestRefund` atomically transitions `Order` from `PAID` → `REFUNDING` and inserts `order.refund_requested` into `Outbox`, then relays it via `FOR UPDATE SKIP LOCKED`.
3. `PaymentService.handleOrderRefundRequested` (Inbox-protected) issues a Stripe refund (or mock `ref_<hex>`), transitions `Payment` from `SUCCESS` → `REFUNDED`, and publishes `payment.refunded`.
4. In parallel on `payment.refunded`:
   - `OrderService.handlePaymentRefunded` (Inbox-protected) transitions `Order` from `REFUNDING` → `REFUNDED`.
   - `CatalogService.handlePaymentRefunded` (Inbox-protected) increments product `stock`, writes a `REFUND_RESTORE` audit row in `StockMovement`, invalidates Redis cache, and fires Back-in-Stock alerts if `stock` rose from `0` to `>0`.
   - `NotificationService.handlePaymentRefunded` sends a refund confirmation email and pushes a real-time WebSocket update (`REFUNDED`).

---

## 7. Security Architecture & All 8 Hardened Controls

1. **No Privilege Escalation on Registration:** `RegisterDto` has no `role` property, and `AuthService.register()` unconditionally hardcodes `UserRole.CUSTOMER`.
2. **Server-Side Authoritative Pricing (Zero Price Tampering):** `OrderService.checkout()` ignores client-supplied `unitPrice` in Redis cart items and always prices orders, discounts, and `OrderItem` records from `CatalogService.checkStock`'s authoritative `catalog_db` `quotedItems`.
3. **Strict IDOR Protection Across All User Resources:**
   - `GET /api/orders/:id` (`OrderService.getOrderById`)
   - `GET /api/orders/:id/payment` (`PaymentService.getPaymentByOrderId` checks `payment.userId === userId || userRole === ADMIN`)
   - `GET /api/orders/:id/invoice` (`OrderService.getInvoiceDownloadUrl` checks `order.userId === userId || userRole === ADMIN`)
   - `POST /api/orders/:id/refund` (`OrderService.requestRefund` checks `order.userId === userId || userRole === ADMIN`)
   - `DELETE /api/auth/sessions/:id` (`AuthService.revokeSession` checks `session.userId === userId`)
4. **Authenticated WebSocket Rooms (`NotificationGateway`):**
   - WebSocket CORS is restricted to `CORS_ORIGINS`.
   - Unauthenticated sockets are disconnected unless `ALLOW_PUBLIC_SAGA_MONITOR=true`.
   - Authenticated users join only their private `user:{userId}` room; only `UserRole.ADMIN` joins `saga:monitor`.
5. **Production Fail-Fast Secrets & Admin Seed Guard:**
   - `resolveJwtAccessSecret()` in `libs/common/src/index.ts` throws on startup if `NODE_ENV === 'production'` and `JWT_ACCESS_SECRET` is unset.
   - `AuthService.seedDefaultAdmin()` is skipped when `NODE_ENV === 'production'` unless `SEED_DEFAULT_ADMIN === 'true'`.
6. **Spoof-Proof WAF Rate Limiting (`WafThrottlerGuard`):**
   - `apps/api-gateway/src/main.ts` configures Express `app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1))` (`1` for local Nginx, `2` on `oracle-main` behind `shared-caddy` → `shop-nginx`).
   - `WafThrottlerGuard` uses Express-resolved `request.ip` (preventing client `X-Forwarded-For` header spoofing) and enforces `5 req/min` on `POST /api/auth/login` and `300 req/min` globally.
7. **Atomic Redis Idempotency Lock (`SET ... EX 60 NX`):**
   - `SecurityRedisService.acquireIdempotencyLock()` uses atomic `redis.set(key, record, 'EX', 60, 'NX')`, eliminating the `GET`-then-`SET` TOCTOU race window and returning `409 Conflict` for concurrent in-flight duplicates.
8. **AES-256-GCM Encryption at Rest for 2FA TOTP Secrets:**
   - `encryptTotpSecret()` / `decryptTotpSecret()` in `apps/auth-service/src/totp.util.ts` encrypts Base32 TOTP secrets using AES-256-GCM (`enc:v1:<12-byte-iv-hex>:<16-byte-tag-hex>:<ciphertext-hex>`) with key derived from `TOTP_ENCRYPTION_KEY` (and transparent backward compatibility for legacy plaintext Base32 strings).
9. **Refresh Token Rotation with Family Reuse Detection:**
   - Every `POST /api/auth/refresh` revokes the used refresh token and issues a new token sharing the same `familyId`.
   - If an already-revoked refresh token is replayed (token theft), `AuthService.refreshTokens` immediately revokes the entire `familyId` in PostgreSQL and returns all `revokedJtis` to `api-gateway`, which blacklists every active access token `jti` in Redis (`jwt_blacklist:<jti>`).

---

## 8. Complete REST API Endpoints (`/api/*` on `api-gateway`)

### Health & Docs
- `GET /api/docs` — Interactive OpenAPI 3.0 / Swagger UI
- `GET /api/health`, `GET /api/health/live`, `GET /api/health/ready` — Public liveness & readiness probes

### Auth & Account Security (`/api/auth/*`)
- `POST /api/auth/register` — Public customer signup (sets `HttpOnly; SameSite=Strict` `refresh_token` cookie)
- `POST /api/auth/login` — Email/password login (`5 req/min` WAF limit; returns `401 2FA_REQUIRED` if TOTP is enabled and `totpCode` omitted)
- `POST /api/auth/refresh` — Rotates `refresh_token` cookie (or body `refreshToken`) with family Reuse Detection
- `POST /api/auth/logout` — Revokes refresh token in DB, blacklists access token `jti` in Redis, clears cookie
- `GET /api/auth/me` — Current authenticated user profile
- `GET /api/auth/sessions` — List active non-expired device sessions (`isCurrent` flag, browser/OS name, IP, timestamps)
- `POST /api/auth/sessions/revoke-all` — Revoke all sessions across all devices and blacklist all active `jti`s
- `DELETE /api/auth/sessions/:sessionId` — Revoke a specific session family (IDOR-protected)
- `POST /api/auth/2fa/setup` — Generate Base32 TOTP secret (stored AES-256-GCM encrypted) + `otpauth://` URI + QR Data URL
- `POST /api/auth/2fa/enable` — Verify 6-digit code and enable 2FA
- `POST /api/auth/2fa/disable` — Verify 6-digit code and disable 2FA
- `GET /api/auth/google` & `GET /api/auth/google/callback` — Google OAuth 2.0 flow with CSRF `oauth_state` cookie

### Catalog, Search, Reviews, Alerts & Discounts (`/api/catalog/*`)
- `GET /api/catalog/categories` — Cached category list (`catalog:categories:all`)
- `POST /api/catalog/categories` — (`ADMIN`) Create category
- `GET /api/catalog/products` — Paginated products with FTS + `pg_trgm` fuzzy `search`, `categoryId`, `minPrice`, `maxPrice`, `inStockOnly`, `sortBy` (`relevance` | `newest` | `price_asc` | `price_desc`)
- `GET /api/catalog/products/autocomplete?q=...&limit=6` — Instant prefix + trigram autocomplete suggestions
- `GET /api/catalog/search/popular?limit=8` — Top search terms from Redis Sorted Set (`catalog:search:popular`)
- `GET /api/catalog/products/recently-viewed?limit=6` — Per-user/viewer recently viewed products from Redis Sorted Set (`catalog:recent:{viewerId}`)
- `GET /api/catalog/products/:id` — Product detail (also records view in `catalog:recent:{viewerId}`)
- `GET /api/catalog/products/:id/reviews` — Product reviews + `avgRating`, `reviewsCount`, `canReview`, `hasReviewed`
- `POST /api/catalog/products/:id/reviews` — Submit 1–5 star review (enforces `VerifiedPurchase` check)
- `POST /api/catalog/products/:id/stock-alert` — Subscribe email to Back-in-Stock alert for out-of-stock product
- `GET /api/catalog/products/:id/stock-alert` — Check subscription status
- `POST /api/catalog/products` / `PATCH /api/catalog/products/:id` / `DELETE /api/catalog/products/:id` — (`ADMIN`) Product CRUD
- `POST /api/catalog/upload/presign` — (`ADMIN`) Issue 60s S3v4 Presigned PUT URL (`image/jpeg|png|webp|gif`, max 10 MB) for direct browser-to-MinIO upload
- `POST /api/catalog/upload` — (`ADMIN`) Legacy multipart image upload fallback
- `GET /api/catalog/discounts` / `POST /api/catalog/discounts` / `PATCH /api/catalog/discounts/:id` / `DELETE /api/catalog/discounts/:id` — (`ADMIN`) Promo code CRUD (with `maxUses` & `maxUsesPerUser`)
- `GET /api/catalog/discounts/validate/:code` — Validate promo code (public / optional user context)

### Cart, Orders, Invoices, Refunds & Webhooks (`/api/cart/*`, `/api/orders/*`, `/api/payments/*`)
- `GET /api/cart` / `POST /api/cart/items` / `PATCH /api/cart/items` / `DELETE /api/cart/items/:productId` / `DELETE /api/cart` — Authenticated Redis cart operations
- `POST /api/orders/checkout` — Idempotent (`X-Idempotency-Key`) checkout via Transactional Outbox + authoritative catalog pricing
- `GET /api/orders` — List authenticated user's orders
- `GET /api/orders/:id` — Get single order details (IDOR-protected)
- `GET /api/orders/:id/payment` — Get payment transaction details for an order (IDOR-protected)
- `GET /api/orders/:id/invoice` — Get 60s Presigned GET URL to download private PDF invoice from `invoices-private` (IDOR-protected)
- `POST /api/orders/:id/refund` — Idempotent (`X-Idempotency-Key`) Refund Saga initiation (`PAID → REFUNDING → REFUNDED`, IDOR-protected)
- `POST /api/payments/webhook/stripe` — Public raw-body Stripe webhook endpoint (`Stripe-Signature` HMAC-SHA256 verification + Inbox deduplication)

---

## 9. Verification Commands, Test Suites & Live k6 Benchmark Results

### Essential NPM Scripts
```bash
npm run typecheck          # TypeScript compiler check across all apps & libs (0 errors)
npm run lint               # ESLint with --max-warnings=0 (0 warnings)
npm test                   # Run all 8 unit + Supertest test files (57 tests)
npm run test:coverage      # Run Vitest with >=80% coverage gate (currently ~85.9% lines, 90.7% functions)
npm run test:integration   # Run real PostgreSQL 16 + Redis 7 concurrency & Inbox integration tests (5 tests)
npm run build              # Generate all 4 Prisma clients, compile backend TS, link paths, build Vue 3 SPA
```

### Real `grafana/k6` Benchmark Results (Measured on Docker Stack)

1. **Flash-Sale Concurrency Test (`load-tests/flash-sale-checkout.k6.js`):**
   - **Scenario:** 10 simultaneous virtual users racing to checkout the **last 1 item in stock** (`stock = 1`, price `\$499.99`), with Buyer #0 sending a tampered `\$0.01` cart price and all 10 attempting `"role": "ADMIN"` registration.
   - **Command:** `docker run --rm --network host -i grafana/k6 run - < load-tests/flash-sale-checkout.k6.js`
   - **Result:**
     - **Checks Passed:** `100.00%` (`29/29` checks)
     - **Winner (`PAID`):** Strictly **`1`** order
     - **Rejected / Compensated:** Strictly **`9`** orders (`4` fast-rejected `400` at pre-check + `5` Saga-compensated `CANCELLED` via `SERIALIZABLE` + Optimistic Locking CAS)
     - **Final Database Stock:** Strictly **`0`** (zero overselling, never negative)
     - **Live Security Assertions:** All 10 users assigned `CUSTOMER`; tampered `\$0.01` cart price charged authoritative `\$499.99`
     - **Latency:** Checkout API `avg = 76.48ms` (`p95 = 122.5ms`); Full E2E Saga settlement `avg = 323.66ms` (`p95 = 430.75ms`)

2. **High-Concurrency Catalog & Redis Cart Benchmark (`load-tests/catalog-and-cart.k6.js`):**
   - **Scenario:** Ramp up to **500 concurrent Virtual Users** over 60s hammering `GET /api/catalog/categories`, `GET /api/catalog/products`, and `POST /api/cart/items` on a single Node.js replica per service.
   - **Progression Across Optimizations:**
     - **Run 1 (Before Nginx upstream keepalive pool):** `650.93 req/s` (`39,152` reqs), `20.67%` `502` errors due to ephemeral TCP port exhaustion (`errno 99`), `p95 = 772.18ms`.
     - **Run 2 (+ Nginx `upstream api_gateway_backend { keepalive 128; }`):** `944.78 req/s` (`56,867` reqs), **`0.00%` errors**, `p95 = 448.77ms`.
     - **Run 3 (+ Quiet Production HTTP Logging in `LoggingInterceptor`):** **`1,051.17 req/s`** (**`63,290` requests in 60s**), **`0.00%` errors (`63,288 / 63,288` checks passed)**, **`avg = 149.36ms`**, **`med = 116.6ms`**, **`p95 = 380.14ms`**, **`min = 1.14ms`**.

---

## 10. CI/CD Pipelines & Live Server Deployment Details

### A. GitHub Actions Workflows
- **CI (`.github/workflows/ci.yml`):**
  - Stage 0: Gitleaks secret scan
  - Stage 1: ESLint + Typecheck + Full Monorepo Build
  - Stage 2: Vitest Unit & Supertest (`>= 80%` coverage gate)
  - Stage 3: Real PostgreSQL 16 + Redis 7 integration tests
  - Stage 4: 7-service Docker Buildx matrix + GHCR push (`ghcr.io/nurjaks/e-commerce-microservices-<service>`) + Trivy scan
  - *Note on Stage 4:* In commit `1dcffef`, Stages 0, 1, 2, and 3 all passed on GitHub Actions, while Stage 4 failed at job setup because `aquasecurity/trivy-action@0.28.0` is not a valid release tag in `aquasecurity/trivy-action` (replace `@0.28.0` with `@0.24.0` or `@master` in `.github/workflows/ci.yml` line 223 to make Stage 4 green).
- **CD (`.github/workflows/cd-deploy.yml`):**
  - Triggers after CI succeeds on `main` or manually via `workflow_dispatch`.
  - Uses GitHub Environment secrets (`DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, optional `DEPLOY_PORT`, `DEPLOY_PATH`).

### B. How `oracle-main` (`http://92.5.154.45`) Is Deployed
- On `oracle-main` (`ssh server`), the repo lives at `~/apps/E-commerce-microservices`.
- Because `oracle-main` is an **ARM64 (`aarch64`)** host that co-hosts `zodtech.kz` and `phishguard` behind `shared-caddy` (`~/infra`), deployment uses:
  1. `~/apps/E-commerce-microservices/docker-compose.yml` (tracked in Git)
  2. `~/apps/E-commerce-microservices/docker-compose.override.yml` (server-only override that attaches `shop-nginx` to external `proxy_net`, removes host port conflicts on `5432`/`6379`/`80`/`9000`, binds internal ports to `127.0.0.1`, exposes RabbitMQ UI on `:8080` and Mailpit UI on `:8000`, and sets `FRONTEND_PUBLIC_URL=http://92.5.154.45`, `MINIO_PUBLIC_URL=http://92.5.154.45`, `CORS_ORIGINS`, `TRUST_PROXY_HOPS=2`, and `LOG_HTTP_REQUESTS=false`).
  3. `~/apps/E-commerce-microservices/.env` (`chmod 600`, server-only file holding 256-bit `JWT_ACCESS_SECRET` and `TOTP_ENCRYPTION_KEY`).
- **Standard command to deploy updates to `oracle-main`:**
  ```bash
  ssh server 'cd ~/apps/E-commerce-microservices && git pull --ff-only origin main && docker compose up -d --build --wait && docker compose up -d --force-recreate nginx'
  ```
