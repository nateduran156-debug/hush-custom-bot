const { SlashCommandBuilder, REST, Routes, PermissionFlagsBits: P, EmbedBuilder } = require('discord.js');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

module.exports = function installFeatures(client) {
  const dir = process.env.DATA_DIR || './data';
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'features.sqlite'));
  db.exec('CREATE TABLE IF NOT EXISTS feature_guilds (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
  const cache = new Map();
  const defaults = () => ({ vanity:{text:'',strict:false,role:null,messages:[],blacklist:[]}, warnings:{}, snipes:{}, editSnipes:{} });
  const state = g => {
    if (!cache.has(g.id)) {
      const row = db.prepare('SELECT data FROM feature_guilds WHERE id=?').get(g.id);
      cache.set(g.id, Object.assign(defaults(), row ? JSON.parse(row.data) : {}));
    }
    return cache.get(g.id);
  };
  const save = g => db.prepare('INSERT OR REPLACE INTO feature_guilds VALUES (?,?)').run(g.id, JSON.stringify(state(g)));
  const cleanId = x => String(x || '').replace(/[<@!#&>]/g, '');
  const parseId = x => { const v=cleanId(x); if(!/^\d{17,20}$/.test(v)) throw Error('Provide a valid mention or ID.'); return v; };
  const embed = (title,description) => new EmbedBuilder().setColor(0x000000).setTitle(title).setDescription(String(description||'Done').slice(0,4000)).setTimestamp();
  const manager = m => m.permissions.has(P.Administrator)||m.permissions.has(P.ManageGuild);
  const perm = (m,p,label) => { if(!m.permissions.has(p)) throw Error('You need '+label+'.'); };
  const member = async (g,x) => g.members.fetch(parseId(x));
  const safeRole = (g,actor,r) => r&&r.id!==g.id&&!r.managed&&r.editable&&(actor.id===g.ownerId||actor.roles.highest.comparePositionTo(r)>0);

  function statusMatches(m,v) {
    if(!v.text) return false;
    const a=m.presence?.activities?.find(x=>x.type===4&&x.state);
    if(!a?.state) return false;
    return v.strict ? a.state.trim().toLowerCase()===v.text.trim().toLowerCase() : a.state.toLowerCase().includes(v.text.toLowerCase());
  }
  async function syncVanity(m) {
    if(!m?.guild||m.user.bot) return;
    const g=m.guild,v=state(g).vanity;
    if(!v.role||v.blacklist.includes(m.id)) return;
    const r=await g.roles.fetch(v.role).catch(()=>null);
    if(!r?.editable) return;
    const match=statusMatches(m,v),has=m.roles.cache.has(r.id);
    if(match&&!has) {
      await m.roles.add(r,'Hush vanity status reward').catch(()=>{});
      if(v.messages.length&&g.systemChannel?.isTextBased()) {
        const raw=v.messages[Math.floor(Math.random()*v.messages.length)];
        const msg=raw.replaceAll('{user}','<@'+m.id+'>').replaceAll('{username}',m.user.username).replaceAll('{displayname}',m.displayName).replaceAll('{server}',g.name).replaceAll('{count}',String(g.memberCount)).replaceAll('{id}',m.id);
        await g.systemChannel.send({embeds:[embed('Vanity reward',msg)],allowedMentions:{users:[m.id]}}).catch(()=>{});
      }
    } else if(!match&&has) await m.roles.remove(r,'Hush vanity status no longer matches').catch(()=>{});
  }

  async function vanity(g,actor,args,reply) {
    const v=state(g).vanity,sub=args[0],rest=args.slice(1);
    if(!manager(actor)) throw Error('Manage Server permission required.');
    if(!sub||sub==='config') return reply({embeds:[embed('Vanity configuration',
      '**Status:** '+(v.text||'Not set')+'\n**Strict matching:** '+(v.strict?'On':'Off')+'\n**Reward role:** '+(v.role?'<@&'+v.role+'>':'Not set')+'\n**Messages:** '+v.messages.length+'\n**Blacklist:** '+v.blacklist.length+'\n\nActions: set, strict, role add/remove/list, message add/remove/view/variables, scan, blacklist, unblacklist, diagnose, reset.')]});
    if(sub==='set'){v.text=rest.join(' ').trim();if(v.text.length>100)throw Error('Status text must be 100 characters or fewer.');save(g);return reply({embeds:[embed('Vanity status updated',v.text||'Disabled.')]});}
    if(sub==='strict'){if(!['on','off'].includes((rest[0]||'').toLowerCase()))throw Error('Use strict on/off.');v.strict=rest[0].toLowerCase()==='on';save(g);return reply({embeds:[embed('Strict matching',v.strict?'Enabled':'Disabled')]});}
    if(sub==='role'){
      if(rest[0]==='list')return reply({embeds:[embed('Vanity role',v.role?'<@&'+v.role+'>':'Not configured')]});
      if(rest[0]==='remove'){v.role=null;save(g);return reply({embeds:[embed('Vanity role removed','No reward role configured.')]});}
      if(rest[0]==='add'){const r=await g.roles.fetch(parseId(rest[1]));if(!safeRole(g,actor,r))throw Error('Role is not safely manageable.');v.role=r.id;save(g);return reply({embeds:[embed('Vanity role set','Reward role: <@&'+r.id+'>')]});}
      throw Error('Use role add @role, role remove, or role list.');
    }
    if(sub==='message'){
      if(rest[0]==='variables')return reply({embeds:[embed('Message variables','{user}, {username}, {displayname}, {server}, {count}, {id}')]});
      if(rest[0]==='view')return reply({embeds:[embed('Vanity messages',v.messages.map((x,i)=>(i+1)+'. '+x).join('\n')||'None configured')]});
      if(rest[0]==='add'){const x=rest.slice(1).join(' ');if(!x)throw Error('Provide message text.');if(x.length>1800)throw Error('Message too long.');v.messages.push(x);save(g);return reply({embeds:[embed('Message added',x)]});}
      if(rest[0]==='remove'){const n=Number(rest[1]);if(!Number.isInteger(n)||n<1||n>v.messages.length)throw Error('Invalid message number.');const x=v.messages.splice(n-1,1)[0];save(g);return reply({embeds:[embed('Message removed',x)]});}
      throw Error('Use message add/remove/view/variables.');
    }
    if(sub==='blacklist'||sub==='unblacklist'){const uid=parseId(rest[0]);v.blacklist=sub==='blacklist'?[...new Set([...v.blacklist,uid])]:v.blacklist.filter(x=>x!==uid);save(g);return reply({embeds:[embed(sub==='blacklist'?'Member blacklisted':'Member unblacklisted','<@'+uid+'>')]});}
    if(sub==='scan'){const all=await g.members.fetch();let n=0;for(const m of all.values())if(statusMatches(m,v)&&!v.blacklist.includes(m.id))n++;return reply({embeds:[embed('Vanity scan','Checked '+all.size+' members. '+n+' match the configured status.')]});}
    if(sub==='diagnose'){const r=v.role?await g.roles.fetch(v.role).catch(()=>null):null;return reply({embeds:[embed('Vanity diagnostics','Status configured: '+!!v.text+'\nReward role: '+(r?(r.editable?'manageable':'not manageable'):'missing')+'\nPresence intent in code: '+client.options.intents.has('GuildPresences')+'\nEnable Presence Intent in the Discord Developer Portal as well.')]});}
    if(sub==='reset'){v.text='';v.strict=false;v.role=null;v.messages=[];v.blacklist=[];save(g);return reply({embeds:[embed('Vanity reset','All vanity settings cleared.')]});}
    throw Error('Unknown vanity action. Use vanity config.');
  }

  const defs=[
    ['vanity','Configure custom-status vanity rewards','args','set text; strict on/off; role add/remove/list; message add/remove/view/variables; scan; diagnose; reset'],
    ['warn','Warn a member','args','@user reason'],['warnings','View warnings','args','@user'],['clearwarnings','Clear warnings','args','@user'],
    ['slowmode','Set channel slowmode','args','seconds (0-21600)'],['nick','Change a nickname','args','@user nickname'],
    ['roleadd','Add a role to a member','args','@user @role'],['roleremove','Remove a role','args','@user @role'],
    ['poll','Create a poll','args','Question | option 1 | option 2 (up to 5 options)'],
    ['announce','Send a black announcement embed','args','Title | message'],['serverinfo','Show server information','args','No arguments'],
    ['roleinfo','Show role information','args','@role'],['snipe','Show last deleted message','args','No arguments'],
    ['editsnipe','Show last edited message','args','No arguments'],['avatar','Show a member avatar','args','@user optional'],
    ['timeout','Timeout a member','args','@user 10m reason'],['kick','Kick a member','args','@user reason'],['ban','Ban a member','args','@user reason'],['purge','Delete recent messages','args','number (1-100)'],
    ['lock','Lock this channel','args','No arguments'],['unlock','Unlock this channel','args','No arguments'],['userinfo','Show member information','args','@user optional'],['membercount','Show server member count','args','No arguments'],['ping','Show bot latency','args','No arguments'],
    ['coinflip','Flip a coin','args','No arguments'],['dice','Roll dice','args','number of sides (2-1000)'],['8ball','Ask the magic 8-ball','args','question']
  ];
  const slash=defs.map(d=>new SlashCommandBuilder().setName(d[0]).setDescription(d[1]).addStringOption(o=>o.setName(d[2]).setDescription(d[3]).setRequired(false)).toJSON());

  async function handle(name,raw,ctx,reply) {
    const g=ctx.guild,a=(raw||'').trim().split(/\s+/).filter(Boolean),actor=ctx.member,user=ctx.user,ch=ctx.channel;
    if(!g)throw Error('Use this command in a server.');
    if(name==='vanity')return vanity(g,actor,a,reply);
    if(name==='warn'||name==='warnings'||name==='clearwarnings'){
      perm(actor,P.ModerateMembers,'Moderate Members');
      const t=await member(g,a[0]);
      if(name==='warn'){
        if(t.id===g.ownerId||t.id===user.id||t.roles.highest.comparePositionTo(actor.roles.highest)>=0)throw Error('That member is protected or has an equal/higher role.');
        const list=state(g).warnings[t.id]||[];const reason=a.slice(1).join(' ')||'No reason provided';
        list.push({reason,by:user.id,at:Date.now()});state(g).warnings[t.id]=list;save(g);
        await t.send({embeds:[embed('Warning in '+g.name,reason)]}).catch(()=>{});
        return reply({embeds:[embed('Warning recorded','Warned '+t.user.tag+'.\nReason: '+reason+'\nWarnings: '+list.length)]});
      }
      const list=state(g).warnings[t.id]||[];
      if(name==='clearwarnings'){state(g).warnings[t.id]=[];save(g);return reply({embeds:[embed('Warnings cleared','Cleared '+list.length+' warnings.')]});}
      return reply({embeds:[embed('Warnings: '+t.user.tag,list.map((x,i)=>(i+1)+'. '+x.reason+' — <@'+x.by+'>').join('\n')||'No warnings.')]});
    }
    if(name==='slowmode'){perm(actor,P.ManageChannels,'Manage Channels');const n=Number(a[0]);if(!Number.isInteger(n)||n<0||n>21600)throw Error('Provide 0-21600 seconds.');await ch.setRateLimitPerUser(n);return reply({embeds:[embed('Slowmode updated',n+' seconds')]});}
    if(name==='nick'){perm(actor,P.ManageNicknames,'Manage Nicknames');const t=await member(g,a[0]);if(!t.manageable||t.roles.highest.comparePositionTo(actor.roles.highest)>=0)throw Error('Member cannot be managed.');const nick=a.slice(1).join(' ')||null;await t.setNickname(nick);return reply({embeds:[embed('Nickname updated',t.user.tag+': '+(nick||'reset'))]});}
    if(name==='roleadd'||name==='roleremove'){perm(actor,P.ManageRoles,'Manage Roles');const t=await member(g,a[0]),r=await g.roles.fetch(parseId(a[1]));if(!safeRole(g,actor,r)||!t.manageable)throw Error('Member or role cannot be safely managed.');if(name==='roleadd')await t.roles.add(r);else await t.roles.remove(r);return reply({embeds:[embed(name==='roleadd'?'Role added':'Role removed',r.name+' — '+t.user.tag)]});}
    if(name==='poll'){const bits=(raw||'').split('|').map(x=>x.trim()).filter(Boolean);if(bits.length<3||bits.length>6)throw Error('Use Question | Option 1 | Option 2 (up to five options).');const nums=['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣'];const msg=await ch.send({embeds:[embed(bits[0],bits.slice(1).map((x,i)=>nums[i]+' '+x).join('\n'))]});for(let i=0;i<bits.length-1;i++)await msg.react(nums[i]);return reply({embeds:[embed('Poll created',msg.url)]});}
    if(name==='announce'){perm(actor,P.ManageMessages,'Manage Messages');const bits=(raw||'').split('|');if(bits.length<2)throw Error('Use Title | message.');await ch.send({embeds:[embed(bits[0].trim(),bits.slice(1).join('|').trim())],allowedMentions:{parse:[]}});return reply({embeds:[embed('Announcement sent','Posted a black Hush embed.')]});}
    if(name==='serverinfo'){const owner=await g.fetchOwner();return reply({embeds:[embed(g.name,'Owner: '+owner.user.tag+'\nMembers: '+g.memberCount+'\nChannels: '+g.channels.cache.size+'\nRoles: '+g.roles.cache.size+'\nCreated: <t:'+Math.floor(g.createdTimestamp/1000)+':D>\nBoosts: '+(g.premiumSubscriptionCount||0))]});}
    if(name==='roleinfo'){const r=await g.roles.fetch(parseId(a[0]));return reply({embeds:[embed('Role: '+r.name,'ID: '+r.id+'\nMembers: '+r.members.size+'\nPosition: '+r.position+'\nColor: '+r.hexColor+'\nMentionable: '+r.mentionable+'\nHoisted: '+r.hoist)]});}
    if(name==='snipe'||name==='editsnipe'){const x=state(g)[name==='snipe'?'snipes':'editSnipes'][ch.id];if(!x)throw Error('Nothing captured in this channel yet.');return reply({embeds:[embed(name==='snipe'?'Deleted message':'Edited message','Author: '+x.author+'\nBefore: '+(x.before||'')+'\nAfter: '+(x.after||''))]});}
    if(name==='avatar'){const t=a[0]?await g.members.fetch(parseId(a[0])).catch(()=>null):actor;if(!t)throw Error('Member not found.');return reply({embeds:[embed(t.user.tag+' avatar',t.displayAvatarURL({size:1024}))]});}
    if(name==='timeout'||name==='kick'||name==='ban'){
      const required=name==='timeout'?P.ModerateMembers:name==='kick'?P.KickMembers:P.BanMembers;
      perm(actor,required,name==='timeout'?'Moderate Members':name==='kick'?'Kick Members':'Ban Members');
      const t=await member(g,a[0]);
      if(t.id===g.ownerId||t.id===user.id||!t.manageable||t.roles.highest.comparePositionTo(actor.roles.highest)>=0)throw Error('That member is protected or cannot be managed.');
      let reason='No reason provided';
      if(name==='timeout'){
        const m=/^(\d+[smhd])$/.exec(a[1]||'');
        if(!m)throw Error('Use timeout @user 10m reason (max Discord timeout: 28 days).');
        const ms=({s:1000,m:60000,h:3600000,d:86400000})[m[1].slice(-1)]*Number(m[1].slice(0,-1));
        if(ms>28*86400000)throw Error('Timeout cannot exceed 28 days.');
        reason=a.slice(2).join(' ')||reason;await t.timeout(ms,reason);
      } else {
        reason=a.slice(1).join(' ')||reason;
        if(name==='kick')await t.kick(reason);else await g.members.ban(t,{reason,deleteMessageSeconds:0});
      }
      return reply({embeds:[embed(name+' complete',t.user.tag+'\nReason: '+reason)]});
    }
    if(name==='purge'){
      perm(actor,P.ManageMessages,'Manage Messages');
      const n=Number(a[0]);if(!Number.isInteger(n)||n<1||n>100)throw Error('Choose 1-100 messages.');
      const deleted=await ch.bulkDelete(n,true);return reply({embeds:[embed('Messages removed',String(deleted.size)+' messages.')]});
    }
    if(name==='lock'||name==='unlock'){
      perm(actor,P.ManageChannels,'Manage Channels');
      await ch.permissionOverwrites.edit(g.roles.everyone,{SendMessages:name==='unlock'?null:false});
      return reply({embeds:[embed(name==='lock'?'Channel locked':'Channel unlocked',ch.toString())]});
    }
    if(name==='userinfo'){
      const t=a[0]?await member(g,a[0]):actor;
      return reply({embeds:[embed(t.user.tag,'ID: '+t.id+'\nCreated: <t:'+Math.floor(t.user.createdTimestamp/1000)+':D>\nJoined: '+(t.joinedTimestamp?'<t:'+Math.floor(t.joinedTimestamp/1000)+':D>':'Unknown')+'\nRoles: '+t.roles.cache.filter(r=>r.id!==g.id).size)]});
    }
    if(name==='membercount')return reply({embeds:[embed('Member count',String(g.memberCount)+' members')]});
    if(name==='ping')return reply({embeds:[embed('Pong',String(client.ws.ping)+' ms')]});
    if(name==='coinflip')return reply({embeds:[embed('Coin flip',Math.random()<0.5?'Heads':'Tails')]});
    if(name==='dice'){const sides=Number(a[0]||6);if(!Number.isInteger(sides)||sides<2||sides>1000)throw Error('Choose 2-1000 sides.');return reply({embeds:[embed('Dice roll',String(1+Math.floor(Math.random()*sides))+' / '+sides)]});}
    if(name==='8ball'){if(!raw)throw Error('Ask a question.');const answers=['It is certain.','Without a doubt.','Yes — definitely.','Most likely.','Signs point to yes.','Ask again later.','Cannot predict now.','Don’t count on it.','My sources say no.','Very doubtful.'];return reply({embeds:[embed('8ball',answers[Math.floor(Math.random()*answers.length)])]});}
  }

  client.on('messageDelete',m=>{if(!m.guild||m.author?.bot||!m.content)return;state(m.guild).snipes[m.channel.id]={author:m.author.tag,after:m.content.slice(0,1500)};save(m.guild);});
  client.on('messageUpdate',(o,n)=>{if(!n.guild||n.author?.bot||!o.content||o.content===n.content)return;state(n.guild).editSnipes[n.channel.id]={author:n.author.tag,before:o.content.slice(0,1200),after:n.content.slice(0,1200)};save(n.guild);});
  client.on('presenceUpdate',async(_o,p)=>{if(p?.member)await syncVanity(p.member);});
  client.on('guildMemberAdd',syncVanity);
  client.on('guildMemberUpdate',async(_o,m)=>syncVanity(m));

  client.on('messageCreate',async m=>{
    if(!m.guild||m.author.bot||!m.content.startsWith('-'))return;
    const [name,...args]=m.content.slice(1).trim().split(/\s+/);
    if(!defs.some(d=>d[0]===name))return;
    m.__hushFeatureHandled=true;
    try{await handle(name,args.join(' '),{guild:m.guild,member:m.member,user:m.author,channel:m.channel},p=>m.channel.send(p));}
    catch(e){await m.channel.send({embeds:[embed('Unable to complete',e.message)]}).catch(()=>{});}
  });
  client.on('interactionCreate',async i=>{
    if(!i.isChatInputCommand()||!defs.some(d=>d[0]===i.commandName))return;
    await i.deferReply({ephemeral:true});
    try{const actor=i.guild?await i.guild.members.fetch(i.user.id):null;await handle(i.commandName,i.options.getString('args')||'',{guild:i.guild,member:actor,user:i.user,channel:i.channel},p=>i.editReply(p));}
    catch(e){await i.editReply({embeds:[embed('Unable to complete',e.message)]}).catch(()=>{});}
  });
  client.once('clientReady',async()=>{
    if(!client.application?.id||!process.env.DISCORD_TOKEN)return;
    try{const rest=new REST({version:'10'}).setToken(process.env.DISCORD_TOKEN);await rest.put(Routes.applicationCommands(client.application.id),{body:slash});console.log('Registered '+slash.length+' Hush slash commands.');}
    catch(e){console.error('Slash registration failed:',e.message);}
  });
};
