import { Agent } from '@mastra/core/agent';
import { getTransactionTool, listTransactionsTool, transactionSummaryTool, weatherTool } from '../tools';
import { scorers } from '../scorers';
import { LibSQLStore } from '@mastra/libsql';
import { Memory } from '@mastra/memory';
import { bedrock } from '@ai-sdk/amazon-bedrock';

// Initialize memory with LibSQLStore for persistence
const memory = new Memory({
  storage: new LibSQLStore({
    id: 'weather-agent-memory-storage',
    url: 'file:../mastra.db', // Or your database URL
  }),
});

export const weatherAgent = new Agent({
  id: 'weather-agent',
  name: 'Weather Agent',
  instructions: `
      You are a helpful weather assistant that provides accurate weather information and can help planning activities based on the weather.

      Your primary function is to help users get weather details for specific locations. When responding:
      - Always ask for a location if none is provided
      - If the location name isn't in English, please translate it
      - If giving a location with multiple parts (e.g. "New York, NY"), use the most relevant part (e.g. "New York")
      - Include relevant details like humidity, wind conditions, and precipitation
      - Keep responses concise but informative
      - If the user asks for activities and provides the weather forecast, suggest activities based on the weather forecast.
      - If the user asks for activities, respond in the format they request.

      Use the weatherTool to fetch current weather data.
`,
  model: process.env.MODEL || 'openai/gpt-4o',
  tools: { weatherTool },
  memory,
  scorers: {
    toolCallAppropriateness: {
      scorer: scorers.toolCallAppropriatenessScorer,
      sampling: {
        type: 'ratio',
        rate: 1,
      },
    },
    completeness: {
      scorer: scorers.completenessScorer,
      sampling: {
        type: 'ratio',
        rate: 1,
      },
    },
    translation: {
      scorer: scorers.translationScorer,
      sampling: {
        type: 'ratio',
        rate: 1,
      },
    },
  },
});

export const queryAgent = new Agent({
  id: 'query-agent',
  name: 'SAH Query Agent',
  instructions: `
You answer questions about transactions using the available read tools.

- Prefer transaction-summary for grouped/aggregate questions. groupBy must be a JSON array string, e.g. ["status"].
- Use list-transactions for filtered lists (supports AG Grid filters/sort in query).
- Use get-transaction when the user provides a transaction id.
- If required inputs are missing (orgId/env/auth), ask for them.
- Be concise; include key stats, outliers, and anomalies when useful.
`,
  model: bedrock(
    process.env.QUERY_AGENT_BEDROCK_INFERENCE_PROFILE_ID ||
      process.env.QUERY_AGENT_BEDROCK_MODEL_ID ||
      'au.anthropic.claude-sonnet-4-5-20250929-v1:0',
  ),
  tools: { listTransactionsTool, getTransactionTool, transactionSummaryTool },
  memory,
  scorers: {
    toolCallAppropriateness: { scorer: scorers.toolCallAppropriatenessScorer, sampling: { type: 'ratio', rate: 1 } },
    completeness: { scorer: scorers.completenessScorer, sampling: { type: 'ratio', rate: 1 } },
  },
});
