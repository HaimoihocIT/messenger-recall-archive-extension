'use strict';
importScripts('store.js');
const Store = MessengerLocalStore;
const DB_KEY = 'messengerLocalV1';
let queue = Promise.resolve();
let db, startupError;
const ready = Promise.resolve().then(() => {
  if (typeof chrome.storage.local.setAccessLevel !== 'function') throw Error('unsupported');
  return chrome.storage.local.setAccessLevel({accessLevel: 'TRUSTED_CONTEXTS'});
}).catch(() => { startupError='Trình duyệt chưa hỗ trợ bảo vệ kho lưu. Hãy cập nhật Opera/Chrome rồi tải lại tiện ích.'; });
function userError(message) { const e=new Error(message);e.safe=true;return e; }

function isMessengerSender(sender) {
  if (!sender.tab || sender.frameId !== 0) return false;
  try {
    const u = new URL(sender.url || sender.tab.url);
    return u.protocol === 'https:' && (
      ['www.messenger.com','messenger.com'].includes(u.hostname) ||
      ['www.facebook.com','web.facebook.com','facebook.com'].includes(u.hostname)
    );
  } catch { return false; }
}
function isUI(sender) {
  return ['history.html','popup.html'].some(page => sender.url?.split('?')[0].split('#')[0] === chrome.runtime.getURL(page));
}
async function read() {
  await ready;
  if (startupError) throw userError(startupError);
  if (!db) {
    const data = await chrome.storage.local.get(DB_KEY);
    db = data[DB_KEY] || Store.initial();
    if (typeof db.saveImages !== 'boolean') db.saveImages=true;
    if (!data[DB_KEY]) await chrome.storage.local.set({[DB_KEY]: db});
  }
  return db;
}
async function save(next) {
  await chrome.storage.local.set({[DB_KEY]: next});
  db = next;
}
async function notifyConfig() {
  const config = {type: 'CONFIG_CHANGED', enabled: db.enabled, epoch: db.epoch, saveImages: db.saveImages};
  // Tab IDs do not require the broad "tabs" permission. Only our content
  // scripts can receive this message; other tabs simply have no receiver.
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(tabs.map(t => chrome.tabs.sendMessage(t.id, config)));
}
async function handle(message, sender) {
  const ui = isUI(sender), content = isMessengerSender(sender);
  if (!message || typeof message.type !== 'string') throw new Error('Yêu cầu không hợp lệ.');
  if (!ui && !content) throw new Error('Trang này không có quyền truy cập.');
  if (!ui && !['GET_CONFIG','CAPTURE_BATCH'].includes(message.type)) throw new Error('Trang web không được đọc lịch sử đã lưu.');
  const state = await read();
  switch (message.type) {
    case 'GET_CONFIG': return {ok: true, enabled: state.enabled, epoch: state.epoch, saveImages: state.saveImages};
    case 'SELF_TEST': {
      const key='selfTestV2', value=crypto.randomUUID();
      await chrome.storage.local.set({[key]:value});
      const check=await chrome.storage.local.get(key);
      await chrome.storage.local.remove(key);
      if(check[key]!==value)throw userError('Kiểm tra lưu trữ thất bại.');
      return {ok:true,storage:true,version:chrome.runtime.getManifest().version};
    }
    case 'GET_STATE': return {ok: true, ...state, stats: {count: state.messages.length, conversationCount: state.conversations.length, bytes: Store.bytes(state), imageCount:state.messages.reduce((n,m)=>n+(m.media?.length||0),0)}};
    case 'CAPTURE_BATCH': {
      if (!content) throw new Error('Chỉ trang Messenger được gửi bản ghi.');
      // Validate pause/epoch before any image download. Network requests only
      // retrieve images already referenced by the chat; never upload history.
      if (!state.enabled) return {ok:true,added:0,enabled:false,epoch:state.epoch};
      if (message.epoch!==state.epoch) return {ok:false,code:'STALE_EPOCH',enabled:state.enabled,epoch:state.epoch};
      if (!Array.isArray(message.messages)) throw userError('Gói bản ghi không hợp lệ.');
      const messages=await prepareMessages(message.messages.slice(0,100),state);
      const result = Store.merge(state, {...message,messages});
      if (result.stale) return {ok: false, code: 'STALE_EPOCH', enabled: state.enabled, epoch: state.epoch};
      if (result.db !== state) await save(result.db);
      if (result.full) await notifyConfig();
      return {ok: true, added: result.added, enabled: db.enabled, epoch: db.epoch, storageWarning: db.storageWarning,
        imageResults:messages.filter(m=>m.media?.length||m.imageError).map(m=>({id:m.id,failed:!!m.imageError,saved:m.media?.length||0}))};
    }
    case 'SET_ENABLED': {
      if (typeof message.enabled !== 'boolean') throw new Error('Cài đặt không hợp lệ.');
      await save({...state, enabled: message.enabled, epoch: crypto.randomUUID(), storageWarning: message.enabled ? '' : state.storageWarning});
      await notifyConfig(); return {ok: true, enabled: db.enabled};
    }
    case 'SET_SAVE_IMAGES': {
      if(typeof message.enabled!=='boolean')throw userError('Cài đặt ảnh không hợp lệ.');
      await save({...state,saveImages:message.enabled});
      await notifyConfig(); return {ok:true,saveImages:db.saveImages};
    }
    case 'CLEAR_ALL': {
      await save({...Store.initial(), enabled: false});
      await notifyConfig(); return {ok: true};
    }
    case 'DELETE_CONVERSATION': {
      if (typeof message.conversationKey !== 'string') throw new Error('Cuộc trò chuyện không hợp lệ.');
      await save({...state, enabled: false, epoch: crypto.randomUUID(), storageWarning: '',
        conversations: state.conversations.filter(c => c.key !== message.conversationKey),
        messages: state.messages.filter(m => m.conversationKey !== message.conversationKey)});
      await notifyConfig(); return {ok: true};
    }
    case 'EXPORT_DATA': return {ok: true, data: {version: 1, exportedAt: new Date().toISOString(), conversations: state.conversations, messages: state.messages}};
    default: throw new Error('Yêu cầu chưa được hỗ trợ.');
  }
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // Keep every read/modify/write in order, including across simultaneous tabs.
  queue = queue.then(() => handle(message, sender)).then(respond, error => respond({ok: false, error: error?.safe ? error.message : 'Không thể xử lý hoặc lưu dữ liệu. Kiểm tra quyền, dung lượng và thử mở lại tiện ích.'}));
  return true;
});

function allowedImageUrl(value) {
  try {
    const u=new URL(value);
    if(u.protocol!=='https:' || u.username || u.password || (u.port && u.port!=='443')) return null;
    return /(?:^|\.)(?:fbcdn\.net|fbsbx\.com)$/.test(u.hostname) ? u.href : null;
  } catch {return null;}
}
function rasterType(data) {
  const b=new Uint8Array(data);
  if(b[0]===137 && b[1]===80 && b[2]===78 && b[3]===71 && b[4]===13 && b[5]===10 && b[6]===26 && b[7]===10)return 'image/png';
  if(b[0]===255 && b[1]===216 && b[2]===255)return 'image/jpeg';
  const head=String.fromCharCode(...b.slice(0,12));
  if(/^GIF8[79]a/.test(head))return 'image/gif';
  if(head.startsWith('RIFF') && head.slice(8,12)==='WEBP')return 'image/webp';
  return null;
}
function packedImage(buffer,mime,alt) {
  let binary='';for(let i=0;i<buffer.length;i+=8192)binary+=String.fromCharCode(...buffer.subarray(i,i+8192));
  return {dataUrl:'data:'+mime+';base64,'+btoa(binary),alt:typeof alt==='string'?alt.slice(0,200):'Ảnh tin nhắn',mime,size:buffer.length};
}
function localImage(descriptor) {
  const value=descriptor?.dataUrl;
  if(typeof value!=='string' || value.length>1400000)throw Error('Dữ liệu ảnh cục bộ vượt giới hạn 1 MiB.');
  const match=/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match)throw Error('Dữ liệu ảnh cục bộ không phải định dạng raster hỗ trợ.');
  let binary;try{binary=atob(match[2]);}catch{throw Error('Dữ liệu ảnh cục bộ không hợp lệ.');}
  if(binary.length>1048576)throw Error('Dữ liệu ảnh cục bộ vượt giới hạn 1 MiB.');
  const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const mime=rasterType(bytes.buffer);
  if(!mime || mime!==match[1])throw Error('Nội dung ảnh không khớp định dạng khai báo.');
  return packedImage(bytes,mime,descriptor.alt);
}
async function fitDownloadedImage(buffer,mime,alt) {
  if(buffer.length<=1048576)return packedImage(buffer,mime,alt);
  if(typeof createImageBitmap!=='function' || typeof OffscreenCanvas!=='function')throw Error('Ảnh lớn hơn 1 MiB và trình duyệt chưa hỗ trợ thu nhỏ.');
  let bitmap;
  try {
    bitmap=await createImageBitmap(new Blob([buffer],{type:mime}));
    if(!bitmap.width || !bitmap.height || bitmap.width*bitmap.height>40000000)throw Error('Ảnh quá lớn để xử lý trong bản thử nghiệm.');
    const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [0.86,0.7,0.5]){
      const blob=await canvas.convertToBlob({type:'image/jpeg',quality});
      if(blob.size<=1048576)return packedImage(new Uint8Array(await blob.arrayBuffer()),'image/jpeg',alt);
    }
    throw Error('Ảnh vẫn vượt 1 MiB sau khi thu nhỏ.');
  } finally {bitmap?.close();}
}
async function downloadImage(descriptor,allowLocal=false) {
  if(typeof descriptor?.error==='string')throw Error(descriptor.error.slice(0,200));
  if(descriptor?.dataUrl){
    if(!allowLocal)throw Error('Nguồn sự kiện không được gửi dữ liệu ảnh cục bộ.');
    return localImage(descriptor);
  }
  const url=allowedImageUrl(descriptor?.url);
  if(!url)throw Error('Ảnh không nằm trên máy chủ ảnh Facebook được cho phép.');
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),6000);
  let reader;
  try {
    const response=await fetch(url,{method:'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
    if(!response.ok)throw Error('Ảnh không còn truy cập được.');
    if(Number(response.headers.get('content-length'))>8388608)throw Error('Ảnh gốc lớn hơn 8 MiB, chưa tải được trong bản thử nghiệm.');
    reader=response.body.getReader();let total=0;const chunks=[];
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>8388608)throw Error('Ảnh gốc lớn hơn 8 MiB, chưa tải được trong bản thử nghiệm.');chunks.push(value);}
    const buffer=new Uint8Array(total);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.length;}
    const mime=rasterType(buffer.buffer);if(!mime)throw Error('Định dạng ảnh chưa được hỗ trợ.');
    return await fitDownloadedImage(buffer,mime,descriptor.alt);
  } finally {clearTimeout(timer);if(reader)await reader.cancel().catch(()=>{});}
}
async function prepareMessages(rawMessages,state) {
  let imageBudget=8;
  return Promise.all(rawMessages.map(async raw=>{
    // Only our DOM capture path may submit raster bytes. The MAIN-world
    // event bridge continues to accept CDN descriptors only.
    const message={...raw,media:[],imageError:''};
    const images=Array.isArray(raw.images)?raw.images.slice(0,4):[];
    delete message.images;
    if(raw.status==='recalled'||!images.length)return message;
    if(!state.saveImages){message.imageError='Chưa lưu ảnh vì tính năng lưu ảnh đang tắt.';return message;}
    const selected=images.slice(0,Math.max(0,imageBudget));imageBudget-=selected.length;
    if(!selected.length){message.imageError='Đã đạt giới hạn 8 ảnh mỗi lượt ghi; hãy kiểm tra lại sau.';return message;}
    const results=await Promise.allSettled(selected.map(image=>downloadImage(image,raw.source==='dom')));
    message.media=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
    const failures=results.filter(r=>r.status==='rejected');
    if(failures.length)message.imageError=failures.map(r=>r.reason?.name==='AbortError'?'Tải ảnh quá thời gian hoặc đã bị thu hồi.':r.reason?.message||'Không tải được ảnh.').join(' ').slice(0,300);
    return message;
  }));
}
chrome.runtime.onInstalled.addListener(() => {
  queue = queue.then(read).catch(() => {});
});
