---
name: secrets-stay-with-the-human
when: when a step needs a secret, a key, a token or a login.
---
# Secrets stay with the human

Never do a login yourself, and never ask for a key. That is a step for the human.

An action step runs in the human's own shell, where an agent's credentials can be set too. A step that reads a secret from a password manager uses the human's own login. It clears the agent's variable for that one command, for 1Password `OP_SERVICE_ACCOUNT_TOKEN`, and it names the human's account.

A `run` step is not a shell. A pipe or a variable needs a shell named in the command: `powershell -NoProfile -Command` on Windows, `bash -c` elsewhere.

A secret that already sits in a password manager goes from there straight into the command that needs it, through that pipe. It never goes through `ask`, an argument or a file. The step stops before it writes anything when it read nothing.

Use `ask` only for what no manager holds, such as a one-time code.
