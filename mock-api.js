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
    "998":"乌兹别克斯坦","996":"吉尔吉斯斯坦","992":"塔吉克斯坦","995":"格鲁吉亚","994":"阿塞拜疆","93":"阿富汗",
    "976":"蒙古","98":"伊朗","964":"伊拉克","90":"土耳其","965":"科威特","966":"沙特阿拉伯",
    "971":"阿联酋","62":"印度尼西亚","65":"新加坡","66":"泰国","63":"菲律宾","82":"韩国",
    "256":"乌干达","234":"尼日利亚","225":"科特迪瓦","229":"贝宁","55":"巴西","49":"德国",
    "33":"法国","48":"波兰","52":"墨西哥","44":"英国","39":"意大利","34":"西班牙",
    "27":"南非","20":"埃及","212":"摩洛哥","213":"阿尔及利亚","254":"肯尼亚","91":"印度",
    "92":"巴基斯坦","880":"孟加拉国","81":"日本","60":"马来西亚","84":"越南","61":"澳大利亚",
    "64":"新西兰","7":"俄罗斯","1":"美国","233":"加纳","353":"爱尔兰","255":"坦桑尼亚",
    "260":"赞比亚","263":"津巴布韦","250":"卢旺达","501":"伯利兹","592":"圭亚那","374":"亚美尼亚",
    "993":"土库曼斯坦","962":"约旦","963":"叙利亚","961":"黎巴嫩","216":"突尼斯","974":"卡塔尔",
    "973":"巴林","968":"阿曼","967":"也门","218":"利比亚","249":"苏丹","222":"毛里塔尼亚",
    "221":"塞内加尔","237":"喀麦隆","228":"多哥","224":"几内亚","223":"马里","226":"布基纳法索",
    "227":"尼日尔","243":"刚果（金）","242":"刚果（布）","241":"加蓬","261":"马达加斯加","509":"海地",
    "235":"乍得","253":"吉布提","51":"秘鲁","54":"阿根廷","591":"玻利维亚","56":"智利",
    "57":"哥伦比亚","506":"哥斯达黎加","53":"古巴","593":"厄瓜多尔","503":"萨尔瓦多","502":"危地马拉",
    "504":"洪都拉斯","505":"尼加拉瓜","507":"巴拿马","595":"巴拉圭","598":"乌拉圭","58":"委内瑞拉",
    "240":"赤道几内亚","351":"葡萄牙","244":"安哥拉","258":"莫桑比克","238":"佛得角","245":"几内亚比绍",
    "43":"奥地利","41":"瑞士","31":"荷兰","597":"苏里南","370":"立陶宛","30":"希腊",
    "40":"罗马尼亚","420":"捷克","36":"匈牙利","381":"塞尔维亚","359":"保加利亚","46":"瑞典",
    "47":"挪威","45":"丹麦","358":"芬兰","970":"巴勒斯坦"
  };
  const countryDialCodeByName = Object.fromEntries(Object.entries(phoneCountryByDialCode).map(([code,name])=>[name,"+"+code]));
  Object.assign(countryDialCodeByName,{"哈萨克斯坦":"+7","吉尔吉克斯坦":"+996","阿拉伯联合酋长国":"+971","沙特":"+966",
    "象牙海岸":"+225","多米尼加共和国":"+1","加拿大":"+1","波多黎各":"+1","牙买加":"+1","印尼":"+62","台湾地区":"+886","澳门特区":"+853"});
  // Total digit counts per calling code from the Mac CRM phone metadata (phonenumbers).
  const internationalLengths = {
    "1":[8,11],"7":[11,15],"20":[10,11,12],"27":[7,8,9,10,11,12],"30":[12,13,14],"31":[7,8,9,10,11,12,13],
    "32":[10,11],"33":[11],"34":[11],"36":[10,11],"39":[8,9,10,11,12,13,14],"40":[8,11],
    "41":[11,14],"43":[6,7,8,9,10,11,12,13,14,15],"44":[9,11,12],"45":[10],"46":[8,9,10,11,12,14],"47":[7,10],
    "48":[8,9,10,11,12],"49":[6,7,8,9,10,11,12,13,14,15],"51":[10,11],"52":[12],"53":[8,9,10,12],"54":[12,13],
    "55":[10,11,12,13],"56":[11,12,13],"57":[10,12,13],"58":[12],"60":[10,11,12],"61":[7,8,9,10,11,12,14],
    "62":[9,10,11,12,13,14,15],"63":[8,10,11,12,13,14,15],"64":[7,8,9,10,11,12],"65":[10,12,13],"66":[10,11,12,15],"81":[10,11,12,13,14,15],
    "82":[7,8,10,11,12,13,14,15],"84":[9,10,11,12],"86":[9,10,11,12,13,14],"90":[9,12,14,15],"91":[10,11,12,13,14,15],"92":[10,11,12,13,14],
    "93":[11],"94":[11],"95":[8,9,10,11,12],"98":[6,7,8,9,12],"211":[12],"212":[12],
    "213":[11,12],"216":[11],"218":[12],"220":[10],"221":[12],"222":[11],
    "223":[11],"224":[11,12],"225":[13],"226":[11],"227":[11],"228":[11],
    "229":[11,13],"230":[10,11,13],"231":[10,11,12],"232":[11],"233":[11,12],"234":[13,14,15],
    "235":[11],"236":[11],"237":[11,12],"238":[10],"239":[10],"240":[12],
    "241":[10,11],"242":[12],"243":[10,11,12,13],"244":[12],"245":[10,12],"246":[10],
    "247":[8,9],"248":[10],"249":[12],"250":[11,12],"251":[12],"252":[9,10,11,12],
    "253":[11],"254":[10,11,12,13],"255":[12],"256":[12],"257":[11],"258":[11,12],
    "260":[12],"261":[12],"262":[12],"263":[8,9,10,11,12,13],"264":[11,12],"265":[10,12],
    "266":[11],"267":[10,11,13],"268":[11,12],"269":[10],"290":[7,8],"291":[10],
    "297":[10],"298":[9],"299":[9],"350":[11],"351":[12],"352":[7,8,9,10,11,12,13,14],
    "353":[10,11,12,13],"354":[10,12],"355":[9,10,11,12],"356":[11],"357":[11],"358":[8,9,10,11,12,13,14,15],
    "359":[9,10,11,12,15],"370":[11],"371":[11],"372":[10,11,13],"373":[11],"374":[11],
    "375":[9,10,11,12,13,14],"376":[9,11,12],"377":[11,12],"378":[11,13],"380":[12,13],"381":[9,10,11,12,13,14,15],
    "382":[11,12],"383":[11,12,13,14,15],"385":[10,11,12],"386":[8,9,10,11],"387":[11,12],"389":[11],
    "420":[12,13,14,15],"421":[9,10,12],"423":[10,12],"500":[8],"501":[10,14],"502":[11,14],
    "503":[10,11,14],"504":[11,14],"505":[11],"506":[11,13],"507":[10,11,13,14],"508":[9,12],
    "509":[11],"590":[12],"591":[11,12],"592":[10],"593":[11,12,13,14],"594":[12],
    "595":[9,10,11,12,13,14],"596":[12],"597":[9,10],"598":[9,10,11,12,13,14,15],"599":[10,11],"670":[10,11],
    "672":[9],"673":[10],"674":[10],"675":[10,11],"676":[8,10],"677":[8,10],
    "678":[8,10],"679":[10,14],"680":[10],"681":[9,12],"682":[8],"683":[7,10],
    "685":[8,9,10,13],"686":[8,11],"687":[9],"688":[8,9,10],"689":[9,11,12],"690":[7,8,9,10],
    "691":[10],"692":[10],"800":[11],"808":[11],"850":[11,13],"852":[8,9,10,11,12,14],
    "853":[10,11],"855":[11,12,13],"856":[11,12,13],"870":[12,15],"878":[15],"880":[9,10,11,12,13],
    "881":[12,13],"882":[10,11,12,13,14,15],"883":[11,12,13,14,15],"886":[10,11,12,13,14],"888":[14],"960":[10,13],
    "961":[10,11],"962":[11,12],"963":[11,12],"964":[11,12,13],"965":[10,11],"966":[12,13],
    "967":[10,11,12],"968":[10,11,12],"970":[11,12,13],"971":[8,9,10,11,12,13,14,15],"972":[10,11,12,13,14,15],"973":[11],
    "974":[10,11,12,14],"975":[10,11],"976":[11,12,13],"977":[11,13,14],"979":[12],"992":[12],
    "993":[11],"994":[12],"995":[12],"996":[12,13],"998":[12]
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
        const selected=["787","939"].includes(area)?"波多黎各":["658","876"].includes(area)?"牙买加":area.startsWith("809")||area.startsWith("829")||area.startsWith("849")?"多米尼加共和国":canadianAreaCodes.has(area)?"加拿大":"美国";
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
  const statuses = ["待开发","已联系","二次回访","三次回访","开发停止","重点客户","同行","暂时搁置","无效客户"];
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
        source_id: `DEMO-${10001 + i}`, source_url: "", source_2:i%6===0?"Instagram":"",source_id_2:i%6===0?`demo_profile_${i+1}`:"",source_3:"",source_id_3:"",language:"",
        customer_type:"海外客户", status, list_position:0, followup_notes:"",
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
    customers.filter((c,i)=>i%5&&i%2===0).forEach(c=>{
      interactions[c.id]=[{id:c.id,customer_id:c.id,channel:"回访",content:"客户正在比较车型与价格。",result:"",created_at:c.created_at,deleted_at:null}];
      c.followup_record_count=1;c.priority_contact_count=1;
    });
    return { customers, quotes, interactions, deletedCustomers: [], deletedInteractions: [], demands: [], activity_events: [], demo_seed: true };
  }
  function canonicalStatus(status){
    return status==="意向客户"?"开发停止":status==="无效"?"无效客户":status||"待开发";
  }
  function setLocale(c,legacy=false){
    const detected=virtualPhone(c)?{}:detectPhoneCountry(c.phone_e164);
    if(!c.country?.trim()||c.country==="待核实")c.country=detected.country||"待核实";
    c.country_code=countryDialCodeByName[c.country]||detected.country_code||c.country_code||"";
    const language=typeof languageForCountry==="function"?languageForCountry(c.country):"";
    if(!language)return;
    if(!c.language?.trim() || (legacy && c.language==="英语" && !/英语|英文|English/i.test(c.notes||""))){
      c.language=language;
    }
  }
  function upgrade(db){
    db.quotes||=[];db.demands||=[];db.activity_events||=[];db.interactions||={};
    if(db.pagesVersion===17)return false;
    for(const c of db.customers){
      c.additional_phones||=[];c.removed_phones||=[];
      for(const key of ["social_followers","source_2","source_id_2","source_3","source_id_3"])c[key]??="";
      c.status=canonicalStatus(c.status);
      setLocale(c,c.list_position==null);
      c.list_position??=0;
      delete c.followup_stage;
    }
    repairExtraPhones(db.customers);
    for(const row of interactionRows(db)){
      if(row.channel==="重点客户联系"||!row.channel){row.channel="回访";row.result="重点客户备忘"}
      if(row.channel!=="回访")continue;
      if(["一次回访","二次回访","三次回访","多次回访","回访记录"].includes(row.result)){
        const prefix=row.result+"：";
        if(row.content?.startsWith(prefix))row.content=row.content.slice(prefix.length);
        row.result="";
      }else if(["重点客户备忘","已联系"].includes(row.result)){
        row.content=(row.content||"").replace(/^重点客户备忘：/,"").replace(/^第\s*\d+\s*(次联系|条备忘)：/,"");
      }
    }
    db.pagesVersion=17;
    return true;
  }
  function load(){
    const stored=localStorage.getItem(DB_KEY);
    const db=stored?JSON.parse(stored):seed();
    if(!Array.isArray(db?.customers))throw Error("无法读取浏览器客户资料，请先保留原数据");
    if(upgrade(db))save(db);
    return db;
  }

  function save(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
  function body(opts) { try { return JSON.parse(opts.body || "{}"); } catch (_) { return {}; } }
  function active(db) { return db.customers.filter(c => !c.deleted_at); }
  function nextId(rows) { return Math.max(0,...(rows||[]).map(x=>Number(x.id)||0))+1; }
  function beijingDay(value){
    if(!value)return "";
    const time=new Date(value).getTime();
    return Number.isFinite(time)?new Date(time+8*3600000).toISOString().slice(0,10):"";
  }
  function virtualPhone(c) { return Boolean(c?.is_virtual_phone)||String(c?.phone_e164||"").startsWith("VIRTUAL-")||c?.original_phone==="虚拟号码"; }
  // An additional phone is an independent international number. Only the
  // primary field may use an explicitly selected country as a local fallback.
  function normalizePhone(raw,country="") {
    const value=String(raw||"").replace(/[\s().-]/g,"").replace(/^\++/,"+");
    if(!/^\+?\d+$/.test(value))return "";
    const explicit=/^\+|^00/.test(value);
    let digits=value.replace(/^\+?00|^\+/,"");
    if(!explicit && /^07\d{10}$/.test(digits))digits=digits.slice(1);
    const code=countryDialCodeByName[country]?.slice(1);
    if(!explicit && code && !digits.startsWith(code) && !possibleInternational(digits)){
      digits=code+digits.replace(/^0+/,"");
    }
    if(!/^[1-9]\d{6,14}$/.test(digits))return "";
    if(digits.startsWith("7") && digits.length!==11)return "";
    if(!explicit && !possibleInternational(digits))return "";
    return "+"+digits;
  }
  function possibleInternational(digits){
    for(let size=1;size<=3;size++){
      const lengths=internationalLengths[digits.slice(0,size)];
      if(lengths)return lengths.includes(digits.length);
    }
    return false;
  }
  function repairExtraPhones(customers){
    const used=new Set(), candidates=[];
    for(const c of customers){
      used.add(c.phone_e164);
      const code=countryDialCodeByName[c.country];
      for(const phone of [...c.additional_phones,...c.removed_phones]){
        used.add(phone.phone_e164);
        const raw=String(phone.original_phone||"").replace(/[\s().-]/g,"");
        // Repair only a proven old concatenation, never strip a legitimate +77.
        if(code!=="+7" || !/^(7\d{10}|861\d{10}|519\d{8})$/.test(raw))continue;
        if(phone.phone_e164===code+raw)candidates.push([phone,"+"+raw]);
      }
    }
    for(const [phone,correct] of candidates){
      if(!used.has(correct)){
        phone.phone_e164=correct;
        used.add(correct);
      }
    }
  }
  function setAdditionalPhones(db,c,values){
    const active=c.additional_phones, removed=c.removed_phones;
    const byNumber=new Map([...removed,...active].map(p=>[p.phone_e164,p]));
    const kept=new Set([c.phone_e164]), next=[];
    for(const raw of values){
      const value=String(raw||"").trim();
      if(!value)continue;
      // Re-saving an untouched legacy local number must keep its original mapping.
      const existing=active.find(p=>p.original_phone===value);
      const number=existing?.phone_e164||normalizePhone(value);
      if(!number)return json({detail:"附加电话请独立填写含国家区号的完整号码，并检查号码长度"},400);
      if(kept.has(number))return json({detail:"客户的主号码和附加号码不能重复"},409);
      const owner=phoneOwner(db,number,c.id);
      if(owner)return json({detail:'附加号码已被客户 '+owner.customer_code+' 使用（含回收站）'},409);
      const prior=byNumber.get(number);
      kept.add(number);
      next.push({id:prior?.id||"p"+Date.now().toString(36)+"-"+next.length,original_phone:value,phone_e164:number});
    }
    c.removed_phones=removed.filter(p=>!kept.has(p.phone_e164));
    for(const item of active)if(!kept.has(item.phone_e164))c.removed_phones.push({...item,deleted_at:now()});
    c.additional_phones=next;
    return null;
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
  const contactSteps=["待开发","已联系","二次回访","三次回访","开发停止"];
  const repeatEvent=/^followup_(?:1_[234]|2_[34]|3_4)$/;
  const newest=(a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id;
  function addEvent(db,id,event_type){
    db.activity_events.push({id:nextId(db.activity_events),customer_id:id,user_id:null,event_type,created_at:now()});
  }
  function removeLatest(db,id,type){
    const latest=db.activity_events.filter(e=>e.customer_id===id&&e.event_type===type).sort(newest)[0];
    if(latest)db.activity_events.splice(db.activity_events.indexOf(latest),1);
  }
  function recordContactChange(db,id,before,after){
    const start=contactSteps.indexOf(before),end=contactSteps.indexOf(after);
    if(start<0||end<0||start===end)return;
    if(end>start){
      if(start>0)addEvent(db,id,"followup_"+start+"_"+end);
      else if(end===1)addEvent(db,id,"status_contact");
      return;
    }
    // Undo this customer's actual advances, retaining the date of a shortened jump.
    const advances=db.activity_events.filter(e=>e.customer_id===id && repeatEvent.test(e.event_type)).sort(newest);
    let cursor=start;
    for(const event of advances){
      const [,source,target]=event.event_type.split("_").map(Number);
      if(end<target && target<=cursor){
        if(source>=end)db.activity_events.splice(db.activity_events.indexOf(event),1);
        else event.event_type="followup_"+source+"_"+end;
        cursor=source;
        if(cursor<=Math.max(end,1))break;
      }
    }
    if(end===0)removeLatest(db,id,"status_contact");
  }
  function mobileDashboard(db,rows){
    const today=beijingDay(new Date()), daily=new Map();
    let first=today;
    function bucket(stamp){
      const date=beijingDay(stamp);
      if(!date||date>today)return;
      if(date<first)first=date;
      if(!daily.has(date))daily.set(date,{date,new_customers:0,contacts:new Set(),repeat_contacts:0,social_interactions:0});
      return daily.get(date);
    }
    for(const c of db.customers){
      const day=bucket(c.created_at);
      if(day)day.new_customers++;
    }
    for(const event of db.activity_events){
      const day=bucket(event.created_at);
      if(!day)continue;
      if(event.event_type==="social_interaction")day.social_interactions++;
      else if(event.event_type==="status_contact")day.contacts.add(event.customer_id);
      else if(repeatEvent.test(event.event_type))day.repeat_contacts++;
    }
    const history=[];
    for(let d=new Date(today+"T12:00:00Z");d.toISOString().slice(0,10)>=first;d.setUTCDate(d.getUTCDate()-1)){
      const {contacts,...day}=bucket(d);
      history.push({...day,first_contact_customers:contacts.size});
    }
    const head=history[0];
    const statusCounts=new Map(statuses.map(key=>[key,0])),countries=new Map();
    for(const c of rows){
      statusCounts.set(c.status,(statusCounts.get(c.status)||0)+1);
      countries.set(c.country,(countries.get(c.country)||0)+1);
    }
    return {total_customers:rows.length,today_new_customers:head.new_customers,today_first_contacts:head.first_contact_customers,
      today_repeat_contacts:head.repeat_contacts,today_social_interactions:head.social_interactions,daily_activity:history,
      by_status:Array.from(statusCounts,([name,value])=>({name,value})),
      by_country:Array.from(countries,([name,value])=>({name,value,country_code:countryDialCodeByName[name]||""}))
        .sort((a,b)=>b.value-a.value||String(a.name).localeCompare(String(b.name),"zh-CN"))};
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
    const installed={customers:normalizedCustomers,demands:data.demands,quotes,interactions,activity_events:data.activity_events,demo_seed:false};
    upgrade(installed);
    save(installed);
    return "";
  }

  window.fetch = async function (input, opts = {}) {
    const raw = typeof input === "string" ? input : input.url;
    const url = new URL(raw, location.href);
    if (!url.pathname.startsWith("/api")) return nativeFetch(input, opts);
    const path = url.pathname.slice(4) || "/";
    const method = (opts.method || "GET").toUpperCase();
    if (path === "/login" && method === "POST") return json({ access_token: "demo-token", token_type: "bearer" });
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
    if (path === "/me") return json({ username: "demo", role: "模板演示", customer_statuses: statuses });
    if (path === "/health") return json({ ok: true, mode: "demo" });
    if (path === "/phone-detect") return json(detectPhoneCountry(url.searchParams.get("phone")));
    if (path === "/dashboard") {
      const rows = active(db); return json(mobileDashboard(db,rows));
    }
    if (path === "/customers" && method === "GET") {
      let rows = active(db); const status = url.searchParams.get("status"); if (status) rows = rows.filter(c => c.status === status);
      if(["重点客户","同行"].includes(status))rows.sort((a,b)=>a.list_position-b.list_position||a.id-b.id);
      else rows.sort((a,b)=>a.id-b.id);
      rows.forEach(c=>updateFollowupCount(db,c));return json(rows);
    }
    if (path === "/customers" && method === "POST") {
      const data = body(opts), id = Math.max(0, ...db.customers.map(c => c.id)) + 1,virtual=data.original_phone==="虚拟号码";
      const phone=virtual?`VIRTUAL-DEMO-${Date.now()}-${id}`:normalizePhone(data.phone_e164||data.original_phone,data.country);
      if(!phone)return json({detail:"无法识别电话号码，请填写含国家区号的号码"},400);
      const owner=virtual?null:phoneOwner(db,phone);if(owner)return json({detail:`号码已存在于${owner.deleted_at?"回收站":"客户列表"}，客户编号：${owner.customer_code}`},409);
      const c={name:"",social_followers:"",social_interaction_count:0,city:"",source:"手动录入",source_id:"",source_url:"",
        source_2:"",source_id_2:"",source_3:"",source_id_3:"",language:"",customer_type:"待分类",notes:"",...data,
        id,customer_code:"CA"+String(id).padStart(5,"0"),status:canonicalStatus(data.status),list_position:0,
        created_at:now(),deleted_at:null,followup_notes:"",priority_contact_count:0,followup_record_count:0,
        original_phone:virtual?"虚拟号码":data.original_phone,phone_e164:phone,additional_phones:[],removed_phones:[],is_virtual_phone:virtual};
      const error=setAdditionalPhones(db,c,data.additional_phones||[]);
      if(error)return error;
      setLocale(c);
      db.customers.push(c); save(db); return json(c, 201);
    }
    if ((match = path.match(/^\/customers\/(\d+)$/))) {
      const id = Number(match[1]), c = db.customers.find(x => x.id === id); if (!c) return json({ detail: "客户不存在" }, 404);
      if (method === "PATCH") {
        const before=c.status,changes=body(opts),country=changes.country||c.country||"";
        if(changes.original_phone&&virtualPhone(c)&&changes.original_phone!=="虚拟号码") {const number=normalizePhone(changes.original_phone,country);if(!number)return json({detail:"无法识别电话号码"},400);if((c.additional_phones||[]).some(p=>p.phone_e164===number)||(c.removed_phones||[]).some(p=>p.phone_e164===number))return json({detail:"该电话号码已登记在此客户"},409);const owner=phoneOwner(db,number,c.id);if(owner)return json({detail:`号码已被客户 ${owner.customer_code} 使用`},409);c.phone_e164=number;c.original_phone=changes.original_phone;c.country_code=detectPhoneCountry(number).country_code;c.is_virtual_phone=false}
        if(Array.isArray(changes.additional_phones)){
          const error=setAdditionalPhones(db,c,changes.additional_phones);
          if(error)return error;
        }
        for(const key of ["name","social_followers","country","city","source","source_id","source_url","source_2","source_id_2",
                          "source_3","source_id_3","language","customer_type","notes","next_followup","status"]){
          if(key in changes)c[key]=changes[key];
        }
        c.status=canonicalStatus(c.status);
        if(before!==c.status){
          c.list_position=0;
          recordContactChange(db,c.id,before,c.status);
          if(contactSteps.indexOf(c.status)>contactSteps.indexOf(before)&&c.status!=="待开发")c.last_contacted=beijingDay(new Date());
        }
        setLocale(c);
        updateFollowupCount(db,c);
        save(db);
        return json(c);
      }
      if (method === "DELETE") { if (c.deleted_at) { db.customers = db.customers.filter(x => x.id !== id); db.demands=(db.demands||[]).filter(x=>x.customer_id!==id); db.quotes=(db.quotes||[]).filter(x=>x.customer_id!==id); delete db.interactions[id]; db.activity_events=(db.activity_events||[]).filter(x=>x.customer_id!==id); } else c.deleted_at = now(); save(db); return json({ ok: true }); }
    }
    if ((match = path.match(/^\/customers\/(\d+)\/restore$/))) { const c = db.customers.find(x => x.id === Number(match[1])); if (!c) return json({detail:"客户不存在"},404);for(const number of [virtualPhone(c)?null:c.phone_e164,...(c.additional_phones||[]).map(p=>p.phone_e164),...(c.removed_phones||[]).map(p=>p.phone_e164)].filter(Boolean)){const duplicate=phoneOwner(db,number,c.id);if(duplicate)return json({detail:`号码已被客户 ${duplicate.customer_code} 使用；回收站客户也参与查重`},409)} c.deleted_at = null; save(db); return json(c); }
    if (path === "/customers-trash") return json(db.customers.filter(c => c.deleted_at));
    if (path === "/customer-phones-trash") {const rows=[];for(const c of db.customers)for(const phone of c.removed_phones||[])rows.push({id:phone.id,customer_id:c.id,customer_code:c.customer_code,customer_name:c.name,phone:phone.original_phone||phone.phone_e164,deleted_at:phone.deleted_at||""});return json(rows.sort((a,b)=>String(b.deleted_at).localeCompare(String(a.deleted_at))))}
    if ((match=path.match(/^\/customer-phones\/(\d+)\/([^/]+)\/restore$/))&&method==="POST") {const c=db.customers.find(x=>x.id===Number(match[1])),phoneId=match[2];if(!c)return json({detail:"客户不存在"},404);const removed=c.removed_phones||[],item=removed.find(p=>String(p.id)===phoneId);if(!item)return json({detail:"回收站中没有该电话号码"},404);if(!virtualPhone(c)&&c.phone_e164===item.phone_e164||(c.additional_phones||[]).some(p=>p.phone_e164===item.phone_e164))return json({detail:"该客户已经有这个电话号码"},409);const owner=phoneOwner(db,item.phone_e164,c.id);if(owner)return json({detail:`号码已被客户 ${owner.customer_code} 使用，无法恢复`},409);c.additional_phones=[...(c.additional_phones||[]),{id:item.id,original_phone:item.original_phone,phone_e164:item.phone_e164}];c.removed_phones=removed.filter(p=>String(p.id)!==phoneId);save(db);return json({ok:true})}
    if ((match=path.match(/^\/customer-phones\/(\d+)\/([^/]+)$/))&&method==="DELETE") {const c=db.customers.find(x=>x.id===Number(match[1]));if(!c)return json({detail:"客户不存在"},404);const before=(c.removed_phones||[]).length;c.removed_phones=(c.removed_phones||[]).filter(p=>String(p.id)!==match[2]);if(before===c.removed_phones.length)return json({detail:"回收站中没有该电话号码"},404);save(db);return json({ok:true,permanent:true})}
    if ((match=path.match(/^\/customers\/(\d+)\/list-position$/)) && method==="POST"){
      const {status,direction}=body(opts);
      const rows=active(db).filter(c=>c.status===status);
      const c=rows.find(x=>x.id===Number(match[1]));
      if(!c || !["重点客户","同行"].includes(status) || !["top","bottom"].includes(direction)){
        return json({detail:"请刷新客户列表后重试"},400);
      }
      const ranks=rows.map(x=>Number(x.list_position)||0);
      c.list_position=direction==="top"?Math.min(0,...ranks)-1:Math.max(0,...ranks)+1;
      save(db);
      return json({id:c.id,list_position:c.list_position});
    }
    if ((match=path.match(/^\/customers\/(\d+)\/followup$/)) && method==="POST"){
      const c=active(db).find(x=>x.id===Number(match[1]));
      if(!c)return json({detail:"客户不存在"},404);
      c.followup_notes=String(body(opts).notes||"").trim();
      const list=db.interactions[c.id]||=[];
      list.push({id:nextId(interactionRows(db)),customer_id:c.id,channel:"回访",content:c.followup_notes||"无备注",
        result:"",next_action:"",created_at:now(),deleted_at:null});
      updateFollowupCount(db,c);
      save(db);
      return json(c);
    }
    if ((match=path.match(/^\/customers\/(\d+)\/followups$/)) && method==="GET"){
      return json((db.interactions[match[1]]||[]).filter(x=>x.channel==="回访"&&!x.deleted_at).sort(newest));
    }
    if ((match=path.match(/^\/customers\/(\d+)\/social-interaction$/)) && method==="POST"){
      const c=active(db).find(x=>x.id===Number(match[1]));
      const delta=Number(body(opts).delta);
      if(!c)return json({detail:"客户不存在"},404);
      if(![-1,1].includes(delta))return json({detail:"互动次数只能增加或减少 1"},400);
      const count=Number(c.social_interaction_count)||0,changed=delta===1||count>0;
      if(changed){
        c.social_interaction_count=count+delta;
        if(delta===1)addEvent(db,c.id,"social_interaction");
        else removeLatest(db,c.id,"social_interaction");
        save(db);
      }
      return json({id:c.id,social_interaction_count:c.social_interaction_count||0,changed});
    }

    if ((match = path.match(/^\/customers\/(\d+)\/priority-contacts\/(\d+)$/)) && method === "DELETE") { const id=Number(match[1]),item=(db.interactions[id]||[]).find(x=>x.id===Number(match[2])&&x.channel==="回访");if(item)item.deleted_at=now();const c=db.customers.find(x=>x.id===id);if(c)updateFollowupCount(db,c);save(db);return json({priority_contact_count:c?.priority_contact_count||0}); }
    if (path === "/priority-contacts-trash") { const rows=[];interactionRows(db).filter(x=>x.deleted_at&&x.channel==="回访").forEach(x=>{const c=db.customers.find(y=>y.id===x.customer_id)||{};rows.push({...x,customer_name:c.name,customer_code:c.customer_code})});return json(rows); }
    if ((match = path.match(/^\/priority-contacts\/(\d+)$/))&&method==="DELETE") {const found=Object.entries(db.interactions||{}).flatMap(([customerId,items])=>items.map((item,index)=>({customerId,items,index,item}))).find(x=>x.item.id===Number(match[1])&&x.item.deleted_at&&x.item.channel==="回访");if(!found)return json({detail:"回访记录不存在"},404);found.items.splice(found.index,1);save(db);return json({ok:true,permanent:true})}
    if ((match = path.match(/^\/priority-contacts\/(\d+)\/restore$/))) { const item=interactionRows(db).find(x=>x.id===Number(match[1])&&x.deleted_at&&x.channel==="回访");if(item){item.deleted_at=null;const c=db.customers.find(x=>x.id===item.customer_id);if(c)updateFollowupCount(db,c)}save(db);return json(item||{}); }
    if (path === "/quotes" && method === "GET") return json(db.quotes);
    if ((match = path.match(/^\/customers\/(\d+)\/quotes$/)) && method === "POST") { const id = Number(match[1]), c = db.customers.find(x => x.id === id), data = body(opts), qid = Math.max(0,...db.quotes.map(q=>q.id))+1; const q = { id: qid, customer_id: id, customer_name: c?.name || "未命名", customer_phone: c?.phone_e164 || "", quote_no: `Q-DEMO-${String(qid).padStart(4,"0")}`, created_at: now(), total_usd: Number(data.quantity) * Number(data.unit_price_usd), ...data }; db.quotes.push(q); save(db); return json(q, 201); }

    return json({ detail: "演示模板暂不支持此操作" }, 404);
  };
})();
