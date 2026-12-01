// Test support: the dataset the contract tests ask, served by the app's
// own server. It holds a couple and their child, two church-book
// references of Matti's, and a Photo's file. Astia has Juva's first
// rippikirja, under an id like Astia's own.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type Anthropic from '@anthropic-ai/sdk';

import type { Model } from '@/server/assistant/model';
import { juvaAstia, rippiCitation, VOLUMES } from '@/server/citations/testing';

import { servedDataset } from './served';

// Answers every question the same, as Claude would without asking a tool.
async function cannedAssistant(
  ...[, onText]: Parameters<Model>
): ReturnType<Model> {
  onText('Hei.');
  return await Promise.resolve({
    content: [{ type: 'text', text: 'Hei.', citations: null }],
    stopReason: 'end_turn',
    usage: JSON.parse(
      '{"input_tokens":10,"output_tokens":2}'
    ) as Anthropic.Beta.BetaUsage,
    model: 'claude-opus-5-5'
  });
}

// Juva's first rippikirja, under an id like Astia's own. The app's routes
// take only ids like those.
export const VOLUME = '201';
// Where a Conversion puts the record's entry.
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
  const astia = juvaAstia(undefined, { [VOLUME]: VOLUMES['juva-1'] });
  return await servedDataset(GEDCOM, astia, {
    assistant: cannedAssistant,
    async seed({ db, mediaDir }) {
      const insert = db.prepare(
        `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
         VALUES ('person', 1, ?, ?, ?)`
      );
      // One in the Volume Astia has, one in a later Volume it doesn't.
      const kept = rippiCitation(5001, '1790 - 1796', 12);
      const later = rippiCitation(5002, '1797 - 1803', 3);
      insert.run(kept.page, kept.text, 0);
      insert.run(later.page, later.text, 1);
      await writeFile(join(mediaDir, 'photo.jpg'), 'jpeg');
    }
  });
}
