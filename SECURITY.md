# Security policy

## Report a concern privately

If you find a security problem in Nebula Nodes, use **Report a vulnerability**
on the repository’s [Security page](https://github.com/JustinPerea/nebula-nodes/security/advisories)
when available. If the button is missing, ask the maintainer for a private
contact channel in an issue. Keep the issue limited to that request.

In the private report, include the affected version or commit, operating
system, what you expected, what happened, and the smallest steps needed to
reproduce it with synthetic data. Omit keys, session links, account tokens,
private projects and unsanitized logs. Please coordinate disclosure with the
maintainer before posting details publicly.

## Local trust model

Nebula is designed for one trusted user on one machine. Keep the backend
and frontend bound to loopback. Avoid forwarding these ports, exposing them
through a tunnel, or sharing the instance with untrusted users. Local
programs with access to the API can edit the canvas and may start work that
uses configured provider accounts.

The launch link identifies the person using the browser. It unlocks actions
including changing keys and approving proposals. Treat the link as a secret.
Restart the backend if the link is exposed. A browser tab without that link
can still build and run graphs.

The browser setup stores provider keys as plaintext in the local settings
file. Keep that file private and out of version control. Revoke exposed keys
with the provider. Review [agent access](docs/MCP-SETUP.md) and
[personal agent permissions](docs/PERSONAL-AGENTS.md) before connecting a
tool. A process with your operating system permissions can read your files
independently of Nebula’s in-app limits.

Review imported projects, agent proposals and connected files before
running them. A provider node sends its inputs to that provider and may
incur charges. Treat web results, generated media and downloaded files as
untrusted content. For document input, upload external files to Nebula
before using them in a graph.
