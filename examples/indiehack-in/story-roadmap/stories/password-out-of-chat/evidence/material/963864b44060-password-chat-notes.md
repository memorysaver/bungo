# Notes: keeping a password out of a team chat

Invented notes for the example project. Nothing here happened; it is a
harmless made-up topic, written to try the carousel format.

## The situation

A small team shares a test account. When someone new needs it, the quickest
thing is to paste the password into the team chat. Weeks later the chat is
searched for something else and the password is still there, readable by
everyone who joined since.

## What we changed

- **A password lives in one place.** We keep shared passwords in a password
  manager the whole team uses, in a shared folder. Nobody types one into the
  chat.
- **Share access, not the text.** When someone needs the account, they are
  added to the shared folder. The chat only says that they were added.
- **If one was pasted anyway, change it.** Deleting the message is not enough:
  people may have read it, and it may be in a notification or an export. We
  change the password, then delete the message.
- **One account per person where we can.** Where the service allows it, each
  person gets their own login, so nobody needs the shared password at all.

## What I take from it

The chat is for saying where a thing is, not for holding the thing. A
password pasted into a chat has to be treated as known.

## Open

We are four people. I do not know how well the shared folder works for a
team that changes every month.
