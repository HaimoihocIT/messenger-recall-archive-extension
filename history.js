/* Local archive viewer. Message bodies are always rendered as text. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  let state = {enabled:false, conversations:[], messages:[], stats:{}};
  let selected = '', limit = 200, refreshTimer, toastTimer, loading = false, queued = false;
  const fmt = new Intl.NumberFormat('vi-VN');
  const dateFormat = new Intl.DateTimeFormat('vi-VN', {dateStyle:'short',timeStyle:'short'});
  const date = value => { const d = new Date(value); return Number.isFinite(d.getTime()) ? dateFormat.format(d) : 'Không rõ thời gian'; };
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLocaleLowerCase('vi');
  function elem(tag, cls, text) { const node=document.createElement(tag); if(cls) node.className=cls; if(text!==undefined) node.textContent=text; return node; }
  async function request(message) { const result=await chrome.runtime.sendMessage(message); if(!result?.ok) throw new Error(result?.error || 'Không thể đọc kho lưu. Hãy thử tải lại trang.'); return result; }
  function notify(message, error=false) { clearTimeout(toastTimer); $('status').textContent=message; $('status').classList.toggle('error',error); $('status').hidden=false; toastTimer=setTimeout(()=>{$('status').hidden=true;},error?9000:4500); }
  function size(bytes) { if(!Number.isFinite(bytes)) return '—'; if(bytes<1024) return fmt.format(bytes)+' B'; if(bytes<1024*1024) return fmt.format(Math.round(bytes/1024))+' KB'; return (bytes/(1024*1024)).toLocaleString('vi-VN',{maximumFractionDigits:1})+' MB'; }
  function safeImage(value) { return typeof value==='string' && value.length<=12*1024*1024 && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value); }
  function senderInfo(message) {
    const direction=['outgoing','incoming'].includes(message.direction)?message.direction:'unknown';
    const confidence=['explicit','inferred','unknown'].includes(message.senderConfidence)?message.senderConfidence:'legacy';
    const saved=typeof message.sender==='string'?message.sender.trim():'';
    const named=saved || 'Chưa xác định người gửi';
    const name=direction==='outgoing' && ['explicit','inferred'].includes(confidence)?'Bạn':named;
    const explanations={
      explicit:'Người gửi được nhận diện từ dữ liệu hoặc nhãn trên dòng tin.',
      inferred:'Suy đoán từ dấu hiệu giao diện của dòng tin; có thể chưa chính xác.',
      unknown:'Chưa có đủ dữ liệu để xác định người gửi của tin này.',
      legacy:saved?'Tên đã có trong bản lưu cũ; chưa có thông tin về cách nhận diện.':'Bản lưu này chưa xác định được người gửi.'
    };
    return {direction,confidence,name,hasName:Boolean(saved)||name==='Bạn',explanation:explanations[confidence]};
  }
  function renderNav() {
    const fragment=document.createDocumentFragment();
    const items=[{key:'',title:'Tất cả tin nhắn',count:state.messages.length},...state.conversations.slice().sort((a,b)=>Number(b.lastSeen||0)-Number(a.lastSeen||0))];
    for(const conversation of items) {
      const button=elem('button','conversation-button'+(conversation.key===selected?' active':''));
      button.type='button'; button.setAttribute('aria-pressed',String(conversation.key===selected));
      const title=String(conversation.title || 'Cuộc trò chuyện chưa rõ tên'); button.title=title;
      const titleNode=elem('span','conversation-title',title);
      if(conversation.identity==='session') { titleNode.append(elem('small','session-label','Cửa sổ tạm'));button.title=title+' · Cửa sổ tạm, được tách riêng trong phiên này'; }
      button.append(elem('span','conversation-symbol',conversation.key?'◌':'▤'),titleNode,elem('span','conversation-number',fmt.format(conversation.count??state.messages.filter(m=>m.conversationKey===conversation.key).length)));
      button.addEventListener('click',()=>{selected=conversation.key;limit=200;renderNav();renderMessages();}); fragment.append(button);
    }
    $('conversations').replaceChildren(fragment);
  }
  function renderMessages() {
    const conversation=state.conversations.find(c=>c.key===selected);
    $('archiveTitle').textContent=selected?(conversation?.title || 'Cuộc trò chuyện chưa rõ tên'):'Tất cả cuộc trò chuyện';
    $('identityNote').hidden=conversation?.identity!=='session';
    $('identityNote').textContent=conversation?.identity==='session'?'Cửa sổ tạm: chưa xác định được mã cuộc trò chuyện. Mỗi cửa sổ/phiên được giữ riêng để tránh trộn tin.':'';
    $('deleteConversation').hidden=!selected;
    const query=normalize($('search').value.trim());
    const filtered=state.messages.filter(m=>(!selected || m.conversationKey===selected) && ($('statusFilter').value!=='recalled' || m.status==='recalled') && (!query || normalize(m.text+' '+(m.sender||'')).includes(query))).sort((a,b)=>Number(b.firstSeen||0)-Number(a.firstSeen||0));
    $('resultCount').textContent=fmt.format(filtered.length)+' tin nhắn'+(filtered.length>limit?' · đang hiển thị '+fmt.format(limit):'');
    $('empty').hidden=filtered.length>0;
    const empty=state.messages.length===0;
    $('emptyTitle').textContent=empty?'Kho lưu đang trống':'Không có tin nhắn phù hợp';
    $('emptyText').textContent=empty?'Mở khung chat nổi trên Facebook hoặc cuộc trò chuyện trên Messenger. Kiểm tra trạng thái bằng biểu tượng tiện ích.':'Thử đổi từ khóa, trạng thái hoặc cuộc trò chuyện đang chọn.';
    const names=new Map(state.conversations.map(c=>[c.key,c.title]));
    const fragment=document.createDocumentFragment();
    for(const message of filtered.slice(0,limit)) {
      const attribution=senderInfo(message);
      const card=elem('li','message message-'+attribution.direction);card.dataset.senderConfidence=attribution.confidence;
      const top=elem('div','message-top'); const meta=elem('div','message-meta');
      const sender=attribution.name;
      const senderName=elem('bdi','sender',sender);senderName.title=attribution.explanation;meta.append(senderName);
      if(attribution.confidence==='inferred') {
        const badge=elem('span','sender-evidence inferred','Suy đoán');badge.title=attribution.explanation;meta.append(badge);
      }else if(attribution.confidence==='legacy' && attribution.hasName) {
        const badge=elem('span','sender-evidence legacy','Tên đã lưu');badge.title=attribution.explanation;meta.append(badge);
      }
      if(!selected) meta.append(elem('span','chat-name',names.get(message.conversationKey)||'Cuộc trò chuyện chưa rõ tên'));
      const timestamp=elem('time','message-date',date(message.firstSeen)); timestamp.title='Thời điểm extension ghi nhận trên máy';
      const parsed=new Date(message.firstSeen); if(Number.isFinite(parsed.getTime())) timestamp.dateTime=parsed.toISOString();
      top.append(elem('span','avatar',attribution.hasName?Array.from(sender.trim())[0]?.toLocaleUpperCase('vi')||'?':'?'),meta,timestamp);
      const bottom=elem('div','message-bottom');
      if(attribution.direction!=='unknown')bottom.append(elem('span','direction-badge '+attribution.direction,attribution.direction==='outgoing'?'Bạn gửi':'Tin nhận'));
      bottom.append(elem('span','status-badge'+(message.status==='recalled'?' recalled':''),message.status==='recalled'?'Đã thấy dấu hiệu thu hồi':'Đã lưu trên máy'));
      if(message.timeLabel) bottom.append(elem('span','',String(message.timeLabel)));
      card.append(top);
      const media=Array.isArray(message.media)?message.media.filter(item=>safeImage(item?.dataUrl)).slice(0,4):[];
      if(message.text) {const body=elem('p','message-text',String(message.text));body.dir='auto';card.append(body);}
      else card.append(elem('p','message-text image-caption',media.length?'Ảnh đã lưu trên máy':'Tin đính kèm · chưa có bản ảnh'));
      if(media.length) {
        const gallery=elem('div','message-images');
        for(const item of media) {const image=elem('img','saved-image');image.src=item.dataUrl;image.alt=String(item.alt||'Ảnh đã lưu trên máy').slice(0,200);image.loading='lazy';image.decoding='async';gallery.append(image);}
        card.append(gallery);
      }
      if(message.imageError)card.append(elem('p','image-error',String(message.imageError).slice(0,250)));
      card.append(bottom);fragment.append(card);
    }
    $('messages').replaceChildren(fragment); $('loadMore').hidden=filtered.length<=limit;
  }
  function render() {
    if(selected && !state.conversations.some(c=>c.key===selected)) selected='';
    $('enabled').checked=state.enabled===true;
    $('saveImages').checked=state.saveImages!==false;
    const imageCount=state.stats?.imageCount??state.messages.reduce((sum,message)=>sum+(Array.isArray(message.media)?message.media.length:0),0);
    $('imageCount').textContent=fmt.format(imageCount)+' ảnh đã lưu';
    $('imageHint').hidden=state.saveImages===false || Number(imageCount)!==0;
    $('enabledLabel').textContent=state.enabled?'Đang lưu tin nhắn':'Đã tạm dừng';
    $('messageCount').textContent=fmt.format(state.stats?.count??state.messages.length);
    $('conversationCount').textContent=fmt.format(state.stats?.conversationCount??state.conversations.length);
    $('storageSize').textContent=size(state.stats?.bytes);
    $('clearAll').disabled=state.messages.length===0;
    $('export').disabled=state.messages.length===0;
    $('warning').hidden=!state.storageWarning;
    $('warning').textContent=state.storageWarning?String(state.storageWarning):'';
    renderNav();renderMessages();
  }
  async function refresh() {
    if(loading){queued=true;return;} loading=true;
    try { const result=await request({type:'GET_STATE'}); state={...result,messages:Array.isArray(result.messages)?result.messages:[],conversations:Array.isArray(result.conversations)?result.conversations:[]}; render(); }
    catch(error){notify(error.message,true);$('resultCount').textContent='Chưa đọc được dữ liệu';}
    finally{loading=false;if(queued){queued=false;refresh();}}
  }
  $('search').addEventListener('input',()=>{limit=200;renderMessages();});
  $('statusFilter').addEventListener('change',()=>{limit=200;renderMessages();});
  $('loadMore').addEventListener('click',()=>{limit+=200;renderMessages();});
  $('saveImages').addEventListener('change',async()=>{
    $('saveImages').disabled=true;
    try{await request({type:'SET_SAVE_IMAGES',enabled:$('saveImages').checked});await refresh();notify(state.saveImages!==false?'Đã bật lưu ảnh tải được về máy.':'Đã dừng tải ảnh mới. Ảnh đã lưu vẫn còn.');}
    catch(error){notify(error.message,true);$('saveImages').checked=state.saveImages!==false;}finally{$('saveImages').disabled=false;}
  });
  $('enabled').addEventListener('change',async()=>{
    const enabled=$('enabled').checked; $('enabled').disabled=true;
    try{await request({type:'SET_ENABLED',enabled});await refresh();notify(enabled?'Đã bật lưu tin nhắn mới.':'Đã tạm dừng. Tin đã lưu vẫn còn trong kho.');}
    catch(error){$('enabled').checked=state.enabled;notify(error.message,true);} finally{$('enabled').disabled=false;}
  });
  $('clearAll').addEventListener('click',async()=>{
    if(!window.confirm('Xóa toàn bộ tin nhắn đã lưu trên máy? Thao tác này không thể hoàn tác và không xóa tin nhắn trên Messenger. Tính năng lưu sẽ tạm dừng để tránh ghi lại ngay; bạn có thể bật lại sau.'))return;
    $('clearAll').disabled=true;
    try{await request({type:'CLEAR_ALL'});await refresh();notify('Đã xóa toàn bộ kho lưu và tạm dừng ghi lại.');}catch(error){notify(error.message,true);$('clearAll').disabled=false;}
  });
  $('deleteConversation').addEventListener('click',async()=>{
    const conversation=state.conversations.find(c=>c.key===selected);
    if(!window.confirm('Xóa các bản lưu của “'+(conversation?.title||'cuộc trò chuyện này')+'” trên máy? Thao tác này không thể hoàn tác. Tính năng lưu sẽ tạm dừng để tránh ghi lại ngay; bạn có thể bật lại sau.'))return;
    const button=$('deleteConversation');button.disabled=true;
    try{await request({type:'DELETE_CONVERSATION',conversationKey:selected});selected='';await refresh();notify('Đã xóa các bản lưu và tạm dừng ghi lại.');}catch(error){notify(error.message,true);}finally{button.disabled=false;}
  });
  $('export').addEventListener('click',async()=>{
    $('export').disabled=true;
    try{
      const result=await request({type:'EXPORT_DATA'});
      const blob=new Blob([JSON.stringify(result.data,null,2)],{type:'application/json;charset=utf-8'});
      const url=URL.createObjectURL(blob);const anchor=elem('a');anchor.href=url;anchor.download='messenger-local-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      notify('Đã xuất kho lưu. Tệp JSON chứa nội dung tin nhắn riêng tư.');
    }catch(error){notify(error.message,true);}finally{$('export').disabled=state.messages.length===0;}
  });
  chrome.storage.onChanged.addListener((_changes,area)=>{if(area!=='local')return;clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,180);});
  refresh();
})();
