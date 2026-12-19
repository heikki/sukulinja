// Test support: the dataset of the contract tests, served by the server of the
// app. It has a couple and their child, two church-book references of Matti,
// and the file of a Photo. Astia has the first Juva rippikirja and a baptism
// book, under ids in the Astia form.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type Anthropic from '@anthropic-ai/sdk';

import type { Model } from '@/server/assistant/model';
import { juvaAstia, rippiCitation, VOLUMES } from '@/server/books/testing';
import { trusted } from '@/shared/trusted';

import { servedDataset } from './served-dataset';

// Answers every question in the same way, as Claude does without a tool call.
async function cannedAssistant(
  ...[, onText]: Parameters<Model>
): ReturnType<Model> {
  onText('Hei.');
  return await Promise.resolve({
    content: [{ type: 'text', text: 'Hei.', citations: null }],
    stopReason: 'end_turn',
    usage: trusted<Anthropic.Beta.BetaUsage>(
      JSON.parse('{"input_tokens":10,"output_tokens":2}')
    ),
    model: 'claude-opus-5-5'
  });
}

// The first Juva rippikirja, under an id in the Astia form. The routes of the
// app take only such ids.
export const VOLUME = '201';
// A Juva baptism book that no source cites.
export const UNCITED = '202';
export const BOX = { left: 10, top: 10, width: 100, height: 20 };
export const AT = { volumeId: VOLUME, image: 7, box: BOX };

// Made-up people. They are a couple and their child.
export const GEDCOM = [
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '1 SEX M',
  '0 @I2@ INDI',
  '1 NAME Maria /Esimerkki/',
  '1 SEX F',
  '0 @I3@ INDI',
  '1 NAME Juho /Esimerkki/',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@',
  '1 CHIL @I3@',
  ''
].join('\n');

export async function contractDataset() {
  const astia = juvaAstia(undefined, {
    [VOLUME]: VOLUMES['juva-1'],
    [UNCITED]: VOLUMES['juva-3']
  });
  return await servedDataset(GEDCOM, astia, {
    assistant: cannedAssistant,
    async seed({ db, mediaDir }) {
      const insert = db.prepare(
        `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
         VALUES ('person', 1, ?, ?, ?)`
      );
      // One reference is in the Volume that Astia has, and one is in a later
      // Volume that Astia does not have.
      const kept = rippiCitation(5001, '1790 - 1796', 12);
      const later = rippiCitation(5002, '1797 - 1803', 3);
      insert.run(kept.page, kept.text, 0);
      insert.run(later.page, later.text, 1);
      await writeFile(join(mediaDir, 'photo.jpg'), 'jpeg');
    }
  });
}
