/* DOM capture and a bounded one-way event bridge; archives remain private. */
(function () {
  "use strict";
  if (globalThis.__messengerLocalCaptureStarted) return;
  globalThis.__messengerLocalCaptureStarted = true;
  const core = globalThis.MessengerLocalCore;
  if (!core || !globalThis.chrome || !chrome.runtime) return;

  const session = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  let sequence = 0;
  let config = { enabled: false, epoch: null, saveImages:true };
  let scopes = [];
  let lastScopeCheck = 0;
  let lastUrl = location.href;
  let lastSavedAt = null;
  let savedObservations = 0;
  let error = "";
  let legacyStatus = "waiting";
  let legacyDetail = "";
  let visibleRows = 0, extractedRows = 0;
  let configRequest = null;
  let scanRunning = false;
  const rowStates = new WeakMap();
  const scopeBindings = new WeakMap();
  const stableBindings = new Map();
  const accepted = new Map();
  const pending = new Map();
  const imageKeys = new Set();
  const imageRetries = new Map();
  let workerImageFailures=0;

  function send(message) {
    try { return Promise.resolve(chrome.runtime.sendMessage(message)); }
    catch (failure) { return Promise.reject(failure); }
  }

  function useConfig(value) {
    if (!value || value.ok === false || typeof value.enabled !== "boolean" || value.epoch == null) return;
    const imageSettingChanged=typeof value.saveImages==='boolean' && value.saveImages!==config.saveImages;
    config = { enabled: value.enabled, epoch: value.epoch, saveImages:typeof value.saveImages==='boolean'?value.saveImages:config.saveImages };
    if(imageSettingChanged) {
      for(const key of imageKeys)accepted.delete(key);
      imageRetries.clear();
    }
    window.postMessage({channel:"MESSENGER_LOCAL_V2",direction:"control",enabled:config.enabled,epoch:config.epoch}, location.origin);
    // Keep accepted fingerprints across deletion: clearing must not immediately
    // re-save the same visible rows. Newly mounted/reloaded rows can be captured.
    if (!config.enabled) scopes = [];
  }

  function refreshConfig() {
    if (configRequest) return configRequest;
    configRequest = send({ type: "GET_CONFIG" }).then((response) => {
      useConfig(response);
      error = response && response.ok === false ? "Không đọc được trạng thái lưu." : "";
    }).catch(() => { error = "Mất kết nối với extension. Hãy tải lại trang Messenger."; })
      .finally(() => { configRequest = null; });
    return configRequest;
  }

  function visible(element) {
    if (!element || !element.isConnected || element.closest('[hidden], [aria-hidden="true"]')) return false;
    if (!element.getClientRects().length) return false;
    const style = getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && style.visibility !== "collapse";
  }

  function fingerprint(message) {
    return JSON.stringify([message.status, message.text, message.sender, message.direction,message.senderConfidence,message.senderSource,message.timeLabel, message.images || []]);
  }
  function bodyFingerprint(message){return JSON.stringify([message.status,message.text,message.images||[]]);}

  function getScopes(force) {
    const changedRoute = lastUrl !== location.href;
    if (changedRoute) { lastUrl = location.href; lastScopeCheck = 0; }
    // Re-evaluate pane identity before each observation: React may reuse a
    // popup grid for another contact without changing the page URL.
    lastScopeCheck = Date.now();
    const next = core.findConversationScopes(document, location.href).filter((scope) => visible(scope.element));
    for (const scope of next) {
      const oldKey = scopeBindings.get(scope.element);
      if (oldKey && oldKey !== scope.conversation.key) {
        // SPA navigation sometimes reuses the previous message grid. Mark old
        // contents so those exact rows cannot be relabelled as the new thread.
        for (const row of core.collectRows(scope.element)) {
          const parsed = core.extractRow(row);
          if (!parsed) continue;
          const prior = rowStates.get(row);
          if (prior && prior.conversationKey === oldKey && prior.bodySignature === bodyFingerprint(parsed)) prior.blockedFor = scope.conversation.key;
        }
      }
      scopeBindings.set(scope.element, scope.conversation.key);
    }
    scopes = next;
    return scopes;
  }

  function prepare(row, conversation, scope) {
    if (!visible(row)) return null;
    const parsed = core.extractRow(row,{container:scope?.container,conversation});
    if (!parsed) return null;
    // Message IDs, when exposed, are stronger evidence than a newly changed
    // URL. Do not move a known message into another conversation.
    if (parsed.id && stableBindings.has(parsed.id) && stableBindings.get(parsed.id) !== conversation.key) return null;
    if (parsed.id) {
      stableBindings.set(parsed.id, conversation.key);
      while (stableBindings.size > 20000) stableBindings.delete(stableBindings.keys().next().value);
    }
    const signature = fingerprint(parsed);
    let state = rowStates.get(row);
    if (state && state.blockedFor === conversation.key && state.bodySignature === bodyFingerprint(parsed)) return null;
    const bodySignature=bodyFingerprint(parsed);
    if (!state || state.conversationKey !== conversation.key || (!parsed.id && state.bodySignature !== bodySignature)) {
      state = { id: parsed.id || "session:" + session + ":" + (++sequence), conversationKey: conversation.key, signature,bodySignature };
      rowStates.set(row, state);
    } else {
      state.signature = signature;
      state.bodySignature=bodySignature;
      state.id = parsed.id || state.id;
      state.blockedFor = null;
    }
    const id = parsed.id || state.id;
    const key = conversation.key + "\n" + id;
    if(pending.get(key)===signature)return null;
    let retry=imageRetries.get(key);
    if(retry && retry.signature!==signature){imageRetries.delete(key);retry=null;}
    if(accepted.get(key)===signature && !(parsed.images?.length && config.saveImages && retry && retry.attempts<3 && retry.nextAt<=Date.now()))return null;
    return { key, signature, row, message: { ...parsed, id } };
  }

  async function flush(conversation, prepared, epoch) {
    // Bound each IPC request even when a long history is loaded at once.
    for (let start = 0; start < prepared.length;) {
      if (!config.enabled || config.epoch !== epoch) return;
      let end=start, imageCount=0;
      while(end<prepared.length && end-start<100) {
        const count=Math.min(4,prepared[end].message.images?.length||0);
        if(end>start && imageCount+count>8)break;
        imageCount+=count;end++;
      }
      const batch = prepared.slice(start,end);start=end;
      batch.forEach((item) => pending.set(item.key, item.signature));
      try {
        const messages=await Promise.all(batch.map(async item=>{
          const message={...item.message};
          if(!message.images?.length)return message;
          imageKeys.add(item.key);
          while(imageKeys.size>15000){const oldest=imageKeys.values().next().value;imageKeys.delete(oldest);imageRetries.delete(oldest);}
          if(!config.saveImages){message.images=message.images.map(image=>({error:'Chưa lưu ảnh vì tính năng lưu ảnh đang tắt.',alt:image.alt||''}));return message;}
          if(item.row && globalThis.MessengerLocalImages) {
            message.images=await Promise.all(message.images.map(image=>MessengerLocalImages.enrich(image,item.row,()=>config.enabled&&config.saveImages&&config.epoch===epoch)));
          }else if(item.row) {
            // Old fixtures may omit the helper. Never forward local blob/data
            // URLs to the worker; only the allowlisted CDN fallback is usable.
            message.images=message.images.map(image=>core.imageUrl(image.url)?image:{error:'Chưa nạp bộ đọc ảnh trong tab. Hãy tải lại Facebook.',alt:image.alt||''});
          }
          if(message.images.some(image=>image.error)) {
            const previous=imageRetries.get(item.key);
            imageRetries.set(item.key,{signature:item.signature,attempts:(previous?.attempts||0)+1,nextAt:Date.now()+5000});
          }
          return message;
        }));
        if(!config.enabled||config.epoch!==epoch)return;
        // Turning image capture off while pixels were being prepared must not
        // send the prepared bytes. Text snapshots can still be archived.
        if(!config.saveImages)for(const message of messages)if(message.images?.length)message.images=message.images.map(image=>({error:'Chưa lưu ảnh vì tính năng lưu ảnh đang tắt.',alt:image.alt||''}));
        const result = await send({ type: "CAPTURE_BATCH", epoch, conversation, messages });
        if (result && result.ok) {
          if(Array.isArray(result.imageResults)) {
            const outcomes=new Map(result.imageResults.filter(item=>item&&typeof item.id==='string').map(item=>[item.id,item]));
            for(let n=0;n<batch.length;n++) {
              const item=batch[n],outcome=outcomes.get(item.message.id);
              if(!outcome)continue;
              if(outcome.failed && config.saveImages) {
                // Local errors were already counted before IPC. A failed CDN
                // fallback can only be known after the worker fetch finishes.
                if(!messages[n].images?.some(image=>image.error)) {
                  const previous=imageRetries.get(item.key);
                  imageRetries.set(item.key,{signature:item.signature,attempts:(previous?.attempts||0)+1,nextAt:Date.now()+5000});
                  workerImageFailures++;
                }
              }else if(!outcome.failed)imageRetries.delete(item.key);
            }
          }
          for (const item of batch) accepted.set(item.key, item.signature);
          while (accepted.size > 15000) accepted.delete(accepted.keys().next().value);
          savedObservations += Number(result.added) || 0;
          if (typeof result.enabled === "boolean" && result.enabled !== config.enabled) useConfig(result);
          lastSavedAt = new Date().toISOString();
          error = "";
        } else if (result && result.code === "STALE_EPOCH") {
          // Never retry stale writes after the user clears or pauses capture.
          for (const item of batch) accepted.set(item.key, item.signature);
          await refreshConfig();
          return;
        } else {
          error = result && result.error ? String(result.error).slice(0, 200) : "Chưa lưu được dữ liệu. Kiểm tra trang lịch sử.";
          return;
        }
      } catch (_) {
        error = "Mất kết nối với extension. Hãy tải lại trang Messenger.";
        return;
      } finally {
        for (const item of batch) if (pending.get(item.key) === item.signature) pending.delete(item.key);
      }
    }
  }

  function scan(rowsByScope) {
    if (!config.enabled || config.epoch == null || scanRunning) return;
    scanRunning = true;
    try {
      const activeScopes = getScopes(false);
      for (const scope of activeScopes) {
        const rows = rowsByScope ? rowsByScope(scope) : core.collectRows(scope.element);
        const prepared = rows.map((row) => prepare(row, scope.conversation,scope)).filter(Boolean);
        if (prepared.length) void flush(scope.conversation, prepared, config.epoch);
      }
    } catch (_) {
      error = "Chưa nhận diện được giao diện này. Hãy mở cuộc trò chuyện ở trang đầy đủ.";
    } finally { scanRunning = false; }
  }

  const observer = new MutationObserver((records) => {
    if (!config.enabled) return;
    // Read changed rows in the observer callback itself. A delay here could
    // lose a short-lived message that is recalled before the next timer.
    scan((scope) => {
      const rows = new Set();
      const candidates = core.collectRows(scope.element);
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (!target) continue;
        for (const row of candidates) {
          if (row === target || row.contains(target)) rows.add(row);
          else for (const node of record.addedNodes || []) {
            if (node.nodeType === 1 && (node === row || node.contains(row))) { rows.add(row); break; }
          }
        }
      }
      return Array.from(rows);
    });
  });

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !message) return;
    if (message.type === "CONFIG_CHANGED") {
      useConfig(message);
      if (config.enabled) { lastScopeCheck = 0; scan(); }
      respond({ ok: true });
    } else if (message.type === "GET_CAPTURE_STATUS") {
      const active = getScopes(true);
      visibleRows = 0; extractedRows = 0;
      const imageMetrics={seen:0,candidates:0,blob:0,cdn:0,data:0,ready:0,failed:0,unsupported:0};
      const senderMetrics={explicit:0,inferred:0,unknown:0,outgoing:0,incoming:0};
      const emojiMetrics={messages:0,symbols:0,imageBacked:0};
      for (const scope of active) for (const row of core.collectRows(scope.element)) {
        if (!visible(row)) continue;
        visibleRows++;
        const parsed=core.extractRow(row,{container:scope.container,conversation:scope.conversation});
        if (parsed) {
          extractedRows++;
          senderMetrics[['explicit','inferred'].includes(parsed.senderConfidence)?parsed.senderConfidence:'unknown']++;
          if(['outgoing','incoming'].includes(parsed.direction))senderMetrics[parsed.direction]++;
          if(parsed.emojiCount){emojiMetrics.messages++;emojiMetrics.symbols+=parsed.emojiCount;}
          emojiMetrics.imageBacked+=parsed.imageEmojiCount||0;
        }
        imageMetrics.seen+=row.querySelectorAll('img').length;
        for(const img of core.imageElements(row)) {
          imageMetrics.candidates++;
          const source=core.domImageSource(img.currentSrc||img.src,location.origin);
          if(source.startsWith('blob:'))imageMetrics.blob++;
          else if(source.startsWith('data:'))imageMetrics.data++;
          else if(core.imageUrl(source))imageMetrics.cdn++;
          else imageMetrics.unsupported++;
        }
      }
      if(globalThis.MessengerLocalImages)Object.assign(imageMetrics,MessengerLocalImages.metrics());
      imageMetrics.failed+=workerImageFailures;
      respond({ ok: true, enabled: config.enabled, scopeCount: active.length,
        conversations: active.map((scope) => scope.conversation.title),
        sessionScopes:active.filter(scope => scope.conversation.identity === 'session').length,
        modes: [...new Set(active.map(scope => scope.mode))],
        visibleRows, extractedRows, savedObservations, lastSavedAt, error,
        legacyStatus, legacyDetail, imageMetrics,senderMetrics,emojiMetrics,
        supported: active.length > 0 || legacyStatus === 'active',
        pageHidden:document.hidden, origin:location.origin,
        pageMode:location.hostname.includes('messenger.com') ? 'messenger' : location.pathname.startsWith('/messages') ? 'facebook-messages' : 'facebook-feed', version:'0.3.0' });
    }
  });

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.channel !== 'MESSENGER_LOCAL_V2') return;
    if (data.direction === 'status') {
      if (['waiting','active','unavailable'].includes(data.legacyStatus)) {
        legacyStatus = data.legacyStatus;
        legacyDetail = typeof data.detail === 'string' ? data.detail.slice(0,200) : '';
      }
      return;
    }
    if (data.direction !== 'event' || !config.enabled || data.epoch !== config.epoch) return;
    if (!data.conversation || typeof data.conversation.key !== 'string' || !data.conversation.key.startsWith('event:') || data.conversation.key.length > 500 || !Array.isArray(data.messages)) return;
    const conversation = {key:data.conversation.key, title:typeof data.conversation.title === 'string' ? data.conversation.title.slice(0,200) : 'Luồng tin', identity:'legacy', url:''};
    const prepared = [];
    for (const raw of data.messages.slice(0,100)) {
      if (!raw || typeof raw.id !== 'string' || !raw.id.startsWith('legacy:') || raw.id.length > 600 || !['observed','recalled'].includes(raw.status)) continue;
      const images = Array.isArray(raw.images) ? raw.images.slice(0,4).map(image => ({url:core.imageUrl(image?.url),alt:String(image?.alt || '').slice(0,200)})).filter(image => image.url) : [];
      const message = {id:raw.id, idKind:'message', text:typeof raw.text === 'string' ? raw.text.slice(0,20000) : '', status:raw.status,
        sender:typeof raw.sender === 'string' ? raw.sender.slice(0,200) : '',
        direction:['outgoing','incoming'].includes(raw.direction)?raw.direction:'unknown',
        senderConfidence:raw.senderConfidence==='explicit'?'explicit':'unknown',senderSource:'event',
        timeLabel:typeof raw.timeLabel === 'string' ? raw.timeLabel.slice(0,200) : '', images, source:'legacy'};
      if (message.status === 'observed' && !message.text.trim() && !images.length) continue;
      const signature = fingerprint(message), key = conversation.key + '\n' + message.id;
      if (accepted.get(key) !== signature && pending.get(key) !== signature) prepared.push({key,signature,message});
    }
    if (prepared.length) void flush(conversation,prepared,config.epoch);
  });

  function start() {
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-message-id", "data-mid", "data-messageid", "aria-label", "data-sender-name", "data-message-direction", "data-is-outgoing", "hidden", "src", "srcset", "width", "height"] });
    document.addEventListener('load',event=>{
      const img=event.target;if(img?.tagName!=='IMG'||!config.enabled)return;
      for(const scope of getScopes(true))for(const row of core.collectRows(scope.element))if(row.contains(img)) {
        const state=rowStates.get(row);if(state){const key=scope.conversation.key+'\n'+state.id;const retry=imageRetries.get(key);if(retry)retry.nextAt=0;}
      }
      scan(scope=>core.collectRows(scope.element).filter(row=>row.contains(img)));
    },true);
    void refreshConfig().then(() => scan());
    setInterval(() => scan(), 2000);
    setInterval(() => { void refreshConfig(); }, 20000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { void refreshConfig().then(() => scan()); } });
  }
  if (document.documentElement) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
