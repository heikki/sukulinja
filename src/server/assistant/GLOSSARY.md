# Assistant

The person asks Claude about the tree in the _Assistant_ tab of the app (ADR-0025).

## Language

**Assistant**:
Claude, which the person asks in the _Assistant_ tab of the corner lists. It reads the dataset through the operations of the app. It answers and proposes changes. It writes nothing itself.
_Avoid_: chatbot, AI (alone), agent.

**Conversation**:
The questions in the tab and their answers. The app keeps them in memory until _New conversation_ or until the app closes.
_Avoid_: chat, session, thread.

**Operation**:
One thing that the assistant can ask of the dataset. Its catalogue describes each operation one time. Each operation is a tool that Claude gets.

- A read answers immediately. The reads find people, a person, the places, the Facts at a place, the Reminders and the Changes.
- A write only proposes one of the operations of the app. The writes add or edit a Fact or a source that supports a Fact. They also rename a person, move a person to another family, and add or edit a Reminder.

_Avoid_: function, command.

**Left out**:
A person who can be alive. The operations do not give this person. Such a person has no recorded death, and a birth within 110 years or no birth year. The operations give the person on the screen in all cases.
_Avoid_: hidden, private, redacted.

**Proposal**:
The changes that the assistant proposed in a Conversation, each with its reason. The person ticks them and clicks _Apply_. For each ticked change, _Apply_ runs the operation of the app. The operation checks the change against its rules and writes its Change, made _via assistant_ (ADR-0028).
_Avoid_: suggestion, plan.
