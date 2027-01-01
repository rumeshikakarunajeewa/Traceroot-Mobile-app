import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOrderTimeline } from '../src/utils/orderTimeline.ts';

const at = minute => new Date(Date.UTC(2026, 11, 25, 10, minute)).toISOString();
const review = { accepted: at(1), cancellation_requested: at(2), cancellation_declined: at(3) };

function check(status, times, state, stages) {
  const steps = buildOrderTimeline(at(0), status, times, undefined, state);
  assert.deepEqual(steps.map(step => step.stage), stages);
  assert.deepEqual(steps.filter(step => step.isCurrent), [steps.at(-1)]);
}

test('request and decision supersede acceptance until fulfillment advances', () => {
  const stages = ['placed', 'accepted', 'cancellation_requested'];
  check('accepted', { accepted: at(1), cancellation_requested: at(2) }, 'pending', stages);
  check('accepted', review, 'declined', [...stages, 'cancellation_declined']);
  check('ready', { ...review, ready: at(4) }, 'declined', [...stages, 'cancellation_declined', 'ready']);
});

test('repeat requests and final cancellation take precedence', () => {
  const times = { ...review, cancellation_requested: at(4) };
  const stages = ['placed', 'accepted', 'cancellation_declined', 'cancellation_requested'];
  check('accepted', times, 'pending', stages);
  check('cancelled', { ...times, cancelled: at(5) }, 'approved', [...stages, 'cancelled']);
});

test('legacy orders and missing timestamps still have one latest update', () => {
  check('new', null, null, ['placed']);
  check('accepted', { cancellation_requested: at(2) }, 'pending', ['placed', 'accepted', 'cancellation_requested']);
  check('delivered', { ...review, delivered: 'invalid' }, 'declined',
    ['placed', 'accepted', 'cancellation_requested', 'cancellation_declined', 'delivered']);
});
