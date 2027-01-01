import assert from 'node:assert/strict';
import test from 'node:test';
import { planBackAt } from '../../src/adapters/stream.ts';
import { patiently, PlanLimit } from '../../src/core/plan-limit.ts';

const event = (status: string, resetsAt: number): string => JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status, resetsAt, rateLimitType: 'five_hour' } });

test('reconoce el límite del plan por el aviso de Claude Code, no por el texto', () => {
  assert.equal(planBackAt([event('allowed', 5), event('rejected', 1000)].join('\n'))?.getTime(), 1_000_000);
  assert.equal(planBackAt([event('rejected', 1000), event('allowed', 2000)].join('\n')), null);
  assert.equal(planBackAt('You hit your limit'), null);
});

test('espera hasta la hora y sigue; con el límite semanal o si se repite, se detiene', async () => {
  let time = 0;
  const clock = { now: () => time, sleep: (ms: number) => { time += ms; return Promise.resolve(); } };
  const seen: string[] = [];
  let calls = 0;
  const done = await patiently(() => (++calls === 1 ? Promise.reject(new PlanLimit(new Date(3_600_000))) : Promise.resolve('listo')), (message) => seen.push(message), clock);
  assert.deepEqual([done, calls, time], ['listo', 2, 3_660_000]);
  assert.match(seen.join(), /sigo solo[^]*Volvió/);
  await assert.rejects(patiently(() => Promise.reject(new PlanLimit(new Date(time + 86_400_000))), () => undefined, clock), /usa «seguir»/);
  calls = 0;
  await assert.rejects(patiently(() => { calls++; return Promise.reject(new PlanLimit(new Date(time + 1000))); }, () => undefined, clock), /usa «seguir»/);
  assert.equal(calls, 4);
  await assert.rejects(patiently(() => Promise.reject(new Error('otro fallo')), () => undefined, clock), /otro fallo/);
});
