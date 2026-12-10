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
