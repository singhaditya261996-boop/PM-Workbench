import { createApp } from './app';

const { app, ctx, interruptedRuns } = createApp();

if (interruptedRuns > 0) {
  console.log(`[pmw] marked ${interruptedRuns} run(s) interrupted after an unclean shutdown.`);
}

app.listen(ctx.config.port, () => {
  const mode = ctx.config.hasApiKey ? 'live (Anthropic key present)' : 'demo (no API key: fixtures only)';
  console.log(`[pmw] API listening on http://localhost:${ctx.config.port}`);
  console.log(`[pmw] mode: ${mode}, model: ${ctx.config.model}, db: ${ctx.config.dbPath}`);
});
