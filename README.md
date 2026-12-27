# Security Bot V2

## Railway deployment
- Runtime: Node.js 22.13+
- Start command: `npm start`
- Required variable: `DISCORD_TOKEN`
- Optional variable: `OWNER_ID` (the Discord server owner is always recognized)
- Set `DATA_DIR=/data` and attach a Railway volume mounted at `/data` to persist SQLite data and panic backups.

Enable Server Members Intent, Message Content Intent, and the required moderation intents in the Discord Developer Portal. The bot needs Manage Roles and Manage Channels, and its highest role must be above roles it needs to remove or restore.

## Emergency panic
`-panic` and `-unpanic` are restricted to the actual Discord server owner. Both require confirmation. Panic stores member role IDs and channel permission overwrites in SQLite before applying restrictions. It then denies View Channel to @everyone and removes bot-manageable roles from members (excluding the server owner and bot). `-unpanic` restores the saved channel overwrites and saved roles. Members with Administrator permission and the server owner can still bypass channel visibility restrictions, as enforced by Discord. Managed roles, roles above the bot, and members who leave may not be restorable. Keep the Railway volume attached and do not delete the database while panic is active.


## Hush feature pack

The bot also loads `features.js`, which adds matching prefix and slash commands:

- Vanity rewards: `-vanity config`, `set`, `strict`, `role add/remove/list`, `message add/remove/view/variables`, `scan`, `blacklist/unblacklist`, `diagnose`, and `reset`.
- Moderation: `warn`, `warnings`, `clearwarnings`, `timeout`, `kick`, `ban`, `purge`, `slowmode`, `nick`, `roleadd`, and `roleremove`.
- Server tools: `poll`, `announce`, `serverinfo`, `roleinfo`, `userinfo`, `membercount`, `snipe`, `editsnipe`, `avatar`, `lock`, and `unlock`.
- Fun tools: `ping`, `coinflip`, `dice`, and `8ball`.

New commands work with the existing `-` prefix and are also registered as slash commands. Slash commands use a single `args` field; for example, use `/vanity args:set my status` or `/timeout args:@member 10m reason`.

### Vanity setup

1. Enable **Presence Intent** and **Server Members Intent** in the Discord Developer Portal.
2. Make sure the bot has **Manage Roles**, and move its highest role above the vanity reward role.
3. Run `-vanity set your exact status phrase`.
4. Run `-vanity role add @role`.
5. Optional: configure strict matching with `-vanity strict on` and join messages with `-vanity message add Welcome {user} to {server}`.

The vanity reward is based on a Discord **custom status**. With strict matching off, the configured phrase may appear anywhere in the custom status. The bot grants the reward role when a member matches and removes it when the status no longer matches. Discord presence updates are not guaranteed to be delivered for every offline member, so `-vanity scan` is available to audit current matches.

Vanity data and warning histories are stored in `features.sqlite` under `DATA_DIR`; keep the Railway volume mounted at `/data` to persist them.

### Important limitations

- Discord bots cannot edit a human member's personal profile bio or banner. The bot can only manage its own bot profile through supported Discord endpoints.
- Music playback, Last.fm account linking, and economy systems are not included in this feature pack; those need separate providers, configuration, and additional storage.
- Existing security and panic commands remain in `index.js`. Keep the bot's role permissions minimal and never grant Administrator unless the bot genuinely needs it.
