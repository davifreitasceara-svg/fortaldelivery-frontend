# FortalDelivery — Frontend

Interface web moderna do **FortalDelivery v2** (React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + TanStack Query v5 + Leaflet).

## Funcionalidades Principais
- **Cardápio Digital (`/pedir/:sigla`):** vitrine multi-segmento (Pizzaria, Sushi, Burger, Açaí, Marmitaria/Pratos, Sorveteria, Bebidas), combos configuráveis, carrinho em 4 etapas, barra fixa inferior estilo app, múltiplos endereços salvos com GPS + mapa interativo + ponto de referência obrigatório, cartão fidelidade digital, brindes promocionais e avaliações pós-entrega.
- **Acompanhamento de Pedido (`/pedido/:rastreio`):** status em tempo real, pagamento online (PIX/Cartão via Mercado Pago e PagSeguro), resumo estruturado para WhatsApp e avaliação pós-entrega.
- **Painel Administrativo (`/admin/login`):** gestão de pedidos, cardápio completo, combos, mesas/comandas, KDS, logística e fretes (7 modalidades + mapa de áreas), clientes, relatórios, caixa, fidelidade, brindes, avaliações, chatbot WhatsApp (QR Code integrado) e iFood.

## Como rodar localmente

```bash
npm install
npm run dev
```

Por padrão, o Vite roda em `http://localhost:5173` e faz proxy de `/api` e `/uploads` para o backend em `http://127.0.0.1:3001` (configurado em `vite.config.ts`).

## Build de produção

```bash
npm run build
```
