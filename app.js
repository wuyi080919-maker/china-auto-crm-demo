let token=localStorage.getItem("crm_token"), page="dashboard", customers=[], quotes=[];
let CUSTOMER_STATUSES=[];
const countryLanguages = new Map();
let CUSTOMER_LANGUAGES = [];
async function loadCustomerLanguages(){
    const response = await fetch("./customer-languages.json?v=20261217-1");
    if (!response.ok) throw Error("国家语言表暂不可用");
    const groups = await response.json();
    CUSTOMER_LANGUAGES = Object.keys(groups);
    for(const [language, names] of Object.entries(groups)){
        for(const name of names) countryLanguages.set(name.toLowerCase(), language);
    }
}
const TRADE_TERMS=["EXW","FCA","FAS","FOB","CFR","CIF","CPT","CIP","DAP","DPU","DDP"];
const $=id=>document.getElementById(id);
function customerManagementCode(code){return String(code||"").replace(/^CA0(\d{5})$/,"CA$1")}
async function api(path,opts={}){let h=opts.headers||{};if(token)h.Authorization="Bearer "+token;if(opts.body instanceof FormData){}else if(opts.body){h["Content-Type"]="application/json";opts.body=JSON.stringify(opts.body)}let r=await fetch("/api"+path,{...opts,headers:h});let d=await r.json().catch(()=>({detail:"服务器响应异常"}));if(!r.ok){let detail=d.detail;if(Array.isArray(detail))detail=detail.map(x=>x.msg||JSON.stringify(x)).join("；");else if(detail&&typeof detail==="object")detail=detail.message||JSON.stringify(detail);throw Error(String(detail||"请求失败"))}return d}
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2800)}
async function login(){try{let username=$("username").value.trim(),d=await api("/login",{method:"POST",body:{username,password:$("password").value}});$("password").value="";localStorage.setItem("crm_username",username);token=d.access_token;localStorage.setItem("crm_token",token);start()}catch(e){toast(e.message)}}
function logout(){localStorage.removeItem("crm_token");token=null;$("password").value="";$("app").classList.add("hidden");$("login").classList.remove("hidden")}
function settingsPage(){
    $("content").innerHTML=`<div class="settings-grid">
        <section class="panel">
            <h3>移动数据包</h3>
            <p class="settings-note">与 Mac 交换资料。导入会替换当前浏览器中的数据。</p>
            <div class="settings-actions">
                <button aria-label="导入移动数据包" type="button" class="outline" onclick="$('mobile-data-file').click()">导入</button>
                <button aria-label="导出移动数据包" type="button" onclick="exportMobileDataPackage()">导出</button>
            </div>
            <input id="mobile-data-file" type="file" hidden onchange="importMobileDataPackage(this)">
        </section>
        <section class="panel">
            <h3>恢复数据</h3>
            <p class="settings-note">资料仅保存在当前浏览器。撤销会覆盖上次导入后的修改。</p>
            <div class="settings-actions">
                <button type="button" class="outline" onclick="rollbackMobileImport()">撤销上次导入</button>
            </div>
        </section>
    </div>
    <section class="settings-trash" aria-labelledby="trash-title">
        <h2 id="trash-title">回收站</h2>
        <div id="trash-contents" aria-live="polite"><p class="muted">正在加载回收站…</p></div>
    </section>
    <section class="settings-quotes" aria-labelledby="quotes-title">
        <h2 id="quotes-title">报价管理</h2>
        <div id="quote-contents"><p class="muted">正在加载报价…</p></div>
    </section>`;
    return Promise.all([refreshTrash(),quotePage()]);
}
async function exportMobileDataPackage(){try{let pack=await api("/backup/mobile"),blob=new Blob([JSON.stringify(pack)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a"),stamp=new Date().toISOString().replace(/[:.]/g,"-");a.href=url;a.download=`China-Auto-CRM-Mobile-${stamp}.crmdata`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`移动数据包已导出：${pack.counts.customers} 位客户`)}catch(e){toast(e.message)}}
async function importMobileDataPackage(input){let file=input.files&&input.files[0];input.value="";if(!file)return;try{let pack=JSON.parse(await file.text()),counts=pack&&pack.counts||{},customerCount=pack&&pack.data&&Array.isArray(pack.data.customers)?pack.data.customers.length:0;if(!customerCount&&pack?.format!=="china-auto-crm-mobile-data")throw Error("文件不是 China Auto CRM 移动数据包");if(!confirm(`将导入 ${customerCount} 位客户，并完整替换当前浏览器中的资料。系统会在本机保留导入前的副本，确定继续吗？`))return;toast("正在校验并导入移动数据包…");let result=await api("/backup/mobile",{method:"POST",body:pack});closeModal();go("dashboard");toast(`导入完成：${result.counts.customers} 位客户`)}catch(e){toast(e.message||"数据包读取失败")}}
async function start(){try{await loadCustomerLanguages().catch(()=>toast("语言表加载失败，可手动填写，留空将按国家匹配"));let me=await api("/me");CUSTOMER_STATUSES=me.customer_statuses;$("userlabel").textContent=me.username+" · "+me.role;$("login").classList.add("hidden");$("app").classList.remove("hidden");document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>go(b.dataset.page));go("dashboard");setTimeout(handleSharedProfileLink,0)}catch(e){logout();toast(e.message)}}
const groupStatuses={reminders:"重点客户",peers:"同行"};
function go(p){
    const previous=page;
    page=p;
    document.querySelectorAll(".nav").forEach(b=>b.classList.toggle("active",b.dataset.page===p));
    $("settings-logout").classList.toggle("hidden",p!=="settings");
    $("new-customer").classList.toggle("hidden",p==="settings");
    $("pagetitle").textContent=({dashboard:"总览仪表盘",customers:"客户管理",...groupStatuses,settings:"设置"})[p];
    if(p==="settings"||previous==="settings"||groupStatuses[p])window.scrollTo(0,0);
    return ({dashboard,customers:customerPage,reminders:groupPage,peers:groupPage,settings:settingsPage})[p]();
}
function statusChart(rows,total,detail=false){
    return rows.map(({name,value})=>{
        const percent=total ? value*100/total : 0;
        const label=esc(customerStatusDisplayName(name||"待分类"));
        const share=percent>0 && percent<0.1 ? "&lt;0.1" : Number(percent.toFixed(1));
        const count=`<b>${value} 位 · ${share}%</b>`;
        const bar=`<div class="bar"><i style="width:${percent}%"></i></div>`;
        return detail
            ? `<div class="status-summary-item"><div><span>${label}</span>${count}</div>${bar}</div>`
            : `<div class="status-summary-preview-item"><span class="status-summary-preview-name">${label}</span>${bar}${count}</div>`;
    }).join("");
}
async function dashboard(){
    try{
        await Promise.allSettled(activityWrites.values());
        const d=await api("/dashboard");
        if(page!=="dashboard")return;
        const countryTotal=d.by_country.reduce((sum,x)=>sum+x.value,0),countryRows=d.by_country.map(x=>`<div class="country-row"><span class="country-name-code"><span>${esc(x.name||"待核实")}</span><small>${esc(x.country_code||"区号待核实")}</small></span><b>${x.value} 位 · ${countryTotal?Math.round(x.value/countryTotal*100):0}%</b></div><div class="bar"><i style="width:${Math.max(3,countryTotal?x.value/countryTotal*100:0)}%"></i></div>`).join("");
        window.dailyActivityRows=d.daily_activity;
        window.statusSummaryRows=d.by_status;
        window.statusSummaryTotal=d.total_customers;
        $("content").innerHTML=`<div class="grid dashboard-grid"><div class="stat"><label>客户总数</label><strong>${d.total_customers}</strong></div><div class="stat"><label>国家/地区</label><strong>${d.by_country.length}</strong></div><button class="stat summary-card" onclick="openStatusSummary()"><label>客户状态类型 <span>点击查看详情</span></label><div class="status-summary-preview">${statusChart(d.by_status,d.total_customers)}</div></button><button class="stat daily-board-card" onclick="openDailyActivity()"><label>每日看板</label><div class="daily-board-values"><b>新增客户 <strong>${d.today_new_customers}</strong></b><b>首次联系客户 <strong>${d.today_first_contacts}</strong></b><b>二/三次联系 <strong>${d.today_repeat_contacts}</strong></b><b>社媒互动 <strong>${d.today_social_interactions}</strong></b></div></button></div><div class="panel"><h3>客户国家分布 <small class="muted">共 ${countryTotal} 位客户 · ${d.by_country.length} 个国家/地区</small></h3>${countryRows||"暂无数据"}</div>`;
    }catch(e){toast(e.message)}
}
function openStatusSummary(){
    const rows=window.statusSummaryRows||[],total=window.statusSummaryTotal||0;
    $("modal-title").textContent="客户状态类型";
    $("modal-body").innerHTML=`<p class="muted status-summary-note">共 ${total} 位在用客户，${rows.length} 种状态。</p>
        <div class="status-summary-list">${statusChart(rows,total,true)}</div>
        <div class="modal-actions"><button type="button" class="outline" onclick="closeModal()">关闭</button></div>`;
    showModal();
}
function openDailyActivity(){
    const rows=window.dailyActivityRows||[],today=beijingDateKey(new Date());
    $("modal-title").textContent="每日看板 · 全部记录";
    $("modal-body").innerHTML=`<p class="muted daily-board-note">按北京时间统计。待开发转为已联系计首次联系。已联系之后，每次推进到二次回访、三次回访或开发停止计 1 次。回退状态或点社媒减号，会撤回原日期的对应次数。</p>
        <div class="table-wrap daily-board-modal-wrap"><table class="activity-table">
        <thead><tr><th>日期</th><th>新增客户</th><th>首次联系客户</th><th>二/三次联系</th><th>社媒互动</th></tr></thead>
        <tbody>${rows.map(x=>`<tr class="${x.date===today?"activity-today":""}">
            <td>${esc(x.date)}${x.date===today?' <b class="today-badge">今天</b>':""}</td>
            <td>${x.new_customers} 位</td><td>${x.first_contact_customers} 位</td>
            <td>${x.repeat_contacts} 次</td><td>${x.social_interactions} 次</td>
        </tr>`).join("")||'<tr><td colspan="5">暂无记录</td></tr>'}</tbody>
        </table></div><div class="modal-actions"><button type="button" class="outline" onclick="closeModal()">关闭</button></div>`;
    showModal();
}
async function customerPage(){try{await Promise.allSettled(activityWrites.values());const rows=await api("/customers");if(page!=="customers")return;customers=rows;let countries=uniqueValues(customers,"country"),sources=uniqueValues(customers,"source"),filterStatuses=[...CUSTOMER_STATUSES,...uniqueValues(customers,"status").filter(x=>!CUSTOMER_STATUSES.includes(x))];$("content").innerHTML=`<div class="panel customer-panel"><div class="customer-summary"><span>当前客户：<b id="customer-count">${customers.length}</b> 位</span><span class="mobile-customer-actions"><button class="mobile-filter-toggle outline" onclick="toggleMobileFilters(this)">收起筛选</button><a class="mobile-bottom-link" href="#customer-list-end">↓ 到最下面</a></span></div><div class="status-color-legend" aria-label="客户状态颜色说明"><b>颜色说明</b>${statusLegend()}</div><div class="toolbar customer-filters"><input id="search" class="filter-search" placeholder="搜索姓名、电话、编号、社媒ID/链接或备注"><select id="country-filter"><option value="">全部国家</option>${countries.map(x=>`<option>${esc(x)}</option>`).join("")}</select><select id="city-filter"><option value="">全部城市</option><option value="">请先选择国家</option></select><select id="source-filter"><option value="">全部来源</option>${sources.map(x=>`<option>${esc(x)}</option>`).join("")}</select><select id="filter"><option value="">全部状态（${customers.length}）</option>${filterStatuses.map(x=>`<option value="${esc(x)}">${esc(x)}（${customerStatusCount(x)}）</option>`).join("")}</select><label class="date-filter">添加日期<input id="created-date-filter" type="date"></label><button onclick="filterCustomers()">筛选</button><button class="outline" onclick="resetCustomerFilters()">重置</button></div><div class="table-wrap customer-table-wrap"><table class="customer-table"><thead><tr><th>序号 / 专属编号 / 添加时间</th><th>客户姓名 / 粉丝数 / 电话 / 备注</th><th>国家 / 城市</th><th>来源 / 来源 ID</th><th>状态</th></tr></thead><tbody id="customer-rows"></tbody></table></div></div><div id="customer-list-end" aria-hidden="true"></div><a class="scroll-to-bottom" href="#customer-list-end" aria-label="跳到最后一位客户" title="跳到最后一位客户">↓ 到最下面</a>`;$("country-filter").onchange=updateCityFilter;updateCityFilter();renderCustomers(customers)}catch(e){toast(e.message)}}
function customerStatusOptions(current=""){let legacy=current&&!CUSTOMER_STATUSES.includes(current)?`<option value="${esc(current)}" selected>${esc(current)}（历史状态）</option>`:"";return legacy+CUSTOMER_STATUSES.map(s=>`<option value="${esc(s)}" ${s===current?"selected":""}>${esc(s)}</option>`).join("")}
function customerStatusDisplayName(status){return CUSTOMER_STATUSES.includes(status)?status:`${status}（历史）`}
function customerStatusCount(status){return customers.filter(c=>c.status===status).length}
function customerValueCount(rows,key,value){return rows.filter(c=>String(c[key]||"").trim()===value).length}
function refreshCountrySourceCounts(){let country=$("country-filter"),source=$("source-filter");if(country){let selected=country.value,values=uniqueValues(customers,"country");country.innerHTML=`<option value="">全部国家</option>${values.map(x=>`<option value="${esc(x)}">${esc(x)}（${customerValueCount(customers,"country",x)}）</option>`).join("")}`;country.value=selected}if(source){let selected=source.value,values=uniqueValues(customers,"source");source.innerHTML=`<option value="">全部来源</option>${values.map(x=>`<option value="${esc(x)}">${esc(x)}（${customerValueCount(customers,"source",x)}）</option>`).join("")}`;source.value=selected}}
function refreshStatusFilterCounts(){let select=$("filter");if(!select)return;let selected=select.value;select.options[0].textContent="全部状态";CUSTOMER_STATUSES.forEach((status,index)=>{if(select.options[index+1])select.options[index+1].textContent=`${status}（${customerStatusCount(status)}）`});select.value=selected}
function updateCityFilter(){refreshCountrySourceCounts();refreshStatusFilterCounts();let country=$("country-filter").value,citySelect=$("city-filter"),previous=citySelect.value,rows=customers.filter(c=>!country||c.country===country),cities=uniqueValues(rows,"city");citySelect.innerHTML=`<option value="">全部城市</option>${cities.map(x=>`<option value="${esc(x)}">${esc(x)}（${customerValueCount(rows,"city",x)}）</option>`).join("")}`;if(cities.includes(previous))citySelect.value=previous}
function renderCustomers(rows,groupMode=false){$("customer-rows").innerHTML=rows.map((c,index)=>`<tr id="customer-row-${c.id}" class="customer-row ${statusToneClass(c.status)}"><td><b class="row-number">${index+1}</b><br><span class="customer-code-wrap"><span>${esc(customerManagementCode(c.customer_code))}</span></span><br><small class="muted">${formatDateTime(c.created_at)}</small>${groupMode?positionControls(c):""}</td><td><div class="customer-name-social"><span class="customer-name-value"><b>${esc(c.name||"-")}</b></span><span class="customer-followers"><small>粉丝</small><b>${esc(c.social_followers||"-")}</b></span></div>${customerPhoneMarkup(c)}<br><small class="muted customer-language-desktop">${esc(c.language||"")}</small><div class="customer-notes"><b>备注：</b>${esc(c.notes||"-")}</div></td><td>${esc(c.country||"-")}<br><small class="muted">${esc(c.city||"-")}</small>${c.language?`<span class="customer-language-mobile">${esc(c.language)}</span>`:""}</td><td>${hasMultipleSocial(c)?multiSocialMarkup(c):`<div>${esc(c.source||"-")}</div>${sourceIdMarkup(c)}`}<div class="social-counter social-counter-source"><small>社媒互动</small><button class="social-minus" type="button" aria-label="减少一次社媒互动" onclick="changeSocialInteraction(${c.id},-1)">−</button><strong id="social-count-${c.id}">${Number(c.social_interaction_count||0)}</strong><button class="social-plus" type="button" aria-label="增加一次社媒互动" onclick="changeSocialInteraction(${c.id},1)">＋</button><span>次</span></div></td><td><select id="customer-status-${c.id}" class="status-select ${statusToneClass(c.status)}" onchange="updateStatus(${c.id},this.value)">${customerStatusOptions(c.status)}</select>${followupCell(c)}<div class="customer-row-actions"><button class="delete-btn" onclick="deleteCustomer(${c.id},'${encodeURIComponent(c.name||c.customer_code)}')">删除</button><button class="edit-btn" onclick="openEditCustomer(${c.id})">编辑</button></div></td></tr>`).join("")||'<tr class="empty-row"><td colspan="5">暂无客户，点击右上角新增或导入 Excel</td></tr>'}
function phoneLineMarkup(phone){let number=String(typeof phone==="string"?phone:(phone&&phone.phone_e164)||"");if(!number)return "";let display=formatPhoneDisplay(number);return `<span class="copyable customer-phone-line"><a target="_blank" rel="noopener" href="https://wa.me/${phoneForWhatsApp(number)}">${esc(display)}</a><button class="copy-btn" onclick="copyEncoded('${encodeURIComponent(display)}')">复制</button></span>`}
function customerPhoneMarkup(c){let primary=c.is_virtual_phone?"<span class=\"virtual-phone-label\">虚拟号码</span>":phoneLineMarkup(c.phone_e164),extras=(c.additional_phones||[]).map(phoneLineMarkup).join("");return `<div class="customer-phone-lines">${primary}${extras}</div>`}
function sourceIdMarkup(c){if(!c.source_id)return '<small class="muted">ID: -</small>';let id=String(c.source_id),raw=id.trim(),sourceName=String(c.source||"").trim(),source=sourceName.toLowerCase(),copy=`<button class="copy-btn" onclick="copyEncoded('${encodeURIComponent(id)}')">复制</button>`,link="",label=sourceName||"链接";if(source==="instagram"){let handle=raw.replace(/^@/,"").replace(/^https?:\/\/(www\.)?instagram\.com\//i,"").split(/[/?#]/)[0];link=`https://www.instagram.com/${encodeURIComponent(handle)}/`;label="Instagram"}else if(source==="tiktok"){if(/^https?:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(raw))link=raw;else{let handle=raw.replace(/^@/,"").split(/[/?#]/)[0];link=`https://www.tiktok.com/@${encodeURIComponent(handle)}`}label="TikTok"}else if(/^https?:\/\//i.test(raw))link=raw;if(link)return `<span class="copyable source-id compact-source-link"><a class="social-source-link" href="${esc(link)}" title="${esc(id)}" target="_blank" rel="noopener external">打开 ${esc(label)} ↗</a>${copy}</span>`;return `<span class="copyable source-id"><small>ID: ${esc(id)}</small>${copy}</span>`}
function socialPlatformAbbr(source){let s=String(source||"").trim().toLowerCase();return s==="instagram"?"Ins":s==="tiktok"?"Tik":s?`${s[0].toUpperCase()}${s.slice(1)}`:"社媒"}
function socialProfileUrl(source,id){let raw=String(id||"").trim(),s=String(source||"").trim().toLowerCase();if(s==="instagram"){let handle=raw.replace(/^@/,"").replace(/^https?:\/\/(www\.)?instagram\.com\//i,"").split(/[/?#]/)[0];return handle?`https://www.instagram.com/${encodeURIComponent(handle)}/`:""}if(s==="tiktok"){if(/^https?:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(raw))return raw;let handle=raw.replace(/^@/,"").split(/[/?#]/)[0];return handle?`https://www.tiktok.com/@${encodeURIComponent(handle)}`:""}return /^https?:\/\//i.test(raw)?raw:""}
function socialPlatformValue(source,id){let value=String(source||"").trim();if(value)return value;let raw=String(id||"");if(/instagram\.com/i.test(raw))return "Instagram";if(/tiktok\.com/i.test(raw))return "TikTok";return ""}
function hasSocialAccount(source,id){return Boolean(socialPlatformValue(source,id)&&String(id||"").trim())}
function socialAccounts(c){return [{source:c.source,id:c.source_id},{source:socialPlatformValue(c.source_2,c.source_id_2),id:c.source_id_2},{source:socialPlatformValue(c.source_3,c.source_id_3),id:c.source_id_3}].filter(x=>x.source&&String(x.id||"").trim())}
function hasMultipleSocial(c){return socialAccounts(c).length>1}
function multiSocialMarkup(c){let accounts=socialAccounts(c).sort((a,b)=>({instagram:0,tiktok:1}[String(a.source).toLowerCase()]??2)-({instagram:0,tiktok:1}[String(b.source).toLowerCase()]??2)),triple=accounts.length===3,suffix=triple?" social-three":"";let labels=accounts.map(x=>`<span class="social-platform-abbr">${esc(socialPlatformAbbr(x.source))}</span>`).join(""),actions=accounts.map(x=>{let url=socialProfileUrl(x.source,x.id),label=socialPlatformAbbr(x.source),short=String(x.source).toLowerCase()==="instagram"?"I":String(x.source).toLowerCase()==="tiktok"?"T":String(label).slice(0,1);return url?`<a class="social-source-link" href="${esc(url)}" target="_blank" rel="noopener external"><span class="social-link-open">打开 </span><span class="social-link-platform">${esc(label)}</span><span class="social-link-short">${esc(short)}</span></a>`:`<span class="muted">${esc(label)}</span>`}).join(""),copies=accounts.map(x=>`<button class="copy-btn" onclick="copyEncoded('${encodeURIComponent(x.id)}')">复制</button>`).join(""),actionClass=triple?" social-account-actions-three":"";return `<div class="social-platform-labels${suffix}">${labels}</div><div class="social-account-actions${actionClass}">${actions}</div><div class="social-account-copies${suffix}">${copies}</div>`}
function toggleSocialAccount(formId,number){let fields=$(formId+"-social-"+number),button=$(formId+"-social-"+number+"-toggle");if(!fields||!button)return;let opening=fields.classList.contains("hidden");fields.classList.toggle("hidden",!opening);button.textContent=opening?`− 收起第${number}社媒账户`:`＋ 第${number}社媒账户`}
// Keep rapid +/- clicks in order. Wait for pending writes before loading today's totals.
const activityWrites = new Map();
function queueActivity(id,write){
    const pending=(activityWrites.get(id)||Promise.resolve()).then(write);
    activityWrites.set(id,pending);
    return pending.finally(()=>{if(activityWrites.get(id)===pending)activityWrites.delete(id)});
}
function changeSocialInteraction(id,delta){
    return queueActivity(id,async()=>{
        try{
            const d=await api(`/customers/${id}/social-interaction`,{method:"POST",body:{delta}});
            const c=customers.find(x=>x.id===id), count=$("social-count-"+id);
            if(c)c.social_interaction_count=d.social_interaction_count;
            if(count)count.textContent=d.social_interaction_count;
            toast(!d.changed?"社媒互动次数已为 0":delta>0?"社媒互动已增加 1 次":"社媒互动已撤回 1 次");
        }catch(e){toast(e.message)}
    });
}
const statusColors = new Map([
    ["待开发","orange"], ["重点客户","blue"], ["同行","yellow"], ["无效客户","black"],
    ["开发停止","chocolate"], ["暂时搁置","silver"], ["老客户","red"]
]);
function statusColor(status){return statusColors.get(status)||"none"}
function statusToneClass(status){return "status-tone-"+statusColor(status)}
function statusLegend(){
    const groups=new Map();
    for(const status of CUSTOMER_STATUSES){
        const color=statusColor(status);
        if(!groups.has(color))groups.set(color,[]);
        groups.get(color).push(status);
    }
    return Array.from(groups,([color,names])=>
        `<span><i class="legend-line customer-color-${color}"></i>${names.map(esc).join(" / ")}</span>`
    ).join("");
}
function customerSearchVariants(value){let raw=String(value||"").trim().toLowerCase();if(!raw)return[];let decoded=raw;try{decoded=decodeURIComponent(raw)}catch(e){}let clean=decoded.split(/[?#]/)[0].replace(/^https?:\/\//i,"").replace(/^www\./i,"").replace(/\/+$/,""),variants=[raw,decoded,clean],handle="";if(clean.includes("instagram.com/")){handle=(clean.split(/instagram\.com\//i)[1]||"").split("/")[0]}else if(clean.includes("tiktok.com/")){let parts=(clean.split(/tiktok\.com\//i)[1]||"").split("/").filter(Boolean);handle=parts.find(part=>part.startsWith("@"))||parts[0]||""}else if(clean.includes("/")){handle=clean.split("/").filter(Boolean).pop()||""}else handle=clean;if(handle)variants.push(handle.replace(/^@/,""));return [...new Set(variants.filter(Boolean))]}
function customerMatchesSearch(c,query){let qv=customerSearchVariants(query);if(!qv.length)return true;let source=String(c.source||"").toLowerCase(),id=String(c.source_id||"").trim(),values=[c.name,c.social_followers,c.phone_e164,c.original_phone,c.customer_code,c.country,c.city,c.source,c.source_id,c.source_url,c.source_2,c.source_id_2,c.source_3,c.source_id_3,c.notes,...(c.additional_phones||[]).flatMap(phone=>[phone.original_phone,phone.phone_e164])];if(source==="instagram"){let handle=id.replace(/^@/,"").replace(/^https?:\/\/(www\.)?instagram\.com\//i,"").split(/[/?#]/)[0];if(handle)values.push(`https://www.instagram.com/${handle}/`)}else if(source==="tiktok"){let handle=id.replace(/^@/,"").replace(/^https?:\/\/(www\.)?tiktok\.com\//i,"").split(/[/?#]/)[0].replace(/^@/,"");if(handle)values.push(`https://www.tiktok.com/@${handle}`)}let candidates=values.flatMap(customerSearchVariants);return qv.some(term=>candidates.some(candidate=>candidate.includes(term)))}
function filterCustomers(){let q=$("search").value.trim(),s=$("filter").value,country=$("country-filter").value,city=$("city-filter").value,source=$("source-filter").value,createdDate=$("created-date-filter").value;let rows=customers.filter(c=>(!s||c.status===s)&&(!country||c.country===country)&&(!city||c.city===city)&&(!source||c.source===source)&&(!createdDate||beijingDateKey(c.created_at)===createdDate)&&customerMatchesSearch(c,q));$("customer-count").textContent=rows.length;renderCustomers(rows)}
function resetCustomerFilters(){["search","filter","country-filter","city-filter","source-filter","created-date-filter"].forEach(id=>$(id).value="");updateCityFilter();$("customer-count").textContent=customers.length;renderCustomers(customers)}
function toggleMobileFilters(button){let filters=document.querySelector(".customer-filters");filters.classList.toggle("mobile-collapsed");button.textContent=filters.classList.contains("mobile-collapsed")?"筛选条件":"收起筛选"}
function scrollCustomerListToBottom(){let rows=document.querySelectorAll("#customer-rows tr"),last=rows[rows.length-1];if(!last)return;if(!window.matchMedia("(max-width: 850px)").matches){last.scrollIntoView({behavior:"smooth",block:"end"});return}let jump=()=>{let scroller=document.scrollingElement||document.documentElement,target=Math.max(scroller.scrollHeight,document.body.scrollHeight)-window.innerHeight;window.scrollTo(0,target);scroller.scrollTop=target};jump();setTimeout(jump,120)}
function appendAdditionalPhoneField(listId,value=""){let list=$(listId);if(!list)return;let number=list.querySelectorAll("[name=additional_phones]").length+1,row=document.createElement("div"),label=document.createElement("label"),caption=document.createElement("span"),input=document.createElement("input"),remove=document.createElement("button");row.className="additional-phone-row";label.className="field additional-phone-entry";caption.textContent="附加电话号码 "+number;input.name="additional_phones";input.type="tel";input.inputMode="tel";input.autocomplete="off";input.value=value||"";input.placeholder="独立填写完整号码，如 +8613812345678";remove.type="button";remove.className="outline additional-phone-remove";remove.textContent="移除";remove.onclick=()=>row.remove();label.append(caption,input);row.append(label,remove);list.appendChild(row);if(!value)input.focus()}
function addCustomerPhoneField(){appendAdditionalPhoneField("customer-additional-phones")}
function addEditCustomerPhoneField(){appendAdditionalPhoneField("edit-additional-phones")}
function renderEditAdditionalPhones(phones){let list=$("edit-additional-phones");if(list)list.replaceChildren();(phones||[]).forEach(phone=>appendAdditionalPhoneField("edit-additional-phones",phone.original_phone||phone.phone_e164||""))}
function followupCell(c){
    const count=Number(c.followup_record_count ?? c.priority_contact_count ?? 0);
    return `<div class="followup-box"><button class="followup-btn followup-action-count" onclick="openFollowup(${c.id})">回访记录 <span class="followup-count" title="回访记录数">${count}</span></button></div>`;
}
async function openFollowup(id){
    const c=customers.find(x=>x.id===id);
    if(!c)return;
    try{
        const history=await api(`/customers/${id}/followups`);
        $("modal-title").textContent=`回访记录 · ${c.name||c.customer_code}`;
        $("modal-body").innerHTML=`<form id="followup-form">
            <div class="form-grid"><label class="field full">回访备注<textarea name="notes" placeholder="记录客户本次回访情况"></textarea></label></div>
            <div class="modal-actions"><button type="button" class="outline" onclick="closeModal()">取消</button><button>保存回访记录</button></div>
        </form>
        <section class="priority-contact-history"><h4>全部回访记录（${history.length}）</h4>
            ${history.map(item=>`<article class="priority-contact-item">
                <div class="priority-contact-head"><time datetime="${esc(item.created_at)}">${formatDateTime(item.created_at)}</time>
                <button class="contact-delete-btn" onclick="deleteFollowup(${id},${item.id})">删除</button></div>
                <p>${esc(item.content)}</p>
            </article>`).join("")||'<p class="muted">暂无回访记录</p>'}
        </section>`;
        showModal();
        $("followup-form").onsubmit=e=>saveFollowup(e,id);
    }catch(e){toast(e.message)}
}
async function saveFollowup(e,id){
    e.preventDefault();
    const form=e.target, submit=form.querySelector("button:not([type=button])");
    if(submit.disabled)return;
    submit.disabled=true;
    try{
        await api(`/customers/${id}/followup`,{method:"POST",body:{notes:form.elements.notes.value}});
        closeModal();
        toast("回访记录已保存");
        refreshCustomerList();
    }catch(e){submit.disabled=false;toast(e.message)}
}
function positionControls(c){
    const button=(direction,label)=>`<button type="button" class="move-${direction}" title="${label}" aria-label="${label}" onclick="moveCustomer(${c.id},'${direction}')">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3h12M10 17V7m-5 5 5-5 5 5"/></svg>
    </button>`;
    return `<div class="list-order">${button("top","置顶")}${button("bottom","移到最后")}</div>`;
}
function moveCustomer(id,direction){
    const status=groupStatuses[page], list=$("customer-rows");
    if(!status||!list)return;
    return queueActivity(id,async()=>{
        try{
            const moved=await api(`/customers/${id}/list-position`,{method:"POST",body:{direction,status}});
            if(list!==$("customer-rows")||groupStatuses[page]!==status)return;
            const customer=customers.find(c=>c.id===id);
            if(!customer)return;
            customer.list_position=moved.list_position;
            customers.sort((a,b)=>(a.list_position||0)-(b.list_position||0)||a.id-b.id);
            filterGroup();
            toast(direction==="top"?"已移到列表最前":"已移到列表最后");
        }catch(e){toast(e.message)}
    });
}
function refreshCustomerList(){
    if(groupStatuses[page])return groupPage();
    if(page==="customers")return customerPage();
}
async function groupPage(){
    const status=groupStatuses[page];
    if(!status)return;
    try{
        await Promise.allSettled(activityWrites.values());
        if(groupStatuses[page]!==status)return;
        const rows=await api(`/customers?status=${encodeURIComponent(status)}`);
        if(groupStatuses[page]!==status)return;
        customers=rows;
        const countries=uniqueValues(customers,"country"),sources=uniqueValues(customers,"source");
        $("content").innerHTML=`<div class="panel customer-panel priority-panel"><div class="customer-summary"><span>${status}：<b id="priority-customer-count">${customers.length}</b> 位</span></div><div class="toolbar customer-filters priority-filters"><input id="search" class="filter-search" placeholder="搜索姓名、电话、编号、社媒ID/链接或备注"><select id="country-filter"><option value="">全部国家</option>${countries.map(x=>`<option>${esc(x)}</option>`).join("")}</select><select id="city-filter"><option value="">全部城市</option></select><select id="source-filter"><option value="">全部来源</option>${sources.map(x=>`<option>${esc(x)}</option>`).join("")}</select><label class="date-filter">添加日期<input id="created-date-filter" type="date"></label><button onclick="filterGroup()">筛选</button><button class="outline" onclick="resetGroupFilters()">重置</button></div><div class="table-wrap customer-table-wrap"><table class="customer-table"><thead><tr><th>序号 / 专属编号 / 添加时间</th><th>客户姓名 / 粉丝数 / 电话 / 备注</th><th>国家 / 城市</th><th>来源 / 来源 ID</th><th>状态</th></tr></thead><tbody id="customer-rows"></tbody></table></div></div>`;
        $("country-filter").onchange=updateCityFilter;
        updateCityFilter();
        renderCustomers(customers,true);
    }catch(e){toast(e.message)}
}
function filterGroup(){let q=$("search").value.trim(),country=$("country-filter").value,city=$("city-filter").value,source=$("source-filter").value,createdDate=$("created-date-filter").value,rows=customers.filter(c=>(!country||c.country===country)&&(!city||c.city===city)&&(!source||c.source===source)&&(!createdDate||beijingDateKey(c.created_at)===createdDate)&&customerMatchesSearch(c,q));$("priority-customer-count").textContent=rows.length;renderCustomers(rows,true)}
function resetGroupFilters(){["search","country-filter","city-filter","source-filter","created-date-filter"].forEach(id=>$(id).value="");updateCityFilter();$("priority-customer-count").textContent=customers.length;renderCustomers(customers,true)}
async function deleteFollowup(customerId,interactionId){if(!confirm("确定将这条回访记录移入回收站吗？"))return;try{await api(`/customers/${customerId}/priority-contacts/${interactionId}`,{method:"DELETE"});let c=customers.find(x=>x.id===customerId);if(c){c.followup_record_count=Math.max(0,Number(c.followup_record_count||0)-1);c.priority_contact_count=c.followup_record_count;const count=$("customer-row-"+customerId)?.querySelector(".followup-count");if(count)count.textContent=c.followup_record_count}toast("回访记录已移入回收站");openFollowup(customerId)}catch(e){toast(e.message)}}
async function openPriorityContact(id){return openFollowup(id)}
async function quotePage(){
    const target=$("quote-contents");
    if(page!=="settings"||!target)return;
    try{
        const rows=await api("/quotes");
        if(page!=="settings"||target!==$("quote-contents"))return;
        quotes=rows;
        let terms=uniqueValues(quotes,"trade_term"),statuses=uniqueValues(quotes,"status"),dates=[...new Set(quotes.map(q=>beijingDateKey(q.created_at)).filter(Boolean))].sort().reverse(),quoteCustomers=[...new Map(quotes.map(q=>[q.customer_id,q])).values()].sort((a,b)=>String(a.customer_name||"").localeCompare(String(b.customer_name||""),"zh-CN")),phones=[...new Set(quotes.map(q=>q.customer_phone).filter(Boolean))].sort(),vehicles=uniqueValues(quotes,"vehicle"),colors=uniqueValues(quotes,"color"),quantities=[...new Set(quotes.map(q=>Number(q.quantity)))].sort((a,b)=>a-b),amounts=[...new Set(quotes.map(q=>Number(q.total_usd)))].sort((a,b)=>a-b);
        target.innerHTML=`<div class="panel quote-panel"><div class="section-head"><div><h3>报价记录</h3><small class="muted">共 <b id="quote-record-count">${quotes.length}</b> 条</small></div><div class="quote-head-actions"><button onclick="openQuote()">＋ 新增报价</button></div></div><div class="toolbar customer-filters quote-filters"><select id="quote-date-filter"><option value="">报价日</option>${dates.map(x=>`<option value="${x}">${x}</option>`).join("")}</select><select id="quote-customer-filter"><option value="">客户</option>${quoteCustomers.map(q=>`<option value="${q.customer_id}">${esc(q.customer_name||"未命名")}</option>`).join("")}</select><select id="quote-phone-filter"><option value="">电话</option>${phones.map(x=>`<option value="${esc(x)}">${esc(formatPhoneDisplay(x))}</option>`).join("")}</select><select id="quote-vehicle-filter"><option value="">车型</option>${vehicles.map(x=>`<option>${esc(x)}</option>`).join("")}</select><select id="quote-color-filter"><option value="">颜色</option>${colors.map(x=>`<option>${esc(x)}</option>`).join("")}</select><select id="quote-quantity-filter"><option value="">数量</option>${quantities.map(x=>`<option value="${x}">${x} 台</option>`).join("")}</select><select id="quote-amount-filter"><option value="">金额</option>${amounts.map(x=>`<option value="${x}">$${x.toLocaleString()}</option>`).join("")}</select><select id="quote-term-filter"><option value="">条款</option>${terms.map(x=>`<option>${esc(x)}</option>`).join("")}</select><select id="quote-status-filter"><option value="">状态</option>${statuses.map(x=>`<option>${esc(x)}</option>`).join("")}</select><button onclick="filterQuotes()">筛选</button><button class="outline" onclick="resetQuoteFilters()">重置</button></div><div class="table-wrap quote-table-wrap"><table class="quote-table"><thead><tr><th>报价 / 时间 / 电话</th><th>客户 / 车型 / 颜色</th><th>数量 / 金额</th><th>条款 / 状态</th><th>备注</th></tr></thead><tbody id="quote-rows"></tbody></table></div></div>`;
        renderQuotes(quotes);
    }catch(e){
        if(page==="settings"&&target===$("quote-contents")){
            target.innerHTML=`<p class="muted">${esc(e.message)} <button class="outline" onclick="quotePage()">重试</button></p>`;
        }
    }
}
function renderQuotes(rows){if(!$("quote-search")){let filters=document.querySelector(".quote-filters"),searchRow=document.createElement("div");searchRow.className="quote-search-row";searchRow.innerHTML='<input id="quote-search" placeholder="关键词搜索全部报价信息">';filters.parentNode.insertBefore(searchRow,filters);filters.querySelectorAll("button").forEach(button=>searchRow.appendChild(button))}$("quote-rows").innerHTML=rows.map(q=>`<tr><td><b>${esc(q.quote_no)}</b><br><small class="muted">${formatDateTime(q.created_at)}</small><br><span class="copyable quote-phone"><a target="_blank" rel="noopener" href="https://wa.me/${phoneForWhatsApp(q.customer_phone)}">${esc(formatPhoneDisplay(q.customer_phone))}</a><button class="copy-btn" onclick="copyEncoded('${encodeURIComponent(formatPhoneDisplay(q.customer_phone))}')">复制</button></span></td><td><div class="quote-detail-list"><div><span>客户</span><b>${esc(q.customer_name||"未命名")}</b></div><div><span>车型</span><strong>${esc(q.vehicle)}</strong></div><div><span>颜色</span><strong>${esc(q.color||"-")}</strong></div><div><span>配置</span><small>${esc(q.configuration||"-")}</small></div></div></td><td><div class="quote-detail-list quote-money-list"><div><span>数量</span><strong>${Number(q.quantity).toLocaleString()} 台</strong></div><div><span>单价</span><strong>$${Number(q.unit_price_usd).toLocaleString()}</strong></div><div class="quote-total-row"><span>总价</span><b>$${Number(q.total_usd).toLocaleString()}</b></div></div></td><td><div class="quote-detail-list"><div><span>条款</span><strong>${esc(q.trade_term)}</strong></div><div><span>状态</span><i class="pill">${esc(q.status)}</i></div></div></td><td><span class="quote-notes">${esc(q.notes||"-")}</span></td></tr>`).join("")||'<tr><td colspan="5">没有符合筛选条件的报价记录。</td></tr>'}
function filterQuotes(){let q=$("quote-search").value.trim().toLowerCase().replace(/[$,]/g,""),quoteDate=$("quote-date-filter").value,customer=$("quote-customer-filter").value,phone=$("quote-phone-filter").value,vehicle=$("quote-vehicle-filter").value,color=$("quote-color-filter").value,quantity=$("quote-quantity-filter").value,amount=$("quote-amount-filter").value,term=$("quote-term-filter").value,status=$("quote-status-filter").value,rows=quotes.filter(item=>{let haystack=[item.quote_no,item.customer_phone,item.customer_name,item.vehicle,item.color,item.configuration,item.quantity,item.unit_price_usd,item.total_usd,item.trade_term,item.status,item.notes].join(" ").toLowerCase().replace(/[$,]/g,"");return(!q||haystack.includes(q))&&(!quoteDate||beijingDateKey(item.created_at)===quoteDate)&&(!customer||String(item.customer_id)===customer)&&(!phone||item.customer_phone===phone)&&(!vehicle||item.vehicle===vehicle)&&(!color||item.color===color)&&(!quantity||String(item.quantity)===quantity)&&(!amount||String(item.total_usd)===amount)&&(!term||item.trade_term===term)&&(!status||item.status===status)});$("quote-record-count").textContent=rows.length;renderQuotes(rows)}
function resetQuoteFilters(){["quote-search","quote-date-filter","quote-customer-filter","quote-phone-filter","quote-vehicle-filter","quote-color-filter","quote-quantity-filter","quote-amount-filter","quote-term-filter","quote-status-filter"].forEach(id=>$(id).value="");$("quote-record-count").textContent=quotes.length;renderQuotes(quotes)}
function printDailyQuotes(){let quoteDate=$("quote-date-filter").value;if(!quoteDate){toast("请先选择要打印的报价日期");return}let rows=quotes.filter(q=>beijingDateKey(q.created_at)===quoteDate);if(!rows.length){toast("该日期没有报价记录");return}let total=rows.reduce((sum,q)=>sum+Number(q.total_usd||0),0),printWindow=window.open("","_blank");if(!printWindow){toast("浏览器阻止了打印窗口，请允许弹出窗口");return}let body=rows.map((q,index)=>`<tr><td>${index+1}</td><td>${esc(q.quote_no)}<br><small>${formatDateTime(q.created_at)}</small></td><td>${esc(formatPhoneDisplay(q.customer_phone))}<br>${esc(q.customer_name||"未命名")}</td><td>${esc(q.vehicle)}<br>颜色：${esc(q.color||"-")}<br><small>${esc(q.configuration||"-")}</small></td><td>${Number(q.quantity).toLocaleString()}</td><td>$${Number(q.unit_price_usd).toLocaleString()}</td><td><b>$${Number(q.total_usd).toLocaleString()}</b></td><td>${esc(q.trade_term)}<br>${esc(q.status)}</td><td>${esc(q.notes||"-")}</td></tr>`).join("");printWindow.document.write(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${quoteDate} 报价备份</title><style>@page{size:A4 landscape;margin:10mm}body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#222}h1{font-size:20px;margin:0 0 5px}p{margin:0 0 14px;color:#666}table{width:100%;border-collapse:collapse;font-size:10px}th,td{padding:6px;border:1px solid #bbb;text-align:left;vertical-align:top}th{background:#eef3f8}small{color:#666}.summary{margin-top:12px;text-align:right;font-size:14px}@media print{button{display:none}}</style></head><body><h1>China Auto CRM 每日报价备份</h1><p>报价日期：${quoteDate}　记录：${rows.length} 条</p><table><thead><tr><th>序号</th><th>报价 / 时间</th><th>电话 / 客户</th><th>车型 / 颜色 / 配置</th><th>数量</th><th>单价</th><th>总价</th><th>条款 / 状态</th><th>备注</th></tr></thead><tbody>${body}</tbody></table><div class="summary"><b>当日总金额：$${total.toLocaleString()}</b></div></body></html>`);printWindow.document.close();setTimeout(()=>{printWindow.focus();printWindow.print()},250)}
async function openQuote(){
    const target=$("quote-contents");
    try{
        const rows=await api("/customers");
        if(page!=="settings"||target!==$("quote-contents"))return;
        customers=rows;
    }catch(e){toast(e.message);return}
    if(!customers.length){toast("请先新增客户");return}$("modal-title").textContent="新增报价";$("modal-body").innerHTML=`<form id="quote-form"><div class="form-grid"><label class="field full quote-customer-picker">搜索客户<input id="quote-customer-search" autocomplete="off" placeholder="输入姓名、编号、电话、国家或来源" oninput="filterQuoteCustomerOptions(this.value)"><small id="quote-customer-count" class="muted">共 ${customers.length} 位客户</small></label><label class="field full">选择客户<select id="quote-customer-select" name="customer_id" required>${quoteCustomerOptions(customers)}</select></label><label class="field">车型<input name="vehicle" required placeholder="例如 Toyota Camry"></label><label class="field">颜色<input name="color" placeholder="例如 黑色、白色、银色"></label><label class="field">配置<input name="configuration" placeholder="排量、版本等"></label><label class="field">数量<input name="quantity" type="number" min="1" value="1" required oninput="updateQuoteTotal()"></label><label class="field">单价 USD<input name="unit_price_usd" type="number" min="0.01" step="0.01" required oninput="updateQuoteTotal()"></label><label class="field">总价 USD<input id="quote-total-price" value="$0" readonly></label><label class="field">贸易术语<select name="trade_term"><option>FOB</option><option>CIF</option><option>CFR</option><option>EXW</option><option>DDP</option></select></label><label class="field">报价状态<select name="status"><option>草稿</option><option>已发送</option><option>客户确认</option><option>已拒绝</option><option>已过期</option></select></label><label class="field full">备注<textarea name="notes" placeholder="付款、交付或其他说明"></textarea></label></div><div class="modal-actions"><button type="button" class="outline" onclick="closeModal()">取消</button><button>保存报价</button></div></form>`;showModal();$("quote-form").onsubmit=saveQuote;updateQuoteTotal();setTimeout(()=>$("quote-customer-search")?.focus(),0)}
function quoteCustomerOptions(rows){return rows.map(c=>`<option value="${c.id}">${esc(formatPhoneDisplay(c.phone_e164))} · ${esc(c.name||"未命名")} · ${esc(c.customer_code)}</option>`).join("")}
function filterQuoteCustomerOptions(value){let q=String(value||"").trim().toLowerCase(),rows=customers.filter(c=>[c.name,c.customer_code,c.phone_e164,c.original_phone,c.country,c.city,c.source,c.source_id].join(" ").toLowerCase().includes(q)),select=$("quote-customer-select");select.innerHTML=quoteCustomerOptions(rows);$("quote-customer-count").textContent=rows.length?`找到 ${rows.length} 位客户`:"没有匹配的客户";select.disabled=!rows.length}
function updateQuoteTotal(){let form=$("quote-form");if(!form)return;let quantity=Number(form.elements.quantity.value)||0,price=Number(form.elements.unit_price_usd.value)||0,total=$("quote-total-price");if(total)total.value=`$${(quantity*price).toLocaleString("en-US",{maximumFractionDigits:2})}`}
async function saveQuote(e){e.preventDefault();let d=Object.fromEntries(new FormData(e.target)),customerId=d.customer_id;delete d.customer_id;d.quantity=Number(d.quantity);d.unit_price_usd=Number(d.unit_price_usd);try{await api(`/customers/${customerId}/quotes`,{method:"POST",body:d});closeModal();toast("报价保存成功");await quotePage()}catch(e){toast(e.message)}}
function openCustomer(){$("modal-title").innerHTML='新增海外客户 <button type="button" class="virtual-phone-shortcut" onclick="fillVirtualPhone()">一键虚拟号码</button> <button type="button" class="additional-phone-shortcut" onclick="addCustomerPhoneField()">＋ 增加电话号码</button>';$("modal-body").innerHTML=`<form id="customer-form"><div class="form-grid">
<div class="customer-name-pair"><label class="field">客户姓名<input name="name" placeholder="客户姓名 / 公司名称（可不填）"></label><label class="field">社媒粉丝数量<input name="social_followers" placeholder="例如 8000、1.2万（可不填）"></label></div>
<label class="field">客户电话号码<input name="original_phone" inputmode="tel" autocomplete="tel" value="+" required onfocus="this.setSelectionRange(this.value.length,this.value.length)" onblur="if(!this.value.trim())this.value='+'" placeholder="例如 +77076160777"></label>
<div id="customer-additional-phones" class="additional-phone-list field full"></div>
<label class="field">国家<input name="country" placeholder="可自动识别"></label>
<label class="field">城市<input name="city" placeholder="阿拉木图"></label>
<label class="field">客户来源<select name="source"><option>TikTok</option><option>Instagram</option><option>WhatsApp</option><option>展会</option><option>转介绍</option><option>手动录入</option></select></label>
<label class="field">来源 ID<input name="source_id" placeholder="来源平台账号 / 客户 ID"></label>
<label class="field">沟通语言<div class="language-picker"><select name="language"><option value="">按国家匹配</option>${CUSTOMER_LANGUAGES.map(x=>`<option>${esc(x)}</option>`).join("")}</select><input name="language_custom" placeholder="其他语言"></div><small class="muted">根据国家自动选择，可手动更换或输入</small></label>
<label class="field">客户类型<select name="customer_type"><option>汽车经销商</option><option>贸易商</option><option>个人买家</option><option>待分类</option></select></label>
<label class="field">客户状态<select name="status">${CUSTOMER_STATUSES.map(x=>`<option>${x}</option>`).join("")}</select></label>
<label class="field full">备注<textarea name="notes" placeholder="客户需求、来源账号、沟通情况等"></textarea></label>
<div id="customer-social-2" class="second-social-fields hidden"><label class="field">第二社媒平台<select name="source_2"><option value="">请选择</option><option>Instagram</option><option>TikTok</option></select></label><label class="field">第二社媒账号 ID / 链接<input name="source_id_2" placeholder="账号 ID 或主页链接"></label></div>
<div id="customer-social-3" class="second-social-fields hidden"><label class="field">第三社媒平台<select name="source_3"><option value="">请选择</option><option>Instagram</option><option>TikTok</option></select></label><label class="field">第三社媒账号 ID / 链接<input name="source_id_3" placeholder="账号 ID 或主页链接"></label></div>
</div><div class="modal-actions"><span class="social-field-toggles"><button id="customer-social-2-toggle" type="button" class="outline second-social-toggle" onclick="toggleSocialAccount('customer',2)">＋ 第二社媒账户</button><button id="customer-social-3-toggle" type="button" class="outline second-social-toggle" onclick="toggleSocialAccount('customer',3)">＋ 第三社媒账户</button></span><button type="button" class="outline" onclick="closeModal()">取消</button><button>保存客户</button></div></form>`;
showModal();$("customer-form").onsubmit=saveCustomer;setupPhoneDetection($("customer-form"));setupLanguageAutoFill($("customer-form"));setupRememberedCustomerSource($("customer-form"))}
function fillVirtualPhone(){let phone=document.querySelector('#customer-form [name="original_phone"]'),hint=$("phone-country-hint");if(!phone)return;phone.value="虚拟号码";phone.dispatchEvent(new Event("input"));phone.readOnly=true;phone.classList.add("virtual-phone-input");if(hint)hint.textContent="保存时自动生成唯一虚拟编号；真实电话号码查重规则不变";phone.focus()}
function openEditCustomer(id){
    const c=customers.find(x=>x.id===id);
    if(!c)return;
    // Capture the row before the modal and mobile keyboard can move the viewport.
    const row=$("customer-row-"+id);
    const position=row && $("customer-count") && window.matchMedia("(max-width: 850px)").matches
        ? {top:row.getBoundingClientRect().top, scrollY:window.scrollY, list:$("customer-rows")}
        : null;
    $("modal-title").innerHTML="编辑客户 · "+esc(c.customer_code)+' <button type="button" class="additional-phone-shortcut" onclick="addEditCustomerPhoneField()">＋ 增加电话号码</button>';$("modal-body").innerHTML=`<form id="edit-customer-form"><div class="form-grid">
<div class="customer-name-pair"><label class="field">客户姓名<input name="name" value="${esc(c.name||"")}" placeholder="客户姓名 / 公司名称（可不填）"></label><label class="field">社媒粉丝数量<input name="social_followers" value="${esc(c.social_followers||"")}" placeholder="例如 8000、1.2万（可不填）"></label></div>
${c.is_virtual_phone?`<label class="field">客户电话号码<input name="original_phone" value="虚拟号码" required placeholder="输入带国家区号的电话号码"><small class="muted">获取到真实号码后可在此填写；保存时会检查是否重复</small></label>`:`<label class="field">客户电话号码<input value="${esc(c.original_phone||c.phone_e164||"")}" disabled><small class="muted">电话号码登记后不可修改</small></label>`}
<div id="edit-additional-phones" class="additional-phone-list field full"></div><label class="field">国家<input name="country" value="${esc(c.country||"")}"></label><label class="field">城市<input name="city" value="${esc(c.city||"")}"></label>
<label class="field">客户来源<input name="source" value="${esc(c.source||"")}"></label><label class="field">来源 ID<input name="source_id" value="${esc(c.source_id||"")}"></label>
<label class="field">沟通语言<div class="language-picker"><select name="language"><option value="">按国家匹配</option>${CUSTOMER_LANGUAGES.map(x=>`<option ${x===c.language?"selected":""}>${esc(x)}</option>`).join("")}</select><input name="language_custom" value="${CUSTOMER_LANGUAGES.includes(c.language)?"":esc(c.language||"")}" placeholder="其他语言"></div><small class="muted">根据国家自动选择，可手动更换或输入</small></label>
<label class="field">客户类型<select name="customer_type">${["汽车经销商","贸易商","个人买家","待分类"].map(x=>`<option ${x===c.customer_type?"selected":""}>${x}</option>`).join("")}</select></label>
<label class="field">客户状态<select name="status">${customerStatusOptions(c.status)}</select></label>
<label class="field full">备注<textarea name="notes">${esc(c.notes||"")}</textarea></label>
<div id="edit-social-2" class="second-social-fields ${hasSocialAccount(c.source_2,c.source_id_2)?"":"hidden"}"><label class="field">第二社媒平台<select name="source_2"><option value="">请选择</option><option ${socialPlatformValue(c.source_2,c.source_id_2)==="Instagram"?"selected":""}>Instagram</option><option ${socialPlatformValue(c.source_2,c.source_id_2)==="TikTok"?"selected":""}>TikTok</option></select></label><label class="field">第二社媒账号 ID / 链接<input name="source_id_2" value="${esc(c.source_id_2||"")}" placeholder="账号 ID 或主页链接"></label></div>
<div id="edit-social-3" class="second-social-fields ${hasSocialAccount(c.source_3,c.source_id_3)?"":"hidden"}"><label class="field">第三社媒平台<select name="source_3"><option value="">请选择</option><option ${socialPlatformValue(c.source_3,c.source_id_3)==="Instagram"?"selected":""}>Instagram</option><option ${socialPlatformValue(c.source_3,c.source_id_3)==="TikTok"?"selected":""}>TikTok</option></select></label><label class="field">第三社媒账号 ID / 链接<input name="source_id_3" value="${esc(c.source_id_3||"")}" placeholder="账号 ID 或主页链接"></label></div>
</div><div class="modal-actions"><span class="social-field-toggles"><button id="edit-social-2-toggle" type="button" class="outline second-social-toggle" onclick="toggleSocialAccount('edit',2)">${hasSocialAccount(c.source_2,c.source_id_2)?"− 收起第二社媒账户":"＋ 第二社媒账户"}</button><button id="edit-social-3-toggle" type="button" class="outline second-social-toggle" onclick="toggleSocialAccount('edit',3)">${hasSocialAccount(c.source_3,c.source_id_3)?"− 收起第三社媒账户":"＋ 第三社媒账户"}</button></span><button type="button" class="outline" onclick="closeModal()">取消</button><button>保存修改</button></div></form>`;showModal();renderEditAdditionalPhones(c.additional_phones||[]);$("edit-customer-form").onsubmit=e=>saveCustomerEdit(e,id,position);setupLanguageAutoFill($("edit-customer-form"));if(c.is_virtual_phone)setupPhoneDetection($("edit-customer-form"))}
function customerFormData(form,editing=false){let fd=new FormData(form),d=Object.fromEntries(fd),custom=String(d.language_custom||"").trim();d.additional_phones=fd.getAll("additional_phones").map(x=>String(x||"").trim()).filter(Boolean);for(let n=2;n<=3;n++){let source=`source_${n}`,id=`source_id_${n}`;if(!d[source]&&d[id])d[source]=socialPlatformValue("",d[id])}if(custom)d.language=custom;delete d.language_custom;if(editing&&d.original_phone==="虚拟号码")delete d.original_phone;if(!d.next_followup)d.next_followup=null;return d}
function validateSocialAccounts(d){for(let n=2;n<=3;n++){let platform=String(d[`source_${n}`]||"").trim(),id=String(d[`source_id_${n}`]||"").trim();if(Boolean(platform)!==Boolean(id)){toast(`第二/第三社媒账户的平台和账号需要同时填写，或同时留空`);return false}if(n===3&&(platform||id)&&!String(d.source_id_2||"").trim()){toast("请先填写第二社媒账户，再添加第三社媒账户");return false}}return true}
function refreshEditedCustomer(updated,position){
    const customer=customers.find(c=>c.id===updated.id);
    // The list also holds follow-up counts that the edit response omits.
    Object.assign(customer,updated);
    const filters=["country-filter","city-filter","source-filter"].map(id=>[$(id),$(id).value]);
    updateCityFilter();
    // Keep a selected filter even if its last matching customer just changed.
    for(const [select,value] of filters){
        if(value && !select.value)select.add(new Option(value+"（0）",value,true,true));
    }
    filterCustomers();
    const row=$("customer-row-"+updated.id);
    const target=row ? window.scrollY+row.getBoundingClientRect().top-position.top : position.scrollY;
    window.scrollTo(0,target);
}

async function saveCustomerEdit(e,id,position){
    e.preventDefault();
    const d=customerFormData(e.target,true);
    if(!validateSocialAccounts(d))return;
    try{
        const updated=await api(`/customers/${id}`,{method:"PATCH",body:d});
        closeModal();
        toast("客户资料已更新");
        if(position){
            if(position.list===$("customer-rows"))refreshEditedCustomer(updated,position);
        }else{
            refreshCustomerList();
        }
    }catch(e){toast(e.message)}
}
async function saveCustomer(e){e.preventDefault();let d=customerFormData(e.target);if(!validateSocialAccounts(d))return;try{await api("/customers",{method:"POST",body:d});closeModal();toast("客户保存成功");go("customers")}catch(e){toast(e.message)}}
function languageForCountry(country){
    return countryLanguages.get(String(country||"").trim().toLowerCase()) || "";
}
function setupLanguageAutoFill(form){
    const {country, language, language_custom:custom}=form.elements;
    let manual=Boolean(custom.value || (language.value && language.value!==languageForCountry(country.value)));
    const apply=()=>{if(!manual)language.value=languageForCountry(country.value)};
    country.addEventListener("input",apply);
    country.addEventListener("change",apply);
    language.addEventListener("change",()=>{
        custom.value="";
        manual=Boolean(language.value);
        apply();
    });
    custom.addEventListener("input",()=>{
        manual=Boolean(custom.value.trim());
        language.value=manual?"":languageForCountry(country.value);
    });
}
function setupRememberedCustomerSource(form){if(!form)return;let select=form.querySelector('[name="source"]');if(!select)return;let remembered=localStorage.getItem("crm_last_customer_source");if(remembered&&[...select.options].some(x=>x.value===remembered))select.value=remembered;select.addEventListener("change",()=>localStorage.setItem("crm_last_customer_source",select.value))}
function handleSharedProfileLink(){let params=new URLSearchParams(location.search),shared=String(params.get("quick_add")||"").trim();if(!shared)return;let source=/instagram\.com/i.test(shared)?"Instagram":/tiktok\.com/i.test(shared)?"TikTok":"手动录入";go("customers");setTimeout(()=>{openCustomer();let form=$("customer-form"),sourceSelect=form&&form.querySelector('[name="source"]'),sourceId=form&&form.querySelector('[name="source_id"]');if(sourceSelect)sourceSelect.value=source;if(sourceId)sourceId.value=shared;localStorage.setItem("crm_last_customer_source",source);history.replaceState({},"",location.pathname);toast(`${source} 链接已自动填入`)},0)}
function setupPhoneDetection(form){
    const {original_phone:phone,country}=form.elements;
    if(!phone)return;
    let timer, autoCountry="", version=0;
    phone.insertAdjacentHTML("afterend",'<small id="phone-country-hint" class="muted"></small>');
    const hint=$("phone-country-hint");
    function fillCountry(value){
        country.value=autoCountry=value;
        country.dispatchEvent(new Event("change"));
    }
    phone.addEventListener("input",()=>{
        clearTimeout(timer);
        const request=++version, value=phone.value.trim();
        hint.textContent="";
        if(autoCountry && country.value===autoCountry)fillCountry("");
        if(!value||value==="+"||value==="虚拟号码")return;
        timer=setTimeout(async()=>{
            try{
                const d=await api(`/phone-detect?phone=${encodeURIComponent(value)}`);
                if(request!==version || phone.value.trim()!==value || !form.isConnected)return;
                if(!d.country){hint.textContent="请输入带国家区号的完整号码";return}
                if(!country.value.trim()||country.value==="待核实")fillCountry(d.country);
                hint.textContent=d.phone_e164?`识别为${d.country}，保存及 WhatsApp 使用：${formatPhoneDisplay(d.phone_e164)}`:`已识别国家/区号：${d.country} ${d.country_code}`;
            }catch(e){if(request===version)hint.textContent="国家识别暂不可用"}
        },180);
    });
}
function showModal(){$("modal").classList.remove("hidden");document.body.classList.add("modal-open")}
function closeModal(){$("modal").classList.add("hidden");document.body.classList.remove("modal-open")}
function updateStatus(id,status){
    return queueActivity(id,async()=>{
        try{
            const updated=await api(`/customers/${id}`,{method:"PATCH",body:{status}});
            const c=customers.find(x=>x.id===id);
            if(c)c.status=updated.status;
            const group=groupStatuses[page];
            if(page!=="customers"&&!group)return;
            if(group&&updated.status!==group){
                customers=customers.filter(item=>item.id!==id);
                filterGroup();
                toast("状态已更新，已移出"+group+"列表");
                return;
            }
            const row=$(`customer-row-${id}`),select=$(`customer-status-${id}`),tone=statusToneClass(updated.status);
            if(row)row.className=`customer-row ${tone}`;
            if(select)select.className=`status-select ${tone}`;
            refreshStatusFilterCounts();
            if($("filter")?.value)filterCustomers();
            toast("状态、颜色和数量已更新");
        }catch(e){
            toast(e.message);
            refreshCustomerList();
        }
    });
}
async function deleteCustomer(id,encodedName){let name=decodeURIComponent(encodedName);if(!confirm(`确定将客户“${name}”移入回收站吗？`))return;try{await api(`/customers/${id}`,{method:"DELETE"});toast("客户已移入回收站");refreshCustomerList()}catch(e){toast(e.message)}}
let trashRequest=0;
async function refreshTrash(){
    const target=$("trash-contents");
    if(page!=="settings" || !target)return;
    const request=++trashRequest;
    const current=()=>page==="settings" && target===$("trash-contents") && request===trashRequest;
    try{
        const [rows,contactRows,phoneRows]=await Promise.all([
            api("/customers-trash"),api("/priority-contacts-trash"),api("/customer-phones-trash")
        ]);
        if(!current())return;
        target.innerHTML=`<div class="panel trash-panel"><h3>客户回收站</h3><p class="muted trash-note">首次删除的客户保存在这里。再次删除才会永久清除。</p><div class="table-wrap trash-table-wrap"><table class="trash-table"><thead><tr><th>编号 / 删除时间</th><th>客户 / 电话</th><th>国家 / 来源</th><th>操作</th></tr></thead><tbody>${rows.map(c=>`<tr><td><b>${esc(c.customer_code)}</b><br><small>${formatDateTime(c.deleted_at)}</small></td><td><b>${esc(c.name||"未命名")}</b><br><small>${esc(c.phone_e164||"")}</small></td><td>${esc(c.country||"-")}<br><small class="muted">${esc(c.source||"-")}</small></td><td><button class="restore-btn" onclick="restoreCustomer(${c.id})">恢复</button><br><button class="delete-btn" onclick="permanentDelete(${c.id},'${encodeURIComponent(c.name||c.customer_code).replaceAll("'", "%27")}')">永久删除</button></td></tr>`).join("")||'<tr><td colspan="4">客户回收站为空</td></tr>'}</tbody></table></div></div>
            <div class="panel trash-panel"><h3>电话号码回收站</h3><p class="muted trash-note">从客户资料中移除的附加号码保存在这里；号码仍参与查重，恢复后会回到原客户。</p><div class="table-wrap trash-table-wrap"><table class="trash-table"><thead><tr><th>客户</th><th>移除的电话号码</th><th>移除时间</th><th>操作</th></tr></thead><tbody>${phoneRows.map(item=>`<tr><td><b>${esc(item.customer_name||"未命名")}</b><br><small class="muted">${esc(item.customer_code)}</small></td><td>${esc(item.phone)}</td><td>${item.deleted_at?formatDateTime(item.deleted_at):"-"}</td><td><button class="restore-btn" onclick="restoreCustomerPhone(${item.customer_id},'${esc(item.id)}')">恢复</button><br><button class="delete-btn" onclick="permanentDeleteCustomerPhone(${item.customer_id},'${esc(item.id)}')">永久删除</button></td></tr>`).join("")||'<tr><td colspan="4">电话号码回收站为空</td></tr>'}</tbody></table></div></div>
            <div class="panel trash-panel"><h3>回访记录回收站</h3><p class="muted trash-note">删除的回访记录保存在这里，可随时恢复。</p><div class="table-wrap trash-table-wrap"><table class="trash-table followup-trash-table"><thead><tr><th>客户</th><th>联系记录</th><th>联系时间 / 删除时间</th><th>操作</th></tr></thead><tbody>${contactRows.map(item=>`<tr><td><b>${esc(item.customer_name||"未命名")}</b><br><small class="muted">${esc(item.customer_code)}</small></td><td>${esc(item.content)}</td><td><small>${formatDateTime(item.created_at)}</small><br><small class="muted">删除：${formatDateTime(item.deleted_at)}</small></td><td><button class="restore-btn" onclick="restorePriorityContact(${item.id})">恢复记录</button><br><button class="delete-btn" onclick="permanentDeleteFollowup(${item.id})">永久删除</button></td></tr>`).join("")||'<tr><td colspan="4">回访记录回收站为空</td></tr>'}</tbody></table></div></div>`;
    }catch(e){
        if(!current())return;
        target.innerHTML=`<p class="muted">${esc(e.message)} <button class="outline" onclick="refreshTrash()">重试</button></p>`;
    }
}
async function restoreCustomerPhone(cid,phoneId){try{await api(`/customer-phones/${cid}/${phoneId}/restore`,{method:"POST"});toast("电话号码已恢复");await refreshTrash()}catch(e){toast(e.message)}}
async function permanentDeleteCustomerPhone(cid,phoneId){if(!confirm("确定永久删除这个电话号码吗？此号码将不再参与查重，无法恢复。"))return;try{await api(`/customer-phones/${cid}/${phoneId}`,{method:"DELETE"});toast("电话号码已永久删除");await refreshTrash()}catch(e){toast(e.message)}}
async function restoreCustomer(id){try{await api(`/customers/${id}/restore`,{method:"POST"});toast("客户已恢复");await refreshTrash()}catch(e){toast(e.message)}}
async function permanentDeleteFollowup(id){if(!confirm("确定永久删除这条回访记录吗？此操作无法恢复。"))return;try{await api(`/priority-contacts/${id}`,{method:"DELETE"});toast("回访记录已永久删除");await refreshTrash()}catch(e){toast(e.message)}}
async function restorePriorityContact(id){try{await api(`/priority-contacts/${id}/restore`,{method:"POST"});toast("联系记录已恢复");await refreshTrash()}catch(e){toast(e.message)}}
async function permanentDelete(id,encodedName){let name=decodeURIComponent(encodedName);if(!confirm(`确定永久删除客户“${name}”吗？此操作无法恢复。`))return;try{await api(`/customers/${id}`,{method:"DELETE"});toast("客户已永久删除");await refreshTrash()}catch(e){toast(e.message)}}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function uniqueValues(rows,key){return [...new Set(rows.map(x=>String(x[key]||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN"))}
function dateAfterDays(days){let now=new Date(),parts=Object.fromEntries(new Intl.DateTimeFormat("en",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(x=>[x.type,x.value]));let base=new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00+08:00`);base.setUTCDate(base.getUTCDate()+days);let result=Object.fromEntries(new Intl.DateTimeFormat("en",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(base).map(x=>[x.type,x.value]));return `${result.year}-${result.month}-${result.day}`}
function beijingDateKey(value){if(!value)return "";let d=new Date(value);if(Number.isNaN(d.getTime()))return "";let p=Object.fromEntries(new Intl.DateTimeFormat("en",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`}
function formatDateTime(value){if(!value)return "-";let d=new Date(value);if(Number.isNaN(d.getTime()))return esc(value);return d.toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false})}
function formatPhoneDisplay(value){if(String(value||"")==="虚拟号码")return "虚拟号码";let digits=String(value||"").replace(/\D/g,"");if(!digits)return "";if(digits.startsWith("7")&&digits.length===11)return `+7 ${digits.slice(1,4)} ${digits.slice(4,7)} ${digits.slice(7,9)} ${digits.slice(9)}`;return String(value).startsWith("+")?`+${digits}`:digits}
function phoneForWhatsApp(value){return String(value||"").replace(/\D/g,"")}
function copyEncoded(value){copyText(decodeURIComponent(value))}
async function copyText(value){try{await navigator.clipboard.writeText(String(value||""));toast("已复制")}catch(e){let input=document.createElement("textarea");input.value=String(value||"");document.body.appendChild(input);input.select();document.execCommand("copy");input.remove();toast("已复制")}}
function refreshTradeTermOptions(){document.querySelectorAll('#quote-form select[name="trade_term"],#quote-term-filter').forEach(select=>{let expected=TRADE_TERMS.length+(select.id==="quote-term-filter"?1:0);if(select.options.length===expected)return;let selected=select.value,placeholder=select.id==="quote-term-filter"?'<option value="">条款</option>':"";select.innerHTML=placeholder+TRADE_TERMS.map(term=>`<option value="${term}">${term}</option>`).join("");select.value=TRADE_TERMS.includes(selected)?selected:""})}
new MutationObserver(refreshTradeTermOptions).observe(document.body,{childList:true,subtree:true});
let savedUsername=localStorage.getItem("crm_username");if(savedUsername)$("username").value=savedUsername;
if(token)start();

