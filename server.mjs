import express from 'express';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError, LegalHoldReleaseService } from './domain.mjs';
import { AtomicJsonStore } from './store.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const store = new AtomicJsonStore(join(root, 'data', 'legal-holds.json'));
const snapshot = await store.load();
const service = new LegalHoldReleaseService({ holds: snapshot.holds, persist: (next) => store.save(next) });

export const app = express();
app.use(express.json({ limit: '100kb' }));
const actor = (request) => ({ id: request.header('x-actor-id'), role: request.header('x-actor-role') });
const respond = async (response, action) => {
  try { response.json({ data: await action() }); }
  catch (error) { response.status(error instanceof DomainError ? error.statusCode : 500).json({ error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Unexpected failure.' } }); }
};

app.get('/health', (_request, response) => response.json({ status: 'ok', service: 'supplier-evidence-legal-hold-release' }));
app.get('/v1/dashboard', (_request, response) => response.json({ data: service.dashboard() }));
app.get('/v1/holds', (request, response) => response.json({ data: service.list({ status: request.query.status, supplier: request.query.supplier }) }));
app.get('/v1/holds/:holdId', (request, response) => respond(response, () => service.get(request.params.holdId)));
app.get('/v1/holds/:holdId/audit', (request, response) => respond(response, () => service.get(request.params.holdId).audit));
app.post('/v1/holds', (request, response) => respond(response, () => service.impose(actor(request), request.body)));
app.post('/v1/holds/:holdId/acknowledge', (request, response) => respond(response, () => service.acknowledge(request.params.holdId, actor(request), request.body)));
app.post('/v1/holds/:holdId/preserve', (request, response) => respond(response, () => service.preserve(request.params.holdId, actor(request), request.body)));
app.post('/v1/holds/:holdId/request-release', (request, response) => respond(response, () => service.requestRelease(request.params.holdId, actor(request), request.body)));
app.post('/v1/holds/:holdId/release', (request, response) => respond(response, () => service.release(request.params.holdId, actor(request), request.body)));
app.post('/v1/holds/:holdId/validate', (request, response) => respond(response, () => service.validate(request.params.holdId, actor(request), request.body)));

if (process.env.NODE_ENV !== 'test') {
  const port = Number(process.env.PORT || 61400);
  app.listen(port, '0.0.0.0', () => console.log(`Legal-hold release API listening on ${port}`));
}

