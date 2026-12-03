# The assistant reads through the app's operations

Heikki (2026-11-13) wanted an AI assistant in the app, kept general. He asks in his own words. The rename of places was only one example (`.scratch/ai-assistant/spec.md`). The tree holds living relatives, and everything that the assistant reads goes to Anthropic.

- **Claude, through the Claude API, from the Bun process of the app.** It is `claude-opus-5-5` with adaptive thinking, and with the tools that the app defines (`src/server/assistant/`). The webview shows the conversation. The key and the requests never reach the webview. It does not use the Agent SDK or Managed Agents, because there is nothing to run in a sandbox, and the data is local.
- **Its tools are the operations of the app.** The app builds the operations of a dataset one time, separate from its routes (`datasets/services.ts`). The catalogue of the assistant (`assistant/operations/`) describes each operation that the assistant can use:
  - what Claude gets to know;
  - its input schema (a strict tool);
  - what the person sees while it runs;
  - the service call.

  The assistant has no SQL and no write path of its own.

- **It writes nothing itself.** It puts a change into a Proposal. The person applies the Proposal through the same operations. So the rules of the operations check each edit, and each edit writes its Change (ADR-0028).
- **The tools leave out people who can be alive.** Such a person has no recorded death, and a birth within 110 years or no birth year (`assistant/living.ts`). The tools say only how many they left out. The person on the screen is the exception, because the question is about that person. Amended 2026-11-15: a Settings switch, Living people, is off by default. It lets the person send them too, as a choice for each install. The question then carries `living: true`, and the system prompt drops the rule.
- **It can read the other datasets of the install** (amended 2026-12-02). It can see which datasets there are, the people of one dataset that this tree does not have, and one of those people without sources (`operations/elsewhere.ts`). The app matches people from one export by their UID. The rule about living people applies there too. The assistant writes only into the dataset where the person asked it, and only through proposals.
- **The app keeps a conversation only in memory.** It never writes it to disk. _New conversation_ forgets it.
- **The system credential store keeps the API key** (`Bun.secrets`, the Keychain on macOS). The person sets it in Settings. Without a key, the app uses the credentials of the environment, as the scan Reader does. The Reader and the assistant share one client (`claude/client.ts`).

## Considered options

- **Let Claude query the database.** Rejected: it would skip the rules and the Changes of the operations, and the app could not keep the rule about living people.
- **Always send living people too.** Heikki rejected this: they have not agreed to it. Later it became a switch, off by default (see above).
- **Keep the key in a file in the data folder.** Rejected: that is a plain-text secret next to the datasets, and in their backups.

Amended 2026-12-04: the code moved in the layout change. `claude/client.ts` is now `server/common/claude/client.ts`.
