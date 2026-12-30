import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import type { Response } from 'express';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createDiscussionChannel } from './discussion-channel.ts';

const HEARTBEAT = 'data: alive\n\n';
const NOTICE = 'data: changed\n\n';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Reads back what the API writes. */
function openResponse() {
  const stream = Object.assign(new PassThrough({ encoding: 'utf8' }), { set: vi.fn() });
  return { stream, res: stream as unknown as Response };
}

it('only tells who has that book open', () => {
  const channel = createDiscussionChannel();
  const [first, second, other] = [openResponse(), openResponse(), openResponse()];
  channel.connect(100, first.res);
  channel.connect(100, second.res);
  channel.connect(200, other.res);

  channel.notify(100);

  expect(first.stream.read()).toBe(HEARTBEAT + NOTICE);
  expect(second.stream.read()).toBe(HEARTBEAT + NOTICE);
  expect(other.stream.read()).toBe(HEARTBEAT);
});

it('never stays silent for the 120 seconds after which the proxy gives up', () => {
  const { stream, res } = openResponse();
  createDiscussionChannel().connect(100, res);
  stream.read();

  vi.advanceTimersByTime(60_000);

  expect(stream.read()).toBe(HEARTBEAT.repeat(2));
});

it('forgets who has left', async () => {
  const channel = createDiscussionChannel();
  const { stream, res } = openResponse();
  channel.connect(100, res);
  const write = vi.spyOn(stream, 'write');

  stream.destroy();
  await once(stream, 'close');
  channel.notify(100);

  expect(write).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not keep a reader who left before the connection was ready', async () => {
  const { stream, res } = openResponse();
  stream.destroy();
  await once(stream, 'close');

  createDiscussionChannel().connect(100, res);
  await new Promise((resolve) => process.nextTick(resolve));

  expect(vi.getTimerCount()).toBe(0);
});
