import { GoogleGenAI, Type } from '@google/genai';
import type {
  AiAdvisoryInsight,
  MarketIntelligenceReport,
  PositionLifecycleState,
  PositionRecord,
  RiskPolicy,
  StrategyConfig,
} from '../src/types/trading.ts';

const ADVISORY_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure GEMINI_API_KEY in AI Studio Secrets to enable AI Intelligence.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateAdvisoryIntelligence(input: {
  environment: string;
  equity: number;
  currency: string;
  intelligenceReports: MarketIntelligenceReport[];
  strategies: StrategyConfig[];
  positions: PositionRecord[];
  lifecycleStates: Record<string, PositionLifecycleState>;
  riskPolicy: RiskPolicy;
}): Promise<AiAdvisoryInsight> {
  const ai = getGeminiClient();

  const compactContext = {
    environment: input.environment,
    accountEquity: `${input.equity} ${input.currency}`,
    riskPolicy: {
      killSwitchActive: input.riskPolicy.killSwitchActive,
      maxDailyLoss: input.riskPolicy.maxDailyLoss,
      maxGrossExposure: input.riskPolicy.maxGrossExposure,
      maxOpenPositions: input.riskPolicy.maxOpenPositions,
    },
    markets: input.intelligenceReports.slice(0, 8).map((m) => ({
      epic: m.epic,
      resolution: m.resolution,
      regime: m.regime,
      confidence: m.confidence,
      trendDirection: m.trendDirection,
      trendStrength: m.trendStrength,
      volatilityState: m.volatilityState,
      atrPct: m.atrPct,
      rsi: m.indicators.rsi,
      zScore: m.zScore,
      spreadPct: m.liquiditySpreadPct,
      anomalies: m.anomalies,
    })),
    strategies: input.strategies.map((s) => ({
      id: s.id,
      name: s.name,
      template: s.template,
      epic: s.epic,
      enabled: s.enabled,
      armed: s.armed,
      orchestratorStatus: s.orchestratorStatus,
      lastSignal: s.lastSignal?.direction,
      backtest: s.lastBacktest ?? null,
    })),
    openPositions: input.positions.map((p) => ({
      dealId: p.dealId,
      epic: p.epic,
      direction: p.direction,
      size: p.size,
      entry: p.level,
      upl: p.upl,
      stopLevel: p.stopLevel,
      profitLevel: p.profitLevel,
      lifecycle: input.lifecycleStates[p.dealId] ?? null,
    })),
  };

  const prompt = [
    'You are the Quantitative Advisory Intelligence Engine inside ATHEER Trading Pro.',
    'Analyze the real broker telemetry below and provide concise, high-precision operational guidance.',
    'Rule: You are strictly advisory. Central Risk Engine controls execution authorization.',
    JSON.stringify(compactContext),
  ].join('\n\n');

  const response = await ai.models.generateContent({
    model: ADVISORY_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          marketSummary: { type: Type.STRING },
          regimeValidation: { type: Type.STRING },
          topStrategyRecommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                strategyId: { type: Type.STRING },
                verdict: {
                  type: Type.STRING,
                  enum: ['BOOST', 'KEEP', 'CAUTION', 'PAUSE'],
                },
                rationale: { type: Type.STRING },
              },
              required: ['strategyId', 'verdict', 'rationale'],
            },
          },
          openPositionGuidance: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                dealId: { type: Type.STRING },
                epic: { type: Type.STRING },
                posture: {
                  type: Type.STRING,
                  enum: ['HOLD', 'TIGHTEN_STOP', 'TAKE_PARTIAL_OR_EXIT'],
                },
                rationale: { type: Type.STRING },
              },
              required: ['dealId', 'epic', 'posture', 'rationale'],
            },
          },
          anomalyAlerts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'marketSummary',
          'regimeValidation',
          'topStrategyRecommendations',
          'openPositionGuidance',
          'anomalyAlerts',
        ],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini API returned an empty response payload.');
  }

  const parsed = JSON.parse(rawText) as Omit<
    AiAdvisoryInsight,
    'generatedAt' | 'model' | 'advisoryDisclaimer'
  >;

  return {
    ...parsed,
    generatedAt: Date.now(),
    model: ADVISORY_MODEL,
    advisoryDisclaimer:
      'Advisory Intelligence only: execution remains strictly governed by Central Risk Engine & Capital.com DEMO/LIVE rules.',
  };
}
