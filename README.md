# AI Shopping Agent

A full-stack, multi-agent conversational AI shopping and commerce orchestration platform built with **Next.js 16**, **React 19**, **TypeScript**, **Prisma (PostgreSQL / Supabase)**, **Google Gemini**, and the **Model Context Protocol (MCP)**.

The assistant guides shoppers end-to-end through natural language product discovery, semantic category browsing, cart management, delivery & parcel tracking checks, local service discovery, order history lookups, and a structured multi-step conversational checkout flow.

---

## Key Features

- **Multi-Agent Orchestration**: Specialized LLM agents collaborate across intent classification, action routing (`routerAgent`), free-form cart modification (`cartModifierAgent`), exploratory category browsing (`categoryBrowseAgent`), and checkout state transitions (`orderAgent`).
- **Real-Time Streaming & Transparent Reasoning**: Streams Server-Sent Events (SSE) from `/api/chat` with live collapsible thinking steps, parallel search terms, and active tool-call indicators.
- **Parallel Product Discovery & Relevance Scoring**: Runs parallel variant queries against a Commerce MCP server and validates results with an LLM relevance scorer to rank and deduplicate products.
- **Semantic Category Browsing**: Matches broad exploratory queries to catalog categories, extracts live items via Cheerio HTML parsing, and merges overlapping subcategories into clean UI product groups.
- **Conversational Checkout State Machine**: Manages quantity confirmation, saved vs. new delivery addresses with Google Maps geocoding, delivery date & gift message selection, delivery fee verification, and payment method selection (COD / Card) directly inside the chat timeline.
- **Logistics, Local Services & Order History**: Checks delivery feasibility and flat-rate shipping quotes, tracks existing orders, surfaces verified local home-service providers, and displays past orders in a dedicated viewer.
- **Multilingual Persona & Query Autocomplete**: Supports natural multilingual responses alongside an LLM-powered query autocomplete endpoint (`/api/chat/autocomplete`).

---

## 1. System Architecture

The core orchestration pipeline consists of six layers:

1. **Chat Orchestrator Endpoint (`src/app/api/chat/route.ts`)**: Main Next.js API handler that persists chat sessions and messages in PostgreSQL via Prisma, runs intent classification, invokes the Router Agent, executes pillar tools, and streams structured SSE events to the web client.
2. **Intent & Search Term Classifier**: First-pass Gemini classifier that enforces guardrails, extracts search keywords and price bounds, and classifies queries into `product`, `category_browse`, `delivery`, `service`, `qa`, or `order_history`.
3. **Router Agent (`src/lib/agents/routerAgent.ts`)**: State-aware coordinator that evaluates conversation history and active `CheckoutSession` state to choose the next macro action (`shop`, `checkout_start`, `checkout_continue`, `checkout_pause`, `cart_modify`, `checkout_cancel`).
4. **Cart Modifier Agent (`src/lib/agents/cartModifierAgent.ts`)**: Translates natural language cart instructions (e.g., *"add the second item"*, *"change quantity to 3"*, *"remove the chocolate box"*) into structured cart mutations using recent conversation context.
5. **Order Agent (`src/lib/agents/orderAgent.ts`)**: Drives the conversational checkout state machine, extracting structured quantities, addresses, delivery dates, gift messages, and payment preferences while determining whether to stay on or advance the active phase.
6. **Pillar Tool & MCP Layer (`src/lib/tools.ts`, `src/lib/mcpClient.ts`)**: Connects to an external Commerce MCP server, logistics/tracking tools, Cheerio category scraper (`src/lib/categoryPageScraper.ts`), Google Maps Geocoding, local service provider registries, and Gemini Google Search Grounding.

---

## 2. Complete Agent Working Flow

```mermaid
flowchart TD

    classDef client fill:#E1F5FE,stroke:#0288D1,stroke-width:2px,color:#01579B;
    classDef core fill:#E8F5E9,stroke:#388E3C,stroke-width:2px,color:#1B5E20;
    classDef agent fill:#FFF3E0,stroke:#F57C00,stroke-width:2px,color:#E65100;
    classDef db fill:#ECEFF1,stroke:#455A64,stroke-width:2px,color:#263238;
    classDef ext fill:#F3E5F5,stroke:#7B1FA2,stroke-width:2px,color:#4A148C;

    User["User (Web Client)"]:::client
    POSTChat["POST /api/chat Orchestrator\nsrc/app/api/chat/route.ts"]:::core
    DB[("Prisma PostgreSQL DB\nUsers, Sessions, Messages, Cart, Orders")]:::db

    User -->|Message + Selected Products| POSTChat
    POSTChat -->|Persist Message / Load History| DB

    IntentClassifier["1st Pass: Intent & Search Classifier\n(Gemini Fast Model)"]:::core
    POSTChat --> IntentClassifier
    IntentClassifier -->|product / category_browse / delivery / service / qa / order_history| POSTChat

    RouterAgent["Router Agent\nsrc/lib/agents/routerAgent.ts"]:::agent
    POSTChat -->|History + Checkout State| RouterAgent
    RouterAgent -->|Macro Action| ActionSwitch{"Action?"}:::agent

    ActionSwitch -->|checkout_cancel| CancelHandler["Cancel Checkout Flow"]:::core
    ActionSwitch -->|checkout_start| StartHandler["Start Checkout Flow"]:::core
    ActionSwitch -->|cart_modify| CartModifyHandler["Cart Modification Flow"]:::core
    ActionSwitch -->|checkout_continue| CheckoutContinueHandler["Checkout Progress Flow"]:::core
    ActionSwitch -->|shop / checkout_pause| ShopHandler["Shop & General Q&A Flow"]:::core

    CancelHandler -->|Clear CheckoutSession & Cart| DB
    CancelHandler -->|Stream Cancelled Event| User

    StartHandler -->|Load Cart & Saved Addresses| DB
    StartHandler -->|Verify Stock Availability| MCPCommerce["Commerce MCP Server"]:::ext
    StartHandler -->|Create CheckoutSession: qty_ask| DB
    StartHandler -->|Stream qty_ask Step| User

    CartModifier["Cart Modifier Agent\nsrc/lib/agents/cartModifierAgent.ts"]:::agent
    CartModifyHandler -->|Parse Free-Form Cart Intent| CartModifier
    CartModifier -->|add / remove / update_qty| CartModifyHandler
    CartModifyHandler -->|Update Cart & Reset Phase if Needed| DB
    CartModifyHandler -->|Stream Updated Cart| User

    OrderAgent["Order Agent\nsrc/lib/agents/orderAgent.ts"]:::agent
    CheckoutContinueHandler -->|Evaluate Current Phase| OrderAgent
    OrderAgent -->|Extract Fields & Next Phase| CheckoutContinueHandler

    Geocoding["Google Geocoding API"]:::ext
    CheckDelivery["Delivery Check MCP Tool"]:::ext
    OrderAPI["Order Service / POST /api/order"]:::core

    CheckoutContinueHandler -->|new_address_form to delivery_date_ask| Geocoding
    CheckoutContinueHandler -->|delivery_date_ask to payment_ask| CheckDelivery
    CheckoutContinueHandler -->|payment_ask to confirmed| OrderAPI

    OrderAPI -->|Submit Order via MCP| MCPCommerce
    OrderAPI -->|Save Order & Clear Cart| DB
    CheckoutContinueHandler -->|Update CheckoutSession| DB
    CheckoutContinueHandler -->|Stream Next Checkout Step| User

    SearchProducts["Product Search MCP"]:::ext
    CategoryAgent["Category Browse Agent\nsrc/lib/agents/categoryBrowseAgent.ts"]:::agent
    Scraper["Cheerio Category Scraper"]:::core
    RelevanceCheck["Gemini Relevance Validator"]:::core
    LogisticsAPI["Logistics & Tracking MCP"]:::ext
    SpecialtyTagging["Local Artisan / Specialty Tagging"]:::core
    ServiceRegistry["Local Services Registry"]:::core
    GroundingSearch["Google Search Grounding"]:::ext
    OrderHistory["Order History Viewer"]:::core

    ShopHandler -->|Product Search| SearchProducts
    ShopHandler -->|Category Browse| CategoryAgent
    CategoryAgent -->|Matched Subcategories| Scraper
    SearchProducts --> RelevanceCheck
    Scraper -->|Merge & Deduplicate| RelevanceCheck
    RelevanceCheck --> ShopHandler

    ShopHandler -->|Delivery & Tracking| LogisticsAPI
    ShopHandler -->|Specialty Sellers| SpecialtyTagging
    ShopHandler -->|Home Services| ServiceRegistry
    ShopHandler -->|Policy & General Q&A| GroundingSearch
    ShopHandler -->|Order History| OrderHistory

    OrderHistory -->|Query Past Orders| DB
    OrderHistory --> ShopHandler
    LogisticsAPI --> ShopHandler
    SpecialtyTagging --> ShopHandler
    ServiceRegistry --> ShopHandler
    GroundingSearch --> ShopHandler

    ShopHandler -->|Stream SSE Response & Cards| User
    ShopHandler -->|Save Assistant Message & Products| DB
```

---

## 3. Conversational Checkout State Machine

Checkout state is stored as a single source of truth in the `CheckoutSession` table and transitioned cooperatively by the **Router Agent**, **Order Agent**, and **Chat Orchestrator**.

```mermaid
stateDiagram-v2
    [*] --> qty_ask : User starts checkout (checkout_start)

    qty_ask --> qty_ask : Quantity adjusted or unclear (stay=true)
    qty_ask --> delivery_ask : User confirms quantity

    delivery_ask --> delivery_date_ask : User selects a saved address
    delivery_ask --> new_address_form : User chooses to enter a new address
    delivery_ask --> delivery_ask : Unclear response (stay=true)

    new_address_form --> delivery_date_ask : Address submitted & geocoded

    delivery_date_ask --> payment_ask : Delivery date & message confirmed (fee checked)
    delivery_date_ask --> delivery_date_ask : Unavailable date or unclear (stay=true)

    payment_ask --> confirmed : Payment method selected (COD / Card) & order placed
    payment_ask --> payment_ask : Unclear response (stay=true)

    confirmed --> [*]

    qty_ask --> [*] : Cancel Checkout (checkout_cancel)
    delivery_ask --> [*] : Cancel Checkout
    new_address_form --> [*] : Cancel Checkout
    delivery_date_ask --> [*] : Cancel Checkout
    payment_ask --> [*] : Cancel Checkout
```

---

## 4. Component Details & Design Decisions

### Intent & Search Classification
Acts as a lightweight gateway before invoking commerce tools. It filters off-topic queries, extracts clean search terms and price constraints, and distinguishes specific product searches from broad exploratory queries (e.g., *"birthday gifts"*, *"flowers"*) that benefit from Category Browse.

### Router Agent (`src/lib/agents/routerAgent.ts`)
Eliminates brittle regex routing by inspecting active checkout state and recent turns. Supports **`checkout_pause`**: if a shopper asks a side question (such as a shipping policy or product comparison) mid-checkout, the router temporarily routes to the shop/Q&A loop without discarding the active cart or checkout progress.

### Cart Modifier Agent (`src/lib/agents/cartModifierAgent.ts`)
Parses unstructured requests against the active cart and the last 5 assistant turns of displayed products so shoppers can say *"add the first one"* or *"make it two"* naturally.

### Order Agent (`src/lib/agents/orderAgent.ts`)
Extracts structured checkout fields (`quantity`, `updatedCartItems`, `usesSavedAddress`, `selectedAddressId`, `deliveryDate`, `personalMessage`, `paymentMethod`) and deterministically restores the active phase when a shopper clicks **Resume Checkout**.

### Category Browse Agent (`src/lib/agents/categoryBrowseAgent.ts`)
Evaluates exploratory queries against a cached catalog category tree, selects the top 1–3 subcategories, groups semantically overlapping categories into a single unified section, scrapes live catalog entries via Cheerio, and deduplicates items by ID after LLM relevance filtering.

### Order History Viewer
Retrieves authenticated user orders (`Order` and `OrderItem` records in Prisma) both via conversational queries (`order_history` intent) and through the interactive sidebar `OrdersPanel`, allowing users to review past orders, line items, and order references.

---

## 5. Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 16 (App Router), React 19, TypeScript 5 |
| **Styling & UI** | Tailwind CSS v4, Lucide React |
| **AI & Agents** | Google Gemini SDK (`@google/genai`) with Google Search Grounding |
| **Commerce Integration** | Model Context Protocol (`@modelcontextprotocol/sdk`), Cheerio |
| **Database & ORM** | PostgreSQL (Supabase) + Prisma 5 (`prisma/schema.prisma`) |
| **Authentication** | Supabase Auth (`@supabase/supabase-js`, `@supabase/ssr`) |
| **Maps & Geocoding** | Google Maps JavaScript API (`@react-google-maps/api`) |
| **Deployment** | Railway / Nixpacks (`nixpacks.toml`) or Docker |

---

## 6. Project Structure

```text
.
├── prisma/
│   ├── schema.prisma                # User, Order, OrderItem, ChatSession, CheckoutSession, ChatMessage
│   └── migrations/                  # PostgreSQL Prisma migrations
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/sync/           # Sync Supabase user into Prisma DB
│   │   │   ├── chat/                # Main SSE chat orchestrator + autocomplete endpoint
│   │   │   ├── delivery/            # Delivery availability & shipping rate lookup
│   │   │   ├── order/               # Order creation via Commerce MCP
│   │   │   ├── orders/              # Authenticated order history API
│   │   │   ├── session/             # Chat session CRUD & cart persistence
│   │   │   ├── track/               # Order / parcel tracking endpoint
│   │   │   └── user/profile/        # Saved addresses & user profile API
│   │   ├── auth/callback/           # OAuth / magic-link auth callback
│   │   └── c/[id]/                  # Shareable / deep-linked chat session page
│   ├── components/
│   │   ├── auth/                    # AuthModal
│   │   ├── chat/                    # ChatWorkspace, ChatMessageTimeline, ChatInputArea,
│   │   │   │                        # ThinkingPanel, CartModal, ProductCard, ProductGrid,
│   │   │   │                        # ProductCatalogModal, ShareChatModal, AgeVerificationModal
│   │   │   └── cards/               # OrderStepBubble, OrderFlowCard, CheckoutCard,
│   │   │                            # DeliveryCard, DeliveryDateBubble, ServiceListingCard, TrackingCard
│   │   ├── header/                  # GlobalHeader, LanguagePopover, LocationPopover
│   │   ├── landing/                 # LandingWorkspace, PillarSuggestionGrid
│   │   ├── profile/                 # AddressManager, SettingsModal
│   │   └── sidebar/                 # GlobalSidebar, OrdersPanel, SidebarHistoryList
│   ├── context/                     # AuthContext, SourcingContext (SSE stream & cart state)
│   ├── constants/                   # Supported delivery cities & lookup sets
│   ├── lib/
│   │   ├── agents/                  # routerAgent, cartModifierAgent, orderAgent, categoryBrowseAgent
│   │   ├── prompts/                 # Centralized conversational personality prompts
│   │   ├── supabase/                # Browser & server Supabase clients
│   │   ├── mcpClient.ts             # Commerce & logistics MCP client wrapper
│   │   ├── tools.ts                 # Multi-pillar search, delivery, tracking & service tools
│   │   ├── categoryPageScraper.ts   # Cheerio HTML/JSON-LD catalog scraper
│   │   ├── checkoutContext.ts       # CheckoutSession DB state helpers
│   │   ├── orderService.ts          # Order placement & persistence service
│   │   ├── nlp.ts                   # Intent types & extraction utilities
│   │   ├── config.ts                # Environment variable validation
│   │   └── db.ts                    # Prisma client singleton
│   └── types/                       # Shared TypeScript interfaces (sourcing.ts)
├── .env.example                     # Environment variable template
├── nixpacks.toml                    # Nixpacks / Railway build & start config
└── package.json
```

---

## 7. Getting Started

### Prerequisites

- **Node.js 20+** and **npm**
- **PostgreSQL** database (e.g., Supabase PostgreSQL with pooler + direct URLs)
- **Supabase** project (URL + anon key for authentication)
- **Google Gemini API Key** (from Google AI Studio)
- **Google Maps API Key** (with Maps JavaScript API & Geocoding enabled)
- **Commerce MCP Server URL** (configurable via environment variables)

### 1. Clone & Install Dependencies

```bash
git clone <your-repo-url>
cd ai-shopping-agent
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and populate your credentials:

```bash
cp .env.example .env
```

| Variable | Description |
| :--- | :--- |
| `DATABASE_URL` | Pooled PostgreSQL connection URL used by Prisma at runtime |
| `DIRECT_URL` | Direct PostgreSQL URL used by Prisma for running migrations |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anonymous key |
| `GEMINI_API_KEY` | Google Gemini API key |
| `FAST_GEMINI_MODEL` | Fast model ID for intent classification and lightweight extraction |
| `REASONING_GEMINI_MODEL` | Primary Gemini model ID for response synthesis and agent reasoning |
| `AUTO_COMPLETE_LLM` | Fast model ID for next-phrase query autocomplete |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps API key for address pin selection and geocoding |
| `KAPRUKA_MCP_URL` / `KAPRUKA_MCP_TIMEOUT_MS` | Commerce MCP server endpoint and request timeout (ms) |
| `NEXT_PUBLIC_SITE_URL` | Public deployment URL used for auth callbacks and shareable links |
| `BRIGHTDATA_API_KEY` / `BRIGHTDATA_ZONE` | Optional proxy unlocker credentials for production category scraping |

### 3. Run Database Migrations & Generate Prisma Client

```bash
npx prisma generate
npm run migrate
```

### 4. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 8. Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Generate Prisma client and build production bundle |
| `npm run migrate` | Apply pending Prisma migrations (`prisma migrate deploy`) |
| `npm run start` | Start production Next.js server |
| `npm run lint` | Run ESLint across the codebase |
| `npm run clean` | Remove the `.next` build cache |

---

## 9. Deployment

The repository includes [nixpacks.toml](nixpacks.toml) for zero-config deployment on Railway (or any Nixpacks-compatible host):

- **Install**: `npm ci`
- **Build**: `npx prisma generate && npm run build`
- **Start**: `npm start`

Make sure all environment variables from `.env.example` are configured in your hosting provider before deploying.
