'use strict';
(() => {
  const $=id=>document.getElementById(id);
  let current=false,pending=false,refreshTimer,state={},capture=null,activeOrigin='unknown',storageTest=null,mode='unknown';
  const count=value=>Number.isFinite(Number(value))?Math.max(0,Math.floor(Number(value))):0;
  const legacy=value=>['waiting','active','unavailable'].includes(value)?value:'unavailable';
  const imageMetrics=value=>Object.fromEntries(['seen','candidates','blob','cdn','data','ready','failed','unsupported'].map(key=>[key,count(value?.[key])]));
  const senderMetrics=value=>Object.fromEntries(['explicit','inferred','unknown','outgoing','incoming'].map(key=>[key,count(value?.[key])]));
  const emojiMetrics=value=>Object.fromEntries(['messages','symbols','imageBacked'].map(key=>[key,count(value?.[key])]));
  function pageMode(url){try{const u=new URL(url);if(!['www.facebook.com','web.facebook.com','facebook.com','www.messenger.com','messenger.com'].includes(u.hostname))return 'other';activeOrigin=u.origin;return /messenger\.com$/.test(u.hostname)?'messenger':u.pathname.startsWith('/messages')?'facebook-messages':'facebook-feed';}catch{return 'unknown';}}
  async function request(message){const response=await chrome.runtime.sendMessage(message);if(!response?.ok)throw new Error(response?.error||'Không thể đọc dữ liệu. Hãy mở lại tiện ích.');return response;}
  function status(message,isError=false){$('status').textContent=message;$('status').classList.toggle('error',isError);$('status').hidden=false;}
  async function inspectPage(){
    capture=null;activeOrigin='unknown';mode='unknown';
    try{
      const tabs=await chrome.tabs.query({active:true,currentWindow:true});if(!tabs[0]?.id)throw new Error('No active tab');mode=pageMode(tabs[0].url);
      const result=await chrome.tabs.sendMessage(tabs[0].id,{type:'GET_CAPTURE_STATUS'});if(!result?.ok)throw new Error('No capture status');capture=result;
      if(activeOrigin==='unknown' && ['https://www.facebook.com','https://web.facebook.com','https://facebook.com','https://www.messenger.com','https://messenger.com'].includes(result.origin))activeOrigin=result.origin;
      if(mode==='unknown' && ['facebook-feed','facebook-messages','messenger'].includes(result.pageMode))mode=result.pageMode;
      $('pageStatus').classList.toggle('error',Boolean(result.error));
      if(!current){$('pageStatus').textContent='Đang tạm dừng ghi. Bật lưu để theo dõi chat trên tab này.';}
      else if(result.error){$('pageStatus').textContent='Chưa ghi được tin: '+String(result.error).slice(0,200);}
      else if(count(result.scopeCount)>0){$('pageStatus').textContent='Đã nhận diện '+count(result.scopeCount)+' khung chat · '+count(result.extractedRows)+' dòng đọc được. Hãy gửi tin thử rồi kiểm tra kho lưu.';}
      else{$('pageStatus').textContent='Chưa nhận diện khung chat. Mở cửa sổ chat nổi trên Facebook hoặc cuộc trò chuyện trên Messenger, rồi tải lại trang.';}
      if(state.saveImages===false){$('imageStatus').textContent='Đang tắt lưu ảnh. Bật lại chỉ có thể lưu ảnh còn hiện trong chat, không khôi phục ảnh đã thu hồi.';}
      else if(!result.imageMetrics || typeof result.imageMetrics!=='object'){$('imageStatus').textContent='Chưa có số liệu ảnh. Tải lại tab Facebook sau khi cập nhật, rồi giữ ảnh đang hiển thị trong khung chat để kiểm tra.';}
      else{const images=imageMetrics(result.imageMetrics);$('imageStatus').textContent='Ảnh trong khung: '+images.seen+' · nhận diện '+images.candidates+' · blob '+images.blob+' · đã đọc '+images.ready+' · lỗi '+images.failed+'. Giữ ảnh còn hiển thị trong chat để kiểm tra.';}
      if(result.senderMetrics || result.emojiMetrics) {
        const senders=senderMetrics(result.senderMetrics),emojis=emojiMetrics(result.emojiMetrics);
        $('messageStatus').textContent='Người gửi: '+senders.explicit+' theo dữ liệu trang · '+senders.inferred+' suy đoán · '+senders.unknown+' chưa rõ. Emoji: '+emojis.messages+' dòng nhận diện được.';
      }else $('messageStatus').textContent='Lưu emoji có nhãn trong tin. Nhận diện người gửi cần dữ liệu từ từng dòng; tải lại Facebook sau khi cập nhật.';
      const fallback=legacy(result.legacyStatus);
      $('legacyStatus').textContent=fallback==='active'?'Bộ nhận sự kiện tương thích đã kết nối; chỉ lưu sự kiện trang thực sự nhận được.':fallback==='waiting'?'Đang kiểm tra bộ nhận sự kiện tương thích. Vẫn cần giữ khung chat mở.':'Đang dùng bộ đọc khung chat. Chưa bảo đảm lưu tin của cuộc trò chuyện chưa mở.';
    }catch{$('pageStatus').classList.remove('error');$('pageStatus').textContent='Chưa kết nối được tab. Mở Facebook/Messenger trong tab thường và nhấn Ctrl + R sau khi cài hoặc cập nhật.';$('imageStatus').textContent='Chưa kiểm tra được ảnh. Mở tab chat có ảnh còn hiển thị rồi thử lại.';$('messageStatus').textContent='Chưa có số liệu emoji/người gửi. Tải lại tab Facebook sau cập nhật.';$('legacyStatus').textContent='Sidebar của trình duyệt chưa được kiểm chứng.';}
  }
  async function refresh(){
    try{state=await request({type:'GET_STATE'});current=state.enabled===true;if(!pending)$('enabled').checked=current;$('enabled').disabled=pending;
      $('saveImages').checked=state.saveImages!==false;$('saveImages').disabled=pending;
      $('captureStatus').textContent=current?'Đang bật · cần giữ khung chat mở':'Đã tạm dừng ghi tin mới';
      const fmt=new Intl.NumberFormat('vi-VN');$('count').textContent=fmt.format(count(state.stats?.count??state.messages?.length));$('chats').textContent=fmt.format(count(state.stats?.conversationCount??state.conversations?.length));
      $('warning').hidden=!state.storageWarning;$('warning').textContent=state.storageWarning?String(state.storageWarning):'';
    }catch(err){status(err.message,true);}finally{await inspectPage();}
  }
  function diagnostics(){
    let version='unknown';try{version=chrome.runtime.getManifest().version;}catch{}
    // Whitelist only: never serialize raw state/capture, full URLs, names, IDs, bodies or media.
    return {diagnosticVersion:3,extensionVersion:version,browser:navigator.userAgent.slice(0,400),enabled:current,saveImages:state.saveImages!==false,
      archive:{messages:count(state.stats?.count??state.messages?.length),conversations:count(state.stats?.conversationCount??state.conversations?.length),bytes:count(state.stats?.bytes),images:count(state.stats?.imageCount)},
      localStorageTest:storageTest,tab:{origin:activeOrigin,mode,connected:Boolean(capture),scopes:count(capture?.scopeCount),visibleRows:count(capture?.visibleRows),extractedRows:count(capture?.extractedRows),savedObservations:count(capture?.savedObservations),captureError:Boolean(capture?.error),legacyStatus:legacy(capture?.legacyStatus),imageMetricsAvailable:Boolean(capture?.imageMetrics && typeof capture.imageMetrics==='object'),imageMetrics:imageMetrics(capture?.imageMetrics),senderMetrics:senderMetrics(capture?.senderMetrics),emojiMetrics:emojiMetrics(capture?.emojiMetrics)}};
  }
  $('enabled').addEventListener('change',async()=>{pending=true;$('enabled').disabled=true;$('status').hidden=true;try{await request({type:'SET_ENABLED',enabled:$('enabled').checked});}catch(err){$('enabled').checked=current;status(err.message,true);}finally{pending=false;await refresh();}});
  $('saveImages').addEventListener('change',async()=>{$('saveImages').disabled=true;try{await request({type:'SET_SAVE_IMAGES',enabled:$('saveImages').checked});}catch(err){status(err.message,true);}finally{await refresh();}});
  $('selfTest').addEventListener('click',async()=>{$('selfTest').disabled=true;try{const result=await request({type:'SELF_TEST'});storageTest=result.storage===true;await refresh();status(storageTest?'Kho lưu cục bộ hoạt động. Xem trạng thái khung chat ở trên; phép thử này không chứng minh Messenger đã gửi đủ tin.':'Chưa xác nhận được kho lưu.',!storageTest);}catch(err){storageTest=false;status(err.message,true);}finally{$('selfTest').disabled=false;}});
  $('copyDiagnostics').addEventListener('click',async()=>{const text=JSON.stringify(diagnostics(),null,2);try{await navigator.clipboard.writeText(text);$('diagnosticsFallback').hidden=true;status('Đã sao chép chẩn đoán; không chứa nội dung hoặc tên cuộc trò chuyện.');}catch{$('diagnosticsText').value=text;$('diagnosticsFallback').hidden=false;$('diagnosticsText').focus();$('diagnosticsText').select();status('Chọn và sao chép phần chẩn đoán bên dưới.');}});
  $('openHistory').addEventListener('click',async()=>{try{await chrome.tabs.create({url:chrome.runtime.getURL('history.html')});window.close();}catch(err){status('Không mở được kho lưu: '+err.message,true);}});
  chrome.storage.onChanged.addListener((_changes,area)=>{if(area!=='local')return;clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,180);});refresh();
})();
