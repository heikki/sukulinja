import { expect, test } from 'bun:test';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { trusted } from '@/shared/trusted';

import { atSshyOf } from './at-sshy';

const WHY = "SSHY didn't accept the username and password.";

function open() {
  const asked: string[] = [];
  const api = trusted<DatasetApi>({
    atSshy: async () => await Promise.resolve({ astiaHas: true }),
    imageProblem: async (volumeId: string, n: number) => {
      asked.push(`${volumeId} ${n}`);
      return await Promise.resolve(WHY);
    }
  });
  return { sshy: atSshyOf(api, () => '2'), asked };
}

test('tells why an Image did not come, also before the source is known', async () => {
  const { sshy } = open();
  await sshy.imageFailed(1);
  expect(sshy.problem.get()).toBe(WHY);
  sshy.clearProblem();
  expect(sshy.problem.get()).toBeNull();
});

test('asks for no reason for an Image of Astia', async () => {
  const { sshy, asked } = open();
  await sshy.known('2', false);
  await sshy.imageFailed(1);
  expect(asked).toEqual([]);
  expect(sshy.at.get()).toBeNull();
});

test('tells when Astia has digitized the Volume', async () => {
  const { sshy } = open();
  await sshy.known('2', true);
  expect(sshy.at.get()).toEqual({ astiaHas: true });
});
