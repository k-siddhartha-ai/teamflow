// Use the dedicated test database before any source module reads env vars.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
// Keep the test suite deterministic and offline (no external AI network calls).
process.env.AI_API_KEY = '';
process.env.AI_FREE_BASE_URL = 'http://127.0.0.1:1/openai';
process.env.AI_IMAGE_FREE_URL = 'http://127.0.0.1:1/prompt';
process.env.AI_KNOWLEDGE_OFFLINE = 'true';
