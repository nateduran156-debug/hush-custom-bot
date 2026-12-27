require('dotenv').config();
const {Client,GatewayIntentBits:I,PermissionFlagsBits:P,MessageFlags,AuditLogEvent:A,ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType}=require('discord.js');
const {DatabaseSync}=require('node:sqlite'); const fs=require('fs'); const path=require('path');
const installFeatures=require('./features');
const dir=process.env.DATA_DIR||'./data';fs.mkdirSync(dir,{recursive:true});const db=new DatabaseSync(path.join(dir,'bot.sqlite'));db.exec('CREATE TABLE IF NOT EXISTS guilds(id TEXT PRIMARY KEY, data TEXT)');
const client=new Client({intents:[I.Guilds,I.GuildMembers,I.GuildMessages,I.MessageContent,I.GuildModeration,I.GuildInvites,I.GuildPresences]});
installFeatures(client);
const cache=new Map();function state(g){if(!cache.has(g.id)){const r=db.prepare('SELECT data FROM guilds WHERE id=?').get(g.id);cache.set(g.id,Object.assign({owners:[],wl:[],shushwl:[],blacklist:[],disabled:[],restrict:{},flags:{},cases:[],seen:{},temp:[],saved:{},locks:{},shush:{},invites:{},roles:{},joins:{}},r?JSON.parse(r.data):{}));}return cache.get(g.id)}function save(g){db.prepare('INSERT OR REPLACE INTO guilds VALUES (?,?)').run(g.id,JSON.stringify(state(g)))}
const id=x=>String(x||'').replace(/[<@!#&>]/g,'');const duration=x=>{const m=/^(\d+)([smhd])$/.exec(x||'');if(!m)throw Error('Use a duration such as 10m or 1d');return Number(m[1])*({s:1000,m:60000,h:3600000,d:86400000}[m[2]])};
// Discord Components V2: container, text display, separator, section and thumbnail.
function panel(title,body,status='SUCCESS',opts={}){
 const text=String(body||'Done').slice(0,3200).split('\n').map(line=>line.startsWith('**')||!line.trim()?line:`> ${line}`).join('\n');
 const heading=`**${title}**`;
 const content=[{type:10,content:heading},{type:14,divider:true,spacing:1}];
 if(opts.thumbnail)content.push({type:9,components:[{type:10,content:text}],accessory:{type:11,media:{url:opts.thumbnail}}});
 else content.push({type:10,content:text});
 if(opts.row)content.push({type:14,divider:true,spacing:1},opts.row.toJSON());
 return {flags:MessageFlags.IsComponentsV2,components:[{type:17,components:content}],allowedMentions:{parse:[]}};
}
const send=(ch,t,b,s)=>ch.send(panel(t,b,s));async function log(g,t,b){const c=g.channels.cache.get(state(g).logs);if(c?.isTextBased())await send(c,t,b).catch(()=>{})}
const PANIC_OPERATOR_IDS=new Set(['1472482602215538779']);
const AUTHORIZED_OPERATOR_ID='1472482602215538779';const root=(g,u)=>u===g.ownerId||u===process.env.OWNER_ID||u===AUTHORIZED_OPERATOR_ID;const canPanic=(g,u)=>root(g,u)||PANIC_OPERATOR_IDS.has(u);const owner=(g,u)=>root(g,u)||state(g).owners.includes(u);const trusted=(g,u)=>owner(g,u)||state(g).wl.includes(u);
const publicCmd='invites joined boosters admins bots membercount userinfo roblox help ping'.split(' ');const flags='antinuke antiraid antibot antilink antispam antimention antiinvite stickyroles'.split(' ');const commands=[...publicCmd,...flags,...'restrict enable disable owners owner owl unowl owlist shushwl shushunwl shushwlist lockdown unlockdown panic unpanic quarantine unquarantine wl unwl wlist security autorole clean unclean purge softban reason history case vanish unvanish kick mute unmute shush unshush inactive temprole blacklist unblacklist lock unlock setlogs config nuke audit massrole massunrole masskick unbanall'.split(' ')];
const sensitive='owner owners restrict enable disable wl unwl owl unowl owlist shushwl shushunwl shushwlist blacklist unblacklist nuke lockdown unlockdown panic unpanic config setlogs autorole stickyroles antinuke antiraid antibot antilink antispam antimention antiinvite massrole massunrole masskick unbanall'.split(' ');
function checkTarget(m,t){if(!t||t.id===m.author.id||t.id===client.user.id||t.id===m.guild.ownerId||owner(m.guild,t.id))throw Error('Protected member');if(!root(m.guild,m.author.id)&&m.member.roles.highest.comparePositionTo(t.roles.highest)<=0)throw Error('Target role is too high');}
async function confirm(m){const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('confirm').setLabel('Confirm').setStyle(ButtonStyle.Danger),new ButtonBuilder().setCustomId('cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary));const plain=m.content.trim().split(/\s+/)[0]==='-nuke';const msg=await m.channel.send(plain?{content:'Reset this channel?',components:[row]}:panel('Confirmation','This action changes server access or deletes a channel.','WARNING',{row}));try{const i=await msg.awaitMessageComponent({filter:i=>i.user.id===m.author.id,time:20000});const ok=i.customId==='confirm';await i.update(plain?{content:ok?'Confirmed':'Cancelled',components:[]}:panel(ok?'Confirmed':'Cancelled',ok?'Action authorized.':'No changes made.',ok?'SUCCESS':'WARNING'));return ok}catch{await msg.edit(plain?{content:'Expired',components:[]}:panel('Expired','No changes made.','WARNING')).catch(()=>{});return false}}
async function lock(c,s,key,enable){const r=c.guild.roles.everyone;if(enable){if(!(key in s.locks))s.locks[key]=c.permissionOverwrites.cache.get(r.id)?.allow.has(P.SendMessages)?true:c.permissionOverwrites.cache.get(r.id)?.deny.has(P.SendMessages)?false:null;save(c.guild);await c.permissionOverwrites.edit(r,{SendMessages:false})}else if(key in s.locks){await c.permissionOverwrites.edit(r,{SendMessages:s.locks[key]});delete s.locks[key];save(c.guild)}}
function userId(value,usage){const u=id(value);if(!/^\d{17,20}$/.test(u))throw Error(`Usage: ${usage}`);return u}
async function fetchMember(g,value,usage){return g.members.fetch({user:userId(value,usage)});}
const usageMap={"vanish": "@user [reason]", "unvanish": "ID [reason]", "kick": "@user [reason]", "mute": "@user [10m]", "unmute": "@user", "shush": "@user [10m]", "unshush": "@user", "softban": "@user [reason]", "purge": "100", "quarantine": "@user", "unquarantine": "@user", "history": "@user", "case": "ID", "reason": "ID reason", "wl": "@user", "unwl": "@user", "blacklist": "@user", "unblacklist": "@user", "restrict": "command @role", "enable": "command", "disable": "command", "autorole": "@role", "temprole": "@user @role 1d", "setlogs": "#channel", "inactive": "30d", "roblox": "username", "massrole": "@role", "massunrole": "@role", "masskick": "@role", "owl": "@user", "unowl": "@user"};
async function run(m,cmd,a){const g=m.guild,s=state(g),c=m.channel;const reply=(t,b,status)=>send(c,t,b,status);const member=async()=>{const t=await fetchMember(g,a[0],`-${cmd} @user`);checkTarget(m,t);return t};const record=async(t,action,reason)=>{const n=s.cases.length+1;s.cases.push({n,user:t,action,reason,by:m.author.id,time:Date.now()});save(g);await log(g,action,`User: <@${t}>\nCase: ${n}\nModerator: <@${m.author.id}>\n${reason}`);return n};if(usageMap[cmd]&&(!a.length||!a[0]||(cmd==='temprole'&&a.length<3)||(['restrict','reason'].includes(cmd)&&a.length<2)))return reply('Usage',`\`-${cmd} ${usageMap[cmd]}\``,'USAGE');const why=a.slice(1).join(' ')||'No reason provided';
if(flags.includes(cmd)){if(!['on','off'].includes(a[0]))return reply(cmd,`Status: ${s.flags[cmd]?'Enabled':'Disabled'}\nUsage: -${cmd} on/off`);s.flags[cmd]=a[0]==='on';save(g);return reply(cmd,s.flags[cmd]?'Enabled':'Disabled')}
switch(cmd){
case 'help':return reply('Commands',commands.map(x=>`\`-${x}\``).join('  '));case 'ping':return reply('Latency',`${client.ws.ping} ms`);
case 'shushwl':case 'shushunwl':case 'shushwlist':{
 if(!root(g,m.author.id)&&!s.owners.includes(m.author.id))throw Error('Owner whitelist access required');
 if(cmd==='shushwlist')return reply('Shush Whitelist',s.shushwl.map(x=>`<@${x}>`).join('\n')||'Empty');
 const u=userId(a[0],`-${cmd} @user`);await fetchMember(g,u,`-${cmd} @user`);
 s.shushwl=cmd==='shushwl'?[...new Set([...s.shushwl,u])]:s.shushwl.filter(x=>x!==u);
 save(g);return reply(cmd==='shushwl'?'Shush Whitelisted':'Shush Whitelist Removed',`<@${u}> can ${cmd==='shushwl'?'now':'no longer'} use -shush and -unshush.`);
}
case 'owl':case 'unowl':case 'owlist':{
 if(!root(g,m.author.id)&&!s.owners.includes(m.author.id))throw Error('Owner whitelist access required');
 if(cmd==='owlist')return reply('Owner Whitelist',[g.ownerId,...s.owners].filter((x,i,arr)=>arr.indexOf(x)===i).map(x=>`<@${x}>`).join('\\n'));
 const u=userId(a[0],`-${cmd} @user`);await fetchMember(g,u,`-${cmd} @user`);
 s.owners=cmd==='owl'?[...new Set([...s.owners,u])]:s.owners.filter(x=>x!==u);
 save(g);return reply(cmd==='owl'?'Owner Whitelisted':'Owner Whitelist Removed',`<@${u}>`);
}
case 'owners':case 'owner':{if(!a.length)return reply('Owners',[g.ownerId,...s.owners].map(x=>`<@${x}>`).join('\n'));if(!root(g,m.author.id))throw Error('Server owner only');const u=userId(a[1],`-${cmd} add/remove @user`);await fetchMember(g,u,`-${cmd} add/remove @user`);if(a[0]==='add')s.owners=[...new Set([...s.owners,u])];else if(a[0]==='remove')s.owners=s.owners.filter(x=>x!==u);else throw Error('Use -owner add/remove @user');break}
case 'wl':case 'unwl':case 'blacklist':case 'unblacklist':{const u=userId(a[0],`-${cmd} @user`);await fetchMember(g,u,`-${cmd} @user`);const k=cmd.includes('blacklist')?'blacklist':'wl';s[k]=cmd.startsWith('un')?s[k].filter(x=>x!==u):[...new Set([...s[k],u])];break}case 'wlist':return reply('Whitelist',s.wl.map(x=>`<@${x}>`).join('\n')||'Empty');
case 'restrict':{if(!commands.includes(a[0]))throw Error('Unknown command');if(a[1]==='off')delete s.restrict[a[0]];else {const r=await g.roles.fetch(id(a[1]));if(!r||r.id===g.id)throw Error('Choose a specific role');s.restrict[a[0]]=r.id}break}
case 'enable':case 'disable':if(!commands.includes(a[0])||sensitive.includes(a[0]))throw Error('Unknown or protected command');s.disabled=cmd==='disable'?[...new Set([...s.disabled,a[0]])]:s.disabled.filter(x=>x!==a[0]);break;
case 'security':case 'config':return reply('Configuration',flags.map(x=>`${x}: ${s.flags[x]?'Enabled':'Disabled'}`).join('\n')+'\n\nUse -module on/off to change settings.\nLogs: '+(s.logs?`<#${s.logs}>`:'Not set'));
case 'setlogs':{const ch=await g.channels.fetch(id(a[0]));if(!ch?.isTextBased())throw Error('Choose a text channel');s.logs=ch.id;break}
case 'autorole':if(a[0]==='off')delete s.autorole;else {const r=await g.roles.fetch(id(a[0]));if(!safeRole(g,r,m))throw Error('Unsafe or unmanageable role');s.autorole=r.id}break;
case 'membercount':return reply('Members',`${g.memberCount} members`);
case 'boosters':case 'admins':case 'bots':{const all=g.members.cache;const list=all.filter(t=>cmd==='boosters'?t.premiumSince:cmd==='admins'?t.permissions.has(P.Administrator):t.user.bot);return reply(cmd,`${list.size} cached members\n${list.first(40).map(t=>t.user.tag).join('\n')}`)}
case 'userinfo':case 'joined':case 'invites':{const t=await fetchMember(g,a[0]||m.author.id,`-${cmd} @user`);return reply(cmd,`**User**\n${t.user.tag} (${t.id})\n**Joined**\n<t:${Math.floor(t.joinedTimestamp/1000)}:D>\n${cmd==='invites'?`Observed invites: ${s.invites[t.id]||0} (estimated)`: `Created: <t:${Math.floor(t.user.createdTimestamp/1000)}:D>`}`)}
case 'roblox':{const res=await fetch('https://users.roblox.com/v1/usernames/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usernames:[a[0]],excludeBannedUsers:false})});const u=(await res.json()).data?.[0];if(!u)throw Error('Roblox user not found');const p=await (await fetch(`https://users.roblox.com/v1/users/${u.id}`)).json();const body=(`**User**\n[${u.name}](https://www.roblox.com/users/${u.id}/profile) (${u.id})\n**Display Name**\n${u.displayName}\n**Created**\n${p.created?.slice(0,10)||'Unknown'}`);const thumb=await (await fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${u.id}&size=150x150&format=Png&isCircular=false`)).json();return c.send(panel('Roblox Profile',body,'PROFILE',{thumbnail:thumb.data?.[0]?.imageUrl}))}
case 'inactive':{const d=duration(a[0]);const all=g.members.cache;const list=all.filter(t=>!t.user.bot&&s.seen[t.id]&&Date.now()-s.seen[t.id]>=d);return reply('Inactive Members',`Observed inactive (cached members): ${list.size}\n${list.first(40).map(t=>t.user.tag).join('\n')}\nMembers without activity records are excluded.`)}
case 'lock':case 'unlock':case 'clean':case 'unclean':await lock(c,s,c.id,cmd==='lock'||cmd==='clean');break;
case 'lockdown':case 'unlockdown':if(!await confirm(m))return;for(const ch of g.channels.cache.values())if(ch.type===ChannelType.GuildText&&ch.manageable)await lock(ch,s,ch.id,cmd==='lockdown');break;
case 'panic':{if(!canPanic(g,m.author.id))throw Error('Server owner or authorized panic operator only');if(s.panic?.active)throw Error('Panic is already active');if(!await confirm(m))return;const members=await g.members.fetch();const backup={active:true,started:Date.now(),roles:{},channels:{}};for(const ch of g.channels.cache.values()){if(!ch.manageable)continue;backup.channels[ch.id]=ch.permissionOverwrites.cache.map(o=>({id:o.id,type:o.type,allow:o.allow.bitfield.toString(),deny:o.deny.bitfield.toString()}));}for(const t of members.values()){if(t.id===g.ownerId||t.id===client.user.id)continue;const roles=t.roles.cache.filter(r=>r.id!==g.id&&!r.managed&&r.editable);backup.roles[t.id]=[...roles.keys()];}s.panic=backup;save(g);for(const [cid] of Object.entries(backup.channels)){const ch=g.channels.cache.get(cid);if(ch?.manageable)await ch.permissionOverwrites.edit(g.roles.everyone,{ViewChannel:false},{reason:`Emergency panic by ${m.author.tag}`});}for(const [uid,rids] of Object.entries(backup.roles)){const t=members.get(uid);if(!t||!rids.length)continue;const removable=rids.filter(rid=>g.roles.cache.get(rid)?.editable);if(removable.length)await t.roles.remove(removable,`Emergency panic by ${m.author.tag}`).catch(e=>console.error(`Panic role removal ${uid}: ${e.message}`));}save(g);return reply('Panic Activated',`> Server visibility restricted.
> Saved roles for ${Object.keys(backup.roles).length} members.
> Saved permissions for ${Object.keys(backup.channels).length} channels.
> Use -unpanic to restore.`)}
case 'unpanic':{if(!root(g,m.author.id))throw Error('Server owner only');if(!s.panic?.active)throw Error('No active panic backup');if(!await confirm(m))return;const backup=s.panic;let restoredRoles=0,restoredChannels=0,failed=0;for(const [cid,ows] of Object.entries(backup.channels)){try{const ch=await g.channels.fetch(cid);if(!ch?.manageable)continue;await ch.permissionOverwrites.set(ows.map(o=>({id:o.id,type:o.type,allow:BigInt(o.allow),deny:BigInt(o.deny)})),`Panic restoration by ${m.author.tag}`);restoredChannels++;}catch(e){failed++;console.error(`Panic channel restore ${cid}: ${e.message}`)}}for(const [uid,rids] of Object.entries(backup.roles)){try{const t=await g.members.fetch(uid);const valid=rids.filter(rid=>g.roles.cache.get(rid)?.editable);if(valid.length)await t.roles.add(valid,`Panic restoration by ${m.author.tag}`);restoredRoles++;}catch(e){failed++;console.error(`Panic role restore ${uid}: ${e.message}`)}}s.panic=null;save(g);return reply('Panic Restored',`> Restored roles for ${restoredRoles} members.
> Restored permissions for ${restoredChannels} channels.
> Failed restorations: ${failed}.`)}
case 'nuke':if(!await confirm(m))return;{const clone=await c.clone({reason:`Requested by ${m.author.tag}`});await clone.setPosition(c.position);await c.delete('Confirmed channel reset');await log(g,'Channel Reset',`${c.name} by ${m.author.tag}`);return clone.send({content:'Nuked',allowedMentions:{parse:[]}});}
case 'masskick':{
 const rid=id(a[0]);const r=await g.roles.fetch(rid).catch(()=>null);
 if(!r||r.id===g.id)throw Error('Usage: -masskick @role\\nChoose a server role.');
 if(!await confirm(m))return;
 const members=await g.members.fetch();let succeeded=0,skipped=0,failed=0;
 for(const t of members.values()){
  if(t.user.bot||!t.roles.cache.has(r.id)||t.premiumSince||!t.kickable||t.id===g.ownerId||owner(g,t.id)){skipped++;continue}
  try{await t.kick(`Mass kick of role ${r.name} by ${m.author.tag}`);succeeded++}
  catch(e){failed++;console.error(`masskick failed for ${t.id}: ${e.message}`)}
 }
 return reply('Mass Kick Complete',`Role: <@&${r.id}>\\nSuccessful: ${succeeded}\\nSkipped: ${skipped}\\nFailed: ${failed}\\nServer boosters were skipped.`);
}
case 'massrole':case 'massunrole':{
 const rid=id(a[0]);const r=await g.roles.fetch(rid).catch(()=>null);
 if(!r||!safeRole(g,r,m))throw Error(`Usage: -${cmd} @role\\nChoose a role the bot can safely manage.`);
 if(!await confirm(m))return;
 const members=await g.members.fetch();let succeeded=0,skipped=0,failed=0;
 for(const t of members.values()){
  if(t.user.bot|| (cmd==='massrole'?t.roles.cache.has(r.id):!t.roles.cache.has(r.id)) || !t.manageable){skipped++;continue}
  try{if(cmd==='massrole')await t.roles.add(r,`Bulk role action by ${m.author.tag}`);else await t.roles.remove(r,`Bulk role action by ${m.author.tag}`);succeeded++}
  catch(e){failed++;console.error(`${cmd} failed for ${t.id}: ${e.message}`)}
 }
 return reply(cmd==='massrole'?'Mass Role Complete':'Mass Unrole Complete',`Role: <@&${r.id}>\\nSuccessful: ${succeeded}\\nSkipped: ${skipped}\\nFailed: ${failed}`);
}
case 'purge':{const n=Number(a[0]);if(!Number.isInteger(n)||n<1||n>100)throw Error('Choose 1–100');const deleted=await c.bulkDelete(n,true);return reply('Messages Removed',`${deleted.size} messages`)}
case 'shush':case 'unshush':{const t=await member();const key=c.id+':'+t.id;const expires=a[1]&&cmd==='shush'?Date.now()+duration(a[1]):null;if(cmd==='shush'){const o=c.permissionOverwrites.cache.get(t.id);if(!(key in s.shush))s.shush[key]=o?.allow.has(P.SendMessages)?true:o?.deny.has(P.SendMessages)?false:null;save(g);await c.permissionOverwrites.edit(t,{SendMessages:false});s.temp=s.temp.filter(x=>!(x.kind==='shush'&&x.channel===c.id&&x.user===t.id));if(expires)s.temp.push({kind:'shush',channel:c.id,user:t.id,end:expires})}else if(key in s.shush){await c.permissionOverwrites.edit(t,{SendMessages:s.shush[key]});delete s.shush[key];s.temp=s.temp.filter(x=>!(x.kind==='shush'&&x.channel===c.id&&x.user===t.id))}break}
case 'temprole':{const t=await member(),r=await g.roles.fetch(id(a[1])),d=duration(a[2]);if(!safeRole(g,r,m)||t.roles.cache.has(r.id))throw Error('Unsafe role or already assigned');await t.roles.add(r);s.temp.push({kind:'role',user:t.id,role:r.id,end:Date.now()+d});break}
case 'quarantine':case 'unquarantine':{const t=await member();if(cmd==='quarantine'){if(s.saved[t.id])throw Error('Already quarantined');const roles=t.roles.cache.filter(r=>r.id!==g.id&&!r.managed&&r.editable);s.saved[t.id]=[...roles.keys()];save(g);await t.roles.remove(roles)}else {if(!s.saved[t.id])throw Error('No saved roles');await t.roles.add(s.saved[t.id].filter(x=>g.roles.cache.get(x)?.editable));delete s.saved[t.id]}break}
case 'vanish':case 'softban':case 'kick':case 'mute':case 'unmute':{const t=await member();if(cmd==='vanish'||cmd==='softban'){await g.members.ban(t.id,{reason:why,deleteMessageSeconds:cmd==='softban'?86400:0});if(cmd==='softban')await g.members.unban(t.id)}else if(cmd==='kick')await t.kick(why);else await t.timeout(cmd==='unmute'?null:duration(a[1]||'10m'),why);const n=await record(t.id,cmd,why);return reply(cmd==='vanish'?'Vanished':cmd,`${t.user.tag}\nCase ${n}`,cmd==='vanish'?'BAN':'SUCCESS')}
case 'unbanall':{
 if(a.length)return reply('Usage','`-unbanall`','USAGE');
 if(!await confirm(m))return;
 const bans=await g.bans.fetch();let succeeded=0,failed=0;
 for(const ban of bans.values()){
  try{await g.members.unban(ban.user.id,`Unban all requested by ${m.author.tag}`);succeeded++}
  catch(e){failed++;console.error(`unbanall failed for ${ban.user.id}: ${e.message}`)}
 }
 return reply('Unban All Complete',`Unbanned: ${succeeded}\\nFailed: ${failed}\\nBans remaining: ${Math.max(0,bans.size-succeeded)}`);
}
case 'unvanish':await g.members.unban(userId(a[0],"-unvanish ID"),why);await record(id(a[0]),cmd,why);break;
case 'case':case 'history':{const list=s.cases.filter(x=>cmd==='case'?x.n===Number(a[0]):x.user===id(a[0]));return reply('Moderation History',list.slice(-15).map(x=>`#${x.n} ${x.action} <@${x.user}>\n${x.reason}`).join('\n')||'No cases')}
case 'reason':{const x=s.cases.find(x=>x.n===Number(a[0]));if(!x)throw Error('Case not found');x.reason=why;break}
case 'audit':{const entries=await g.fetchAuditLogs({limit:100});return reply('Audit Log',entries.entries.filter(x=>!a[0]||x.executorId===id(a[0])).first(15).map(x=>`${x.action} | ${x.executor?.tag||'Unknown'} | <t:${Math.floor(x.createdTimestamp/1000)}:R>`).join('\n')||'No matching entries')}
}save(g);await log(g,cmd,`Executed by ${m.author.tag}`);return reply(({wl:'Added to Whitelist',unwl:'Removed from Whitelist',owner:a[0]==='add'?'Owner Added':'Owner Removed',shush:'Member Silenced',unshush:'Member Unsilenced',clean:'Clean Mode Enabled',unclean:'Clean Mode Disabled',lock:'Channel Locked',unlock:'Channel Unlocked',temprole:'Temporary Role Granted',blacklist:'Member Blacklisted',unblacklist:'Member Unblacklisted',quarantine:'Member Quarantined',unquarantine:'Member Restored',setlogs:'Logs Configured',restrict:'Command Permissions Updated',enable:'Command Enabled',disable:'Command Disabled',autorole:'Autorole Updated',lockdown:'Lockdown Enabled',unlockdown:'Lockdown Disabled',unvanish:'Unbanned',reason:'Reason Updated'})[cmd]||'Completed',`${a.length?a.join(' '):`<#${c.id}>`}\nRequested by <@${m.author.id}>`)}
function safeRole(g,r,m){return r&&r.editable&&!r.managed&&r.id!==g.id&&!r.permissions.any([P.Administrator,P.ManageGuild,P.ManageRoles,P.ManageChannels,P.BanMembers,P.KickMembers,P.ManageWebhooks])&&(!m||root(g,m.author.id)||m.member.roles.highest.comparePositionTo(r)>0)}
const spam=new Map();client.on('messageCreate',async m=>{if(!m.guild||m.author.bot||m.__hushFeatureHandled)return;const g=m.guild,s=state(g);s.seen[m.author.id]=Date.now();save(g);try{if(!trusted(g,m.author.id)&&!m.member.permissions.has(P.ManageMessages)){const f=s.flags,k=g.id+m.author.id;const recent=(spam.get(k)||[]).filter(x=>Date.now()-x<5000);recent.push(Date.now());spam.set(k,recent);if((f.antilink&&/https?:\/\//i.test(m.content))||(f.antiinvite&&/discord(?:\.gg|\.com\/invite)\//i.test(m.content))||(f.antimention&&m.mentions.users.size>=5)||(f.antispam&&recent.length>=6)){await m.delete();await log(g,'Message Blocked',m.author.tag);return}}if(!m.content.startsWith('-'))return;const [cmd,...a]=m.content.slice(1).trim().split(/\s+/);if(!commands.includes(cmd))return;
const isRoot=root(g,m.author.id),isOwner=owner(g,m.author.id),isShushWhitelisted=s.shushwl.includes(m.author.id);
if(!isRoot&&!isOwner){
 if(s.blacklist.includes(m.author.id)||s.disabled.includes(cmd))throw Error('Command unavailable');
 if(cmd==='shush'||cmd==='unshush'){
  if(!isShushWhitelisted&&!trusted(g,m.author.id))throw Error('You are not on the shush whitelist.');
 }else if(cmd==='shushwl'||cmd==='shushunwl'||cmd==='shushwlist'){
  throw Error('Owner whitelist access required');
 }else if(cmd!=='roblox'&&!s.wl.includes(m.author.id))throw Error('You are not whitelisted. Ask an owner to use -wl @user.');
 if(!publicCmd.includes(cmd)&&!['shush','unshush'].includes(cmd))throw Error('This command requires the owner whitelist.');
}
if(!publicCmd.includes(cmd)&&!isOwner){
 if(['shushwl','shushunwl','shushwlist'].includes(cmd)&&!isRoot)throw Error('Owner whitelist access required');
 const commandAccess=(cmd==='shush'||cmd==='unshush')?(isShushWhitelisted||(trusted(g,m.author.id)&&m.member.permissions.has(P.ManageGuild))):(s.restrict[cmd]?m.member.roles.cache.has(s.restrict[cmd]):trusted(g,m.author.id)&&m.member.permissions.has(P.ManageGuild));
 if((sensitive.includes(cmd)&&!(cmd==='panic'&&canPanic(g,m.author.id)))||!commandAccess)throw Error('Access denied');
}
await run(m,cmd,a)}catch(e){const detail=String(e.message||'Unknown error');if(detail.startsWith('Usage: ')){await send(m.channel,'Usage',detail.slice(7),'USAGE').catch(()=>{});}else{console.error(e);await send(m.channel,detail==='Access denied'?'Access Denied':'Unable to Complete',detail,'WARNING').catch(()=>{});}}});
const invites=new Map();async function refresh(g){try{const x=await g.invites.fetch();invites.set(g.id,new Map(x.map(i=>[i.code,i.uses||0])));return x}catch{}}
client.on('inviteCreate',i=>refresh(i.guild));client.on('inviteDelete',i=>refresh(i.guild));client.on('guildMemberAdd',async t=>{const g=t.guild,s=state(g);try{const old=invites.get(g.id),now=await refresh(g);const used=now?.filter(i=>old?.has(i.code)&&i.uses>old.get(i.code));if(used?.size===1){const u=used.first().inviterId;if(u)s.invites[u]=(s.invites[u]||0)+1}if(s.flags.antibot&&t.user.bot)await log(g,'Bot Joined',`${t.user.tag} — review authorization`);const recent=(s.recent||[]).filter(x=>Date.now()-x<10000);recent.push(Date.now());s.recent=recent;if(s.flags.antiraid&&recent.length>=5)await log(g,'Raid Warning',`${recent.length} joins in 10 seconds`);if(s.autorole&&safeRole(g,g.roles.cache.get(s.autorole)))await t.roles.add(s.autorole);if(s.flags.stickyroles&&s.roles[t.id])await t.roles.add(s.roles[t.id].filter(x=>safeRole(g,g.roles.cache.get(x))));save(g)}catch(e){await log(g,'Join Error',e.message)}});client.on('guildMemberRemove',t=>{const s=state(t.guild);if(s.flags.stickyroles){s.roles[t.id]=t.roles.cache.filter(r=>safeRole(t.guild,r)).map(r=>r.id);save(t.guild)}});
for(const event of ['channelDelete','roleDelete','guildBanAdd'])client.on(event,async x=>{const g=x.guild;if(g&&state(g).flags.antinuke)await log(g,'Security Alert',`${event}: ${x.name||x.user?.tag||x.id}. Review audit logs.`)});
client.once('clientReady',async()=>{console.log(`Ready as ${client.user.tag}`);for(const g of client.guilds.cache.values())await refresh(g);setInterval(async()=>{for(const g of client.guilds.cache.values()){const s=state(g);for(const x of [...s.temp])if(x.end<=Date.now()){try{if(x.kind==='role'){const t=await fetchMember(g,x.user,"member ID");await t.roles.remove(x.role)}else{const c=await g.channels.fetch(x.channel),k=x.channel+':'+x.user;if(k in s.shush){await c.permissionOverwrites.edit(x.user,{SendMessages:s.shush[k]});delete s.shush[k]}}s.temp=s.temp.filter(y=>y!==x);save(g)}catch(e){console.error(e.message)}}}},15000)});client.login(process.env.DISCORD_TOKEN);
