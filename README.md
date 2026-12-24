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
