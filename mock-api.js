// 在线模板只使用浏览器中的虚构数据，不连接本地 CRM 或真实客户数据库。
(function () {
  const DB_KEY = "ca_crm_demo_v1";
  const nativeFetch = window.fetch.bind(window);
  const now = () => new Date().toISOString();
  const json = (data, status = 200, headers = {}) => Promise.resolve(new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers }
  }));

  const phoneCountryByDialCode = {
    "86":"中国","852":"香港","853":"澳门","886":"台湾","380":"乌克兰","375":"白俄罗斯",
    "998":"乌兹别克斯坦","996":"吉尔吉斯斯坦","992":"塔吉克斯坦","995":"格鲁吉亚","994":"阿塞拜疆",
    "93":"阿富汗","976":"蒙古","98":"伊朗","964":"伊拉克","90":"土耳其","965":"科威特",
    "966":"沙特阿拉伯","971":"阿联酋","62":"印度尼西亚","65":"新加坡","66":"泰国","63":"菲律宾",
    "82":"韩国","256":"乌干达","234":"尼日利亚","225":"科特迪瓦","229":"贝宁","55":"巴西",
    "49":"德国","33":"法国","48":"波兰","52":"墨西哥","44":"英国","39":"意大利","34":"西班牙",
    "27":"南非","20":"埃及","212":"摩洛哥","213":"阿尔及利亚","254":"肯尼亚","91":"印度",
    "92":"巴基斯坦","880":"孟加拉国","81":"日本","60":"马来西亚","84":"越南","61":"澳大利亚",
    "64":"新西兰","7":"俄罗斯","1":"美国"
  };
  const countryDialCodeByName = {
    "中国":"+86","香港":"+852","澳门":"+853","台湾":"+886","俄罗斯":"+7","哈萨克斯坦":"+7",
    "乌克兰":"+380","白俄罗斯":"+375","乌兹别克斯坦":"+998","吉尔吉斯斯坦":"+996","吉尔吉克斯坦":"+996",
    "塔吉克斯坦":"+992","格鲁吉亚":"+995","阿塞拜疆":"+994","阿富汗":"+93","蒙古":"+976","伊朗":"+98",
    "伊拉克":"+964","土耳其":"+90","科威特":"+965","沙特阿拉伯":"+966","阿联酋":"+971","阿拉伯联合酋长国":"+971",
    "印度尼西亚":"+62","新加坡":"+65","泰国":"+66","菲律宾":"+63","韩国":"+82","乌干达":"+256","尼日利亚":"+234",
    "科特迪瓦":"+225","象牙海岸":"+225","贝宁":"+229","巴西":"+55","多米尼加共和国":"+1","德国":"+49","法国":"+33",
    "波兰":"+48","美国":"+1","加拿大":"+1","墨西哥":"+52","英国":"+44","意大利":"+39","西班牙":"+34","南非":"+27",
    "埃及":"+20","摩洛哥":"+212","阿尔及利亚":"+213","肯尼亚":"+254","印度":"+91","巴基斯坦":"+92","孟加拉国":"+880",
    "日本":"+81","马来西亚":"+60","越南":"+84","澳大利亚":"+61","新西兰":"+64"
  };
  const canadianAreaCodes = new Set("204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 387 403 416 418 428 431 437 438 450 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905".split(" "));
  function detectPhoneCountry(raw) {
    let digits=String(raw||"").replace(/\D/g,"");
    if(digits.startsWith("00"))digits=digits.slice(2);
    if(digits.startsWith("07"))return {country:"哈萨克斯坦",country_code:"+7",phone_e164:""};
    for(let size=3;size>=1;size--){
      const code=digits.slice(0,size),country=phoneCountryByDialCode[code];
      if(!country)continue;
      if(code==="7")return {country:/^[67]/.test(digits.slice(1,2))?"哈萨克斯坦":"俄罗斯",country_code:"+7",phone_e164:""};
      if(code==="1"){
        const area=digits.slice(1,4);
        const selected=area.startsWith("809")||area.startsWith("829")||area.startsWith("849")?"多米尼加共和国":canadianAreaCodes.has(area)?"加拿大":"美国";
        return {country:selected,country_code:"+1",phone_e164:""};
      }
      return {country,country_code:`+${code}`,phone_e164:""};
    }
    return {country:"",country_code:"",phone_e164:""};
  }

  const names = ["Alex Morgan","Maria Silva","Ahmed Hassan","Ivan Petrov","Daniel Kim","Sofia Rossi","Omar Faruk","Lucas Martin","Elena Popova","James Wilson","Nina Costa","Samir Khan","Mila Novak","David Lee","Anna Becker","Carlos Ruiz","Yusuf Demir","Emma Brown","Leo Santos","Maya Chen","Noah Smith","Sara Ali","Victor Ivanov","Lina Park","Adam Kowalski","Eva Garcia","Rami Saad","Julia Meyer","Mark Taylor","Zara Malik"];
  const places = [
    ["阿联酋","迪拜","+971501000"], ["沙特阿拉伯","利雅得","+966501100"], ["哈萨克斯坦","阿拉木图","+7701100"],
    ["俄罗斯","莫斯科","+7916100"], ["乌兹别克斯坦","塔什干","+99890100"], ["格鲁吉亚","第比利斯","+99555100"]
  ];
  const statuses = ["待开发","已联系","意向客户","重点客户","同行","暂时搁置","无效"];
  const sources = ["TikTok","Instagram","Facebook","WhatsApp","展会","转介绍"];
  const vehicles = ["BYD Song Plus","Geely Monjaro","Changan CS75 Plus","Jetour T2","Toyota Camry","Haval H6"];
  const colors = ["黑色","白色","银色","蓝色","灰色","红色"];

  function seed() {
    const customers = names.map((name, i) => {
      const place = places[i % places.length];
      const created = new Date(Date.now() - i * 86400000).toISOString();
      const status = statuses[i % statuses.length];
      return {
        id: i + 1, customer_code: `CA${String(i + 1).padStart(5, "0")}`, name, social_followers: `${(i + 1) * 120} 位`,
        original_phone: `${place[2]}${String(1000 + i).slice(-4)}`, phone_e164: `${place[2]}${String(1000 + i).slice(-4)}`,
        additional_phones: [], removed_phones: [],
        is_virtual_phone: false, social_interaction_count: i % 5, country: place[0], country_code: "", city: place[1], source: sources[i % sources.length],
        source_id: `DEMO-${10001 + i}`, source_url: "", source_2:i%6===0?"Instagram":"",source_id_2:i%6===0?`demo_profile_${i+1}`:"",source_3:"",source_id_3:"",language: i % 3 ? "英语" : "俄语",
        customer_type: "海外客户", status, followup_stage: i % 5,
        followup_notes: i % 5 ? `第 ${i % 5} 次模拟回访：客户正在比较车型与价格。` : "",
        priority_contact_count: 0, followup_record_count: 0,
        notes: `虚构模板客户 ${i + 1}，用于演示 CRM 功能。`, next_followup: null,
        last_contacted: i % 3 === 0 ? new Date().toISOString().slice(0, 10) : null,
        created_at: created, deleted_at: null
      };
    });
    const quotes = customers.slice(0, 12).map((c, i) => ({
      id: i + 1, customer_id: c.id, customer_name: c.name, customer_phone: c.phone_e164,
      quote_no: `Q-${new Date().getFullYear()}-${String(i + 1).padStart(4, "0")}`,
      vehicle: vehicles[i % vehicles.length], color: colors[i % colors.length], configuration: i % 2 ? "高配" : "标准版",
      quantity: (i % 4) + 1, unit_price_usd: 18500 + i * 750, total_usd: (18500 + i * 750) * ((i % 4) + 1),
      trade_term: ["FOB","CIF","EXW"][i % 3], status: ["草稿","已发送","已接受"][i % 3],
      notes: "模拟报价记录", created_at: new Date(Date.now() - i * 86400000).toISOString()
    }));
    const interactions = {};
    customers.filter((c,i) => c.followup_stage>0 && i%2===0).forEach((c) => {
      interactions[c.id] = Array.from({length:c.followup_stage},(_,i)=>({id:c.id*100+i+1,customer_id:c.id,channel:"回访",result:["一次回访","二次回访","三次回访","多次回访"][Math.min(i,3)],content:`${["一次回访","二次回访","三次回访","多次回访"][Math.min(i,3)]}：客户正在比较车型与价格。`,created_at:new Date(Date.now()-i*86400000).toISOString(),deleted_at:null}));
      c.followup_record_count=interactions[c.id].length;c.priority_contact_count=c.followup_record_count;
    });
    return { customers, quotes, interactions, deletedCustomers: [], deletedInteractions: [], demands: [], activity_events: [], demo_seed: true };
  }
  function load() {
    try {
      const stored=localStorage.getItem(DB_KEY);if(!stored)return seed();
      const db=JSON.parse(stored);if(!db||!Array.isArray(db.customers))return seed();
      let changed=false;db.quotes||=[];db.demands||=[];db.activity_events||=[];db.interactions||={};
      for(const c of db.customers){for(const [key,value] of [["additional_phones",[]],["removed_phones",[]],["social_followers",""]])if(c[key]===undefined){c[key]=value;changed=true}for(const key of ["source_2","source_id_2","source_3","source_id_3"])if(c[key]===undefined){c[key]="";changed=true}}
      for(const list of Object.values(db.interactions))for(const item of list){if(item.channel!=="回访"&&(item.channel==="重点客户联系"||!item.channel)){item.channel="回访";item.result="重点客户备忘";changed=true}}
      if(changed)save(db);return db;
    } catch (_) { return seed(); }
  }
  function save(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
  function body(opts) { try { return JSON.parse(opts.body || "{}"); } catch (_) { return {}; } }
  function active(db) { return db.customers.filter(c => !c.deleted_at); }
  function nextId(rows) { return Math.max(0,...(rows||[]).map(x=>Number(x.id)||0))+1; }
  function beijingDay(value) { if(!value)return "";const d=new Date(value);return Number.isNaN(d.getTime())?"":new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(d); }
  function virtualPhone(c) { return Boolean(c?.is_virtual_phone)||String(c?.phone_e164||"").startsWith("VIRTUAL-")||c?.original_phone==="虚拟号码"; }
  function normalizePhone(raw,country="") {
    let value=String(raw||"").trim();if(!value)return "";
    let digits=value.replace(/[^\d+]/g,"");if(digits.startsWith("00"))digits="+"+digits.slice(2);
    if(digits.startsWith("+"))return digits.length>=8?digits:"";
    const code=countryDialCodeByName[country];if(!code)return "";
    digits=digits.replace(/^0+/,"");return (code+digits).length>=8?code+digits:"";
  }
  function phoneOwner(db,number,excludeId=null) {
    return db.customers.find(c=>c.id!==excludeId&&(
      (!virtualPhone(c)&&c.phone_e164===number)||
      (c.additional_phones||[]).some(p=>String(p?.phone_e164||"")===number)||
      (c.removed_phones||[]).some(p=>String(p?.phone_e164||"")===number)
    ));
  }
  function interactionRows(db) { return Object.values(db.interactions||{}).flat(); }
  function updateFollowupCount(db,c) { const count=(db.interactions?.[c.id]||[]).filter(i=>!i.deleted_at&&i.channel==="回访").length;c.followup_record_count=count;c.priority_contact_count=count; }
  function mobileDashboard(db,rows) {
    const today=beijingDay(new Date()),all=db.customers||[],events=db.activity_events||[],interactions=interactionRows(db).filter(x=>!x.deleted_at&&x.channel==="回访");
    const stamps=[...all.map(c=>c.created_at),...events.map(x=>x.created_at),...interactions.map(x=>x.created_at)].map(beijingDay).filter(Boolean).sort();
    const first=stamps[0]||today,start=new Date(`${first}T12:00:00+08:00`),end=new Date(`${today}T12:00:00+08:00`),days=[];
    for(let d=new Date(start);d<=end;d.setUTCDate(d.getUTCDate()+1))days.push(beijingDay(d));
    const daily=new Map(days.map(date=>[date,{date,new_customers:0,social:new Set(),first_contact:new Set(),followups:0}]));
    for(const c of all){const day=beijingDay(c.created_at);if(daily.has(day))daily.get(day).new_customers++}
    for(const event of events){const day=beijingDay(event.created_at),item=daily.get(day);if(!item)continue;if(event.event_type==="social_interaction")item.social.add(event.customer_id);else if(event.event_type==="status_contact")item.first_contact.add(event.customer_id)}
    for(const interaction of interactions){const item=daily.get(beijingDay(interaction.created_at));if(item)item.followups++}
    const history=[...daily.values()].map(x=>({date:x.date,new_customers:x.new_customers,social_customers:x.social.size,first_contact_customers:x.first_contact.size,followup_records:x.followups})).reverse(),todayRow=history[0]||{new_customers:0,social_customers:0,first_contact_customers:0,followup_records:0};
    const count=key=>Object.entries(rows.reduce((a,c)=>(a[c[key]||"待核实"]=(a[c[key]||"待核实"]||0)+1,a),{})).map(([name,value])=>({name,value}));
    return {total_customers:rows.length,today_new_customers:todayRow.new_customers,today_social_customers:todayRow.social_customers,today_first_contacts:todayRow.first_contact_customers,today_followup_records:todayRow.followup_records,daily_activity:history,by_country:count("country").sort((a,b)=>b.value-a.value||String(a.name).localeCompare(String(b.name),"zh-CN")).map(x=>({...x,country_code:countryDialCodeByName[x.name]||""})),by_status:count("status")};
  }
  function hasDemoSeed(db) { return Boolean(db.demo_seed || db.customers.some(c => String(c.notes || "").startsWith("虚构模板客户 "))); }
  function mobilePackage(db) {
    const interactions=Object.values(db.interactions || {}).flat().map(x=>({channel:"重点客户联系",result:"",next_action:"",deleted_at:null,...x}));
    const data={customers:db.customers||[],demands:db.demands||[],quotes:db.quotes||[],interactions,activity_events:db.activity_events||[]};
    return {format:"china-auto-crm-mobile-data",version:1,created_at:now(),counts:Object.fromEntries(Object.entries(data).map(([key,rows])=>[key,rows.length])),data};
  }
  function installMobilePackage(pack) {
    if(!pack||pack.format!=="china-auto-crm-mobile-data"||pack.version!==1||!pack.data)return "数据包格式或版本不支持";
    const data=pack.data,keys=["customers","demands","quotes","interactions","activity_events"];
    if(keys.some(key=>!Array.isArray(data[key])))return "数据包内容不完整";
    if(keys.reduce((n,key)=>n+data[key].length,0)>100000)return "数据包记录数过多";
    const customers=data.customers,ids=new Set(),codes=new Set(),phoneOwners=new Map();
    const addPhone=(phone,c)=>{if(!phone)return;const owners=phoneOwners.get(phone)||[];owners.push(c);phoneOwners.set(phone,owners)};
    for(const c of customers){let id=Number(c.id),code=String(c.customer_code||""),phone=String(c.phone_e164||"");if(!Number.isInteger(id)||id<1||ids.has(id))return "客户编号缺失或重复";if(!code||codes.has(code))return "客户专属编号缺失或重复";if(!phone)return "客户电话号码数据缺失";ids.add(id);codes.add(code);if(!virtualPhone(c))addPhone(phone,c);for(const [field,label] of [["additional_phones","附加电话"],["removed_phones","号码回收站"]]){const list=c[field]||[];if(!Array.isArray(list))return `客户${label}数据格式错误`;for(const item of list){const number=String(item?.phone_e164||"");if(!number)return `客户${label}缺少标准号码`;addPhone(number,c)}}}
    const duplicatePhones=[...phoneOwners].filter(([,owners])=>owners.length>1);if(duplicatePhones.length){const describe=c=>`${String(c.name||"未命名")}（${String(c.customer_code||"无编号")}${c.deleted_at?"，客户回收站":""}）`;return "数据包内发现重复电话号码，请检查以下客户：\n"+duplicatePhones.map(([phone,owners])=>`${phone}：${owners.map(describe).join("；")}`).join("\n")}
    for(const key of keys.slice(1))if(data[key].some(row=>!ids.has(Number(row.customer_id))))return "数据包中存在找不到客户的关联记录";
    const normalizedCustomers=customers.map(c=>{const virtual=virtualPhone(c);let phone=String(c.phone_e164||"");if(virtual&&(!phone||phone==="虚拟号码"))phone=`VIRTUAL-MOBILE-${Date.now()}-${Number(c.id)}`;return {social_followers:"",additional_phones:[],removed_phones:[],source_2:"",source_id_2:"",source_3:"",source_id_3:"",...c,phone_e164:phone,original_phone:virtual?"虚拟号码":(c.original_phone||phone),is_virtual_phone:virtual}});
    const customerById=new Map(normalizedCustomers.map(c=>[Number(c.id),c]));
    const interactions={};for(const row of data.interactions){const id=Number(row.customer_id);(interactions[id]||=[]).push(row)}
    const quotes=data.quotes.map(q=>{const c=customerById.get(Number(q.customer_id));return {...q,customer_name:q.customer_name||c?.name||"未命名",customer_phone:q.customer_phone||c?.phone_e164||""}});
    const previous=load();try{localStorage.setItem(DB_KEY+"_before_mobile_import",JSON.stringify(previous))}catch(_){return "手机空间不足，无法安全保存导入前数据"}
    save({customers:normalizedCustomers,demands:data.demands,quotes,interactions,activity_events:data.activity_events,deletedCustomers:[],deletedInteractions:[],demo_seed:false});
    return "";
  }

  window.fetch = async function (input, opts = {}) {
    const raw = typeof input === "string" ? input : input.url;
    const url = new URL(raw, location.href);
    if (!url.pathname.startsWith("/api")) return nativeFetch(input, opts);
    const path = url.pathname.slice(4) || "/";
    const method = (opts.method || "GET").toUpperCase();
    const db = load();
    let match;

    if (path === "/backup/mobile" && method === "GET") {
      if (hasDemoSeed(db)) return json({detail:"请先从 Mac 导入你的移动数据包，避免把演示客户混入真实资料"},409);
      return json(mobilePackage(db));
    }
    if (path === "/backup/mobile" && method === "POST") {
      const error=installMobilePackage(body(opts));if(error)return json({detail:error},400);
      const installed=load();return json({imported:true,counts:Object.fromEntries(Object.entries(mobilePackage(installed).counts).map(([key,value])=>[key,value]))});
    }
    if (path === "/backup/mobile/rollback" && method === "POST") {
      const previous=localStorage.getItem(DB_KEY+"_before_mobile_import");if(!previous)return json({detail:"没有可撤销的导入"},404);
      try{save(JSON.parse(previous));localStorage.removeItem(DB_KEY+"_before_mobile_import");return json({restored:true})}catch(_){return json({detail:"导入前副本无法读取"},400)}
    }
    if (path === "/login" && method === "POST") return json({ access_token: "demo-token", token_type: "bearer" });
    if (path === "/me") return json({ username: "demo", role: "模板演示" });
    if (path === "/health") return json({ ok: true, mode: "demo" });
    if (path === "/phone-detect") return json(detectPhoneCountry(url.searchParams.get("phone")));
    if (path === "/dashboard") {
      const rows = active(db); return json(mobileDashboard(db,rows));
    }
    if (path === "/customers" && method === "GET") {
      let rows = active(db); const status = url.searchParams.get("status"); if (status) rows = rows.filter(c => c.status === status);
      rows.forEach(c=>updateFollowupCount(db,c));return json(rows);
    }
    if (path === "/customers" && method === "POST") {
      const data = body(opts), id = Math.max(0, ...db.customers.map(c => c.id)) + 1,virtual=data.original_phone==="虚拟号码";
      const phone=virtual?`VIRTUAL-DEMO-${Date.now()}-${id}`:normalizePhone(data.phone_e164||data.original_phone,data.country);
      if(!phone)return json({detail:"无法识别电话号码，请填写含国家区号的号码"},400);
      const owner=virtual?null:phoneOwner(db,phone);if(owner)return json({detail:`号码已存在于${owner.deleted_at?"回收站":"客户列表"}，客户编号：${owner.customer_code}`},409);
      const extras=[],seen=new Set([phone]);for(const raw of data.additional_phones||[]){const value=String(raw||"").trim();if(!value)continue;const number=normalizePhone(value,data.country);if(!number)return json({detail:`无法识别附加电话号码：${value}`},400);if(seen.has(number))return json({detail:"客户的电话号码重复，请检查主号码和附加号码"},409);const duplicate=phoneOwner(db,number);if(duplicate)return json({detail:`附加号码已由客户 ${duplicate.customer_code} 使用`},409);seen.add(number);extras.push({id:`p${Date.now().toString(36)}${extras.length}`,original_phone:value,phone_e164:number})}
      const c = { id, customer_code: `CA${String(id).padStart(5,"0")}`, name: "",social_followers:"",additional_phones:extras,removed_phones:[], phone_e164: phone,original_phone:virtual?"虚拟号码":data.original_phone,is_virtual_phone: virtual, social_interaction_count: 0, country: "待核实", country_code:"",city: "", source: "手动录入", source_id: "",source_url:"",source_2:"",source_id_2:"",source_3:"",source_id_3:"", language: "", customer_type: "待分类", status: "待开发", followup_stage: 0, followup_notes: "", priority_contact_count: 0,followup_record_count:0, notes: "", created_at: now(), deleted_at: null, ...data, phone_e164: phone,original_phone:virtual?"虚拟号码":data.original_phone,additional_phones:extras,removed_phones:[],is_virtual_phone: virtual };
      db.customers.push(c); save(db); return json(c, 201);
    }
    if ((match = path.match(/^\/customers\/(\d+)$/))) {
      const id = Number(match[1]), c = db.customers.find(x => x.id === id); if (!c) return json({ detail: "客户不存在" }, 404);
      if (method === "PATCH") {
        const before=c.status,changes=body(opts),country=changes.country||c.country||"";
        if(changes.original_phone&&virtualPhone(c)&&changes.original_phone!=="虚拟号码") {const number=normalizePhone(changes.original_phone,country);if(!number)return json({detail:"无法识别电话号码"},400);if((c.additional_phones||[]).some(p=>p.phone_e164===number)||(c.removed_phones||[]).some(p=>p.phone_e164===number))return json({detail:"该电话号码已登记在此客户"},409);const owner=phoneOwner(db,number,c.id);if(owner)return json({detail:`号码已被客户 ${owner.customer_code} 使用`},409);c.phone_e164=number;c.original_phone=changes.original_phone;c.country_code=detectPhoneCountry(number).country_code;c.is_virtual_phone=false}
        if(Array.isArray(changes.additional_phones)) {const priorActive=c.additional_phones||[],priorRemoved=c.removed_phones||[],activeMap=new Map(priorActive.map(p=>[p.phone_e164,p])),removedMap=new Map(priorRemoved.map(p=>[p.phone_e164,p])),next=[],kept=new Set([c.phone_e164]);for(const raw of changes.additional_phones){const value=String(raw||"").trim();if(!value)continue;const number=normalizePhone(value,country);if(!number)return json({detail:`无法识别附加电话号码：${value}`},400);if(kept.has(number))return json({detail:"客户的主号码和附加号码不能重复"},409);const owner=phoneOwner(db,number,c.id);if(owner)return json({detail:`附加号码已被客户 ${owner.customer_code} 使用（回收站客户也参与查重）`},409);const prior=activeMap.get(number)||removedMap.get(number)||{};kept.add(number);next.push({id:prior.id||`p${Date.now().toString(36)}${next.length}`,original_phone:value,phone_e164:number})}const removed=priorRemoved.filter(p=>!kept.has(p.phone_e164));for(const item of priorActive)if(item.phone_e164&&!kept.has(item.phone_e164))removed.push({...item,deleted_at:now()});c.additional_phones=next;c.removed_phones=removed}
        delete changes.phone_e164;delete changes.additional_phones;delete changes.removed_phones;if(!virtualPhone(c))delete changes.original_phone;
        Object.assign(c,changes);if(["已联系","已回复","意向客户","重点客户","老客户"].includes(c.status)&&c.status!==before)c.last_contacted=beijingDay(new Date());if(before==="待开发"&&c.status==="已联系"){db.activity_events||=[];db.activity_events.push({id:nextId(db.activity_events),customer_id:c.id,user_id:null,event_type:"status_contact",created_at:now()})}updateFollowupCount(db,c);save(db);return json(c);
      }
      if (method === "DELETE") { if (c.deleted_at) { db.customers = db.customers.filter(x => x.id !== id); db.demands=(db.demands||[]).filter(x=>x.customer_id!==id); db.quotes=(db.quotes||[]).filter(x=>x.customer_id!==id); delete db.interactions[id]; db.activity_events=(db.activity_events||[]).filter(x=>x.customer_id!==id); } else c.deleted_at = now(); save(db); return json({ ok: true }); }
    }
    if ((match = path.match(/^\/customers\/(\d+)\/restore$/))) { const c = db.customers.find(x => x.id === Number(match[1])); if (!c) return json({detail:"客户不存在"},404);for(const number of [virtualPhone(c)?null:c.phone_e164,...(c.additional_phones||[]).map(p=>p.phone_e164),...(c.removed_phones||[]).map(p=>p.phone_e164)].filter(Boolean)){const duplicate=phoneOwner(db,number,c.id);if(duplicate)return json({detail:`号码已被客户 ${duplicate.customer_code} 使用；回收站客户也参与查重`},409)} c.deleted_at = null; save(db); return json(c); }
    if (path === "/customers-trash") return json(db.customers.filter(c => c.deleted_at));
    if (path === "/customer-phones-trash") {const rows=[];for(const c of db.customers)for(const phone of c.removed_phones||[])rows.push({id:phone.id,customer_id:c.id,customer_code:c.customer_code,customer_name:c.name,phone:phone.original_phone||phone.phone_e164,deleted_at:phone.deleted_at||""});return json(rows.sort((a,b)=>String(b.deleted_at).localeCompare(String(a.deleted_at))))}
    if ((match=path.match(/^\/customer-phones\/(\d+)\/([^/]+)\/restore$/))&&method==="POST") {const c=db.customers.find(x=>x.id===Number(match[1])),phoneId=match[2];if(!c)return json({detail:"客户不存在"},404);const removed=c.removed_phones||[],item=removed.find(p=>String(p.id)===phoneId);if(!item)return json({detail:"回收站中没有该电话号码"},404);if(!virtualPhone(c)&&c.phone_e164===item.phone_e164||(c.additional_phones||[]).some(p=>p.phone_e164===item.phone_e164))return json({detail:"该客户已经有这个电话号码"},409);const owner=phoneOwner(db,item.phone_e164,c.id);if(owner)return json({detail:`号码已被客户 ${owner.customer_code} 使用，无法恢复`},409);c.additional_phones=[...(c.additional_phones||[]),{id:item.id,original_phone:item.original_phone,phone_e164:item.phone_e164}];c.removed_phones=removed.filter(p=>String(p.id)!==phoneId);save(db);return json({ok:true})}
    if ((match=path.match(/^\/customer-phones\/(\d+)\/([^/]+)$/))&&method==="DELETE") {const c=db.customers.find(x=>x.id===Number(match[1]));if(!c)return json({detail:"客户不存在"},404);const before=(c.removed_phones||[]).length;c.removed_phones=(c.removed_phones||[]).filter(p=>String(p.id)!==match[2]);if(before===c.removed_phones.length)return json({detail:"回收站中没有该电话号码"},404);save(db);return json({ok:true,permanent:true})}
    if ((match = path.match(/^\/customers\/(\d+)\/followup$/))) { const c=db.customers.find(x=>x.id===Number(match[1])),data=body(opts);if(c){c.followup_stage=data.visit_number;c.followup_notes=data.notes||"";const list=db.interactions[c.id]||[],labels={1:"一次回访",2:"二次回访",3:"三次回访",4:"多次回访"},id=nextId(interactionRows(db)),label=labels[data.visit_number]||"回访记录";list.push({id,customer_id:c.id,channel:"回访",content:`${label}：${data.notes?.trim()||"无备注"}`,result:label,next_action:"",created_at:now(),deleted_at:null});db.interactions[c.id]=list;c.last_contacted=beijingDay(new Date());updateFollowupCount(db,c);save(db)}return json(c||{}); }
    if ((match = path.match(/^\/customers\/(\d+)\/followups$/))&&method==="GET") {const rows=(db.interactions[match[1]]||[]).filter(x=>x.channel==="回访"&&!x.deleted_at).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||b.id-a.id).map(x=>{let content=x.content||"",label=(x.result||"")+"：";if(label!=="："&&content.startsWith(label))content=content.slice(label.length);if(x.result==="重点客户备忘"&&content.startsWith("第")){for(const marker of ["次联系：","条备忘："])if(content.includes(marker)){content=content.split(marker).slice(1).join(marker);break}}return {id:x.id,visit_label:x.result||"回访记录",content,created_at:x.created_at}});return json(rows)}
    if ((match = path.match(/^\/customers\/(\d+)\/social-interaction$/)) && method === "POST") { const c=db.customers.find(x=>x.id===Number(match[1])),delta=Number(body(opts).delta||0);if(c){c.social_interaction_count=Math.max(0,Number(c.social_interaction_count||0)+delta);db.activity_events||=[];if(delta>0){c.last_contacted=beijingDay(new Date());db.activity_events.push({id:nextId(db.activity_events),customer_id:c.id,user_id:null,event_type:"social_interaction",created_at:now()})}else{const today=beijingDay(new Date());for(let i=db.activity_events.length-1;i>=0;i--){const event=db.activity_events[i];if(event.customer_id===c.id&&event.event_type==="social_interaction"&&beijingDay(event.created_at)===today){db.activity_events.splice(i,1);break}}}save(db)}return json({id:Number(match[1]),social_interaction_count:c?.social_interaction_count||0}); }
    if ((match = path.match(/^\/customers\/(\d+)\/priority-contacts\/(\d+)$/)) && method === "DELETE") { const id=Number(match[1]),item=(db.interactions[id]||[]).find(x=>x.id===Number(match[2])&&x.channel==="回访");if(item)item.deleted_at=now();const c=db.customers.find(x=>x.id===id);if(c)updateFollowupCount(db,c);save(db);return json({priority_contact_count:c?.priority_contact_count||0}); }
    if (path === "/priority-contacts-trash") { const rows=[];interactionRows(db).filter(x=>x.deleted_at&&x.channel==="回访").forEach(x=>{const c=db.customers.find(y=>y.id===x.customer_id)||{};rows.push({...x,customer_name:c.name,customer_code:c.customer_code})});return json(rows); }
    if ((match = path.match(/^\/priority-contacts\/(\d+)$/))&&method==="DELETE") {const found=Object.entries(db.interactions||{}).flatMap(([customerId,items])=>items.map((item,index)=>({customerId,items,index,item}))).find(x=>x.item.id===Number(match[1])&&x.item.deleted_at&&x.item.channel==="回访");if(!found)return json({detail:"回访记录不存在"},404);found.items.splice(found.index,1);save(db);return json({ok:true,permanent:true})}
    if ((match = path.match(/^\/priority-contacts\/(\d+)\/restore$/))) { const item=interactionRows(db).find(x=>x.id===Number(match[1])&&x.deleted_at&&x.channel==="回访");if(item){item.deleted_at=null;const c=db.customers.find(x=>x.id===item.customer_id);if(c)updateFollowupCount(db,c)}save(db);return json(item||{}); }
    if (path === "/quotes" && method === "GET") return json(db.quotes);
    if ((match = path.match(/^\/customers\/(\d+)\/quotes$/)) && method === "POST") { const id = Number(match[1]), c = db.customers.find(x => x.id === id), data = body(opts), qid = Math.max(0,...db.quotes.map(q=>q.id))+1; const q = { id: qid, customer_id: id, customer_name: c?.name || "未命名", customer_phone: c?.phone_e164 || "", quote_no: `Q-DEMO-${String(qid).padStart(4,"0")}`, created_at: now(), total_usd: Number(data.quantity) * Number(data.unit_price_usd), ...data }; db.quotes.push(q); save(db); return json(q, 201); }
    if (path === "/import/excel") return json({ created: 0, duplicates: 0, invalid: 0 });
    if (path.startsWith("/export/")) { const csv = "Demo template export only\nNo real customer data is included."; return Promise.resolve(new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=crm-demo-backup.csv" } })); }
    return json({ detail: "演示模板暂不支持此操作" }, 404);
  };
})();
