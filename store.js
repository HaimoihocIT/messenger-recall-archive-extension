/* Local archive model. No tokens, sync or third-party code. */
(function (root) {
  'use strict';
  const LIMIT = 8 * 1024 * 1024;
  const MAX_TEXT = 20000;
  const clean = (value, length) => typeof value === 'string' ? value.slice(0, length) : '';
  const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
  const initial = () => ({schemaVersion: 3, enabled: true, saveImages: true, epoch: crypto.randomUUID(), conversations: [], messages: [], storageWarning: ''});
  function senderDetails(raw) {
    const senderConfidence=['explicit','inferred'].includes(raw.senderConfidence)?raw.senderConfidence:'unknown';
    const direction=senderConfidence!=='unknown' && ['outgoing','incoming'].includes(raw.direction)?raw.direction:'unknown';
    const senderSource=['name','aria','avatar','direction-attribute','group','geometry','event'].includes(raw.senderSource)?raw.senderSource:'unknown';
    return {sender:clean(raw.sender,200),direction,senderConfidence,senderSource};
  }
  function enrichSender(saved,raw) {
    const value=senderDetails(raw),rank={unknown:0,inferred:1,explicit:2};
    const previousRank=saved.senderConfidence ? rank[saved.senderConfidence]||0 : saved.sender?1:0;
    const incomingRank=rank[value.senderConfidence];
    if(incomingRank===0)return false;
    const stronger=incomingRank>previousRank;
    const fillingDirection=incomingRank===previousRank && (!saved.direction||saved.direction==='unknown') && value.direction!=='unknown' && (!saved.sender||saved.sender===value.sender);
    const fillingName=incomingRank>=previousRank && !saved.sender && value.sender;
    if(!stronger&&!fillingDirection&&!fillingName)return false;
    for(const key of ['sender','direction','senderConfidence','senderSource'])saved[key]=value[key];
    return true;
  }
  function mediaItems(value) {
    if (!Array.isArray(value)) return [];
    return value.slice(0,4).filter(m => m && typeof m.dataUrl === 'string' && m.dataUrl.length <= 1400000 && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(m.dataUrl))
      .map(m => ({dataUrl: m.dataUrl, alt: clean(m.alt,200), mime: clean(m.mime,40), size: Math.max(0,Number(m.size)||0)}));
  }
  function safeThreadUrl(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' || !['www.messenger.com','messenger.com','www.facebook.com','web.facebook.com','facebook.com'].includes(u.hostname)) return '';
      if (!/^\/(?:messages\/)?(?:e2ee\/)?t\/[^/]+\/?$/.test(u.pathname)) return '';
      return u.origin + u.pathname;
    } catch { return ''; }
  }
  function merge(db, batch, now = Date.now(), limit = LIMIT) {
    if (!db.enabled) return {db, added: 0, disabled: true};
    if (batch.epoch !== db.epoch) return {db, added: 0, stale: true};
    const conversationKey = clean(batch.conversation?.key, 500);
    if (!conversationKey || !Array.isArray(batch.messages)) throw new Error('Gói tin nhắn không hợp lệ.');
    const next = structuredClone(db);
    let added = 0, changed = false;
    const byKey = new Map(next.messages.map(m => [m.key, m]));
    const title = clean(batch.conversation.title, 200) || 'Cuộc trò chuyện';
    const url = safeThreadUrl(batch.conversation.url);
    for (const raw of batch.messages.slice(0, 300)) {
      const id = clean(raw.id, 600);
      if (!id) continue;
      const key = JSON.stringify([conversationKey, id]);
      const saved = byKey.get(key);
      if(saved && (!raw.status||['observed','recalled'].includes(raw.status)) && enrichSender(saved,raw))changed=true;
      if (raw.status === 'recalled') {
        // A disappearance or a fallback DOM ID can never establish recall.
        if (saved && saved.idKind === 'message' && raw.idKind === 'message' && saved.status !== 'recalled') {
          saved.status = 'recalled'; saved.recalledAt = now; changed = true;
        }
        continue;
      }
      if (raw.status && raw.status !== 'observed') continue;
      const text = clean(raw.text, MAX_TEXT);
      const media = mediaItems(raw.media);
      const imageError = clean(raw.imageError,300);
      if (!text.trim() && !media.length && !imageError) continue;
      if (saved) {
        // Preserve the first observed version, including after an edit or recall.
        const previousMedia=saved.media||[];
        const combined=previousMedia.slice();
        for(const item of media)if(!combined.some(old=>old.dataUrl===item.dataUrl) && combined.length<4)combined.push(item);
        if(combined.length!==previousMedia.length){saved.media=combined;changed=true;}
        // Image capture can finish or fail after the text was first saved.
        // Keep the result visible and permit later retries without rewriting text.
        const nextError=imageError || (media.length ? '' : saved.imageError||'');
        if(nextError!==(saved.imageError||'')){saved.imageError=nextError;changed=true;}
        continue;
      }
      const message = {key, id, idKind: raw.idKind === 'message' ? 'message' : 'session', conversationKey, text,
        ...senderDetails(raw), timeLabel: clean(raw.timeLabel, 200),
        emojiCount:Math.min(20000,Math.max(0,Number(raw.emojiCount)||0)),imageEmojiCount:Math.min(20000,Math.max(0,Number(raw.imageEmojiCount)||0)),
        firstSeen: now, lastSeen: now, status: 'observed',
        source: raw.source === 'legacy' ? 'legacy' : 'dom', media, imageError};
      next.messages.push(message); byKey.set(key, message); added++; changed = true;
    }
    if (!changed) return {db, added: 0};
    next.schemaVersion=3;
    let conversation = next.conversations.find(c => c.key === conversationKey);
    if (!conversation) { conversation = {key: conversationKey}; next.conversations.push(conversation); }
    Object.assign(conversation, {title, url, identity: ['session','legacy'].includes(batch.conversation.identity) ? batch.conversation.identity : 'thread', lastSeen: now, count: next.messages.filter(m => m.conversationKey === conversationKey).length});
    if (bytes(next) > limit) {
      const oldByKey=new Map(db.messages.map(m=>[m.key,m]));
      // Retain earlier new images that still fit. Never remove old image bytes.
      for (const m of next.messages.slice().reverse()) {
        const oldCount=oldByKey.get(m.key)?.media?.length||0;
        if (m.media?.length>oldCount) {
          const before=m.media.length;
          while(m.media.length>oldCount && bytes(next)>limit-1024)m.media.pop();
          if(m.media.length!==before)m.imageError='Không đủ dung lượng để lưu hết ảnh. Bản văn bản vẫn được giữ nếu có.';
        }
        if(bytes(next)<=limit-1024)break;
      }
      next.enabled=false;
      next.storageWarning='Kho gần đầy (8 MiB). Đã bỏ ảnh mới không đủ chỗ và tạm dừng ghi; ảnh cũ vẫn được giữ. Hãy xuất/xóa bớt rồi bật lại.';
      if (bytes(next) <= limit) return {db:next,added,full:true};
    }
    if (bytes(next) > limit) {
      // Do not silently evict someone else's saved messages to make space.
      return {db: {...db, enabled: false, storageWarning: 'Bộ nhớ gần đầy (giới hạn thử nghiệm 8 MiB). Đã tạm dừng ghi. Hãy xuất và xóa bớt dữ liệu rồi bật lại.'}, added: 0, full: true};
    }
    return {db: next, added};
  }
  const api = {LIMIT, MAX_TEXT, bytes, initial, merge, safeThreadUrl};
  root.MessengerLocalStore = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
