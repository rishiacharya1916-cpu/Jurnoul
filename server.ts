import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

interface RateCache {
  rate: number;
  source: string;
  updatedAt: string;
  fetchedAtMs: number;
}

let rateCache: RateCache | null = null;
const CACHE_TTL_MS = 15_000;

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'JournalTradingPlanner/1.0',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveUsdtInr(): Promise<RateCache> {
  const nowMs = Date.now();
  if (rateCache && nowMs - rateCache.fetchedAtMs < CACHE_TTL_MS) {
    return rateCache;
  }

  const providers: Array<{ name: string; fetchRate: () => Promise<number> }> = [
    {
      name: 'CoinGecko',
      fetchRate: async () => {
        const data = (await fetchJsonWithTimeout(
          'https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=inr'
        )) as { tether?: { inr?: number } };
        return Number(data?.tether?.inr);
      },
    },
    {
      name: 'Coinbase',
      fetchRate: async () => {
        const data = (await fetchJsonWithTimeout(
          'https://api.coinbase.com/v2/exchange-rates?currency=USDT'
        )) as { data?: { rates?: { INR?: string } } };
        return Number(data?.data?.rates?.INR);
      },
    },
    {
      name: 'CurrencyAPI',
      fetchRate: async () => {
        const data = (await fetchJsonWithTimeout(
          'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usdt.json'
        )) as { usdt?: { inr?: number } };
        return Number(data?.usdt?.inr);
      },
    },
    {
      name: 'ExchangeRate-API',
      fetchRate: async () => {
        const data = (await fetchJsonWithTimeout(
          'https://open.er-api.com/v6/latest/USD'
        )) as { rates?: { INR?: number } };
        return Number(data?.rates?.INR);
      },
    },
  ];

  for (const provider of providers) {
    try {
      const rawRate = await provider.fetchRate();
      if (Number.isFinite(rawRate) && rawRate > 1 && rawRate < 10_000) {
        const entry: RateCache = {
          rate: Math.round(rawRate * 100) / 100,
          source: provider.name,
          updatedAt: new Date().toISOString(),
          fetchedAtMs: Date.now(),
        };
        rateCache = entry;
        return entry;
      }
    } catch {
      // Try next upstream provider
    }
  }

  if (rateCache) {
    return rateCache;
  }

  throw new Error('Unable to fetch live USDT/INR rate from any provider');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/usdt-inr', async (_req, res) => {
    try {
      const data = await fetchLiveUsdtInr();
      res.set('Cache-Control', 'no-store');
      res.json({
        rate: data.rate,
        source: data.source,
        updatedAt: data.updatedAt,
      });
    } catch {
      res.status(502).json({
        error: 'Live USDT/INR rate temporarily unavailable',
      });
    }
  });

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JOURNAL server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
